// Runs the script of the shipped setup page against a small in-memory page. No browser, no network, no real clipboard.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const starter = '../.agents/skills/second-brain-setup-page/assets/second-brain-setup.html';

function fixture(page, { drafts = new Map(), blocked = false, writeBlocked = false } = {}) {
  const html = readFileSync(new URL(page, import.meta.url), 'utf8');
  const elements = new Map();
  const buttons = [];
  const handlers = {};
  const all = [];
  function node(tag, attrs = {}) {
    const el = {
      tag, attrs, id: attrs.id, type: attrs.type, value: attrs.value ?? '', name: attrs.name,
      maxLength: Number(attrs.maxlength ?? -1), hidden: 'hidden' in attrs, checked: false, children: [],
      get textContent() { return (this.text ?? '') + this.children.map((child) => child.textContent).join(' '); },
      set textContent(value) { this.text = value; this.children = []; },
      setAttribute(key, value) { this.attrs[key] = value; },
      getAttribute(key) { return this.attrs[key] ?? null; },
      removeAttribute(key) { delete this.attrs[key]; },
      appendChild(child) { this.insertBefore(child, null); },
      insertBefore(child, before) {
        this.children = this.children.filter((entry) => entry !== child);
        const index = before ? this.children.indexOf(before) : this.children.length;
        this.children.splice(index < 0 ? this.children.length : index, 0, child);
      },
      replaceChildren() { this.children = []; this.text = ''; },
      querySelectorAll() { return all.filter((entry) => entry.owner === this.id); },
      closest(selector) { return this.tag === selector ? this : null; },
      focus() { document.activeElement = this; },
      select() {},
      setSelectionRange() {},
    };
    return el;
  }
  for (const match of html.matchAll(/<(section|div|nav|ol|p|span|h2|main|fieldset|input|textarea|button|details|script)\b([^>]*)>/g)) {
    const attrs = Object.fromEntries([...match[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((entry) => [entry[1], entry[2] ?? '']));
    if (!attrs.id && match[1] !== 'button') continue;
    const el = node(match[1], attrs);
    if (el.id) elements.set(el.id, el);
    if (el.tag === 'button') buttons.push(el);
    if (el.tag === 'input' || el.tag === 'textarea') el.owner = el.id.match(/^([A-Z]\d+)/) ? 'item-' + el.id.match(/^([A-Z]\d+)/)[1] : '';
    all.push(el);
  }
  const get = (id) => elements.get(id);
  get('setup-data').textContent = html.match(/<script type="application\/json" id="setup-data">([\s\S]*?)<\/script>/)[1];
  get('items').children = all.filter((el) => el.tag === 'fieldset');
  const document = {
    getElementById: get, documentElement: node('html'), createElement: node, execCommand: () => false,
    addEventListener(type, fn) { handlers[type] = fn; },
    querySelector(selector) { return buttons.find((el) => el.attrs['data-note'] === selector.match(/"([^"]+)"/)?.[1]); },
    querySelectorAll(selector) {
      if (selector.startsWith('input[name=')) return all.filter((el) => el.name === selector.match(/"([^"]+)"/)[1]);
      return all.filter((el) => el.tag === 'input' || el.tag === 'textarea' && el.id !== 'answers-text');
    },
  };
  const storage = {
    getItem(key) { if (blocked) throw Error('storage blocked'); return drafts.get(key) ?? null; },
    setItem(key, value) { if (blocked || writeBlocked) throw Error('storage blocked'); drafts.set(key, value); },
    removeItem(key) { drafts.delete(key); },
  };
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    document, navigator: {}, window: { sessionStorage: storage, localStorage: storage, confirm: () => true },
  }, { timeout: 1000 });
  return {
    document, get,
    click(id) { handlers.click({ target: get(id) }); },
    choose(id, choice) {
      const el = get(id + '-o-' + choice);
      if (el.type === 'radio') for (const entry of all.filter((field) => field.name === id)) entry.checked = false;
      el.checked = true;
      handlers.change({ target: el });
    },
    fill(id, value) { const el = get(id); el.value = value; handlers.input({ target: el }); },
    paste(id, value) {
      const el = get(id);
      let prevented = false;
      handlers.paste?.({ target: el, clipboardData: { getData: () => value }, preventDefault() { prevented = true; } });
      if (!prevented) this.fill(id, el.value + value);
      return prevented;
    },
    visible() { return get('items').children.filter((child) => !child.hidden).map((child) => child.id.slice(5)); },
  };
}

test('Starter runtime keeps earlier answers, restores step and follow-up, and offers manual copy', () => {
  const drafts = new Map();
  let page = fixture(starter, { drafts });
  assert.deepEqual(page.visible(), ['S1', 'S2', 'S3']);
  page.click('rec-top');
  assert.match(page.get('answers-text').value, /S1: \(no answer\)/);
  assert.match(page.get('answers-text').value, /S2: claude, codex/);
  page.choose('S1', 'named');
  page.fill('S1-text', 'Sample Workspace');
  page.click('next');
  page.click('next');
  assert.equal(page.document.activeElement.id, 'step-title');
  page.fill('J2-t1', 'Publish a first draft');
  page.fill('J2-note', 'Compare the three totals.');
  page = fixture(starter, { drafts });
  assert.equal(page.get('step-title').textContent, 'First result');
  assert.equal(page.get('J2-note').value, 'Compare the three totals.');
  page.click('next');
  assert.match(page.get('review-list').textContent, /Publish a first draft.*Compare the three totals/s);
  assert.match(page.get('answers-text').value, /S1 text: "Sample Workspace"/);
  assert.match(page.get('answers-text').value, /J2 comment: "Compare the three totals\."/);
  page.click('copy-final');
  assert.equal(page.document.activeElement.id, 'answers-text');
  assert.match(page.get('copy-status').textContent, /text is selected/);
  page.click('clear-draft');
  assert.deepEqual(page.visible(), ['S1', 'S2', 'S3']);
  assert.equal(page.get('J2-note').value, '');
  assert.equal(drafts.size, 0);
});

const credentialExample = 'api_token=FAKE_SETUP_QA_ONLY_8462';

test('a credential typed in a comment is removed before draft, review or copy', () => {
  const field = 'P3-note';
  const drafts = new Map();
  const page = fixture(starter, { drafts });
  page.click('next');
  page.fill(field, credentialExample);
  assert.ok(!page.get(field).value.includes(credentialExample), 'a detected credential stayed in its field');
  assert.match(page.get('secret-warning').textContent, /possible.*credential|possible.*password/i);
  while (!page.get('next').hidden) page.click('next');
  page.fill(field, 'Review facts and blockers first.');
  page.get('general-note').value = credentialExample;
  page.click('copy-final');
  assert.ok(!page.get('review-list').textContent.includes(credentialExample));
  assert.ok(!page.get('answers-text').value.includes(credentialExample));
  assert.ok(![...drafts.values()].some((draft) => draft.includes(credentialExample)));
  assert.match(page.get('answers-text').value, /Review facts and blockers first/);
});

test('paste is checked before field length limits and restoration purges an old unsafe draft', () => {
  const drafts = new Map();
  let page = fixture(starter, { drafts });
  page.choose('S1', 'named');
  page.fill('S1-text', 'Sample notes');
  const paste = 'x'.repeat(220) + ' ' + credentialExample;
  assert.equal(page.paste('S1-text', paste), true);
  assert.equal(page.get('S1-text').value, 'Sample notes');
  const key = [...drafts.keys()][0];
  const legacy = JSON.parse(drafts.get(key));
  legacy.values['S1-text'] = paste;
  legacy.values['J2-t1'] = 'Publish the report.';
  legacy.values['general-note'] = credentialExample;
  drafts.set(key, JSON.stringify(legacy));
  page = fixture(starter, { drafts });
  assert.equal(page.get('S1-text').value, '');
  assert.equal(page.get('J2-t1').value, 'Publish the report.');
  assert.ok(![...drafts.values()].some((draft) => draft.includes(credentialExample)));
  assert.doesNotMatch(page.get('secret-warning').textContent, /FAKE_SETUP/);
  drafts.set(key, JSON.stringify(legacy));
  page = fixture(starter, { drafts, writeBlocked: true });
  assert.equal(page.get('general-note').value, '');
  assert.equal(drafts.has(key), false);
});

test('typed and pasted credentials stay out of plain and conditional text fields', () => {
  const drafts = new Map();
  const page = fixture(starter, { drafts });
  page.choose('S1', 'named');
  page.fill('S1-text', 'Folder for client review');
  assert.equal(page.paste('S1-text', ' drafts'), false);
  assert.match(page.get('S1-text').value, /review drafts/);
  page.fill('S1-text', credentialExample);
  assert.equal(page.get('S1-text').value, '');
  page.click('next');
  page.click('next');
  page.fill('J2-t1', credentialExample);
  assert.equal(page.get('J2-t1').value, '');
  page.fill('J2-t1', 'Password: managed by the password manager.');
  assert.equal(page.get('J2-t1').value, 'Password: managed by the password manager.');
  assert.doesNotMatch([...drafts.values()].join(''), /FAKE_SETUP/);
});
