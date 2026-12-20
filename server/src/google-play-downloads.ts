import type { Pool, PoolClient } from 'pg';
import { ApiError } from './api-error.js';

export const MAX_GOOGLE_PLAY_CSV_BYTES = 512 * 1024;
const MAX_ROWS = 20_000;
const MAX_FIELD_LENGTH = 256;
type DailyInstalls = { date: string; installs: number };
export type GooglePlayDownloads = { packageName: string; daily: DailyInstalls[]; lastImportedAt: string | null };

const invalid = (message = 'فایل CSV نصب‌های Google Play معتبر نیست.') => new ApiError(400, 'invalid_google_play_csv', message);

// Only aggregate install metrics are accepted. A dimension column would turn daily
// totals into repeated breakdowns; accepting or summing those would overcount users.
// Format: https://support.google.com/googleplay/android-developer/answer/6135870
const metricHeaders = new Set([
  'current device installs', 'installs on active devices', 'daily device installs', 'daily device uninstalls',
  'daily device uninstallations', 'daily device upgrades', 'current user installs', 'total user installs',
  'daily user installs', 'daily user uninstalls',
]);
const normalizeHeader = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

/** A bounded CSV reader that handles quoted fields, escaped quotes, CRLF and BOM. */
function csvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', state: 'plain' | 'quoted' | 'closed' = 'plain';
  const pushField = () => {
    row.push(field); field = ''; state = 'plain';
    if (row.length > 32) throw invalid('تعداد ستون‌های CSV بیش از حد مجاز است.');
  };
  const pushRow = () => {
    pushField(); rows.push(row); row = [];
    if (rows.length > MAX_ROWS + 1) throw invalid('حداکثر ۲۰٬۰۰۰ روز را در هر فایل وارد کنید.');
  };
  for (let i = 0; i < csv.length; i++) {
    const character = csv[i];
    if (state === 'quoted') {
      if (character !== '"') field += character;
      else if (csv[i + 1] === '"') { field += '"'; i++; }
      else state = 'closed';
    } else if (character === ',') pushField();
    else if (character === '\n' || character === '\r') {
      pushRow();
      if (character === '\r' && csv[i + 1] === '\n') i++;
    } else if (character === '"' && state === 'plain' && !field) state = 'quoted';
    else {
      if (character === '"' || state === 'closed') throw invalid('ساختار نقل‌قول‌های CSV معتبر نیست.');
      field += character;
    }
    if (field.length > MAX_FIELD_LENGTH) throw invalid('یکی از مقدارهای CSV بیش از حد طولانی است.');
  }
  if (state === 'quoted') throw invalid('یکی از نقل‌قول‌های CSV بسته نشده است.');
  if (field || row.length || state === 'closed') pushRow();
  // An exported file may end with blank lines; blank records between dates are rejected.
  while (rows.length && rows[rows.length - 1].length === 1 && !rows[rows.length - 1][0].trim()) rows.pop();
  return rows;
}

function validDate(value: string) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || +value.slice(0, 4) < 1) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function count(value: string) {
  if (!/^[0-9]+$/.test(value)) throw invalid('تعداد نصب‌ها باید عدد صحیح و نامنفی باشد.');
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw invalid('تعداد نصب‌ها بیش از محدودهٔ عددی مجاز است.');
  return result;
}

/** Fully validate before a transaction writes any dates. Never infer missing days. */
export function parseGooglePlayInstallCsv(value: unknown, packageName: string): DailyInstalls[] {
  if (typeof value !== 'string' || !value.trim()) throw invalid('فایل CSV نصب‌ها را انتخاب کنید.');
  if (Buffer.byteLength(value, 'utf8') > MAX_GOOGLE_PLAY_CSV_BYTES) throw new ApiError(413, 'google_play_csv_too_large', 'حجم CSV باید حداکثر ۵۱۲ کیلوبایت باشد.');
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) throw invalid();
  const rows = csvRows(value.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw invalid('فایل باید سرستون و حداقل یک روز داده داشته باشد.');
  const headers = rows[0].map(normalizeHeader);
  const required = ['date', 'package name', 'daily user installs'];
  if (new Set(headers).size !== headers.length || required.some((name) => !headers.includes(name))) {
    throw invalid('سرستون‌های Date، Package Name و Daily User Installs باید هر کدام یک بار وجود داشته باشند.');
  }
  if (headers.some((name) => !required.includes(name) && !metricHeaders.has(name))) {
    throw invalid('فقط گزارش تجمیعی نصب‌ها مجاز است؛ ستون‌های کشور، دستگاه، نسخه و سایر تفکیک‌ها را حذف کنید.');
  }
  const dateIndex = headers.indexOf('date'), packageIndex = headers.indexOf('package name'), installsIndex = headers.indexOf('daily user installs');
  const dates = new Set<string>();
  return rows.slice(1).map((cells) => {
    if (cells.length !== headers.length) throw invalid('تعداد ستون‌های همهٔ ردیف‌های CSV باید یکسان باشد.');
    const values = cells.map((cell) => cell.trim());
    const date = values[dateIndex];
    if (!validDate(date)) throw invalid('تاریخ‌های CSV باید تاریخ معتبر با قالب YYYY-MM-DD باشند.');
    if (values[packageIndex] !== packageName) throw invalid('نام بسته در تمام ردیف‌ها باید با بستهٔ ذخیره‌شدهٔ برنامه یکسان باشد.');
    if (dates.has(date)) throw invalid('هر تاریخ باید فقط یک ردیف تجمیعی داشته باشد؛ تاریخ تکراری پیدا شد.');
    dates.add(date);
    for (let index = 0; index < headers.length; index++) if (metricHeaders.has(headers[index])) count(values[index]);
    return { date, installs: count(values[installsIndex]) };
  });
}

export async function readGooglePlayDownloads(pool: Pool, mode: string): Promise<GooglePlayDownloads> {
  const result = await pool.query<{ packageName: string; daily: DailyInstalls[]; lastImportedAt: Date | null }>(`
    SELECT g.package_name AS "packageName",
      coalesce(jsonb_agg(jsonb_build_object('date',to_char(d.install_date,'YYYY-MM-DD'),'installs',d.installs)
        ORDER BY d.install_date) FILTER (WHERE d.install_date IS NOT NULL),'[]'::jsonb) AS daily,
      max(d.imported_at) AS "lastImportedAt"
    FROM lyzana_bom_google g LEFT JOIN lyzana_bom_google_downloads d
      ON d.auth_mode=g.auth_mode AND d.package_name=g.package_name AND g.package_name<>''
    WHERE g.auth_mode=$1 GROUP BY g.package_name`, [mode]);
  const current = result.rows[0];
  return current ? { ...current, lastImportedAt: current.lastImportedAt?.toISOString() ?? null }
    : { packageName: '', daily: [], lastImportedAt: null };
}

/** The caller owns the transaction and rechecks the live owner role before invoking. */
export async function importGooglePlayDownloads(db: PoolClient, mode: string, actor: string, body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'csv')) throw invalid();
  const settings = await db.query<{ packageName: string }>('SELECT package_name AS "packageName" FROM lyzana_bom_google WHERE auth_mode=$1 FOR UPDATE', [mode]);
  const packageName = settings.rows[0]?.packageName;
  if (!packageName) throw new ApiError(409, 'google_play_package_required', 'ابتدا نام بستهٔ برنامه را در تنظیمات Google Play ذخیره کنید.');
  const records = parseGooglePlayInstallCsv((body as Record<string, unknown>).csv, packageName);
  await db.query(`INSERT INTO lyzana_bom_google_downloads(auth_mode,package_name,install_date,installs,imported_by)
    SELECT $1,$2,date::date,installs,$3 FROM jsonb_to_recordset($4::jsonb) AS imported(date text,installs bigint)
    ON CONFLICT(auth_mode,package_name,install_date) DO UPDATE SET installs=EXCLUDED.installs,
      imported_at=clock_timestamp(),imported_by=EXCLUDED.imported_by`, [mode, packageName, actor, JSON.stringify(records)]);
  return { imported: records.length };
}
