import { randomUUID } from 'node:crypto';
import express, { Router, type Request, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { ApiError } from './api-error.js';
import { normalizeSearch, queryString, searchSql } from './admin-list.js';
import { createBomApiRouter } from './bom-api.js';
import type { ServerConfig } from './config.js';
import { inTransaction } from './db.js';
import { importGooglePlayDownloads, readGooglePlayDownloads } from './google-play-downloads.js';

const categories = {
  server: ['vps', 'backup', 'storage', 'bandwidth', 'other'], maintenance: ['chatgpt', 'ai_tools', 'salary', 'other'],
  google: ['registration', 'publishing', 'other'], domain: ['registration', 'renewal', 'dns', 'privacy', 'ssl', 'other'],
  apple: ['registration', 'publishing', 'other'],
  revenue: ['subscription', 'service', 'other'], funding: ['founder', 'investment', 'other'],
} as const;
type EntryGroup = keyof typeof categories;
const currencies = ['USD', 'IRT', 'IRR', 'EUR', 'GBP', 'AED'];
const entryColumns = `id, entry_group AS "group", category, title, amount::text AS amount, currency,
  to_char(entry_date, 'YYYY-MM-DD') AS "entryDate", billing_period AS "billingPeriod", counterparty, reference, notes,
  created_at AS "createdAt", updated_at AS "updatedAt", voided_at AS "voidedAt"`;
const googleColumns = `developer_name AS "developerName", account_type AS "accountType", registration_status AS "registrationStatus",
  package_name AS "packageName", release_track AS "releaseTrack", store_url AS "storeUrl", notes, updated_at AS "updatedAt"`;
const appleColumns = `developer_name AS "developerName", account_type AS "accountType", registration_status AS "registrationStatus",
  apple_id AS "appleId", bundle_id AS "bundleId", release_track AS "releaseTrack", store_url AS "storeUrl", notes, updated_at AS "updatedAt"`;
const invalid = (message = 'اطلاعات مالی واردشده معتبر نیست.') => new ApiError(400, 'invalid_bom_input', message);
const ownerRequired = () => new ApiError(403, 'owner_required', 'بخش مالی به دسترسی مدیر اصلی نیاز دارد.');
const missing = () => new ApiError(404, 'bom_entry_not_found', 'رکورد مالی پیدا نشد.');

function parseId(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw invalid();
  return value;
}
function dateOnly(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || +value.slice(0, 4) < 1) throw invalid('تاریخ را به قالب سال-ماه-روز وارد کنید.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw invalid('تاریخ معتبر نیست.');
  return value;
}
function dateRange(req: Request) {
  const start = queryString(req, 'from'), end = queryString(req, 'to');
  const from = start === null ? null : dateOnly(start), to = end === null ? null : dateOnly(end);
  if (from && to && from > to) throw invalid('ابتدای بازه باید پیش از انتهای آن باشد.');
  return { from, to };
}
function text(value: unknown, limit: number, blank = true) {
  if (typeof value !== 'string' || value.length > limit || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) throw invalid();
  const result = value.trim();
  if (!blank && !result) throw invalid();
  return result;
}
function optionalText(value: unknown, limit: number) { return value === undefined || value === null ? null : text(value, limit) || null; }
function member(value: unknown, allowed: readonly string[]) {
  if (typeof value !== 'string' || !allowed.includes(value)) throw invalid();
  return value;
}
function entryInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const raw = value as Record<string, unknown>;
  const fields = ['group', 'category', 'title', 'amount', 'currency', 'entryDate', 'billingPeriod', 'counterparty', 'reference', 'notes'];
  if (Object.keys(raw).some((key) => !fields.includes(key))) throw invalid();
  const group = member(raw.group, Object.keys(categories)) as EntryGroup;
  const category = member(raw.category, categories[group]);
  if (typeof raw.amount !== 'string' || !/^[0-9]{1,20}(\.[0-9]{1,8})?$/.test(raw.amount) || !/[1-9]/.test(raw.amount)) throw invalid('مبلغ مثبت را با حداکثر ۸ رقم اعشار وارد کنید.');
  const period = optionalText(raw.billingPeriod, 7);
  if (period && (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(period) || +period.slice(0, 4) < 1)) throw invalid();
  return { group, category, title: text(raw.title, 160, false), amount: raw.amount, currency: member(raw.currency, currencies),
    entryDate: dateOnly(raw.entryDate), billingPeriod: period, counterparty: optionalText(raw.counterparty, 160),
    reference: optionalText(raw.reference, 160), notes: optionalText(raw.notes, 4000) };
}

async function audit(db: PoolClient, mode: string, actor: string, action: string, id: string | null, metadata: Record<string, number> = {}) {
  // Finance amounts, notes, vendor identifiers and credentials do not enter general audit payloads.
  await db.query(`INSERT INTO lyzana_admin_audit(id, auth_mode, actor_user_id, action, target_id, metadata)
    VALUES($1,$2,$3,$4,$5,$6::jsonb)`, [randomUUID(), mode, actor, action, id, JSON.stringify(metadata)]);
}

function googleInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const raw = value as Record<string, unknown>;
  const fields = ['developerName', 'accountType', 'registrationStatus', 'packageName', 'releaseTrack', 'storeUrl', 'notes'];
  if (!Object.keys(raw).length || Object.keys(raw).some((key) => !fields.includes(key))) throw invalid();
  const result: Record<string, string> = {};
  for (const key of fields) if (raw[key] !== undefined) result[key] = text(raw[key], key === 'notes' ? 4000 : key === 'storeUrl' ? 2048 : 160);
  if ('accountType' in result) member(result.accountType, ['', 'personal', 'organization']);
  if ('registrationStatus' in result) member(result.registrationStatus, ['', 'pending', 'registered']);
  if ('releaseTrack' in result) member(result.releaseTrack, ['', 'internal', 'closed', 'open', 'production']);
  const packageName = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
  if (result.packageName && !packageName.test(result.packageName)) throw invalid('نام بستهٔ برنامه معتبر نیست.');
  if (result.storeUrl) {
    let url: URL;
    try { url = new URL(result.storeUrl); } catch { throw invalid('پیوند Google Play معتبر نیست.'); }
    if (url.protocol !== 'https:' || url.hostname !== 'play.google.com' || url.port || url.username || url.password
      || url.pathname !== '/store/apps/details' || url.hash || !packageName.test(url.searchParams.get('id') || '')
      || url.searchParams.getAll('id').length !== 1 || [...url.searchParams.keys()].some((key) => !['id', 'hl', 'gl'].includes(key))
      || url.searchParams.getAll('hl').length > 1 || url.searchParams.getAll('gl').length > 1
      || (url.searchParams.has('hl') && !/^[A-Za-z-]{2,20}$/.test(url.searchParams.get('hl')!))
      || (url.searchParams.has('gl') && !/^[A-Za-z]{2}$/.test(url.searchParams.get('gl')!))) throw invalid('فقط پیوند رسمی برنامه در Google Play مجاز است.');
    // Store a deterministic, approved URL with id first for the database constraint.
    const params = new URLSearchParams({ id: url.searchParams.get('id')! });
    for (const key of ['hl', 'gl']) if (url.searchParams.has(key)) params.set(key, url.searchParams.get(key)!);
    result.storeUrl = 'https://play.google.com/store/apps/details?' + params;
  }
  return result;
}

function appleListing(value: string) {
  if (/[\u0000-\u0020\u007F\\#]/.test(value)) throw invalid('پیوند App Store معتبر نیست.');
  let url: URL;
  try { url = new URL(value); } catch { throw invalid('پیوند App Store معتبر نیست.'); }
  const listing = /^\/(?:[A-Za-z]{2}\/)?app\/(?:[^/]+\/)?id([1-9][0-9]{0,19})\/?$/.exec(url.pathname);
  if (url.protocol !== 'https:' || url.hostname !== 'apps.apple.com' || url.port || url.username || url.password || url.hash || !listing) {
    throw invalid('فقط پیوند رسمی برنامه در apps.apple.com مجاز است.');
  }
  try {
    const segments = url.pathname.split('/');
    if (segments.some((segment) => /[\/\\\u0000-\u0020\u007F]/.test(decodeURIComponent(segment)))) throw new Error('Invalid path');
  } catch { throw invalid('مسیر پیوند App Store معتبر نیست.'); }
  if ([...url.searchParams.keys()].some((key) => !['l', 'platform', 'mt'].includes(key))
    || ['l', 'platform', 'mt'].some((key) => url.searchParams.getAll(key).length > 1)
    || (url.searchParams.has('l') && !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(url.searchParams.get('l')!))
    || (url.searchParams.has('platform') && !['iphone', 'ipad', 'mac', 'appletv', 'applewatch', 'applevisionpro'].includes(url.searchParams.get('platform')!))
    || (url.searchParams.has('mt') && url.searchParams.get('mt') !== '8')) throw invalid('پارامترهای پیوند App Store معتبر نیست.');
  return { url: url.href, appleId: listing[1] };
}

function appleInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const raw = value as Record<string, unknown>;
  const fields = ['developerName', 'accountType', 'registrationStatus', 'appleId', 'bundleId', 'releaseTrack', 'storeUrl', 'notes'];
  if (!Object.keys(raw).length || Object.keys(raw).some((key) => !fields.includes(key))) throw invalid();
  const result: Record<string, string> = {};
  for (const key of fields) if (raw[key] !== undefined) result[key] = text(raw[key], key === 'notes' ? 4000 : key === 'storeUrl' ? 2048 : key === 'bundleId' ? 255 : key === 'appleId' ? 20 : 160);
  if ('accountType' in result) member(result.accountType, ['', 'personal', 'organization']);
  if ('registrationStatus' in result) member(result.registrationStatus, ['', 'pending', 'registered']);
  if ('releaseTrack' in result) member(result.releaseTrack, ['', 'internal', 'external', 'production']);
  if (result.appleId && !/^[1-9][0-9]{0,19}$/.test(result.appleId)) throw invalid('شناسهٔ Apple برنامه باید عدد صحیح مثبت باشد.');
  if (result.bundleId && !/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(result.bundleId)) throw invalid('Bundle ID باید قالب معکوس دامنه داشته باشد و فقط شامل حروف، اعداد، نقطه و خط تیره باشد.');
  if (result.storeUrl) result.storeUrl = appleListing(result.storeUrl).url;
  return result;
}

export function createBomRouter(pool: Pool, config: ServerConfig) {
  const router = Router();
  const mode = config.otp.mode;
  router.use('/bom', (_req, res, next) => {
    if (res.locals.admin?.role !== 'owner') throw ownerRequired();
    next();
  });
  async function mutate<T>(res: Response, action: (db: PoolClient, actor: string) => Promise<T>) {
    return inTransaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('lyzana_admin_memberships'))");
      const current = await db.query(`SELECT a.user_id FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id
        WHERE a.user_id=$1 AND a.active AND a.role='owner' AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode=$2`, [res.locals.admin.id, mode]);
      if (!current.rowCount) throw ownerRequired();
      return action(db, current.rows[0].user_id);
    });
  }

  router.post('/bom/google/downloads/import', express.json({ limit: '1.5mb' }), async (req, res) => {
    const result = await mutate(res, async (db, actor) => {
      const imported = await importGooglePlayDownloads(db, mode, actor, req.body);
      await audit(db, mode, actor, 'bom.google_downloads_imported', null, { imported: imported.imported });
      return imported;
    });
    res.json(result);
  });
  router.use('/bom', express.json({ limit: '32kb' }));

  router.get('/bom/entries', async (req, res) => {
    const { from, to } = dateRange(req);
    const group = queryString(req, 'group'), currency = queryString(req, 'currency'), category = queryString(req, 'category');
    if (group) member(group, Object.keys(categories));
    if (currency) member(currency, currencies);
    if (category) member(category, group ? categories[group as EntryGroup] : Object.values(categories).flat());
    const status = queryString(req, 'status') || 'active'; member(status, ['active', 'voided', 'all']);
    const integer = (key: string, fallback: number, max: number) => {
      const raw = queryString(req, key); if (raw === null) return fallback;
      if (!/^[1-9][0-9]{0,5}$/.test(raw) || +raw > max) throw invalid(); return +raw;
    };
    const page = integer('page', 1, 100000), pageSize = integer('pageSize', 15, 100);
    const q = queryString(req, 'q') || ''; if (q.length > 100) throw invalid();
    const search = '%' + normalizeSearch(q).replace(/[\\%_]/g, '\\$&') + '%';
    const where = `WHERE auth_mode=$1 AND ($2::text IS NULL OR entry_group=$2) AND ($3::text IS NULL OR currency=$3)
      AND ($4::date IS NULL OR entry_date >= $4) AND ($5::date IS NULL OR entry_date <= $5)
      AND ($6='all' OR ($6='active' AND voided_at IS NULL) OR ($6='voided' AND voided_at IS NOT NULL))
      AND ${searchSql(['title', 'counterparty', 'reference', 'notes', 'category', 'id'], 7)} AND ($8::text IS NULL OR category=$8)`;
    const values = [mode, group, currency, from, to, status, search, category];
    const [items, total] = await Promise.all([
      pool.query(`SELECT ${entryColumns} FROM lyzana_bom_entries ${where} ORDER BY entry_date DESC, created_at DESC, id DESC LIMIT $9 OFFSET $10`, [...values, pageSize, (page - 1) * pageSize]),
      pool.query(`SELECT count(*)::int AS total FROM lyzana_bom_entries ${where}`, values),
    ]);
    res.json({ items: items.rows, total: total.rows[0].total, page, pageSize });
  });

  router.post('/bom/entries', async (req, res) => {
    const entry = entryInput(req.body);
    const saved = await mutate(res, async (db, actor) => {
      const id = randomUUID();
      const row = await db.query(`INSERT INTO lyzana_bom_entries(id,auth_mode,entry_group,category,title,amount,currency,entry_date,billing_period,counterparty,reference,notes,created_by,updated_by)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) RETURNING ${entryColumns}`,
      [id, mode, entry.group, entry.category, entry.title, entry.amount, entry.currency, entry.entryDate, entry.billingPeriod, entry.counterparty, entry.reference, entry.notes, actor]);
      await audit(db, mode, actor, 'bom.entry_created', id); return row.rows[0];
    });
    res.status(201).json({ entry: saved });
  });
  router.patch('/bom/entries/:id', async (req, res) => {
    const id = parseId(req.params.id), entry = entryInput(req.body);
    const saved = await mutate(res, async (db, actor) => {
      const current = (await db.query('SELECT voided_at FROM lyzana_bom_entries WHERE id=$1 AND auth_mode=$2 FOR UPDATE', [id, mode])).rows[0];
      if (!current) throw missing();
      if (current.voided_at) throw new ApiError(409, 'bom_entry_voided', 'ابتدا رکورد باطل‌شده را بازیابی کنید.');
      const result = await db.query(`UPDATE lyzana_bom_entries SET entry_group=$3,category=$4,title=$5,amount=$6,currency=$7,entry_date=$8,
        billing_period=$9,counterparty=$10,reference=$11,notes=$12,updated_by=$13,updated_at=clock_timestamp()
        WHERE id=$1 AND auth_mode=$2 RETURNING ${entryColumns}`, [id, mode, entry.group, entry.category, entry.title, entry.amount, entry.currency, entry.entryDate, entry.billingPeriod, entry.counterparty, entry.reference, entry.notes, actor]);
      await audit(db, mode, actor, 'bom.entry_updated', id); return result.rows[0];
    });
    res.json({ entry: saved });
  });
  for (const operation of ['void', 'restore'] as const) router.post('/bom/entries/:id/' + operation, async (req, res) => {
    const id = parseId(req.params.id);
    await mutate(res, async (db, actor) => {
      const current = (await db.query('SELECT voided_at FROM lyzana_bom_entries WHERE id=$1 AND auth_mode=$2 FOR UPDATE', [id, mode])).rows[0];
      if (!current) throw missing();
      if (Boolean(current.voided_at) === (operation === 'void')) return;
      await db.query(`UPDATE lyzana_bom_entries SET voided_at=${operation === 'void' ? 'clock_timestamp()' : 'NULL'},
        voided_by=$4,updated_by=$3,updated_at=clock_timestamp() WHERE id=$1 AND auth_mode=$2`, [id, mode, actor, operation === 'void' ? actor : null]);
      await audit(db, mode, actor, operation === 'void' ? 'bom.entry_voided' : 'bom.entry_restored', id);
    });
    res.status(204).end();
  });

  router.get('/bom/google', async (_req, res) => {
    const settings = await pool.query(`SELECT ${googleColumns} FROM lyzana_bom_google WHERE auth_mode=$1`, [mode]);
    res.json({ settings: settings.rows[0] });
  });
  router.patch('/bom/google', async (req, res) => {
    const input = googleInput(req.body);
    const settings = await mutate(res, async (db, actor) => {
      const current = (await db.query(`SELECT ${googleColumns} FROM lyzana_bom_google WHERE auth_mode=$1 FOR UPDATE`, [mode])).rows[0];
      const merged = { ...current, ...input };
      const updated = await db.query(`UPDATE lyzana_bom_google SET developer_name=$2,account_type=$3,registration_status=$4,package_name=$5,
        release_track=$6,store_url=$7,notes=$8,updated_by=$9,updated_at=clock_timestamp() WHERE auth_mode=$1 RETURNING ${googleColumns}`,
      [mode, merged.developerName, merged.accountType, merged.registrationStatus, merged.packageName, merged.releaseTrack, merged.storeUrl, merged.notes, actor]);
      await audit(db, mode, actor, 'bom.google_updated', null); return updated.rows[0];
    });
    res.json({ settings });
  });

  router.get('/bom/google/downloads', async (_req, res) => {
    res.json(await readGooglePlayDownloads(pool, mode));
  });

  router.get('/bom/apple', async (_req, res) => {
    const settings = await pool.query(`SELECT ${appleColumns} FROM lyzana_bom_apple WHERE auth_mode=$1`, [mode]);
    res.json({ settings: settings.rows[0] });
  });
  router.patch('/bom/apple', async (req, res) => {
    const input = appleInput(req.body);
    const settings = await mutate(res, async (db, actor) => {
      const current = (await db.query(`SELECT ${appleColumns} FROM lyzana_bom_apple WHERE auth_mode=$1 FOR UPDATE`, [mode])).rows[0];
      const merged = { ...current, ...input };
      if (merged.appleId && merged.storeUrl && appleListing(merged.storeUrl).appleId !== merged.appleId) {
        throw invalid('شناسهٔ Apple با شناسهٔ موجود در پیوند App Store یکسان نیست.');
      }
      const updated = await db.query(`UPDATE lyzana_bom_apple SET developer_name=$2,account_type=$3,registration_status=$4,apple_id=$5,
        bundle_id=$6,release_track=$7,store_url=$8,notes=$9,updated_by=$10,updated_at=clock_timestamp() WHERE auth_mode=$1 RETURNING ${appleColumns}`,
      [mode, merged.developerName, merged.accountType, merged.registrationStatus, merged.appleId, merged.bundleId, merged.releaseTrack, merged.storeUrl, merged.notes, actor]);
      await audit(db, mode, actor, 'bom.apple_updated', null); return updated.rows[0];
    });
    res.json({ settings });
  });
  router.get('/bom/apple/downloads', async (_req, res) => {
    const result = await pool.query(`SELECT a.apple_id AS "appleId",
      coalesce(jsonb_agg(jsonb_build_object('date',to_char(d.install_date,'YYYY-MM-DD'),'installs',d.downloads)
        ORDER BY d.install_date) FILTER (WHERE d.install_date IS NOT NULL),'[]'::jsonb) AS daily,
      max(d.imported_at) AS "lastImportedAt"
      FROM lyzana_bom_apple a LEFT JOIN lyzana_bom_apple_downloads d
        ON d.auth_mode=a.auth_mode AND d.apple_id=a.apple_id AND a.apple_id<>''
      WHERE a.auth_mode=$1 GROUP BY a.apple_id`, [mode]);
    res.json(result.rows[0] ?? { appleId: '', daily: [], lastImportedAt: null });
  });

  router.get('/bom/summary', async (req, res) => {
    const { from, to } = dateRange(req);
    const result = await pool.query(`WITH api AS (
        SELECT cost_usd, (occurred_at AT TIME ZONE 'Asia/Tehran')::date AS day FROM lyzana_bom_api_calls
        WHERE auth_mode=$1 AND ($2::date IS NULL OR (occurred_at AT TIME ZONE 'Asia/Tehran')::date >= $2)
        AND ($3::date IS NULL OR (occurred_at AT TIME ZONE 'Asia/Tehran')::date <= $3)
      ), flows AS (
        SELECT currency, entry_group AS category, amount, entry_date AS day FROM lyzana_bom_entries
        WHERE auth_mode=$1 AND voided_at IS NULL AND ($2::date IS NULL OR entry_date >= $2) AND ($3::date IS NULL OR entry_date <= $3)
        UNION ALL SELECT 'USD', 'api', cost_usd, day FROM api WHERE cost_usd IS NOT NULL
      ), totals AS (
        SELECT currency, coalesce(sum(amount) FILTER (WHERE category='revenue'),0) AS revenue,
          coalesce(sum(amount) FILTER (WHERE category NOT IN ('revenue','funding')),0) AS expenses,
          coalesce(sum(amount) FILTER (WHERE category='funding'),0) AS funding FROM flows GROUP BY currency
      ), monthly AS (
        SELECT to_char(day,'YYYY-MM') AS month, currency,
          coalesce(sum(amount) FILTER (WHERE category='revenue'),0) AS revenue,
          coalesce(sum(amount) FILTER (WHERE category NOT IN ('revenue','funding')),0) AS expenses,
          coalesce(sum(amount) FILTER (WHERE category='funding'),0) AS funding FROM flows GROUP BY to_char(day,'YYYY-MM'),currency
      ), expense_groups AS (
        SELECT currency,category,sum(amount) AS total FROM flows WHERE category NOT IN ('revenue','funding') GROUP BY currency,category
      ) SELECT
        coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,'revenue',revenue::text,'expenses',expenses::text,'funding',funding::text,
          'net',(revenue-expenses)::text,'cashNet',(revenue+funding-expenses)::text) ORDER BY currency) FROM totals),'[]'::jsonb) AS totals,
        coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,'group',category,'total',total::text) ORDER BY currency,category) FROM expense_groups),'[]'::jsonb) AS categories,
        coalesce((SELECT jsonb_agg(jsonb_build_object('month',month,'currency',currency,'revenue',revenue::text,'expenses',expenses::text,'funding',funding::text) ORDER BY month,currency) FROM monthly),'[]'::jsonb) AS monthly,
        (SELECT jsonb_build_object('calls',count(*)::int,'unpriced',(count(*) FILTER(WHERE cost_usd IS NULL))::int) FROM api) AS api`, [mode, from, to]);
    res.json(result.rows[0]);
  });

  router.use('/bom', createBomApiRouter(pool, config));
  return router;
}
