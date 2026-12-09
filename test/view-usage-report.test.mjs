// The summary's findings part: none triggered, the cap, the not-evaluated line and the negligible-saving label.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summaryText } from '../template/shared-skills/view-usage/lib/report.mjs';

const zero = { input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, total: 0 };
const usage = (findings, notTriggered = []) => ({
  meta: { projectsDir: '/x', filesRead: 1, linksSkipped: 0, firstCall: null, lastCall: null, windowDays: 0, daysWithCalls: 0, generatedAt: 't', pricesAsOf: 'd', rulesVersion: 'v' },
  totals: { sessions: 0, calls: 0, tokens: zero, costUsd: 0, unpricedCalls: 0, subagentTokenShare: 0 },
  findings, findingsNotTriggered: notTriggered, badInput: [],
});
const finding = (rank, saving = 1) => ({
  rank, id: `R${String(rank).padStart(2, '0')}-x`, estimatedSavingUsd: saving, savingKind: 'upper bound', huge: false,
  safeToApply: false, fix: 'Do a thing.', evidence: {},
});
const opts = { top: null, filters: { since: null, until: null, sinceBy: 'call', project: null, sessionIds: [], labels: 'none' }, outDir: null };
const notEvaluated = { id: 'R01-top-tier-main', evidence: { unpricedTopTier: true } };
const lines = (u, o = opts) => summaryText(u, o).split('\n');

test('no finding triggered: the summary says none triggered, and nothing says more', () => {
  const l = lines(usage([]));
  assert.ok(l.includes('  none triggered'));
  assert.ok(!l.some((x) => /more in review\.md/.test(x)));
});

test('three findings: all three are listed, with no none-triggered line', () => {
  const l = lines(usage([finding(1), finding(2), finding(3)]));
  assert.equal(l.filter((x) => /^ {2}\d+\. /.test(x)).length, 3);
  assert.ok(!l.includes('  none triggered'));
  assert.ok(!l.some((x) => /more in review\.md/.test(x)));
});

test('twelve findings with the cap of ten: ten are listed and the summary says 2 more in review.md', () => {
  const all = Array.from({ length: 12 }, (_, i) => finding(i + 1));
  const l = lines(usage(all));
  assert.equal(l.filter((x) => /^ {2}\d+\. /.test(x)).length, 10);
  assert.ok(l.includes('  2 more in review.md'));
});

test('no finding but a not-evaluated line: none triggered and the not-evaluated line both appear', () => {
  const l = lines(usage([], [notEvaluated]));
  assert.ok(l.includes('  none triggered'));
  assert.ok(l.includes('R01 not evaluated: no price for the top-tier model(s).'));
});

test('findings and a not-evaluated line: the findings are listed, the not-evaluated line follows them', () => {
  const l = lines(usage([finding(1), finding(2)], [notEvaluated]));
  assert.ok(!l.includes('  none triggered'));
  const at = l.indexOf('R01 not evaluated: no price for the top-tier model(s).');
  assert.ok(at > l.findIndex((x) => /^ {2}2\. /.test(x)));
});

test('a saving that rounds to 0.00 reads "saving under $0.01" in the summary', () => {
  const l = lines(usage([finding(1, 0.002)]));
  assert.ok(l.some((x) => x.includes('saving under $0.01')));
  assert.ok(!l.some((x) => x.includes('saves about')));
});

test('a saving of exactly zero reads $0.00; under half a cent reads under $0.01; otherwise two decimals', () => {
  assert.ok(lines(usage([finding(1, 0)])).some((x) => x.includes('saves about $0.00')));
  assert.ok(lines(usage([finding(1, 0.0001)])).some((x) => x.includes('saving under $0.01')));
  assert.ok(lines(usage([finding(1, 0.5)])).some((x) => x.includes('saves about $0.50')));
  assert.ok(lines(usage([finding(1, 0.005)])).some((x) => x.includes('saves about $0.01')));
});

test('a saving under a cent with a low figure: the line says saving under $0.01 and gives no low figure', () => {
  const f = { ...finding(1, 0.002), savingLowUsd: 0.001 };
  const line = lines(usage([f])).find((x) => x.includes('R01-x'));
  assert.ok(line.includes('saving under $0.01'));
  assert.ok(!line.includes('(low'));
});

test('money has thousands separators; an amount under half a cent and a low figure under half a cent print as said', () => {
  const big = usage([]);
  big.totals.costUsd = 1234.56;
  big.totals.calls = 12646;
  const l = lines(big);
  assert.ok(l.some((x) => x.includes('Estimated cost: $1,234.56')));
  assert.ok(l.some((x) => x.includes('Calls: 12,646')));
  const f = { ...finding(1, 0.001), savingLowUsd: 0.002 };
  const line = lines(usage([f])).find((x) => x.includes('R01-x'));
  assert.ok(line.includes('saving under $0.01'));
  assert.ok(!line.includes('(low'));
  const g = { ...finding(1, 2), savingLowUsd: 0.001 };
  const line2 = lines(usage([g])).find((x) => x.includes('R01-x'));
  assert.ok(line2.includes('saves about $2.00'));
  assert.ok(!line2.includes('(low'));
});

test('the unread-files line appears in the summary when some transcripts were not read, and not otherwise', () => {
  const u = usage([]);
  u.meta.transcriptFilesNotRead = 10;
  assert.ok(lines(u).includes('10 transcript files under session folders were not read (unknown layout)'));
  u.meta.transcriptFilesNotRead = 0;
  assert.ok(!lines(u).some((x) => x.includes('not read (unknown layout)')));
});

test('the unread line takes the plural helper: one file was, three files were', () => {
  const one = usage([]);
  one.meta.transcriptFilesNotRead = 1;
  assert.ok(lines(one).includes('1 transcript file under session folders was not read (unknown layout)'));
  const three = usage([]);
  three.meta.transcriptFilesNotRead = 3;
  assert.ok(lines(three).includes('3 transcript files under session folders were not read (unknown layout)'));
});
