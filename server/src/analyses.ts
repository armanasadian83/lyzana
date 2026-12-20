import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import express, { type Request } from 'express';
import type { Pool } from 'pg';
import { AuthService } from './auth.js';
import { ApiError } from './api-error.js';
import type { ServerConfig } from './config.js';
import { inTransaction } from './db.js';
import { enumFilter, labelSql, listQuery, photoAreas, searchSql } from './admin-list.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const areas = { skin: ['front', 'left', 'right', 'forehead'], hair: ['hairline', 'part', 'crown'] };
type Kind = keyof typeof areas;
const issueLabels: Record<Kind, Record<string, string>> = {
  skin: { acne: 'جوش و آکنه', dryness: 'خشکی', dehydration: 'کم‌آبی' },
  hair: { scalpVisibility: 'نمایانی پوست سر', oiliness: 'درخشندگی چرب', flaking: 'پوسته‌های قابل مشاهده' },
};
type Analysis = { id: string; user_id: string; kind: Kind; status: string; deleted_at: Date | null };
const uploadRoot = () => resolve(process.env.LYZANA_UPLOAD_DIR || 'F:/lyzana-tooling/uploads');
const notFound = () => new ApiError(404, 'not_found', 'درخواست مورد نظر پیدا نشد.');
const invalid = () => new ApiError(400, 'invalid_analysis', 'اطلاعات درخواست معتبر نیست.');

function id(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw invalid();
  return value;
}
function token(req: Request) {
  const value = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.get('Authorization') ?? '')?.[1];
  if (!value) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
  return value;
}
function imageType(bytes: Buffer): { type: string; extension: string } | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { type: 'image/jpeg', extension: 'jpg' };
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { type: 'image/png', extension: 'png' };
  if (bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { type: 'image/webp', extension: 'webp' };
  return null;
}
async function ensureEnabled(db: Pick<Pool, 'query'>, mode: string) {
  const settings = await db.query('SELECT new_analyses_enabled FROM lyzana_app_settings WHERE auth_mode = $1', [mode]);
  if (settings.rows[0]?.new_analyses_enabled === false) throw new ApiError(409, 'analyses_paused', 'ثبت آنالیز جدید موقتاً متوقف شده است.');
}
function reportDocument(raw: unknown, kind: Kind) {
  if (!raw || typeof raw !== 'object') throw invalid();
  const value = raw as Record<string, unknown>;
  const versionTwo = value.schemaVersion === 2;
  if (value.schemaVersion !== undefined && !versionTwo) throw invalid();
  if (!versionTwo && value.issues !== undefined) throw invalid();
  if (typeof value.summary !== 'string' || value.summary.length < 1 || value.summary.length > 3000 || !Array.isArray(value.observations) || value.observations.length !== areas[kind].length) throw invalid();
  const labels = issueLabels[kind];
  const validPercentage = (score: unknown) => score === null || (typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100);
  const issues = versionTwo ? (() => {
    if (!Array.isArray(value.issues) || value.issues.length !== Object.keys(labels).length) throw invalid();
    const seen = new Set<string>();
    return value.issues.map((rawIssue: unknown) => {
      if (!rawIssue || typeof rawIssue !== 'object' || Array.isArray(rawIssue)) throw invalid();
      const issue = rawIssue as Record<string, unknown>;
      if (typeof issue.id !== 'string' || !Object.hasOwn(labels, issue.id) || seen.has(issue.id)
        || issue.label !== labels[issue.id] || !validPercentage(issue.percentage)
        || typeof issue.description !== 'string' || !issue.description.trim() || issue.description.length > 1000) throw invalid();
      seen.add(issue.id);
      return { id: issue.id, label: issue.label, percentage: issue.percentage, description: issue.description };
    });
  })() : undefined;
  const observations = value.observations.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw invalid();
    const observation = item as Record<string, unknown>;
    for (const key of ['areaId', 'area', 'label', 'detail']) if (typeof observation[key] !== 'string' || !(observation[key] as string).length || (observation[key] as string).length > 1500) throw invalid();
    if (!areas[kind].includes(observation.areaId as string) || ![null, 1, 2, 3].includes(observation.level as null | number)) throw invalid();
    let scores: Record<string, unknown> | undefined;
    if (versionTwo) {
      if (!observation.issueScores || typeof observation.issueScores !== 'object' || Array.isArray(observation.issueScores)) throw invalid();
      scores = observation.issueScores as Record<string, unknown>;
      if (Object.keys(scores).length !== Object.keys(labels).length
        || !Object.entries(scores).every(([key, score]) => Object.hasOwn(labels, key) && validPercentage(score))) throw invalid();
    } else if (observation.issueScores !== undefined) throw invalid();
    return {
      areaId: observation.areaId, area: observation.area, label: observation.label, detail: observation.detail, level: observation.level,
      ...(scores ? { issueScores: scores } : {}),
    };
  });
  if (new Set(observations.map((item) => item.areaId)).size !== areas[kind].length) throw invalid();
  return { summary: value.summary, observations, ...(versionTwo ? { schemaVersion: 2, issues } : {}) };
}
const analysisSelect = `SELECT a.id, a.user_id AS "userId", u.phone, u.display_name AS "displayName", a.kind, a.status, a.source,
  a.created_at AS "createdAt", a.completed_at AS "completedAt", (SELECT count(*)::int FROM lyzana_analysis_photos p WHERE p.analysis_id = a.id AND p.deleted_at IS NULL) AS "photoCount"
  FROM lyzana_analyses a JOIN lyzana_users u ON u.id = a.user_id`;
const photoSelect = `SELECT p.id, p.analysis_id AS "analysisId", a.user_id AS "userId", u.phone, u.display_name AS "displayName", a.kind,
  p.area_id AS "areaId", p.content_type AS "contentType", p.byte_size AS "byteSize", p.created_at AS "createdAt"
  FROM lyzana_analysis_photos p JOIN lyzana_analyses a ON a.id = p.analysis_id JOIN lyzana_users u ON u.id = a.user_id`;
const reportSelect = `SELECT r.id, r.analysis_id AS "analysisId", a.user_id AS "userId", u.phone, u.display_name AS "displayName", a.kind,
  r.report->>'summary' AS summary, a.source, r.created_at AS "createdAt" FROM lyzana_reports r
  JOIN lyzana_analyses a ON a.id = r.analysis_id JOIN lyzana_users u ON u.id = a.user_id`;

type ReportRow = {
  id: string;
  analysisId: string;
  kind: Kind;
  report: Record<string, unknown>;
  createdAt: Date | string;
  photos: { id: string; areaId: string }[];
};

const ownedReportSelect = `SELECT r.id, a.id AS "analysisId", a.kind, r.report, r.created_at AS "createdAt",
  COALESCE((
    SELECT json_agg(json_build_object('id', p.id, 'areaId', p.area_id) ORDER BY p.created_at, p.id)
    FROM lyzana_analysis_photos p WHERE p.analysis_id = a.id AND p.deleted_at IS NULL
  ), '[]'::json) AS photos
  FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id
  WHERE a.user_id = $1 AND a.deleted_at IS NULL AND r.deleted_at IS NULL`;

function formatReport(row: ReportRow) {
  return {
    id: row.id, kind: row.kind, createdAt: new Date(row.createdAt).getTime(), ...row.report,
    photos: row.photos.map((photo) => ({ ...photo, contentUrl: `/v1/analyses/${row.analysisId}/photos/${photo.id}/content` })),
  };
}

async function getReport(pool: Pool, analysisId: string, userId: string) {
  const result = await pool.query<ReportRow>(`${ownedReportSelect} AND a.id = $2
    AND EXISTS (SELECT 1 FROM lyzana_users WHERE id = $1 AND deleted_at IS NULL)`, [userId, analysisId]);
  const row = result.rows[0];
  if (!row) throw notFound();
  return formatReport(row);
}
async function sendPhoto(pool: Pool, photoId: string, mode: string, userId?: string) {
  const photo = await pool.query(`SELECT p.file_key, p.content_type FROM lyzana_analysis_photos p JOIN lyzana_analyses a ON a.id = p.analysis_id JOIN lyzana_users u ON u.id = a.user_id WHERE p.id = $1 AND u.auth_mode = $2 AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND ($3::uuid IS NULL OR u.id = $3)`, [photoId, mode, userId ?? null]);
  const row = photo.rows[0];
  if (!row || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(row.file_key)) throw notFound();
  try { return { bytes: await readFile(resolve(uploadRoot(), row.file_key)), type: row.content_type }; }
  catch { throw notFound(); }
}

export function createAnalysisRouter(pool: Pool, config: ServerConfig) {
  const router = express.Router();
  const auth = new AuthService(pool, config);
  router.use(async (req, res, next) => {
    const account = await auth.getAccount(token(req));
    if (!account) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
    res.locals.account = account;
    next();
  });
  router.get('/', async (_req, res) => {
    const userId = res.locals.account.id;
    const history = await pool.query<{ freeAnalysisUsed: boolean; reports: ReportRow[] }>(`
      SELECT u.free_analysis_used AS "freeAnalysisUsed",
        COALESCE((
          SELECT json_agg(recent ORDER BY recent."createdAt" DESC, recent.id DESC)
          FROM (${ownedReportSelect} ORDER BY r.created_at DESC, r.id DESC LIMIT 100) recent
        ), '[]'::json) AS reports
      FROM lyzana_users u WHERE u.id = $1 AND u.deleted_at IS NULL`, [userId]);
    const row = history.rows[0];
    if (!row) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
    res.json({ reports: row.reports.map(formatReport), freeAnalysisUsed: row.freeAnalysisUsed });
  });
  router.post('/', async (req, res) => {
    const clientId = id(req.body?.clientId);
    const kind = req.body?.kind as Kind;
    if (kind !== 'skin' && kind !== 'hair') throw invalid();
    const userId = res.locals.account.id;
    const result = await inTransaction(pool, async (db) => {
      const user = await db.query('SELECT id, free_analysis_used FROM lyzana_users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [userId]);
      if (!user.rows[0]) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
      const existing = await db.query<Analysis>('SELECT * FROM lyzana_analyses WHERE user_id = $1 AND client_id = $2', [userId, clientId]);
      if (existing.rows[0]) {
        if (existing.rows[0].deleted_at) throw notFound();
        if (existing.rows[0].kind !== kind) throw invalid();
        return existing.rows[0];
      }
      await ensureEnabled(db, config.otp.mode);
      if (user.rows[0].free_analysis_used) throw new ApiError(402, 'subscription_required', 'برای آنالیز بعدی، اشتراک لازم است.');
      const pending = await db.query<Analysis>('SELECT * FROM lyzana_analyses WHERE user_id = $1 AND status = $2 AND kind = $3 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1', [userId, 'uploading', kind]);
      if (pending.rows[0]) return pending.rows[0];
      const created = await db.query<Analysis>('INSERT INTO lyzana_analyses(id,user_id,client_id,kind) VALUES($1,$2,$3,$4) RETURNING *', [randomUUID(), userId, clientId, kind]);
      return created.rows[0];
    });
    res.status(201).json({ id: result.id, status: result.status });
  });
  router.put('/:id/photos/:areaId', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'], limit: '6mb' }), async (req, res) => {
    const analysisId = id(req.params.id);
    const bytes = req.body;
    const type = Buffer.isBuffer(bytes) ? imageType(bytes) : null;
    if (!type) throw new ApiError(400, 'invalid_photo', 'یک عکس JPEG، PNG یا WebP معتبر انتخاب کنید.');
    const fileKey = randomUUID() + '.' + type.extension;
    await mkdir(uploadRoot(), { recursive: true });
    let written = false;
    let oldKey: string | null = null;
    try {
      const photo = await inTransaction(pool, async (db) => {
        const user = await db.query('SELECT id FROM lyzana_users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [res.locals.account.id]);
        if (!user.rows[0]) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
        const analysis = await db.query<Analysis>('SELECT * FROM lyzana_analyses WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE', [analysisId, res.locals.account.id]);
        const row = analysis.rows[0];
        if (!row) throw notFound();
        if (row.status !== 'uploading') throw new ApiError(409, 'analysis_completed', 'عکس‌های گزارش نهایی قابل تغییر نیستند.');
        if (!areas[row.kind].includes(req.params.areaId as string)) throw invalid();
        const existing = await db.query('SELECT file_key, deleted_at FROM lyzana_analysis_photos WHERE analysis_id = $1 AND area_id = $2 FOR UPDATE', [analysisId, req.params.areaId]);
        if (existing.rows[0]?.deleted_at) throw new ApiError(409, 'photo_trashed', 'ابتدا عکس قبلی را از سطل زباله بازیابی یا برای همیشه حذف کنید.');
        oldKey = existing.rows[0]?.file_key ?? null;
        await writeFile(resolve(uploadRoot(), fileKey), bytes, { flag: 'wx', mode: 0o600 });
        written = true;
        const saved = await db.query(`INSERT INTO lyzana_analysis_photos(id,analysis_id,area_id,file_key,content_type,byte_size) VALUES($1,$2,$3,$4,$5,$6)
          ON CONFLICT(analysis_id,area_id) DO UPDATE SET file_key=EXCLUDED.file_key,content_type=EXCLUDED.content_type,byte_size=EXCLUDED.byte_size RETURNING id`, [randomUUID(), analysisId, req.params.areaId, fileKey, type.type, bytes.length]);
        return saved.rows[0];
      });
      if (oldKey) await unlink(resolve(uploadRoot(), oldKey)).catch(() => undefined);
      res.status(201).json(photo);
    } catch (error) {
      if (written) await unlink(resolve(uploadRoot(), fileKey)).catch(() => undefined);
      throw error;
    }
  });
  router.post('/:id/complete', async (req, res) => {
    const analysisId = id(req.params.id);
    const userId = res.locals.account.id;
    await inTransaction(pool, async (db) => {
      const user = await db.query('SELECT id, free_analysis_used FROM lyzana_users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [userId]);
      if (!user.rows[0]) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
      const analysis = await db.query<Analysis>('SELECT * FROM lyzana_analyses WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE', [analysisId, userId]);
      const row = analysis.rows[0];
      if (!row) throw notFound();
      if (row.status === 'completed') return;
      await ensureEnabled(db, config.otp.mode);
      if (user.rows[0].free_analysis_used) throw new ApiError(402, 'subscription_required', 'برای آنالیز بعدی، اشتراک لازم است.');
      const photos = await db.query('SELECT area_id FROM lyzana_analysis_photos WHERE analysis_id = $1 AND deleted_at IS NULL', [analysisId]);
      if (photos.rows.length !== areas[row.kind].length) throw new ApiError(400, 'photos_required', 'همهٔ عکس‌های این آنالیز را بارگذاری کنید.');
      const document = reportDocument(req.body?.report, row.kind);
      await db.query('INSERT INTO lyzana_reports(id,analysis_id,report) VALUES($1,$2,$3)', [randomUUID(), analysisId, JSON.stringify(document)]);
      await db.query("UPDATE lyzana_analyses SET status = 'completed', completed_at = clock_timestamp() WHERE id = $1", [analysisId]);
      await db.query('UPDATE lyzana_users SET free_analysis_used = true WHERE id = $1', [userId]);
    });
    res.json({ report: await getReport(pool, analysisId, userId) });
  });
  router.get('/:id/photos/:photoId/content', async (req, res) => {
    const analysisId = id(req.params.id);
    const photoId = id(req.params.photoId);
    const match = await pool.query('SELECT id FROM lyzana_analysis_photos WHERE id = $1 AND analysis_id = $2', [photoId, analysisId]);
    if (!match.rowCount) throw notFound();
    const photo = await sendPhoto(pool, photoId, config.otp.mode, res.locals.account.id);
    res.type(photo.type).set('Content-Disposition', 'inline').send(photo.bytes);
  });
  return router;
}

export function createAdminAnalysisRouter(pool: Pool, config: ServerConfig) {
  const router = express.Router();
  const mode = config.otp.mode;
  for (const resource of ['analyses', 'reports', 'photos'] as const) {
    router.get('/' + resource, async (req, res) => {
      const kind = enumFilter(req, 'type', ['skin', 'hair']) ?? enumFilter(req, 'kind', ['skin', 'hair']);
      const status = enumFilter(req, 'status', ['uploading', 'completed']);
      const area = resource === 'photos' ? enumFilter(req, 'area', Object.keys(photoAreas)) : null;
      const alias = resource === 'analyses' ? 'a' : resource === 'reports' ? 'r' : 'p';
      const kindName = labelSql('a.kind', { skin: 'پوست', hair: 'مو و پوست سر' });
      const statusName = labelSql('a.status', { uploading: 'دریافت عکس در انتظار عکس', completed: 'تکمیل‌شده' });
      const sortColumns: Record<string, string> = resource === 'analyses' ? { date: 'a.created_at', name: "COALESCE(NULLIF(u.display_name, ''), u.phone)", type: kindName, status: statusName }
        : resource === 'reports' ? { date: 'r.created_at', name: "COALESCE(NULLIF(u.display_name, ''), u.phone)", type: kindName, source: 'a.source' }
          : { date: 'p.created_at', name: "COALESCE(NULLIF(u.display_name, ''), u.phone)", type: kindName, area: labelSql('p.area_id', photoAreas), size: 'p.byte_size' };
      const { page, pageSize, offset, search, from, to, order } = listQuery(req, sortColumns, `${alias}.id`);
      const ownVisibility = resource === 'reports' ? 'AND r.deleted_at IS NULL' : resource === 'photos' ? 'AND p.deleted_at IS NULL' : '';
      const fields = ['u.phone', "replace(u.phone, '+98', '0')", 'u.display_name', 'u.id', 'a.id', `${alias}.id`, 'a.kind', kindName, 'a.status', statusName];
      if (resource === 'reports') fields.push("r.report->>'summary'", 'a.source', labelSql('a.source', { prototype: 'آزمایشی نمونه' }));
      if (resource === 'photos') fields.push('p.area_id', labelSql('p.area_id', photoAreas), 'p.content_type', 'p.byte_size');
      const where = `WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL ${ownVisibility}
        AND ${searchSql(fields, 2)} AND ($3::text IS NULL OR a.kind=$3) AND ($4::text IS NULL OR a.status=$4)
        AND ($5::timestamptz IS NULL OR ${alias}.created_at >= $5) AND ($6::timestamptz IS NULL OR ${alias}.created_at < $6)
        ${resource === 'photos' ? 'AND ($7::text IS NULL OR p.area_id = $7)' : ''}`;
      const select = resource === 'analyses' ? analysisSelect : resource === 'reports' ? reportSelect : photoSelect;
      const values = [mode, search, kind, status, from, to, ...(resource === 'photos' ? [area] : [])];
      const result = await pool.query(`${select} ${where} ORDER BY ${order} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, pageSize, offset]);
      const count = await pool.query(`SELECT count(*)::int AS total FROM (${select} ${where}) items`, values);
      res.json({ items: result.rows.map((row) => resource === 'photos' ? { ...row, contentUrl: `/v1/admin/photos/${row.id}/content` } : row), total: count.rows[0].total, page, pageSize });
    });
  }
  router.get('/analyses/:id', async (req, res) => {
    const analysisId = id(req.params.id);
    const result = await pool.query(`${analysisSelect} WHERE a.id = $1 AND u.auth_mode = $2 AND a.deleted_at IS NULL AND u.deleted_at IS NULL`, [analysisId, mode]);
    if (!result.rows[0]) throw notFound();
    const photos = await pool.query(`${photoSelect} WHERE a.id=$1 AND u.auth_mode=$2 AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND u.deleted_at IS NULL ORDER BY p.created_at`, [analysisId, mode]);
    const report = await pool.query('SELECT id, report FROM lyzana_reports WHERE analysis_id=$1 AND deleted_at IS NULL', [analysisId]);
    res.json({ ...result.rows[0], photos: photos.rows.map((row) => ({ ...row, contentUrl: `/v1/admin/photos/${row.id}/content` })), report: report.rows[0] ? { id: report.rows[0].id, ...report.rows[0].report } : null });
  });
  router.get('/reports/:id', async (req, res) => {
    const reportId = id(req.params.id);
    const result = await pool.query(`${reportSelect} WHERE r.id=$1 AND u.auth_mode=$2 AND r.deleted_at IS NULL AND a.deleted_at IS NULL AND u.deleted_at IS NULL`, [reportId, mode]);
    if (!result.rows[0]) throw notFound();
    const content = await pool.query('SELECT report FROM lyzana_reports WHERE id=$1 AND deleted_at IS NULL', [reportId]);
    if (!content.rows[0]) throw notFound();
    const photos = await pool.query(`${photoSelect} WHERE a.id=$1 AND u.auth_mode=$2 AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND u.deleted_at IS NULL ORDER BY p.created_at`, [result.rows[0].analysisId, mode]);
    res.json({ ...result.rows[0], report: content.rows[0].report, photos: photos.rows.map((row) => ({ ...row, contentUrl: `/v1/admin/photos/${row.id}/content` })) });
  });
  router.get('/photos/:id/content', async (req, res) => {
    const photo = await sendPhoto(pool, id(req.params.id), mode);
    res.type(photo.type).set('Content-Disposition', 'inline').send(photo.bytes);
  });
  return router;
}
