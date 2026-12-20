import { ExternalLink, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError, notifyAdminDataChanged, request } from "../api";
import { useAuth } from "../auth";
import { AppStoreIcon } from "../components/AppStoreIcon";
import { ListDate } from "../components/ListControls";
import { Loading, Notice, useApi } from "../components/ui";
import "./BomLedger.css";

type AppleSettings = {
  developerName: string;
  accountType: "" | "personal" | "organization";
  registrationStatus: "" | "pending" | "registered";
  appleId: string;
  bundleId: string;
  releaseTrack: "" | "internal" | "external" | "production";
  storeUrl: string;
  notes: string;
  updatedAt: string | null;
};
type AppleValues = Omit<AppleSettings, "updatedAt">;

function normalizedDigits(value: string) {
  return value.trim().replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}
function editableValues(settings: AppleSettings): AppleValues {
  return {
    developerName: settings.developerName, accountType: settings.accountType,
    registrationStatus: settings.registrationStatus, appleId: settings.appleId,
    bundleId: settings.bundleId, releaseTrack: settings.releaseTrack,
    storeUrl: settings.storeUrl, notes: settings.notes,
  };
}
function canonicalValues(values: AppleValues): AppleValues {
  return {
    ...values, developerName: values.developerName.trim(), appleId: normalizedDigits(values.appleId),
    bundleId: values.bundleId.trim(), storeUrl: values.storeUrl.trim(), notes: values.notes.trim(),
  };
}
function appStoreListingError(value: string, appleId: string) {
  if (!value.trim()) return "";
  try {
    const url = new URL(value.trim());
    const match = /^\/(?:[A-Za-z]{2}\/)?app\/(?:[^/?#]+\/)?id([1-9][0-9]{0,19})\/?$/.exec(url.pathname);
    if (url.protocol !== "https:" || url.hostname !== "apps.apple.com" || url.port || url.username || url.password || url.hash || !match) {
      return "نشانی رسمی برنامه با قالب https://apps.apple.com/…/id1234567890 وارد کنید.";
    }
    try {
      if (url.pathname.split("/").some((segment) => /[\/\\\u0000-\u0020\u007F]/.test(decodeURIComponent(segment)))) {
        return "مسیر نشانی App Store معتبر نیست؛ پیوند صفحهٔ برنامه را دوباره کپی کنید.";
      }
    } catch { return "مسیر نشانی App Store معتبر نیست؛ پیوند صفحهٔ برنامه را دوباره کپی کنید."; }
    if ([...url.searchParams.keys()].some((key) => !["l", "platform", "mt"].includes(key))
      || ["l", "platform", "mt"].some((key) => url.searchParams.getAll(key).length > 1)
      || (url.searchParams.has("l") && !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(url.searchParams.get("l")!))
      || (url.searchParams.has("platform") && !["iphone", "ipad", "mac", "appletv", "applewatch", "applevisionpro"].includes(url.searchParams.get("platform")!))
      || (url.searchParams.has("mt") && url.searchParams.get("mt") !== "8")) {
      return "پارامترهای نشانی App Store معتبر نیست؛ از پیوند رسمی صفحهٔ برنامه استفاده کنید.";
    }
    if (normalizedDigits(appleId) && match[1] !== normalizedDigits(appleId)) return "شناسهٔ داخل نشانی فروشگاه باید با Apple ID برنامه یکسان باشد.";
    return "";
  } catch {
    return "نشانی رسمی و کامل برنامه در apps.apple.com را وارد کنید.";
  }
}

function AppleForm({ initial, onSaved, onChange }: {
  initial: AppleSettings; onSaved: () => void; onChange: () => void;
}) {
  const { token, admin, invalidate } = useAuth();
  const [values, setValues] = useState<AppleValues>(() => editableValues(initial));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const id = useId();
  const original = editableValues(initial);
  const body = canonicalValues(values);
  const dirty = JSON.stringify(body) !== JSON.stringify(canonicalValues(original));
  const appleIdValid = !body.appleId || /^[1-9][0-9]{0,19}$/.test(body.appleId);
  const bundleIdValid = !body.bundleId || /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(body.bundleId);
  const listingError = appStoreListingError(body.storeUrl, body.appleId);
  const valid = appleIdValid && bundleIdValid && !listingError;

  function change<K extends keyof AppleValues>(key: K, value: AppleValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value })); setError(""); onChange();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (admin?.role !== "owner" || running.current || !dirty || !valid) return;
    running.current = true; setPending(true); setError("");
    try {
      await request<{ settings: AppleSettings }>("/v1/admin/bom/apple", { token, method: "PATCH", body });
      onSaved(); notifyAdminDataChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) invalidate();
      else setError(e instanceof Error ? e.message : "ذخیرهٔ مشخصات App Store انجام نشد. دوباره تلاش کنید.");
    } finally { running.current = false; setPending(false); }
  }

  return <form className="bom-google-form panel" onSubmit={submit}>
    <div className="panel-heading"><h2>مشخصات حساب و برنامهٔ iOS</h2>{initial.updatedAt && <span className="bom-settings-date">آخرین بروزرسانی <ListDate value={initial.updatedAt} /></span>}</div>
    <fieldset disabled={pending} className="bom-form-fields"><div className="bom-form-grid bom-google-fields">
      <label className="field">نام توسعه‌دهنده<input value={values.developerName} onChange={(e) => change("developerName", e.target.value)} maxLength={160} /></label>
      <label className="field">نوع حساب<select value={values.accountType} onChange={(e) => change("accountType", e.target.value as AppleValues["accountType"])}><option value="">ثبت نشده</option><option value="personal">شخصی</option><option value="organization">سازمانی</option></select></label>
      <label className="field">وضعیت ثبت حساب<select value={values.registrationStatus} onChange={(e) => change("registrationStatus", e.target.value as AppleValues["registrationStatus"])}><option value="">ثبت نشده</option><option value="pending">در انتظار تأیید</option><option value="registered">ثبت شده</option></select></label>
      <label className="field">مسیر انتشار<select value={values.releaseTrack} onChange={(e) => change("releaseTrack", e.target.value as AppleValues["releaseTrack"])}><option value="">ثبت نشده</option><option value="internal">TestFlight داخلی</option><option value="external">TestFlight خارجی</option><option value="production">انتشار عمومی در App Store</option></select></label>
      <label className="field">شناسهٔ عددی برنامه (Apple ID)<input dir="ltr" inputMode="numeric" value={values.appleId} onChange={(e) => change("appleId", e.target.value)} maxLength={20} aria-invalid={!appleIdValid || undefined} aria-describedby={`${id}-apple-id-hint`} autoComplete="off" placeholder="1234567890" /><span id={`${id}-apple-id-hint`} className={"field-hint" + (!appleIdValid ? " danger-text" : "")}>{appleIdValid ? "شناسهٔ عددی برنامه در App Store Connect" : "شناسهٔ برنامه را با ۱ تا ۲۰ رقم و بدون صفر در ابتدای آن وارد کنید."}</span></label>
      <label className="field">شناسهٔ باندل (Bundle ID)<input dir="ltr" value={values.bundleId} onChange={(e) => change("bundleId", e.target.value)} maxLength={255} aria-invalid={!bundleIdValid || undefined} aria-describedby={`${id}-bundle-hint`} autoComplete="off" placeholder="app.lyzana.mobile" /><span id={`${id}-bundle-hint`} className={"field-hint" + (!bundleIdValid ? " danger-text" : "")}>{bundleIdValid ? "شناسهٔ ثبت‌شدهٔ برنامهٔ iOS" : "شناسهٔ باندل را با قالبی مانند app.lyzana.mobile وارد کنید."}</span></label>
      <label className="field bom-form-full">نشانی صفحهٔ برنامه در App Store<input dir="ltr" type="url" value={values.storeUrl} onChange={(e) => change("storeUrl", e.target.value)} maxLength={2048} aria-invalid={Boolean(listingError) || undefined} aria-describedby={`${id}-listing-hint`} autoComplete="off" placeholder="https://apps.apple.com/us/app/lyzana/id1234567890" /><span id={`${id}-listing-hint`} className={"field-hint" + (listingError ? " danger-text" : "")}>{listingError || "نشانی صفحهٔ همین برنامه؛ شناسهٔ انتهای لینک با Apple ID تطبیق داده می‌شود."}</span></label>
      <label className="field bom-form-full">یادداشت<textarea rows={4} value={values.notes} onChange={(e) => change("notes", e.target.value)} maxLength={4000} /></label>
    </div></fieldset>
    <div className="bom-google-footer">{error && <Notice>{error}</Notice>}<div className="form-actions">
      <button type="button" className="button button-outline" disabled={!dirty || pending} onClick={() => { setValues(original); setError(""); onChange(); }}>انصراف از تغییرات</button>
      <button type="submit" className="button button-primary" disabled={pending || !dirty || !valid}>{pending ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}{pending ? "در حال ذخیره…" : "ذخیرهٔ مشخصات"}</button>
    </div></div>
  </form>;
}

function AppleContents({ refresh }: { refresh: number }) {
  const { data, loading, error, reload } = useApi<{ settings: AppleSettings }>("/v1/admin/bom/apple", refresh);
  const [saved, setSaved] = useState(false);
  return <div className="bom-ledger" dir="rtl">
    <div className="bom-ledger-heading"><div className="bom-ledger-title"><span><AppStoreIcon size={28} /></span><div><h2>حساب اپل و انتشار</h2><p>مشخصات App Store Connect و وضعیت انتشار در TestFlight و App Store</p></div></div></div>
    {saved && <Notice success>مشخصات App Store ذخیره شد.</Notice>}
    {loading ? <Loading /> : error ? <div className="bom-panel-error"><Notice>{error}</Notice><button type="button" className="button button-outline" onClick={reload}>تلاش دوباره</button></div> : data && <div className="bom-google-layout">
      <AppleForm initial={data.settings} onSaved={() => setSaved(true)} onChange={() => setSaved(false)} />
      <aside className="bom-google-context"><ShieldCheck size={25} strokeWidth={1.5} aria-hidden="true" /><h3>پروندهٔ نسخهٔ iOS</h3><p>مشخصات حساب توسعه‌دهنده، شناسهٔ برنامه و مسیر انتشار را برای اتصال آینده ثبت کنید.</p>
        {data.settings.storeUrl && !appStoreListingError(data.settings.storeUrl, data.settings.appleId) && <a className="button button-outline" href={data.settings.storeUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />صفحهٔ برنامه در App Store</a>}
        <p className="bom-form-hint">هزینهٔ عضویت و انتشار در دفتر هزینه‌های App Store ثبت می‌شوند.</p>
      </aside>
    </div>}
  </div>;
}

export function BomAppleSettings({ refresh }: { refresh: number }) {
  const { admin } = useAuth();
  return admin?.role === "owner" ? <AppleContents refresh={refresh} /> : <div className="bom-ledger"><Notice>مشاهده و مدیریت اطلاعات مالی به دسترسی مدیر اصلی نیاز دارد.</Notice></div>;
}
