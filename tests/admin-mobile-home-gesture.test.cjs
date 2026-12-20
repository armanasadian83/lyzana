const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.join(__dirname, '../admin/src/components/mobile-demo/home-gesture.ts');
const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const gesture = {};
vm.runInNewContext(source, { exports: gesture }, { filename });
const { classifyHomeGesture } = gesture;

test('a deliberate upward swipe returns home at the threshold and after prior travel', () => {
  for (const [x, y, moved] of [[0, -44, false], [0, -90, true], [18, -80, true], [-18, -80, false]]) {
    assert.equal(classifyHomeGesture(x, y, moved), 'home', `${x}, ${y}, moved=${moved}`);
  }
  assert.equal(classifyHomeGesture(0, -43.999), 'cancel', 'A swipe below 44px cannot navigate home');
});

test('horizontal, downward, and diagonal gestures cannot trigger home', () => {
  for (const [x, y] of [[60, -20], [-60, -20], [80, 0], [-80, 0], [0, 44], [18, 80], [-18, 80], [100, -100], [-100, -100]]) {
    assert.equal(classifyHomeGesture(x, y), 'cancel', `${x}, ${y}`);
  }
});

test('the vertical dominance boundary is strict and symmetric in horizontal direction', () => {
  for (const direction of [-1, 1]) {
    assert.equal(classifyHomeGesture(direction * 40, -44), 'cancel', 'Exactly 1.1 times horizontal movement is insufficient');
    assert.equal(classifyHomeGesture(direction * 40.001, -44), 'cancel');
    assert.equal(classifyHomeGesture(direction * 39.999, -44), 'home');
    assert.equal(classifyHomeGesture(direction * 40, -44.001), 'home');
  }
});

test('a short release is a tap only when the gesture has not previously travelled', () => {
  for (const [x, y] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) {
    assert.equal(classifyHomeGesture(x, y), 'tap', `${x}, ${y}: moved defaults to false`);
    assert.equal(classifyHomeGesture(x, y, false), 'tap');
    assert.equal(classifyHomeGesture(x, y, true), 'cancel', 'An aborted swipe ending near its start is not a tap');
  }
  for (const [x, y] of [[9.001, 0], [-9.001, 0], [0, 9.001], [0, -9.001], [0, -30]]) {
    assert.equal(classifyHomeGesture(x, y, false), 'cancel', `${x}, ${y}: movement exceeds the tap allowance`);
    assert.equal(classifyHomeGesture(x, y, true), 'cancel');
  }
});
