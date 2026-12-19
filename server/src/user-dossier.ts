import { Router, type Request } from 'express';
import type { Pool } from 'pg';
import { ApiError } from './api-error.js';
import type { ServerConfig } from './config.js';

const missing = () => new ApiError(404, 'user_not_found', 'کاربر پیدا نشد.');
const invalid = () => new ApiError(400, 'invalid_profile_query', 'درخواست پروندهٔ کاربر معتبر نیست.');

function parseId(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw invalid();
  return value;
}
function pagination(req: Request) {
  const integer = (key: string, fallback: number, max: number) => {
    const value = req.query[key];
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9][0-9]{0,5}$/.test(value) || +value > max) throw invalid();
    return +value;
  };
  const page = integer('page', 1, 100000), pageSize = integer('pageSize', 20, 100);
  return { page, pageSize, offset: (page - 1) * pageSize };
}

async function findUser(pool: Pool, userId: string, mode: string) {
  const result = await pool.query(`SELECT u.id, u.phone, u.display_name AS "displayName", u.created_at AS "createdAt",
      u.first_signed_in_at AS "firstSignedInAt", u.profile_photo_url AS "profilePhotoUrl",
      (SELECT max(s.signed_in_at) FROM lyzana_sign_ins s WHERE s.user_id = u.id) AS "lastSignedInAt",
      (SELECT count(*)::int FROM lyzana_analyses a WHERE a.user_id = u.id AND a.deleted_at IS NULL) AS "analysisCount",
      (SELECT count(*)::int FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id
        WHERE a.user_id = u.id AND a.deleted_at IS NULL AND r.deleted_at IS NULL) AS "reportCount"
    FROM lyzana_users u WHERE u.id = $1 AND u.auth_mode = $2 AND u.deleted_at IS NULL`, [userId, mode]);
  if (!result.rows[0]) throw missing();
  return result.rows[0];
}

/** Mounted only inside the existing authenticated admin router. */
export function createUserDossierRouter(pool: Pool, config: ServerConfig) {
  const router = Router();
  const mode = config.otp.mode;
  router.use((_req, res, next) => {
    if (!res.locals.admin) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
    next();
  });

  router.get('/users/:id/profile', async (req, res) => {
    const userId = parseId(req.params.id);
    const user = await findUser(pool, userId, mode);
    const [device, activity] = await Promise.all([
      pool.query(`SELECT d.device || jsonb_build_object('observedAt', d.observed_at) AS device FROM lyzana_user_devices d
        JOIN lyzana_users u ON u.id = d.user_id WHERE d.user_id = $1 AND u.auth_mode = $2 AND u.deleted_at IS NULL`, [userId, mode]),
      pool.query(`SELECT id, kind, created_at AS "createdAt", analysis_id AS "analysisId", report_id AS "reportId" FROM (
        SELECT 'sign_in:' || s.id::text AS id, 'sign_in' AS kind, s.signed_in_at AS created_at, NULL::uuid AS analysis_id, NULL::uuid AS report_id
          FROM lyzana_sign_ins s WHERE s.user_id = $1
        UNION ALL
        SELECT 'analysis_started:' || a.id::text, 'analysis_started', a.created_at, a.id, NULL::uuid
          FROM lyzana_analyses a WHERE a.user_id = $1 AND a.deleted_at IS NULL
        UNION ALL
        SELECT 'analysis_completed:' || a.id::text, 'analysis_completed', a.completed_at, a.id, NULL::uuid
          FROM lyzana_analyses a WHERE a.user_id = $1 AND a.deleted_at IS NULL AND a.status = 'completed' AND a.completed_at IS NOT NULL
        UNION ALL
        SELECT 'photo_uploaded:' || p.id::text, 'photo_uploaded', p.created_at, a.id, NULL::uuid
          FROM lyzana_analysis_photos p JOIN lyzana_analyses a ON a.id = p.analysis_id
          WHERE a.user_id = $1 AND a.deleted_at IS NULL AND p.deleted_at IS NULL
        UNION ALL
        SELECT 'report_created:' || r.id::text, 'report_created', r.created_at, a.id, r.id
          FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id
          WHERE a.user_id = $1 AND a.deleted_at IS NULL AND r.deleted_at IS NULL
      ) events WHERE EXISTS (SELECT 1 FROM lyzana_users u WHERE u.id = $1 AND u.auth_mode = $2 AND u.deleted_at IS NULL)
      ORDER BY created_at DESC, id LIMIT 20`, [userId, mode]),
    ]);
    res.json({ user, device: device.rows[0]?.device ?? null, recentActivity: activity.rows });
  });

  router.get('/users/:id/profile/:view', async (req, res) => {
    const userId = parseId(req.params.id);
    const view = req.params.view;
    if (view !== 'sign-ins' && view !== 'analyses' && view !== 'reports' && view !== 'photos') throw missing();
    const { page, pageSize, offset } = pagination(req);
    const user = await findUser(pool, userId, mode);
    let columns: string, joined: string, visibility: string, date: string, id: string;
    switch (view) {
      case 'sign-ins':
        columns = `s.id, s.signed_in_at AS "signedInAt", CASE WHEN s.device IS NULL THEN NULL
          ELSE s.device || jsonb_build_object('observedAt', s.signed_in_at) END AS device`;
        joined = 'FROM lyzana_sign_ins s'; visibility = 's.user_id = $1'; date = 's.signed_in_at'; id = 's.id'; break;
      case 'analyses':
        columns = `a.id, a.user_id AS "userId", a.kind, a.status, a.source, a.created_at AS "createdAt", a.completed_at AS "completedAt",
          (SELECT count(*)::int FROM lyzana_analysis_photos p WHERE p.analysis_id = a.id AND p.deleted_at IS NULL) AS "photoCount"`;
        joined = 'FROM lyzana_analyses a'; visibility = 'a.user_id = $1 AND a.deleted_at IS NULL'; date = 'a.created_at'; id = 'a.id'; break;
      case 'reports':
        columns = `r.id, a.id AS "analysisId", a.user_id AS "userId", a.kind, a.source, r.report->>'summary' AS summary, r.created_at AS "createdAt"`;
        joined = 'FROM lyzana_reports r JOIN lyzana_analyses a ON a.id = r.analysis_id';
        visibility = 'a.user_id = $1 AND a.deleted_at IS NULL AND r.deleted_at IS NULL'; date = 'r.created_at'; id = 'r.id'; break;
      case 'photos':
        columns = `p.id, a.id AS "analysisId", a.user_id AS "userId", a.kind, p.area_id AS "areaId",
          p.content_type AS "contentType", p.byte_size AS "byteSize", p.created_at AS "createdAt"`;
        joined = 'FROM lyzana_analysis_photos p JOIN lyzana_analyses a ON a.id = p.analysis_id';
        visibility = 'a.user_id = $1 AND a.deleted_at IS NULL AND p.deleted_at IS NULL'; date = 'p.created_at'; id = 'p.id'; break;
    }
    const activeUser = 'AND EXISTS (SELECT 1 FROM lyzana_users u WHERE u.id = $1 AND u.auth_mode = $2 AND u.deleted_at IS NULL)';
    const [rows, count] = await Promise.all([
      pool.query(`SELECT ${columns} ${joined} WHERE ${visibility} ${activeUser} ORDER BY ${date} DESC, ${id} DESC LIMIT $3 OFFSET $4`, [userId, mode, pageSize, offset]),
      pool.query(`SELECT count(*)::int AS total ${joined} WHERE ${visibility} ${activeUser}`, [userId, mode]),
    ]);
    const items = view === 'sign-ins' ? rows.rows : rows.rows.map((row) => ({
      ...row, phone: user.phone, displayName: user.displayName,
      ...(view === 'photos' ? { contentUrl: `/v1/admin/photos/${row.id}/content` } : {}),
    }));
    res.json({ items, total: count.rows[0].total, page, pageSize });
  });
  return router;
}
