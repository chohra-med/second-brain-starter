// Privacy: the fixtures carry the marker in every text field, and no output may ever contain it.
// Also: no source file imports the network or runs child processes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', 'template', 'shared-skills', 'view-usage');
const CLI = path.join(SKILL, 'view-usage.mjs');
const PROJECTS = path.join(HERE, 'fixtures', 'view-usage', 'projects');
const MARKER = 'ZZSECRETZZ';

function jsonlFiles(dir) {
  return fs.readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.jsonl'))
    .map((f) => path.join(dir, f))
    .filter((f) => !fs.lstatSync(f).isSymbolicLink());
}

// Lines that hold text written by the user, the model, a hook, a title or a scheduler.
const TEXT_BEARING = (obj) => ['user', 'assistant', 'attachment', 'custom-title'].includes(obj.type)
  || obj.subtype === 'scheduled_task_fire';

test('every prompt, answer, tool result and attachment line in the fixtures carries the marker', () => {
  let checked = 0;
  for (const file of jsonlFiles(PROJECTS)) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() !== '')) {
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue; // the deliberately truncated last line of one fixture
      }
      if (!TEXT_BEARING(obj)) continue;
      assert.ok(line.includes(MARKER), `no marker in: ${line.slice(0, 80)}`);
      checked++;
    }
  }
  assert.ok(checked > 30, `checked ${checked} lines`);
});

function cli(args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

test('no stdout, stderr or written file of the CLI contains the marker', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-privacy-'));
  try {
    const runs = [
      cli(['--projects-dir', PROJECTS]),
      cli(['--projects-dir', PROJECTS, '--json']),
      cli(['--projects-dir', PROJECTS, '--labels', 'keys', '--json']),
      cli(['--projects-dir', PROJECTS, '--out', out]),
      cli(['--projects-dir', PROJECTS, '--since', '2026-11-26', '--since-by', 'start', '--top', '0']),
    ];
    for (const r of runs) {
      assert.ok(!r.stdout.includes(MARKER), 'stdout');
      assert.ok(!r.stderr.includes(MARKER), 'stderr');
    }
    for (const f of ['usage.json', 'review.md', 'summary.txt']) {
      assert.ok(!fs.readFileSync(path.join(out, f), 'utf8').includes(MARKER), f);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('the session title shows only the ticket key, never the rest of the title', () => {
  const r = cli(['--projects-dir', PROJECTS, '--labels', 'keys', '--json']);
  const u = JSON.parse(r.stdout);
  const labels = u.sessions.map((s) => s.label).filter((l) => l !== null);
  assert.deepEqual(labels, ['ABC-123']);
});

test('no source file imports the network or runs child processes', () => {
  const sources = [path.join(SKILL, 'view-usage.mjs'), ...fs.readdirSync(path.join(SKILL, 'lib')).map((f) => path.join(SKILL, 'lib', f))];
  const banned = /(from|import)\s*\(?\s*['"](node:)?(http|https|net|tls|dgram|dns|child_process|worker_threads|cluster)['"]|\bfetch\s*\(|\bXMLHttpRequest\b|\bspawn\s*\(|\bexec(File|Sync)?\s*\(/;
  for (const file of sources) {
    assert.ok(file.endsWith('.mjs'));
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), banned, path.basename(file));
  }
});

