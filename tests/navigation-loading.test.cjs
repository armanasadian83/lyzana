const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

test('login report loading preserves the mounted navigator and blocks interaction until allowance is known', () => {
  const sourcePath = path.join(__dirname, '../app/_layout.tsx');
  const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const refs = [];
  let hookIndex = 0;
  const effects = [];
  const auth = { ready: false };
  const reports = { ready: false };
  const Stack = function Stack() {};
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: { useRef(initial) { return refs[hookIndex++] ??= { current: initial }; }, useEffect(effect) { effects.push(effect); } },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@expo-google-fonts/vazirmatn': { useFonts: () => [true, null] },
    'expo-router': { Stack },
    'expo-status-bar': {},
    'react-native': { View: 'View', ActivityIndicator: 'Spinner', Platform: { OS: 'web' }, StyleSheet: { create: (value) => value, absoluteFill: { position: 'absolute' } } },
    'react-native-safe-area-context': {},
    '../src/auth-context': { useAuth: () => auth },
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
  function contains(node, type) {
    if (!node || typeof node !== 'object') return false;
    if (node.type === type) return true;
    const children = node.props?.children;
    return (Array.isArray(children) ? children : [children]).some((child) => contains(child, type));
  }
  assert.equal(contains(render(), Stack), false);
  auth.ready = true;
  reports.ready = true;
  const home = render();
  assert.equal(contains(home, Stack), true);
  assert.equal(contains(home, 'Spinner'), false);
  // OTP succeeds inside /capture, then the new account's allowance is fetched.
  reports.ready = false;
  const waiting = render();
  assert.equal(contains(waiting, Stack), true);
  assert.equal(contains(waiting, 'Spinner'), true);
  assert.equal(waiting.props.children[0].props.pointerEvents, 'none');
  assert.equal(waiting.props.children[0].props['aria-hidden'], true);
  reports.ready = true;
  const continued = render();
  assert.equal(contains(continued, Stack), true);
  assert.equal(contains(continued, 'Spinner'), false);
  assert.equal(continued.props.children[0].props.pointerEvents, 'auto');
});
