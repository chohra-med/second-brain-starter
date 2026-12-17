// Stage cost (m.stages) and warm cache breaks (m.idle.warmBreaks), driven through the real scanner on small
// synthetic transcripts written to a temporary folder. The numbers are worked out by hand here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProjects } from '../template/shared-skills/view-usage/lib/scan.mjs';
import { computeMetrics } from '../template/shared-skills/view-usage/lib/metrics.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', 'template', 'shared-skills', 'view-usage');
const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
const near = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) < eps, `${actual} is not ${expected}`);

const SID = 'd3000000-0000-4000-8000-000000000001';
const BASE = Date.parse('2026-11-26T09:00:00Z');
const at = (sec) => new Date(BASE + sec * 1000).toISOString();
// One assistant call on claude-sonnet-5-5: write is the 5 minute cache write, read the cache read.
const call = (id, sec, write, read = 0, input = 10) => ({
  type: 'assistant',
  timestamp: at(sec),
  message: {
    id, model: 'claude-sonnet-5-5', role: 'assistant', content: [{ type: 'text', text: 'x' }],
    usage: { input_tokens: input, output_tokens: 1, cache_read_input_tokens: read, cache_creation_input_tokens: write },
  },
});
const lines = (calls) => calls.map((c) => JSON.stringify(c)).join('\n') + '\n';

// Main thread: 0 min (first call), 2 min (warm, large write: a break), 12 min (gap of 10 min: not a break),
// 14 min (warm, small write: not), 16 min (warm, large write but only 20% of the context: not).
const MAIN = [
  call('m1', 0, 30000),
  call('mid2', 120, 30000),
  call('m3', 720, 30000),
  call('m4', 840, 5000, 50000),
  call('m5', 960, 25000, 100000),
];

// Sub-agent threads, one per type. The plan thread's first call is a large write: a first call is never a break.
const SUBS = [
  { file: 'agent-plan', agentType: 'sdd-planner', calls: [call('s1', 300, 30000), call('s2', 360, 1000)] },
  { file: 'agent-impl', agentType: 'sdd-implementer', calls: [call('i1', 420, 2000)] },
  { file: 'agent-review', agentType: 'sdd-verifier', calls: [call('r1', 480, 2000)] },
  { file: 'agent-other', agentType: 'helper-x', calls: [call('o1', 540, 0)] },
  { file: 'agent-untyped', agentType: null, calls: [call('u1', 600, 0)] },
];

function writeTree(dir, main = MAIN, subs = SUBS) {
  const project = path.join(dir, '-proj-d3');
  fs.mkdirSync(path.join(project, SID, 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(project, `${SID}.jsonl`), lines(main));
  for (const s of subs) {
    fs.writeFileSync(path.join(project, SID, 'subagents', `${s.file}.jsonl`), lines(s.calls));
    const meta = s.agentType === null ? {} : { agentType: s.agentType };
    fs.writeFileSync(path.join(project, SID, 'subagents', `${s.file}.meta.json`), JSON.stringify(meta));
  }
  return dir;
}

async function analyse({ main = MAIN, subs = SUBS, thresholds = rules.metrics } = {}) {
  const dir = writeTree(fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-d3-')), main, subs);
  try {
    const scan = await scanProjects({ projectsDir: dir, prices, project: null, sessionIds: [], keepCall: () => true, beforeWindow: () => false });
    return computeMetrics(scan, {
      prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds,
      meta: { version: 'test', rulesVersion: rules.version, projectsDir: dir, filters: {}, generatedAt: 'test' },
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('stage: each sub-agent type lands in its stage, an unmatched or untyped sub-agent in other, the main thread in main', async () => {
  const m = await analyse();
  assert.deepEqual(m.stages.rows.map((r) => r.stage), ['plan', 'implement', 'review', 'other', 'main']);
  const row = Object.fromEntries(m.stages.rows.map((r) => [r.stage, r]));
  assert.equal(row.plan.runs, 1);
  assert.equal(row.plan.calls, 2);
  assert.equal(row.implement.runs, 1);
  assert.equal(row.implement.calls, 1);
  assert.equal(row.review.runs, 1);
  assert.equal(row.review.calls, 1);
  assert.equal(row.other.runs, 2, 'helper-x and the untyped run');
  assert.equal(row.other.calls, 2);
  assert.equal(row.main.runs, 1);
  assert.equal(row.main.calls, 5);
});

test('stage: the stage costs sum to the total, and the total equals the session totals cost', async () => {
  const m = await analyse();
  const sum = m.stages.rows.reduce((t, r) => t + r.costUsd, 0);
  near(sum, m.stages.totalCostUsd, 1e-5);
  near(m.stages.totalCostUsd, m.totals.costUsd, 1e-5);
  near(m.stages.rows.reduce((t, r) => t + r.share, 0), 1, 1e-5);
  const plan = m.stages.rows.find((r) => r.stage === 'plan');
  near(plan.share, plan.costUsd / m.stages.totalCostUsd, 1e-5);
});

test('warm break: only the warm call with a large write and most of its context is counted, with its rewrite and read cost', async () => {
  const m = await analyse();
  const wb = m.idle.warmBreaks;
  // Counted: mid2 (2 min after m1, 30000 written of 30010). Not counted: m1 (first call), m3 (10 min gap), m4 (small
  // write), m5 (write is 20% of the context), s1 (first call of its thread), s2 (small write).
  assert.equal(wb.calls, 1);
  assert.equal(wb.cacheWriteTokens, 30000);
  // 30000 tokens at the cache-write price 2.50 per million, and at the cache-read price 0.10 per million.
  near(wb.rewriteCostUsd, 0.075, 1e-6);
  near(wb.readCostUsd, 0.003, 1e-6);
  // The existing buckets are unchanged in shape.
  assert.equal(m.idle.gt60m.calls, 0);
});

test('stage: a sub-agent type that matches the suffixes of two stages lands in the stage first in the key order', async () => {
  // sdd-verifier matches 'verifier' under plan and under review; plan comes first, so both sub-agents run in plan.
  const thresholds = { ...rules.metrics, stageSuffixes: { plan: ['planner', 'verifier'], implement: ['implementer'], review: ['verifier'] } };
  const m = await analyse({ thresholds });
  const row = Object.fromEntries(m.stages.rows.map((r) => [r.stage, r]));
  assert.equal(row.plan.runs, 2, 'sdd-planner and sdd-verifier');
  assert.equal(row.plan.calls, 3);
  assert.equal(row.review.runs, 0);
  assert.equal(row.review.calls, 0);
});

test('warm break: a call whose gap equals the warm gap exactly, with a large write, is counted', async () => {
  // Gap of exactly 5 minutes (300 seconds) is within the warm gap (the condition is g <= warm).
  const m = await analyse({ main: [call('e1', 0, 30000), call('e2', 300, 30000)], subs: [] });
  assert.equal(m.idle.warmBreaks.calls, 1);
  assert.equal(m.idle.warmBreaks.cacheWriteTokens, 30000);
  assert.equal(m.idle.gt5m.calls, 0, 'a gap equal to the warm gap is not a longer gap');
});

test('gt5m bucket: the one main-thread call after a 10 minute gap is counted, with its 30000 cache-write tokens', async () => {
  // Gaps over 5 minutes in the test transcript: m3 (10 minutes after mid2) only. First calls of each thread have no gap.
  const m = await analyse();
  assert.equal(m.idle.gt5m.calls, 1);
  assert.equal(m.idle.gt5m.cacheWriteTokens, 30000);
  assert.equal(m.idle.gt60m.calls, 0);
});
