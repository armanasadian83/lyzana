const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.join(__dirname, '../admin/src/components/ui.tsx');
const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const changedEvent = 'fixture-admin-data-changed';

class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
function sameDeps(previous, next) {
  return previous && previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));
}
function createHook() {
  const slots = [];
  const effects = new Map();
  const pending = new Map();
  const requests = [];
  const events = new EventTarget();
  let slot = 0;
  let token = 'first-session';
  let currentPath = '/v1/admin/users?page=1';
  let refresh = 0;
  let invalidations = 0;
  let writes = 0;
  const invalidate = () => { invalidations++; };
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: {
      useState(initial) {
        const index = slot++;
        if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], (next) => {
          writes++;
          slots[index] = typeof next === 'function' ? next(slots[index]) : next;
        }];
      },
      useCallback(callback, deps) {
        const index = slot++;
        if (!sameDeps(slots[index]?.deps, deps)) slots[index] = { callback, deps };
        return slots[index].callback;
      },
      useEffect(callback, deps) {
        const index = slot++;
        if (!sameDeps(effects.get(index)?.deps, deps)) pending.set(index, { callback, deps });
        else pending.delete(index);
      },
      useRef(initial) { return slots[slot++] ??= { current: initial }; },
    },
    'react-dom': { createPortal: (element) => element },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'lucide-react': new Proxy({}, { get: (_target, key) => key }),
    '../api': {
      ApiError, adminDataChangedEvent: changedEvent,
      request(url, options) {
        // Deliberately ignore abort in this transport so late response guards are exercised.
        let resolve, reject;
        const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
        requests.push({ path: url, ...options, resolve, reject });
        return promise;
      },
    },
    '../auth': { useAuth: () => ({ token, invalidate }) },
    '../format': { number: String, statusLabel: {} },
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports, AbortController, Error, window: events,
    require(name) { assert.ok(name in modules, `Unexpected hook dependency ${name}`); return modules[name]; },
  }, { filename });

  function read({ commit = true } = {}) {
    slot = 0;
    const result = exports.useApi(currentPath, refresh);
    if (commit && pending.size) {
      const updates = [...pending];
      pending.clear();
      for (const [index, next] of updates) {
        effects.get(index)?.cleanup?.();
        effects.set(index, { deps: next.deps, cleanup: next.callback() });
      }
      return read({ commit: false });
    }
    return result;
  }
  return {
    read, requests,
    setPath(value) { currentPath = value; },
    setToken(value) { token = value; },
    refresh() { refresh++; },
    notify() { events.dispatchEvent(new Event(changedEvent)); },
    get invalidations() { return invalidations; },
    get writes() { return writes; },
    unmount() { for (const effect of effects.values()) effect.cleanup?.(); effects.clear(); },
  };
}

test('same-session/path refresh keeps the existing view mounted while the fresh request runs', async () => {
  for (const trigger of ['reload', 'event', 'prop']) {
    const view = createHook();
    assert.equal(view.read().loading, true);
    const first = { items: [{ id: 'existing-record' }] };
    view.requests[0].resolve(first);
    await setImmediate();
    const ready = view.read();
    assert.equal(ready.data, first);
    assert.equal(ready.loading, false);
    assert.equal(ready.refreshing, false);

    if (trigger === 'reload') ready.reload();
    else if (trigger === 'event') view.notify();
    else view.refresh();
    const refreshing = view.read();
    assert.equal(view.requests.length, 2);
    assert.equal(refreshing.data, first, trigger);
    assert.equal(refreshing.loading, false, 'A chart/form/photo view must not unmount during a refresh');
    assert.equal(refreshing.refreshing, true);
    assert.equal(refreshing.error, '');
    const updated = { items: [{ id: 'new-record' }] };
    view.requests[1].resolve(updated);
    await setImmediate();
    assert.equal(view.read().data, updated);
    assert.equal(view.read().refreshing, false);
    view.unmount();
  }
});

test('a different path hides the previous snapshot before effects and ignores late responses', async () => {
  const view = createHook();
  view.read(); view.requests[0].resolve({ privateUser: 'first-user' });
  await setImmediate();
  view.read().reload(); view.read();
  const oldRefresh = view.requests[1];
  view.setPath('/v1/admin/users/second-user/profile');
  const beforeEffects = view.read({ commit: false });
  assert.equal(beforeEffects.data, null);
  assert.equal(beforeEffects.loading, true);
  assert.equal(beforeEffects.error, '');
  view.read();
  assert.equal(oldRefresh.signal.aborted, true);
  const second = { privateUser: 'second-user' };
  view.requests[2].resolve(second);
  await setImmediate();
  oldRefresh.resolve({ privateUser: 'stale-first-user' });
  await setImmediate();
  assert.equal(view.read().data, second);
  view.unmount();
});

test('changing bearer session hides data synchronously and stale auth errors cannot invalidate the new session', async () => {
  const view = createHook();
  view.read(); view.requests[0].resolve({ ownerOnly: true });
  await setImmediate();
  view.read().reload(); view.read();
  const oldRefresh = view.requests[1];
  view.setToken('second-session');
  assert.equal(view.read({ commit: false }).data, null);
  assert.equal(view.read({ commit: false }).loading, true);
  view.read();
  assert.equal(oldRefresh.signal.aborted, true);
  assert.equal(view.requests[2].token, 'second-session');
  const ownData = { ownerOnly: false };
  view.requests[2].resolve(ownData);
  await setImmediate();
  oldRefresh.reject(new ApiError('Expired previous session', 401));
  await setImmediate();
  assert.equal(view.invalidations, 0);
  assert.equal(view.read().data, ownData);
  view.unmount();
});

test('a mutation notification during a refresh starts a newer request instead of accepting an obsolete result', async () => {
  const view = createHook();
  view.read(); const first = { count: 2 }; view.requests[0].resolve(first);
  await setImmediate();
  view.read().reload(); view.read();
  view.notify(); const next = view.read();
  assert.equal(view.requests.length, 3);
  assert.equal(view.requests[1].signal.aborted, true);
  assert.equal(next.data, first);
  view.requests[1].resolve({ count: 2 });
  await setImmediate();
  assert.equal(view.read().refreshing, true);
  view.requests[2].resolve({ count: 1 });
  await setImmediate();
  assert.equal(view.read().data.count, 1);
  assert.equal(view.read().refreshing, false);
  view.unmount();
});

test('transient errors remain visible, retries keep the scoped snapshot, and current auth rejection clears it', async () => {
  for (const status of [401, 403]) {
    const view = createHook();
    view.read(); const first = { items: ['private'] }; view.requests[0].resolve(first);
    await setImmediate();
    view.read().reload(); view.read();
    view.requests[1].reject(new ApiError('Temporary failure', 503));
    await setImmediate();
    const failed = view.read();
    assert.equal(failed.data, first);
    assert.equal(failed.error, 'Temporary failure');
    assert.equal(failed.loading, false);
    assert.equal(failed.refreshing, false);
    failed.reload(); const retry = view.read();
    assert.equal(retry.error, '');
    assert.equal(retry.data, first);
    assert.equal(retry.refreshing, true);
    view.requests[2].reject(new ApiError('Session denied', status));
    await setImmediate();
    assert.equal(view.invalidations, 1);
    assert.equal(view.read().data, null);
    assert.equal(view.read().refreshing, false);
    view.unmount();
  }
});

test('unmount aborts the request, removes notifications, and suppresses late state writes', async () => {
  const view = createHook();
  view.read(); view.unmount();
  assert.equal(view.requests[0].signal.aborted, true);
  const writes = view.writes;
  view.notify();
  view.requests[0].resolve({ shouldNeverBePublished: true });
  await setImmediate();
  assert.equal(view.writes, writes);
});
