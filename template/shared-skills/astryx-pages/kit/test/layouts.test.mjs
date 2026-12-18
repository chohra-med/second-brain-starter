// layouts.test.mjs: the review and report layouts. The build checks always run. The clicks in headless Chrome (local file, name
// lookups blocked) run only with ASX_BROWSER_TEST=1, as in asx-page.test.mjs.
// Run: node --test --test-concurrency=2 test/layouts.test.mjs (Node 22+). ASX_CHROME names another Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.ASX_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SKIP = process.env.ASX_BROWSER_TEST !== '1' ? 'set ASX_BROWSER_TEST=1 to start a local headless Chrome' : !fs.existsSync(CHROME) && 'Chrome not found';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-layout-test-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const second = path.join(tmp, 'theme-second.css');
fs.writeFileSync(second, fs.readFileSync(path.join(kit, 'theme-sample.css'), 'utf8').replaceAll('"sample"', '"second"'));
let n = 0;
function build(body, extra = []) {
  const f = path.join(tmp, `b${++n}.html`), out = path.join(tmp, `o${n}.html`); fs.writeFileSync(f, body);
  const r = spawnSync('node', [path.join(kit, 'build-page.mjs'), '--theme', path.join(kit, 'theme-sample.css'), '--body', f, '--title', 'Test', '--out', out, ...extra], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr, file: out, page: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '' };
}
const bodyOf = (t) => { const s = fs.readFileSync(path.join(kit, 'templates', t), 'utf8'); return s.slice(s.indexOf('<body>') + 6, s.indexOf('<!-- ASX:SCRIPT:BEGIN -->')); };
const review = bodyOf('review-page.html');
const report = bodyOf('report-page.html');
const without = (s, part) => { assert.ok(s.includes(part), 'the template no longer holds: ' + part); return s.replace(part, ''); };

test('the review template builds without a warning', () => { const r = build(review); assert.equal(r.status, 0, r.out); assert.doesNotMatch(r.out, /WARN|FAIL/); });
test('another page gets nothing of the layouts', () => {
  const r = build('<main class="asx-main"><h1>Old page</h1></main>'); assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.page, /asx-lay|--asx-l0|layouts\/decide/);
  assert.equal(build('<main><p>x</p></main>', ['--second-theme', second]).status, 2, 'a second theme needs a layout');
});
for (const [what, part, msg] of [
  ['a page version', ' data-asx-version="2026-01-16-1410"', /needs data-asx-version/],
  ['a recommendation', '<p class="asx-dec__rec"><strong>Yes, keep the short list.</strong></p>', /Q1 has no recommendation/],
  ['what happens after a yes', '<div class="asx-dec__after"><dt>After a yes</dt><dd>I use the same list on the two other sample screens.</dd></div>', /Q1 does not say what happens after a yes/],
  ['the minutes', 'About 3 minutes for all 4; the', /about how many minutes/],
]) test(`a review page without ${what} fails`, () => { const r = build(without(review, part)); assert.equal(r.status, 1); assert.match(r.out, msg); });
test('a comparison with only one side fails', () => { const r = build(review.replace('class="is-after"', 'class="is-other"')); assert.equal(r.status, 1); assert.match(r.out, /without both is-before and is-after/); });
test('a decision without pictures warns unless the page says nothing looks different', () => { const r = build(review.replace('data-asx-short="The release day" data-asx-visual="none"', 'data-asx-short="The release day"')); assert.equal(r.status, 0); assert.match(r.out, /WARN the decision Q2 shows no before and after/); });
test('two brands give one page with a switch', () => {
  const r = build(review, ['--second-theme', second, '--labels', 'One,Two']); assert.equal(r.status, 0, r.out);
  assert.match(r.page, /data-asx-themes="sample:One,second:Two"/); assert.doesNotMatch(r.page, /url\(["']?https?:/);
});

async function browser(file, init) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--host-resolver-rules=MAP * ~NOTFOUND', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--remote-allow-origins=*', 'about:blank'], { stdio: 'ignore' });
  const f = path.join(dir, 'DevToolsActivePort'); for (let i = 0; i < 100 && !fs.existsSync(f); i++) await new Promise((r) => setTimeout(r, 100));
  const [port, p] = fs.readFileSync(f, 'utf8').trim().split('\n'); const ws = new WebSocket(`ws://127.0.0.1:${port}${p}`); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const w = new Map(); let loaded = () => {}; const errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const x = w.get(d.id); w.delete(d.id); d.error ? x.rej(new Error(JSON.stringify(d.error))) : x.res(d.result); } else if (d.method === 'Page.loadEventFired') loaded(); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.text); };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; w.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); const S = (m, q) => send(m, q, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false }); await S('Page.addScriptToEvaluateOnNewDocument', { source: init });
  const nav = async () => { const l = new Promise((r) => { loaded = r; }); await S('Page.navigate', { url: 'file://' + file }); await l; };
  const ev = async (e) => { const r = await S('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
  const click = async (js, times = 1) => { const q = await ev(`(function(){var e=${js};e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`); for (let i = 1; i <= times; i++) for (const type of ['mousePressed', 'mouseReleased']) await S('Input.dispatchMouseEvent', { type, x: q.x, y: q.y, button: 'left', clickCount: i }); await new Promise((r) => setTimeout(r, 60)); };
  return { S, ev, click, nav, errors, async close() { ws.close(); const e = new Promise((r) => proc.once('exit', r)); proc.kill(); await e; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } };
}
test('Approve, Comment, Reject, the extra switch, reload and copy', { skip: SKIP }, async () => {
  const b = await browser(build(review).file, `window.__c=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:function(t){window.__c.push(t);return Promise.resolve()}},configurable:true});`);
  const btn = (id, t) => `[...document.querySelectorAll('#${id} .asx-dock button')].find(x=>x.textContent==='${t}'&&x.offsetParent)`; const count = () => b.ev(`document.querySelector('.asx-rail__count').textContent`); const pause = () => new Promise((r) => setTimeout(r, 500));
  try {
    await b.nav(); assert.equal(await count(), '0 of 4 answered');
    await b.click(`document.querySelector('#q1 .asx-extra input')`); assert.equal(await count(), '0 of 4 answered', 'the extra switch alone is not an answer');
    await b.click(btn('q1', 'Approve'), 2); assert.equal(await count(), '1 of 4 answered', 'a double click answers one decision');
    await pause(); await b.click(btn('q2', 'Reject')); await b.S('Input.insertText', { text: 'One week later' }); await b.click(btn('q2', 'Done'));
    await pause(); await b.click(btn('d1', 'Comment')); await b.click(btn('d1', 'Save comment')); assert.equal(await count(), '2 of 4 answered', 'an empty comment is not an answer');
    await b.S('Input.insertText', { text: 'Oldest first on page two' }); await b.click(btn('d1', 'Save comment')); assert.equal(await count(), '3 of 4 answered');
    await b.nav(); assert.equal(await count(), '3 of 4 answered', 'answers come back after a reload');
    await b.click(`document.querySelector('.asx-rail__copy')`);
    assert.equal(await b.ev('window.__c.pop()'), 'Test: my answers (page sample-review, version 2026-01-16-1410)\n3 of 4 answered\n\nQ1. Is this the sample screen you want?\n   APPROVED (Yes, keep the short list.)\n   EXTRA: Make a reel\nQ2. Release the sample on 20 January?\n   REJECTED. Comment: One week later\nD1. Sort order?\n   COMMENT: Oldest first on page two\n\nStill open: D2');
    await b.click(`document.querySelector('#q1 .asx-zoom')`); assert.equal(await b.ev(`document.querySelector('#q1 .asx-dec__body').hidden`), true, 'an answered decision is folded');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
test('eleven decisions bring the filters', { skip: SKIP }, async () => {
  const row = (i) => `<article class="asx-dec" id="x${i}" data-asx-id="X${i}"><h3 class="asx-dec__q">Row ${i}?</h3><p class="asx-dec__rec"><strong>Yes.</strong></p></article>`;
  const many = review.replace('</article>\n    </section>\n  </div>', '</article>' + [1, 2, 3, 4, 5, 6, 7].map(row).join('') + '</section></div>');
  const r = build(many); assert.equal(r.status, 0, r.out); const b = await browser(r.file, '');
  const seg = (t) => `[...document.querySelectorAll('.asx-filters button')].find(x=>x.textContent.startsWith('${t}'))`; const shown = () => b.ev(`[...document.querySelectorAll('.asx-dec')].filter(d=>d.offsetParent).length`);
  try {
    await b.nav(); assert.equal(await shown(), 11); await b.click(`document.querySelector('#x1 .asx-answers button')`);
    await b.click(seg('Answered')); assert.equal(await shown(), 1); await b.click(seg('Open')); assert.equal(await shown(), 10); await b.click(seg('All')); assert.equal(await shown(), 11); assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
test('printing opens every closed part, uses the light look and puts all back', { skip: SKIP }, async () => {
  const b = await browser(build(review).file, '');
  try {
    await b.nav(); const parts = () => b.ev(`[...document.querySelectorAll('.asx-behind details')].filter(d=>d.open).length`); assert.equal(await parts(), 0);
    await b.ev(`window.dispatchEvent(new Event('beforeprint'))`); assert.equal(await parts(), 3); assert.equal(await b.ev(`document.documentElement.getAttribute('data-theme')`), 'light');
    await b.ev(`window.dispatchEvent(new Event('afterprint'))`); assert.equal(await parts(), 0); assert.equal(await b.ev(`document.documentElement.getAttribute('data-theme')`), null); assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});

test('an answered decision keeps its number, names its state, stands out from the page, and no button jumps', { skip: SKIP }, async () => {
  const b = await browser(build(review).file, ''); const pause = () => new Promise((r) => setTimeout(r, 500));
  const btn = (id, t) => `[...document.querySelectorAll('#${id} .asx-answers button')].find(x=>x.textContent==='${t}')`;
  const widths = (id) => b.ev(`[...document.querySelectorAll('#${id} .asx-answers button')].map(x=>Math.round(x.getBoundingClientRect().width)).join()`);
  // the fill of a mark against the ground under it (WCAG 1.4.11 asks 3:1)
  const stands = (sel) => b.ev(`(function(){var rgb=function(s){return s.match(/[\\d.]+/g).map(Number)},lum=function(c){var f=function(v){v/=255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])};var m=document.querySelector('${sel}'),e=m.parentElement,g;while(e){g=rgb(getComputedStyle(e).backgroundColor);if(g[3]===undefined||g[3]===1)break;e=e.parentElement}if(!e)g=[255,255,255];var a=lum(rgb(getComputedStyle(m).backgroundColor)),c=lum(g);return (Math.max(a,c)+.05)/(Math.min(a,c)+.05)})()`);
  try {
    await b.nav(); const n1 = await b.ev(`document.querySelector('#q1 .asx-mark').textContent`), n2 = await b.ev(`document.querySelector('#q2 .asx-mark').textContent`), before = await widths('q2');
    assert.equal(new Set(before.split(',')).size, 1, 'three buttons of one width');
    await b.click(btn('q1', 'Approve')); await pause(); await b.click(btn('q2', 'Reject')); await pause();
    assert.equal(await widths('q2'), before, 'a chosen answer does not move the buttons');
    assert.match(await b.ev(`getComputedStyle(${btn('q2', 'Reject')},'::before').content`), /\u2715/, 'a rejection never shows a tick');
    assert.equal(await b.ev(`document.querySelector('#q1 .asx-mark').textContent`), n1); assert.equal(await b.ev(`document.querySelector('#q2 .asx-mark').textContent`), n2);
    assert.deepEqual(await b.ev(`[...document.querySelectorAll('.asx-rail__state')].slice(0,2).map(x=>x.textContent+' '+x.dataset.v)`), ['Approved approve', 'Rejected reject']);
    for (const s of ['#q1 .asx-mark', '#q2 .asx-mark', '.asx-rail__list li:nth-child(1) .asx-mark']) { const r = await stands(s); assert.ok(r >= 3, `${s} stands out only ${r.toFixed(2)}:1`); }
    await b.click(btn('d1', 'Reject'), 2); assert.equal(await b.ev(`document.querySelector('.asx-rail__count').textContent`), '3 of 4 answered', 'a double click on Reject in a small decision keeps the rejection');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});

// ---------- report page ----------
test('the report template builds without a warning, with both style files', () => { const r = build(report); assert.equal(r.status, 0, r.out); assert.doesNotMatch(r.out, /WARN|FAIL/); assert.match(r.page, /layouts\/report\.css/); });
test('the review page does not carry the report styles', () => assert.doesNotMatch(build(review).page, /layouts\/report\.css/));
for (const [what, from, to, msg] of [
  ['a finding without a weight', '<p class="asx-weight is-now">Fix this week</p>', '', /has no weight/],
  ['a finding without a first step', '<p class="asx-find__step">Give the first row its own look</p>', '', /has no first step/],
  ['a link without a target', 'href="#part-1">What readers did</a></p>', 'href="#part-9">What readers did</a></p>', /links without a target: part-9/],
]) test(`a report with ${what} fails`, () => { assert.ok(report.includes(from)); const r = build(report.replace(from, to)); assert.equal(r.status, 1); assert.match(r.out, msg); });
test('a code link opens its closed part, open all works, and the decision can be answered and copied', { skip: SKIP }, async () => {
  const b = await browser(build(report).file, `window.__c=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:function(t){window.__c.push(t);return Promise.resolve()}},configurable:true});`);
  const open = (id) => b.ev(`document.getElementById('${id}').open`);
  try {
    await b.nav(); assert.equal(await open('codes'), false);
    await b.click(`document.querySelector('#f1 .asx-code')`); await new Promise((r) => setTimeout(r, 120));
    assert.equal(await open('codes'), true); assert.equal(await b.ev(`(function(){var r=document.getElementById('code-R01').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()`), true, 'the code is on the screen');
    await b.click(`document.querySelector('[data-asx-open-all]')`); assert.equal(await b.ev(`[...document.querySelectorAll('details.asx-part')].every(d=>d.open)`), true);
    await b.click(`document.querySelector('[data-asx-open-all]')`); assert.equal(await b.ev(`[...document.querySelectorAll('details.asx-part')].some(d=>d.open)`), false);
    await b.click(`[...document.querySelectorAll('#d1 .asx-answers button')].find(x=>x.textContent==='Approve')`); await b.click(`document.querySelector('[data-asx-copy-slot] button')`);
    assert.match(await b.ev('window.__c.pop()'), /1 of 1 answered[\s\S]*1\. Make the first row stand out\?\n   APPROVED \(Yes, this week\.\)/);
    await b.click(`document.querySelector('#f1 .asx-zoom')`); assert.equal(await b.ev(`document.querySelector('dialog').open`), true); assert.equal(await b.ev(`document.querySelectorAll('.asx-light__pic .asx-pic__mark').length`), 1, 'the mark stays on the large picture');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
