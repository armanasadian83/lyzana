import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import test from 'node:test';
import { bootstrapOwner } from '../src/admin.js';
import { createApp } from '../src/app.js';
import { readConfig, type ServerConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const canonical = (value: string) => value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;

test('App Store settings and real download rows stay owner-only, app-scoped and mode-isolated; Apple ledger costs affect totals', { skip: !databaseUrl, timeout: 35_000 }, async () => {
  const schema = `lyzana_apple_test_${randomUUID().replaceAll('-', '')}`;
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
      return (path: string, method = 'GET', body?: object, token?: string) => fetch(url + '/v1/admin/' + path, {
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
    const regularId = randomUUID(), viewerId = randomUUID(), editorId = randomUUID();
    for (const [index, id] of [regularId, viewerId, editorId].entries()) await pool.query("INSERT INTO lyzana_users(id,auth_mode,phone) VALUES($1,'test',$2)", [id, '+98912111111' + index]);
    await pool.query("INSERT INTO lyzana_admins(user_id,role) VALUES($1,'viewer'),($2,'editor')", [viewerId, editorId]);
    const regular = await session(regularId), viewer = await session(viewerId), editor = await session(editorId);
    const settingsPath = 'bom/apple', downloadsPath = settingsPath + '/downloads';
    const base = { developerName: 'Lyzana', accountType: 'organization', registrationStatus: 'registered', appleId: '1234567890', bundleId: 'com.lyzana.skin-care', releaseTrack: 'internal', storeUrl: 'https://apps.apple.com/us/app/lyzana/id1234567890?platform=iphone&l=en', notes: 'یادداشت خصوصی ناشر اپل' };
    const initial = { developerName: '', accountType: '', registrationStatus: '', appleId: '', bundleId: '', releaseTrack: '', storeUrl: '', notes: '', updatedAt: null };
    assert.equal((await request(settingsPath)).status, 401);
    assert.equal((await request(downloadsPath)).status, 401);
    assert.equal((await request(settingsPath, 'PATCH', base)).status, 401);
    for (const token of [regular, viewer, editor]) {
      assert.equal((await request(settingsPath, 'GET', undefined, token)).status, 403);
      assert.equal((await request(downloadsPath, 'GET', undefined, token)).status, 403);
      assert.equal((await request(settingsPath, 'PATCH', base, token)).status, 403);
    }
    async function read(path = settingsPath, send = request, token = owner) {
      const response = await send(path, 'GET', undefined, token); const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body)); return body;
    }
    async function patch(input: object, send = request, token = owner) {
      const response = await send(settingsPath, 'PATCH', input, token); const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body)); return body.settings;
    }
    assert.deepEqual((await read()).settings, initial);
    assert.deepEqual(await read(downloadsPath), { appleId: '', daily: [], lastImportedAt: null });
    assert.equal((await request(downloadsPath, 'POST', { daily: [] }, owner)).status, 404);
    assert.equal((await request(downloadsPath + '/import', 'POST', { csv: 'anything' }, owner)).status, 404);
    const updated = await patch(base);
    assert.deepEqual({ ...updated, updatedAt: null }, { ...base, updatedAt: null });
    assert.match(updated.updatedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.deepEqual(await read(downloadsPath), { appleId: base.appleId, daily: [], lastImportedAt: null });
    const partial = await patch({ notes: '' });
    assert.equal(partial.notes, ''); assert.equal(partial.appleId, base.appleId); assert.equal(partial.bundleId, base.bundleId);
    for (const storeUrl of [
      'https://apps.apple.com/app/id1234567890', 'https://apps.apple.com/us/app/id1234567890',
      'https://apps.apple.com/app/lyzana/id1234567890', 'https://apps.apple.com/us/app/%D9%84%DB%8C%D8%B2%D8%A7%D9%86%D8%A7/id1234567890?l=fa',
      'https://apps.apple.com/us/app/lyzana/id1234567890/?mt=8',
    ]) assert.equal((await patch({ storeUrl })).storeUrl, storeUrl);
    await patch(base);
    const beforeInvalid = (await read()).settings;
    for (const input of [
      {}, { accountType: 'root' }, { registrationStatus: 'active' }, { releaseTrack: 'closed' },
      { appleId: 1234567890 }, { appleId: '0' }, { appleId: '00123' }, { appleId: '-1' }, { appleId: '1e10' }, { appleId: '1'.repeat(21) },
      { appleId: '1234567891' }, { bundleId: 'com.lyzana_app' }, { bundleId: 'com.lyzana.*' }, { bundleId: '.com.lyzana' }, { bundleId: 'com..lyzana' }, { bundleId: 'app' },
      { storeUrl: 'http://apps.apple.com/us/app/lyzana/id1234567890' },
      { storeUrl: 'https://apps.apple.com.evil.example/app/id1234567890' },
      { storeUrl: 'https://user:password@apps.apple.com/app/id1234567890' },
      { storeUrl: 'https://apps.apple.com:444/app/id1234567890' },
      { storeUrl: 'https://apps.apple.com/app/id1234567890#fragment' },
      { storeUrl: 'https://apps.apple.com/app/id1234567890#' },
      { storeUrl: 'https://apps.apple.com/ap\tp/id1234567890' },
      { storeUrl: 'https://apps.apple.com/app\\id1234567890' },
      { storeUrl: 'https://apps.apple.com/not-a-listing/id1234567890' },
      { storeUrl: 'https://apps.apple.com/app/id0' }, { storeUrl: 'https://apps.apple.com/app/id0123' },
      { storeUrl: 'https://apps.apple.com/app/id1234567891' },
      { storeUrl: 'https://apps.apple.com/app/name%2Fname/id1234567890' },
      { storeUrl: 'https://apps.apple.com/app/name%5Cname/id1234567890' },
      { storeUrl: 'https://apps.apple.com/app/name%ZZ/id1234567890' },
      { storeUrl: 'https://apps.apple.com/app/id1234567890?l=en&l=fa' },
      { storeUrl: 'https://apps.apple.com/app/id1234567890?redirect=https://evil.example' },
      { storeUrl: 'javascript:alert(1)' }, { notes: 'x'.repeat(4001) }, { developerName: null }, { updatedAt: new Date().toISOString() },
    ]) assert.equal((await request(settingsPath, 'PATCH', input, owner)).status, 400, JSON.stringify(input));
    assert.deepEqual((await read()).settings, beforeInvalid);

    // Future connection fixtures exist only in this isolated test schema. The app has no analytics write route.
    for (const [mode, appleId, date, downloads, importedAt] of [
      ['test', base.appleId, '2026-03-03', 12, '2026-03-04T10:00:00Z'],
      ['test', base.appleId, '2026-03-01', 0, '2026-03-04T09:00:00Z'],
      ['test', base.appleId, '2026-03-02', 5, '2026-03-04T08:00:00Z'],
      ['test', '9999999999', '2026-03-01', 88, '2026-03-05T10:00:00Z'],
      ['farazsms', base.appleId, '2026-03-01', 77, '2026-03-06T10:00:00Z'],
    ]) await pool.query('INSERT INTO lyzana_bom_apple_downloads(auth_mode,apple_id,install_date,downloads,imported_at) VALUES($1,$2,$3,$4,$5)', [mode, appleId, date, downloads, importedAt]);
    const expected = { appleId: base.appleId, daily: [{ date: '2026-03-01', installs: 0 }, { date: '2026-03-02', installs: 5 }, { date: '2026-03-03', installs: 12 }], lastImportedAt: '2026-03-04T10:00:00.000Z' };
    assert.deepEqual(await read(downloadsPath), expected);
    await patch({ appleId: '', storeUrl: '' });
    assert.deepEqual(await read(downloadsPath), { appleId: '', daily: [], lastImportedAt: null });
    const longId = '12345678901234567890';
    assert.equal((await patch({ appleId: longId, storeUrl: 'https://apps.apple.com/app/id' + longId })).appleId, longId);
    assert.deepEqual(await read(downloadsPath), { appleId: longId, daily: [], lastImportedAt: null });
    await patch({ appleId: base.appleId, storeUrl: base.storeUrl });
    assert.deepEqual(await read(downloadsPath), expected);

    const entry = { group: 'apple', category: 'registration', title: 'عضویت توسعه‌دهندهٔ اپل', amount: '99', currency: 'USD', entryDate: '2026-03-01' };
    for (const token of [regular, viewer, editor]) assert.equal((await request('bom/entries', 'POST', entry, token)).status, 403);
    async function createEntry(input: object) {
      const response = await request('bom/entries', 'POST', { ...entry, ...input }, owner); const body = await response.json();
      assert.equal(response.status, 201, JSON.stringify(body)); return body.entry;
    }
    const registration = await createEntry({});
    await createEntry({ category: 'publishing', amount: '0.25' }); await createEntry({ category: 'other', amount: '0.10' });
    await createEntry({ group: 'google', category: 'registration', amount: '25' });
    const appleEntries = await read('bom/entries?group=apple&category=registration');
    assert.equal(appleEntries.total, 1); assert.equal(appleEntries.items[0].id, registration.id);
    assert.equal((await request('bom/entries', 'POST', { ...entry, category: 'vps' }, owner)).status, 400);
    let summary = await read('bom/summary?from=2026-03-01&to=2026-03-01');
    assert.equal(canonical(summary.totals.find((item: { currency: string }) => item.currency === 'USD').expenses), '124.35');
    assert.equal(canonical(summary.categories.find((item: { group: string }) => item.group === 'apple').total), '99.35');
    assert.equal(canonical(summary.monthly.find((item: { month: string }) => item.month === '2026-03').expenses), '124.35');
    assert.equal((await request(`bom/entries/${registration.id}/void`, 'POST', {}, owner)).status, 204);
    summary = await read('bom/summary?from=2026-03-01&to=2026-03-01');
    assert.equal(canonical(summary.categories.find((item: { group: string }) => item.group === 'apple').total), '0.35');
    assert.equal((await request(`bom/entries/${registration.id}/restore`, 'POST', {}, owner)).status, 204);

    const liveConfig: ServerConfig = { ...config, otp: { mode: 'farazsms', farazsms: { apiKey: 'unused', templateId: 'unused', originator: 'unused', otpVariable: 'code' } } };
    const liveRequest = await serve(liveConfig);
    const liveOwner = await session((await bootstrapOwner(pool, 'farazsms', '+989120000000')).id);
    assert.equal((await liveRequest(settingsPath, 'GET', undefined, owner)).status, 401);
    assert.deepEqual((await read(settingsPath, liveRequest, liveOwner)).settings, initial);
    await patch({ appleId: base.appleId }, liveRequest, liveOwner);
    assert.deepEqual((await read(downloadsPath, liveRequest, liveOwner)).daily, [{ date: '2026-03-01', installs: 77 }]);
    assert.deepEqual((await read('bom/summary', liveRequest, liveOwner)).totals, []);
    assert.deepEqual(await read(downloadsPath), expected);
    const events = (await read('audit?action=bom.apple_updated&pageSize=100')).items;
    assert.ok(events.length > 0);
    assert.ok(events.every((event: { metadata: object; targetId: string | null }) => JSON.stringify(event.metadata) === '{}' && event.targetId === null));
    assert.equal((await read('audit?pageSize=100', request, viewer)).items.some((event: { action: string }) => event.action === 'bom.apple_updated'), false);
    assert.equal((await read('overview', request, viewer)).recentActivity.some((event: { action: string }) => event.action === 'bom.apple_updated'), false);
    await pool.query("UPDATE lyzana_admins SET role='viewer' WHERE user_id=$1", [ownerId]);
    assert.equal((await request(settingsPath, 'PATCH', { notes: '' }, owner)).status, 403);
    assert.equal((await request(downloadsPath, 'GET', undefined, owner)).status, 403);
  } finally {
    await Promise.all(servers.map((server) => new Promise<void>((done) => server.close(() => done()))));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
