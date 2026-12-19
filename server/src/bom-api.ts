import { Router, type Request } from 'express';
import type { Pool } from 'pg';
import { ApiError } from './api-error.js';
import { AuthService } from './auth.js';
import type { ServerConfig } from './config.js';
import { apiCallItem, OpenRouterCostTracker, type OpenRouterOptions } from './openrouter-cost.js';

const invalid = () => new ApiError(400, 'invalid_bom_filter', 'بازهٔ تاریخ یا فیلتر هزینه معتبر نیست.');
function date(value: unknown) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) throw invalid();
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw invalid();
  return value;
}
function filters(req: Request) {
  const from = date(req.query.from);
  const to = date(req.query.to);
  if (from && to && from > to) throw invalid();
  const integer = (value: unknown, fallback: number, maximum: number) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d{0,5}$/.test(value) || Number(value) > maximum) throw invalid();
    return Number(value);
  };
  if (req.query.q !== undefined && (typeof req.query.q !== 'string' || req.query.q.length > 160)) throw invalid();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().replace(/[\\%_]/g, '\\$&') : '';
  return { from, to, q, page: integer(req.query.page, 1, 100000), pageSize: integer(req.query.pageSize, 20, 100) };
}

/** Mounted under /v1/admin/bom; this router independently verifies the confidential owner boundary. */
export function createBomApiRouter(pool: Pool, config: ServerConfig, options: OpenRouterOptions = {}) {
  const router = Router();
  const auth = new AuthService(pool, config);
  const tracker = new OpenRouterCostTracker(pool, config.otp.mode, options);
  router.use(async (req, res, next) => {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.get('Authorization') ?? '')?.[1];
    const account = token && await auth.getAccount(token);
    if (!account) throw new ApiError(401, 'unauthorized', 'برای ادامه وارد حساب کاربری شوید.');
    const membership = await pool.query(`SELECT a.user_id FROM lyzana_admins a JOIN lyzana_users u ON u.id=a.user_id
      WHERE a.user_id=$1 AND a.role='owner' AND a.active AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode=$2`, [account.id, config.otp.mode]);
    if (!membership.rowCount) throw new ApiError(403, 'owner_required', 'اطلاعات مالی فقط برای مدیر اصلی در دسترس است.');
    res.locals.bomOwnerId = account.id;
    next();
  });

  router.get('/api-usage', async (req, res) => {
    const { from, to, q, page, pageSize } = filters(req);
    const values = [config.otp.mode, from, to, q];
    const where = `WHERE auth_mode=$1 AND ($2::date IS NULL OR (occurred_at AT TIME ZONE 'Asia/Tehran')::date >= $2::date)
      AND ($3::date IS NULL OR (occurred_at AT TIME ZONE 'Asia/Tehran')::date <= $3::date)
      AND ($4='' OR model ILIKE '%'||$4||'%' OR provider ILIKE '%'||$4||'%' OR generation_id ILIKE '%'||$4||'%' OR status ILIKE '%'||$4||'%')`;
    const [items, totals, daily, models] = await Promise.all([
      pool.query(`SELECT * FROM lyzana_bom_api_calls ${where} ORDER BY occurred_at DESC,id DESC LIMIT $5 OFFSET $6`, [...values, pageSize, (page - 1) * pageSize]),
      pool.query(`SELECT count(*)::int AS calls,count(*) FILTER(WHERE cost_usd IS NULL)::int AS unpriced,
        COALESCE(sum(cost_usd),0)::text AS "costUsd",COALESCE(sum(input_tokens),0)::text AS "inputTokens",COALESCE(sum(output_tokens),0)::text AS "outputTokens"
        FROM lyzana_bom_api_calls ${where}`, values),
      pool.query(`SELECT to_char((occurred_at AT TIME ZONE 'Asia/Tehran')::date,'YYYY-MM-DD') AS day,
        COALESCE(sum(cost_usd),0)::text AS "costUsd",count(*)::int AS calls FROM lyzana_bom_api_calls ${where} GROUP BY day ORDER BY day`, values),
      pool.query(`SELECT model,COALESCE(sum(cost_usd),0)::text AS "costUsd",count(*)::int AS calls
        FROM lyzana_bom_api_calls ${where} GROUP BY model ORDER BY sum(cost_usd) DESC NULLS LAST,model`, values),
    ]);
    const row = totals.rows[0];
    const inputTokens = Number(row.inputTokens);
    const outputTokens = Number(row.outputTokens);
    if (!Number.isSafeInteger(inputTokens) || !Number.isSafeInteger(outputTokens)) throw new ApiError(503, 'bom_totals_unavailable', 'جمع مصرف توکن‌ها در دسترس نیست.');
    res.json({ items: items.rows.map(apiCallItem), total: row.calls, page, pageSize, configured: tracker.configured,
      summary: { calls: row.calls, unpriced: row.unpriced, costUsd: row.costUsd, inputTokens, outputTokens }, daily: daily.rows, models: models.rows });
  });

  router.post('/api-usage/import', async (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some((key) => key !== 'generationId')) {
      throw new ApiError(400, 'invalid_generation_id', 'فقط شناسهٔ generation را وارد کنید.');
    }
    const item = await tracker.importGeneration(req.body.generationId, res.locals.bomOwnerId);
    res.json({ item });
  });
  return router;
}
