// Reads the transcript folder and returns one record per session, holding only numbers and
// sanitised names. Counting rules follow usage-dashboard.mjs (spec section 3). No message text is kept.
import fs from 'node:fs';
import path from 'node:path';

export const CLASSES = ['input', 'output', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h'];
const SYNTHETIC = '<synthetic>';
// Names carry no spaces; only cron expressions and paths may hold them.
const NAME_RE = /^[A-Za-z0-9_.:@\/-]{1,120}$/;
// A cron value is 5 or 6 space-separated fields. Letters appear only as a day or month name, or as L, W or #.
const CRON_FIELD_RE = /^[0-9*/,\-?LW#A-Za-z]{1,20}$/;
const CRON_NAME_RE = /^(MON|TUE|WED|THU|FRI|SAT|SUN|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)$/i;
const cronToken = (t) => {
  const base = t.replace(/#\d+$/, '');
  return !/[A-Za-z]/.test(base) || CRON_NAME_RE.test(base) || /^\d*[LW]$/i.test(base) || /^LW$/i.test(base);
};
// A path starts like a path (/, ~, ./, ../ or a drive letter) and holds no control characters.
const PATH_START_RE = /^(\/|~|\.\/|\.\.\/|[A-Za-z]:[\\/])/;
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060\u2066-\u2069\ufeff]/;
const TICKET_RE = /\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g;
// A ticket key inside a project folder name (for example a worktree named after a ticket), matched case-insensitively.
const FOLDER_TICKET_RE = /(?:^|[^A-Za-z0-9])([A-Za-z]{2,10})-(\d{1,6})(?=[^A-Za-z0-9]|$)/g;
// Ticket keys from a worktree folder name. Only the part after "worktrees-" counts, and a number that is a year
// from 1990 to 2099 is not a ticket. Any other folder name gives no key.
export const folderTicketKeys = (project) => {
  const at = project.indexOf('worktrees-');
  if (at === -1) return [];
  const tail = project.slice(at + 'worktrees-'.length);
  const keys = [...tail.matchAll(FOLDER_TICKET_RE)]
    .filter((m) => !(Number(m[2]) >= 1990 && Number(m[2]) <= 2099))
    .map((m) => `${m[1].toUpperCase()}-${m[2]}`);
  return [...new Set(keys)];
};
const IMAGE_TOKENS = 1500;
const UNKNOWN_TOOL = '(unknown tool)';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const lengthOf = (v) => (typeof v === 'string' ? v.length : 0);
const jsonLength = (v) => (JSON.stringify(v) ?? '').length;
export const estTokens = (chars) => Math.ceil(chars / 4);
export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

// A name printed in output must match the fixed shape; anything else becomes a placeholder.
export const name = (v) => (typeof v === 'string' && NAME_RE.test(v) ? v : '(unreadable name)');
export const pathOf = (v) => (typeof v === 'string' && v.length <= 300 && PATH_START_RE.test(v) && !CONTROL_RE.test(v) ? v : '(unreadable path)');
export const cronOf = (v) => {
  if (typeof v !== 'string') return '(unreadable cron)';
  const fields = v.trim().split(/\s+/);
  const shaped = (fields.length === 5 || fields.length === 6) && fields.every((f) => CRON_FIELD_RE.test(f) && f.split(/[,\-/]/).every(cronToken));
  return shaped ? fields.join(' ') : '(unreadable cron)';
};
const countKey = (map, key) => map.set(name(key), (map.get(name(key)) ?? 0) + 1);
const parseTime = (ts) => {
  const t = typeof ts === 'string' ? Date.parse(ts) : NaN;
  return Number.isNaN(t) ? null : t;
};
function noteTime(session, ts) {
  const t = parseTime(ts);
  if (t === null) return;
  if (session.start === null || t < session.start) session.start = t;
  if (session.end === null || t > session.end) session.end = t;
}

// Returns { counts } or { error } for the usage object of one assistant line.
// An absent field counts as 0; a present field (even null) must be a whole number of zero or more.
export function readCounts(usage) {
  const cc = isObj(usage.cache_creation) ? usage.cache_creation : {};
  const fields = {
    input: usage.input_tokens,
    output: usage.output_tokens,
    cacheRead: usage.cache_read_input_tokens,
    cacheWriteAll: usage.cache_creation_input_tokens,
    cacheWrite5m: cc.ephemeral_5m_input_tokens,
    cacheWrite1h: cc.ephemeral_1h_input_tokens,
  };
  const v = {};
  for (const [k, x] of Object.entries(fields)) {
    if (x === undefined) continue;
    if (typeof x !== 'number' || !Number.isInteger(x)) return { error: 'not a whole number' };
    if (x < 0) return { error: 'negative count' };
    v[k] = x;
  }
  // The 1 hour count is its field when present. The 5 minute count is its field when present,
  // else the rest of cache_creation_input_tokens (never below 0).
  const cacheWrite1h = v.cacheWrite1h ?? 0;
  const cacheWrite5m = v.cacheWrite5m ?? Math.max(0, (v.cacheWriteAll ?? 0) - cacheWrite1h);
  return {
    counts: { input: v.input ?? 0, output: v.output ?? 0, cacheRead: v.cacheRead ?? 0, cacheWrite5m, cacheWrite1h },
  };
}

// Yields { text, terminated } for every line, splitting on the newline byte in chunks.
// The part of a line that arrived in earlier chunks is kept as pieces and joined once, when its newline arrives.
export async function* readLines(file) {
  let pieces = [];
  for await (const chunk of fs.createReadStream(file)) {
    let start = 0;
    for (let nl = chunk.indexOf(0x0a, start); nl !== -1; nl = chunk.indexOf(0x0a, start)) {
      const tail = chunk.subarray(start, nl);
      const bytes = pieces.length ? Buffer.concat([...pieces, tail]) : tail;
      pieces = [];
      yield { text: bytes.toString('utf8'), terminated: true };
      start = nl + 1;
    }
    if (start < chunk.length) pieces.push(Buffer.from(chunk.subarray(start)));
  }
  if (pieces.length) yield { text: Buffer.concat(pieces).toString('utf8'), terminated: false };
}

function toolInfo(block) {
  const input = isObj(block.input) ? block.input : {};
  return {
    name: name(block.name),
    path: block.name === 'Read' ? pathOf(input.file_path) : null,
    skill: block.name === 'Skill' && typeof input.skill === 'string' ? name(input.skill) : null,
    subagentType: block.name === 'Agent' && typeof input.subagent_type === 'string' ? name(input.subagent_type) : null,
    agentModel: block.name === 'Agent' && typeof input.model === 'string' ? name(input.model) : null,
  };
}

function collectToolUses(c, content, key) {
  if (!Array.isArray(content)) return;
  for (const b of content) {
    if (!isObj(b) || b.type !== 'tool_use') continue;
    if (typeof b.id === 'string') {
      if (c.seenToolIds.has(b.id)) continue;
      c.seenToolIds.add(b.id);
      c.toolInfo.set(b.id, toolInfo(b));
    }
    const list = c.uses.get(key) ?? [];
    list.push(toolInfo(b));
    c.uses.set(key, list);
  }
}

function recordCall(c, key, obj, msg, counts) {
  // A message id already counted in an earlier file of the same session is counted once (the first file wins).
  if (!c.slotOf.has(key) && c.session.seenIds.has(key)) return;
  const raw = typeof msg.model === 'string' ? msg.model : '';
  const row = c.env.prices && has(c.env.prices, raw) ? c.env.prices[raw] : null;
  const cost = row === null ? null : CLASSES.reduce((s, k) => s + counts[k] * row[k], 0) / 1e6;
  const attr = typeof obj.attributionSkill === 'string' && obj.attributionSkill !== '' ? name(obj.attributionSkill) : null;
  const attrAgent = typeof obj.attributionAgent === 'string' && obj.attributionAgent !== '' ? name(obj.attributionAgent) : null;
  const slot = {
    key,
    ts: parseTime(obj.timestamp),
    model: name(raw),
    counts,
    cost,
    priced: row !== null,
    crPrice: row === null ? 0 : row.cacheRead / 1e6,
    writeCost: row === null ? null : (counts.cacheWrite5m * row.cacheWrite5m + counts.cacheWrite1h * row.cacheWrite1h) / 1e6,
    ctx: counts.input + counts.cacheRead + counts.cacheWrite5m + counts.cacheWrite1h,
    fresh: counts.input + counts.cacheWrite5m + counts.cacheWrite1h + counts.output,
    attr,
    attrAgent,
    turn: -1,
    tools: [],
    kept: false,
  };
  const index = c.slotOf.get(key);
  if (index === undefined) {
    c.slotOf.set(key, c.th.slots.length);
    c.th.slots.push(slot);
  } else {
    c.th.slots[index] = slot; // the last line of a message carries its usage
  }
}

function onAssistant(c, obj) {
  const msg = isObj(obj.message) ? obj.message : null;
  let counts = null;
  if (msg && isObj(msg.usage)) {
    const r = readCounts(msg.usage);
    if (r.error) return c.bad(c.lineNo, r.error);
    counts = r.counts;
  }
  noteTime(c.session, obj.timestamp);
  if (!msg) return;
  // A line without a message id is its own call; the NUL prefix keeps such keys apart from real ids.
  const key = typeof msg.id === 'string' && msg.id !== '' ? msg.id : `\u0000${c.lineNo}`;
  collectToolUses(c, msg.content, key);
  if (counts !== null && msg.model !== SYNTHETIC) recordCall(c, key, obj, msg, counts);
}

function resultTokens(content) {
  if (typeof content === 'string') return estTokens(content.length);
  if (!Array.isArray(content)) return 0;
  let chars = 0;
  let images = 0;
  for (const b of content) {
    if (!isObj(b)) continue;
    if (b.type === 'text') chars += lengthOf(b.text);
    else if (b.type === 'image') images++;
  }
  return estTokens(chars) + images * IMAGE_TOKENS;
}

function pushToolResult(c, block) {
  // A result replayed in a second file of the same session is counted once, by its tool_use_id.
  if (typeof block.tool_use_id === 'string') {
    if (c.session.seenResultIds.has(block.tool_use_id)) return;
    c.session.seenResultIds.add(block.tool_use_id);
  }
  const info = c.toolInfo.get(block.tool_use_id) ?? { name: UNKNOWN_TOOL, path: null, skill: null, subagentType: null, agentModel: null };
  c.th.results.push({ kind: 'tool', from: c.th.slots.length, est: resultTokens(block.content), ...info });
}

const startsHumanTurn = (content) => {
  if (typeof content === 'string') return true;
  if (!Array.isArray(content)) return false;
  if (content.some((b) => isObj(b) && b.type === 'tool_result')) return false;
  return content.some((b) => isObj(b) && b.type === 'text');
};

// A human or notification start that comes after a scheduled fire and before its first call is the fire's
// own prompt, so it does not change the turn's kind.
function startTurn(c, kind) {
  const last = c.th.turns[c.th.turns.length - 1];
  if (last?.kind === 'scheduled' && last.slot === c.th.slots.length) return;
  c.th.turns.push({ kind, slot: c.th.slots.length });
  if (kind === 'human') c.th.humanTurns++;
}

// Hook output counts until the second human turn of the main thread.
const humanTurnCount = (th) => th.humanTurns;

function onUser(c, obj) {
  const content = obj.message?.content;
  if (Array.isArray(content)) {
    for (const b of content) if (isObj(b) && b.type === 'tool_result') pushToolResult(c, b);
  }
  // A user line flagged as meta (not typed by the person) is not a human turn start.
  if (c.th.kind === 'main' && obj.isMeta !== true && startsHumanTurn(content)) startTurn(c, 'human');
}

function onSystem(c, obj) {
  if (obj.subtype === 'scheduled_task_fire') {
    if (c.th.kind === 'main') {
      c.th.turns.push({ kind: 'scheduled', slot: c.th.slots.length, taskId: name(obj.taskId), cron: cronOf(obj.cron) });
    }
  } else if (obj.subtype === 'compact_boundary') {
    c.th.compactions.push(c.th.slots.length);
  } else if (obj.subtype === 'turn_duration' && Number.isFinite(obj.durationMs)) {
    c.session.activeMs += obj.durationMs;
  }
}

function onTitle(c, obj) {
  if (typeof obj.customTitle !== 'string') return;
  const keys = [...obj.customTitle.matchAll(TICKET_RE)].map((m) => m[0]);
  c.session.labelKeys = [...new Set([...c.session.labelKeys, ...keys])];
}

// One spelling for a server name everywhere, so an instruction block and a tool name meet in one row. The raw
// name must be short and name-shaped first; free text becomes the placeholder, and only then is it normalised.
const SERVER_RAW_RE = /^[A-Za-z0-9_.:@ -]{1,60}$/;
// After trimming, a name with more than two spaces is free text, whatever its characters.
export const serverName = (raw) => {
  if (typeof raw !== 'string') return '(unreadable name)';
  const name = raw.trim();
  if (name.length > 60 || !SERVER_RAW_RE.test(name) || (name.match(/ /g) ?? []).length > 2) return '(unreadable name)';
  return name.replace(/[^A-Za-z0-9_-]/g, '_');
};

// Listing lines start with the name: "- name: ...", "- name" or a bare "name". Name -> full line length.
// A name may contain a colon (plugin:skill), so it ends at a colon followed by a space, a space or the line end.
const LISTING_NAME_RE = /^(?:- )?(\S+?)(?=:\s|:$|\s|$)/;
function lengthsByName(lines) {
  const map = new Map();
  for (const l of lines) {
    const m = l.match(LISTING_NAME_RE);
    if (m && !map.has(m[1])) map.set(m[1], l.length);
  }
  return map;
}
const strings = (arr) => (Array.isArray(arr) ? arr.filter((s) => typeof s === 'string') : []);
const sumLengths = (arr) => strings(arr).reduce((s, x) => s + x.length, 0);
const sumJson = (arr) => (Array.isArray(arr) ? arr.reduce((s, x) => s + jsonLength(x), 0) : 0);

function onSkillListing(c, a, start) {
  const lines = typeof a.content === 'string' ? a.content.split('\n').filter((l) => l.startsWith('- ')) : [];
  const lengths = lengthsByName(lines);
  for (const n of strings(a.names)) c.session.listing.skills.set(name(n), lengths.get(n) ?? 0);
  if (start) start.skillListing += lengthOf(a.content);
}

function onDeferredDelta(c, a, start) {
  const added = strings(a.addedNames);
  const lines = strings(a.addedLines);
  const lengths = lengthsByName(lines);
  for (const n of added) {
    if (!n.startsWith('mcp__')) continue;
    c.session.listing.mcpTools.set(name(n), lengths.get(n) ?? 0);
  }
  if (start) start.deferredToolNames += sumLengths(lines);
}

function onMcpDelta(c, a, start) {
  const servers = strings(a.addedNames);
  const blocks = strings(a.addedBlocks);
  servers.forEach((s, i) => c.session.listing.mcpInstr.set(serverName(s), (blocks[i] ?? '').length));
  if (start) start.mcpInstructions += sumLengths(blocks);
}

function onAgentDelta(c, a, start) {
  const lines = strings(a.addedLines);
  const lengths = lengthsByName(lines);
  for (const t of strings(a.addedTypes)) c.session.listing.agents.set(name(t), lengths.get(t) ?? 0);
  if (start) start.agentListing += sumLengths(lines);
}

function onInstructions(c, a, start) {
  if (!Array.isArray(a.files)) return;
  for (const f of a.files) {
    if (!isObj(f)) continue;
    const file = { path: pathOf(f.path), chars: lengthOf(f.content) };
    if (!start) continue;
    c.session.instructionFiles.push(file);
    const base = file.path.split('/').pop();
    if (base === 'MEMORY.md') start.memoryMd += file.chars;
    else start.claudeMd += file.chars;
  }
}

const HOOK_TYPES = new Set(['hook_success', 'hook_additional_context']);
const REMINDER_TYPES = new Set(['critical_system_reminder', 'total_tokens_reminder', 'silent_turn_reminder', 'task_reminder']);

// Size of a value's text: strings by length, arrays by their items, other objects by their JSON.
function textChars(v) {
  if (typeof v === 'string') return v.length;
  if (Array.isArray(v)) return v.reduce((s, x) => s + textChars(x), 0);
  return isObj(v) ? jsonLength(v) : 0;
}

// Every hook output is a result that re-enters the context; start-context hook output counts only before
// the second human turn (the caller passes the start parts only then).
function onHook(c, a, start) {
  const chars = textChars(a.stdout) + textChars(a.content);
  c.th.results.push({ kind: 'hook', from: c.th.slots.length, est: estTokens(chars), name: name(a.hookEvent) });
  if (start) start.hookOutput += chars;
}

// Start-context parts come from the first occurrence of each attachment type in the main file, wherever it sits.
// Sum of the lengths of the string fields of an attachment type not otherwise read (the type name excluded).
function addOtherAttachment(session, a) {
  const chars = Object.entries(a).filter(([k]) => k !== 'type').reduce((t, [, v]) => t + lengthOf(v), 0);
  const key = name(a.type);
  session.startOtherTypes.set(key, (session.startOtherTypes.get(key) ?? 0) + chars);
  session.startParts.otherAttachments += chars;
}

function onAttachment(c, obj) {
  const a = isObj(obj.attachment) ? obj.attachment : {};
  const main = c.th.kind === 'main';
  const firstHere = main && !c.session.startSeen.has(a.type);
  if (firstHere) c.session.startSeen.add(a.type);
  const start = firstHere ? c.session.startParts : null;
  if (HOOK_TYPES.has(a.type)) return onHook(c, a, main && humanTurnCount(c.th) < 2 ? c.session.startParts : null);
  if (REMINDER_TYPES.has(a.type)) {
    if (start) start.reminders += textChars(Object.entries(a).filter(([k]) => k !== 'type').map(([, v]) => v));
    return undefined;
  }
  switch (a.type) {
    case 'skill_listing': return onSkillListing(c, a, start);
    case 'deferred_tools_delta': return onDeferredDelta(c, a, start);
    case 'deferred_tools_record':
      if (start) start.toolSchemas += sumJson(a.entries);
      return undefined;
    case 'prompt_snapshot':
      if (start) {
        start.systemPrompt += textChars(a.systemPrompt);
        start.toolSchemas += sumJson(a.tools);
      }
      return undefined;
    case 'mcp_instructions_delta': return onMcpDelta(c, a, start);
    case 'agent_listing_delta': return onAgentDelta(c, a, start);
    case 'instructions': return onInstructions(c, a, start);
    case 'session_context':
      if (start) start.sessionContext += jsonLength(a);
      return undefined;
    case 'queued_command':
      if (a.commandMode === 'task-notification' && main) startTurn(c, 'notification');
      return undefined;
    case 'invoked_skills':
      if (Array.isArray(a.skills)) {
        for (const s of a.skills) if (isObj(s)) c.session.invoked.push({ name: name(s.name), chars: lengthOf(s.content) });
      }
      return undefined;
    default:
      // Attachment types this tool does not read: their text before the first call is an unattributed part.
      if (firstHere && c.th.slots.length === 0) addOtherAttachment(c.session, a);
      return countKey(c.env.meta.unknownAttachmentTypes, a.type);
  }
}

function dispatch(c, obj) {
  if (obj.type !== 'assistant') noteTime(c.session, obj.timestamp);
  switch (obj.type) {
    case 'assistant': return onAssistant(c, obj);
    case 'user': return onUser(c, obj);
    case 'system': return onSystem(c, obj);
    case 'attachment': return onAttachment(c, obj);
    case 'custom-title': return onTitle(c, obj);
    default: return countKey(c.env.meta.unknownLineTypes, obj.type);
  }
}

// The most common non-null value, ties by name; null when there is none.
function modeOf(values) {
  const counts = new Map();
  for (const v of values) if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
}

// Money that may be unpriced: a sum of only unpriced items is null, never 0.
export const newMoney = () => ({ sum: 0, numbers: 0, nulls: 0 });
export function addMoney(m, v) {
  if (v === null) m.nulls++;
  else {
    m.sum += v;
    m.numbers++;
  }
  return m;
}
export const moneyValue = (m) => (m.numbers === 0 && m.nulls > 0 ? null : m.sum);

// Prefix sums over a thread's calls: kept count, priced kept count, and cache-read price per token of kept calls.
function prefixes(all) {
  const pre = { kept: [0], priced: [0], price: [0] };
  for (const s of all) {
    pre.kept.push(pre.kept.at(-1) + (s.kept ? 1 : 0));
    pre.priced.push(pre.priced.at(-1) + (s.kept && s.priced ? 1 : 0));
    pre.price.push(pre.price.at(-1) + (s.kept ? s.crPrice : 0));
  }
  return pre;
}

// The kept calls in [from, stop): their count, priced count and cache-read price sum.
function span(pre, from, stop) {
  return { calls: pre.kept[stop] - pre.kept[from], priced: pre.priced[stop] - pre.priced[from], price: pre.price[stop] - pre.price[from] };
}

// Cost of `tokens` re-read by a span: null when the span holds calls and none of them is priced.
const spanCost = (tokens, sp) => (sp.priced > 0 ? tokens * sp.price : sp.calls > 0 ? null : 0);

// Carry of the start context (the first kept call's context, re-read by the later calls before the first
// compaction) and of each kept call's output (re-read by the later calls before the next compaction).
function threadCarry(all, compactions, pre) {
  const n = all.length;
  const stopAfter = (from) => compactions.find((c) => c >= from) ?? n;
  const carry = { startTokens: 0, start: newMoney(), outputTokens: 0, output: newMoney() };
  const first = all.findIndex((s) => s.kept);
  if (first >= 0) {
    const sp = span(pre, first + 1, stopAfter(first + 1));
    carry.startTokens = all[first].ctx * sp.calls;
    addMoney(carry.start, spanCost(all[first].ctx, sp));
  }
  all.forEach((slot, i) => {
    if (!slot.kept) return;
    const sp = span(pre, i + 1, stopAfter(i + 1));
    carry.outputTokens += slot.counts.output * sp.calls;
    addMoney(carry.output, spanCost(slot.counts.output, sp));
  });
  return carry;
}

// Gives every kept or dropped call its tools, turn and kept flag, computes the carry of each result, the
// thread's start and output carry, and how many calls fall before the window.
function finalizeThread(th, uses, env, session) {
  const all = th.slots;
  all.forEach((slot) => {
    slot.tools = uses.get(slot.key) ?? [];
    slot.kept = env.keepCall(slot.ts);
  });
  th.callsBeforeWindow = all.filter((s) => !s.kept && env.beforeWindow(s.ts)).length;
  let turn = -1;
  let next = 0;
  all.forEach((slot, i) => {
    while (next < th.turns.length && th.turns[next].slot <= i) turn = next++;
    slot.turn = turn;
  });
  const n = all.length;
  const pre = prefixes(all);
  for (const r of th.results) {
    // A result counts with the call that came before it (or the first call, when it came before all).
    r.kept = n > 0 ? all[Math.max(0, r.from - 1)].kept : env.keepCall(null);
    const sp = span(pre, r.from, th.compactions.find((c) => c >= r.from) ?? n);
    r.carryCalls = sp.calls;
    r.carryTokens = r.est * sp.calls;
    r.carryCost = spanCost(r.est, sp);
  }
  th.carry = threadCarry(all, th.compactions, pre);
  for (const s of all) if (!s.key.startsWith('\u0000')) session.seenIds.add(s.key);
  if (th.agentType === null) th.agentType = modeOf(all.map((s) => s.attrAgent));
  th.slots = all.filter((s) => s.kept);
  th.slots.forEach((s) => delete s.key);
}

async function scanThread(file, kind, meta, session, env) {
  const th = {
    kind, agentType: meta?.agentType ?? null, metaModel: meta?.model ?? null, nestedUnder: meta?.nestedUnder ?? null,
    slots: [], results: [], compactions: [], turns: [],
    humanTurns: 0, callsBeforeWindow: 0, carry: null,
  };
  const c = {
    th, session, env,
    bad: (line, reason) => env.meta.bad.push({ path: file, line, reason }),
    lineNo: 0,
    slotOf: new Map(),
    uses: new Map(),
    toolInfo: new Map(),
    seenToolIds: new Set(),
  };
  try {
    for await (const { text, terminated } of readLines(file)) {
      c.lineNo++;
      if (text.trim() === '') continue;
      let obj;
      try {
        obj = JSON.parse(text);
      } catch {
        // The last line of a file with no line ending is a session still being written.
        if (terminated) c.bad(c.lineNo, 'not valid JSON');
        continue;
      }
      if (!isObj(obj)) {
        c.bad(c.lineNo, 'not a JSON object');
        continue;
      }
      dispatch(c, obj);
    }
    env.meta.filesRead++;
  } catch {
    c.bad(0, 'file cannot be read');
  }
  finalizeThread(th, c.uses, env, session);
  return th;
}

// The meta file beside a sub-agent file. A symbolic link is skipped and counted, never followed.
function readMeta(jsonlFile, env) {
  const file = jsonlFile.replace(/\.jsonl$/, '.meta.json');
  const st = lstatOrNull(file);
  if (st === null) return null;
  if (st.isSymbolicLink()) {
    env.meta.linksSkipped++;
    return null;
  }
  try {
    const m = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isObj(m) ? m : null;
  } catch {
    return null;
  }
}

// lstat, not stat: a symbolic link is never followed; each one found is counted as skipped.
function lstatOrNull(p) {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

// A linked entry is skipped and counted, except a linked meta file, which is counted where its transcript reads it.
function countLink(e, env) {
  if (!e.name.endsWith('.meta.json')) env.meta.linksSkipped++;
}

// Counts every transcript under a folder that is not read; nothing is followed.
function countUnread(dir, env) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.isSymbolicLink()) countLink(e, env);
    else if (e.isDirectory()) countUnread(path.join(dir, e.name), env);
    else if (e.isFile() && e.name.endsWith('.jsonl')) env.meta.transcriptFilesNotRead++;
  }
}

// The sub-agent transcripts of one session, as { file, nestedUnder }: nestedUnder is the first folder under subagents.
// The sub-agent transcripts of one session, as { file, nestedUnder }: nestedUnder is the first folder under subagents.
// Sub-agent transcripts sit under <session>/subagents, possibly nested in folders such as workflows/<run>/.
// The walk stops at SUBAGENT_DEPTH_LIMIT folders; every transcript it does not read is counted, never followed.
const SUBAGENT_DEPTH_LIMIT = 6;

function subagentFiles(projectDir, sid, env) {
  const sessionDir = path.join(projectDir, sid);
  const sessionStat = lstatOrNull(sessionDir);
  if (sessionStat === null || !sessionStat.isDirectory()) return [];
  const dir = path.join(sessionDir, 'subagents');
  const st = lstatOrNull(dir);
  const found = [];
  const walk = (folder, depth, nestedUnder) => {
    let entries;
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      env.meta.bad.push({ path: folder, line: 0, reason: 'folder cannot be read' });
      return;
    }
    for (const e of entries) {
      const p = path.join(folder, e.name);
      // A linked transcript is counted here; a linked meta file is counted where it is read (readMeta).
      if (e.isSymbolicLink()) countLink(e, env);
      else if (e.isDirectory()) {
        if (depth < SUBAGENT_DEPTH_LIMIT) walk(p, depth + 1, nestedUnder ?? name(e.name));
        else countUnread(p, env);
      } else if (e.isFile() && e.name.endsWith('.jsonl')) {
        if (e.name.startsWith('agent-')) found.push({ file: p, nestedUnder });
        else env.meta.transcriptFilesNotRead++;
      }
    }
  };
  if (st !== null && st.isSymbolicLink()) env.meta.linksSkipped++;
  else if (st !== null && st.isDirectory()) walk(dir, 0, null);
  // Anything else under the session folder is never read, and is counted.
  let sessionEntries = [];
  try {
    sessionEntries = fs.readdirSync(sessionDir, { withFileTypes: true });
  } catch {
    // Unreadable session folder: nothing more to count.
  }
  for (const e of sessionEntries) {
    if (e.name === 'subagents') continue;
    if (e.isSymbolicLink()) countLink(e, env);
    else if (e.isDirectory()) countUnread(path.join(sessionDir, e.name), env);
    else if (e.isFile() && e.name.endsWith('.jsonl')) env.meta.transcriptFilesNotRead++;
  }
  return found.sort((a, b) => (a.file < b.file ? -1 : 1));
}

function newSession(project, sid) {
  return {
    project,
    sid,
    start: null,
    end: null,
    activeMs: 0,
    labelKeys: [],
    folderKeys: folderTicketKeys(project),
    threads: [],
    invoked: [],
    instructionFiles: [],
    startSeen: new Set(),
    seenIds: new Set(),
    seenResultIds: new Set(),
    startOtherTypes: new Map(),
    startParts: {
      systemPrompt: 0, toolSchemas: 0, deferredToolNames: 0, skillListing: 0, agentListing: 0,
      mcpInstructions: 0, hookOutput: 0, sessionContext: 0, claudeMd: 0, memoryMd: 0, reminders: 0, otherAttachments: 0,
    },
    listing: { skills: new Map(), mcpTools: new Map(), mcpInstr: new Map(), agents: new Map() },
  };
}

// The read and unread counts that a session adds, so that only the kept sessions are reported.
const counters = (env) => ({ unread: env.meta.transcriptFilesNotRead, sub: env.meta.subagentFilesRead, nested: env.meta.nestedSubagentFilesRead });

async function scanSession(projectDir, project, sid, env) {
  const session = newSession(project, sid);
  const before = counters(env);
  session.threads.push(await scanThread(path.join(projectDir, `${sid}.jsonl`), 'main', null, session, env));
  for (const sub of subagentFiles(projectDir, sid, env)) {
    const meta = readMeta(sub.file, env);
    const safeMeta = {
      agentType: typeof meta?.agentType === 'string' ? name(meta.agentType) : null,
      model: typeof meta?.model === 'string' ? name(meta.model) : null,
      nestedUnder: sub.nestedUnder,
    };
    env.meta.subagentFilesRead++;
    if (sub.nestedUnder !== null) env.meta.nestedSubagentFilesRead++;
    session.threads.push(await scanThread(sub.file, 'sub', safeMeta, session, env));
  }
  const after = counters(env);
  session.counted = { unread: after.unread - before.unread, sub: after.sub - before.sub, nested: after.nested - before.nested };
  return session;
}

// opts: { projectsDir, prices (models map or null), project, sessionIds, keepCall(ts), beforeWindow(ts) }
// keepCall decides which calls count; beforeWindow marks calls that fall before the window (for callsOutsideWindow).
// Returns { sessions, meta }. Sessions are in folder order; the caller filters them.
export async function scanProjects(opts) {
  const env = {
    prices: opts.prices,
    keepCall: opts.keepCall,
    beforeWindow: opts.beforeWindow ?? (() => false),
    meta: {
      filesRead: 0, linksSkipped: 0, bad: [], unknownLineTypes: new Map(), unknownAttachmentTypes: new Map(),
      subagentFilesRead: 0, nestedSubagentFilesRead: 0, transcriptFilesNotRead: 0,
    },
  };
  const rootEntries = fs.readdirSync(opts.projectsDir, { withFileTypes: true });
  env.meta.linksSkipped += rootEntries.filter((d) => d.isSymbolicLink()).length;
  const projects = rootEntries.filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const sessions = [];
  for (const project of projects) {
    if (opts.project !== null && !project.includes(opts.project)) continue;
    const projectDir = path.join(opts.projectsDir, project);
    let entries;
    try {
      entries = fs.readdirSync(projectDir, { withFileTypes: true });
    } catch {
      env.meta.bad.push({ path: projectDir, line: 0, reason: 'folder cannot be read' });
      continue;
    }
    env.meta.linksSkipped += entries.filter((e) => e.isSymbolicLink()).length;
    const mains = entries.filter((e) => e.isFile() && e.name.endsWith('.jsonl')).map((e) => e.name.slice(0, -'.jsonl'.length)).sort();
    for (const sid of mains) {
      if (opts.sessionIds.length && !opts.sessionIds.some((id) => sid.startsWith(id))) continue;
      sessions.push(await scanSession(projectDir, project, sid, env));
    }
    // A session folder with no main transcript (missing, or a link) is never read: what is in it is counted.
    for (const e of entries) if (e.isDirectory() && !mains.includes(e.name)) countUnread(path.join(projectDir, e.name), env);
  }
  return { sessions, meta: env.meta };
}
