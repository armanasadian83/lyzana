import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import test from 'node:test';
import { bootstrapOwner } from '../src/admin.js';
import { ApiError } from '../src/api-error.js';
import { createApp } from '../src/app.js';
import { readConfig, type ServerConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { MAX_GOOGLE_PLAY_CSV_BYTES, parseGooglePlayInstallCsv } from '../src/google-play-downloads.js';
import { migrate } from '../src/migrations.js';

const packageName = 'com.lyzana.test';
const header = 'Date,Package Name,Daily User Installs';
const row = (date: string, count: string | number, name = packageName) => `${date},${name},${count}`;

test('Play install CSV accepts quoted aggregate headers, BOM, CRLF, zeros and known extra install metrics', () => {
  assert.deepEqual(parseGooglePlayInstallCsv('\uFEFF"Daily User Installs","Package Name","Date","Current Device Installs"\r\n"0","com.lyzana.test","2024-02-29","42"\r\n"12","com.lyzana.test","2026-01-01","55"\r\n\r\n', packageName), [
    { date: '2024-02-29', installs: 0 }, { date: '2026-01-01', installs: 12 },
  ]);
  assert.deepEqual(parseGooglePlayInstallCsv(' date ,Package name,daily user installs\n 2026-03-01 ,com.lyzana.test, 0005 ', packageName), [{ date: '2026-03-01', installs: 5 }]);
  assert.deepEqual(parseGooglePlayInstallCsv(header + '\n' + row('0001-01-01', Number.MAX_SAFE_INTEGER), packageName), [{ date: '0001-01-01', installs: Number.MAX_SAFE_INTEGER }]);
});

test('Play install CSV rejects dimensions, malformed quotes, duplicate days and invalid totals without guessing', () => {
  const valid = row('2026-01-01', 5);
  const invalidFiles: unknown[] = [
    undefined, null, 0, '', header, header + '\n', 'Date,Package Name,Daily Device Installs\n' + valid,
    'Date,Date,Package Name,Daily User Installs\n2026-01-01,2026-01-01,com.lyzana.test,1',
    ...['Country', 'Device', 'App Version Code', 'Android OS Version', 'Carrier', 'Language', 'Operator', 'Unknown Metric'].map((name) => header + ',' + name + '\n' + valid + ',unknown'),
    header + '\n' + valid + '\n' + valid,
    ...['2026-02-29', '2026-02-31', '2026-13-01', '2026-00-01', '2026-1-01', '0000-01-01', '2026-01-01T00:00:00Z'].map((date) => header + '\n' + row(date, 1)),
    ...['-1', '1.2', '1e3', 'NaN', 'Infinity', '', '9007199254740992'].map((count) => header + '\n' + row('2026-01-01', count)),
    header + '\n' + row('2026-01-01', 1, 'com.other.app'),
    header + '\n2026-01-01,com.lyzana.test', header + '\n' + valid + ',extra',
    header + '\n' + valid + '\n\n' + row('2026-01-02', 2),
    header + '\n"2026-01-01,com.lyzana.test,5',
    header + '\n2026-01-01,com."lyzana.test,5',
    header + '\n"2026-01-01"garbage,com.lyzana.test,5',
    header + '\n"2026-01-01","com.lyzana.""test",5',
    header + '\n2026-01-01,com.lyzana.test,5\u0000',
    header + ',Current User Installs\n' + valid + ',-1',
  ];
  for (const csv of invalidFiles) assert.throws(() => parseGooglePlayInstallCsv(csv, packageName), (error: unknown) => error instanceof ApiError && error.status === 400, JSON.stringify(csv));
  assert.throws(() => parseGooglePlayInstallCsv('x'.repeat(MAX_GOOGLE_PLAY_CSV_BYTES + 1), packageName), (error: unknown) => error instanceof ApiError && error.status === 413);
  // The byte cap applies to UTF-8 bytes, not the JavaScript string length.
  assert.throws(() => parseGooglePlayInstallCsv('ف'.repeat(MAX_GOOGLE_PLAY_CSV_BYTES / 2 + 1), packageName), (error: unknown) => error instanceof ApiError && error.status === 413);
});

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
test('owner Play downloads import is atomic, idempotent, package-scoped and mode-isolated', { skip: !databaseUrl, timeout: 35_000 }, async () => {
  const schema = `lyzana_play_installs_test_${randomUUID().replaceAll('-', '')}`;
  const provision = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const config = readConfig({ DATABASE_URL: testUrl.href, OTP_MODE: 'test', OTP_HMAC_SECRET: 'a'.repeat(64) });
  const pool = createPool(testUrl.href);
  const servers: Server[] = [];
  let createdSchema = false;
  try {
    await provision.query(`CREATE SCHEMA ${schema}`); createdSchema = true;
    await migrate(pool); await migrate(pool);
    async function serve(configuration: ServerConfig) {
      const server = createApp(pool, configuration).listen(0, '127.0.0.1'); servers.push(server);
      await once(server, 'listening'); const address = server.address(); assert.ok(address && typeof address === 'object');
      const url = `http://127.0.0.1:${address.port}`;
      return (path: string, method = 'GET', body?: object | string, token?: string) => fetch(url + '/v1/admin/' + path, {
        method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: typeof body === 'string' ? body : body && JSON.stringify(body),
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
    const regularId = randomUUID(), viewerId = randomUUID(), editorId = randomUUID();
    for (const [index, id] of [regularId, viewerId, editorId].entries()) await pool.query("INSERT INTO lyzana_users(id,auth_mode,phone) VALUES($1,'test',$2)", [id, '+98912111111' + index]);
    await pool.query("INSERT INTO lyzana_admins(user_id,role) VALUES($1,'viewer'),($2,'editor')", [viewerId, editorId]);
    const regular = await session(regularId), viewer = await session(viewerId), editor = await session(editorId);
    const getPath = 'bom/google/downloads', importPath = getPath + '/import';
    const csv = header + '\n' + [row('2026-03-03', 14), row('2026-03-01', 0), row('2026-03-02', 5)].join('\n');
    assert.equal((await request(getPath)).status, 401);
    assert.equal((await request(importPath, 'POST', { csv })).status, 401);
    for (const token of [regular, viewer, editor]) {
      assert.equal((await request(getPath, 'GET', undefined, token)).status, 403);
      assert.equal((await request(importPath, 'POST', { csv }, token)).status, 403);
    }
    const incompleteJson = '{"csv":';
    assert.equal((await request(importPath, 'POST', incompleteJson)).status, 401);
    assert.equal((await request(importPath, 'POST', incompleteJson, editor)).status, 403);
    const invalidJson = await request(importPath, 'POST', incompleteJson, owner);
    assert.equal(invalidJson.status, 400);
    assert.equal((await invalidJson.json()).error.code, 'invalid_json');
    const downloads = async (send = request, token = owner) => {
      const response = await send(getPath, 'GET', undefined, token);
      const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); return body;
    };
    const savePackage = async (name: string, send = request, token = owner) => {
      assert.equal((await send('bom/google', 'PATCH', { packageName: name }, token)).status, 200);
    };
    assert.deepEqual(await downloads(), { packageName: '', daily: [], lastImportedAt: null });
    assert.equal((await request(importPath, 'POST', { csv }, owner)).status, 409);
    await savePackage(packageName);
    assert.deepEqual(await downloads(), { packageName, daily: [], lastImportedAt: null });
    for (let attempt = 0; attempt < 2; attempt++) {
      const imported = await request(importPath, 'POST', { csv }, owner);
      assert.equal(imported.status, 200, JSON.stringify(await imported.clone().json()));
      assert.deepEqual(await imported.json(), { imported: 3 });
    }
    const initial = await downloads();
    assert.deepEqual(initial.daily, [{ date: '2026-03-01', installs: 0 }, { date: '2026-03-02', installs: 5 }, { date: '2026-03-03', installs: 14 }]);
    assert.match(initial.lastImportedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal((await pool.query('SELECT count(*)::int AS total FROM lyzana_bom_google_downloads')).rows[0].total, 3);

    // Corrected exports replace matching days without deleting days omitted from the file.
    assert.equal((await request(importPath, 'POST', { csv: header + '\n' + row('2026-03-02', 7) + '\n' + row('2026-03-04', 1) }, owner)).status, 200);
    assert.deepEqual((await downloads()).daily, [{ date: '2026-03-01', installs: 0 }, { date: '2026-03-02', installs: 7 }, { date: '2026-03-03', installs: 14 }, { date: '2026-03-04', installs: 1 }]);
    const beforeInvalid = await downloads();
    for (const invalidBody of [
      { csv: header + '\n' + row('2026-03-05', 9) + '\n' + row('2026-02-30', 5) },
      { csv: csv + '\n' + row('2026-03-03', 99) },
      { csv: header + ',Country\n' + row('2026-03-05', 5) + ',IR' },
      { csv: header + '\n' + row('2026-03-05', 5, 'com.other.app') },
      { csv, packageName: 'com.other.app' }, {}, { csv: null },
    ]) assert.equal((await request(importPath, 'POST', invalidBody, owner)).status, 400);
    assert.deepEqual(await downloads(), beforeInvalid);
    assert.equal((await request(importPath, 'POST', { csv: 'x'.repeat(MAX_GOOGLE_PLAY_CSV_BYTES + 1) }, owner)).status, 413);
    const tooLarge = await request(importPath, 'POST', { csv: 'x'.repeat(1_600_000) }, owner);
    assert.equal(tooLarge.status, 413);
    assert.equal((await tooLarge.json()).error.code, 'body_too_large');
    assert.equal((await request('bom/google', 'PATCH', { notes: 'x'.repeat(40_000) }, owner)).status, 413);
    assert.equal((await request('settings', 'PATCH', { appName: 'x'.repeat(9_000) }, owner)).status, 413);

    // A valid CSV larger than the other BOM endpoint limit uses its own body parser.
    const manyRows = Array.from({ length: 1_200 }, (_, index) => {
      const date = new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10);
      return row(date, index);
    });
    const largeCsv = header + '\n' + manyRows.join('\n'); assert.ok(Buffer.byteLength(largeCsv) > 32 * 1024);
    const largeImport = await request(importPath, 'POST', { csv: largeCsv }, owner);
    assert.equal(largeImport.status, 200); assert.deepEqual(await largeImport.json(), { imported: 1200 });
    assert.equal((await downloads()).daily.length, 1204);
    await savePackage('com.other.app');
    assert.deepEqual(await downloads(), { packageName: 'com.other.app', daily: [], lastImportedAt: null });
    await savePackage(''); assert.deepEqual(await downloads(), { packageName: '', daily: [], lastImportedAt: null });
    await savePackage(packageName); assert.equal((await downloads()).daily.length, 1204);

    const liveConfig: ServerConfig = { ...config, otp: { mode: 'farazsms', farazsms: { apiKey: 'unused', templateId: 'unused', originator: 'unused', otpVariable: 'code' } } };
    const liveRequest = await serve(liveConfig);
    const liveOwner = await session((await bootstrapOwner(pool, 'farazsms', '+989120000000')).id);
    assert.equal((await liveRequest(getPath, 'GET', undefined, owner)).status, 401);
    await savePackage(packageName, liveRequest, liveOwner);
    assert.deepEqual(await downloads(liveRequest, liveOwner), { packageName, daily: [], lastImportedAt: null });
    assert.equal((await liveRequest(importPath, 'POST', { csv: header + '\n' + row('2026-03-02', 999) }, liveOwner)).status, 200);
    assert.deepEqual((await downloads(liveRequest, liveOwner)).daily, [{ date: '2026-03-02', installs: 999 }]);
    assert.equal((await downloads()).daily.find((item: { date: string }) => item.date === '2026-03-02').installs, 7);

    const audits = (await pool.query("SELECT metadata,target_id FROM lyzana_admin_audit WHERE action='bom.google_downloads_imported' AND auth_mode='test' ORDER BY created_at")).rows;
    assert.deepEqual(audits.map((event) => event.metadata), [{ imported: 3 }, { imported: 3 }, { imported: 2 }, { imported: 1200 }]);
    assert.ok(audits.every((event) => event.target_id === null));
    const viewerAudit = await (await request('audit?pageSize=100', 'GET', undefined, viewer)).json();
    assert.equal(viewerAudit.items.some((event: { action: string }) => event.action === 'bom.google_downloads_imported'), false);
    await pool.query("UPDATE lyzana_admins SET role='viewer' WHERE user_id=$1", [ownerId]);
    assert.equal((await request(importPath, 'POST', { csv }, owner)).status, 403);
    assert.equal((await request(getPath, 'GET', undefined, owner)).status, 403);
  } finally {
    await Promise.all(servers.map((server) => new Promise<void>((done) => server.close(() => done()))));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
