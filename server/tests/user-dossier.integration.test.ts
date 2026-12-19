import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import test from 'node:test';
import { bootstrapOwner } from '../src/admin.js';
import { createApp } from '../src/app.js';
import { readConfig, type ServerConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

test('durable sign-ins backfill only retained or known evidence, without duplicate first events', { skip: !databaseUrl, timeout: 20_000 }, async () => {
  const schema = `lyzana_runtime_migration_test_${randomUUID().replaceAll('-', '')}`;
  const provision = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool(testUrl.href);
  let createdSchema = false;
  try {
    await provision.query(`CREATE SCHEMA ${schema}`);
    createdSchema = true;
    await pool.query('CREATE TABLE lyzana_schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT clock_timestamp())');
    for (const file of ['001_auth.sql', '002_admin.sql', '003_analyses.sql', '004_trash.sql', '005_user_profile.sql']) {
      await pool.query(await readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'));
      await pool.query('INSERT INTO lyzana_schema_migrations(version) VALUES($1)', [file]);
    }
    const known = randomUUID(), reconciled = randomUUID(), noEvidence = randomUUID();
    for (const [index, id] of [known, reconciled, noEvidence].entries()) await pool.query("INSERT INTO lyzana_users(id,auth_mode,phone,created_at) VALUES($1,'test',$2,'2026-01-01T00:00:00Z')", [id, '+98912000000' + index]);
    await pool.query("UPDATE lyzana_users SET first_signed_in_at='2026-01-05T00:00:00Z' WHERE id=$1", [known]);
    await pool.query("UPDATE lyzana_users SET first_signed_in_at='2026-01-10T00:00:00Z' WHERE id=$1", [reconciled]);
    for (const [userId, createdAt] of [[known, '2026-01-20T00:00:00Z'], [reconciled, '2026-01-10T00:00:00.010Z']]) {
      await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,created_at,expires_at) VALUES($1,$2,$3,'2030-01-01T00:00:00Z')", [randomBytes(32), userId, createdAt]);
    }
    await migrate(pool); await migrate(pool);
    const knownRows = await pool.query('SELECT signed_in_at,source,device FROM lyzana_sign_ins WHERE user_id=$1 ORDER BY signed_in_at', [known]);
    assert.deepEqual(knownRows.rows.map((row) => row.source), ['first_known', 'retained_session']);
    assert.equal(knownRows.rows[0].signed_in_at.toISOString(), '2026-01-05T00:00:00.000Z');
    const reconciledRows = await pool.query('SELECT signed_in_at,device FROM lyzana_sign_ins WHERE user_id=$1', [reconciled]);
    assert.equal(reconciledRows.rowCount, 1);
    assert.equal(reconciledRows.rows[0].signed_in_at.toISOString(), '2026-01-10T00:00:00.000Z');
    assert.ok(knownRows.rows.every((row) => row.device === null));
    assert.equal(reconciledRows.rows[0].device, null);
    assert.equal((await pool.query('SELECT id FROM lyzana_sign_ins WHERE user_id=$1', [noEvidence])).rowCount, 0);
    assert.equal((await pool.query('SELECT user_id FROM lyzana_user_devices')).rowCount, 0);
  } finally {
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});

test('authorized user dossiers retain successful logins and scope device/activity pages', { skip: !databaseUrl, timeout: 35_000 }, async () => {
  const schema = `lyzana_dossier_test_${randomUUID().replaceAll('-', '')}`;
  const provision = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const config = readConfig({ DATABASE_URL: testUrl.href, OTP_MODE: 'test', OTP_HMAC_SECRET: 'a'.repeat(64) });
  const pool = createPool(testUrl.href);
  const servers: Server[] = [];
  let createdSchema = false;
  try {
    await provision.query(`CREATE SCHEMA ${schema}`); createdSchema = true;
    await migrate(pool);
    async function serve(configuration: ServerConfig) {
      const server = createApp(pool, configuration).listen(0, '127.0.0.1');
      servers.push(server); await once(server, 'listening');
      const address = server.address(); assert.ok(address && typeof address === 'object');
      const url = `http://127.0.0.1:${address.port}`;
      return (path: string, method = 'GET', body?: object, token?: string) => fetch(url + path, {
        method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body && JSON.stringify(body),
      });
    }
    const request = await serve(config);
    async function session(id: string) {
      const token = randomBytes(32).toString('base64url');
      await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')", [createHash('sha256').update(token).digest(), id]);
      return token;
    }
    const ownerId = (await bootstrapOwner(pool, 'test', '+989120000000')).id;
    const owner = await session(ownerId);
    const phone = '+989121111111';
    const ios = { platform: 'ios', appVersion: '1.0.0', appBuild: '12', brand: 'Apple', modelName: 'iPhone 16', modelNumber: 'A3081' };
    const android = { platform: 'android', appVersion: '1.1.0', appBuild: '15', brand: 'Samsung', modelName: 'Galaxy S24', modelNumber: null };
    assert.equal((await request('/v1/me/device', 'POST', ios)).status, 401);
    assert.equal((await request('/v1/auth/otp/request', 'POST', { phone })).status, 200);
    assert.equal((await request('/v1/auth/otp/verify', 'POST', { phone, code: '654321', device: ios })).status, 400);
    assert.equal((await pool.query('SELECT id FROM lyzana_sign_ins')).rowCount, 0);
    for (const device of [{ platform: 'web' }, { ...ios, imei: 'private' }, { ...ios, serial: 'private' }, { ...ios, ip: '127.0.0.1' }, { ...ios, observedAt: new Date().toISOString() }, { ...ios, modelName: 'x'.repeat(121) }]) {
      assert.equal((await request('/v1/auth/otp/verify', 'POST', { phone, code: '123456', device })).status, 400);
    }
    await pool.query("CREATE FUNCTION reject_runtime_test_login() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$");
    await pool.query('CREATE TRIGGER reject_runtime_login BEFORE INSERT ON lyzana_sign_ins FOR EACH ROW EXECUTE FUNCTION reject_runtime_test_login()');
    assert.equal((await request('/v1/auth/otp/verify', 'POST', { phone, code: '123456', device: ios })).status, 503);
    assert.equal((await pool.query('SELECT id FROM lyzana_users WHERE phone=$1', [phone])).rowCount, 0);
    assert.equal((await pool.query('SELECT consumed_at FROM lyzana_otp_challenges WHERE phone=$1', [phone])).rows[0].consumed_at, null);
    assert.equal((await pool.query('SELECT id FROM lyzana_sign_ins')).rowCount, 0);
    await pool.query('DROP TRIGGER reject_runtime_login ON lyzana_sign_ins');
    await pool.query('DROP FUNCTION reject_runtime_test_login()');
    const first = await request('/v1/auth/otp/verify', 'POST', { phone, code: '123456', device: ios });
    assert.equal(first.status, 200);
    const account = await first.json();
    const profilePath = `/v1/admin/users/${account.account.id}/profile`;
    assert.equal((await request(profilePath)).status, 401);
    assert.equal((await request(profilePath, 'GET', undefined, account.token)).status, 403);
    const initial = await (await request(profilePath, 'GET', undefined, owner)).json();
    assert.deepEqual(Object.keys(initial.device).sort(), [...Object.keys(ios), 'observedAt'].sort());
    assert.equal(initial.device.platform, 'ios');
    assert.ok(Date.parse(initial.device.observedAt));
    assert.equal(initial.recentActivity.filter((item: { kind: string }) => item.kind === 'sign_in').length, 1);
    assert.ok(initial.user.firstSignedInAt);
    assert.ok(initial.user.lastSignedInAt);
    assert.equal((await request('/v1/auth/logout', 'POST', undefined, account.token)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_sign_ins WHERE user_id=$1', [account.account.id])).rowCount, 1);
    await pool.query('UPDATE lyzana_otp_challenges SET resend_at=clock_timestamp() WHERE phone=$1', [phone]);
    assert.equal((await request('/v1/auth/otp/request', 'POST', { phone })).status, 200);
    const second = await (await request('/v1/auth/otp/verify', 'POST', { phone, code: '123456', device: android })).json();
    const signInsPath = profilePath + '/sign-ins';
    const logins = await (await request(signInsPath, 'GET', undefined, owner)).json();
    assert.equal(logins.total, 2);
    assert.equal(logins.items[0].device.platform, 'android');
    assert.equal(logins.items[1].device.platform, 'ios');
    assert.deepEqual(Object.keys(logins.items[0]).sort(), ['id', 'signedInAt', 'device'].sort());
    assert.equal(JSON.stringify(logins).includes(account.token), false);
    assert.equal(JSON.stringify(logins).includes('token_hash'), false);
    assert.equal((await request('/v1/me/device', 'POST', { ...ios, modelNumber: 'A9999' }, second.token)).status, 204);
    const refreshed = await (await request(profilePath, 'GET', undefined, owner)).json();
    assert.equal(refreshed.device.modelNumber, 'A9999');
    assert.equal(refreshed.user.firstSignedInAt, initial.user.firstSignedInAt);
    assert.equal((await (await request(signInsPath, 'GET', undefined, owner)).json()).total, 2);
    const oldSnapshot = await (await request(signInsPath + '?pageSize=1&page=2', 'GET', undefined, owner)).json();
    assert.equal(oldSnapshot.items[0].device.modelNumber, ios.modelNumber);
    for (const device of [{}, { ...ios, appBuild: 12 }, { ...ios, modelNumber: 'x'.repeat(81) }, { ...ios, brand: 'bad\nbrand' }]) {
      assert.equal((await request('/v1/me/device', 'POST', device, second.token)).status, 400);
    }

    const analysisId = randomUUID(), hiddenAnalysisId = randomUUID(), reportId = randomUUID(), photoId = randomUUID();
    for (const [id, deleted] of [[analysisId, false], [hiddenAnalysisId, true]] as const) await pool.query("INSERT INTO lyzana_analyses(id,user_id,client_id,kind,status,completed_at,deleted_at) VALUES($1,$2,$3,'skin','completed',clock_timestamp(),$4)", [id, account.account.id, randomUUID(), deleted ? new Date() : null]);
    await pool.query('INSERT INTO lyzana_reports(id,analysis_id,report) VALUES($1,$2,$3)', [reportId, analysisId, JSON.stringify({ summary: 'نمونه', observations: [] })]);
    await pool.query("INSERT INTO lyzana_analysis_photos(id,analysis_id,area_id,file_key,content_type,byte_size) VALUES($1,$2,'front',$3,'image/png',100)", [photoId, analysisId, randomUUID() + '.png']);
    const updated = await (await request(profilePath, 'GET', undefined, owner)).json();
    assert.equal(updated.user.analysisCount, 1); assert.equal(updated.user.reportCount, 1);
    for (const kind of ['sign_in', 'analysis_started', 'analysis_completed', 'photo_uploaded', 'report_created']) assert.ok(updated.recentActivity.some((item: { kind: string }) => item.kind === kind));
    assert.ok(updated.recentActivity.every((item: { analysisId: string | null }) => item.analysisId !== hiddenAnalysisId));
    for (const [view, expected] of [['analyses', analysisId], ['reports', reportId], ['photos', photoId]]) {
      const page = await (await request(profilePath + '/' + view, 'GET', undefined, owner)).json();
      assert.equal(page.total, 1); assert.equal(page.items[0].id, expected);
      assert.equal(page.items[0].userId, account.account.id);
      if (view === 'photos') {
        assert.equal(page.items[0].contentUrl, `/v1/admin/photos/${photoId}/content`);
        assert.equal('file_key' in page.items[0], false);
      }
    }
    await pool.query('UPDATE lyzana_reports SET deleted_at=clock_timestamp() WHERE id=$1', [reportId]);
    await pool.query('UPDATE lyzana_analysis_photos SET deleted_at=clock_timestamp() WHERE id=$1', [photoId]);
    assert.equal((await (await request(profilePath + '/reports', 'GET', undefined, owner)).json()).total, 0);
    assert.equal((await (await request(profilePath + '/photos', 'GET', undefined, owner)).json()).total, 0);
    const hiddenChildren = await (await request(profilePath, 'GET', undefined, owner)).json();
    assert.ok(hiddenChildren.recentActivity.every((item: { kind: string }) => item.kind !== 'photo_uploaded' && item.kind !== 'report_created'));
    assert.equal((await request(signInsPath + '?page=0', 'GET', undefined, owner)).status, 400);
    assert.equal((await request(profilePath + '/photos?pageSize=101', 'GET', undefined, owner)).status, 400);
    assert.equal((await request(profilePath + '/payments', 'GET', undefined, owner)).status, 404);

    const emptyId = randomUUID();
    await pool.query("INSERT INTO lyzana_users(id,auth_mode,phone) VALUES($1,'test','+989122222222')", [emptyId]);
    const empty = await (await request(`/v1/admin/users/${emptyId}/profile`, 'GET', undefined, owner)).json();
    assert.equal(empty.device, null); assert.equal(empty.user.lastSignedInAt, null); assert.deepEqual(empty.recentActivity, []);
    const liveConfig: ServerConfig = { ...config, otp: { mode: 'farazsms', farazsms: { apiKey: 'unused', templateId: 'unused', originator: 'unused', otpVariable: 'code' } } };
    const liveRequest = await serve(liveConfig);
    const liveOwnerId = (await bootstrapOwner(pool, 'farazsms', '+989120000000')).id;
    const liveToken = await session(liveOwnerId);
    assert.equal((await liveRequest(profilePath, 'GET', undefined, liveToken)).status, 404);
    assert.equal((await liveRequest(signInsPath, 'GET', undefined, liveToken)).status, 404);
    assert.equal((await liveRequest('/v1/me/device', 'POST', ios, second.token)).status, 401);
    await pool.query('UPDATE lyzana_users SET deleted_at=clock_timestamp() WHERE id=$1', [account.account.id]);
    assert.equal((await request(profilePath, 'GET', undefined, owner)).status, 404);
    assert.equal((await request(signInsPath, 'GET', undefined, owner)).status, 404);
    assert.equal((await request('/v1/me/device', 'POST', ios, second.token)).status, 401);
    // User purges must also remove durable runtime records through their ownership FK.
    await pool.query('DELETE FROM lyzana_reports WHERE analysis_id IN ($1,$2)', [analysisId, hiddenAnalysisId]);
    await pool.query('DELETE FROM lyzana_analysis_photos WHERE analysis_id IN ($1,$2)', [analysisId, hiddenAnalysisId]);
    await pool.query('DELETE FROM lyzana_analyses WHERE user_id=$1', [account.account.id]);
    await pool.query('DELETE FROM lyzana_users WHERE id=$1', [account.account.id]);
    assert.equal((await pool.query('SELECT id FROM lyzana_sign_ins WHERE user_id=$1', [account.account.id])).rowCount, 0);
    assert.equal((await pool.query('SELECT user_id FROM lyzana_user_devices WHERE user_id=$1', [account.account.id])).rowCount, 0);
  } finally {
    await Promise.all(servers.map((server) => new Promise<void>((done) => server.close(() => done()))));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
