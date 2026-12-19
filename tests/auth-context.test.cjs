const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '../src/auth-context.tsx');
const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const phone = '+989123456789';
const account = { id: 'auth-user-id', phone, displayName: 'نام سرور' };
const session = { token: 'fixture-server-token', expiresAt: '2099-12-30T00:00:00.000Z' };
const storageKey = 'lyzana.api-session.v1';
const nativeDevice = {
  platform: 'android', appVersion: '0.1.0', appBuild: '5', brand: 'google', modelName: 'Pixel 8', modelNumber: null,
};

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function renderProvider({
  authApi = {}, apiUrl = 'http://localhost:4000', platform = 'web', web = new Map(), native = new Map(),
  writeNative, getDeviceMetadata = () => undefined,
} = {}) {
  let hookIndex = 0;
  let unmounted = false;
  const hooks = [];
  const effects = [];
  const appListeners = new Set();
  const appState = {
    currentState: 'active',
    addEventListener(_type, listener) {
      appListeners.add(listener);
      return { remove() { appListeners.delete(listener); } };
    },
  };
  const changed = (previous, next) => !previous || next.some((part, index) => !Object.is(previous[index], part));

  function memo(compute, dependencies) {
    const index = hookIndex++;
    if (changed(hooks[index]?.dependencies, dependencies)) hooks[index] = { dependencies, value: compute() };
    return hooks[index].value;
  }

  const modules = {
    react: {
      createContext: () => ({ Provider: 'context' }),
      useState(initial) {
        const index = hookIndex++;
        if (!(index in hooks)) hooks[index] = initial;
        return [hooks[index], (value) => { hooks[index] = value; }];
      },
      useRef(initial) { return hooks[hookIndex++] ??= { current: initial }; },
      useCallback: (callback, dependencies) => memo(() => callback, dependencies),
      useMemo: memo,
      useEffect(effect, dependencies) {
        const index = hookIndex++;
        const previous = hooks[index];
        if (!changed(previous?.dependencies, dependencies)) return;
        const state = { dependencies, cleanup: previous?.cleanup };
        hooks[index] = state;
        effects.push(() => {
          state.cleanup?.();
          state.cleanup = effect();
        });
      },
    },
    'react/jsx-runtime': { jsx(_component, props) { return props; } },
    'react-native': { AppState: appState, Platform: { OS: platform } },
    './device-metadata': { getNativeDeviceMetadata: getDeviceMetadata },
    './api': { authApi: { health: async () => ({ testMode: false }), ...authApi }, ApiError, apiUrl },
    './auth-storage': {
      authStorage: {
        async getItem(key) { return native.get(key) ?? null; },
        async setItem(key, value) {
          if (writeNative) await writeNative();
          native.set(key, value);
        },
        async removeItem(key) { native.delete(key); },
      },
    },
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports, require: (id) => modules[id], window: {
      sessionStorage: {
        getItem(key) { return web.get(key) ?? null; },
        setItem(key, value) { web.set(key, value); },
        removeItem(key) { web.delete(key); },
      },
      get localStorage() { assert.fail('API sessions must not use localStorage'); },
    },
  }, { filename: sourcePath });

  function read() {
    hookIndex = 0;
    const value = exports.AuthProvider({}).value;
    if (!unmounted) for (const effect of effects.splice(0)) effect();
    return value;
  }
  const initial = read();
  return {
    initial, read, web, native,
    changeAppState(state) {
      appState.currentState = state;
      for (const listener of appListeners) listener(state);
    },
    unmount() {
      unmounted = true;
      for (const hook of hooks) hook?.cleanup?.();
    },
  };
}

test('server issues the OTP and account is exposed only after opaque native session storage succeeds', async () => {
  let finishWrite;
  const methods = [];
  const provider = renderProvider({
    platform: 'android',
    getDeviceMetadata: () => nativeDevice,
    writeNative: () => new Promise((resolve) => { finishWrite = resolve; }),
    authApi: {
      async health() { return { testMode: false }; },
      async requestOtp(value) {
        methods.push(['request', value]);
        return { testMode: true };
      },
      async verifyOtp(value, code, device) {
        methods.push(['verify', value, code, device]);
        return { ...session, account };
      },
      async updateDevice(...args) { methods.push(['device-update', ...args]); },
    },
  });
  assert.equal(provider.initial.ready, false);
  await setImmediate();
  const auth = provider.read();
  assert.equal(auth.ready, true);
  assert.equal(auth.testMode, false);
  assert.equal(await auth.requestOtp(phone), null);
  assert.equal(provider.read().testMode, true);
  const verification = auth.verifyOtp(phone, '123456');
  await setImmediate();
  assert.equal(provider.read().account, null);
  assert.equal(provider.native.has(storageKey), false);
  finishWrite();
  assert.equal(await verification, null);
  assert.equal(provider.read().account, account);
  assert.deepEqual(JSON.parse(provider.native.get(storageKey)), session);
  assert.equal(provider.web.size, 0);
  provider.changeAppState('background');
  provider.changeAppState('active');
  assert.deepEqual(methods, [['request', phone], ['verify', phone, '123456', nativeDevice]]);
});

test('server rather than a local code decides verification and unsafe sessions are rejected', async () => {
  let revoke;
  const provider = renderProvider({
    platform: 'ios',
    writeNative: async () => { throw new Error('device storage unavailable'); },
    authApi: {
      async verifyOtp(_phone, code) {
        if (code === '111111') throw new ApiError(400, 'کد معتبر نیست.');
        if (code === '222222') return { ...session, expiresAt: '1997-01-01T00:00:00Z', account };
        return { ...session, account };
      },
      async logout(token) { revoke = token; },
    },
  });
  await setImmediate();
  const auth = provider.read();
  assert.equal(await auth.verifyOtp(phone, '111111'), 'کد معتبر نیست.');
  assert.match(await auth.verifyOtp(phone, '222222'), /نشست ورود معتبر نبود/);
  assert.match(await auth.verifyOtp(phone, '123456'), /ذخیرهٔ امن/);
  assert.equal(revoke, session.token);
  assert.equal(provider.read().account, null);
  assert.equal(provider.native.has(storageKey), false);
});

test('restoration clears only expired or unauthorized sessions and preserves the token on transport failure', async () => {
  const serialized = JSON.stringify(session);
  const cases = [
    { status: 0, expected: serialized },
    { status: 401, expected: undefined },
    { status: 503, expected: serialized },
  ];
  for (const { status, expected } of cases) {
    const web = new Map([[storageKey, serialized]]);
    const provider = renderProvider({
      web,
      authApi: { async me(token) {
        assert.equal(token, session.token);
        throw new ApiError(status, 'خطا');
      } },
    });
    await setImmediate();
    assert.equal(provider.read().ready, true);
    assert.equal(provider.read().account, null);
    assert.equal(web.get(storageKey), expected);
  }

  const expired = JSON.stringify({ ...session, expiresAt: '1997-01-01T00:00:00Z' });
  const provider = renderProvider({
    web: new Map([[storageKey, expired]]),
    authApi: { async me() { assert.fail('Expired token used to restore account'); } },
  });
  await setImmediate();
  assert.equal(provider.web.has(storageKey), false);
  assert.equal(provider.read().account, null);
});

test('profile update follows the server and logout revokes before clearing the web session', async () => {
  const web = new Map([[storageKey, JSON.stringify(session)]]);
  const updated = { ...account, displayName: 'نام تازه' };
  let failLogout = true;
  const provider = renderProvider({
    web,
    authApi: {
      async me(token) { assert.equal(token, session.token); return account; },
      async setDisplayName(token, name) {
        assert.equal(token, session.token);
        assert.equal(name, updated.displayName);
        return updated;
      },
      async logout(token) {
        assert.equal(token, session.token);
        assert.ok(web.has(storageKey));
        if (failLogout) throw new ApiError(0, 'ارتباط قطع است.');
      },
    },
  });
  await setImmediate();
  assert.equal(provider.read().account, account);
  assert.equal(await provider.read().setDisplayName('  نام   تازه  '), null);
  assert.equal(provider.read().account, updated);
  assert.equal(await provider.read().signOut(), 'ارتباط قطع است.');
  assert.equal(provider.read().account, updated);
  assert.ok(web.has(storageKey));
  failLogout = false;
  assert.equal(await provider.read().signOut(), null);
  assert.equal(provider.read().account, null);
  assert.equal(web.has(storageKey), false);
});

test('a late restore result cannot set account after provider unmount', async () => {
  let complete;
  const provider = renderProvider({
    web: new Map([[storageKey, JSON.stringify(session)]]),
    authApi: { async me() { return new Promise((resolve) => { complete = resolve; }); } },
  });
  await setImmediate();
  provider.unmount();
  complete(account);
  await setImmediate();
  assert.equal(provider.read().account, null);
  assert.ok(provider.web.has(storageKey));
});

test('disabled configuration never restores or verifies a stale local mock account', async () => {
  const legacyKey = 'lyzana.test-auth.v1';
  const web = new Map([[legacyKey, JSON.stringify({ phone, signedIn: true })]]);
  const provider = renderProvider({ apiUrl: null, web });
  const auth = provider.read();
  assert.equal(auth.ready, true);
  assert.equal(auth.configured, false);
  assert.equal(auth.testMode, false);
  assert.equal(auth.account, null);
  assert.match(await auth.verifyOtp(phone, '123456'), /پیکربندی/);
  assert.ok(web.has(legacyKey));
});

test('restored native sessions update the device without blocking login, dedupe, and retry after failure', async () => {
  let currentDevice = nativeDevice;
  let finishUpdate;
  const updates = [];
  const provider = renderProvider({
    platform: 'android',
    native: new Map([[storageKey, JSON.stringify(session)]]),
    getDeviceMetadata: () => currentDevice,
    authApi: {
      async me() { return account; },
      async updateDevice(token, device) {
        updates.push({ token, device });
        if (updates.length === 1) await new Promise((_, reject) => { finishUpdate = reject; });
      },
    },
  });
  await setImmediate();
  assert.equal(provider.read().ready, true);
  assert.equal(provider.read().account, account);
  assert.deepEqual(updates, [{ token: session.token, device: nativeDevice }]);

  function resume() {
    provider.changeAppState('background');
    provider.changeAppState('active');
  }
  resume();
  assert.equal(updates.length, 1);
  finishUpdate(new Error('offline'));
  await setImmediate();
  resume();
  await setImmediate();
  assert.equal(updates.length, 2);
  resume();
  await setImmediate();
  assert.equal(updates.length, 2);

  currentDevice = { ...nativeDevice, appVersion: '0.2.0' };
  resume();
  await setImmediate();
  assert.deepEqual(updates.at(-1), { token: session.token, device: currentDevice });
  assert.equal(updates.length, 3);

  provider.unmount();
  resume();
  assert.equal(updates.length, 3);
});
