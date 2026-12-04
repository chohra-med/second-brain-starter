// Turns a stats object (see stats.mjs) into the page: static HTML for every card, so the page reads with no script.
// The page script (assets/page.js) only adds the scroll story, the reveals and the count-ups.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');

const nf = new Intl.NumberFormat('en-US');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const int = (n) => nf.format(Math.round(n));
const usd = (n) => '$' + nf.format(Math.round(n));
const bigT = (n) => (n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(0) + 'K' : nf.format(Math.round(n)));
const bigH = (n) => bigT(n).replace(/([BMK])$/, '<small>$1</small>');
const pct = (x) => (x > 0 && x < 0.01 ? '<1%' : Math.round(x * 100) + '%');
const dateL = (s, o = { day: 'numeric', month: 'short' }) => new Date(s + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const monthL = (ym, o = { month: 'short' }) => new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const hh = (h) => String(h).padStart(2, '0') + ':00';
const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : w);
const pretty = (id) => {
  let m = id.match(/^claude-([a-z]+)-(\d+)-(\d+)(?:-\d+)?$/); if (m) return cap(m[1]) + ' ' + m[2] + '.' + m[3];
  m = id.match(/^claude-([a-z]+)-(\d+)$/); if (m) return cap(m[1]) + ' ' + m[2];
  m = id.match(/^gpt-([\d.]+)(?:-(.+))?$/); if (m) return 'GPT-' + m[1] + (m[2] ? ' ' + m[2].split('-').map(cap).join(' ') : '');
  m = id.match(/^gemini-(.+)$/); if (m) return 'Gemini ' + m[1].split('-').map((w) => (/^(x?high|medium|low)$/.test(w) ? w : cap(w))).join(' ');
  return id.replace(/^claude-/, '');
};
const count = (v, f, html) => `<span data-count="${v}" data-fmt="${f}">${html}</span>`;
const plural = (n, w) => `${int(n)} ${w}${Math.round(n) === 1 ? '' : 's'}`;

// Which months a number covers: the last 12 months of the period, each 2 (covered), 1 (part of the month) or 0 (no data),
// with one line of words. kind: 'any' (any evidence), 'tokens' (token counts), 'detailed' (full logs), 'typed' (prompt times).
export function coverOf(D, kind) {
  const cv = D.cover; if (!cv || !cv[kind]) return null;
  const months = cv.months.slice(-12), st = cv[kind].slice(-12), name = (m) => monthL(m);
  const runs = (keep) => { const out = []; let a = -1; for (let i = 0; i <= st.length; i++) { if (i < st.length && keep(st[i])) { if (a < 0) a = i; } else if (a >= 0) { out.push(a === i - 1 ? name(months[a]) : i - a === 2 ? `${name(months[a])}, ${name(months[i - 1])}` : `${name(months[a])} to ${name(months[i - 1])}`); a = -1; } } return out.join(', '); };
  const has = runs((s) => s > 0), none = runs((s) => s === 0);
  return { cells: months.map((m, i) => ({ l: name(m).slice(0, 1), s: st[i] })), has, none, part: st.some((s) => s === 1), text: has ? `Covers ${has}.${none ? ` No data: ${none}.` : ''}` : 'No data.' };
}
const coverHtml = (D, kind) => { const c = coverOf(D, kind); return c ? `<p class="cov" data-cov="${kind}"><span class="cs" aria-hidden="true">${c.cells.map((x) => `<i class="c${x.s}">${x.l}</i>`).join('')}</span><span>${esc(c.text)}${c.part ? ' Faint: part of the month.' : ''}</span></p>` : ''; };

// contour lines: four closed-ring families, drawn once and reused by every card
function contours() {
  let out = '';
  for (let s = 0; s < 4; s++) {
    let d = '';
    for (let i = 1; i <= 10; i++) {
      const pts = [];
      for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; const r = (6 + i * 8.6) * (1 + 0.16 * Math.sin(a * 3 + s * 1.7 + i * 0.28) + 0.09 * Math.sin(a * 5 + s * 2.9 - i * 0.2) + 0.05 * Math.cos(a * 2 + s)); pts.push([100 + r * Math.cos(a), 100 + r * Math.sin(a) * 0.86]); }
      const mid = (p, q) => [((p[0] + q[0]) / 2).toFixed(1), ((p[1] + q[1]) / 2).toFixed(1)];
      d += `M${mid(pts[39], pts[0]).join(' ')}`;
      for (let k = 0; k < 40; k++) d += `Q${pts[k][0].toFixed(1)} ${pts[k][1].toFixed(1)} ${mid(pts[k], pts[(k + 1) % 40]).join(' ')}`;
      d += 'Z';
    }
    out += `<symbol id="topo${s}" viewBox="0 0 200 200" overflow="visible"><path d="${d}"/></symbol>`;
  }
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${out}</svg>`;
}

export function render(D) {
  const css = fs.readFileSync(path.join(ASSETS, 'page.css'), 'utf8'), js = fs.readFileSync(path.join(ASSETS, 'page.js'), 'utf8');
  const head = `<title>AI Wrapped</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@500;800;900&family=Instrument+Serif:ital@0;1&display=swap">\n<style>\n${css}</style>\n`;
  const doc = (body) => ({ fragment: head + body, full: `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${head}</head>\n<body>\n${body}</body>\n</html>\n` });
  if (D.empty) return doc(`<main class="page"><section class="card h-mint"><p class="kick">AI Wrapped</p><p class="say">No usage logs were found on this machine.</p><div class="viz"><ul class="rows">${D.sources.map((s) => `<li class="off"><span class="n">${esc(s.label)}</span><span class="v">not found</span><span class="s">${esc(s.note)}</span></li>`).join('')}</ul></div><p class="fine">Run it again with <b>--sample</b> to see the page with invented numbers.</p></section></main>`);

  const P = D.period, yearWord = P.year ? String(P.year) : 'year';
  const cov = D.coverage, T = D.tokens, C = D.cost;
  const detailRange = `${dateL(D.firstDate)} to ${dateL(D.lastDate, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const fullYear = cov.months.every((m) => m.level === 'detailed');
  const fromLogs = ''; // which months a card covers is said by its own 12-month strip (opt.cov)
  const tokCov = coverOf(D, 'tokens'), est = cov.estDays > 0, typed = D.hour.unit === 'prompts', actKind = typed ? 'typed' : 'detailed';
  const estNote = est && D.earlier ? ` ${dateL(D.earlier.firstDate)} to ${dateL(D.earlier.lastDate)} comes from ${esc(D.earlier.label)}'s own day totals: its totals per model are exact, the split over days is by each day's share.` : '';
  const live = D.sources.filter((s) => s.calls > 0);
  const hues = ['mint', 'pink', 'lemon', 'sky', 'tang', 'lilac'];
  const cards = [];
  let idx = 0;
  const card = (id, name, hue, body, opt = {}) => {
    idx++;
    const n = cards.length;
    const bx = [-34, 30, -20, 26][n % 4], by = [-30, 6, 70, 90][n % 4], tx = [-10, -62, 14, -70][n % 4], ty = [58, 70, -40, 10][n % 4];
    cards.push({ id, name, html: `<section class="card h-${hue}${opt.cls ? ' ' + opt.cls : ''}" id="${id}" aria-label="${esc(name)}"><div class="blob" style="--bx:${bx}cqw;--by:${by}cqw" aria-hidden="true"></div><svg class="topo" style="--tx:${tx}cqw;--ty:${ty}cqw" viewBox="0 0 200 200" aria-hidden="true"><use href="#topo${n % 4}"/></svg><div class="top"><span>AI Wrapped <b>${esc(P.label)}</b></span><span>%%N%%</span></div>${body}${opt.cov ? coverHtml(D, opt.cov) : ''}${D.sample ? '<span class="tag">Sample data</span>' : ''}<span class="mark">Code Meet AI</span></section>` });
  };
  const r = (i) => `data-r style="--i:${i}"`;

  // ---- 1. the story (pinned): brain grows, tokens, tools, calendar
  const groups = live.length > 1 ? live.map((s) => ({ name: s.label, share: s.tokens, sub: `${pct(s.tokens / T.total)} of tokens` })) : D.models.top5.slice(0, 4).map((m) => ({ name: pretty(m.name), share: m.tokens, sub: `${pct(m.tokenShare)} of tokens` }));
  const calMonths = cov.months.slice(-12).map((m) => {
    const days = D.calendar.filter((c) => c.d.startsWith(m.month));
    const lead = +days[0].d.slice(8) - 1; // a period can start mid month
    const o = (new Date(m.month + '-01T12:00:00Z').getUTCDay() + 6) % 7;
    return { n: monthL(m.month), o: o + lead, k: days.map((c) => c.k || '-').join(''), l: days.map((c) => c.l).join('') };
  });
  const storyData = { sessions: D.sessions, tokens: T.total, activeDays: cov.activeDays, groups, months: calMonths };
  const toolWord = live.length > 1 ? `Across <em>${live.length} tools.</em>` : `Across <em>${D.models.count} models.</em>`;
  const story = `<div class="story"><section class="card h-mint in" id="start" aria-label="Start"><canvas aria-hidden="true"></canvas><div class="top"><span>AI Wrapped <b>${esc(P.label)}</b></span><span>Code Meet AI</span></div>
<p class="kick">Your ${esc(yearWord)} with AI, counted</p>
<div class="beats"><p class="beat">It started with <em>one session.</em></p><p class="beat">Then they kept <em>coming.</em></p><p class="beat">Every dot burned <em>tokens.</em></p><p class="beat">${toolWord}</p><p class="beat">This was your <em>${esc(yearWord)}.</em></p></div>
<div class="count"><b>1</b><span>session</span></div>
<div class="static"><div class="pair"><div class="tile"><b>${int(D.sessions)}</b><span>sessions</span></div><div class="tile"><b>${bigT(T.total)}</b><span>tokens</span></div><div class="tile"><b>${int(cov.activeDays)}</b><span>active days</span></div><div class="tile"><b>${live.length}</b><span>${live.length === 1 ? 'tool' : 'tools'} found</span></div></div><p class="fine">Read on this machine. Counts only, no prompts.</p></div>
<p class="hint">Scroll down</p>${D.sample ? '<span class="tag">Sample data</span>' : ''}</section></div>`;

  // ---- 2. the year: calendar and what kind of evidence each day has
  const kinds = { d: cov.months.reduce((s, m) => s + m.detailed, 0), s: cov.months.reduce((s, m) => s + m.totals, 0), p: cov.months.reduce((s, m) => s + m.prompts, 0) };
  const calHtml = calMonths.map((m, mi) => `<figure><figcaption><b>${m.n}</b><span>${cov.months.slice(-12)[mi].active}</span></figcaption><div class="g">${'<i class="x"></i>'.repeat(m.o)}${[...m.k].map((k, d) => `<i class="${k === '-' ? '' : k + ' l' + m.l[d]}" style="--j:${mi * 8 + d}"></i>`).join('')}</div></figure>`).join('');
  const gaps = [];
  if (cov.noLogMonths.length) gaps.push(`<b>Months with no logs: ${cov.noLogMonths.map((m) => monthL(m, { month: 'long' })).join(', ')}.</b> Nothing is filled in for them.`);
  const thin = cov.months.filter((m) => m.level !== 'detailed' && m.level !== 'none');
  if (thin.length) gaps.push(tokCov && tokCov.none ? `Token counts: ${tokCov.has}. None for ${tokCov.none}, where only prompt times are left, so those months count as active days and nothing more.` : `Every month has token counts.`);
  card('year', 'Your year', 'mint', `<p class="kick" ${r(0)}>Your ${esc(yearWord)}</p><p class="big" style="--fs:36cqw" ${r(1)}>${count(cov.activeDays, 'int', int(cov.activeDays))}</p><p class="say" ${r(2)}>days with AI, out of ${int(cov.periodDays)} so far.</p>
<div class="viz" ${r(3)}><div class="cal">${calHtml}</div><div class="key">${kinds.d ? `<span><i class="d"></i>Full logs, ${kinds.d} days</span>` : ''}${kinds.s ? `<span><i class="s"></i>Day totals only, ${kinds.s}</span>` : ''}${kinds.p ? `<span><i class="p"></i>Prompt times only, ${kinds.p}</span>` : ''}<span><i class="n"></i>Nothing logged</span></div></div>
<p class="fine" ${r(4)}>${gaps.length ? gaps.join(' ') : 'Every month of the period has full logs.'}</p>`, { cov: 'any' });

  // ---- 3. sessions
  const SC = D.sessionCount, scRows = SC ? SC.bySource : live.map((s) => ({ label: s.label, sessions: s.sessions, from: s.firstDate, to: s.lastDate }));
  const sessRows = scRows.map((s) => `<li><span class="n">${esc(s.label)}</span><span class="v">${int(s.sessions)}</span><span class="t"><i style="--v:${(s.sessions / Math.max(...scRows.map((x) => x.sessions))).toFixed(4)}"></i></span><span class="s">${dateL(s.from)} to ${dateL(s.to)}${s.basis === 'prompt-history' ? ', from your prompt history' : ''}</span></li>`).join('');
  const sharedLine = SC && SC.shared ? ` On the days both have, ${dateL(SC.shared.from)} to ${dateL(SC.shared.to)}: ${SC.shared.rows.map((x) => `${esc(x.label)} <b>${int(x.sessions)}</b>`).join(', ')}.` : '';
  const notCounted = SC && SC.logFiles > SC.total ? ` Not sessions: the runs agents started themselves, most of the ${int(SC.logFiles)} log files on disk.` : '';
  const extraSess = [D.prompts ? `You typed <b>${int(D.prompts.count)} prompts</b> into ${esc(D.prompts.label)} over ${int(D.prompts.days)} days this period.` : '', D.earlier && !(SC && SC.bySource.some((x) => x.basis === 'prompt-history')) ? `${esc(D.earlier.label)} kept day totals for ${dateL(D.earlier.firstDate)} to ${dateL(D.earlier.lastDate)}: ${int(D.earlier.sessions)} more sessions, not in the big number.` : ''].filter(Boolean).join(' ');
  card('sessions', 'Sessions', 'pink', `<p class="kick" ${r(0)}>Sessions</p><p class="big" style="--fs:${D.sessions >= 1000 ? 34 : 46}cqw" ${r(1)}>${count(D.sessions, 'int', int(D.sessions))}</p><p class="say" ${r(2)}>conversations you started yourself.</p>
<div class="viz" ${r(3)}><ul class="rows">${sessRows}</ul></div>
<p class="fine" ${r(4)}><b>Each tool covers only the dates under its name.</b>${sharedLine}${notCounted}${SC ? '' : ' ' + fromLogs + extraSess}</p>`, { cov: 'any' });

  // ---- 4. tokens
  const seg = [['cacheRead', 'Cache read', 'var(--pink)'], ['cacheWrite', 'Cache write', 'var(--lemon)'], ['output', 'Output', 'var(--sky)'], ['input', 'Fresh input', 'var(--tang)']];
  card('tokens', 'Tokens', 'lemon', `<p class="kick" ${r(0)}>Tokens</p><p class="big" style="--fs:36cqw" ${r(1)}>${count(T.total, 'big', bigH(T.total))}</p><p class="say" ${r(2)}>tokens in total. That is a lot of reading.</p>
<div class="viz" ${r(3)}><div class="stack" aria-hidden="true">${seg.map(([k, , c], j) => `<i style="--v:${(T[k] / T.total).toFixed(4)};--c:${c};--j:${j * 6}"></i>`).join('')}</div><ul class="legend">${seg.map(([k, n, c]) => `<li><em style="--c:${c}"></em><span>${n}</span><span>${bigT(T[k])} &middot; ${pct(T[k] / T.total)}</span></li>`).join('')}</ul></div>
<p class="fine" ${r(4)}>${pct(T.cacheRead / T.total)} of it was the model rereading what it already knew.${D.earlier && D.earlier.tokens ? ` ${bigT(D.earlier.tokens)} of the total is ${esc(D.earlier.label)}'s own count for ${dateL(D.earlier.firstDate)} to ${dateL(D.earlier.lastDate)}, cache included; the rest is read reply by reply.` : D.earlier ? ` Earlier day totals add ${bigT(D.earlier.ioTokens)} input and output tokens; their cache counts were not kept, so they stay out of the total.` : ''}</p>`, { cov: 'tokens' });

  // ---- 5. tools found
  const maxTok = Math.max(...D.sources.map((s) => s.tokens), 1);
  const toolRows = D.sources.map((s) => (s.calls ? `<li><span class="n">${esc(s.label)}</span><span class="v">${bigT(s.tokens)}</span><span class="t"><i style="--v:${(s.tokens / maxTok).toFixed(4)}"></i></span><span class="s">${(s.levels || []).filter((l) => l.kind === 'day-totals').map((l) => `${dateL(l.firstDate)} to ${dateL(l.lastDate)} day totals, `).join('')}${dateL(s.firstDate)} to ${dateL(s.lastDate)} &middot; ${int(s.calls)} replies</span></li>` : `<li class="off"><span class="n">${esc(s.label)}</span><span class="v">${s.status === 'not-installed' ? 'not found' : 'no token counts'}</span><span class="s">${esc(s.status === 'found' || s.status === 'partial' ? 'Logs found, but none with token counts inside this period.' : s.note)}</span></li>`)).join('');
  card('tools', 'Tools found', 'sky', `<p class="kick" ${r(0)}>Where it came from</p><p class="big" style="--fs:46cqw" ${r(1)}>${count(live.length, 'int', live.length)}</p><p class="say" ${r(2)}>${live.length === 1 ? 'tool with logs on this machine.' : 'tools with logs on this machine.'}</p>
<div class="viz" ${r(3)}><ul class="rows">${toolRows}</ul></div>
<p class="fine" ${r(4)}>Bars show tokens. Each tool is read from its own log folder, in place. Nothing leaves this machine.</p>`, { cov: 'tokens' });

  // ---- 6. hour
  const maxH = Math.max(...D.hour.byHour.map((h) => h.calls));
  card('hour', 'Your hour', 'tang', `<p class="kick" ${r(0)}>Your time slot</p><p class="big" style="--fs:36cqw" ${r(1)}>${hh(D.hour.top.hour)}</p><p class="say" ${r(2)}>is when you work with AI the most.</p>
<div class="viz" ${r(3)}><div class="bars" aria-hidden="true">${D.hour.byHour.map((h, i) => `<i class="${i === D.hour.top.hour ? 'on' : ''}" style="--v:${(h.calls / maxH).toFixed(3)};--j:${i}"></i>`).join('')}</div><div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div></div>
<p class="fine" ${r(4)}>${int(D.hour.top.calls)} ${typed ? 'prompts you typed' : 'model replies'} landed in that hour (${esc(D.tz)} time). ${pct(D.personality.nightShare)} came after 22:00.</p>`, { cov: actKind });

  // ---- 7. weekday
  const wdOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const wdv = (d) => (D.weekday.all[d] || { calls: 0 }).calls, maxW = Math.max(...wdOrder.map(wdv));
  card('weekday', 'Your weekday', 'lilac', `<p class="kick" ${r(0)}>Your day</p><p class="big word" style="--fs:${D.weekday.top.name.length > 7 ? 19 : 23}cqw" ${r(1)}>${D.weekday.top.name}</p><p class="say" ${r(2)}>is your busiest day. Rest is optional.</p>
<div class="viz" ${r(3)}><div class="bars wide" aria-hidden="true">${wdOrder.map((d, i) => `<i class="${d === D.weekday.top.name ? 'on' : ''}" style="--v:${(wdv(d) / maxW).toFixed(3)};--j:${i * 3}"></i>`).join('')}</div><div class="axis even">${wdOrder.map((d) => (d === D.weekday.top.name ? `<span><b>${d.slice(0, 3)}</b></span>` : `<span>${d.slice(0, 3)}</span>`)).join('')}</div></div>
<p class="fine" ${r(4)}>${int(D.weekday.top.calls)} ${typed ? 'prompts' : 'replies'} on ${D.weekday.top.name}s. ${pct(D.personality.weekendShare)} of the work fell on a weekend.</p>`, { cov: actKind });

  // ---- 8. month
  const mMax = Math.max(...cov.months.map((m) => m.tokens), 1), mShow = cov.months.slice(-12);
  card('month', 'Top month', 'pink', `<p class="kick" ${r(0)}>Top month</p><p class="big word" style="--fs:${monthL(D.month.top.month, { month: 'long' }).length > 7 ? 17 : 22}cqw" ${r(1)}>${monthL(D.month.top.month, { month: 'long' })}</p><p class="say" ${r(2)}>took <em>${D.month.top.est ? 'about ' : ''}${bigT(D.month.top.tokens)}</em> tokens.</p>
<div class="viz" ${r(3)}><div class="bars wide" aria-hidden="true">${mShow.map((m, i) => (m.tokenDays ? `<i class="${m.month === D.month.top.month ? 'on' : ''}" style="--v:${(m.tokens / mMax).toFixed(3)};--j:${i * 3}"></i>` : `<i class="nil"></i>`)).join('')}</div><div class="axis even">${mShow.map((m) => `<span>${monthL(m.month).slice(0, 1)}</span>`).join('')}</div></div>
<p class="fine" ${r(4)}>${D.month.top.est ? 'An estimate: the split of that month over its days is by share.' : `${int(D.month.top.calls)} replies in ${monthL(D.month.top.month, { month: 'long' })}.`}${D.month.other ? ` Next: ${monthL(D.month.other.key, { month: 'long' })} at ${D.month.other.est ? 'about ' : ''}${bigT(D.month.other.tokens)}${D.month.other.est ? ', from day totals' : ', from full logs'}.` : ''}${mShow.some((m) => !m.tokenDays) ? ' Dashed months have no token counts, so they have no bar.' : ''} The current month counts as it stands.</p>`, { cov: 'tokens' });

  // ---- 9. biggest day
  // one bar per day of the period (the last 366 at most); a day with no token counts has no bar
  const dayMap = new Map(D.daily.map((d) => [d.d, d])), dShow = D.calendar.slice(-366).map((c) => dayMap.get(c.d) || { d: c.d, t: 0, c: 0, n: 0 });
  const dMax = Math.max(...D.daily.map((d) => d.t));
  card('day', 'Biggest day', 'lemon', `<p class="kick" ${r(0)}>Biggest day</p><p class="big" style="--fs:34cqw" ${r(1)}>${dateL(D.day.top.date).replace(' ', '<br>')}</p><p class="say" ${r(2)}><em>${D.day.top.est ? 'about ' : ''}${bigT(D.day.top.tokens)}</em> tokens in one day.</p>
<div class="viz" ${r(3)}><div class="bars" style="gap:${dShow.length > 120 ? 0 : dShow.length > 60 ? 0.4 : 0.9}cqw" aria-hidden="true">${dShow.map((d, i) => `<i class="${d.d === D.day.top.date ? 'on' : ''}" style="--v:${(d.t / dMax).toFixed(3)};--j:${Math.round((i / dShow.length) * 30)}"></i>`).join('')}</div><div class="axis"><span>${dateL(dShow[0].d)}</span><span>tokens per day</span><span>${dateL(dShow[dShow.length - 1].d)}</span></div></div>
<p class="fine" ${r(4)}>${D.day.top.est ? `An estimate: that day's input and output (${bigT(D.day.top.io)}) are counted, its cache tokens are its share of the model's total.` : `${int(D.day.top.calls)} replies that day.`} Somebody had a plan.${D.day.other ? ` Biggest day ${D.day.other.est ? 'from day totals' : 'with full logs'}: ${dateL(D.day.other.key)}, ${D.day.other.est ? 'about ' : ''}${bigT(D.day.other.tokens)}.` : ''} One bar per day; no bar means no token counts.</p>`, { cov: 'tokens' });

  // ---- 10. streak
  const sN = D.streak.days, cols = sN > 60 ? 14 : 10, pad = Math.min(cols, (cols - (sN % cols)) % cols);
  card('streak', 'Longest streak', 'sky', `<p class="kick" ${r(0)}>Longest streak</p><p class="big" style="--fs:${sN > 99 ? 46 : 54}cqw" ${r(1)}>${count(sN, 'int', sN)}</p><p class="say" ${r(2)}>days in a row. Rest days are a rumour.</p>
<div class="viz" ${r(3)}><div class="dots" style="--cols:${cols}" aria-hidden="true">${Array.from({ length: Math.min(sN, 140) }, (_, i) => `<i style="--j:${i}"></i>`).join('')}${'<i class="o"></i>'.repeat(pad)}</div><div class="axis"><span>${dateL(D.streak.startDate)}</span><span>one dot, one day</span><span>${dateL(D.streak.endDate)}</span></div></div>
<p class="fine" ${r(4)}>${D.streak.running ? 'Still running as of ' + dateL(D.generated) + '.' : 'It ended on ' + dateL(D.streak.endDate) + '.'} A day counts when any tool logged anything, a typed prompt included.</p>`, { cov: 'any' });

  // ---- 11. top model
  const tm = D.models.top;
  card('model', 'Top model', 'mint', `<p class="kick" ${r(0)}>Top model</p><p class="big word" style="--fs:${pretty(tm.name).length > 11 ? 14 : 19}cqw" ${r(1)}>${esc(pretty(tm.name))}</p><p class="say" ${r(2)}><em>${pct(tm.tokenShare)}</em> of your tokens went through it.</p>
<div class="viz" ${r(3)}><div class="ring"><svg class="donut" viewBox="0 0 100 100" role="img" aria-label="${pct(tm.tokenShare)} of tokens"><circle class="bg" cx="50" cy="50" r="42"/><circle class="fg" cx="50" cy="50" r="42" style="--v:${tm.tokenShare.toFixed(4)}"/></svg><b>${count(tm.tokenShare * 100, 'pct', pct(tm.tokenShare))}</b></div></div>
<p class="fine" ${r(4)}>${tm.calls ? `${pct(tm.callShare)} of the replies in the full logs.` : 'Counted by the tool itself in its day totals.'}</p>`, { cov: 'tokens' });

  // ---- 12. top five
  card('models', 'Top five models', 'lilac', `<p class="kick" ${r(0)}>Your top ${Math.min(5, D.models.top5.length)} models</p><p class="say" style="margin-top:3cqw" ${r(1)}>${int(D.models.count)} models answered you. These did most of the talking.</p>
<div class="viz" ${r(2)}><ul class="rows">${D.models.top5.map((m, j) => `<li><span class="n">${j + 1}&ensp;${esc(pretty(m.name))}</span><span class="v">${pct(m.tokenShare)}</span><span class="t"><i style="--v:${(m.tokenShare / D.models.top5[0].tokenShare).toFixed(4)};--j:${j * 5}"></i></span><span class="s">${bigT(m.tokens)} tokens</span></li>`).join('')}</ul></div>
<p class="fine" ${r(3)}>Share is by tokens.</p>`, { cov: 'tokens' });

  // ---- 13. longest session
  const ls = D.longestSession, lsV = Math.min(1, ls.hours / 24);
  card('long', 'Longest session', 'tang', `<p class="kick" ${r(0)}>Longest session</p><p class="big" style="--fs:42cqw" ${r(1)}>${count(ls.hours, 'dec1', ls.hours.toFixed(1))}<small>h</small></p><p class="say" ${r(2)}>without a break longer than 30 minutes.</p>
<div class="viz" ${r(3)}><div class="cmp"><div><span><span>That stretch</span><span>${ls.hours.toFixed(1)} h</span></span><i style="--v:${lsV.toFixed(3)}"></i></div><div class="ghost"><span><span>A working day</span><span>8 h</span></span><i style="--v:${(8 / 24).toFixed(3)}"></i></div></div><div class="axis"><span>0 h</span><span>12 h</span><span>24 h</span></div></div>
<p class="fine" ${r(4)}>${int(ls.calls)} replies on ${dateL(ls.date)}. Your heaviest session by tokens moved ${bigT(D.biggestSession.tokens)} on ${dateL(D.biggestSession.date)}. Needs full logs, so earlier months cannot compete.</p>`, { cov: 'detailed' });

  // ---- 14. personality
  const pe = D.personality;
  const meter = (n, v, at) => `<div class="meter"><div><span>${n}</span><span>${pct(v)} &middot; needs ${pct(at)}</span></div><div class="t"><i style="--v:${Math.min(1, v).toFixed(3)}"></i><u style="--at:${at}"></u></div></div>`;
  card('you', 'Your AI personality', 'pink', `<p class="kick" ${r(0)}>Your AI personality</p><p class="big word" style="--fs:20cqw" ${r(1)}>${pe.label.replace(' ', '<br>')}</p><p class="say" ${r(2)}>${esc(pe.why)}</p>
<div class="viz" ${r(3)}>${meter('Night Owl, 22:00 to 05:00', pe.nightShare, 0.3)}${meter('Early Bird, 05:00 to 09:00', pe.morningShare, 0.25)}${meter('Weekend Warrior, Sat and Sun', pe.weekendShare, 0.4)}</div>
<p class="fine" ${r(4)}>The white mark is the share a label needs. Cross none of them and you are a Daylight Builder.${typed ? ' Shares are of the prompts you typed.' : ''}</p>`, { cov: actKind });

  // ---- 15 to 19. money. Everything here is an estimate at list prices, never a bill.
  const EST = 'Estimated at list prices, not a bill.';
  const planLine = C.plans.length ? ` You are on ${C.plans.map((p) => `${esc(p.plan)} for ${esc(p.source)}`).join(' and ')}, a flat subscription, so this is not what you paid.` : '';
  const unp = C.unpricedTokens ? ` ${pct(1 - C.pricedShareOfTokens)} of tokens came from models with no price in the table. Their price is unknown, so they are left out of the estimate: ${C.unpricedModels.slice(0, 5).map((m) => esc(pretty(m))).join(', ')}${C.unpricedModels.length > 5 ? ' and ' + (C.unpricedModels.length - 5) + ' more' : ''}.` : '';
  const asOf = C.pricesAsOf ? ` Price table dated ${esc(C.pricesAsOf)}.` : '';
  if (C.total > 0) {
    card('cost', 'Estimated cost', 'lemon', `<p class="kick" ${r(0)}>Estimated cost</p><p class="big" style="--fs:${C.total >= 1e5 ? 22 : C.total >= 1e4 ? 26 : 31}cqw" ${r(1)}>${count(C.total, 'usd', usd(C.total))}</p><p class="say" ${r(2)}>if every token had been paid for at list price.</p>
<div class="viz" ${r(3)}><div class="pair"><div class="tile"><b>${usd(C.total / (C.pricedDays || 1))}</b><span>per day, on ${int(C.pricedDays)} priced days</span></div><div class="tile"><b>${usd(C.total / (C.byMonth.length || 1))}</b><span>per month, over ${int(C.byMonth.length)} with token logs</span></div><div class="tile wide"><b>${pct(C.pricedShareOfTokens)}</b><span>of tokens have a list price</span><p>${EST}</p></div></div></div>
<p class="fine" ${r(4)}><b>${EST}</b>${planLine}${unp}${asOf}${est ? ' Cache writes in the day totals are priced at the 5 minute rate, the lower one.' : ''}</p>`, { cov: 'tokens' });

    // ---- if you paid per token: the same tokens at list prices against the subscriptions of the same months
    const V = C.value;
    if (V) {
      const vm = V.models.slice(0, 3), rest = V.models.slice(3), restCost = rest.reduce((n, m) => n + m.cost, 0), restTok = rest.reduce((n, m) => n + m.tokens, 0);
      const vRows = vm.map((m) => ({ n: pretty(m.name), t: m.tokens, c: m.cost })).concat(rest.length ? [{ n: plural(rest.length, 'more model'), t: restTok, c: restCost }] : []);
      card('value', 'If you paid per token', 'pink', `<p class="kick" ${r(0)}>If you paid per token</p><p class="big" style="--fs:${V.multiple >= 100 ? 26 : 31}cqw" ${r(1)}>${count(V.multiple, 'dec1', V.multiple.toFixed(1))}<small>x</small></p><p class="say" ${r(2)}>what the subscriptions cost.${V.multiple >= 1.5 ? ' <em>Worth it.</em>' : ''}</p>
<div class="viz" ${r(3)}><ul class="rows">${vRows.map((m, j) => `<li><span class="n">${esc(m.n)}</span><span class="v">${bigT(m.t)} &middot; ${usd(m.c)}</span><span class="t"><i style="--v:${(m.c / Math.max(...vRows.map((x) => x.c))).toFixed(4)};--j:${j * 5}"></i></span></li>`).join('')}</ul>
<div class="cmp" style="gap:2.2cqw"><div class="ghost"><span><span>Paid per token, list prices</span><span>${usd(V.estimate)}</span></span><i style="--v:1;height:4.6cqw"></i></div><div><span><span>Subscriptions, same months</span><span>${usd(V.paid)}</span></span><i style="--v:${Math.max(0.012, V.paid / V.estimate).toFixed(4)};height:4.6cqw"></i></div></div></div>
<p class="fine" ${r(4)}><b>${EST}</b> One full month of plan list price per month with token counts: ${V.rows.map((p) => `${esc(p.plan)} ${p.months} x $${int(p.perMonth)}`).join(', ')}.${V.assumptions.length ? ' Plan tiers assumed.' : ''}${V.excluded.length ? ` Left out: ${V.excluded.map(esc).join(', ')}, no plan in its logs.` : ''}</p>`, { cov: 'tokens' });
    }

    card('cost-model', 'Cost by model', 'sky', `<p class="kick" ${r(0)}>Cost by model</p><p class="big word" style="--fs:${pretty(C.byModel[0].name).length > 11 ? 14 : 19}cqw" ${r(1)}>${esc(pretty(C.byModel[0].name))}</p><p class="say" ${r(2)}>took <em>${pct(C.byModel[0].cost / C.total)}</em> of the estimate.</p>
<div class="viz" ${r(3)}><ul class="rows">${C.byModel.slice(0, 6).map((m, j) => `<li><span class="n">${esc(pretty(m.name))}</span><span class="v">${usd(m.cost)}</span><span class="t"><i style="--v:${(m.cost / C.byModel[0].cost).toFixed(4)};--j:${j * 5}"></i></span></li>`).join('')}</ul></div>
<p class="fine" ${r(4)}><b>${EST}</b> Only models in the price table are listed.${asOf}</p>`, { cov: 'tokens' });

    const cmMax = Math.max(...C.byMonth.map((m) => m.cost), 1), cmTop = C.byMonth.slice().sort((a, b) => b.cost - a.cost)[0], cm = C.byMonth.filter((m) => m.cost >= 0.5).slice(-12);
    card('cost-month', 'Cost by month', 'tang', `<p class="kick" ${r(0)}>Cost by month</p><p class="big" style="--fs:${cmTop.cost >= 1e4 ? 26 : 31}cqw" ${r(1)}>${count(cmTop.cost, 'usd', usd(cmTop.cost))}</p><p class="say" ${r(2)}>in <em>${monthL(cmTop.month, { month: 'long' })}</em>, the priciest month.</p>
<div class="viz" ${r(3)}><div class="bars wide" style="${cm.length < 5 ? 'padding:0 ' + (5 - cm.length) * 8 + 'cqw' : ''}" aria-hidden="true">${cm.map((m, i) => `<i class="${m.month === cmTop.month ? 'on' : ''}" style="--v:${(m.cost / cmMax).toFixed(3)};--j:${i * 3}"></i>`).join('')}</div><div class="axis even" style="${cm.length < 5 ? 'padding:0 ' + (5 - cm.length) * 8 + 'cqw' : ''}">${cm.map((m) => `<span>${cm.length > 6 ? monthL(m.month).slice(0, 1) : monthL(m.month) + '<br><b>' + usd(m.cost) + '</b>'}</span>`).join('')}</div></div>
<p class="fine" ${r(4)}><b>${EST}</b> Only months with priced token counts appear.${estNote} The current month counts as it stands.</p>`, { cov: 'tokens' });

    const cdMax = Math.max(...D.daily.map((d) => d.c), 0.01);
    card('cost-peak', 'Most expensive day', 'pink', `<p class="kick" ${r(0)}>Most expensive day</p><p class="big" style="--fs:${C.topDay.cost >= 1e4 ? 26 : 31}cqw" ${r(1)}>${count(C.topDay.cost, 'usd', usd(C.topDay.cost))}</p><p class="say" ${r(2)}>on <em>${dateL(C.topDay.date, { day: 'numeric', month: 'long' })}</em>. A big day at the office.</p>
<div class="viz" ${r(3)}><div class="bars" style="gap:${dShow.length > 120 ? 0 : dShow.length > 60 ? 0.4 : 0.9}cqw;max-height:36cqw" aria-hidden="true">${dShow.map((d, i) => `<i class="${d.d === C.topDay.date ? 'on' : ''}" style="--v:${(d.c / cdMax).toFixed(3)};--j:${Math.round((i / dShow.length) * 30)}"></i>`).join('')}</div><div class="axis"><span>${dateL(dShow[0].d)}</span><span>estimate per day</span><span>${dateL(dShow[dShow.length - 1].d)}</span></div>
<div class="pair"><div class="tile wide"><b>${C.topSession.cost >= 100 ? usd(C.topSession.cost) : '$' + C.topSession.cost.toFixed(2)}</b><span>most expensive session</span><p>${dateL(C.topSession.date)} &middot; ${int(C.topSession.calls)} replies &middot; ${bigT(C.topSession.tokens)} tokens</p></div></div></div>
<p class="fine" ${r(4)}><b>${EST}</b> ${C.topDay.est ? `About ${bigT(C.topDay.tokens)} tokens on the top day, a day from the day totals, so its cache share is an estimate.` : `${int(C.topDay.calls)} replies and ${bigT(C.topDay.tokens)} tokens on the top day.`} The most expensive session needs full logs.</p>`, { cov: 'tokens' });

    const k = C.cache;
    card('cache', 'What the cache saved', 'mint', `<p class="kick" ${r(0)}>What the cache saved</p><p class="big" style="--fs:${k.saved >= 1e5 ? 22 : k.saved >= 1e4 ? 26 : 31}cqw" ${r(1)}>${count(k.saved, 'usd', usd(k.saved))}</p><p class="say" ${r(2)}>less than paying full input price for every reread.</p>
<div class="viz" ${r(3)}><div class="cmp"><div class="ghost"><span><span>With no cache</span><span>${usd(k.withoutCache)}</span></span><i style="--v:1"></i></div><div><span><span>With the cache</span><span>${usd(k.withCache)}</span></span><i style="--v:${(k.withCache / k.withoutCache).toFixed(4)}"></i></div></div><p class="call"><b>${(k.withoutCache / k.withCache).toFixed(1)}x</b> cheaper than the same tokens uncached</p></div>
<p class="fine" ${r(4)}><b>${EST}</b> The no-cache figure prices every cached read and cache write as fresh input, for the priced models only.</p>`, { cov: 'tokens' });
  }

  // ---- last. summary
  const tile = (v, l, w) => `<div class="tile${w ? ' wide' : ''}"><b>${v}</b><span>${l}</span></div>`;
  card('summary', 'Summary', 'cream', `<p class="kick" ${r(0)}>The short version</p><p class="say" style="margin-top:3cqw;font-size:11cqw" ${r(1)}>Your <em>${esc(yearWord)}</em> with AI.</p>
<div class="viz" ${r(2)}><div class="sum">${tile(int(cov.activeDays), 'active days')}${tile(D.streak.days + ' days', 'longest streak')}${tile(int(D.sessions), 'sessions')}${tile(bigT(T.total), 'tokens')}${tile(hh(D.hour.top.hour), 'top hour')}${tile(D.weekday.top.name, 'top weekday')}${tile(esc(pretty(tm.name)), 'top model')}${tile(ls.hours.toFixed(1) + ' h', 'longest stretch')}${C.total > 0 ? tile(usd(C.total), 'estimated at list prices, not a bill') + tile(usd(C.cache.saved), 'kept by the cache') : ''}${tile(esc(pe.label), 'personality', true)}</div></div>
<p class="fine" ${r(3)}>${live.map((s) => esc(s.label)).join(', ')}. Tokens and cost: ${tokCov ? esc(tokCov.has) + (tokCov.none ? ', none for ' + esc(tokCov.none) : '') : esc(detailRange)}. Days, sessions and hours: the whole period. Counts only, no prompts. Made with AI Wrapped by Code Meet AI.</p>`);

  const total = cards.length + 1;
  const body = cards.map((c, i) => c.html.replace('%%N%%', `${String(i + 2).padStart(2, '0')} / ${String(total).padStart(2, '0')}`)).join('\n');
  const nav = [{ id: 'start', name: 'Start' }, ...cards].map((c) => `<li><a href="#${c.id}">${esc(c.name)}</a></li>`).join('');
  const src = D.sources.map((s) => `<li><b>${esc(s.label)}</b>${s.calls ? `${dateL(s.firstDate)} to ${dateL(s.lastDate)}, full logs` : s.status === 'not-installed' ? 'not found on this machine' : 'no token counts in this period'}</li>`).join('');
  const rails = `<aside class="rail l" aria-label="Sections"><h2>AI Wrapped</h2><p>${esc(P.label)}, read from the logs on this machine.</p><ol>${nav}</ol></aside><aside class="rail r" aria-label="Sources"><h3>Tools found</h3><ul>${src}</ul><p>${D.sample ? 'Sample data, not real logs.' : 'Counts only. No prompts, paths or names.'}</p></aside>`;
  return doc(`${contours()}<div class="stream" aria-hidden="true"></div>${rails}\n<main class="page">\n${story}\n${body}\n</main>\n<script id="story-data" type="application/json">${JSON.stringify(storyData).replace(/</g, '\\u003c')}</script>\n<script>\n${js}</script>\n`);
}
