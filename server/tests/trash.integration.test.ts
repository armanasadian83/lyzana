import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { resolve, sep } from 'node:path';
import test from 'node:test';
import { bootstrapOwner } from '../src/admin.js';
import { createApp } from '../src/app.js';
import { readConfig, type ServerConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';
import { drainPhotoCleanupQueue } from '../src/trash.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0BsAAAAASUVORK5CYII=', 'base64');

test('trash hides and restores records, protects roles/quota, and purges committed private files', { skip: !databaseUrl, timeout: 40_000 }, async () => {
  const schema = `lyzana_trash_test_${randomUUID().replaceAll('-', '')}`;
  const provision = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const config = readConfig({ DATABASE_URL: testUrl.href, OTP_MODE: 'test', OTP_HMAC_SECRET: 'a'.repeat(64) });
  const pool = createPool(testUrl.href);
  const temporaryRoot = resolve('F:/lyzana-tooling/temp');
  await mkdir(temporaryRoot, { recursive: true });
  const uploads = await mkdtemp(resolve(temporaryRoot, 'lyzana-trash-test-'));
  const previousUploadDirectory = process.env.LYZANA_UPLOAD_DIR;
  process.env.LYZANA_UPLOAD_DIR = uploads;
  const servers: Server[] = [];
  let createdSchema = false;
  try {
    await provision.query(`CREATE SCHEMA ${schema}`);
    createdSchema = true;
    await migrate(pool);
    await migrate(pool);
    async function serve(configuration: ServerConfig) {
      const server = createApp(pool, configuration).listen(0, '127.0.0.1');
      servers.push(server);
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const url = `http://127.0.0.1:${address.port}`;
      return (path: string, method = 'GET', body?: object, token?: string) => fetch(url + path, {
        method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body && JSON.stringify(body),
      });
    }
    const request = await serve(config);
    async function session(userId: string) {
      const token = randomBytes(32).toString('base64url');
      await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')", [createHash('sha256').update(token).digest(), userId]);
      return token;
    }
    async function user(phone: string, mode = 'test') {
      const id = randomUUID();
      await pool.query('INSERT INTO lyzana_users(id,auth_mode,phone) VALUES($1,$2,$3)', [id, mode, phone]);
      return { id, phone, token: await session(id) };
    }
    const ownerId = (await bootstrapOwner(pool, 'test', '+989120000000')).id;
    const owner = await session(ownerId);
    const regular = await user('+989121111111');
    const viewer = await user('+989122222222');
    const editor = await user('+989123333333');
    await pool.query('INSERT INTO lyzana_admins(user_id,role) VALUES($1,$2),($3,$4)', [viewer.id, 'viewer', editor.id, 'editor']);
    assert.equal((await request('/v1/admin/trash')).status, 401);
    for (const token of [regular.token, viewer.token, editor.token]) {
      assert.equal((await request('/v1/admin/trash', 'GET', undefined, token)).status, 403);
      assert.equal((await request(`/v1/admin/trash/user/${regular.id}`, 'POST', {}, token)).status, 403);
      assert.equal((await request(`/v1/admin/trash/${randomUUID()}/restore`, 'POST', {}, token)).status, 403);
      assert.equal((await request(`/v1/admin/trash/${randomUUID()}/purge`, 'POST', { confirm: true }, token)).status, 403);
    }
    assert.equal((await request('/v1/admin/trash?type=invalid', 'GET', undefined, owner)).status, 400);
    assert.equal((await request(`/v1/admin/trash/invalid/${regular.id}`, 'POST', {}, owner)).status, 400);
    assert.equal((await request('/v1/admin/trash/user/no-id', 'POST', {}, owner)).status, 400);
    assert.equal((await request(`/v1/admin/trash/${randomUUID()}/purge`, 'POST', { confirm: true }, owner)).status, 404);
    assert.equal((await request(`/v1/admin/trash/${randomUUID()}/purge`, 'POST', {}, owner)).status, 400);
    assert.equal((await request(`/v1/admin/trash/user/${ownerId}`, 'POST', {}, owner)).status, 409);
    assert.equal((await request(`/v1/admin/trash/admin/${ownerId}`, 'POST', {}, owner)).status, 409);

    async function move(type: string, id: string) {
      const response = await request(`/v1/admin/trash/${type}/${id}`, 'POST', {}, owner);
      const body = await response.json();
      assert.equal(response.status, 201, JSON.stringify(body));
      assert.equal(body.item.entityType, type);
      assert.equal(body.item.entityId, id);
      assert.equal(body.item.deletedBy, ownerId);
      return body.item;
    }
    const restore = (id: string) => request(`/v1/admin/trash/${id}/restore`, 'POST', {}, owner);
    const purge = (id: string) => request(`/v1/admin/trash/${id}/purge`, 'POST', { confirm: true }, owner);

    const adminTrash = await move('admin', editor.id);
    assert.equal((await request('/v1/admin/me', 'GET', undefined, editor.token)).status, 403);
    assert.equal((await request('/v1/me', 'GET', undefined, editor.token)).status, 200);
    assert.equal((await restore(adminTrash.id)).status, 204);
    assert.equal((await request('/v1/admin/me', 'GET', undefined, editor.token)).status, 200);
    const viewerTrash = await move('admin', viewer.id);
    assert.equal((await purge(viewerTrash.id)).status, 204);
    assert.equal((await pool.query('SELECT user_id FROM lyzana_admins WHERE user_id = $1', [viewer.id])).rowCount, 0);
    assert.equal((await request('/v1/me', 'GET', undefined, viewer.token)).status, 200);

    // Persist a completed legacy report after the migration, then exercise sticky allowance.
    const analysisId = randomUUID();
    const reportId = randomUUID();
    await pool.query("INSERT INTO lyzana_analyses(id,user_id,client_id,kind,status,completed_at) VALUES($1,$2,$3,'hair','completed',clock_timestamp())", [analysisId, regular.id, randomUUID()]);
    await pool.query('INSERT INTO lyzana_reports(id,analysis_id,report) VALUES($1,$2,$3)', [reportId, analysisId, JSON.stringify({ summary: 'نمونهٔ تست', observations: [] })]);
    const photos: { id: string; key: string }[] = [];
    for (const area of ['hairline', 'part', 'crown']) {
      const id = randomUUID();
      const key = randomUUID() + '.png';
      await writeFile(resolve(uploads, key), png);
      await pool.query("INSERT INTO lyzana_analysis_photos(id,analysis_id,area_id,file_key,content_type,byte_size) VALUES($1,$2,$3,$4,'image/png',$5)", [id, analysisId, area, key, png.length]);
      photos.push({ id, key });
    }
    const photoTrash = await move('photo', photos[0].id);
    assert.equal((await readFile(resolve(uploads, photos[0].key))).length, png.length);
    assert.equal((await request(`/v1/admin/photos/${photos[0].id}/content`, 'GET', undefined, owner)).status, 404);
    assert.equal((await (await request('/v1/admin/photos', 'GET', undefined, owner)).json()).total, 2);
    const reportTrash = await move('report', reportId);
    assert.equal((await request(`/v1/admin/reports/${reportId}`, 'GET', undefined, owner)).status, 404);
    const historyAfterReportTrash = await (await request('/v1/analyses', 'GET', undefined, regular.token)).json();
    assert.deepEqual(historyAfterReportTrash.reports, []);
    assert.equal(historyAfterReportTrash.freeAnalysisUsed, true);
    const analysisTrash = await move('analysis', analysisId);
    assert.equal((await request(`/v1/admin/analyses/${analysisId}`, 'GET', undefined, owner)).status, 404);
    assert.equal((await request(`/v1/admin/photos/${photos[1].id}/content`, 'GET', undefined, owner)).status, 404);
    assert.equal((await restore(photoTrash.id)).status, 409);
    assert.equal((await restore(reportTrash.id)).status, 409);

    // Trashing the account revokes all devices and any outstanding OTP challenge.
    assert.equal((await request('/v1/auth/otp/request', 'POST', { phone: regular.phone })).status, 200);
    const userTrash = await move('user', regular.id);
    assert.equal((await request('/v1/me', 'GET', undefined, regular.token)).status, 401);
    assert.equal((await pool.query('SELECT token_hash FROM lyzana_sessions WHERE user_id=$1', [regular.id])).rowCount, 0);
    assert.equal((await pool.query('SELECT phone FROM lyzana_otp_challenges WHERE phone=$1', [regular.phone])).rowCount, 0);
    assert.notEqual((await request('/v1/auth/otp/request', 'POST', { phone: regular.phone })).status, 200);
    assert.notEqual((await request('/v1/auth/otp/verify', 'POST', { phone: regular.phone, code: '123456' })).status, 200);
    assert.equal((await request(`/v1/admin/users/${regular.id}`, 'GET', undefined, owner)).status, 404);
    assert.equal((await restore(analysisTrash.id)).status, 409);
    assert.equal((await restore(userTrash.id)).status, 204);
    const retrash = await move('user', regular.id);
    assert.notEqual(retrash.id, userTrash.id);
    assert.equal((await pool.query('SELECT id FROM lyzana_trash WHERE entity_type=$1 AND entity_id=$2', ['user', regular.id])).rowCount, 1);
    assert.equal((await restore(retrash.id)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_trash WHERE entity_type=$1 AND entity_id=$2', ['user', regular.id])).rowCount, 0);
    assert.equal((await request('/v1/me', 'GET', undefined, regular.token)).status, 401);
    regular.token = await session(regular.id);
    assert.equal((await restore(analysisTrash.id)).status, 204);
    // The independently trashed descendants remain hidden when the parent is restored.
    assert.equal((await request(`/v1/admin/photos/${photos[0].id}/content`, 'GET', undefined, owner)).status, 404);
    assert.equal((await request(`/v1/admin/photos/${photos[1].id}/content`, 'GET', undefined, owner)).status, 200);
    assert.equal((await request(`/v1/admin/reports/${reportId}`, 'GET', undefined, owner)).status, 404);
    assert.equal((await restore(photoTrash.id)).status, 204);
    assert.equal((await restore(reportTrash.id)).status, 204);
    assert.equal((await request(`/v1/admin/reports/${reportId}`, 'GET', undefined, owner)).status, 200);
    assert.equal((await restore(reportTrash.id)).status, 404);

    // Test/live separation covers both target IDs and trash IDs.
    const anotherReportTrash = await move('report', reportId);
    const liveConfig: ServerConfig = { ...config, otp: { mode: 'farazsms', farazsms: { apiKey: 'unused', templateId: 'unused', originator: 'unused', otpVariable: 'code' } } };
    const liveRequest = await serve(liveConfig);
    const liveOwner = (await bootstrapOwner(pool, 'farazsms', '+989120000000')).id;
    const liveToken = await session(liveOwner);
    assert.equal((await (await liveRequest('/v1/admin/trash', 'GET', undefined, liveToken)).json()).total, 0);
    assert.equal((await liveRequest(`/v1/admin/trash/${anotherReportTrash.id}/restore`, 'POST', {}, liveToken)).status, 404);
    assert.equal((await liveRequest(`/v1/admin/trash/${anotherReportTrash.id}/purge`, 'POST', { confirm: true }, liveToken)).status, 404);
    assert.equal((await request(`/v1/admin/trash/user/${liveOwner}`, 'POST', {}, owner)).status, 404);

    assert.equal((await purge(anotherReportTrash.id)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_reports WHERE id=$1', [reportId])).rowCount, 0);
    assert.equal((await request('/v1/analyses', 'POST', { kind: 'skin', clientId: randomUUID() }, regular.token)).status, 402);
    const nestedPhotoTrash = await move('photo', photos[0].id);
    const analysisPurgeTrash = await move('analysis', analysisId);
    assert.equal((await purge(analysisPurgeTrash.id)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_analysis_photos WHERE analysis_id=$1', [analysisId])).rowCount, 0);
    assert.equal((await pool.query('SELECT id FROM lyzana_trash WHERE id=$1', [nestedPhotoTrash.id])).rowCount, 0);
    assert.equal((await readdir(uploads)).length, 0);
    assert.equal((await pool.query('SELECT file_key FROM lyzana_photo_cleanup')).rowCount, 0);
    assert.equal((await request('/v1/analyses', 'POST', { kind: 'hair', clientId: randomUUID() }, regular.token)).status, 402);

    const firstAudit = (await pool.query("SELECT id FROM lyzana_admin_audit WHERE action = 'admin.bootstrap' AND auth_mode = 'test'")).rows[0].id;
    const auditTrash = await move('audit', firstAudit);
    assert.equal((await (await request('/v1/admin/audit', 'GET', undefined, owner)).json()).items.some((item: { id: string }) => item.id === firstAudit), false);
    assert.equal((await restore(auditTrash.id)).status, 204);
    const auditPurgeTrash = await move('audit', firstAudit);
    assert.equal((await purge(auditPurgeTrash.id)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_admin_audit WHERE id=$1', [firstAudit])).rowCount, 0);

    // Account purge removes descendants, memberships, sessions and trash entries together.
    const disposable = await user('+989124444444');
    await pool.query("INSERT INTO lyzana_admins(user_id,role) VALUES($1,'viewer')", [disposable.id]);
    const pending = randomUUID();
    const pendingPhoto = randomUUID();
    const pendingKey = randomUUID() + '.png';
    await pool.query("INSERT INTO lyzana_analyses(id,user_id,client_id,kind) VALUES($1,$2,$3,'skin')", [pending, disposable.id, randomUUID()]);
    await writeFile(resolve(uploads, pendingKey), png);
    await pool.query("INSERT INTO lyzana_analysis_photos(id,analysis_id,area_id,file_key,content_type,byte_size) VALUES($1,$2,'front',$3,'image/png',$4)", [pendingPhoto, pending, pendingKey, png.length]);
    await move('photo', pendingPhoto);
    const disposableTrash = await move('user', disposable.id);
    assert.equal((await purge(disposableTrash.id)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_users WHERE id=$1', [disposable.id])).rowCount, 0);
    assert.equal((await pool.query('SELECT id FROM lyzana_trash WHERE entity_id=$1', [pendingPhoto])).rowCount, 0);
    assert.equal((await readdir(uploads)).length, 0);

    // Failed filesystem deletion stays durable and succeeds on a later worker pass.
    const retryKey = randomUUID() + '.png';
    const retryDirectory = resolve(uploads, retryKey);
    await mkdir(retryDirectory);
    await pool.query('INSERT INTO lyzana_photo_cleanup(file_key) VALUES($1)', [retryKey]);
    await drainPhotoCleanupQueue(pool);
    assert.equal((await pool.query('SELECT attempts FROM lyzana_photo_cleanup WHERE file_key=$1', [retryKey])).rows[0].attempts, 1);
    if (!retryDirectory.startsWith(temporaryRoot + sep)) throw new Error('Fixture escaped its root.');
    await rm(retryDirectory, { recursive: true });
    await writeFile(retryDirectory, png);
    await pool.query('UPDATE lyzana_photo_cleanup SET next_attempt_at=clock_timestamp() WHERE file_key=$1', [retryKey]);
    await drainPhotoCleanupQueue(pool);
    assert.equal((await pool.query('SELECT file_key FROM lyzana_photo_cleanup')).rowCount, 0);
    assert.equal((await readdir(uploads)).length, 0);
    await assert.rejects(pool.query('INSERT INTO lyzana_photo_cleanup(file_key) VALUES($1)', ['../outside.png']));
  } finally {
    if (previousUploadDirectory === undefined) delete process.env.LYZANA_UPLOAD_DIR;
    else process.env.LYZANA_UPLOAD_DIR = previousUploadDirectory;
    await Promise.all(servers.map((server) => new Promise<void>((done) => server.close(() => done()))));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
    if (!uploads.startsWith(temporaryRoot + sep)) throw new Error('Temporary uploads escaped the expected directory.');
    await rm(uploads, { recursive: true });
  }
});
