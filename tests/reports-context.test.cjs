const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const sourcePath = path.join(__dirname, '../src/reports-context.tsx');
const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
function deferred() { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; }
function renderReports(analysesApi, initialAccount = { id: 'A' }) {
  let hookIndex = 0;
  let account = initialAccount;
  const hooks = [];
  const pendingEffects = [];
  const equal = (a, b) => a && a.length === b.length && a.every((value, i) => value === b[i]);
  function memo(compute, deps) {
    const index = hookIndex++;
    if (!equal(hooks[index]?.deps, deps)) hooks[index] = { deps, value: compute() };
    return hooks[index].value;
  }
  const modules = {
    react: {
      createContext: () => ({ Provider: 'context' }),
      useState(initial) {
        const index = hookIndex++;
        if (!(index in hooks)) hooks[index] = initial;
        return [hooks[index], (value) => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value; }];
      },
      useRef(initial) { return hooks[hookIndex++] ??= { current: initial }; },
      useCallback: (callback, deps) => memo(() => callback, deps),
      useMemo: memo,
      useEffect(effect, deps) {
        const index = hookIndex++;
        if (!equal(hooks[index], deps)) { hooks[index] = deps; pendingEffects.push(effect); }
      },
    },
    'react/jsx-runtime': { jsx(_component, props) { return props; } },
    './api': { analysesApi, ApiError },
    './auth-context': { useAuth: () => ({ ready: true, account, getAccessToken }) },
    './data': { createMockReport: (kind) => ({ id: 'local', kind, summary: 'آزمایشی', observations: [] }) },
    'expo-crypto': { randomUUID: () => 'client-fixture' },
  };
  function getAccessToken() { return account ? account.id + '-token' : null; }
  const exports = {};
  vm.runInNewContext(source, { exports, require: (id) => modules[id] }, { filename: sourcePath });
  function read() {
    hookIndex = 0;
    const value = exports.ReportsProvider({}).value;
    for (const effect of pendingEffects.splice(0)) effect();
    return value;
  }
  return { read, account(value) { account = value; } };
}

test('shared history clears immediately on account changes and late photo responses cannot leak', async () => {
  const a = deferred();
  const b = deferred();
  const photosA = deferred();
  const provider = renderReports({
    list: (token) => token === 'A-token' ? a.promise : b.promise,
    hydratePhotos: () => photosA.promise,
  });
  assert.equal(provider.read().ready, false);
  const reportA = { id: 'report-A', summary: 'A' };
  a.resolve({ reports: [reportA], freeAnalysisUsed: true, photoSources: [{}] });
  await setImmediate();
  assert.equal(provider.read().reports[0].id, reportA.id);
  provider.account(null);
  assert.equal(provider.read().reports.length, 0);
  assert.equal(provider.read().freeAnalysisUsed, false);
  provider.account({ id: 'B' });
  assert.equal(provider.read().reports.length, 0);
  b.resolve({ reports: [{ id: 'report-B' }], freeAnalysisUsed: true, photoSources: [] });
  await setImmediate();
  photosA.resolve({ ...reportA, photos: { hairline: 'private-A' } });
  await setImmediate();
  assert.equal(provider.read().reports.length, 1);
  assert.equal(provider.read().reports[0].id, 'report-B');
});

test('a completed retry uses stored photos and a failed save never grants a local report', async () => {
  let creates = 0;
  let uploads = 0;
  let completions = 0;
  const provider = renderReports({
    list: async () => ({ reports: [], freeAnalysisUsed: false, photoSources: [] }),
    create: async () => ({ id: 'shared-draft', status: creates++ ? 'completed' : 'uploading' }),
    upload: async () => { uploads++; },
    complete: async (_token, _id, _report, uploadedPhotos) => {
      if (!completions++) throw new ApiError(0, 'connection_failed', 'ارتباط قطع شد');
      assert.equal(uploadedPhotos, undefined);
      return { id: 'shared-report', photos: { hairline: 'stored-original' } };
    },
  });
  provider.read();
  await setImmediate();
  await assert.rejects(provider.read().addReport('hair', { hairline: 'original', part: 'part', crown: 'crown' }), { code: 'connection_failed' });
  assert.equal(provider.read().reports.length, 0);
  assert.equal(provider.read().freeAnalysisUsed, false);
  const report = await provider.read().addReport('hair', { hairline: 'unsaved-replacement' });
  assert.equal(uploads, 3);
  assert.equal(report.photos.hairline, 'stored-original');
  assert.equal(provider.read().reports[0].id, 'shared-report');
  assert.equal(provider.read().freeAnalysisUsed, true);
});

test('startup waits for the server allowance and does not wait for private photo hydration', async () => {
  const history = deferred();
  const photos = deferred();
  const provider = renderReports({ list: () => history.promise, hydratePhotos: () => photos.promise });
  assert.equal(provider.read().ready, false);
  await setImmediate();
  assert.equal(provider.read().ready, false);
  history.resolve({ reports: [{ id: 'existing-report' }], freeAnalysisUsed: true, photoSources: [{}] });
  await setImmediate();
  assert.equal(provider.read().ready, true);
  assert.equal(provider.read().freeAnalysisUsed, true);
  assert.equal(provider.read().reports[0].id, 'existing-report');
});
