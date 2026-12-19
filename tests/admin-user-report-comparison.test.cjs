const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.join(__dirname, '../admin/src/components/UserReportComparison.tsx');
const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

const reports = [
  { id: 'later', kind: 'skin', createdAt: '2026-01-03T00:00:00Z' },
  { id: 'hair', kind: 'hair', createdAt: '2026-01-02T00:00:00Z' },
  { id: 'earlier', kind: 'skin', createdAt: '2026-01-01T00:00:00Z' },
];

function renderComparison() {
  const slots = [];
  const requested = [];
  let slot = 0;
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: { useState(initial) {
      const index = slot++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (next) => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
    } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'lucide-react': { ChartNoAxesCombined: 'chart', CircleCheck: 'checked', Plus: 'plus', X: 'clear' },
    '../format': { kindLabel: (value) => value, number: String },
    './ListControls': { ListDate: 'list-date' },
    './UserReportComparison.css': {},
    './ui': {
      Empty: 'empty', Loading: 'loading', Notice: 'notice', Pagination: 'pagination', usePageBounds() {},
      useApi(url) {
        requested.push(url);
        if (url.includes('/profile/reports')) return { data: { items: reports, page: 1, total: 3, pageSize: 8 } };
        const earlier = url.endsWith('/earlier');
        return { data: { report: {
          summary: earlier ? 'earlier text' : 'later text', observations: [],
          issues: [{ id: 'dryness', label: 'خشکی', percentage: earlier ? null : 47 }],
        } } };
      },
    },
  };
  const exports = {};
  vm.runInNewContext(source, { exports, require: (id) => modules[id] }, { filename });
  return {
    requested,
    render() {
      slot = 0;
      function walk(node) {
        if (Array.isArray(node)) return node.flatMap(walk);
        if (!node || typeof node !== 'object') return [];
        if (typeof node.type === 'function') return walk(node.type(node.props));
        return [node, ...walk(node.props?.children)];
      }
      return walk(exports.UserReportComparison({ userId: 'fixture', refresh: 0 }));
    },
  };
}

test('compares chronological same-kind reports and keeps unknown scores distinct from zero', () => {
  const view = renderComparison();
  const choices = () => view.render().filter((node) => node.type === 'button' && 'aria-pressed' in node.props);
  choices()[0].props.onClick();
  assert.equal(choices()[1].props.disabled, true);
  choices()[1].props.onClick();
  assert.equal(choices()[1].props['aria-pressed'], false);
  choices()[2].props.onClick();

  const tree = view.render();
  assert.deepEqual(view.requested.slice(-2), ['/v1/admin/reports/earlier', '/v1/admin/reports/later']);
  assert.ok(tree.some((node) => node.type === 'p' && node.props.children === 'earlier text'));
  assert.ok(tree.some((node) => node.type === 'p' && node.props.children === 'later text'));
  assert.ok(tree.some((node) => node.type === 'span' && node.props.children === 'نامشخص'));
  assert.ok(tree.some((node) => node.type === 'span' && node.props.children === '47٪'));
});
