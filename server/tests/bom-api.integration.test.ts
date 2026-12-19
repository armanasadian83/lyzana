import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import test from 'node:test';
import express from 'express';
import { bootstrapOwner } from '../src/admin.js';
import { ApiError } from '../src/api-error.js';
import { createBomApiRouter } from '../src/bom-api.js';
import { readConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';
import { OpenRouterCostTracker } from '../src/openrouter-cost.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

test('owner BOM imports and tracks exact OpenRouter costs without inference or content disclosure', { skip: !databaseUrl, timeout: 30_000 }, async () => {
  const schema = `lyzana_bom_api_test_${randomUUID().replaceAll('-', '')}`;
  const provision = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const config = readConfig({ DATABASE_URL: testUrl.href, OTP_MODE: 'test', OTP_HMAC_SECRET: 'a'.repeat(64) });
  const pool = createPool(testUrl.href);
  let server: Server | undefined;
  let createdSchema = false;
  let key: string | undefined = 'fixture-key-not-a-real-credential';
  let fetchCount = 0;
  let ownerId: string;
  const fixtures = new Map<string, () => Response | Promise<Response>>();
  const exact = '0.000123456789012345678901';
  const generation = (id: string, costLiteral: string, createdAt = '2026-01-01T20:30:00Z', model = 'google/gemini-fixture') => new Response(`{"data":{"id":"${id}","created_at":"${createdAt}","model":"${model}","provider_name":"Fixture Provider","native_tokens_prompt":10,"native_tokens_completion":2,"total_cost":${costLiteral}}}`, { headers: { 'Content-Type': 'application/json' } });
  const fetcher: typeof fetch = async (input, init) => {
    fetchCount++;
    const url = new URL(String(input));
    assert.equal(url.origin + url.pathname, 'https://openrouter.ai/api/v1/generation');
    assert.equal(init?.method ?? 'GET', 'GET');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${key}`);
    assert.equal(init?.redirect, 'error');
    const handler = fixtures.get(url.searchParams.get('id')!);
    assert.ok(handler, 'Every provider call must use a mock fixture');
    return handler();
  };
  try {
    await provision.query(`CREATE SCHEMA ${schema}`);
    createdSchema = true;
    await migrate(pool);
    ownerId = (await bootstrapOwner(pool, 'test', '+989120000000')).id;
    async function session(id: string) {
      const token = randomBytes(32).toString('base64url');
      await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')", [createHash('sha256').update(token).digest(), id]);
      return token;
    }
    const owner = await session(ownerId);
    const otherTokens: string[] = [];
    for (const [index, role] of [null, 'viewer', 'editor'].entries()) {
      const id = randomUUID();
      await pool.query('INSERT INTO lyzana_users(id,auth_mode,phone) VALUES($1,$2,$3)', [id, 'test', '+98912111111' + index]);
      if (role) await pool.query('INSERT INTO lyzana_admins(user_id,role) VALUES($1,$2)', [id, role]);
      otherTokens.push(await session(id));
    }
    const app = express();
    app.use(express.json({ limit: '8kb' }));
    app.use('/v1/admin/bom', createBomApiRouter(pool, config, { fetch: fetcher, apiKey: () => key }));
    app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      if (error instanceof ApiError) res.status(error.status).json({ error: { code: error.code, message: error.message } });
      else res.status(503).json({ error: { code: 'unavailable' } });
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const request = (path: string, method = 'GET', body?: object, token = owner) => fetch(`http://127.0.0.1:${address.port}/v1/admin/bom${path}`, {
      method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body),
    });
    const imported = async (id: string) => {
      const response = await request('/api-usage/import', 'POST', { generationId: id });
      assert.equal(response.status, 200);
      return (await response.json()).item;
    };

    assert.equal((await request('/api-usage', 'GET', undefined, '')).status, 401);
    for (const token of otherTokens) {
      assert.equal((await request('/api-usage', 'GET', undefined, token)).status, 403);
      assert.equal((await request('/api-usage/import', 'POST', { generationId: 'gen-private' }, token)).status, 403);
    }
    assert.equal(fetchCount, 0);
    for (const generationId of ['not-a-generation', 'gen-with?query=secret', '', 'gen-' + 'a'.repeat(210)]) {
      assert.equal((await request('/api-usage/import', 'POST', { generationId })).status, 400);
    }
    assert.equal((await request('/api-usage/import', 'POST', { generationId: 'gen-precise', costUsd: '0' })).status, 400);
    key = undefined;
    assert.equal((await request('/api-usage/import', 'POST', { generationId: 'gen-precise' })).status, 503);
    assert.equal((await (await request('/api-usage')).json()).configured, false);
    assert.equal(fetchCount, 0);
    key = 'fixture-key-not-a-real-credential';

    fixtures.set('gen-precise', () => generation('gen-precise', exact));
    const precise = await imported('gen-precise');
    assert.equal(precise.costUsd, exact);
    assert.equal(precise.status, 'completed');
    assert.equal(precise.inputTokens, 10);
    assert.equal(precise.outputTokens, 2);
    const again = await Promise.all([imported('gen-precise'), imported('gen-precise')]);
    assert.ok(again.every((row) => row.id === precise.id));
    assert.equal((await pool.query('SELECT id FROM lyzana_bom_api_calls WHERE generation_id=$1', ['gen-precise'])).rowCount, 1);

    fixtures.set('gen-unknown', () => new Response('{"data":{"id":"gen-unknown","created_at":"2026-01-02T01:00:00Z","model":"anthropic/claude-fixture","native_tokens_prompt":3,"native_tokens_completion":4}}'));
    const unknown = await imported('gen-unknown');
    assert.equal(unknown.costUsd, null);
    assert.equal(unknown.status, 'unknown');
    fixtures.set('gen-free', () => new Response('{"data":{"id":"gen-free","created_at":"2026-01-02T02:00:00Z","model":"google/gemini-fixture","native_tokens_prompt":0,"native_tokens_completion":0,"total_cost":0}}'));
    assert.equal((await imported('gen-free')).costUsd, '0');
    fixtures.set('gen-before', () => generation('gen-before', '9.5', '2026-01-01T20:29:59Z'));
    await imported('gen-before');
    await pool.query(`INSERT INTO lyzana_bom_api_calls(id,auth_mode,occurred_at,model,status,cost_usd,record_source)
      VALUES($1,'farazsms','2026-01-02T01:00:00Z','other/mode','completed',900,'generation')`, [randomUUID()]);
    const metrics = await (await request('/api-usage?from=2026-01-02&to=2026-01-02&pageSize=1')).json();
    assert.equal(metrics.total, 3);
    assert.equal(metrics.items.length, 1);
    assert.equal(metrics.configured, true);
    assert.deepEqual(metrics.summary, { calls: 3, unpriced: 1, costUsd: exact, inputTokens: 13, outputTokens: 6 });
    assert.deepEqual(metrics.daily, [{ day: '2026-01-02', costUsd: exact, calls: 3 }]);
    assert.equal(metrics.models.find((row: { model: string }) => row.model === 'google/gemini-fixture').costUsd, exact);
    assert.equal((await (await request('/api-usage?q=Fixture%20Provider')).json()).total, 2);
    assert.equal((await (await request('/api-usage?q=%25')).json()).total, 0);
    for (const query of ['from=2026-02-31', 'from=2026-01-03&to=2026-01-02', 'page=0', 'pageSize=1000', 'to=invalid']) {
      assert.equal((await request('/api-usage?' + query)).status, 400);
    }

    fixtures.set('gen-wrong', () => generation('gen-someone-else', '0.1'));
    fixtures.set('gen-bad-date', () => generation('gen-bad-date', '0.1', '2026-02-31T12:00:00Z'));
    fixtures.set('gen-not-found', () => Response.json({ error: { message: 'private-provider-error' } }, { status: 404 }));
    for (const [id, status] of [['gen-wrong', 502], ['gen-bad-date', 502], ['gen-not-found', 404]] as const) {
      const response = await request('/api-usage/import', 'POST', { generationId: id });
      assert.equal(response.status, status);
      assert.doesNotMatch(JSON.stringify(await response.json()), /private-provider-error/);
    }
    fixtures.set('gen-revoked', async () => {
      await pool.query("UPDATE lyzana_admins SET role='viewer' WHERE user_id=$1", [ownerId]);
      return generation('gen-revoked', '1');
    });
    assert.equal((await request('/api-usage/import', 'POST', { generationId: 'gen-revoked' })).status, 403);
    assert.equal((await pool.query('SELECT id FROM lyzana_bom_api_calls WHERE generation_id=$1', ['gen-revoked'])).rowCount, 0);
    await pool.query("UPDATE lyzana_admins SET role='owner' WHERE user_id=$1", [ownerId]);

    // Future inference instrumentation is exercised only through mocked fetch calls.
    const privateText = 'private-prompt-never-store';
    const privateImage = 'data:image/jpeg;base64,private-image-never-store';
    const output = 'private-completion-never-store';
    const tracker = new OpenRouterCostTracker(pool, 'test', { apiKey: () => key, fetch: async (url, init) => {
      assert.equal(String(url), 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(JSON.parse(init!.body as string).stream, false);
      return new Response(`{"id":"gen-tracked","model":"google/gemini-fixture","choices":[{"message":{"content":"${output}"}}],"usage":{"prompt_tokens":12,"completion_tokens":9,"cost":2.500000000000000000000001e-7}}`);
    } });
    const tracked = await tracker.request({ model: 'google/gemini-fixture', messages: [{ role: 'user', content: [privateText, privateImage] }] });
    assert.equal(tracked.call.costUsd, '0.0000002500000000000000000000001');
    assert.equal((tracked.response.choices as { message: { content: string } }[])[0].message.content, output);
    const stored = await pool.query('SELECT * FROM lyzana_bom_api_calls WHERE id=$1', [tracked.call.id]);
    const storedText = JSON.stringify(stored.rows[0]);
    for (const confidential of [privateText, privateImage, output, key!]) assert.equal(storedText.includes(confidential), false);
    const missing = new OpenRouterCostTracker(pool, 'test', { apiKey: () => key, fetch: async () => Response.json({ id: 'gen-reconcile', model: 'google/gemini-fixture', usage: { prompt_tokens: 4, completion_tokens: 2 } }) });
    const pending = await missing.request({ model: 'google/gemini-fixture', messages: [] });
    assert.equal(pending.call.costUsd, null);
    fixtures.set('gen-reconcile', () => generation('gen-reconcile', '0.0031', '2026-01-05T00:00:00Z'));
    const reconciled = await imported('gen-reconcile');
    assert.equal(reconciled.id, pending.call.id);
    assert.equal(reconciled.costUsd, '0.0031');
    assert.equal(reconciled.status, 'completed');
    assert.equal((await pool.query('SELECT id FROM lyzana_bom_api_calls WHERE generation_id=$1', ['gen-reconcile'])).rowCount, 1);

    const failure = new OpenRouterCostTracker(pool, 'test', { apiKey: () => key, fetch: async () => { throw new Error(privateText + key); } });
    await assert.rejects(failure.request({ model: 'google/gemini-fixture', messages: [privateImage] }), (error: unknown) => error instanceof ApiError && !error.message.includes(privateText));
    const failed = (await pool.query("SELECT * FROM lyzana_bom_api_calls WHERE failure_kind='network_error'")).rows[0];
    assert.equal(failed.status, 'unknown');
    assert.equal(failed.cost_usd, null);
    assert.equal(JSON.stringify(failed).includes(privateText), false);
    const denied = new OpenRouterCostTracker(pool, 'test', { apiKey: () => key, fetch: async () => Response.json({ id: 'gen-provider-failure', error: { message: privateText + key } }, { status: 429 }) });
    await assert.rejects(denied.request({ model: 'google/gemini-fixture', messages: [] }), { code: 'openrouter_request_failed' });
    const httpFailure = (await pool.query('SELECT * FROM lyzana_bom_api_calls WHERE generation_id=$1', ['gen-provider-failure'])).rows[0];
    assert.equal(httpFailure.http_status, 429);
    assert.equal(httpFailure.failure_kind, 'http_error');
    assert.equal(httpFailure.cost_usd, null);
    assert.equal(httpFailure.status, 'failed');
    assert.equal(JSON.stringify(httpFailure).includes(privateText), false);
    const beforeInvalidRequest = (await pool.query('SELECT count(*)::int AS count FROM lyzana_bom_api_calls')).rows[0].count;
    await assert.rejects(tracker.request({ model: 'google/gemini-fixture', stream: true }), { code: 'unsupported_tracked_request' });
    await assert.rejects(tracker.request({ model: 'google/gemini-fixture' }, { signal: AbortSignal.abort() }), { code: 'request_aborted' });
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM lyzana_bom_api_calls')).rows[0].count, beforeInvalidRequest);
    const audits = await pool.query("SELECT metadata FROM lyzana_admin_audit WHERE action='bom.api_imported'");
    assert.ok(audits.rows.every((row) => JSON.stringify(row.metadata) === '{}'));
  } finally {
    if (server) await new Promise<void>((done) => server!.close(() => done()));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
