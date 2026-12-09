// Tests for template/shared-skills/optmise-workflow: the SKILL.md shape (front matter, scope, description, the required
// sections, a Check line per step, no em dash, no personal path) and the rules that keep the review honest.
// The skill runs nothing, so there is no script to run here.
//   node --test test/optmise-workflow-skill.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = readFileSync(path.join(sourceRoot, 'template', 'shared-skills', 'optmise-workflow', 'SKILL.md'), 'utf8');
const front = text.match(/^---\n([\s\S]*?)\n---/)[1];

test('the front matter names the folder, carries scope oss and a description that says when to use it', () => {
  assert.equal(front.match(/^name:\s*(.+)$/m)[1].trim(), 'optmise-workflow');
  assert.match(front, /^metadata:\n {2}scope: oss$/m);
  const description = front.match(/^description:\s*(.+)$/m)[1];
  assert.match(description, /Use when /);
  assert.ok(description.length <= 1024, `${description.length} characters`);
});

test('the body has the sections "Do not use this when", "Steps", "Example" and "Checklist", and stays short', () => {
  for (const heading of ['Do not use this when', 'Steps', 'Example', 'Checklist']) {
    assert.match(text, new RegExp(`^## ${heading}$`, 'm'), `missing the section ${heading}`);
  }
  assert.ok(text.split('\n').length < 80, `${text.split('\n').length} lines`);
});

test('every numbered step ends with a Check line', () => {
  const steps = text.split(/^## Steps$/m)[1].split(/^## /m)[0].split(/^\d+\. /m).slice(1);
  assert.equal(steps.length, 4);
  for (const step of steps) assert.match(step, /^ {3}Check: /m, step.slice(0, 60));
});

test('the review rules are stated: sources or estimates, overlap counted once, needed waits, no change without a yes, one saved section', () => {
  const phrases = [
    'marked as an estimate',
    'Count overlapping time once',
    'every minute of it was needed',
    "ask before you edit their workflow, rules or settings",
    'update that section instead of starting a new one',
    'Read the saved section back',
  ];
  for (const phrase of phrases) assert.ok(text.includes(phrase), `missing the phrase: ${phrase}`);
});

test('the file has no em dash and no personal path', () => {
  assert.equal(text.includes('—'), false, 'no em dashes');
  assert.doesNotMatch(text, /\/Users\/|\/home\//, 'no personal paths');
});
