import assert from 'node:assert/strict';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { cleanup, consumerRoot, planDigest, runCli, sourceRoot } from './helpers/consumer-cli.mjs';

// credential-actions is offered, not installed: its own first step calls it a security-review prototype whose signed
// helper must not be installed or activated yet, and it carries Swift sources and a signing script.
const optional = 'template/optional-skills/credential-actions';
const read = (name) => readFile(path.join(sourceRoot, name), 'utf8');

test('credential-actions ships under template/optional-skills/ and no manifest entry installs it', async () => {
  const manifest = JSON.parse(await read('template-manifest.json'));
  assert.deepEqual(manifest.entries.filter((entry) => `${entry.source} ${entry.destination}`.includes('credential-actions')), []);
  await assert.rejects(lstat(path.join(sourceRoot, 'template', 'shared-skills', 'credential-actions')), { code: 'ENOENT' });
  const skill = await read(`${optional}/SKILL.md`);
  assert.match(skill, /security-review prototype/i);
  assert.match(skill, /staging variable/i); assert.match(skill, /PayPal sandbox/i);
  assert.match(skill, /does not establish a successful login/i);
  assert.match(skill, /Do not use for production/i);
  const allow = (await read('FILE-ALLOWLIST.txt')).split('\n').filter((line) => line.includes('/credential-actions/'));
  assert.ok(allow.length >= 4, 'the allowlist lists the optional skill files');
  for (const line of allow) assert.ok(line.startsWith(`${optional}/`), `allowlist line outside the optional folder: ${line}`);
});

test('a fresh init leaves credential-actions out, and the README says it is optional and how to add it', async (t) => {
  const target = await consumerRoot(); cleanup(t, target);
  const plan = await runCli(['init', '--target', target]);
  const digest = planDigest(plan.stdout); assert.ok(digest, plan.stdout);
  const applied = await runCli(['init', '--target', target, '--apply', digest]);
  assert.equal(applied.code, undefined, applied.stderr || applied.stdout);
  for (const client of ['.agents', '.claude']) {
    await assert.rejects(lstat(path.join(target, client, 'skills', 'credential-actions')), { code: 'ENOENT' }, `${client} got the optional skill`);
  }
  const readme = await read('README.md');
  assert.doesNotMatch(readme, /^\| `credential-actions` \|/m, 'README.md still lists credential-actions with the installed skills');
  assert.ok(readme.includes('**Optional: `credential-actions`.**'), 'README.md has no optional paragraph for credential-actions');
  assert.ok(readme.includes(`${optional}/SKILL.md`), 'README.md does not say where the optional skill is');
});
