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

test('owner ledger keeps exact currency totals, funding separate, and voids reversible', { skip: !databaseUrl, timeout: 35_000 }, async () => {
  const schema = `lyzana_bom_ledger_test_${randomUUID().replaceAll('-', '')}`;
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
    const viewer = await session(viewerId), editor = await session(editorId), regular = await session(regularId);
    const base = { group: 'server', category: 'vps', title: 'VPS ژانویه %_', amount: '0.10', currency: 'USD', entryDate: '2026-01-02', billingPeriod: '2026-03', counterparty: 'تأمین‌کننده', reference: 'INV-1', notes: 'یادداشت خصوصی صورت‌حساب' };
    assert.equal((await request('bom/entries')).status, 401);
    for (const token of [regular, viewer, editor]) for (const path of ['bom/entries', 'bom/summary', 'bom/google']) assert.equal((await request(path, 'GET', undefined, token)).status, 403);
    for (const token of [regular, viewer, editor]) {
      assert.equal((await request('bom/entries', 'POST', base, token)).status, 403);
      assert.equal((await request('bom/google', 'PATCH', { developerName: 'مدیر' }, token)).status, 403);
    }
    async function create(input: object) {
      const response = await request('bom/entries', 'POST', { ...base, ...input }, owner);
      const body = await response.json(); assert.equal(response.status, 201, JSON.stringify(body)); return body.entry;
    }
    const cost = await create({});
    assert.equal(typeof cost.amount, 'string'); assert.equal(canonical(cost.amount), '0.1');
    assert.equal(cost.entryDate, base.entryDate); assert.equal(cost.billingPeriod, '2026-03'); assert.equal(cost.voidedAt, null);
    const maintenance = await create({ group: 'maintenance', category: 'chatgpt', title: 'ابزار ماهانه', amount: '0.20' });
    await create({ group: 'revenue', category: 'subscription', title: 'درآمد اشتراک', amount: '1' });
    await create({ group: 'funding', category: 'founder', title: 'سرمایهٔ بنیان‌گذار', amount: '10' });
    await create({ group: 'server', category: 'backup', title: 'پشتیبان تومان', amount: '100000.05', currency: 'IRT' });
    await create({ group: 'revenue', category: 'service', title: 'درآمد تومان', amount: '200000.25', currency: 'IRT' });
    await create({ group: 'funding', category: 'investment', title: 'سرمایه تومان', amount: '500000', currency: 'IRT' });
    await create({ title: 'خارج از بازه', amount: '999', entryDate: '2026-02-01' });
    const entries = await (await request('bom/entries?from=2026-01-02&to=2026-01-02&group=server&currency=USD&pageSize=1', 'GET', undefined, owner)).json();
    assert.equal(entries.total, 1); assert.equal(entries.items[0].id, cost.id);
    assert.equal((await (await request('bom/entries?q=' + encodeURIComponent('%_'), 'GET', undefined, owner)).json()).total, 1);
    assert.equal((await (await request('bom/entries?category=chatgpt', 'GET', undefined, owner)).json()).total, 1);
    const empty = await (await request('bom/summary?from=2020-01-01&to=2020-01-01', 'GET', undefined, owner)).json();
    assert.deepEqual(empty, { totals: [], categories: [], monthly: [], api: { calls: 0, unpriced: 0 } });
    const summaryPath = 'bom/summary?from=2026-01-02&to=2026-01-02';
    let summary = await (await request(summaryPath, 'GET', undefined, owner)).json();
    const usd = summary.totals.find((row: { currency: string }) => row.currency === 'USD');
    const toman = summary.totals.find((row: { currency: string }) => row.currency === 'IRT');
    assert.equal(canonical(usd.revenue), '1'); assert.equal(canonical(usd.expenses), '0.3');
    assert.equal(canonical(usd.funding), '10'); assert.equal(canonical(usd.net), '0.7'); assert.equal(canonical(usd.cashNet), '10.7');
    assert.equal(canonical(toman.net), '100000.2'); assert.equal(canonical(toman.cashNet), '600000.2');
    assert.deepEqual(summary.totals.map((row: { currency: string }) => row.currency).sort(), ['IRT', 'USD']);
    assert.ok(summary.monthly.every((row: { month: string }) => row.month === '2026-01'));
    assert.equal((await request(`bom/entries/${maintenance.id}/void`, 'POST', {}, owner)).status, 204);
    assert.equal((await request(`bom/entries/${maintenance.id}/void`, 'POST', {}, owner)).status, 204);
    const voided = await (await request('bom/entries?status=voided', 'GET', undefined, owner)).json();
    assert.equal(voided.total, 1); assert.equal(voided.items[0].id, maintenance.id); assert.ok(voided.items[0].voidedAt);
    assert.equal((await request(`bom/entries/${maintenance.id}`, 'PATCH', { ...base, group: 'maintenance', category: 'chatgpt' }, owner)).status, 409);
    summary = await (await request(summaryPath, 'GET', undefined, owner)).json();
    assert.equal(canonical(summary.totals.find((row: { currency: string }) => row.currency === 'USD').expenses), '0.1');
    assert.equal((await request(`bom/entries/${maintenance.id}/restore`, 'POST', {}, owner)).status, 204);
    assert.equal((await request(`bom/entries/${cost.id}`, 'PATCH', { ...base, title: 'VPS ویرایش‌شده' }, owner)).status, 200);
    // Imported provider costs retain all decimal places and use inclusive Tehran dates.
    for (const [occurredAt, apiCost] of [
      ['2026-01-01T20:29:59.999Z', '99'], ['2026-01-01T20:30:00Z', '0.000000000123'],
      ['2026-01-02T08:00:00Z', '0'], ['2026-01-02T20:29:59.999Z', null], ['2026-01-02T20:30:00Z', '88'],
    ]) await pool.query("INSERT INTO lyzana_bom_api_calls(id,auth_mode,occurred_at,model,status,cost_usd,record_source,cost_source) VALUES($1,'test',$2,'fixture/model','completed',$3,'generation',$4)", [randomUUID(), occurredAt, apiCost, apiCost === null ? null : 'generation']);
    const apiSummary = await (await request(summaryPath, 'GET', undefined, owner)).json();
    assert.deepEqual(apiSummary.api, { calls: 3, unpriced: 1 });
    const usdWithApi = apiSummary.totals.find((row: { currency: string }) => row.currency === 'USD');
    assert.equal(canonical(usdWithApi.expenses), '0.300000000123');
    assert.equal(canonical(usdWithApi.revenue), '1'); assert.equal(canonical(usdWithApi.funding), '10');
    assert.equal(canonical(usdWithApi.net), '0.699999999877');
    assert.equal(canonical(usdWithApi.cashNet), '10.699999999877');
    assert.equal(canonical(apiSummary.categories.find((row: { group: string }) => row.group === 'api').total), '0.000000000123');
    assert.equal(canonical(apiSummary.monthly.find((row: { currency: string }) => row.currency === 'USD').expenses), '0.300000000123');
    assert.ok(apiSummary.categories.every((row: { group: string }) => row.group !== 'funding' && row.group !== 'revenue'));
    for (const invalid of [{ amount: 0.1 }, { amount: '-1' }, { amount: '0' }, { amount: '1e3' }, { amount: '0.000000001' }, { currency: 'BTC' }, { category: 'salary' }, { entryDate: '2026-02-31' }, { billingPeriod: '2026-13' }, { auth_mode: 'farazsms' }]) {
      assert.equal((await request('bom/entries', 'POST', { ...base, ...invalid }, owner)).status, 400);
    }
    assert.equal((await request('bom/entries?from=2026-02-01&to=2026-01-01', 'GET', undefined, owner)).status, 400);
    assert.equal((await request('bom/entries?group=server&category=salary', 'GET', undefined, owner)).status, 400);
    assert.equal((await request('bom/summary?from=2026-01-01T00:00:00Z', 'GET', undefined, owner)).status, 400);
    assert.equal((await request('bom/entries?pageSize=101', 'GET', undefined, owner)).status, 400);

    const initialGoogle = await (await request('bom/google', 'GET', undefined, owner)).json();
    assert.equal(initialGoogle.settings.updatedAt, null); assert.equal(initialGoogle.settings.accountType, '');
    const google = { developerName: 'لیزانا', accountType: 'organization', registrationStatus: 'registered', packageName: 'com.lyzana.app', releaseTrack: 'internal', storeUrl: 'https://play.google.com/store/apps/details?id=com.lyzana.app&hl=fa', notes: 'یادداشت تست' };
    const googleResponse = await request('bom/google', 'PATCH', google, owner);
    assert.equal(googleResponse.status, 200); assert.ok((await googleResponse.json()).settings.updatedAt);
    assert.equal((await request('bom/google', 'PATCH', { notes: '' }, owner)).status, 200);
    for (const input of [{ accountType: 'root' }, { releaseTrack: 'beta' }, { packageName: 'bad package' }, { storeUrl: 'http://play.google.com/store/apps/details?id=com.lyzana.app' }, { storeUrl: 'https://play.google.com.evil.example/store/apps/details?id=com.lyzana.app' }, { storeUrl: 'https://user:pass@play.google.com/store/apps/details?id=com.lyzana.app' }, { storeUrl: 'javascript:alert(1)' }, { storeUrl: 'https://play.google.com/store/apps/details?id=com.lyzana.app&id=com.other.app' }, { updatedAt: new Date().toISOString() }]) {
      assert.equal((await request('bom/google', 'PATCH', input, owner)).status, 400);
    }

    const ownerAudit = await (await request('audit?pageSize=100', 'GET', undefined, owner)).json();
    const financeEvents = ownerAudit.items.filter((event: { action: string }) => event.action.startsWith('bom.'));
    assert.ok(financeEvents.length > 0);
    assert.ok(financeEvents.every((event: { metadata: object }) => JSON.stringify(event.metadata) === '{}'));
    const viewerAudit = await (await request('audit?pageSize=100', 'GET', undefined, viewer)).json();
    assert.equal(viewerAudit.items.some((event: { action: string }) => event.action.startsWith('bom.')), false);
    const viewerOverview = await (await request('overview', 'GET', undefined, viewer)).json();
    assert.equal(viewerOverview.recentActivity.some((event: { action: string }) => event.action.startsWith('bom.')), false);
    const liveConfig: ServerConfig = { ...config, otp: { mode: 'farazsms', farazsms: { apiKey: 'unused', templateId: 'unused', originator: 'unused', otpVariable: 'code' } } };
    const liveRequest = await serve(liveConfig);
    const liveOwner = await session((await bootstrapOwner(pool, 'farazsms', '+989120000000')).id);
    assert.equal((await (await liveRequest('bom/entries', 'GET', undefined, liveOwner)).json()).total, 0);
    assert.equal((await liveRequest(`bom/entries/${cost.id}`, 'PATCH', base, liveOwner)).status, 404);
    assert.equal((await liveRequest(`bom/entries/${cost.id}/void`, 'POST', {}, liveOwner)).status, 404);
    assert.deepEqual((await (await liveRequest('bom/summary', 'GET', undefined, liveOwner)).json()).totals, []);
    await pool.query("INSERT INTO lyzana_bom_api_calls(id,auth_mode,occurred_at,model,status,cost_usd,record_source) VALUES($1,'farazsms','2026-01-02T08:00:00Z','fixture/live','completed','66','generation')", [randomUUID()]);
    const modeSummary = await (await request(summaryPath, 'GET', undefined, owner)).json();
    assert.equal(canonical(modeSummary.totals.find((row: { currency: string }) => row.currency === 'USD').expenses), '0.300000000123');
    await pool.query("UPDATE lyzana_admins SET role='viewer' WHERE user_id=$1", [ownerId]);
    assert.equal((await request('bom/entries', 'POST', base, owner)).status, 403);
  } finally {
    await Promise.all(servers.map((server) => new Promise<void>((done) => server.close(() => done()))));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
