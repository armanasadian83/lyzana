import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { bootstrapOwner } from '../src/admin.js';
import { readConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrations.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

test('admin roles protect shared data and membership changes take effect immediately', { skip: !databaseUrl, timeout: 30_000 }, async () => {
  const schema = `lyzana_admin_test_${randomUUID().replaceAll('-', '')}`;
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
    server = createApp(pool, config).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const url = `http://127.0.0.1:${address.port}`;
    const request = (path: string, method = 'GET', body?: object, token?: string) => fetch(url + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body && JSON.stringify(body),
    });
    async function login(phone: string) {
      assert.equal((await request('/v1/auth/otp/request', 'POST', { phone })).status, 200);
      const verified = await request('/v1/auth/otp/verify', 'POST', { phone, code: '123456' });
      assert.equal(verified.status, 200);
      return verified.json();
    }
    const regular = await login('+989121111111');
    assert.equal((await request('/v1/admin/me')).status, 401);
    assert.equal((await request('/v1/admin/me', 'GET', undefined, regular.token)).status, 403);
    assert.equal((await pool.query('SELECT * FROM lyzana_admins')).rowCount, 0);

    const ownerPhone = '+989120000000';
    const ownerProvision = await bootstrapOwner(pool, 'test', ownerPhone, 'مدیر لیزانا');
    assert.equal(ownerProvision.created, true);
    assert.equal((await bootstrapOwner(pool, 'test', ownerPhone)).created, false);
    await assert.rejects(bootstrapOwner(pool, 'test', '+989120000001'), /active owner already exists/);
    const owner = await login(ownerPhone);
    const me = await (await request('/v1/admin/me', 'GET', undefined, owner.token)).json();
    assert.equal(me.admin.id, owner.account.id);
    assert.equal(me.admin.role, 'owner');
    assert.equal(me.admin.displayName, 'مدیر لیزانا');
    assert.equal('token' in me.admin, false);

    async function addAdmin(phone: string, role: string) {
      const response = await request('/v1/admin/admins', 'POST', { phone, role }, owner.token);
      assert.equal(response.status, 201);
      return (await response.json()).admin;
    }
    const viewerMembership = await addAdmin('+989122222222', 'viewer');
    const editorMembership = await addAdmin('+989123333333', 'editor');
    const viewer = await login(viewerMembership.phone);
    const editor = await login(editorMembership.phone);
    assert.equal((await request('/v1/admin/admins', 'POST', { phone: viewerMembership.phone, role: 'owner' }, owner.token)).status, 409);
    assert.equal((await request('/v1/admin/admins', 'POST', { phone: '+989124444444', role: 'owner' }, editor.token)).status, 403);
    assert.equal((await request('/v1/admin/settings', 'PATCH', { newAnalysesEnabled: false }, viewer.token)).status, 403);
    assert.equal((await request('/v1/admin/admins', 'PATCH', { active: false }, owner.token)).status, 404);
    const selfDisabled = await request(`/v1/admin/admins/${owner.account.id}`, 'PATCH', { active: false }, owner.token);
    assert.equal(selfDisabled.status, 409);
    assert.equal((await selfDisabled.json()).error.code, 'self_lockout');
    assert.equal((await request(`/v1/admin/admins/${owner.account.id}`, 'PATCH', { role: 'editor' }, owner.token)).status, 409);

    // The mobile app's profile update and new request are visible in the same admin database.
    assert.equal((await request('/v1/me', 'PATCH', { displayName: 'کاربر مشترک' }, regular.token)).status, 200);
    const created = await request('/v1/analyses', 'POST', { kind: 'hair', clientId: randomUUID() }, regular.token);
    assert.equal(created.status, 201);
    const analysis = await created.json();
    const users = await (await request('/v1/admin/users?q=مشترک&pageSize=1', 'GET', undefined, viewer.token)).json();
    assert.equal(users.total, 1);
    assert.equal(users.items[0].id, regular.account.id);
    assert.equal(users.items[0].analysisCount, 1);
    assert.equal(users.items[0].reportCount, 0);
    const user = await (await request(`/v1/admin/users/${regular.account.id}`, 'GET', undefined, viewer.token)).json();
    assert.equal(user.user.displayName, 'کاربر مشترک');
    assert.equal(user.analyses[0].id, analysis.id);
    const listed = await (await request('/v1/admin/analyses', 'GET', undefined, viewer.token)).json();
    assert.equal(listed.total, 1);
    assert.equal(listed.items[0].id, analysis.id);
    const overview = await (await request('/v1/admin/overview', 'GET', undefined, viewer.token)).json();
    assert.equal(overview.counts.users, 4);
    assert.equal(overview.counts.admins, 3);
    assert.equal(overview.counts.analyses, 1);
    assert.equal(overview.counts.pendingAnalyses, 1);
    assert.equal(overview.counts.reports, 0);
    assert.equal(overview.series.length, 14);
    assert.equal(overview.series.at(-1).analyses, 1);

    const settings = await request('/v1/admin/settings', 'PATCH', { appName: 'لیزانا تست', supportPhone: '+989129999999', newAnalysesEnabled: false }, editor.token);
    assert.equal(settings.status, 200);
    assert.equal((await settings.json()).settings.appName, 'لیزانا تست');
    assert.equal((await request('/v1/analyses', 'POST', { kind: 'skin', clientId: randomUUID() }, regular.token)).status, 409);
    assert.equal((await request('/v1/admin/settings', 'PATCH', { newAnalysesEnabled: 'yes' }, owner.token)).status, 400);
    assert.equal((await request('/v1/admin/settings', 'PATCH', { role: 'owner' }, owner.token)).status, 400);
    const persistedSettings = await (await request('/v1/admin/settings', 'GET', undefined, viewer.token)).json();
    assert.equal(persistedSettings.settings.newAnalysesEnabled, false);

    // Mode isolation includes owner memberships, metrics, and app settings.
    const liveOwner = await bootstrapOwner(pool, 'farazsms', '+989128888888');
    assert.ok(liveOwner.id);
    const modeOverview = await (await request('/v1/admin/overview', 'GET', undefined, owner.token)).json();
    assert.equal(modeOverview.counts.users, 4);
    const admins = await (await request('/v1/admin/admins', 'GET', undefined, owner.token)).json();
    assert.equal(admins.items.length, 3);
    assert.equal((await request(`/v1/admin/users/${liveOwner.id}`, 'GET', undefined, owner.token)).status, 404);
    assert.equal((await request(`/v1/admin/admins/${liveOwner.id}`, 'PATCH', { active: false }, owner.token)).status, 404);
    const liveSettings = await pool.query('SELECT new_analyses_enabled FROM lyzana_app_settings WHERE auth_mode = $1', ['farazsms']);
    assert.equal(liveSettings.rows[0].new_analyses_enabled, true);

    assert.equal((await request(`/v1/admin/admins/${viewerMembership.id}`, 'PATCH', { active: false }, owner.token)).status, 200);
    assert.equal((await request('/v1/admin/overview', 'GET', undefined, viewer.token)).status, 403);
    assert.equal((await request('/v1/admin/photos', 'GET', undefined, viewer.token)).status, 403);
    assert.equal((await request('/v1/me', 'GET', undefined, viewer.token)).status, 200);
    assert.equal((await request(`/v1/admin/admins/${editorMembership.id}`, 'PATCH', { role: 'viewer' }, owner.token)).status, 200);
    assert.equal((await request('/v1/admin/settings', 'PATCH', { newAnalysesEnabled: true }, editor.token)).status, 403);
    const audit = await (await request('/v1/admin/audit', 'GET', undefined, owner.token)).json();
    assert.equal(audit.total, 6);
    assert.ok(audit.items.every((item: Record<string, unknown>) => !('token' in item) && !('code' in item)));
    assert.equal((await request('/v1/admin/users?pageSize=1000', 'GET', undefined, owner.token)).status, 400);
    assert.equal((await request('/v1/admin/users?page=0', 'GET', undefined, owner.token)).status, 400);
    assert.equal((await request('/v1/admin/users/not-a-uuid', 'GET', undefined, owner.token)).status, 400);

    // Trash visibility applies to list totals, series, detail routes and provisioning upserts.
    const userMoved = await request(`/v1/admin/trash/user/${regular.account.id}`, 'POST', undefined, owner.token);
    assert.equal(userMoved.status, 201);
    const userTrash = (await userMoved.json()).item;
    const hiddenUsers = await (await request('/v1/admin/users?q=مشترک', 'GET', undefined, owner.token)).json();
    assert.equal(hiddenUsers.total, 0);
    assert.equal((await request(`/v1/admin/users/${regular.account.id}`, 'GET', undefined, owner.token)).status, 404);
    const hiddenOverview = await (await request('/v1/admin/overview', 'GET', undefined, owner.token)).json();
    assert.equal(hiddenOverview.counts.users, 3);
    assert.equal(hiddenOverview.counts.analyses, 0);
    assert.equal(hiddenOverview.series.reduce((sum: number, row: { analyses: number }) => sum + row.analyses, 0), 0);
    assert.ok(hiddenOverview.recentAnalyses.every((row: { id: string }) => row.id !== analysis.id));
    const upsertDeleted = await request('/v1/admin/admins', 'POST', { phone: regular.account.phone, role: 'viewer' }, owner.token);
    assert.equal(upsertDeleted.status, 409);
    assert.equal((await pool.query('SELECT user_id FROM lyzana_admins WHERE user_id=$1', [regular.account.id])).rowCount, 0);
    assert.equal((await request('/v1/auth/otp/request', 'POST', { phone: regular.account.phone })).status, 403);
    assert.equal((await request('/v1/auth/otp/verify', 'POST', { phone: regular.account.phone, code: '123456' })).status, 403);
    assert.equal((await request('/v1/me', 'GET', undefined, regular.token)).status, 401);
    assert.equal((await request(`/v1/admin/trash/${userTrash.id}/restore`, 'POST', undefined, owner.token)).status, 204);
    assert.equal((await request('/v1/me', 'GET', undefined, regular.token)).status, 401, 'Restore must not revive the old session');
    const restoredUser = await login(regular.account.phone);
    assert.equal(restoredUser.account.id, regular.account.id);
    assert.equal(restoredUser.account.displayName, 'کاربر مشترک');

    const memberMoved = await request(`/v1/admin/trash/admin/${editorMembership.id}`, 'POST', undefined, owner.token);
    assert.equal(memberMoved.status, 201);
    const memberTrash = (await memberMoved.json()).item;
    const visibleMembers = await (await request('/v1/admin/admins', 'GET', undefined, owner.token)).json();
    assert.ok(visibleMembers.items.every((member: { id: string }) => member.id !== editorMembership.id));
    assert.equal((await request(`/v1/admin/admins/${editorMembership.id}`, 'PATCH', { role: 'editor' }, owner.token)).status, 404);
    assert.equal((await request('/v1/admin/admins', 'POST', { phone: editorMembership.phone, role: 'editor' }, owner.token)).status, 409);
    assert.equal((await request('/v1/admin/me', 'GET', undefined, editor.token)).status, 403);
    assert.equal((await request('/v1/me', 'GET', undefined, editor.token)).status, 200);
    assert.equal((await request(`/v1/admin/trash/${memberTrash.id}/restore`, 'POST', undefined, owner.token)).status, 204);
    assert.equal((await request('/v1/admin/me', 'GET', undefined, editor.token)).status, 200);

    await request('/v1/auth/logout', 'POST', undefined, owner.token);
    assert.equal((await request('/v1/admin/me', 'GET', undefined, owner.token)).status, 401);
  } finally {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    await pool.end();
    try { if (createdSchema) await provision.query(`DROP SCHEMA ${schema} CASCADE`); }
    finally { await provision.end(); }
  }
});
