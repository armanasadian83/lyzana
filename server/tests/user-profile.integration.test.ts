import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import test from 'node:test';
import { bootstrapOwner } from '../src/admin.js';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

test('first sign-in uses retained evidence and persists atomically across future logins', { skip: !databaseUrl, timeout: 30_000 }, async () => {
  const schema = `lyzana_profile_test_${randomUUID().replaceAll('-', '')}`;
  const provision = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const config = readConfig({ DATABASE_URL: testUrl.href, OTP_MODE: 'test', OTP_HMAC_SECRET: 'a'.repeat(64) });
  const pool = createPool(testUrl.href);
  let server: Server | undefined;
  let createdSchema = false;
  try {
    await provision.query(`CREATE SCHEMA ${schema}`);
    createdSchema = true;
    // Build an actual pre-005 schema so migration behavior is tested with retained evidence.
    await pool.query('CREATE TABLE lyzana_schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT clock_timestamp())');
    for (const file of ['001_auth.sql', '002_admin.sql', '003_analyses.sql', '004_trash.sql']) {
      await pool.query(await readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'));
      await pool.query('INSERT INTO lyzana_schema_migrations(version) VALUES($1)', [file]);
    }
    const retained = randomUUID(), unknown = randomUUID(), loggedOut = randomUUID(), invited = randomUUID();
    const phones = ['+989121000001', '+989121000002', '+989121000003', '+989121000004'];
    for (const [index, id] of [retained, unknown, loggedOut, invited].entries()) {
      await pool.query("INSERT INTO lyzana_users(id,auth_mode,phone,created_at) VALUES($1,'test',$2,'2026-01-01T00:00:00Z')", [id, phones[index]]);
    }
    for (const createdAt of ['2026-01-20T10:00:00Z', '2026-01-10T10:00:00Z']) {
      await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,created_at,expires_at) VALUES($1,$2,$3,'2030-01-01T00:00:00Z')", [randomBytes(32), retained, createdAt]);
    }
    await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,created_at,expires_at) VALUES($1,$2,'2026-01-05T00:00:00Z','2030-01-01T00:00:00Z')", [randomBytes(32), loggedOut]);
    await pool.query('DELETE FROM lyzana_sessions WHERE user_id=$1', [loggedOut]);
    await pool.query("INSERT INTO lyzana_admins(user_id,role) VALUES($1,'viewer')", [invited]);
    await migrate(pool);
    await migrate(pool);
    const backfilled = await pool.query('SELECT id,first_signed_in_at,profile_photo_url FROM lyzana_users');
    assert.equal(backfilled.rows.find((row) => row.id === retained).first_signed_in_at.toISOString(), '2026-01-10T10:00:00.000Z');
    for (const id of [unknown, loggedOut, invited]) assert.equal(backfilled.rows.find((row) => row.id === id).first_signed_in_at, null);
    assert.ok(backfilled.rows.every((row) => row.profile_photo_url === null));

    const owner = (await bootstrapOwner(pool, 'test', '+989120000000', 'مدیر تست')).id;
    const ownerToken = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')", [createHash('sha256').update(ownerToken).digest(), owner]);
    server = createApp(pool, config).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const url = `http://127.0.0.1:${address.port}`;
    const request = (path: string, method = 'GET', body?: object, token?: string) => fetch(url + path, {
      method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body && JSON.stringify(body),
    });
    const firstValue = async (id: string) => (await pool.query('SELECT first_signed_in_at FROM lyzana_users WHERE id=$1', [id])).rows[0].first_signed_in_at as Date | null;
    const requestOtp = (phone: string) => request('/v1/auth/otp/request', 'POST', { phone });
    const verify = (phone: string, code = '123456') => request('/v1/auth/otp/verify', 'POST', { phone, code });
    assert.equal((await requestOtp(phones[1])).status, 200);
    assert.equal((await verify(phones[1], '654321')).status, 400);
    assert.equal(await firstValue(unknown), null);
    // If session creation fails, neither the first sign-in nor challenge consumption commits.
    await pool.query("CREATE FUNCTION reject_profile_test_session() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$");
    await pool.query('CREATE TRIGGER reject_profile_session BEFORE INSERT ON lyzana_sessions FOR EACH ROW EXECUTE FUNCTION reject_profile_test_session()');
    assert.equal((await verify(phones[1])).status, 503);
    assert.equal(await firstValue(unknown), null);
    assert.equal((await pool.query('SELECT consumed_at FROM lyzana_otp_challenges WHERE phone=$1', [phones[1]])).rows[0].consumed_at, null);
    await pool.query('DROP TRIGGER reject_profile_session ON lyzana_sessions');
    await pool.query('DROP FUNCTION reject_profile_test_session()');
    const before = Date.now();
    const results = await Promise.all([verify(phones[1]), verify(phones[1])]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
    const session = await results.find((result) => result.ok)!.json();
    const first = await firstValue(unknown);
    assert.ok(first && first.getTime() >= before && first.getTime() <= Date.now());
    assert.equal((await request('/v1/auth/logout', 'POST', undefined, session.token)).status, 204);
    await pool.query('UPDATE lyzana_otp_challenges SET resend_at=clock_timestamp() WHERE phone=$1', [phones[1]]);
    assert.equal((await requestOtp(phones[1])).status, 200);
    assert.equal((await verify(phones[1])).status, 200);
    assert.equal((await firstValue(unknown))!.toISOString(), first.toISOString());
    // Historical evidence is preserved when the same user later verifies another OTP.
    assert.equal((await requestOtp(phones[0])).status, 200);
    assert.equal((await verify(phones[0])).status, 200);
    assert.equal((await firstValue(retained))!.toISOString(), '2026-01-10T10:00:00.000Z');
    const newPhone = '+989121000009';
    assert.equal((await requestOtp(newPhone)).status, 200);
    const signedUp = await (await verify(newPhone)).json();
    assert.ok(await firstValue(signedUp.account.id));

    for (const photo of ['https://images.example.com/profiles/user.jpg', 'https://cdn.example.com/photo?id=123&v=1', '/assets/profiles/user-photo.webp', null]) {
      await pool.query('UPDATE lyzana_users SET profile_photo_url=$2 WHERE id=$1', [unknown, photo]);
    }
    for (const photo of ['http://example.com/avatar.png', 'javascript:alert(1)', 'data:image/png;base64,test', '//example.com/a.png', 'https://user:password@example.com/a.png', '/assets/../private.png', '/assets/%2e%2e/private.png', '/assets/profiles/../../secret.png', 'F:/photo.png', '']) {
      await assert.rejects(pool.query('UPDATE lyzana_users SET profile_photo_url=$2 WHERE id=$1', [unknown, photo]));
    }
    const provisionedPhoto = 'https://images.example.com/profiles/user.jpg';
    await pool.query('UPDATE lyzana_users SET profile_photo_url=$2 WHERE id=$1', [unknown, provisionedPhoto]);
    const details = await request(`/v1/admin/users/${unknown}`, 'GET', undefined, ownerToken);
    assert.equal(details.status, 200);
    const detail = (await details.json()).user;
    assert.equal(detail.firstSignedInAt, first.toISOString());
    assert.equal(detail.profilePhotoUrl, provisionedPhoto);
    assert.equal(detail.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal((await request(`/v1/admin/users/${unknown}`)).status, 401);
    const readList = async (params: Record<string, string>) => {
      const response = await request('/v1/admin/users?' + new URLSearchParams(params), 'GET', undefined, ownerToken);
      assert.equal(response.status, 200);
      return response.json();
    };
    const firstList = await readList({ sort: 'firstSignIn', dir: 'asc' });
    assert.equal(firstList.items[0].id, retained);
    assert.equal(firstList.items.find((item: { id: string }) => item.id === unknown).profilePhotoUrl, provisionedPhoto);
    assert.equal(firstList.items.find((item: { id: string }) => item.id === loggedOut).firstSignedInAt, null);
    const window = await readList({ dateField: 'firstSignIn', from: '2026-01-10T10:00:00.000Z', to: '2026-01-10T10:00:00.001Z' });
    assert.equal(window.total, 1); assert.equal(window.items[0].id, retained);
    const registration = await readList({ from: '2026-01-01T00:00:00.000Z', to: '2026-01-02T00:00:00.000Z' });
    assert.equal(registration.total, 4);
    assert.equal((await request('/v1/admin/users?dateField=invalid', 'GET', undefined, ownerToken)).status, 400);
    const liveId = randomUUID();
    await pool.query("INSERT INTO lyzana_users(id,auth_mode,phone,first_signed_in_at,profile_photo_url) VALUES($1,'farazsms',$2,'2026-01-01T00:00:00Z',$3)", [liveId, phones[1], provisionedPhoto]);
    assert.equal((await request(`/v1/admin/users/${liveId}`, 'GET', undefined, ownerToken)).status, 404);
  } finally {
    if (server) await new Promise<void>((done) => server!.close(() => done()));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
