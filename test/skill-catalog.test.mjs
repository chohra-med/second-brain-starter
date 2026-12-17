import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { catalog, previewSkillProfile } from '../tools/skill-catalog.mjs';

const manifest = {entries: [
  '.agents/skills/search-example/SKILL.md',
  '.claude/skills/search-example/SKILL.md',
  '.agents/skills/factory/SKILL.md',
  '.claude/skills/factory/SKILL.md',
  '.agents/skills/reviewer-slides/SKILL.md',
  '.claude/skills/readme-generator/SKILL.md',
].map(destination => ({destination}))};

test('a preview retains unknown skills and every task-required binding for each client', () => {
  for (const client of ['agents', 'claude']) {
    const profile = previewSkillProfile(manifest, client, {required: ['factory']});
    assert.deepEqual(profile.selected.map(row => row.id), ['factory', 'search-example']);
    assert.equal(profile.missing.length, 0);
    assert.equal(profile.status, 'preview_only');
  }
  assert.equal(previewSkillProfile(manifest, 'claude', {required: ['reviewer-slides']}).status,
    'missing_required_skill');
});

test('opt-in and removal change the preview and leave the manifest catalog intact', () => {
  const full = catalog(manifest);
  const opted = previewSkillProfile(manifest, 'agents', {groups: ['presentation']});
  assert.deepEqual(opted.selected.map(row => row.id), ['reviewer-slides', 'search-example']);
  assert.deepEqual(previewSkillProfile(manifest, 'agents').selected.map(row => row.id), ['search-example']);
  assert.deepEqual(catalog(manifest), full);
  assert.throws(() => previewSkillProfile(manifest, 'agents', {groups: ['unknown']}), /Unknown/);
});

test('every shared skill of this starter is in the list, and an unknown one stays core', async () => {
  const shipped = JSON.parse(await readFile(new URL('../template-manifest.json', import.meta.url), 'utf8'));
  const folders = (await readdir(new URL('../template/shared-skills/', import.meta.url), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map(({ name }) => name).sort();
  const rows = catalog(shipped);
  assert.deepEqual(folders.filter((name) => !rows.some((row) => row.id === name)), []);
  assert.ok(rows.filter(({ group }) => group === 'core').length > rows.length / 2);
});
