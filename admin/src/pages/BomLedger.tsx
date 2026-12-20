import {
  CalendarDays, CircleDollarSign, ExternalLink, FileText, Globe,
  HandCoins, LoaderCircle, Pencil, Plus, ReceiptText, RotateCcw, Save, Server,
  Settings2, ShieldCheck, Store, Tag, Wallet, X,
} from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { ApiError, notifyAdminDataChanged, request } from "../api";
import { useAuth } from "../auth";
import {
  bomCurrencies, bomDate, bomMoney, currencyNames, tehranToday, type BomCurrency,
} from "../components/bom-format";
import { GooglePlayIcon } from "../components/GooglePlayIcon";
import { ListDate, ListFilter, ListToolbar, useListControls } from "../components/ListControls";
import { Empty, Loading, Modal, Notice, Pagination, useApi, usePageBounds } from "../components/ui";
import { number } from "../format";
import type { PageData } from "../types";
import "./BomLedger.css";

export type BomGroup = "server" | "maintenance" | "google" | "apple" | "domain" | "revenue" | "funding";
type Entry = {
  id: string; group: BomGroup; category: string; title: string; amount: string;
  currency: BomCurrency; entryDate: string; billingPeriod: string | null;
  counterparty: string | null; reference: string | null; notes: string | null;
  createdAt: string; updatedAt: string; voidedAt: string | null;
};
type EntryValues = {
  group: BomGroup; category: string; title: string; amount: string; currency: BomCurrency;
  entryDate: string; billingPeriod: string; counterparty: string; reference: string; notes: string;
};
type NoticeValue = { success: boolean; message: string };

const groups = {
  server: { title: "هزینه‌های سرور", description: "صورت‌حساب سرور، ذخیره‌سازی و زیرساخت", action: "ثبت هزینهٔ سرور", Icon: Server, categories: { vps: "سرور مجازی (VPS)", backup: "پشتیبان‌گیری", storage: "فضای ذخیره‌سازی", bandwidth: "پهنای باند", other: "سایر هزینه‌های سرور" } },
  maintenance: { title: "هزینه‌های نگهداری", description: "اشتراک ChatGPT، اعتبار سایر ابزارهای هوش مصنوعی و حقوق هم‌بنیان‌گذاران", action: "ثبت هزینهٔ نگهداری", Icon: Settings2, categories: { chatgpt: "اشتراک ChatGPT", ai_tools: "ابزار و اعتبار سایر سرویس‌ها", salary: "حقوق هم‌بنیان‌گذاران", other: "سایر هزینه‌های نگهداری" } },
  google: { title: "هزینه‌های گوگل", description: "ثبت حساب توسعه‌دهنده و هزینه‌های انتشار برنامه", action: "ثبت هزینهٔ گوگل", Icon: Globe, categories: { registration: "ثبت حساب توسعه‌دهنده", publishing: "انتشار برنامه", other: "سایر هزینه‌های گوگل" } },
  apple: { title: "هزینه‌های اپل", description: "عضویت توسعه‌دهنده و هزینه‌های انتشار در App Store", action: "ثبت هزینهٔ اپل", Icon: Store, categories: { registration: "عضویت توسعه‌دهندهٔ اپل", publishing: "انتشار برنامه", other: "سایر هزینه‌های اپل" } },
  domain: { title: "هزینه‌های دامنه", description: "ثبت، تمدید و خدمات دامنهٔ lyzana.com", action: "ثبت هزینهٔ دامنه", Icon: Globe, categories: { registration: "ثبت دامنه", renewal: "تمدید دامنه", dns: "خدمات DNS", privacy: "حریم خصوصی دامنه", ssl: "گواهی SSL", other: "سایر هزینه‌های دامنه" } },
  revenue: { title: "درآمدها", description: "ثبت درآمد اشتراک‌ها و خدمات لیزانا", action: "ثبت درآمد", Icon: Wallet, categories: { subscription: "اشتراک کاربران", service: "خدمات", other: "سایر درآمدها" } },
  funding: { title: "سرمایه و آورده", description: "آوردهٔ بنیان‌گذاران و سرمایه‌گذاری‌های دریافت‌شده", action: "ثبت آورده", Icon: HandCoins, categories: { founder: "آوردهٔ بنیان‌گذار", investment: "سرمایه‌گذاری", other: "سایر منابع سرمایه" } },
};

function categoryOptions(group: BomGroup) {
  return Object.entries(groups[group].categories).map(([value, label]) => ({ value, label }));
}
function categoryName(group: BomGroup, category: string) {
  return categoryOptions(group).find((option) => option.value === category)?.label ?? category;
}
function digits(value: string) {
  return value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/٫/g, ".");
}
function canonicalAmount(value: string): string | null {
  const raw = digits(value.trim());
  if (!/^\d{1,20}(?:\.\d{1,8})?$/.test(raw) || !/[1-9]/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  const trimmedFraction = fraction.replace(/0+$/, "");
  return whole.replace(/^0+(?=\d)/, "") + (trimmedFraction ? `.${trimmedFraction}` : "");
}
function inputAmount(value: string) {
  return value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}
function dateValid(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
function valuesFor(group: BomGroup, entry?: Entry): EntryValues {
  return {
    group, category: entry?.category ?? categoryOptions(group)[0].value,
    title: entry?.title ?? "", amount: entry ? inputAmount(entry.amount) : "",
    currency: entry?.currency ?? "USD", entryDate: entry?.entryDate ?? tehranToday(),
    billingPeriod: entry?.billingPeriod ?? "", counterparty: entry?.counterparty ?? "",
    reference: entry?.reference ?? "", notes: entry?.notes ?? "",
  };
}
function EntryDate({ value }: { value: string }) {
  return <time className="list-date" dateTime={value}><CalendarDays size={14} aria-hidden="true" />{bomDate(value)}</time>;
}
function Month({ value }: { value: string }) {
  return <bdi dir="ltr">{value.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)])}</bdi>;
}

function EntryEditor({ group, entry, onClose, onSaved }: {
  group: BomGroup; entry?: Entry; onClose: () => void; onSaved: (message: string) => void;
}) {
  const { token, admin, invalidate } = useAuth();
  const [values, setValues] = useState<EntryValues>(() => valuesFor(group, entry));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const amount = canonicalAmount(values.amount);
  const valid = Boolean(values.title.trim() && amount && dateValid(values.entryDate)
    && (!values.billingPeriod || /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(values.billingPeriod)));
  const dirty = JSON.stringify(values) !== JSON.stringify(valuesFor(group, entry));
  function change<K extends keyof EntryValues>(key: K, value: EntryValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (admin?.role !== "owner" || running.current || !valid || (entry && !dirty)) return;
    running.current = true; setPending(true); setError("");
    const body = {
      ...values, title: values.title.trim(), amount,
      billingPeriod: values.billingPeriod || null, counterparty: values.counterparty.trim() || null,
      reference: values.reference.trim() || null, notes: values.notes.trim() || null,
    };
    try {
      await request(`/v1/admin/bom/entries${entry ? `/${encodeURIComponent(entry.id)}` : ""}`, { token, method: entry ? "PATCH" : "POST", body });
      onSaved(entry ? "تغییرات سند مالی ذخیره شد." : "سند مالی ثبت شد.");
      notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setError(e instanceof Error ? e.message : "ذخیرهٔ سند انجام نشد.");
    } finally { running.current = false; setPending(false); }
  }
  return <Modal title={entry ? "ویرایش سند مالی" : groups[group].action} onClose={() => { if (!running.current) onClose(); }} wide>
    <form className="bom-entry-form" onSubmit={submit}>
      <div className="bom-form-context"><ReceiptText size={19} aria-hidden="true" /><span>{groups[group].title}</span></div>
      <fieldset disabled={pending} className="bom-form-fields"><div className="bom-form-grid">
        <label className="field bom-form-full">عنوان سند<input value={values.title} onChange={(e) => change("title", e.target.value)} maxLength={160} required autoComplete="off" placeholder={group === "server" ? "برای مثال: صورت‌حساب ماهانهٔ سرور" : "عنوان پرداخت یا دریافت"} /></label>
        <label className="field">دسته‌بندی<select value={values.category} onChange={(e) => change("category", e.target.value)}>{categoryOptions(group).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label className="field">ارز<select value={values.currency} onChange={(e) => change("currency", e.target.value as BomCurrency)}>{bomCurrencies.map((currency) => <option key={currency} value={currency}>{currencyNames[currency]} · {currency}</option>)}</select></label>
        <label className="field">مبلغ<input value={values.amount} onChange={(e) => change("amount", e.target.value)} inputMode="decimal" dir="ltr" maxLength={29} required autoComplete="off" aria-invalid={Boolean(values.amount && !amount)} aria-describedby="bom-amount-hint" placeholder="0.00" /><span id="bom-amount-hint" className={values.amount && !amount ? "field-hint danger-text" : "field-hint"}>{values.amount && !amount ? "مبلغ مثبت با حداکثر ۸ رقم اعشار وارد کنید." : "مبلغ را بدون جداکنندهٔ هزارگان وارد کنید."}</span></label>
        <label className="field">{group === "revenue" || group === "funding" ? "تاریخ دریافت" : "تاریخ پرداخت"}<input type="date" dir="ltr" value={values.entryDate} min="0001-01-01" max="9999-12-31" onChange={(e) => change("entryDate", e.target.value)} required /></label>
        <label className="field">دورهٔ صورت‌حساب <span className="bom-optional">اختیاری</span><input type="month" dir="ltr" value={values.billingPeriod} min="0001-01" max="9999-12" onChange={(e) => change("billingPeriod", e.target.value)} aria-invalid={Boolean(values.billingPeriod && !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(values.billingPeriod))} /><span className="field-hint">ماه میلادی مربوط به این سند؛ برای نمونه صورتحساب VPS.</span></label>
        <label className="field">طرف حساب <span className="bom-optional">اختیاری</span><input value={values.counterparty} onChange={(e) => change("counterparty", e.target.value)} maxLength={160} /></label>
        <label className="field bom-form-full">شماره مرجع <span className="bom-optional">اختیاری</span><input value={values.reference} onChange={(e) => change("reference", e.target.value)} maxLength={160} dir="auto" /></label>
        <label className="field bom-form-full">یادداشت <span className="bom-optional">اختیاری</span><textarea rows={3} value={values.notes} onChange={(e) => change("notes", e.target.value)} maxLength={4000} /></label>
      </div></fieldset>
      {group === "maintenance" && <p className="bom-form-hint">مصرف OpenRouter در بخش جداگانهٔ خودش محاسبه می‌شود.</p>}
      {error && <Notice>{error}</Notice>}
      <div className="form-actions bom-modal-actions"><button type="button" className="button button-outline" disabled={pending} onClick={onClose}>انصراف</button><button type="submit" className="button button-primary" disabled={pending || !valid || Boolean(entry && !dirty)}>{pending ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}{pending ? "در حال ذخیره…" : entry ? "ذخیرهٔ تغییرات" : "ثبت سند"}</button></div>
    </form>
  </Modal>;
}

function VoidEntry({ entry, onClose, onVoided }: { entry: Entry; onClose: () => void; onVoided: (entry: Entry) => void }) {
  const { token, admin, invalidate } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (admin?.role !== "owner" || running.current) return;
    running.current = true; setPending(true); setError("");
    try {
      await request(`/v1/admin/bom/entries/${encodeURIComponent(entry.id)}/void`, { token, method: "POST" });
      onVoided(entry); notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setError(e instanceof Error ? e.message : "ابطال سند انجام نشد.");
    } finally { running.current = false; setPending(false); }
  }
  return <Modal title="ابطال سند مالی" onClose={() => { if (!running.current) onClose(); }}><form className="form-stack bom-void-confirm" onSubmit={submit}>
    <div className="bom-confirm-icon"><ReceiptText size={24} aria-hidden="true" /></div><strong>{entry.title}</strong>
    <span className="bom-confirm-amount"><bdi>{bomMoney(entry.amount)}</bdi> {currencyNames[entry.currency]}</span>
    <p>این سند از محاسبات و فهرست اسناد فعال کنار گذاشته می‌شود. از بخش «باطل‌شده‌ها» می‌توانید آن را دوباره بازیابی کنید.</p>
    {error && <Notice>{error}</Notice>}
    <div className="form-actions"><button type="button" data-dialog-initial-focus className="button button-outline" onClick={onClose} disabled={pending}>انصراف</button><button type="submit" className="button button-danger" disabled={pending}>{pending ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <X size={16} aria-hidden="true" />}{pending ? "در حال ابطال…" : "ابطال سند"}</button></div>
  </form></Modal>;
}

function LedgerContents({ group, refresh }: { group: BomGroup; refresh: number }) {
  const { token, admin, invalidate } = useAuth();
  const controls = useListControls(15);
  const [currency, setCurrency] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("active");
  const [editor, setEditor] = useState<{ entry?: Entry } | null>(null);
  const [voiding, setVoiding] = useState<Entry | null>(null);
  const [pendingId, setPendingId] = useState("");
  const [notice, setNotice] = useState<NoticeValue | null>(null);
  const [undo, setUndo] = useState<Entry | null>(null);
  const running = useRef(false);
  const config = groups[group];
  const params = new URLSearchParams({ group, page: String(controls.page), pageSize: "15", status });
  if (controls.query) params.set("q", controls.query);
  if (currency) params.set("currency", currency);
  if (category) params.set("category", category);
  if (!controls.rangeError) {
    if (controls.from) params.set("from", controls.from);
    if (controls.to) params.set("to", controls.to);
  }
  const { data, loading, error, reload } = useApi<PageData<Entry>>("/v1/admin/bom/entries?" + params, refresh);
  usePageBounds(data, controls.page, controls.setPage);
  async function restore(entry: Entry) {
    if (admin?.role !== "owner" || running.current) return;
    running.current = true; setPendingId(entry.id); setNotice(null);
    try {
      await request(`/v1/admin/bom/entries/${encodeURIComponent(entry.id)}/restore`, { token, method: "POST" });
      setNotice({ success: true, message: `«${entry.title}» بازیابی شد.` });
      setUndo(null); notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setNotice({ success: false, message: e instanceof Error ? e.message : "بازیابی انجام نشد." });
    } finally { running.current = false; setPendingId(""); }
  }
  return <div className="bom-ledger" dir="rtl">
    <div className="bom-ledger-heading"><div className="bom-ledger-title"><span><config.Icon size={21} strokeWidth={1.6} aria-hidden="true" /></span><div><h2>{config.title}</h2><p>{config.description}</p></div></div><button type="button" className="button button-primary" onClick={() => setEditor({})}><Plus size={17} aria-hidden="true" />{config.action}</button></div>
    {notice && <Notice success={notice.success}>{notice.message}</Notice>}
    {undo && <div className="bom-undo" role="status"><span>سند «{undo.title}» باطل شد.</span><button type="button" className="text-button" disabled={Boolean(pendingId)} onClick={() => void restore(undo)}><RotateCcw size={15} aria-hidden="true" />{pendingId === undo.id ? "در حال بازیابی…" : "بازگردانی"}</button><button type="button" className="icon-button" aria-label="بستن پیام ابطال" disabled={Boolean(pendingId)} onClick={() => setUndo(null)}><X size={15} aria-hidden="true" /></button></div>}
    <section className="panel records-panel bom-ledger-panel" aria-label={config.title}>
      <ListToolbar controls={controls} dateLabel={group === "revenue" || group === "funding" ? "دریافت" : "پرداخت"} placeholder="جستجو در عنوان، طرف حساب یا شماره مرجع" onReset={() => { setCurrency(""); setCategory(""); setStatus("active"); }}>
        <ListFilter label="دسته‌بندی" icon={Tag} value={category} onChange={(value) => { setCategory(value); controls.setPage(1); }} options={[{ value: "", label: "همهٔ دسته‌بندی‌ها" }, ...categoryOptions(group)]} />
        <ListFilter label="ارز" icon={CircleDollarSign} value={currency} onChange={(value) => { setCurrency(value); controls.setPage(1); }} options={[{ value: "", label: "همهٔ ارزها" }, ...bomCurrencies.map((value) => ({ value, label: currencyNames[value] }))]} />
        <ListFilter label="وضعیت سند" icon={ReceiptText} value={status} onChange={(value) => { setStatus(value); controls.setPage(1); }} options={[{ value: "active", label: "اسناد فعال" }, { value: "voided", label: "باطل‌شده‌ها" }, { value: "all", label: "همهٔ اسناد" }]} />
      </ListToolbar>
      {!controls.rangeError && (loading ? <Loading /> : error ? <div className="bom-panel-error"><Notice>{error}</Notice><button type="button" className="button button-outline" onClick={reload}>تلاش دوباره</button></div> : data && <>
        <div className="bom-ledger-list-heading"><span><FileText size={15} aria-hidden="true" />{number(data.total)} سند در این فهرست</span><span>جدیدترین تاریخ در ابتدا</span></div>
        <div className="table-scroll" role="region" aria-label={`اسناد ${config.title}`} tabIndex={0}><table className="data-table bom-ledger-table"><caption className="sr-only">اسناد مالی {config.title}</caption><thead><tr><th scope="col">عنوان و دسته‌بندی</th><th scope="col">مبلغ</th><th scope="col">تاریخ و دوره</th><th scope="col">طرف حساب و مرجع</th><th scope="col">وضعیت</th><th scope="col">عملیات</th></tr></thead><tbody>
          {data.items.map((entry) => <tr key={entry.id} className={entry.voidedAt ? "bom-entry-voided" : undefined}>
            <th scope="row"><div className="bom-entry-label"><strong>{entry.title}</strong><span>{categoryName(entry.group, entry.category)}</span>{entry.notes && <details className="bom-entry-notes"><summary>یادداشت</summary><p>{entry.notes}</p></details>}</div></th>
            <td><div className="bom-entry-money"><strong><bdi>{bomMoney(entry.amount)}</bdi></strong><span>{currencyNames[entry.currency]} <bdi dir="ltr">{entry.currency}</bdi></span></div></td>
            <td><div className="bom-entry-date"><EntryDate value={entry.entryDate} />{entry.billingPeriod && <span>دورهٔ <Month value={entry.billingPeriod} /></span>}</div></td>
            <td><div className="bom-entry-reference"><span>{entry.counterparty || "—"}</span>{entry.reference && <bdi dir="auto">{entry.reference}</bdi>}</div></td>
            <td><span className={"bom-entry-status " + (entry.voidedAt ? "is-voided" : "is-active")}><i />{entry.voidedAt ? "باطل‌شده" : "فعال"}</span></td>
            <td><div className="row-actions">{entry.voidedAt ? <button type="button" className="button button-outline bom-row-restore" disabled={Boolean(pendingId)} onClick={() => void restore(entry)} aria-label={`بازیابی ${entry.title}`}>{pendingId === entry.id ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <RotateCcw size={15} aria-hidden="true" />}بازیابی</button> : <><button type="button" className="icon-button" title="ویرایش سند" aria-label={`ویرایش ${entry.title}`} disabled={Boolean(pendingId)} onClick={() => setEditor({ entry })}><Pencil size={16} aria-hidden="true" /></button><button type="button" className="icon-button danger-text" title="ابطال سند" aria-label={`ابطال ${entry.title}`} disabled={Boolean(pendingId)} onClick={() => setVoiding(entry)}><X size={17} aria-hidden="true" /></button></>}</div></td>
          </tr>)}
        </tbody></table>{!data.items.length && <Empty title={status === "voided" ? "سند باطل‌شده‌ای در این فهرست نیست" : "سندی در این فهرست پیدا نشد"} description={controls.search || currency || category || controls.from || controls.to ? "فیلترهای جستجو را تغییر دهید." : "اولین سند این بخش را ثبت کنید."} />}</div>
        <Pagination page={data.page} total={data.total} pageSize={data.pageSize} onChange={controls.setPage} />
      </>)}
    </section>
    {editor && <EntryEditor group={group} entry={editor.entry} onClose={() => setEditor(null)} onSaved={(message) => { setEditor(null); setNotice({ success: true, message }); }} />}
    {voiding && <VoidEntry entry={voiding} onClose={() => setVoiding(null)} onVoided={(entry) => { setVoiding(null); setUndo(entry); setNotice(null); }} />}
  </div>;
}

function OwnerRequired() {
  return <div className="bom-ledger"><Notice>مشاهده و مدیریت اطلاعات مالی به دسترسی مدیر اصلی نیاز دارد.</Notice></div>;
}
export function BomLedger({ group, refresh }: { group: BomGroup; refresh: number }) {
  const { admin } = useAuth();
  return admin?.role === "owner" ? <LedgerContents key={group} group={group} refresh={refresh} /> : <OwnerRequired />;
}

type GoogleSettings = {
  developerName: string; accountType: "" | "personal" | "organization";
  registrationStatus: "" | "pending" | "registered"; packageName: string;
  releaseTrack: "" | "internal" | "closed" | "open" | "production";
  storeUrl: string; notes: string; updatedAt?: string | null;
};
function playListing(value: string) {
  if (!value.trim()) return true;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && url.hostname === "play.google.com" && !url.port && !url.username && !url.password
      && url.pathname === "/store/apps/details" && !url.hash
      && /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(url.searchParams.get("id") ?? "")
      && url.searchParams.getAll("id").length === 1
      && [...url.searchParams.keys()].every((key) => ["id", "hl", "gl"].includes(key))
      && url.searchParams.getAll("hl").length <= 1 && url.searchParams.getAll("gl").length <= 1
      && (!url.searchParams.has("hl") || /^[A-Za-z-]{2,20}$/.test(url.searchParams.get("hl")!))
      && (!url.searchParams.has("gl") || /^[A-Za-z]{2}$/.test(url.searchParams.get("gl")!));
  } catch { return false; }
}
function GoogleForm({ initial, onSaved }: { initial: GoogleSettings; onSaved: () => void }) {
  const { token, admin, invalidate } = useAuth();
  const [values, setValues] = useState(() => ({
    developerName: initial.developerName, accountType: initial.accountType,
    registrationStatus: initial.registrationStatus, packageName: initial.packageName,
    releaseTrack: initial.releaseTrack, storeUrl: initial.storeUrl, notes: initial.notes,
  }));
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<NoticeValue | null>(null);
  const running = useRef(false);
  const original = { developerName: initial.developerName, accountType: initial.accountType, registrationStatus: initial.registrationStatus, packageName: initial.packageName, releaseTrack: initial.releaseTrack, storeUrl: initial.storeUrl, notes: initial.notes };
  const dirty = JSON.stringify(values) !== JSON.stringify(original);
  const urlValid = playListing(values.storeUrl);
  const packageValid = !values.packageName.trim() || /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(values.packageName.trim());
  function change<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((previous) => ({ ...previous, [key]: value })); setNotice(null);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (admin?.role !== "owner" || running.current || !dirty || !urlValid || !packageValid) return;
    running.current = true; setPending(true); setNotice(null);
    try {
      await request("/v1/admin/bom/google", { token, method: "PATCH", body: { ...values, developerName: values.developerName.trim(), packageName: values.packageName.trim(), storeUrl: values.storeUrl.trim(), notes: values.notes.trim() } });
      onSaved(); notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setNotice({ success: false, message: e instanceof Error ? e.message : "ذخیرهٔ مشخصات انجام نشد." });
    } finally { running.current = false; setPending(false); }
  }
  return <form className="bom-google-form panel" onSubmit={submit}>
    <div className="panel-heading"><h2>مشخصات حساب و برنامه</h2>{initial.updatedAt && <span className="bom-settings-date">آخرین بروزرسانی <ListDate value={initial.updatedAt} /></span>}</div>
    <fieldset disabled={pending} className="bom-form-fields"><div className="bom-form-grid bom-google-fields">
      <label className="field">نام توسعه‌دهنده<input value={values.developerName} onChange={(e) => change("developerName", e.target.value)} maxLength={160} /></label>
      <label className="field">نوع حساب<select value={values.accountType} onChange={(e) => change("accountType", e.target.value as GoogleSettings["accountType"])}><option value="">ثبت نشده</option><option value="personal">شخصی</option><option value="organization">سازمانی</option></select></label>
      <label className="field">وضعیت ثبت حساب<select value={values.registrationStatus} onChange={(e) => change("registrationStatus", e.target.value as GoogleSettings["registrationStatus"])}><option value="">ثبت نشده</option><option value="pending">در انتظار تأیید</option><option value="registered">ثبت شده</option></select></label>
      <label className="field">مسیر انتشار<select value={values.releaseTrack} onChange={(e) => change("releaseTrack", e.target.value as GoogleSettings["releaseTrack"])}><option value="">ثبت نشده</option><option value="internal">آزمایش داخلی</option><option value="closed">آزمایش بسته</option><option value="open">آزمایش عمومی</option><option value="production">انتشار عمومی</option></select></label>
      <label className="field bom-form-full">شناسهٔ بستهٔ برنامه<input dir="ltr" value={values.packageName} onChange={(e) => change("packageName", e.target.value)} maxLength={160} aria-invalid={!packageValid || undefined} placeholder="com.example.lyzana" /><span className={"field-hint" + (!packageValid ? " danger-text" : "")}>{packageValid ? "شناسهٔ ثبت‌شدهٔ برنامه در Google Play" : "شناسهٔ بسته با قالبی مانند com.example.lyzana وارد شود."}</span></label>
      <label className="field bom-form-full">نشانی صفحهٔ برنامه در Google Play<input dir="ltr" type="url" value={values.storeUrl} onChange={(e) => change("storeUrl", e.target.value)} maxLength={2048} aria-invalid={!urlValid || undefined} placeholder="https://play.google.com/store/apps/details?id=…" /><span className={"field-hint" + (!urlValid ? " danger-text" : "")}>{urlValid ? "نشانی صفحهٔ همین برنامه در فروشگاه گوگل" : "نشانی معتبر https://play.google.com/store/apps/details?id=… وارد کنید."}</span></label>
      <label className="field bom-form-full">یادداشت<textarea rows={4} value={values.notes} onChange={(e) => change("notes", e.target.value)} maxLength={4000} /></label>
    </div></fieldset>
    <div className="bom-google-footer">{notice && <Notice success={notice.success}>{notice.message}</Notice>}<div className="form-actions"><button type="button" className="button button-outline" disabled={!dirty || pending} onClick={() => { setValues(original); setNotice(null); }}>انصراف از تغییرات</button><button type="submit" className="button button-primary" disabled={pending || !dirty || !urlValid || !packageValid}>{pending ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}{pending ? "در حال ذخیره…" : "ذخیرهٔ مشخصات"}</button></div></div>
  </form>;
}

function GoogleContents({ refresh }: { refresh: number }) {
  const { data, loading, error, reload } = useApi<{ settings: GoogleSettings }>("/v1/admin/bom/google", refresh);
  const [saved, setSaved] = useState(false);
  return <div className="bom-ledger" dir="rtl"><div className="bom-ledger-heading"><div className="bom-ledger-title"><span><GooglePlayIcon size={28} /></span><div><h2>حساب گوگل و انتشار</h2><p>مشخصات حساب توسعه‌دهنده و وضعیت برنامه در Google Play</p></div></div></div>
    {saved && <Notice success>مشخصات گوگل ذخیره شد.</Notice>}
    {loading ? <Loading /> : error ? <div className="bom-panel-error"><Notice>{error}</Notice><button type="button" className="button button-outline" onClick={reload}>تلاش دوباره</button></div> : data && <div className="bom-google-layout"><GoogleForm initial={data.settings} onSaved={() => setSaved(true)} /><aside className="bom-google-context"><ShieldCheck size={25} strokeWidth={1.5} aria-hidden="true" /><h3>پروندهٔ انتشار لیزانا</h3><p>مشخصات حساب، مسیر انتشار و لینک فروشگاه را در کنار هزینه‌های ثبت و انتشار نگه دارید.</p>{data.settings.storeUrl && playListing(data.settings.storeUrl) && <a className="button button-outline" href={data.settings.storeUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />صفحهٔ برنامه در فروشگاه</a>}<p className="bom-form-hint">هزینهٔ ثبت حساب و هزینه‌های انتشار در دفتر «هزینه‌های گوگل» ثبت می‌شوند.</p></aside></div>}
  </div>;
}

export function BomGoogleSettings({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  return admin?.role === "owner" ? <GoogleContents refresh={refresh} /> : <OwnerRequired />;
}
