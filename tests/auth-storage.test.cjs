const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/auth-storage.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

async function wrapKey(bytes) {
  const key = await webcrypto.subtle.importKey('raw', bytes, 'AES-GCM', true, ['encrypt', 'decrypt']);
  return { key, encoded: async () => Buffer.from(bytes).toString('hex') };
}

function createStorage() {
  const deviceData = new Map();
  const keychain = new Map();
  const exported = {};
  const asyncStorage = {
    getItem: async (key) => deviceData.get(key) ?? null,
    setItem: async (key, value) => { deviceData.set(key, value); },
    removeItem: async (key) => { deviceData.delete(key); },
  };
  const cryptoAdapter = {
    AESEncryptionKey: {
      generate: async () => wrapKey(webcrypto.getRandomValues(new Uint8Array(32))),
      import: async (hex) => wrapKey(Buffer.from(hex, 'hex')),
    },
    AESSealedData: { fromCombined: (base64) => Buffer.from(base64, 'base64') },
    async aesEncryptAsync(plaintext, { key }) {
      const iv = webcrypto.getRandomValues(new Uint8Array(12));
      const encrypted = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
      return { combined: async () => Buffer.concat([iv, Buffer.from(encrypted)]).toString('base64') };
    },
    async aesDecryptAsync(sealed, { key }) {
      return new Uint8Array(await webcrypto.subtle.decrypt(
        { name: 'AES-GCM', iv: sealed.subarray(0, 12) }, key, sealed.subarray(12),
      ));
    },
  };
  vm.runInNewContext(compiled, {
    exports: exported, TextEncoder, TextDecoder,
    require(name) {
      if (name === '@react-native-async-storage/async-storage') return asyncStorage;
      if (name === 'expo-crypto') return cryptoAdapter;
      if (name === 'expo-secure-store') return {
        AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'device-only',
        getItemAsync: async (key) => keychain.get(key) ?? null,
        setItemAsync: async (key, value) => { keychain.set(key, value); },
        deleteItemAsync: async (key) => { keychain.delete(key); },
      };
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  return { storage: exported.authStorage, deviceData, keychain };
}

test('sessions larger than keychain limits round-trip without plaintext on disk', async () => {
  const { storage, deviceData, keychain } = createStorage();
  const session = JSON.stringify({ token: 'private-token', displayName: 'آوا'.repeat(2000) });
  await storage.setItem('session', session);
  assert.notEqual(deviceData.get('session'), session);
  assert.equal(deviceData.get('session').includes('private-token'), false);
  assert.equal(keychain.get('session.key').length, 64);
  assert.equal(await storage.getItem('session'), session);
  await storage.removeItem('session');
  assert.equal(deviceData.size, 0);
  assert.equal(keychain.size, 0);
  assert.equal(await storage.getItem('session'), null);
});

test('tampered ciphertext and missing keys cannot restore a session', async () => {
  const { storage, deviceData, keychain } = createStorage();
  await storage.setItem('session', 'token');
  const bytes = Buffer.from(deviceData.get('session'), 'base64');
  bytes[bytes.length - 1] ^= 1;
  deviceData.set('session', bytes.toString('base64'));
  assert.equal(await storage.getItem('session'), null);
  assert.equal(deviceData.has('session'), false);
  await storage.setItem('session', 'another-token');
  keychain.clear();
  assert.equal(await storage.getItem('session'), null);
});
