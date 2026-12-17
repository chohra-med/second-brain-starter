import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const folder = 'template/optional-skills/website-seo-aeo-check';
const read = (name) => readFileSync(path.join(root, name), 'utf8');
const PYTHON = spawnSync('python3', ['--version']).status === 0;

test('website-seo-aeo-check ships as an optional skill: no manifest entry installs it, and the README says how to add it', () => {
  const manifest = JSON.parse(read('template-manifest.json'));
  assert.deepEqual(manifest.entries.filter((entry) => `${entry.source} ${entry.destination}`.includes('website-seo-aeo-check')), []);
  const readme = read('README.md');
  assert.ok(readme.includes('**Optional: `website-seo-aeo-check`.**'));
  assert.ok(readme.includes(`${folder}/SKILL.md`));
  for (const name of ['ai-seo', 'seo-audit', 'schema', 'site-architecture']) assert.ok(readme.includes(`\`${name}\``), name);
  assert.ok(readme.includes('913b9028f33948979784d5fe012f604d42eb9b7c'), 'the outside skills are pinned to one commit');
  assert.match(read(`${folder}/licences/marketingskills-MIT.txt`), /MIT License/);
  assert.match(read(`${folder}/licences/amazing-seo-skill-Apache-2.0.txt`), /Apache License/);
});

test('every file the skill names exists in its folder', () => {
  const skill = read(`${folder}/SKILL.md`);
  const named = new Set(skill.match(/(?:references|scripts)\/[a-z_-]+\.(?:md|py)/g));
  assert.ok(named.size >= 5);
  for (const name of named) assert.doesNotThrow(() => read(`${folder}/${name}`), name);
});

test('the page reader finds a repeated title, a missing description and a dead link in saved pages', { skip: !PYTHON }, (t) => {
  const work = mkdtempSync(path.join(tmpdir(), 'site-pages-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const site = path.join(work, 'site');
  mkdirSync(site);
  writeFileSync(path.join(site, 'index.html'), '<!doctype html><html lang="en"><title>Bikes</title><meta name="description" content="City bikes for rent"><h1>Bikes</h1><p>A bike costs 10 euros.</p><a href="/gone.html">More</a>');
  writeFileSync(path.join(site, 'prices.html'), '<!doctype html><html lang="en"><title>Bikes</title><h1>Prices</h1><p>A bike costs 12 euros.</p>');
  const out = path.join(work, 'out');
  execFileSync('python3', ['-I', path.join(root, folder, 'scripts/site_pages.py'), 'read', site, '--out', out], { encoding: 'utf8' });
  assert.equal(readFileSync(path.join(out, 'pages.csv'), 'utf8').trim().split('\n').length, 3, 'a header and one row per page');
  const problems = readFileSync(path.join(out, 'problems.csv'), 'utf8');
  assert.match(problems, /title/i);
  assert.match(problems, /description/i);
  assert.match(problems, /gone\.html/);
});
