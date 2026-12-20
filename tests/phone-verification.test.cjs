const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '../src/screens/PhoneVerification.tsx');
const source = ts.createSourceFile(
  sourcePath,
  fs.readFileSync(sourcePath, 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const helperNames = new Set(['normalizeDigits', 'normalizePhone', 'readOtpInput']);
const helpers = source.statements
  .filter((statement) => (ts.isFunctionDeclaration(statement) && helperNames.has(statement.name?.text))
    || (ts.isVariableStatement(statement) && statement.declarationList.declarations.some(
      (declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === 'codeLength',
    )))
  .map((statement) => statement.getText(source))
  .join('\n');
const compiled = ts.transpileModule(helpers + '\nObject.assign(exports, { normalizeDigits, normalizePhone, readOtpInput });', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exportsUnderTest = {};
vm.runInNewContext(compiled, { exports: exportsUnderTest }, { filename: sourcePath });

test('normalizes local and international Iranian mobile numbers to E.164', () => {
  for (const phone of [
    '09123456789',
    '۰۹۱۲۳۴۵۶۷۸۹',
    '٠٩١٢٣٤٥٦٧٨٩',
    '+989123456789',
    '+۹۸۹۱۲۳۴۵۶۷۸۹',
    '  +98 (912) 345-6789  ',
    '00989123456789',
    '989123456789',
  ]) {
    assert.equal(exportsUnderTest.normalizePhone(phone), '+989123456789', phone);
  }
  assert.equal(exportsUnderTest.normalizePhone('09100000000'), '+989100000000');
});

test('rejects incomplete numbers, landlines, unsupported country codes, and malformed input', () => {
  for (const phone of [
    '',
    '+',
    '+98',
    '0912345678',
    '091234567890',
    '02112345678',
    '+1 555 123 4567',
    '++989123456789',
    '09123456789a',
  ]) {
    assert.equal(exportsUnderTest.normalizePhone(phone), null, phone);
  }
});

test('normalizes mixed Persian, Arabic-Indic, and ASCII OTP digits', () => {
  assert.equal(exportsUnderTest.normalizeDigits('۱٢3٤۵۶'), '123456');
});

test('preserves the typed digit script and keeps all six digits when a pasted code has separators', () => {
  const { normalizeDigits, readOtpInput } = exportsUnderTest;
  assert.equal(readOtpInput('12'), '12');
  assert.equal(readOtpInput('123 456'), '123456');
  assert.equal(readOtpInput('۱۲۳-٤۵۶۷'), '۱۲۳٤۵۶');
  assert.equal(normalizeDigits(readOtpInput(' ۱۲۳ - ٤۵۶ ')), '123456');
});
