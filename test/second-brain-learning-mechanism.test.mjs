// Tests for the learning mechanism in template/shared-skills/second-brain-learning: the correction reminder
// (fires on corrections, stays quiet on ordinary requests, never fails a prompt), the memory index check (size,
// broken links, lost links, wrong use) and the three shapes (generic, no personal path, example rows marked).
// The scripts need python3; without it the script tests are skipped and say so. Nothing outside a temporary folder is written.
//   node --test test/second-brain-learning-mechanism.test.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = path.join(sourceRoot, 'template', 'shared-skills', 'second-brain-learning');
const HOOK = path.join(SKILL_DIR, 'correction-reminder.py');
const CHECK = path.join(SKILL_DIR, 'memory-index-check.py');
const PROCEDURE = path.join(sourceRoot, 'template', '03-Resources', 'Procedures', 'learning-and-scaling.md');
const START = 'This reads as a correction.';
const hasPython = spawnSync('python3', ['-I', '-c', 'print(1)'], { encoding: 'utf8' }).status === 0;
const skip = !hasPython && 'python3 is not installed';

function hook(input, env = {}) {
  const result = spawnSync('python3', ['-I', HOOK], { input, encoding: 'utf8', env: { ...process.env, LEARNING_PENDING_DIR: '', ...env } });
  return { code: result.status, out: result.stdout };
}
const prompt = (text) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: text });
const fires = (out) => out.split('\n').filter((line) => line.startsWith(START)).length;

const MUST_FIRE = [
  'you forgot the tests again',
  'I told you to keep the old file',
  'I already said no new dependency for this task',
  "That's not what I asked for, put it in a table",
  "that's wrong, the default is ten",
  'Why did you delete the old notes?',
  "it's still not working after your fix",
  'stop asking me to confirm every small step',
  'you did it again, the file went to the wrong folder',
  'same mistake again with the file names',
  'how many times do I need to say full paths',
  'u keep forgeting the summary',
  'why didnt you run the check first',
  'again?? the plan came as plain text',
  "I didn't ask you to change the settings",
  'you should have asked before deleting it',
  '> the session said it was done\nyou forgot the tests',
  'please stop adding icons to the titles',
  "please don't do that again",
  'how many more times must I ask for the short version',
  'how many times I have to tell you this',
  'how many times have I told you to use full paths',
];
const MUST_NOT_FIRE = [
  'fix the login bug',
  'run it again',
  'check that again please',
  'Fix it and run the tests again.',
  'can you keep running the tests in the background?',
  'Please write the summary for this change',
  'Why does the build fail?',
  "What's wrong with the first screen? fix that",
  'Please run the full suite again and tell me if anything is still failing.',
  'Is the report still not ready?',
  "If you didn't change the settings, leave them as they are.",
  'Make sure you never share it without my yes.',
  'Why did you choose this library over the other one?',
  'Fix this mistake in the translation file.',
  'Stop the server, then start it again',
  'Did you save it already?',
  "Thanks, that's right.",
  '/handover',
  '/review you forgot the tests again',
  'How many times does the loop run?',
  'How many times did I run the migration today?',
  'How many times should we retry the request?',
  'Should we stop using the old client?',
  'Add a message that says "you forgot your password" on the sign-in screen',
  'Every time you open a page, check the footer',
  '> you forgot the tests\nplease summarise this review comment',
  'Summarise this log:\n```\nERROR: you missed a required field\n```',
  `Read this pasted brief and plan it:\n${'word '.repeat(450)}\nyou forgot the tests`,
];

test('the correction reminder adds its line exactly once for each correction', { skip }, () => {
  for (const text of MUST_FIRE) {
    const result = hook(prompt(text));
    assert.equal(result.code, 0, text);
    assert.equal(fires(result.out), 1, text);
    assert.equal(result.out.trim().split('\n').length, 1, `one line only: ${text}`);
  }
});

test('the correction reminder prints nothing for the listed ordinary requests, questions, quotes, code, long pastes and slash commands', { skip }, () => {
  for (const text of MUST_NOT_FIRE) {
    const result = hook(prompt(text));
    assert.equal(result.code, 0, text.slice(0, 60));
    assert.equal(result.out, '', text.slice(0, 60));
  }
});

test('the correction reminder exits 0 and prints nothing on bad input', { skip }, () => {
  for (const input of ['not json', '', JSON.stringify({ prompt: 42 }), JSON.stringify(['list']), JSON.stringify({})]) {
    const result = hook(input);
    assert.equal(result.code, 0);
    assert.equal(result.out, '');
  }
});

test('the reminder line is short, names the default folder, and takes another folder only from a sane LEARNING_PENDING_DIR', { skip }, () => {
  const line = hook(prompt('you forgot the tests again')).out.trim();
  assert.ok(line.split(/\s+/).length < 60, 'under 60 words');
  assert.ok(line.includes('"00-Meta/Learning/pending/"'));
  assert.match(line, /Change no rule now/);
  assert.ok(hook(prompt('you forgot the tests again'), { LEARNING_PENDING_DIR: 'notes/pending/' }).out.includes('"notes/pending/"'));
  assert.ok(hook(prompt('you forgot the tests again'), { LEARNING_PENDING_DIR: 'a\nb' }).out.includes('"00-Meta/Learning/pending/"'));
  assert.ok(hook(prompt('you forgot the tests again'), { LEARNING_PENDING_DIR: 'x'.repeat(400) }).out.includes('"00-Meta/Learning/pending/"'));
});

test('the correction reminder writes no file: its source opens nothing for writing and starts no process', () => {
  const source = readFileSync(HOOK, 'utf8');
  assert.doesNotMatch(source, /\bopen\(|subprocess|os\.system|socket|urllib|http/);
});

function memoryFolder(t, index, files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'memory-index-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'MEMORY.md'), index);
  for (const name of files) writeFileSync(path.join(dir, name), 'note\n');
  return dir;
}
function check(args) {
  const result = spawnSync('python3', ['-I', CHECK, ...args], { encoding: 'utf8' });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

test('the memory index check passes a small index with whole links and names an unlinked file', { skip }, (t) => {
  const dir = memoryFolder(t, '- [One](one.md): first\n- [Two](two.md): second\n', ['one.md', 'two.md', 'three.md']);
  const result = check([path.join(dir, 'MEMORY.md')]);
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /RESULT: PASS/);
  assert.match(result.out, /no line links: 1 \['three\.md'\]/);
});

test('the memory index check fails over the limit, on a broken link and on a link lost against an older index', { skip }, (t) => {
  const dir = memoryFolder(t, '- [One](one.md): first\n', ['one.md', 'two.md']);
  const index = path.join(dir, 'MEMORY.md');
  assert.equal(check([index, '--limit', '10']).code, 1);
  assert.match(check([index, '--limit', '10']).out, /OVER[\s\S]*RESULT: FAIL[\s\S]*Never delete a memory file/);
  writeFileSync(path.join(dir, 'older.txt'), '- [One](one.md)\n- [Two](two.md)\n');
  const lost = check([index, '--compare', path.join(dir, 'older.txt')]);
  assert.equal(lost.code, 1);
  assert.match(lost.out, /this one lost: 1 \['two\.md'\]/);
  writeFileSync(index, '- [Gone](gone.md): missing\n');
  const broken = check([index]);
  assert.equal(broken.code, 1);
  assert.match(broken.out, /missing file: 1 \['gone\.md'\]/);
});

test('the memory index check leaves every file as it was and exits 2 on wrong use', { skip }, (t) => {
  const dir = memoryFolder(t, '- [One](one.md): first\n', ['one.md']);
  const index = path.join(dir, 'MEMORY.md');
  const before = readFileSync(index, 'utf8');
  check([index]);
  assert.equal(readFileSync(index, 'utf8'), before);
  for (const args of [[], [path.join(dir, 'nope.md')], [index, '--limit', 'many'], [index, '--unknown'], [index, '--compare']]) {
    assert.equal(check(args).code, 2, args.join(' '));
  }
});

test('the shapes are generic: no personal path, no em dash, example rows marked, the cap stated', () => {
  const names = ['assets/Learning-README.md', 'assets/uses.md', 'assets/Lessons.md', 'correction-reminder.py', 'memory-index-check.py', 'SKILL.md'];
  for (const name of names) {
    const text = readFileSync(path.join(SKILL_DIR, name), 'utf8');
    assert.doesNotMatch(text, /\/Users\/|\/home\/|[A-Z]:\\/, name);
    assert.ok(!text.includes(String.fromCharCode(0x2014)), `no em dash in ${name}`);
  }
  const lessons = readFileSync(path.join(SKILL_DIR, 'assets/Lessons.md'), 'utf8');
  const rows = lessons.split('\n').filter((line) => /^\| L\d+ \|/.test(line));
  assert.equal(rows.length, 3);
  for (const row of rows) assert.match(row, /^\| L\d+ \| EXAMPLE: /);
  assert.match(lessons, /40 rows and 6,000 bytes/);
  assert.ok(Buffer.byteLength(lessons) < 6000);
  const uses = readFileSync(path.join(SKILL_DIR, 'assets/uses.md'), 'utf8');
  assert.match(uses, /^## Log$/m);
  assert.equal(uses.split('\n').filter((line) => /^\d{4}-\d{2}-\d{2} /.test(line)).length, 0, 'no real use line ships');
});

test('the procedure and the skill name every part, and say the reminder is optional and writes nothing', () => {
  const procedure = readFileSync(PROCEDURE, 'utf8');
  for (const part of ['00-Meta/Learning/pending/', '00-Meta/Lessons.md', '00-Meta/Learning/uses.md', 'correction-reminder.py', 'memory-index-check.py', 'UserPromptSubmit']) {
    assert.ok(procedure.includes(part), part);
  }
  assert.match(procedure, /Only an approval makes a lesson a rule/);
  // The wiring: without these lines in the file every task reads, nothing reads the list or shows a pending lesson.
  for (const line of ['add the three lines below to `00-Meta/Working-Agreement.md`', '- At the start of every task, read `00-Meta/Lessons.md`', '- When I correct the work, write one pending lesson in `00-Meta/Learning/pending/`', '- At every closeout and handover, list the files in `00-Meta/Learning/pending/`']) {
    assert.ok(procedure.includes(line), line);
  }
  assert.match(readFileSync(path.join(SKILL_DIR, 'assets/Learning-README.md'), 'utf8'), /add the three lines .* to `00-Meta\/Working-Agreement\.md`/);
  assert.match(procedure, /Never delete a memory file to pass/);
  assert.ok(!procedure.includes(String.fromCharCode(0x2014)), 'no em dash');
  const skill = readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
  for (const part of ['assets/Learning-README.md', 'assets/uses.md', 'assets/Lessons.md', 'correction-reminder.py', 'memory-index-check.py']) {
    assert.ok(skill.includes(part), part);
  }
});

test('PRIVACY.md says what the two scripts read, and its claims hold in the code and in the privacy block', () => {
  const privacy = readFileSync(path.join(sourceRoot, 'PRIVACY.md'), 'utf8');
  const paragraph = privacy.split('\n').find((line) => line.startsWith('**Learning scripts.**'));
  assert.ok(paragraph, 'PRIVACY.md has a Learning scripts paragraph');
  for (const phrase of ['`correction-reminder.py`', '`memory-index-check.py`', 'Neither script writes a file, starts a program or makes a network call', 'only the text of that message', '`LEARNING_PENDING_DIR`', 'your words verbatim', 'can read outside the workspace']) {
    assert.ok(paragraph.includes(phrase), `the Learning scripts paragraph is missing: ${phrase}`);
  }
  const checkSource = readFileSync(CHECK, 'utf8');
  assert.doesNotMatch(checkSource, /subprocess|os\.system|socket|urllib|http/);
  for (const call of checkSource.match(/\bopen\([^)]*\)/g)) assert.match(call, /"rb"\)$/);
  // Once the privacy block ignores the folder with the captured words, the sentence about it is wrong and has to go.
  const ignored = readFileSync(path.join(sourceRoot, 'template', 'privacy-gitignore.txt'), 'utf8').includes('00-Meta/Learning');
  assert.equal(paragraph.includes('does not make git ignore that folder'), !ignored);
});

test('the privacy block in .gitignore ignores the folder with the pending lessons', (t) => {
  const block = readFileSync(path.join(sourceRoot, 'template', 'privacy-gitignore.txt'), 'utf8');
  const dir = mkdtempSync(path.join(tmpdir(), 'learning-ignore-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  if (spawnSync('git', ['init', '-q'], { cwd: dir }).status !== 0) return t.skip('git is not available');
  writeFileSync(path.join(dir, '.gitignore'), block);
  mkdirSync(path.join(dir, '00-Meta'));
  const ignored = (relative) => spawnSync('git', ['-c', 'core.excludesFile=', 'check-ignore', '-q', relative], { cwd: dir }).status === 0;
  for (const file of ['README.md', 'uses.md', 'pending/2030-01-15-x.md', 'approved/x.md', 'rejected/x.md']) {
    assert.ok(ignored(`00-Meta/Learning/${file}`), file);
  }
  assert.equal(ignored('00-Meta/Lessons.md'), false, 'the lesson list stays in version control');
});
