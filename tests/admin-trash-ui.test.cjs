const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const labels = { user: 'کاربر', admin: 'ادمین', analysis: 'درخواست آنالیز', report: 'گزارش', photo: 'عکس', audit: 'رویداد' };
const item = { id: 'trash-fixture', entityType: 'photo', entityId: 'photo-fixture', label: 'عکس آزمایشی', deletedAt: '2026-01-01', metadata: {} };

function renderTrash(role = 'owner') {
  const slots = new Map();
  const calls = [];
  let current;
  let index = 0;
  let notifications = 0;
  let purge = async () => {};
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: {
      useState(initial) {
        const values = slots.get(current);
        const slot = index++;
        if (!(slot in values)) values[slot] = initial;
        return [values[slot], (value) => { values[slot] = typeof value === 'function' ? value(values[slot]) : value; }];
      },
      useRef(initial) {
        const values = slots.get(current);
        return values[index++] ??= { current: initial };
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'lucide-react': { LoaderCircle: 'loader', RotateCcw: 'restore-icon', Trash2: 'trash-icon' },
    '../api': {
      ApiError: class ApiError extends Error {},
      notifyAdminDataChanged: () => { notifications++; },
      trashApi: {
        async restore(...args) { calls.push(['restore', ...args]); },
        async purge(...args) { calls.push(['purge', ...args]); await purge(); },
        async move(...args) { calls.push(['move', ...args]); },
      },
    },
    '../auth': { useAuth: () => ({ admin: { id: 'owner-fixture', role }, token: 'fixture-token', invalidate() {} }) },
    '../components/TrashAction': { trashTypeLabel: labels },
    '../components/ListControls': {
      ListToolbar: 'list-toolbar', ListFilter: 'list-filter', SortHeading: 'sort-heading', ListDate: 'list-date',
      SelectionHeading: 'selection-heading', SelectionCell: 'selection-cell', BulkActions: 'bulk-actions',
      useListControls: () => ({ page: 1, pageSize: 15, search: '', query: '', from: '', to: '', rangeError: false,
        sort: { key: 'date', direction: 'desc' }, params: new URLSearchParams({ page: '1', pageSize: '15' }), setPage() {} }),
      usePageSelection: () => ({ ids: [], selected: new Set(), available: [], all: false, some: false, clear() {}, toggle() {} }),
    },
    '../components/ui': {
      Empty: 'empty', Loading: 'loading', Modal: 'modal', Notice: 'notice', Pagination: 'pagination',
      useApi: () => ({ data: { items: [item], total: 1, page: 1, pageSize: 15 }, loading: false, error: '', reload() {} }),
      usePageBounds() {},
    },
    '../format': { date: (value) => value, localPhone: (value) => value },
  };
  const sourcePath = path.join(__dirname, '../admin/src/pages/Trash.tsx');
  const source = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, URLSearchParams, require: (id) => modules[id] }, { filename: sourcePath });
  function render(component, props) {
    current = component; index = 0;
    if (!slots.has(component)) slots.set(component, []);
    return component(props);
  }
  return {
    render, calls,
    root: () => render(exports.Trash, { refresh: 0 }),
    pendingPurge(value) { purge = value; },
    get notifications() { return notifications; },
  };
}

function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) { const result = find(child, predicate); if (result) return result; }
    return;
  }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}

function purgeDialog(harness) {
  const page = harness.root();
  const view = harness.render(page.type, page.props);
  find(view, (node) => node.props?.['aria-label'] === `حذف دائمی ${item.label}`).props.onClick();
  const updated = harness.render(page.type, page.props);
  const dialog = find(updated, (node) => typeof node.type === 'function' && node.props?.item?.id === item.id);
  return () => harness.render(dialog.type, dialog.props);
}

test('trash management is unavailable to editors and viewers without fetching its private list', () => {
  for (const role of ['editor', 'viewer']) {
    const harness = renderTrash(role);
    const view = harness.root();
    assert.ok(find(view, (node) => node.type === 'notice'));
    assert.equal(find(view, (node) => typeof node.type === 'function'), undefined);
    assert.equal(harness.calls.length, 0);
  }
});

test('permanent deletion requires a typed confirmation and double submission cannot duplicate it', async () => {
  const harness = renderTrash();
  let release;
  harness.pendingPurge(() => new Promise((resolve) => { release = resolve; }));
  const read = purgeDialog(harness);
  const submitEvent = { preventDefault() {} };
  let view = read();
  assert.equal(find(view, (node) => node.props?.type === 'submit').props.disabled, true);
  await find(view, (node) => node.type === 'form').props.onSubmit(submitEvent);
  assert.equal(harness.calls.length, 0);
  find(view, (node) => node.type === 'input').props.onChange({ target: { value: 'اشتباه' } });
  view = read();
  await find(view, (node) => node.type === 'form').props.onSubmit(submitEvent);
  assert.equal(harness.calls.length, 0);
  find(view, (node) => node.type === 'input').props.onChange({ target: { value: 'حذف' } });
  view = read();
  assert.equal(find(view, (node) => node.props?.type === 'submit').props.disabled, false);
  const submit = find(view, (node) => node.type === 'form').props.onSubmit;
  const pending = submit(submitEvent);
  await submit(submitEvent);
  assert.deepEqual(harness.calls, [['purge', 'fixture-token', 'trash-fixture']]);
  assert.equal(harness.notifications, 0);
  release(); await pending;
  assert.equal(harness.notifications, 1);
});

test('DELETE is accepted and a failed purge retains the confirmation dialog without announcing a change', async () => {
  const harness = renderTrash();
  harness.pendingPurge(async () => { throw new Error('عملیات انجام نشد'); });
  const read = purgeDialog(harness);
  let view = read();
  find(view, (node) => node.type === 'input').props.onChange({ target: { value: 'DELETE' } });
  view = read();
  assert.equal(find(view, (node) => node.props?.type === 'submit').props.disabled, false);
  await find(view, (node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(harness.calls.length, 1);
  assert.equal(harness.notifications, 0);
  view = read();
  assert.ok(find(view, (node) => node.type === 'notice'));
  assert.equal(find(view, (node) => node.props?.type === 'submit').props.disabled, false);
});
