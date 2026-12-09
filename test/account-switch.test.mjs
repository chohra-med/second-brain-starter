// Tests for template/shared-skills/account-switch: the SKILL.md shape (front matter, scope, description length,
// the required sections, no em dash, no personal path), the safety phrases, the claude-switch script (syntax,
// generic text, the guards it must keep) and the registration of both files.
//   node --test test/account-switch.test.mjs
// The end-to-end run (real Claude Code binary in print mode against a local stub API, throwaway profiles, no
// sign-in, no outside request) is opt-in, because it needs Claude Code installed:
//   CLAUDE_SWITCH_E2E=1 node --test test/account-switch.test.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = path.join(sourceRoot, 'template', 'shared-skills', 'account-switch');
const SCRIPT = path.join(SKILL_DIR, 'claude-switch');
const text = readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
const script = readFileSync(SCRIPT, 'utf8');
const front = text.match(/^---\n([\s\S]*?)\n---/)[1];

test('the front matter names the folder, carries scope oss and a description of at most 1,024 characters', () => {
  assert.equal(front.match(/^name:\s*(.+)$/m)[1].trim(), 'account-switch');
  assert.match(front, /^metadata:\n {2}scope: oss$/m);
  const description = front.match(/^description:\s*(.+)$/m)[1];
  assert.ok(description.trim().length > 0, 'the description is present');
  assert.ok(description.length <= 1024, `${description.length} characters`);
  assert.match(description, /Use when/, 'the description says when to use the skill');
});

test('the body has the sections "Do not use this when", "Steps", "Rules" and "Checklist"', () => {
  for (const heading of ['Do not use this when', 'Steps', 'Rules', 'Checklist']) {
    assert.match(text, new RegExp(`^## ${heading}$`, 'm'), `missing the section ${heading}`);
  }
});

test('the file has no em dash, no personal path and only placeholder profile folders', () => {
  assert.equal(text.includes('—'), false, 'no em dashes');
  assert.doesNotMatch(text, /\/Users\/|\/home\/|[A-Za-z]:\\/, 'no personal paths');
  const folders = [...text.matchAll(/CLAUDE_CONFIG_DIR="([^"]*)"/g)].map((match) => match[1]);
  assert.ok(folders.length >= 3, 'the commands set the profile folder');
  for (const folder of folders) assert.equal(folder, '<second-profile-folder>');
});

test('the Steps section holds five numbered steps, each with a check', () => {
  const lines = text.split('\n');
  const start = lines.indexOf('## Steps');
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const body = lines.slice(start + 1, end);
  const steps = body.filter((line) => /^[1-5]\. \*\*/.test(line));
  assert.equal(steps.length, 5, `${steps.length} numbered steps`);
  for (let n = 1; n <= 5; n += 1) assert.ok(steps[n - 1].startsWith(`${n}. **`), `step ${n} is out of order`);
  assert.equal(body.filter((line) => /^ {3}Check: /.test(line)).length, 5, 'one check per step');
});

test('the skill text carries the required safety phrases, and removing one is caught', () => {
  const phrases = [
    'The person signs in and chooses the account',
    'stores no token and changes no billing setting',
    'A limit alone moves no work',
    'Two sessions never write to one checkout',
    'two processes never write one conversation',
    'Never resume a conversation by hand under the other profile while it is open somewhere',
    'A tab label or a session name proves nothing about the account',
    'Tokens, sign-in links and sign-in output never go into a note, a ticket or a shared file',
    'needs their go in the session that does it',
    'is not a signed-in, verified session',
    'Never widen them to make a switch pass',
    'Its first step is the shared work check',
  ];
  for (const phrase of phrases) {
    assert.ok(text.includes(phrase), `missing the phrase: ${phrase}`);
    assert.equal(text.replace(phrase, '[planted omission]').includes(phrase), false, `the phrase appears once: ${phrase}`);
  }
});

test('claude-switch parses, is generic, and lists its six commands', () => {
  const syntax = spawnSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr);
  assert.doesNotMatch(script, /\/Users\/|\/home\/[a-z]/, 'no personal path');
  assert.equal(script.includes('—'), false, 'no em dashes');
  const help = spawnSync('bash', [SCRIPT, 'help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  for (const command of ['setup', 'sync', 'status', 'to', 'pane', 'here']) {
    assert.match(help.stdout, new RegExp(`claude-switch ${command} `), `help lists ${command}`);
  }
});

test('claude-switch keeps its guards: no sign-in run, the override guard, the open-conversation check, the work check first', () => {
  const runsLogin = script.split('\n').filter((line) => /auth login/.test(line) && !/^\s*(say|die)\b|"[^"]*auth login[^"]*"/.test(line));
  assert.deepEqual(runsLogin, [], 'auth login appears only inside printed text');
  assert.match(script, /OVERRIDE_VARS="ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN CLAUDE_CODE_OAUTH_TOKEN/);
  assert.match(script, /is still open in .*Type \/exit there, then run the same command again\./);
  const preflight = script.slice(script.indexOf('preflight() {'), script.indexOf('# ---------- commands ----------'));
  assert.ok(preflight.indexOf('work_check "$id"') > 0, 'preflight runs the work check');
  assert.ok(preflight.indexOf('work_check "$id"') < preflight.indexOf('auth_check'), 'the work check runs before the sign-in check');
  assert.doesNotMatch(script, /--fork-session/, 'never forks a conversation');
});

test('the skill is registered: both files in both manifest entries with their SHA-256, and the allowlist lists them', () => {
  const manifest = JSON.parse(readFileSync(path.join(sourceRoot, 'template-manifest.json'), 'utf8'));
  const allowlist = readFileSync(path.join(sourceRoot, 'FILE-ALLOWLIST.txt'), 'utf8').split('\n');
  for (const file of ['SKILL.md', 'claude-switch']) {
    const source = `template/shared-skills/account-switch/${file}`;
    const sha256 = createHash('sha256').update(readFileSync(path.join(SKILL_DIR, file))).digest('hex');
    const entries = manifest.entries.filter((entry) => entry.source === source);
    assert.deepEqual(entries.map((entry) => entry.destination).sort(), [`.agents/skills/account-switch/${file}`, `.claude/skills/account-switch/${file}`]);
    for (const entry of entries) assert.equal(entry.sha256, sha256, `${file} hash`);
    assert.ok(allowlist.includes(source), `the allowlist lists ${source}`);
  }
  for (const file of ['test/account-switch.test.mjs', 'test/account-switch/run-tests.sh', 'test/account-switch/stub-api.py', 'test/account-switch/fakebin/claude', 'test/account-switch/fakebin/herdr']) {
    assert.ok(allowlist.includes(file), `the allowlist lists ${file}`);
  }
});

test('end to end: switch, switch back, herdr pane and in-session switch keep one conversation', { skip: process.env.CLAUDE_SWITCH_E2E !== '1' && 'set CLAUDE_SWITCH_E2E=1 (needs Claude Code installed)' }, () => {
  const run = spawnSync('bash', [path.join(sourceRoot, 'test', 'account-switch', 'run-tests.sh')], {
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_SWITCH_SCRIPT: SCRIPT },
    timeout: 600000,
  });
  assert.equal(run.status, 0, run.stdout.split('\n').filter((line) => line.startsWith('FAIL') || line.startsWith('passed')).join('\n'));
});
