import { Activity, ArrowDownLeft, ArrowUpRight, CalendarDays, Coins, Download, HandCoins, Link2, ReceiptText, Wallet } from "lucide-react";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, notifyAdminDataChanged, request } from "../api";
import { useAuth } from "../auth";
import { bomDate, bomMoney, bomMonth, bomTimestamp, currencyNames, tehranToday, type BomCurrency } from "../components/bom-format";
import { Empty, Loading, Notice, Pagination, SearchBox, useApi, usePageBounds, useSearch } from "../components/ui";
import { number } from "../format";
import type { PageData } from "../types";

type Period = { from: string; to: string };
type Totals = { currency: BomCurrency; revenue: string; expenses: string; funding: string; net: string; cashNet: string };
type Category = { currency: BomCurrency; group: string; total: string };
type Monthly = Pick<Totals, "currency" | "revenue" | "expenses" | "funding"> & { month: string };
type Overview = { totals: Totals[]; categories: Category[]; monthly: Monthly[]; api: { calls: number; unpriced: number } };
type ApiCall = {
  id: string; generationId: string | null; occurredAt: string; model: string; provider: string | null;
  status: "completed" | "failed" | "unknown"; inputTokens: number | null; outputTokens: number | null; costUsd: string | null;
};
type Usage = PageData<ApiCall> & {
  configured: boolean;
  summary: { calls: number; unpriced: number; costUsd: string; inputTokens: number; outputTokens: number };
  daily: { day: string; costUsd: string; calls: number }[];
  models: { model: string; costUsd: string; calls: number }[];
};

const costLabels: Record<string, string> = {
  api: "هزینهٔ OpenRouter", server: "سرور و VPS", maintenance: "نگهداری", google: "Google Play", apple: "App Store", domain: "دامنه و خدمات",
};
const callStatus: Record<ApiCall["status"], string> = { completed: "تکمیل‌شده", failed: "ناموفق", unknown: "نامشخص" };

function currentMonth(): Period {
  const to = tehranToday();
  return { from: `${to.slice(0, 7)}-01`, to };
}

function useBomPeriod() {
  const [period, setPeriod] = useState<Period>(currentMonth);
  const [draft, setDraft] = useState(period);
  return {
    period, draft, setDraft,
    apply(next = draft) { setPeriod(next); setDraft(next); },
  };
}

function periodParams(period: Period) {
  const params = new URLSearchParams();
  if (period.from) params.set("from", period.from);
  if (period.to) params.set("to", period.to);
  return params;
}

function PeriodToolbar({ control, children }: { control: ReturnType<typeof useBomPeriod>; children?: ReactNode }) {
  const invalid = Boolean(control.draft.from && control.draft.to && control.draft.from > control.draft.to);
  return <section className="panel bom-period" aria-label="بازهٔ گزارش مالی">
    <form className="bom-period-form" onSubmit={(event) => { event.preventDefault(); if (!invalid) control.apply(); }}>
      <CalendarDays size={20} aria-hidden="true" />
      <label className="list-field"><span>از تاریخ</span><input type="date" aria-invalid={invalid || undefined} value={control.draft.from} onChange={(event) => control.setDraft({ ...control.draft, from: event.target.value })} /></label>
      <label className="list-field"><span>تا تاریخ</span><input type="date" aria-invalid={invalid || undefined} value={control.draft.to} onChange={(event) => control.setDraft({ ...control.draft, to: event.target.value })} /></label>
      <button className="button button-primary" type="submit" disabled={invalid}>اعمال بازه</button>
      <button className="button button-outline" type="button" onClick={() => control.apply(currentMonth())}>این ماه</button>
      <button className="button button-outline" type="button" onClick={() => control.apply({ from: "", to: "" })}>تمام دوره‌ها</button>
    </form>
    {children}
    {invalid && <Notice>تاریخ شروع باید پیش از تاریخ پایان یا برابر با آن باشد.</Notice>}
  </section>;
}

function FinancialFigure({ title, value, currency, icon: Icon }: {
  title: string; value: string; currency: BomCurrency; icon: typeof Wallet;
}) {
  return <article className="panel bom-figure">
    <span className="bom-figure-icon"><Icon size={20} strokeWidth={1.7} aria-hidden="true" /></span>
    <h3>{title}</h3><div><strong><bdi>{bomMoney(value)}</bdi></strong><span>{currencyNames[currency]}</span></div>
  </article>;
}

function ChartColumns({ points, currency, paired }: {
  points: { id: string; label: string; title: string; value: string; second?: string }[]; currency: BomCurrency; paired?: boolean;
}) {
  const max = points.reduce((largest, point) => Math.max(largest, Number(point.value), Number(point.second ?? "0")), 0);
  const percentage = (amount: string) => max && Number(amount) > 0 ? Math.max(2, Number(amount) / max * 100) : 0;
  return <div className="bom-chart-scroll" tabIndex={0} role="region" aria-label={paired ? "نمودار هزینه و درآمد" : "نمودار هزینهٔ روزانه"}>
    <ul className="bom-chart-columns" role="list" aria-label={currencyNames[currency]}>
      {points.map((point) => <li key={point.id}>
        <div className="bom-chart-bars" aria-hidden="true" title={point.title}>
          <span className="bom-chart-cost" style={{ height: `${percentage(point.value)}%` }} />
          {paired && <span className="bom-chart-revenue" style={{ height: `${percentage(point.second ?? "0")}%` }} />}
        </div>
        <span aria-hidden="true">{point.label}</span><span className="sr-only">{point.title}</span>
      </li>)}
    </ul>
  </div>;
}

function Breakdown({ items }: { items: { key: string; label: string; cost: string; count?: number; action?: () => void }[] }) {
  const max = items.reduce((largest, item) => Math.max(largest, Number(item.cost)), 0);
  return <ul className="bom-breakdown" role="list">
    {items.map((item) => {
      const ratio = max ? Number(item.cost) / max * 100 : 0;
      const body = <><bdi className="bom-breakdown-label">{item.label}</bdi><span>{item.count !== undefined ? `${number(item.count)} فراخوانی` : ""}</span><strong><bdi>{bomMoney(item.cost)}</bdi></strong></>;
      return <li key={item.key}>
        {item.action ? <button type="button" className="bom-breakdown-row" title="فیلتر بر اساس این مدل" onClick={item.action}>{body}</button> : <div className="bom-breakdown-row">{body}</div>}
        <span className="bom-breakdown-track" aria-hidden="true"><i style={{ width: `${ratio}%` }} /></span>
      </li>;
    })}
  </ul>;
}

function FetchState({ loading, error, reload, children }: { loading: boolean; error: string; reload: () => void; children: ReactNode }) {
  if (loading) return <Loading />;
  if (error) return <div className="panel bom-error"><Notice>{error}</Notice><button className="button button-outline" type="button" onClick={reload}>تلاش دوباره</button></div>;
  return children;
}

function MonthlyAmounts({ months, currency }: { months: Monthly[]; currency: BomCurrency }) {
  if (!months.length) return null;
  return <details className="panel bom-monthly-table">
    <summary>ریز مبالغ ماهانه · {currencyNames[currency]}</summary>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="ریز مبالغ ماهانه">
      <table className="data-table"><caption className="sr-only">ریز مبالغ ماهانه</caption><thead><tr>
        <th scope="col">ماه میلادی</th><th scope="col">هزینه</th><th scope="col">درآمد</th><th scope="col">تأمین سرمایه</th>
      </tr></thead><tbody>{months.map((month) => <tr key={month.month}>
        <th scope="row" className="row-title"><time dateTime={month.month}>{bomMonth(month.month)}</time></th>
        <td><bdi>{bomMoney(month.expenses)}</bdi></td><td><bdi>{bomMoney(month.revenue)}</bdi></td><td><bdi>{bomMoney(month.funding)}</bdi></td>
      </tr>)}</tbody></table>
    </div>
  </details>;
}

export function BomOverall({ refresh }: { refresh: number }) {
  const control = useBomPeriod();
  const [currency, setCurrency] = useState<BomCurrency>("USD");
  const remote = useApi<Overview>(`/v1/admin/bom/summary?${periodParams(control.period)}`, refresh);
  const currencies = remote.data?.totals.map((total) => total.currency) ?? [];
  const totals = remote.data?.totals.find((total) => total.currency === currency) ?? remote.data?.totals[0];
  const activeCurrency = totals?.currency;
  const monthly = remote.data?.monthly.filter((item) => item.currency === activeCurrency) ?? [];
  const groups = remote.data?.categories.filter((item) => item.currency === activeCurrency) ?? [];

  return <section className="bom-stack" aria-labelledby="bom-overall-heading">
    <div className="bom-section-heading"><h2 id="bom-overall-heading">جمع هزینه‌ها و درآمدها</h2><p>جمع هر واحد پول جداگانه محاسبه می‌شود.</p></div>
    <PeriodToolbar control={control} />
    <FetchState {...remote}>{remote.data && <>
      {remote.data.api.unpriced > 0 && <Notice>{number(remote.data.api.unpriced)} از {number(remote.data.api.calls)} فراخوانی API هنوز مبلغ قطعی ندارد.</Notice>}
      {totals ? <>
        <div className="bom-currencies" role="group" aria-label="واحد پول گزارش">{currencies.map((code) => <button key={code} type="button" aria-pressed={activeCurrency === code} onClick={() => setCurrency(code)} className="button button-outline">{currencyNames[code]} <bdi>{code}</bdi></button>)}</div>
        <div className="bom-figures">
          <FinancialFigure title="درآمد" value={totals.revenue} currency={totals.currency} icon={ArrowDownLeft} />
          <FinancialFigure title="هزینه" value={totals.expenses} currency={totals.currency} icon={ArrowUpRight} />
          <FinancialFigure title="خالص دوره" value={totals.net} currency={totals.currency} icon={Wallet} />
          <FinancialFigure title="تأمین سرمایه" value={totals.funding} currency={totals.currency} icon={HandCoins} />
        </div>
        <div className="bom-charts">
          <section className="panel bom-chart-card">
            <header><h3>هزینه و درآمد ماهانه</h3><span>{currencyNames[totals.currency]}</span></header>
            <div className="bom-chart-legend"><span><i /> هزینه</span><span><i /> درآمد</span></div>
            {monthly.length > 0 ? <ChartColumns paired currency={totals.currency} points={monthly.map((month) => ({
              id: month.month, label: bomMonth(month.month), value: month.expenses, second: month.revenue,
              title: `${bomMonth(month.month)}، هزینه ${bomMoney(month.expenses)}، درآمد ${bomMoney(month.revenue)}`,
            }))} /> : <Empty title="سابقهٔ ماهانه‌ای ثبت نشده است" />}
          </section>
          <section className="panel bom-chart-card">
            <header><h3>تفکیک هزینه‌ها</h3><span>{currencyNames[totals.currency]}</span></header>
            {groups.length > 0 ? <Breakdown items={groups.map((item) => ({ key: item.group, label: costLabels[item.group] || item.group, cost: item.total }))} /> : <Empty title="هزینه‌ای در این واحد پول ثبت نشده است" />}
            <div className="bom-net-with-funding"><span>خالص با تأمین سرمایه</span><strong><bdi>{bomMoney(totals.cashNet)}</bdi> {currencyNames[totals.currency]}</strong></div>
          </section>
        </div>
        <MonthlyAmounts months={monthly} currency={totals.currency} />
      </> : <div className="panel"><Empty title="تراکنشی در این بازه ثبت نشده است" description="از بخش‌های هزینه، درآمد و تأمین سرمایه برای ثبت مبالغ استفاده کنید." /></div>}
    </>}</FetchState>
  </section>;
}

function exportCalls(rows: ApiCall[]) {
  const cell = (value: string | number | null) => `"${String(value ?? "").replace(/^\s*[=+@-]/, "'$&").replace(/"/g, '""')}"`;
  const columns = ["date", "generation_id", "model", "provider", "status", "input_tokens", "output_tokens", "cost_usd"];
  const content = [columns, ...rows.map((row) => [row.occurredAt, row.generationId, row.model, row.provider, row.status, row.inputTokens, row.outputTokens, row.costUsd])];
  const url = URL.createObjectURL(new Blob(["\uFEFF", content.map((row) => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `lyzana-openrouter-${tehranToday()}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BomApiUsage({ refresh }: { refresh: number }) {
  const { token, invalidate } = useAuth();
  const control = useBomPeriod();
  const { search, setSearch, query } = useSearch();
  const [generationId, setGenerationId] = useState("");
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const filter = `${control.period.from}|${control.period.to}|${query}`;
  const [paging, setPaging] = useState({ filter, page: 1 });
  const page = paging.filter === filter ? paging.page : 1;
  const setPage = useCallback((next: number) => setPaging({ filter, page: next }), [filter]);
  const params = periodParams(control.period);
  if (query) params.set("q", query);
  params.set("page", String(page));
  params.set("pageSize", "15");
  const remote = useApi<Usage>(`/v1/admin/bom/api-usage?${params}`, refresh);
  usePageBounds(remote.data, page, setPage);

  async function importGeneration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (importing || !remote.data?.configured || !generationId.trim()) return;
    setImporting(true);
    setFeedback(null);
    try {
      await request<{ item: ApiCall }>("/v1/admin/bom/api-usage/import", { token, method: "POST", body: { generationId: generationId.trim() } });
      setGenerationId("");
      setFeedback({ success: true, message: "فراخوانی ثبت شد. تاریخ ثبت را در بازهٔ گزارش بررسی کنید." });
      notifyAdminDataChanged();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) invalidate();
      else setFeedback({ success: false, message: error instanceof Error ? error.message : "ثبت فراخوانی انجام نشد." });
    } finally { setImporting(false); }
  }

  return <section className="bom-stack" aria-labelledby="bom-api-heading">
    <div className="bom-section-heading"><h2 id="bom-api-heading">هزینهٔ OpenRouter</h2><p>هزینهٔ اعلام‌شدهٔ هر فراخوانی به دلار آمریکا</p></div>
    <PeriodToolbar control={control}><SearchBox value={search} onChange={setSearch} placeholder="جستجو بر اساس مدل، ارائه‌دهنده یا شناسه" /></PeriodToolbar>
    {feedback && <Notice success={feedback.success}>{feedback.message}</Notice>}
    <FetchState {...remote}>{remote.data && <>
      <section className="panel bom-import">
        <div><h3>دریافت فراخوانی با شناسه</h3><p>{remote.data.configured ? "شناسهٔ ثبت‌شده در OpenRouter را وارد کنید." : "برای دریافت هزینه، کلید OpenRouter باید روی سرور پیکربندی شود."}</p></div>
        <form className="bom-import-form" onSubmit={importGeneration}>
          <label className="list-field"><span>شناسهٔ فراخوانی</span><input type="text" dir="ltr" value={generationId} onChange={(event) => setGenerationId(event.target.value)} maxLength={204} placeholder="gen-…" disabled={!remote.data.configured || importing} required /></label>
          <button type="submit" className="button button-outline" disabled={!remote.data.configured || importing || !generationId.trim()}><Link2 size={16} aria-hidden="true" />{importing ? "در حال دریافت…" : "دریافت هزینه"}</button>
        </form>
      </section>
      <div className="bom-figures">
        <FinancialFigure title="هزینهٔ قطعی" value={remote.data.summary.costUsd} currency="USD" icon={Coins} />
        <article className="panel bom-figure"><span className="bom-figure-icon"><Activity size={20} aria-hidden="true" /></span><h3>فراخوانی‌ها</h3><div><strong>{number(remote.data.summary.calls)}</strong></div></article>
        <article className="panel bom-figure"><span className="bom-figure-icon"><ArrowDownLeft size={20} aria-hidden="true" /></span><h3>توکن ورودی</h3><div><strong>{number(remote.data.summary.inputTokens)}</strong></div></article>
        <article className="panel bom-figure"><span className="bom-figure-icon"><ArrowUpRight size={20} aria-hidden="true" /></span><h3>توکن خروجی</h3><div><strong>{number(remote.data.summary.outputTokens)}</strong></div></article>
      </div>
      {remote.data.summary.unpriced > 0 && <Notice>{number(remote.data.summary.unpriced)} فراخوانی مبلغ گزارش‌شده ندارد.</Notice>}
      <div className="bom-charts">
        <section className="panel bom-chart-card"><header><h3>هزینهٔ روزانه</h3><span>USD</span></header>
          {remote.data.daily.length ? <ChartColumns currency="USD" points={remote.data.daily.map((day) => ({
            id: day.day, value: day.costUsd, label: bomDate(day.day).split(" ").slice(0, 2).join(" "),
            title: `${bomDate(day.day)}، ${bomMoney(day.costUsd)} دلار، ${number(day.calls)} فراخوانی`,
          }))} /> : <Empty title="داده‌ای برای نمودار روزانه وجود ندارد" />}
        </section>
        <section className="panel bom-chart-card"><header><h3>هزینه به تفکیک مدل</h3><span>USD</span></header>
          {remote.data.models.length ? <Breakdown items={remote.data.models.map((item) => ({ key: item.model, label: item.model, cost: item.costUsd, count: item.calls, action: () => setSearch(item.model) }))} /> : <Empty title="مدلی در این بازه ثبت نشده است" />}
        </section>
      </div>
      <section className="panel bom-call-log" aria-label="فهرست فراخوانی‌های OpenRouter">
        <div className="panel-heading"><h3>فهرست فراخوانی‌ها</h3><button className="button button-outline" type="button" disabled={!remote.data.items.length} onClick={() => remote.data && exportCalls(remote.data.items)}><Download size={15} aria-hidden="true" />خروجی این صفحه</button></div>
        {remote.data.items.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="جدول فراخوانی‌ها">
          <table className="data-table"><caption className="sr-only">فراخوانی‌های OpenRouter</caption><thead><tr><th scope="col">مدل و شناسه</th><th scope="col">زمان تهران</th><th scope="col">وضعیت</th><th scope="col">توکن ورودی / خروجی</th><th scope="col">هزینه به دلار</th></tr></thead>
            <tbody>{remote.data.items.map((row) => <tr key={row.id}>
              <th scope="row" className="row-title"><div className="bom-call-model"><bdi>{row.model}</bdi><small><bdi>{[row.provider, row.generationId].filter(Boolean).join(" · ") || "—"}</bdi></small></div></th>
              <td><time className="list-date" dateTime={row.occurredAt}><CalendarDays size={14} aria-hidden="true" />{bomTimestamp(row.occurredAt)}</time></td><td><span className={`bom-call-status bom-call-${row.status}`}>{callStatus[row.status]}</span></td>
              <td>{row.inputTokens === null ? "—" : number(row.inputTokens)} / {row.outputTokens === null ? "—" : number(row.outputTokens)}</td>
              <td>{row.costUsd === null ? "نامشخص" : <bdi>{bomMoney(row.costUsd)}</bdi>}</td>
            </tr>)}</tbody>
          </table>
        </div> : <Empty title="فراخوانی‌ای در این بازه ثبت نشده است" />}
        <Pagination page={remote.data.page} total={remote.data.total} pageSize={remote.data.pageSize} onChange={setPage} />
      </section>
    </>}</FetchState>
  </section>;
}
