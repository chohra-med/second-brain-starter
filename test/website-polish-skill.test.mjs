import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { sourceRoot } from './helpers/consumer-cli.mjs';

const folder = path.join(sourceRoot, 'template', 'shared-skills', 'website-polish');

// What the website-polish skill promises: it borrows from one outside repository without copying it,
// vets outside skills before they run, measures with the same instrument twice, and ships nothing
// before the site's owner says yes.
function problems(text) {
  const found = [];
  if (!/^name: website-polish$/m.test(text)) found.push('front matter name is not website-polish');
  if (!/^description: \S/m.test(text)) found.push('no description');
  if (!text.includes('https://github.com/emilkowalski/skills')) found.push('does not point to the upstream repository');
  if (!/MIT licence/.test(text)) found.push('does not name the upstream licence');
  if (!/copies none of their files/.test(text)) found.push('does not say it copies no upstream file');
  if (!/never pushes, merges or deploys until the site's owner/.test(text)) found.push('does not hold the push for the owner');
  if (!/refuse to save when `scrollY` is not 0/.test(text)) found.push('has no top-of-page screenshot guard');
  if (!/Step 4 must use the same scripts/.test(text)) found.push('does not require the same scripts before and after');
  for (const step of ['Step 0', 'Step 1', 'Step 2', 'Step 3', 'Step 4', 'Step 5', 'Step 6', 'Step 7']) {
    if (!text.includes(`## ${step}:`)) found.push(`has no ${step}`);
  }
  if (text.includes('—')) found.push('contains an em dash');
  if (text.includes(['/Users', '/'].join(''))) found.push('contains a personal path');
  return found;
}

test('the website-polish skill keeps its promises and holds only its own SKILL.md', async () => {
  assert.deepEqual(await readdir(folder), ['SKILL.md'], 'the skill folder holds no copied upstream file');
  assert.deepEqual(problems(await readFile(path.join(folder, 'SKILL.md'), 'utf8')), []);
});

test('RED control: a skill that drops the owner gate or the scroll guard is caught', async () => {
  const text = await readFile(path.join(folder, 'SKILL.md'), 'utf8');
  const noGate = text.replace(/never pushes, merges or deploys until the site's owner/, 'pushes when ready');
  assert.deepEqual(problems(noGate), ['does not hold the push for the owner']);
  const noGuard = text.replace(/refuse to save when `scrollY` is not 0/, 'save the picture');
  assert.deepEqual(problems(noGuard), ['has no top-of-page screenshot guard']);
});
