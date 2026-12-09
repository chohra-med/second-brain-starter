// End to end: transcript fixtures in test/fixtures/view-usage-e2e/ through scan, metrics and findings, with every number
// worked out by hand here. Scenario "top": 20 opus calls at a 200k context, one call after a 90-minute gap with a
// 300k cache write, two scheduled calls at 300k, four sub-agent runs of one reviewer type, and hook output.
// Scenario "skill": a skill used at call 0, whose next 20 calls carry its attribution, and calls of 2.00 each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { scanProjects } from '../template/shared-skills/view-usage/lib/scan.mjs';
import { computeMetrics } from '../template/shared-skills/view-usage/lib/metrics.mjs';
import { computeFindings } from '../template/shared-skills/view-usage/lib/findings.mjs';
import { linkedFixtures } from './view-usage-fixture-links.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', 'template', 'shared-skills', 'view-usage');
const CLI = path.join(SKILL, 'view-usage.mjs');
const E2E = path.join(HERE, 'fixtures', 'view-usage-e2e');
const TOP = path.join(E2E, 'top', 'projects');
const SKILL_DIR = path.join(E2E, 'skill', 'projects');
const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));

async function analyse(projectsDir) {
  const scan = await scanProjects({ projectsDir, prices, project: null, sessionIds: [], keepCall: () => true, beforeWindow: () => false });
  const metrics = computeMetrics(scan, {
    prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: rules.metrics,
    meta: { version: 'test', rulesVersion: rules.version, projectsDir, filters: {}, generatedAt: 'test' },
  });
  const findings = computeFindings(metrics, rules, { prices, tiers: rules.tiers, cfg: rules.metrics, cacheReadPrice: metrics.mainCalls.cacheReadPriceAvg });
  return { scan, metrics, findings };
}

const near = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, `${actual} is not ${expected}`);
const finding = (r, id) => r.findings.findings.find((f) => f.id === id);

test('top: scan reads the hook output before the second human turn only (40 + 60 = 100 characters)', async () => {
  const { scan } = await analyse(TOP);
  assert.equal(scan.sessions.length, 1);
  assert.equal(scan.sessions[0].startParts.hookOutput, 100);
});

test('top: the calls, cost and start context are the hand totals', async () => {
  const r = await analyse(TOP);
  // 20 x 0.04 (opus cache read 200k at 0.20 per million) + 1.50 (300k cache write at 5.00) + 2 x 0.06 = 2.42.
  // The workflow run adds one call of 0.0002 USD: 28 calls and 2.4210 USD.
  assert.equal(r.metrics.totals.calls, 28);
  near(r.metrics.totals.costUsd, 2.4210);
  assert.equal(r.metrics.startContext.median, 200000);
  assert.equal(r.metrics.meta.daysWithCalls, 1);
});

test('top: R01 saving is the top-tier cost minus the same tokens at the Sonnet row (2.42 - 1.21 = 1.21)', async () => {
  const r = await analyse(TOP);
  const f = finding(r, 'R01-top-tier-main');
  assert.ok(f, 'R01 triggers');
  near(f.estimatedSavingUsd, 1.21);
  assert.equal(f.evidence.unpricedTopTier, false);
});

test('top: R02 counts the context above 150k at the cache-read price (0.29 USD over 11.98% of the cost)', async () => {
  const r = await analyse(TOP);
  const f = finding(r, 'R02-context-excess');
  assert.ok(f, 'R02 triggers');
  // 20 calls x 50,000 + 150,000 (the cache-write call) + 2 x 150,000 = 1,450,000 tokens; 0.2 + 0.03 + 0.06 USD.
  assert.equal(f.evidence.excessTokens, 1450000);
  near(f.estimatedSavingUsd, 0.29);
});

test('top: R13 counts the runs beyond the second: 2 x 0.0002 USD, and says rounds are per session', async () => {
  const r = await analyse(TOP);
  const f = finding(r, 'R13-gate-rounds');
  assert.ok(f, 'R13 triggers');
  near(f.estimatedSavingUsd, 0.0004, 1e-9);
  assert.equal(f.evidence.roundsAre, 'per session, not per ticket');
  assert.equal(f.evidence.maxRounds, 4);
});

test('top: R14 saves the context above the floor used (300k - 200k) at 0.20 per million, twice: 0.04 USD', async () => {
  const r = await analyse(TOP);
  const f = finding(r, 'R14-scheduled-prompt');
  assert.ok(f, 'R14 triggers');
  // The floor used is the larger of 40,000 and the median start context (200,000).
  assert.equal(f.evidence.floorTokensUsed, 200000);
  near(f.estimatedSavingUsd, 0.04);
  assert.equal(f.needsOwnerOk, true);
});

test('top: R15 saves the 90-minute rewrite minus the warm equivalent (1.50 - 200,000 x 5e-6 = 0.50 USD)', async () => {
  const r = await analyse(TOP);
  const f = finding(r, 'R15-cold-rewrites');
  assert.ok(f, 'R15 triggers');
  near(f.estimatedSavingUsd, 0.5);
  assert.equal(f.savingKind, 'upper bound');
  near(f.evidence.warmGapRewriteCostUsd, 1.5);
});

test('top: the sub-agent run with no calls takes its model through the alias table; an unknown alias is named', async () => {
  const r = await analyse(TOP);
  const rows = r.metrics.agents.rows.filter((a) => a.agentType === 'helper').map((a) => [a.model, a.calls]).sort();
  assert.deepEqual(rows, [['(unknown model)', 0], ['claude-opus-5-5', 0]]);
});

test('skill: the first 15 attributed calls after the use cost 30 USD; the uncapped attributed cost is 40 USD', async () => {
  const r = await analyse(SKILL_DIR);
  const alpha = r.metrics.skills.find((s) => s.name === 'alpha');
  assert.equal(alpha.uses, 2);
  assert.equal(alpha.attributedCalls, 20);
  assert.equal(alpha.attributedCostFirst15Usd, 30);
  assert.equal(alpha.attributedCostUsd, 40);
});

test('skill: R11 triggers on the first-15 cost and saves 60 percent of it (18 USD), with the caveat', async () => {
  const r = await analyse(SKILL_DIR);
  const f = finding(r, 'R11-skill-in-main');
  assert.ok(f, 'R11 triggers');
  near(f.estimatedSavingUsd, 18);
  assert.equal(f.evidence.attributedCostUncappedUsd, 40);
  assert.equal(f.confidence, 'estimated');
  assert.match(f.caveat, /outlives the skill/);
});

test('skill: the second use after the attributed calls finds none, so it adds nothing', async () => {
  const r = await analyse(SKILL_DIR);
  assert.equal(r.metrics.skills.find((s) => s.name === 'alpha').attributedCostFirst15Usd, 30);
});

test('skill: a replayed tool result in a second file counts once', async () => {
  const r = await analyse(SKILL_DIR);
  assert.equal(r.metrics.tools.find((t) => t.tool === 'Skill').results, 1);
});

test('skill: components, notMeasured and unattributed follow the hand figures', async () => {
  const r = await analyse(SKILL_DIR);
  const sc = r.metrics.startContext;
  const comp = (name) => sc.components.find((c) => c.name === name);
  // A system prompt of 150 characters is 38 tokens; the date attachment's 10-character string is 3 tokens.
  assert.equal(comp('systemPrompt').medianWhenPresent, 38);
  assert.equal(comp('otherAttachments').medianWhenPresent, 3);
  // No tool schemas and no hook output anywhere: not recorded.
  assert.ok(sc.notMeasured.includes('toolSchemas'));
  assert.ok(sc.notMeasured.includes('hookOutput'));
  assert.ok(!sc.notMeasured.includes('systemPrompt'));
  // The start context is the first call's 1,000 tokens; 1,000 - 38 - 3 = 959 are unattributed.
  assert.equal(sc.median, 1000);
  assert.equal(comp('unattributed').medianWhenPresent, 959);
  assert.match(sc.unattributedNote, /date 3 tokens/);
});

test('hook output: the hook after the second human turn is not counted (top scenario, 80 characters)', async () => {
  const r = await analyse(TOP);
  const hook = r.metrics.startContext.components.find((c) => c.name === 'hookOutput');
  // 100 characters in the session, so 25 tokens; the 80-character hook is left out of the start context.
  assert.equal(hook.medianWhenPresent, 25);
});

test('the --out run writes only into --out: neither the fixture folder nor the working folder gets a new file', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-cwd-'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-outdir-'));
  try {
    const list = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).sort().join('\n');
    const fixtureBefore = list(E2E);
    const cwdBefore = list(cwd);
    const r = spawnSync(process.execPath, [CLI, '--projects-dir', TOP, '--out', out], { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(list(E2E), fixtureBefore);
    assert.equal(list(cwd), cwdBefore);
    assert.deepEqual(fs.readdirSync(out).sort(), ['review.md', 'summary.txt', 'usage.json']);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

// Three synthetic sessions with hand sizes. Each session has one call, so each is a valid start.
// The "date" attachment is 40 characters in session 1 (10 tokens) and 80 in session 2 (20 tokens), absent in 3;
// "foo" is 8 characters (2 tokens) in session 1 only.
test('unattributed types are per-session medians over the sessions that have them (10 and 20 give 15; foo gives 2)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-median-'));
  try {
    const session = (n, attachments) => {
      const sid = `f00000${n}-0000-4000-8000-00000000000${n}`;
      const lines = [
        ...attachments,
        { type: 'user', timestamp: `2026-11-26T09:0${n}:00Z`, message: { role: 'user', content: 'hi' } },
        { type: 'assistant', timestamp: `2026-11-26T09:0${n}:05Z`, message: { id: `mm${n}`, model: 'claude-sonnet-5-5', role: 'assistant', content: [{ type: 'text', text: 'x' }], usage: { input_tokens: 100, output_tokens: 1 } } },
      ];
      const project = path.join(dir, '-proj-median');
      fs.mkdirSync(project, { recursive: true });
      fs.writeFileSync(path.join(project, `${sid}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    };
    session(1, [{ type: 'attachment', attachment: { type: 'date', date: 'd'.repeat(40) } }, { type: 'attachment', attachment: { type: 'foo', v: 'f'.repeat(8) } }]);
    session(2, [{ type: 'attachment', attachment: { type: 'date', date: 'd'.repeat(80) } }]);
    session(3, []);
    const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
    const scan = await scanProjects({ projectsDir: dir, prices, project: null, sessionIds: [], keepCall: () => true, beforeWindow: () => false });
    const metrics = computeMetrics(scan, {
      prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: rules.metrics,
      meta: { version: 'test', rulesVersion: rules.version, projectsDir: dir, filters: {}, generatedAt: 'test' },
    });
    const types = metrics.startContext.unattributedTypes;
    assert.deepEqual(types.map((t) => [t.type, t.presentInSessions, t.medianTokensEst, t.estTokens]), [['date', 2, 15, 15], ['foo', 1, 2, 2]]);
    assert.equal(metrics.startContext.unattributedNote, "Inside 'other attachments', per session (median): date 15 tokens, foo 2 tokens.");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Names that are properties of every object must not be read as prices, aliases or counts.
test('a model named toString or __proto__ is unpriced and never reads an inherited property', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-proto-'));
  try {
    const project = path.join(dir, '-proj-proto');
    fs.mkdirSync(project, { recursive: true });
    const sid = 'f1000000-0000-4000-8000-000000000001';
    const call = (id, model) => ({ type: 'assistant', timestamp: '2026-11-26T09:00:05Z', message: { id, model, role: 'assistant', content: [{ type: 'text', text: 'x' }], usage: { input_tokens: 10, output_tokens: 1 } } });
    fs.writeFileSync(path.join(project, `${sid}.jsonl`), [call('p1', 'toString'), call('p2', '__proto__')].map((l) => JSON.stringify(l)).join('\n') + '\n');
    fs.mkdirSync(path.join(project, sid, 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(project, sid, 'subagents', 'agent-p.jsonl'), JSON.stringify({ type: 'user', timestamp: '2026-11-26T09:01:00Z', message: { role: 'user', content: 'x' } }) + '\n');
    fs.writeFileSync(path.join(project, sid, 'subagents', 'agent-p.meta.json'), JSON.stringify({ agentType: 'helper', model: 'toString' }));
    const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
    const scan = await scanProjects({ projectsDir: dir, prices, project: null, sessionIds: [], keepCall: () => true, beforeWindow: () => false });
    const metrics = computeMetrics(scan, {
      prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: rules.metrics,
      meta: { version: 'test', rulesVersion: rules.version, projectsDir: dir, filters: {}, generatedAt: 'test' },
    });
    const byName = Object.fromEntries(metrics.byModel.map((m) => [m.model, m]));
    assert.equal(byName.toString.costUsd, null);
    assert.equal(byName.__proto__.costUsd, null);
    assert.deepEqual(metrics.agents.rows.map((a) => [a.agentType, a.model]), [['helper', '(unknown model)']]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('notMeasured means recorded in no session: a component in some sessions is not notMeasured', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-recorded-'));
  try {
    const session = (n, attachments) => {
      const project = path.join(dir, '-proj-rec');
      fs.mkdirSync(project, { recursive: true });
      const lines = [...attachments, { type: 'user', timestamp: `2026-11-26T09:0${n}:00Z`, message: { role: 'user', content: 'hi' } },
        { type: 'assistant', timestamp: `2026-11-26T09:0${n}:05Z`, message: { id: `rr${n}`, model: 'claude-sonnet-5-5', role: 'assistant', content: [{ type: 'text', text: 'x' }], usage: { input_tokens: 100, output_tokens: 1 } } }];
      fs.writeFileSync(path.join(project, `f30000${n}0-0000-4000-8000-00000000000${n}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    };
    session(1, [{ type: 'attachment', attachment: { type: 'hook_success', hookEvent: 'SessionStart', stdout: 'h'.repeat(40), content: '' } }]);
    session(2, []);
    const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
    const scan = await scanProjects({ projectsDir: dir, prices, project: null, sessionIds: [], keepCall: () => true, beforeWindow: () => false });
    const metrics = computeMetrics(scan, {
      prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: rules.metrics,
      meta: { version: 'test', rulesVersion: rules.version, projectsDir: dir, filters: {}, generatedAt: 'test' },
    });
    const hook = metrics.startContext.components.find((c) => c.name === 'hookOutput');
    assert.equal(hook.presentInSessions, 1);
    assert.equal(hook.notMeasured, false);
    assert.ok(!metrics.startContext.notMeasured.includes('hookOutput'));
    assert.equal(hook.medianWhenPresent, 10);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a cron phrase and a Read path phrase print as unreadable, and a real cron and path do not', async () => {
  const r = await analyse(SKILL_DIR);
  assert.equal(r.metrics.scheduled[0].cron, '(unreadable cron)');
  assert.deepEqual(r.metrics.repeatedReads.top.map((x) => x.path), ['(unreadable path)']);
  const { cronOf, pathOf } = await import('../template/shared-skills/view-usage/lib/scan.mjs');
  assert.equal(cronOf('0 3 * * *'), '0 3 * * *');
  assert.equal(cronOf('*/15 9-17 * * MON-FRI'), '*/15 9-17 * * MON-FRI');
  assert.equal(cronOf('every night at midnight please'), '(unreadable cron)');
  assert.equal(pathOf('/srv/app/app.ts'), '/srv/app/app.ts');
  assert.equal(pathOf('./src/app.ts'), './src/app.ts');
  assert.equal(pathOf('read this file please'), '(unreadable path)');
});

// Nested runs are read; a stray name and a file past the depth limit are counted as not read, with hand numbers.
test('top: the nested workflow run is read, and the two transcripts that are not read are counted', async () => {
  const r = await analyse(TOP);
  assert.equal(r.metrics.meta.subagentFilesRead, 7);
  assert.equal(r.metrics.meta.nestedSubagentFilesRead, 1);
  // Kept session: the stray name, the deep file and the file outside subagents. Folder-wide also the two orphan folders.
  assert.equal(r.metrics.meta.transcriptFilesNotRead, 3);
  assert.equal(r.metrics.meta.scanned.transcriptFilesNotRead, 5);
  const wf = r.metrics.agents.rows.find((a) => a.agentType === 'workflow-agent');
  assert.deepEqual([wf.runs, wf.calls, wf.nestedRuns, wf.nestedUnder], [1, 1, 1, ['workflows']]);
  near(wf.costUsd, 0.0002);
});

test('top, linked copy: the linked main transcript and the linked folder inside subagents are skipped and counted, never followed', async (t) => {
  const linked = linkedFixtures();
  if (!linked.ok) return t.skip(linked.reason);
  const r = await analyse(linked.e2eTop);
  assert.equal(r.metrics.meta.linksSkipped, 2);
  assert.equal(r.metrics.meta.subagentFilesRead, 7);
  assert.equal(r.metrics.meta.nestedSubagentFilesRead, 1);
});

test('the unread counts are for the kept sessions; outside the window the session is not kept and its files are not reported', async () => {
  const kept = await analyse(TOP);
  assert.equal(kept.metrics.meta.transcriptFilesNotRead, 3);
  const none = await scanProjects({ projectsDir: TOP, prices, project: null, sessionIds: [], keepCall: (ts) => ts !== null && ts >= Date.parse('2026-11-27T00:00:00Z'), beforeWindow: () => false });
  // The reader keeps only sessions with a call in the window (as the CLI does); this one has none.
  const kept2 = { sessions: none.sessions.filter((s) => s.threads.some((t) => t.slots.length > 0)), meta: none.meta };
  assert.equal(kept2.sessions.length, 0);
  const metrics = computeMetrics(kept2, {
    prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: rules.metrics,
    meta: { version: 'test', rulesVersion: rules.version, projectsDir: TOP, filters: {}, generatedAt: 'test' },
  });
  assert.equal(metrics.meta.transcriptFilesNotRead, 0);
  assert.equal(metrics.meta.scanned.transcriptFilesNotRead, 5);
});
