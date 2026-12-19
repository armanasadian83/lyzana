const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const members = [
  { id: 'current-owner', phone: '+989120000000', displayName: 'مدیر اول', role: 'owner', active: true, createdAt: '2026-01-03T12:00:00Z' },
  { id: 'other-owner', phone: '+989120000001', displayName: 'مدیر دوم', role: 'owner', active: true, createdAt: '2026-01-04T12:00:00Z' },
  { id: 'viewer', phone: '+989120000002', displayName: 'نیلوفر', role: 'viewer', active: false, createdAt: '2026-01-02T00:00:00Z' },
  { id: 'editor', phone: '+989120000003', displayName: 'همکار', role: 'editor', active: true, createdAt: '2026-01-01T12:00:00Z' },
];

function harness() {
  const slots = [];
  let index = 0;
  let shown = [];
  let available = [];
  const controls = {
    page: 1, pageSize: 15, search: '', query: '', from: '', to: '', rangeError: false,
    sort: { key: 'date', direction: 'desc' }, params: new URLSearchParams(), setPage(value) { controls.page = value; },
  };
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: { useState(initial) { const slot = index++; if (!(slot in slots)) slots[slot] = initial; return [slots[slot], (value) => { slots[slot] = value; }]; } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'lucide-react': { Plus: 'plus', ShieldCheck: 'shield' },
    '../api': { request() { assert.fail('Read-only list checks must not send requests'); } },
    '../auth': { useAuth: () => ({ admin: members[0], token: 'fixture' }) },
    '../components/Tables': { Person: 'person' },
    '../components/TrashAction': { TrashAction: 'trash-action' },
    '../components/ui': { Empty: 'empty', Loading: 'loading', Modal: 'modal', Notice: 'notice', Pagination: 'pagination', useApi: () => ({ data: { items: members }, loading: false, error: '', reload() {} }), usePageBounds() {} },
    '../format': { digits: value => value.replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))), localPhone: value => value.replace(/^\+98/, '0'), phone: () => null, roleLabel: { owner: 'مدیر اصلی', editor: 'مدیر اجرایی', viewer: 'مشاهده‌گر' } },
    '../components/ListControls': {
      BulkActions: 'bulk-actions', ListDate: 'list-date', ListFilter: 'list-filter', ListToolbar: 'list-toolbar', SelectionCell: 'selection-cell', SelectionHeading: 'selection-heading', SortHeading: 'sort-heading',
      useListControls: () => controls,
      usePageSelection(items, _scope, canSelect) {
        shown = items; available = items.filter(canSelect).map(item => item.id);
        return { ids: [], available, selected: new Set(), clear() {} };
      },
    },
  };
  const filename = path.join(__dirname, '../admin/src/pages/Admins.tsx');
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, Intl, require: name => modules[name] }, { filename });
  return { controls, read() { index = 0; return exports.Admins({ refresh: 0 }); }, get shown() { return shown; }, get available() { return available; } };
}
function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const child of node) { const result = find(child, predicate); if (result) return result; } return; }
  return predicate(node) ? node : find(node.props?.children, predicate);
}

test('filtering to one owner keeps protection based on the full membership list', () => {
  const view = harness();
  view.controls.params.set('q', '۰۹۱۲۰۰۰۰۰۰۱');
  let tree = view.read();
  assert.deepEqual(Array.from(view.shown, member => member.id), ['other-owner']);
  assert.deepEqual(Array.from(view.available), ['other-owner']);
  assert.equal(find(tree, node => node.type === 'trash-action').props.disabled, false);
  view.controls.params.set('q', '09120000000');
  tree = view.read();
  assert.deepEqual(Array.from(view.shown, member => member.id), ['current-owner']);
  assert.equal(view.available.length, 0);
});

test('membership filters preserve date boundaries, Persian search and stable ordering', () => {
  const view = harness();
  let tree = view.read();
  assert.deepEqual(Array.from(view.shown, member => member.id), ['other-owner', 'current-owner', 'viewer', 'editor']);
  find(tree, node => node.type === 'list-filter' && node.props.label === 'سطح دسترسی').props.onChange('viewer');
  tree = view.read();
  find(tree, node => node.type === 'list-filter' && node.props.label === 'وضعیت').props.onChange('inactive');
  view.controls.params.set('q', 'نيلوفر');
  view.controls.params.set('from', '2026-01-02T00:00:00Z');
  view.controls.params.set('to', '2026-01-03T00:00:00Z');
  view.read();
  assert.deepEqual(Array.from(view.shown, member => member.id), ['viewer']);
  view.controls.params.set('from', '2026-01-01T00:00:00Z');
  view.controls.params.set('to', '2026-01-02T00:00:00Z');
  view.read();
  assert.equal(view.shown.length, 0);
});
