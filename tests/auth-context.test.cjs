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

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function renderProvider({
  authApi = {}, apiUrl = 'http://localhost:4000', platform = 'web', web = new Map(), native = new Map(),
  writeNative,
} = {}) {
  let hookIndex = 0;
  let mounted = false;
  const hooks = [];
  const effects = [];
  const cleanups = [];

  const modules = {
    react: {
      createContext: () => ({ Provider: 'context' }),
      useState(initial) {
        const index = hookIndex++;
        if (!(index in hooks)) hooks[index] = initial;
        return [hooks[index], (value) => { hooks[index] = value; }];
      },
      useRef(initial) { return hooks[hookIndex++] ??= { current: initial }; },
      useCallback: (callback) => callback,
      useMemo: (compute) => compute(),
      useEffect(effect) {
        if (!mounted) effects.push(effect);
      },
    },
    'react/jsx-runtime': { jsx(_component, props) { return props; } },
    'react-native': { Platform: { OS: platform } },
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
    return exports.AuthProvider({}).value;
  }
  const initial = read();
  mounted = true;
  for (const effect of effects) cleanups.push(effect());
  return {
    initial, read, web, native,
    unmount() { for (const cleanup of cleanups) cleanup?.(); },
  };
}

test('server issues the OTP and account is exposed only after opaque native session storage succeeds', async () => {
  let finishWrite;
  const methods = [];
  const provider = renderProvider({
    platform: 'android',
    writeNative: () => new Promise((resolve) => { finishWrite = resolve; }),
    authApi: {
      async health() { return { testMode: false }; },
      async requestOtp(value) {
        methods.push(['request', value]);
        return { testMode: true };
      },
      async verifyOtp(value, code) {
        methods.push(['verify', value, code]);
        return { ...session, account };
      },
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
  assert.deepEqual(methods, [['request', phone], ['verify', phone, '123456']]);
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
