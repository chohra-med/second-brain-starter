import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { sourceRoot } from './helpers/consumer-cli.mjs';

// product-3d-object is offered, not installed: its scripts need Python Playwright, Chrome and ffmpeg. These tests read its
// files and run only the script that copies the template, so they need no browser. The skill's own scripts/selftest.py
// covers the rest: it plants known mistakes and wants the check to find them.
const folder = 'template/optional-skills/product-3d-object';
const skill = path.join(sourceRoot, folder);
const read = (name) => readFile(path.join(sourceRoot, name), 'utf8');
const run = promisify(execFile);

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const found = await Promise.all(entries.map((entry) => entry.isDirectory() ? listFiles(path.join(directory, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]));
  return found.flat().sort();
}

test('product-3d-object is optional: no manifest entry installs it and the allowlist names exactly its files', async () => {
  const manifest = JSON.parse(await read('template-manifest.json'));
  assert.deepEqual(manifest.entries.filter((entry) => `${entry.source} ${entry.destination}`.includes('product-3d-object')), []);
  const allow = (await read('FILE-ALLOWLIST.txt')).split(/\r?\n/).filter((line) => line.startsWith(`${folder}/`)).sort();
  assert.deepEqual(allow, (await listFiles(skill)).map((file) => `${folder}/${file}`).sort());
  assert.match(await read(`${folder}/SKILL.md`), /^---\r?\nname: product-3d-object\r?\ndescription: "\S/);
});

test('its own files load nothing from another server', async () => {
  const own = (await listFiles(skill)).filter((file) => /\.(js|css|html)$/.test(file) && !/three\.module\.min\.js$/.test(file));
  assert.ok(own.length > 10);
  for (const file of own) {
    const text = await read(`${folder}/${file}`);
    assert.doesNotMatch(text, /(?:src|import|from|url\(|fetch\()\s*=?\s*["'(]?\s*(?:https?:)?\/\/(?!127\.0\.0\.1)/, `${file} loads something from outside`);
  }
});

test('every file its texts name exists, and every import of the template and the examples resolves', async () => {
  const files = new Set(await listFiles(skill));
  for (const page of ['SKILL.md', 'README.md', ...[...files].filter((file) => file.startsWith('references/'))]) {
    const base = path.posix.dirname(page);
    for (const [, link] of (await read(`${folder}/${page}`)).matchAll(/\]\((?!https?:|#)([^)\s]+)\)/g)) assert.ok(files.has(path.posix.normalize(path.posix.join(base, link))), `${page} links to ${link}, which is not there`);
  }
  // an example is copied over js/object.js, so its neighbours are the scripts of the template, plus gyri.js for the brain
  const scripts = new Set([...files].filter((file) => file.startsWith('assets/template/js/')).map((file) => path.posix.basename(file)).concat('gyri.js'));
  for (const file of [...files].filter((name) => /^assets\/.*\.js$/.test(name) && !/three\.module\.min\.js$/.test(name))) {
    for (const [, name] of (await read(`${folder}/${file}`)).matchAll(/from\s*["']\.\/([^"']+)["']/g)) assert.ok(scripts.has(name), `${file} imports ${name}, which is not there`);
  }
});

test('new.py starts a folder from the starter and from each example, and never writes into a full one', async (context) => {
  let python;
  for (const name of ['python3', 'python']) {
    try { await run(name, ['-c', 'import sys; sys.exit(sys.version_info < (3, 8))']); python = name; break; } catch { /* not this one */ }
  }
  if (!python) return context.skip('no Python 3.8 or newer here');
  const home = await mkdtemp(path.join(os.tmpdir(), 'object-'));
  try {
    for (const base of ['box', 'button', 'house', 'brain']) {
      const out = path.join(home, base);
      const start = () => run(python, [path.join(skill, 'scripts', 'new.py'), out, '--from', base, '--name', 'Tidy & Co', '--link', 'https://example.com/tidy'], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
      await start();
      const page = await readFile(path.join(out, 'index.html'), 'utf8');
      assert.match(page, /<span data-name>Tidy &amp; Co<\/span>/, `${base}: the name is not on the page`);
      assert.ok(page.includes('href="https://example.com/tidy"'), `${base}: the link is not on the page`);
      assert.match(page, /<h1>[^]*?<i>[^<]+<\/i><\/h1>/, `${base}: no headline`);
      const script = await readFile(path.join(out, 'js', 'object.js'), 'utf8');
      assert.match(script, /createStage|easy\.js/, `${base}: js/object.js is not an object`);
      await assert.rejects(start(), `${base}: it wrote into a folder that was not empty`);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('the docs say product-3d-object is optional and what it touches', async () => {
  const privacy = await read('PRIVACY.md');
  for (const required of [`${folder}/`, '~/.cache/product-3d-object/', '127.0.0.1']) assert.ok(privacy.includes(required), `PRIVACY.md is missing: ${required}`);
  const readme = await read('README.md');
  assert.ok(readme.includes('**Optional: `product-3d-object`.**') && readme.includes('](#get-the-3d-object-skill)'));
  assert.doesNotMatch(readme, /^\| `product-3d-object` \|/m, 'README.md lists product-3d-object with the installed skills');
  const attribution = await read('ATTRIBUTION.md');
  for (const required of ['three.js', 'Hanken Grotesk', 'Instrument Serif', 'SIL Open Font License 1.1']) assert.ok(attribution.includes(required), `ATTRIBUTION.md is missing: ${required}`);
});
