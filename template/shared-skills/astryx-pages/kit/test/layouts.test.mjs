// layouts.test.mjs: the review, report and scenes layouts. The build checks always run. The clicks in headless Chrome (local file, name
// lookups blocked) run only with ASX_BROWSER_TEST=1, as in asx-page.test.mjs.
// Run: node --test --test-concurrency=2 test/layouts.test.mjs (Node 22+). ASX_CHROME names another Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  // wait 150 ms after scrolling, then read the position: read at once, a click could miss a control that was still moving (7 of 40 runs)
  const click = async (js, times = 1) => { await ev(`(function(){var e=${js};e.scrollIntoView({block:'center'})})()`); await new Promise((r) => setTimeout(r, 150)); const q = await ev(`(function(){var e=${js};var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`); for (let i = 1; i <= times; i++) for (const type of ['mousePressed', 'mouseReleased']) await S('Input.dispatchMouseEvent', { type, x: q.x, y: q.y, button: 'left', clickCount: i }); await new Promise((r) => setTimeout(r, 60)); };
  return { S, ev, click, nav, errors, async close() { ws.close(); const e = new Promise((r) => proc.once('exit', r)); proc.kill(); await e; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } };
}
test('Approve, Comment, Reject, the extra switch, reload and copy', { skip: SKIP }, async () => {
  const b = await browser(build(review).file, `window.__c=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:function(t){window.__c.push(t);return Promise.resolve()}},configurable:true});`);
  const btn = (id, t) => `[...document.querySelectorAll('#${id} .asx-dock button, #${id} .asx-say button')].find(x=>x.textContent==='${t}'&&x.offsetParent)`; const count = () => b.ev(`document.querySelector('.asx-rail__count').textContent`); const pause = () => new Promise((r) => setTimeout(r, 500));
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
test('data-asx-comment keeps a comment field open on every card', { skip: SKIP }, async () => {
  const b = await browser(build(review.replace('<main ', '<main data-asx-comment="Fixes you want" ')).file, `window.__c=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:function(t){window.__c.push(t);return Promise.resolve()}},configurable:true});`);
  const count = () => b.ev(`document.querySelector('.asx-rail__count').textContent`);
  try {
    await b.nav();
    assert.equal(await b.ev(`document.querySelector('#q1 .asx-say').hidden`), false, 'the field is open from the start');
    assert.equal(await b.ev(`document.querySelector('#q1 .asx-say label').textContent`), 'Fixes you want');
    assert.equal(await b.ev(`document.querySelector('#d1 .asx-say').hidden`), true, 'a small decision keeps its closed field');
    assert.equal(await b.ev(`!!document.querySelector('#q1 .asx-dock .asx-say')`), false, 'the open field is not inside the floating bar');
    assert.equal(await b.ev(`document.querySelector('#q1 .asx-dock').nextElementSibling.classList.contains('asx-say')`), true, 'it sits right under the bar');
    await b.click(`document.querySelector('#q1 .asx-say textarea')`); await b.S('Input.insertText', { text: 'Shorter intro' });
    assert.equal(await count(), '0 of 4 answered', 'typing alone is a draft, not an answer');
    await b.click(`[...document.querySelectorAll('#q1 .asx-dock button')].find(x=>x.textContent==='Comment')`);
    assert.equal(await b.ev(`document.querySelector('#q1 .asx-say').hidden`), false, 'Comment does not close the open field');
    await b.click(`[...document.querySelectorAll('#q1 .asx-say button')].find(x=>x.textContent==='Save comment'&&x.offsetParent)`);
    assert.equal(await count(), '1 of 4 answered');
    await b.click(`document.querySelector('.asx-rail__copy')`);
    assert.match(await b.ev('window.__c.pop()'), /COMMENT: Shorter intro/);
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
test('a tall video fits the screen and the floating bar shows only its buttons', { skip: SKIP }, async () => {
  const tall = review.replace('<p class="asx-dec__rec">', '<video width="1080" height="1920" style="width:100%;height:auto"></video><div style="height:3000px"></div><p class="asx-dec__rec">');
  const r = build(tall); assert.equal(r.status, 0, r.out); const b = await browser(r.file, '');
  try {
    await b.nav();
    const vh = await b.ev('window.innerHeight'), h = await b.ev(`document.querySelector('#q1 video').getBoundingClientRect().height`);
    assert.ok(h <= vh * 0.76, `the video is ${h} px high on a ${vh} px screen`);
    await b.ev(`document.querySelector('#q1').scrollIntoView(); new Promise(r=>setTimeout(r,300))`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await b.ev(`document.querySelector('#q1 .asx-dock').classList.contains('is-stuck')`), true, 'the bar floats while the content is below the screen');
    assert.equal(await b.ev(`getComputedStyle(document.querySelector('#q1 .asx-dock .asx-dec__rec')).display`), 'none', 'the floating bar hides the recommendation');
    assert.equal(await b.ev(`(function(){var v=document.querySelector('#q1 video').getBoundingClientRect(),d=document.querySelector('#q1 .asx-dock').getBoundingClientRect();return d.left>=v.right-1||d.top>=v.bottom-1||d.bottom<=v.top+1})()`), true, 'the floating bar never covers the video');
    await b.ev(`document.querySelector('#q1 .asx-dock__pin').scrollIntoView({block:'center'})`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await b.ev(`document.querySelector('#q1 .asx-dock').classList.contains('is-stuck')`), false, 'at its own place the bar shows the recommendation again');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});

// ---------- the comment beside the video ----------
const tallPoster = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%221080%22%20height%3D%221920%22%3E%3Crect%20width%3D%221080%22%20height%3D%221920%22%20fill%3D%22%23dde3e8%22/%3E%3C/svg%3E';
const rect = (sel) => `(function(){var r=document.querySelector('${sel}').getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,h:r.height}})()`;
async function phone(b) { await b.S('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await b.nav(); }
test('a card with a reel shows the comment field beside the reel on a wide screen and under it on a phone', { skip: SKIP }, async () => {
  const card = `<article class="asx-dec" id="v1" data-asx-id="V1" data-asx-short="The reel" data-asx-visual="none" data-asx-where="here"><h2 class="asx-dec__q">Is the reel right?</h2><p>The first cut.</p><figure><video controls preload="none" width="1080" height="1920" poster="${tallPoster}"></video><figcaption>The reel, 20 seconds.</figcaption></figure><dl class="asx-dec__notes"><div><dt>Why</dt><dd>It is short.</dd></div><div class="asx-dec__after"><dt>After a yes</dt><dd>It goes in the package.</dd></div></dl><p class="asx-dec__rec"><strong>Yes, keep it.</strong></p></article>`;
  const r = build(review.replace('<main ', '<main data-asx-comment="Fixes you want" ').replace('<div class="asx-decs">', '<div class="asx-decs">' + card)); assert.equal(r.status, 0, r.out);
  const b = await browser(r.file, '');
  try {
    await b.nav(); await b.ev(`document.querySelector('#v1').scrollIntoView()`);
    let v = await b.ev(rect('#v1 video')), s = await b.ev(rect('#v1 .asx-say')), d = await b.ev(rect('#v1 .asx-dock')), vh = await b.ev('innerHeight');
    assert.ok(v.h > 100 && v.h <= vh * 0.76, `the reel is ${v.h} px high on a ${vh} px screen`);
    assert.ok(s.l >= v.r - 1 && s.t < v.b, `the comment field stands beside the reel (field ${JSON.stringify(s)}, reel ${JSON.stringify(v)})`);
    assert.ok(d.l >= v.r - 1, 'the answer bar stands beside the reel');
    assert.equal(await b.ev(`document.querySelector('#v1 .asx-dock').nextElementSibling.classList.contains('asx-say')`), true, 'the field sits right under the bar');
    assert.equal(await b.ev(`document.querySelectorAll('#q1 .asx-dec__side').length`), 0, 'a card without a video keeps one column');
    await phone(b); await b.ev(`document.querySelector('#v1').scrollIntoView()`);
    v = await b.ev(rect('#v1 video')); s = await b.ev(rect('#v1 .asx-say'));
    assert.ok(s.t >= v.b - 1, 'on a phone the comment field stays under the reel');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});

// ---------- scene review ----------
const scenes = bodyOf('scene-review-page.html');
test('the scene review template builds without a warning, with the scene styles', () => { const r = build(scenes); assert.equal(r.status, 0, r.out); assert.doesNotMatch(r.out, /WARN|FAIL/); assert.match(r.page, /layouts\/scenes\.css/); });
test('a review page does not carry the scene styles', () => assert.doesNotMatch(build(review).page, /layouts\/scenes\.css/));
for (const [what, from, to, msg] of [
  ['a scene without its captions', '<div data-asx-field="captions">', '<div>', /scene S1: the scene sheet has no captions part/],
  ['a scene whose player has no end', ' data-asx-start="4" data-asx-end="8"', ' data-asx-start="4"', /scene S2: its video needs data-asx-start and data-asx-end/],
  ['a scene whose end comes before its start', ' data-asx-start="4" data-asx-end="8"', ' data-asx-start="4" data-asx-end="3"', /scene S2: its video needs data-asx-start and data-asx-end/],
  ['a scene without a still', /poster="[^"]+" src="sample-reel\.mp4" data-asx-start="0"/, 'src="sample-reel.mp4" data-asx-start="0"', /scene S1: its video needs a still as poster/],
  ['a scene page without the minutes', 'About 3 minutes for both.', 'Both.', /about how many minutes/],
]) test(`a scene review with ${what} fails`, () => { assert.ok(typeof from === 'string' ? scenes.includes(from) : from.test(scenes), 'the template no longer holds: ' + from); const r = build(scenes.replace(from, to)); assert.equal(r.status, 1, r.out); assert.match(r.out, msg); });
test('a scene review: the strip picks a scene, the comment sits beside the player, answers copy per scene number', { skip: SKIP }, async () => {
  const b = await browser(build(scenes).file, `window.__c=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:function(t){window.__c.push(t);return Promise.resolve()}},configurable:true});`);
  const count = () => b.ev(`document.querySelector('.asx-strip .asx-rail__count').textContent`); const pause = () => new Promise((r) => setTimeout(r, 500));
  try {
    await b.nav(); assert.equal(await count(), '0 of 2 answered');
    assert.equal(await b.ev(`document.querySelectorAll('.asx-strip__list li').length`), 2, 'one strip entry per scene');
    assert.equal(await b.ev(`document.querySelectorAll('.asx-strip__list img.asx-strip__still').length`), 2, 'each entry shows the scene still');
    assert.equal(await b.ev(`document.querySelector('.asx-top').nextElementSibling.classList.contains('asx-strip')`), true, 'the strip stands under the top, before the scenes');
    assert.deepEqual(await b.ev(`[...document.querySelectorAll('.asx-scene .asx-mark')].map(m=>m.textContent)`), ['1', '2'], 'the circle holds the scene number');
    assert.equal(await b.ev(`document.querySelector('#s1 .asx-say').hidden`), false, 'the comment field is open from the start');
    assert.equal(await b.ev(`document.querySelector('#s1 .asx-say label').textContent`), 'What to change in this scene');
    const v = await b.ev(rect('#s1 video')), s = await b.ev(rect('#s1 .asx-say')), sh = await b.ev(rect('#s1 .asx-scene__sheet'));
    assert.ok(s.l >= v.r - 1 && s.t < v.b, 'the comment field stands beside the player');
    assert.ok(sh.t >= s.b - 1 || sh.l >= s.r - 1, 'the scene sheet follows the answer bar and the field');
    assert.equal(await b.ev(`new Set([...document.querySelectorAll('#s1 .asx-answers button')].map(x=>Math.round(x.getBoundingClientRect().top))).size`), 1, 'the three answers share one row');
    assert.equal(await b.ev(`new Set([...document.querySelectorAll('#s1 .asx-answers button')].map(x=>Math.round(x.getBoundingClientRect().width))).size`), 1, 'and have one width');
    await b.click(`document.querySelectorAll('.asx-strip__list a')[1]`); await new Promise((r) => setTimeout(r, 900));
    const top = await b.ev(`document.querySelector('#s2').getBoundingClientRect().top`), strip = await b.ev(`document.querySelector('.asx-strip').getBoundingClientRect().bottom`);
    assert.ok(top >= strip - 2 && top < 260, `a press on the strip brings scene 2 to the top, under the strip (top ${top}, strip ${strip})`);
    await b.click(`document.querySelector('#s2 .asx-say textarea')`); await b.S('Input.insertText', { text: 'Shorter cards' });
    await b.click(`[...document.querySelectorAll('#s2 .asx-say button')].find(x=>x.textContent==='Save comment'&&x.offsetParent)`); await pause();
    assert.equal(await count(), '1 of 2 answered');
    assert.equal(await b.ev(`document.querySelectorAll('.asx-strip__list .asx-mark')[1].dataset.v`), 'comment', 'the strip marks the answered scene');
    await b.click(`document.querySelector('.asx-strip .asx-rail__copy')`);
    assert.equal(await b.ev('window.__c.pop()'), 'Test: my answers (page sample-scenes, version 2026-01-16-1410)\nReel: /full/path/to/sample-reel.mp4\n1 of 2 scenes answered\n\nScene 1 \u00B7 The question \u00B7 0:00.0 to 0:04.0\n   NO ANSWER YET\nScene 2 \u00B7 Three cards \u00B7 0:04.0 to 0:08.0\n   COMMENT: Shorter cards');
    await b.click(`[...document.querySelectorAll('#s1 .asx-answers button')].find(x=>x.textContent==='Approve')`); await pause();
    assert.equal(await count(), '2 of 2 answered'); assert.equal(await b.ev(`document.querySelector('#s1 .asx-dec__body').hidden`), true, 'an answered scene folds to one line');
    await b.click(`document.querySelector('.asx-strip .asx-rail__copy')`);
    assert.match(await b.ev('window.__c.pop()'), /2 of 2 scenes answered\n\nScene 1 \u00B7 The question \u00B7 0:00\.0 to 0:04\.0\n   APPROVED\nScene 2/);
    await phone(b); await b.click(`document.querySelector('#s2 .asx-dec__again')`); await pause();
    const pv = await b.ev(rect('#s2 video')), ps = await b.ev(rect('#s2 .asx-say'));
    assert.ok(pv.h > 100, 'the opened scene shows its player again');
    assert.ok(ps.t >= pv.b - 1, 'on a phone the field stays under the player');
    assert.equal(await b.ev(`document.documentElement.scrollWidth <= innerWidth`), true, 'nothing is wider than the phone');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
// A new version of a reel: one scene carries the answer given on the earlier version, one is new
const S1open = 'data-asx-short="The question"', S2open = 'data-asx-short="Three cards"';
const carried = (was = 'data-asx-was="approve" data-asx-was-note="approved on version 1 as scene 1"') => scenes.replace(S1open, S1open + ' data-asx-new="New scene"').replace(S2open, S2open + ' ' + was);
test('a carried answer that is not approve, comment or reject fails', () => { assert.ok(scenes.includes(S2open)); const r = build(carried('data-asx-was="maybe" data-asx-was-note="from version 1"')); assert.equal(r.status, 1, r.out); assert.match(r.out, /scene S2 has data-asx-was="maybe"/); });
test('a carried answer that does not say where it comes from fails', () => { const r = build(carried('data-asx-was="approve"')); assert.equal(r.status, 1, r.out); assert.match(r.out, /scene S2 carries an answer over but does not say from where/); });
test('a scene review: an answer carried from the earlier version starts the card answered, a new scene is marked, both show in the copied text', { skip: SKIP }, async () => {
  const r = build(carried()); assert.equal(r.status, 0, r.out); assert.doesNotMatch(r.out, /WARN|FAIL/);
  const b = await browser(r.file, `window.__c=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:function(t){window.__c.push(t);return Promise.resolve()}},configurable:true});`);
  const count = () => b.ev(`document.querySelector('.asx-strip .asx-rail__count').textContent`); const pause = () => new Promise((r) => setTimeout(r, 500));
  const copied = async () => { await b.click(`document.querySelector('.asx-strip .asx-rail__copy')`); return b.ev('window.__c.pop()'); };
  try {
    await b.nav(); assert.equal(await count(), '1 of 2 answered', 'the carried answer counts');
    assert.equal(await b.ev(`document.querySelector('#s2 .asx-dec__body').hidden`), true, 'the carried scene starts folded');
    assert.equal(await b.ev(`document.querySelector('#s2 .asx-dec__said').textContent`), 'Approved (approved on version 1 as scene 1)', 'its line says where the answer comes from');
    assert.equal(await b.ev(`document.querySelectorAll('.asx-strip__list .asx-mark')[1].dataset.v`), 'approve', 'the strip marks it approved');
    assert.equal(await b.ev(`document.querySelector('#s1 .asx-new').textContent`), 'New scene', 'the new scene carries the word on its card');
    assert.equal(await b.ev(`document.querySelectorAll('.asx-strip__list li')[0].querySelector('.asx-new').textContent`), 'New scene', 'and in the strip');
    assert.equal(await b.ev(`document.querySelector('#s2 .asx-new')`), null, 'a scene that is not new has no mark');
    assert.equal(await copied(), 'Test: my answers (page sample-scenes, version 2026-01-16-1410)\nReel: /full/path/to/sample-reel.mp4\n1 of 2 scenes answered\n\nScene 1 \u00B7 The question \u00B7 0:00.0 to 0:04.0 (New scene)\n   NO ANSWER YET\nScene 2 \u00B7 Three cards \u00B7 0:04.0 to 0:08.0\n   APPROVED (approved on version 1 as scene 1)');
    await b.click(`document.querySelector('#s2 .asx-dec__again')`); await pause();
    await b.click(`[...document.querySelectorAll('#s2 .asx-answers button')].find(x=>x.textContent==='Approve')`); await pause();
    assert.equal(await count(), '0 of 2 answered', 'a press on Approve takes the carried answer back');
    await b.nav(); assert.equal(await count(), '0 of 2 answered', 'and it stays taken back after a reload');
    await b.click(`[...document.querySelectorAll('#s2 .asx-answers button')].find(x=>x.textContent==='Reject')`); await pause();
    await b.click(`document.querySelector('#s2 .asx-say textarea')`); await b.S('Input.insertText', { text: 'Too fast' });
    await b.click(`[...document.querySelectorAll('#s2 .asx-say button')].find(x=>x.textContent==='Done'&&x.offsetParent)`); await pause();
    assert.match(await copied(), /Scene 2 \u00B7 Three cards \u00B7 0:04\.0 to 0:08\.0\n   REJECTED\. Comment: Too fast$/, 'the new answer replaces the carried one, without its note');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
test('a scene review with three scenes and the copy button keeps every strip entry whole on a wide screen', { skip: SKIP }, async () => {
  const a = scenes.indexOf('<article class="asx-dec asx-scene" id="s2"'), z = scenes.indexOf('</article>', a) + 10; assert.ok(a > 0 && z > a, 'the template no longer holds scene 2');
  const third = scenes.slice(a, z).replace('id="s2"', 'id="s3"').replace('data-asx-id="S2"', 'data-asx-id="S3"').replace('data-asx-scene="2"', 'data-asx-scene="3"');
  const r = build(carried().slice(0, carried().indexOf('</article>', carried().indexOf('id="s2"')) + 10) + third + carried().slice(carried().indexOf('</article>', carried().indexOf('id="s2"')) + 10)); assert.equal(r.status, 0, r.out);
  const b = await browser(r.file, '');
  try {
    await b.nav(); assert.equal(await b.ev(`document.querySelectorAll('.asx-strip__list li').length`), 3);
    assert.equal(await b.ev(`!!document.querySelector('.asx-strip .asx-rail__copy').offsetParent`), true, 'the copy button shows, as one answer is carried');
    const cut = await b.ev(`(function(){var l=document.querySelector('.asx-strip__list').getBoundingClientRect();return [...document.querySelectorAll('.asx-strip__list a')].filter(function(x){var r=x.getBoundingClientRect();return r.right>l.right+1||r.left<l.left-1}).length})()`);
    assert.equal(cut, 0, 'no strip entry is cut at the edge');
    await phone(b); await b.ev(`document.querySelector('#s3').scrollIntoView(); new Promise(r=>setTimeout(r,600))`);
    const seen = await b.ev(`(function(){var l=document.querySelector('.asx-strip__list').getBoundingClientRect(),a=document.querySelector('.asx-strip__list a[aria-current]');if(!a)return 'none';var r=a.getBoundingClientRect();return a.getAttribute('href')+' '+(r.left>=l.left-1&&r.right<=l.right+1)})()`);
    assert.equal(seen, '#s3 true', 'on a phone the strip shows the entry of the scene in view');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
test('a scene review with eight scenes is never wider than the screen, wide or on a phone', { skip: SKIP }, async () => {
  const a = scenes.indexOf('<article class="asx-dec asx-scene" id="s2"'), z = scenes.indexOf('</article>', a) + 10;
  const more = [3, 4, 5, 6, 7, 8].map((k) => scenes.slice(a, z).replace('id="s2"', `id="s${k}"`).replace('data-asx-id="S2"', `data-asx-id="S${k}"`).replace('data-asx-scene="2"', `data-asx-scene="${k}"`)).join('');
  const r = build(scenes.slice(0, z) + more + scenes.slice(z)); assert.equal(r.status, 0, r.out);
  const b = await browser(r.file, '');
  try {
    await b.nav(); assert.equal(await b.ev(`document.querySelectorAll('.asx-strip__list li').length`), 8);
    assert.deepEqual(await b.ev(`[document.documentElement.scrollWidth, innerWidth]`).then(([w, v]) => w <= v), true, 'nothing is wider than a wide screen');
    await phone(b); assert.deepEqual(await b.ev(`[document.documentElement.scrollWidth, innerWidth]`), [390, 390], 'nothing is wider than the phone');
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
const FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'].find((p) => fs.existsSync(p));
test('a scene player plays only its scene', { skip: SKIP || (!FFMPEG && 'ffmpeg not found, so no test clip') }, async () => {
  const clip = path.join(tmp, 'clip.webm');
  const f = spawnSync(FFMPEG, ['-hide_banner', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=3:size=90x160:rate=30', '-c:v', 'libvpx', '-b:v', '100k', clip]); assert.equal(f.status, 0, String(f.stderr));
  const page = scenes.replace('src="sample-reel.mp4" data-asx-start="4" data-asx-end="8"', `src="${pathToFileURL(clip).href}" data-asx-start="1" data-asx-end="2"`);
  const b = await browser(build(page).file, '');
  try {
    await b.nav();
    await b.ev(`(function(){var v=document.querySelector('#s2 video');v.muted=true;v.preload='auto';return new Promise(function(r){v.addEventListener('loadedmetadata',r,{once:true});v.load()})})()`);
    await b.ev(`(function(){var v=document.querySelector('#s2 video');v.currentTime=0.2;return v.play()})()`);
    await new Promise((r) => setTimeout(r, 1800));
    const t = await b.ev(`document.querySelector('#s2 video').currentTime`), stopped = await b.ev(`document.querySelector('#s2 video').paused`);
    assert.equal(stopped, true, 'it stops at the end of the scene');
    assert.ok(t >= 1.9 && t <= 2, `it stops on the last frame of the scene, not after it (at ${t} s)`);
    await b.ev(`(function(){var v=document.querySelector('#s2 video');v.currentTime=2.8;return new Promise(function(r){setTimeout(r,300)})})()`);
    assert.ok(await b.ev(`document.querySelector('#s2 video').currentTime`) <= 2.01, 'a seek past the scene comes back into it');
    await b.ev(`document.querySelector('#s2 video').play()`); await new Promise((r) => setTimeout(r, 300));
    const again = await b.ev(`document.querySelector('#s2 video').currentTime`);
    assert.ok(again >= 1 && again < 1.6, `play after the end starts the scene again (at ${again} s)`);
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
const atQ2 = 'data-asx-short="The release day" data-asx-visual="none">';
test('a decision that sends the reader to another page holds a link to it', () => {
  const away = without(review, atQ2) !== review && review.replace(atQ2, atQ2 + '<p>Watch it on the films page.</p>');
  assert.match(build(away).out, /WARN the decision Q2 sends the reader to another page, file or film but holds no link/);
  const linked = review.replace(atQ2, atQ2 + `<p>Watch it on the films page. <a class="asx-button" href="${pathToFileURL(path.join(kit, 'README.md')).href}">Open the films page</a></p>`);
  assert.doesNotMatch(build(linked).out, /WARN|FAIL/);
  const here = review.replace(atQ2, atQ2.replace('>', ' data-asx-where="here">') + '<p>Watch it on the films page.</p>');
  assert.doesNotMatch(build(here).out, /WARN|FAIL/);
});
test('a local link to a missing file or a missing #name warns and still builds', () => {
  const target = pathToFileURL(path.join(kit, 'templates', 'review-page.html')).href;
  const r = build(review.replace(atQ2, atQ2 + `<p><a href="no-such-file.html">x</a> <a href="${target}#q2">y</a> <a href="${target}#no-such-name">z</a> <a href="https://example.org/a#b">w</a></p>`));
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /WARN the link no-such-file\.html points to a file that does not exist/);
  assert.match(r.out, /WARN the link \S+#no-such-name jumps to #no-such-name, which review-page\.html does not hold/);
  assert.doesNotMatch(r.out, /#q2 jumps|example\.org/);
});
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
