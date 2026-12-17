// Aggregations of spec section 4. Pure functions on the scan result: they read numbers and sanitised names
// only, never message text. Every threshold comes from the metrics block of rules.json (passed as ctx.thresholds).
import { CLASSES, estTokens, dayOf, serverName, newMoney as newCarry, addMoney as addCarry, moneyValue } from './scan.mjs';
import { count } from './words.mjs';

const TURN_ORDER = ['human', 'scheduled', 'notification', 'other'];
const COMPONENTS = ['systemPrompt', 'toolSchemas', 'deferredToolNames', 'skillListing', 'agentListing',
  'mcpInstructions', 'hookOutput', 'sessionContext', 'claudeMd', 'memoryMd', 'reminders', 'otherAttachments'];
const MS_PER_MIN = 60e3;
const MS_PER_HOUR = 3.6e6;
const MS_PER_DAY = 86400e3;
const NONE = -Infinity;

const round6 = (x) => (x === null ? null : Math.round(x * 1e6) / 1e6);
const round1 = (x) => Math.round(x * 10) / 10;
const share = (a, b) => (b > 0 ? a / b : 0);
const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());
const minOf = (xs) => xs.reduce((m, x) => (m === null || x < m ? x : m), null);
const maxOf = (xs) => xs.reduce((m, x) => (m === null || x > m ? x : m), null);

// Rows in descending order by each key in turn (null counts as lowest), then by name ascending.
function rankDesc(rows, keys, nameOf) {
  return rows.sort((a, b) => {
    for (const k of keys) {
      const va = k(a) ?? NONE;
      const vb = k(b) ?? NONE;
      if (va !== vb) return va > vb ? -1 : 1;
    }
    const na = nameOf(a);
    const nb = nameOf(b);
    return na < nb ? -1 : na > nb ? 1 : 0;
  });
}

function median(xs) {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function p90(xs) {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)];
}

// ---------- accumulators: calls, tokens per kind, cost with the count of unpriced calls ----------

const newAcc = () => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, cost: 0, unpriced: 0 });

function addSlot(a, s) {
  a.calls++;
  for (const k of CLASSES) a[k] += s.counts[k];
  if (s.cost === null) a.unpriced++;
  else a.cost += s.cost;
  return a;
}

function mergeAcc(into, from) {
  into.calls += from.calls;
  for (const k of CLASSES) into[k] += from[k];
  into.cost += from.cost;
  into.unpriced += from.unpriced;
  return into;
}

const tokenTotal = (a) => CLASSES.reduce((t, k) => t + a[k], 0);
const freshTotal = (a) => a.input + a.output + a.cacheWrite5m + a.cacheWrite1h;
const tokensView = (a) => ({
  input: a.input, output: a.output, cacheRead: a.cacheRead,
  cacheWrite5m: a.cacheWrite5m, cacheWrite1h: a.cacheWrite1h, total: tokenTotal(a),
});
// A sum of only unpriced calls is null, never 0.
const costView = (a) => (a.calls > 0 && a.unpriced === a.calls ? null : round6(a.cost));
const rowView = (a) => ({ calls: a.calls, tokens: tokensView(a), costUsd: costView(a), unpricedCalls: a.unpriced });
const carryView = (m) => round6(moneyValue(m));

// Gap in ms before each call of a thread, null for the first call or an untimed call.
function gapsBefore(slots) {
  let prev = null;
  return slots.map((x) => {
    const gap = x.ts !== null && prev !== null ? x.ts - prev : null;
    if (x.ts !== null) prev = x.ts;
    return gap;
  });
}

// A count over the kept sessions only.
const keptSum = (sessions, key) => sessions.reduce((t, s) => t + s.counted[key], 0);

const serverOfTool = (tool) => serverName(tool.split('__')[1] ?? '');
const toolGroup = (name) => (name.startsWith('mcp__') ? `mcp:${serverOfTool(name)}` : name);
const mainOf = (s) => s.threads.find((t) => t.kind === 'main');
const subsOf = (s) => s.threads.filter((t) => t.kind === 'sub');
const crPriceSum = (s) => mainOf(s).slots.reduce((t, x) => t + (x.priced ? x.crPrice : 0), 0);

function topModel(slots) {
  const counts = new Map();
  for (const x of slots) counts.set(x.model, (counts.get(x.model) ?? 0) + 1);
  if (counts.size === 0) return null;
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
}

function allSlots(sessions) {
  return sessions.flatMap((s) => s.threads.flatMap((t) => t.slots.map((slot) => ({ s, t, slot }))));
}

// ---------- totals and by-group tables ----------

function totalsOf(sessions) {
  const all = newAcc();
  const sub = newAcc();
  for (const { t, slot } of allSlots(sessions)) {
    addSlot(all, slot);
    if (t.kind === 'sub') addSlot(sub, slot);
  }
  const tokens = tokenTotal(all);
  return {
    sessions: sessions.length,
    calls: all.calls,
    tokens: tokensView(all),
    costUsd: costView(all),
    unpricedCalls: all.unpriced,
    cacheReadShare: share(all.cacheRead, tokens),
    freshShare: share(freshTotal(all), tokens),
    subagentTokenShare: share(tokenTotal(sub), tokens),
    subagentCostShare: share(sub.cost, all.cost),
  };
}

function groupRows(map, keyName) {
  return [...map].map(([k, a]) => ({ [keyName]: k, ...rowView(a) }))
    .sort((a, b) => b.tokens.total - a.tokens.total || (a[keyName] < b[keyName] ? -1 : 1));
}

// role: 'all', 'main' (main thread only) or 'sub' (sub-agent threads only)
function byModelOf(sessions, role) {
  const map = new Map();
  for (const { t, slot } of allSlots(sessions)) {
    if (role !== 'all' && t.kind !== role) continue;
    const acc = map.get(slot.model) ?? map.set(slot.model, newAcc()).get(slot.model);
    addSlot(acc, slot);
  }
  return map;
}

function byProjectOf(sessions) {
  const map = new Map();
  for (const s of sessions) {
    const entry = map.get(s.project) ?? map.set(s.project, { sessions: 0, acc: newAcc() }).get(s.project);
    entry.sessions++;
    for (const t of s.threads) for (const slot of t.slots) addSlot(entry.acc, slot);
  }
  return [...map].map(([project, e]) => ({ project, sessions: e.sessions, ...rowView(e.acc) }))
    .sort((a, b) => b.tokens.total - a.tokens.total || (a.project < b.project ? -1 : 1));
}

// ---------- sessions ----------

function sessionTotals(s) {
  const all = newAcc();
  const main = newAcc();
  const sub = newAcc();
  for (const t of s.threads) {
    for (const slot of t.slots) {
      addSlot(all, slot);
      addSlot(t.kind === 'main' ? main : sub, slot);
    }
  }
  return { all, main, sub };
}

function callTimes(s) {
  const times = allSlots([s]).map((x) => x.slot.ts).filter((t) => t !== null);
  return { first: minOf(times), last: maxOf(times) };
}

// Ticket keys from the custom title; when the title has none, keys from the project folder name.
const labelOf = (s) => {
  const keys = s.labelKeys.length ? s.labelKeys : s.folderKeys;
  return keys.length ? keys.join(', ') : null;
};

// The start context is valid only when the session's first main-thread call is inside the window.
const startValid = (s) => mainOf(s).callsBeforeWindow === 0 && mainOf(s).slots.length > 0;

function sessionRow(s, ctx) {
  const cfg = ctx.thresholds;
  const { all, main, sub } = sessionTotals(s);
  const mainSlots = mainOf(s).slots;
  const contexts = mainSlots.map((x) => x.ctx);
  const gaps = s.threads.flatMap((t) => gapsBefore(t.slots));
  const tools = s.threads.flatMap((t) => t.slots.flatMap((x) => x.tools));
  const { first, last } = callTimes(s);
  const wallHours = s.start !== null && s.end !== null ? (s.end - s.start) / MS_PER_HOUR : 0;
  const limit = cfg.contextLimitTokens;
  return {
    id: s.sid,
    shortId: s.sid.slice(0, 8),
    project: s.project,
    label: ctx.labels === 'keys' ? labelOf(s) : null,
    firstCall: iso(first),
    lastCall: iso(last),
    calls: all.calls,
    tokens: tokensView(all),
    costUsd: costView(all),
    unpricedCalls: all.unpriced,
    mainCostUsd: costView(main),
    mainModel: topModel(mainSlots),
    peakContext: maxOf(contexts) ?? 0,
    avgContext: contexts.length ? Math.round(contexts.reduce((a, b) => a + b, 0) / contexts.length) : 0,
    startContext: startValid(s) ? contexts[0] : null,
    callsOutsideWindow: mainOf(s).callsBeforeWindow > 0,
    subagentRuns: subsOf(s).length,
    subagentCostUsd: costView(sub),
    subagentCostShare: share(sub.cost, all.cost),
    compactions: mainOf(s).compactions.length,
    wallHours: round6(wallHours),
    activeHours: round6(s.activeMs / MS_PER_HOUR),
    longGaps5m: gaps.filter((g) => g !== null && g > cfg.warmGapMinutes * MS_PER_MIN).length,
    longGaps60m: gaps.filter((g) => g !== null && g > cfg.coldGapMinutes * MS_PER_MIN).length,
    bashCalls: tools.filter((t) => t.name === 'Bash').length,
    toolCalls: tools.length,
    mainCalls: main.calls,
    excessAboveLimitTokens: mainSlots.reduce((t, x) => t + Math.max(0, x.ctx - limit), 0),
  };
}

// ---------- context ----------

// Context above a limit, summed over main-thread calls, with its cost at each call's cache-read price.
function excessOver(slots, limit) {
  let tokens = 0;
  let cost = 0;
  let pricedTokens = 0;
  for (const slot of slots) {
    const e = Math.max(0, slot.ctx - limit);
    if (e === 0) continue;
    tokens += e;
    if (slot.priced) {
      cost += e * slot.crPrice;
      pricedTokens += e;
    }
  }
  return { tokens, costUsd: tokens === 0 ? 0 : pricedTokens === 0 ? null : round6(cost) };
}

const bandLabel = (lo, hi) => (hi === Infinity ? `${lo / 1000}k+` : `${lo / 1000}-${hi / 1000}k`);

function contextBands(sessions, cfg) {
  const edges = [0, ...cfg.bandEdgesTokens, Infinity];
  const bands = edges.slice(0, -1).map((lo, i) => ({ band: bandLabel(lo, edges[i + 1]), lo, hi: edges[i + 1], acc: newAcc() }));
  const mainSlots = sessions.flatMap((s) => mainOf(s).slots);
  for (const slot of mainSlots) addSlot(bands.find((b) => slot.ctx >= b.lo && slot.ctx < b.hi).acc, slot);
  return {
    bands: bands.map((b) => ({ band: b.band, calls: b.acc.calls, tokens: tokensView(b.acc), costUsd: costView(b.acc) })),
    excess: cfg.excessLimitsTokens.map((limitTokens) => ({ limitTokens, ...excessOver(mainSlots, limitTokens) })),
    excessAboveLimit: { limitTokens: cfg.contextLimitTokens, ...excessOver(mainSlots, cfg.contextLimitTokens) },
  };
}

// ---------- tools and results ----------

const newTool = () => ({
  calls: 0, results: 0, resultTokens: 0, maxResult: 0, carryTokens: 0, carry: newCarry(),
  main: { calls: 0, results: 0, resultTokens: 0, carryTokens: 0, carry: newCarry() },
});

function keptResults(sessions) {
  return sessions.flatMap((s) => s.threads.flatMap((t) => t.results.filter((r) => r.kept).map((r) => ({ s, t, r }))));
}

function toolRows(sessions) {
  const groups = new Map();
  const group = (g) => groups.get(g) ?? groups.set(g, newTool()).get(g);
  for (const { t, slot } of allSlots(sessions)) {
    for (const tool of slot.tools) {
      const x = group(toolGroup(tool.name));
      x.calls++;
      if (t.kind === 'main') x.main.calls++;
    }
  }
  for (const { t, r } of keptResults(sessions)) {
    if (r.kind !== 'tool') continue;
    const x = group(toolGroup(r.name));
    x.results++;
    x.resultTokens += r.est;
    x.maxResult = Math.max(x.maxResult, r.est);
    x.carryTokens += r.carryTokens;
    addCarry(x.carry, r.carryCost);
    if (t.kind === 'main') {
      x.main.results++;
      x.main.resultTokens += r.est;
      x.main.carryTokens += r.carryTokens;
      addCarry(x.main.carry, r.carryCost);
    }
  }
  const totalResultTokens = [...groups.values()].reduce((t, x) => t + x.resultTokens, 0);
  const rows = [...groups].map(([tool, x]) => ({
    tool,
    calls: x.calls,
    results: x.results,
    resultTokensEst: x.resultTokens,
    avgResultTokensEst: x.results ? Math.round(x.resultTokens / x.results) : 0,
    maxResultTokensEst: x.maxResult,
    carryTokens: x.carryTokens,
    carryCostUsd: carryView(x.carry),
    growthShare: round6(share(x.resultTokens, totalResultTokens)),
    mainOnly: {
      calls: x.main.calls,
      results: x.main.results,
      resultTokensEst: x.main.resultTokens,
      carryTokens: x.main.carryTokens,
      carryCostUsd: carryView(x.main.carry),
    },
  }));
  return rankDesc(rows, [(r) => r.carryCostUsd], (r) => r.tool);
}

function bigResults(sessions, cfg) {
  const big = cfg.bigResultTokens;
  const bashMin = cfg.bashResultTokens;
  const all = keptResults(sessions).filter((x) => x.r.kind === 'tool');
  const bigOnes = all.filter((x) => x.r.est >= big);
  const byTool = new Map();
  for (const { r } of bigOnes) {
    const g = toolGroup(r.name);
    const e = byTool.get(g) ?? byTool.set(g, { count: 0, tokens: 0 }).get(g);
    e.count++;
    e.tokens += r.est;
  }
  const bashBig = newCarry();
  for (const { r } of all) if (r.name === 'Bash' && r.est >= bashMin) addCarry(bashBig, r.carryCost);
  const carry = newCarry();
  for (const { r } of bigOnes) addCarry(carry, r.carryCost);
  const top = [...all].sort((a, b) => b.r.est - a.r.est).slice(0, cfg.topRows).map(({ s, r }) => ({
    session: s.sid.slice(0, 8), tool: toolGroup(r.name), estTokens: r.est, carryCostUsd: round6(r.carryCost),
  }));
  return {
    threshold: big,
    count: bigOnes.length,
    tokens: bigOnes.reduce((t, x) => t + x.r.est, 0),
    carryCostUsd: carryView(carry),
    byTool: [...byTool].map(([tool, e]) => ({ tool, ...e })).sort((a, b) => b.count - a.count || (a.tool < b.tool ? -1 : 1)),
    bashAtLeast: { threshold: bashMin, count: all.filter((x) => x.r.name === 'Bash' && x.r.est >= bashMin).length, carryCostUsd: carryView(bashBig) },
    top,
  };
}

function repeatedReads(sessions, cfg) {
  const perPath = new Map();
  const repeated = new Set();
  const reread = newCarry();
  let reads = 0;
  let rereadTokens = 0;
  sessions.forEach((s, si) => {
    for (const t of s.threads) {
      const seen = new Map();
      for (const r of t.results) {
        if (!r.kept || r.name !== 'Read' || typeof r.path !== 'string') continue;
        reads++;
        const n = (seen.get(r.path) ?? 0) + 1;
        seen.set(r.path, n);
        const e = perPath.get(r.path) ?? perPath.set(r.path, { reads: 0, sessions: new Set() }).get(r.path);
        e.reads++;
        e.sessions.add(si);
        if (n > 1) {
          repeated.add(r.path);
          rereadTokens += r.est;
          addCarry(reread, r.carryCost);
        }
      }
    }
  });
  return {
    reads,
    distinctFiles: perPath.size,
    repeatedFiles: repeated.size,
    rereadTokensEst: rereadTokens,
    carryCostUsd: carryView(reread),
    top: [...perPath].map(([path, e]) => ({ path, reads: e.reads, sessions: e.sessions.size }))
      .sort((a, b) => b.reads - a.reads || (a.path < b.path ? -1 : 1)).slice(0, cfg.topRows),
  };
}

// ---------- start context ----------

function startContext(sessions) {
  const withMain = sessions.filter(startValid);
  const starts = withMain.map((s) => mainOf(s).slots[0].ctx);
  const medianStart = median(starts) ?? 0;
  const components = COMPONENTS.map((name) => {
    const values = withMain.map((s) => s.startParts[name]);
    const present = values.filter((v) => v > 0);
    const medianWhenPresent = median(present.map(estTokens)) ?? 0;
    return {
      name,
      presentInSessions: present.length,
      medianWhenPresent,
      estTokens: medianWhenPresent,
      chars: median(present) ?? 0,
      shareOfStart: round6(share(medianWhenPresent, medianStart)),
      // Zero in the median and missing from at least one session: the source is not recorded everywhere.
      notMeasured: present.length === 0 && withMain.length > 0,
    };
  });
  const attributed = components.reduce((t, c) => t + c.medianWhenPresent, 0);
  const unattributed = Math.max(0, medianStart - attributed);
  const files = new Map();
  for (const s of withMain) {
    for (const f of s.instructionFiles) {
      const list = files.get(f.path) ?? files.set(f.path, []).get(f.path);
      list.push(f.chars);
    }
  }
  // Attachment types this tool does not read, seen before the first call: their estimated size, largest first.
  // Each type's size is the median over the sessions that have it, so it reads on the same per-session scale.
  const otherTypes = new Map();
  for (const s of withMain) for (const [type, chars] of s.startOtherTypes) {
    const list = otherTypes.get(type) ?? otherTypes.set(type, []).get(type);
    list.push(estTokens(chars));
  }
  const unattributedTypes = [...otherTypes].map(([type, values]) => ({
    type, presentInSessions: values.length, medianTokensEst: median(values), estTokens: median(values),
  })).sort((a, b) => b.medianTokensEst - a.medianTokensEst || (a.type < b.type ? -1 : 1));
  const unattributedNote = unattributedTypes.length
    ? `Inside 'other attachments', per session (median): ${unattributedTypes.slice(0, 10).map((x) => `${x.type} ${count(x.medianTokensEst, 'token')}`).join(', ')}.`
    : 'Nothing else before the first call.';
  const mainCalls = withMain.reduce((t, s) => t + mainOf(s).slots.length, 0);
  const mainCarryTokens = withMain.reduce((t, s, i) => t + starts[i] * mainOf(s).slots.length, 0);
  const mainCarryCostUsd = withMain.reduce((t, s, i) => t + starts[i] * crPriceSum(s), 0);
  return {
    sessions: withMain.length,
    median: medianStart,
    p90: p90(starts),
    max: maxOf(starts) ?? 0,
    components: [
      ...components,
      { name: 'unattributed', presentInSessions: withMain.length, medianWhenPresent: unattributed, estTokens: unattributed,
        chars: null, shareOfStart: round6(share(unattributed, medianStart)), notMeasured: false },
    ],
    notMeasured: components.filter((c) => c.notMeasured).map((c) => c.name),
    unattributedTypes,
    unattributedNote,
    unattributedBasis: 'Start context minus the measured parts; holds the system prompt and tool definitions where the transcript does not record them, and the first prompt.',
    mainCarryKind: 'upper bound (main thread, not cut at compaction)',
    instructionFiles: [...files].map(([path, sizes]) => ({ path, medianChars: median(sizes), estTokens: estTokens(median(sizes)) })),
    mainCalls,
    mainCarryTokens,
    mainCarryCostUsd: round6(mainCarryCostUsd),
    mainCarryBasis: 'Main-thread start context, re-read by every main-thread call of the sessions with a valid start, at the cache-read price.',
  };
}

// ---------- listings, skills, connectors, agent types ----------

// Name -> { chars: [size in each session that lists it], sessionIdx: [those sessions] }
function listedIn(sessions, pick) {
  const map = new Map();
  sessions.forEach((s, si) => {
    for (const [n, chars] of pick(s)) {
      const e = map.get(n) ?? map.set(n, { chars: [], sessionIdx: [] }).get(n);
      e.chars.push(chars);
      e.sessionIdx.push(si);
    }
  });
  return map;
}

const sourceOf = (name) => (name.includes(':') ? `plugin:${name.split(':')[0]}` : 'local');

// Cost of the first N attributed calls after each use of a skill, per thread. The attribution field outlives
// the skill, so a call is counted only near a use; each call counts once per skill.
// Index of the first element of an ascending list that is greater than x (the list length when there is none).
function firstAbove(list, x) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] > x) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

// The attributed calls of each skill in a thread, as ascending slot positions, so a use finds its next calls by search.
function first15Costs(sessions, perUse) {
  const costs = new Map();
  for (const s of sessions) for (const t of s.threads) {
    const slots = t.slots;
    const positions = new Map();
    slots.forEach((slot, j) => {
      if (slot.attr === null) return;
      const list = positions.get(slot.attr) ?? positions.set(slot.attr, []).get(slot.attr);
      list.push(j);
    });
    const counted = new Map();
    slots.forEach((slot, i) => {
      for (const tool of slot.tools) {
        const list = tool.skill && positions.get(tool.skill);
        if (!list) continue;
        const seen = counted.get(tool.skill) ?? counted.set(tool.skill, new Set()).get(tool.skill);
        const end = Math.min(list.length, firstAbove(list, i) + perUse);
        for (let k = firstAbove(list, i); k < end; k++) {
          const j = list[k];
          if (seen.has(j)) continue;
          seen.add(j);
          if (slots[j].cost !== null) costs.set(tool.skill, (costs.get(tool.skill) ?? 0) + slots[j].cost);
        }
      }
    });
  }
  return costs;
}

function skillRows(sessions, cfg) {
  const listed = listedIn(sessions, (s) => s.listing.skills);
  const first15 = first15Costs(sessions, cfg.firstCallsPerSkillUse);
  const uses = new Map();
  const attr = new Map();
  for (const { slot } of allSlots(sessions)) {
    for (const tool of slot.tools) {
      if (tool.skill) uses.set(tool.skill, (uses.get(tool.skill) ?? 0) + 1);
    }
    if (slot.attr !== null) addSlot(attr.get(slot.attr) ?? attr.set(slot.attr, newAcc()).get(slot.attr), slot);
  }
  const bodies = new Map();
  for (const { r } of keptResults(sessions)) {
    if (!r.skill) continue;
    const e = bodies.get(r.skill) ?? bodies.set(r.skill, newCarry()).get(r.skill);
    addCarry(e, r.carryCost);
  }
  // The body is sized from invoked_skills (the Skill tool result is only a launch line); null when absent.
  const invoked = new Map();
  for (const s of sessions) for (const inv of s.invoked) {
    const list = invoked.get(inv.name) ?? invoked.set(inv.name, []).get(inv.name);
    list.push(inv.chars);
  }
  const names = new Set([...listed.keys(), ...uses.keys(), ...attr.keys()]);
  const listings = [];
  const skills = [];
  for (const name of [...names].sort()) {
    const l = listed.get(name);
    const listingTokens = l ? estTokens(median(l.chars)) : 0;
    const listingCarry = l ? listingTokens * l.sessionIdx.reduce((t, si) => t + crPriceSum(sessions[si]), 0) : 0;
    const count = uses.get(name) ?? 0;
    const a = attr.get(name) ?? newAcc();
    listings.push({ name, source: sourceOf(name), listingTokensEst: listingTokens, uses: count, attributedCalls: a.calls, listingCarryCostUsd: round6(listingCarry) });
    const body = invoked.has(name) ? estTokens(median(invoked.get(name))) : null;
    skills.push({
      name,
      uses: count,
      bodyTokensEst: body,
      attributedCalls: a.calls,
      attributedTokens: tokenTotal(a),
      attributedCostUsd: costView(a),
      attributedCostFirst15Usd: round6(first15.get(name) ?? 0),
      callsPerUse: count > 0 ? round6(a.calls / count) : null,
      bodyCarryCostUsd: bodies.has(name) ? carryView(bodies.get(name)) : 0,
    });
  }
  return {
    listings: rankDesc(listings, [(x) => x.listingCarryCostUsd], (x) => x.name),
    skills: rankDesc(skills, [(x) => x.attributedCostFirst15Usd, (x) => x.attributedCostUsd], (x) => x.name),
  };
}

const STUB_SUFFIX = (tool, stubNames) => stubNames.includes(tool.split('__').slice(2).join('__'));

// One row per server: listing numbers from instructions and tool names, usage from the tool calls.
function mcpServers(sessions, tools, cfg) {
  const servers = new Map();
  const entry = (srv) => servers.get(srv) ?? servers.set(srv, { tools: new Map(), instr: 0, sessionIdx: new Set() }).get(srv);
  sessions.forEach((s, si) => {
    for (const [tool, chars] of s.listing.mcpTools) {
      const e = entry(serverOfTool(tool));
      e.tools.set(tool, Math.max(e.tools.get(tool) ?? 0, chars));
      e.sessionIdx.add(si);
    }
    for (const [srv, chars] of s.listing.mcpInstr) {
      const e = entry(srv);
      e.instr = Math.max(e.instr, chars);
      e.sessionIdx.add(si);
    }
  });
  for (const t of tools) {
    if (t.tool.startsWith('mcp:')) entry(t.tool.slice(4));
  }
  return rankDesc([...servers].map(([server, e]) => {
    const namesTokens = [...e.tools.values()].reduce((t, c) => t + estTokens(c), 0);
    const instrTokens = estTokens(e.instr);
    const crSum = [...e.sessionIdx].reduce((t, si) => t + crPriceSum(sessions[si]), 0);
    const usage = tools.find((r) => r.tool === `mcp:${server}`);
    const names = [...e.tools.keys()];
    return {
      server,
      toolNames: names.length,
      namesTokensEst: namesTokens,
      instructionsTokensEst: instrTokens,
      calls: usage ? usage.calls : 0,
      listingCarryCostUsd: round6((namesTokens + instrTokens) * crSum),
      resultTokensEst: usage ? usage.resultTokensEst : 0,
      carryCostUsd: usage ? usage.carryCostUsd : 0,
      stub: names.length > 0 && names.every((n) => STUB_SUFFIX(n, cfg.stubToolNames)),
      internal: isIgnoredServer(server, cfg.ignoreServers),
    };
  }), [(r) => r.listingCarryCostUsd], (r) => r.server);
}

function agentListings(sessions) {
  const listed = listedIn(sessions, (s) => s.listing.agents);
  const runs = new Map();
  for (const s of sessions) for (const t of subsOf(s)) {
    if (t.agentType) runs.set(t.agentType, (runs.get(t.agentType) ?? 0) + 1);
  }
  const rows = [...new Set([...listed.keys(), ...runs.keys()])].map((type) => {
    const l = listed.get(type);
    const tokens = l ? estTokens(median(l.chars)) : 0;
    const carry = l ? tokens * l.sessionIdx.reduce((t, si) => t + crPriceSum(sessions[si]), 0) : 0;
    return { agentType: type, listingTokensEst: tokens, runs: runs.get(type) ?? 0, listingCarryCostUsd: round6(carry) };
  });
  return rankDesc(rows, [(r) => r.listingCarryCostUsd], (r) => r.agentType);
}

// ---------- agents, gates, turns, scheduled, idle ----------

// A sub-agent run is grouped by its type and by the model of its own calls (most calls wins); the meta
// alias is used only for a run without calls. The type falls back to the attribution field.
// Built-in: a UUID-shaped server name is internal when the list says so.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isIgnoredServer = (name, list) => list.prefixes.some((p) => name.startsWith(p))
  || list.names.includes(name) || (list.uuidNames && UUID_RE.test(name));

// A sub-agent type is a gate when it ends with one of the configured suffixes.
export const isGateType = (type, suffixes) => suffixes.some((x) => type.endsWith(x));

// A run with no calls takes its model from meta.json, mapped through the alias table to a full id in prices.
function aliasModel(raw, cfg, prices) {
  if (raw === null || raw === undefined) return '(unknown)';
  if (Object.hasOwn(prices, raw)) return raw;
  const full = Object.hasOwn(cfg.modelAliases, raw) ? cfg.modelAliases[raw] : null;
  return full && Object.hasOwn(prices, full) ? full : '(unknown model)';
}

function agentRows(sessions, cfg, prices) {
  const groups = new Map();
  for (const s of sessions) {
    for (const t of subsOf(s)) {
      const model = topModel(t.slots) ?? aliasModel(t.metaModel, cfg, prices);
      const agentType = t.agentType ?? '(unknown)';
      const key = `${agentType}|${model}`;
      const g = groups.get(key) ?? groups.set(key, { agentType, model, runs: 0, acc: newAcc(), peaks: [], parents: new Set(), nested: new Set(), nestedRuns: 0 }).get(key);
      g.runs++;
      if (t.nestedUnder) {
        g.nestedRuns++;
        g.nested.add(t.nestedUnder);
      }
      for (const slot of t.slots) addSlot(g.acc, slot);
      if (t.slots.length) g.peaks.push(maxOf(t.slots.map((x) => x.ctx)));
      g.parents.add(s.sid);
    }
  }
  const rows = [...groups.values()].map((g) => {
    const cost = costView(g.acc);
    return {
      agentType: g.agentType,
      model: g.model,
      runs: g.runs,
      calls: g.acc.calls,
      tokens: tokensView(g.acc),
      costUsd: cost,
      avgCostPerRun: cost === null ? null : round6(cost / g.runs),
      avgCallsPerRun: round6(g.acc.calls / g.runs),
      avgPeakContext: g.peaks.length ? Math.round(g.peaks.reduce((a, b) => a + b, 0) / g.peaks.length) : 0,
      parentSessions: g.parents.size,
      nestedRuns: g.nestedRuns,
      nestedUnder: [...g.nested].sort(),
    };
  });
  return rankDesc(rows, [(r) => r.costUsd], (r) => `${r.agentType}|${r.model}`);
}

function gateSection(sessions, cfg) {
  const rows = [];
  const byType = new Map();
  for (const s of sessions) {
    const types = new Map();
    for (const t of subsOf(s)) {
      if (!t.agentType || !isGateType(t.agentType, cfg.gateTypeSuffixes)) continue;
      const e = types.get(t.agentType) ?? types.set(t.agentType, { runs: 0, acc: newAcc() }).get(t.agentType);
      e.runs++;
      for (const slot of t.slots) addSlot(e.acc, slot);
    }
    if (types.size === 0) continue;
    const sessionCost = sessionTotals(s).all.cost;
    let gateCost = 0;
    let extra = 0;
    let rounds = 0;
    const perType = {};
    for (const [type, e] of types) {
      gateCost += e.acc.cost;
      extra += Math.max(0, e.runs - 2) * (e.runs ? e.acc.cost / e.runs : 0);
      rounds = Math.max(rounds, e.runs);
      perType[type] = { runs: e.runs, calls: e.acc.calls, costUsd: costView(e.acc) };
      const g = byType.get(type) ?? byType.set(type, { runs: 0, cost: 0, sessions: 0 }).get(type);
      g.runs += e.runs;
      g.cost += e.acc.cost;
      g.sessions++;
    }
    rows.push({
      session: s.sid.slice(0, 8), types: perType, gateCostUsd: round6(gateCost), gateShare: round6(share(gateCost, sessionCost)),
      rounds, extraRunsCostUsd: round6(extra),
    });
  }
  const summary = [...byType].map(([type, g]) => ({
    type, runs: g.runs, costUsd: round6(g.cost), sessions: g.sessions,
    avgRunsPerSession: round6(g.runs / g.sessions), avgCostPerRun: g.runs ? round6(g.cost / g.runs) : null,
  }));
  return { summary, rows: rankDesc(rows, [(r) => r.gateCostUsd], (r) => r.session) };
}

// Cost per ticket stage. A sub-agent's stage is the first stage in the key order of stageSuffixes with a suffix
// that its type ends with; a sub-agent that matches none, or has no type, is "other". The main thread is "main".
function stageSection(sessions, cfg) {
  const order = Object.keys(cfg.stageSuffixes);
  const stages = new Map([...order, 'other', 'main'].map((stage) => [stage, { runs: 0, acc: newAcc() }]));
  const stageOf = (type) => {
    if (!type) return 'other';
    const hit = order.find((stage) => cfg.stageSuffixes[stage].some((x) => type.endsWith(x)));
    return hit ?? 'other';
  };
  for (const s of sessions) {
    for (const t of s.threads) {
      const e = stages.get(t.kind === 'main' ? 'main' : stageOf(t.agentType));
      e.runs++;
      for (const slot of t.slots) addSlot(e.acc, slot);
    }
  }
  const totalCost = [...stages.values()].reduce((x, e) => x + e.acc.cost, 0);
  const rows = [...stages].map(([stage, e]) => ({
    stage, runs: e.runs, calls: e.acc.calls, costUsd: round6(e.acc.cost), share: round6(share(e.acc.cost, totalCost)),
  }));
  return { rows, totalCostUsd: round6(totalCost) };
}

function turnSection(sessions) {
  const kinds = new Map(TURN_ORDER.map((k) => [k, { turns: new Set(), acc: newAcc(), ctx: 0 }]));
  sessions.forEach((s, si) => {
    const main = mainOf(s);
    for (const slot of main.slots) {
      const kind = slot.turn >= 0 ? main.turns[slot.turn].kind : 'other';
      const e = kinds.get(kind);
      e.turns.add(`${si}:${slot.turn}`);
      addSlot(e.acc, slot);
      e.ctx += slot.ctx;
    }
  });
  return TURN_ORDER.map((kind) => {
    const e = kinds.get(kind);
    const turns = e.turns.size;
    return {
      kind, turns, calls: e.acc.calls, tokens: tokensView(e.acc), costUsd: costView(e.acc),
      avgCallsPerTurn: turns ? round6(e.acc.calls / turns) : 0,
      avgContext: e.acc.calls ? Math.round(e.ctx / e.acc.calls) : 0,
    };
  });
}

const earlier = (a, b) => (a === null ? b : b === null ? a : Math.min(a, b));
const later = (a, b) => (a === null ? b : b === null ? a : Math.max(a, b));

// One row per (session, task, cron): a fire is a scheduled turn that owns at least one call.
// A fire whose first call follows a cold gap also carries the cache writes of its calls (the rewrite it causes).
function scheduledRows(sessions, cfg, floorTokens) {
  const groups = new Map();
  for (const s of sessions) {
    const main = mainOf(s);
    const shortId = s.sid.slice(0, 8);
    const gaps = gapsBefore(main.slots);
    const turns = new Map();
    main.slots.forEach((slot, i) => {
      if (slot.turn < 0 || main.turns[slot.turn].kind !== 'scheduled') return;
      const turn = turns.get(slot.turn) ?? turns.set(slot.turn, {
        meta: main.turns[slot.turn], acc: newAcc(), firstCtx: slot.ctx, first: null, last: null, excessCost: 0,
        writeCost: 0, firstGapCold: gaps[i] !== null && gaps[i] > cfg.coldGapMinutes * MS_PER_MIN,
      }).get(slot.turn);
      addSlot(turn.acc, slot);
      turn.first = earlier(turn.first, slot.ts);
      turn.last = later(turn.last, slot.ts);
      turn.excessCost += excessOver([slot], floorTokens).costUsd ?? 0;
      turn.writeCost += slot.writeCost ?? 0;
    });
    for (const turn of turns.values()) {
      const key = `${shortId}|${turn.meta.taskId}|${turn.meta.cron}`;
      const g = groups.get(key) ?? groups.set(key, { session: shortId, taskId: turn.meta.taskId, cron: turn.meta.cron, fires: 0, fireAfterColdGap: 0, acc: newAcc(), firstCtx: 0, excessCost: 0, coldWriteCost: 0, first: null, last: null }).get(key);
      g.fires++;
      if (turn.firstGapCold) {
        g.fireAfterColdGap++;
        g.coldWriteCost += turn.writeCost;
      }
      mergeAcc(g.acc, turn.acc);
      g.firstCtx += turn.firstCtx;
      g.excessCost += turn.excessCost;
      g.first = earlier(g.first, turn.first);
      g.last = later(g.last, turn.last);
    }
  }
  const rows = [...groups.values()].map((g) => ({
    session: g.session, taskId: g.taskId, cron: g.cron, fires: g.fires,
    calls: g.acc.calls, tokens: tokensView(g.acc), costUsd: costView(g.acc),
    avgCostPerFire: costView(g.acc) === null ? null : round6(g.acc.cost / g.fires),
    avgContextAtFire: g.fires ? Math.round(g.firstCtx / g.fires) : 0,
    excessAboveFloorCostUsd: round6(g.excessCost),
    floorTokensUsed: floorTokens,
    firesAfterColdGap: g.fireAfterColdGap,
    coldWriteCostUsd: round6(g.coldWriteCost),
    firstFire: iso(g.first), lastFire: iso(g.last),
  }));
  return rankDesc(rows, [(r) => r.costUsd], (r) => `${r.session}|${r.taskId}`);
}

// Gap statistics per threshold: calls after a longer gap, their cache-write tokens and rewrite cost.
function idleSection(sessions, sessionRows, cfg) {
  const thresholds = { warm: cfg.warmGapMinutes * MS_PER_MIN, cold: cfg.coldGapMinutes * MS_PER_MIN };
  const newGap = () => ({ calls: 0, cacheWriteTokens: 0, cost: newCarry(), writePriceSum: 0 });
  const total = { warm: newGap(), cold: newGap() };
  // A warm break: a call within the warm gap whose cache write is large and most of its context.
  const breaks = { calls: 0, cacheWriteTokens: 0, cost: newCarry(), readCost: 0 };
  const perSession = new Map();
  for (const s of sessions) {
    const mine = { warm: newGap(), cold: newGap() };
    for (const t of s.threads) {
      const gaps = gapsBefore(t.slots);
      t.slots.forEach((slot, i) => {
        const g = gaps[i];
        if (g === null) return;
        const writes = slot.counts.cacheWrite5m + slot.counts.cacheWrite1h;
        if (g <= thresholds.warm && writes >= cfg.cacheBreakMinWriteTokens && slot.ctx > 0
          && writes / slot.ctx >= cfg.cacheBreakMinWriteShare) {
          breaks.calls++;
          breaks.cacheWriteTokens += writes;
          addCarry(breaks.cost, slot.writeCost);
          breaks.readCost += writes * (slot.crPrice ?? 0);
        }
        for (const k of ['warm', 'cold']) {
          if (g <= thresholds[k]) continue;
          const writeTokens = slot.counts.cacheWrite5m + slot.counts.cacheWrite1h;
          for (const e of [total[k], mine[k]]) {
            e.calls++;
            e.cacheWriteTokens += writeTokens;
            addCarry(e.cost, slot.writeCost);
            if (slot.writeCost !== null && writeTokens > 0) e.writePriceSum += slot.writeCost / writeTokens;
          }
        }
      });
    }
    perSession.set(s.sid.slice(0, 8), mine.cold);
  }
  const view = (e) => ({ calls: e.calls, cacheWriteTokens: e.cacheWriteTokens, rewriteCostUsd: carryView(e.cost), writePricePerTokenSum: e.writePriceSum });
  const groups = { working: { sessions: 0, costUsd: 0 }, 'idle-heavy': { sessions: 0, costUsd: 0 } };
  for (const r of sessionRows) {
    const ratio = r.wallHours > 0 ? r.activeHours / r.wallHours : 0;
    const g = groups[ratio >= cfg.workingActiveRatio ? 'working' : 'idle-heavy'];
    g.sessions++;
    g.costUsd = round6(g.costUsd + (r.costUsd ?? 0));
  }
  const bySession = sessionRows.map((r) => {
    const e = perSession.get(r.shortId);
    return {
      session: r.shortId, longGaps5m: r.longGaps5m, longGaps60m: r.longGaps60m,
      cacheWriteTokens: e.cacheWriteTokens, rewriteCostUsd: carryView(e.cost),
    };
  });
  return {
    gt5m: view(total.warm),
    gt60m: view(total.cold),
    warmBreaks: {
      calls: breaks.calls, cacheWriteTokens: breaks.cacheWriteTokens,
      rewriteCostUsd: carryView(breaks.cost), readCostUsd: round6(breaks.readCost),
    },
    bySession: rankDesc(bySession, [(r) => r.rewriteCostUsd], (r) => r.session),
    groups,
  };
}

// ---------- model comparison ----------

function repriceAt(tokens, row) {
  return CLASSES.reduce((t, k) => t + tokens[k] * row[k], 0) / 1e6;
}

function modelCompare(agents, sessionRows, byModel, prices) {
  const multi = new Map();
  for (const r of agents) {
    const e = multi.get(r.agentType) ?? multi.set(r.agentType, []).get(r.agentType);
    e.push(r);
  }
  // Only models that ran calls count as a real case; an alias from a run with no calls does not.
  const agentsOnModels = [...multi].map(([agentType, rs]) => [agentType, rs.filter((r) => r.calls > 0)])
    .filter(([, rs]) => new Set(rs.map((r) => r.model)).size >= 2).map(([agentType, rs]) => ({
    agentType,
    models: rs.map((r) => ({
      model: r.model, runs: r.runs, avgCostPerRun: r.avgCostPerRun,
      avgTokensPerRun: round6(r.tokens.total / r.runs), avgCallsPerRun: r.avgCallsPerRun,
    })),
  }));
  const projects = new Map();
  for (const r of sessionRows) {
    const key = `${r.project}|${r.mainModel ?? '(none)'}`;
    const e = projects.get(key) ?? projects.set(key, { project: r.project, mainModel: r.mainModel ?? '(none)', sessions: 0, calls: 0, mainCost: 0, totalCost: 0, ctx: 0 }).get(key);
    e.sessions++;
    e.calls += r.mainCalls;
    e.mainCost += r.mainCostUsd ?? 0;
    e.totalCost += r.costUsd ?? 0;
    e.ctx += r.avgContext;
  }
  const byProjectModel = [...projects.values()].map((e) => ({
    project: e.project, mainModel: e.mainModel, sessions: e.sessions,
    avgCallsPerSession: round6(e.calls / e.sessions),
    avgCostPerSession: round6(e.mainCost / e.sessions),
    avgTotalCostPerSession: round6(e.totalCost / e.sessions),
    avgCostPerCall: e.calls ? round6(e.mainCost / e.calls) : null,
    avgContext: Math.round(e.ctx / e.sessions),
  }));
  const reprice = [];
  for (const [from, acc] of byModel) {
    const actual = costView(acc);
    const fromRow = Object.hasOwn(prices, from) ? prices[from] : null;
    if (actual === null || !fromRow) continue;
    for (const [to, row] of Object.entries(prices)) {
      if (to === from || row.input >= fromRow.input) continue;
      const repriced = round6(repriceAt(acc, row));
      reprice.push({ fromModel: from, toModel: to, actualUsd: actual, repricedUsd: repriced, differenceUsd: round6(actual - repriced) });
    }
  }
  return {
    note: 'The reprice rows assume the same number of tokens. A weaker model may need more tokens for the same work.',
    agentsOnModels,
    byProjectModel: rankDesc(byProjectModel, [(r) => r.avgTotalCostPerSession], (r) => `${r.project}|${r.mainModel}`),
    reprice,
  };
}

// ---------- main ----------

function mainCallsInfo(sessions) {
  const priced = allSlots(sessions).filter(({ t, slot }) => t.kind === 'main' && slot.priced);
  const count = sessions.reduce((t, s) => t + mainOf(s).slots.length, 0);
  return {
    count,
    cacheReadPriceAvg: priced.length ? priced.reduce((t, x) => t + x.slot.crPrice, 0) / priced.length : 0,
  };
}

function hookInfo(sessions) {
  const carry = newCarry();
  let tokens = 0;
  let carryTokens = 0;
  for (const { r } of keptResults(sessions)) {
    if (r.kind !== 'hook') continue;
    tokens += r.est;
    carryTokens += r.carryTokens;
    addCarry(carry, r.carryCost);
  }
  return { tokensEst: tokens, carryTokens, carryCostUsd: carryView(carry) };
}

// Calls, tokens and cost per UTC day, with the number of sessions that had a call that day.
function byDayRows(sessions) {
  const days = new Map();
  sessions.forEach((s, si) => {
    for (const t of s.threads) for (const slot of t.slots) {
      if (slot.ts === null) continue;
      const day = dayOf(slot.ts);
      const e = days.get(day) ?? days.set(day, { acc: newAcc(), sessions: new Set() }).get(day);
      addSlot(e.acc, slot);
      e.sessions.add(si);
    }
  });
  return [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, e]) => ({
    day, calls: e.acc.calls, tokens: tokensView(e.acc), costUsd: costView(e.acc), sessionsActive: e.sessions.size,
  }));
}

// Cache-read tokens and cost of the window, split by what is re-read. The start context, tool results and
// call outputs are measured in tokens and at each later call's cache-read price; "other" is the remainder.
function carryBreakdown(sessions) {
  const threads = sessions.flatMap((s) => s.threads);
  let readTokens = 0;
  const readCost = newCarry();
  for (const { slot } of allSlots(sessions)) {
    readTokens += slot.counts.cacheRead;
    addCarry(readCost, slot.priced ? slot.counts.cacheRead * slot.crPrice : slot.counts.cacheRead > 0 ? null : 0);
  }
  const start = newCarry();
  const output = newCarry();
  const tool = newCarry();
  let startTokens = 0;
  let outputTokens = 0;
  let toolTokens = 0;
  for (const t of threads) {
    startTokens += t.carry.startTokens;
    addCarry(start, moneyValue(t.carry.start));
    outputTokens += t.carry.outputTokens;
    addCarry(output, moneyValue(t.carry.output));
  }
  for (const { r } of keptResults(sessions)) {
    if (r.kind !== 'tool') continue;
    toolTokens += r.carryTokens;
    addCarry(tool, r.carryCost);
  }
  const total = moneyValue(readCost);
  const view = (tokens, cost, basis) => ({ tokens, costUsd: round6(cost), share: round6(share(cost ?? 0, total ?? 0)), basis });
  const parts = { startContext: moneyValue(start), toolResults: moneyValue(tool), modelOutput: moneyValue(output) };
  const known = Object.values(parts).reduce((s, v) => s + (v ?? 0), 0);
  return {
    cacheReadTokens: readTokens,
    cacheReadCostUsd: round6(total),
    startContext: view(startTokens, parts.startContext,
      'All threads: each thread\'s first-call context, re-read by its later calls until the first compaction.'),
    toolResults: view(toolTokens, parts.toolResults, 'Tool results, re-read by the calls after them until the next compaction.'),
    modelOutput: view(outputTokens, parts.modelOutput, 'Output of each call, re-read by the calls after it until the next compaction.'),
    other: view(Math.max(0, readTokens - startTokens - toolTokens - outputTokens),
      total === null ? null : Math.max(0, total - known), 'Cache-read cost not covered by the three parts above (floor 0).'),
  };
}

// ctx: { prices, pricesAsOf, labels, thresholds (the metrics block of rules.json),
//        meta: { version, rulesVersion, projectsDir, filters, generatedAt } }
export function computeMetrics(scan, ctx) {
  const cfg = ctx.thresholds;
  const sessions = scan.sessions;
  const sessionRows = sessions.map((s) => sessionRow(s, ctx));
  const byModel = byModelOf(sessions, 'all');
  const totals = totalsOf(sessions);
  const { listings, skills } = skillRows(sessions, cfg);
  const tools = toolRows(sessions);
  const agents = agentRows(sessions, cfg, ctx.prices);
  const startCtx = startContext(sessions);
  const floorTokensUsed = Math.max(cfg.scheduledContextFloorTokens, startCtx.median ?? 0);
  const callTs = allSlots(sessions).map((x) => x.slot.ts).filter((t) => t !== null);
  const firstMs = minOf(callTs);
  const lastMs = maxOf(callTs);
  const byDay = byDayRows(sessions);
  const mcp = mcpServers(sessions, tools, cfg);
  return {
    meta: {
      tool: { name: 'view-usage', version: ctx.meta.version },
      generatedAt: ctx.meta.generatedAt,
      projectsDir: ctx.meta.projectsDir,
      filters: ctx.meta.filters,
      filesRead: scan.meta.filesRead,
      // The counts of the kept sessions; the folder-wide ones are under scanned.
      subagentFilesRead: keptSum(sessions, 'sub'),
      nestedSubagentFilesRead: keptSum(sessions, 'nested'),
      transcriptFilesNotRead: keptSum(sessions, 'unread'),
      scanned: {
        subagentFilesRead: scan.meta.subagentFilesRead,
        nestedSubagentFilesRead: scan.meta.nestedSubagentFilesRead,
        transcriptFilesNotRead: scan.meta.transcriptFilesNotRead,
      },
      linksSkipped: scan.meta.linksSkipped,
      firstCall: iso(firstMs),
      lastCall: iso(lastMs),
      windowDays: firstMs === null ? 0 : round1((lastMs - firstMs) / MS_PER_DAY),
      daysWithCalls: byDay.length,
      pricesAsOf: ctx.pricesAsOf,
      rulesVersion: ctx.meta.rulesVersion,
      unknownLineTypes: Object.fromEntries(scan.meta.unknownLineTypes),
      unknownAttachmentTypes: Object.fromEntries(scan.meta.unknownAttachmentTypes),
      metricsUsed: {
        contextLimitTokens: cfg.contextLimitTokens,
        coldGapMinutes: cfg.coldGapMinutes,
        warmGapMinutes: cfg.warmGapMinutes,
        firstCallsPerSkillUse: cfg.firstCallsPerSkillUse,
        bandEdges: cfg.bandEdgesTokens,
        scheduledContextFloorTokens: cfg.scheduledContextFloorTokens,
        scheduledContextFloorTokensUsed: floorTokensUsed,
        topRows: cfg.topRows,
        shortWindowDays: cfg.shortWindowDays,
      },
    },
    totals,
    byModel: rankDesc(groupRows(byModel, 'model'), [(r) => r.costUsd], (r) => r.model),
    byModelRole: {
      main: groupRows(byModelOf(sessions, 'main'), 'model'),
      sub: groupRows(byModelOf(sessions, 'sub'), 'model'),
    },
    byProject: rankDesc(byProjectOf(sessions), [(r) => r.costUsd], (r) => r.project),
    sessions: rankDesc(sessionRows, [(r) => r.costUsd], (r) => r.id),
    contextBands: contextBands(sessions, cfg),
    tools,
    bigResults: bigResults(sessions, cfg),
    repeatedReads: repeatedReads(sessions, cfg),
    startContext: startCtx,
    listings: {
      skills: listings,
      mcpServers: mcp,
      agentTypes: agentListings(sessions),
    },
    skills,
    connectors: rankDesc(mcp.map((m) => ({
      server: m.server, calls: m.calls, resultTokensEst: m.resultTokensEst,
      carryCostUsd: m.carryCostUsd, listingCarryCostUsd: m.listingCarryCostUsd, stub: m.stub, internal: m.internal,
    })), [(r) => r.carryCostUsd, (r) => r.calls], (r) => r.server),
    plugins: pluginRows(listings),
    agents: { share: { tokens: totals.subagentTokenShare, cost: totals.subagentCostShare }, rows: agents },
    gates: gateSection(sessions, cfg),
    stages: stageSection(sessions, cfg),
    turnKinds: turnSection(sessions),
    scheduled: scheduledRows(sessions, cfg, floorTokensUsed),
    idle: idleSection(sessions, sessionRows, cfg),
    modelCompare: modelCompare(agents, sessionRows, byModel, ctx.prices),
    hooks: hookInfo(sessions),
    mainCalls: mainCallsInfo(sessions),
    byDay,
    carryBreakdown: carryBreakdown(sessions),
  };
}

function pluginRows(listings) {
  const map = new Map();
  for (const l of listings) {
    const e = map.get(l.source) ?? map.set(l.source, { plugin: l.source, skills: 0, listingTokensEst: 0, uses: 0 }).get(l.source);
    e.skills++;
    e.listingTokensEst += l.listingTokensEst;
    e.uses += l.uses;
  }
  return rankDesc([...map.values()], [(p) => p.listingTokensEst], (p) => p.plugin);
}
