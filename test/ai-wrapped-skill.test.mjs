import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { sourceRoot } from './helpers/consumer-cli.mjs';

// ai-wrapped is offered, not installed: it reads AI tool logs in the home folder. These tests run it on its invented
// sample data only, so no real log is read; the child gets an empty home folder all the same.
const folder = 'template/optional-skills/ai-wrapped';
const skill = path.join(sourceRoot, folder);
const read = (name) => readFile(path.join(sourceRoot, name), 'utf8');
const run = promisify(execFile);

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const found = await Promise.all(entries.map((entry) => entry.isDirectory() ? listFiles(path.join(directory, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]));
  return found.flat().sort();
}

async function withEmptyHome(work) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'ai-wrapped-'));
  try {
    return await work(home, (args) => run(process.execPath, [path.join(skill, 'scripts', 'cli.mjs'), ...args], { env: { ...process.env, HOME: home, USERPROFILE: home }, maxBuffer: 32 * 1024 * 1024 }));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

test('ai-wrapped is optional: no manifest entry installs it and the allowlist names exactly its files', async () => {
  const manifest = JSON.parse(await read('template-manifest.json'));
  assert.deepEqual(manifest.entries.filter((entry) => `${entry.source} ${entry.destination}`.includes('ai-wrapped')), []);
  const allow = (await read('FILE-ALLOWLIST.txt')).split(/\r?\n/).filter((line) => line.startsWith(`${folder}/`)).sort();
  assert.deepEqual(allow, (await listFiles(skill)).map((file) => `${folder}/${file}`).sort());
  assert.match(await read(`${folder}/SKILL.md`), /^---\r?\nname: ai-wrapped\r?\ndescription: \S/);
});

test('the sample stats are invented, counted for all three tools, and priced as an estimate', async () => {
  await withEmptyHome(async (home, cli) => {
    const stats = JSON.parse((await cli(['stats', '--sample', '--tz', 'UTC'])).stdout);
    assert.equal(stats.sample, true);
    assert.deepEqual(stats.sources.map((source) => source.id).sort(), ['antigravity', 'claude', 'codex']);
    assert.ok(stats.sessionCount.total > 0 && stats.tokens.total > 0 && stats.cost.total > 0);
    assert.ok(!JSON.stringify(stats).includes(home), 'the stats carry a home folder path');
  });
});

test('the sample page builds without Python into a folder you name, tagged as sample data', async () => {
  await withEmptyHome(async (home, cli) => {
    const out = path.join(home, 'page');
    await cli(['page', '--sample', '--no-png', '--out', out, '--tz', 'UTC']);
    const page = await readFile(path.join(out, 'ai-wrapped.html'), 'utf8');
    assert.match(page, /sample data/i);
    assert.match(page, /not a bill/);
  });
});

test('an empty home folder gives an empty result, never invented numbers', async () => {
  await withEmptyHome(async (home, cli) => {
    const stats = JSON.parse((await cli(['stats', '--tz', 'UTC'])).stdout);
    assert.equal(stats.empty, true);
    assert.equal(stats.sample, false);
  });
});

test('the docs say ai-wrapped is optional and what it reads', async () => {
  const privacy = await read('PRIVACY.md');
  for (const required of [`${folder}/`, '~/.claude/history.jsonl', '~/.claude.json', '~/.codex/sessions', 'Google Fonts', '`--sample` uses invented data']) {
    assert.ok(privacy.includes(required), `PRIVACY.md is missing: ${required}`);
  }
  const readme = await read('README.md');
  assert.ok(readme.includes('**Optional: `ai-wrapped`.**') && readme.includes('estimates at list prices, not a bill'));
  assert.doesNotMatch(readme, /^\| `ai-wrapped` \|/m, 'README.md lists ai-wrapped with the installed skills');
  assert.ok((await read('ATTRIBUTION.md')).includes('CC0-1.0'));
});
