const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '../app/_layout.tsx');
const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function createHarness(platform, { ready = false, fonts = [true, null] } = {}) {
  const refs = [];
  let hookIndex = 0;
  const effects = [];
  const auth = { ready };
  const reports = { ready };
  const splash = { prevent: 0, hide: 0 };
  const Stack = function Stack() {};
  const LaunchScreen = function LaunchScreen() {};
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: { useRef(initial) { return refs[hookIndex++] ??= { current: initial }; }, useEffect(effect) { effects.push(effect); } },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@expo-google-fonts/vazirmatn/400Regular': { Vazirmatn_400Regular: 1 },
    '@expo-google-fonts/vazirmatn/500Medium': { Vazirmatn_500Medium: 2 },
    '@expo-google-fonts/vazirmatn/700Bold': { Vazirmatn_700Bold: 3 },
    'expo-font': { useFonts: () => fonts },
    'expo-router': { Stack },
    'expo-splash-screen': { async preventAutoHideAsync() { splash.prevent++; }, async hideAsync() { splash.hide++; } },
    'expo-status-bar': {},
    'react-native': { View: 'View', Platform: { OS: platform }, StyleSheet: { create: (value) => value, absoluteFill: { position: 'absolute' } } },
    'react-native-safe-area-context': {},
    '../src/auth-context': { useAuth: () => auth },
    '../src/components/LaunchScreen': { LaunchScreen },
    '../src/reports-context': { useReports: () => reports },
    '../src/theme': { colors: {} },
  };
  const exports = {};
  vm.runInNewContext(source + '\nexports.testAppNavigator = AppNavigator;', { exports, require: (id) => modules[id] }, { filename: sourcePath });
  function render() {
    hookIndex = 0;
    const tree = exports.testAppNavigator();
    for (const effect of effects.splice(0)) effect();
    return tree;
  }
  return { auth, reports, render, Stack, LaunchScreen, splash };
}

function contains(node, type) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === type) return true;
  const children = node.props?.children;
  return (Array.isArray(children) ? children : [children]).some((child) => contains(child, type));
}

test('login report loading preserves the mounted navigator and blocks interaction until allowance is known', () => {
  const { auth, reports, render, Stack, LaunchScreen, splash } = createHarness('web');
  assert.equal(contains(render(), Stack), false);
  auth.ready = true;
  reports.ready = true;
  const home = render();
  assert.equal(contains(home, Stack), true);
  assert.equal(contains(home, LaunchScreen), false);
  // OTP succeeds inside /capture, then the new account's allowance is fetched.
  reports.ready = false;
  const waiting = render();
  assert.equal(contains(waiting, Stack), true);
  assert.equal(contains(waiting, LaunchScreen), true);
  assert.equal(waiting.props.children[0].props.pointerEvents, 'none');
  assert.equal(waiting.props.children[0].props['aria-hidden'], true);
  reports.ready = true;
  const continued = render();
  assert.equal(contains(continued, Stack), true);
  assert.equal(contains(continued, LaunchScreen), false);
  assert.equal(continued.props.children[0].props.pointerEvents, 'auto');
  continued.props.onLayout();
  assert.deepEqual(splash, { prevent: 0, hide: 0 });
});

test('cold iOS startup transfers from the native splash to the loader on layout and leaves when work is ready', () => {
  const fonts = [false, null];
  const { auth, reports, render, Stack, LaunchScreen, splash } = createHarness('ios', { fonts });
  const loading = render();
  assert.equal(loading.type, LaunchScreen);
  assert.equal(loading.props.fontReady, false);
  assert.deepEqual(splash, { prevent: 1, hide: 0 });

  loading.props.onLayout();
  assert.equal(splash.hide, 1);
  fonts[0] = true;
  auth.ready = true;
  assert.equal(render().type, LaunchScreen);

  reports.ready = true;
  const ready = render();
  assert.equal(contains(ready, Stack), true);
  assert.equal(contains(ready, LaunchScreen), false);
  ready.props.onLayout();
  assert.equal(splash.hide, 1);
});

test('a ready Android start hides the native splash from the navigator layout even if the optional font failed', () => {
  const { render, Stack, LaunchScreen, splash } = createHarness('android', { ready: true, fonts: [false, new Error('font failed')] });
  const ready = render();
  assert.equal(contains(ready, Stack), true);
  assert.equal(contains(ready, LaunchScreen), false);
  assert.equal(splash.hide, 0);
  ready.props.onLayout();
  assert.deepEqual(splash, { prevent: 1, hide: 1 });
});
