// Text summary (stdout, summary.txt) and review.md, both built from the usage object only.
import { count } from './words.mjs';
const ESTIMATE_LINE = 'Estimates at list prices, not a bill.';
const REVIEW_TOP = 25;
const SUMMARY_FINDINGS = 10;

// A count with its noun in the right form: one day, two days.
const num = (n) => (n === null || n === undefined ? 'n/a' : Number(n).toLocaleString('en-US'));
const usd = (v) => {
  if (v === null || v === undefined) return 'no price';
  if (v === 0) return '$0.00';
  if (v > 0 && v < 0.005) return 'under $0.01';
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// The line for transcript files that exist under a session folder but are not read.
const unreadLine = (u) => (u.meta.transcriptFilesNotRead > 0
  ? `${count(u.meta.transcriptFilesNotRead, 'transcript file')} under session folders ${u.meta.transcriptFilesNotRead === 1 ? 'was' : 'were'} not read (unknown layout)`
  : null);
// A low figure that is shown: a number of half a cent or more.
const lowShown = (f) => typeof f.savingLowUsd === 'number' && f.savingLowUsd >= 0.005;
// pct(part, whole) is the share of a whole: pct(25, 100) is "25.0%".
const pct = (part, whole) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '0.0%');
const cell = (v) => String(v ?? 'n/a').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const table = (headers, rows) => [
  `| ${headers.join(' | ')} |`,
  `|${headers.map(() => ' --- ').join('|')}|`,
  ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
].join('\n');

// The line before a fix: what the reader may do with it.
export function prefixFor(f) {
  if (f.huge) return 'Proposal, do not apply:';
  if (f.safeToApply) return 'Safe to apply in this session:';
  return 'Proposal:';
}

function filterText(f) {
  const parts = [];
  if (f.since) parts.push(`since ${f.since}`);
  if (f.until) parts.push(`until ${f.until}`);
  if (f.since || f.until) parts.push(`by ${f.sinceBy}`);
  if (f.project) parts.push(`project contains ${f.project}`);
  if (f.sessionIds.length) parts.push(`session starts ${f.sessionIds.join(', ')}`);
  return parts.length ? parts.join(', ') : 'no filters';
}

function dateRange(u) {
  const { firstCall, lastCall } = u.meta;
  return firstCall ? `${firstCall.slice(0, 10)} to ${lastCall.slice(0, 10)} (UTC)` : 'no dated calls';
}

function totalsLines(u) {
  const t = u.totals;
  return [
    'Totals',
    `  Sessions: ${num(t.sessions)}`,
    `  Calls: ${num(t.calls)} on ${count(u.meta.daysWithCalls, 'day')} (${count(u.meta.windowDays, 'day')} from first to last call)`,
    `  Tokens: input ${num(t.tokens.input)}, output ${num(t.tokens.output)}, cache read ${num(t.tokens.cacheRead)}, cache write 5 min ${num(t.tokens.cacheWrite5m)}, cache write 1 hour ${num(t.tokens.cacheWrite1h)}, all ${num(t.tokens.total)}`,
    `  Estimated cost: ${usd(t.costUsd)} (calls with no price: ${num(t.unpricedCalls)})`,
    `  Sub-agent share of tokens: ${pct(t.subagentTokenShare, 1)}`,
  ];
}

// The caveats a finding carries, in the order the review prints them.
const caveatsOf = (f) => [f.caveat, f.priceCaveat, f.evidence.unpricedCaveat, f.evidence.shortWindowCaveat].filter(Boolean);

// R01 and R12 are not judged when no top-tier row has a price; one line says so.
function notEvaluated(u) {
  const ids = u.findingsNotTriggered.filter((f) => f.evidence.unpricedTopTier === true).map((f) => f.id.slice(0, 3));
  return ids.length ? `${ids.join(' and ')} not evaluated: no price for the top-tier model(s).` : null;
}

function findingLine(f) {
  const huge = f.huge ? ` [HUGE: ${f.hugeReason ?? 'changes a setting'}]` : '';
  // A saving under a cent reads as such and carries no low figure.
  const tiny = f.estimatedSavingUsd !== null && f.estimatedSavingUsd > 0 && f.estimatedSavingUsd < 0.005;
  const saving = f.estimatedSavingUsd === null ? 'saving not estimated' : tiny ? 'saving under $0.01' : `saves about ${usd(f.estimatedSavingUsd)}`;
  const low = tiny || !lowShown(f) ? '' : ` (low ${usd(f.savingLowUsd)})`;
  // A saving that is not estimated has no kind to print.
  const kind = f.estimatedSavingUsd === null ? '' : ` [${f.savingKind}]`;
  const see = caveatsOf(f).length ? ' [see caveats in review.md]' : '';
  return `  ${f.rank}. ${f.id}  ${saving}${low}${kind}${huge}  ${prefixFor(f)} ${f.fix}${see}`;
}

// The stdout summary: at most about 70 lines.
export function summaryText(u, o) {
  const lines = [];
  lines.push(`View usage: folder ${u.meta.projectsDir}, ${num(u.meta.filesRead)} files read, dates ${dateRange(u)}, filters: ${filterText(o.filters)}, skipped links: ${num(u.meta.linksSkipped)}.`);
  lines.push('');
  lines.push(...totalsLines(u));
  const unread = unreadLine(u);
  if (unread) lines.push(unread);
  lines.push('');
  lines.push('Top findings (estimates; they overlap, do not add them up)');
  const limit = o.top ?? SUMMARY_FINDINGS;
  const shown = limit === 0 ? u.findings : u.findings.slice(0, limit);
  if (u.findings.length === 0) lines.push('  none triggered');
  else lines.push(...shown.map(findingLine));
  if (u.findings.length > shown.length) lines.push(`  ${u.findings.length - shown.length} more in review.md`);
  const skipped = notEvaluated(u);
  if (skipped) lines.push(skipped);
  if (o.outDir) {
    lines.push('');
    lines.push(`Next: read ${o.outDir}/review.md`);
  }
  if (u.badInput.length) {
    lines.push('');
    const shown = Math.min(20, u.badInput.length);
    lines.push(`Bad input: ${count(u.badInput.length, 'line')}, first ${shown} shown`);
    for (const b of u.badInput.slice(0, 20)) lines.push(`  ${b.path}:${b.line} ${b.reason}`);
  }
  lines.push('');
  lines.push(ESTIMATE_LINE);
  return `${lines.join('\n')}\n`;
}

const sentence = (label, part, whole, of) => `${label} is ${pct(part, whole)} of ${of}.`;
const topBy = (rows, key) => [...rows].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1))[0];
const maxOf = (xs) => xs.reduce((m, x) => (x > m ? x : m), 0);

// Each section: a computed opening sentence, then a table of the top rows.
function sections(u, n) {
  const total = u.totals.costUsd ?? 0;
  const top = (rows) => rows.slice(0, n);
  const cost = (r) => r.costUsd ?? 0;
  const topModel = topBy(u.byModel, 'calls');
  const topSession = u.sessions[0];
  const topTool = topBy(u.tools, 'carryCostUsd');
  const topSkill = topBy(u.skills, 'attributedCostFirst15Usd');
  const sc = u.startContext;
  const mu = u.meta.metricsUsed;
  return [
    { key: 'meta', title: 'Run', sentence: `${count(u.meta.filesRead, 'file')} read and ${count(u.meta.linksSkipped, 'link')} skipped.`,
      table: table(['Item', 'Value'], [['Projects folder', u.meta.projectsDir], ['Dates', dateRange(u)], ['Window days', u.meta.windowDays], ['Days with calls', u.meta.daysWithCalls], ['Prices as of', u.meta.pricesAsOf], ['Rules version', u.meta.rulesVersion]]) },
    { key: 'totals', title: 'Totals', sentence: `Sub-agent tokens are ${pct(u.totals.subagentTokenShare, 1)} of all tokens.`,
      table: table(['Item', 'Value'], [['Sessions', u.totals.sessions], ['Calls', u.totals.calls], ['Tokens', u.totals.tokens.total], ['Cost', usd(u.totals.costUsd)]]) },
    { key: 'byDay', title: 'By day (UTC)', sentence: `${count(u.byDay.length, 'day', 'days')} ${u.byDay.length === 1 ? 'has' : 'have'} calls; the busiest day has ${count(maxOf(u.byDay.map((d) => d.calls)), 'call')}.`,
      table: table(['Day', 'Calls', 'Tokens', 'Cost', 'Sessions active'], u.byDay.map((d) => [d.day, d.calls, d.tokens.total, usd(d.costUsd), d.sessionsActive])) },
    { key: 'byModel', title: 'By model', sentence: topModel ? sentence(topModel.model, topModel.tokens.total, u.totals.tokens.total, 'all tokens') : 'No model calls.',
      table: table(['Model', 'Calls', 'Tokens', 'Cost'], top(u.byModel).map((r) => [r.model, r.calls, r.tokens.total, usd(r.costUsd)])) },
    { key: 'byProject', title: 'By project', sentence: topBy(u.byProject, 'costUsd') ? sentence(topBy(u.byProject, 'costUsd').project, cost(topBy(u.byProject, 'costUsd')), total, 'estimated cost') : 'No projects.',
      table: table(['Project', 'Sessions', 'Calls', 'Tokens', 'Cost'], top(u.byProject).map((r) => [r.project, r.sessions, r.calls, r.tokens.total, usd(r.costUsd)])) },
    { key: 'sessions', title: 'Sessions', sentence: topSession ? sentence(`Session ${topSession.shortId}`, cost(topSession), total, 'estimated cost') : 'No sessions.',
      table: table(['Session', 'Label', 'Project', 'Calls', 'Tokens', 'Cost', 'Peak context', 'Start context', 'Outside window', 'Sub-agent cost share', 'Active h', 'Wall h'],
        top(u.sessions).map((r) => [r.shortId, r.label, r.project, r.calls, r.tokens.total, usd(r.costUsd), r.peakContext, r.startContext ?? 'not valid', r.callsOutsideWindow ? 'yes' : 'no', pct(r.subagentCostShare, 1), r.activeHours, r.wallHours])) },
    { key: 'contextBands', title: 'Context bands', sentence: sentence(`Context above ${num(u.contextBands.excessAboveLimit.limitTokens)} tokens`, u.contextBands.excessAboveLimit.costUsd ?? 0, total, 'estimated cost'),
      table: table(['Band', 'Calls', 'Tokens', 'Cost'], u.contextBands.bands.map((b) => [b.band, b.calls, b.tokens.total, usd(b.costUsd)])) },
    { key: 'tools', title: 'Tools', sentence: topTool ? sentence(`Tool ${topTool.tool} carry`, topTool.carryCostUsd ?? 0, total, 'estimated cost') : 'No tool calls.',
      table: table(['Tool', 'Calls', 'Results', 'Result tokens', 'Avg tokens', 'Max tokens', 'Carry cost', 'Growth share'],
        top(u.tools).map((r) => [r.tool, r.calls, r.results, r.resultTokensEst, r.avgResultTokensEst, r.maxResultTokensEst, usd(r.carryCostUsd), pct(r.growthShare, 1)])) },
    { key: 'carryBreakdown', title: 'Cache-read breakdown', sentence: sentence('Start context re-reads', u.carryBreakdown.startContext.costUsd ?? 0, u.carryBreakdown.cacheReadCostUsd ?? 0, 'cache-read cost'),
      table: table(['Part', 'Tokens', 'Cost', 'Share of cache-read cost', 'Basis'],
        ['startContext', 'toolResults', 'modelOutput', 'other'].map((k) => [k, num(u.carryBreakdown[k].tokens), usd(u.carryBreakdown[k].costUsd), pct(u.carryBreakdown[k].share, 1), u.carryBreakdown[k].basis])) },
    { key: 'bigResults', title: 'Big results', sentence: sentence(`Results of ${num(u.bigResults.threshold)} tokens or more`, u.bigResults.carryCostUsd ?? 0, total, 'estimated cost'),
      table: table(['Tool', 'Count', 'Tokens'], top(u.bigResults.byTool).map((r) => [r.tool, r.count, r.tokens])) },
    { key: 'repeatedReads', title: 'Repeated reads', sentence: sentence('Re-reads', u.repeatedReads.carryCostUsd ?? 0, total, 'estimated cost'),
      table: table(['Path', 'Reads', 'Sessions'], top(u.repeatedReads.top).map((r) => [r.path, r.reads, r.sessions])) },
    { key: 'startContext', title: 'Start context', sentence: `The median start context is ${count(sc.median, 'token')} over ${count(sc.sessions, 'session')}; the main-thread calls re-read it at a cost of ${usd(sc.mainCarryCostUsd)}; kind: ${sc.mainCarryKind}. ${sc.unattributedNote} ${sc.unattributedBasis}`,
      table: table(['Component', 'Recorded in sessions', 'Median tokens when present', 'Share of start'],
        sc.components.map((c) => [c.name, `${num(c.presentInSessions)} of ${num(sc.sessions)}`,
          sc.notMeasured.includes(c.name) ? 'not recorded' : num(c.medianWhenPresent), pct(c.shareOfStart, 1)])) },
    { key: 'listings', title: 'Listings', sentence: sentence('Listing carry of skills', u.listings.skills.reduce((t, s) => t + (s.listingCarryCostUsd ?? 0), 0), total, 'estimated cost'),
      table: table(['Skill', 'Source', 'Listing tokens', 'Uses', 'Listing carry'], top(u.listings.skills).map((s) => [s.name, s.source, s.listingTokensEst, s.uses, usd(s.listingCarryCostUsd)])) },
    { key: 'skills', title: 'Skills', sentence: topSkill ? `Skill ${topSkill.name}: the first ${mu.firstCallsPerSkillUse} calls after each use cost ${usd(topSkill.attributedCostFirst15Usd)}, which is ${pct(topSkill.attributedCostFirst15Usd ?? 0, total)} of the total cost.` : 'No skill calls.',
      table: table(['Skill', 'Uses', 'Body tokens', 'Attributed calls', 'Attributed cost', `First ${mu.firstCallsPerSkillUse} calls after each use`, 'Body carry'],
        top(u.skills).map((s) => [s.name, s.uses, s.bodyTokensEst ?? 'not recorded', s.attributedCalls, usd(s.attributedCostUsd), usd(s.attributedCostFirst15Usd), usd(s.bodyCarryCostUsd)])) },
    { key: 'connectors', title: 'Connectors', sentence: sentence('Connector carry', u.connectors.reduce((t, c) => t + (c.carryCostUsd ?? 0), 0), total, 'estimated cost'),
      table: table(['Server', 'Calls', 'Result tokens', 'Carry cost', 'Listing carry', 'Stub'], top(u.connectors).map((c) => [c.server, c.calls, c.resultTokensEst, usd(c.carryCostUsd), usd(c.listingCarryCostUsd), c.stub ? 'yes' : 'no'])) },
    { key: 'agents', title: 'Sub-agents', sentence: `Sub-agents are ${pct(u.agents.share.tokens, 1)} of tokens and ${pct(u.agents.share.cost, 1)} of cost.`,
      table: table(['Agent type', 'Model', 'Runs', 'Calls', 'Cost', 'Avg cost per run', 'Nested runs', 'Nested under'], top(u.agents.rows).map((a) => [a.agentType, a.model, a.runs, a.calls, usd(a.costUsd), usd(a.avgCostPerRun), a.nestedRuns, a.nestedUnder.join(', ') || '-'])) },
    { key: 'gates', title: 'Gates', sentence: sentence('Gate cost in the sessions with gates', u.gates.rows.reduce((t, g) => t + g.gateCostUsd, 0), total, 'estimated cost'),
      table: table(['Session', 'Rounds', 'Gate cost', 'Gate share'], top(u.gates.rows).map((g) => [g.session, g.rounds, usd(g.gateCostUsd), pct(g.gateShare, 1)])) },
    { key: 'turnKinds', title: 'Turn kinds', sentence: sentence('Human turns', u.turnKinds.find((k) => k.kind === 'human')?.costUsd ?? 0, total, 'estimated cost'),
      table: table(['Kind', 'Turns', 'Calls', 'Cost', 'Avg calls per turn'], u.turnKinds.map((k) => [k.kind, k.turns, k.calls, usd(k.costUsd), k.avgCallsPerTurn])) },
    { key: 'scheduled', title: 'Scheduled tasks', sentence: sentence('Scheduled fires', u.scheduled.reduce((t, s) => t + (s.costUsd ?? 0), 0), total, 'estimated cost'),
      table: table(['Session', 'Task', 'Cron', 'Fires', 'Cost', 'Avg context at fire', 'Cold-gap writes'], top(u.scheduled).map((s) => [s.session, s.taskId, s.cron, s.fires, usd(s.costUsd), s.avgContextAtFire, usd(s.coldWriteCostUsd)])) },
    { key: 'idle', title: 'Idle gaps', sentence: sentence(`Rewrites after gaps over ${mu.coldGapMinutes} min`, u.idle.gt60m.rewriteCostUsd ?? 0, total, 'estimated cost'),
      table: table(['Session', `Gaps over ${mu.warmGapMinutes} min`, `Gaps over ${mu.coldGapMinutes} min`, `Cache write tokens (${mu.coldGapMinutes} min)`, `Rewrite cost (${mu.coldGapMinutes} min)`],
        top(u.idle.bySession).map((r) => [r.session, r.longGaps5m, r.longGaps60m, r.cacheWriteTokens, usd(r.rewriteCostUsd)])) },
    { key: 'modelCompare', title: 'Model comparison', sentence: `${count(u.modelCompare.reprice.length, 'reprice row')}; they assume the same number of tokens.`,
      table: table(['From', 'To', 'Actual', 'Repriced', 'Difference'], top(u.modelCompare.reprice).map((r) => [r.fromModel, r.toModel, usd(r.actualUsd), usd(r.repricedUsd), usd(r.differenceUsd)])) },
    { key: 'hooks', title: 'Hooks', sentence: sentence('Hook output carry', u.hooks.carryCostUsd ?? 0, total, 'estimated cost'),
      table: table(['Item', 'Value'], [['Hook output tokens', u.hooks.tokensEst], ['Carry tokens', u.hooks.carryTokens], ['Carry cost', usd(u.hooks.carryCostUsd)]]) },
  ];
}

function findingsTable(u) {
  return table(['Rank', 'Id', 'Saving', 'Low', 'Kind', 'Confidence', 'Huge (yes/no)', 'Huge reason', 'Safe (yes/no)', 'Owner OK (yes/no)'],
    u.findings.map((f) => [f.rank, f.id, f.estimatedSavingUsd === null ? 'n/a' : usd(f.estimatedSavingUsd),
      lowShown(f) ? usd(f.savingLowUsd) : 'n/a', f.savingKind, f.confidence,
      f.huge ? 'yes' : 'no', f.huge ? (f.hugeReason ?? '') : '', f.safeToApply ? 'yes' : 'no', f.needsOwnerOk ? 'yes' : 'no']));
}

// One short block per finding: the basis, the caveats and the owner flag.
function findingBlocks(u) {
  return u.findings.flatMap((f) => {
    const lines = [`### ${f.rank}. ${f.id}`, '', `- Basis: ${f.savingBasis}`, `- Fix: ${prefixFor(f)} ${f.fix}`];
    for (const c of caveatsOf(f)) lines.push(`- Caveat: ${c}`);
    if (f.needsOwnerOk) lines.push('- Needs the owner\'s OK before anything is changed.');
    lines.push('');
    return lines;
  });
}

// review.md: one section per top-level key, the findings table and its blocks, then the estimate sentence.
export function reviewMarkdown(u, o) {
  const n = o.top === null ? REVIEW_TOP : o.top === 0 ? Number.MAX_SAFE_INTEGER : o.top;
  const out = ['# View usage review', '', `Generated ${u.meta.generatedAt}. Filters: ${filterText(o.filters)}.`, ''];
  const unread = unreadLine(u);
  if (unread) out.push(unread, '');
  for (const s of sections(u, n)) {
    out.push(`## ${s.title}`, '', s.sentence, '', s.table, '');
  }
  out.push('## Findings', '', 'Savings overlap. Do not add them up.', '');
  out.push(u.findings.length ? findingsTable(u) : 'No finding triggered.', '');
  const skipped = notEvaluated(u);
  if (skipped) out.push(skipped, '');
  out.push(...findingBlocks(u));
  out.push(ESTIMATE_LINE, '');
  return out.join('\n');
}
