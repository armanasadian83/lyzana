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
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
const photoSource = (report) => ({ ...report, photos: [{ areaId: 'hairline' }] });

function renderReports(analysesApi, initialAccount = { id: 'A' }) {
  let hookIndex = 0;
  let account = initialAccount;
  const hooks = [];
  const pendingEffects = [];
  const cleanups = new Map();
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
        if (!equal(hooks[index], deps)) {
          hooks[index] = deps;
          pendingEffects.push(() => {
            cleanups.get(index)?.();
            cleanups.set(index, effect());
          });
        }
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
  vm.runInNewContext(source, { exports, AbortController, require: (id) => modules[id] }, { filename: sourcePath });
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
  let signalA;
  const provider = renderReports({
    list: (token) => token === 'A-token' ? a.promise : b.promise,
    hydratePhotos: (_token, _source, signal) => { signalA = signal; return photosA.promise; },
  });
  assert.equal(provider.read().ready, false);
  const reportA = { id: 'report-A', summary: 'A' };
  a.resolve({ reports: [reportA], freeAnalysisUsed: true, photoSources: [photoSource(reportA)] });
  await setImmediate();
  assert.equal(provider.read().reports[0].id, reportA.id);
  provider.account(null);
  assert.equal(provider.read().reports.length, 0);
  assert.equal(provider.read().freeAnalysisUsed, false);
  assert.equal(signalA.aborted, true);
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
  const report = { id: 'existing-report' };
  history.resolve({ reports: [report], freeAnalysisUsed: true, photoSources: [photoSource(report)] });
  await setImmediate();
  assert.equal(provider.read().ready, true);
  assert.equal(provider.read().freeAnalysisUsed, true);
  assert.equal(provider.read().reports[0].id, 'existing-report');
});

test('history loads at most one report’s photos at once, skips empty reports and continues after errors', async () => {
  const reports = Array.from({ length: 100 }, (_, index) => ({ id: `report-${index}` }));
  const sources = reports.map((report, index) => index === 1 ? { ...report, photos: [] } : photoSource(report));
  const available = sources.filter(({ photos }) => photos.length);
  const requests = [];
  const provider = renderReports({
    list: async () => ({ reports, freeAnalysisUsed: true, photoSources: sources }),
    hydratePhotos: (_token, source) => {
      const request = deferred();
      requests.push({ ...request, id: source.id });
      return request.promise;
    },
  });
  provider.read();
  for (const [index, report] of available.entries()) {
    await setImmediate();
    assert.equal(requests.length, index + 1);
    const request = requests[index];
    assert.equal(request.id, report.id);
    if (index === 0) request.reject(new Error('One report’s photos are unavailable'));
    else request.resolve({ id: report.id, photos: { hairline: `${report.id}-photo` } });
  }
  await setImmediate();
  const state = provider.read();
  assert.equal(state.ready, true);
  assert.equal(state.freeAnalysisUsed, true);
  assert.equal(state.reports.length, 100);
  assert.equal(state.reports[0].photos, undefined);
  assert.equal(state.reports[1].photos, undefined);
  assert.equal(state.reports.at(-1).photos.hairline, 'report-99-photo');
});

test('a same-account refresh cancels the previous photo queue and clearing previews aborts the replacement', async () => {
  const report = { id: 'shared-report' };
  const queued = { id: 'later-report' };
  const requests = [];
  const provider = renderReports({
    list: async () => ({ reports: [report, queued], freeAnalysisUsed: true, photoSources: [photoSource(report), photoSource(queued)] }),
    hydratePhotos: (_token, source, signal) => {
      const request = deferred();
      requests.push({ ...request, signal, id: source.id });
      return request.promise;
    },
  });
  provider.read();
  await setImmediate();
  await provider.read().refreshReports();
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests[1].signal.aborted, false);
  provider.read().clearSavedReports();
  assert.equal(requests[1].signal.aborted, true);
  for (const request of requests) request.resolve({ ...report, photos: { hairline: 'discarded' } });
  await setImmediate();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].id, report.id);
  assert.equal(provider.read().reports[0].photos, undefined);
  assert.equal(provider.read().freeAnalysisUsed, true);
});

test('one report uses at most four authenticated photo requests and aborts both fetches and preview decoding', async () => {
  const apiPath = path.join(__dirname, '../src/api.ts');
  const api = ts.transpileModule(fs.readFileSync(apiPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const requests = [];
  let reading = 0;
  let canceledReads = 0;
  vm.runInNewContext(api, {
    exports, URL, AbortController, setTimeout, clearTimeout, __DEV__: true, process: { env: {} },
    require: (id) => id === './data' ? { formatDate: String } : { Platform: { OS: 'web' } },
    FileReader: class {
      readAsDataURL() { reading++; }
      abort() { canceledReads++; this.onabort(); }
    },
    fetch: (_url, init) => {
      requests.push(init);
      if (requests.length === 1) return Promise.resolve({ ok: true, blob: async () => ({}) });
      return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('Canceled')), { once: true }));
    },
  }, { filename: apiPath });
  const history = new AbortController();
  const report = { id: 'report', createdAt: 1, photos: Array.from({ length: 7 }, (_, index) => ({
    areaId: `area-${index}`, contentUrl: `/v1/analyses/a/photos/${index}/content`,
  })) };
  const hydrated = exports.analysesApi.hydratePhotos('private-fixture-token', report, history.signal);
  await setImmediate();
  assert.equal(requests.length, 4);
  assert.equal(reading, 1);
  assert.ok(requests.every(({ headers }) => headers.Authorization === 'Bearer private-fixture-token'));
  history.abort();
  assert.equal(Object.keys((await hydrated).photos).length, 0);
  assert.equal(canceledReads, 1);
  assert.ok(requests.every(({ signal }) => signal.aborted));
  assert.equal(requests.length, 4);
});
