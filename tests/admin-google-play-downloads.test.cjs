const assert = require('node:assert/strict');
const { File } = require('node:buffer');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '../admin/src/pages/BomGoogleDownloads.tsx');
const source = fs.readFileSync(sourcePath, 'utf8') + '\nexport { dailyPoints, monthlyPoints, decodeCsv };';
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const exportsForTest = {};
vm.runInNewContext(compiled, {
  exports: exportsForTest,
  require: (id) => id === '../components/bom-format' ? { bomMonth: (value) => value }
    : id === '../format' ? { number: String } : {},
  TextDecoder,
  TextEncoder,
}, { filename: sourcePath });
const { dailyPoints, monthlyPoints, decodeCsv } = exportsForTest;

test('daily install points retain reported zero and mark missing days across a month boundary', () => {
  const rows = [{ date: '2026-11-30', installs: 7 }, { date: '2026-12-01', installs: 0 }, { date: '2026-12-03', installs: 4 }];
  const points = dailyPoints(rows, '2026-12-03', 4);
  assert.deepEqual(Array.from(points, ({ key, total }) => [key, total]), [
    ['2026-11-30', 7], ['2026-12-01', 0], ['2026-12-02', null], ['2026-12-03', 4],
  ]);
});

test('monthly install totals keep days of coverage and handle leap years', () => {
  const rows = [{ date: '2024-02-29', installs: 12 }, { date: '2024-03-01', installs: 8 }, { date: '2024-03-03', installs: 0 }];
  const points = monthlyPoints(rows, '2024-03-03');
  assert.deepEqual(Array.from(points.slice(-3), ({ key, total, coverage }) => [key, total, coverage.days, coverage.expected]), [
    ['2024-01', null, 0, 31], ['2024-02', 12, 1, 29], ['2024-03', 8, 2, 3],
  ]);
});

test('Google Play CSV reads UTF-8 and BOM-marked UTF-16 in either byte order', async () => {
  const csv = 'Date,Package Name,Daily User Installs\r\n2026-12-01,app.lyzana.qa,7\r\n';
  const le = Buffer.from(csv, 'utf16le');
  const be = Buffer.from(le).swap16();
  const inputs = [Buffer.from(csv), Buffer.concat([Buffer.from([0xff, 0xfe]), le]), Buffer.concat([Buffer.from([0xfe, 0xff]), be])];
  for (const contents of inputs) assert.equal(await decodeCsv(new File([contents], 'installs.csv')), csv);
  await assert.rejects(decodeCsv(new File([Buffer.from([0xf5])], 'invalid.csv')));
  await assert.rejects(decodeCsv(new File([Buffer.alloc(512 * 1024 + 1)], 'too-large.csv')));
});
