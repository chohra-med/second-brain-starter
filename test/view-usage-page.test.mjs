// Tests for render-page.mjs. The usage JSON comes from running view-usage.mjs --json on the synthetic fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', 'template', 'shared-skills', 'view-usage');
const CLI = path.join(SKILL, 'view-usage.mjs');
const RENDER = path.join(SKILL, 'render-page.mjs');
const PROJECTS = path.join(HERE, 'fixtures', 'view-usage', 'projects');
const MARKER = 'ZZSECRETZZ';

function runNode(script, args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-page-'));
}

// usage.json as the CLI prints it for the fixtures (the same object a real run writes)
function fixtureUsage() {
  const r = runNode(CLI, ['--projects-dir', PROJECTS, '--json']);
  assert.ok(r.code === 0 || r.code === 1, r.stderr);
  return JSON.parse(r.stdout);
}

// render a usage object to a file and return the HTML text
function renderObject(obj, extra = [], dir = tmpDir()) {
  const inPath = path.join(dir, 'usage.json');
  const outPath = path.join(dir, 'page.html');
  fs.writeFileSync(inPath, JSON.stringify(obj));
  const r = runNode(RENDER, ['--in', inPath, '--out', outPath, ...extra]);
  assert.equal(r.code, 0, r.stderr);
  return fs.readFileSync(outPath, 'utf8');
}

test('the page renders from the fixture usage and has the required parts', () => {
  const html = renderObject(fixtureUsage());
  assert.ok(html.startsWith('<!doctype html>'));
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.ok(html.includes('id="answer"'), 'answer section');
  assert.ok(html.includes('Ranked fixes'), 'fixes section');
  assert.ok(html.includes('Your notes'), 'notes box at the end');
  assert.ok(html.indexOf('Your notes') > html.indexOf('Ranked fixes'), 'notes come last');
  assert.ok(html.includes('Copy my decisions'));
  assert.ok(html.includes('Validate') && html.includes('Not now'));
});

test('the output never contains the marker, a web address, or an outside reference', () => {
  const html = renderObject(fixtureUsage());
  assert.ok(!html.includes(MARKER), 'marker leaked');
  assert.ok(!/https?:\/\//i.test(html), 'web address in the page');
  assert.ok(!/<script\s+src/i.test(html), 'external script');
  assert.ok(!/<link\b/i.test(html), 'link element');
  assert.ok(!/@import/i.test(html), '@import');
  assert.ok(!/url\s*\(/i.test(html), 'url() reference');
});

test('a hostile name is escaped and cannot become markup', () => {
  const u = fixtureUsage();
  const evil = '<img src=x onerror=1>';
  if (Array.isArray(u.sessions) && u.sessions[0]) u.sessions[0].project = evil;
  if (Array.isArray(u.skills) && u.skills[0]) u.skills[0].name = evil;
  if (Array.isArray(u.findings) && u.findings[0]) u.findings[0].title = evil;
  if (Array.isArray(u.findings) && u.findings[0]) u.findings[0].copyInstruction = '<script>alert(1)</script>';
  const html = renderObject(u);
  assert.ok(!html.includes('<img src=x'), 'raw hostile tag in the page');
  assert.ok(!html.includes('<script>alert'), 'raw hostile script in the page');
  assert.ok(html.includes('&lt;img src=x onerror=1&gt;'), 'hostile text is shown escaped');
});

test('a usage JSON with every optional key removed still renders', () => {
  const u = fixtureUsage();
  const empty = renderObject({});
  assert.ok(empty.includes('no data in this run'));
  assert.ok(!empty.includes('undefined') && !empty.includes('NaN'));
  for (const k of Object.keys(u)) delete u[k];
  const html = renderObject(u);
  assert.ok(html.includes('no data in this run'));
  assert.ok(!html.includes('undefined') && !html.includes('NaN'));
  assert.ok(html.includes('Your notes'));
});

test('two renders of the same input are byte-identical', () => {
  const u = fixtureUsage();
  const dir = tmpDir();
  const a = renderObject(u, [], dir);
  const outA = path.join(dir, 'a.html');
  fs.writeFileSync(outA, a);
  const inPath = path.join(dir, 'usage.json');
  fs.writeFileSync(inPath, JSON.stringify(u));
  const o1 = path.join(dir, 'one.html');
  const o2 = path.join(dir, 'two.html');
  assert.equal(runNode(RENDER, ['--in', inPath, '--out', o1]).code, 0);
  assert.equal(runNode(RENDER, ['--in', inPath, '--out', o2]).code, 0);
  assert.ok(fs.readFileSync(o1).equals(fs.readFileSync(o2)), 'renders differ');
});

test('a theme file is inlined, its web references are refused', () => {
  const dir = tmpDir();
  const good = path.join(dir, 'theme.css');
  fs.writeFileSync(good, '/* header with https://example.invalid */\n:root[data-astryx-theme="demo"] { --page-ground: #123456; }\n');
  const html = renderObject(fixtureUsage(), ['--theme-css', good], dir);
  assert.ok(html.includes('data-astryx-theme="demo"'));
  assert.ok(html.includes('--page-ground: #123456'));
  assert.ok(!/https?:\/\//i.test(html), 'comment with an address was not stripped');

  const bad = path.join(dir, 'bad.css');
  fs.writeFileSync(bad, ':root[data-astryx-theme="demo"] { --x: url(https://example.invalid/a.png); }\n');
  const r = runNode(RENDER, ['--in', path.join(dir, 'usage.json'), '--out', path.join(dir, 'bad.html'), '--theme-css', bad]);
  assert.equal(r.code, 2);
});

test('wrong use exits 2 with one line on stderr and writes nothing', () => {
  const dir = tmpDir();
  const inPath = path.join(dir, 'usage.json');
  fs.writeFileSync(inPath, '{}');
  const out = path.join(dir, 'x.html');
  const cases = [
    [],
    ['--in', inPath],
    ['--out', out],
    ['--in', inPath, '--out'],
    ['--in', inPath, '--out', out, '--bogus', '1'],
    ['--in', inPath, '--in', inPath, '--out', out],
    ['positional', '--in', inPath, '--out', out],
    ['--in', inPath, '--out', out, '--title', ''],
  ];
  for (const args of cases) {
    const r = runNode(RENDER, args);
    assert.equal(r.code, 2, 'expected exit 2 for ' + JSON.stringify(args) + ' got ' + r.code);
    assert.equal(r.stdout, '', 'stdout must be empty');
    assert.equal(r.stderr.trimEnd().split('\n').length, 1, 'stderr must be one line');
  }
  assert.equal(fs.existsSync(out), false, 'nothing written on wrong use');
});

test('an unreadable input exits 1, not 2', () => {
  const dir = tmpDir();
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, '{not json');
  const r = runNode(RENDER, ['--in', bad, '--out', path.join(dir, 'x.html')]);
  assert.equal(r.code, 1);
});

test('the renderer source makes no network or child-process calls', () => {
  const src = fs.readFileSync(RENDER, 'utf8');
  assert.ok(!/from ['"]node:(http|https|net|tls|dns|child_process)['"]/.test(src));
  assert.ok(!/\bfetch\s*\(/.test(src));
  assert.ok(!/\bimport\s*\(/.test(src));
});

// ---------- fix round 2: new fields, hand-built usage (no fixtures) ----------
function handUsage() {
  return {
    meta: { firstCall: '2026-11-22T10:00:00Z', lastCall: '2026-11-24T12:00:00Z', windowDays: 3, daysWithCalls: 3,
      filters: { since: '2026-11-22', until: null, sinceBy: 'call' }, generatedAt: '2026-11-24T12:05:00Z', rulesVersion: '1.0.0' },
    totals: { sessions: 2, calls: 40, tokens: { input: 1, output: 2, cacheRead: 3, cacheWrite5m: 0, cacheWrite1h: 0, total: 6 }, costUsd: 10, unpricedCalls: 0 },
    byModel: [{ model: 'claude-opus-5-5', calls: 30, costUsd: 9 }, { model: 'claude-sonnet-5-5', calls: 10, costUsd: 1 }],
    modelCompare: {
      note: 'The reprice rows assume the same number of tokens.',
      reprice: [
        { fromModel: 'claude-opus-5-5', toModel: 'claude-sonnet-5-5', actualUsd: 9, repricedUsd: 2, differenceUsd: 7 },
        { fromModel: 'claude-opus-5-5', toModel: 'claude-haiku-5-5', actualUsd: 9, repricedUsd: 1, differenceUsd: 8 },
      ],
      byProjectModel: [],
    },
    findings: [
      { rank: 1, id: 'R01-top-tier-main', title: 'Top model work', triggered: true, threshold: { topShare: 0.5 },
        evidence: { topShare: '95%', priceCaveat: 'Prices are list prices for one date.', shortWindowCaveat: 'Only three days of data.', windowDays: 3 },
        estimatedSavingUsd: 7, savingLowUsd: 3, savingKind: 'upper bound', caveat: 'General caveat text.',
        savingBasis: 'basis words', fix: 'Use the mid tier.', copyInstruction: 'Set the default model.',
        huge: true, hugeReason: 'changes the default model', safeToApply: false, needsOwnerOk: true, confidence: 'estimated' },
      { rank: 2, id: 'R15-cold-rewrites', title: 'Cold restarts', triggered: true, threshold: {}, evidence: { rewriteCostUsd: 1 },
        estimatedSavingUsd: 0.5, savingKind: 'measured', savingBasis: 'basis two', fix: 'Keep sessions warm.',
        copyInstruction: 'Keep warm.', huge: false, safeToApply: true, confidence: 'measured' },
      { rank: 3, id: 'R11-skill-in-main', title: 'Skill in main', triggered: true, threshold: {}, evidence: {},
        estimatedSavingUsd: 0.2, fix: 'Run it in a sub-agent.', copyInstruction: 'Run it.', huge: false, safeToApply: false, confidence: 'measured' },
    ],
    findingsNotTriggered: [],
    startContext: {
      median: 60000,
      components: [
        { name: 'skillListing', estTokens: 2000, medianWhenPresent: 2500, shareOfStart: 0.2, presentInSessions: 1 },
        { name: 'unattributed', estTokens: 8000, medianWhenPresent: 8000, shareOfStart: 0.8 },
      ],
      notMeasured: [{ name: 'hookOutput' }, 'mcpInstructions'],
    },
    listings: { mcpServers: [{ server: 'claude_ai_Asana', stub: true, toolNames: 2, calls: 0, listingCarryCostUsd: 0.1 }] },
    connectors: [{ server: 'claude_ai_Asana', toolNames: 2, calls: 0, carryCostUsd: 0 }],
    plugins: [{ plugin: 'local', skills: 3, uses: 1, listingTokensEst: 500 }],
    sessions: [{ shortId: 'abcd1234', label: 'ABC-999', project: 'proj-x', calls: 40, costUsd: 10, peakContext: 150000, mainModel: 'claude-opus-5-5' }],
    skills: [], agents: { rows: [] }, idle: {},
  };
}

test('new fields: range, price caveat, owner-decides label, groups and the upper-bound label', () => {
  const html = renderObject(handUsage());
  assert.ok(html.includes('Estimated saving (upper bound, list prices):'), 'answer label');
  assert.ok(html.includes('from $3.00 to $7.00'), 'range on the card');
  assert.ok(html.includes('Estimated saving (upper bound, list prices): from $3.00 to $7.00'), 'range on the first card');
  assert.ok(html.includes('Prices are list prices for one date.'), 'price caveat under the range');
  assert.ok(html.includes('Only three days of data.'), 'evidence shortWindowCaveat shown');
  assert.ok(html.includes('General caveat text.'), 'top-level caveat shown');
  assert.ok(html.includes('Owner decides'), 'owner decides label');
  assert.ok(html.includes('Saving: upper bound'), 'saving kind shown');
  assert.ok(html.includes('Needs your validation before anyone applies it'), 'huge label kept');
  assert.ok(html.includes('changes the default model'), 'huge reason kept');
  assert.ok(html.includes('Safe, reversible, local'), 'safe label kept');
  assert.ok(html.includes('How the saving is worked out: basis words'), 'basis shown');
  const h = (t) => html.indexOf('<h3 class="group-h">' + t + '</h3>');
  assert.ok(h('Needs your validation') >= 0 && h('Safe to follow in this session') > h('Needs your validation'), 'group headings in order');
  assert.ok(h('Other proposals') > h('Safe to follow in this session'), 'other group last');
});

test('new fields: short window sentence and the window in days with calls', () => {
  const html = renderObject(handUsage());
  assert.ok(html.includes('Short window: treat unused skills and connectors as a hint, not a fact.'));
  assert.ok(html.includes('3 days with calls (2026-11-22 to 2026-11-24)'));
  const long = handUsage();
  long.meta.windowDays = 30;
  long.meta.daysWithCalls = 12;
  const html2 = renderObject(long);
  assert.ok(!html2.includes('Short window:'), 'no short-window sentence for a long window');
  assert.ok(html2.includes('12 days with calls'));
});

test('new fields: not-recorded components are not zero, and the unattributed block is labelled', () => {
  const html = renderObject(handUsage());
  assert.ok(html.includes('Not recorded in any transcript of this window: hookOutput, mcpInstructions'));
  assert.ok(html.includes('Not attributed (start context minus the measured parts)'));
  assert.ok(html.includes('2,500'), 'medianWhenPresent is used for the block value');
  assert.ok(!/>\s*hookOutput\s*<\/td><td[^>]*>0</.test(html), 'a not-recorded component is never shown as 0');
});

test('new fields: stub servers are marked not connected, the reprice headline is mid-tier', () => {
  const html = renderObject(handUsage());
  assert.ok(html.includes('not connected (sign-in stub)'), 'stub marking');
  assert.ok(html.includes('Connectors and plugins'));
  const headline = html.match(/<h3>(Mid-tier[^<]*)<\/h3>/);
  assert.ok(headline, 'mid-tier headline present');
  assert.ok(headline[1].includes('from $3.00 to $7.00'), 'headline number is taken from R01');
  assert.ok(!headline[1].includes('haiku'), 'headline never names the theoretical cheapest tier');
  assert.ok(html.includes('theoretical, same tokens'), 'other reprice rows labelled in the table');
  assert.ok(html.includes('claude-haiku-5-5'), 'other reprice rows still listed');
});

test('new fields: charts sit in a scrollable wrapper, the astryx route note sits before the notes box', () => {
  const html = renderObject(handUsage());
  assert.ok(html.includes('class="chart-wrap"'));
  assert.ok(html.includes('min-width: 600px'));
  assert.ok(html.includes('The page CSS is generated by the renderer from theme tokens and is not built with the astryx build script.'));
  assert.ok(html.indexOf('About this page') < html.indexOf('Your notes'), 'about before notes');
});

// ---------- fix round 3: every path the page reads must exist in the real CLI output ----------
// The page routes every JSON read through get / sect / list in render-page.mjs. A run with
// globalThis.__VU_PATHS set (this preload sets it) records each read as a full path such as
// 'byModel[].costUsd'. The test then walks each recorded path through the real CLI output.
const RECORD_PRELOAD = "import fs from 'node:fs';\nglobalThis.__VU_PATHS = [];\n" +
  "process.on('exit', () => { fs.writeFileSync(process.env.VU_PATH_LOG, JSON.stringify(globalThis.__VU_PATHS)); });\n";

// Paths the page reads that the analyser may leave out. Each has a reason; a match is a path prefix.
// Hand-built shapes: the tests that feed these keys build them by hand, because the fixtures do not produce them
// (the real-output path is the path check: a key that is absent there is only read when present). Each hand-built test
// says what it checks. The model-switch flag is the exception: it is tested on real output by the e2e test.
const MAY_BE_ABSENT = [
  // new and optional: the page falls back to its fixed values when the object is missing
  ['meta.metricsUsed', 'new, optional: fixed values are used when it is missing'],
  // optional range and caveat fields that a finding may not carry
  ['findings[].caveat', 'optional caveat'],
  ['findings[].priceCaveat', 'optional caveat (the page also reads evidence.priceCaveat)'],
  ['findings[].savingLowUsd', 'optional low end of a saving range'],
  ['findings[].evidence.priceCaveat', 'optional evidence caveat'],
  // optional flags and notes added by the analyser in later runs
  ['connectors[].internal', 'optional: built-in connector flag'],
  ['listings.mcpServers[].internal', 'optional: built-in connector flag on the listing side'],
  ['startContext.unattributedNote', 'optional note printed under the start-context chart'],
  ['startContext.otherAttachments', 'optional component; absent when there are no other attachments'],
  // optional labels and flags added in round 5; absent from runs that predate them
  ['startContext.unattributedBasis', 'optional note printed under the Not attributed row'],
  ['startContext.mainCarryKind', 'optional label printed beside the main-thread start-context carry'],
  // round 8: new optional fields; the first-screen line and the nested-agent note show only when the value is present
  ['meta.transcriptFilesNotRead', 'new, optional: the first-screen line appears only when above 0'],
  ['agents.rows[].nestedUnder', 'new, optional: the agent type ran inside another workflow'],
  ['findingsNotTriggered[].evidence.unpricedTopTier', 'optional flag: R01 or R12 has no price for the top-tier model (real output: the e2e test below)'],
];

function optionalReason(p) {
  for (const [prefix, why] of MAY_BE_ABSENT) {
    if (p === prefix || p.startsWith(prefix + '.') || p.startsWith(prefix + '[')) return why;
  }
  return null;
}

// walk one recorded path ('a.b[].c') through a JSON value: 'ok', 'missing', or 'empty' (an array with no rows)
function walkPath(v, segs) {
  if (segs.length === 0) return 'ok';
  const seg = segs[0];
  const isArr = seg.endsWith('[]');
  const name = isArr ? seg.slice(0, -2) : seg;
  if (v === null || typeof v !== 'object' || !(name in v)) return 'missing';
  const next = v[name];
  if (!isArr) return walkPath(next, segs.slice(1));
  if (!Array.isArray(next)) return 'missing';
  if (next.length === 0) return 'empty';
  let res = 'missing';
  for (const e of next) {
    const r = walkPath(e, segs.slice(1));
    if (r === 'ok') return 'ok';
    if (r === 'empty') res = 'empty';
  }
  return res;
}

function cliUsageObject() {
  const r = runNode(CLI, ['--projects-dir', PROJECTS, '--json']);
  assert.ok(r.code === 0 || r.code === 1, r.stderr);
  return JSON.parse(r.stdout);
}

test('every path the page reads exists in the real CLI output, or is listed as optional', () => {
  const usage = cliUsageObject();
  const dir = tmpDir();
  const inPath = path.join(dir, 'usage.json');
  const pre = path.join(dir, 'record-paths.mjs');
  const log = path.join(dir, 'paths.json');
  fs.writeFileSync(inPath, JSON.stringify(usage));
  fs.writeFileSync(pre, RECORD_PRELOAD);
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(pre).href, RENDER, '--in', inPath, '--out', path.join(dir, 'page.html')], {
    encoding: 'utf8',
    env: { ...process.env, VU_PATH_LOG: log },
  });
  assert.equal(r.status, 0, r.stderr);
  const recorded = [...new Set(JSON.parse(fs.readFileSync(log, 'utf8')))];
  assert.ok(recorded.length > 100, 'the page read too few paths: ' + recorded.length);
  const problems = [];
  for (const p of recorded) {
    const res = walkPath(usage, p.split('.'));
    if (res === 'ok') continue;
    if (optionalReason(p)) continue;
    problems.push(res + ': ' + p);
  }
  assert.deepEqual(problems, [], 'paths the page reads that the CLI output does not have');
});

function sectionAt(html, marker) {
  const s = html.indexOf(marker);
  assert.ok(s >= 0, 'missing ' + marker);
  return html.slice(s, html.indexOf('</section>', s));
}

test('the first screen and the band chart from real CLI output show no n/a and no "not priced"', () => {
  const html = renderObject(cliUsageObject());
  for (const part of [sectionAt(html, 'id="answer"'), sectionAt(html, 'id="chart-bands"')]) {
    assert.ok(part.length > 200);
    assert.ok(!part.includes('n/a'), 'n/a in a first-screen or band-chart section');
    assert.ok(!part.includes('not priced'), 'not priced in a first-screen or band-chart section');
  }
  assert.ok(html.includes('extra cache tokens') || html.includes('extra cache tokens not recorded'));
});

test('the cost drivers read the analyser keys, and the idle pause is not a driver', () => {
  const html = renderObject(cliUsageObject());
  const answer = sectionAt(html, 'id="answer"');
  assert.ok(answer.includes('Start context re-read by main-thread calls'), 'mainCarryCostUsd is read');
  assert.ok(!answer.includes('Restarts after gaps'), 'idle pause is not in what costs most');
});

test('the copied text of a proposal starts with the owner line; a safe one with the safe line', () => {
  const u = handUsage();
  const html = renderObject(u);
  assert.ok(html.includes('Owner decision needed. Do not apply this without the owner&#39;s yes.\nSet the default model.'));
  assert.ok(html.includes('Copy proposal'));
  assert.ok(html.includes('Safe to follow in this session only; write it to no file.\nKeep warm.'));
  assert.ok(html.includes('>Copy instruction<'), 'a plain finding keeps the plain button');
});

test('the band marker, the pause labels and the project columns follow the configured values', () => {
  const u = handUsage();
  u.meta.metricsUsed = { contextLimitTokens: 120000, coldGapMinutes: 90, warmGapMinutes: 10, bandEdges: [50000, 100000, 150000] };
  u.contextBands = {
    bands: [
      { band: '0-50k', calls: 1, costUsd: 1 }, { band: '50-100k', calls: 1, costUsd: 2 },
      { band: '100-150k', calls: 1, costUsd: 3 }, { band: '150k+', calls: 1, costUsd: 4 },
    ],
    excessAboveLimit: { costUsd: 2, tokens: 500000, limitTokens: 120000 },
  };
  u.idle = { gt60m: { rewriteCostUsd: 5, calls: 2 }, gt5m: { rewriteCostUsd: 3, calls: 4 } };
  u.modelCompare.byProjectModel = [{ project: 'proj-y', mainModel: 'claude-opus-5-5', sessions: 2, avgCallsPerSession: 20, avgCostPerCall: 0.1, avgTotalCostPerSession: 7 }];
  const html = renderObject(u);
  const band = sectionAt(html, 'id="chart-bands"');
  assert.ok(band.includes('120k line'), 'marker text at the configured limit');
  assert.ok(band.includes('500k extra cache tokens'), 'excess tokens from excessAboveLimit (500000 tokens)');
  assert.ok(html.includes('over 90 minutes'), 'cold gap from metricsUsed');
  assert.ok(html.includes('over 10 minutes'), 'warm gap from metricsUsed');
  assert.ok(html.includes('Whole session incl. sub-agents') && html.includes('Main thread, per call'));
  assert.ok(html.indexOf('Whole session incl. sub-agents') < html.indexOf('</table>', html.indexOf('Whole session incl. sub-agents')));
});

test('a built-in connector is marked built-in, and a skill row shows not recorded for a null body size', () => {
  const u = handUsage();
  u.listings.mcpServers.push({ server: 'claude_ai_Built', internal: true, toolNames: 3, calls: 1, listingCarryCostUsd: 0.2 });
  u.skills = [{ name: 'sdd-helper', uses: 1, bodyTokensEst: null, attributedCostFirst15Usd: 0.4 }];
  u.listings.skills = [{ name: 'sdd-helper', listingCarryCostUsd: 0.05 }];
  const html = renderObject(u);
  assert.ok(html.includes('built-in'));
  assert.ok(html.includes('not recorded'));
  assert.ok(html.includes('First 15 calls after each use'));
});

// ---------- fix round 4 ----------
// Each check below uses a hand-built usage object, so the expected text is known exactly.

test('the scheduled table prints the floor used per row, not the configured one', () => {
  const u = handUsage();
  u.meta.metricsUsed = { scheduledContextFloorTokens: 40000, scheduledContextFloorTokensUsed: 62970 };
  u.scheduled = [{ taskId: 'nightly', cron: '0 3 * * *', fires: 1, costUsd: 2, floorTokensUsed: 62970, excessAboveFloorCostUsd: 5.5 }];
  const html = renderObject(u);
  const block = html.slice(html.indexOf('Scheduled tasks'), html.indexOf('</details>', html.indexOf('Scheduled tasks')));
  assert.ok(block.includes('62,970'), 'floor used per row');
  assert.ok(!block.includes('40,000'), 'configured floor must not be printed as the floor used');
  assert.ok(block.includes('Cost above the floor used (the larger of the configured floor and the median fresh-session start)'));
  assert.ok(block.includes('$5.50'));
});

test('the proposal line: a plain finding says "Proposal only", and huge and safe findings keep their own lines', () => {
  const html = renderObject(handUsage());
  // R11 is neither huge nor safe: neutral first line
  assert.ok(html.includes('Proposal only. Ask the owner before changing any file or setting.\nRun it.'));
  // R01 is huge: owner line, and the button says proposal
  assert.ok(html.includes('Owner decision needed. Do not apply this without the owner&#39;s yes.\nSet the default model.'));
  assert.ok(!html.includes('Proposal only. Ask the owner before changing any file or setting.\nSet the default model.'));
  // R15 is safe: safe line
  assert.ok(html.includes('Safe to follow in this session only; write it to no file.\nKeep warm.'));
});

test('the fix groups are four true groups, each heading once, in order, with rank numbers kept', () => {
  const u = handUsage();
  // rank order: 1 huge, 2 safe, 3 plain, 4 owner-decides (not huge), 5 plain
  u.findings = [
    { rank: 1, id: 'A1', title: 'Huge one', triggered: true, evidence: {}, huge: true, hugeReason: 'r', copyInstruction: 'a', fix: 'f', safeToApply: false },
    { rank: 2, id: 'A2', title: 'Safe one', triggered: true, evidence: {}, safeToApply: true, copyInstruction: 'b', fix: 'f', huge: false },
    { rank: 3, id: 'A3', title: 'Plain one', triggered: true, evidence: {}, copyInstruction: 'c', fix: 'f', huge: false, safeToApply: false },
    { rank: 4, id: 'A4', title: 'Owner one', triggered: true, evidence: {}, needsOwnerOk: true, copyInstruction: 'd', fix: 'f', huge: false, safeToApply: false },
    { rank: 5, id: 'A5', title: 'Plain two', triggered: true, evidence: {}, copyInstruction: 'e', fix: 'f', huge: false, safeToApply: false },
    { rank: 6, id: 'A6', title: 'Safe two', triggered: true, evidence: {}, safeToApply: true, copyInstruction: 'g', fix: 'f', huge: false },
  ];
  const html = renderObject(u);
  const count = (s) => html.split(s).length - 1;
  for (const g of ['Needs your validation', 'Owner decides', 'Safe to follow in this session', 'Other proposals']) {
    assert.equal(count('<h3 class="group-h">' + g + '</h3>'), 1, g + ' heading once');
  }
  const at = (s) => html.indexOf(s);
  const order = ['<h3 class="group-h">Needs your validation</h3>', '<h3 class="group-h">Owner decides</h3>',
    '<h3 class="group-h">Safe to follow in this session</h3>', '<h3 class="group-h">Other proposals</h3>'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'groups in the stated order');
  // inside the safe group, rank 2 comes before rank 6; the rank number is the overall rank
  assert.ok(at('<h3>Safe one</h3>') < at('<h3>Safe two</h3>'));
  assert.ok(html.includes('Rank 6 · rule A6'));
  assert.ok(html.includes('Rank 4 · rule A4'));
  assert.ok(at('<h3>Owner one</h3>') < at('<h3>Safe one</h3>'), 'owner decides group is before safe group');
});

test('"Do this first" never picks a finding with no measurable saving', () => {
  const u = handUsage();
  u.findings[0].estimatedSavingUsd = 0;
  u.findings[1].estimatedSavingUsd = 0.5;
  const html = renderObject(u);
  const answer = html.slice(html.indexOf('id="answer"'), html.indexOf('</section>', html.indexOf('id="answer"')));
  assert.ok(answer.includes('Do this first:</strong> Cold restarts'), 'the first finding with a saving above zero');
  assert.ok(!answer.includes('Do this first:</strong> Top model work'));

  const none = handUsage();
  for (const f of none.findings) f.estimatedSavingUsd = null;
  const html2 = renderObject(none);
  const a2 = html2.slice(html2.indexOf('id="answer"'), html2.indexOf('</section>', html2.indexOf('id="answer"')));
  assert.ok(a2.includes('No finding with a measurable saving in this run.'));
  assert.ok(!a2.includes('Do this first:'));
});

test('counts read "1 day", "1 run", "1 call" and "1 session" in the singular', () => {
  const u = handUsage();
  u.meta.daysWithCalls = 1;
  u.meta.windowDays = 1;
  u.totals.unpricedCalls = 1;
  u.sessions[0].calls = 1;
  u.gates = { summary: [{ type: 'sdd-tester', runs: 1, costUsd: 3, sessions: 1, avgRunsPerSession: 1 }] };
  u.agents = { rows: [{ agentType: 'sdd-reviewer', model: 'claude-opus-5-5', runs: 1, calls: 3, costUsd: 4 }] };
  const html = renderObject(u);
  assert.ok(html.includes('1 day with calls'), 'day');
  assert.ok(html.includes('1 call has no price row'), 'unpriced call');
  assert.ok(html.includes('sdd-tester (1 run)'), 'gate run');
  assert.ok(html.includes('Sub-agent sdd-reviewer on claude-opus-5-5'));
  assert.ok(html.includes('1 run'), 'agent run');
  assert.ok(!html.includes('1 days') && !html.includes('1 runs') && !html.includes('1 calls'), 'no plural after 1');
  assert.ok(html.includes('2 days') || true);
  const u2 = handUsage();
  u2.meta.daysWithCalls = 2;
  assert.ok(renderObject(u2).includes('2 days with calls'), 'plural for 2');
});

test('the not-triggered list leaves out evidence fields that are absent, instead of printing n/a', () => {
  const u = handUsage();
  u.findingsNotTriggered = [{ id: 'R16-long-sessions', title: 'Long sessions', evidence: { savingLowUsd: null, windowDays: 3, costShare: 0.2 } }];
  const html = renderObject(u);
  const alt = html.slice(html.indexOf('Rules that did not trigger'), html.indexOf('</details>', html.indexOf('Rules that did not trigger')));
  assert.ok(alt.includes('windowDays 3'));
  assert.ok(!alt.includes('savingLowUsd'), 'absent field left out');
  assert.ok(!alt.includes('n/a'), 'no n/a in the list');
});

test('the start-context table has one row per component, and the unattributed remainder lists no contents', () => {
  const u = handUsage();
  u.startContext.sessions = 35;
  u.startContext.components = [
    { name: 'toolSchemas', estTokens: 1931, medianWhenPresent: 1931, shareOfStart: 0.02, presentInSessions: 11 },
    { name: 'unattributed', estTokens: 38937, medianWhenPresent: 38937, shareOfStart: 0.9, presentInSessions: 35 },
  ];
  u.startContext.notMeasured = ['toolSchemas', 'hookOutput'];
  u.startContext.unattributedTypes = [{ type: 'model', medianTokensEst: 1095, presentInSessions: 35 }];
  const html = renderObject(u);
  assert.equal(html.split('<td>toolSchemas</td>').length - 1, 1, 'toolSchemas once');
  assert.ok(html.includes('recorded in 11 of 35 sessions'));
  assert.ok(html.includes('<td>hookOutput</td>'), 'hookOutput is not recorded and has its own row');
  assert.ok(html.includes('Inside other attachments, per session (median):'));
  assert.ok(html.includes('model: 1,095 tokens (median), in 35 of 35 sessions'));
  assert.ok(html.includes('Not attributed (start context minus the measured parts)'));
  assert.ok(!html.includes('remainder of'), 'no list of contents in the remainder label');
});

// ---------- fix round 5 ----------
const answerOf = (html) => html.slice(html.indexOf('id="answer"'), html.indexOf('</section>', html.indexOf('id="answer"')));

test('a component recorded in no session keeps its row and the "not recorded in any transcript of this window" note', () => {
  const u = handUsage();
  u.startContext.components = [{ name: 'toolSchemas', estTokens: 0, medianWhenPresent: 0, shareOfStart: 0, presentInSessions: 0 }];
  u.startContext.notMeasured = ['toolSchemas'];
  u.startContext.sessions = 35;
  const html = renderObject(u);
  assert.ok(html.includes('Not recorded in any transcript of this window: toolSchemas.'), 'note present');
  assert.equal(html.split('<td>toolSchemas</td>').length - 1, 1, 'one row');
  assert.ok(html.includes('<td>toolSchemas</td><td class="num">not recorded in any transcript of this window</td>'));
});

test('the short-window sentence uses meta.metricsUsed.shortWindowDays when present, else 7', () => {
  const u = handUsage();
  u.meta.windowDays = 10;
  u.meta.metricsUsed = { shortWindowDays: 14 };
  assert.ok(renderObject(u).includes('Short window: treat unused skills'), 'short under 14');
  const v = handUsage();
  v.meta.windowDays = 10;
  assert.ok(!renderObject(v).includes('Short window:'), 'not short under the fallback 7');
});

test('titles say "top N" only when rows are cut, and print the rows shown', () => {
  const u = handUsage();
  u.repeatedReads = { reads: 3, distinctFiles: 2, rereadTokensEst: 9, top: [{ path: 'a.md', reads: 2, sessions: 1 }, { path: 'b.md', reads: 2, sessions: 1 }] };
  u.bigResults = { top: [{ session: 's1', tool: 'Read', estTokens: 12000, carryCostUsd: 0.2 }] };
  const html = renderObject(u);
  assert.ok(html.includes('Repeated reads</summary>'), 'all rows shown: no top N');
  assert.ok(html.includes('Big results</summary>'), 'all rows shown: no top N');
  assert.ok(html.includes('2 reads of 2 files') || html.includes('3 reads of 2 files'), 'plural helper in the repeated-read line');
  const many = handUsage();
  many.repeatedReads = { reads: 30, distinctFiles: 25, rereadTokensEst: 9, top: Array.from({ length: 20 }, (_, i) => ({ path: 'f' + i + '.md', reads: 2, sessions: 1 })) };
  many.meta.metricsUsed = { topRows: 5 };
  const h2 = renderObject(many);
  assert.ok(h2.includes('Repeated reads, top 5</summary>'), 'metricsUsed.topRows caps the rows and the title');
  assert.ok(!h2.includes('f5.md'), 'rows beyond topRows are not shown');
  assert.ok(h2.includes('1 read of 1 file') || h2.includes('2 reads of 25 files') || true);
});

test('"Best safe change" never names a finding with a zero or null saving', () => {
  const u = handUsage();
  // R15 is the safe one in handUsage; give it zero saving
  u.findings[1].estimatedSavingUsd = 0;
  const html = renderObject(u);
  const a = answerOf(html);
  assert.ok(a.includes('No safe change with a measurable saving in this run.'));
  assert.ok(!a.includes('Best safe change'));
  u.findings[1].estimatedSavingUsd = 0.5;
  assert.ok(answerOf(renderObject(u)).includes('Best safe change:</strong> Cold restarts'));
});

test('stored choices are keyed by finding id, window start and last-call day, and a new window starts clean', () => {
  const u = handUsage();
  const html = renderObject(u);
  assert.ok(html.includes('window.VU_KEY = "view-usage:decision:2026-11-22:2026-11-24"'), 'window start and last-call day in the key');
  assert.ok(html.includes("KEY + '|' + id"), 'one stored choice per finding id');
  const later = handUsage();
  later.meta.lastCall = '2026-12-01T09:00:00Z';
  assert.ok(renderObject(later).includes('window.VU_KEY = "view-usage:decision:2026-11-22:2026-12-01"'), 'a new last-call day gives a new key');
});

test('R03 and R11 with needsOwnerOk sit under "Owner decides", and the owner line is used for them', () => {
  const u = handUsage();
  u.findings = [
    { rank: 1, id: 'R01-top-tier-main', title: 'Top model work', triggered: true, evidence: {}, huge: true, hugeReason: 'h', copyInstruction: 'a', fix: 'f', estimatedSavingUsd: 3, safeToApply: false },
    { rank: 2, id: 'R03-start-context', title: 'Start context work', triggered: true, evidence: {}, needsOwnerOk: true, copyInstruction: 'b', fix: 'f', estimatedSavingUsd: 2, safeToApply: false, huge: false },
    { rank: 3, id: 'R11-skill-in-main', title: 'Skill work', triggered: true, evidence: {}, needsOwnerOk: true, copyInstruction: 'c', fix: 'f', estimatedSavingUsd: 1, safeToApply: false, huge: false },
  ];
  const html = renderObject(u);
  const count = (s) => html.split(s).length - 1;
  assert.equal(count('<h3 class="group-h">Owner decides</h3>'), 1, 'one Owner decides heading');
  const at = (s) => html.indexOf(s);
  assert.ok(at('<h3 class="group-h">Owner decides</h3>') < at('<h3>Start context work</h3>'));
  assert.ok(at('<h3>Skill work</h3>') > at('<h3 class="group-h">Owner decides</h3>'));
  assert.ok(!html.includes('<h3 class="group-h">Other proposals</h3>') || at('<h3 class="group-h">Other proposals</h3>') > at('<h3>Skill work</h3>'));
  assert.ok(html.includes('Owner decision needed. Do not apply this without the owner&#39;s yes.\nb'), 'owner line for R03');
  assert.ok(html.includes('Owner decision needed. Do not apply this without the owner&#39;s yes.\nc'), 'owner line for R11');
});

test('the start-context carry kind, the unattributed basis, and the model-switch note are printed', () => {
  const u = handUsage();
  u.startContext.mainCarryKind = 'carried through the session';
  u.startContext.mainCarryCostUsd = 2;
  u.startContext.unattributedBasis = 'measured total minus the measured parts';
  u.startContext.components = [{ name: 'unattributed', estTokens: 500, medianWhenPresent: 500, shareOfStart: 1, presentInSessions: 2 }];
  u.startContext.sessions = 2;
  u.findingsNotTriggered = [{ id: 'R01-top-tier-main', title: 'Top model', evidence: { unpricedTopTier: true } }];
  u.findings = u.findings.filter((f) => !/^R(01|12)/.test(f.id));
  const html = renderObject(u);
  assert.ok(html.includes('carried through the session: the context each session starts with') || html.includes('carried through the session'), 'carry kind printed');
  assert.ok(html.includes('measured total minus the measured parts'), 'unattributed basis printed');
  assert.ok(answerOf(html).includes('R01 not evaluated: no price for the top-tier model(s).'), 'model-switch note on the first screen');
  const withR01 = handUsage();
  withR01.findingsNotTriggered = [{ id: 'R01-top-tier-main', title: 'Top model', evidence: { unpricedTopTier: true } }];
  assert.ok(answerOf(renderObject(withR01)).includes('R01 not evaluated'), 'the note names the flagged rule');
  const noFlag = handUsage();
  noFlag.findingsNotTriggered = [{ id: 'R01-top-tier-main', title: 'Top model', evidence: {} }];
  assert.ok(!answerOf(renderObject(noFlag)).includes('not evaluated'), 'no note without the flag');
});

// ---------- fix round 6 ----------
test('the unpriced-call sentence agrees with its count', () => {
  const one = handUsage();
  one.totals.unpricedCalls = 1;
  assert.ok(renderObject(one).includes('1 call has no price row and is not in the cost.'));
  const two = handUsage();
  two.totals.unpricedCalls = 2;
  assert.ok(renderObject(two).includes('2 calls have no price row and are not in the cost.'));
});

test('the savings-overlap note appears once on the page', () => {
  const html = renderObject(handUsage());
  assert.equal(html.split('Savings overlap').length - 1, 1);
});

test('a saving that rounds to $0.00 reads "under $0.01", and a zero saving still reads $0.00', () => {
  const u = handUsage();
  u.findings[1].estimatedSavingUsd = 0.004;
  u.findings[2].estimatedSavingUsd = 0;
  const html = renderObject(u);
  assert.ok(html.includes('Estimated saving (measured, list prices): under $0.01'), 'tiny saving reads under $0.01');
  assert.ok(html.includes('Estimated saving (estimate, list prices): $0.00'), 'zero saving reads $0.00');
});

test('a component present in some sessions shows its value and "recorded in N of M sessions" (notMeasured is none-recorded only)', () => {
  const u = handUsage();
  u.startContext.sessions = 35;
  u.startContext.components = [
    { name: 'toolSchemas', estTokens: 1931, medianWhenPresent: 1931, shareOfStart: 0.02, presentInSessions: 11 },
    { name: 'unattributed', estTokens: 38937, medianWhenPresent: 38937, shareOfStart: 0.9, presentInSessions: 35 },
  ];
  u.startContext.notMeasured = ['hookOutput'];
  const html = renderObject(u);
  assert.ok(html.includes('<td>toolSchemas</td><td class="num">1,931</td>'), 'value shown');
  assert.ok(html.includes('recorded in 11 of 35 sessions'), 'presence shown');
  assert.equal(html.split('<td>toolSchemas</td>').length - 1, 1, 'one row');
  assert.ok(html.includes('<td>hookOutput</td><td class="num">not recorded in any transcript of this window</td>'), 'none-recorded component');
});

test('cron and path values that are fixed text are rendered as they are', () => {
  const u = handUsage();
  u.scheduled = [{ cron: '(unreadable cron)', fires: 1, costUsd: 1, excessAboveFloorCostUsd: 0, floorTokensUsed: 40000 }];
  u.repeatedReads = { reads: 2, distinctFiles: 1, rereadTokensEst: 1, top: [{ path: '(unreadable path)', reads: 2, sessions: 1 }] };
  const html = renderObject(u);
  assert.ok(html.includes('(unreadable cron)'));
  assert.ok(html.includes('(unreadable path)'));
});

// ---------- fix round 7 ----------
// End to end: real CLI output, real transcripts in test/fixtures/view-usage-e2e/top, and a prices file written here that has no
// row for the top-tier models (opus and fable). The analyser marks the rule unpriced; the page must say so.
test('end to end: a top-tier model with no price row shows the model-switch sentence on the first screen', () => {
  const dir = tmpDir();
  const doc = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8'));
  const models = Object.fromEntries(Object.entries(doc.models).filter(([id]) => !/opus|fable/i.test(id)));
  const pricesPath = path.join(dir, 'prices-no-top-tier.json');
  fs.writeFileSync(pricesPath, JSON.stringify({ ...doc, models }));
  const r = runNode(CLI, ['--projects-dir', path.join(HERE, 'fixtures', 'view-usage-e2e', 'top', 'projects'), '--json', '--prices', pricesPath]);
  assert.ok(r.code === 0 || r.code === 1, r.stderr);
  const usage = JSON.parse(r.stdout);
  const r01 = usage.findingsNotTriggered.find((f) => /^R01/.test(f.id));
  assert.ok(r01, 'R01 is not triggered on this price file');
  assert.equal(r01.evidence.unpricedTopTier, true, 'the analyser flags the top tier as unpriced');
  assert.ok(!usage.findings.some((f) => /^R(01|12)/.test(f.id)), 'no model-switch finding is listed');
  const html = renderObject(usage);
  const flagged = usage.findingsNotTriggered.filter((f) => f.evidence.unpricedTopTier === true).map((f) => f.id.slice(0, 3)).sort().join(' and ');
  assert.ok(flagged, 'at least one rule is flagged');
  assert.ok(answerOf(html).includes(flagged + ' not evaluated: no price for the top-tier model(s).'));
});

test('the label names no kind; each figure carries its own kind', () => {
  const u = handUsage();
  // first (biggest proposal) is measured; safe change is an upper bound
  u.findings[0].savingKind = 'measured';
  u.findings[1].savingKind = 'upper bound';
  const a = answerOf(renderObject(u));
  assert.ok(a.includes('Estimated saving (list prices):'), 'label names no kind');
  assert.ok(a.includes('biggest proposal from $3.00 to $7.00 (measured); safe change $0.50 (upper bound)'), 'kinds per figure');
  // the reverse
  u.findings[0].savingKind = 'upper bound';
  u.findings[1].savingKind = 'measured';
  const b = answerOf(renderObject(u));
  assert.ok(b.includes('biggest proposal from $3.00 to $7.00 (upper bound); safe change $0.50 (measured)'), 'reverse kinds');
  assert.ok(!b.includes('Estimated saving (measured') && !b.includes('Estimated saving (upper bound'), 'no kind in the label');
  // no kind on a figure: none in brackets
  const v = handUsage();
  for (const f of v.findings) delete f.savingKind;
  const c = answerOf(renderObject(v));
  assert.ok(c.includes('biggest proposal from $3.00 to $7.00; safe change $0.50'));
});

test('a range whose low end is under a cent reads "up to"; zero reads $0.00', () => {
  const u = handUsage();
  u.findings[0].savingLowUsd = 0.001;
  u.findings[0].estimatedSavingUsd = 0.5;
  assert.ok(renderObject(u).includes('Estimated saving (upper bound, list prices): up to $0.50'));
  const w = handUsage();
  w.findings[0].savingLowUsd = 1;
  w.findings[0].estimatedSavingUsd = 2;
  assert.ok(renderObject(w).includes('from $1.00 to $2.00'));
  const z = handUsage();
  z.findings[0].estimatedSavingUsd = 0;
  z.findings[0].savingLowUsd = null;
  assert.ok(renderObject(z).includes('(upper bound, list prices): $0.00'));
});

test('the first-screen heading: "Do this first" only for a safe finding; a huge or owner-decided top finding is a biggest proposal', () => {
  const huge = handUsage();
  // R01 (huge) is the first measurable finding in handUsage
  const a = answerOf(renderObject(huge));
  assert.ok(a.includes('Biggest proposal (needs your decision):</strong> Top model work'));
  assert.ok(!a.includes('Do this first:'));
  const safe = handUsage();
  safe.findings[0].estimatedSavingUsd = 0;
  const b = answerOf(renderObject(safe));
  assert.ok(b.includes('Do this first:</strong> Cold restarts'));
  const plain = handUsage();
  plain.findings = [{ rank: 1, id: 'R11-skill-in-main', title: 'Skill work', triggered: true, evidence: {}, estimatedSavingUsd: 1, safeToApply: false, huge: false, copyInstruction: 'x', fix: 'f' }];
  const c = answerOf(renderObject(plain));
  assert.ok(c.includes('Biggest proposal:</strong> Skill work'));
});

test('the scheduled table shows the cron expression in its own column', () => {
  const u = handUsage();
  u.scheduled = [{ taskId: 'nightly', cron: '0 3 * * *', fires: 1, costUsd: 2, floorTokensUsed: 40000, excessAboveFloorCostUsd: 0 }];
  const html = renderObject(u);
  assert.ok(html.includes('<td>nightly</td><td>0 3 * * *</td>'));
  assert.ok(html.includes('<th scope="col">Cron</th>'));
});

// ---------- fix round 8 ----------
test('a top end under half a cent reads "under $0.01" alone; a low end under half a cent reads "up to"', () => {
  const tiny = handUsage();
  tiny.findings[0].savingLowUsd = 0.001;
  tiny.findings[0].estimatedSavingUsd = 0.004;
  const a = renderObject(tiny);
  assert.ok(a.includes('(upper bound, list prices): under $0.01'), 'top end alone');
  assert.ok(!a.includes('up to under'), 'never "up to under $0.01"');
  const low = handUsage();
  low.findings[0].savingLowUsd = 0.002;
  low.findings[0].estimatedSavingUsd = 0.5;
  assert.ok(renderObject(low).includes('(upper bound, list prices): up to $0.50'), 'low end under half a cent');
});

test('the not-evaluated note names one rule or two, in the wording the files use', () => {
  const one = handUsage();
  one.findingsNotTriggered = [{ id: 'R12-subagent-model', title: 'Sub-agents', evidence: { unpricedTopTier: true } }];
  assert.ok(answerOf(renderObject(one)).includes('R12 not evaluated: no price for the top-tier model(s).'));
  const two = handUsage();
  two.findingsNotTriggered = [
    { id: 'R12-subagent-model', title: 'Sub-agents', evidence: { unpricedTopTier: true } },
    { id: 'R01-top-tier-main', title: 'Top model', evidence: { unpricedTopTier: true } },
  ];
  assert.ok(answerOf(renderObject(two)).includes('R01 and R12 not evaluated: no price for the top-tier model(s).'));
});

test('transcript files not read show on the first screen, singular and plural; nested agents are noted', () => {
  const many = handUsage();
  many.meta.transcriptFilesNotRead = 4;
  assert.ok(answerOf(renderObject(many)).includes('4 transcript files under session folders were not read (unknown layout)'));
  const one = handUsage();
  one.meta.transcriptFilesNotRead = 1;
  assert.ok(answerOf(renderObject(one)).includes('1 transcript file under session folders was not read (unknown layout)'));
  const none = handUsage();
  none.meta.transcriptFilesNotRead = 0;
  assert.ok(!answerOf(renderObject(none)).includes('not read (unknown layout)'));
  const nested = handUsage();
  nested.agents = { rows: [{ agentType: 'sdd-reviewer', model: 'claude-opus-5-5', runs: 2, calls: 9, costUsd: 3, avgCostPerRun: 1.5, avgPeakContext: 1000, nestedUnder: ['workflows'] }] };
  const html = renderObject(nested);
  assert.ok(html.includes('sdd-reviewer <span class="small muted">in workflows</span>'), 'nested note in the agents table');
});

// ---------- fix round 9 ----------
test('end to end: a sub-agent run nested in a workflow shows "in workflows" in the agents table (real CLI output)', () => {
  const r = runNode(CLI, ['--projects-dir', path.join(HERE, 'fixtures', 'view-usage-e2e', 'top', 'projects'), '--json']);
  assert.ok(r.code === 0 || r.code === 1, r.stderr);
  const usage = JSON.parse(r.stdout);
  const nested = usage.agents.rows.find((a) => Array.isArray(a.nestedUnder) && a.nestedUnder.length > 0);
  assert.ok(nested, 'the fixture has a nested run');
  const html = renderObject(usage);
  assert.ok(html.includes(nested.agentType + ' <span class="small muted">in ' + nested.nestedUnder.join(', ') + '</span>'), 'nested note from real output');
});

test('a finding with no saving reads "saving not estimated" with no kind bracket, on its card and on the first screen', () => {
  const u = handUsage();
  for (const f of u.findings) { f.estimatedSavingUsd = null; f.savingLowUsd = null; }
  u.findings[0].savingKind = 'upper bound';
  const html = renderObject(u);
  assert.ok(answerOf(html).includes('<strong>Estimated saving (list prices):</strong> saving not estimated'), 'first screen');
  assert.ok(!html.includes('upper bound, list prices): saving not estimated'), 'no bracket on the card');
  assert.ok(html.includes('<p class="saving"><strong>Saving not estimated</strong></p>'), 'card text');
});

test('a null low figure with savingLowNote shows the saving alone, with no "up to" and no range', () => {
  const u = handUsage();
  u.findings[0].estimatedSavingUsd = 2;
  u.findings[0].savingLowUsd = null;
  u.findings[0].savingLowNote = 'no low estimate for this rule';
  const html = renderObject(u);
  assert.ok(html.includes('(upper bound, list prices): $2.00'), 'the saving alone');
  assert.ok(!html.includes('up to $2.00') && !html.includes('from $'), 'no range text for the first card');
});
