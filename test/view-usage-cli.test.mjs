// CLI tests on the synthetic fixtures. Expected numbers are hand-computed from the fixture generator:
// session A1 (proj-alpha, 8 calls), A2 (proj-alpha, 3 calls), B1 (proj-beta, 3 main calls + 1 sub-agent call).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { linkedFixtures } from './view-usage-fixture-links.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', 'template', 'shared-skills', 'view-usage');
const CLI = path.join(SKILL, 'view-usage.mjs');
const PROJECTS = path.join(HERE, 'fixtures', 'view-usage', 'projects');
const BAD_PROJECTS = path.join(HERE, 'fixtures', 'view-usage', 'bad-projects');
const E2E_DIR = path.join(HERE, 'fixtures', 'view-usage-e2e');
const ESTIMATE_LAST_LINE = 'Estimates at list prices, not a bill.';

function run(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function usageJson(args = []) {
  const r = run(['--projects-dir', PROJECTS, '--json', ...args]);
  assert.ok(r.code === 0 || r.code === 1, r.stderr);
  return JSON.parse(r.stdout);
}

const sessionById = (u, shortId) => u.sessions.find((s) => s.shortId === shortId);
const near = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, `${actual} is not ${expected}`);

test('whole-folder totals match the hand computation', () => {
  const u = usageJson();
  assert.equal(u.totals.sessions, 3);
  assert.equal(u.totals.calls, 15);
  assert.deepEqual(u.totals.tokens, {
    input: 11870, output: 1780, cacheRead: 93500, cacheWrite5m: 6000, cacheWrite1h: 5000, total: 118150,
  });
  near(u.totals.costUsd, 0.0629135);
  assert.equal(u.totals.unpricedCalls, 1);
  near(u.totals.subagentTokenShare, 26855 / 118150, 1e-6);
});

test('session A1 totals, peak context and sub-agent cost match the hand computation', () => {
  const a1 = sessionById(usageJson(), 'a1000000');
  assert.equal(a1.calls, 8);
  assert.equal(a1.tokens.total, 89615);
  near(a1.costUsd, 0.03565);
  near(a1.subagentCostUsd, 0.00098);
  assert.equal(a1.peakContext, 20100);
  assert.equal(a1.startContext, 6000);
  assert.equal(a1.compactions, 1);
  assert.equal(a1.subagentRuns, 1);
  assert.equal(a1.mainModel, 'claude-sonnet-5-5');
});

test('tool carry follows the compaction boundary and the cache-read price', () => {
  const tools = Object.fromEntries(usageJson().tools.map((t) => [t.tool, t]));
  assert.equal(tools.Bash.resultTokensEst, 100);
  assert.equal(tools.Bash.carryTokens, 300);
  near(tools.Bash.carryCostUsd, 0.00003);
  assert.equal(tools.Read.resultTokensEst, 2002);
  assert.equal(tools.Read.carryTokens, 4004);
  near(tools.Read.carryCostUsd, 0.0004);
  assert.equal(tools.Agent.carryTokens, 0, 'a result right before a compaction carries nothing');
  assert.equal(tools['mcp:srv'].resultTokensEst, 10);
});

test('the scheduled fire, the notification turn and the idle rewrite are counted', () => {
  const u = usageJson();
  assert.equal(u.scheduled.length, 1);
  assert.equal(u.scheduled[0].taskId, 'nightly-report');
  assert.equal(u.scheduled[0].cron, '0 3 * * *');
  assert.equal(u.scheduled[0].calls, 2);
  near(u.scheduled[0].costUsd, 0.00805);
  const kinds = Object.fromEntries(u.turnKinds.map((k) => [k.kind, k]));
  assert.equal(kinds.human.turns, 4);
  assert.equal(kinds.human.calls, 9);
  assert.equal(kinds.scheduled.calls, 2);
  assert.equal(kinds.notification.calls, 1);
  assert.equal(u.idle.gt60m.calls, 1);
  near(u.idle.gt60m.rewriteCostUsd, 0.005);
});

test('an unpriced model counts as an unpriced call, not as zero cost', () => {
  const b1 = sessionById(usageJson(), 'b1000000');
  assert.equal(b1.unpricedCalls, 1);
  near(b1.costUsd, 0.0002135);
  const mystery = usageJson().byModel.find((m) => m.model === 'claude-mystery-1');
  assert.equal(mystery.costUsd, null);
  assert.equal(mystery.unpricedCalls, 1);
});

// The sub-agent whose meta file is a link has no type and no model of its own: it shows as unknown, not invented.
test('the sub-agent meta gives the agent type and its model; a linked meta gives unknown', (t) => {
  const linked = linkedFixtures();
  if (!linked.ok) return t.skip(linked.reason);
  const r = run(['--projects-dir', linked.projects, '--json']);
  const agents = JSON.parse(r.stdout).agents.rows.map((row) => `${row.agentType}|${row.model}`).sort();
  assert.deepEqual(agents, ['(unknown)|(unknown)', 'Explore|claude-haiku-5-5', 'code-reviewer|claude-haiku-5-5']);
});

test('--since with --since-by start keeps whole sessions that start in range', () => {
  const u = usageJson(['--since', '2026-11-26', '--since-by', 'start']);
  assert.equal(u.totals.sessions, 2);
  assert.equal(u.totals.calls, 11);
});

test('--since in call mode keeps calls in range and drops sessions with none', () => {
  const u = usageJson(['--since', '2026-11-26']);
  assert.equal(u.totals.sessions, 2);
  assert.equal(u.totals.calls, 11);
});

test('--until keeps only the calls up to the date', () => {
  const u = usageJson(['--until', '2026-11-20']);
  assert.equal(u.totals.sessions, 1);
  assert.equal(u.totals.calls, 4);
  near(u.totals.costUsd, 0.0002135);
});

test('--project and --session narrow the sessions', () => {
  assert.equal(usageJson(['--project', 'alpha']).totals.sessions, 2);
  const one = usageJson(['--session', 'a2000000']);
  assert.equal(one.totals.sessions, 1);
  assert.equal(one.totals.calls, 3);
});

test('--labels keys shows only the ticket key of the custom title', () => {
  const a2 = usageJson(['--labels', 'keys']).sessions.find((s) => s.shortId === 'a2000000');
  assert.equal(a2.label, 'ABC-123');
  assert.equal(usageJson().sessions.find((s) => s.shortId === 'a2000000').label, null);
});

test('exit 0 on clean input and a summary that ends with the estimate line', () => {
  const r = run(['--projects-dir', PROJECTS]);
  assert.equal(r.code, 0);
  const lines = r.stdout.trimEnd().split('\n');
  assert.ok(lines[0].startsWith('View usage:'));
  assert.equal(lines.at(-1), ESTIMATE_LAST_LINE);
  assert.ok(lines.length <= 80, `${lines.length} lines`);
});

test('exit 1 when a transcript has a bad token count, and the bad line is listed', () => {
  const r = run(['--projects-dir', BAD_PROJECTS]);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /c1000000-0000-4000-8000-000000000004\.jsonl:1 not a whole number/);
});

test('exit 2 with one stderr line and nothing on stdout for wrong use', () => {
  const cases = [
    ['--bogus'],
    ['--since', '2026-11-26', '--since', '2026-11-26'],
    ['--since'],
    ['--since', '2026-13-01'],
    ['--since', '2026-11-27', '--until', '2026-11-26'],
    ['--since-by', 'week'],
    ['--top', '-1'],
  ];
  for (const args of cases) {
    const r = run(['--projects-dir', PROJECTS, ...args]);
    assert.equal(r.code, 2, args.join(' '));
    assert.equal(r.stdout, '', args.join(' '));
    assert.equal(r.stderr.trim().split('\n').length, 1, args.join(' '));
  }
});

// Names of the files under a folder, relative to it, without macOS metadata files.
const listing = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((n) => path.basename(n) !== '.DS_Store').sort();
const newSince = (before, dir) => listing(dir).filter((n) => !before.includes(n));

test('--out writes exactly three files and no new file appears in the skill, fixture or working folders', () => {
  const places = [SKILL, path.join(HERE, 'fixtures', 'view-usage'), path.join(HERE, 'fixtures', 'view-usage-e2e')];
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-cwd-'));
  const before = places.map(listing);
  const cwdBefore = listing(cwd);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-test-'));
  try {
    const r = spawnSync(process.execPath, [CLI, '--projects-dir', PROJECTS, '--out', out], { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.deepEqual(fs.readdirSync(out).sort(), ['review.md', 'summary.txt', 'usage.json']);
    assert.match(r.stdout, /Next: read .*review\.md/);
    places.forEach((dir, i) => assert.deepEqual(newSince(before[i], dir), [], dir));
    assert.deepEqual(newSince(cwdBefore, cwd), []);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test('a rules value of the wrong type is wrong use, and the stderr line names the key', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-type-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    rules.metrics.topRows = 'twenty';
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    const r = run(['--projects-dir', PROJECTS, '--rules', file]);
    assert.equal(r.code, 2);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr.trim().split('\n').length, 1);
    assert.match(r.stderr, /metrics\.topRows/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a bad list in rules.json is wrong use: the gate suffixes must be strings', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-list-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    rules.metrics.gateTypeSuffixes = ['reviewer', 3];
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    const r = run(['--projects-dir', PROJECTS, '--rules', file]);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /metrics\.gateTypeSuffixes/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a rules.json whose stageSuffixes has a key other is refused, as the stage name is reserved', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-stage-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    rules.metrics.stageSuffixes.other = ['helper'];
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    const r = run(['--projects-dir', PROJECTS, '--rules', file]);
    assert.equal(r.code, 2);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /rules file metrics\.stageSuffixes must not use the reserved stage names other or main/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a rules.json whose stageSuffixes has a key main is refused, as the stage name is reserved', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-stage-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    rules.metrics.stageSuffixes.main = ['helper'];
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    const r = run(['--projects-dir', PROJECTS, '--rules', file]);
    assert.equal(r.code, 2);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /rules file metrics\.stageSuffixes must not use the reserved stage names other or main/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a rules.json without stageSuffixes is refused, with the same message as the other missing metric keys', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-stage-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    delete rules.metrics.stageSuffixes;
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    const r = run(['--projects-dir', PROJECTS, '--rules', file]);
    assert.equal(r.code, 2);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /rules file metrics\.stageSuffixes is missing \(expected an object of non-empty lists of strings\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the bad-input heading states the total and how many are shown', () => {
  const r = run(['--projects-dir', BAD_PROJECTS]);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /Bad input: 1 line, first 1 shown/);
});

test('without --out nothing is written', () => {
  // The child gets its own empty temp folder, so other test files cannot interfere with the count.
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-sandbox-'));
  try {
    const r = spawnSync(process.execPath, [CLI, '--projects-dir', PROJECTS], { encoding: 'utf8', env: { ...process.env, TMPDIR: sandbox } });
    assert.equal(r.status, 0);
    assert.deepEqual(fs.readdirSync(sandbox), []);
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('carryBreakdown matches the hand computation over all threads', () => {
  const b = usageJson().carryBreakdown;
  assert.equal(b.cacheReadTokens, 93500);
  near(b.cacheReadCostUsd, 0.00692, 1e-7);
  // Start context: A1 main 6000 x 3 later calls, A1 sub 12000 x 1, A2 6000 x 2, B1 main 1000 x 2.
  assert.equal(b.startContext.tokens, 44000);
  near(b.startContext.costUsd, 0.00314, 1e-7);
  // Tool results: Bash 300, Read 4004, Skill 300, MCP 10 tokens (the Agent result carries nothing).
  assert.equal(b.toolResults.tokens, 4614);
  near(b.toolResults.costUsd, 0.0004605, 1e-6);
  // Call outputs re-read before the next compaction (A1 main, A1 sub, A2 main, B1 main).
  assert.equal(b.modelOutput.tokens, 2250);
  near(b.modelOutput.costUsd, 0.000162, 1e-7);
  assert.equal(b.other.tokens, 93500 - 44000 - 4614 - 2250);
  near(b.other.costUsd, 0.0031575, 1e-6);
});

test('byDay lists calls and active sessions per UTC day', () => {
  const days = usageJson().byDay;
  assert.deepEqual(days.map((d) => [d.day, d.calls, d.sessionsActive]), [['2026-11-20', 4, 1], ['2026-11-26', 11, 2]]);
});

// A message id seen in an earlier file of the session is counted once; the session A1 totals above prove it.
test('names with spaces written by the model print as unreadable, never as typed', () => {
  const u = usageJson();
  const skills = u.skills.map((s) => s.name);
  const tools = u.tools.map((t) => t.tool);
  assert.ok(skills.includes('(unreadable name)'));
  assert.ok(tools.includes('(unreadable name)'));
  const spaced = (n) => n !== '(unreadable name)' && n.includes(' ');
  assert.ok(!skills.some(spaced) && !tools.some(spaced));
  assert.ok(!JSON.stringify(u).includes('bad skill'));
});

test('invoked_skills sizes the body of its skill; a skill with no invoked record has no body size', () => {
  const u = usageJson();
  assert.equal(u.skills.find((s) => s.name === 'review-helper').bodyTokensEst, 4);
  assert.equal(u.skills.find((s) => s.name === 'deploy-thing').bodyTokensEst, null);
  assert.equal(u.meta.unknownAttachmentTypes.zzz_new, 1);
});

test('--top sets how many findings the text summary lists', () => {
  const r = run(['--projects-dir', PROJECTS, '--top', '2']);
  assert.equal(r.code, 0);
  const listed = r.stdout.split('\n').filter((l) => /^ {2}\d+\. /.test(l));
  assert.equal(listed.length, 2);
});

test('summary lines say what the reader may do: the fixture has a safe finding', () => {
  const r = run(['--projects-dir', PROJECTS]);
  assert.match(r.stdout, /Safe to apply in this session: /);
});

test('a bad prices file and a rules file without its metrics block are wrong use (exit 2)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-badcfg-'));
  try {
    const badPrices = path.join(dir, 'prices.json');
    fs.writeFileSync(badPrices, JSON.stringify({ models: { x: { input: -1 } } }));
    const r1 = run(['--projects-dir', PROJECTS, '--prices', badPrices]);
    assert.equal(r1.code, 2);
    assert.equal(r1.stdout, '');
    const badRules = path.join(dir, 'rules.json');
    fs.writeFileSync(badRules, JSON.stringify({ version: 'x', tiers: {}, rules: [] }));
    const r2 = run(['--projects-dir', PROJECTS, '--rules', badRules]);
    assert.equal(r2.code, 2);
    assert.equal(r2.stdout, '');
    assert.match(r2.stderr, /metrics/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a value in the rules metrics block changes the output', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-cfg-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    const base = usageJson().idle.gt60m.calls;
    rules.metrics.coldGapMinutes = 1;
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    const changed = JSON.parse(run(['--projects-dir', PROJECTS, '--json', '--rules', file]).stdout);
    assert.equal(base, 1);
    assert.ok(changed.idle.gt60m.calls > base, `${changed.idle.gt60m.calls} is not above ${base}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('--out refuses a symbolic link in the way and leaves the link target untouched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-link-'));
  try {
    const target = path.join(dir, 'precious.txt');
    fs.writeFileSync(target, 'keep me');
    const out = path.join(dir, 'out');
    fs.mkdirSync(out);
    fs.symlinkSync(target, path.join(out, 'usage.json'));
    const r = run(['--projects-dir', PROJECTS, '--out', out]);
    assert.equal(r.code, 2);
    assert.equal(fs.readFileSync(target, 'utf8'), 'keep me');
    assert.deepEqual(fs.readdirSync(out), ['usage.json']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a reader that closes stdout early ends the run with exit 0 and no error text', async () => {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [CLI, '--projects-dir', PROJECTS], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.destroy();
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const code = await new Promise((resolve) => child.on('close', resolve));
  assert.equal(code, 0);
  assert.equal(stderr, '');
});

test('a symbolic link to a sub-agent meta file is skipped and counted', (t) => {
  // The linked copy holds three links: the root transcript link, the sub-agent transcript link and the meta link.
  const linked = linkedFixtures();
  if (!linked.ok) return t.skip(linked.reason);
  const r = run(['--projects-dir', linked.projects, '--json']);
  assert.equal(JSON.parse(r.stdout).meta.linksSkipped, 3);
});

test('a folder name with a ticket key gives the label when the title has none', async () => {
  const { folderTicketKeys } = await import('../template/shared-skills/view-usage/lib/scan.mjs');
  assert.deepEqual(folderTicketKeys('-home-user-acme-app--worktrees-abc-664-b'), ['ABC-664']);
  assert.deepEqual(folderTicketKeys('-home-user-acme-app'), []);
  assert.deepEqual(folderTicketKeys('-proj-tcp-8080x'), []);
});

test('byModel lists models by cost, highest first, unpriced last', () => {
  const names = usageJson().byModel.map((m) => m.model);
  assert.deepEqual(names, ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-mystery-1']);
});

test('meta.metricsUsed reports the values in force', () => {
  const used = usageJson().meta.metricsUsed;
  assert.equal(used.contextLimitTokens, 150000);
  assert.equal(used.coldGapMinutes, 60);
  assert.equal(used.warmGapMinutes, 5);
  assert.equal(used.firstCallsPerSkillUse, 15);
  assert.equal(used.bandEdges.length, 5);
});

test('the report labels follow the configured minutes and counts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-labels-'));
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    cfg.metrics.coldGapMinutes = 1;
    cfg.metrics.firstCallsPerSkillUse = 7;
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(cfg));
    const out = path.join(dir, 'out');
    const r = run(['--projects-dir', PROJECTS, '--rules', file, '--out', out]);
    assert.equal(r.code, 0);
    const review = fs.readFileSync(path.join(out, 'review.md'), 'utf8');
    assert.match(review, /Gaps over 1 min/);
    assert.match(review, /First 7 calls after each use/);
    assert.doesNotMatch(review, /Gaps over 60 min/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('meta.metricsUsed exposes topRows and the scheduled floor in force', () => {
  const used = usageJson().meta.metricsUsed;
  assert.equal(used.topRows, 20);
  assert.equal(used.scheduledContextFloorTokensUsed, 40000);
});

// Writes a changed copy of rules.json to a temporary folder and runs the CLI with it.
function runWithRules(edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-rules-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    edit(rules);
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    return run(['--projects-dir', PROJECTS, '--rules', file]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('a rule without a threshold object is wrong use, and the line names the key', () => {
  const r = runWithRules((rules) => { delete rules.rules.find((x) => x.id === 'R03-start-context').threshold; });
  assert.equal(r.code, 2);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr.trim().split('\n').length, 1);
  assert.match(r.stderr, /rules\[R03-start-context\]\.threshold/);
});

test('an unknown rule id is wrong use, and the line names it', () => {
  const r = runWithRules((rules) => { rules.rules[0].id = 'R99-made-up'; });
  assert.equal(r.code, 2);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /rules\[R99-made-up\]\.id is an unknown rule id/);
});

test('tiers.top given as a text instead of a list is wrong use', () => {
  const r = runWithRules((rules) => { rules.tiers.top = 'opus'; });
  assert.equal(r.code, 2);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /tiers\.top must be a list of strings/);
});

test('the review table header starts with Rank, and each finding block says caveats, owner and fix', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-review-'));
  try {
    const r = run(['--projects-dir', path.join(E2E_DIR, 'top', 'projects'), '--out', dir]);
    assert.equal(r.code, 0);
    const review = fs.readFileSync(path.join(dir, 'review.md'), 'utf8');
    assert.match(review, /^\| Rank \| Id \| Saving \| Low \| Kind \| Confidence \| Huge \(yes\/no\) \| Huge reason \| Safe \(yes\/no\) \| Owner OK \(yes\/no\) \|$/m);
    assert.match(review, /- Caveat: The mid-tier cache-read price is from a bundled reference/);
    assert.match(review, /- Needs the owner's OK before anything is changed\./);
    assert.match(review, /- Fix: /);
    const summary = fs.readFileSync(path.join(dir, 'summary.txt'), 'utf8');
    assert.match(summary, /\[see caveats in review\.md\]/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('when every top-tier model is unpriced, the review and summary say R01 is not evaluated', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-unpriced-'));
  try {
    const project = path.join(dir, 'projects', '-proj-unpriced');
    fs.mkdirSync(project, { recursive: true });
    const line = { type: 'assistant', timestamp: '2026-11-26T09:00:05Z', message: { id: 'u1', model: 'claude-opus-9-9', role: 'assistant', content: [{ type: 'text', text: 'x' }], usage: { input_tokens: 1000, output_tokens: 1 } } };
    fs.writeFileSync(path.join(project, 'f2000000-0000-4000-8000-000000000002.jsonl'), JSON.stringify(line) + '\n');
    const out = path.join(dir, 'out');
    const r = run(['--projects-dir', path.join(dir, 'projects'), '--out', out]);
    assert.equal(r.code, 0);
    assert.match(fs.readFileSync(path.join(out, 'review.md'), 'utf8'), /R01 not evaluated: no price for the top-tier model\(s\)\./);
    assert.match(fs.readFileSync(path.join(out, 'summary.txt'), 'utf8'), /R01 not evaluated: no price for the top-tier model\(s\)\./);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('meta.metricsUsed.shortWindowDays is the configured value', () => {
  assert.equal(usageJson().meta.metricsUsed.shortWindowDays, 7);
});

// Each of these is a rules.json that the shape table must refuse at load: exit 2, one stderr line, nothing on stdout.
function refused(edit, key) {
  const r = runWithRules(edit);
  assert.equal(r.code, 2);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr.trim().split('\n').length, 1);
  assert.ok(r.stderr.includes(key), r.stderr);
}

test('an older R14 with a single fix and copy instruction is refused, naming the variant key', () => {
  refused((rules) => {
    const r14 = rules.rules.find((x) => x.id === 'R14-scheduled-prompt');
    delete r14.fixWhenLong; delete r14.fixWhenShort;
    r14.fix = 'Shorten the prompt.';
  }, 'rules[R14-scheduled-prompt].fixWhenLong');
});

test('a rule whose threshold is empty where the evaluator reads a key is refused (R03)', () => {
  refused((rules) => { rules.rules.find((x) => x.id === 'R03-start-context').threshold = {}; }, 'rules[R03-start-context].threshold.medianStartTokens');
});

test('a rule whose threshold is empty where the evaluator reads a key is refused (R15)', () => {
  refused((rules) => { rules.rules.find((x) => x.id === 'R15-cold-rewrites').threshold = {}; }, 'rules[R15-cold-rewrites].threshold.costShare');
});

test('an unknown placeholder is refused even in a rule that does not trigger on the fixtures (R13)', () => {
  refused((rules) => { rules.rules.find((x) => x.id === 'R13-gate-rounds').fix = 'Fix the gate before {nosuchvalue}.'; }, 'rules[R13-gate-rounds].fix');
});

test('a rule without a saving kind is refused, naming the key', () => {
  refused((rules) => { delete rules.rules.find((x) => x.id === 'R01-top-tier-main').savingKind; }, 'rules[R01-top-tier-main].savingKind');
});

test('a saving kind other than measured or upper bound is refused', () => {
  refused((rules) => { rules.rules.find((x) => x.id === 'R01-top-tier-main').savingKind = 'bogus'; }, 'rules[R01-top-tier-main].savingKind');
});

test('a huge rule without a reason is refused', () => {
  refused((rules) => { delete rules.rules.find((x) => x.id === 'R01-top-tier-main').hugeReason; }, 'rules[R01-top-tier-main].hugeReason');
});

test('a rule id listed twice is refused, naming the id', () => {
  refused((rules) => { rules.rules.push(JSON.parse(JSON.stringify(rules.rules.find((x) => x.id === 'R01-top-tier-main')))); }, 'rules[R01-top-tier-main].id is listed twice');
});

test('the unread line is printed when a kept session has unread transcripts, and not when none is kept', () => {
  const kept = run(['--projects-dir', path.join(E2E_DIR, 'top', 'projects'), '--since', '2026-11-26']);
  assert.ok(kept.stdout.includes('3 transcript files under session folders were not read (unknown layout)'), kept.stdout);
  const none = run(['--projects-dir', path.join(E2E_DIR, 'top', 'projects'), '--since', '2026-11-27']);
  assert.ok(!none.stdout.includes('not read (unknown layout)'), none.stdout);
});

// A low figure with unusual prices: negative (no low figure), and a small positive one (shown as n/a in the table).
function lowWith(alt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-low-'));
  try {
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    rules.metrics.priceSensitivity.midTierCacheReadAlt = alt;
    const file = path.join(dir, 'rules.json');
    fs.writeFileSync(file, JSON.stringify(rules));
    const out = path.join(dir, 'out');
    const r = run(['--projects-dir', path.join(E2E_DIR, 'top', 'projects'), '--rules', file, '--out', out]);
    assert.equal(r.code, 0);
    return { usage: JSON.parse(fs.readFileSync(path.join(out, 'usage.json'), 'utf8')), review: fs.readFileSync(path.join(out, 'review.md'), 'utf8'), summary: fs.readFileSync(path.join(out, 'summary.txt'), 'utf8') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('a negative low figure is no low figure: null with its note, n/a in the table, no low in the summary', () => {
  const { usage, review, summary } = lowWith(10);
  const r01 = usage.findings.find((f) => f.id === 'R01-top-tier-main');
  assert.equal(r01.savingLowUsd, null);
  assert.equal(r01.savingLowNote, 'not below the saving');
  assert.match(review, /\| 1 \| R01-top-tier-main \| \$[0-9.,]+ \| n\/a \|/);
  assert.ok(!summary.includes('(low'));
});

test('a low figure under half a cent: n/a in the table, never "under $0.01", and no low in the summary', () => {
  const { usage, review, summary } = lowWith(0.3625);
  const r01 = usage.findings.find((f) => f.id === 'R01-top-tier-main');
  assert.ok(r01.savingLowUsd > 0 && r01.savingLowUsd < 0.005, String(r01.savingLowUsd));
  assert.match(review, /\| 1 \| R01-top-tier-main \| \$[0-9.,]+ \| n\/a \|/);
  const r01Row = review.split('\n').find((x) => x.startsWith('| 1 | R01-top-tier-main |'));
  assert.ok(!r01Row.includes('under $0.01'), r01Row);
  assert.ok(!summary.includes('(low'));
});

test('the R16 finding with no saving reads "saving not estimated" and no kind bracket in the summary', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-r16-'));
  try {
    const r = run(['--projects-dir', path.join(E2E_DIR, 'top', 'projects'), '--out', dir]);
    assert.equal(r.code, 0);
    const line = fs.readFileSync(path.join(dir, 'summary.txt'), 'utf8').split('\n').find((x) => x.includes('R16-long-sessions'));
    if (line) {
      assert.ok(line.includes('saving not estimated'));
      assert.ok(!line.includes('upper bound'));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
