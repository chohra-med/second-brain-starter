#!/usr/bin/env node
// AI Wrapped stats: reads the usage logs of AI coding tools in place and prints ONE JSON object of aggregates.
// Usage: node stats.mjs [--source claude|codex|antigravity|all] [--year 2026 | --from YYYY-MM-DD --to YYYY-MM-DD | --period all]
//                       [--tz Europe/Berlin] [--prices FILE] [--sample]
// Prints counts only: no prompt text, no paths, no project names, no emails. Standard library only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect as claude } from './adapters/claude.mjs';
import { collect as codex } from './adapters/codex.mjs';
import { collect as antigravity } from './adapters/antigravity.mjs';
import { collectSample } from './adapters/sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d; };
const has = (k) => args.includes(k);
const HOME = os.homedir();
const TZ = opt('--tz', Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
const GAP = 30 * 60 * 1000; // a working stretch ends when two replies are more than 30 minutes apart
const SAMPLE = has('--sample');
const SOURCE = opt('--source', 'all');
const ADAPTERS = { claude, codex, antigravity };
if (SOURCE !== 'all' && !ADAPTERS[SOURCE]) { console.error(`--source must be one of: claude, codex, antigravity, all`); process.exit(2); }

// price table: --prices, else prices.json beside the skill, else the nearest scripts/usage-prices.json above this file
function findPrices() {
  const explicit = opt('--prices', null); if (explicit) return explicit;
  const local = path.resolve(HERE, '..', 'prices.json'); if (fs.existsSync(local)) return local;
  let d = HERE;
  for (let i = 0; i < 8; i++) { const c = path.join(d, 'scripts', 'usage-prices.json'); if (fs.existsSync(c)) return c; const up = path.dirname(d); if (up === d) break; d = up; }
  return null;
}
let prices = {};
try { const pf = findPrices(); if (pf) prices = JSON.parse(fs.readFileSync(pf, 'utf8')); } catch {}
// rows for other providers, each with its own source and date: prices-extra.json beside the skill (the open source copy ships one merged table)
let SUFFIX = ['-xhigh', '-high', '-medium', '-low', '-minimal'];
try { const xf = path.resolve(HERE, '..', 'prices-extra.json'); if (!opt('--prices', null) && fs.existsSync(xf)) { const x = JSON.parse(fs.readFileSync(xf, 'utf8')); prices.models = { ...x.models, ...(prices.models || {}) }; if (x.effortSuffixes) SUFFIX = x.effortSuffixes; } } catch {}
if (prices.effortSuffixes) SUFFIX = prices.effortSuffixes;
// a model id can carry a reasoning-effort suffix that is not part of the price id
// subscription list prices (per month), each with its source and date: plans.json beside the skill
let planTable = {};
try { planTable = JSON.parse(fs.readFileSync(path.resolve(HERE, '..', 'plans.json'), 'utf8')); } catch {}
const priceOf = (m) => { const t = prices.models || {}; if (t[m]) return t[m]; for (const x of SUFFIX) if (m && m.endsWith(x) && t[m.slice(0, -x.length)]) return t[m.slice(0, -x.length)]; return null; };

// local time
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'long' });
const hourCache = new Map();
function local(ts) {
  const key = Math.floor(ts / 9e5); // a quarter of an hour, so half and quarter hour time zones stay right
  let v = hourCache.get(key);
  if (!v) { const o = {}; for (const p of fmt.formatToParts(new Date(ts))) o[p.type] = p.value; v = { date: `${o.year}-${o.month}-${o.day}`, hour: +o.hour, month: `${o.year}-${o.month}`, weekday: o.weekday }; hourCache.set(key, v); }
  return v;
}
const today = local(Date.now()).date;
const dayMs = (d) => Date.parse(d + 'T12:00:00Z');
const addDays = (d, n) => new Date(dayMs(d) + n * 864e5).toISOString().slice(0, 10);

// period: the calendar year by default
let from, to, label, year = null;
if (opt('--period', '') === 'all') { from = '0000-01-01'; to = today; label = 'all time'; }
else if (opt('--from', null) || opt('--to', null)) { from = opt('--from', '0000-01-01'); to = opt('--to', today); label = `${from} to ${to}`; }
else { year = +opt('--year', today.slice(0, 4)); from = `${year}-01-01`; to = `${year}-12-31`; label = String(year); }
if (to > today) to = today;
const inPeriod = (d) => d >= from && d <= to;

const ids = SOURCE === 'all' ? Object.keys(ADAPTERS) : [SOURCE];
const collected = SAMPLE ? collectSample({ year: year || +today.slice(0, 4) }).filter((s) => ids.includes(s.id)) : ids.map((id) => ADAPTERS[id]({ home: HOME, dir: opt(`--${id}-dir`, null) }));

const T0 = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
const tot = (t) => t.input + t.output + t.cacheRead + t.cacheWrite;
const add = (a, b) => { a.input += b.input; a.output += b.output; a.cacheRead += b.cacheRead; a.cacheWrite += b.cacheWrite; };
const bump = (m, k, f) => { let v = m.get(k); if (!v) { v = f(); m.set(k, v); } return v; };
const CT = () => ({ calls: 0, tokens: 0, cost: 0, io: 0 }); // io = fresh input + output, the one token count every source has per day

const overall = T0();
let calls = 0, cost = 0, noCache = 0, unpricedCalls = 0, unpricedTokens = 0, subTokens = 0;
const byModel = new Map(), byHour = Array.from({ length: 24 }, CT), byWeekday = new Map(), byMonth = new Map(), byDay = new Map();
const sessionRows = [], sources = [], detailedDatesBySource = new Map(), humanDates = new Map(), monthsBySource = new Map();
const detSet = new Set(), estDays = new Set(); // days with full logs; days whose tokens come from a tool's own day totals
let estTokens = 0, estCost = 0;

for (const src of collected) {
  const s = { id: src.id, label: src.label, location: src.location, status: src.status, note: src.note, plan: src.plan, sessions: 0, logSessions: 0, calls: 0, tokens: 0, cost: 0, firstDate: null, lastDate: null, outsidePeriodCalls: 0, levels: [] };
  const dates = new Set(); detailedDatesBySource.set(src.id, dates);
  const hd = []; humanDates.set(src.id, hd); // one set of local dates per session a person started
  for (const sess of src.sessions) {
    const sTok = T0(); let sCalls = 0, sCost = 0, first = null, last = null; const sTs = [], sModels = new Set(), sDates = new Set();
    for (const r of sess.records) {
      const lp = local(r.ts);
      if (!inPeriod(lp.date)) { s.outsidePeriodCalls++; continue; }
      const t = { input: r.input, output: r.output, cacheRead: r.cacheRead, cacheWrite: r.w5 + r.w1 };
      const n = tot(t);
      const p = priceOf(r.model);
      let c = 0;
      if (p) { c = (r.input * p.input + r.output * p.output + r.cacheRead * p.cacheRead + r.w5 * p.cacheWrite5m + r.w1 * p.cacheWrite1h) / 1e6; noCache += ((r.input + r.cacheRead + r.w5 + r.w1) * p.input + r.output * p.output) / 1e6; }
      else { unpricedCalls++; unpricedTokens += n; }
      calls++; sCalls++; cost += c; sCost += c; add(overall, t); add(sTok, t); if (r.sub) subTokens += n;
      const h = byHour[lp.hour]; h.calls++; h.tokens += n;
      for (const [m, k] of [[byWeekday, lp.weekday], [byMonth, lp.month], [byDay, lp.date]]) { const b = bump(m, k, CT); b.calls++; b.tokens += n; b.cost += c; b.io += r.input + r.output; }
      const mm = bump(byModel, r.model, () => ({ tokens: T0(), calls: 0, sessions: 0, cost: 0, source: src.id }));
      add(mm.tokens, t); mm.calls++; mm.cost += c;
      sModels.add(r.model); sTs.push(r.ts); dates.add(lp.date); sDates.add(lp.date); detSet.add(lp.date);
      if (first === null || r.ts < first) first = r.ts; if (last === null || r.ts > last) last = r.ts;
    }
    if (!sCalls) continue;
    sTs.sort((a, b) => a - b);
    let run = 0, runStart = sTs[0];
    for (let i = 1; i < sTs.length; i++) { if (sTs[i] - sTs[i - 1] > GAP) runStart = sTs[i]; run = Math.max(run, sTs[i] - runStart); }
    const human = sess.human !== false;
    sessionRows.push({ source: src.id, calls: sCalls, tokens: tot(sTok), cost: sCost, first, last, run, human });
    if (human) hd.push(sDates);
    for (const k of sModels) byModel.get(k).sessions++;
    s.logSessions++; s.calls += sCalls; s.tokens += tot(sTok); s.cost += sCost;
  }
  monthsBySource.set(src.id, [...new Set([...dates].map((d) => d.slice(0, 7)))].sort());
  const dl = [...dates].sort();
  if (dl.length) { s.firstDate = dl[0]; s.lastDate = dl[dl.length - 1]; s.levels.push({ kind: 'detailed', what: 'every model reply with its token counts', firstDate: dl[0], lastDate: dl[dl.length - 1], days: dl.length }); }
  sources.push(s);
}

// ---- sessions: ONE definition for every tool: a conversation a person started.
// Not counted: sub-agent threads, automatic reviews, scripted runs and threads an agent or automation created.
// Where a tool keeps a history of typed prompts, the session ids in it are the count (it outlives deleted transcripts).
const sessionCount = { definition: 'A session is a conversation you started yourself. Runs an agent started (sub-agents, automatic reviews, scripts) are not sessions.', total: 0, logFiles: 0, bySource: [], shared: null };
for (const src of collected) {
  const s = sources.find((x) => x.id === src.id);
  let sets = humanDates.get(src.id), basis = 'logs';
  if (src.prompts && src.prompts.bySession) {
    const fromHistory = src.prompts.bySession.map((a) => new Set(a.map((ts) => local(ts).date).filter(inPeriod))).filter((x) => x.size);
    if (fromHistory.length) { sets = fromHistory; basis = 'prompt-history'; }
  }
  humanDates.set(src.id, sets);
  const all = [...new Set(sets.flatMap((x) => [...x]))].sort();
  s.sessions = sets.length; s.sessionBasis = basis; s.sessionFrom = all[0] || null; s.sessionTo = all[all.length - 1] || null;
  if (src.extra && src.extra.threads) s.threads = src.extra.threads;
  sessionCount.total += s.sessions; sessionCount.logFiles += s.logSessions;
  if (s.sessions) sessionCount.bySource.push({ id: s.id, label: s.label, sessions: s.sessions, logFiles: s.logSessions, from: s.sessionFrom, to: s.sessionTo, basis });
}
{ // the two biggest tools on the days both have sessions for, so nobody compares unequal windows
  const two = sessionCount.bySource.slice().sort((a, b) => b.sessions - a.sessions).slice(0, 2);
  if (two.length === 2) {
    const a = two[0].from > two[1].from ? two[0].from : two[1].from, b = two[0].to < two[1].to ? two[0].to : two[1].to;
    if (a <= b) sessionCount.shared = { from: a, to: b, rows: two.map((t) => ({ label: t.label, sessions: humanDates.get(t.id).filter((x) => [...x].some((d) => d >= a && d <= b)).length })) };
  }
}

// day totals (no hours, no cache split) and prompt timestamps: only used on days the detailed logs do not cover
const summaryDays = new Map(), promptDays = new Map();
let earlier = null, promptInfo = null;
for (const src of collected) {
  const detailed = detailedDatesBySource.get(src.id);
  const s = sources.find((x) => x.id === src.id);
  const rows = (src.daily || []).filter((d) => inPeriod(d.date) && !detailed.has(d.date)).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (rows.length) {
    const models = new Map(); let messages = 0, sess = 0, io = 0;
    for (const d of rows) { summaryDays.set(d.date, (summaryDays.get(d.date) || 0) + d.messages); messages += d.messages; sess += d.sessions; io += d.ioTokens; for (const [k, v] of Object.entries(d.models)) models.set(k, (models.get(k) || 0) + v); }
    const tm = [...models.entries()].sort((a, b) => b[1] - a[1])[0];
    earlier = { source: src.id, label: src.label, firstDate: rows[0].date, lastDate: rows[rows.length - 1].date, days: rows.length, messages, sessions: sess, ioTokens: io, topModel: tm ? tm[0] : null };
    s.levels.push({ kind: 'day-totals', what: 'messages, sessions and input+output tokens per day, no cache counts and no hours', firstDate: earlier.firstDate, lastDate: earlier.lastDate, days: rows.length });
    // The days carry input+output per model; the tool's running total per model carries the cache counts too. Each day
    // gets its model's total in proportion to its input+output, so the days add up to the running total and nothing is
    // made up: the year total is the tool's own count, only the split over days is by share. Cache writes are priced at
    // the 5 minute rate (the total does not say which kind they were), the lower of the two.
    if (src.dailyTotals) {
      const ioAll = new Map(); for (const d of src.daily) for (const [k, v] of Object.entries(d.models)) ioAll.set(k, (ioAll.get(k) || 0) + v);
      const mset = new Set(monthsBySource.get(src.id) || []); let eT = 0, eC = 0;
      for (const d of rows) for (const [k, v] of Object.entries(d.models)) {
        const u = src.dailyTotals[k], all = ioAll.get(k); if (!u || !all || !v) continue;
        const f = v / all, t = { input: u.input * f, output: u.output * f, cacheRead: u.cacheRead * f, cacheWrite: u.cacheWrite * f }, n = tot(t), p = priceOf(k);
        let c = 0;
        if (p) { c = (t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite5m) / 1e6; noCache += ((t.input + t.cacheRead + t.cacheWrite) * p.input + t.output * p.output) / 1e6; }
        else unpricedTokens += n;
        cost += c; add(overall, t); eT += n; eC += c;
        for (const [m, key] of [[byMonth, d.date.slice(0, 7)], [byDay, d.date]]) { const b = bump(m, key, CT); b.tokens += n; b.cost += c; b.io += v; }
        const mm = bump(byModel, k, () => ({ tokens: T0(), calls: 0, sessions: 0, cost: 0, source: src.id })); add(mm.tokens, t); mm.cost += c;
        estDays.add(d.date); mset.add(d.date.slice(0, 7));
      }
      s.tokens += eT; s.cost += eC; s.estTokens = eT; s.estCost = eC; estTokens += eT; estCost += eC;
      monthsBySource.set(src.id, [...mset].sort());
      earlier.tokens = eT; earlier.cost = eC;
    }
  }
  if (src.prompts && src.prompts.ts.length) {
    const days = new Set(); let count = 0;
    for (const ts of src.prompts.ts) { const d = local(ts).date; if (!inPeriod(d)) continue; count++; days.add(d); promptDays.set(d, (promptDays.get(d) || 0) + 1); }
    const sess = (src.prompts.sessionTs || []).filter((ts) => inPeriod(local(ts).date)).length;
    const dl = [...days].sort();
    if (dl.length) { promptInfo = { source: src.id, label: src.label, count, sessions: sess, days: dl.length, firstDate: dl[0], lastDate: dl[dl.length - 1] }; s.levels.push({ kind: 'prompt-times', what: 'the time of each prompt you typed, nothing else', firstDate: dl[0], lastDate: dl[dl.length - 1], days: dl.length }); }
  }
}

const detailedDays = [...detSet].sort(), tokenDays = [...byDay.keys()].sort();
// when you were at the keyboard: the time of each prompt or turn you started, for every tool that keeps one. It covers
// months whose transcripts are gone. If a tool with token logs keeps none, hours and weekdays fall back to model replies.
const pHour = Array.from({ length: 24 }, () => 0), pWd = new Map(), pDays = new Set(); let pN = 0; const pMissing = [];
for (const src of collected) {
  const ts = src.prompts && src.prompts.ts.length ? src.prompts.ts : src.turns || []; let n = 0;
  for (const x of ts) { const lp = local(x); if (!inPeriod(lp.date)) continue; n++; pHour[lp.hour]++; pWd.set(lp.weekday, (pWd.get(lp.weekday) || 0) + 1); pDays.add(lp.date); }
  pN += n; if (!n && sources.find((x) => x.id === src.id).calls) pMissing.push(src.label);
}
const byPrompts = pN > 0 && !pMissing.length;
const allDays = [...new Set([...detailedDays, ...summaryDays.keys(), ...promptDays.keys()])].sort();
const allSet = new Set(allDays);
if (!allDays.length) { process.stdout.write(JSON.stringify({ version: 2, empty: true, sample: SAMPLE, generated: today, tz: TZ, period: { from, to, label, year }, sources: sources.map(({ location, ...s }) => ({ ...s, location })) }, null, 1) + '\n'); process.exit(0); }

// calendar and months over the whole period
const start = from < allDays[0] && year === null ? allDays[0] : (from === '0000-01-01' ? allDays[0] : from);
const quart = (vals) => { const s = vals.slice().sort((a, b) => a - b); return (v) => (s.length < 4 ? 3 : v <= s[Math.floor(s.length * 0.25)] ? 1 : v <= s[Math.floor(s.length * 0.5)] ? 2 : v <= s[Math.floor(s.length * 0.8)] ? 3 : 4); };
const qD = quart(detailedDays.map((d) => byDay.get(d).tokens)), qS = quart([...summaryDays.values()]), qP = quart([...promptDays.values()]);
const calendar = [], months = new Map();
for (let d = start; d <= to; d = addDays(d, 1)) {
  const kind = detSet.has(d) ? 'd' : summaryDays.has(d) ? 's' : promptDays.has(d) ? 'p' : '';
  const level = kind === 'd' ? qD(byDay.get(d).tokens) : kind === 's' ? qS(summaryDays.get(d)) : kind === 'p' ? qP(promptDays.get(d)) : 0;
  calendar.push({ d, k: kind, l: level });
  const m = bump(months, d.slice(0, 7), () => ({ month: d.slice(0, 7), days: 0, detailed: 0, totals: 0, prompts: 0, none: 0, calls: 0, tokens: 0, cost: 0, io: 0, promptCount: 0, tokenDays: 0, typedDays: 0 }));
  m.days++; m[kind === 'd' ? 'detailed' : kind === 's' ? 'totals' : kind === 'p' ? 'prompts' : 'none']++;
  if (byDay.has(d)) { const b = byDay.get(d); m.calls += b.calls; m.tokens += b.tokens; m.cost += b.cost; m.io += b.io; m.tokenDays++; }
  if (pDays.has(d) && allSet.has(d)) m.typedDays++;
  m.promptCount += promptDays.get(d) || 0;
}
const monthList = [...months.values()].map((m) => ({ ...m, active: m.detailed + m.totals + m.prompts, level: m.detailed ? 'detailed' : m.totals ? 'day-totals' : m.prompts ? 'prompt-times' : 'none' }));
// which months each kind of number covers: 2 = at least nine in ten of the month's active days have that data, 1 = some, 0 = none
const cv = (n, of) => (!n ? 0 : n >= 0.9 * of ? 2 : 1);
const cover = { months: monthList.map((m) => m.month), any: monthList.map((m) => (m.active ? 2 : 0)), tokens: monthList.map((m) => cv(m.tokenDays, m.active)), detailed: monthList.map((m) => cv(m.detailed, m.active)), typed: monthList.map((m) => cv(m.typedDays, m.active)) };

let streak = 0, best = 0, bestEnd = null, prev = null;
for (const d of allDays) { const t = dayMs(d); streak = prev !== null && t - prev === 864e5 ? streak + 1 : 1; if (streak > best) { best = streak; bestEnd = d; } prev = t; }

const allTokens = tot(overall);
const top = (m, key) => [...m.entries()].sort((a, b) => b[1][key] - a[1][key])[0];
const models = [...byModel.entries()].map(([name, v]) => ({ name, source: v.source, tokens: tot(v.tokens), tokenShare: allTokens ? tot(v.tokens) / allTokens : 0, calls: v.calls, callShare: calls ? v.calls / calls : 0, sessions: v.sessions, cost: v.cost, priced: !!priceOf(name) })).sort((a, b) => b.tokens - a.tokens);
const out = { version: 3, sample: SAMPLE, generated: today, tz: TZ, period: { from: start, to, label, year }, sources, coverage: { months: monthList, noLogMonths: monthList.filter((m) => m.level === 'none').map((m) => m.month), detailedFrom: detailedDays[0] || null, detailedTo: detailedDays[detailedDays.length - 1] || null, anyFrom: allDays[0], anyTo: allDays[allDays.length - 1], activeDays: allDays.length, periodDays: calendar.length, tokenFrom: tokenDays[0] || null, tokenTo: tokenDays[tokenDays.length - 1] || null, tokenDays: tokenDays.length, estDays: estDays.size, estTokens, estCost }, cover, calendar, streak: { days: best, endDate: bestEnd, startDate: bestEnd ? addDays(bestEnd, -(best - 1)) : null, running: bestEnd === today }, earlier, prompts: promptInfo };

if (calls) {
  const mine = sessionRows.some((r) => r.human) ? sessionRows.filter((r) => r.human) : sessionRows;
  const longest = mine.slice().sort((a, b) => b.run - a.run)[0], biggest = sessionRows.slice().sort((a, b) => b.tokens - a.tokens)[0], priciest = sessionRows.slice().sort((a, b) => b.cost - a.cost)[0];
  // hours and weekdays count the prompts you typed when every tool keeps their times (that reaches the whole year), else model replies
  const unit = byPrompts ? 'prompts' : 'replies', aN = byPrompts ? pN : calls;
  const aHour = byHour.map((h, i) => ({ calls: byPrompts ? pHour[i] : h.calls, tokens: h.tokens }));
  const aWd = new Map(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => [d, { calls: byPrompts ? pWd.get(d) || 0 : (byWeekday.get(d) || CT()).calls, tokens: (byWeekday.get(d) || CT()).tokens }]));
  const hourTop = aHour.map((h, i) => ({ hour: i, ...h })).sort((a, b) => b.calls - a.calls)[0];
  const share = (f) => aHour.reduce((s, h, i) => s + (f(i) ? h.calls : 0), 0) / aN;
  const nightShare = share((i) => i >= 22 || i < 5), morningShare = share((i) => i >= 5 && i < 9);
  const weekendShare = (aWd.get('Saturday').calls + aWd.get('Sunday').calls) / aN;
  let personality, why;
  if (nightShare >= 0.3) { personality = 'Night Owl'; why = `${Math.round(nightShare * 100)}% of ${byPrompts ? 'your prompts' : 'the replies you asked for'} landed between 22:00 and 05:00.`; }
  else if (morningShare >= 0.25) { personality = 'Early Bird'; why = `${Math.round(morningShare * 100)}% of ${byPrompts ? 'your prompts' : 'the replies you asked for'} landed between 05:00 and 09:00.`; }
  else if (weekendShare >= 0.4) { personality = 'Weekend Warrior'; why = `${Math.round(weekendShare * 100)}% of ${byPrompts ? 'your prompts' : 'the replies you asked for'} landed on a Saturday or Sunday.`; }
  else { personality = 'Daylight Builder'; why = `Most of your work sits in daytime hours, with ${Math.round(nightShare * 100)}% after 22:00.`; }
  // the biggest day and month are picked by all tokens, cache included, like the total. On a day a tool only kept day
  // totals for, the cache part is a split by share (flag est), so the runner-up from the other kind of day is kept too.
  const [dTop, dv] = top(byDay, 'tokens'), [mTop, mv] = top(byMonth, 'tokens');
  const second = (m, win, isEst) => { const e = [...m.entries()].filter(([k]) => isEst(k) !== isEst(win)).sort((a, b) => b[1].tokens - a[1].tokens)[0]; return e ? { key: e[0], tokens: e[1].tokens, est: isEst(e[0]) } : null; };
  const estMonth = (mo) => [...estDays].some((d) => d.startsWith(mo));
  const [wTop, wv] = top(aWd, 'calls');
  const [cdTop, cdv] = top(byDay, 'cost');
  const pricedModels = models.filter((m) => m.priced && m.cost > 0).sort((a, b) => b.cost - a.cost);
  Object.assign(out, {
    sessions: sessionCount.total, sessionCount, calls, activeDays: detailedDays.length, spanDays: Math.round((dayMs(detailedDays[detailedDays.length - 1]) - dayMs(detailedDays[0])) / 864e5) + 1,
    firstDate: detailedDays[0], lastDate: detailedDays[detailedDays.length - 1],
    tokens: { input: Math.round(overall.input), output: Math.round(overall.output), cacheRead: Math.round(overall.cacheRead), cacheWrite: Math.round(overall.cacheWrite), total: Math.round(allTokens) }, subagentShare: allTokens ? subTokens / allTokens : 0,
    hour: { unit, total: aN, top: hourTop, byHour: aHour },
    weekday: { unit, total: aN, top: { name: wTop, calls: wv.calls, tokens: wv.tokens }, all: Object.fromEntries(aWd) },
    month: { top: { month: mTop, calls: mv.calls, tokens: mv.tokens, io: mv.io, est: estMonth(mTop) }, other: second(byMonth, mTop, estMonth) },
    day: { top: { date: dTop, calls: dv.calls, tokens: dv.tokens, io: dv.io, est: estDays.has(dTop) }, other: second(byDay, dTop, (d) => estDays.has(d)) },
    daily: tokenDays.map((d) => { const b = byDay.get(d); return { d, t: Math.round(b.tokens), io: b.io, c: Math.round(b.cost * 100) / 100, n: b.calls, ...(estDays.has(d) ? { e: 1 } : {}) }; }),
    models: { top: models[0], top5: models.slice(0, 5), count: models.length },
    longestSession: { hours: longest.run / 3.6e6, calls: longest.calls, date: local(longest.first).date, source: longest.source },
    biggestSession: { tokens: biggest.tokens, calls: biggest.calls, date: local(biggest.first).date, source: biggest.source },
    personality: { label: personality, why, nightShare, morningShare, weekendShare },
    cost: {
      total: cost, pricedDays: [...byDay.values()].filter((d) => d.cost > 0).length, pricedSessions: sessionRows.filter((s) => s.cost > 0).length, pricedShareOfTokens: allTokens ? 1 - unpricedTokens / allTokens : 0,
      byModel: pricedModels.map((m) => ({ name: m.name, cost: m.cost, tokens: m.tokens, source: m.source })),
      byMonth: monthList.filter((m) => m.tokenDays).map((m) => ({ month: m.month, cost: m.cost, tokens: m.tokens })),
      topDay: { date: cdTop, cost: cdv.cost, tokens: cdv.tokens, calls: cdv.calls, est: estDays.has(cdTop) },
      topSession: { cost: priciest.cost, tokens: priciest.tokens, calls: priciest.calls, date: local(priciest.first).date, hours: priciest.run / 3.6e6, source: priciest.source },
      cache: { withCache: cost, withoutCache: noCache, saved: noCache - cost, readTokens: overall.cacheRead },
      unpricedCalls, unpricedTokens, unpricedModels: models.filter((m) => !m.priced).map((m) => m.name).slice(0, 12),
      pricesAsOf: prices.asOf || null, plans: sources.filter((s) => s.plan && s.calls).map((s) => ({ source: s.label, plan: s.plan })),
      note: 'Estimated at list prices for pay-per-token API use. Not a bill.',
    },
  });
  // ---- if you paid per token: the list-price estimate against the subscriptions of the same months.
  // A calendar month with token logs counts as one full month paid. A tool whose plan is unknown is left out of both sides.
  const rows = [], assumptions = [], excluded = [];
  for (const src of collected) {
    const s = sources.find((x) => x.id === src.id); if (!s.calls) continue;
    const months = monthsBySource.get(src.id) || [];
    const per = months.map((mo) => ({ mo, key: src.planMonths ? (src.planMonths[mo] ? `${src.id}:${src.planMonths[mo]}` : null) : src.planTier ? `${src.id}:${src.planTier}` : null }));
    const known = per.filter((p) => p.key && planTable.plans && planTable.plans[p.key]);
    if (!known.length || !s.cost) { excluded.push(s.label); continue; }
    const paidMonths = known.filter((p) => planTable.plans[p.key].perMonth > 0);
    const top = (paidMonths.length ? paidMonths : known).map((p) => planTable.plans[p.key]).sort((a, b) => b.perMonth - a.perMonth)[0];
    const paid = known.reduce((n, p) => n + planTable.plans[p.key].perMonth, 0);
    rows.push({ source: s.label, id: s.id, plan: top.name, perMonth: top.perMonth, months: paidMonths.length, logMonths: months.length, paid, estimate: s.cost, planSource: top.source, planRead: top.read });
    if (!src.planMonths) assumptions.push(`${top.name} is today's plan for ${s.label}; it is assumed for every month`);
    if (top.assumed) assumptions.push(top.assumed);
    const unknown = per.filter((p) => !known.includes(p)).map((p) => p.mo);
    if (unknown.length) assumptions.push(`${s.label}: plan unknown in ${unknown.join(', ')}, counted as $0`);
    if (paidMonths.length < months.length && known.length === months.length) assumptions.push(`${s.label}: ${months.length - paidMonths.length} of ${months.length} months were on a free plan in the logs`);
  }
  const paid = rows.reduce((n, r) => n + r.paid, 0), estimate = rows.reduce((n, r) => n + r.estimate, 0);
  if (paid > 0 && estimate > 0) {
    const inIds = new Set(rows.map((r) => r.id));
    out.cost.value = { estimate, paid, multiple: estimate / paid, rows, excluded, assumptions, plansAsOf: planTable.asOf || null,
      models: models.filter((m) => m.priced && m.cost > 0 && inIds.has(m.source)).sort((a, b) => b.cost - a.cost).map((m) => ({ name: m.name, tokens: m.tokens, cost: m.cost })),
      note: 'Estimated at list prices, not a bill. Subscription prices are list prices too, not what was charged.' };
  }
}
// numbers a second method can be checked against, and what Claude Code is set to keep
const cl = collected.find((s) => s.id === 'claude'), cx = collected.find((s) => s.id === 'codex');
out.check = { claudePerFile: cl && cl.extra.perFileCalls != null ? { calls: cl.extra.perFileCalls, tokens: cl.extra.perFileTokens, duplicateCalls: cl.extra.dupCalls, duplicateTokens: cl.extra.dupTokens } : null, codexRunningTotalTokens: cx ? cx.extra.runningTotalTokens ?? null : null };
out.retention = cl && cl.extra ? { cleanupPeriodDays: cl.extra.cleanupPeriodDays ?? null, defaultDays: 30 } : null;
process.stdout.write(JSON.stringify(out) + '\n');
