const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '../admin/src/components/ListControls.tsx');
const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function renderBulk({ role = 'owner', type = 'audit', ids = ['first-record', 'second-record'], mutate = async () => {} } = {}) {
  const hooks = [];
  const calls = [];
  let index = 0;
  let notifications = 0;
  let clears = 0;
  let invalidations = 0;
  const selection = {
    ids: [...ids], selected: new Set(ids), available: [...ids], all: true, some: false,
    clear() { clears++; selection.ids = []; selection.selected = new Set(); },
  };
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: {
      useState(initial) {
        const slot = index++;
        if (!(slot in hooks)) hooks[slot] = initial;
        return [hooks[slot], (value) => { hooks[slot] = typeof value === 'function' ? value(hooks[slot]) : value; }];
      },
      useRef(initial) { return hooks[index++] ??= { current: initial }; },
      useEffect() {},
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'lucide-react': Object.fromEntries(['ArrowDown', 'ArrowDownUp', 'ArrowUp', 'CalendarDays', 'RotateCcw', 'SlidersHorizontal', 'Trash2', 'X'].map(name => [name, name])),
    '../api': {
      ApiError,
      notifyAdminDataChanged() { notifications++; },
      trashApi: {
        async move(token, entity, id) { calls.push(['move', token, entity, id]); await mutate('move', id); },
        async restore(token, id) { calls.push(['restore', token, id]); await mutate('restore', id); },
        purge() { assert.fail('Bulk controls must never perform permanent deletion'); },
      },
    },
    '../auth': { useAuth: () => ({ admin: role ? { role } : null, token: 'fixture-token', invalidate() { invalidations++; } }) },
    '../format': { date: (value) => value, number: (value) => new Intl.NumberFormat('fa-IR').format(value) },
    './ui': { Modal: 'modal', Notice: 'notice', SearchBox: 'search-box', useSearch: () => ({}) },
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports, Error, URLSearchParams,
    require(name) { assert.ok(name in modules, 'Unexpected bulk action dependency ' + name); return modules[name]; },
  }, { filename: sourcePath });
  return {
    calls,
    read() { index = 0; return exports.BulkActions({ selection, type }); },
    get notifications() { return notifications; },
    get clears() { return clears; },
    get invalidations() { return invalidations; },
  };
}

function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) { const result = find(child, predicate); if (result) return result; }
    return;
  }
  return predicate(node) ? node : find(node.props?.children, predicate);
}
function text(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  return Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
}
function openConfirmation(harness) {
  const bar = find(harness.read(), node => node.props?.className === 'bulk-bar');
  assert.ok(bar, 'Selected rows should expose their bulk action');
  find(bar, node => node.type === 'button' && !node.props['aria-label']).props.onClick();
  const dialog = find(harness.read(), node => node.type === 'modal');
  assert.ok(dialog, 'The first click must open a confirmation dialog');
  return dialog;
}
function confirmButton(dialog) {
  return find(dialog, node => node.type === 'button' && text(node) !== 'انصراف');
}

test('nonowners have no bulk controls or mutations, and empty selection offers no action', async () => {
  for (const role of ['editor', 'viewer', null]) {
    const harness = renderBulk({ role });
    assert.equal(harness.read(), null);
    await setImmediate();
    assert.equal(harness.calls.length, 0);
    assert.equal(harness.notifications, 0);
    assert.equal(harness.clears, 0);
  }
  const empty = renderBulk({ ids: [] });
  assert.equal(find(empty.read(), node => node.type === 'button'), undefined);
  assert.equal(empty.calls.length, 0);
});

test('owner bulk move requires confirmation and duplicate submissions cannot repeat the batch', async () => {
  const first = deferred();
  const harness = renderBulk({ mutate: (_operation, id) => id === 'first-record' ? first.promise : undefined });
  let dialog = openConfirmation(harness);
  assert.equal(harness.calls.length, 0);
  dialog.props.onClose();
  assert.equal(find(harness.read(), node => node.type === 'modal'), undefined);
  assert.equal(harness.calls.length, 0);
  dialog = openConfirmation(harness);
  const submit = confirmButton(dialog).props.onClick;
  submit(); submit();
  await setImmediate();
  assert.deepEqual(harness.calls, [['move', 'fixture-token', 'audit', 'first-record']]);
  const pending = find(harness.read(), node => node.type === 'modal');
  assert.equal(confirmButton(pending).props.disabled, true);
  assert.equal(harness.notifications, 0);
  first.resolve(); await setImmediate();
  assert.deepEqual(harness.calls, [
    ['move', 'fixture-token', 'audit', 'first-record'],
    ['move', 'fixture-token', 'audit', 'second-record'],
  ]);
  assert.equal(harness.clears, 1);
  assert.equal(harness.notifications, 1);
  const notice = find(harness.read(), node => node.type === 'notice');
  assert.equal(notice.props.success, true);
  assert.match(text(notice), /۲ مورد/);
  assert.equal(find(harness.read(), node => node.type === 'modal'), undefined);
});

test('partial failures report the exact completed count and refresh the affected lists', async () => {
  const harness = renderBulk({ type: 'admin', mutate: (_operation, id) => {
    if (id === 'second-record') throw new ApiError('دسترسی این ادمین حفظ می‌شود.', 409);
  } });
  confirmButton(openConfirmation(harness)).props.onClick();
  await setImmediate();
  assert.equal(harness.calls.length, 2);
  assert.equal(harness.clears, 1);
  assert.equal(harness.notifications, 1);
  const notice = find(harness.read(), node => node.type === 'notice');
  assert.equal(notice.props.success, false);
  assert.match(text(notice), /۱ از ۲ مورد انجام شد/);
  assert.match(text(notice), /دسترسی این ادمین حفظ می‌شود/);
});

test('uncertain network failures stop the batch and still refresh without claiming success', async () => {
  const harness = renderBulk({ mutate() { throw new ApiError('ارتباط قطع شد.', 0); } });
  confirmButton(openConfirmation(harness)).props.onClick();
  await setImmediate();
  assert.equal(harness.calls.length, 1);
  assert.equal(harness.clears, 0);
  assert.equal(harness.notifications, 1);
  assert.equal(harness.invalidations, 0);
  const notice = find(harness.read(), node => node.type === 'notice');
  assert.equal(notice.props.success, false);
  assert.match(text(notice), /۰ از ۲ مورد انجام شد/);
});

test('bulk restoration uses only reversible restore requests after explicit confirmation', async () => {
  const harness = renderBulk({ type: 'restore' });
  const dialog = openConfirmation(harness);
  assert.match(text(dialog), /به فهرست فعال بازگردد/);
  assert.equal(harness.calls.length, 0);
  confirmButton(dialog).props.onClick();
  await setImmediate();
  assert.deepEqual(harness.calls, [
    ['restore', 'fixture-token', 'first-record'],
    ['restore', 'fixture-token', 'second-record'],
  ]);
  assert.equal(harness.notifications, 1);
  assert.equal(harness.clears, 1);
  const notice = find(harness.read(), node => node.type === 'notice');
  assert.equal(notice.props.success, true);
  assert.match(text(notice), /۲ مورد بازیابی شد/);
});
