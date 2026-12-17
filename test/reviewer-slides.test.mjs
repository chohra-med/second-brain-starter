// Tests for template/shared-skills/reviewer-slides: the SKILL.md shape (front matter, scope, description length, the
// required sections, steps each with a check), every file of the folder (no em dash, no personal path, no hidden file,
// no link, none over 1 MB), every file a Markdown file names, and what runs without a browser: the builder's help and
// argument checks, the default kit and theme (the sibling astryx-pages skill and its sample theme), the optional copy
// check, the deck reader and the conversation check, the page body through the kit build, and read_review.py on a
// small review file. The full build starts headless Chrome (HTML deck) or swift (PDF) on macOS, so those two tests are
// opt-in and skipped by default. Nothing outside a temporary folder is written.
//   node --test test/reviewer-slides.test.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = path.join(sourceRoot, 'template', 'shared-skills', 'reviewer-slides');
const KIT = path.join(sourceRoot, 'template', 'shared-skills', 'astryx-pages', 'kit');
const MAKE = path.join(SKILL_DIR, 'scripts', 'make_review.py');
const READ = path.join(SKILL_DIR, 'scripts', 'read_review.py');
const text = readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
const make = readFileSync(MAKE, 'utf8');
const front = text.match(/^---\n([\s\S]*?)\n---/)[1];
const EM_DASH = String.fromCharCode(0x2014);

const havePython = spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0;
const needsPython = { skip: havePython ? false : 'python3 not found' };
const FULL = process.env.REVIEWER_SLIDES_FULL === '1';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const tmp = mkdtempSync(path.join(tmpdir(), 'reviewer-slides-test-'));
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

// -I: no environment, no user site folder. -B: write no bytecode folder into the skill.
function py(script, args) {
  const result = spawnSync('python3', ['-I', '-B', script, ...args], { encoding: 'utf8' });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

// Runs a few lines of Python against make_review.py loaded as a module, and returns what they print as JSON.
function inModule(code) {
  const program = [
    'import importlib.util, json, pathlib, sys',
    'spec = importlib.util.spec_from_file_location("make_review", sys.argv[1])',
    'm = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(m)',
    code,
  ].join('\n');
  const result = spawnSync('python3', ['-I', '-B', '-c', program, MAKE, tmp], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return JSON.parse(result.stdout);
}

const DECK = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Sample deck</title>
<style>body { margin: 0; font: 48px/1.2 sans-serif; } .slide { display: none; width: 1280px; height: 720px; padding: 80px; box-sizing: border-box; }
.slide.on { display: block; } [data-step] { visibility: hidden; } [data-step].shown { visibility: visible; } .notes { display: none; }</style></head>
<body>
<section class="slide" data-title="Opening &amp; goal" data-min="1.5"><h1>Opening</h1><p data-step="1">First point</p><p data-step="2">Second point</p>
<aside class="notes"><p>Say hello.</p><p>Name the goal.</p></aside></section>
<section class="slide"><h2>Second slide</h2><p>No clicks here.</p></section>
<script>
(function () {
  var slides = document.querySelectorAll('.slide');
  function go(i, step) {
    slides.forEach(function (s, n) { s.classList.toggle('on', n === i); });
    slides[i].querySelectorAll('[data-step]').forEach(function (e) { e.classList.toggle('shown', Number(e.getAttribute('data-step')) <= step); });
  }
  window.addEventListener('message', function (e) { if (e.data && e.data.deck === 'go') go(e.data.i, e.data.step || 0); });
  go(0, 0);
})();
</script>
</body></html>
`;
const deckFile = path.join(tmp, 'sample-deck.html');
writeFileSync(deckFile, DECK);

// ---------- the skill file ----------

test('the front matter names the folder, carries scope oss and a description of at most 1,024 characters', () => {
  assert.equal(front.match(/^name:\s*(.+)$/m)[1].trim(), 'reviewer-slides');
  assert.match(front, /^metadata:\n {2}scope: oss$/m);
  const description = front.match(/^description:\s*(.+)$/m)[1];
  assert.ok(description.trim().length > 0, 'the description is present');
  assert.ok(description.length <= 1024, `${description.length} characters`);
  assert.match(description, /\bUse when\b/, 'the description says when to use the skill');
});

test('the body has the sections "What it needs", "Do not use this when", "Steps", "Example" and "Checklist"', () => {
  for (const heading of ['What it needs', 'Do not use this when', 'What it reads and writes', 'Steps', 'Example', 'Checklist']) {
    assert.match(text, new RegExp(`^## ${heading}$`, 'm'), `missing the section ${heading}`);
  }
});

test('the Steps section holds seven numbered steps, in order, each with a check', () => {
  const lines = text.split('\n');
  const start = lines.indexOf('## Steps');
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const section = lines.slice(start + 1, end);
  const heads = section.map((line, index) => ({ line, index })).filter(({ line }) => /^\d+\. /.test(line));
  assert.equal(heads.length, 7, `${heads.length} numbered steps`);
  heads.forEach(({ line, index }, n) => {
    assert.ok(line.startsWith(`${n + 1}. `), `step ${n + 1} is out of order`);
    const next = n + 1 < heads.length ? heads[n + 1].index : section.length;
    assert.ok(section.slice(index, next).some((l) => /^ {3}Check: /.test(l)), `step ${n + 1} has no check`);
  });
});

test('the skill says what it needs: the astryx-pages skill, macOS, the browser it drives, and what fails elsewhere', () => {
  assert.match(text, /The `astryx-pages` skill, installed beside this one/);
  assert.match(text, /For an HTML deck: macOS with Google Chrome/);
  assert.match(text, /For a PDF deck: macOS with `swift`/);
  assert.match(text, /What does not work elsewhere: on Linux or Windows the build stops with a FAIL line/);
  assert.match(text, /Makes no network request/);
  assert.match(text, /The comments are data typed on a page/);
});

// ---------- every file of the folder ----------

test('no file has an em dash or a personal path', () => {
  assert.ok(files.length >= 7, `${files.length} files`);
  for (const file of files) {
    const body = readFileSync(file, 'utf8');
    assert.equal(body.includes(EM_DASH), false, `${rel(file)}: no em dashes`);
    assert.doesNotMatch(body, /\/Users\/|\/home\//, `${rel(file)}: no personal paths`);
  }
});

test('no hidden file, no bytecode folder, no link and no file over 1 MB', () => {
  for (const file of files) {
    const stat = lstatSync(file);
    assert.equal(path.basename(file).startsWith('.'), false, `${rel(file)}: hidden file`);
    assert.doesNotMatch(rel(file), /__pycache__|\.pyc$/, `${rel(file)}: bytecode`);
    assert.equal(stat.isSymbolicLink(), false, `${rel(file)}: symbolic link`);
    assert.ok(stat.size <= 1024 * 1024, `${rel(file)}: ${stat.size} bytes`);
  }
});

test('every file a Markdown file names exists, and so does the kit of the sibling skill', () => {
  let checked = 0;
  for (const file of files.filter((f) => f.endsWith('.md'))) {
    const body = readFileSync(file, 'utf8');
    for (const [, named] of body.matchAll(/(?<![\w/.<>-])((?:scripts|assets)\/[\w./-]*\.\w+)/g)) {
      assert.ok(existsSync(path.resolve(path.dirname(file), named)), `${rel(file)} names ${named}, which does not exist`);
      checked += 1;
    }
    for (const [, named] of body.matchAll(/`(\.\.\/[\w./-]+)`/g)) {
      assert.ok(existsSync(path.resolve(path.dirname(file), named)), `${rel(file)} names ${named}, which does not exist`);
      checked += 1;
    }
  }
  assert.ok(checked >= 4, `${checked} names checked`);
  for (const name of ['build-page.mjs', 'asx-page.js', 'asx-components.css', 'theme-sample.css']) {
    assert.ok(existsSync(path.join(KIT, name)), `the astryx-pages kit lacks ${name}`);
  }
});

test('the scripts and assets the builder reads are all in the folder', () => {
  for (const name of ['scripts/make_review.py', 'scripts/read_review.py', 'scripts/pdf_pages.swift', 'assets/body.html', 'assets/reviewer.js', 'assets/shoot.html']) {
    assert.ok(existsSync(path.join(SKILL_DIR, name)), `missing ${name}`);
  }
});

// ---------- make_review.py without a browser ----------

test('the builder holds no workspace path, no owner theme and no fixed copy-check helper', () => {
  assert.doesNotMatch(make, /01-Projects|workspace-local|theme-owner|check-copy-html/);
  assert.match(make, /^DEFAULT_KIT = SKILL\.parent \/ 'astryx-pages' \/ 'kit'/m);
  assert.match(make, /^DEFAULT_THEME = 'theme-sample\.css'$/m);
  assert.doesNotMatch(make, /https?:\/\//, 'no web address');
});

test('--help prints the arguments, with --kit, --theme and --copy-check', needsPython, () => {
  const { code, out } = py(MAKE, ['--help']);
  assert.equal(code, 0);
  for (const flag of ['--deck', '--out', '--kit', '--theme', '--copy-check', '--base-deck', '--base-map']) assert.ok(out.includes(flag), `--help lacks ${flag}`);
  assert.match(out, /default: theme-sample\.css/);
});

test('wrong use exits 2 and a missing deck exits 1 with a FAIL line', needsPython, () => {
  assert.equal(py(MAKE, []).code, 2);
  const missing = py(MAKE, ['--deck', path.join(tmp, 'no-such-deck.html'), '--out', path.join(tmp, 'out-a')]);
  assert.equal(missing.code, 1);
  assert.match(missing.out, /^FAIL no deck at /m);
  assert.equal(existsSync(path.join(tmp, 'out-a')), false, 'nothing is written before the arguments are checked');
});

test('the default kit is the sibling astryx-pages skill and the default theme its sample theme', needsPython, () => {
  const defaults = inModule('print(json.dumps({"kit": str(m.DEFAULT_KIT), "theme": m.DEFAULT_THEME, "there": (m.DEFAULT_KIT / m.DEFAULT_THEME).is_file()}))');
  assert.equal(path.resolve(defaults.kit), path.resolve(KIT));
  assert.equal(defaults.theme, 'theme-sample.css');
  assert.equal(defaults.there, true);
  // With the default kit, a theme that does not exist is the first complaint: the kit itself was found.
  const badTheme = py(MAKE, ['--deck', deckFile, '--out', path.join(tmp, 'out-b'), '--theme', 'no-such-theme.css']);
  assert.equal(badTheme.code, 1);
  assert.match(badTheme.out, /^FAIL no theme at no-such-theme\.css or in the kit/m);
  assert.equal(existsSync(path.join(tmp, 'out-b')), false);
});

test('--kit overrides the default, and a folder without the builder is refused', needsPython, () => {
  const emptyKit = path.join(tmp, 'empty-kit');
  mkdirSync(emptyKit);
  const refused = py(MAKE, ['--deck', deckFile, '--out', path.join(tmp, 'out-c'), '--kit', emptyKit]);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /^FAIL no page kit at .*empty-kit \(install the astryx-pages skill beside this one, or pass --kit\)$/m);
  // The same kit, named by --kit, with a theme given by path: the complaint moves on to the theme, so both were read.
  const named = py(MAKE, ['--deck', deckFile, '--out', path.join(tmp, 'out-d'), '--kit', KIT, '--theme', path.join(tmp, 'no-such-theme.css')]);
  assert.match(named.out, /^FAIL no theme at /m);
});

test('the copy check is optional: no script or a missing script is NOT CHECKED, never a failure', needsPython, () => {
  const page = path.join(tmp, 'page.html');
  writeFileSync(page, '<p>x</p>');
  const good = path.join(tmp, 'good-check.py');
  const bad = path.join(tmp, 'bad-check.py');
  writeFileSync(good, 'print("PASS all")\n');
  writeFileSync(bad, 'print("FAIL a long word")\n');
  const result = inModule([
    'page = pathlib.Path(sys.argv[2]) / "page.html"',
    'tmp = pathlib.Path(sys.argv[2])',
    'print(json.dumps({"none": m.copy_check(page, None), "missing": m.copy_check(page, str(tmp / "nope.py")),',
    '  "good": m.copy_check(page, str(tmp / "good-check.py")), "bad": m.copy_check(page, str(tmp / "bad-check.py"))}))',
  ].join('\n'));
  assert.equal(result.none[0], null);
  assert.match(result.none[1], /^copy check: no copy-check script was given/);
  assert.equal(result.missing[0], null);
  assert.match(result.missing[1], /^copy check: no script at /);
  assert.deepEqual(result.good, [['copy check', true, ''], null]);
  assert.equal(result.bad[0][1], false);
  assert.match(result.bad[0][2], /FAIL a long word/);
  assert.match(make, /print\('NOT CHECKED ' \+ line\)/, 'the build prints a NOT CHECKED line');
});

test('the deck reader finds slides, clicks, minutes and notes, and ids stay with a slide across builds', needsPython, () => {
  const result = inModule([
    'deck = pathlib.Path(sys.argv[2]) / "sample-deck.html"',
    'slides = m.parse_html_deck(deck)',
    'first = [dict(s) for s in slides]',
    'm.assign_ids(first, [])',
    'again = [dict(s) for s in slides]',
    'again[0]["title"] = "A new title"',
    'again.insert(0, {"n": 0, "title": "Brand new", "fp": "ffffffffffff"})',
    'm.assign_ids(again, first)',
    'print(json.dumps({"slides": slides, "first": [s["id"] for s in first], "again": [s["id"] for s in again]}))',
  ].join('\n'));
  assert.equal(result.slides.length, 2);
  assert.deepEqual(
    result.slides.map((s) => [s.n, s.title, s.steps, s.min, s.notes]),
    [[1, 'Opening & goal', 2, 1.5, ['Say hello.', 'Name the goal.']], [2, 'Second slide', 0, 0, []]],
  );
  assert.deepEqual(result.first, ['opening-goal', 'second-slide']);
  assert.deepEqual(result.again, ['brand-new', 'opening-goal', 'second-slide'], 'a changed title keeps its id when the content is the same');
});

test('a deck that does not answer the deck message is refused', needsPython, () => {
  const plain = path.join(tmp, 'plain.html');
  writeFileSync(plain, '<section class="slide"><h1>One</h1></section>');
  const program = [
    'import importlib.util, sys, pathlib',
    'spec = importlib.util.spec_from_file_location("make_review", sys.argv[1])',
    'm = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(m)',
    'm.parse_html_deck(pathlib.Path(sys.argv[2]))',
  ].join('\n');
  const result = spawnSync('python3', ['-I', '-B', '-c', program, MAKE, plain], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^FAIL this HTML deck does not answer the \{deck: "go"\} message/);
});

test('the conversation file check keeps good entries, reports bad ones and sets aside threads with no slide', needsPython, () => {
  const result = inModule([
    'talk = {"threads": {',
    '  "opening-goal": {"title": "Opening", "state": "open", "entries": [',
    '    {"who": "you", "at": "2026-01-15 10:30", "text": "Make the arrow darker", "via": "chat, word for word"},',
    '    {"who": "ai", "at": "2026-01-15 10:40", "text": "Is the second arrow meant too?", "kind": "question"},',
    '    {"who": "someone", "at": "2026-01-15 10:41", "text": "x"}]},',
    '  "gone-slide": {"state": "closed", "entries": [{"who": "ai", "at": "2026-01-15 10:45", "text": "Done"}]},',
    '  "_deck": {"state": "maybe", "entries": []}}}',
    'threads, orphans, errors = m.check_talk(talk, {"opening-goal", "second-slide"}, {})',
    'bad = m.check_talk({"no": "threads"}, set(), {})',
    'print(json.dumps({"threads": threads, "orphans": orphans, "errors": errors, "bad": bad[2]}))',
  ].join('\n'));
  assert.deepEqual(Object.keys(result.threads).sort(), ['_deck', 'opening-goal']);
  assert.equal(result.threads['opening-goal'].entries.length, 2);
  assert.equal(result.threads['opening-goal'].entries[1].kind, 'question');
  assert.deepEqual(result.orphans.map((o) => o.id), ['gone-slide']);
  assert.equal(result.errors.length, 2, result.errors.join(' | '));
  assert.match(result.errors.join(' | '), /entry without who/);
  assert.match(result.errors.join(' | '), /state must be open or closed/);
  assert.match(result.bad[0], /conversation\.json needs/);
});

test('the page body and the page script build to PASS with the kit and its sample theme', () => {
  const script = path.join(tmp, 'page.js');
  const out = path.join(tmp, 'slide-review.html');
  writeFileSync(script, `${readFileSync(path.join(KIT, 'asx-page.js'), 'utf8').trimEnd()}\n\n${readFileSync(path.join(SKILL_DIR, 'assets', 'reviewer.js'), 'utf8')}`);
  assert.equal(spawnSync(process.execPath, ['--check', script], { encoding: 'utf8' }).status, 0, 'the joined script parses');
  const result = spawnSync(process.execPath, [path.join(KIT, 'build-page.mjs'), '--theme', 'theme-sample.css', '--body', path.join(SKILL_DIR, 'assets', 'body.html'), '--title', 'Sample Review', '--out', out, '--script', script], { encoding: 'utf8', cwd: KIT });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout.trim().split('\n').at(-1), /^PASS /);
  const page = readFileSync(out, 'utf8');
  assert.match(page, /<html data-astryx-theme="sample"/);
  assert.doesNotMatch(page, /<link\b|<(script|img|iframe|source|video|audio)[^>]*\bsrc="https?:\/\//, 'nothing loads from outside');
});

test('the choices check keeps an open choice, counts a decided one and reports a bad option', needsPython, () => {
  const result = inModule([
    'tmp = pathlib.Path(sys.argv[2])',
    'out = tmp / "choices-out"',
    'out.mkdir(exist_ok=True)',
    'talk = {"threads": {}, "choices": [',
    '  {"id": "graph-layout", "title": "Graph layout", "question": "Which layout?", "recommended": "A", "decided": None,',
    '   "options": [{"key": "A", "label": "Two rows", "slide": "opening-goal"}, {"key": "B", "label": "A loop", "slide": "second-slide"}]},',
    '  {"id": "done-one", "title": "Done", "question": "Which?", "decided": {"key": "A", "at": "2026-01-15 10:30", "via": "review page"},',
    '   "options": [{"key": "A", "label": "First"}, {"key": "B", "label": "Second"}]},',
    '  {"id": "bad-one", "title": "Bad", "question": "Which?", "recommended": "Z",',
    '   "options": [{"key": "A", "label": "Gone", "slide": "no-such-slide"}]}]}',
    'opened, decided, errors = m.check_choices(talk, {"opening-goal", "second-slide"}, out, tmp)',
    'none = m.check_choices({"threads": {}}, set(), out, tmp)',
    'print(json.dumps({"open": [c["id"] for c in opened], "decided": decided, "errors": errors, "none": [none[0], none[1], none[2]]}))',
  ].join('\n'));
  assert.ok(result.open.includes('graph-layout'), result.open.join(','));
  assert.ok(!result.open.includes('done-one'), 'a decided choice is not shown again');
  assert.equal(result.decided, 1);
  assert.match(result.errors.join(' | '), /no slide with id no-such-slide/);
  assert.match(result.errors.join(' | '), /recommended Z is not one of its option keys/);
  assert.deepEqual(result.none, [[], 0, []]);
});

test('the skill and the builder name the clean start: --fresh, and a fixed slide goes back to "To review"', needsPython, () => {
  const { code, out } = py(MAKE, ['--help']);
  assert.equal(code, 0, out);
  assert.match(out, /--fresh/);
  assert.match(text, /build with `--fresh`/);
  assert.match(text, /goes back to "To review" with no extra mark/);
  assert.doesNotMatch(text, /Fixed: check it/);
});

test('a dropped slide with no thread about it is a NOTE; with a thread about it, a WARN', needsPython, () => {
  const result = inModule([
    'dropped = [{"n": 4, "title": "Old idea", "id": None}, {"n": 6, "title": "Costs", "id": None}]',
    'orphans = [{"id": "costs", "title": "Costs"}]',
    'print(json.dumps([m.dropped_lines(dropped, orphans), m.dropped_lines(dropped[:1], [])]))',
  ].join('\n'));
  const [[warnBoth, notesBoth], [warnOne, notesOne]] = result;
  assert.deepEqual(warnBoth, ['reviewed slide 6 (Costs) matches no slide now; its answers show under "no slide now"']);
  assert.deepEqual(notesBoth, ['reviewed slide 4 (Old idea) is no longer in the deck and nothing in the conversation is about it. Nothing to do.']);
  assert.deepEqual(warnOne, [], 'a dropped slide with no thread gives no WARN');
  assert.equal(notesOne.length, 1);
  assert.match(text, /A NOTE that a reviewed slide is no longer in the deck is expected/);
});

// ---------- read_review.py ----------

const review = {
  tool: 'reviewer-slides', version: 2, exported: '2026-01-15 11:00', built: '2026-01-15 10:00',
  checks: ['The point is clear in one look', 'Notes match what I will say'],
  slides: [
    { n: 1, id: 'opening-goal', title: 'Opening & goal', status: 'change', comment: 'The arrow is hard to see\nMake it darker', checks_ticked: ['The point is clear in one look'], seen_fp: 'aaaaaaaaaaaa' },
    { n: 2, id: 'second-slide', title: 'Second slide', status: 'ok' },
    { n: 3, id: 'third', title: 'Third', status: 'drop', mark: 'new' },
    { n: 4, id: 'fourth', title: 'Fourth' },
  ],
  overall: 'Shorter overall',
};

test('read_review.py prints the counts, the comments and the open checks of a review file', needsPython, () => {
  const file = path.join(tmp, 'sample-deck-review.json');
  writeFileSync(file, JSON.stringify(review));
  const { code, out } = py(READ, [file]);
  assert.equal(code, 0, out);
  assert.match(out, /^Counts: 1 needs a change, 1 to drop, 1 OK, 1 not reviewed \(of 4\)\.$/m);
  assert.match(out, /^- Slide 1, Opening & goal \[id opening-goal\]$/m);
  assert.match(out, /^ {2}New comment: The arrow is hard to see \/ Make it darker$/m);
  assert.match(out, /^ {2}Not ticked: Notes match what I will say$/m);
  assert.match(out, /^- Slide 3, Third \[new slide\] \[id third\]$/m);
  assert.match(out, /^Not reviewed: slides 4$/m);
  assert.match(out, /^Whole talk, new comment: Shorter overall$/m);
});

test('read_review.py prints the picks first, and names option slides left out of the counts', needsPython, () => {
  const file = path.join(tmp, 'choices-deck-review.json');
  writeFileSync(file, JSON.stringify({ ...review,
    choices: [{ id: 'graph-layout', title: 'Graph layout', key: 'A', label: 'Two rows' },
      { id: 'tone', title: 'Tone', text: 'Warmer\nless formal' }, { id: 'open-one', title: 'Open one' }],
    option_slides: [5, 6] }));
  const { code, out } = py(READ, [file]);
  assert.equal(code, 0, out);
  assert.match(out, /^Choices: Graph layout: Two rows \(A\)$/m);
  assert.match(out, /^Choices: Tone: in their words: Warmer \/ less formal$/m);
  assert.match(out, /^Choices: Open one: not picked yet$/m);
  assert.match(out, /^Slides 5, 6 are options in a choice, not in the counts\.$/m);
  assert.ok(out.indexOf('Choices: Graph layout') < out.indexOf('Counts:'), 'the picks come before the counts');
});

test('read_review.py marks a slide that changed after the person saw it, using the page', needsPython, () => {
  const file = path.join(tmp, 'sample-deck-review.json');
  writeFileSync(file, JSON.stringify(review));
  const page = path.join(tmp, 'review-page.html');
  const data = { slides: [{ n: 1, id: 'opening-goal', fp: 'bbbbbbbbbbbb' }, { n: 2, id: 'second-slide', fp: 'cccccccccccc' }] };
  writeFileSync(page, `<html><body><script type="application/json" id="rs-data">${JSON.stringify(data)}</script></body></html>`);
  const { code, out } = py(READ, [file, '--page', page]);
  assert.equal(code, 0, out);
  assert.match(out, /^- Slide 1, Opening & goal \[changed since the person saw it\] \[id opening-goal\]$/m);
});

test('read_review.py refuses a file that is not a review file, and wrong use exits 2', needsPython, () => {
  const file = path.join(tmp, 'other.json');
  writeFileSync(file, JSON.stringify({ tool: 'something-else', slides: [] }));
  const refused = py(READ, [file]);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /^FAIL .* is not a review file from the review page$/m);
  assert.equal(py(READ, []).code, 2);
  // a missing file, broken JSON and a JSON list are refused the same way, with no Python traceback
  const broken = path.join(tmp, 'broken.json');
  writeFileSync(broken, '{not json');
  const list = path.join(tmp, 'list.json');
  writeFileSync(list, '[1]');
  for (const file of [broken, list, path.join(tmp, 'no-such-review.json')]) {
    const r = py(READ, [file]);
    assert.equal(r.code, 1, file);
    assert.match(r.out, /^FAIL .* is not a review file from the review page$/m);
    assert.doesNotMatch(r.err, /Traceback/);
  }
});

// ---------- the full build: opt-in, because it starts a browser or the Swift toolchain ----------

const fullHtml = !FULL ? 'opt-in: starts headless Chrome on macOS; set REVIEWER_SLIDES_FULL=1 to run it'
  : process.platform !== 'darwin' || !existsSync(CHROME) ? 'needs macOS with Google Chrome in the Applications folder' : false;

test('the full build of an HTML deck writes the page, with the copy check NOT CHECKED', { skip: fullHtml }, () => {
  const out = path.join(tmp, 'full');
  const { code, out: printed } = py(MAKE, ['--deck', deckFile, '--out', out, '--title', 'Sample Review', '--jobs', '1']);
  assert.equal(code, 0, printed);
  assert.match(printed, /^slides 2, images 4, steps captured 4$/m);
  assert.match(printed, /^PASS page kit build$/m);
  assert.match(printed, /^NOT CHECKED copy check: no copy-check script was given/m);
  assert.ok(existsSync(path.join(out, 'slide-review.html')));
});

test('the full build of a PDF deck', { skip: 'needs macOS with swift and a PDF file: run it by hand on a deck of your own' }, () => {});
