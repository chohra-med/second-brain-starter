// Makes the symbolic links the scanner must skip, at run time, in a temporary copy of the fixtures.
// Nothing here writes into the skill folder. When the platform refuses to create a link, linkedFixtures()
// returns { ok: false, reason } and the caller skips its test with that reason.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINKS } from './view-usage-make-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

let cached = null;

export function linkedFixtures() {
  if (cached) return cached;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'view-usage-fixture-links-'));
  process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  try {
    for (const name of ['fixtures/view-usage', 'fixtures/view-usage-e2e']) {
      fs.cpSync(path.join(HERE, name), path.join(root, name), { recursive: true });
    }
    for (const link of LINKS) {
      const at = path.join(root, link.root, link.at);
      fs.symlinkSync(link.to, at);
    }
    cached = {
      ok: true,
      projects: path.join(root, 'fixtures', 'view-usage', 'projects'),
      e2eTop: path.join(root, 'fixtures', 'view-usage-e2e', 'top', 'projects'),
    };
  } catch (err) {
    cached = { ok: false, reason: `this platform refused to create the test links (${err.code ?? err.message}); the link cases are skipped` };
  }
  return cached;
}
