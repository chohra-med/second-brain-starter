#!/usr/bin/env node
// Writes the synthetic transcript fixtures under test/fixtures/view-usage/. Run: node test/view-usage-make-fixtures.mjs
// Every prompt, answer, thinking, command, tool result, title, hook output and cron prompt
// carries the marker ZZSECRETZZ, so the privacy tests can check that it never reaches output.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures', 'view-usage');
const M = 'ZZSECRETZZ';
const SONNET = 'claude-sonnet-5-5';
const HAIKU = 'claude-haiku-5-5';
const MYSTERY = 'claude-mystery-1';
const OPUS = 'claude-opus-5-5';

// A string of exactly n characters that starts with the marker.
const filler = (n) => `${M} `.padEnd(n, 'a');
const textBlock = (s) => ({ type: 'text', text: s });
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });
const humanTurn = (ts, s) => ({ type: 'user', timestamp: ts, message: { role: 'user', content: s } });
const toolResult = (ts, id, content) => ({
  type: 'user',
  timestamp: ts,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
});
const attachment = (ts, body) => ({ type: 'attachment', timestamp: ts, attachment: body });

// Usage block. c5 and c1 are the 5 minute and 1 hour cache write counts; omit them to leave cache_creation out.
function usage({ input, output, cr = 0, cc = 0, c5, c1 }) {
  const u = { input_tokens: input, output_tokens: output, cache_read_input_tokens: cr, cache_creation_input_tokens: cc };
  if (c5 !== undefined || c1 !== undefined) {
    u.cache_creation = {};
    if (c5 !== undefined) u.cache_creation.ephemeral_5m_input_tokens = c5;
    if (c1 !== undefined) u.cache_creation.ephemeral_1h_input_tokens = c1;
  }
  return u;
}

function assistant(ts, id, model, content, use, extra = {}) {
  return { type: 'assistant', timestamp: ts, message: { id, model, role: 'assistant', content: [content].flat(), usage: use }, ...extra };
}

const jsonl = (objs) => objs.map((o) => JSON.stringify(o)).join('\n') + '\n';

function writeFile(rel, text) {
  const full = path.join(FIXTURES, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
}

const SID_A1 = 'a1000000-0000-4000-8000-000000000001';
const SID_A2 = 'a2000000-0000-4000-8000-000000000002';
const SID_B1 = 'b1000000-0000-4000-8000-000000000003';
const SID_BAD = 'c1000000-0000-4000-8000-000000000004';
const E2E_TOP = 'e1000000-0000-4000-8000-000000000001';

// Session A1, main thread: 6 calls (m3 is synthetic), 4 tool results, one compaction, two human turns.
const a1Main = [
  humanTurn('2026-11-26T09:00:00Z', `${M} please fix the build`),
  assistant('2026-11-26T09:00:10Z', 'm1', SONNET, [textBlock(M), toolUse('t1', 'Bash', { command: `${M} ls` })],
    usage({ input: 1000, output: 200, cc: 5000, c5: 4000, c1: 1000 })),
  toolResult('2026-11-26T09:00:12Z', 't1', filler(400)),
  assistant('2026-11-26T09:00:20Z', 'mid2', SONNET, [textBlock(M)], usage({ input: 1, output: 1 })),
  assistant('2026-11-26T09:00:21Z', 'mid2', SONNET, [textBlock(M), toolUse('t2', 'Read', { file_path: 'src/app.ts' })],
    usage({ input: 500, output: 300, cr: 8000 })),
  toolResult('2026-11-26T09:00:22Z', 't2', [textBlock(filler(8005))]),
  assistant('2026-11-26T09:00:30Z', 'm3', '<synthetic>', [textBlock(M)], usage({ input: 0, output: 0 })),
  assistant('2026-11-26T09:01:00Z', 'm4', SONNET, [textBlock(M), toolUse('t3', 'Skill', { skill: 'review-helper' })],
    usage({ input: 200, output: 50, cr: 13000 }), { attributionSkill: 'review-helper' }),
  toolResult('2026-11-26T09:01:02Z', 't3', filler(1200)),
  assistant('2026-11-26T09:02:00Z', 'm5', SONNET,
    [toolUse('t4', 'Agent', { subagent_type: 'code-reviewer', model: HAIKU, prompt: M })],
    usage({ input: 300, output: 100, cr: 13000, cc: 1000, c5: 0, c1: 1000 })),
  toolResult('2026-11-26T09:02:30Z', 't4', filler(800)),
  { type: 'system', subtype: 'compact_boundary', timestamp: '2026-11-26T09:03:00Z', compactMetadata: { preTokens: 150000, postTokens: 20000 } },
  assistant('2026-11-26T09:03:10Z', 'm6', SONNET, [textBlock(M)], usage({ input: 100, output: 50, cr: 20000 })),
  { type: 'system', subtype: 'turn_duration', timestamp: '2026-11-26T09:04:00Z', durationMs: 120000 },
  humanTurn('2026-11-26T09:05:00Z', `${M} next`),
  assistant('2026-11-26T09:05:10Z', 'm7', SONNET, [textBlock(M)], usage({ input: 10, output: 5 })),
];

// Sub-agent of A1: 2 calls; s1b is written twice and only its last line counts.
const a1Sub = [
  assistant('2026-11-26T09:02:05Z', 's1a', HAIKU, [textBlock(M)], usage({ input: 2000, output: 400, cr: 10000 })),
  assistant('2026-11-26T09:02:10Z', 's1b', HAIKU, [textBlock(M)], usage({ input: 5, output: 5 })),
  assistant('2026-11-26T09:02:11Z', 's1b', HAIKU, [textBlock(M)], usage({ input: 2100, output: 300, cr: 12000 })),
  // The same message id as the main file's first call: counted once, the main file wins.
  assistant('2026-11-26T09:02:12Z', 'm1', HAIKU, [textBlock(M)], usage({ input: 9999, output: 9 })),
];

// Session A2: a custom title, a scheduled fire, a gap of more than 60 minutes, a synthetic line,
// and a last line that is still being written (no line ending, not valid JSON).
const a2Lines = [
  { type: 'custom-title', sessionId: SID_A2, customTitle: `ABC-123 ${M}` },
  humanTurn('2026-11-26T10:00:00Z', `${M} nightly check`),
  assistant('2026-11-26T10:00:05Z', 'n1', SONNET, [textBlock(M)], usage({ input: 3000, output: 100, c1: 3000 })),
  { type: 'user', isMeta: true, timestamp: '2026-11-26T10:00:08Z', message: { role: 'user', content: `${M} meta` } },
  { type: 'system', subtype: 'scheduled_task_fire', timestamp: '2026-11-26T10:00:30Z', taskId: 'nightly-report', cron: '0 3 * * *', prompt: M },
  humanTurn('2026-11-26T10:00:31Z', `${M} the fire's own prompt`),
  assistant('2026-11-26T10:00:40Z', 'n2', SONNET, [textBlock(M)], usage({ input: 500, output: 50, cr: 6000 })),
  assistant('2026-11-26T11:30:00Z', 'n3', SONNET, [textBlock(M)], usage({ input: 100, output: 10, cr: 6500, cc: 2000 })),
  assistant('2026-11-26T11:30:05Z', 'n4', '<synthetic>', [textBlock(M)], usage({ input: 0, output: 0 })),
  { type: 'system', subtype: 'turn_duration', timestamp: '2026-11-26T11:31:00Z', durationMs: 60000 },
];
const a2Partial = `{"type":"assistant","timestamp":"2026-11-26T11:32:00Z","message":{"id":"n5","model":"${SONNET}","content":[{"type":"text","text":"${M}`;

// Session B1 (dated 2026-11-20): start attachments of every kind, an unpriced model, an MCP tool,
// a task notification, and one unknown attachment type.
const b1Main = [
  attachment('2026-11-20T07:59:59Z', { type: 'skill_listing', content: `- review-helper: ${M} use it\n- deploy-thing: ${M}`, names: ['review-helper', 'deploy-thing'], skillCount: 2 }),
  attachment('2026-11-20T07:59:59Z', { type: 'invoked_skills', skills: [{ name: 'review-helper', path: '/x/SKILL.md', content: `${M} body` }] }),
  attachment('2026-11-20T07:59:59Z', { type: 'deferred_tools_delta', addedNames: ['mcp__srv__tool'], addedLines: [`mcp__srv__tool: ${M}`], removedNames: [] }),
  attachment('2026-11-20T07:59:59Z', { type: 'deferred_tools_record', entries: [{ name: 'mcp__srv__tool', schema: M }] }),
  attachment('2026-11-20T07:59:59Z', { type: 'prompt_snapshot', systemPrompt: `${M}${'x'.repeat(396)}`, tools: [{ name: 'Bash', description: M }] }),
  attachment('2026-11-20T07:59:59Z', { type: 'mcp_instructions_delta', addedNames: ['srv'], addedBlocks: [M] }),
  // Free text where a server name should be: it must print as unreadable, never as a name.
  attachment('2026-11-20T07:59:59Z', { type: 'mcp_instructions_delta', addedNames: [`Use this server for ${M} and for anything else written in a long instruction line`], addedBlocks: [M] }),
  attachment('2026-11-20T07:59:59Z', { type: 'agent_listing_delta', addedTypes: ['code-reviewer'], addedLines: [`- code-reviewer: ${M}`] }),
  attachment('2026-11-20T07:59:59Z', { type: 'instructions', files: [{ path: '/proj/CLAUDE.md', content: M }, { path: '/srv/MEMORY.md', content: M }] }),
  attachment('2026-11-20T07:59:59Z', { type: 'hook_success', hookEvent: 'SessionStart', stdout: M, content: 'x' }),
  attachment('2026-11-20T07:59:59Z', { type: 'session_context', note: M }),
  attachment('2026-11-20T07:59:59Z', { type: 'zzz_new', body: M }),
  humanTurn('2026-11-20T08:00:00Z', `${M} hi`),
  assistant('2026-11-20T08:00:05Z', 'b1', MYSTERY, [textBlock(M)], usage({ input: 1000, output: 100 })),
  assistant('2026-11-20T08:00:10Z', 'b2', HAIKU, [textBlock(M), toolUse('tm1', 'mcp__srv__tool', { q: M }),
    // Names the model wrote with spaces: they must print as unreadable.
    toolUse('tm2', 'Skill', { skill: `bad skill ${M}` }), toolUse('tm3', 'Agent', { subagent_type: `bad type ${M}`, model: `bad model ${M}` }),
    toolUse('tm4', `mcp__srv tool ${M}`, {})],
    usage({ input: 1000, output: 100, cr: 2000 })),
  toolResult('2026-11-20T08:00:12Z', 'tm1', filler(40)),
  attachment('2026-11-20T08:05:00Z', { type: 'queued_command', commandMode: 'task-notification', prompt: M }),
  assistant('2026-11-20T08:05:10Z', 'b3', HAIKU, [textBlock(M)], usage({ input: 10, output: 10, cr: 3000 }), { attributionSkill: `bad attr ${M}` }),
];
const b1Sub = [
  assistant('2026-11-20T08:00:20Z', 'x1', HAIKU, [textBlock(M)], usage({ input: 50, output: 5 })),
];

function sessionMeta(agentId, agentType, extra = {}) {
  return { agentType, model: HAIKU, spawnDepth: 1, parentAgentId: null, finished: true, agentId, ...extra };
}

function makeFixtures() {
  fs.rmSync(FIXTURES, { recursive: true, force: true });

  writeFile(`projects/-proj-alpha/${SID_A1}.jsonl`, jsonl(a1Main));
  writeFile(`projects/-proj-alpha/${SID_A1}/subagents/agent-s1.jsonl`, jsonl(a1Sub));
  writeFile(`projects/-proj-alpha/${SID_A1}/subagents/agent-s1.meta.json`, JSON.stringify(sessionMeta('s1', 'code-reviewer')));

  writeFile(`projects/-proj-alpha/${SID_A2}.jsonl`, jsonl(a2Lines) + a2Partial);

  writeFile(`projects/-proj-beta/${SID_B1}.jsonl`, jsonl(b1Main));
  writeFile(`projects/-proj-beta/${SID_B1}/subagents/agent-s2.jsonl`, jsonl(b1Sub));
  writeFile(`projects/-proj-beta/${SID_B1}/subagents/agent-s2.meta.json`, JSON.stringify(sessionMeta('s2', 'Explore')));
  writeFile(`projects/-proj-beta/${SID_B1}/subagents/agent-s3.jsonl`, jsonl([humanTurn('2026-11-20T08:10:00Z', M)]));

  // The links that test the scanner's skipping are not written here: see LINKS below.

  // A separate folder with a bad token count, used only by the exit code test.
  writeFile(`bad-projects/-proj-bad/${SID_BAD}.jsonl`, jsonl([
    assistant('2026-11-26T12:00:00Z', 'x', SONNET, [textBlock(M)], { input_tokens: 1.5, output_tokens: 1 }),
  ]));
}

// Writes one file of an end-to-end scenario, below test/fixtures/view-usage-e2e/.
const writeE2E = (rel, text) => {
  const full = path.join(E2E, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
};

// Only --write regenerates the folder. Without it the file does nothing, so `node --test` can load it safely.
// End-to-end scenarios, each in its own folder so that its start-context median is its own.
// Every number they are checked against is worked out by hand in test/e2e.test.mjs.
const E2E = path.join(HERE, 'fixtures', 'view-usage-e2e');
const at = (sec) => `2026-11-26T${sec}Z`;
const pad = (n) => String(n).padStart(2, '0');
const ts10 = (i) => at(`10:00:${pad(10 + i)}`);
const ts09 = (i) => at(`09:00:${pad(10 + i)}`);

// "top": opus calls with a 200k context, a 90-minute gap with a 300k cache write, two scheduled calls at 300k,
// and four sub-agent runs of one reviewer type. Hook output before the first and after the first human turn counts.
function topLines() {
  const calls = Array.from({ length: 20 }, (_, i) => assistant(ts10(i), `o${i}`, OPUS, [textBlock(M)], usage({ cr: 200000 })));
  return [
    attachment(at('09:59:50'), { type: 'hook_success', hookEvent: 'SessionStart', stdout: 'x'.repeat(40), content: '' }),
    humanTurn(at('09:59:51'), `${M} first prompt`),
    attachment(at('09:59:52'), { type: 'hook_additional_context', hookEvent: 'UserPromptSubmit', content: ['y'.repeat(60)] }),
    ...calls,
    humanTurn(at('10:00:35'), `${M} second prompt`),
    attachment(at('10:00:36'), { type: 'hook_success', hookEvent: 'UserPromptSubmit', stdout: 'z'.repeat(80), content: '' }),
    assistant(at('11:30:00'), 'o20', OPUS, [textBlock(M)], usage({ cc: 300000, c5: 300000 })),
    { type: 'system', subtype: 'scheduled_task_fire', timestamp: at('11:30:05'), taskId: 'nightly', cron: '0 3 * * *', prompt: M },
    humanTurn(at('11:30:06'), `${M} scheduled prompt`),
    assistant(at('11:30:10'), 's0', OPUS, [textBlock(M)], usage({ cr: 300000 })),
    assistant(at('11:30:20'), 's1', OPUS, [textBlock(M)], usage({ cr: 300000 })),
  ];
}

// "skill": a skill used at call 0 whose next 20 calls carry its attribution; a second use after them finds none.
// Calls cost 2.00 each (1,000,000 input at sonnet's 2.00 per million), call 0 costs 0.002.
function skillLines() {
  const calls = [
    assistant(ts09(0), 'c0', SONNET, [textBlock(M), toolUse('k0', 'Skill', { skill: 'alpha' })], usage({ input: 1000 })),
  ];
  calls.push(toolResult(at('09:00:11'), 'k0', filler(40)));
  for (let i = 1; i <= 30; i++) {
    const extra = i <= 20 ? { attributionSkill: 'alpha' } : {};
    const content = i === 25 ? [textBlock(M), toolUse('k25', 'Skill', { skill: 'alpha' })] : [textBlock(M)];
    calls.push(assistant(ts09(i), `c${i}`, SONNET, content, usage({ input: 1000000 }), extra));
  }
  // A scheduled fire whose cron and task are phrases, and a Read whose path is a phrase: both must print as unreadable.
  calls.push({ type: 'system', subtype: 'scheduled_task_fire', timestamp: at('09:01:00'), taskId: `nightly ${M}`, cron: `every ${M} night at midnight`, prompt: M });
  calls.push(assistant(at('09:01:05'), 'c31', SONNET, [textBlock(M), toolUse('r1', 'Read', { file_path: `please read ${M} now` })], usage({ input: 1000000 })));
  calls.push(toolResult(at('09:01:06'), 'r1', filler(40)));
  calls.push(assistant(at('09:01:10'), 'c32', SONNET, [textBlock(M), toolUse('r2', 'Read', { file_path: `please read ${M} now` })], usage({ input: 1000000 })));
  calls.push(toolResult(at('09:01:11'), 'r2', filler(40)));
  return [
    attachment(at('08:59:00'), { type: 'prompt_snapshot', systemPrompt: ['a'.repeat(100), 'b'.repeat(50)], tools: [] }),
    attachment(at('08:59:01'), { type: 'date', date: '2026-11-26', changed: true }),
    humanTurn(at('09:00:00'), `${M} run the skill`),
    ...calls,
  ];
}

function makeE2E() {
  fs.rmSync(E2E, { recursive: true, force: true });
  const top = 'e1000000-0000-4000-8000-000000000001';
  writeE2E(`top/projects/-proj-e2e-top/${top}.jsonl`, jsonl(topLines()));
  for (let g = 1; g <= 4; g++) {
    const sub = `top/projects/-proj-e2e-top/${top}/subagents`;
    writeE2E(`${sub}/agent-g${g}.jsonl`, jsonl([assistant(at(`10:00:4${g}`), `g${g}c`, OPUS, [textBlock(M)], usage({ cr: 1000 }))]));
    writeE2E(`${sub}/agent-g${g}.meta.json`, JSON.stringify({ agentType: 'sdd-reviewer', spawnDepth: 1, parentAgentId: null, finished: true }));
  }
  // Two runs with no calls: their model comes from meta.json through the alias table; an unknown alias is named so.
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/agent-h1.jsonl`, jsonl([humanTurn(at('10:01:00'), M)]));
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/agent-h1.meta.json`, JSON.stringify({ agentType: 'helper', model: 'opus', finished: true }));
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/agent-h2.jsonl`, jsonl([humanTurn(at('10:01:01'), M)]));
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/agent-h2.meta.json`, JSON.stringify({ agentType: 'helper', model: 'mystery-alias', finished: true }));
  const skill = 'e2000000-0000-4000-8000-000000000002';
  // A workflow run nested under subagents/workflows/<run>/ is read; a stray transcript name is not, and neither is a
  // transcript seven folders down (beyond the depth limit of six). The deep one carries a large call so that reading it would show.
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/workflows/wf_1/agent-w1.jsonl`, jsonl([assistant(at('10:01:10'), 'w1c', OPUS, [textBlock(M)], usage({ cr: 1000 }))]));
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/workflows/wf_1/agent-w1.meta.json`, JSON.stringify({ agentType: 'workflow-agent', model: OPUS, finished: true }));
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/notes.jsonl`, jsonl([humanTurn(at('10:01:20'), M)]));
  writeE2E(`top/projects/-proj-e2e-top/${top}/subagents/d1/d2/d3/d4/d5/d6/d7/agent-deep.jsonl`, jsonl([assistant(at('10:01:30'), 'deep1', OPUS, [textBlock(M)], usage({ cr: 1000000 }))]));
  // Transcripts the reader never reads: one outside subagents in a kept session, and two in session folders that have
  // no main transcript (one of them because its main transcript is a link, which is skipped and counted).
  writeE2E(`top/projects/-proj-e2e-top/${top}/other/agent-x.jsonl`, jsonl([humanTurn(at('10:01:40'), M)]));
  writeE2E('top/projects/-proj-e2e-top/f9000000-0000-4000-8000-000000000009/subagents/agent-o.jsonl', jsonl([humanTurn(at('10:01:50'), M)]));
  writeE2E('top/projects/-proj-e2e-top/f8000000-0000-4000-8000-000000000008/subagents/agent-q.jsonl', jsonl([humanTurn(at('10:01:55'), M)]));
  // The linked transcript and the linked folder (see LINKS) are made at run time, not stored here.
  // The same tool result replayed in a second file of the session: counted once.
  writeE2E(`skill/projects/-proj-e2e-skill/${skill}/subagents/agent-d1.jsonl`, jsonl([toolResult(at('09:00:12'), 'k0', filler(400))]));
  writeE2E(`skill/projects/-proj-e2e-skill/${skill}.jsonl`, jsonl(skillLines()));
}

// Links are not stored in the skill folder (a zip may not keep them). The tests make them at run time, in a temporary
// copy of the fixtures, from this list: where each link sits (under the fixture root named in root) and its target,
// written relative to the folder the link sits in, as symlinkSync expects.
export const LINKS = [
  { root: 'fixtures/view-usage', at: 'projects/-proj-beta/link.jsonl', to: `${SID_B1}.jsonl` },
  { root: 'fixtures/view-usage', at: `projects/-proj-beta/${SID_B1}/subagents/agent-link.jsonl`, to: 'agent-s2.jsonl' },
  { root: 'fixtures/view-usage', at: `projects/-proj-beta/${SID_B1}/subagents/agent-s3.meta.json`, to: 'agent-s2.meta.json' },
  { root: 'fixtures/view-usage-e2e', at: 'top/projects/-proj-e2e-top/f8000000-0000-4000-8000-000000000008.jsonl', to: `${E2E_TOP}.jsonl` },
  { root: 'fixtures/view-usage-e2e', at: `top/projects/-proj-e2e-top/${E2E_TOP}/subagents/wfl`, to: 'workflows' },
];

// Only --write regenerates the folders. Without it the file does nothing, so `node --test` can load it safely.
if (process.argv.includes('--write')) {
  makeFixtures();
  makeE2E();
} else console.log('Run with --write to regenerate test/fixtures/view-usage/ and test/fixtures/view-usage-e2e/.');
