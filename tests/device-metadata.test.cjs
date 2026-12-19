const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function load(filename, modules = {}) {
  const fullPath = path.join(__dirname, '../src', filename);
  const compiled = ts.transpileModule(fs.readFileSync(fullPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require(id) {
      assert.ok(Object.hasOwn(modules, id), 'Unexpected device module ' + id);
      return modules[id];
    },
  }, { filename: fullPath });
  return exports.getNativeDeviceMetadata;
}

function readNative({ platform = 'ios', application = {}, constants = {}, device = {} }) {
  const getMetadata = load('device-metadata.native.ts', {
    'react-native': { Platform: { OS: platform } },
    'expo-application': { __esModule: true, ...application },
    'expo-constants': { __esModule: true, ExecutionEnvironment: { StoreClient: 'storeClient' }, default: constants },
    'expo-device': { __esModule: true, ...device },
  });
  const result = getMetadata();
  return result === undefined ? undefined : JSON.parse(JSON.stringify(result));
}

test('releases provide only native app and nonunique hardware-model metadata', () => {
  const application = { applicationId: 'app.lyzana.mobile', nativeApplicationVersion: '1.2.0', nativeBuildVersion: '42' };
  const ios = readNative({ application, device: {
    brand: ' Apple ', modelName: 'iPhone 15 Pro Max', modelId: 'iPhone16,2',
    deviceName: 'Private device name', serialNumber: 'private', advertisingId: 'private',
  } });
  assert.deepEqual(ios, {
    platform: 'ios',
    appVersion: '1.2.0',
    appBuild: '42',
    brand: 'Apple',
    modelName: 'iPhone 15 Pro Max',
    modelNumber: 'iPhone16,2',
  });
  const android = readNative({ platform: 'android', application, device: {
    brand: null, modelName: 'Pixel 8', modelId: 'unavailable-on-android', osBuildFingerprint: 'private',
  } });
  assert.deepEqual(android, {
    platform: 'android', appVersion: '1.2.0', appBuild: '42', brand: null, modelName: 'Pixel 8', modelNumber: null,
  });
});

test('Expo Go reports only the Lyzana project version and retains an unknown native build', () => {
  const result = readNative({
    application: { applicationId: 'host.exp.Exponent', nativeApplicationVersion: '58.0.1', nativeBuildVersion: '982' },
    constants: { expoConfig: { version: '0.1.0' } },
    device: { brand: 'x'.repeat(81), modelName: 'invalid\nmodel' },
  });
  assert.deepEqual(result, {
    platform: 'ios', appVersion: '0.1.0', appBuild: null, brand: null, modelName: null, modelNumber: null,
  });
});

test('web and other platforms have no device snapshot', () => {
  assert.equal(load('device-metadata.ts')(), undefined);
  assert.equal(readNative({ platform: 'web', device: { brand: 'Browser fingerprint' } }), undefined);
  assert.equal(readNative({ platform: 'tvos', device: { brand: 'Apple' } }), undefined);
});
