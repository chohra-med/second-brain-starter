#!/usr/bin/env node
// render-page.mjs: reads one usage.json (from view-usage.mjs --json) and writes one self-contained HTML page.
// Node 22+, standard library only. No network, no child processes. It reads only --in and --theme-css and
// writes only --out. Deterministic: the same input gives the same bytes (the only date is meta.generatedAt).
// Every string from the JSON is escaped before it enters the HTML; every missing key hides its chart.
//
// usage: node render-page.mjs --in <usage.json> --out <file.html> [--theme-css <file>] [--title TEXT]
// Exit codes: 0 written; 1 the usage JSON cannot be read or parsed, or the output cannot be written;
//             2 wrong use (one line on stderr, nothing written).

import fs from 'node:fs';

const USAGE = 'usage: node render-page.mjs --in <usage.json> --out <file.html> [--theme-css <file>] [--title TEXT]';
const FLAGS = new Set(['in', 'out', 'theme-css', 'title']);

function wrongUse(msg) {
  process.stderr.write('render-page: ' + msg + '\n');
  process.exit(2);
}

// ---------- arguments ----------
const argv = process.argv.slice(2);
if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) {
  process.stdout.write(USAGE + '\n');
  process.exit(0);
}
const opts = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) wrongUse('unexpected argument. ' + USAGE);
  const name = a.slice(2);
  if (!FLAGS.has(name)) wrongUse('unknown flag --' + name.slice(0, 40) + '. ' + USAGE);
  if (Object.prototype.hasOwnProperty.call(opts, name)) wrongUse('flag --' + name + ' given twice');
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) wrongUse('flag --' + name + ' needs a value');
  opts[name] = v;
  i++;
}
if (!opts.in || !opts.out) wrongUse('--in and --out are required. ' + USAGE);
const TITLE = opts.title !== undefined ? opts.title.trim() : 'Usage review';
if (TITLE === '' || TITLE.length > 80) wrongUse('--title must be 1 to 80 characters');

// ---------- inputs ----------
let data;
try {
  data = JSON.parse(fs.readFileSync(opts.in, 'utf8'));
} catch (e) {
  process.stderr.write('render-page: cannot read the usage JSON (' + (e && e.code ? e.code : 'invalid JSON') + ')\n');
  process.exit(1);
}

let themeCss = '';
let themeSlug = null;
if (opts['theme-css'] !== undefined) {
  let raw;
  try {
    raw = fs.readFileSync(opts['theme-css'], 'utf8');
  } catch (e) {
    process.stderr.write('render-page: cannot read the --theme-css file (' + (e && e.code ? e.code : 'unreadable') + ')\n');
    process.exit(1);
  }
  themeCss = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n').trim();
  const m = themeCss.match(/data-astryx-theme="([A-Za-z0-9_-]{1,40})"/);
  if (!m) wrongUse('--theme-css has no data-astryx-theme selector');
  themeSlug = m[1];
  // A theme only sets colours, type and spacing. Anything that would load or inject is refused.
  if (/@import|url\s*\(|https?:|[<>]|\\0/i.test(themeCss)) {
    wrongUse('--theme-css holds @import, url(), an http address or a < or > character; refused');
  }
}

// ---------- helpers ----------
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const num = (x) => (isNum(x) ? x : null);
const arr = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const str = (x) => (typeof x === 'string' ? x : isNum(x) || typeof x === 'boolean' ? String(x) : '');

// Escape everything from the JSON. Web addresses are defanged so the page never names one.
function esc(v) {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/https?:\/\//gi, (m) => m.replace(/tt/i, 'xx'));
}
const grp = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const fmtInt = (x) => (isNum(x) ? (x < 0 ? '-' : '') + grp(Math.abs(x)) : 'n/a');
// a saving above zero that rounds to $0.00 reads 'under $0.01', not '$0.00'
function fmtSaving(x) {
  if (isNum(x) && x > 0 && x < 0.005) return 'under $0.01';
  return fmtUsd(x);
}
function fmtUsd(x) {
  if (!isNum(x)) return 'not priced';
  const [i, f] = Math.abs(x).toFixed(2).split('.');
  return (x < 0 ? '-' : '') + '$' + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + f;
}
const fmtPct = (x) => (isNum(x) ? (x * 100).toFixed(1) + '%' : 'n/a');
function fmtCompact(x) {
  if (!isNum(x)) return 'n/a';
  const a = Math.abs(x);
  if (a >= 1e9) return (x / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (x / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (x / 1e3).toFixed(0) + 'k';
  return String(Math.round(x));
}
const dayOf = (s) => str(s).slice(0, 10);
const minOf = (s) => str(s).slice(0, 16).replace('T', ' ');
const cell = (v) => esc(v);
function valueText(v) {
  if (v === null || v === undefined) return 'n/a';
  if (isNum(v)) return Number.isInteger(v) ? fmtInt(v) : v.toFixed(2);
  if (typeof v === 'string' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? '' : String(x))).filter(Boolean).join(', ');
  return Object.entries(obj(v))
    .map(([k, x]) => k + ' ' + (typeof x === 'object' ? '' : String(x)))
    .join('; ');
}

let uidN = 0;
const uid = (p) => p + (++uidN);

// ---------- default tokens (neutral; a --theme-css file overrides them) ----------
const DEFAULT_TOKENS = `
:root {
  color-scheme: light dark;
  --color-background-surface: #ffffff;
  --color-text-primary: #111111;
  --color-border: rgba(0, 0, 0, 0.14);
  --page-ground: #f4f5f7;
  --page-quiet: #e8eaee;
  --page-input-focus: #fff8e1;
  --page-text-secondary: #4b5058;
  --page-accent-fill: #2f6fb0;
  --page-accent-text: #1f5a96;
  --page-on-accent: #ffffff;
  --page-accent-soft: #e4eef9;
  --page-sage: #5f8a76;
  --page-sage-text: #3f6654;
  --page-control-border: #6b7280;
  --page-focus-ring: #1f5a96;
  --page-backdrop: rgba(0, 0, 0, 0.45);
  --page-status-you-text: #7a4a00;
  --page-status-you-fill: #fff1cc;
  --page-status-wait-text: #111111;
  --page-status-wait-fill: #eceef2;
  --page-status-prog-text: #2f5f57;
  --page-status-prog-fill: #dff0ec;
  --page-status-todo-text: #4b5058;
  --page-status-todo-fill: #ffffff;
  --page-status-done-text: #1e5b2e;
  --page-status-done-fill: #dcf3e1;
  --page-status-block-text: #8a1c1c;
  --page-status-block-fill: #fbdcdc;
  --page-shadow-rgb: 0, 0, 0;
  --font-family-body: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --page-font-heading: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --page-font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --page-text-xs: 0.75rem;
  --page-text-s: 0.875rem;
  --page-text-m: 1rem;
  --page-text-l: 1.125rem;
  --page-text-xl: 1.5rem;
  --page-text-2xl: 1.875rem;
  --page-line-height: 1.5;
  --radius-inner: 4px;
  --radius-element: 8px;
  --radius-container: 12px;
  --page-radius-pill: 999px;
  --spacing-1: 4px;
  --page-target-min: 40px;
  --page-measure: 68rem;
  --shadow-low: 0 1px 2px rgba(var(--page-shadow-rgb), 0.12);
  --shadow-med: 0 4px 12px rgba(var(--page-shadow-rgb), 0.16);
  --shadow-high: 0 12px 32px rgba(var(--page-shadow-rgb), 0.24);
  --page-series-1: var(--page-accent-fill);
  --page-series-2: var(--page-sage);
  --page-series-3: var(--page-text-secondary);
  --page-series-4: var(--color-text-primary);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --color-background-surface: #111111;
    --color-text-primary: #ffffff;
    --color-border: rgba(255, 255, 255, 0.14);
    --page-ground: #1c1d20;
    --page-quiet: #2b2d31;
    --page-input-focus: #2b2d31;
    --page-text-secondary: #c2c6cc;
    --page-accent-fill: #6fa6e0;
    --page-accent-text: #9cc4ec;
    --page-on-accent: #0d0d0d;
    --page-accent-soft: #1f2b3a;
    --page-sage: #8fb3a1;
    --page-sage-text: #a9cbbb;
    --page-control-border: #9aa1ab;
    --page-focus-ring: #9cc4ec;
    --page-backdrop: rgba(0, 0, 0, 0.65);
    --page-status-you-text: #f5b041;
    --page-status-you-fill: #3b2a0d;
    --page-status-wait-text: #ffffff;
    --page-status-wait-fill: #2e3035;
    --page-status-prog-text: #9fd2c4;
    --page-status-prog-fill: #1f2d29;
    --page-status-todo-text: #c2c6cc;
    --page-status-todo-fill: #111111;
    --page-status-done-text: #7fd08a;
    --page-status-done-fill: #1d3322;
    --page-status-block-text: #ff8a8a;
    --page-status-block-fill: #3a1818;
    --page-shadow-rgb: 0, 0, 0;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --color-background-surface: #111111;
  --color-text-primary: #ffffff;
  --color-border: rgba(255, 255, 255, 0.14);
  --page-ground: #1c1d20;
  --page-quiet: #2b2d31;
  --page-input-focus: #2b2d31;
  --page-text-secondary: #c2c6cc;
  --page-accent-fill: #6fa6e0;
  --page-accent-text: #9cc4ec;
  --page-on-accent: #0d0d0d;
  --page-accent-soft: #1f2b3a;
  --page-sage: #8fb3a1;
  --page-sage-text: #a9cbbb;
  --page-control-border: #9aa1ab;
  --page-focus-ring: #9cc4ec;
  --page-backdrop: rgba(0, 0, 0, 0.65);
  --page-status-you-text: #f5b041;
  --page-status-you-fill: #3b2a0d;
  --page-status-wait-text: #ffffff;
  --page-status-wait-fill: #2e3035;
  --page-status-prog-text: #9fd2c4;
  --page-status-prog-fill: #1f2d29;
  --page-status-todo-text: #c2c6cc;
  --page-status-todo-fill: #111111;
  --page-status-done-text: #7fd08a;
  --page-status-done-fill: #1d3322;
  --page-status-block-text: #ff8a8a;
  --page-status-block-fill: #3a1818;
}
`;

// ---------- page CSS (only var() values; no colour literal) ----------
const PAGE_CSS = `
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--page-ground); color: var(--color-text-primary); font-family: var(--font-family-body); font-size: var(--page-text-m); line-height: var(--page-line-height); overflow-x: hidden; }
h1, h2, h3, h4 { font-family: var(--page-font-heading); line-height: 1.25; margin: 0; }
h1 { font-size: var(--page-text-2xl); font-weight: 700; }
h2 { font-size: var(--page-text-xl); font-weight: 700; margin: calc(var(--spacing-1) * 10) 0 calc(var(--spacing-1) * 3); }
h3 { font-size: var(--page-text-l); font-weight: 600; margin: 0 0 calc(var(--spacing-1) * 1); }
h4 { font-size: var(--page-text-s); font-weight: 700; margin: calc(var(--spacing-1) * 3) 0 calc(var(--spacing-1) * 1); }
p { margin: 0 0 calc(var(--spacing-1) * 2); }
ul, ol { margin: 0 0 calc(var(--spacing-1) * 2); padding-left: calc(var(--spacing-1) * 5); }
li { margin-bottom: calc(var(--spacing-1) * 1); }
a { color: var(--page-accent-text); }
code, pre { font-family: var(--page-font-mono); font-size: var(--page-text-s); }
button, select, textarea { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--page-focus-ring); outline-offset: 2px; }
.wrap { max-width: var(--page-measure); margin: 0 auto; padding: calc(var(--spacing-1) * 4) calc(var(--spacing-1) * 4) calc(var(--spacing-1) * 16); }
.muted, .reading, .ct-sub { color: var(--page-text-secondary); }
.small { font-size: var(--page-text-s); }
.num { text-align: right; font-variant-numeric: tabular-nums; }
header.top { padding: calc(var(--spacing-1) * 4) 0 calc(var(--spacing-1) * 2); }
header.top p { color: var(--page-text-secondary); font-size: var(--page-text-s); margin: calc(var(--spacing-1) * 1) 0 0; }
.card { background: var(--color-background-surface); border: 1px solid var(--color-border); border-radius: var(--radius-container); box-shadow: var(--shadow-low); padding: calc(var(--spacing-1) * 4); margin: 0 0 calc(var(--spacing-1) * 4); min-width: 0; }
.answer .card { box-shadow: var(--shadow-med); }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); gap: calc(var(--spacing-1) * 3); margin: calc(var(--spacing-1) * 4) 0; }
.tile { background: var(--color-background-surface); border: 1px solid var(--color-border); border-radius: var(--radius-container); padding: calc(var(--spacing-1) * 3); min-width: 0; }
.tile .v { font-size: var(--page-text-xl); font-weight: 700; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.tile .k { font-size: var(--page-text-xs); color: var(--page-text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
.tag { display: inline-block; border-radius: var(--page-radius-pill); padding: 0 calc(var(--spacing-1) * 2); margin: 0 calc(var(--spacing-1) * 1) calc(var(--spacing-1) * 1) 0; font-size: var(--page-text-xs); font-weight: 600; border: 1px solid var(--color-border); color: var(--page-text-secondary); }
.tag-you { background: var(--page-status-you-fill); color: var(--page-status-you-text); border-color: var(--page-status-you-text); }
.tag-safe { color: var(--color-text-primary); }
.tag-block { background: var(--page-status-block-fill); color: var(--page-status-block-text); }
.btn { min-height: var(--page-target-min); min-width: var(--page-target-min); padding: calc(var(--spacing-1) * 2) calc(var(--spacing-1) * 4); border: 1px solid var(--page-control-border); border-radius: var(--radius-element); background: var(--color-background-surface); color: var(--color-text-primary); cursor: pointer; }
.btn[aria-pressed="true"] { background: var(--page-accent-fill); color: var(--page-on-accent); border-color: var(--page-accent-fill); }
.btn-primary { background: var(--page-accent-fill); color: var(--page-on-accent); border-color: var(--page-accent-fill); }
.choice { display: flex; flex-wrap: wrap; align-items: center; gap: calc(var(--spacing-1) * 2); margin-top: calc(var(--spacing-1) * 3); }
.vu-state { font-size: var(--page-text-s); color: var(--page-text-secondary); }
.copybox { background: var(--page-quiet); border-radius: var(--radius-element); padding: calc(var(--spacing-1) * 3); margin: calc(var(--spacing-1) * 1) 0 calc(var(--spacing-1) * 2); }
.copybox p { margin: 0 0 calc(var(--spacing-1) * 2); overflow-wrap: anywhere; font-family: var(--page-font-mono); font-size: var(--page-text-s); white-space: pre-wrap; }
.finding .saving { font-size: var(--page-text-m); }
dl.ev { display: grid; grid-template-columns: minmax(7rem, max-content) 1fr; gap: calc(var(--spacing-1) * 1) calc(var(--spacing-1) * 3); margin: 0 0 calc(var(--spacing-1) * 2); font-size: var(--page-text-s); }
dl.ev dt { color: var(--page-text-secondary); overflow-wrap: anywhere; }
dl.ev dd { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
details { margin: 0 0 calc(var(--spacing-1) * 3); }
details > summary { cursor: pointer; min-height: var(--page-target-min); display: flex; align-items: center; font-weight: 600; }
.alt table, .tbl table, .fallback table { font-size: var(--page-text-s); }
.tbl { overflow-x: auto; -webkit-overflow-scrolling: touch; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: calc(var(--spacing-1) * 1) calc(var(--spacing-1) * 2); border-bottom: 1px solid var(--color-border); vertical-align: top; overflow-wrap: anywhere; }
th { color: var(--page-text-secondary); font-weight: 600; }
td.num, th.num { text-align: right; }
/* Phone width: each chart keeps a 600px drawing, so its 12-13px labels stay readable; only the chart's own wrapper scrolls sideways, never the page. */
.chart-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; max-width: 100%; }
svg.chart { display: block; width: 100%; min-width: 600px; height: auto; }
.caveat { color: var(--page-text-secondary); border-left: 3px solid var(--page-control-border); padding-left: calc(var(--spacing-1) * 2); font-size: var(--page-text-s); }
.group-h { font-size: var(--page-text-s); text-transform: uppercase; letter-spacing: 0.04em; color: var(--page-text-secondary); margin: calc(var(--spacing-1) * 6) 0 calc(var(--spacing-1) * 2); }
details.about { margin-top: calc(var(--spacing-1) * 10); }
.ct { font-size: 13px; fill: var(--color-text-primary); }
.cs { font-size: 12px; fill: var(--page-text-secondary); }
.ctitle { font-size: 14px; font-weight: 600; fill: var(--color-text-primary); }
.grid { stroke: var(--color-border); stroke-width: 1; }
.axis { stroke: var(--page-text-secondary); stroke-width: 1; }
.marker { stroke: var(--color-text-primary); stroke-width: 2; stroke-dasharray: 6 4; }
.k1 { fill: var(--page-series-1); stroke: var(--page-series-1); }
.k2 { fill: var(--page-series-2); stroke: var(--page-series-2); }
.k3 { fill: var(--page-series-3); stroke: var(--page-series-3); }
.k4 { fill: var(--page-series-4); stroke: var(--page-series-4); }
.kmain { fill: var(--page-accent-fill); }
.kmuted { fill: var(--page-quiet); stroke: var(--page-control-border); }
.area { fill: var(--page-accent-soft); }
.line { fill: none; stroke: var(--page-accent-fill); stroke-width: 2; }
.dot { fill: var(--page-accent-fill); fill-opacity: 0.55; stroke: var(--color-text-primary); stroke-width: 1; }
.empty { border-style: dashed; }
.note-box { border: 1px solid var(--color-border); border-radius: var(--radius-container); background: var(--color-background-surface); padding: calc(var(--spacing-1) * 4); margin-top: calc(var(--spacing-1) * 10); }
.note-box label { display: block; font-weight: 600; margin: calc(var(--spacing-1) * 2) 0 calc(var(--spacing-1) * 1); }
.note-box select, .note-box textarea { width: 100%; min-height: var(--page-target-min); border: 1px solid var(--page-control-border); border-radius: var(--radius-element); background: var(--color-background-surface); padding: calc(var(--spacing-1) * 2); }
.note-box textarea { min-height: 6rem; }
.note-box ol { list-style: none; padding: 0; }
.note-box li { border-top: 1px solid var(--color-border); padding: calc(var(--spacing-1) * 2) 0; overflow-wrap: anywhere; }
.row-actions { display: flex; flex-wrap: wrap; gap: calc(var(--spacing-1) * 2); align-items: center; margin: calc(var(--spacing-1) * 2) 0; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 480px) {
  .wrap { padding-left: calc(var(--spacing-1) * 4); padding-right: calc(var(--spacing-1) * 4); }
  .card { padding: calc(var(--spacing-1) * 3); }
  dl.ev { grid-template-columns: 1fr; }
}
`;

// ---------- page script (copy, choices, notes; no network) ----------
const PAGE_SCRIPT = `
(function () {
  var KEY = window.VU_KEY;
  var NKEY = window.VU_NOTES_KEY;
  function say(btn, msg) {
    var o = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', o);
    btn.textContent = msg;
    setTimeout(function () { btn.textContent = o; }, 1600);
  }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function copyRich(html, text, btn) {
    function fallback() {
      var ok = false, ta;
      try {
        ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.position = 'absolute'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) { ok = false; }
      say(btn, ok ? 'Copied' : 'Copy failed: select the text and press Cmd+C');
    }
    try {
      if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' })
        })]).then(function () { say(btn, 'Copied'); }, fallback);
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { say(btn, 'Copied'); }, fallback);
      } else { fallback(); }
    } catch (e) { fallback(); }
  }
  document.querySelectorAll('button[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var el = document.getElementById(b.getAttribute('data-copy'));
      if (!el) { say(b, 'Nothing to copy'); return; }
      var text = (el.textContent || '').trim();
      var html = el.hasAttribute('data-plain') ? '<pre>' + esc(text) + '</pre>' : el.innerHTML;
      copyRich(html, text, b);
    });
  });

  function getChoice(id) { try { return localStorage.getItem(KEY + '|' + id) || ''; } catch (e) { return ''; } }
  function setChoice(id, v) { try { if (v) localStorage.setItem(KEY + '|' + id, v); else localStorage.removeItem(KEY + '|' + id); } catch (e) { /* the page works without storage */ } }
  function refresh() {
    var lines = [];
    document.querySelectorAll('[data-finding]').forEach(function (card) {
      var id = card.getAttribute('data-finding');
      var c = getChoice(id);
      var label = c || 'No choice yet';
      card.querySelectorAll('.vu-choice').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-choice') === c));
      });
      var st = card.querySelector('.vu-state');
      if (st) st.textContent = 'Choice: ' + label;
      lines.push(id + ' | ' + card.getAttribute('data-title') + ' | ' + label);
    });
    var pre = document.getElementById('decisions-plain');
    if (pre) pre.textContent = 'Decisions on the view-usage page (rules ' + (window.VU_RULES || '') + '):\\n' + (lines.length ? lines.map(function (l) { return '- ' + l; }).join('\\n') : '- (no findings)');
  }
  document.querySelectorAll('.vu-choice').forEach(function (b) {
    b.addEventListener('click', function () {
      var card = b.closest('[data-finding]');
      if (!card) return;
      var id = card.getAttribute('data-finding');
      var want = b.getAttribute('data-choice');
      var cur = getChoice(id);
      setChoice(id, cur === want ? '' : want);
      refresh();
    });
  });
  refresh();

  var save = document.getElementById('vu-n-save');
  if (save) {
    var list = document.getElementById('vu-n-list'), msg = document.getElementById('vu-n-msg');
    var load = function () { try { return JSON.parse(localStorage.getItem(NKEY) || '[]') || []; } catch (e) { return []; } };
    var store = function (a) { try { localStorage.setItem(NKEY, JSON.stringify(a)); return true; } catch (e) { return false; } };
    var render = function () {
      list.innerHTML = '';
      load().forEach(function (n) {
        var li = document.createElement('li');
        li.textContent = '[' + n.about + '] ' + n.text + ' (' + n.at + ')';
        list.appendChild(li);
      });
    };
    save.addEventListener('click', function () {
      var t = document.getElementById('vu-n-text').value.trim();
      if (!t) { msg.textContent = 'Write a note first.'; return; }
      var a = load();
      a.push({ about: document.getElementById('vu-n-about').value, text: t, at: new Date().toLocaleString() });
      msg.textContent = store(a) ? 'Note saved in this browser. Use "Copy notes for chat" to send them.' : 'This browser blocks storage: copy the note into the chat instead.';
      document.getElementById('vu-n-text').value = ''; render();
    });
    document.getElementById('vu-n-copy').addEventListener('click', function (e) {
      var lines = load().map(function (n) { return '- [' + n.about + '] ' + n.text; }).join('\\n');
      var text = 'Notes on the page "' + document.title + '":\\n' + (lines || '- (no notes)');
      copyRich('<pre>' + esc(text) + '</pre>', text, e.currentTarget);
    });
    render();
  }
})();
`;

// ---------- SVG helpers ----------
function svgBox(w, h, title, desc, body) {
  const tid = uid('t');
  const did = uid('d');
  return (
    '<div class="chart-wrap"><svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-labelledby="' + tid + ' ' + did + '">' +
    '<title id="' + tid + '">' + esc(title) + '</title><desc id="' + did + '">' + esc(desc) + '</desc>' +
    body + '</svg></div>'
  );
}

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / p) * p;
}

// items: [{label, value}] -> rows of label above a bar, value at the right
function hbars(items, fmt) {
  const rows = arr(items).filter((i) => isNum(i.value) && i.value > 0);
  if (!rows.length) return null;
  const max = maxOf(rows.map((r) => r.value));
  const W = 640, rowH = 44, barMax = 600;
  let y = 4, body = '';
  for (const r of rows) {
    const w = Math.max(2, (barMax * r.value) / max);
    body += '<text x="0" y="' + (y + 14) + '" class="ct">' + esc(r.label) + '</text>';
    body += '<text x="' + W + '" y="' + (y + 14) + '" text-anchor="end" class="ct">' + esc(fmt(r.value)) + '</text>';
    body += '<rect x="0" y="' + (y + 20) + '" width="' + w.toFixed(1) + '" height="14" rx="3" class="kmain"/>';
    y += rowH;
  }
  return svgBox(W, y + 4, 'Bar chart', rows.length + ' bars', body);
}

// items: [{label, value}] columns; marker: {index, text} draws a dashed line at the left edge of item index
function columns(items, o) {
  const rows = arr(items).filter((i) => isNum(i.value));
  if (!rows.length) return null;
  const W = 640, H = 300, left = 72, right = 12, top = 28, bottom = 56;
  const plotW = W - left - right, plotH = H - top - bottom;
  const yMax = niceMax(maxOf(rows.map((r) => r.value)));
  const slot = plotW / rows.length, bw = slot * 0.6;
  let body = '';
  for (const t of [0, 0.5, 1]) {
    const yy = top + plotH * (1 - t);
    body += '<line class="grid" x1="' + left + '" x2="' + (W - right) + '" y1="' + yy + '" y2="' + yy + '"/>';
    body += '<text x="' + (left - 6) + '" y="' + (yy + 4) + '" text-anchor="end" class="cs">' + esc(o.yFmt(yMax * t)) + '</text>';
  }
  rows.forEach((r, i) => {
    const h = plotH * (r.value / yMax);
    const x = left + i * slot + (slot - bw) / 2;
    body += '<rect x="' + x.toFixed(1) + '" y="' + (top + plotH - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" class="kmain"/>';
    body += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (top + plotH - h - 6).toFixed(1) + '" text-anchor="middle" class="ct">' + esc(o.valFmt(r.value)) + '</text>';
    body += '<text x="' + (left + i * slot + slot / 2).toFixed(1) + '" y="' + (top + plotH + 16) + '" text-anchor="middle" class="cs">' + esc(r.label) + '</text>';
  });
  body += '<line class="axis" x1="' + left + '" x2="' + left + '" y1="' + top + '" y2="' + (top + plotH) + '"/>';
  body += '<text x="' + left + '" y="14" class="cs">' + esc(o.yTitle) + '</text>';
  body += '<text x="' + (left + plotW / 2) + '" y="' + (H - 8) + '" text-anchor="middle" class="cs">' + esc(o.xTitle) + '</text>';
  if (o.marker && isNum(o.marker.fraction) && o.marker.fraction > 0 && o.marker.fraction < rows.length) {
    const mx = left + o.marker.fraction * slot;
    body += '<line class="marker" x1="' + mx + '" x2="' + mx + '" y1="' + top + '" y2="' + (top + plotH) + '"/>';
    body += '<text x="' + (mx + 4) + '" y="' + (top + 12) + '" class="ct">' + esc(o.marker.text) + '</text>';
  }
  return svgBox(W, H, o.svgTitle, o.reading, body);
}

// segments of one bar per row: rows: [{label, segs:[{label, value, cls}]}]
function stackedRows(rows, fmt) {
  const ok = arr(rows).filter((r) => r.segs.some((s) => isNum(s.value) && s.value > 0));
  if (!ok.length) return null;
  const W = 640;
  let y = 4, body = '';
  for (const r of ok) {
    const segs = r.segs.filter((s) => isNum(s.value) && s.value > 0);
    const total = segs.reduce((a, s) => a + s.value, 0);
    body += '<text x="0" y="' + (y + 14) + '" class="ct">' + esc(r.label) + '</text>';
    let x = 0;
    const barY = y + 22;
    for (const s of segs) {
      const w = (W * s.value) / total;
      body += '<rect x="' + x.toFixed(2) + '" y="' + barY + '" width="' + Math.max(1, w).toFixed(2) + '" height="26" class="' + s.cls + '"/>';
      x += w;
    }
    y = barY + 34;
    for (const s of segs) {
      body += '<text x="0" y="' + (y + 12) + '" class="cs">' + esc(s.label + ': ' + fmt(s.value) + ' (' + fmtPct(s.value / total) + ')') + '</text>';
      y += 18;
    }
    y += 12;
  }
  return svgBox(W, y + 4, 'Stacked bar', ok.map((r) => r.label).join('; '), body);
}

function table(head, rows, numCols = []) {
  if (!rows.length) return '<p class="muted small">no data in this run</p>';
  const th = head.map((h, i) => '<th' + (numCols.includes(i) ? ' class="num"' : '') + ' scope="col">' + esc(h) + '</th>').join('');
  const trs = rows
    .map((r) => '<tr>' + r.map((c, i) => '<td' + (numCols.includes(i) ? ' class="num"' : '') + '>' + c + '</td>').join('') + '</tr>')
    .join('');
  return '<div class="tbl"><table><thead><tr>' + th + '</tr></thead><tbody>' + trs + '</tbody></table></div>';
}

// one chart card: the title states the finding; svg may be null (no data)
function chartCard(title, reading, svg, altHead, altRows, numCols, id = '') {
  const idAttr = id ? ' id="' + id + '"' : '';
  if (!svg) {
    return '<section class="card chart empty"' + idAttr + '><h3>' + esc(title) + '</h3><p class="reading">no data in this run</p></section>';
  }
  return (
    '<section class="card chart"' + idAttr + '><h3>' + esc(title) + '</h3><p class="reading">' + esc(reading) + '</p>' + svg +
    '<details class="alt"><summary>Text version of this chart</summary>' + table(altHead, altRows, numCols) + '</details></section>'
  );
}

// ---------- reading the usage JSON: every read goes through get, sect or list ----------
// get(o, 'a.b') returns a value; sect(o, 'a') returns an object (an empty one when missing, so its
// reads are still recorded); list(o, 'a') returns the rows of an array. Each read is recorded as a full
// path ('totals.costUsd', 'byModel[].calls') only when globalThis.__VU_PATHS is an array. A normal run
// records nothing; the test sets it to check that every path the page reads exists in the CLI output.
const ROOT_BASE = new WeakMap();
const baseOf = (o) => (o && typeof o === 'object' && ROOT_BASE.get(o)) || '';
function recordPath(p) {
  if (Array.isArray(globalThis.__VU_PATHS)) globalThis.__VU_PATHS.push(p);
}
function get(o, p) {
  const base = baseOf(o);
  const full = base ? base + '.' + p : p;
  recordPath(full);
  let v = o;
  for (const seg of p.split('.')) v = v !== null && typeof v === 'object' ? v[seg] : undefined;
  if (v && typeof v === 'object') ROOT_BASE.set(v, full);
  return v;
}
function sect(o, p) {
  const v = get(o, p);
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  const e = {};
  const base = baseOf(o);
  ROOT_BASE.set(e, base ? base + '.' + p : p);
  return e;
}
function list(o, p) {
  const v = get(o, p);
  if (!Array.isArray(v)) return [];
  const elem = baseOf(v) + '[]';
  recordPath(elem);
  for (const e of v) if (e && typeof e === 'object') ROOT_BASE.set(e, elem);
  return v;
}
const maxOf = (vals) => {
  let m = 0;
  for (const v of vals) if (isNum(v) && v > m) m = v;
  return m;
};
// the row with the largest number at key (rows whose key is not a number are skipped)
function topBy(rows, key) {
  let best = null, bestV = -Infinity;
  for (const r of rows) {
    const v = num(get(r, key));
    if (v !== null && v > bestV) { best = r; bestV = v; }
  }
  return best;
}
const orNotRecorded = (v, f) => (v === null || v === undefined ? 'not recorded' : f(v));
// one helper for every templated count: '1 day', '2 days', '1 call', '3 calls'
const nw = (n, one, many = one + 's') => fmtInt(n) + ' ' + (n === 1 ? one : many);

// ---------- data pieces ----------
const J = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
const META = sect(J, 'meta');
const FI = sect(J, 'meta.filters');
const MU = sect(J, 'meta.metricsUsed'); // optional (new): every number in a label comes from here when present
const metric = (name, fallback) => {
  const v = num(get(MU, name));
  return v === null ? fallback : v;
};
const LIMIT = metric('contextLimitTokens', 150000);
const COLD_MIN = metric('coldGapMinutes', 60);
const WARM_MIN = metric('warmGapMinutes', 5);
const FIRST_N = metric('firstCallsPerSkillUse', 15);
const FLOOR = metric('scheduledContextFloorTokens', 40000);
const USED_FLOOR = metric('scheduledContextFloorTokensUsed', null);
const TOP_ROWS = metric('topRows', null);
const SHORT_DAYS = metric('shortWindowDays', 7);
const topTitle = (label, shown, total) => (shown < total ? label + ', top ' + fmtInt(shown) : label);
const topRowsOf = (rows) => rows.slice(0, TOP_ROWS === null ? rows.length : TOP_ROWS);
const EDGES = (() => {
  const v = get(MU, 'bandEdges');
  return Array.isArray(v) && v.length > 0 && v.every(isNum) ? v : [50000, 100000, 150000, 200000, 300000];
})();
const T = sect(J, 'totals');
const TK = sect(T, 'tokens');
const SC = sect(J, 'startContext');
const CB = sect(J, 'contextBands');
const totalCost = num(get(T, 'costUsd'));
const totalTokens = num(get(TK, 'total'));
const share = (x) => (isNum(x) && totalCost ? x / totalCost : null);
const findings = list(J, 'findings').slice().sort((a, b) => (num(get(a, 'rank')) ?? 1e9) - (num(get(b, 'rank')) ?? 1e9));
const notTriggered = list(J, 'findingsNotTriggered');
const rulesVersion = str(get(META, 'rulesVersion')) || 'unknown';
// choices are stored per finding id under this window: the window start and the last-call day
const storeKey = 'view-usage:decision:' + (str(get(FI, 'since')) || dayOf(get(META, 'firstCall')) || 'start') + ':' + (dayOf(get(META, 'lastCall')) || 'last');
const notesKey = 'view-usage:notes:' + TITLE;

// the markers and bars use the configured limit, placed inside the band edges (fraction of a column slot)
function markerFraction(limit, edges, nBands) {
  for (let j = 0; j < nBands; j++) {
    const lo = j === 0 ? 0 : edges[j - 1];
    const hi = j < edges.length ? edges[j] : null;
    if (hi === null || limit < hi) {
      const within = hi === null ? 0 : Math.max(0, Math.min(1, (limit - lo) / (hi - lo)));
      return j + within;
    }
  }
  return nBands;
}

// cost drivers: the largest of a few kinds of cost (they overlap). Idle pauses are not a driver (see R15).
function costDrivers() {
  const c = [];
  const tm = topBy(list(J, 'byModel'), 'costUsd');
  if (tm) c.push({ label: 'Model ' + str(get(tm, 'model')), cost: num(get(tm, 'costUsd')), note: nw(get(tm, 'calls'), 'call') });
  const ta = topBy(list(sect(J, 'agents'), 'rows'), 'costUsd');
  if (ta) c.push({ label: 'Sub-agent ' + str(get(ta, 'agentType')) + ' on ' + str(get(ta, 'model')), cost: num(get(ta, 'costUsd')), note: nw(get(ta, 'runs'), 'run') });
  const scCarry = num(get(SC, 'mainCarryCostUsd'));
  if (scCarry !== null) {
    const scKind = str(get(SC, 'mainCarryKind'));
    c.push({ label: 'Start context re-read by main-thread calls', cost: scCarry, note: (scKind ? scKind + ': ' : '') + 'the context each session starts with' });
  }
  const exCost = num(get(sect(CB, 'excessAboveLimit'), 'costUsd'));
  if (exCost !== null) c.push({ label: 'Context above ' + fmtCompact(LIMIT) + ' tokens', cost: exCost, note: 'cache reads beyond the limit, per call' });
  const tt = topBy(list(J, 'tools'), 'carryCostUsd');
  if (tt) c.push({ label: 'Tool results carried: ' + str(get(tt, 'tool')), cost: num(get(tt, 'carryCostUsd')), note: 'results re-read by later calls' });
  return c.sort((a, b) => b.cost - a.cost).slice(0, 3);
}

// ---------- window, saving and group helpers ----------
const dayMs = (s) => {
  const t = Date.parse(dayOf(s) + 'T00:00:00Z');
  return Number.isFinite(t) ? t : null;
};
function windowInfo() {
  const a = dayMs(get(META, 'firstCall')), b = dayMs(get(META, 'lastCall'));
  const spanDays = a !== null && b !== null && b >= a ? Math.round((b - a) / 86400000) + 1 : null;
  const days = num(get(META, 'daysWithCalls')) ?? spanDays;
  const wd = num(get(META, 'windowDays'));
  return { days, short: wd !== null && wd < SHORT_DAYS };
}
// nestedUnder is a list of names in real output (empty when the agent ran at the top); a string is accepted too
const nestedOf = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x).join(', ') : str(v));
function savingRange(f) {
  const hi = num(get(f, 'estimatedSavingUsd')), lo = num(get(f, 'savingLowUsd'));
  if (hi !== null && hi > 0 && hi < 0.005) return 'under $0.01';
  if (lo !== null && hi !== null) return lo < 0.005 ? 'up to ' + fmtSaving(hi) : 'from ' + fmtSaving(lo) + ' to ' + fmtSaving(hi);
  if (hi !== null) return fmtSaving(hi);
  return 'saving not estimated';
}
function priceCaveatOf(f) {
  return str(get(sect(f, 'evidence'), 'priceCaveat')) || str(get(f, 'priceCaveat')) || str(get(f, 'caveat'));
}
function groupOf(f) {
  if (get(f, 'huge') === true) return 'Needs your validation';
  if (get(f, 'needsOwnerOk') === true) return 'Owner decides';
  if (get(f, 'safeToApply') === true) return 'Safe to follow in this session';
  return 'Other proposals';
}
const SHORT_WINDOW = 'Short window: treat unused skills and connectors as a hint, not a fact.';
const OWNER_LINE = "Owner decision needed. Do not apply this without the owner's yes.";
const SAFE_LINE = 'Safe to follow in this session only; write it to no file.';
const PROPOSAL_LINE = 'Proposal only. Ask the owner before changing any file or setting.';

// ---------- sections ----------
function header() {
  return (
    '<header class="top"><h1>' + esc(TITLE) + '</h1>' +
    '<p>Window: ' + esc(dayOf(get(META, 'firstCall')) || 'n/a') + ' to ' + esc(dayOf(get(META, 'lastCall')) || 'n/a') +
    ' (UTC). Filters: since ' + esc(str(get(FI, 'since')) || 'none') + ', until ' + esc(str(get(FI, 'until')) || 'none') +
    ', counted by ' + esc(str(get(FI, 'sinceBy')) || 'call') +
    '. Generated ' + esc(minOf(get(META, 'generatedAt')) || 'n/a') + ' UTC from the usage file.</p></header>'
  );
}

function answer() {
  const drivers = costDrivers();
  const driverItems = drivers.length
    ? '<ol>' + drivers.map((d) =>
        '<li><strong>' + esc(d.label) + '</strong>: ' + esc(fmtUsd(d.cost)) + ', ' + esc(fmtPct(share(d.cost))) +
        ' of the total estimated cost. <span class="muted">' + esc(d.note) + '</span></li>').join('') + '</ol>' +
        '<p class="small muted">These lines overlap: one call can count in a model line and in a carry line. Shares do not add up to 100%.</p>'
    : '<p class="muted">no data in this run</p>';
  const measurable = (f) => {
    const s = num(get(f, 'estimatedSavingUsd'));
    return s !== null && s > 0;
  };
  const first = findings.find(measurable) || null;
  const safe = findings.find((f) => get(f, 'safeToApply') === true && measurable(f)) || null;
  const firstCav = first ? priceCaveatOf(first) : '';
  const fOwner = first ? get(first, 'huge') === true || get(first, 'needsOwnerOk') === true : false;
  const headLabel = fOwner ? 'Biggest proposal (needs your decision):' : (first && get(first, 'safeToApply') === true) ? 'Do this first:' : 'Biggest proposal:';
  const firstText = first
    ? '<p><strong>' + headLabel + '</strong> ' + esc(str(get(first, 'title'))) + ' (rule ' + esc(str(get(first, 'id'))) + ', rank ' + esc(valueText(get(first, 'rank'))) +
      '). Fix: ' + esc(str(get(first, 'fix'))) + ' ' +
      (get(first, 'huge') === true ? '<span class="tag tag-you">Needs your validation before anyone applies it</span> ' : '') +
      (get(first, 'needsOwnerOk') === true ? '<span class="tag tag-you">Owner decides</span>' : '') + '</p>'
    : '<p class="muted">' + (findings.length ? 'No finding with a measurable saving in this run.' : 'No finding triggered in this run.') + '</p>';
  const safeText = safe
    ? '<p><strong>Best safe change:</strong> ' + esc(str(get(safe, 'title'))) + ' (rule ' + esc(str(get(safe, 'id'))) + '). <span class="tag tag-safe">Safe, reversible, local</span></p>'
    : '<p class="muted">No safe change with a measurable saving in this run.</p>';
  const kindOf = (f) => { const k = str(get(f, 'savingKind')); return k && num(get(f, 'estimatedSavingUsd')) !== null ? ' (' + esc(k) + ')' : ''; };
  const lines = [];
  if (first) lines.push('biggest proposal ' + esc(savingRange(first)) + kindOf(first));
  if (safe) lines.push('safe change ' + esc(savingRange(safe)) + kindOf(safe));
  const savingText =
    '<p><strong>Estimated saving (list prices):</strong> ' + (lines.join('; ') || 'saving not estimated') +
    '. Each is an estimate at list prices, not a bill. ' + esc(str(get(J, 'findingsNote')) || 'Savings overlap. Do not add them up.') + '</p>' +
    (firstCav ? '<p class="caveat">' + esc(firstCav) + '</p>' : '');
  const unpricedIds = [...new Set(notTriggered.filter((f) => get(sect(f, 'evidence'), 'unpricedTopTier') === true)
    .map((f) => str(get(f, 'id')).slice(0, 3)).filter((id) => id === 'R01' || id === 'R12'))].sort();
  const switchNote = unpricedIds.length
    ? '<p class="caveat">' + esc(unpricedIds.join(' and ') + ' not evaluated: no price for the top-tier model(s).') + '</p>' : '';
  // transcript files under session folders that the reader could not place (new, optional)
  const unread = num(get(META, 'transcriptFilesNotRead'));
  const unreadLine = unread !== null && unread > 0
    ? '<p class="caveat">' + esc(nw(unread, 'transcript file') + (unread === 1 ? ' under session folders was' : ' under session folders were') + ' not read (unknown layout)') + '</p>' : '';
  const w = windowInfo();
  const windowTxt = w.days !== null
    ? nw(w.days, 'day') + ' with calls (' + (dayOf(get(META, 'firstCall')) || 'n/a') + ' to ' + (dayOf(get(META, 'lastCall')) || 'n/a') + ')'
    : 'window not stated';
  const tiles = [
    ['Window', windowTxt],
    ['Sessions', fmtInt(get(T, 'sessions'))],
    ['Model calls', fmtInt(get(T, 'calls'))],
    ['Total tokens', fmtCompact(totalTokens) + ' (' + fmtInt(totalTokens) + ')'],
    ['Estimated cost', fmtUsd(totalCost) + ' at list prices'],
  ];
  const tileHtml = '<div class="tiles" role="list">' + tiles.map(([k, v]) =>
    '<div class="tile" role="listitem"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>').join('') + '</div>';
  const unpriced = num(get(T, 'unpricedCalls'));
  return (
    '<section id="answer" class="answer" aria-labelledby="h-answer"><h2 id="h-answer">The answer</h2>' +
    tileHtml +
    '<p class="reading">Window: ' + esc(windowTxt) + '.</p>' +
    (w.short ? '<p class="caveat">' + esc(SHORT_WINDOW) + '</p>' : '') + unreadLine +
    '<div class="card"><h3>What costs most</h3>' + driverItems + '</div>' +
    '<div class="card"><h3>What to do first</h3>' + firstText + safeText + savingText + '</div>' + switchNote +
    (unpriced ? '<p class="small muted">' + esc(nw(unpriced, 'call')) + (unpriced === 1 ? ' has' : ' have') + ' no price row and ' + (unpriced === 1 ? 'is' : 'are') + ' not in the cost.</p>' : '') +
    '<p class="small muted">' + esc(str(get(J, 'estimateNote')) || 'Spend figures are estimates at list prices. They are not a bill.') + '</p>' +
    '</section>'
  );
}

function charts() {
  const out = [];
  // 1. cost by model: donut
  {
    const models = list(J, 'byModel')
      .map((m) => ({ model: str(get(m, 'model')), cost: num(get(m, 'costUsd')), calls: num(get(m, 'calls')) }))
      .filter((m) => m.cost !== null && m.cost > 0)
      .sort((a, b) => b.cost - a.cost);
    let svg = null, rows = [];
    if (models.length && totalCost) {
      const top = models.slice(0, 3);
      const restCost = models.slice(3).reduce((a, m) => a + m.cost, 0);
      const segs = top.map((m) => ({ label: m.model, value: m.cost, calls: m.calls }));
      if (restCost > 0) segs.push({ label: 'Other models', value: restCost, calls: null });
      const C = 2 * Math.PI * 80;
      const total = segs.reduce((a, x) => a + x.value, 0);
      let off = 0, body = '';
      segs.forEach((s, i) => {
        const len = C * (s.value / total);
        body += '<circle cx="110" cy="110" r="80" fill="none" stroke-width="36" class="k' + (i + 1) + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 110 110)"/>';
        off += len;
      });
      body += '<text x="110" y="106" text-anchor="middle" class="ctitle">' + esc(fmtUsd(totalCost)) + '</text><text x="110" y="124" text-anchor="middle" class="cs">estimated</text>';
      segs.forEach((s, i) => {
        const y = 30 + i * 46;
        body += '<rect x="236" y="' + (y - 11) + '" width="12" height="12" class="k' + (i + 1) + '"/>';
        body += '<text x="256" y="' + y + '" class="ct">' + esc(s.label) + '</text>';
        body += '<text x="256" y="' + (y + 16) + '" class="cs">' + esc(fmtUsd(s.value) + ', ' + fmtPct(share(s.value)) + ' of cost' + (s.calls !== null && s.calls !== undefined ? ', ' + nw(s.calls, 'call') : '')) + '</text>';
      });
      svg = svgBox(640, 220, 'Donut chart of estimated cost by model', 'Share of estimated cost per model id', body);
      rows = segs.map((s) => [cell(s.label), cell(fmtUsd(s.value)), cell(fmtPct(share(s.value)))]);
    }
    const top = models[0];
    const title = top ? 'Cost by model: ' + top.model + ' is ' + fmtPct(share(top.cost)) + ' of the estimated cost' : 'Cost by model';
    out.push(chartCard(title, 'Donut: estimated cost at list prices per model id. Segments carry the name and the value in text.', svg, ['Model', 'Cost', 'Share'], rows, [1, 2]));
  }
  // 2. token kinds: stacked bar
  {
    const cacheRead = num(get(TK, 'cacheRead')), input = num(get(TK, 'input'));
    const cw = (num(get(TK, 'cacheWrite5m')) ?? 0) + (num(get(TK, 'cacheWrite1h')) ?? 0);
    const output = num(get(TK, 'output'));
    const segs = [
      { label: 'Cache read (earlier context read again)', value: cacheRead, cls: 'kmain' },
      { label: 'Fresh input', value: input, cls: 'k2' },
      { label: 'Cache write (context stored)', value: cw, cls: 'k3' },
      { label: 'Output', value: output, cls: 'k4' },
    ];
    const svg = stackedRows([{ label: 'All calls, ' + fmtCompact(totalTokens) + ' tokens', segs }], fmtInt);
    const rows = segs.map((s) => [cell(s.label), cell(fmtInt(s.value)), cell(fmtPct(totalTokens ? s.value / totalTokens : null))]);
    const title = cacheRead !== null && totalTokens ? 'Cache reads are ' + fmtPct(cacheRead / totalTokens) + ' of all tokens' : 'Token kinds';
    out.push(chartCard(title, 'Stacked bar: tokens by kind, counted in tokens. Cache read is context read again on each call.', svg, ['Token kind', 'Tokens', 'Share'], rows, [1, 2]));
  }
  // 3. main thread versus sub-agents
  {
    const sc = num(get(T, 'subagentCostShare')), st = num(get(T, 'subagentTokenShare'));
    let svg = null, rows = [];
    if (sc !== null && st !== null && totalCost !== null && totalTokens) {
      const mk = (ttl, s) => [
        { label: 'Main thread', value: ttl * (1 - s), cls: 'kmain' },
        { label: 'Sub-agents', value: ttl * s, cls: 'k2' },
      ];
      svg = stackedRows([
        { label: 'Estimated cost (USD)', segs: mk(totalCost, sc) },
        { label: 'Tokens', segs: mk(totalTokens, st) },
      ], (v) => (v > 1000 ? fmtCompact(v) : fmtUsd(v)));
      rows = [
        [cell('Main thread'), cell(fmtPct(1 - sc)), cell(fmtPct(1 - st))],
        [cell('Sub-agents'), cell(fmtPct(sc)), cell(fmtPct(st))],
      ];
    }
    out.push(chartCard(
      'Sub-agents are ' + fmtPct(sc) + ' of the cost and ' + fmtPct(st) + ' of the tokens',
      'Stacked bars: the main thread against sub-agent runs, by share of cost and of tokens.', svg,
      ['Thread', 'Share of cost', 'Share of tokens'], rows, [1, 2]));
  }
  // 4. cost per context band: columns with the configured limit marked
  {
    const bands = list(CB, 'bands')
      .map((b) => ({ band: str(get(b, 'band')), calls: num(get(b, 'calls')), cost: num(get(b, 'costUsd')) }))
      .filter((b) => b.cost !== null);
    const svg = columns(bands.map((b) => ({ label: b.band, value: b.cost })), {
      svgTitle: 'Column chart of estimated cost by context size',
      reading: 'Main-thread calls by the size of their context, cost in USD.',
      yFmt: (v) => fmtUsd(v), valFmt: (v) => fmtUsd(v),
      yTitle: 'Estimated cost, USD', xTitle: 'Context size of a call, tokens',
      marker: { fraction: markerFraction(LIMIT, EDGES, bands.length), text: fmtCompact(LIMIT) + ' line' },
    });
    const top = bands.slice().sort((a, b) => b.cost - a.cost)[0];
    const exTok = num(get(sect(CB, 'excessAboveLimit'), 'tokens'));
    const exText = exTok !== null ? fmtCompact(exTok) + ' extra cache tokens' : 'extra cache tokens not recorded';
    out.push(chartCard(
      top ? 'Most main-thread cost sits in the ' + top.band + ' context band (' + fmtPct(share(top.cost)) + ' of total cost)' : 'Cost per context band',
      'Columns: cost per context band. The dashed line marks ' + fmtCompact(LIMIT) + ' tokens; calls above it carry ' + exText + '. Share is the cost of each band over total cost; main thread only, the rest is sub-agents.', svg,
      ['Context band', 'Calls', 'Cost', 'Share of total cost'], bands.map((b) => [cell(b.band), cell(fmtInt(b.calls)), cell(fmtUsd(b.cost)), cell(fmtPct(share(b.cost)))]), [1, 2, 3],
      'chart-bands'));
  }
  // 5. per day: area
  {
    const days = list(J, 'byDay')
      .map((d) => ({ day: dayOf(get(d, 'day')), cost: num(get(d, 'costUsd')), calls: num(get(d, 'calls')), sessions: num(get(d, 'sessionsActive')) }))
      .filter((d) => d.cost !== null);
    let svg = null;
    if (days.length) {
      const W = 640, H = 260, left = 72, right = 12, top = 20, bottom = 40;
      const pw = W - left - right, ph = H - top - bottom;
      const yMax = niceMax(maxOf(days.map((d) => d.cost)));
      const x = (i) => left + (days.length === 1 ? pw / 2 : (pw * i) / (days.length - 1));
      const y = (v) => top + ph * (1 - v / yMax);
      let body = '';
      for (const t of [0, 0.5, 1]) {
        body += '<line class="grid" x1="' + left + '" x2="' + (W - right) + '" y1="' + y(yMax * t) + '" y2="' + y(yMax * t) + '"/>';
        body += '<text x="' + (left - 6) + '" y="' + (y(yMax * t) + 4) + '" text-anchor="end" class="cs">' + esc(fmtUsd(yMax * t)) + '</text>';
      }
      const pts = days.map((d, i) => x(i).toFixed(1) + ',' + y(d.cost).toFixed(1));
      body += '<path class="area" d="M' + x(0).toFixed(1) + ',' + (top + ph) + ' L' + pts.join(' L') + ' L' + x(days.length - 1).toFixed(1) + ',' + (top + ph) + ' Z"/>';
      body += '<path class="line" d="M' + pts.join(' L') + '"/>';
      days.forEach((d, i) => {
        body += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(d.cost).toFixed(1) + '" r="3.5" class="dot"><title>' + esc(d.day + ': ' + fmtUsd(d.cost)) + '</title></circle>';
      });
      body += '<text x="' + left + '" y="' + (H - 10) + '" class="cs">' + esc(days[0].day) + '</text>';
      body += '<text x="' + (W - right) + '" y="' + (H - 10) + '" text-anchor="end" class="cs">' + esc(days[days.length - 1].day) + '</text>';
      body += '<text x="' + (left + pw / 2) + '" y="' + (H - 10) + '" text-anchor="middle" class="cs">day (UTC)</text>';
      body += '<text x="' + left + '" y="12" class="cs">Estimated cost per day, USD</text>';
      svg = svgBox(W, H, 'Area chart of estimated cost per day', 'Daily estimated cost at list prices', body);
    }
    const peak = days.slice().sort((a, b) => b.cost - a.cost)[0];
    out.push(chartCard(
      peak ? 'Busiest day: ' + peak.day + ' at ' + fmtUsd(peak.cost) : 'Cost per day',
      'Area: estimated cost per UTC day, in USD at list prices.', svg,
      ['Day', 'Calls', 'Sessions active', 'Cost'], days.map((d) => [cell(d.day), cell(fmtInt(d.calls)), cell(fmtInt(d.sessions)), cell(fmtUsd(d.cost))]), [1, 2, 3]));
  }
  // 6. start context: segmented block
  {
    // components as plain rows: the block is the median where present, else the measured estimate
    const comps = list(SC, 'components').map((c) => ({
      name: str(get(c, 'name')),
      value: num(get(c, 'medianWhenPresent')) ?? num(get(c, 'estTokens')),
      share: num(get(c, 'shareOfStart')),
      present: num(get(c, 'presentInSessions')),
    }));
    const other = get(SC, 'otherAttachments');
    if (other && typeof other === 'object') {
      comps.push({ name: 'otherAttachments', value: num(get(other, 'medianWhenPresent')) ?? num(get(other, 'estTokens')), share: num(get(other, 'shareOfStart')), present: num(get(other, 'presentInSessions')) });
    }
    const shown = comps.filter((c) => c.value !== null && c.value > 0);
    const sum = shown.reduce((a, c) => a + c.value, 0);
    const labelOf = (c) => {
      if (c.name === 'unattributed') return 'Not attributed (start context minus the measured parts)';
      if (c.name === 'otherAttachments') return 'Other attachments';
      return c.name;
    };
    // a component that is also listed as not measured has a row already: only the others are listed
    const missing = list(SC, 'notMeasured')
      .map((m) => (typeof m === 'string' ? m : str(get(m, 'name'))))
      .filter((n) => n && !shown.some((c) => c.name === n));
    const sessionsSeen = num(get(SC, 'sessions'));
    const typesHtml = (() => {
      const types = list(SC, 'unattributedTypes').map((t) => ({
        type: str(get(t, 'type')), median: num(get(t, 'medianTokensEst')), tokens: num(get(t, 'medianTokensEst')) ?? num(get(t, 'estTokens')), present: num(get(t, 'presentInSessions')),
      }));
      if (!types.length) return '';
      return '<p class="small muted">Inside other attachments, per session (median):</p><ul class="small">' +
        types.map((t) => '<li>' + esc(t.type) + ': ' + orNotRecorded(t.tokens, (v) => fmtInt(v) + (t.median !== null ? ' tokens (median)' : ' tokens (estimate; median not recorded)')) +
          (t.present !== null && sessionsSeen !== null ? ', in ' + fmtInt(t.present) + ' of ' + nw(sessionsSeen, 'session') : '') + '</li>').join('') + '</ul>';
    })();
    const unattrNote = str(get(SC, 'unattributedNote'));
    const unattrBasis = str(get(SC, 'unattributedBasis'));
    let svg = null;
    if (shown.length && sum > 0) {
      const W = 640, H = 64;
      let x = 0, body = '';
      shown.forEach((c, i) => {
        const w = (W * c.value) / sum;
        body += '<rect x="' + x.toFixed(2) + '" y="0" width="' + Math.max(1, w).toFixed(2) + '" height="' + H + '" class="k' + ((i % 4) + 1) + '"><title>' +
          esc(labelOf(c) + ': ' + fmtInt(c.value) + ' tokens') + '</title></rect>';
        x += w;
      });
      const legend = hbars(shown.map((c) => ({ label: labelOf(c), value: c.value })), (v) => fmtInt(v) + ' tokens');
      svg = svgBox(W, H + 4, 'Segmented block of the start context', 'Start-context components, width by estimated tokens', body) + (legend || '');
    }
    const notes = (missing.length
      ? '<p class="small muted">Not recorded in any transcript of this window: ' + missing.map((m) => esc(m)).join(', ') + '.</p>'
      : '') + (unattrNote ? '<p class="small muted">' + esc(unattrNote) + '</p>' : '') + (unattrBasis ? '<p class="small muted">' + esc(unattrBasis) + '</p>' : '') + typesHtml;
    const top = shown.slice().sort((a, b) => b.value - a.value)[0];
    const recordedIn = (c) => (c.present !== null && sessionsSeen !== null ? 'recorded in ' + fmtInt(c.present) + ' of ' + nw(sessionsSeen, 'session') : 'not stated');
    const tableRows = shown.map((c) => [cell(labelOf(c)), cell(fmtInt(c.value)), cell(fmtPct(c.share)), cell(recordedIn(c))])
      .concat(missing.map((m) => [cell(m), cell('not recorded in any transcript of this window'), cell('not recorded'), cell('not recorded')]));
    out.push(chartCard(
      top ? 'Start context: ' + labelOf(top) + ' is the largest block (' + fmtPct(top.share) + ')' : 'Start context components',
      'Segmented block: tokens each component adds before the first call (median where present). Median start context: ' + fmtInt(get(SC, 'median')) + ' tokens.',
      svg ? svg + notes : (notes || null),
      ['Component', 'Tokens (median where present)', 'Share of start', 'Recorded in'], tableRows, [1, 2]));
  }
  // 7. carry breakdown
  {
    const cb = sect(J, 'carryBreakdown');
    const names = { startContext: 'Start context', toolResults: 'Tool results', modelOutput: 'Model output', other: 'Other' };
    const keys = Object.keys(names).filter((k) => num(get(sect(cb, k), 'costUsd')) !== null);
    let svg = null, rows = [];
    if (keys.length) {
      const segs = keys.map((k, i) => ({ label: names[k], value: num(get(sect(cb, k), 'costUsd')), cls: 'k' + ((i % 4) + 1) }));
      svg = stackedRows([{ label: 'Carried cost by source (USD)', segs }], fmtUsd);
      rows = keys.map((k) => {
        const e = sect(cb, k);
        return [cell(names[k]), cell(orNotRecorded(num(get(e, 'tokens')), fmtInt)), cell(orNotRecorded(num(get(e, 'costUsd')), fmtUsd)), cell(orNotRecorded(num(get(e, 'share')), fmtPct)), cell(str(get(e, 'basis')) || 'not stated')];
      });
    }
    const top = keys.slice().sort((a, b) => num(get(sect(cb, b), 'costUsd')) - num(get(sect(cb, a), 'costUsd')))[0];
    out.push(chartCard(
      top ? 'Carry: ' + names[top] + ' is the largest carried cost' : 'Carry breakdown',
      'Stacked bar: what the carried tokens are, in USD at list prices.', svg,
      ['Source', 'Tokens', 'Cost', 'Share', 'Basis'], rows, [1, 2, 3]));
  }
  // 8. carry cost per tool: bars
  {
    const allTools = list(J, 'tools')
      .map((t) => ({ tool: str(get(t, 'tool')), carry: num(get(t, 'carryCostUsd')), calls: num(get(t, 'calls')), result: num(get(t, 'resultTokensEst')) }))
      .filter((t) => t.carry !== null && t.carry > 0)
      .sort((a, b) => b.carry - a.carry);
    const tools = allTools.slice(0, 10);
    const svg = hbars(tools.map((t) => ({ label: t.tool, value: t.carry })), fmtUsd);
    out.push(chartCard(
      tools[0] ? 'Tool results cost most when carried: ' + tools[0].tool : 'Carry cost per tool',
      'Bars: cost of a tool result re-read by later calls, ' + (tools.length === allTools.length ? 'every tool' : 'top ' + fmtInt(tools.length) + ' tools') + ', USD at list prices.', svg,
      ['Tool', 'Calls', 'Result tokens (est.)', 'Carry cost'], tools.map((t) => [cell(t.tool), cell(fmtInt(t.calls)), cell(fmtInt(t.result)), cell(fmtUsd(t.carry))]), [1, 2, 3]));
  }
  // 9. scatter of sessions
  {
    const ss = list(J, 'sessions')
      .map((s) => ({ id: str(get(s, 'shortId')), calls: num(get(s, 'calls')), cost: num(get(s, 'costUsd')), peak: num(get(s, 'peakContext')) }))
      .filter((s) => s.calls !== null && s.cost !== null);
    let svg = null;
    if (ss.length) {
      const W = 640, H = 300, left = 72, right = 16, top = 16, bottom = 44;
      const pw = W - left - right, ph = H - top - bottom;
      const xMax = niceMax(maxOf(ss.map((s) => s.calls)));
      const yMax = niceMax(maxOf(ss.map((s) => s.cost)));
      const pMax = Math.max(1, maxOf(ss.map((s) => s.peak ?? 0)));
      let body = '';
      for (const t of [0, 0.5, 1]) {
        body += '<line class="grid" x1="' + left + '" x2="' + (W - right) + '" y1="' + (top + ph * (1 - t)) + '" y2="' + (top + ph * (1 - t)) + '"/>';
        body += '<text x="' + (left - 6) + '" y="' + (top + ph * (1 - t) + 4) + '" text-anchor="end" class="cs">' + esc(fmtUsd(yMax * t)) + '</text>';
        body += '<text x="' + (left + pw * t) + '" y="' + (top + ph + 16) + '" text-anchor="middle" class="cs">' + esc(fmtInt(xMax * t)) + '</text>';
      }
      body += '<line class="axis" x1="' + left + '" x2="' + left + '" y1="' + top + '" y2="' + (top + ph) + '"/>';
      body += '<text x="' + left + '" y="12" class="cs">Estimated cost per session, USD</text>';
      body += '<text x="' + (left + pw / 2) + '" y="' + (H - 6) + '" text-anchor="middle" class="cs">Model calls in the session. Dot size: peak context.</text>';
      for (const s of ss) {
        const cx = left + pw * (s.calls / xMax), cy = top + ph * (1 - s.cost / yMax);
        const r = 4 + 12 * Math.sqrt((s.peak ?? 0) / pMax);
        body += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r.toFixed(1) + '" class="dot"><title>' +
          esc(s.id + ': ' + nw(s.calls, 'call') + ', ' + fmtUsd(s.cost) + ', peak context ' + orNotRecorded(s.peak, fmtInt)) + '</title></circle>';
      }
      svg = svgBox(W, H, 'Scatter of sessions: calls, cost and peak context', 'One dot per session', body);
    }
    const big = ss.slice().sort((a, b) => b.cost - a.cost)[0];
    out.push(chartCard(
      big ? 'One session costs ' + fmtUsd(big.cost) + ' over ' + nw(big.calls, 'call') : 'Sessions: calls and cost',
      'Scatter: each dot is a session. Bigger dots had a larger peak context.', svg,
      ['Session', 'Calls', 'Cost'], ss.slice(0, 25).map((s) => [cell(s.id), cell(fmtInt(s.calls)), cell(fmtUsd(s.cost))]), [1, 2]));
  }
  // 10. gates per type
  {
    const sum = list(sect(J, 'gates'), 'summary')
      .map((g) => ({ type: str(get(g, 'type')), cost: num(get(g, 'costUsd')), runs: num(get(g, 'runs')), sessions: num(get(g, 'sessions')), avg: num(get(g, 'avgRunsPerSession')) }))
      .filter((g) => g.cost !== null && g.cost > 0);
    const svg = hbars(sum.map((g) => ({ label: g.type + ' (' + nw(g.runs, 'run') + ')', value: g.cost })), fmtUsd);
    const top = sum.slice().sort((a, b) => b.cost - a.cost)[0];
    out.push(chartCard(
      top ? 'Gate runs: ' + top.type + ' costs most (' + fmtUsd(top.cost) + ')' : 'Gate runs per type',
      'Bars: estimated cost of the gate agents (planner, tester, verifier, reviewer, merger and others), by type.', svg,
      ['Gate type', 'Runs', 'Sessions', 'Avg runs per session', 'Cost'], sum.map((g) => [cell(g.type), cell(fmtInt(g.runs)), cell(fmtInt(g.sessions)), cell(valueText(g.avg)), cell(fmtUsd(g.cost))]), [1, 2, 3, 4]));
  }
  // 11. pauses: cache written after a pause, cold and warm gaps (both shown, labelled)
  {
    const idle = sect(J, 'idle');
    const coldCost = num(get(sect(idle, 'gt60m'), 'rewriteCostUsd'));
    const warmCost = num(get(sect(idle, 'gt5m'), 'rewriteCostUsd'));
    const items = [
      { label: 'Cache written in calls after a pause over ' + COLD_MIN + ' minutes', value: coldCost },
      { label: 'Cache written in calls after a pause over ' + WARM_MIN + ' minutes (includes new content; a pause this short does not expire a one-hour cache)', value: warmCost },
    ];
    const svg = hbars(items.filter((i) => i.value !== null), fmtUsd);
    const rows = items.map((i) => [cell(i.label), cell(orNotRecorded(i.value, fmtUsd))]);
    out.push(chartCard(
      'Pauses: ' + orNotRecorded(coldCost, fmtUsd) + ' written after pauses over ' + COLD_MIN + ' minutes',
      'Bars: cache written again in calls after a pause, USD at list prices. The warm row is a separate measure, not added to the cold one.', svg,
      ['Pause', 'Cost'], rows, [1]));
  }
  // 12. model comparison: reprice table and project table
  {
    const mc = sect(J, 'modelCompare');
    const rp = list(mc, 'reprice').map((r) => ({
      from: str(get(r, 'fromModel')), to: str(get(r, 'toModel')), actual: num(get(r, 'actualUsd')),
      repriced: num(get(r, 'repricedUsd')), diff: num(get(r, 'differenceUsd')),
    }));
    const r01 = findings.find((f) => /^R01/.test(str(get(f, 'id'))));
    const mid = rp.find((r) => /sonnet/i.test(r.to) && /opus|fable/i.test(r.from)) || rp.find((r) => /sonnet/i.test(r.to));
    const rows = rp.map((r) => [cell(r.from), cell(r.to), cell(orNotRecorded(r.actual, fmtUsd)), cell(orNotRecorded(r.repriced, fmtUsd)), cell(orNotRecorded(r.diff, fmtUsd)), cell('theoretical, same tokens')]);
    const body = table(['From model', 'Repriced at', 'Actual cost', 'Repriced cost', 'Difference', 'Label'], rows, [2, 3, 4]);
    const pm = list(mc, 'byProjectModel').map((p) => [
      cell(str(get(p, 'project'))), cell(str(get(p, 'mainModel'))), cell(fmtInt(get(p, 'sessions'))),
      cell(valueText(get(p, 'avgCallsPerSession'))), cell(orNotRecorded(num(get(p, 'avgCostPerCall')), fmtUsd)),
      cell(orNotRecorded(num(get(p, 'avgTotalCostPerSession')), fmtUsd)),
    ]);
    const apm = table(['Project folder', 'Main model', 'Sessions', 'Avg calls', 'Main thread, per call', 'Whole session incl. sub-agents'], pm, [2, 3, 4, 5]);
    let head;
    if (r01 && savingRange(r01) !== 'saving not estimated') {
      head = 'Mid-tier (Sonnet) reprice of top-tier main-thread calls: ' + savingRange(r01) + ' (rule ' + str(get(r01, 'id')) + ')';
    } else if (mid) {
      head = 'Mid-tier (Sonnet) reprice of ' + mid.from + ' calls: about ' + orNotRecorded(mid.diff, fmtUsd) + ' (same tokens)';
    } else {
      head = 'Model comparison: no mid-tier reprice row in this run';
    }
    out.push(
      '<section class="card chart"><h3>' + esc(head) + '</h3>' +
      '<p class="reading">The other reprice rows are theoretical, same tokens: a weaker model may need more tokens. ' +
      esc(str(get(mc, 'note')) || 'The reprice rows assume the same number of tokens.') + '</p>' +
      body + '<details class="alt"><summary>Project and main model, in analyser order</summary>' + apm + '</details></section>');
  }
  return '<h2 id="h-charts">Where the tokens and cost go</h2>' + out.join('');
}

function fixes() {
  const cardOf = (f, i) => {
    const id = str(get(f, 'id')) || 'finding-' + i;
    const cid = 'ci-' + i;
    const ev = sect(f, 'evidence');
    const evKeys = Object.keys(ev);
    const caveatKeys = evKeys.filter((k) => /caveat$/i.test(k));
    const priceCav = priceCaveatOf(f);
    const caveats = [];
    [get(f, 'caveat')].concat(caveatKeys.map((k) => get(ev, k))).forEach((t) => {
      const s = str(t);
      if (s && s !== priceCav && !caveats.includes(s)) caveats.push(s);
    });
    const dlKeys = evKeys.filter((k) => !caveatKeys.includes(k) && get(ev, k) !== null && get(ev, k) !== undefined);
    const evHtml = dlKeys.length
      ? '<dl class="ev">' + dlKeys.map((k) => '<dt>' + esc(k) + '</dt><dd>' + esc(valueText(get(ev, k))) + '</dd>').join('') + '</dl>'
      : '<p class="muted small">no evidence fields in this run</p>';
    const th = sect(f, 'threshold');
    const thKeys = Object.keys(th);
    const thText = thKeys.length ? thKeys.map((k) => k + ' ' + valueText(get(th, k))).join(', ') : 'not set';
    const huge = get(f, 'huge') === true, owner = get(f, 'needsOwnerOk') === true, safe = get(f, 'safeToApply') === true;
    const tags = [
      '<span class="tag">Saving: ' + esc(str(get(f, 'savingKind')) || 'not stated') + '</span>',
      '<span class="tag">Confidence: ' + esc(str(get(f, 'confidence')) || 'not stated') + '</span>',
    ];
    if (huge) tags.unshift('<span class="tag tag-you">Needs your validation before anyone applies it</span>');
    if (owner) tags.push('<span class="tag tag-you">Owner decides</span>');
    if (safe) tags.push('<span class="tag tag-safe">Safe, reversible, local</span>');
    const hugeReason = huge && str(get(f, 'hugeReason')) ? '<p>' + esc(str(get(f, 'hugeReason'))) + '</p>' : '';
    const basis = str(get(f, 'savingBasis')) ? '<p class="small muted">How the saving is worked out: ' + esc(str(get(f, 'savingBasis'))) + '</p>' : '';
    const capHtml = caveats.map((c) => '<p class="caveat">Caveat: ' + esc(c) + '</p>').join('');
    // the copied text itself says what kind of proposal it is
    const prefix = huge || owner ? OWNER_LINE : safe ? SAFE_LINE : PROPOSAL_LINE;
    const copyText = (prefix ? prefix + '\n' : '') + (str(get(f, 'copyInstruction')) || 'no instruction in this run');
    const copyLabel = huge || owner ? 'Copy proposal' : 'Copy instruction';
    return '<article class="card finding" data-finding="' + esc(id) + '" data-title="' + esc(str(get(f, 'title'))) + '">' +
      '<p class="small muted">Rank ' + esc(valueText(get(f, 'rank'))) + ' · rule ' + esc(id) + '</p>' +
      '<h3>' + esc(str(get(f, 'title'))) + '</h3>' +
      '<p class="saving"><strong>' + (num(get(f, 'estimatedSavingUsd')) === null ? 'Saving not estimated' : 'Estimated saving (' + esc(str(get(f, 'savingKind')) || 'estimate') + ', list prices): ' + esc(savingRange(f))) + '</strong></p>' +
      (priceCav ? '<p class="caveat">' + esc(priceCav) + '</p>' : '') +
      '<p>' + tags.join(' ') + '</p>' +
      hugeReason + basis + capHtml +
      '<h4>Evidence</h4>' + evHtml +
      '<h4>Threshold</h4><p>' + esc(thText) + '</p>' +
      '<h4>Fix</h4><p>' + esc(str(get(f, 'fix')) || 'no fix text in this run') + '</p>' +
      '<h4>Copy-ready text</h4>' +
      '<div class="copybox"><p id="' + cid + '" data-plain>' + esc(copyText) + '</p>' +
      '<button class="btn" type="button" data-copy="' + cid + '">' + copyLabel + '</button></div>' +
      '<div class="choice" role="group" aria-label="Your choice for rule ' + esc(id) + '">' +
      '<button class="btn vu-choice" type="button" data-choice="Validate" aria-pressed="false">Validate</button>' +
      '<button class="btn vu-choice" type="button" data-choice="Not now" aria-pressed="false">Not now</button>' +
      '<span class="vu-state">Choice: No choice yet</span></div>' +
      '</article>';
  };
  const GROUPS = ['Needs your validation', 'Owner decides', 'Safe to follow in this session', 'Other proposals'];
  const cards = GROUPS.map((g) => {
    const items = findings.map((f, i) => ({ f, i })).filter(({ f }) => groupOf(f) === g);
    if (!items.length) return '';
    return '<h3 class="group-h">' + esc(g) + '</h3>' + items.map(({ f, i }) => cardOf(f, i)).join('');
  });
  const plainLines = findings.map((f) => '- ' + (str(get(f, 'id')) || 'finding') + ' | ' + str(get(f, 'title')) + ' | No choice yet').join('\n');
  const alt = notTriggered.map((f) => {
    const ev = sect(f, 'evidence');
    const evText = Object.keys(ev).filter((k) => get(ev, k) !== null && get(ev, k) !== undefined).map((k) => k + ' ' + valueText(get(ev, k))).join('; ');
    return '<li><strong>' + esc(str(get(f, 'id'))) + '</strong>: ' + esc(str(get(f, 'title'))) + (evText ? '. Evidence: ' + esc(evText) : '') + '</li>';
  });
  return (
    '<h2 id="h-fixes">Ranked fixes</h2>' +
    '<p class="muted">Four groups, each once, in this order: needs your validation, owner decides, safe to follow in this session, other proposals. Rank order inside a group. ' +
    'Choose Validate or Not now on each card; choices stay in this browser.</p>' +
    '<div class="row-actions"><button class="btn" type="button" data-copy="decisions-plain">Copy my decisions</button></div>' +
    '<pre id="decisions-plain" data-plain hidden>' + esc('Decisions on the view-usage page (rules ' + rulesVersion + '):\n' + (plainLines || '- (no findings)')) + '</pre>' +
    (findings.length ? cards.join('') : '<section class="card empty"><p class="reading">no data in this run</p></section>') +
    '<details><summary>Rules that did not trigger (' + esc(String(notTriggered.length)) + ')</summary>' +
    (alt.length ? '<ul>' + alt.join('') + '</ul>' : '<p class="muted small">no data in this run</p>') + '</details>'
  );
}

// connectors: one row per server, joined from connectors[] and listings.mcpServers[] by server name
function connectorRows() {
  const byName = new Map();
  for (const c of list(J, 'connectors')) {
    const n = str(get(c, 'server'));
    if (!n) continue;
    byName.set(n, {
      name: n, calls: num(get(c, 'calls')), result: num(get(c, 'carryCostUsd')), listing: num(get(c, 'listingCarryCostUsd')),
      stub: get(c, 'stub') === true, internal: get(c, 'internal') === true, toolNames: null, namesTokens: null,
    });
  }
  for (const m of list(sect(J, 'listings'), 'mcpServers')) {
    const n = str(get(m, 'server'));
    if (!n) continue;
    const cur = byName.get(n) || { name: n, calls: num(get(m, 'calls')), result: num(get(m, 'carryCostUsd')), listing: null, stub: false, internal: false, toolNames: null, namesTokens: null };
    cur.toolNames = num(get(m, 'toolNames'));
    const names = num(get(m, 'namesTokensEst')), instr = num(get(m, 'instructionsTokensEst'));
    cur.namesTokens = names === null && instr === null ? null : (names ?? 0) + (instr ?? 0);
    cur.listing = cur.listing ?? num(get(m, 'listingCarryCostUsd'));
    cur.stub = cur.stub || get(m, 'stub') === true;
    cur.internal = cur.internal || get(m, 'internal') === true;
    byName.set(n, cur);
  }
  return [...byName.values()];
}

function connectorsCard() {
  const rows = connectorRows().map((c) => {
    const status = c.stub
      ? 'not connected (sign-in stub)'
      : c.internal ? 'built-in' : (c.calls > 0 ? 'used' : 'not used in this window');
    return [cell(c.name), cell(status), cell(orNotRecorded(c.toolNames, fmtInt)), cell(orNotRecorded(c.namesTokens, fmtInt)),
      cell(orNotRecorded(c.listing, fmtUsd)), cell(orNotRecorded(c.calls, fmtInt)), cell(orNotRecorded(c.result, fmtUsd))];
  });
  const plugins = list(J, 'plugins').map((p) => [cell(str(get(p, 'plugin')) || 'plugin'), cell(fmtInt(get(p, 'skills'))), cell(fmtInt(get(p, 'uses'))), cell(fmtInt(get(p, 'listingTokensEst')))]);
  return '<section class="card"><h3>Connectors and plugins</h3>' +
    '<p class="reading">"Listing cost" is what the server name and its instructions cost, re-read on every call. A server marked "not connected (sign-in stub)" has only a sign-in stub in these transcripts.</p>' +
    table(['Server', 'Status', 'Tool names', 'Name and instruction tokens (est.)', 'Listing cost: re-read on every call', 'Calls', 'Result carry cost'], rows, [2, 3, 4, 5, 6]) +
    '<h4>Plugins</h4>' + table(['Plugin', 'Skills', 'Uses', 'Listing tokens (est.)'], plugins, [1, 2, 3]) + '</section>';
}

function tables() {
  // tables keep the analyser's order (already sorted by cost); they are not re-sorted here
  const allSessions = list(J, 'sessions');
  const sessions = allSessions.slice(0, 25);
  const allSkills = list(J, 'skills');
  const skills = allSkills.slice(0, 30);
  const listingBy = new Map();
  for (const s of list(sect(J, 'listings'), 'skills')) listingBy.set(str(get(s, 'name')), num(get(s, 'listingCarryCostUsd')));
  const agents = list(sect(J, 'agents'), 'rows');
  const rr = sect(J, 'repeatedReads');
  const allReads = list(rr, 'top');
  const reads = topRowsOf(allReads);
  const allBig = list(sect(J, 'bigResults'), 'top');
  const big = topRowsOf(allBig);
  const sched = list(J, 'scheduled');
  const block = (sum, inner) => '<details><summary>' + esc(sum) + '</summary>' + inner + '</details>';
  return (
    '<h2 id="h-tables">Tables for a careful reader</h2>' +
    connectorsCard() +
    block(topTitle('Sessions', sessions.length, allSessions.length) + ' by estimated cost',
      table(['Session', 'Label', 'Project folder', 'Calls', 'Cost', 'Peak context', 'Context above ' + fmtCompact(LIMIT) + ' tokens', 'Main model', 'Sub-agent cost', 'Active hours'],
        sessions.map((s) => [cell(str(get(s, 'shortId'))), cell(str(get(s, 'label')) || '-'), cell(str(get(s, 'project'))),
          cell(fmtInt(get(s, 'calls'))), cell(fmtUsd(get(s, 'costUsd'))), cell(orNotRecorded(num(get(s, 'peakContext')), fmtInt)),
          cell(orNotRecorded(num(get(s, 'excessAboveLimitTokens')), fmtInt)), cell(str(get(s, 'mainModel'))),
          cell(fmtUsd(get(s, 'subagentCostUsd'))), cell(valueText(get(s, 'activeHours')))]),
        [3, 4, 5, 6, 8, 9])) +
    block(topTitle('Skills', skills.length, allSkills.length) + ' (analyser order)',
      table(['Skill', 'Uses', 'Body size (est. tokens)', 'First ' + FIRST_N + ' calls after each use', 'Listing cost: re-read on every call'],
        skills.map((s) => {
          const name = str(get(s, 'name'));
          return [cell(name), cell(fmtInt(get(s, 'uses'))), cell(orNotRecorded(num(get(s, 'bodyTokensEst')), fmtInt)),
            cell(orNotRecorded(num(get(s, 'attributedCostFirst15Usd')), fmtUsd)), cell(orNotRecorded(listingBy.has(name) ? listingBy.get(name) : null, fmtUsd))];
        }),
        [1, 2, 3, 4])) +
    block('Agents by type and model',
      table(['Agent type', 'Model', 'Runs', 'Calls', 'Cost', 'Avg cost per run', 'Avg peak context'],
        agents.map((a) => [cell(str(get(a, 'agentType'))) + (nestedOf(get(a, 'nestedUnder')) ? ' <span class="small muted">in ' + esc(nestedOf(get(a, 'nestedUnder'))) + '</span>' : ''), cell(str(get(a, 'model'))), cell(fmtInt(get(a, 'runs'))), cell(fmtInt(get(a, 'calls'))),
          cell(fmtUsd(get(a, 'costUsd'))), cell(fmtUsd(get(a, 'avgCostPerRun'))), cell(fmtInt(get(a, 'avgPeakContext')))]),
        [2, 3, 4, 5, 6])) +
    block(topTitle('Repeated reads', reads.length, allReads.length),
      '<p class="small muted">' + esc(nw(get(rr, 'reads'), 'read')) + ' of ' + esc(nw(get(rr, 'distinctFiles'), 'file')) + '; re-read tokens (est.) ' + esc(fmtInt(get(rr, 'rereadTokensEst'))) + '.</p>' +
      table(['File path', 'Reads', 'Sessions'], reads.map((r) => [cell(str(get(r, 'path'))), cell(fmtInt(get(r, 'reads'))), cell(fmtInt(get(r, 'sessions')))]), [1, 2])) +
    block(topTitle('Big results', big.length, allBig.length),
      table(['Session', 'Tool', 'Result tokens (est.)', 'Carry cost'], big.map((b) => [cell(str(get(b, 'session'))), cell(str(get(b, 'tool'))), cell(fmtInt(get(b, 'estTokens'))), cell(fmtUsd(get(b, 'carryCostUsd')))]), [2, 3])) +
    block('Scheduled tasks',
      table(['Task', 'Cron', 'Fires', 'Cost', 'Floor used (tokens)', 'Cost above the floor used (the larger of the configured floor and the median fresh-session start)'],
        sched.map((s) => [cell(str(get(s, 'taskId')) || 'task'), cell(str(get(s, 'cron')) || 'not recorded'), cell(nw(get(s, 'fires'), 'fire')), cell(fmtUsd(get(s, 'costUsd'))),
          cell(fmtInt(num(get(s, 'floorTokensUsed')) ?? USED_FLOOR ?? FLOOR)),
          cell(orNotRecorded(num(get(s, 'excessAboveFloorCostUsd')), fmtUsd))]),
        [2, 3, 4, 5])) +
    ''
  );
}

function about() {
  return '<details class="about"><summary>About this page</summary>' +
    '<p class="small muted">The page CSS is generated by the renderer from theme tokens and is not built with the astryx build script.</p></details>';
}

function notes() {
  const opts = ['Whole page', 'The answer', 'Charts', 'Ranked fixes', 'Tables']
    .map((o) => '<option>' + esc(o) + '</option>').join('');
  return (
    '<section class="note-box" aria-labelledby="h-notes"><h2 id="h-notes" style="margin-top:0">Your notes</h2>' +
    '<label for="vu-n-about">About</label><select id="vu-n-about">' + opts + '</select>' +
    '<label for="vu-n-text">What is unclear, or where do you want more detail?</label>' +
    '<textarea id="vu-n-text" rows="4"></textarea>' +
    '<div class="row-actions"><button class="btn btn-primary" type="button" id="vu-n-save">Save</button>' +
    '<button class="btn" type="button" id="vu-n-copy">Copy notes for chat</button></div>' +
    '<p id="vu-n-msg" class="small muted" aria-live="polite"></p>' +
    '<ol id="vu-n-list"></ol></section>'
  );
}

// ---------- assemble ----------
const bodyHtml = [header(), answer(), charts(), fixes(), tables(), about(), notes()].join('\n');
const slugAttr = themeSlug ? ' data-astryx-theme="' + esc(themeSlug) + '"' : '';
const head =
  '<meta charset="utf-8">\n' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
  '<meta name="generator" content="view-usage render-page">\n' +
  '<title>' + esc(TITLE) + '</title>\n';
const style =
  '<style>\n' + DEFAULT_TOKENS.trim() + '\n' +
  (themeCss ? '/* theme: from --theme-css */\n' + themeCss + '\n' : '') +
  PAGE_CSS.trim() + '\n</style>';
const cfg = '<script>window.VU_KEY = ' + JSON.stringify(storeKey).replace(/</g, '\\u003c') +
  '; window.VU_NOTES_KEY = ' + JSON.stringify(notesKey).replace(/</g, '\\u003c') +
  '; window.VU_RULES = ' + JSON.stringify(rulesVersion).replace(/</g, '\\u003c') + ';</script>';
const page =
  '<!doctype html>\n<html lang="en"' + slugAttr + '>\n<head>\n' + head + style + '\n</head>\n<body>\n' +
  '<main class="wrap">\n' + bodyHtml + '\n</main>\n' + cfg + '\n<script>\n' + PAGE_SCRIPT + '</script>\n</body>\n</html>\n';

// the script text must not close its own element
if (/<\/script/i.test(PAGE_SCRIPT)) {
  process.stderr.write('render-page: internal script text is unsafe\n');
  process.exit(1);
}

try {
  fs.writeFileSync(opts.out, page, 'utf8');
} catch (e) {
  process.stderr.write('render-page: cannot write the output file (' + (e && e.code ? e.code : 'unwritable') + ')\n');
  process.exit(1);
}
process.stdout.write('render-page: wrote ' + page.split('\n').length + ' lines\n');
