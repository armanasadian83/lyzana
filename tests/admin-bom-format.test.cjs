const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.join(__dirname, '../admin/src/components/bom-format.ts');
const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const financial = {};
vm.runInNewContext(source, { exports: financial }, { filename });

test('BOM retains whole-account precision, signs, and sub-cent usage prices when formatting', () => {
  assert.equal(financial.bomMoney('99999999999999999999.123456780000'), '۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٫۱۲۳۴۵۶۷۸');
  assert.equal(financial.bomMoney('-0.000000000123'), '−۰٫۰۰۰۰۰۰۰۰۰۱۲۳');
  assert.equal(financial.bomMoney('0.000'), '۰');
});

test('the Tehran API log timestamp agrees with the ledger day across UTC midnight boundaries', () => {
  const timestamp = financial.bomTimestamp('2026-04-30T21:15:00Z');
  assert.ok(timestamp.includes(financial.bomDate('2026-05-01')));
  assert.ok(timestamp.includes('۰۰:۴۵'));
});
