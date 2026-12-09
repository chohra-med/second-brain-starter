import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { sourceRoot } from './helpers/consumer-cli.mjs';

const read = (relative) => readFile(path.join(sourceRoot, relative), 'utf8');
const exists = (relative) => access(path.join(sourceRoot, relative)).then(() => true, () => false);
const PROCEDURES = 'template/03-Resources/Procedures';

// The skill names the procedure it follows, and that procedure exists in the template.
async function skillProblems(skill, text, procedure) {
  const problems = [];
  if (!new RegExp(`^name: ${skill}$`, 'm').test(text)) problems.push(`front matter name is not ${skill}`);
  if (!text.includes(`\`03-Resources/Procedures/${procedure}\``)) problems.push(`does not name ${procedure}`);
  if (!(await exists(`${PROCEDURES}/${procedure}`))) problems.push(`${procedure} is missing from the template`);
  if (text.includes('—')) problems.push('contains an em dash');
  return problems;
}

// A procedure may point only at files the template ships. A link is checked against the installed layout, which mirrors template/.
async function linkProblems(text) {
  const problems = [];
  for (const match of text.matchAll(/\]\(([^)\s#]+)(?:#[^)\s]*)?\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(match[1])) continue;
    const resolved = path.posix.normalize(path.posix.join(PROCEDURES, match[1]));
    if (!(await exists(resolved))) problems.push(`links to ${match[1]}, which the template does not ship`);
  }
  return problems;
}

async function verifyProblems(text) {
  const problems = [...(await linkProblems(text))];
  for (const phrase of ['`SAFE TO CLOSE`', '`DO NOT CLOSE: <the one reason>`', '`verify-end-session dry`', 'It never starts work', 'Asks: <n>', 'Unknown is not none']) {
    if (!text.includes(phrase)) problems.push(`is missing: ${phrase}`);
  }
  for (const record of ['00-Meta/Daily-Task-Plan.md', '00-Meta/Decisions.md']) {
    if (!text.includes(record)) problems.push(`does not name ${record}`);
  }
  if (text.includes('—')) problems.push('contains an em dash');
  return problems;
}

async function harnessProblems(text) {
  const problems = [...(await linkProblems(text))];
  for (const cause of ['A. Missing step', 'B. Not routed', 'C. Read but skipped', 'D. Stale or conflicting', 'E. Preference', 'F. Tool or file defect']) {
    if (!text.includes(cause)) problems.push(`has no cause row: ${cause}`);
  }
  for (const phrase of ['Never edit a managed file from the workspace.', '`harness-session dry`', 'wait for a yes', 'verbatim']) {
    if (!text.includes(phrase)) problems.push(`is missing: ${phrase}`);
  }
  for (const record of ['00-Meta/Decisions.md', '00-Meta/Profile.md', 'learning-and-scaling.md', 'extend.md']) {
    if (!text.includes(record)) problems.push(`does not name ${record}`);
  }
  if (text.includes('—')) problems.push('contains an em dash');
  return problems;
}

test('the three skills name their procedures, and next-session reads the handover procedure', async () => {
  assert.deepEqual(await skillProblems('next-session', await read('template/shared-skills/next-session/SKILL.md'), 'handover.md'), []);
  assert.deepEqual(await skillProblems('verify-end-session', await read('template/shared-skills/verify-end-session/SKILL.md'), 'verify-end-session.md'), []);
  assert.deepEqual(await skillProblems('harness-session', await read('template/shared-skills/harness-session/SKILL.md'), 'harness-session.md'), []);
  const older = await read('template/shared-skills/handover/SKILL.md');
  assert.ok(older.includes('`03-Resources/Procedures/handover.md`'), 'handover still reads the same procedure');
});

// The request is the yes: a paste line for a note that was never written loses the session.
test('handover saves the note at once and gives no paste line until the file is on disk', async () => {
  const text = await read(`${PROCEDURES}/handover.md`);
  const problems = [];
  if (text.includes('only after the person says yes')) problems.push('still waits for a yes before writing the note');
  for (const phrase of ['Write the note at once', 'test -s', 'Never give the hand-off block for a note that is not on disk']) {
    if (!text.includes(phrase)) problems.push(`is missing: ${phrase}`);
  }
  if (text.includes('—')) problems.push('contains an em dash');
  assert.deepEqual(problems, []);
});

test('both handover routes require saved outgoing closeout before giving the restart prompt', async () => {
  const text = await read(`${PROCEDURES}/handover.md`);
  const steps = text.slice(text.indexOf('## Steps'), text.indexOf('## The note'));
  const save = steps.indexOf('Write the note at once');
  const close = steps.indexOf('[bounded end-session closeout](end-session.md)');
  const evidence = steps.indexOf('Check each closeout evidence path');
  const prompt = steps.indexOf('Show the note');
  assert.ok(save >= 0 && save < close && close < evidence && evidence < prompt);
  assert.ok(steps.includes('[harness-session](harness-session.md)'));
  assert.ok(steps.includes('For a chat with no work'));
  assert.ok(steps.includes('Keep the restart prompt pending'));
  assert.ok(steps.includes('nonempty regular file'));
  assert.ok(steps.includes('other than the handover note'));
  assert.ok(text.includes('## Closeout\n'));
  // Exits for a chat that is nearly full or a note-only request: the note says the closeout was not run, and the new session runs it first.
  assert.ok(steps.includes('nearly full'));
  assert.ok(steps.includes('note only'));
  assert.ok(text.includes('Closeout: not run'));
  assert.ok(steps.indexOf('nearly full') < steps.indexOf('Check each closeout evidence path'), 'the exits come before the evidence check');
  assert.deepEqual(await linkProblems(text), []);
});

test('verify-end-session carries its verdict, its dry mode and its stop rules, and links only to shipped files', async () => {
  assert.deepEqual(await verifyProblems(await read(`${PROCEDURES}/verify-end-session.md`)), []);
});

test('harness-session carries the six causes, the managed-file rule and the approval gate, and links only to shipped files', async () => {
  assert.deepEqual(await harnessProblems(await read(`${PROCEDURES}/harness-session.md`)), []);
});

test('harness-session never sends a fix into a managed file: its owner list names user-owned records only', async () => {
  const manifest = JSON.parse(await read('template-manifest.json'));
  const kind = new Map(manifest.entries.map((entry) => [entry.destination, entry.mergeKind]));
  const text = await read(`${PROCEDURES}/harness-session.md`);
  const where = text.slice(text.indexOf('## Where a fix may go'), text.indexOf('## Step 1'));
  for (const record of ['00-Meta/Decisions.md', '00-Meta/Profile.md']) {
    assert.ok(where.includes(record), `the owner list names ${record}`);
    assert.equal(kind.get(record), 'seed-file', `${record} is a seed file, which the person owns`);
  }
  assert.equal(kind.get('03-Resources/Extensions.md'), 'seed-file', 'Extensions is a seed file');
  assert.equal(kind.get('03-Resources/Procedures/harness-session.md'), 'managed-file', 'the procedure itself is managed, so it must not be the place a fix lands');
});

test('positive control: each planted fault is caught', async () => {
  const skill = await read('template/shared-skills/verify-end-session/SKILL.md');
  assert.deepEqual(await skillProblems('verify-end-session', skill.replace('03-Resources/Procedures/verify-end-session.md', 'x'), 'verify-end-session.md'), ['does not name verify-end-session.md']);
  assert.ok((await skillProblems('verify-end-session', skill.replace('name: verify-end-session', 'name: other'), 'verify-end-session.md')).includes('front matter name is not verify-end-session'));
  assert.ok((await skillProblems('verify-end-session', skill, 'no-such-procedure.md')).includes('no-such-procedure.md is missing from the template'));
  const verify = await read(`${PROCEDURES}/verify-end-session.md`);
  assert.ok((await verifyProblems(verify.replace('`SAFE TO CLOSE`', 'fine'))).includes('is missing: `SAFE TO CLOSE`'));
  assert.ok((await verifyProblems(verify.replace('Unknown is not none', 'Unknown is fine'))).includes('is missing: Unknown is not none'));
  assert.ok((await verifyProblems(verify.replaceAll('00-Meta/Decisions.md', '00-Meta/Nope.md'))).includes('does not name 00-Meta/Decisions.md'));
  assert.ok((await verifyProblems(`${verify}\n[x](../../00-Meta/Missing.md)`)).some((line) => line.includes('Missing.md')));
  const harness = await read(`${PROCEDURES}/harness-session.md`);
  assert.ok((await harnessProblems(harness.replace('Never edit a managed file from the workspace.', ''))).includes('is missing: Never edit a managed file from the workspace.'));
  assert.ok((await harnessProblems(harness.replace('E. Preference', 'E. Taste'))).includes('has no cause row: E. Preference'));
  assert.ok((await harnessProblems(`${harness}—`)).includes('contains an em dash'));
});

// The two signs and the resume rules: each skill names the idle sign, and the procedure carries the rules the skills point to.
test('the two handover skills name the idle sign, and the procedure carries the resume rules', async () => {
  for (const skill of ['next-session', 'handover']) {
    assert.ok((await read(`template/shared-skills/${skill}/SKILL.md`)).includes('sat idle for 60 minutes or more'), `${skill} names the idle sign`);
    assert.ok((await read(`template/shared-skills/${skill}/SKILL.md`)).includes('has passed the context limit'), `${skill} names the context sign`);
  }
  const procedure = await read(`${PROCEDURES}/handover.md`);
  assert.ok(procedure.includes('## Resume or start fresh') && procedure.includes('add a model flag when resuming') && procedure.includes('narrow reads'), 'the procedure carries the resume rules');
  assert.ok(procedure.includes('sat idle for 60 minutes or more') && procedure.includes('rewrites its whole cache') && procedure.includes('Read the note, then only its Read first paths'), 'the procedure carries the two signs, the cache reason and the read-the-note step');
});

// A session that starts outside the workspace loads the rules of its own folder, so the paste line must name the workspace rules.
function handoffProblems(text) {
  const problems = [];
  const block = text.split('## The hand-off block')[1]?.split('\n## ')[0] ?? '';
  if (!block.includes('outside this workspace')) problems.push('the hand-off block does not cover a start outside the workspace');
  if (!block.includes('Read "<full absolute path of the workspace AGENTS.md>" and "<full absolute path of the note>"')) problems.push('no paste line names the workspace AGENTS.md before the note');
  return problems;
}

// An agreement on how the work is done goes into the project record before the note is written.
function agreementProblems(text) {
  const step = text.split('## Steps')[1]?.split('\n')?.find((line) => line.startsWith('2. ')) ?? '';
  return step.includes('`Decisions.md`') ? [] : ['step 2 does not send an agreement to the project Decisions.md'];
}

test('handover: the paste line names the workspace AGENTS.md for a start outside the workspace, and rejects a block with the note alone', async () => {
  const text = await read(`${PROCEDURES}/handover.md`);
  assert.deepEqual(handoffProblems(text), []);
  const paragraph = text.split('\n').find((line) => line.startsWith('When the new session starts in a folder outside this workspace'));
  assert.ok(paragraph && paragraph.includes('so without this the workspace gates and skills are not loaded there'));
  const noteOnly = text.replace(paragraph, '');
  assert.deepEqual(handoffProblems(noteOnly), ['the hand-off block does not cover a start outside the workspace', 'no paste line names the workspace AGENTS.md before the note']);
});

test('handover: step 2 sends an agreed way of working to Decisions.md first, and rejects a step 2 without it', async () => {
  const text = await read(`${PROCEDURES}/handover.md`);
  assert.deepEqual(agreementProblems(text), []);
  assert.ok(text.includes('A note is read once; the next tool reads the project record.'));
  assert.deepEqual(agreementProblems(text.replace(/ If this chat agreed how a kind of work is done[^\n]*/, '')), ['step 2 does not send an agreement to the project Decisions.md']);
});
