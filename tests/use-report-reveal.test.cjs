const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '../src/use-report-reveal.ts');
const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function renderReveal({ platform = 'web', reduceMotion = false, screenReader = false } = {}) {
  const hooks = [];
  const effects = [];
  const controllers = [];
  const listeners = [];
  const queries = { reduceMotion: 0, screenReader: 0 };
  let hookIndex = 0;
  let mounted = true;
  let lateWrites = 0;
  let report = { id: 'report-A', summary: 'این خلاصهٔ گزارش آزمایشی است.' };
  const sameDependencies = (a, b) => a && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const query = (setting) => Promise.resolve(typeof setting === 'function' ? setting() : setting);

  const modules = {
    react: {
      useState(initial) {
        const index = hookIndex++;
        if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial;
        return [hooks[index], (value) => {
          if (!mounted) { lateWrites++; return; }
          hooks[index] = typeof value === 'function' ? value(hooks[index]) : value;
        }];
      },
      useRef(initial) { return hooks[hookIndex++] ??= { current: initial }; },
      useEffect(effect, dependencies) {
        const index = hookIndex++;
        if (!sameDependencies(hooks[index]?.dependencies, dependencies)) {
          effects.push(() => {
            hooks[index]?.cleanup?.();
            hooks[index] = { dependencies, cleanup: effect() };
          });
        }
      },
    },
    'react-native': {
      Platform: { OS: platform },
      AccessibilityInfo: {
        isReduceMotionEnabled() { queries.reduceMotion++; return query(reduceMotion); },
        isScreenReaderEnabled() { queries.screenReader++; return query(screenReader); },
        addEventListener(event, callback) {
          const subscription = { event, callback, removed: false };
          listeners.push(subscription);
          return { remove() { subscription.removed = true; } };
        },
      },
    },
    './report-reveal': {
      createReportReveal(summary, callbacks) {
        const calls = { start: 0, finish: 0, cancel: 0 };
        const controller = {
          summary, callbacks, calls,
          start() { calls.start++; },
          finish() {
            calls.finish++;
            callbacks.onText(summary);
            callbacks.onProgress(1);
            callbacks.onPhase('complete');
          },
          cancel() { calls.cancel++; },
        };
        controllers.push(controller);
        return controller;
      },
    },
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    require(id) {
      assert.ok(id in modules, 'Unexpected hook dependency ' + id);
      return modules[id];
    },
  }, { filename: sourcePath });

  function read(nextReport = {}) {
    report = { ...report, ...nextReport };
    hookIndex = 0;
    const value = exports.useReportReveal(report.id, report.summary);
    for (const effect of effects.splice(0)) effect();
    return value;
  }
  const initial = read();
  return {
    initial, read, controllers, listeners, queries,
    get lateWrites() { return lateWrites; },
    emit(event, enabled) {
      for (const listener of listeners) if (!listener.removed && listener.event === event) listener.callback(enabled);
    },
    unmount() {
      mounted = false;
      for (const hook of hooks) hook?.cleanup?.();
    },
  };
}

test('web ignores the React Native Web always-true screen reader result and still honors reduced motion', async () => {
  const motion = deferred();
  const hook = renderReveal({ screenReader: true, reduceMotion: () => motion.promise });
  const reveal = hook.controllers[0];
  assert.equal(hook.initial.phase, 'text');
  assert.equal(hook.queries.screenReader, 0);
  assert.equal(hook.listeners.some(({ event }) => event === 'screenReaderChanged'), false);
  assert.equal(reveal.calls.start, 0);
  motion.resolve(false);
  await setImmediate();
  assert.equal(reveal.calls.start, 1);
  assert.equal(reveal.calls.finish, 0);
  hook.emit('screenReaderChanged', true);
  hook.emit('reduceMotionChanged', false);
  assert.equal(reveal.calls.finish, 0);
  hook.emit('reduceMotionChanged', true);
  assert.equal(reveal.calls.finish, 1);
  assert.equal(hook.read().phase, 'complete');
  assert.equal(hook.read().text, reveal.summary);
  hook.unmount();
  assert.ok(hook.listeners.every(({ removed }) => removed));
});

test('web reduced motion skips presentation animation on initial preference lookup', async () => {
  const hook = renderReveal({ platform: 'web', reduceMotion: true, screenReader: true });
  await setImmediate();
  const reveal = hook.controllers[0];
  assert.equal(reveal.calls.start, 0);
  assert.equal(reveal.calls.finish, 1);
  assert.equal(hook.read().text, reveal.summary);
  assert.equal(hook.read().progress, 1);
  assert.equal(hook.read().phase, 'complete');
  hook.unmount();
});

test('native screen reader preference and native reader changes finish the reveal', async () => {
  const readerEnabled = renderReveal({ platform: 'ios', screenReader: true });
  await setImmediate();
  assert.equal(readerEnabled.queries.screenReader, 1);
  assert.equal(readerEnabled.controllers[0].calls.start, 0);
  assert.equal(readerEnabled.controllers[0].calls.finish, 1);
  assert.equal(readerEnabled.read().phase, 'complete');
  readerEnabled.unmount();

  const readerChanged = renderReveal({ platform: 'android' });
  await setImmediate();
  assert.equal(readerChanged.controllers[0].calls.start, 1);
  readerChanged.emit('screenReaderChanged', true);
  assert.equal(readerChanged.controllers[0].calls.finish, 1);
  assert.equal(readerChanged.read().phase, 'complete');
  readerChanged.unmount();
  assert.ok(readerChanged.listeners.every(({ removed }) => removed));
});

test('unmount cancels the controller and late preference or controller callbacks cannot restart or update it', async () => {
  const motion = deferred();
  const reader = deferred();
  const hook = renderReveal({ platform: 'ios', reduceMotion: () => motion.promise, screenReader: () => reader.promise });
  const reveal = hook.controllers[0];
  hook.unmount();
  assert.equal(reveal.calls.cancel, 1);
  assert.ok(hook.listeners.every(({ removed }) => removed));
  motion.resolve(false);
  reader.resolve(false);
  await setImmediate();
  assert.equal(reveal.calls.start, 0);
  assert.equal(reveal.calls.finish, 0);
  reveal.callbacks.onText('late private report');
  reveal.callbacks.onPhase('complete');
  reveal.callbacks.onProgress(1);
  hook.emit('reduceMotionChanged', true);
  assert.equal(hook.lateWrites, 0);
  assert.equal(reveal.calls.finish, 0);
});

test('report ID or summary changes cancel previous controllers and stale async preferences cannot start them', async () => {
  const preferences = [deferred(), deferred(), deferred()];
  let preferenceIndex = 0;
  const hook = renderReveal({ reduceMotion: () => preferences[preferenceIndex++].promise });
  const first = hook.controllers[0];
  hook.read({ summary: 'خلاصهٔ تازه' });
  const second = hook.controllers[1];
  assert.equal(first.calls.cancel, 1);
  assert.equal(second.summary, 'خلاصهٔ تازه');
  const changedReport = hook.read({ id: 'report-B' });
  const third = hook.controllers[2];
  assert.equal(second.calls.cancel, 1);
  assert.equal(changedReport.text, '');
  preferences.forEach((value) => value.resolve(false));
  await setImmediate();
  assert.equal(first.calls.start, 0);
  assert.equal(second.calls.start, 0);
  assert.equal(third.calls.start, 1);
  first.callbacks.onText('stale summary');
  assert.equal(hook.read().text, '');
  hook.unmount();
  assert.equal(third.calls.cancel, 1);
});

test('photo hydration rerenders with the same report ID and summary do not restart the reveal', async () => {
  const hook = renderReveal({ screenReader: true });
  await setImmediate();
  const reveal = hook.controllers[0];
  reveal.callbacks.onText('این خلاصهٔ ');
  assert.equal(hook.read({ photos: { front: 'first-photo' } }).text, 'این خلاصهٔ ');
  assert.equal(hook.read({ photos: { front: 'hydrated-photo', left: 'left-photo' } }).text, 'این خلاصهٔ ');
  assert.equal(hook.controllers.length, 1);
  assert.equal(hook.queries.reduceMotion, 1);
  assert.equal(reveal.calls.start, 1);
  assert.equal(reveal.calls.finish, 0);
  assert.equal(reveal.calls.cancel, 0);
  hook.unmount();
  assert.equal(reveal.calls.cancel, 1);
});
