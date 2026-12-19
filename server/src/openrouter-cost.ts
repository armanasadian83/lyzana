import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { ApiError } from './api-error.js';
import { inTransaction } from './db.js';

type Mode = 'test' | 'farazsms';
type Source = 'response' | 'generation';
type Failure = 'http_error' | 'provider_error' | 'network_error' | 'aborted' | 'invalid_response' | null;
export type ApiCallItem = {
  id: string; generationId: string | null; occurredAt: string; model: string; provider: string | null;
  status: 'completed' | 'failed' | 'unknown'; inputTokens: number | null; outputTokens: number | null; costUsd: string | null;
};
type CallRecord = Omit<ApiCallItem, 'id'> & { recordSource: Source; costSource: Source | null; httpStatus: number | null; failureKind: Failure };
type Stored = { id: string; generation_id: string | null; occurred_at: Date; model: string; provider: string | null;
  status: ApiCallItem['status']; input_tokens: string | null; output_tokens: string | null; cost_usd: string | null;
  record_source: Source; cost_source: Source | null; http_status: number | null; failure_kind: Failure };
export type OpenRouterOptions = { fetch?: typeof globalThis.fetch; apiKey?: () => string | undefined };
const generationPattern = /^gen-[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
const metadataEndpoint = 'https://openrouter.ai/api/v1/generation';
const completionsEndpoint = 'https://openrouter.ai/api/v1/chat/completions';
const unavailable = () => new ApiError(503, 'openrouter_unconfigured', 'کلید OpenRouter هنوز روی سرور تنظیم نشده است.');
const invalidMetadata = () => new ApiError(502, 'openrouter_invalid_response', 'اطلاعات دریافتی از OpenRouter معتبر نبود.');
const object = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown, limit: number) => typeof value === 'string' && value.trim() && value.length <= limit && !/[\u0000-\u001F\u007F]/.test(value) ? value.trim() : null;
const tokens = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

function providerTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match || match[1].startsWith('0000') || +match[2] > 23 || +match[3] > 59 || +match[4] > 59
    || +(match[6] ?? 0) > 14 || +(match[7] ?? 0) > 59 || (+match[6] === 14 && +match[7] !== 0)) return null;
  const day = new Date(match[1] + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === match[1] && Number.isFinite(Date.parse(value)) ? value : null;
}

export function validateGenerationId(value: unknown): string {
  if (typeof value !== 'string' || !generationPattern.test(value)) throw new ApiError(400, 'invalid_generation_id', 'شناسهٔ معتبر generation را وارد کنید.');
  return value;
}

/** Expand a provider's decimal token without passing money through binary arithmetic. */
function exactDecimal(value: string): string | null {
  if (value.length > 256) return null;
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d{1,4}))?$/.exec(value);
  if (!match) return null;
  const exponent = Number(match[3] ?? 0);
  if (Math.abs(exponent) > 1000) return null;
  const digits = match[1] + (match[2] ?? '');
  const split = match[1].length + exponent;
  const expanded = split <= 0 ? '0.' + '0'.repeat(-split) + digits
    : split >= digits.length ? digits + '0'.repeat(split - digits.length)
      : digits.slice(0, split) + '.' + digits.slice(split);
  const [whole, fraction = ''] = expanded.split('.');
  const integer = whole.replace(/^0+(?=\d)/, '');
  const decimals = fraction.replace(/0+$/, '');
  return integer + (decimals ? '.' + decimals : '');
}

type ProviderJson = { payload: Record<string, unknown>; costs: WeakMap<object, Map<string, string>> };
async function providerJson(response: Response, maxBytes: number): Promise<ProviderJson> {
  const reader = response.body?.getReader();
  if (!reader) throw invalidMetadata();
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) { await reader.cancel(); throw invalidMetadata(); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const raw = Buffer.concat(parts).toString('utf8');
  const costs = new WeakMap<object, Map<string, string>>();
  let payload: unknown;
  try {
    // Node >=22 exposes the original numeric lexeme through the reviver context.
    // The returned model response keeps its original shape; only the billing copy uses it.
    payload = JSON.parse(raw, function (this: object, key: string, value: unknown, context?: { source: string }) {
      if ((key === 'cost' || key === 'total_cost') && typeof value === 'number' && context?.source) {
        const fields = costs.get(this) ?? new Map<string, string>();
        fields.set(key, context.source);
        costs.set(this, fields);
      }
      return value;
    });
  } catch { throw invalidMetadata(); }
  const result = object(payload);
  if (!result) throw invalidMetadata();
  return { payload: result, costs };
}

function reportedCost(json: ProviderJson, container: Record<string, unknown> | null, key: string) {
  if (!container) return null;
  const value = typeof container[key] === 'string' ? container[key] as string : json.costs.get(container)?.get(key);
  return value === undefined ? null : exactDecimal(value);
}

export function apiCallItem(row: Stored): ApiCallItem {
  return { id: row.id, generationId: row.generation_id, occurredAt: new Date(row.occurred_at).toISOString(), model: row.model,
    provider: row.provider, status: row.status, inputTokens: row.input_tokens === null ? null : Number(row.input_tokens),
    outputTokens: row.output_tokens === null ? null : Number(row.output_tokens), costUsd: row.cost_usd };
}

async function requireOwner(db: PoolClient, mode: Mode, ownerId: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('lyzana_admin_memberships'))");
  const owner = await db.query(`SELECT a.user_id FROM lyzana_admins a JOIN lyzana_users u ON u.id = a.user_id
    WHERE a.user_id = $1 AND a.role = 'owner' AND a.active AND a.deleted_at IS NULL AND u.deleted_at IS NULL AND u.auth_mode = $2`, [ownerId, mode]);
  if (!owner.rowCount) throw new ApiError(403, 'owner_required', 'اطلاعات مالی فقط برای مدیر اصلی در دسترس است.');
}

/** Future server integration only. Existing analysis code does not invoke this client. */
export class OpenRouterCostTracker {
  private readonly fetcher: typeof globalThis.fetch;
  private readonly readKey: () => string | undefined;
  constructor(private readonly pool: Pool, private readonly mode: Mode, options: OpenRouterOptions = {}) {
    this.fetcher = options.fetch ?? globalThis.fetch;
    this.readKey = options.apiKey ?? (() => process.env.OPENROUTER_API_KEY);
  }
  get configured() { const key = this.readKey()?.trim(); return Boolean(key && !key.startsWith('REPLACE_')); }
  private key() { const key = this.readKey()?.trim(); if (!key || key.startsWith('REPLACE_')) throw unavailable(); return key; }

  private async save(record: CallRecord, pendingId?: string, ownerId?: string): Promise<ApiCallItem> {
    return inTransaction(this.pool, async (db) => {
      if (ownerId) await requireOwner(db, this.mode, ownerId);
      if (record.generationId) await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`lyzana.openrouter:${this.mode}:${record.generationId}`]);
      const existing = record.generationId
        ? (await db.query<Stored>('SELECT * FROM lyzana_bom_api_calls WHERE auth_mode=$1 AND generation_id=$2 FOR UPDATE', [this.mode, record.generationId])).rows[0]
        : undefined;
      const metadata = existing?.record_source === 'generation' && record.recordSource !== 'generation' ? {
        ...record, occurredAt: existing.occurred_at.toISOString(), model: existing.model, provider: existing.provider,
        status: existing.status, inputTokens: existing.input_tokens === null ? null : Number(existing.input_tokens),
        outputTokens: existing.output_tokens === null ? null : Number(existing.output_tokens), recordSource: 'generation' as const,
        httpStatus: existing.http_status, failureKind: existing.failure_kind,
      } : record;
      const keepCost = record.costUsd === null || (existing?.cost_source === 'generation' && record.costSource !== 'generation');
      const cost = keepCost && existing ? existing.cost_usd : record.costUsd;
      const costSource = keepCost && existing ? existing.cost_source : record.costSource;
      const id = existing?.id ?? pendingId ?? randomUUID();
      const values = [id, this.mode, record.generationId, metadata.occurredAt, metadata.model, metadata.provider,
        metadata.status, metadata.inputTokens, metadata.outputTokens, cost, metadata.recordSource, costSource, metadata.httpStatus, metadata.failureKind];
      const saved = await db.query<Stored>(`INSERT INTO lyzana_bom_api_calls
        (id,auth_mode,generation_id,occurred_at,model,provider,status,input_tokens,output_tokens,cost_usd,record_source,cost_source,http_status,failure_kind)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT(id) DO UPDATE SET generation_id=EXCLUDED.generation_id,occurred_at=EXCLUDED.occurred_at,model=EXCLUDED.model,
          provider=EXCLUDED.provider,status=EXCLUDED.status,input_tokens=EXCLUDED.input_tokens,output_tokens=EXCLUDED.output_tokens,
          cost_usd=EXCLUDED.cost_usd,record_source=EXCLUDED.record_source,cost_source=EXCLUDED.cost_source,http_status=EXCLUDED.http_status,
          failure_kind=EXCLUDED.failure_kind,updated_at=clock_timestamp() RETURNING *`, values);
      if (pendingId && pendingId !== id) await db.query('DELETE FROM lyzana_bom_api_calls WHERE id=$1 AND auth_mode=$2 AND generation_id IS NULL', [pendingId, this.mode]);
      if (ownerId) await db.query(`INSERT INTO lyzana_admin_audit(id,auth_mode,actor_user_id,action,target_id,metadata)
        VALUES($1,$2,$3,'bom.api_imported',$4,'{}'::jsonb)`, [randomUUID(), this.mode, ownerId, id]);
      return apiCallItem(saved.rows[0]);
    });
  }

  async importGeneration(value: unknown, ownerId: string): Promise<ApiCallItem> {
    const generationId = validateGenerationId(value);
    const key = this.key();
    let response: Response;
    try { response = await this.fetcher(`${metadataEndpoint}?id=${encodeURIComponent(generationId)}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15_000),
    }); } catch { throw new ApiError(502, 'openrouter_unavailable', 'ارتباط با OpenRouter برقرار نشد. دوباره تلاش کنید.'); }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 404) throw new ApiError(404, 'generation_not_found', 'این generation برای کلید تنظیم‌شده پیدا نشد.');
      if (response.status === 429) throw new ApiError(429, 'openrouter_rate_limited', 'محدودیت موقت OpenRouter؛ کمی بعد دوباره تلاش کنید.');
      throw new ApiError(502, 'openrouter_unavailable', 'دریافت اطلاعات هزینه از OpenRouter انجام نشد.');
    }
    const json = await providerJson(response, 1024 * 1024);
    const data = object(json.payload.data);
    const model = text(data?.model, 200);
    const createdAt = providerTimestamp(data?.created_at);
    if (!data || data.id !== generationId || !model || !createdAt) throw invalidMetadata();
    const cost = reportedCost(json, data, 'total_cost');
    const failed = data.cancelled === true || data.finish_reason === 'error';
    return this.save({ generationId, occurredAt: createdAt, model, provider: text(data.provider_name, 160),
      status: failed ? 'failed' : cost === null ? 'unknown' : 'completed', inputTokens: tokens(data.native_tokens_prompt) ?? tokens(data.tokens_prompt),
      outputTokens: tokens(data.native_tokens_completion) ?? tokens(data.tokens_completion), costUsd: cost, recordSource: 'generation',
      costSource: cost === null ? null : 'generation', httpStatus: response.status, failureKind: failed ? 'provider_error' : null }, undefined, ownerId);
  }

  /** Explicitly opt-in, nonstreaming request. Never stores request/response content. */
  async request(body: Record<string, unknown>, options: { signal?: AbortSignal } = {}): Promise<{ response: Record<string, unknown>; call: ApiCallItem }> {
    const model = text(body.model, 200);
    if (!model || body.stream === true) throw new ApiError(400, 'unsupported_tracked_request', 'این مسیر فقط درخواست غیرجریانی با مدل مشخص را ثبت می‌کند.');
    const key = this.key();
    if (options.signal?.aborted) throw new ApiError(400, 'request_aborted', 'درخواست پیش از ارسال لغو شده است.');
    let requestBody: string;
    try { requestBody = JSON.stringify({ ...body, stream: false }); }
    catch { throw new ApiError(400, 'invalid_tracked_request', 'ساختار درخواست OpenRouter معتبر نیست.'); }
    const attempt: CallRecord = { generationId: null, occurredAt: new Date().toISOString(), model, provider: null,
      status: 'unknown', inputTokens: null, outputTokens: null, costUsd: null, recordSource: 'response', costSource: null, httpStatus: null, failureKind: null };
    // Commit the attempt first. A database outage must not silently launch an untracked paid request.
    const pending = await this.save(attempt);
    let response: Response;
    try {
      const timeout = AbortSignal.timeout(60_000);
      response = await this.fetcher(completionsEndpoint, { method: 'POST', redirect: 'error',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
        body: requestBody,
      });
    } catch (error) {
      const aborted = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      await this.save({ ...attempt, failureKind: aborted ? 'aborted' : 'network_error' }, pending.id);
      throw new ApiError(502, 'openrouter_unavailable', 'درخواست OpenRouter پاسخ قطعی نداشت؛ پیش از تلاش دوباره وضعیت هزینه را بررسی کنید.');
    }
    let json: ProviderJson;
    try { json = await providerJson(response, 4 * 1024 * 1024); }
    catch {
      await this.save({ ...attempt, status: response.ok ? 'unknown' : 'failed', httpStatus: response.status, failureKind: response.ok ? 'invalid_response' : 'http_error' }, pending.id);
      throw invalidMetadata();
    }
    const payload = json.payload;
    const usage = object(payload.usage);
    const cost = reportedCost(json, usage, 'cost');
    const failed = !response.ok || Boolean(payload.error);
    const generationId = typeof payload.id === 'string' && generationPattern.test(payload.id) ? payload.id : null;
    const call = await this.save({ ...attempt, generationId, model: text(payload.model, 200) ?? model, provider: text(payload.provider, 160),
      status: failed ? 'failed' : cost === null ? 'unknown' : 'completed', inputTokens: tokens(usage?.prompt_tokens) ?? tokens(usage?.input_tokens),
      outputTokens: tokens(usage?.completion_tokens) ?? tokens(usage?.output_tokens), costUsd: cost, costSource: cost === null ? null : 'response',
      httpStatus: response.status, failureKind: failed ? response.ok ? 'provider_error' : 'http_error' : null }, pending.id);
    if (failed) throw new ApiError(502, 'openrouter_request_failed', 'OpenRouter درخواست را کامل نکرد؛ اطلاعات قابل تأیید هزینه ثبت شد.');
    return { response: payload, call };
  }
}
