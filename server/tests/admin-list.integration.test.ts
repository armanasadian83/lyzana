import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import test from 'node:test';
import { bootstrapOwner } from '../src/admin.js';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

test('admin lists search literally and apply filters/global sorting before pagination', { skip: !databaseUrl, timeout: 30_000 }, async () => {
  const schema = `lyzana_list_test_${randomUUID().replaceAll('-', '')}`;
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
    await migrate(pool);
    const owner = (await bootstrapOwner(pool, 'test', '+989120000000', 'مدير كيان')).id;
    const token = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO lyzana_sessions(token_hash,user_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')", [createHash('sha256').update(token).digest(), owner]);
    server = createApp(pool, config).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const url = `http://127.0.0.1:${address.port}`;
    const response = (path: string, query: Record<string, string> = {}) => fetch(url + '/v1/admin/' + path + '?' + new URLSearchParams(query), { headers: { Authorization: `Bearer ${token}` } });
    async function list(path: string, query: Record<string, string> = {}) {
      const result = await response(path, query);
      assert.equal(result.status, 200);
      return result.json();
    }
    const dates = ['2026-01-01T10:00:00.000Z', '2026-01-02T10:00:00.000Z', '2026-01-03T10:00:00.000Z'];
    const names = ['گروه A ۱۲۳ %_\\', 'گروه B', 'گروه C'];
    const users = [randomUUID(), randomUUID(), randomUUID()];
    for (let index = 0; index < users.length; index += 1) {
      await pool.query('INSERT INTO lyzana_users(id,auth_mode,phone,display_name,created_at) VALUES($1,$2,$3,$4,$5)', [users[index], 'test', '+98912123456' + (index + 1), names[index], dates[index]]);
    }
    const analysisIds: string[] = [], reportIds: string[] = [];
    for (const [index, userIndex] of [0, 1, 1].entries()) {
      const id = randomUUID(), reportId = randomUUID();
      await pool.query('INSERT INTO lyzana_analyses(id,user_id,client_id,kind,status,created_at) VALUES($1,$2,$3,$4,$5,$6)', [id, users[userIndex], randomUUID(), index === 0 ? 'skin' : 'hair', index === 2 ? 'uploading' : 'completed', dates[index]]);
      if (index < 2) await pool.query('INSERT INTO lyzana_reports(id,analysis_id,report,created_at) VALUES($1,$2,$3,$4)', [reportId, id, JSON.stringify({ summary: index ? 'رطوبت قابل بررسی' : 'خلاصه ۱۰۰٪ نمونه', observations: [] }), dates[index]]);
      analysisIds.push(id); reportIds.push(reportId);
    }
    const photoIds = [randomUUID(), randomUUID(), randomUUID()];
    for (const [index, area] of ['hairline', 'part', 'crown'].entries()) {
      await pool.query("INSERT INTO lyzana_analysis_photos(id,analysis_id,area_id,file_key,content_type,byte_size,created_at) VALUES($1,$2,$3,$4,'image/png',$5,$6)", [photoIds[index], analysisIds[1], area, randomUUID() + '.png', (index + 1) * 100, dates[index]]);
    }
    const matched = await list('users', { q: '۰۹۱۲۱۲۳۴۵۶۱' });
    assert.equal(matched.total, 1); assert.equal(matched.items[0].id, users[0]);
    assert.equal((await list('users', { q: '٠٠٩٨٩١٢١٢٣٤٥٦١' })).items[0].id, users[0]);
    assert.equal((await list('users', { q: 'گروه A 123' })).items[0].id, users[0]);
    assert.equal((await list('users', { q: '%_\\' })).total, 1);
    assert.equal((await list('users', { q: '%' })).total, 1);
    assert.equal((await list('users', { q: 'مدیر کیان' })).items[0].id, owner);
    const sortedUsers = [];
    for (let page = 1; page <= 3; page += 1) sortedUsers.push((await list('users', { q: 'گروه', sort: 'name', dir: 'asc', pageSize: '1', page: String(page) })).items[0].id);
    assert.deepEqual(sortedUsers, users);
    assert.equal((await list('users', { q: 'گروه', sort: 'analyses', dir: 'desc', pageSize: '1' })).items[0].id, users[1]);
    assert.equal((await list('users', { q: 'گروه', sort: 'reports', dir: 'asc', pageSize: '1' })).items[0].id, users[2]);
    const window = await list('users', { q: 'گروه', from: dates[1], to: dates[2] });
    assert.equal(window.total, 1); assert.equal(window.items[0].id, users[1]);
    const offsetWindow = await list('users', { q: 'گروه', from: '2026-01-02T13:30:00+03:30', to: dates[2] });
    assert.equal(offsetWindow.total, 1);
    assert.equal((await list('analyses', { type: 'hair', status: 'uploading' })).items[0].id, analysisIds[2]);
    assert.equal((await list('analyses', { sort: 'date', dir: 'asc', pageSize: '1', page: '2' })).items[0].id, analysisIds[1]);
    assert.equal((await list('analyses', { q: 'تکمیل شده' })).total, 2);
    assert.equal((await list('reports', { q: 'رطوبت' })).items[0].id, reportIds[1]);
    assert.equal((await list('reports', { q: '100٪' })).items[0].id, reportIds[0]);
    assert.equal((await list('photos', { q: 'خط رویش' })).items[0].id, photoIds[0]);
    assert.equal((await list('photos', { area: 'part' })).total, 1);
    assert.equal((await list('photos', { sort: 'size', dir: 'desc', pageSize: '1' })).items[0].id, photoIds[2]);
    assert.equal((await list('photos', { sort: 'size', dir: 'desc', pageSize: '1', page: '2' })).items[0].id, photoIds[1]);

    const eventId = randomUUID();
    await pool.query("INSERT INTO lyzana_admin_audit(id,auth_mode,actor_user_id,action,target_id,metadata,created_at) VALUES($1,'test',$2,'settings.updated','test','{}',$3)", [eventId, owner, dates[1]]);
    const audit = await list('audit', { action: 'settings.updated', q: 'تنظیمات', from: dates[1], to: dates[2] });
    assert.equal(audit.total, 1); assert.equal(audit.items[0].id, eventId);
    assert.equal((await list('audit', { q: 'مدیر کیان' })).total, 1);
    const trashId = randomUUID();
    await pool.query('UPDATE lyzana_users SET deleted_at=$2 WHERE id=$1', [users[2], dates[2]]);
    await pool.query("INSERT INTO lyzana_trash(id,auth_mode,entity_type,entity_id,deleted_by,label,deleted_at) VALUES($1,'test','user',$2,$3,$4,$5)", [trashId, users[2], owner, 'گروه C · +989121234563', dates[2]]);
    const trash = await list('trash', { q: '۰۹۱۲۱۲۳۴۵۶۳', type: 'user', sort: 'actor', dir: 'asc', from: dates[2] });
    assert.equal(trash.total, 1); assert.equal(trash.items[0].id, trashId);
    assert.equal((await list('users', { q: 'گروه' })).total, 2);
    assert.equal((await list('trash', { q: 'کاربر' })).total, 1);
    assert.ok((await list('settings')).settings.updatedAt);
    assert.equal((await list('admins', { q: 'no-match', pageSize: '1' })).items.length, 1);

    for (const path of ['users', 'analyses', 'reports', 'photos', 'audit', 'trash']) {
      for (const query of [
        { sort: 'date;DROP TABLE lyzana_users' }, { dir: 'sideways' }, { from: 'yesterday' },
        { from: '2026-02-31T00:00:00Z' }, { from: dates[2], to: dates[1] }, { from: dates[1], to: dates[1] },
        { to: '2026-01-01' }, { page: '0' }, { pageSize: '101' },
      ]) assert.equal((await response(path, query)).status, 400, path + ' ' + JSON.stringify(query));
    }
    assert.equal((await response('photos', { area: 'invalid' })).status, 400);
    assert.equal((await response('audit', { action: 'invalid' })).status, 400);
    const repeated = await fetch(url + '/v1/admin/users?q=first&q=second', { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(repeated.status, 400);
    // Missing sort parameters retain newest-first defaults and a stable identifier tie-break.
    const tied = await pool.query('SELECT id FROM lyzana_analysis_photos ORDER BY id DESC');
    await pool.query('UPDATE lyzana_analysis_photos SET created_at=$1', [dates[0]]);
    assert.deepEqual((await list('photos')).items.map((item: { id: string }) => item.id), tied.rows.map((row) => row.id));
  } finally {
    if (server) await new Promise<void>((done) => server!.close(() => done()));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
