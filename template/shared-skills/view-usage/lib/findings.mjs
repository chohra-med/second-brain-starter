import { count } from './words.mjs';

// Applies rules.json to the metrics. Pure: no text is written here. Thresholds, texts and caveats come from
// rules.json; placeholders in those texts are filled from the evidence, and an unknown placeholder throws.
// Each evaluator returns { triggered, evidence, saving, savingLow?, savingTokens, basis, confidence, fixKey? }.

const UNREADABLE = '(unreadable name)';
const sum = (xs) => xs.reduce((t, x) => t + (x ?? 0), 0);
const roundUsd = (x) => (x === null ? null : Math.round(x * 1e6) / 1e6);
const share = (part, whole) => (whole > 0 ? part / whole : 0);
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const includesAny = (model, words) => words.some((w) => model.includes(w));

// The largest readable items by size, with the count of unreadable ones left out.
function topBySize(items, nameOf, sizeOf, limit) {
  const readable = items.filter((x) => nameOf(x) !== UNREADABLE).sort((a, b) => sizeOf(b) - sizeOf(a) || (nameOf(a) < nameOf(b) ? -1 : 1));
  const top = readable.slice(0, limit);
  return {
    names: top.map(nameOf),
    sizes: top.map((x) => roundUsd(sizeOf(x))),
    unreadable: items.length - readable.length,
  };
}

const topEvidence = (top, sizeKey) => ({ topNames: top.names.join(', ') || 'none', [sizeKey]: top.sizes, unreadableNames: top.unreadable });

// Cost of a token block at one price row (the same arithmetic as the scanner).
function costAt(tokens, row) {
  return ['input', 'output', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h'].reduce((t, k) => t + tokens[k] * row[k], 0) / 1e6;
}

function priceRowFor(prices, word) {
  const key = Object.keys(prices).sort().find((m) => m.includes(word));
  return key ? prices[key] : null;
}

// Top-tier rows: their actual cost, and their cost with the same tokens at the mid-tier row, with the
// mid-tier cache-read price as listed and with the alternative price (the sensitivity case).
// A row with no cost (unpriced model) is skipped, not counted as 0. When every top-tier row is unpriced, the
// rule cannot be judged: unpricedTop is true and nothing is repriced.
function tierReprice(rows, ctx) {
  const tierRows = rows.filter((r) => includesAny(r.model, ctx.tiers.top));
  const top = tierRows.filter((r) => r.costUsd !== null);
  const mid = priceRowFor(ctx.prices, ctx.tiers.sonnet[0]);
  const alt = mid ? { ...mid, cacheRead: ctx.cfg.priceSensitivity.midTierCacheReadAlt } : null;
  const priced = top.length > 0;
  return {
    top,
    unpricedTop: tierRows.length > 0 && !priced,
    unpricedCalls: sum(tierRows.filter((r) => r.costUsd === null).map((r) => r.calls)),
    actual: sum(top.map((r) => r.costUsd)),
    repriced: mid && priced ? sum(top.map((r) => costAt(r.tokens, mid))) : null,
    repricedLow: alt && priced ? sum(top.map((r) => costAt(r.tokens, alt))) : null,
  };
}

const CONTROLLABLE_BASIS = 'Controllable start-context parts, at the median size where present, times the main-thread calls of the sessions with a valid start, at the cache-read price, on the main-thread start carry (an upper bound, not cut at compaction).';

const evaluators = {
  'R01-top-tier-main'(m, rule, ctx) {
    const mainRows = m.byModelRole.main;
    const mainCost = sum(mainRows.map((r) => r.costUsd));
    const t = tierReprice(mainRows, ctx);
    const topShare = share(t.actual, mainCost);
    const low = t.repricedLow === null ? null : roundUsd(t.actual - t.repricedLow);
    return {
      triggered: !t.unpricedTop && topShare > rule.threshold.topShare,
      evidence: {
        topShare: pct(topShare), topCostUsd: roundUsd(t.actual), mainCostUsd: roundUsd(mainCost),
        topNames: t.top.map((r) => r.model).join(', ') || 'none', savingLowUsd: low, priceCaveat: rule.priceCaveat,
        unpricedTopTier: t.unpricedTop,
        unpricedTopTierCalls: t.unpricedCalls,
        ...(t.unpricedCalls > 0 ? { unpricedCaveat: rule.unpricedCaveat } : {}),
      },
      saving: t.repriced === null ? null : roundUsd(t.actual - t.repriced),
      savingLow: low,
      savingTokens: null,
      basis: 'Top-tier main-thread calls, repriced at the mid-tier row with the same tokens, minus their actual cost. The low figure uses the alternative mid-tier cache-read price.',
      confidence: 'measured',
    };
  },
  'R02-context-excess'(m, rule) {
    const excess = m.contextBands.excessAboveLimit;
    const total = m.totals.costUsd ?? 0;
    const cost = excess.costUsd ?? 0;
    return {
      triggered: share(cost, total) > rule.threshold.costShare,
      evidence: { excessTokens: excess.tokens, excessCostUsd: roundUsd(cost), costShare: pct(share(cost, total)) },
      saving: roundUsd(cost),
      savingTokens: excess.tokens,
      basis: 'Cost of main-thread context above the limit, at each call\'s cache-read price.',
      confidence: 'measured',
    };
  },
  'R03-start-context'(m, rule, ctx) {
    const median = m.startContext.median ?? 0;
    const calls = m.startContext.mainCalls;
    const controllable = m.startContext.components.filter((c) => rule.threshold.controllableComponents.includes(c.name));
    const controllableTokens = sum(controllable.map((c) => c.medianWhenPresent));
    const uncontrollableTokens = sum(m.startContext.components.filter((c) => !rule.threshold.controllableComponents.includes(c.name)).map((c) => c.medianWhenPresent));
    return {
      triggered: median > rule.threshold.medianStartTokens,
      evidence: {
        startMedianTokens: median,
        mainCalls: calls,
        controllable: controllable.map((c) => `${c.name} ${c.medianWhenPresent}`).join(', ') || 'none',
        controllableTokens,
        uncontrollableTokens,
      },
      saving: roundUsd(controllableTokens * calls * ctx.cacheReadPrice),
      savingTokens: controllableTokens * calls,
      basis: CONTROLLABLE_BASIS,
      confidence: 'estimated',
    };
  },
  'R04-unused-skills'(m, rule, ctx) {
    const unused = m.listings.skills.filter((s) => s.uses === 0 && s.attributedCalls === 0);
    const tokens = sum(unused.map((s) => s.listingTokensEst));
    const top = topBySize(unused, (s) => s.name, (s) => s.listingTokensEst, ctx.cfg.topRows);
    return {
      triggered: tokens > rule.threshold.unusedListingTokens,
      evidence: { unusedSkills: unused.length, listingTokensEst: tokens, ...topEvidence(top, 'topSizesTokensEst') },
      saving: roundUsd(sum(unused.map((s) => s.listingCarryCostUsd))),
      savingTokens: tokens,
      basis: 'Listing tokens of unused skills, re-read on every main-thread call, at the cache-read price.',
      confidence: 'estimated',
    };
  },
  'R05-unused-connectors'(m, rule, ctx) {
    const candidates = m.listings.mcpServers.filter((s) => s.calls === 0 && (s.toolNames > 0 || s.instructionsTokensEst > 0));
    // Stub servers (only authentication tools) and internal or built-in servers are never offered for disconnection.
    const idle = candidates.filter((s) => !s.stub && !s.internal);
    const top = topBySize(idle, (s) => s.server, (s) => s.listingCarryCostUsd, ctx.cfg.topRows);
    return {
      triggered: idle.length > 0,
      evidence: {
        idleServers: idle.length,
        stubsExcluded: candidates.filter((s) => s.stub).length,
        internalExcluded: candidates.filter((s) => s.internal).length,
        ...topEvidence(top, 'topCarryCostsUsd'),
      },
      saving: roundUsd(sum(idle.map((s) => s.listingCarryCostUsd))),
      savingTokens: null,
      basis: 'Listing tokens (tool names and instructions) of connected servers with no calls, at the cache-read price. Stub servers (only authentication tools) are left out.',
      confidence: 'estimated',
    };
  },
  'R06-instruction-files'(m, rule, ctx) {
    const parts = m.startContext.components.filter((c) => c.name === 'claudeMd' || c.name === 'memoryMd');
    const tokens = sum(parts.map((c) => c.medianWhenPresent));
    const over = Math.max(0, tokens - rule.threshold.instructionTokens);
    return {
      triggered: tokens > rule.threshold.instructionTokens,
      evidence: { instructionTokensEst: tokens, budgetTokens: rule.threshold.instructionTokens },
      saving: roundUsd(over * m.startContext.mainCalls * ctx.cacheReadPrice),
      savingTokens: over * m.startContext.mainCalls,
      basis: '(instruction and memory tokens minus budget) times the main-thread calls of valid sessions times the cache-read price.',
      confidence: 'estimated',
    };
  },
  'R07-hook-output'(m, rule) {
    const total = m.totals.costUsd ?? 0;
    const carry = m.hooks.carryCostUsd ?? 0;
    return {
      triggered: share(carry, total) > rule.threshold.costShare,
      evidence: { hookTokensEst: m.hooks.tokensEst, carryCostUsd: roundUsd(carry), costShare: pct(share(carry, total)) },
      saving: roundUsd(carry / 2),
      savingTokens: m.hooks.carryTokens,
      basis: 'Half of the carry cost of hook output.',
      confidence: 'measured',
    };
  },
  'R08-bash-output'(m, rule) {
    const total = m.totals.costUsd ?? 0;
    const carry = m.tools.find((t) => t.tool === 'Bash')?.carryCostUsd ?? 0;
    const big = m.bigResults.bashAtLeast.carryCostUsd ?? 0;
    return {
      triggered: share(carry, total) > rule.threshold.costShare,
      evidence: { bashCarryCostUsd: roundUsd(carry), costShare: pct(share(carry, total)), bashResultsOverTokens: m.bigResults.bashAtLeast.threshold },
      saving: roundUsd(big * rule.threshold.savingShare),
      savingTokens: null,
      basis: 'Share of the carry cost of Bash results at or above the size limit.',
      confidence: 'measured',
    };
  },
  'R09-big-results'(m, rule) {
    const big = m.bigResults;
    return {
      triggered: big.count >= rule.threshold.bigResultCount,
      evidence: { bigResults: big.count, bigResultTokens: big.threshold, carryCostUsd: roundUsd(big.carryCostUsd) },
      saving: roundUsd((big.carryCostUsd ?? 0) * rule.threshold.savingShare),
      savingTokens: null,
      basis: 'Share of the carry cost of results at or above the size limit.',
      confidence: 'measured',
    };
  },
  'R10-repeated-reads'(m, rule) {
    const total = m.totals.costUsd ?? 0;
    const carry = m.repeatedReads.carryCostUsd ?? 0;
    return {
      triggered: share(carry, total) > rule.threshold.costShare,
      evidence: { rereads: m.repeatedReads.rereadTokensEst, repeatedFiles: m.repeatedReads.repeatedFiles, carryCostUsd: roundUsd(carry) },
      saving: roundUsd(carry),
      savingTokens: m.repeatedReads.rereadTokensEst,
      basis: 'Carry cost of the second and later reads of the same file in one thread.',
      confidence: 'measured',
    };
  },
  'R11-skill-in-main'(m, rule, ctx) {
    const total = m.totals.costUsd ?? 0;
    // The body carry is left out: the body size is null for most skills (see savingBasis), so only the first-15 cost counts.
    const carried = (s) => s.attributedCostFirst15Usd ?? 0;
    const heavy = m.skills.filter((s) => share(carried(s), total) > rule.threshold.costShare);
    const cost = sum(heavy.map(carried));
    const top = topBySize(heavy, (s) => s.name, carried, ctx.cfg.topRows);
    return {
      triggered: heavy.length > 0,
      evidence: {
        skills: heavy.length,
        attributedCostFirst15Usd: roundUsd(sum(heavy.map((s) => s.attributedCostFirst15Usd))),
        attributedCostUncappedUsd: roundUsd(sum(heavy.map((s) => s.attributedCostUsd))),
        ...topEvidence(top, 'topSizesCostUsd'),
      },
      saving: roundUsd(cost * rule.threshold.savingShare),
      savingTokens: null,
      basis: `The cost of the first ${ctx.cfg.firstCallsPerSkillUse} attributed calls after each use, times the saving share. The body carry is left out because the body size is null for most skills.`,
      confidence: 'estimated',
    };
  },
  'R12-subagent-model'(m, rule, ctx) {
    const total = m.totals.costUsd ?? 0;
    const t = tierReprice(m.byModelRole.sub, ctx);
    const low = t.repricedLow === null ? null : roundUsd(t.actual - t.repricedLow);
    return {
      triggered: !t.unpricedTop && share(t.actual, total) > rule.threshold.costShare,
      evidence: {
        topCostUsd: roundUsd(t.actual), costShare: pct(share(t.actual, total)),
        topNames: t.top.map((r) => r.model).join(', ') || 'none', savingLowUsd: low, priceCaveat: rule.priceCaveat,
        unpricedTopTier: t.unpricedTop,
        unpricedTopTierCalls: t.unpricedCalls,
        ...(t.unpricedCalls > 0 ? { unpricedCaveat: rule.unpricedCaveat } : {}),
      },
      saving: t.repriced === null ? null : roundUsd(t.actual - t.repriced),
      savingLow: low,
      savingTokens: null,
      basis: 'Sub-agent calls on top-tier models, repriced at the mid-tier row (same tokens). The low figure uses the alternative mid-tier cache-read price.',
      confidence: 'measured',
    };
  },
  'R13-gate-rounds'(m, rule) {
    const total = m.totals.costUsd ?? 0;
    const heavy = m.gates.rows.filter((g) => g.rounds >= rule.threshold.runsPerGate || g.gateShare > rule.threshold.gateShare);
    return {
      triggered: heavy.length > 0,
      evidence: {
        sessions: heavy.length,
        maxRounds: heavy.reduce((mx, g) => Math.max(mx, g.rounds), 0),
        gateCostShare: pct(share(sum(heavy.map((g) => g.gateCostUsd)), total)),
        roundsAre: 'per session, not per ticket',
      },
      saving: roundUsd(sum(heavy.map((g) => g.extraRunsCostUsd))),
      savingTokens: null,
      basis: 'Cost of gate runs beyond the second run of each gate type, in the sessions that tripped the limit.',
      confidence: 'measured',
    };
  },
  'R14-scheduled-prompt'(m, rule, ctx) {
    const total = m.totals.costUsd ?? 0;
    const cost = sum(m.scheduled.map((s) => s.costUsd));
    const excess = sum(m.scheduled.map((s) => s.excessAboveFloorCostUsd));
    // The floor is the larger of the configured floor and the median start context, as the scanner used it.
    const floorUsed = m.scheduled.reduce((mx, s) => Math.max(mx, s.floorTokensUsed ?? 0), ctx.cfg.scheduledContextFloorTokens);
    const cold = sum(m.scheduled.map((s) => s.coldWriteCostUsd));
    const fires = sum(m.scheduled.map((s) => s.fires));
    const avgContext = fires ? Math.round(sum(m.scheduled.map((s) => s.avgContextAtFire * s.fires)) / fires) : 0;
    return {
      triggered: share(cost, total) > rule.threshold.costShare || cost > rule.threshold.costUsd,
      evidence: {
        scheduledCostUsd: roundUsd(cost), scheduledTasks: m.scheduled.length, costShare: pct(share(cost, total)),
        fires, avgContextAtFire: avgContext, coldWriteCostUsd: roundUsd(cold), floorTokensUsed: floorUsed,
      },
      saving: roundUsd(excess + cold),
      savingTokens: null,
      basis: 'Cost of scheduled-fire context above the context floor, at the cache-read price, plus the cache writes of fires that follow a cold gap.',
      confidence: 'measured',
      fixKey: avgContext > ctx.cfg.scheduledContextFactor * floorUsed ? 'fixWhenLong' : 'fixWhenShort',
    };
  },
  'R15-cold-rewrites'(m, rule, ctx) {
    const total = m.totals.costUsd ?? 0;
    const cold = m.idle.gt60m;
    const warm = m.idle.gt5m;
    const rewrite = cold.rewriteCostUsd ?? 0;
    const medianStart = m.startContext.median ?? 0;
    // The same calls re-read from a warm cache: the median start context at each call's cache-write price.
    const warmEquivalent = medianStart * (cold.writePricePerTokenSum ?? 0);
    return {
      triggered: share(rewrite, total) > rule.threshold.costShare,
      evidence: {
        rewriteCostUsd: roundUsd(rewrite), gapCalls: cold.calls, costShare: pct(share(rewrite, total)),
        medianStartTokens: medianStart, warmGapRewriteCostUsd: warm.rewriteCostUsd, warmGapCalls: warm.calls,
      },
      saving: roundUsd(Math.max(0, rewrite - warmEquivalent)),
      savingTokens: cold.cacheWriteTokens,
      basis: 'Rewrite cost after gaps over the cold limit, minus the start context a fresh session would write anyway, at the cache-write price (median start context at each call\'s cache-write price per token), floor 0.',
      confidence: 'estimated',
    };
  },
  'R16-long-sessions'(m, rule) {
    const long = m.sessions.filter((s) => s.mainCalls >= rule.threshold.minMainCalls && s.peakContext >= rule.threshold.minPeakTokens);
    const excessTokens = m.contextBands.excessAboveLimit.tokens;
    const longExcess = sum(long.map((s) => s.excessAboveLimitTokens));
    return {
      triggered: long.length > 0,
      evidence: { longSessions: long.length, shareOfExcessTokens: pct(share(longExcess, excessTokens)) },
      saving: null,
      savingTokens: null,
      basis: 'Evidence only. The saving is counted under the context-excess rule.',
      confidence: 'measured',
    };
  },
  'R17-stage-cost'(m, rule) {
    const rows = m.stages.rows;
    const total = m.stages.totalCostUsd ?? 0;
    const costOf = (stage) => sum(rows.filter((r) => r.stage === stage).map((r) => r.costUsd));
    const sub = sum(rows.filter((r) => r.stage !== 'main').map((r) => r.costUsd));
    const largest = rows.filter((r) => r.stage !== 'main')
      .reduce((best, r) => (best === null || r.costUsd > best.costUsd ? r : best), null);
    return {
      triggered: total > 0 && sub / total > rule.threshold.stageShare,
      evidence: {
        planShare: pct(share(costOf('plan'), total)),
        implementShare: pct(share(costOf('implement'), total)),
        reviewShare: pct(share(costOf('review'), total)),
        otherShare: pct(share(costOf('other'), total)),
        mainShare: pct(share(costOf('main'), total)),
        largestStage: largest ? largest.stage : 'none',
        largestStageCostUsd: roundUsd(largest ? largest.costUsd : 0),
      },
      saving: null,
      savingTokens: null,
      basis: 'The stages come from the sub-agent type names.',
      confidence: 'measured',
    };
  },
  'R18-warm-cache-breaks'(m, rule) {
    const total = m.totals.costUsd ?? 0;
    const wb = m.idle.warmBreaks;
    const rewrite = wb.rewriteCostUsd ?? 0;
    const read = wb.readCostUsd ?? 0;
    return {
      triggered: total > 0 && share(rewrite, total) > rule.threshold.costShare,
      evidence: {
        breakCalls: wb.calls, cacheWriteTokens: wb.cacheWriteTokens,
        rewriteCostUsd: roundUsd(rewrite), costShare: pct(share(rewrite, total)),
      },
      saving: roundUsd(Math.max(0, rewrite - read)),
      savingTokens: wb.cacheWriteTokens,
      basis: 'A call within the warm gap that writes most of its context to the cache again; compaction also looks like this.',
      confidence: 'estimated',
    };
  },
};

// The copy-instruction key that goes with a fix variant (fixWhenLong -> copyInstructionWhenLong).
const copyKey = (fixKey) => (fixKey ? `copyInstruction${fixKey.slice(3)}` : 'copyInstruction');


// Fills {name} placeholders from values. A name that is not in values is an error, so a typo in rules.json
// fails the run instead of printing a placeholder.
export function fill(text, values) {
  return text.replace(/\{(\w+)\}/g, (all, key) => {
    if (!(key in values)) throw new Error(`unknown placeholder {${key}} in rules.json`);
    return String(values[key]);
  });
}

// ctx: { prices, tiers, cfg (the metrics block of rules.json), cacheReadPrice (main-thread average) }.
// Returns { findings, findingsNotTriggered, findingsNote }.
// A low figure of zero or less is no low figure; a missing one is left out.
const lowFields = (low) => (low === undefined ? {} : low !== null && low <= 0 ? { savingLowUsd: null, savingLowNote: 'not below the saving' } : { savingLowUsd: low });

export function computeFindings(metrics, rules, ctx) {
  const cfg = ctx.cfg;
  const windowDays = metrics.meta.windowDays;
  const triggered = [];
  const notTriggered = [];
  for (const rule of rules.rules) {
    if (!rule.enabled) continue;
    const evaluate = evaluators[rule.id];
    if (!evaluate) throw new Error(`no evaluator for rule ${rule.id}`);
    const r = evaluate(metrics, rule, { ...ctx, cacheReadPrice: metrics.mainCalls.cacheReadPriceAvg });
    const evidence = { ...r.evidence, windowDays };
    if (rule.shortWindowCaveat && windowDays < cfg.shortWindowDays) evidence.shortWindowCaveat = rule.shortWindowCaveat;
    const values = { ...rule.threshold, ...evidence, savingUsd: r.saving, limitTokens: cfg.contextLimitTokens, coldGapMinutes: cfg.coldGapMinutes, shortWindowDays: cfg.shortWindowDays, windowDaysText: count(windowDays, 'day') };
    // Caveat texts are stored filled, so no raw placeholder reaches usage.json, triggered or not.
    for (const key of ['priceCaveat', 'unpricedCaveat', 'shortWindowCaveat']) {
      if (typeof evidence[key] === 'string') evidence[key] = fill(evidence[key], values);
    }
    if (!r.triggered) {
      notTriggered.push({ id: rule.id, title: rule.title, evidence });
      continue;
    }
    triggered.push({
      id: rule.id,
      title: rule.title,
      triggered: true,
      threshold: rule.threshold,
      evidence,
      estimatedSavingUsd: r.saving,
      ...lowFields(r.savingLow),
      estimatedSavingTokens: r.savingTokens,
      savingBasis: r.basis,
      savingKind: rule.savingKind,
      fix: fill(rule[r.fixKey ?? 'fix'], values),
      // The copy instruction comes from the same variant as the fix; a rule without variants uses copyInstruction.
      copyInstruction: fill(rule[copyKey(r.fixKey)] ?? rule.copyInstruction, values),
      ...(rule.caveat ? { caveat: fill(rule.caveat, values) } : {}),
      ...(rule.priceCaveat ? { priceCaveat: fill(rule.priceCaveat, values) } : {}),
      huge: rule.huge,
      hugeReason: rule.hugeReason,
      safeToApply: rule.safeToApply,
      ...(rule.needsOwnerOk ? { needsOwnerOk: true } : {}),
      confidence: r.confidence,
    });
  }
  // Positive savings first; a saving that rounds to 0.00 stays listed after them; no saving last.
  const group = (f) => (f.estimatedSavingUsd === null ? 2 : Math.round(f.estimatedSavingUsd * 100) === 0 ? 1 : 0);
  triggered.sort((a, b) => group(a) - group(b) || (b.estimatedSavingUsd ?? 0) - (a.estimatedSavingUsd ?? 0) || (a.id < b.id ? -1 : 1));
  const findings = triggered.map((f, i) => ({ rank: i + 1, ...f }));
  return { findings, findingsNotTriggered: notTriggered, findingsNote: 'Savings overlap. Do not add them up.' };
}

// What each rule's evaluator reads: the threshold keys with their types, and the texts it must carry.
const NUM = 'a number';
const LIST = 'a list of strings';
const BASE_TEXT = ['fix', 'copyInstruction'];
const RULE_SHAPE = {
  'R01-top-tier-main': { threshold: { topShare: NUM }, text: [...BASE_TEXT, 'priceCaveat', 'unpricedCaveat'] },
  'R02-context-excess': { threshold: { costShare: NUM }, text: BASE_TEXT },
  'R03-start-context': { threshold: { medianStartTokens: NUM, controllableComponents: LIST }, text: BASE_TEXT },
  'R04-unused-skills': { threshold: { unusedListingTokens: NUM }, text: [...BASE_TEXT, 'shortWindowCaveat'] },
  'R05-unused-connectors': { threshold: {}, text: [...BASE_TEXT, 'shortWindowCaveat'] },
  'R06-instruction-files': { threshold: { instructionTokens: NUM }, text: BASE_TEXT },
  'R07-hook-output': { threshold: { costShare: NUM }, text: BASE_TEXT },
  'R08-bash-output': { threshold: { costShare: NUM, savingShare: NUM }, text: BASE_TEXT },
  'R09-big-results': { threshold: { bigResultCount: NUM, savingShare: NUM }, text: BASE_TEXT },
  'R10-repeated-reads': { threshold: { costShare: NUM }, text: BASE_TEXT },
  'R11-skill-in-main': { threshold: { costShare: NUM, savingShare: NUM }, text: [...BASE_TEXT, 'caveat'] },
  'R12-subagent-model': { threshold: { costShare: NUM }, text: [...BASE_TEXT, 'priceCaveat', 'unpricedCaveat'] },
  'R13-gate-rounds': { threshold: { runsPerGate: NUM, gateShare: NUM }, text: BASE_TEXT },
  'R14-scheduled-prompt': {
    threshold: { costShare: NUM, costUsd: NUM },
    text: ['fixWhenLong', 'fixWhenShort', 'copyInstructionWhenLong', 'copyInstructionWhenShort'],
  },
  'R15-cold-rewrites': { threshold: { costShare: NUM }, text: BASE_TEXT },
  'R16-long-sessions': { threshold: { minMainCalls: NUM, minPeakTokens: NUM }, text: BASE_TEXT },
  'R17-stage-cost': { threshold: { stageShare: NUM }, text: BASE_TEXT },
  'R18-warm-cache-breaks': { threshold: { costShare: NUM }, text: [...BASE_TEXT, 'caveat'] },
};

// The placeholders the script can fill. Any other {name} in a rule text is an error at load.
const PLACEHOLDERS = ['limitTokens', 'coldGapMinutes', 'shortWindowDays', 'windowDays', 'windowDaysText', 'savingUsd', 'topNames'];

// The first problem with one rule of rules.json, as { key, what }, or null when the rule is well formed.
export function ruleProblem(rule) {
  if (rule === null || typeof rule !== 'object' || Array.isArray(rule)) return { key: 'id', what: 'must be a rule object' };
  if (typeof rule.id !== 'string') return { key: 'id', what: 'must be a text' };
  if (!Object.hasOwn(RULE_SHAPE, rule.id)) return { key: 'id', what: 'is an unknown rule id' };
  const shape = RULE_SHAPE[rule.id];
  if (typeof rule.title !== 'string') return { key: 'title', what: 'must be a text' };
  for (const key of ['enabled', 'huge', 'safeToApply']) {
    if (typeof rule[key] !== 'boolean') return { key, what: 'must be true or false' };
  }
  if (rule.savingKind !== 'measured' && rule.savingKind !== 'upper bound') {
    return { key: 'savingKind', what: 'must be "measured" or "upper bound"' };
  }
  if (rule.huge && (typeof rule.hugeReason !== 'string' || rule.hugeReason.trim() === '')) {
    return { key: 'hugeReason', what: 'must be a text when huge is true' };
  }
  if (rule.needsOwnerOk !== undefined && typeof rule.needsOwnerOk !== 'boolean') {
    return { key: 'needsOwnerOk', what: 'must be true or false' };
  }
  if (rule.threshold === null || typeof rule.threshold !== 'object' || Array.isArray(rule.threshold)) {
    return { key: 'threshold', what: 'must be an object' };
  }
  for (const [key, what] of Object.entries(shape.threshold)) {
    const v = rule.threshold[key];
    const ok = what === NUM ? typeof v === 'number' && Number.isFinite(v) : Array.isArray(v) && v.every((x) => typeof x === 'string');
    if (!ok) return { key: `threshold.${key}`, what: `is missing or not ${what}` };
  }
  for (const key of shape.text) {
    if (typeof rule[key] !== 'string') return { key, what: 'is missing or not a text' };
  }
  for (const [key, value] of Object.entries(rule)) {
    if (typeof value !== 'string') continue;
    for (const [, name] of value.matchAll(/\{(\w+)\}/g)) {
      if (!PLACEHOLDERS.includes(name)) return { key, what: `has an unknown placeholder {${name}}` };
    }
  }
  return null;
}
