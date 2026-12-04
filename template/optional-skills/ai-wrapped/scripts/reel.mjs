#!/usr/bin/env node
// AI Wrapped reel: one command renders a 9:16 1080x1920 mp4 from the stats.
// Usage: node reel.mjs [--sample] [--stats FILE] [--out FILE.mp4] [--fps 30] [--html-only]
//                      [--music FILE] [--music-offset S] [--beat S] [--sfx-dir DIR] [--end-ask WORD]
//                      [--story ID|all] [--story-beats 13] [--story-dir DIR] [--source ...] [--year ...] [--from D --to D] [--period all] [--tz ZONE] [--prices FILE]
// Story: the film opens on the big second brain with the title in the middle. Then one section per metric: a colour
// block wipes in with the matching card of the scroll page, and the cards follow back to back, the colour cutting on the
// beat; the card is the whole section. Every cut sits on a beat (--beat, seconds per beat; the default fits a 130 bpm bed).
// Sound: --music is the bed (--music-offset skips its first seconds so its first beat lands on frame 0); --sfx-dir is
// a folder with whoosh/, pop/ and tick/ sound files for the transitions and number reveals. Without them it is silent.
// --end-ask WORD adds a last card, "Comment WORD to get it", held about 3 seconds (for a post with a comment keyword).
// --end-line TEXT replaces "to get it." under the keyword on that card.
// --story ID (or all) renders one scene alone for a story, about 6 s (--story-beats beats), as NN-<scene-id>.mp4 in
// --story-dir: the ids are those of the film's cue file (opening, sessions-card, ..., ask). Same stats and sound flags.
// Every section says in small type which months its number covers, with a 12-month strip (gaps stay gaps).
// Needs Python Playwright (Chromium) and ffmpeg. Share only a reel made with --sample.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { render, coverOf } from './render.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.resolve(HERE, '..');
const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 && a[i + 1] !== undefined ? a[i + 1] : d; };
const sample = a.includes('--sample');
const out = path.resolve(opt('--out', path.join(SKILL, 'out', sample ? 'sample' : '', 'reel', `ai-wrapped-reel${sample ? '-sample' : ''}-1080x1920.mp4`)));
fs.mkdirSync(path.dirname(out), { recursive: true });

// ---- stats: a saved file, or read the logs now
const pass = [];
for (const k of ['--source', '--year', '--from', '--to', '--period', '--tz', '--prices', '--claude-dir', '--codex-dir', '--antigravity-dir']) if (opt(k, null)) pass.push(k, opt(k));
if (sample) pass.push('--sample');
const statsFile = opt('--stats', null);
if (!statsFile) console.log(sample ? 'building sample data...' : 'reading logs in place (this can take a minute on a busy machine)...');
const D = JSON.parse(statsFile ? fs.readFileSync(statsFile, 'utf8') : execFileSync('node', [path.join(HERE, 'stats.mjs'), ...pass], { maxBuffer: 1 << 28 }).toString());
if (D.empty || !D.sessions) { console.error('No usage logs found for this period, so there is nothing to put in a reel. Try --sample to see the demo.'); process.exit(1); }

// ---- words and numbers
const nf = new Intl.NumberFormat('en-US');
const int = (n) => nf.format(Math.round(n));
const bigT = (n) => (n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(0) + 'K' : nf.format(Math.round(n)));
const pct = (x) => (x > 0 && x < 0.01 ? '<1%' : Math.round(x * 100) + '%');
const dateL = (s, o = { day: 'numeric', month: 'short' }) => new Date(s + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const monthL = (ym, o = { month: 'long' }) => new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : w);
const pretty = (id) => {
  let m = id.match(/^claude-([a-z]+)-(\d+)-(\d+)(?:-\d+)?$/); if (m) return cap(m[1]) + ' ' + m[2] + '.' + m[3];
  m = id.match(/^claude-([a-z]+)-(\d+)$/); if (m) return cap(m[1]) + ' ' + m[2];
  m = id.match(/^gpt-([\d.]+)(?:-(.+))?$/); if (m) return 'GPT-' + m[1] + (m[2] ? ' ' + m[2].split('-').map(cap).join(' ') : '');
  m = id.match(/^gemini-(.+)$/); if (m) return 'Gemini ' + m[1].split('-').map((w) => (/^(x?high|medium|low)$/.test(w) ? w : cap(w))).join(' ');
  return id.replace(/^claude-/, '');
};
const plural = (n, w) => `${int(n)} ${w}${Math.round(n) === 1 ? '' : 's'}`;

const T = D.tokens, C = D.cost, cov = D.coverage;
const live = D.sources.filter((s) => s.calls);
const yearWord = D.period.year ? String(D.period.year) : 'year';
const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const rows = (list, max) => list.map((r) => ({ name: r.name, v: max ? r.v / max : 0, text: r.text }));
const beats = [];
const act = D.hour.unit === 'prompts' ? 'typed' : 'detailed'; // hours and weekdays: prompt times when every tool keeps them, else replies in full logs
const about = (est) => (est ? 'About ' : '');

{ const SC = D.sessionCount, list = (SC ? SC.bySource : live.map((s) => ({ label: s.label, sessions: s.sessions, from: s.firstDate, to: s.lastDate }))).slice(0, 3);
  // every tool with its own dates, and the two biggest on the days they share: unequal windows are never shown as equal
  const shared = SC && SC.shared ? ` Same days, ${dateL(SC.shared.from)} to ${dateL(SC.shared.to)}: ${SC.shared.rows.map((x) => `${x.label} ${int(x.sessions)}`).join(', ')}.` : '';
  beats.push({ id: 'sessions', card: 'sessions', label: 'Sessions', value: { n: D.sessions, fmt: 'int' }, line: 'Conversations you started yourself.',
    note: `Runs the agents started are not counted.${shared}`,
    chart: { type: 'rows', rows: rows(list.map((s) => ({ name: s.label, v: s.sessions, text: `${int(s.sessions)} · ${dateL(s.from)} to ${dateL(s.to)}` })), Math.max(...list.map((s) => s.sessions))) } }); }

beats.push({ id: 'tokens', card: 'tokens', label: 'Tokens', value: { n: T.total, fmt: 'big' }, line: 'Everything read and written, cache included.',
  chart: { type: 'rows', rows: rows([{ name: 'Cache read', v: T.cacheRead, text: bigT(T.cacheRead) }, { name: 'Fresh input', v: T.input + T.cacheWrite, text: bigT(T.input + T.cacheWrite) }, { name: 'Output', v: T.output, text: bigT(T.output) }], Math.max(T.cacheRead, T.input + T.cacheWrite, T.output)) } });

if (C.total > 0) {
  const top = C.byModel.slice(0, 3);
  const unknown = C.unpricedModels.length;
  beats.push({ id: 'money', card: 'cost', label: 'Estimated cost', value: { n: C.total, fmt: 'usd' }, line: 'Estimated at list prices, not a bill.',
    note: unknown ? `Price unknown for ${plural(unknown, 'model')} (${pct(1 - C.pricedShareOfTokens)} of tokens), left out.` : '',
    chart: { type: 'rows', rows: rows(top.map((m) => ({ name: pretty(m.name), v: m.cost, text: '$' + int(m.cost) })), top[0].cost) } });
  const V = C.value;
  if (V) { const vm = V.models.slice(0, 3);
    beats.push({ id: 'value', card: 'value', label: 'If you paid per token', value: { n: V.multiple, fmt: 'dec1', unit: 'x' }, line: `$${int(V.estimate)} at list prices. $${int(V.paid)} in subscriptions.`,
      note: `Estimated at list prices, not a bill. ${V.rows.map((p) => `${p.plan} $${int(p.perMonth)} x ${p.months}`).join(', ')}${V.assumptions.length ? ', plan tiers assumed' : ''}.`,
      chart: { type: 'rows', rows: rows(vm.map((m) => ({ name: pretty(m.name), v: m.cost, text: `${bigT(m.tokens)} · $${int(m.cost)}` })), vm[0].cost) } }); }
} else {
  // no model has a price: say so, never show $0
  beats.push({ id: 'money', card: 'cost', label: 'Estimated cost', value: { text: 'Price unknown' }, line: 'No model in your logs has a row in the price table.', chart: null });
}

beats.push({ id: 'hour', card: 'hour', label: 'Top hour', value: { text: String(D.hour.top.hour).padStart(2, '0') + ':00' }, line: D.hour.unit === 'prompts' ? 'When you type the most prompts.' : 'Your busiest hour of the day.',
  chart: { type: 'bars', data: D.hour.byHour.map((h) => h.calls), peak: D.hour.top.hour, ticks: [[0, '00'], [6, '06'], [12, '12'], [18, '18'], [23, '23']] } });

{ const by = WD.map((n) => (D.weekday.all[n] ? D.weekday.all[n].calls : 0));
  beats.push({ id: 'weekday', card: 'weekday', label: 'Top weekday', value: { text: D.weekday.top.name }, line: `${pct(D.weekday.top.calls / (D.weekday.total || D.calls || 1))} of ${D.weekday.unit === 'prompts' ? 'your prompts' : 'all replies'} landed on it.`,
    chart: { type: 'bars', data: by, peak: WD.indexOf(D.weekday.top.name), ticks: WD.map((n, i) => [i, n.slice(0, 2)]) } }); }

{ const ms = cov.months.slice(-12);
  beats.push({ id: 'month', card: 'month', label: 'Top month', value: { text: monthL(D.month.top.month) }, line: `${about(D.month.top.est)}${bigT(D.month.top.tokens)} tokens in one month.`,
    note: D.month.other && D.month.other.est !== D.month.top.est ? `Next: ${monthL(D.month.other.key)}, ${D.month.other.est ? 'about ' : ''}${bigT(D.month.other.tokens)}${D.month.other.est ? ', estimated from day totals' : ', from full logs'}.` : '',
    chart: { type: 'bars', data: ms.map((m) => m.tokens), peak: ms.findIndex((m) => m.month === D.month.top.month), ticks: ms.map((m, i) => [i, monthL(m.month, { month: 'narrow' })]) } }); }

{ const dm = new Map(D.daily.map((d) => [d.d, d])), days = D.calendar.slice(-366).map((c) => dm.get(c.d) || { d: c.d, t: 0 }); // one bar per day of the period; no token counts, no bar
  beats.push({ id: 'day', card: 'day', label: 'Biggest day', value: { text: dateL(D.day.top.date) }, line: `${about(D.day.top.est)}${bigT(D.day.top.tokens)} tokens before midnight.`,
    note: D.day.top.est ? `Estimated from that day's totals.${D.day.other ? ` Biggest day with full logs: ${dateL(D.day.other.key)}, ${bigT(D.day.other.tokens)}.` : ''}` : '',
    chart: { type: 'bars', dense: days.length > 120, data: days.map((d) => d.t), peak: days.findIndex((d) => d.d === D.day.top.date), ticks: days.length > 120 ? days.map((d, i) => [i, d.d]).filter(([, d]) => d.endsWith('-15')).map(([i, d]) => [i, monthL(d.slice(0, 7), { month: 'narrow' })]) : [] } }); }

{ const top = D.models.top5.slice(0, 3);
  beats.push({ id: 'models', card: 'model', label: 'Top model', value: { text: pretty(D.models.top.name) }, line: `${pct(D.models.top.tokenShare)} of your tokens went through it.`,
    chart: { type: 'rows', rows: rows(top.map((m) => ({ name: pretty(m.name), v: m.tokenShare, text: pct(m.tokenShare) })), top[0].tokenShare) } }); }

beats.push({ id: 'streak', card: 'streak', label: 'Longest streak', value: { n: D.streak.days, fmt: 'int', unit: D.streak.days === 1 ? 'day' : 'days' }, line: `${dateL(D.streak.startDate)} to ${dateL(D.streak.endDate)}, no day off.`,
  chart: { type: 'dots', n: Math.min(D.streak.days, 120) } });

{ const h = D.longestSession.hours;
  beats.push({ id: 'longest', card: 'long', label: 'Longest session', value: { n: h, fmt: 'dec1', unit: 'hours' }, line: 'One sitting, no break over 30 minutes.',
    chart: { type: 'track', v: Math.min(1, h / 24), mark: 8 / 24, markText: 'a working day', endText: '24 h' } }); }

{ const groups = (live.length > 1 ? live.map((s) => ({ name: s.label, share: s.tokens, sub: `${pct(s.tokens / T.total)} of tokens` })) : D.models.top5.slice(0, 4).map((m) => ({ name: pretty(m.name), share: m.tokens, sub: `${pct(m.tokenShare)} of tokens` }))).slice(0, 4);
  beats.push({ id: 'tools', card: live.length > 1 ? 'tools' : 'models', label: live.length > 1 ? 'Tools' : 'Models', value: { n: groups.length, fmt: 'int', unit: live.length > 1 ? (groups.length === 1 ? 'tool' : 'tools') : 'models' }, line: 'One brain, split by who did the work.', chart: null, mode: 'balls', groups }); }

{ const pe = D.personality;
  beats.push({ id: 'personality', card: 'you', label: 'Your AI personality', value: { text: pe.label }, line: pe.why,
    chart: { type: 'rows', rows: [{ name: 'Night, 22 to 05', v: Math.min(1, pe.nightShare / 0.6), text: pct(pe.nightShare) }, { name: 'Morning, 05 to 09', v: Math.min(1, pe.morningShare / 0.6), text: pct(pe.morningShare) }, { name: 'Weekend', v: Math.min(1, pe.weekendShare / 0.6), text: pct(pe.weekendShare) }] } }); }

beats.push({ id: 'summary', card: 'summary', label: 'The short version', value: { text: yearWord }, line: 'Your year with AI, in four numbers.', last: true,
  chart: { type: 'tiles', tiles: [{ b: int(D.sessions), s: 'sessions' }, { b: bigT(T.total), s: 'tokens' }, { b: C.total > 0 ? '$' + int(C.total) : 'unknown', s: C.total > 0 ? 'est., not a bill' : 'price' }, { b: int(D.streak.days), s: 'day streak' }] } });

// which months each section's number covers, as a 12-month strip and one line (a gap stays a gap)
const COV = { sessions: 'any', tokens: 'tokens', money: 'tokens', value: 'tokens', hour: act, weekday: act, month: 'tokens', day: 'tokens', models: 'tokens', streak: 'any', longest: 'detailed', tools: 'tokens', personality: act };
for (const b of beats) { const c = COV[b.id] && coverOf(D, COV[b.id]); if (c) b.cov = { cells: c.cells, text: c.text }; }
{ const tk = coverOf(D, 'tokens'), an = coverOf(D, 'any'), sm = beats.find((b) => b.id === 'summary'); if (tk && an) sm.cov = { cells: tk.cells, text: `Tokens and cost: ${tk.has}. Sessions and streak: ${an.has}.` }; }
// an optional last card for a post with a comment keyword
const askWord = opt('--end-ask', null);
if (askWord) { beats.find((b) => b.last).last = false; beats.push({ id: 'ask', card: 'none', mode: 'ask', hue: 'lemon', label: 'Want this for your own logs?', value: { text: askWord.toUpperCase() }, lead: 'Comment', line: opt('--end-line', 'to get it.'), chart: null, last: true }); }
// the order of the film: neighbours never share a colour, and the money lands late
const ORDER = ['sessions', 'tokens', 'hour', 'weekday', 'month', 'day', 'streak', 'longest', 'personality', 'models', 'money', 'value', 'tools', 'summary', 'ask'];
beats.sort((x, y) => ORDER.indexOf(x.id) - ORDER.indexOf(y.id));

// ---- the section cards: the same markup and stylesheet as the scroll page, one card per section
const pageHtml = render(D).full;
const cards = {};
for (const b of beats) {
  const m = pageHtml.match(new RegExp(`<section class="card h-([a-z]+)[^"]*" id="${b.card}"[\\s\\S]*?</section>`));
  if (m) cards[b.card] = { html: m[0], hue: m[1] === 'tang' ? 'mint' : m[1] }; // no tangerine in a reel: orange means only the Claude mark
}
const ti = pageHtml.indexOf('id="topo0"');
const defs = ti < 0 ? '' : pageHtml.slice(pageHtml.lastIndexOf('<svg', ti), pageHtml.indexOf('</svg>', ti) + 6);
const cardCss = fs.readFileSync(path.join(SKILL, 'assets', 'page.css'), 'utf8').replace(/:root\{/g, ':host{')
  + '\n:host{--w:1080px;--tang:#7FC9A0}.card{height:1920px;border-bottom:0;font-family:var(--display);color:var(--ink);background:var(--bg)}*{animation:none!important;transition:none!important}';

const beat = Number(opt('--beat', 60 / 130));
const R = { year: yearWord, sample: !!D.sample, title: ['AI', 'Wrapped', yearWord], sub: 'Your year with AI, read from your own logs.', beat, beats, groups: beats.find((b) => b.id === 'tools').groups, cards, cardCss, defs };

// ---- the page: one self-contained file, driven by seek(seconds)
const css = fs.readFileSync(path.join(SKILL, 'assets', 'reel.css'), 'utf8');
const js = fs.readFileSync(path.join(SKILL, 'assets', 'reel.js'), 'utf8');
const pageFor = (data) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>AI Wrapped reel</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@500;800;900&family=Instrument+Serif:ital@0;1&display=swap">
<style>${css}</style></head><body>
<div id="stage"><canvas id="c" width="1080" height="1920"></canvas><div id="text"></div><div id="block"></div><div id="over"></div></div>
<script type="application/json" id="reel-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>${js}</script></body></html>
`;
const record = (page, mp4, musicOffset, stills) => {
  const rec = [path.join(HERE, 'record-reel.py'), page, mp4, '--fps', opt('--fps', '30')];
  if (opt('--music', null)) rec.push('--music', path.resolve(opt('--music')), '--music-offset', String(musicOffset));
  if (opt('--sfx-dir', null)) rec.push('--sfx-dir', path.resolve(opt('--sfx-dir')));
  if (stills) rec.push('--stills', path.resolve(stills));
  try { execFileSync('python3', rec, { stdio: 'inherit' }); }
  catch { console.error('The reel was not rendered. It needs Python Playwright with Chromium (pip install playwright && playwright install chromium) and ffmpeg.\nThe page itself is ready: open ' + page + '?play in a browser to watch it.'); process.exit(1); }
};

const story = opt('--story', null);
if (!story) {
  const page = out.replace(/\.mp4$/, '.html');
  fs.writeFileSync(page, pageFor(R));
  console.log('wrote', page);
  if (a.includes('--html-only')) process.exit(0);
  record(page, out, opt('--music-offset', '0'), opt('--stills', null));
} else {
  // one film per scene. Each takes the bed from the place its scene has in the full film, so the cuts stay on the beat.
  const len = Number(opt('--story-beats', '13')), dir = path.resolve(opt('--story-dir', path.join(path.dirname(out), 'stories')));
  fs.mkdirSync(dir, { recursive: true });
  let at = 8; // beats: the opening is 8, a section 6
  const scenes = [{ id: 'opening', name: 'opening', at: 0 }, ...beats.map((b) => { const s = { id: b.id, name: cards[b.card] ? b.id + '-card' : b.id, at }; at += cards[b.card] ? 6 : 7; return s; })];
  const wanted = scenes.map((s, i) => ({ ...s, nn: String(i + 1).padStart(2, '0') })).filter((s) => story === 'all' || story.split(',').includes(s.name));
  if (!wanted.length) { console.error('No scene called ' + story + '. Scenes: ' + scenes.map((s) => s.name).join(', ')); process.exit(1); }
  const music = opt('--music', null);
  const bed = music ? Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.resolve(music)]).toString()) : 0;
  for (const s of wanted) {
    const base = path.join(dir, `${s.nn}-${s.name}`), page = base + '.html';
    fs.writeFileSync(page, pageFor({ ...R, story: { id: s.id, beats: len } }));
    if (a.includes('--html-only')) { console.log('wrote', page); continue; }
    let off = Number(opt('--music-offset', '0')) + s.at * beat;
    while (bed && off + len * beat + 0.3 > bed && off >= 32 * beat) off -= 32 * beat; // near the end of the bed: go back whole phrases
    record(page, base + '.mp4', off.toFixed(3), opt('--stills', null) && path.join(opt('--stills'), `${s.nn}-${s.name}`));
  }
}
