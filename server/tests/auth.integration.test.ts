import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { readConfig, type ServerConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const phone = '+989123456789';
const otherPhone = '+989123456780';

async function serve(pool: ReturnType<typeof createPool>, config: ServerConfig) {
  const server = createApp(pool, config).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}`;

  function request(path: string, method = 'GET', body?: object, token?: string) {
    const headers = new Headers({ Origin: 'http://localhost:8082' });
    if (body) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
  }
  return { server, request };
}

test('OTP and sessions are isolated and single-use under parallel requests', { skip: !databaseUrl, timeout: 20_000 }, async () => {
  const schema = `lyzana_test_${randomUUID().replaceAll('-', '')}`;
  const admin = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const config = readConfig({ DATABASE_URL: testUrl.href, OTP_MODE: 'test', OTP_HMAC_SECRET: 'a'.repeat(64) });
  const pool = createPool(testUrl.href);
  const servers: Server[] = [];
  let createdSchema = false;

  try {
    // The random identifier is generated above, never from a request or environment variable.
    await admin.query(`CREATE SCHEMA ${schema}`);
    createdSchema = true;
    await migrate(pool);
    await migrate(pool);

    const local = await serve(pool, config);
    servers.push(local.server);
    const health = await local.request('/health');
    assert.deepEqual(await health.json(), { status: 'ok', testMode: true });
    assert.equal(health.headers.get('access-control-allow-origin'), 'http://localhost:8082');
    assert.equal(health.headers.get('cache-control'), 'no-store');

    const requestOtp = (target: string) => local.request('/v1/auth/otp/request', 'POST', { phone: target });
    const verify = (target: string, code = '123456') => local.request('/v1/auth/otp/verify', 'POST', { phone: target, code });
    assert.equal((await requestOtp('09123456789')).status, 400);
    assert.equal((await verify(phone)).status, 400);

    const issued = await Promise.all([requestOtp(phone), requestOtp(phone)]);
    assert.deepEqual(issued.map((response) => response.status).sort(), [200, 429]);
    const window = await issued.find((response) => response.ok)!.json();
    assert.equal(window.testMode, true);
    assert.ok(Date.parse(window.resendAt) < Date.parse(window.expiresAt));
    const usersBeforeVerify = await pool.query('SELECT id FROM lyzana_users');
    assert.equal(usersBeforeVerify.rowCount, 0);
    const otpStorage = await pool.query('SELECT code_hash FROM lyzana_otp_challenges WHERE phone = $1', [phone]);
    assert.equal(otpStorage.rows[0].code_hash.length, 32);
    assert.notEqual(otpStorage.rows[0].code_hash.toString(), '123456');

    const verifying = await Promise.all([verify(phone), verify(phone)]);
    assert.deepEqual(verifying.map((response) => response.status).sort(), [200, 400]);
    const session = await verifying.find((response) => response.ok)!.json();
    assert.equal(session.account.phone, phone);
    assert.match(session.token, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(Date.parse(session.expiresAt) > Date.now() + 29 * 24 * 60 * 60 * 1000);
    const tokenStorage = await pool.query('SELECT token_hash FROM lyzana_sessions');
    assert.equal(tokenStorage.rows[0].token_hash.length, 32);
    assert.notEqual(tokenStorage.rows[0].token_hash.toString(), session.token);

    const profile = await local.request('/v1/me', 'PATCH', { displayName: '  ندا   رضایی  ' }, session.token);
    assert.equal((await profile.json()).account.displayName, 'ندا رضایی');
    const me = await local.request('/v1/me', 'GET', undefined, session.token);
    assert.equal((await me.json()).account.id, session.account.id);

    const live = await serve(pool, {
      ...config,
      otp: { mode: 'farazsms', farazsms: { apiKey: 'unused', templateId: 'unused', originator: 'unused', otpVariable: 'code' } },
    });
    servers.push(live.server);
    assert.equal((await live.request('/v1/me', 'GET', undefined, session.token)).status, 401);
    assert.equal((await live.request('/v1/auth/otp/verify', 'POST', { phone, code: '123456' })).status, 400);
    assert.equal((await local.request('/v1/auth/logout', 'POST', undefined, session.token)).status, 204);
    assert.equal((await local.request('/v1/me', 'GET', undefined, session.token)).status, 401);

    await pool.query('UPDATE lyzana_otp_challenges SET resend_at = clock_timestamp() WHERE phone = $1', [phone]);
    assert.equal((await requestOtp(phone)).status, 200);
    const nextSession = await (await verify(phone)).json();
    assert.equal(nextSession.account.id, session.account.id);
    assert.equal(nextSession.account.displayName, 'ندا رضایی');

    await pool.query('UPDATE lyzana_sessions SET expires_at = clock_timestamp() WHERE user_id = $1', [session.account.id]);
    assert.equal((await local.request('/v1/me', 'GET', undefined, nextSession.token)).status, 401);

    assert.equal((await requestOtp(otherPhone)).status, 200);
    const wrongCodes = await Promise.all(Array.from({ length: 5 }, () => verify(otherPhone, '000000')));
    assert.ok(wrongCodes.every((response) => response.status === 400));
    const locked = await verify(otherPhone);
    assert.equal(locked.status, 429);
    assert.equal((await locked.json()).error.code, 'otp_attempts_exhausted');

    await pool.query('UPDATE lyzana_otp_challenges SET expires_at = clock_timestamp() WHERE phone = $1', [otherPhone]);
    const expired = await verify(otherPhone);
    assert.equal((await expired.json()).error.code, 'otp_expired');
  } finally {
    await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
    await pool.end();
    try {
      if (createdSchema) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  }
});
