// Tests for template/shared-skills/design-inspiration as the starter ships it: the basic edition. The skill's own
// behaviour tests travel inside the folder (test/inspire.test.mjs) and run with the suite; this file checks the shape,
// that only basic-edition files ship, and the registration.
//   node --test test/design-inspiration-skill.test.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'design-inspiration';
const SKILL_DIR = path.join(sourceRoot, 'template', 'shared-skills', NAME);

function filesUnder(directory, prefix = '') {
  return readdirSync(directory).sort().flatMap((entry) => {
    const stat = lstatSync(path.join(directory, entry));
    assert.equal(stat.isSymbolicLink(), false, `${prefix}${entry} is a regular file or folder`);
    return stat.isDirectory() ? filesUnder(path.join(directory, entry), `${prefix}${entry}/`) : [`${prefix}${entry}`];
  });
}
const files = filesUnder(SKILL_DIR);
const text = readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
const front = text.match(/^---\n([\s\S]*?)\n---/)[1];
const editions = readFileSync(path.join(SKILL_DIR, 'references', 'editions.md'), 'utf8');

test('the front matter names the folder, carries scope oss and a description of at most 1,024 characters', () => {
  assert.equal(front.match(/^name:\s*(.+)$/m)[1].trim(), NAME);
  assert.match(front, /^metadata:\n {2}scope: oss$/m);
  const description = front.match(/^description:\s*(.+)$/m)[1];
  assert.ok(description.length > 0 && description.length <= 1024, `${description.length} characters`);
  assert.match(description, /Use when/, 'the description says when to use the skill');
});

test('the folder is the basic edition: no file that editions.md lists as detailed only, and no hidden file', () => {
  const detailed = editions.split('## Detailed edition only')[1].split('\n## ')[0];
  const detailedFiles = [...detailed.matchAll(/`([a-z][A-Za-z0-9./-]*\.[a-z]+)`/g)].map((match) => match[1]);
  assert.ok(detailedFiles.length >= 10, `${detailedFiles.length} detailed-only files are named`);
  for (const file of detailedFiles) assert.equal(files.includes(file), false, `${file} is detailed only and must not ship here`);
  for (const file of files) assert.equal(file.split('/').some((part) => part.startsWith('.')), false, `${file} is hidden`);
  for (const file of ['SKILL.md', 'inspire.mjs', 'references/interview.md', 'references/fix-catalogue.md', 'test/inspire.test.mjs']) {
    assert.ok(files.includes(file), `${file} ships`);
  }
});

test('no shipped file holds an em dash in prose files or a personal path anywhere', () => {
  for (const file of files) {
    const body = readFileSync(path.join(SKILL_DIR, file), 'utf8');
    assert.doesNotMatch(body, /\/Users\/[a-z]|\/home\/[a-z]/, `${file}: no personal path`);
    if (file.endsWith('.md')) assert.equal(body.includes('—'), false, `${file}: no em dash`);
  }
});

test('the pack check passes on the folder as shipped', () => {
  const result = spawnSync(process.execPath, [path.join(SKILL_DIR, 'inspire.mjs'), 'pack-check', SKILL_DIR], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /0 must not ship/);
});

test('the skill is registered: both manifest entries per file carry the file SHA-256, and the allowlist lists each file', () => {
  const manifest = JSON.parse(readFileSync(path.join(sourceRoot, 'template-manifest.json'), 'utf8'));
  const allowlist = new Set(readFileSync(path.join(sourceRoot, 'FILE-ALLOWLIST.txt'), 'utf8').split('\n'));
  for (const file of files) {
    const source = `template/shared-skills/${NAME}/${file}`;
    const sha256 = createHash('sha256').update(readFileSync(path.join(SKILL_DIR, file))).digest('hex');
    const entries = manifest.entries.filter((entry) => entry.source === source);
    assert.deepEqual(entries.map((entry) => entry.destination).sort(), [`.agents/skills/${NAME}/${file}`, `.claude/skills/${NAME}/${file}`], source);
    for (const entry of entries) assert.equal(entry.sha256, sha256, source);
    assert.ok(allowlist.has(source), `the allowlist lists ${source}`);
  }
  assert.ok(allowlist.has('test/design-inspiration-skill.test.mjs'), 'the allowlist lists this test');
});
