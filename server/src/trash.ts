import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { Router, type Request, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { ApiError } from './api-error.js';
import { lockUserIdentity } from './auth.js';
import type { ServerConfig } from './config.js';
import { inTransaction } from './db.js';
import { entityLabels, enumFilter, labelSql, listQuery, searchSql } from './admin-list.js';

const entityTypes = ['user', 'admin', 'analysis', 'report', 'photo', 'audit'] as const;
type EntityType = typeof entityTypes[number];
type Entity = {
  id: string; user_id: string | null; analysis_id: string | null; deleted_at: Date | null;
  user_deleted_at: Date | null; analysis_deleted_at: Date | null;
  phone: string | null; display_name: string | null; kind?: string; area_id?: string; action?: string;
};
type TrashItem = { id: string; entityType: EntityType; entityId: string; label: string; deletedAt: Date; deletedBy: string | null; metadata: Record<string, unknown> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tables: Record<EntityType, { table: string; key: string }> = {
  user: { table: 'lyzana_users', key: 'id' }, admin: { table: 'lyzana_admins', key: 'user_id' },
  analysis: { table: 'lyzana_analyses', key: 'id' }, report: { table: 'lyzana_reports', key: 'id' },
  photo: { table: 'lyzana_analysis_photos', key: 'id' }, audit: { table: 'lyzana_admin_audit', key: 'id' },
};
const trashColumns = `t.id, t.entity_type AS "entityType", t.entity_id AS "entityId", t.label,
  t.deleted_at AS "deletedAt", t.deleted_by AS "deletedBy", t.metadata,
  u.display_name AS "deletedByName", u.phone AS "deletedByPhone"`;
const missing = () => new ApiError(404, 'not_found', 'رکورد مورد نظر پیدا نشد.');
const parentTrashed = () => new ApiError(409, 'parent_trashed', 'ابتدا رکورد والد را از سطل زباله بازیابی کنید.');
const invalid = () => new ApiError(400, 'invalid_trash_request', 'درخواست سطل زباله معتبر نیست.');

function parseId(value: unknown) {
  if (typeof value !== 'string' || !uuid.test(value)) throw invalid();
  return value;
}
function parseType(value: unknown): EntityType {
  if (typeof value !== 'string' || !entityTypes.includes(value as EntityType)) throw invalid();
  return value as EntityType;
}
// Every SQL identifier below comes from a closed, server-owned map.
async function readEntity(db: PoolClient, type: EntityType, id: string, mode: string): Promise<Entity | undefined> {
  let query: string;
  switch (type) {
    case 'user': query = `SELECT u.id, u.id AS user_id, NULL::uuid AS analysis_id, u.deleted_at,
      NULL::timestamptz AS user_deleted_at, NULL::timestamptz AS analysis_deleted_at, u.phone, u.display_name
      FROM lyzana_users u WHERE u.id = $1 AND u.auth_mode = $2`; break;
    case 'admin': query = `SELECT a.user_id AS id, u.id AS user_id, NULL::uuid AS analysis_id, a.deleted_at,
      u.deleted_at AS user_deleted_at, NULL::timestamptz AS analysis_deleted_at, u.phone, u.display_name
      FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id WHERE a.user_id = $1 AND u.auth_mode = $2`; break;
    case 'analysis': query = `SELECT a.id, u.id AS user_id, a.id AS analysis_id, a.deleted_at,
      u.deleted_at AS user_deleted_at, NULL::timestamptz AS analysis_deleted_at, u.phone, u.display_name, a.kind
      FROM lyzana_analyses a JOIN lyzana_users u ON u.id = a.user_id WHERE a.id = $1 AND u.auth_mode = $2`; break;
    case 'report': query = `SELECT r.id, u.id AS user_id, a.id AS analysis_id, r.deleted_at,
      u.deleted_at AS user_deleted_at, a.deleted_at AS analysis_deleted_at, u.phone, u.display_name, a.kind
      FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id JOIN lyzana_users u ON u.id = a.user_id
      WHERE r.id = $1 AND u.auth_mode = $2`; break;
    case 'photo': query = `SELECT p.id, u.id AS user_id, a.id AS analysis_id, p.deleted_at,
      u.deleted_at AS user_deleted_at, a.deleted_at AS analysis_deleted_at, u.phone, u.display_name, a.kind, p.area_id
      FROM lyzana_analysis_photos p JOIN lyzana_analyses a ON a.id = p.analysis_id JOIN lyzana_users u ON u.id = a.user_id
      WHERE p.id = $1 AND u.auth_mode = $2`; break;
    case 'audit': query = `SELECT e.id, NULL::uuid AS user_id, NULL::uuid AS analysis_id, e.deleted_at,
      NULL::timestamptz AS user_deleted_at, NULL::timestamptz AS analysis_deleted_at,
      NULL::text AS phone, NULL::text AS display_name, e.action
      FROM lyzana_admin_audit e WHERE e.id = $1 AND e.auth_mode = $2`; break;
  }
  return (await db.query<Entity>(query, [id, mode])).rows[0];
}

async function lockEntity(db: PoolClient, type: EntityType, id: string, mode: string) {
  const found = await readEntity(db, type, id, mode);
  if (!found) throw missing();
  // Match the mobile write order so user/analysis purges cannot race an upload or completion.
  if (found.user_id) {
    if (found.phone) await lockUserIdentity(db, mode, found.phone);
    const user = await db.query('SELECT id FROM lyzana_users WHERE id = $1 AND auth_mode = $2 FOR UPDATE', [found.user_id, mode]);
    if (!user.rowCount) throw missing();
  }
  if (found.analysis_id) {
    const analysis = await db.query('SELECT id FROM lyzana_analyses WHERE id = $1 FOR UPDATE', [found.analysis_id]);
    if (!analysis.rowCount) throw missing();
  }
  const target = tables[type];
  const locked = await db.query(`SELECT ${target.key} FROM ${target.table} WHERE ${target.key} = $1 FOR UPDATE`, [id]);
  if (!locked.rowCount) throw missing();
  const current = await readEntity(db, type, id, mode);
  if (!current) throw missing();
  return current;
}

function label(type: EntityType, entity: Entity) {
  const kind = entity.kind === 'hair' ? 'مو' : 'پوست';
  const area: Record<string, string> = { front: 'روبرو', left: 'سمت چپ', right: 'سمت راست', forehead: 'پیشانی', hairline: 'خط رویش', part: 'فرق سر', crown: 'تاج سر' };
  const title = type === 'user' ? entity.display_name || 'کاربر'
    : type === 'admin' ? 'ادمین'
      : type === 'analysis' ? `آنالیز ${kind}`
        : type === 'report' ? `گزارش ${kind}`
          : type === 'photo' ? `عکس ${area[entity.area_id ?? ''] || 'آنالیز'}` : `رویداد ${entity.action}`;
  return `${title}${entity.phone ? ' · ' + entity.phone : ''}`.slice(0, 160);
}

async function audit(db: PoolClient, mode: string, actorId: string, action: string, type: EntityType, entityId: string) {
  await db.query(`INSERT INTO lyzana_admin_audit (id, auth_mode, actor_user_id, action, target_id, metadata)
    VALUES ($1, $2, $3, $4, $5, $6)`, [randomUUID(), mode, actorId, action, entityId, JSON.stringify({ entityType: type })]);
}

async function protectOwner(db: PoolClient, type: EntityType, entity: Entity, actorId: string, mode: string) {
  if (type !== 'user' && type !== 'admin') return;
  if (entity.id === actorId) throw new ApiError(409, 'self_lockout', 'نمی‌توانید حساب یا دسترسی مدیریت خودتان را حذف کنید.');
  const membership = await db.query(`SELECT role, active, deleted_at FROM lyzana_admins WHERE user_id = $1`, [entity.id]);
  const admin = membership.rows[0];
  if (admin?.role === 'owner' && admin.active && !admin.deleted_at) {
    const owners = await db.query(`SELECT count(*)::int AS count FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id
      WHERE a.role = 'owner' AND a.active AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $1`, [mode]);
    if (owners.rows[0].count <= 1) throw new ApiError(409, 'last_owner', 'حداقل یک مدیر اصلی فعال باید باقی بماند.');
  }
}

async function preserveAllowance(db: PoolClient, userId: string) {
  await db.query(`UPDATE lyzana_users u SET free_analysis_used = true WHERE u.id = $1 AND (
    EXISTS (SELECT 1 FROM lyzana_analyses a WHERE a.user_id = u.id AND a.status = 'completed') OR
    EXISTS (SELECT 1 FROM lyzana_analyses a JOIN lyzana_reports r ON r.analysis_id = a.id WHERE a.user_id = u.id))`, [userId]);
}

async function queuePhotos(db: PoolClient, analysisIds: string[], photoId?: string) {
  await db.query(`INSERT INTO lyzana_photo_cleanup (file_key)
    SELECT file_key FROM lyzana_analysis_photos WHERE analysis_id = ANY($1::uuid[]) OR id = $2::uuid
    ON CONFLICT (file_key) DO NOTHING`, [analysisIds, photoId ?? null]);
}

async function purgeEntity(db: PoolClient, type: EntityType, entity: Entity, mode: string) {
  if (entity.user_id && (type === 'analysis' || type === 'report')) await preserveAllowance(db, entity.user_id);
  if (type === 'user' || type === 'analysis') {
    const analysisIds = type === 'analysis' ? [entity.id]
      : (await db.query<{ id: string }>('SELECT id FROM lyzana_analyses WHERE user_id = $1 ORDER BY id FOR UPDATE', [entity.id])).rows.map((row) => row.id);
    await queuePhotos(db, analysisIds);
    // Remove independently trashed descendants as well as the selected trash entry.
    await db.query(`DELETE FROM lyzana_trash WHERE auth_mode = $1 AND (
      (entity_type = 'analysis' AND entity_id = ANY($2::uuid[])) OR
      (entity_type = 'report' AND entity_id IN (SELECT id FROM lyzana_reports WHERE analysis_id = ANY($2::uuid[]))) OR
      (entity_type = 'photo' AND entity_id IN (SELECT id FROM lyzana_analysis_photos WHERE analysis_id = ANY($2::uuid[]))))`, [mode, analysisIds]);
    await db.query('DELETE FROM lyzana_reports WHERE analysis_id = ANY($1::uuid[])', [analysisIds]);
    await db.query('DELETE FROM lyzana_analysis_photos WHERE analysis_id = ANY($1::uuid[])', [analysisIds]);
    await db.query('DELETE FROM lyzana_analyses WHERE id = ANY($1::uuid[])', [analysisIds]);
    if (type === 'user') {
      await db.query(`DELETE FROM lyzana_trash WHERE auth_mode = $1 AND entity_type IN ('user', 'admin') AND entity_id = $2`, [mode, entity.id]);
      await db.query('DELETE FROM lyzana_otp_challenges WHERE auth_mode = $1 AND phone = $2', [mode, entity.phone]);
      await db.query('DELETE FROM lyzana_users WHERE id = $1', [entity.id]);
    }
  } else {
    if (type === 'photo') await queuePhotos(db, [], entity.id);
    const target = tables[type];
    await db.query(`DELETE FROM ${target.table} WHERE ${target.key} = $1`, [entity.id]);
  }
}

export function createTrashRouter(pool: Pool, config: ServerConfig) {
  const router = Router();
  const mode = config.otp.mode;
  router.use('/trash', (_req, res, next) => {
    if (res.locals.admin?.role !== 'owner') throw new ApiError(403, 'owner_required', 'سطل زباله به دسترسی مدیر اصلی نیاز دارد.');
    next();
  });

  async function mutate<T>(res: Response, action: (db: PoolClient, actorId: string) => Promise<T>) {
    return inTransaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('lyzana_admin_memberships'))");
      const current = await db.query(`SELECT a.user_id FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id
        WHERE a.user_id = $1 AND a.active AND a.role = 'owner' AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $2`, [res.locals.admin.id, mode]);
      if (!current.rowCount) throw new ApiError(403, 'owner_required', 'دسترسی مدیر اصلی فعال نیست.');
      return action(db, current.rows[0].user_id);
    });
  }

  router.get('/trash', async (req, res) => {
    const type = enumFilter(req, 'type', entityTypes);
    const { page, pageSize, offset, search, from, to, order } = listQuery(req, {
      date: 't.deleted_at', name: 't.label', type: labelSql('t.entity_type', entityLabels), actor: "COALESCE(NULLIF(u.display_name, ''), u.phone)",
    }, 't.id');
    const joined = 'FROM lyzana_trash t LEFT JOIN lyzana_users u ON u.id = t.deleted_by';
    const where = `WHERE t.auth_mode = $1 AND ($2::text IS NULL OR t.entity_type = $2)
      AND ${searchSql(['t.label', "replace(t.label, '+98', '0')", 't.entity_type', labelSql('t.entity_type', entityLabels), 't.entity_id', 't.id', 't.metadata', 'u.display_name', 'u.phone', "replace(u.phone, '+98', '0')"], 3)}
      AND ($4::timestamptz IS NULL OR t.deleted_at >= $4) AND ($5::timestamptz IS NULL OR t.deleted_at < $5)`;
    const values = [mode, type, search, from, to];
    const [items, total] = await Promise.all([
      pool.query(`SELECT ${trashColumns} ${joined} ${where} ORDER BY ${order} LIMIT $6 OFFSET $7`, [...values, pageSize, offset]),
      pool.query(`SELECT count(*)::int AS count ${joined} ${where}`, values),
    ]);
    res.json({ items: items.rows, total: total.rows[0].count, page, pageSize });
  });

  const moveToTrash = async (req: Request, res: Response) => {
    const type = parseType(req.params.type);
    const entityId = parseId(req.params.id);
    const item = await mutate(res, async (db, actorId) => {
      const entity = await lockEntity(db, type, entityId, mode);
      if (entity.deleted_at) throw new ApiError(409, 'already_trashed', 'این رکورد در سطل زباله است.');
      if (entity.user_deleted_at || entity.analysis_deleted_at) throw parentTrashed();
      await protectOwner(db, type, entity, actorId, mode);
      if (entity.user_id && (type === 'analysis' || type === 'report')) await preserveAllowance(db, entity.user_id);
      const target = tables[type];
      await db.query(`UPDATE ${target.table} SET deleted_at = clock_timestamp() WHERE ${target.key} = $1`, [entityId]);
      if (type === 'user') {
        await db.query('DELETE FROM lyzana_sessions WHERE user_id = $1', [entityId]);
        await db.query('DELETE FROM lyzana_otp_challenges WHERE auth_mode = $1 AND phone = $2', [mode, entity.phone]);
      }
      const trashId = randomUUID();
      const metadata = { ...(entity.user_id ? { userId: entity.user_id } : {}), ...(entity.analysis_id ? { analysisId: entity.analysis_id } : {}) };
      await db.query(`INSERT INTO lyzana_trash (id, auth_mode, entity_type, entity_id, deleted_by, label, metadata)
        VALUES ($1, $2, $3, $4, $5, $6, $7)`, [trashId, mode, type, entityId, actorId, label(type, entity), JSON.stringify(metadata)]);
      await audit(db, mode, actorId, 'trash.moved', type, entityId);
      return (await db.query<TrashItem>(`SELECT ${trashColumns} FROM lyzana_trash t LEFT JOIN lyzana_users u ON u.id = t.deleted_by WHERE t.id = $1`, [trashId])).rows[0];
    });
    res.status(201).json({ item });
  };

  router.post('/trash/:id/restore', async (req, res) => {
    const trashId = parseId(req.params.id);
    await mutate(res, async (db, actorId) => {
      const found = (await db.query<{ entity_type: EntityType; entity_id: string }>('SELECT entity_type, entity_id FROM lyzana_trash WHERE id = $1 AND auth_mode = $2 FOR UPDATE', [trashId, mode])).rows[0];
      if (!found) throw missing();
      const entity = await lockEntity(db, found.entity_type, found.entity_id, mode);
      if (entity.user_deleted_at || entity.analysis_deleted_at) throw parentTrashed();
      const target = tables[found.entity_type];
      await db.query(`UPDATE ${target.table} SET deleted_at = NULL WHERE ${target.key} = $1`, [found.entity_id]);
      await db.query('DELETE FROM lyzana_trash WHERE id = $1', [trashId]);
      await audit(db, mode, actorId, 'trash.restored', found.entity_type, found.entity_id);
    });
    res.status(204).end();
  });

  router.post('/trash/:id/purge', async (req, res) => {
    const trashId = parseId(req.params.id);
    if (req.body?.confirm !== true) throw new ApiError(400, 'purge_confirmation_required', 'حذف دائمی را تأیید کنید.');
    await mutate(res, async (db, actorId) => {
      const found = (await db.query<{ entity_type: EntityType; entity_id: string }>('SELECT entity_type, entity_id FROM lyzana_trash WHERE id = $1 AND auth_mode = $2 FOR UPDATE', [trashId, mode])).rows[0];
      if (!found) throw missing();
      const entity = await lockEntity(db, found.entity_type, found.entity_id, mode);
      if (!entity.deleted_at) throw new ApiError(409, 'not_trashed', 'فقط رکورد موجود در سطل زباله قابل حذف دائمی است.');
      await protectOwner(db, found.entity_type, entity, actorId, mode);
      await purgeEntity(db, found.entity_type, entity, mode);
      await db.query('DELETE FROM lyzana_trash WHERE id = $1', [trashId]);
      await audit(db, mode, actorId, 'trash.purged', found.entity_type, found.entity_id);
    });
    // The durable queue is already committed. Filesystem failures never undo the purge.
    await drainPhotoCleanupQueue(pool).catch(() => undefined);
    res.status(204).end();
  });
  router.post('/trash/:type/:id', moveToTrash);
  return router;
}

export async function drainPhotoCleanupQueue(pool: Pool) {
  await inTransaction(pool, async (db) => {
    const keys = await db.query<{ file_key: string }>(`SELECT file_key FROM lyzana_photo_cleanup
      WHERE next_attempt_at <= clock_timestamp() ORDER BY created_at, file_key LIMIT 25 FOR UPDATE SKIP LOCKED`);
    const uploadDirectory = resolve(process.env.LYZANA_UPLOAD_DIR || 'F:/lyzana-tooling/uploads');
    for (const { file_key: key } of keys.rows) {
      const file = resolve(uploadDirectory, key);
      if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key) || !file.startsWith(uploadDirectory + sep)) continue;
      try {
        // Rechecking references protects shared files if an older schema ever permitted them.
        const referenced = await db.query('SELECT id FROM lyzana_analysis_photos WHERE file_key = $1 LIMIT 1', [key]);
        if (referenced.rowCount) throw new Error('Photo is still referenced.');
        await unlink(file).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
        await db.query('DELETE FROM lyzana_photo_cleanup WHERE file_key = $1', [key]);
      } catch {
        await db.query(`UPDATE lyzana_photo_cleanup SET attempts = attempts + 1,
          next_attempt_at = clock_timestamp() + interval '1 minute' WHERE file_key = $1`, [key]);
      }
    }
  });
}

/** Retry committed photo cleanup after failures/restarts without exposing storage paths. */
export function startPhotoCleanupWorker(pool: Pool) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try { await drainPhotoCleanupQueue(pool); }
    catch { console.error('Photo cleanup will retry after the database becomes available.'); }
    finally { running = false; }
  };
  void run();
  const timer = setInterval(() => { void run(); }, 30_000);
  timer.unref();
  return () => clearInterval(timer);
}
