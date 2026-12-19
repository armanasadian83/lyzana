const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/data.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject });
const { createMockReport, ISSUE_CATALOG, getReportIssues, getIssueRadarData, isReportContentValid } = exportsObject;
const copy = (value) => JSON.parse(JSON.stringify(value));

test('new prototype reports carry three coherent issue percentages and issue-specific area scores', () => {
  for (const kind of ['skin', 'hair']) {
    const report = createMockReport(kind);
    assert.equal(report.schemaVersion, 2);
    assert.equal(report.summary.split('\n\n').length, 3);
    assert.match(report.summary, /آزمایشی/);
    assert.equal(isReportContentValid(report, kind), true);
    assert.equal(getReportIssues(report).length, 3);
    assert.ok(Buffer.byteLength(JSON.stringify({ report })) < 8192, 'The mobile document must fit the API JSON limit');
    for (const definition of ISSUE_CATALOG[kind]) {
      const metric = report.issues.find((item) => item.id === definition.id);
      const points = getIssueRadarData(report, definition.id);
      assert.equal(points.length, report.observations.length);
      assert.equal(metric.label, definition.label);
      assert.equal(metric.percentage, Math.round(points.reduce((sum, point) => sum + point.percentage, 0) / points.length));
      for (const point of points) assert.equal(point.percentage, report.observations.find((area) => area.areaId === point.areaId).issueScores[definition.id]);
    }
  }
});

test('unavailable issue scores stay distinct from zero and legacy reports are never relabelled', () => {
  const report = copy(createMockReport('skin'));
  report.issues[0].percentage = null;
  report.observations[0].issueScores.acne = null;
  report.observations[1].issueScores.acne = 0;
  assert.equal(isReportContentValid(report, 'skin'), true);
  assert.equal(getReportIssues(report)[0].percentage, null);
  assert.equal(getIssueRadarData(report, 'acne')[0].percentage, null);
  assert.equal(getIssueRadarData(report, 'acne')[1].percentage, 0);
  const legacy = copy(createMockReport('skin'));
  delete legacy.schemaVersion;
  delete legacy.issues;
  legacy.observations.forEach((observation) => { delete observation.issueScores; });
  const unchanged = copy(legacy);
  assert.equal(isReportContentValid(legacy, 'skin'), true);
  assert.equal(getReportIssues(legacy).length, 0);
  assert.equal(getIssueRadarData(legacy, 'acne').length, 0);
  assert.deepEqual(legacy, unchanged);
});

test('metric documents reject incomplete fields, duplicate or wrong-kind issues and invalid percentages', () => {
  const changes = [
    (report) => { delete report.issues; },
    (report) => { report.schemaVersion = 3; },
    (report) => { delete report.schemaVersion; },
    (report) => { report.issues[1] = report.issues[0]; },
    (report) => { report.issues[0].id = 'scalpVisibility'; },
    (report) => { report.issues[0].label = 'خشکی'; },
    (report) => { report.issues[0].percentage = 101; },
    (report) => { report.issues[0].percentage = -1; },
    (report) => { report.issues[0].percentage = '50'; },
    (report) => { report.issues[0].percentage = Number.NaN; },
    (report) => { delete report.observations[0].issueScores.acne; },
    (report) => { report.observations[0].issueScores.flaking = 1; },
    (report) => { report.observations[0].issueScores.acne = 100.1; },
    (report) => { report.observations[0].issueScores.acne = true; },
  ];
  for (const change of changes) {
    const report = copy(createMockReport('skin'));
    change(report);
    assert.equal(isReportContentValid(report, 'skin'), false, change.toString());
  }
});
