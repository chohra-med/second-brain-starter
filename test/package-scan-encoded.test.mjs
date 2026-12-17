import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { scanDiffEntries, sensitiveContentRules } from '../lib/package-scan.mjs';

// Markers are put together from parts, so this file does not trip the scanner it tests.
const join = (...parts) => parts.join('');
const assignment = (key) => `${key}=fixture-only-123`;
const markers = new Map([
  ['AUTHORIZATION_MATERIAL', [join('aUtHoRiZaTiOn', ': ', 'bEaReR ', 'fixture')]],
  ['JWT_MATERIAL', [join('eyJ', 'a'.repeat(10), '.', 'b'.repeat(10), '.', 'c'.repeat(10))]],
  ['PRIVATE_KEY_MATERIAL', [join('-----', 'BEGIN ', 'FAKE ', 'PRIVATE ', 'KEY', '-----')]],
  ['CREDENTIAL_MATERIAL', [join('aPi', '_kEy'), join('sEc', 'ReT'), join('aCcEsS', '_ToKeN'), join('pAsS', 'wOrD')].map(assignment)],
  ['PERSONAL_ABSOLUTE_PATH', [
    ['', 'Users', 'fixture', 'sample'].join('/'),
    ['', 'home', 'fixture', 'sample'].join('/'),
    ['C:', 'Users', 'fixture', 'sample'].join('\\'),
  ]],
  ['PREMIUM_MARKER', [join('aGeNtIc', ' Os'), join('pReMiUm', ' OnLy'), join('pAiD', ' pRiVaTe')]],
]);

test('a wrapped Base64 marker is found at every byte offset and line width', () => {
  let checked = 0;
  for (const [family, values] of markers) {
    for (const value of values) for (const leading of ['', ' ', '  ']) {
      for (const encoding of ['base64', 'base64url']) for (const width of [1, 3, 7, 16]) {
        const encoded = Buffer.from(`${leading}${value} text`).toString(encoding);
        const parts = encoded.match(new RegExp(`.{1,${width}}`, 'g'));
        const rules = sensitiveContentRules(Buffer.from(`notes(${parts.join(' \r\n\t')}) notes`));
        assert.ok(rules.includes(family), `${family}, ${encoding}, width ${width}`);
        checked += 1;
      }
    }
  }
  assert.equal(checked, 312);
});

test('a broken UTF-16 file gives its own finding and the scan goes on', () => {
  const marker = markers.get('PREMIUM_MARKER')[0];
  const entries = [{ path: 'clean.txt', after: 'fixture package member' }];
  for (const bigEndian of [true, false]) for (const hasBom of [true, false]) {
    const body = Buffer.from(marker, 'utf16le');
    if (bigEndian) body.swap16();
    const prefix = hasBom ? Buffer.from(bigEndian ? [0xfe, 0xff] : [0xff, 0xfe]) : Buffer.alloc(0);
    const whole = Buffer.concat([prefix, body]);
    entries.push({ path: `${bigEndian}-${hasBom}-whole.txt`, after: whole });
    entries.push({ path: `${bigEndian}-${hasBom}-odd.txt`, after: Buffer.concat([whole, Buffer.from([0x41])]) });
  }
  const { findings } = scanDiffEntries(entries);
  for (const { path } of entries.slice(1)) {
    const rules = findings.filter((finding) => finding.path === path).map(({ rule }) => rule);
    assert.ok(rules.includes('ENCODED_PREMIUM_MARKER'), path);
    assert.equal(rules.includes('MALFORMED_UTF16'), path.endsWith('-odd.txt'), path);
  }
  assert.equal(findings.some(({ path }) => path === 'clean.txt'), false);
});

test('the largest shipped page is scanned to the end', async () => {
  // The old scanner kept every candidate in one Map and stopped here with "Map maximum size exceeded".
  const page = new URL('../template/03-Resources/Learning/Workflows-Learning-openOS.html', import.meta.url);
  assert.deepEqual(sensitiveContentRules(await readFile(page)), []);
});
