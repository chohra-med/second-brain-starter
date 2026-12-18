// asx-page.test.mjs: clicks the page script (asx-page.js) in headless Chrome and asserts the result.
// Run: node --test test/asx-page.test.mjs     (from the kit folder; Node 22 or newer)
// No package, no download, no network: it uses Chrome's remote debugging port on 127.0.0.1 through Node's own
// WebSocket, opens a page built into a temp folder, and blocks every name lookup.
// It starts a browser, so it is opt-in: every test is skipped unless ASX_BROWSER_TEST=1 is set and Chrome is found
// (the default macOS location, or the path in the CHROME variable).
//   ASX_BROWSER_TEST=1 node --test test/asx-page.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const kit = path.resolve(here, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const asked = process.env.ASX_BROWSER_TEST === '1';
const haveChrome = asked && fs.existsSync(CHROME);
const SKIP = haveChrome ? false : asked ? 'Chrome not found' : 'opt-in: set ASX_BROWSER_TEST=1 to start a browser';

const BODY = `<div class="asx-wrap"><main class="asx-main">
<div class="asx-choicebar"><p class="asx-choicebar__count"><strong data-asx-choice-count>0 of 2 chosen</strong></p>
<button class="asx-button is-primary" id="copyc" type="button" data-asx-copy-choices="My decisions on the test page">Copy my decisions</button></div>
<div class="asx-choice" id="c1" data-asx-choice="P1" data-asx-title="First proposal"><button class="asx-button is-primary" type="button" data-asx-pick="Validate" aria-pressed="false">Validate</button><button class="asx-button" type="button" data-asx-pick="Not now" aria-pressed="false">Not now</button><p class="asx-choice__state" role="status">No choice yet</p></div>
<div class="asx-choice" id="c2" data-asx-choice="P2" data-asx-title="Second &quot;quoted&quot; proposal"><button class="asx-button is-primary" type="button" data-asx-pick="Validate" aria-pressed="false">Validate</button><button class="asx-button" type="button" data-asx-pick="Not now" aria-pressed="false">Not now</button><p class="asx-choice__state" role="status">No choice yet</p></div>
<div data-asx-tabs><div class="asx-tabs__list" role="tablist"><button class="asx-tab" type="button" role="tab" id="t1" aria-controls="p1" aria-selected="true">One</button><button class="asx-tab" type="button" role="tab" id="t2" aria-controls="p2" aria-selected="false">Two</button></div>
<div class="asx-tabs__panel" id="p1" role="tabpanel">Panel one</div><div class="asx-tabs__panel" id="p2" role="tabpanel" hidden>Panel two</div></div>
<details class="asx-fold" id="fold"><summary id="foldsum">Show the detail</summary><p>Detail text</p></details>
<div class="asx-copyrow"><pre data-plain id="cmd">echo hello</pre><button class="asx-button" id="copycmd" type="button" data-copy="cmd">Copy</button></div>
<label for="asx-n-text">Note</label><textarea id="asx-n-text"></textarea><select id="asx-n-about"><option>Whole page</option></select>
<div class="asx-table-wrap"><table class="asx-table is-stack" id="stack"><thead><tr><th scope="col" class="asx-id">No.</th><th scope="col">Question</th><th scope="col">My default</th></tr></thead>
<tbody><tr><td class="asx-id" id="s-id">Q1</td><td id="s-q">A question?</td><td id="s-d">Keep it.</td></tr><tr><td class="asx-id">Q2</td><td>Another?</td><td data-asx-label="Own label">Yes.</td></tr></tbody></table></div>
<button class="asx-button" type="button" id="asx-n-save">Save note</button><button class="asx-button" type="button" id="asx-n-copy">Copy notes for chat</button><p id="asx-n-msg" role="status"></p><ul id="asx-n-list"></ul>
</main></div>`;

// ---------- a tiny Chrome DevTools Protocol client (Node built-ins only) ----------
async function launch(userDir) {
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--host-resolver-rules=MAP * ~NOTFOUND', `--user-data-dir=${userDir}`, '--remote-debugging-port=0', '--remote-allow-origins=*', 'about:blank'], { stdio: 'ignore' });
  const f = path.join(userDir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(f); i++) await new Promise((r) => setTimeout(r, 100));
  if (!fs.existsSync(f)) { proc.kill(); throw new Error('Chrome did not start'); }
  const [port, wsPath] = fs.readFileSync(f, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('websocket failed')); });
  let id = 0; const waiting = new Map(); const listeners = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waiting.has(d.id)) { const w = waiting.get(d.id); waiting.delete(d.id); d.error ? w.rej(new Error(JSON.stringify(d.error))) : w.res(d.result); }
    else listeners.forEach((l) => l(d));
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; waiting.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  return { proc, ws, send, on: (l) => listeners.push(l), close() { try { ws.close(); } catch {} const done = new Promise((r) => proc.once('exit', r)); proc.kill(); return done; } };
}

async function openPage(chrome, url, initScript, width = 1100) {
  const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => chrome.send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await S('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
  const loaded = new Promise((res) => chrome.on((d) => { if (d.sessionId === sessionId && d.method === 'Page.loadEventFired') res(); }));
  await S('Page.navigate', { url });
  await loaded;
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page error: ' + JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const click = async (sel) => { // a real mouse click at the centre of the element
    const pt = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    assert.ok(pt, 'no element ' + sel);
    for (const type of ['mousePressed', 'mouseReleased']) await S('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await new Promise((r) => setTimeout(r, 60));
  };
  return { ev, click };
}

const STUB_CLIPBOARD = `window.__copied = [];
(function(){ var cb = { write: function(items){ return items[0].getType('text/plain').then(function(b){return b.text();}).then(function(t){ window.__copied.push(t); }); },
  writeText: function(t){ window.__copied.push(t); return Promise.resolve(); } };
  Object.defineProperty(navigator, 'clipboard', { value: cb, configurable: true }); })();`;
const BLOCK_STORAGE = `Object.defineProperty(window, 'localStorage', { get: function(){ throw new Error('storage blocked'); }, configurable: true });`;

let tmp, pageUrl, chrome;
test.before(() => {
  if (!haveChrome) return;
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-page-test-'));
  fs.writeFileSync(path.join(tmp, 'body.html'), BODY);
  const r = spawnSync('node', [path.join(kit, 'build-page.mjs'), '--theme', path.join(kit, 'theme-sample.css'), '--body', path.join(tmp, 'body.html'), '--title', 'Test Page', '--out', path.join(tmp, 'page.html')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  pageUrl = 'file://' + path.join(tmp, 'page.html');
});
const rmDir = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temp folder left behind is harmless */ } };
test.after(async () => { if (chrome) await chrome.close(); if (tmp) rmDir(tmp); });

const state = (ev) => ev(`JSON.stringify({
  p1: document.querySelector('#c1 [data-asx-pick="Validate"]').getAttribute('aria-pressed'),
  n1: document.querySelector('#c1 [data-asx-pick="Not now"]').getAttribute('aria-pressed'),
  s1: document.querySelector('#c1 .asx-choice__state').textContent,
  a1: document.getElementById('c1').getAttribute('data-asx-chosen'),
  s2: document.querySelector('#c2 .asx-choice__state').textContent,
  count: document.querySelector('[data-asx-choice-count]').textContent })`).then(JSON.parse);

for (const mode of ['storage works', 'storage throws']) {
  test(`choices, counter and Copy my decisions (${mode})`, { skip: SKIP }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-chrome-'));
    chrome = await launch(dir);
    try {
      const { ev, click } = await openPage(chrome, pageUrl, STUB_CLIPBOARD + (mode === 'storage throws' ? BLOCK_STORAGE : ''));
      let s = await state(ev);
      assert.deepEqual([s.p1, s.s1, s.count], ['false', 'No choice yet', '0 of 2 chosen']);
      await click('#c1 [data-asx-pick="Validate"]');
      s = await state(ev);
      assert.deepEqual([s.p1, s.n1, s.a1, s.s1, s.count], ['true', 'false', 'Validate', 'Your choice: Validate', '1 of 2 chosen'], 'first click saves the choice');
      await click('#c1 [data-asx-pick="Not now"]');
      s = await state(ev);
      assert.deepEqual([s.p1, s.n1, s.s1], ['false', 'true', 'Your choice: Not now'], 'the other button replaces the choice');
      await click('#c1 [data-asx-pick="Not now"]');
      s = await state(ev);
      assert.deepEqual([s.n1, s.a1, s.s1, s.count], ['false', null, 'No choice yet', '0 of 2 chosen'], 'a second click clears the choice');
      await click('#c1 [data-asx-pick="Validate"]');
      await click('#c2 [data-asx-pick="Not now"]');
      assert.equal((await state(ev)).count, '2 of 2 chosen');
      await click('#copyc');
      const copied = await ev('window.__copied.join("\\n---\\n")');
      assert.equal(copied, 'My decisions on the test page:\n- P1 | First proposal | Validate\n- P2 | Second "quoted" proposal | Not now', 'one line per choice: id | title | choice');
      if (mode === 'storage works') { // the choice survives a reload
        await ev('location.reload()'); await new Promise((r) => setTimeout(r, 400));
        s = await state(ev);
        assert.deepEqual([s.p1, s.count], ['true', '2 of 2 chosen'], 'saved choices come back after a reload');
      }
    } finally { await chrome.close(); chrome = null; rmDir(dir); }
  });
}

test('tabs, fold, copy button and notes box still work', { skip: SKIP }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-chrome-'));
  chrome = await launch(dir);
  try {
    const { ev, click } = await openPage(chrome, pageUrl, STUB_CLIPBOARD);
    assert.equal(await ev('document.getElementById("p2").hidden'), true);
    await click('#t2');
    assert.deepEqual(await ev('[document.getElementById("p1").hidden, document.getElementById("p2").hidden, document.getElementById("t2").getAttribute("aria-selected")]'), [true, false, 'true'], 'tab click shows its panel');
    await click('#t1');
    assert.equal(await ev('document.getElementById("p1").hidden'), false);
    assert.equal(await ev('document.getElementById("fold").open'), false);
    await click('#foldsum');
    assert.equal(await ev('document.getElementById("fold").open'), true, 'the fold opens');
    await click('#foldsum');
    assert.equal(await ev('document.getElementById("fold").open'), false, 'and closes');
    await click('#copycmd');
    assert.equal(await ev('window.__copied.pop()'), 'echo hello', 'the copy button copies the element text');
    await ev('document.getElementById("asx-n-text").value = "a note"');
    await click('#asx-n-save');
    assert.match(await ev('document.getElementById("asx-n-list").textContent'), /\[Whole page\] a note/);
    await click('#asx-n-copy');
    assert.match(await ev('window.__copied.pop()'), /Notes on the page "Test Page":\n- \[Whole page\] a note/);
  } finally { await chrome.close(); chrome = null; rmDir(dir); }
});

test('a stacked table gets column labels and table roles, and turns into cards only on a phone', { skip: SKIP }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-chrome-'));
  chrome = await launch(dir);
  try {
    const look = (ev) => ev(`JSON.stringify({
      label: document.getElementById('s-d').getAttribute('data-asx-label'),
      own: document.querySelector('#stack tbody tr:nth-child(2) td:nth-child(3)').getAttribute('data-asx-label'),
      roles: [document.getElementById('stack').getAttribute('role'), document.querySelector('#stack tr').getAttribute('role'), document.querySelector('#stack th').getAttribute('role'), document.getElementById('s-q').getAttribute('role')],
      display: getComputedStyle(document.getElementById('s-d')).display,
      before: getComputedStyle(document.getElementById('s-d'), '::before').content,
      idBefore: getComputedStyle(document.getElementById('s-id'), '::before').content })`).then(JSON.parse);
    const wide = await look((await openPage(chrome, pageUrl, STUB_CLIPBOARD, 1100)).ev);
    assert.equal(wide.label, 'My default', 'each cell gets its column name');
    assert.equal(wide.own, 'Own label', 'a label the page wrote is kept');
    assert.deepEqual(wide.roles, ['table', 'row', 'columnheader', 'cell']);
    assert.equal(wide.display, 'table-cell', 'a table above 480 px');
    const phone = await look((await openPage(chrome, pageUrl, STUB_CLIPBOARD, 400)).ev);
    assert.equal(phone.display, 'block', 'a card per row at 400 px');
    assert.equal(phone.before, '"My default: "', 'the column name shows before the value');
    assert.equal(phone.idBefore, 'none', 'the id cell has no label');
  } finally { await chrome.close(); chrome = null; rmDir(dir); }
});

// ---------- documentation frame: RadioList choices and the outline marker ----------
const BODY2 = `<main class="asx-doc"><div class="asx-doc__title"><h1>Doc test</h1></div>
<aside class="asx-outline" aria-label="On this page" data-asx-outline><p class="asx-outline__title">On this page</p><ul><li><a href="#s1">One</a></li><li><a href="#s2">Two</a></li></ul></aside>
<div class="asx-doc__body">
<section class="asx-doc__section" id="s1" aria-labelledby="h-s1"><hr class="asx-divider"><h2 id="h-s1">One</h2>
<fieldset class="asx-radiolist" data-asx-choice="R1" data-asx-title="First &quot;radio&quot; decision"><legend class="asx-radiolist__legend">Your choice on R1</legend>
<label class="asx-radio"><input type="radio" id="r1a" name="choice-R1" data-asx-pick="Option A"><span class="asx-radio__text">Option A (recommended)</span></label>
<label class="asx-radio"><input type="radio" id="r1b" name="choice-R1" data-asx-pick="Option B"><span class="asx-radio__text">Option B</span></label></fieldset>
<fieldset class="asx-radiolist" data-asx-choice="R2" data-asx-title="Second decision"><legend class="asx-radiolist__legend">Your choice on R2</legend>
<label class="asx-radio"><input type="radio" id="r2a" name="choice-R2" data-asx-pick="Yes"><span class="asx-radio__text">Yes</span></label>
<label class="asx-radio"><input type="radio" id="r2b" name="choice-R2" data-asx-pick="No"><span class="asx-radio__text">No</span></label></fieldset>
<div class="asx-choicebar"><p class="asx-choicebar__count"><strong data-asx-choice-count>0 of 2 chosen</strong></p><button class="asx-button is-primary" id="copyr" type="button" data-asx-copy-choices="My radio decisions">Copy my decisions</button></div></section>
<section class="asx-doc__section" id="s2" aria-labelledby="h-s2" style="margin-top:2400px"><hr class="asx-divider"><h2 id="h-s2">Two</h2><p>Text</p><div style="height:1400px"></div></section>
</div></main>`;
for (const mode of ['storage works', 'storage throws']) {
  test(`RadioList choices: nothing pre-selected, counter, Copy my decisions (${mode})`, { skip: SKIP }, async () => {
    const t2 = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-doc-test-'));
    fs.writeFileSync(path.join(t2, 'body.html'), BODY2);
    const r = spawnSync('node', [path.join(kit, 'build-page.mjs'), '--theme', path.join(kit, 'theme-sample.css'), '--body', path.join(t2, 'body.html'), '--title', 'Doc Test', '--out', path.join(t2, 'page.html')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-chrome-'));
    chrome = await launch(dir);
    try {
      const { ev, click } = await openPage(chrome, 'file://' + path.join(t2, 'page.html'), STUB_CLIPBOARD + (mode === 'storage throws' ? BLOCK_STORAGE : ''));
      const st = () => ev(`JSON.stringify({ checked: [].map.call(document.querySelectorAll('input[type=radio]'), function (i) { return i.checked; }), count: document.querySelector('[data-asx-choice-count]').textContent })`).then(JSON.parse);
      let s = await st();
      assert.deepEqual(s.checked, [false, false, false, false], 'nothing is pre-selected');
      assert.equal(s.count, '0 of 2 chosen');
      await click('#r1a');
      s = await st();
      assert.deepEqual([s.checked[0], s.checked[1], s.count], [true, false, '1 of 2 chosen']);
      await click('#r1b');
      s = await st();
      assert.deepEqual([s.checked[0], s.checked[1]], [false, true], 'another option of the group replaces the choice');
      await click('#r2b');
      assert.equal((await st()).count, '2 of 2 chosen');
      await click('#copyr');
      assert.equal(await ev('window.__copied.join("\\n---\\n")'), 'My radio decisions:\n- R1 | First "radio" decision | Option B\n- R2 | Second decision | No');
      if (mode === 'storage works') {
        await ev('location.reload()'); await new Promise((r2) => setTimeout(r2, 400));
        s = await st();
        assert.deepEqual([s.checked[1], s.checked[3], s.count], [true, true, '2 of 2 chosen'], 'saved radio choices come back after a reload');
      }
    } finally { await chrome.close(); chrome = null; rmDir(dir); rmDir(t2); }
  });
}
test('the outline marks the section being read with aria-current', { skip: SKIP }, async () => {
  const t2 = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-doc-test-'));
  fs.writeFileSync(path.join(t2, 'body.html'), BODY2);
  const r = spawnSync('node', [path.join(kit, 'build-page.mjs'), '--theme', path.join(kit, 'theme-sample.css'), '--body', path.join(t2, 'body.html'), '--title', 'Doc Test', '--out', path.join(t2, 'page.html')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asx-chrome-'));
  chrome = await launch(dir);
  try {
    const { ev } = await openPage(chrome, 'file://' + path.join(t2, 'page.html'), STUB_CLIPBOARD);
    const cur = () => ev(`[].map.call(document.querySelectorAll('[data-asx-outline] a'), function (a) { return a.getAttribute('aria-current'); }).join(',')`);
    assert.equal(await cur(), ',', 'nothing is marked at the top of the page');
    await ev(`document.getElementById('s2').scrollIntoView()`); await new Promise((r2) => setTimeout(r2, 300));
    assert.equal(await cur(), ',true', 'the second section is marked after scrolling to it');
    await ev(`document.getElementById('s1').scrollIntoView()`); await new Promise((r2) => setTimeout(r2, 300));
    assert.equal(await cur(), 'true,', 'the first section is marked after scrolling back');
  } finally { await chrome.close(); chrome = null; rmDir(dir); rmDir(t2); }
});
