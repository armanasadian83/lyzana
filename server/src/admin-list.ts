import type { Request } from 'express';
import { ApiError } from './api-error.js';

const invalid = () => new ApiError(400, 'invalid_list_query', 'فیلتر یا ترتیب فهرست معتبر نیست.');

export const auditActions = {
  'admin.created': 'ادمین اضافه شد', 'admin.updated': 'دسترسی ادمین تغییر کرد',
  'settings.updated': 'تنظیمات برنامه تغییر کرد', 'admin.bootstrap': 'مدیر اصلی ایجاد شد',
  'trash.moved': 'داده به سطل زباله منتقل شد', 'trash.restored': 'داده از سطل زباله بازیابی شد',
  'trash.purged': 'داده برای همیشه حذف شد',
  'bom.api_imported': 'هزینهٔ API ثبت شد',
  'bom.entry_created': 'رکورد مالی ثبت شد', 'bom.entry_updated': 'رکورد مالی ویرایش شد',
  'bom.entry_voided': 'رکورد مالی باطل شد', 'bom.entry_restored': 'رکورد مالی بازیابی شد',
  'bom.google_updated': 'اطلاعات Google Play ویرایش شد',
  'bom.google_downloads_imported': 'آمار نصب Google Play وارد شد',
  'bom.apple_updated': 'اطلاعات App Store ویرایش شد',
} as const;
export const photoAreas = {
  front: 'روبه‌روی صورت', left: 'گونهٔ چپ', right: 'گونهٔ راست', forehead: 'پیشانی',
  hairline: 'خط رویش مو', part: 'فرق سر', crown: 'تاج سر',
} as const;
export const entityLabels = { user: 'کاربر', admin: 'ادمین', analysis: 'درخواست آنالیز', report: 'گزارش', photo: 'عکس', audit: 'رویداد' } as const;

export function queryString(req: Request, key: string): string | null {
  const value = req.query[key];
  if (value === undefined) return null;
  if (typeof value !== 'string') throw invalid();
  return value.trim() || null;
}

export function enumFilter(req: Request, key: string, values: readonly string[]) {
  const value = queryString(req, key);
  if (value !== null && !values.includes(value)) throw invalid();
  return value;
}

export function normalizeSearch(value: string) {
  let result = value.normalize('NFKC')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/ك/g, 'ک').replace(/[يى]/g, 'ی').replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^[+0-9\s()-]+$/.test(result) && result.replace(/\D/g, '').length <= 14) {
    result = result.replace(/[\s()-]/g, '').replace(/^(?:\+98|0098|98)(?=9)/, '0');
  }
  return result;
}

function instant(value: string | null) {
  if (value === null) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) throw invalid();
  const [, y, m, d, h, min, sec, zone] = match;
  const year = +y, month = +m, day = +d;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1] || +h > 23 || +min > 59 || +sec > 59
    || (zone !== 'Z' && (+zone.slice(1, 3) > 23 || +zone.slice(4) > 59))) throw invalid();
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) throw invalid();
  return new Date(milliseconds).toISOString();
}

export function listQuery(req: Request, sorts: Record<string, string>, tieBreak: string) {
  const integer = (key: string, fallback: number, max: number) => {
    const raw = queryString(req, key);
    if (raw === null) return fallback;
    if (!/^[1-9][0-9]{0,5}$/.test(raw) || +raw > max) throw invalid();
    return +raw;
  };
  const page = integer('page', 1, 100000), pageSize = integer('pageSize', 20, 100);
  const rawSearch = queryString(req, 'q') || '';
  if (rawSearch.length > 100) throw invalid();
  const q = normalizeSearch(rawSearch).replace(/[\\%_]/g, '\\$&');
  const sort = queryString(req, 'sort') || 'date';
  if (!Object.hasOwn(sorts, sort)) throw invalid();
  const dir = enumFilter(req, 'dir', ['asc', 'desc']) || 'desc';
  const from = instant(queryString(req, 'from')), to = instant(queryString(req, 'to'));
  if (from && to && Date.parse(from) >= Date.parse(to)) throw invalid();
  return { page, pageSize, offset: (page - 1) * pageSize, search: '%' + q + '%', from, to,
    order: `${sorts[sort]} ${dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, ${tieBreak} ${dir === 'asc' ? 'ASC' : 'DESC'}` };
}

/** Expressions and labels are server-owned constants. All request values stay parameters. */
export function labelSql(expression: string, labels: Record<string, string>) {
  const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  return `(CASE ${expression} ${Object.entries(labels).map(([key, label]) => `WHEN ${quote(key)} THEN ${quote(label)}`).join(' ')} ELSE ${expression} END)`;
}
export function searchSql(expressions: string[], parameter: number) {
  const normalize = (expression: string) => `regexp_replace(regexp_replace(translate(COALESCE((${expression})::text, ''),
    '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩كيى‌', '01234567890123456789کیی '), '[ً-ٰٟ]', '', 'g'), '[[:space:]]+', ' ', 'g')`;
  return '(' + expressions.map((expression) => `${normalize(expression)} ILIKE $${parameter}`).join(' OR ') + ')';
}
