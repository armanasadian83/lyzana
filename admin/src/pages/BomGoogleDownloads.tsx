import { CalendarDays, ChartNoAxesColumn, ExternalLink, Upload } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ApiError, request } from "../api";
import { useAuth } from "../auth";
import { AppStoreIcon } from "../components/AppStoreIcon";
import { bomMonth, bomTimestamp } from "../components/bom-format";
import { GooglePlayIcon } from "../components/GooglePlayIcon";
import { Loading, Notice, useApi } from "../components/ui";
import { number } from "../format";
import "./BomGoogleDownloads.css";

type DailyInstall = { date: string; installs: number };
type Downloads = { daily: DailyInstall[]; lastImportedAt: string | null } & (
  { packageName: string; appleId?: never } | { appleId: string; packageName?: never }
);
type Point = { key: string; label: string; tick: string; total: number | null; coverage?: { days: number; expected: number } };

const stores = {
  google: {
    endpoint: "/v1/admin/bom/google/downloads", name: "Google Play", id: "packageName", Icon: GooglePlayIcon,
    heading: "نصب کاربران در", action: "نصب", measure: "نصب کاربر", tableLabel: "نصب کاربران",
  },
  apple: {
    endpoint: "/v1/admin/bom/apple/downloads", name: "App Store", id: "appleId", Icon: AppStoreIcon,
    heading: "دانلود برنامه در", action: "دانلود", measure: "دانلود", tableLabel: "دانلود برنامه",
  },
} as const;
type Store = keyof typeof stores;

const maxFileSize = 512 * 1024;
const periods = [30, 60, 90] as const;
const dateFormat = new Intl.DateTimeFormat("fa-IR-u-ca-gregory", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const dateTick = new Intl.DateTimeFormat("fa-IR-u-ca-gregory", { month: "numeric", day: "numeric", timeZone: "UTC" });
const average = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });

const reportDate = (key: string) => new Date(`${key}T00:00:00Z`);
const dateKey = (date: Date) => date.toISOString().slice(0, 10);

function dailyPoints(rows: DailyInstall[], end: string, days: number): Point[] {
  const amounts = new Map(rows.map(({ date, installs }) => [date, installs]));
  const last = reportDate(end).getUTCDate();
  return Array.from({ length: days }, (_, index) => {
    const date = reportDate(end);
    date.setUTCDate(last - days + index + 1);
    const key = dateKey(date);
    return { key, label: dateFormat.format(date), tick: dateTick.format(date), total: amounts.get(key) ?? null };
  });
}

function monthlyPoints(rows: DailyInstall[], end: string): Point[] {
  const totals = new Map<string, { total: number; days: number }>();
  for (const { date, installs } of rows) {
    const month = date.slice(0, 7);
    const previous = totals.get(month) ?? { total: 0, days: 0 };
    totals.set(month, { total: previous.total + installs, days: previous.days + 1 });
  }
  const latest = reportDate(end);
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(latest);
    date.setUTCDate(1);
    date.setUTCMonth(latest.getUTCMonth() - 11 + index);
    const key = dateKey(date).slice(0, 7);
    const month = totals.get(key);
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    return {
      key, label: bomMonth(key), tick: number(Number(key.slice(5))), total: month?.total ?? null,
      coverage: { days: month?.days ?? 0, expected: index === 11 ? latest.getUTCDate() : date.getUTCDate() },
    };
  });
}

function pointTitle(point: Point, measure: string) {
  const count = point.total === null ? "داده‌ای ثبت نشده است" : `${number(point.total)} ${measure}`;
  const coverage = point.coverage ? `، ${number(point.coverage.days)} از ${number(point.coverage.expected)} روز ثبت‌شده` : "";
  return `${point.label}، ${count}${coverage}`;
}

function StoreChart({ store, points, monthly = false }: { store: Store; points: Point[]; monthly?: boolean }) {
  const { action, measure } = stores[store];
  const title = `روند ${action} ${monthly ? "ماهانه" : "روزانه"}`;
  const maximum = points.reduce((largest, { total }) => Math.max(largest, total ?? 0), 0);
  const step = Math.max(1, Math.ceil(maximum / 2));
  const upper = step * 2;
  return <section className="panel bom-play-chart" aria-label={title} data-monthly={monthly || undefined}>
    <header>
      <h3>{title}</h3>
      <span>{monthly ? "۱۲ ماه میلادی تا آخرین روز گزارش" : `${measure} به تفکیک روز`}</span>
    </header>
    {points.length ? <>
    <div className="bom-play-plot" dir="ltr">
      <div className="bom-play-scale" aria-hidden="true"><span>{number(upper)}</span><span>{number(step)}</span><span>۰</span></div>
      <div className="bom-play-chart-scroll" role="region" dir="rtl" aria-label={`${title}، قابل پیمایش افقی`} tabIndex={0}>
        <ol className="bom-play-bars" dir="ltr" aria-hidden="true" style={{ "--play-days": points.length } as CSSProperties}>
          {points.map((point, index) => {
            const state = point.total === null ? "missing" : point.total === 0 ? "zero" : "reported";
            const showTick = monthly || index === points.length - 1 || (index % 7 === 0 && index < points.length - 3);
            return <li key={point.key} dir="rtl" title={pointTitle(point, measure)}>
              <div className="bom-play-bar-slot">
                <span
                  className={`bom-play-mark bom-play-${state}`}
                  data-partial={point.coverage ? point.coverage.days < point.coverage.expected : undefined}
                  style={state === "reported" ? { height: `${(point.total ?? 0) / upper * 100}%` } : undefined}
                />
              </div>
              <span className="bom-play-tick">{showTick ? point.tick : ""}</span>
            </li>;
          })}
        </ol>
      </div>
    </div>
    <div className="bom-play-legend">
      <span><i className="bom-play-reported" /> {action} ثبت‌شده</span>
      <span><i className="bom-play-zero" /> صفرِ گزارش‌شده</span>
      <span><i className="bom-play-missing" /> دادهٔ موجود نیست</span>
      {monthly && <span><i className="bom-play-reported" data-partial="true" /> پوشش ناقص ماه</span>}
    </div>
    </> : <div className="bom-play-chart-empty"><span>در انتظار گزارش {action}</span></div>}
  </section>;
}

function StoreReportTable({ store, points, monthly = false }: { store: Store; points: Point[]; monthly?: boolean }) {
  const { measure, tableLabel } = stores[store];
  return <div className="table-scroll">
    <table className="data-table bom-play-data-table">
      <caption>{tableLabel} به تفکیک {monthly ? "ماه میلادی" : "روز"}</caption>
      <thead><tr><th scope="col">{monthly ? "ماه میلادی" : "تاریخ میلادی"}</th><th scope="col">تعداد {measure}</th>{monthly && <th scope="col">روزهای ثبت‌شده</th>}</tr></thead>
      <tbody>{[...points].reverse().map((point) => <tr key={point.key}>
        <th className="row-title" scope="row"><time dateTime={point.key}>{point.label}</time></th>
        <td>{point.total === null ? "داده‌ای ثبت نشده است" : number(point.total)}</td>
        {point.coverage && <td>{number(point.coverage.days)} از {number(point.coverage.expected)}</td>}
      </tr>)}</tbody>
    </table>
  </div>;
}

async function decodeCsv(file: File) {
  if (file.size > maxFileSize) throw new Error("حجم فایل CSV باید حداکثر ۵۱۲ کیلوبایت باشد.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  let csv: string;
  try {
    csv = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw new Error("فایل CSV را با کدگذاری UTF-8 یا UTF-16 دارای BOM انتخاب کنید.");
  }
  if (!csv.trim() || csv.includes("\0")) throw new Error("فایل CSV خالی است یا قالب متنی معتبری ندارد.");
  if (new TextEncoder().encode(csv).byteLength > maxFileSize) throw new Error("حجم متن CSV باید حداکثر ۵۱۲ کیلوبایت باشد.");
  return csv;
}

function ImportDownloads({ token, enabled, needsPackage, onImported }: {
  token: string; enabled: boolean; needsPackage: boolean; onImported: () => void;
}) {
  const { invalidate } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState<{ text: string; success: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);

  useEffect(() => () => { upload.current?.abort(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || !file || !token || upload.current) return;
    const controller = new AbortController();
    upload.current = controller;
    setUploading(true);
    setMessage(null);
    try {
      const csv = await decodeCsv(file);
      if (controller.signal.aborted) return;
      const { imported } = await request<{ imported: number }>(`${stores.google.endpoint}/import`, { token, method: "POST", body: { csv }, signal: controller.signal });
      if (controller.signal.aborted) return;
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      setMessage({ success: true, text: `گزارش ${number(imported)} روز از Google Play ثبت شد.` });
      onImported();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) invalidate();
      else setMessage({ success: false, text: error instanceof Error ? error.message : "ثبت فایل CSV انجام نشد." });
    } finally {
      upload.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  }

  return <section className="panel bom-play-import">
    <div>
      <h3>ورود گزارش نصب ماهانه</h3>
      <p>خروجی کلی <bdi>Statistics → Installs</bdi> را از <bdi>Play Console</bdi> به‌صورت CSV وارد کنید.</p>
      {needsPackage && <p className="bom-play-package-hint">ابتدا نام بستهٔ برنامه را در بخش «حساب گوگل و انتشار» در پایین صفحه ذخیره کنید.</p>}
      <a href="https://support.google.com/googleplay/android-developer/answer/6135870?hl=en" target="_blank" rel="noreferrer">راهنمای دریافت گزارش <ExternalLink size={12} aria-hidden="true" /></a>
    </div>
    <form onSubmit={submit} aria-busy={uploading}>
      <label className="list-field"><span>فایل گزارش CSV</span><input ref={inputRef} type="file" accept=".csv,text/csv" disabled={!enabled || uploading} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(null); }} /></label>
      <button className="button button-primary" type="submit" disabled={!enabled || !file || !token || uploading}>
        <Upload size={15} aria-hidden="true" />{uploading ? "در حال ثبت…" : "ثبت گزارش"}
      </button>
    </form>
    {message && <Notice success={message.success}>{message.text}</Notice>}
  </section>;
}

const connectionStatus = {
  checking: "در حال دریافت وضعیت",
  pending: "در انتظار راه‌اندازی اتصال",
  reported: "گزارش دانلود دریافت شده است",
  unavailable: "وضعیت گزارش در دسترس نیست",
} as const;

function AppleConnection({ state }: { state: keyof typeof connectionStatus }) {
  return <section className="panel bom-play-import bom-play-connection">
    <div>
      <h3>اتصال به <bdi>App Store Connect</bdi></h3>
      <p>{state === "reported" ? "داده‌های ثبت‌شدهٔ دانلود در نمودارهای زیر نمایش داده می‌شوند." : "پس از راه‌اندازی اتصال، گزارش دانلود برنامه در این بخش نمایش داده می‌شود."}</p>
      <a href="https://appstoreconnect.apple.com/" target="_blank" rel="noreferrer">باز کردن <bdi>App Store Connect</bdi> <ExternalLink size={12} aria-hidden="true" /></a>
    </div>
    <span className="bom-play-connection-status" data-reported={state === "reported" || undefined}>{connectionStatus[state]}</span>
  </section>;
}

function DownloadsDashboard({ store, refresh, token }: { store: Store; refresh: number; token: string }) {
  const feed = stores[store];
  const { data, loading, error, reload } = useApi<Downloads>(feed.endpoint, refresh);
  const [snapshot, setSnapshot] = useState<Downloads | null>(null);
  const [period, setPeriod] = useState<(typeof periods)[number]>(30);

  useEffect(() => { if (data) setSnapshot(data); }, [data]);

  const current = data ?? snapshot;
  const identifier = current?.[feed.id]?.trim();
  const end = current?.daily.at(-1)?.date;
  const daily = current && end ? dailyPoints(current.daily, end, period) : [];
  const monthly = current && end ? monthlyPoints(current.daily, end) : [];
  const reportedDays = daily.filter(({ total }) => total !== null).length;
  const total = daily.reduce((sum, point) => sum + (point.total ?? 0), 0);
  const appleState = end ? "reported" : current ? "pending" : loading ? "checking" : "unavailable";

  return <section className="bom-play-downloads" aria-label={`گزارش ${feed.action} ${feed.name}`} dir="rtl">
    <div className="bom-play-heading">
      <span className="page-title-icon"><feed.Icon size={28} /></span>
      <div>
        <h2>{feed.heading} <bdi>{feed.name}</bdi></h2>
        {store === "google"
          ? <p>بر اساس ستون <bdi>Daily User Installs</bdi> در گزارش <bdi>Play Console</bdi></p>
          : <p>گزارش دانلودهای روزانهٔ برنامه از <bdi>App Store Connect</bdi></p>}
      </div>
    </div>
    {store === "google"
      ? <ImportDownloads token={token} enabled={Boolean(identifier) && !loading} needsPackage={Boolean(current) && !identifier} onImported={reload} />
      : <AppleConnection state={appleState} />}
    {loading && !current && <div className="panel"><Loading label={`در حال دریافت گزارش ${feed.action}…`} /></div>}
    {error && <div className="panel bom-play-error"><Notice>{error}</Notice><button className="button button-outline" type="button" onClick={reload}>تلاش دوباره</button></div>}
    {current && (identifier || current.lastImportedAt || loading) && <div className="bom-play-source">
      {identifier && <bdi>{store === "apple" ? `Apple ID ${identifier}` : identifier}</bdi>}
      {current.lastImportedAt && <span>{store === "apple" ? "آخرین دریافت گزارش" : "آخرین ثبت گزارش"} <time dateTime={current.lastImportedAt}>{bomTimestamp(current.lastImportedAt)}</time></span>}
      {loading && <span role="status">در حال به‌روزرسانی گزارش…</span>}
    </div>}
    {end && <>
      <section className="panel bom-play-period" aria-label="بازهٔ نمودار روزانه">
        <div><CalendarDays size={18} aria-hidden="true" /><span>از <time dateTime={daily[0].key}>{daily[0].label}</time> تا <time dateTime={end}>{dateFormat.format(reportDate(end))}</time></span><small>پایان بازه، آخرین روز گزارش <bdi>{feed.name}</bdi> است.</small></div>
        <div className="bom-play-ranges" role="group" aria-label="تعداد روزهای نمودار">
          {periods.map((days) => <button key={days} className="button button-outline" type="button" aria-pressed={period === days} onClick={() => setPeriod(days)}>{number(days)} روز</button>)}
        </div>
      </section>
      <div className="bom-play-kpis">
        <article className="panel"><span>مجموع {feed.action} در بازه</span><strong>{number(total)}</strong></article>
        <article className="panel"><span>میانگین در روزهای ثبت‌شده</span><strong>{reportedDays ? average.format(total / reportedDays) : "—"}</strong></article>
        <article className="panel"><span>پوشش روزانهٔ گزارش</span><strong>{number(reportedDays)}<small> از {number(period)} روز</small></strong></article>
      </div>
    </>}
    {current && <div className="bom-play-charts">
      <StoreChart store={store} points={daily} />
      <StoreChart store={store} points={monthly} monthly />
    </div>}
    {end && (
      <details className="panel bom-play-tables">
        <summary><ChartNoAxesColumn size={17} aria-hidden="true" /> جدول روزانه و ماهانه</summary>
        <StoreReportTable store={store} points={daily} />
        <StoreReportTable store={store} points={monthly} monthly />
      </details>
    )}
  </section>;
}

export function BomGoogleDownloads({ refresh }: { refresh: number }) {
  const { admin, token } = useAuth();
  return admin?.role === "owner" ? <DownloadsDashboard key={token} store="google" token={token} refresh={refresh} /> : null;
}

export function BomAppStoreDownloads({ refresh }: { refresh: number }) {
  const { admin, token } = useAuth();
  return admin?.role === "owner" ? <DownloadsDashboard key={token} store="apple" token={token} refresh={refresh} /> : null;
}
