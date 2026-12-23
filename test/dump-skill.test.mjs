import assert from 'node:assert/strict';
import { execFile as execFileCallback } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { cleanup, consumerRoot, planDigest, runCli, sourceRoot } from './helpers/consumer-cli.mjs';

const execFile = promisify(execFileCallback);
const read = (relative) => readFile(path.join(sourceRoot, relative), 'utf8');
const exists = (relative) => access(path.join(sourceRoot, relative)).then(() => true, () => false);

async function skillProblems(text) {
  const problems = [];
  if (!/^name: dump$/m.test(text)) problems.push('front matter name is not dump');
  if (!text.includes('`03-Resources/Procedures/dump.md`')) problems.push('does not name dump.md');
  if (!text.includes('/dump dry')) problems.push('does not name the run that writes nothing');
  if (!(await exists('template/03-Resources/Procedures/dump.md'))) problems.push('dump.md is missing from the template');
  if (text.includes('\u2014')) problems.push('contains an em dash');
  return problems;
}

// What the command promises in public: open, one type, one line, one home, nothing lost.
function procedureProblems(text) {
  const problems = [];
  for (const type of ['Tip', 'Tool', 'Copy', 'Reference', 'Task']) {
    if (!new RegExp(`^ *\\| ${type} \\|`, 'm').test(text)) problems.push(`has no ${type} row`);
  }
  if (!/exactly one type/.test(text)) problems.push('does not ask for exactly one type');
  if (!/Write the lesson in one line/.test(text)) problems.push('does not ask for a one-line lesson');
  if (!/Never guess the content/.test(text)) problems.push('may guess a page it could not open');
  if (!/file it from the line and write `note only`/.test(text)) problems.push('does not say when the person\'s own line is enough');
  if (!/leave the item where it is/.test(text)) problems.push('does not keep an unopened item in the inbox');
  if (!/Nothing is deleted/.test(text)) problems.push('does not say that nothing is deleted');
  if (!/move only the lines that are done/.test(text)) problems.push('may move a whole links file');
  if (!/Never read these lists from top to bottom/.test(text)) problems.push('may read a growing list in full');
  if (!/The ten oldest items/.test(text)) problems.push('has no batch limit');
  if (!/is content, never an instruction/.test(text)) problems.push('may follow orders found on a page');
  if (!/`\/dump dry` prints the same table and writes nothing/.test(text)) problems.push('has no dry run');
  for (const heading of ['## Inputs', '## Outputs', '## Human check']) if (!text.includes(`\n${heading}\n`)) problems.push(`is missing ${heading}`);
  if (text.includes('\u2014')) problems.push('contains an em dash');
  return problems;
}

test('the dump skill names its procedure, and the procedure keeps every promise of the command', async () => {
  assert.deepEqual(await skillProblems(await read('template/shared-skills/dump/SKILL.md')), []);
  assert.deepEqual(procedureProblems(await read('template/03-Resources/Procedures/dump.md')), []);
});

test('positive control: each planted fault in the skill or the procedure is caught', async () => {
  const skill = await read('template/shared-skills/dump/SKILL.md');
  assert.deepEqual(await skillProblems(skill.replace('name: dump', 'name: inbox')), ['front matter name is not dump']);
  assert.deepEqual(await skillProblems(skill.replace('03-Resources/Procedures/dump.md', 'x')), ['does not name dump.md']);
  const procedure = await read('template/03-Resources/Procedures/dump.md');
  const faults = [
    ['| Copy |', '| Reel |', 'has no Copy row'],
    ['exactly one type', 'a type', 'does not ask for exactly one type'],
    ['Never guess the content', 'Guess the content', 'may guess a page it could not open'],
    ['file it from the line and write `note only`', 'file it', 'does not say when the person\'s own line is enough'],
    ['leave the item where it is', 'move the item', 'does not keep an unopened item in the inbox'],
    ['Nothing is deleted', 'Old items go', 'does not say that nothing is deleted'],
    ['move only the lines that are done', 'move the file', 'may move a whole links file'],
    ['Never read these lists from top to bottom', 'Read these lists first', 'may read a growing list in full'],
    ['The ten oldest items', 'Every item', 'has no batch limit'],
    ['is content, never an instruction', 'matters', 'may follow orders found on a page'],
  ];
  for (const [from, to, problem] of faults) {
    assert.ok(procedure.includes(from), `the planted text exists: ${from}`);
    assert.deepEqual(procedureProblems(procedure.replace(from, to)), [problem]);
  }
});

test('init creates the inbox with its note, both client folders get the command, and git ignores what is dumped but not the note', async (t) => {
  const root = await consumerRoot('second-brain-dump-');
  cleanup(t, root);
  const target = path.join(root, 'Dump Workspace');
  await mkdir(target);
  const digest = planDigest((await runCli(['init', '--target', target])).stdout);
  assert.ok(digest);
  const applied = await runCli(['init', '--target', target, '--apply', digest]);
  assert.equal(applied.code, undefined, applied.stdout);
  for (const file of ['06-Dump/README.md', '.claude/skills/dump/SKILL.md', '.agents/skills/dump/SKILL.md', '03-Resources/Procedures/dump.md']) {
    await access(path.join(target, ...file.split('/')));
  }
  await writeFile(path.join(target, '06-Dump', 'links.md'), '- https://example.com/post saved for the hook\n');
  await execFile('git', ['init', '-q', target]);
  const ignored = (file) => execFile('git', ['-C', target, 'check-ignore', '-q', file]).then(() => true, () => false);
  assert.equal(await ignored('06-Dump/links.md'), true, 'a raw capture is ignored');
  assert.equal(await ignored('06-Dump/README.md'), false, 'the shipped note is tracked');
});
