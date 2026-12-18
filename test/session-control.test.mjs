// Tests for template/shared-skills/session-control: the SKILL.md shape (front matter, scope, description length, the
// required sections, no em dash, no personal path) and the script's contract (class and exit code agree, the lock folder is
// only the one the test names, a full set of valid locks refuses a run, an expired lock is reported, wrong use exits 2).
// The script reads macOS counters, so the script tests run on macOS only. Nothing outside a temporary folder is written.
//   node --test test/session-control.test.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = path.join(sourceRoot, 'template', 'shared-skills', 'session-control');
const SCRIPT = path.join(SKILL_DIR, 'session-control.sh');
const text = readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
const script = readFileSync(SCRIPT, 'utf8');
const front = text.match(/^---\n([\s\S]*?)\n---/)[1];
const onMac = process.platform === 'darwin';

function lockFolder(t) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'session-control-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'locks');
}

function sh(args, lock) {
  const result = spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, SESSION_CONTROL_DIR: lock } });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

function holdSlot(lock, number, expiry) {
  mkdirSync(path.join(lock, `slot-${number}`), { recursive: true });
  writeFileSync(path.join(lock, `slot-${number}`, 'lock'), `${expiry} kind=test wrapper_pid=1 started=now limit=1s\n`);
}

test('the front matter names the folder, carries scope oss and a description of at most 1,024 characters', () => {
  assert.equal(front.match(/^name:\s*(.+)$/m)[1].trim(), 'session-control');
  assert.match(front, /^metadata:\n {2}scope: oss$/m);
  const description = front.match(/^description:\s*(.+)$/m)[1];
  assert.ok(description.trim().length > 0, 'the description is present');
  assert.ok(description.length <= 1024, `${description.length} characters`);
});

test('the body has the sections "Do not use this when", "Steps" and "What this skill never does"', () => {
  for (const heading of ['Do not use this when', 'Steps', 'What this skill never does']) {
    assert.match(text, new RegExp(`^## ${heading}$`, 'm'), `missing the section ${heading}`);
  }
});

test('the skill and the script have no em dash, no personal path and no outside address', () => {
  for (const [name, body] of [['SKILL.md', text], ['session-control.sh', script]]) {
    assert.equal(body.includes('—'), false, `${name}: no em dashes`);
    assert.doesNotMatch(body, /\/Users\/|\/home\//, `${name}: no personal paths`);
    assert.doesNotMatch(body, /https?:\/\//, `${name}: no web address`);
  }
});

test('the script is executable and never signals a process it did not start', () => {
  // Windows has no execute bit: the mode check applies to every other platform.
  if (process.platform !== 'win32') assert.ok((statSync(SCRIPT).mode & 0o111) !== 0, 'the execute bit is set');
  assert.doesNotMatch(script, /\bpkill\b|\bkillall\b|\brenice\b|\blaunchctl\b|\bcurl\b|\bwget\b|\bnc\b/);
});

test('measure ends with a CLASS line and its exit code agrees with the class', { skip: !onMac }, (t) => {
  const { code, out } = sh(['measure'], lockFolder(t));
  const last = out.trim().split('\n').at(-1);
  const [, cls] = last.match(/^CLASS=(green|amber|red)\b/) ?? [];
  assert.ok(cls, last);
  assert.equal(code, { green: 0, amber: 10, red: 20 }[cls]);
  assert.match(out, /^ram=\d+MB cores=\d+ /m);
});

test('measure writes no lock folder', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  sh(['measure'], lock);
  assert.equal(existsSync(lock), false);
});

test('slots says there are no locks when the folder does not exist, and reports a held and an expired lock', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  const empty = sh(['slots'], lock).out;
  assert.match(empty, /^lock folder: /);
  assert.match(empty, /no slot is held/);
  holdSlot(lock, 1, Math.floor(Date.now() / 1000) + 600);
  holdSlot(lock, 2, Math.floor(Date.now() / 1000) - 600);
  const { code, out } = sh(['slots'], lock);
  assert.equal(code, 0);
  assert.match(out, /^slot-1 held, valid at most \d+s more: kind=test/m);
  assert.match(out, /^slot-2 expired/m);
});

test('a run is not started (exit 75) while both slots hold a valid lock, and it leaves them alone', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  const expiry = Math.floor(Date.now() / 1000) + 600;
  holdSlot(lock, 1, expiry);
  holdSlot(lock, 2, expiry);
  const marker = path.join(path.dirname(lock), 'ran');
  const { code, err } = sh(['run', 'test', '30', '--', 'touch', marker], lock);
  assert.equal(code, 75);
  assert.match(err, /NOT STARTED/);
  assert.equal(existsSync(marker), false, 'the job did not run');
  assert.deepEqual(readdirSync(lock).sort(), ['slot-1', 'slot-2']);
});

test('a run that starts frees its slot and returns the job\'s own exit code', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  const { code, err } = sh(['run', 'test', '30', '--', 'sh', '-c', 'exit 7'], lock);
  if (code === 75) return t.skip(`machine load did not allow a start: ${err.split('\n')[0]}`); // red, or amber with no free slot
  assert.equal(code, 7);
  assert.deepEqual(readdirSync(lock).filter((name) => name.startsWith('slot-')), [], 'the slot is free again');
});

test('a run ended at its time limit ends its whole process group, a child that outlives its parent included', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  const probe = `session-control-orphan-probe-${process.pid}-${Date.now()}`;
  // The job starts a child of its own and then waits. Killing only the job would leave the child running.
  const job = `require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)//${probe}'], { stdio: 'ignore' }); setInterval(() => {}, 1000);`;
  t.after(() => spawnSync('pkill', ['-f', probe]));
  const { code, err } = sh(['run', 'test', '3', '--', process.execPath, '-e', job], lock);
  if (code === 75) return t.skip(`machine load did not allow a start: ${err.split('\n')[0]}`);
  assert.equal(code, 124);
  assert.match(err, /TIME LIMIT/);
  assert.notEqual(spawnSync('pgrep', ['-f', probe]).status, 0, 'no process from the run is left');
  assert.deepEqual(readdirSync(lock).filter((name) => name.startsWith('slot-')), [], 'the slot is free again');
});

test('a time limit of 0 and an unknown kind are refused as wrong use, so no job runs without a limit', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  const marker = path.join(path.dirname(lock), 'ran');
  for (const args of [['run', 'test', '0', '--', 'touch', marker], ['run', 'Build', '30', '--', 'touch', marker], ['run', 'builds', '30', '--', 'touch', marker]]) {
    const { code, err } = sh(args, lock);
    assert.equal(code, 2, args.join(' '));
    assert.match(err, /usage:/);
  }
  assert.equal(existsSync(marker), false, 'no job ran');
});

test('a build needs two slots: it is not started while one slot is held', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  holdSlot(lock, 1, Math.floor(Date.now() / 1000) + 600);
  const marker = path.join(path.dirname(lock), 'ran');
  const { code, err } = sh(['run', 'build', '30', '--', 'touch', marker], lock);
  assert.equal(code, 75);
  assert.match(err, /NOT STARTED/);
  assert.equal(existsSync(marker), false, 'the job did not run');
});

test('without a timeout command the wrapper refuses to start a job (exit 73)', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  const noTools = realpathSync(mkdtempSync(path.join(tmpdir(), 'session-control-path-')));
  t.after(() => rmSync(noTools, { recursive: true, force: true }));
  const result = spawnSync('/bin/bash', [SCRIPT, 'run', 'test', '30', '--', 'true'], { encoding: 'utf8', env: { PATH: noTools, SESSION_CONTROL_DIR: lock } });
  assert.equal(result.status, 73);
  assert.match(result.stderr, /no timeout or gtimeout command/);
  assert.equal(existsSync(lock), false, 'no lock folder was made');
});

test('a job that ignores the first stop signal is ended after the time limit, with the time limit message', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  t.after(() => spawnSync('pkill', ['-f', 'sleep 41']));
  const { code, err } = sh(['run', 'test', '1', '--', 'sh', '-c', 'trap "" TERM; exec sleep 41'], lock);
  if (code === 75) return t.skip(`machine load did not allow a start: ${err.split('\n')[0]}`);
  assert.equal(code, 137);
  assert.match(err, /TIME LIMIT/);
});

test('wrong use exits 2 and names the usage', { skip: !onMac }, (t) => {
  const lock = lockFolder(t);
  for (const args of [[], ['nonsense'], ['run'], ['run', 'test', '30', 'true'], ['run', 'test', 'abc', '--', 'true']]) {
    const { code, err } = sh(args, lock);
    assert.equal(code, 2, args.join(' '));
    assert.match(err, /usage:/);
  }
  assert.equal(existsSync(lock), false, 'wrong use creates no lock folder');
});

test('the simulator row lets one yes at amber hold for the rest of the session', () => {
  const row = text.split('\n').find((line) => line.trim().startsWith('| Simulator, emulator, virtual machine |'));
  assert.ok(row, 'the simulator row is missing');
  assert.ok(row.includes('their yes holds for the rest of that session until the class turns red or the machine restarts'), `the amber cell does not keep the yes for the session: ${row}`);
  const manifest = JSON.parse(readFileSync(path.join(sourceRoot, 'template-manifest.json'), 'utf8'));
  const digest = createHash('sha256').update(readFileSync(path.join(SKILL_DIR, 'SKILL.md'))).digest('hex');
  const entries = manifest.entries.filter((entry) => entry.source === 'template/shared-skills/session-control/SKILL.md');
  assert.ok(entries.length > 0, 'the manifest has no entry for the session-control SKILL.md');
  for (const entry of entries) assert.equal(entry.sha256, digest, `manifest hash for ${entry.destination}`);
});
