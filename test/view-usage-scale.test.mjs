// Scale: 140,000 synthetic calls are built in memory, written to one transcript, then scanned and summarised.
// Spreading a list this long into Math.min or Math.max used to overflow the call stack.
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

test('140,000 calls scan and summarise without a stack overflow', async () => {
  const N = 140000;
  const base = Date.parse('2026-11-26T00:00:00Z');
  const lines = new Array(N);
  for (let i = 0; i < N; i++) {
    lines[i] = JSON.stringify({
      type: 'assistant',
      timestamp: new Date(base + i * 1000).toISOString(),
      message: {
        id: `msg-${i}`,
        model: 'claude-sonnet-5-5',
        role: 'assistant',
        content: [{ type: 'text', text: 'x' }],
        usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 100000 + (i % 50000), cache_creation_input_tokens: 0 },
      },
    });
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-scale-'));
  try {
    const project = path.join(dir, '-proj-scale');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 's9000000-0000-4000-8000-000000000009.jsonl'), `${lines.join('\n')}\n`);
    const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    const scan = await scanProjects({ projectsDir: dir, prices, project: null, sessionIds: [], keepCall: () => true, beforeWindow: () => false });
    const metrics = computeMetrics(scan, {
      prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: rules.metrics,
      meta: { version: 'test', rulesVersion: rules.version, projectsDir: dir, filters: {}, generatedAt: 'test' },
    });
    assert.equal(metrics.totals.calls, N);
    assert.equal(metrics.sessions[0].calls, N);
    assert.equal(metrics.sessions[0].peakContext, 100000 + 49999 + 10);
    assert.equal(metrics.meta.daysWithCalls, 2);
    assert.equal(metrics.meta.windowDays, 1.6);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 150,000 calls with 50,000 Skill uses of 50 skills, and attribution only at the very end: the first-15 search
// must not walk to the end of the thread for every use.
test('150,000 calls with 50,000 skill uses finish the first-15 costing in under 5 seconds', async () => {
  const N = 150000;
  const base = Date.parse('2026-11-26T00:00:00Z');
  const lines = new Array(N);
  for (let i = 0; i < N; i++) {
    const content = [{ type: 'text', text: 'x' }];
    if (i % 3 === 0) content.push({ type: 'tool_use', id: `k${i}`, name: 'Skill', input: { skill: `sk${i % 50}` } });
    const extra = i === N - 1 ? { attributionSkill: 'sk0' } : {};
    lines[i] = JSON.stringify({
      type: 'assistant',
      timestamp: new Date(base + i * 1000).toISOString(),
      ...extra,
      message: {
        id: `skill-msg-${i}`, model: 'claude-sonnet-5-5', role: 'assistant', content,
        usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 },
      },
    });
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-skillscale-'));
  try {
    const project = path.join(dir, '-proj-skillscale');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 's9100000-0000-4000-8000-000000000091.jsonl'), `${lines.join('\n')}\n`);
    const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
    const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
    const scan = await scanProjects({ projectsDir: dir, prices, project: null, sessionIds: [], keepCall: () => true, beforeWindow: () => false });
    const started = Date.now();
    const metrics = computeMetrics(scan, {
      prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: rules.metrics,
      meta: { version: 'test', rulesVersion: rules.version, projectsDir: dir, filters: {}, generatedAt: 'test' },
    });
    const seconds = (Date.now() - started) / 1000;
    assert.ok(seconds < 5, `computeMetrics took ${seconds} s`);
    assert.equal(metrics.totals.calls, N);
    assert.equal(metrics.skills.find((s) => s.name === 'sk0').uses, N / 3 / 50);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
