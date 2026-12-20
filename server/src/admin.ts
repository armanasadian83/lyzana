import { randomUUID } from 'node:crypto';
import express, { Router, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { ApiError } from './api-error.js';
import { AuthService, lockUserIdentity } from './auth.js';
import type { ServerConfig } from './config.js';
import { inTransaction } from './db.js';
import { createAdminAnalysisRouter } from './analyses.js';
import { createTrashRouter } from './trash.js';
import { auditActions, entityLabels, enumFilter, labelSql, listQuery, searchSql } from './admin-list.js';
import { createUserDossierRouter } from './user-dossier.js';
import { createBomRouter } from './bom.js';

export type AdminRole = 'owner' | 'editor' | 'viewer';
export type AdminAccount = {
  id: string; phone: string; displayName: string | null;
  role: AdminRole; active: boolean; createdAt: Date;
};

const roles: AdminRole[] = ['owner', 'editor', 'viewer'];
const adminColumns = 'u.id, u.phone, u.display_name AS "displayName", a.role, a.active, a.created_at AS "createdAt"';
const settingsColumns = 'app_name AS "appName", support_phone AS "supportPhone", new_analyses_enabled AS "newAnalysesEnabled", updated_at AS "updatedAt"';
const invalidInput = () => new ApiError(400, 'invalid_input', 'اطلاعات واردشده معتبر نیست.');
const forbidden = () => new ApiError(403, 'admin_required', 'دسترسی به پنل مدیریت برای این حساب فعال نیست.');
const ownerRequired = () => new ApiError(403, 'owner_required', 'این تغییر به دسترسی مدیر اصلی نیاز دارد.');

function parseId(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw invalidInput();
  return value;
}

function parsePhone(value: unknown) {
  if (typeof value !== 'string' || !/^\+989[0-9]{9}$/.test(value)) {
    throw new ApiError(400, 'invalid_phone', 'شمارهٔ موبایل ایران را با کد ‎+۹۸ وارد کنید.');
  }
  return value;
}

function parseRole(value: unknown): AdminRole {
  if (typeof value !== 'string' || !roles.includes(value as AdminRole)) throw invalidInput();
  return value as AdminRole;
}

function parseName(value: unknown) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidInput();
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length > 80 || /[\u0000-\u001F\u007F]/.test(name)) throw invalidInput();
  return name || null;
}

export async function writeAdminAudit(
  db: PoolClient, mode: string, actorId: string | null, action: string,
  targetId: string | null, metadata: Record<string, unknown>,
) {
  await db.query(`INSERT INTO lyzana_admin_audit (id, auth_mode, actor_user_id, action, target_id, metadata)
    VALUES ($1, $2, $3, $4, $5, $6)`, [randomUUID(), mode, actorId, action, targetId, JSON.stringify(metadata)]);
}

/** Local, explicit provisioning only. Public OTP verification never creates admin membership. */
export async function bootstrapOwner(pool: Pool, mode: 'test' | 'farazsms', phoneInput: string, displayNameInput?: string) {
  const phone = parsePhone(phoneInput);
  const displayName = parseName(displayNameInput);
  return inTransaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lyzana_admin_memberships'))");
    await lockUserIdentity(db, mode, phone);
    const owner = await db.query<{ phone: string }>(`SELECT u.phone FROM lyzana_admins a
      JOIN lyzana_users u ON u.id = a.user_id
      WHERE a.role = 'owner' AND a.active AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $1`, [mode]);
    if (owner.rows.some((row) => row.phone !== phone)) {
      throw new Error('An active owner already exists. Add further administrators through the admin panel.');
    }
    const user = await db.query<{ id: string }>(`INSERT INTO lyzana_users (id, auth_mode, phone, display_name)
      VALUES ($1, $2, $3, $4) ON CONFLICT (auth_mode, phone) DO UPDATE SET phone = EXCLUDED.phone
      WHERE lyzana_users.deleted_at IS NULL
      RETURNING id`, [randomUUID(), mode, phone, displayName]);
    if (!user.rows[0]) throw new Error('Restore the deleted user before provisioning an administrator.');
    const existing = await db.query('SELECT user_id, deleted_at, active, role FROM lyzana_admins WHERE user_id = $1', [user.rows[0].id]);
    if (existing.rows[0]?.deleted_at) throw new Error('Restore the deleted administrator before provisioning it.');
    if (existing.rows[0]?.active && existing.rows[0]?.role === 'owner') return { id: user.rows[0].id, created: false };
    await db.query(`INSERT INTO lyzana_admins (user_id, role) VALUES ($1, 'owner')
      ON CONFLICT (user_id) DO UPDATE SET role = 'owner', active = true, updated_at = clock_timestamp()
      WHERE lyzana_admins.deleted_at IS NULL`, [user.rows[0].id]);
    await writeAdminAudit(db, mode, null, 'admin.bootstrap', user.rows[0].id, { role: 'owner' });
    return { id: user.rows[0].id, created: true };
  });
}

export function createAdminRouter(pool: Pool, config: ServerConfig) {
  const router = Router();
  const auth = new AuthService(pool, config);
  const mode = config.otp.mode;

  router.use(async (req, res, next) => {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.get('Authorization') ?? '')?.[1];
    const account = token && await auth.getAccount(token);
    if (!account) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
    const result = await pool.query<AdminAccount>(`SELECT ${adminColumns} FROM lyzana_admins a
      JOIN lyzana_users u ON u.id = a.user_id WHERE a.user_id = $1 AND a.active AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $2`, [account.id, mode]);
    if (!result.rows[0]) throw forbidden();
    res.locals.admin = result.rows[0];
    next();
  });

  router.use(createBomRouter(pool, config));
  router.use(express.json({ limit: '8kb' }));
  router.use(createTrashRouter(pool, config));
  router.use(createUserDossierRouter(pool, config));

  // Recheck the actor under the membership lock for each write, so concurrent revocation
  // cannot leave a previously authorized request able to change protected records.
  async function mutate<T>(res: Response, required: 'owner' | 'editor', action: (db: PoolClient, actor: AdminAccount) => Promise<T>) {
    return inTransaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('lyzana_admin_memberships'))");
      const current = await db.query<AdminAccount>(`SELECT ${adminColumns} FROM lyzana_admins a
        JOIN lyzana_users u ON u.id = a.user_id WHERE a.user_id = $1 AND a.active AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $2`, [res.locals.admin.id, mode]);
      const actor = current.rows[0];
      if (!actor) throw forbidden();
      if (required === 'owner' ? actor.role !== 'owner' : actor.role === 'viewer') throw ownerRequired();
      return action(db, actor);
    });
  }

  router.get('/me', (_req, res) => res.json({ admin: res.locals.admin }));

  router.get('/overview', async (_req, res) => {
    const financeVisible = res.locals.admin.role === 'owner';
    const [counts, series, recentAnalyses, recentActivity] = await Promise.all([
      pool.query(`SELECT
        (SELECT count(*)::int FROM lyzana_users WHERE auth_mode = $1 AND deleted_at IS NULL) AS users,
        (SELECT count(*)::int FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id WHERE a.active AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $1) AS admins,
        (SELECT count(*)::int FROM lyzana_analyses a JOIN lyzana_users u ON u.id = a.user_id WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL) AS analyses,
        (SELECT count(*)::int FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id JOIN lyzana_users u ON u.id = a.user_id WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL AND r.deleted_at IS NULL) AS reports,
        (SELECT count(*)::int FROM lyzana_analysis_photos p JOIN lyzana_analyses a ON a.id = p.analysis_id JOIN lyzana_users u ON u.id = a.user_id WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL AND p.deleted_at IS NULL) AS photos,
        (SELECT count(*)::int FROM lyzana_analyses a JOIN lyzana_users u ON u.id = a.user_id WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL AND a.status = 'uploading') AS "pendingAnalyses",
        (SELECT count(*)::int FROM lyzana_analyses a JOIN lyzana_users u ON u.id = a.user_id WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL AND a.status = 'completed') AS "completedAnalyses"
      `, [mode]),
      pool.query(`WITH days AS (SELECT generate_series(
          (clock_timestamp() AT TIME ZONE 'Asia/Tehran')::date - 13,
          (clock_timestamp() AT TIME ZONE 'Asia/Tehran')::date, interval '1 day')::date AS day),
        users AS (SELECT (created_at AT TIME ZONE 'Asia/Tehran')::date AS day, count(*)::int AS count
          FROM lyzana_users WHERE auth_mode = $1 AND deleted_at IS NULL GROUP BY day),
        analyses AS (SELECT (a.created_at AT TIME ZONE 'Asia/Tehran')::date AS day, count(*)::int AS count
          FROM lyzana_analyses a JOIN lyzana_users u ON u.id = a.user_id WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL GROUP BY day)
        SELECT to_char(days.day, 'YYYY-MM-DD') AS date, coalesce(users.count, 0) AS users,
          coalesce(analyses.count, 0) AS analyses FROM days
        LEFT JOIN users ON users.day = days.day LEFT JOIN analyses ON analyses.day = days.day ORDER BY days.day`, [mode]),
      pool.query(`SELECT a.id, a.kind, a.status, a.source, a.created_at AS "createdAt", a.completed_at AS "completedAt",
          u.id AS "userId", u.phone, u.display_name AS "displayName"
        FROM lyzana_analyses a JOIN lyzana_users u ON u.id = a.user_id
        WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY a.created_at DESC, a.id LIMIT 5`, [mode]),
      pool.query(`SELECT e.id, e.action, e.target_id AS "targetId", e.metadata, e.created_at AS "createdAt",
          u.display_name AS "actorName", u.phone AS "actorPhone"
        FROM lyzana_admin_audit e LEFT JOIN lyzana_users u ON u.id = e.actor_user_id AND u.deleted_at IS NULL
        WHERE e.auth_mode = $1 AND e.deleted_at IS NULL AND ($2::boolean OR e.action NOT LIKE 'bom.%')
        ORDER BY e.created_at DESC, e.id LIMIT 5`, [mode, financeVisible]),
    ]);
    res.json({ counts: counts.rows[0], series: series.rows, recentAnalyses: recentAnalyses.rows, recentActivity: recentActivity.rows });
  });

  router.get('/users', async (req, res) => {
    const dateField = enumFilter(req, 'dateField', ['date', 'firstSignIn']) || 'date';
    const dateColumn = dateField === 'firstSignIn' ? 'u.first_signed_in_at' : 'u.created_at';
    const { page, pageSize, offset, search, from, to, order } = listQuery(req, {
      date: 'u.created_at', firstSignIn: 'u.first_signed_in_at', name: "COALESCE(NULLIF(u.display_name, ''), u.phone)", analyses: '"analysisCount"', reports: '"reportCount"',
    }, 'u.id');
    const filter = `u.auth_mode = $1 AND u.deleted_at IS NULL
      AND ${searchSql(['u.phone', "replace(u.phone, '+98', '0')", 'u.display_name', 'u.id'], 2)}
      AND ($3::timestamptz IS NULL OR ${dateColumn} >= $3) AND ($4::timestamptz IS NULL OR ${dateColumn} < $4)`;
    const values = [mode, search, from, to];
    const [items, total] = await Promise.all([
      pool.query(`SELECT u.id, u.phone, u.display_name AS "displayName", u.created_at AS "createdAt",
          u.first_signed_in_at AS "firstSignedInAt", u.profile_photo_url AS "profilePhotoUrl",
          (SELECT count(*)::int FROM lyzana_analyses a WHERE a.user_id = u.id AND a.deleted_at IS NULL) AS "analysisCount",
          (SELECT count(*)::int FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id WHERE a.user_id = u.id AND a.deleted_at IS NULL AND r.deleted_at IS NULL) AS "reportCount"
        FROM lyzana_users u WHERE ${filter} ORDER BY ${order} LIMIT $5 OFFSET $6`, [...values, pageSize, offset]),
      pool.query(`SELECT count(*)::int AS count FROM lyzana_users u WHERE ${filter}`, values),
    ]);
    res.json({ items: items.rows, total: total.rows[0].count, page, pageSize });
  });

  router.get('/users/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const result = await pool.query(`SELECT u.id, u.phone, u.display_name AS "displayName", u.created_at AS "createdAt",
        u.first_signed_in_at AS "firstSignedInAt", u.profile_photo_url AS "profilePhotoUrl",
        (SELECT count(*)::int FROM lyzana_analyses a WHERE a.user_id = u.id AND a.deleted_at IS NULL) AS "analysisCount",
        (SELECT count(*)::int FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id WHERE a.user_id = u.id AND a.deleted_at IS NULL AND r.deleted_at IS NULL) AS "reportCount"
      FROM lyzana_users u WHERE u.id = $1 AND u.auth_mode = $2 AND u.deleted_at IS NULL`, [id, mode]);
    if (!result.rows[0]) throw new ApiError(404, 'user_not_found', 'کاربر پیدا نشد.');
    const analyses = await pool.query(`SELECT a.id, a.kind, a.status, a.source, a.created_at AS "createdAt", a.completed_at AS "completedAt"
      FROM lyzana_analyses a WHERE a.user_id = $1 AND a.deleted_at IS NULL ORDER BY a.created_at DESC, a.id LIMIT 50`, [id]);
    res.json({ user: result.rows[0], analyses: analyses.rows });
  });

  router.get('/admins', async (_req, res) => {
    const result = await pool.query<AdminAccount>(`SELECT ${adminColumns} FROM lyzana_admins a
      JOIN lyzana_users u ON u.id = a.user_id WHERE u.auth_mode = $1 AND u.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY a.created_at, u.id`, [mode]);
    res.json({ items: result.rows });
  });

  router.post('/admins', async (req, res) => {
    const phone = parsePhone(req.body?.phone);
    const role = parseRole(req.body?.role);
    const displayName = parseName(req.body?.displayName);
    const admin = await mutate(res, 'owner', async (db, actor) => {
      await lockUserIdentity(db, mode, phone);
      const user = await db.query<{ id: string }>(`INSERT INTO lyzana_users (id, auth_mode, phone, display_name)
        VALUES ($1, $2, $3, $4) ON CONFLICT (auth_mode, phone) DO UPDATE SET phone = EXCLUDED.phone
        WHERE lyzana_users.deleted_at IS NULL RETURNING id`, [randomUUID(), mode, phone, displayName]);
      if (!user.rows[0]) throw new ApiError(409, 'user_trashed', 'ابتدا کاربر را از سطل زباله بازیابی کنید.');
      const id = user.rows[0].id;
      const existing = await db.query('SELECT user_id FROM lyzana_admins WHERE user_id = $1', [id]);
      if (existing.rowCount) throw new ApiError(409, 'admin_exists', 'این شماره در فهرست ادمین‌ها وجود دارد.');
      await db.query('INSERT INTO lyzana_admins (user_id, role) VALUES ($1, $2)', [id, role]);
      await writeAdminAudit(db, mode, actor.id, 'admin.created', id, { role });
      return (await db.query<AdminAccount>(`SELECT ${adminColumns} FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id WHERE a.user_id = $1`, [id])).rows[0];
    });
    res.status(201).json({ admin });
  });

  router.patch('/admins/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const role = req.body?.role === undefined ? undefined : parseRole(req.body.role);
    const active: unknown = req.body?.active;
    if (active !== undefined && typeof active !== 'boolean') throw invalidInput();
    if (role === undefined && active === undefined) throw invalidInput();
    const admin = await mutate(res, 'owner', async (db, actor) => {
      const current = (await db.query<AdminAccount>(`SELECT ${adminColumns} FROM lyzana_admins a
        JOIN lyzana_users u ON u.id = a.user_id WHERE a.user_id = $1 AND u.auth_mode = $2 AND a.deleted_at IS NULL AND u.deleted_at IS NULL`, [id, mode])).rows[0];
      if (!current) throw new ApiError(404, 'admin_not_found', 'ادمین پیدا نشد.');
      const nextRole = role ?? current.role;
      const nextActive = active === undefined ? current.active : active;
      if (id === actor.id && (nextRole !== 'owner' || !nextActive)) {
        throw new ApiError(409, 'self_lockout', 'مدیر اصلی نمی‌تواند دسترسی خودش را غیرفعال یا محدود کند.');
      }
      if (current.role === 'owner' && current.active && (nextRole !== 'owner' || !nextActive)) {
        const owners = await db.query(`SELECT count(*)::int AS count FROM lyzana_admins a
          JOIN lyzana_users u ON u.id = a.user_id WHERE a.active AND a.role = 'owner' AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $1`, [mode]);
        if (owners.rows[0].count <= 1) throw new ApiError(409, 'last_owner', 'حداقل یک مدیر اصلی فعال باید باقی بماند.');
      }
      await db.query('UPDATE lyzana_admins SET role = $2, active = $3, updated_at = clock_timestamp() WHERE user_id = $1', [id, nextRole, nextActive]);
      await writeAdminAudit(db, mode, actor.id, 'admin.updated', id, { from: { role: current.role, active: current.active }, to: { role: nextRole, active: nextActive } });
      return (await db.query<AdminAccount>(`SELECT ${adminColumns} FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id WHERE a.user_id = $1`, [id])).rows[0];
    });
    res.json({ admin });
  });

  router.get('/settings', async (_req, res) => {
    const settings = await pool.query(`SELECT ${settingsColumns} FROM lyzana_app_settings WHERE auth_mode = $1`, [mode]);
    res.json({ settings: settings.rows[0] });
  });

  router.patch('/settings', async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !['appName', 'supportPhone', 'newAnalysesEnabled'].includes(key))) throw invalidInput();
    const appName = body.appName === undefined ? undefined : parseName(body.appName);
    if (body.appName !== undefined && !appName) throw invalidInput();
    const supportPhone = body.supportPhone === undefined ? undefined : body.supportPhone === '' ? '' : parsePhone(body.supportPhone);
    const enabled = body.newAnalysesEnabled;
    if (enabled !== undefined && typeof enabled !== 'boolean') throw invalidInput();
    if (appName === undefined && supportPhone === undefined && enabled === undefined) throw invalidInput();
    const settings = await mutate(res, 'editor', async (db, actor) => {
      const current = (await db.query(`SELECT ${settingsColumns} FROM lyzana_app_settings WHERE auth_mode = $1 FOR UPDATE`, [mode])).rows[0];
      const result = await db.query(`UPDATE lyzana_app_settings SET app_name = $2, support_phone = $3,
        new_analyses_enabled = $4, updated_at = clock_timestamp(), updated_by = $5 WHERE auth_mode = $1 RETURNING ${settingsColumns}`,
      [mode, appName ?? current.appName, supportPhone ?? current.supportPhone, enabled ?? current.newAnalysesEnabled, actor.id]);
      await writeAdminAudit(db, mode, actor.id, 'settings.updated', mode, { fields: Object.keys(body) });
      return result.rows[0];
    });
    res.json({ settings });
  });

  router.get('/audit', async (req, res) => {
    const action = enumFilter(req, 'action', Object.keys(auditActions));
    const actionName = labelSql('e.action', auditActions);
    const { page, pageSize, offset, search, from, to, order } = listQuery(req, {
      date: 'e.created_at', action: actionName, name: "COALESCE(NULLIF(u.display_name, ''), u.phone)",
    }, 'e.id');
    const joined = 'FROM lyzana_admin_audit e LEFT JOIN lyzana_users u ON u.id = e.actor_user_id AND u.deleted_at IS NULL';
    const where = `WHERE e.auth_mode = $1 AND e.deleted_at IS NULL
      AND ${searchSql(['u.display_name', 'u.phone', "replace(u.phone, '+98', '0')", 'e.action', actionName, 'e.id', 'e.target_id', 'e.metadata', labelSql("e.metadata->>'entityType'", entityLabels)], 2)}
      AND ($3::timestamptz IS NULL OR e.created_at >= $3) AND ($4::timestamptz IS NULL OR e.created_at < $4)
      AND ($5::text IS NULL OR e.action = $5) AND ($6::boolean OR e.action NOT LIKE 'bom.%')`;
    const values = [mode, search, from, to, action, res.locals.admin.role === 'owner'];
    const [items, total] = await Promise.all([
      pool.query(`SELECT e.id, e.action, e.target_id AS "targetId", e.metadata, e.created_at AS "createdAt",
          u.display_name AS "actorName", u.phone AS "actorPhone"
        ${joined} ${where} ORDER BY ${order} LIMIT $7 OFFSET $8`, [...values, pageSize, offset]),
      pool.query(`SELECT count(*)::int AS count ${joined} ${where}`, values),
    ]);
    res.json({ items: items.rows, total: total.rows[0].count, page, pageSize });
  });

  router.use(createAdminAnalysisRouter(pool, config));
  return router;
}
