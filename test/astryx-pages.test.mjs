// Tests for template/shared-skills/astryx-pages: the SKILL.md shape (front matter, scope, description length, the
// required sections, numbered steps each with a check), every file of the folder (no em dash, no personal path, no hidden
// file, no link, none over 1 MB), every file a Markdown file names, the split (no generator, no dashboard template, one
// theme), and the builder's contract: a template builds to PASS with the sample theme, no colour value sits outside the
// theme, nothing loads from outside, and each build check fails or warns when it should.
// Node only. No browser is started: the kit's own browser test is opt-in, and this file checks that it stays skipped.
//   node --test test/astryx-pages.test.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = path.join(sourceRoot, 'template', 'shared-skills', 'astryx-pages');
const KIT = path.join(SKILL_DIR, 'kit');
const BUILD = path.join(KIT, 'build-page.mjs');
const THEME = path.join(KIT, 'theme-sample.css');
const TEMPLATES = ['communication-page', 'status-first-page', 'archive-page', 'review-page', 'report-page', 'scene-review-page'];
const text = readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
const front = text.match(/^---\n([\s\S]*?)\n---/)[1];
const EM_DASH = String.fromCharCode(0x2014);

const tmp = mkdtempSync(path.join(tmpdir(), 'astryx-pages-test-'));
test.after(() => rmSync(tmp, { recursive: true, force: true }));

function walk(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(full));
    else found.push(full);
  }
  return found;
}
const files = walk(SKILL_DIR);
const rel = (file) => path.relative(SKILL_DIR, file);

function run(args) {
  const result = spawnSync(process.execPath, [BUILD, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, out: result.stdout + result.stderr };
}

function build(name, body, theme = THEME) {
  const bodyFile = path.join(tmp, `${name}.html`);
  const outFile = path.join(tmp, `${name}.out.html`);
  writeFileSync(bodyFile, body);
  const result = run(['--theme', theme, '--body', bodyFile, '--title', 'Test', '--out', outFile]);
  return { ...result, page: existsSync(outFile) ? readFileSync(outFile, 'utf8') : '' };
}

function buildTemplate(name, title = 'Template') {
  const outFile = path.join(tmp, `${name}.built.html`);
  const result = run(['--theme', THEME, '--body', path.join(KIT, 'templates', `${name}.html`), '--title', title, '--out', outFile]);
  return { ...result, page: existsSync(outFile) ? readFileSync(outFile, 'utf8') : '' };
}

// ---------- the skill file ----------

test('the front matter names the folder, carries scope oss and a description of at most 1,024 characters', () => {
  assert.equal(front.match(/^name:\s*(.+)$/m)[1].trim(), 'astryx-pages');
  assert.match(front, /^metadata:\n {2}scope: oss$/m);
  const description = front.match(/^description:\s*(.+)$/m)[1];
  assert.ok(description.trim().length > 0, 'the description is present');
  assert.ok(description.length <= 1024, `${description.length} characters`);
  assert.match(description, /\bUse when\b/, 'the description says when to use the skill');
});

test('the body has the sections "Do not use this when", "Steps", "What this skill never does" and "Checklist"', () => {
  for (const heading of ['Do not use this when', 'What it reads and writes', 'Steps', 'What this skill never does', 'Example', 'Checklist']) {
    assert.match(text, new RegExp(`^## ${heading}$`, 'm'), `missing the section ${heading}`);
  }
});

test('the Steps section holds six numbered steps, in order, each with a check', () => {
  const lines = text.split('\n');
  const start = lines.indexOf('## Steps');
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const section = lines.slice(start + 1, end);
  const heads = section.map((line, index) => ({ line, index })).filter(({ line }) => /^\d+\. \*\*/.test(line));
  assert.equal(heads.length, 6, `${heads.length} numbered steps`);
  heads.forEach(({ line, index }, n) => {
    assert.ok(line.startsWith(`${n + 1}. **`), `step ${n + 1} is out of order`);
    const next = n + 1 < heads.length ? heads[n + 1].index : section.length;
    assert.ok(section.slice(index, next).some((l) => /^ {3}Check: /.test(l)), `step ${n + 1} has no check`);
  });
});

test('the skill says it makes no request, publishes nothing and treats content as data', () => {
  for (const phrase of ['Makes no network request', 'Publish a page or send it anywhere', 'Install a package', 'Content is data', 'NOT CHECKED until someone has seen it']) {
    assert.ok(text.includes(phrase), `missing the phrase: ${phrase}`);
  }
});

// ---------- every file of the folder ----------

test('no file has an em dash or a personal path', () => {
  assert.ok(files.length >= 10, `${files.length} files`);
  for (const file of files) {
    const body = readFileSync(file, 'utf8');
    assert.equal(body.includes(EM_DASH), false, `${rel(file)}: no em dashes`);
    assert.doesNotMatch(body, /\/Users\/|\/home\//, `${rel(file)}: no personal paths`);
  }
});

test('no hidden file, no link and no file over 1 MB', () => {
  for (const file of files) {
    const stat = lstatSync(file);
    assert.equal(path.basename(file).startsWith('.'), false, `${rel(file)}: hidden file`);
    assert.equal(stat.isSymbolicLink(), false, `${rel(file)}: symbolic link`);
    assert.ok(stat.size <= 1024 * 1024, `${rel(file)}: ${stat.size} bytes`);
  }
});

test('every file a Markdown file names exists', () => {
  // Shipped files are written with their folder (kit/..., templates/..., test/...) from the Markdown file's own folder.
  // A bare script or stylesheet name must be a file of this skill, or one of the parts that are named as not shipped here.
  const notHere = new Set(['brand-to-theme.mjs']);
  const shipped = new Set(files.map((file) => path.basename(file)));
  let checked = 0;
  for (const file of files.filter((f) => f.endsWith('.md'))) {
    const body = readFileSync(file, 'utf8');
    for (const [, named] of body.matchAll(/(?<![\w/.<>-])((?:\.\.\/)?(?:kit|templates|test)\/[\w./-]*\.\w+)/g)) {
      assert.ok(existsSync(path.resolve(path.dirname(file), named)), `${rel(file)} names ${named}, which does not exist`);
      checked += 1;
    }
    for (const [, named] of body.matchAll(/`([\w.-]+\.(?:mjs|css|js))`/g)) {
      assert.ok(shipped.has(named) || notHere.has(named), `${rel(file)} names ${named}, which is not in this skill`);
      checked += 1;
    }
  }
  assert.ok(checked >= 15, `${checked} names checked`);
});

test('the split holds: no theme generator, no dashboard template, and the sample theme is the only theme', () => {
  const names = files.map((file) => path.basename(file));
  assert.equal(names.includes('brand-to-theme.mjs'), false, 'the generator is not part of this skill');
  assert.equal(names.some((name) => /dashboard/.test(name)), false, 'the dashboard template is not part of this skill');
  assert.deepEqual(names.filter((name) => /^theme-.*\.css$/.test(name)), ['theme-sample.css']);
  assert.deepEqual(readdirSync(path.join(KIT, 'templates')).sort(), TEMPLATES.map((name) => `${name}.html`).sort());
});

test('the notice names what is borrowed, the MIT licence of the upstream, and no affiliation', () => {
  const notice = readFileSync(path.join(KIT, 'NOTICE.md'), 'utf8');
  assert.match(notice, /not affiliated with/);
  assert.match(notice, /MIT/);
  for (const part of ['Token names', 'Page structure', 'Layout numbers']) assert.ok(notice.includes(part), `the notice lacks: ${part}`);
});

// ---------- the builder ----------

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const LOADS = /<link\b|<(script|img|iframe|source|video|audio)[^>]*\bsrc="https?:\/\/|url\(["' ]*https?:\/\/|@import[^;]*https?:\/\//;

test('the communication template builds to PASS with the sample theme', () => {
  const result = buildTemplate('communication-page', 'Status Example');
  assert.equal(result.status, 0, result.out);
  assert.match(result.stdout.trim().split('\n').at(-1), /^PASS every token used is defined; no colour value outside the theme; one style block$/);
  assert.doesNotMatch(result.stderr, /WARN|FAIL/, result.stderr);
  assert.match(result.page, /^<!doctype html>\n<html data-astryx-theme="sample"/);
  assert.match(result.page, /<title>Status Example<\/title>/);
});

test('the built page has no colour value outside the theme and loads nothing from outside', () => {
  const { page } = buildTemplate('communication-page');
  const styles = [...page.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)];
  assert.equal(styles.length, 1, 'one style block');
  const css = styles[0][1];
  const begin = css.indexOf('/* ASX:THEME:BEGIN */');
  const end = css.indexOf('/* ASX:THEME:END */');
  assert.ok(begin >= 0 && end > begin, 'the theme markers are present');
  assert.match(css.slice(begin, end), COLOUR, 'the theme holds the colour values');
  const outside = (css.slice(0, begin) + css.slice(end)).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(outside, COLOUR, 'no colour value in the components or the page block');
  for (const [, inline] of page.matchAll(/style="([^"]*)"/g)) assert.doesNotMatch(inline, COLOUR, `inline style: ${inline}`);
  assert.doesNotMatch(page, LOADS, 'nothing in a loading position');
});

test('the same inputs give the same bytes', () => {
  assert.equal(buildTemplate('status-first-page').page, buildTemplate('status-first-page').page);
});

test('every template builds without a failure or a warning, and each shipped template is current', () => {
  for (const name of TEMPLATES) {
    const shippedPage = readFileSync(path.join(KIT, 'templates', `${name}.html`), 'utf8');
    const title = shippedPage.match(/<title>([\s\S]*?)<\/title>/)[1];
    const result = buildTemplate(name, title);
    assert.equal(result.status, 0, `${name}: ${result.out}`);
    assert.doesNotMatch(result.stderr, /WARN/, `${name}: ${result.stderr}`);
    assert.equal(result.page, shippedPage, `${name}: the theme, components or script inside the template are stale; rebuild it`);
  }
});

test('the sample theme makes no font link', () => {
  assert.doesNotMatch(readFileSync(THEME, 'utf8'), /asx-fonts-url:/);
});

test('wrong use exits 2 and a missing token or a colour value in the page block exits 1', () => {
  assert.equal(run(['--theme', THEME]).status, 2);
  const token = build('token', '<style data-asx-page>.x { color: var(--page-not-there); }</style><main>x</main>');
  assert.equal(token.status, 1);
  assert.match(token.out, /FAIL token --page-not-there is used but no theme, component or page block defines it/);
  const colour = build('colour', '<style data-asx-page>.x { color: #123456; }</style><main>x</main>');
  assert.equal(colour.status, 1);
  assert.match(colour.out, /FAIL a colour value \(#123456\) sits in the page block/);
  const inline = build('inline', '<main><p style="color: rgb(1, 2, 3)">x</p></main>');
  assert.equal(inline.status, 1);
  assert.match(inline.out, /FAIL an inline style attribute holds a colour value/);
});

// ---------- figure parts: every bar row and share-bar part carries a text label ----------

const bars = (label) => `<ul class="asx-bars"><li><span class="asx-bars__label">${label}</span><span class="asx-bars__track" aria-hidden="true"><span class="asx-bars__fill" style="--asx-v:50%"></span></span><span class="asx-bars__value">1.00</span></li></ul>`;
const share = (keyItems) => `<figure class="asx-figure"><div class="asx-share" aria-hidden="true"><span class="asx-share__seg is-s1" style="--asx-n:60"></span><span class="asx-share__seg is-s2" style="--asx-n:40"></span></div><ul class="asx-key">${keyItems}</ul></figure>`;
const item = (n, t) => `<li><span class="asx-key__dot is-s${n}" aria-hidden="true"></span><span>${t}</span><span class="asx-key__value">1</span></li>`;

test('a figure with every label passes', () => {
  const result = build('good', `<main>${bars('Row one')}${share(item(1, 'One') + item(2, 'Two'))}</main>`);
  assert.equal(result.status, 0, result.out);
});

test('a bar row without a label fails', () => {
  const result = build('nolabel', `<main>${bars('')}</main>`);
  assert.equal(result.status, 1);
  assert.match(result.out, /asx-bars row \(number 1\) has no text label/);
});

test('a share-bar part without a key entry fails', () => {
  const result = build('nokey', `<main>${share(item(1, 'One'))}</main>`);
  assert.equal(result.status, 1);
  assert.match(result.out, /2 parts but only 1 named/);
});

test('two share bars may share one key at the end of the figure', () => {
  const two = `<figure class="asx-figure"><div class="asx-share"><span class="asx-share__seg is-s1"></span><span class="asx-share__seg is-s2"></span></div><div class="asx-share"><span class="asx-share__seg is-s1"></span><span class="asx-share__seg is-s2"></span></div><ul class="asx-key">${item(1, 'One') + item(2, 'Two')}</ul></figure>`;
  assert.equal(build('two', `<main>${two}</main>`).status, 0);
});

test('a theme with a web font line warns, fails the check and still writes the page', () => {
  const theme = readFileSync(THEME, 'utf8').replace('*/\n:root', '   asx-fonts-url: https://fonts.example.test/css2?family=X\n*/\n:root');
  assert.match(theme, /asx-fonts-url:/, 'the fixture theme carries the font line');
  writeFileSync(path.join(tmp, 'old-theme.css'), theme);
  const result = build('oldtheme', '<main>x</main>', path.join(tmp, 'old-theme.css'));
  assert.equal(result.status, 1);
  assert.match(result.out, /WARN this theme makes the page link a web font from fonts\.example\.test/);
  assert.match(result.page, /<link rel="stylesheet" href="https:\/\/fonts\.example\.test/, 'the page is still written');
});

// ---------- page shape: the status-first order, the lead, paths and decisions ----------

const sfPart = (name, inner = '<p>x</p>') => `<section class="asx-section" id="${name}" data-asx-part="${name}"><h2>${name}</h2>${inner}</section>`;
const sfPage = (parts, archive = '<p class="asx-archive">Done and removed: kept in <span class="asx-path">/abs/history.html</span></p>') =>
  `<div class="asx-wrap"><main class="asx-main" data-asx-layout="status-first">${parts}${archive}</main></div>`;
const ALL = ['needs', 'defaults', 'ready', 'before', 'notchecked', 'overview', 'notes'];

test('a status-first page in the fixed order passes', () => {
  const result = build('sf-good', sfPage(ALL.map((p) => sfPart(p)).join('')));
  assert.equal(result.status, 0, result.out);
});

test('a status-first page may leave out an empty part, but not needs or notes', () => {
  assert.equal(build('sf-short', sfPage(['needs', 'ready', 'notes'].map((p) => sfPart(p)).join(''))).status, 0);
  const result = build('sf-noneeds', sfPage(['ready', 'notes'].map((p) => sfPart(p)).join('')));
  assert.equal(result.status, 1);
  assert.match(result.out, /the part "needs" is missing/);
});

test('a status-first page in another order fails', () => {
  const result = build('sf-order', sfPage(['needs', 'ready', 'defaults', 'notes'].map((p) => sfPart(p)).join('')));
  assert.equal(result.status, 1);
  assert.match(result.out, /"defaults" comes after "ready"/);
});

test('a part for finished work fails: it goes to the archive page', () => {
  const result = build('sf-done', sfPage(['needs', 'notes'].map((p) => sfPart(p)).join('') + sfPart('done')));
  assert.equal(result.status, 1);
  assert.match(result.out, /the part "done" is not one of/);
});

test('a done item under needs fails; a done badge in a results table does not', () => {
  const result = build('sf-doneinneeds', sfPage(sfPart('needs', '<article class="asx-card"><div class="asx-card__head"><span class="asx-badge is-done">Done</span><h3 class="asx-card__title">Old item</h3></div></article>') + sfPart('notes')));
  assert.equal(result.status, 1);
  assert.match(result.out, /a done item sits under "needs"/);
  const ok = build('sf-passintable', sfPage(sfPart('needs', '<article class="asx-decision is-you"><div class="asx-decision__head"><span class="asx-badge is-you">Needs you</span></div><table class="asx-table"><tr><td><span class="asx-badge is-done">PASS</span></td></tr></table></article>') + sfPart('notes')));
  assert.equal(ok.status, 0, ok.out);
});

test('a status-first page without the archive line fails', () => {
  const result = build('sf-noarch', sfPage(sfPart('needs') + sfPart('notes'), ''));
  assert.equal(result.status, 1);
  assert.match(result.out, /the archive line \(<p class="asx-archive">\) is missing/);
});

test('an archive line that names no page fails', () => {
  const result = build('sf-archnopath', sfPage(sfPart('needs') + sfPart('notes'), '<p class="asx-archive">Done work is elsewhere.</p>'));
  assert.equal(result.status, 1);
  assert.match(result.out, /names no archive page/);
});

test('a page without the status-first marker is not held to the order', () => {
  const result = build('sf-off', `<main>${sfPart('done')}${sfPart('needs')}</main>`);
  assert.equal(result.status, 0, result.out);
});

test('a lead over 40 words warns and still passes', () => {
  const long = Array.from({ length: 41 }, (_, i) => `word${i}`).join(' ');
  const result = build('lead-long', `<main><section class="asx-lead"><p class="asx-lead__answer">${long}</p></section></main>`);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /WARN the lead \(asx-lead__answer\) has 41 words/);
  const ok = build('lead-ok', `<main><section class="asx-lead"><p class="asx-lead__answer">${long.split(' ').slice(0, 40).join(' ')}</p></section></main>`);
  assert.doesNotMatch(ok.out, /WARN the lead/);
});

test('a path printed twice in one card warns; once is quiet', () => {
  const twice = '<main><article class="asx-card"><h3 class="asx-card__title">File</h3><span class="asx-path">/abs/a b.html</span><div class="asx-copyrow"><pre data-plain id="c1">open "/abs/a b.html"</pre><button class="asx-button" type="button" data-copy="c1">Copy</button></div></article></main>';
  const result = build('path-twice', twice);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /WARN the path \/abs\/a b\.html is printed twice/);
  assert.doesNotMatch(build('path-once', twice.replace('<span class="asx-path">/abs/a b.html</span>', '')).out, /printed twice/);
  const other = '<main><article class="asx-card"><span class="asx-path">/abs/x.html</span></article><article class="asx-card"><pre data-plain id="c2">open "/abs/x.html"</pre></article></main>';
  assert.doesNotMatch(build('path-othercard', other).out, /printed twice/, 'the same path in another card is fine');
  const loose = '<main><span class="asx-path">/abs/y.html</span><div class="asx-copyrow"><pre data-plain id="c3">open "/abs/y.html"</pre></div></main>';
  assert.doesNotMatch(build('path-loose', loose).out, /printed twice/, 'outside a card the check stays quiet');
});

test('a decision in the open form warns; the compact form is quiet', () => {
  const open = '<main><article class="asx-decision is-you" id="d1"><h3 class="asx-decision__question">Q?</h3><p class="asx-decision__rec">Yes</p><div class="asx-decision__alt">Other</div></article></main>';
  const result = build('dec-open', open);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /WARN the decision d1 shows why, other options and what happens after open/);
  const compact = open.replace('<div class="asx-decision__alt">Other</div>', '<details class="asx-fold"><summary>Why, other options, what happens after</summary><div class="asx-decision__alt">Other</div></details>');
  assert.doesNotMatch(build('dec-compact', compact).out, /WARN the decision/);
});

// ---------- the kit's browser test stays opt-in ----------

test('the kit browser test starts no browser unless it is asked to: every test in it is skipped', () => {
  const env = { ...process.env };
  delete env.ASX_BROWSER_TEST;
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(KIT, 'test', 'asx-page.test.mjs')], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^# pass 0$/m);
  assert.match(result.stdout, /^# fail 0$/m);
  assert.match(result.stdout, /^# skipped [1-9]\d*$/m);
  assert.match(result.stdout, /opt-in: set ASX_BROWSER_TEST=1 to start a browser/);
});

test('the review and report layouts pass their build checks, and their click tests stay skipped', () => {
  const env = { ...process.env };
  delete env.ASX_BROWSER_TEST;
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(KIT, 'test', 'layouts.test.mjs')], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^# pass 25$/m);
  assert.match(result.stdout, /^# skipped 13$/m);
});

test('the kit browser test in headless Chrome', { skip: 'starts a browser: run it by hand with ASX_BROWSER_TEST=1 node --test kit/test/asx-page.test.mjs' }, () => {});
