const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function fixture(summary) {
  let now = 0;
  let id = 0;
  const timers = new Map();
  const events = [];
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/report-reveal.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(source, {
    exports,
    Date: { now: () => now },
    setTimeout(callback, delay) { timers.set(++id, { callback, at: now + delay }); return id; },
    clearTimeout(timer) { timers.delete(timer); },
  });
  const reveal = exports.createReportReveal(summary, {
    onText: (value) => events.push(['text', value]),
    onPhase: (value) => events.push(['phase', value]),
    onProgress: (value) => events.push(['progress', value]),
  });
  return {
    reveal, events, timers,
    advance(duration) {
      const end = now + duration;
      while (true) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
      }
      now = end;
    },
  };
}

test('Persian words and paragraph boundaries appear before any chart fills', () => {
  const summary = 'پوست شما\n\nخشکی دارد.';
  const f = fixture(summary);
  f.reveal.start();
  assert.deepEqual(f.events, [['text', 'پوست ']]);
  f.advance(90);
  assert.equal(f.events.at(-1)[1], 'پوست شما\n\nخشکی ');
  assert.equal(f.events.some(([type]) => type !== 'text'), false);
  f.advance(45);
  assert.deepEqual(f.events.slice(-2), [['text', summary], ['phase', 'charts']]);
  f.advance(720);
  const progress = f.events.filter(([type]) => type === 'progress').map(([, value]) => value);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((value, i) => value > 0 && value <= 1 && (!i || value >= progress[i - 1])));
  assert.deepEqual(f.events.at(-1), ['phase', 'complete']);
  assert.equal(f.timers.size, 0);
});

test('skip/reduced-motion finish is immediate and cannot restart after accessibility resolves', () => {
  const f = fixture('گزارش کامل شما');
  f.reveal.finish();
  const finished = [...f.events];
  f.reveal.start();
  f.reveal.finish();
  f.advance(5000);
  assert.deepEqual(f.events, finished);
  assert.deepEqual(f.events, [['text', 'گزارش کامل شما'], ['progress', 1], ['phase', 'complete']]);
});

test('changing reports/unmount cancels both word and chart timers', () => {
  for (const duringChart of [false, true]) {
    const f = fixture('یک دو');
    f.reveal.start();
    if (duringChart) f.advance(70);
    f.reveal.cancel();
    const count = f.events.length;
    f.advance(5000);
    assert.equal(f.events.length, count);
    assert.equal(f.timers.size, 0);
  }
});
