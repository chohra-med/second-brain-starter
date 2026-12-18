// Unit tests of the counting rules of spec section 3 (same rules as usage-dashboard).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCounts, readLines, estTokens, name } from '../template/shared-skills/view-usage/lib/scan.mjs';

test('a missing count is 0 and a 5 minute write is the rest of cache_creation_input_tokens', () => {
  assert.deepEqual(readCounts({ input_tokens: 5, cache_creation_input_tokens: 100 }).counts, {
    input: 5, output: 0, cacheRead: 0, cacheWrite5m: 100, cacheWrite1h: 0,
  });
});

test('the 1 hour write is its field, and the 5 minute write never goes below 0', () => {
  const r = readCounts({ cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 150 } });
  assert.equal(r.counts.cacheWrite1h, 150);
  assert.equal(r.counts.cacheWrite5m, 0);
});

test('a count that is not a whole number or is negative is bad input', () => {
  assert.deepEqual(readCounts({ input_tokens: 1.5 }), { error: 'not a whole number' });
  assert.deepEqual(readCounts({ output_tokens: '3' }), { error: 'not a whole number' });
  assert.deepEqual(readCounts({ input_tokens: -1 }), { error: 'negative count' });
  assert.deepEqual(readCounts({ input_tokens: null }), { error: 'not a whole number' });
});

test('estimated tokens are the characters divided by four, rounded up', () => {
  assert.equal(estTokens(0), 0);
  assert.equal(estTokens(4), 1);
  assert.equal(estTokens(4001), 1001);
});

test('names outside the fixed shape print as a placeholder', () => {
  assert.equal(name('Bash'), 'Bash');
  assert.equal(name('mcp__srv__tool'), 'mcp__srv__tool');
  assert.equal(name('bad\nname'), '(unreadable name)');
  assert.equal(name('a name with spaces'), '(unreadable name)');
  assert.equal(name('plugin:skill'), 'plugin:skill');
  assert.equal(name(42), '(unreadable name)');
});

test('readLines reports a last line without a line ending as not terminated', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-lines-'));
  try {
    const file = path.join(dir, 'x.jsonl');
    fs.writeFileSync(file, '{"a":1}\n\n{"b":2}');
    const lines = [];
    for await (const l of readLines(file)) lines.push(l);
    assert.deepEqual(lines, [
      { text: '{"a":1}', terminated: true },
      { text: '', terminated: true },
      { text: '{"b":2}', terminated: false },
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a session whose first calls fall before the window has no start context and says so', async () => {
  const { scanProjects } = await import('../template/shared-skills/view-usage/lib/scan.mjs');
  const { computeMetrics } = await import('../template/shared-skills/view-usage/lib/metrics.mjs');
  const PROJECTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'view-usage', 'projects');
  const prices = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'template', 'shared-skills', 'view-usage', 'prices.json'), 'utf8')).models;
  const from = Date.parse('2026-11-26T09:00:15Z');
  const scan = await scanProjects({
    projectsDir: PROJECTS, prices, project: null, sessionIds: [],
    keepCall: (ts) => ts !== null && ts >= from,
    beforeWindow: (ts) => ts !== null && ts < from,
  });
  const metrics = computeMetrics({ sessions: scan.sessions, meta: scan.meta }, {
    prices, pricesAsOf: '2026-11-03', labels: 'none', thresholds: JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'template', 'shared-skills', 'view-usage', 'rules.json'), 'utf8')).metrics,
    meta: { version: 'test', rulesVersion: 'test', projectsDir: PROJECTS, filters: {}, generatedAt: 'test' },
  });
  const a1 = metrics.sessions.find((s) => s.shortId === 'a1000000');
  const a2 = metrics.sessions.find((s) => s.shortId === 'a2000000');
  assert.equal(a1.callsOutsideWindow, true);
  assert.equal(a1.startContext, null);
  assert.equal(a2.callsOutsideWindow, false);
  assert.equal(a2.startContext, 6000);
  assert.equal(metrics.startContext.sessions, 1, 'only the session that starts inside the window counts');
});

test('readLines joins a line that spans several chunks, and keeps every line intact', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-chunks-'));
  try {
    const long = 'é'.repeat(200000); // several 64 KB chunks, multi-byte characters
    const file = path.join(dir, 'long.jsonl');
    fs.writeFileSync(file, `short\n${long}\nlast`);
    const got = [];
    for await (const l of readLines(file)) got.push(l);
    assert.equal(got.length, 3);
    assert.equal(got[0].text, 'short');
    assert.equal(got[1].text, long);
    assert.equal(got[2].terminated, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the folder-name fallback applies only after worktrees-, and rejects a year from 1990 to 2099', async () => {
  const { folderTicketKeys } = await import('../template/shared-skills/view-usage/lib/scan.mjs');
  // A date-like worktree name: the number is a year, so it is not a ticket.
  assert.deepEqual(folderTicketKeys('-home-user--worktrees-release-2026-11-30'), []);
  // A temporary folder with a ticket-like tail but no worktrees- segment: no key.
  assert.deepEqual(folderTicketKeys('-private-var-folders-T-tmp-abc-123'), []);
  // The real case still works.
  assert.deepEqual(folderTicketKeys('-home-user-acme-app--worktrees-abc-664-b'), ['ABC-664']);
});

test('a server name is taken only when short and name-shaped before normalising; free text is unreadable', async () => {
  const { serverName } = await import('../template/shared-skills/view-usage/lib/scan.mjs');
  assert.equal(serverName('claude_ai_Gmail'), 'claude_ai_Gmail');
  assert.equal(serverName('a.b:c@d'), 'a_b_c_d');
  // More than two spaces after trimming is free text: a four-word phrase is not a name.
  assert.equal(serverName('Use this server for things'), '(unreadable name)');
  assert.equal(serverName('  one two three  '), 'one_two_three');
  assert.equal(serverName('Use this server for things and more'), '(unreadable name)');
  assert.equal(serverName('x'.repeat(61)), '(unreadable name)');
  assert.equal(serverName('Use this server, it is free text!'), '(unreadable name)');
  assert.equal(serverName(undefined), '(unreadable name)');
});

test('a count is written with its noun in the right form: one day, two days, 1,000 tokens', async () => {
  const { count } = await import('../template/shared-skills/view-usage/lib/words.mjs');
  assert.equal(count(1, 'day'), '1 day');
  assert.equal(count(2, 'day'), '2 days');
  assert.equal(count(0, 'session'), '0 sessions');
  assert.equal(count(1000, 'token'), '1,000 tokens');
});

test('a path holding a bidirectional control or a C1 control is unreadable; a plain path is not', async () => {
  const { pathOf } = await import('../template/shared-skills/view-usage/lib/scan.mjs');
  assert.equal(pathOf('/srv/app/' + String.fromCharCode(0x202e) + 'cod.txt'), '(unreadable path)');
  assert.equal(pathOf('/srv/app/' + String.fromCharCode(0x85) + 'a.txt'), '(unreadable path)');
  assert.equal(pathOf('/srv/app/' + String.fromCharCode(0x2028) + 'a.txt'), '(unreadable path)');
  assert.equal(pathOf('/srv/app/plain.txt'), '/srv/app/plain.txt');
});

test('a path holding an Arabic letter mark, a zero-width character, a word joiner or a byte-order mark is unreadable', async () => {
  const { pathOf } = await import('../template/shared-skills/view-usage/lib/scan.mjs');
  for (const code of [0x061c, 0x200b, 0x200d, 0x2060, 0xfeff]) {
    assert.equal(pathOf('/srv/app/' + String.fromCharCode(code) + 'a.txt'), '(unreadable path)', code.toString(16));
  }
});
