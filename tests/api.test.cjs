const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '../src/api.ts');
const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const phone = '+989123456789';
const account = { id: 'api-account', phone, displayName: null };
const expiresAt = '2099-12-30T00:00:00.000Z';

function loadData() {
  const data = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/data.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports: data });
  return data;
}

function loadApi({ development = true, platform = 'web', url, nextWeb, fetch } = {}) {
  const exports = {};
  const data = loadData();
  vm.runInNewContext(source, {
    exports, URL, AbortController, setTimeout, clearTimeout, fetch, __DEV__: development,
    process: { env: { EXPO_PUBLIC_API_URL: url, NEXT_PUBLIC_LYZANA_WEB: nextWeb ? '1' : undefined } },
    require(moduleName) {
      if (moduleName === './data') return data;
      assert.equal(moduleName, 'react-native');
      return { Platform: { OS: platform } };
    },
  }, { filename: sourcePath });
  return exports;
}

test('resolves development hosts and production endpoints without URL credentials', () => {
  assert.equal(loadApi().apiUrl, 'http://localhost:4000');
  assert.equal(loadApi({ platform: 'android' }).apiUrl, 'http://10.0.2.2:4000');
  assert.equal(loadApi({ development: false }).apiUrl, null);
  assert.equal(loadApi({ development: false, url: 'http://api.example.test' }).apiUrl, null);
  assert.equal(loadApi({ development: false, url: 'https://api.example.test/prefix/' }).apiUrl, 'https://api.example.test/prefix');
  for (const url of ['garbage', 'https://user:pass@api.example.test/', 'https://api.example.test/?a=b', 'https://api.example.test/#x']) {
    assert.equal(loadApi({ url }).apiUrl, null, url);
  }
});

test('Next web keeps authenticated requests same-origin in production and native keeps its configured API', async () => {
  const { apiUrl, authApi } = loadApi({
    development: false,
    nextWeb: true,
    url: 'https://unused.example.test',
    fetch: async (target, options) => {
      assert.equal(target, '/api/v1/me');
      assert.equal(options.headers.Authorization, 'Bearer existing-token');
      return Response.json({ account });
    },
  });
  assert.equal(apiUrl, '/api');
  assert.equal((await authApi.me('existing-token')).id, account.id);
  assert.equal(loadApi({ development: false, nextWeb: true, platform: 'ios', url: 'https://api.example.test' }).apiUrl, 'https://api.example.test');
});

test('sends OTP and bearer requests to the documented backend paths', async () => {
  const calls = [];
  const { authApi } = loadApi({
    fetch: async (url, init) => {
      calls.push({ path: new URL(url).pathname, init });
      const pathname = calls.at(-1).path;
      if (pathname === '/health') return Response.json({ status: 'ok', testMode: true });
      if (pathname === '/v1/auth/otp/request') return Response.json({ resendAt: expiresAt, expiresAt, testMode: true });
      if (pathname === '/v1/auth/otp/verify') return Response.json({ token: 'opaque-token', expiresAt, account });
      if (pathname === '/v1/me') return Response.json({ account });
      if (pathname === '/v1/auth/logout') return new Response(null, { status: 204 });
      assert.fail('Unexpected endpoint ' + pathname);
    },
  });
  assert.equal((await authApi.health()).testMode, true);
  assert.equal((await authApi.requestOtp(phone)).resendAt, expiresAt);
  assert.equal((await authApi.verifyOtp(phone, '123456')).token, 'opaque-token');
  assert.equal((await authApi.me('opaque-token')).phone, phone);
  assert.equal((await authApi.setDisplayName('opaque-token', 'نام')).id, account.id);
  await authApi.logout('opaque-token');

  assert.deepEqual(calls.map(({ path, init }) => [path, init.method]), [
    ['/health', 'GET'],
    ['/v1/auth/otp/request', 'POST'],
    ['/v1/auth/otp/verify', 'POST'],
    ['/v1/me', 'GET'],
    ['/v1/me', 'PATCH'],
    ['/v1/auth/logout', 'POST'],
  ]);
  assert.deepEqual(JSON.parse(calls[1].init.body), { phone });
  assert.deepEqual(JSON.parse(calls[2].init.body), { phone, code: '123456' });
  assert.deepEqual(JSON.parse(calls[4].init.body), { displayName: 'نام' });
  for (const { init } of calls.slice(3)) assert.equal(init.headers.Authorization, 'Bearer opaque-token');
  for (const { init } of calls.slice(0, 3)) assert.equal(init.headers.Authorization, undefined);
});

test('preserves localized API failures and distinguishes invalid responses and transport failures', async () => {
  const localized = 'نشست ورود منقضی شده است.';
  const denied = loadApi({
    fetch: async () => Response.json({ error: { code: 'session_expired', message: localized } }, { status: 401 }),
  });
  await assert.rejects(denied.authApi.me('opaque-token'), (error) =>
    error instanceof denied.ApiError && error.status === 401 && error.code === 'session_expired' && error.message === localized);

  const malformed = loadApi({
    fetch: async () => Response.json({ token: 'opaque-token', expiresAt: 'invalid', account }),
  });
  await assert.rejects(malformed.authApi.verifyOtp(phone, '123456'), { code: 'invalid_response' });

  const offline = loadApi({ fetch: async () => { throw new TypeError('network failure'); } });
  await assert.rejects(offline.authApi.health(), { code: 'connection_failed', status: 0 });
});

test('version-two issue measurements survive completion and history transport without changing legacy reports', async () => {
  const current = JSON.parse(JSON.stringify(loadData().createMockReport('skin')));
  current.id = 'server-report';
  current.photos = [];
  const legacy = JSON.parse(JSON.stringify(current));
  legacy.id = 'legacy-report';
  delete legacy.schemaVersion;
  delete legacy.issues;
  legacy.observations.forEach((item) => { delete item.issueScores; });
  let submitted;
  const { analysesApi } = loadApi({ fetch: async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer existing-token');
    if (new URL(url).pathname.endsWith('/complete')) {
      submitted = JSON.parse(init.body).report;
      return Response.json({ report: { ...current, ...submitted } });
    }
    return Response.json({ reports: [current, legacy], freeAnalysisUsed: true });
  } });
  const completed = await analysesApi.complete('existing-token', 'analysis-id', current, {});
  assert.equal(submitted.schemaVersion, 2);
  assert.deepEqual(submitted.issues, current.issues);
  assert.deepEqual(submitted.observations[0].issueScores, current.observations[0].issueScores);
  assert.equal(completed.schemaVersion, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(completed.issues)), current.issues);
  const history = await analysesApi.list('existing-token');
  assert.equal(history.reports[0].schemaVersion, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(history.reports[0].issues)), current.issues);
  assert.equal(history.reports[1].schemaVersion, undefined);
  assert.equal(history.reports[1].issues, undefined);
  assert.equal(history.reports[1].observations[0].issueScores, undefined);
});

test('malformed report metric responses fail validation instead of fabricating chart values', async () => {
  for (const change of [
    (report) => { report.issues[1] = report.issues[0]; },
    (report) => { report.issues[0].id = 'flaking'; },
    (report) => { report.observations[0].issueScores.acne = 110; },
    (report) => { delete report.observations[0].issueScores.dehydration; },
  ]) {
    const report = JSON.parse(JSON.stringify(loadData().createMockReport('skin')));
    report.photos = [];
    change(report);
    const { analysesApi } = loadApi({ fetch: async () => Response.json({ reports: [report], freeAnalysisUsed: true }) });
    await assert.rejects(analysesApi.list('existing-token'), { code: 'invalid_response' });
  }
});

test('native verification and device update send only the metadata allowlist, and web never sends it', async () => {
  const device = {
    platform: 'ios', appVersion: '0.1.0', appBuild: '3', brand: 'Apple', modelName: 'iPhone 15',
    modelNumber: 'iPhone15,4',
  };
  const extra = { ...device, serial: 'private', ip: 'private', deviceName: 'private', imei: 'private' };
  const calls = [];
  const fetch = async (url, init) => {
    const target = new URL(url).pathname;
    calls.push({ target, init, body: JSON.parse(init.body) });
    return target.endsWith('verify')
      ? Response.json({ token: 'opaque-token', expiresAt, account })
      : new Response(null, { status: 204 });
  };

  const native = loadApi({ platform: 'ios', fetch }).authApi;
  await native.verifyOtp(phone, '123456', extra);
  await native.updateDevice('opaque-token', extra);
  assert.deepEqual(calls.map(({ target, body }) => [target, body]), [
    ['/v1/auth/otp/verify', { phone, code: '123456', device }],
    ['/v1/me/device', device],
  ]);
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.headers.Authorization, 'Bearer opaque-token');

  calls.length = 0;
  const web = loadApi({ platform: 'web', fetch }).authApi;
  await web.verifyOtp(phone, '123456', extra);
  await web.updateDevice('opaque-token', extra);
  assert.deepEqual(calls.map(({ target, body }) => [target, body]), [
    ['/v1/auth/otp/verify', { phone, code: '123456' }],
  ]);
});
