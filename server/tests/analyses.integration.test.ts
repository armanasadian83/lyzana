import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { resolve, sep } from 'node:path';
import test from 'node:test';
import { bootstrapOwner } from '../src/admin.js';
import { createApp } from '../src/app.js';
import { readConfig, type ServerConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0BsAAAAASUVORK5CYII=', 'base64');

test('mobile reports and photos persist once and admin reads are private and mode scoped', { skip: !databaseUrl, timeout: 30_000 }, async () => {
  const schema = `lyzana_analysis_test_${randomUUID().replaceAll('-', '')}`;
  const provision = createPool(databaseUrl!);
  const testUrl = new URL(databaseUrl!);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const config = readConfig({ DATABASE_URL: testUrl.href, OTP_MODE: 'test', OTP_HMAC_SECRET: 'a'.repeat(64) });
  const pool = createPool(testUrl.href);
  const temporaryRoot = resolve('F:/lyzana-tooling/temp');
  const uploads = await mkdtemp(resolve(temporaryRoot, 'lyzana-photo-test-'));
  const previousUploadDirectory = process.env.LYZANA_UPLOAD_DIR;
  process.env.LYZANA_UPLOAD_DIR = uploads;
  const servers: Server[] = [];
  let createdSchema = false;
  try {
    await provision.query(`CREATE SCHEMA ${schema}`);
    createdSchema = true;
    await migrate(pool);
    async function serve(configuration: ServerConfig) {
      const server = createApp(pool, configuration).listen(0, '127.0.0.1');
      servers.push(server);
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const url = `http://127.0.0.1:${address.port}`;
      return (path: string, method = 'GET', body?: object | Buffer, token?: string, type = 'application/json') => fetch(url + path, {
        method, headers: { ...(body ? { 'Content-Type': type } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body && (Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body)),
      });
    }
    const request = await serve(config);
    async function login(phone: string) {
      assert.equal((await request('/v1/auth/otp/request', 'POST', { phone })).status, 200);
      const response = await request('/v1/auth/otp/verify', 'POST', { phone, code: '123456' });
      assert.equal(response.status, 200);
      return response.json();
    }
    const account = await login('+989121111111');
    const other = await login('+989122222222');
    await bootstrapOwner(pool, 'test', '+989120000000');
    const owner = await login('+989120000000');
    assert.equal((await request('/v1/analyses')).status, 401);
    const clientId = randomUUID();
    const body = { kind: 'hair', clientId };
    const first = await request('/v1/analyses', 'POST', body, account.token);
    assert.equal(first.status, 201);
    const analysis = await first.json();
    const second = await (await request('/v1/analyses', 'POST', body, account.token)).json();
    assert.equal(second.id, analysis.id);
    assert.equal((await pool.query('SELECT id FROM lyzana_analyses WHERE user_id=$1', [account.account.id])).rowCount, 1);
    assert.equal((await request(`/v1/analyses/${analysis.id}/complete`, 'POST', { report: {} }, account.token)).status, 400);

    const upload = (area: string, bytes = png, token = account.token, type = 'image/png') => request(`/v1/analyses/${analysis.id}/photos/${area}`, 'PUT', bytes, token, type);
    assert.equal((await upload('hairline', png, other.token)).status, 404);
    assert.equal((await upload('front')).status, 400);
    assert.equal((await upload('hairline', Buffer.from('<svg></svg>'), account.token, 'image/png')).status, 400);
    assert.equal((await upload('hairline', Buffer.alloc(6 * 1024 * 1024 + 1))).status, 413);
    assert.equal((await readdir(uploads)).length, 0);
    const uploaded = await (await upload('hairline')).json();
    assert.equal((await upload('hairline')).status, 201);
    assert.equal((await readdir(uploads)).length, 1);
    assert.equal((await upload('part')).status, 201);
    assert.equal((await upload('crown')).status, 201);
    assert.equal((await pool.query('SELECT id FROM lyzana_analysis_photos')).rowCount, 3);

    const photoPath = `/v1/analyses/${analysis.id}/photos/${uploaded.id}/content`;
    assert.equal((await request(photoPath)).status, 401);
    assert.equal((await request(photoPath, 'GET', undefined, other.token)).status, 404);
    const privatePhoto = await request(photoPath, 'GET', undefined, account.token);
    assert.equal(privatePhoto.status, 200);
    assert.equal(privatePhoto.headers.get('cache-control'), 'no-store');
    assert.equal(privatePhoto.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await privatePhoto.arrayBuffer()), png);
    const adminPhotoPath = `/v1/admin/photos/${uploaded.id}/content`;
    assert.equal((await request(adminPhotoPath)).status, 401);
    assert.equal((await request(adminPhotoPath, 'GET', undefined, other.token)).status, 403);
    assert.equal((await request(adminPhotoPath, 'GET', undefined, owner.token)).status, 200);

    const document = {
      schemaVersion: 2,
      issues: [
        { id: 'scalpVisibility', label: 'نمایانی پوست سر', percentage: 31, description: 'امتیاز نمونهٔ نمایانی پوست سر' },
        { id: 'oiliness', label: 'درخشندگی چرب', percentage: 48, description: 'امتیاز نمونهٔ درخشندگی' },
        { id: 'flaking', label: 'پوسته‌های قابل مشاهده', percentage: null, description: 'دادهٔ کافی در این نمونه موجود نیست' },
      ],
      summary: 'گزارش آزمایشی\n\nخلاصهٔ تفکیک شاخص‌ها در نواحی مختلف.',
      observations: ['hairline', 'part', 'crown'].map((areaId, index) => ({
        areaId, area: 'مو', label: 'نمایانی', level: 1, detail: 'دادهٔ آزمایشی',
        issueScores: { scalpVisibility: index * 10, oiliness: 25 + index * 20, flaking: null },
      })),
    };
    const invalidDocuments = [
      { ...document, issues: document.issues.slice(1) },
      { ...document, issues: [document.issues[0], document.issues[0], document.issues[2]] },
      { ...document, issues: [{ ...document.issues[0], id: 'acne' }, ...document.issues.slice(1)] },
      { ...document, issues: [{ ...document.issues[0], percentage: 101 }, ...document.issues.slice(1)] },
      { ...document, issues: [{ ...document.issues[0], percentage: '30' }, ...document.issues.slice(1)] },
      { ...document, observations: document.observations.map((observation, index) => index ? observation : { ...observation, issueScores: { oiliness: 50 } }) },
      { ...document, observations: document.observations.map((observation, index) => index ? observation : { ...observation, issueScores: { ...observation.issueScores, flaking: -1 } }) },
      { ...document, schemaVersion: undefined },
    ];
    for (const report of invalidDocuments) {
      const response = await request(`/v1/analyses/${analysis.id}/complete`, 'POST', { report }, account.token);
      assert.equal(response.status, 400);
    }
    assert.equal((await pool.query('SELECT id FROM lyzana_reports')).rowCount, 0);
    const complete = () => request(`/v1/analyses/${analysis.id}/complete`, 'POST', { report: document }, account.token);
    const completed = await Promise.all([complete(), complete()]);
    assert.ok(completed.every((response) => response.status === 200));
    const saved = await completed[0].json();
    assert.equal(saved.report.summary, document.summary);
    assert.equal(saved.report.schemaVersion, 2);
    assert.deepEqual(saved.report.issues, document.issues);
    assert.deepEqual(saved.report.observations[0].issueScores, document.observations[0].issueScores);
    assert.equal(saved.report.photos.length, 3);
    assert.equal((await pool.query('SELECT id FROM lyzana_reports')).rowCount, 1);
    assert.equal((await upload('part')).status, 409);
    const mine = await (await request('/v1/analyses', 'GET', undefined, account.token)).json();
    assert.equal(mine.freeAnalysisUsed, true);
    assert.equal(mine.reports[0].id, saved.report.id);
    assert.deepEqual(mine.reports[0].issues, document.issues);
    const theirs = await (await request('/v1/analyses', 'GET', undefined, other.token)).json();
    assert.deepEqual(theirs, { reports: [], freeAnalysisUsed: false });
    assert.equal((await request('/v1/analyses', 'POST', { kind: 'skin', clientId: randomUUID() }, account.token)).status, 402);
    const retry = await (await request('/v1/analyses', 'POST', body, account.token)).json();
    assert.equal(retry.status, 'completed');

    const list = await (await request('/v1/admin/reports?type=hair&pageSize=1', 'GET', undefined, owner.token)).json();
    assert.equal(list.total, 1);
    assert.equal(list.items[0].id, saved.report.id);
    const reportDetail = await (await request(`/v1/admin/reports/${saved.report.id}`, 'GET', undefined, owner.token)).json();
    assert.equal(reportDetail.report.summary, document.summary);
    assert.equal(reportDetail.report.schemaVersion, 2);
    assert.deepEqual(reportDetail.report.issues, document.issues);
    assert.equal(reportDetail.photos.length, 3);
    const detail = await (await request(`/v1/admin/analyses/${analysis.id}`, 'GET', undefined, owner.token)).json();
    assert.equal(detail.status, 'completed');
    assert.equal(detail.report.id, saved.report.id);
    assert.equal((await request('/v1/admin/photos?pageSize=101', 'GET', undefined, owner.token)).status, 400);

    const liveConfig: ServerConfig = { ...config, otp: { mode: 'farazsms', farazsms: { apiKey: 'unused', templateId: 'unused', originator: 'unused', otpVariable: 'code' } } };
    const liveRequest = await serve(liveConfig);
    const liveOwner = await bootstrapOwner(pool, 'farazsms', '+989120000000');
    const liveToken = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')", [createHash('sha256').update(liveToken).digest(), liveOwner.id]);
    assert.equal((await liveRequest(photoPath, 'GET', undefined, account.token)).status, 401);
    assert.equal((await liveRequest(adminPhotoPath, 'GET', undefined, liveToken)).status, 404);
    assert.equal((await (await liveRequest('/v1/admin/photos', 'GET', undefined, liveToken)).json()).total, 0);

    // Two different drafts racing for the same free allowance must produce one report.
    const drafts = [];
    for (const kind of ['skin', 'hair']) {
      const created = await (await request('/v1/analyses', 'POST', { kind, clientId: randomUUID() }, other.token)).json();
      const stepIds = kind === 'skin' ? ['front', 'left', 'right', 'forehead'] : ['hairline', 'part', 'crown'];
      for (const step of stepIds) assert.equal((await request(`/v1/analyses/${created.id}/photos/${step}`, 'PUT', png, other.token, 'image/png')).status, 201);
      const report = { summary: 'گزارش آزمایشی', observations: stepIds.map((areaId) => ({ areaId, area: 'ناحیه', label: 'نمونه', detail: 'آزمایشی', level: 1 })) };
      drafts.push({ id: created.id, report });
    }
    const race = await Promise.all(drafts.map((draft) => request(`/v1/analyses/${draft.id}/complete`, 'POST', { report: draft.report }, other.token)));
    assert.deepEqual(race.map((response) => response.status).sort(), [200, 402]);
    assert.equal((await pool.query('SELECT id FROM lyzana_analyses WHERE user_id=$1 AND status=$2', [other.account.id, 'completed'])).rowCount, 1);

    // Skin metrics use their own identifiers and survive the same JSONB path.
    const skinUser = await login('+989123333333');
    const skinDraft = await (await request('/v1/analyses', 'POST', { kind: 'skin', clientId: randomUUID() }, skinUser.token)).json();
    const skinAreas = ['front', 'left', 'right', 'forehead'];
    for (const area of skinAreas) assert.equal((await request(`/v1/analyses/${skinDraft.id}/photos/${area}`, 'PUT', png, skinUser.token, 'image/png')).status, 201);
    const skinDocument = {
      schemaVersion: 2,
      summary: 'گزارش آزمایشی پوست در چهار ناحیه.',
      issues: [
        { id: 'acne', label: 'جوش و آکنه', percentage: 37, description: 'امتیاز نمونهٔ جوش و آکنه' },
        { id: 'dryness', label: 'خشکی', percentage: 60, description: 'امتیاز نمونهٔ خشکی' },
        { id: 'dehydration', label: 'کم‌آبی', percentage: 52, description: 'امتیاز نمونهٔ کم‌آبی' },
      ],
      observations: skinAreas.map((areaId) => ({
        areaId,
        area: 'ناحیهٔ پوست',
        label: 'خشکی',
        level: 2,
        detail: 'نتیجهٔ نمونه برای آزمون ذخیره و بازیابی گزارش.',
        issueScores: { acne: 37, dryness: 60, dehydration: 52 },
      })),
    };
    const skinResult = await request(`/v1/analyses/${skinDraft.id}/complete`, 'POST', { report: skinDocument }, skinUser.token);
    assert.equal(skinResult.status, 200);
    const skinSaved = await skinResult.json();
    assert.deepEqual(skinSaved.report.issues, skinDocument.issues);
    const skinStored = await pool.query('SELECT report FROM lyzana_reports WHERE id=$1', [skinSaved.report.id]);
    assert.deepEqual(skinStored.rows[0].report, skinDocument);

    async function trash(type: string, id: string) {
      const response = await request(`/v1/admin/trash/${type}/${id}`, 'POST', undefined, owner.token);
      assert.equal(response.status, 201);
      return (await response.json()).item;
    }
    const overviewCounts = async () => (await (await request('/v1/admin/overview', 'GET', undefined, owner.token)).json()).counts;
    const ownHistory = async () => (await request('/v1/analyses', 'GET', undefined, account.token)).json();
    const ownAdminList = async (resource: string) => (await request(`/v1/admin/${resource}?q=${encodeURIComponent(account.account.phone)}`, 'GET', undefined, owner.token)).json();

    // Independent photo deletion is honored by every nested view and its parent's count.
    const beforePhoto = await overviewCounts();
    const photoTrash = await trash('photo', uploaded.id);
    assert.equal((await request(photoPath, 'GET', undefined, account.token)).status, 404);
    assert.equal((await request(adminPhotoPath, 'GET', undefined, owner.token)).status, 404);
    assert.equal((await ownAdminList('photos')).total, 2);
    assert.equal((await ownAdminList('analyses')).items[0].photoCount, 2);
    assert.equal((await ownHistory()).reports[0].photos.length, 2);
    assert.equal((await overviewCounts()).photos, beforePhoto.photos - 1);

    // Moving a parent hides its descendants without modifying their independent trash markers.
    const beforeParent = await overviewCounts();
    const analysisTrash = await trash('analysis', analysis.id);
    assert.equal((await request(`/v1/admin/analyses/${analysis.id}`, 'GET', undefined, owner.token)).status, 404);
    assert.equal((await request(`/v1/admin/reports/${saved.report.id}`, 'GET', undefined, owner.token)).status, 404);
    assert.equal((await ownAdminList('analyses')).total, 0);
    assert.equal((await ownAdminList('reports')).total, 0);
    assert.equal((await ownAdminList('photos')).total, 0);
    const afterParent = await overviewCounts();
    assert.equal(afterParent.analyses, beforeParent.analyses - 1);
    assert.equal(afterParent.reports, beforeParent.reports - 1);
    assert.equal(afterParent.photos, beforeParent.photos - 2);
    const hiddenUserDetail = await (await request(`/v1/admin/users/${account.account.id}`, 'GET', undefined, owner.token)).json();
    assert.equal(hiddenUserDetail.user.analysisCount, 0);
    assert.equal(hiddenUserDetail.user.reportCount, 0);
    assert.equal(hiddenUserDetail.analyses.length, 0);
    assert.deepEqual(await ownHistory(), { reports: [], freeAnalysisUsed: true });
    assert.equal((await request('/v1/analyses', 'POST', { kind: 'skin', clientId: randomUUID() }, account.token)).status, 402);
    assert.equal((await request(`/v1/admin/trash/${photoTrash.id}/restore`, 'POST', undefined, owner.token)).status, 409);
    assert.equal((await request(`/v1/admin/trash/${analysisTrash.id}/restore`, 'POST', undefined, owner.token)).status, 204);
    assert.equal((await ownHistory()).reports[0].photos.length, 2);
    assert.ok((await pool.query('SELECT deleted_at FROM lyzana_analysis_photos WHERE id=$1', [uploaded.id])).rows[0].deleted_at);
    assert.equal((await request(`/v1/admin/trash/${photoTrash.id}/restore`, 'POST', undefined, owner.token)).status, 204);
    assert.equal((await request(photoPath, 'GET', undefined, account.token)).status, 200);

    // Report and analysis removal never refunds the consumed free entitlement.
    const reportTrash = await trash('report', saved.report.id);
    assert.equal((await ownAdminList('reports')).total, 0);
    assert.equal((await (await request(`/v1/admin/analyses/${analysis.id}`, 'GET', undefined, owner.token)).json()).report, null);
    assert.deepEqual(await ownHistory(), { reports: [], freeAnalysisUsed: true });
    assert.equal((await request(photoPath, 'GET', undefined, account.token)).status, 200, 'A report and a photo are siblings owned by the analysis');
    assert.equal((await request(`/v1/admin/trash/${reportTrash.id}/purge`, 'POST', { confirm: true }, owner.token)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_reports WHERE id=$1', [saved.report.id])).rowCount, 0);
    assert.equal((await request('/v1/analyses', 'POST', { kind: 'skin', clientId: randomUUID() }, account.token)).status, 402);
    const finalAnalysisTrash = await trash('analysis', analysis.id);
    assert.equal((await request(`/v1/admin/trash/${finalAnalysisTrash.id}/purge`, 'POST', { confirm: true }, owner.token)).status, 204);
    assert.equal((await pool.query('SELECT id FROM lyzana_analyses WHERE id=$1', [analysis.id])).rowCount, 0);
    assert.equal((await pool.query('SELECT free_analysis_used FROM lyzana_users WHERE id=$1', [account.account.id])).rows[0].free_analysis_used, true);
    assert.deepEqual(await ownHistory(), { reports: [], freeAnalysisUsed: true });
    assert.equal((await request('/v1/analyses', 'POST', { kind: 'hair', clientId: randomUUID() }, account.token)).status, 402);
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
