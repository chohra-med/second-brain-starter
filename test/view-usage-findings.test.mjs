// Findings: for every rule, one case just below its threshold (quiet), one just above (triggered), and one
// saving computed by hand. The metrics objects are built in code so that each rule is driven on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeFindings, fill } from '../template/shared-skills/view-usage/lib/findings.mjs';
import { isIgnoredServer, isGateType } from '../template/shared-skills/view-usage/lib/metrics.mjs';
import { prefixFor } from '../template/shared-skills/view-usage/lib/report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', 'template', 'shared-skills', 'view-usage');
const rules = JSON.parse(fs.readFileSync(path.join(SKILL, 'rules.json'), 'utf8'));
const prices = JSON.parse(fs.readFileSync(path.join(SKILL, 'prices.json'), 'utf8')).models;
const ctx = { prices, tiers: rules.tiers, cfg: rules.metrics };
const TOK = { input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, total: 0 };

// The spec table's huge column, written out by hand (not read from rules.json).
const SPEC_HUGE = {
  'R01-top-tier-main': true, 'R02-context-excess': true, 'R03-start-context': false, 'R04-unused-skills': true,
  'R05-unused-connectors': true, 'R06-instruction-files': true, 'R07-hook-output': true, 'R08-bash-output': false,
  'R09-big-results': false, 'R10-repeated-reads': false, 'R11-skill-in-main': false, 'R12-subagent-model': true,
  'R13-gate-rounds': false, 'R14-scheduled-prompt': false, 'R15-cold-rewrites': false, 'R16-long-sessions': false,
  'R17-stage-cost': false, 'R18-warm-cache-breaks': false,
};
// The spec's "no, safe" rows.
const SPEC_SAFE = new Set(['R08-bash-output', 'R09-big-results', 'R10-repeated-reads', 'R15-cold-rewrites', 'R18-warm-cache-breaks']);

function baseline() {
  return {
    meta: { windowDays: 10, daysWithCalls: 3 },
    totals: { costUsd: 1, calls: 0 },
    byModelRole: { main: [], sub: [] },
    contextBands: { excessAboveLimit: { limitTokens: 150000, tokens: 0, costUsd: 0 } },
    mainCalls: { count: 0, cacheReadPriceAvg: 1e-6 },
    startContext: { median: 0, mainCalls: 0, components: [] },
    listings: { skills: [], mcpServers: [] },
    hooks: { tokensEst: 0, carryTokens: 0, carryCostUsd: 0 },
    tools: [],
    bigResults: { count: 0, threshold: 10000, carryCostUsd: 0, bashAtLeast: { threshold: 2000, carryCostUsd: 0 } },
    repeatedReads: { carryCostUsd: 0, rereadTokensEst: 0, repeatedFiles: 0 },
    skills: [],
    gates: { rows: [] },
    scheduled: [],
    idle: {
      gt60m: { calls: 0, cacheWriteTokens: 0, rewriteCostUsd: 0, writePricePerTokenSum: 0 },
      gt5m: { calls: 0, cacheWriteTokens: 0, rewriteCostUsd: 0 },
      warmBreaks: { calls: 0, cacheWriteTokens: 0, rewriteCostUsd: 0, readCostUsd: 0 },
    },
    stages: {
      totalCostUsd: 1,
      rows: [
        { stage: 'plan', runs: 0, calls: 0, costUsd: 0, share: 0 },
        { stage: 'implement', runs: 0, calls: 0, costUsd: 0, share: 0 },
        { stage: 'review', runs: 0, calls: 0, costUsd: 0, share: 0 },
        { stage: 'other', runs: 0, calls: 0, costUsd: 0, share: 0 },
        { stage: 'main', runs: 1, calls: 1, costUsd: 1, share: 1 },
      ],
    },
    sessions: [],
  };
}

const row = (model, costUsd, tokens = TOK) => ({ model, costUsd, tokens, calls: 1 });
const triggeredIds = (m) => computeFindings(m, rules, ctx).findings.map((f) => f.id);
const find = (m, id) => computeFindings(m, rules, ctx).findings.find((f) => f.id === id);

// For each rule: set(m, x) drives its quantity to x. low and high sit just below and just above the threshold
// (for a rule with ">=" the high value is the threshold itself). hand gives [x, the saving by hand].
const CASES = {
  'R01-top-tier-main': {
    set: (m, x) => { m.byModelRole.main = [row('claude-opus-5-5', x, { ...TOK, input: 100000 }), row('claude-sonnet-5-5', 1 - x)]; },
    low: 0.49, high: 0.51, hand: [0.9, 0.7],
  },
  'R02-context-excess': {
    set: (m, x) => { m.contextBands.excessAboveLimit = { limitTokens: 150000, tokens: 1, costUsd: x }; },
    low: 0.09, high: 0.11, hand: [0.2, 0.2],
  },
  'R03-start-context': {
    set: (m, x) => {
      m.startContext.median = x;
      m.startContext.mainCalls = 100;
      m.startContext.components = [{ name: 'skillListing', medianWhenPresent: 1000 }, { name: 'agentListing', medianWhenPresent: 500 }];
    },
    low: 40000, high: 40001, hand: [40001, 0.15],
  },
  'R04-unused-skills': {
    set: (m, x) => { m.listings.skills = [{ name: 'old', uses: 0, attributedCalls: 0, listingTokensEst: x, listingCarryCostUsd: 0.02 }]; },
    low: 3000, high: 3001, hand: [3001, 0.02],
  },
  'R05-unused-connectors': {
    set: (m, x) => { m.listings.mcpServers = x ? [{ server: 'srv', calls: 0, toolNames: 2, instructionsTokensEst: 0, listingCarryCostUsd: 0.03, stub: false }] : []; },
    low: 0, high: 1, hand: [1, 0.03],
  },
  'R06-instruction-files': {
    set: (m, x) => { m.startContext.components = [{ name: 'claudeMd', medianWhenPresent: x }]; m.startContext.mainCalls = 1000; },
    low: 8000, high: 8001, hand: [8001, 0.001],
  },
  'R07-hook-output': {
    set: (m, x) => { m.hooks.carryCostUsd = x; },
    low: 0.009, high: 0.011, hand: [0.02, 0.01],
  },
  'R08-bash-output': {
    set: (m, x) => { m.tools = [{ tool: 'Bash', carryCostUsd: x }]; m.bigResults.bashAtLeast.carryCostUsd = 0.2; },
    low: 0.09, high: 0.11, hand: [0.11, 0.1],
  },
  'R09-big-results': {
    set: (m, x) => { m.bigResults.count = x; m.bigResults.carryCostUsd = 0.1; },
    low: 19, high: 20, hand: [20, 0.07],
  },
  'R10-repeated-reads': {
    set: (m, x) => { m.repeatedReads.carryCostUsd = x; },
    low: 0.009, high: 0.011, hand: [0.03, 0.03],
  },
  'R11-skill-in-main': {
    set: (m, x) => { m.skills = [{ name: 'big', attributedCostFirst15Usd: x, attributedCostUsd: 0.5, bodyCarryCostUsd: 0.001, bodyTokensEst: null }]; },
    low: 0.029, high: 0.031, hand: [0.04, 0.024],
  },
  'R12-subagent-model': {
    set: (m, x) => { m.byModelRole.sub = [row('claude-opus-5-5', x, { ...TOK, input: 1000 })]; },
    low: 0.049, high: 0.051, hand: [0.1, 0.098],
  },
  'R13-gate-rounds': {
    set: (m, x) => { m.gates.rows = [{ session: 'abcd1234', rounds: x, gateShare: 0.1, gateCostUsd: 0.1, extraRunsCostUsd: 0.05 }]; },
    low: 3, high: 4, hand: [4, 0.05],
  },
  'R14-scheduled-prompt': {
    set: (m, x) => { m.scheduled = [{ taskId: 'job', costUsd: x, excessAboveFloorCostUsd: 0.01, floorTokensUsed: 40000, coldWriteCostUsd: 0.005, fires: 1, avgContextAtFire: 1000 }]; },
    low: 0.02, high: 0.021, hand: [0.021, 0.015],
  },
  'R15-cold-rewrites': {
    set: (m, x) => {
      m.idle.gt60m = { calls: 2, cacheWriteTokens: 1000, rewriteCostUsd: x, writePricePerTokenSum: 1e-6 };
      m.startContext.median = 10000;
    },
    low: 0.019, high: 0.021, hand: [0.05, 0.04],
  },
  'R16-long-sessions': {
    set: (m, x) => { m.sessions = [{ shortId: 'abcd1234', mainCalls: x, peakContext: 300000, excessAboveLimitTokens: 10 }]; },
    low: 299, high: 300, hand: [300, null],
  },
  'R17-stage-cost': {
    set: (m, x) => {
      m.stages = {
        totalCostUsd: 1,
        rows: [
          { stage: 'plan', runs: 1, calls: 1, costUsd: x, share: x },
          { stage: 'implement', runs: 0, calls: 0, costUsd: 0, share: 0 },
          { stage: 'review', runs: 0, calls: 0, costUsd: 0, share: 0 },
          { stage: 'other', runs: 0, calls: 0, costUsd: 0, share: 0 },
          { stage: 'main', runs: 1, calls: 1, costUsd: 1 - x, share: 1 - x },
        ],
      };
    },
    low: 0.049, high: 0.051, hand: [0.2, null],
  },
  'R18-warm-cache-breaks': {
    set: (m, x) => { m.idle.warmBreaks = { calls: 1, cacheWriteTokens: 1000, rewriteCostUsd: x, readCostUsd: 0.005 }; },
    low: 0.009, high: 0.011, hand: [0.02, 0.015],
  },
};

for (const rule of rules.rules) {
  const c = CASES[rule.id];

  test(`${rule.id}: quiet just below the threshold`, () => {
    const m = baseline();
    c.set(m, c.low);
    assert.ok(!triggeredIds(m).includes(rule.id), `${rule.id} fired at ${c.low}`);
  });

  test(`${rule.id}: triggered just above the threshold`, () => {
    const m = baseline();
    c.set(m, c.high);
    assert.ok(triggeredIds(m).includes(rule.id), `${rule.id} did not fire at ${c.high}`);
  });

  test(`${rule.id}: saving equals the hand computation`, () => {
    const m = baseline();
    c.set(m, c.hand[0]);
    const f = find(m, rule.id);
    assert.ok(f, `${rule.id} not triggered at the hand value`);
    if (c.hand[1] === null) assert.equal(f.estimatedSavingUsd, null);
    else assert.ok(Math.abs(f.estimatedSavingUsd - c.hand[1]) < 1e-9, `${f.estimatedSavingUsd} is not ${c.hand[1]}`);
  });
}

// Rules that need the owner's OK before anything is applied: they change a model, a skill, or a start-context part.
const SPEC_OWNER = new Set(['R03-start-context', 'R11-skill-in-main', 'R14-scheduled-prompt']);

test('the huge flag of every rule equals the spec table, and so do the safe and owner flags', () => {
  for (const rule of rules.rules) {
    assert.equal(rule.huge, SPEC_HUGE[rule.id], `${rule.id} huge`);
    assert.equal(rule.safeToApply, SPEC_SAFE.has(rule.id), `${rule.id} safeToApply`);
    assert.equal(rule.needsOwnerOk === true, SPEC_OWNER.has(rule.id), `${rule.id} needsOwnerOk`);
    assert.equal(rule.huge ? typeof rule.hugeReason : rule.hugeReason, rule.huge ? 'string' : null, rule.id);
  }
});

// A fix and its copy instruction must come from the same variant. R14 is the only rule with variants.
test('for every rule with variant fix texts, the chosen fix and the chosen copy instruction come from one variant', () => {
  const variantRules = rules.rules.filter((r) => r.fixWhenLong !== undefined);
  assert.deepEqual(variantRules.map((r) => r.id), ['R14-scheduled-prompt']);
  const r14 = variantRules[0];
  for (const [avgContext, variant] of [[90000, 'WhenLong'], [50000, 'WhenShort']]) {
    const m = baseline();
    CASES['R14-scheduled-prompt'].set(m, 0.5);
    m.scheduled[0].avgContextAtFire = avgContext;
    const f = find(m, 'R14-scheduled-prompt');
    assert.equal(f.fix, r14[`fix${variant}`]);
    assert.equal(f.copyInstruction, r14[`copyInstruction${variant}`]);
  }
});

test('the rules that change a model, a skill or a start part say so in their copy: no rule copy tells the agent to skip a gate', () => {
  for (const rule of rules.rules) {
    const text = `${rule.copyInstruction ?? ''} ${rule.copyInstructionWhenLong ?? ''} ${rule.copyInstructionWhenShort ?? ''}`;
    assert.doesNotMatch(text, /\b(skip|override) (the|a|any) gate/i, rule.id);
  }
});

test('R01 low saving uses the alternative mid-tier cache-read price', () => {
  const m = baseline();
  m.byModelRole.main = [row('claude-opus-5-5', 0.9, { ...TOK, input: 100000, cacheRead: 1000000 }), row('claude-sonnet-5-5', 0.1)];
  const f = find(m, 'R01-top-tier-main');
  // Repriced at the Sonnet row: 100000 input at 2.00 is 0.2, and 1000000 cache-read at 0.10 is 0.1, so 0.9 - 0.3 = 0.6.
  // With the alternative mid-tier cache-read price (0.20) the cache read costs 0.2, so the low figure is 0.9 - 0.4 = 0.5.
  assert.ok(Math.abs(f.estimatedSavingUsd - 0.6) < 1e-9, String(f.estimatedSavingUsd));
  assert.ok(Math.abs(f.savingLowUsd - 0.5) < 1e-9, String(f.savingLowUsd));
  assert.match(f.priceCaveat, /2026-11-03/);
});

test('R04 leaves unreadable names out of the list, counts them, and warns on a short window', () => {
  const m = baseline();
  m.meta.windowDays = 3;
  m.listings.skills = [
    { name: '(unreadable name)', uses: 0, attributedCalls: 0, listingTokensEst: 5000, listingCarryCostUsd: 0.01 },
    { name: 'old', uses: 0, attributedCalls: 0, listingTokensEst: 4000, listingCarryCostUsd: 0.02 },
  ];
  const f = find(m, 'R04-unused-skills');
  assert.equal(f.evidence.topNames, 'old');
  assert.equal(f.evidence.unreadableNames, 1);
  assert.deepEqual(f.evidence.topSizesTokensEst, [4000]);
  assert.match(f.evidence.shortWindowCaveat, /shorter than 7 days/);
});

test('R05 leaves out a stub server (only authentication tools) and sorts by carry cost', () => {
  const m = baseline();
  m.listings.mcpServers = [
    { server: 'stub', calls: 0, toolNames: 2, instructionsTokensEst: 0, listingCarryCostUsd: 0.5, stub: true },
    { server: 'small', calls: 0, toolNames: 1, instructionsTokensEst: 0, listingCarryCostUsd: 0.01, stub: false },
    { server: 'big', calls: 0, toolNames: 5, instructionsTokensEst: 0, listingCarryCostUsd: 0.04, stub: false },
  ];
  const f = find(m, 'R05-unused-connectors');
  assert.equal(f.evidence.topNames, 'big, small');
  assert.equal(f.evidence.stubsExcluded, 1);
  assert.ok(Math.abs(f.estimatedSavingUsd - 0.05) < 1e-9);
  const onlyStub = baseline();
  onlyStub.listings.mcpServers = [{ server: 'stub', calls: 0, toolNames: 2, instructionsTokensEst: 0, listingCarryCostUsd: 0.5, stub: true }];
  assert.equal(find(onlyStub, 'R05-unused-connectors'), undefined);
});

test('a placeholder that rules.json does not supply is an error, not printed', () => {
  const bad = JSON.parse(JSON.stringify(rules));
  bad.rules.find((r) => r.id === 'R02-context-excess').fix = 'Compact before {noSuchValue} tokens.';
  const m = baseline();
  m.contextBands.excessAboveLimit = { limitTokens: 150000, tokens: 1, costUsd: 0.5 };
  assert.throws(() => computeFindings(m, bad, ctx), /unknown placeholder \{noSuchValue\}/);
  assert.throws(() => fill('x {nope}', { a: 1 }), /unknown placeholder/);
});

test('the gate matcher is a plain suffix test on the configured list', () => {
  const suffixes = rules.metrics.gateTypeSuffixes;
  assert.ok(isGateType('sdd-reviewer', suffixes));
  assert.ok(isGateType('code-tester', suffixes));
  assert.ok(!isGateType('reviewer-helper', suffixes));
  assert.ok(!isGateType('explorer', suffixes));
});

test('every placeholder used in rules.json is one the script supplies', () => {
  const known = new Set(['limitTokens', 'windowDays', 'windowDaysText', 'savingUsd', 'topNames', 'coldGapMinutes', 'shortWindowDays']);
  const found = new Set(JSON.stringify(rules.rules).match(/\{(\w+)\}/g)?.map((x) => x.slice(1, -1)) ?? []);
  for (const name of found) assert.ok(known.has(name) || name === 'threshold', `unknown placeholder {${name}}`);
});

test('savingKind is one of the two allowed values, and every triggered finding carries it', () => {
  for (const rule of rules.rules) assert.ok(['measured', 'upper bound'].includes(rule.savingKind), rule.id);
  const m = baseline();
  for (const id of Object.keys(CASES)) CASES[id].set(m, CASES[id].hand[0]);
  for (const f of computeFindings(m, rules, ctx).findings) assert.ok(['measured', 'upper bound'].includes(f.savingKind), f.id);
});

test('R14 fix text is chosen by the script from the average context at a fire', () => {
  const long = baseline();
  CASES['R14-scheduled-prompt'].set(long, 0.5);
  long.scheduled[0].avgContextAtFire = 90000;
  assert.match(find(long, 'R14-scheduled-prompt').fix, /fresh session/);
  const short = baseline();
  CASES['R14-scheduled-prompt'].set(short, 0.5);
  short.scheduled[0].avgContextAtFire = 50000;
  assert.match(find(short, 'R14-scheduled-prompt').fix, /Shorten the prompt/);
});

test('findings are ranked by estimated saving, highest first, with null last', () => {
  const m = baseline();
  CASES['R15-cold-rewrites'].set(m, 0.05);
  CASES['R10-repeated-reads'].set(m, 0.03);
  CASES['R07-hook-output'].set(m, 0.02);
  CASES['R16-long-sessions'].set(m, 300);
  const found = computeFindings(m, rules, ctx).findings;
  assert.deepEqual(found.map((f) => f.id), ['R15-cold-rewrites', 'R10-repeated-reads', 'R07-hook-output', 'R16-long-sessions']);
  assert.deepEqual(found.map((f) => f.rank), [1, 2, 3, 4]);
  assert.equal(found[3].estimatedSavingUsd, null);
});

test('the reader prefix: huge is a proposal not to apply, safe is safe to apply, the rest is a proposal', () => {
  assert.equal(prefixFor({ huge: true, safeToApply: true }), 'Proposal, do not apply:');
  assert.equal(prefixFor({ huge: false, safeToApply: true }), 'Safe to apply in this session:');
  assert.equal(prefixFor({ huge: false, safeToApply: false }), 'Proposal:');
});

test('the zeroed baseline triggers no rule', () => {
  assert.deepEqual(triggeredIds(baseline()), []);
});

test('R05 leaves out internal and built-in servers, and names the internal ones it leaves out', () => {
  const list = rules.metrics.ignoreServers;
  for (const name of ['ccd_thing', 'scheduled-tasks', 'terminal', 'plugin-authoring', 'mcp-registry', 'easel', '0f1e2d3c-4b5a-4968-8777-6655443322ab']) {
    assert.ok(isIgnoredServer(name, list), `${name} should be internal`);
  }
  assert.ok(!isIgnoredServer('claude_ai_Gmail', list));
  // The list matchers are exact for names and prefix-based for ccd_; a UUID-shaped name is only internal with uuidNames.
  assert.ok(!isIgnoredServer('easel-two', list));
  assert.ok(!isIgnoredServer('0f1e2d3c-4b5a-4968-8777-6655443322ab', { ...list, uuidNames: false }));
  assert.ok(isIgnoredServer('mcp-registry', list));
  assert.ok(!isIgnoredServer('xccd_thing', list));
  const m = baseline();
  m.listings.mcpServers = [{ server: 'easel', calls: 0, toolNames: 1, instructionsTokensEst: 0, listingCarryCostUsd: 0.5, stub: false, internal: true }];
  assert.equal(find(m, 'R05-unused-connectors'), undefined);
  m.listings.mcpServers.push({ server: 'real', calls: 0, toolNames: 1, instructionsTokensEst: 0, listingCarryCostUsd: 0.02, stub: false, internal: false });
  const f = find(m, 'R05-unused-connectors');
  assert.equal(f.evidence.topNames, 'real');
  assert.equal(f.evidence.internalExcluded, 1);
  assert.ok(Math.abs(f.estimatedSavingUsd - 0.02) < 1e-9);
});

test('R01 with every top-tier row unpriced does not trigger, and says so', () => {
  const m = baseline();
  m.byModelRole.main = [row('claude-opus-5-5', null, { ...TOK, input: 100000 }), row('claude-sonnet-5-5', 0.1)];
  assert.equal(find(m, 'R01-top-tier-main'), undefined);
  const quiet = computeFindings(m, rules, ctx).findingsNotTriggered.find((f) => f.id === 'R01-top-tier-main');
  assert.equal(quiet.evidence.unpricedTopTier, true);
});

test('R01 skips an unpriced top-tier row instead of counting it as 0', () => {
  const m = baseline();
  m.byModelRole.main = [row('claude-opus-5-5', 0.9, { ...TOK, input: 100000 }), row('claude-fable-5-1', null, { ...TOK, input: 999 }), row('claude-sonnet-5-5', 0.1)];
  const f = find(m, 'R01-top-tier-main');
  assert.ok(Math.abs(f.estimatedSavingUsd - 0.7) < 1e-9, String(f.estimatedSavingUsd));
  assert.equal(f.evidence.unpricedTopTier, false);
});

test('R01 with some top-tier rows unpriced: the saving covers the priced rows only, and the count and caveat are given', () => {
  const m = baseline();
  m.byModelRole.main = [row('claude-opus-5-5', 0.9, { ...TOK, input: 100000 }), row('claude-fable-5-1', null, { ...TOK, input: 999 }), row('claude-sonnet-5-5', 0.1)];
  const f = find(m, 'R01-top-tier-main');
  assert.equal(f.evidence.unpricedTopTierCalls, 1);
  assert.match(f.evidence.unpricedCaveat, /no price on the list/);
  assert.ok(Math.abs(f.estimatedSavingUsd - 0.7) < 1e-9);
});

test('a saving that rounds to 0.00 ranks after every positive saving and before the null one', () => {
  const m = baseline();
  CASES['R15-cold-rewrites'].set(m, 0.05);
  CASES['R08-bash-output'].set(m, 0.2);
  m.bigResults.bashAtLeast.carryCostUsd = 0.001; // saving 0.0005: rounds to 0.00
  CASES['R16-long-sessions'].set(m, 300);
  const found = computeFindings(m, rules, ctx).findings;
  assert.deepEqual(found.map((f) => f.id), ['R15-cold-rewrites', 'R08-bash-output', 'R16-long-sessions']);
});

test('a placeholder in a caveat is filled before it is stored, on the triggered and the untriggered finding alike', () => {
  const bad = JSON.parse(JSON.stringify(rules));
  bad.rules.find((x) => x.id === 'R01-top-tier-main').priceCaveat = 'Priced at {savingUsd} USD on the list.';
  bad.rules.find((x) => x.id === 'R04-unused-skills').shortWindowCaveat = 'Short window of {shortWindowDays} days.';
  const m = baseline();
  CASES['R01-top-tier-main'].set(m, 0.9);
  const f = computeFindings(m, bad, ctx).findings.find((x) => x.id === 'R01-top-tier-main');
  assert.ok(!f.evidence.priceCaveat.includes('{'), f.evidence.priceCaveat);
  assert.match(f.evidence.priceCaveat, /Priced at 0\.7 USD/);
  const short = baseline();
  short.meta.windowDays = 3;
  const quiet = computeFindings(short, bad, ctx).findingsNotTriggered.find((x) => x.id === 'R04-unused-skills');
  assert.match(quiet.evidence.shortWindowCaveat, /Short window of 7 days\./);
});
