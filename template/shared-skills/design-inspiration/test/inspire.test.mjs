// Tests for inspire.mjs and for the shape of the skill folder. Run: node --test test/inspire.test.mjs
// The script is called in-process through main(); no child process is started here.
import assert from 'node:assert/strict';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { LIMITS, SCAN_LIMITS_TEXT, scriptBuildsAddress, unescapeCss, PACK_LIMITS, documentedFiles, packCheck, counters, scanHtml, createNoClobber, BUILTIN_NAMES, ENUMS, addressKind, decodeEntities, parseHtml, findPairProblems, main, pairsFor, ratio, deriveTokens, validateBrief, STATUS_NAMES } from '../inspire.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXAMPLE = join(ROOT, 'examples', 'design-brief.example.json');
const TOKENS_EXAMPLE = join(ROOT, 'examples', 'tokens.example.json');
const exampleBrief = () => JSON.parse(readFileSync(EXAMPLE, 'utf8'));

const scratch = mkdtempSync(join(tmpdir(), 'inspire-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
let counter = 0;
const freshDir = () => { const d = join(scratch, `case-${counter += 1}`); mkdirSync(d); return d; };

function run(args) {
  let out = '';
  let err = '';
  const code = main(args, { out: (s) => { out += s; }, err: (s) => { err += s; } });
  return { code, out, err };
}
function writeBrief(dir, doc, name = 'design-brief.json') {
  const p = join(dir, name);
  writeFileSync(p, typeof doc === 'string' ? doc : JSON.stringify(doc, null, 2));
  return p;
}
function brandBrief(colours) {
  const b = exampleBrief();
  b.brand.colours = colours;
  return b;
}

// ------------------------------------------------------------------------------------------------ check-brief

describe('check-brief', () => {
  test('accepts the example brief with exit 0', () => {
    const r = run(['check-brief', EXAMPLE]);
    assert.equal(r.code, 0);
    assert.match(r.out, /^OK /);
  });

  const refusals = [
    ['missing primary colour', (b) => { delete b.brand.colours.primary; }, /brand\.colours\.primary: required/],
    ['short hex colour', (b) => { b.brand.colours.primary = '#FFF'; }, /brand\.colours\.primary: not a #RRGGBB/],
    ['colour name', (b) => { b.brand.colours.secondary = 'red'; }, /brand\.colours\.secondary: not a #RRGGBB/],
    ['rgb function', (b) => { b.brand.colours.neutral = 'rgb(1,2,3)'; }, /brand\.colours\.neutral: not a #RRGGBB/],
    ['unknown top field', (b) => { b.extra = 1; }, /extra: unknown field/],
    ['unknown url field', (b) => { b.inspirations[0].url = 'x'; }, /inspirations\[0\]\.url: unknown field/],
    ['schema 2', (b) => { b.schema = 2; }, /schema: must be the number 1/],
    ['bad purpose', (b) => { b.purpose = 'sell'; }, /purpose: must be one of/],
    ['bad density', (b) => { b.density = 'tiny'; }, /density: must be one of/],
    ['bad never value', (b) => { b.never = ['everything']; }, /never\[0\]: must be one of/],
    ['never missing', (b) => { delete b.never; }, /never: required/],
    ['three inspirations', (b) => { b.inspirations.push({ kind: 'other', profile: 'none', mood: 'x' }); }, /inspirations: at most 2 items/],
    ['no inspirations', (b) => { b.inspirations = []; }, /inspirations: at least 1 item/],
    ['same profile twice', (b) => { b.inspirations[1] = { ...b.inspirations[0] }; }, /same profile is listed twice/],
    ['board profile on another kind', (b) => { b.inspirations[0].kind = 'editorial'; }, /board profile fits kind board only/],
    ['web address in an answer', (b) => { b.answers.q1 = 'see example.com via www.example.com'; }, /answers\.q1: a web address is only allowed in sourceGuidelines/],
    ['web address in mood', (b) => { b.inspirations[0].mood = ['https', '://x.example/a'].join(''); }, /inspirations\[0\]\.mood: a web address/],
    ['insecure sourceGuidelines', (b) => { b.inspirations[0].sourceGuidelines = ['http', '://x.example/guide'].join(''); }, /sourceGuidelines: one secure web address/],
    ['sourceGuidelines with query', (b) => { b.inspirations[0].sourceGuidelines = ['https', '://x.example/guide?a=1'].join(''); }, /sourceGuidelines: one secure web address/],
    ['sourceGuidelines with login part', (b) => { b.inspirations[0].sourceGuidelines = ['https', '://u', '@', 'x.example/guide'].join(''); }, /sourceGuidelines: one secure web address/],
    ['custom without profileFile', (b) => { b.inspirations[0] = { kind: 'other', profile: 'custom', mood: 'x' }; }, /profileFile: required for a custom profile/],
    ['profileFile with parent segment', (b) => { b.inspirations[0] = { kind: 'other', profile: 'custom', mood: 'x', profileFile: '../x.md' }; }, /profileFile: required for a custom profile/],
    ['profileFile absolute', (b) => { b.inspirations[0] = { kind: 'other', profile: 'custom', mood: 'x', profileFile: '/x.md' }; }, /profileFile: required for a custom profile/],
    ['profileFile on a built-in profile', (b) => { b.inspirations[0].profileFile = 'x.md'; }, /profileFile: only allowed when profile is custom/],
    ['invisible character', (b) => { b.brand.name = `Quill${String.fromCharCode(0x200b)}brook`; }, /brand\.name: contains a control or invisible character/],
    ['font name with symbols', (b) => { b.brand.fontName = 'Quill;sans'; }, /brand\.fontName: letters, digits and spaces only/],
    ['too many own nevers', (b) => { b.neverOwn = ['a', 'b', 'c', 'd', 'e', 'f']; }, /neverOwn: at most 5 items/],
    ['unknown answer key', (b) => { b.answers.q8 = 'x'; }, /answers\.q8: unknown field/],
  ];
  for (const [name, mutate, expected] of refusals) {
    test(`refuses: ${name}`, () => {
      const b = exampleBrief();
      mutate(b);
      assert.ok(validateBrief(b).some((p) => expected.test(p)), `expected ${expected}, got ${JSON.stringify(validateBrief(b))}`);
      const p = writeBrief(freshDir(), b);
      const r = run(['check-brief', p]);
      assert.equal(r.code, 2);
      assert.match(r.err, expected);
      assert.equal(r.out, '');
    });
  }

  test('prints one line per problem', () => {
    const b = exampleBrief();
    b.purpose = 'x';
    b.density = 'y';
    const r = run(['check-brief', writeBrief(freshDir(), b)]);
    assert.equal(r.code, 2);
    assert.equal(r.err.trim().split('\n').length, 2);
  });

  test('refuses text that is not JSON, a missing file and a file over 64 KB', () => {
    const d = freshDir();
    assert.equal(run(['check-brief', writeBrief(d, '{nope')]).code, 2);
    assert.equal(run(['check-brief', join(d, 'missing.json')]).code, 2);
    const big = writeBrief(d, `{"pad":"${'x'.repeat(70000)}"}`, 'big.json');
    const r = run(['check-brief', big]);
    assert.equal(r.code, 2);
    assert.match(r.err, /too large/);
  });

  test('accepts a secure sourceGuidelines address and a custom profile with a relative file', () => {
    const b = exampleBrief();
    b.inspirations[0] = { kind: 'dense-table', profile: 'custom', mood: 'rows that line up', sourceGuidelines: ['https', '://guidelines.example/tables'].join(''), profileFile: 'profile-tables.md' };
    assert.deepEqual(validateBrief(b), []);
  });

  test('wrong usage exits 2', () => {
    assert.equal(run([]).code, 2);
    assert.equal(run(['nothing']).code, 2);
    assert.equal(run(['check-brief']).code, 2);
    assert.equal(run(['check-brief', EXAMPLE, '--bogus']).code, 2);
  });
});

// ------------------------------------------------------------------------------------------------ checklist

function ruleIds(file, re) {
  return readFileSync(join(ROOT, 'references', file), 'utf8').split('\n').map((l) => l.split('|')[1]?.trim()).filter((id) => id && re.test(id));
}

describe('checklist', () => {
  const idsIn = (text, re) => new Set(text.split('\n').filter((l) => l.startsWith('|')).map((l) => l.split('|')[1].trim()).filter((id) => re.test(id)));

  test('lists every rule of a chosen profile and none of an unchosen one', () => {
    const b = exampleBrief();
    b.inspirations = [b.inspirations[0]];
    const r = run(['checklist', writeBrief(freshDir(), b)]);
    assert.equal(r.code, 0);
    const got = idsIn(r.out, /^[A-Z]{1,3}[0-9]+$/);
    const board = ruleIds('profile-board.md', /^B[0-9]+$/);
    assert.equal(board.length, 18);
    for (const id of board) assert.ok(got.has(id), `missing ${id}`);
    for (const id of ruleIds('profile-calm-system.md', /^C[0-9]+$/)) assert.ok(!got.has(id), `unexpected ${id}`);
  });

  test('the calm-system profile alone, and both together', () => {
    const only = exampleBrief();
    only.inspirations = [only.inspirations[1]];
    const r = run(['checklist', writeBrief(freshDir(), only)]);
    const got = idsIn(r.out, /^[A-Z]{1,3}[0-9]+$/);
    const calm = ruleIds('profile-calm-system.md', /^C[0-9]+$/);
    assert.equal(calm.length, 14);
    for (const id of calm) assert.ok(got.has(id));
    for (const id of ruleIds('profile-board.md', /^B[0-9]+$/)) assert.ok(!got.has(id));
    const both = idsIn(run(['checklist', EXAMPLE]).out, /^[A-Z]{1,3}[0-9]+$/);
    for (const id of [...calm, ...ruleIds('profile-board.md', /^B[0-9]+$/)]) assert.ok(both.has(id));
  });

  test('profile none gives only the hard limits (and the label row K1); every row has three empty boxes', () => {
    const b = exampleBrief();
    b.inspirations = [{ kind: 'other', profile: 'none', mood: 'plain' }];
    const r = run(['checklist', writeBrief(freshDir(), b)]);
    const ids = [...idsIn(r.out, /^[A-Z]{1,3}[0-9]+$/)];
    assert.deepEqual(ids.sort(), ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'K1']);
    for (const line of r.out.split('\n').filter((l) => /^\| [HK][0-9]/.test(l))) assert.match(line, /\| \[ \] \| \[ \] \| \[ \] \|$/);
  });

  test('--catalogue adds every catalogue entry, and without it there are none', () => {
    const catalogue = ruleIds('fix-catalogue.md', /^F[A-Z][0-9]+$/);
    assert.ok(catalogue.length >= 25);
    const withCat = idsIn(run(['checklist', EXAMPLE, '--catalogue']).out, /^F[A-Z][0-9]+$/);
    for (const id of catalogue) assert.ok(withCat.has(id), `missing ${id}`);
    assert.equal(idsIn(run(['checklist', EXAMPLE]).out, /^F[A-Z][0-9]+$/).size, 0);
  });

  test('a custom profile file is read by rule id; a reserved prefix, a repeated id and a bad row are refused', () => {
    const d = freshDir();
    const header = '| ID | Rule | Why | Check | Source |\n|---|---|---|---|---|\n';
    writeFileSync(join(d, 'profile-tables.md'), `${header}| XT1 | Rows keep one height. | Scans fast. | Compare row heights. | own |\n| XT2 | Numbers align right. | Digits line up. | Check alignment. | own |\n`);
    const b = exampleBrief();
    b.inspirations = [{ kind: 'dense-table', profile: 'custom', mood: 'rows', profileFile: 'profile-tables.md' }];
    const p = writeBrief(d, b);
    const r = run(['checklist', p]);
    assert.equal(r.code, 0);
    assert.match(r.out, /\| XT1 \|/);
    assert.match(r.out, /\| XT2 \|/);
    writeFileSync(join(d, 'profile-tables.md'), `${header}| B9 | Reserved. | x | y | own |\n`);
    assert.match(run(['checklist', p]).err, /reserved prefix/);
    writeFileSync(join(d, 'profile-tables.md'), `${header}| XT1 | a | b | c | own |\n| XT1 | a | b | c | own |\n`);
    assert.match(run(['checklist', p]).err, /appears twice/);
    writeFileSync(join(d, 'profile-tables.md'), `${header}| XT1 | only | four | cells |\n`);
    assert.match(run(['checklist', p]).err, /has 4 cells, expected 5/);
    rmSync(join(d, 'profile-tables.md'));
    assert.match(run(['checklist', p]).err, /profileFile not found/);
  });

  test('a custom profile file reached through a link that leaves the brief folder is refused', () => {
    const d = freshDir();
    const outside = freshDir();
    writeFileSync(join(outside, 'x.md'), '| XT1 | a | b | c | own |\n');
    symlinkSync(join(outside, 'x.md'), join(d, 'profile-link.md'));
    const b = exampleBrief();
    b.inspirations = [{ kind: 'other', profile: 'custom', mood: 'x', profileFile: 'profile-link.md' }];
    const r = run(['checklist', writeBrief(d, b)]);
    assert.equal(r.code, 2);
    assert.match(r.err, /leaves the brief folder/);
  });

  test('every rule row of the two profiles and every catalogue row has the right number of cells', () => {
    for (const [file, re, n] of [['profile-board.md', /^B[0-9]+$/, 5], ['profile-calm-system.md', /^C[0-9]+$/, 5], ['fix-catalogue.md', /^F[A-Z][0-9]+$/, 5]]) {
      for (const line of readFileSync(join(ROOT, 'references', file), 'utf8').split('\n')) {
        const cells = line.trim().split('|').slice(1, -1);
        if (cells.length && re.test(cells[0].trim())) assert.equal(cells.length, n, `${file}: ${line.slice(0, 40)}`);
      }
    }
  });

  test('every rule has a non-empty source field', () => {
    for (const [file, re] of [['profile-board.md', /^B[0-9]+$/], ['profile-calm-system.md', /^C[0-9]+$/]]) {
      for (const line of readFileSync(join(ROOT, 'references', file), 'utf8').split('\n')) {
        const cells = line.trim().split('|').slice(1, -1).map((c) => c.trim());
        if (cells.length && re.test(cells[0])) assert.ok(cells[4].length > 0, `${file}: ${cells[0]} has no source`);
      }
    }
  });

  test('--out writes the checklist and refuses to overwrite without --force', () => {
    const d = freshDir();
    const out = join(d, 'checklist.md');
    assert.equal(run(['checklist', EXAMPLE, '--out', out]).code, 0);
    assert.ok(existsSync(out));
    const again = run(['checklist', EXAMPLE, '--out', out]);
    assert.equal(again.code, 2);
    assert.match(again.err, /already exists/);
    assert.equal(run(['checklist', EXAMPLE, '--out', out, '--force']).code, 0);
  });
});

// ------------------------------------------------------------------------------------------------ contrast

describe('contrast', () => {
  test('black on white is 21:1 and white on white is 1:1', () => {
    assert.equal(ratio('#000000', '#FFFFFF'), 21);
    assert.equal(ratio('#FFFFFF', '#FFFFFF'), 1);
    assert.match(run(['contrast', '#000000', '#FFFFFF']).out, /^Contrast 21\.00:1/);
  });

  test('the known 4.5 boundary: #767676 on white passes, #777777 fails', () => {
    assert.ok(ratio('#767676', '#FFFFFF') >= 4.5);
    assert.ok(ratio('#777777', '#FFFFFF') < 4.5);
    assert.match(run(['contrast', '#767676', '#FFFFFF']).out, /Text, needs 4\.5:1: passes/);
    assert.match(run(['contrast', '#777777', '#FFFFFF']).out, /Text, needs 4\.5:1: fails/);
  });

  test('the displayed value is rounded down, never up', () => {
    const r = run(['contrast', '#777777', '#FFFFFF']);
    assert.match(r.out, /Contrast 4\.47:1/);
    assert.ok(ratio('#777777', '#FFFFFF') < 4.48);
  });

  test('--need exits 3 when the ratio is under it; order of colours does not matter; short hex is accepted', () => {
    assert.equal(run(['contrast', '#777777', '#FFFFFF', '--need', '4.5']).code, 3);
    assert.equal(run(['contrast', '#767676', '#FFFFFF', '--need', '4.5']).code, 0);
    assert.equal(run(['contrast', '#777777', '#FFFFFF', '--need', '3']).code, 0);
    assert.equal(ratio('#123456', '#FEDCBA'), ratio('#FEDCBA', '#123456'));
    assert.equal(ratio('#FFF', '#000'), 21);
  });

  test('bad colours, a bad --need and wrong arguments exit 2', () => {
    assert.equal(run(['contrast', 'red', '#FFFFFF']).code, 2);
    assert.equal(run(['contrast', '#FFFFFF']).code, 2);
    assert.equal(run(['contrast', '#FFFFFF', '#000000', '--need', '40']).code, 2);
    assert.equal(run(['contrast', '#FFFFFF', '#000000', '--need']).code, 2);
  });

  test('agrees with the public design-check helper when its path is given in DESIGN_CHECK_CONTRAST', async (t) => {
    const helper = process.env.DESIGN_CHECK_CONTRAST;
    if (!helper) { t.skip('DESIGN_CHECK_CONTRAST is not set'); return; }
    const other = await import(pathToFileURL(helper).href);
    for (const [a, b] of [['#767676', '#FFFFFF'], ['#3E6B5A', '#F4F5F5'], ['#C9822B', '#FFFFFF'], ['#000000', '#FFFFFF'], ['#5B9D84', '#1B1F1E']]) {
      assert.equal(ratio(a, b), other.contrast(a, b).ratio, `${a} on ${b}`);
    }
  });
});

// ------------------------------------------------------------------------------------------------ contrast-pairs

describe('contrast-pairs', () => {
  const tokensCopy = () => JSON.parse(readFileSync(TOKENS_EXAMPLE, 'utf8'));
  const write = (t) => { const p = join(freshDir(), 'tokens.json'); writeFileSync(p, JSON.stringify(t)); return p; };

  test('the example tokens have no finding', () => {
    const r = run(['contrast-pairs', TOKENS_EXAMPLE]);
    assert.equal(r.code, 0);
    assert.match(r.out, /\n?\d+ pairs, 0 findings(, \d+ notes)?\n$/);
  });

  test('--all lists every pair, both themes, with text, graphic and fillTrack kinds', () => {
    const r = run(['contrast-pairs', TOKENS_EXAMPLE, '--all']);
    assert.match(r.out, /^PASS light text ink on ground/m);
    assert.match(r.out, /^PASS dark graphic series3 on sunken/m);
    assert.match(r.out, /^PASS dark fillTrack done against track/m);
  });

  test('flags text under 4.5', () => {
    const t = tokensCopy();
    t.themes.light.muted = '#999999';
    const r = run(['contrast-pairs', write(t)]);
    assert.equal(r.code, 3);
    assert.match(r.out, /FINDING light text muted on ground/);
  });

  test('flags a graphic under 3', () => {
    const t = tokensCopy();
    t.themes.dark.line = t.themes.dark.surface;
    const r = run(['contrast-pairs', write(t)]);
    assert.equal(r.code, 3);
    assert.match(r.out, /FINDING dark graphic line on surface/);
  });

  test('flags fill against track under 3 even when the fill passes against the ground', () => {
    const t = tokensCopy();
    t.themes.light.track = '#7A8C85'; // a darker track, as when an empty track is raised to look stronger
    const { findings } = findPairProblems(t);
    assert.ok(findings.some((p) => p.kind === 'fillTrack'), 'a fill-against-track finding');
    const r = run(['contrast-pairs', write(t)]);
    assert.equal(r.code, 3);
    assert.match(r.out, /FINDING light fillTrack/);
  });

  test('flags a status word on its soft fill', () => {
    const t = tokensCopy();
    t.themes.light.status.done.soft = '#8FB59F';
    assert.match(run(['contrast-pairs', write(t)]).out, /FINDING light text done on its soft fill/);
  });

  test('structure errors exit 2 and name the field', () => {
    const t = tokensCopy();
    t.themes.dark.ink = 'white';
    delete t.themes.light.status.blocked;
    t.themes.light.series = ['#000000'];
    const r = run(['contrast-pairs', write(t)]);
    assert.equal(r.code, 2);
    assert.match(r.err, /themes\.dark\.ink: not a #RRGGBB/);
    assert.match(r.err, /themes\.light\.status\.blocked/);
    assert.match(r.err, /themes\.light\.series: needs 3 colours/);
    assert.equal(run(['contrast-pairs', join(freshDir(), 'none.json')]).code, 2);
  });

  test('every pair kind uses its bar: text 4.5, graphic 3, fillTrack 3', () => {
    const t = tokensCopy();
    for (const theme of ['light', 'dark']) for (const p of pairsFor(t.themes[theme])) assert.equal(p.need, p.kind === 'text' ? 4.5 : 3, p.name);
  });
});

// ------------------------------------------------------------------------------------------------ tokens

function lcg(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
const hex2 = (n) => Math.floor(n * 255).toString(16).padStart(2, '0');

describe('tokens', () => {
  const brands = {
    'the example': exampleBrief().brand.colours,
    'all pastel': { primary: '#FFD6E0', secondary: '#D6F5E3', neutral: '#E0E7FF' },
    'all dark': { primary: '#0A0A1A', secondary: '#111111', neutral: '#1A1A2E' },
    'one single colour': { primary: '#FF00FF' },
    'pure white': { primary: '#FFFFFF' },
    'pure black': { primary: '#000000', secondary: '#000000', neutral: '#000000' },
    'one yellow': { primary: '#FFEB3B' },
    'neon green with a pale neutral': { primary: '#39FF14', secondary: '#39FF14', neutral: '#FAFAFA' },
  };

  for (const [name, colours] of Object.entries(brands)) {
    test(`every derived pair meets its bar in both themes: ${name}`, () => {
      const d = freshDir();
      const p = writeBrief(d, brandBrief(colours));
      const out = join(d, 'tokens.json');
      const r = run(['tokens', p, '--out', out]);
      assert.equal(r.code, 0, r.err);
      const tokens = JSON.parse(readFileSync(out, 'utf8'));
      const { findings, count } = findPairProblems(tokens);
      assert.deepEqual(findings, []);
      assert.ok(count >= 100);
      assert.equal(run(['contrast-pairs', out]).code, 0);
    });
  }

  test('200 random brands all pass in both themes', () => {
    const rnd = lcg(12345);
    for (let i = 0; i < 200; i += 1) {
      const colours = { primary: `#${hex2(rnd())}${hex2(rnd())}${hex2(rnd())}`.toUpperCase() };
      if (rnd() > 0.5) colours.secondary = `#${hex2(rnd())}${hex2(rnd())}${hex2(rnd())}`.toUpperCase();
      if (rnd() > 0.5) colours.neutral = `#${hex2(rnd())}${hex2(rnd())}${hex2(rnd())}`.toUpperCase();
      const { tokens, failures } = deriveTokens(brandBrief(colours));
      assert.deepEqual(failures, [], JSON.stringify(colours));
      assert.deepEqual(findPairProblems(tokens).findings, [], JSON.stringify(colours));
    }
  });

  test('a brand colour that already meets the bar is kept exactly; one that does not is moved and reported', () => {
    const { tokens } = deriveTokens(exampleBrief());
    assert.equal(tokens.themes.light.action, '#3E6B5A');
    assert.ok(tokens.changes.some((c) => c.theme === 'dark' && c.token === 'action' && c.from === '#3E6B5A'));
    const pastel = deriveTokens(brandBrief({ primary: '#FFD6E0' }));
    const change = pastel.tokens.changes.find((c) => c.theme === 'light' && c.token === 'action');
    assert.ok(change, 'the pastel is darkened in light');
    assert.equal(change.from, '#FFD6E0');
    assert.ok(ratio(change.to, pastel.tokens.themes.light.surface) >= 4.5);
    assert.equal(pastel.tokens.themes.dark.action, '#FFD6E0');
  });

  test('a moved colour keeps its hue and only its lightness changes', () => {
    const { tokens } = deriveTokens(brandBrief({ primary: '#FFD6E0' }));
    const to = tokens.themes.light.action;
    const hue = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min; const x = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return x * 60; };
    assert.ok(Math.abs(hue(to) - hue('#FFD6E0')) < 4, `${hue(to)} vs ${hue('#FFD6E0')}`);
  });

  test('the output is deterministic: two runs give identical bytes', () => {
    const a = run(['tokens', EXAMPLE]);
    const b = run(['tokens', EXAMPLE]);
    assert.equal(a.code, 0);
    assert.equal(a.out, b.out);
    assert.equal(a.out, readFileSync(TOKENS_EXAMPLE, 'utf8'));
  });

  test('has the requested tokens: neutrals, one action tint, six statuses, three series, both themes, type, space, radii', () => {
    const t = JSON.parse(readFileSync(TOKENS_EXAMPLE, 'utf8'));
    for (const theme of ['light', 'dark']) {
      for (const k of ['ground', 'surface', 'sunken', 'ink', 'muted', 'line', 'track', 'action', 'onAction']) assert.match(t.themes[theme][k], /^#[0-9A-F]{6}$/);
      assert.deepEqual(Object.keys(t.themes[theme].status), STATUS_NAMES);
      assert.equal(t.themes[theme].status.blocked.fg.length, 7);
      assert.equal(t.themes[theme].series.length, 3);
    }
    assert.equal(STATUS_NAMES.length, 6);
    assert.equal(Object.keys(t.type).length, 5);
    assert.equal(t.space.length, 6);
    assert.deepEqual(Object.keys(t.radius), ['sm', 'md', 'lg']);
    assert.match(t.font, /^"Quillsans", system-ui, sans-serif$/);
  });

  test('density and mood choose the scale, steps and radii', () => {
    const b = exampleBrief();
    b.density = 'compact';
    b.mood = 'bold';
    const { tokens } = deriveTokens(b);
    assert.deepEqual(tokens.space, [2, 4, 8, 12, 16, 24]);
    assert.deepEqual(tokens.radius, { sm: 2, md: 4, lg: 6 });
    assert.ok(tokens.type.xs >= 0.75);
    delete b.brand.fontName;
    assert.equal(deriveTokens(b).tokens.font, 'system-ui, sans-serif');
  });

  test('the type scale is the frame scale for every density (12, 14, 17, 20, 24 px) and space stays on the 4 px scale', () => {
    const scale = [0.75, 0.875, 1.063, 1.25, 1.5];
    for (const density of ['roomy', 'balanced', 'compact']) {
      const b = exampleBrief();
      b.density = density;
      const { tokens } = deriveTokens(b);
      assert.deepEqual(Object.values(tokens.type), scale, density);
      for (const n of tokens.space) assert.ok([2, 4, 6, 8, 12, 16, 20, 24, 32].includes(n), `${density}: ${n}`);
      assert.ok(tokens.space.every((n, i, a) => i === 0 || n > a[i - 1]), `${density}: steps rise`);
    }
    const roomy = exampleBrief(); roomy.density = 'roomy';
    assert.deepEqual(deriveTokens(roomy).tokens.space, [6, 12, 16, 20, 24, 32]);
    assert.equal(JSON.parse(readFileSync(TOKENS_EXAMPLE, 'utf8')).type.xl, 1.5);
  });

  test('writes only the --out file: nothing else appears in the folder, no temp file stays', () => {
    const d = freshDir();
    const p = writeBrief(d, exampleBrief());
    const before = readdirSync(d).sort();
    const r = run(['tokens', p, '--out', join(d, 'tokens.json')]);
    assert.equal(r.code, 0);
    assert.deepEqual(readdirSync(d).sort(), [...before, 'tokens.json'].sort());
  });

  test('without --out nothing is written anywhere in the folder and the JSON goes to stdout', () => {
    const d = freshDir();
    const p = writeBrief(d, exampleBrief());
    const before = readdirSync(d).sort();
    const r = run(['tokens', p]);
    assert.equal(r.code, 0);
    assert.doesNotThrow(() => JSON.parse(r.out));
    assert.deepEqual(readdirSync(d).sort(), before);
    run(['check-brief', p]);
    run(['checklist', p]);
    run(['contrast-pairs', TOKENS_EXAMPLE]);
    assert.deepEqual(readdirSync(d).sort(), before);
  });

  test('refuses to overwrite without --force, keeps the old file, and replaces it with --force', () => {
    const d = freshDir();
    const p = writeBrief(d, exampleBrief());
    const out = join(d, 'tokens.json');
    writeFileSync(out, 'OLD');
    const r = run(['tokens', p, '--out', out]);
    assert.equal(r.code, 2);
    assert.match(r.err, /already exists/);
    assert.equal(readFileSync(out, 'utf8'), 'OLD');
    assert.deepEqual(readdirSync(d).sort(), ['design-brief.json', 'tokens.json']);
    assert.equal(run(['tokens', p, '--out', out, '--force']).code, 0);
    assert.notEqual(readFileSync(out, 'utf8'), 'OLD');
    assert.deepEqual(readdirSync(d).sort(), ['design-brief.json', 'tokens.json']);
  });

  test('refuses an --out that is the brief itself, a symbolic link, a wrong extension and a missing folder', () => {
    const d = freshDir();
    const p = writeBrief(d, exampleBrief());
    const brief = readFileSync(p, 'utf8');
    assert.equal(run(['tokens', p, '--out', p, '--force']).code, 2);
    assert.equal(readFileSync(p, 'utf8'), brief);
    const target = join(d, 'target.json');
    writeFileSync(target, 'KEEP');
    symlinkSync(target, join(d, 'link.json'));
    assert.equal(run(['tokens', p, '--out', join(d, 'link.json'), '--force']).code, 2);
    assert.equal(readFileSync(target, 'utf8'), 'KEEP');
    assert.ok(lstatSync(join(d, 'link.json')).isSymbolicLink());
    assert.equal(run(['tokens', p, '--out', join(d, 'tokens.html')]).code, 2);
    assert.equal(run(['tokens', p, '--out', join(d, 'no-such-folder', 'tokens.json')]).code, 2);
    assert.ok(!existsSync(join(d, 'tokens.html')));
  });

  test('a brief that fails the schema writes nothing', () => {
    const d = freshDir();
    const b = exampleBrief();
    b.brand.colours.primary = 'green';
    const r = run(['tokens', writeBrief(d, b), '--out', join(d, 'tokens.json')]);
    assert.equal(r.code, 2);
    assert.ok(!existsSync(join(d, 'tokens.json')));
  });
});

describe('B-14: a file system without hard links', () => {
  const noLinks = () => { const e = new Error('no links here'); e.code = 'EPERM'; throw e; };
  test('the exclusive create is used when linking is not supported, and it still never replaces a file', () => {
    const d = freshDir();
    const target = join(d, 'out.json');
    createNoClobber(join(d, 'unused.tmp'), target, 'NEW', noLinks);
    assert.equal(readFileSync(target, 'utf8'), 'NEW');
    assert.throws(() => createNoClobber(join(d, 'unused.tmp'), target, 'OTHER', noLinks), /already exists/);
    assert.equal(readFileSync(target, 'utf8'), 'NEW');
  });
  test('any other link error is not swallowed', () => {
    const boom = () => { const e = new Error('disk gone'); e.code = 'EIO'; throw e; };
    assert.throws(() => createNoClobber('a', join(freshDir(), 'x.json'), 'x', boom), /disk gone/);
  });
});

describe('hard caps: no search or scan is unbounded', () => {
  test('the token derivation stays under a fixed number of colour evaluations on hostile brands', () => {
    const bound = 2 * (14 * (LIMITS.fitSteps + 1) + 2 * (2 * Math.round(LIMITS.seriesShift / 0.005) + 2 * (LIMITS.fitSteps + 1)));
    for (const colours of [{ primary: '#FFFFFF', secondary: '#FFFFFF', neutral: '#FFFFFF' }, { primary: '#000000', secondary: '#000000', neutral: '#000000' }, { primary: '#808080', secondary: '#808081', neutral: '#7F7F7F' }, { primary: '#FF00FF' }, { primary: '#FFFF00', secondary: '#00FFFF', neutral: '#FF0000' }]) {
      counters.steps = 0;
      deriveTokens(brandBrief(colours));
      assert.ok(counters.steps > 0 && counters.steps <= bound, `${JSON.stringify(colours)}: ${counters.steps} evaluations, cap ${bound}`);
    }
  });

  test('the tag scanner refuses a page with more tags than the event cap, quickly and without growing', () => {
    const before = process.memoryUsage().heapUsed;
    const started = Date.now();
    const hostile = '<a>'.repeat(LIMITS.htmlEvents + 10);
    assert.throws(() => parseHtml(hostile), /too many to scan/);
    assert.throws(() => parseHtml('x<b>'.repeat(LIMITS.htmlEvents)), /too many to scan/);
    assert.ok(Date.now() - started < 10000, 'finished in time');
    assert.ok(process.memoryUsage().heapUsed - before < 400 * 1024 * 1024, 'bounded memory');
  });

  test('the scanner stops adding lines after the hit cap', () => {
    const page = Array.from({ length: LIMITS.scanHits * 2 }, () => '<img src="//h.example/x">').join('\n');
    const hits = scanHtml(page);
    assert.ok(hits.length <= LIMITS.scanHits + 2, `${hits.length} lines`);
    assert.ok(hits.some((h) => /scan stopped adding lines/.test(h.what)));
  });

  test('scan-output refuses a file over the size cap', () => {
    const p = join(freshDir(), 'big.html');
    writeFileSync(p, 'a'.repeat(LIMITS.scanBytes + 1));
    const r = run(['scan-output', EXAMPLE, p]);
    assert.equal(r.code, 2);
    assert.match(r.err, /too large/);
  });

  test('a long line of repeated words does not make the name matcher slow', () => {
    const started = Date.now();
    scanHtml(`<p>${'San '.repeat(50000)}</p><p>${'Tre llo '.repeat(20000)}</p>`);
    assert.ok(Date.now() - started < 10000);
  });
});

// ------------------------------------------------------------------------------------------------ series (B-04, B-05, B-09, B-11)

function hueOf(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  return { h: h * 60, s: d / (1 - Math.abs(2 * l - 1)) };
}
const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

describe('series colours', () => {
  const tokensCopy = () => JSON.parse(readFileSync(TOKENS_EXAMPLE, 'utf8'));
  const write = (t) => { const p = join(freshDir(), 'tokens.json'); writeFileSync(p, JSON.stringify(t)); return p; };

  test('B-04: a near-identical pair of series is reported, never passed silently', () => {
    const t = tokensCopy();
    t.needsLabels = false;
    t.themes.light.series = ['#14857F', '#14857E', t.themes.light.series[2]];
    assert.ok(ratio('#14857F', '#14857E') < 1.2);
    const r = run(['contrast-pairs', write(t)]);
    assert.equal(r.code, 3);
    assert.match(r.out, /FINDING light seriesPair series1 and series2/);
  });

  test('B-04: the same pair is a NOTE (exit 0) only when the tokens say every series needs a text label', () => {
    const t = tokensCopy();
    t.needsLabels = true;
    t.themes.light.series = ['#14857F', '#14857E', t.themes.light.series[2]];
    const r = run(['contrast-pairs', write(t)]);
    assert.equal(r.code, 0);
    assert.match(r.out, /NOTE light seriesPair series1 and series2/);
    assert.match(r.out, /\d+ notes/);
  });

  test('B-04: a brand whose two colours are almost the same gets series that are 3:1 apart or needsLabels true', () => {
    const { tokens } = deriveTokens(brandBrief({ primary: '#14857F', secondary: '#14857E' }));
    for (const theme of ['light', 'dark']) {
      const s = tokens.themes[theme].series;
      const apart = ratio(s[0], s[1]) >= 3;
      assert.ok(apart || tokens.needsLabels, `${theme}: ${ratio(s[0], s[1])}`);
      assert.ok(ratio(s[0], s[1]) > 1.2, `${theme}: series 1 and 2 are still near-identical`);
    }
  });

  test('B-04: for the example and three hostile brands, a pair under 3:1 always sets needsLabels and prints a warning', () => {
    for (const colours of [exampleBrief().brand.colours, { primary: '#FFD6E0', secondary: '#D6F5E3' }, { primary: '#0A0A1A', secondary: '#111111' }, { primary: '#FF00FF' }]) {
      const { tokens } = deriveTokens(brandBrief(colours));
      const low = ['light', 'dark'].some((th) => pairsFor(tokens.themes[th]).some((p) => p.kind === 'seriesPair' && ratio(p.fg, p.bg) < 3));
      assert.equal(tokens.needsLabels, low);
      if (low) assert.ok(tokens.warnings.some((w) => /text label/.test(w)));
      assert.deepEqual(findPairProblems(tokens).findings, []);
    }
  });

  test('B-04: over 200 seeded brands, needsLabels is true whenever a neighbouring pair is under 3:1', () => {
    const rnd = lcg(777);
    for (let i = 0; i < 200; i += 1) {
      const colours = { primary: `#${hex2(rnd())}${hex2(rnd())}${hex2(rnd())}`.toUpperCase() };
      if (rnd() > 0.5) colours.secondary = `#${hex2(rnd())}${hex2(rnd())}${hex2(rnd())}`.toUpperCase();
      const { tokens } = deriveTokens(brandBrief(colours));
      const low = ['light', 'dark'].some((th) => pairsFor(tokens.themes[th]).some((p) => p.kind === 'seriesPair' && ratio(p.fg, p.bg) < 3));
      assert.equal(tokens.needsLabels, low, JSON.stringify(colours));
    }
  });

  test('B-05: with one brand colour, series 2 keeps the hue of that colour (no rotated hue)', () => {
    for (const primary of ['#1F7A78', '#B3261E', '#2452C9', '#8A4B00', '#FF00FF', '#14857F']) {
      const { tokens } = deriveTokens(brandBrief({ primary }));
      const ph = hueOf(primary).h;
      for (const theme of ['light', 'dark']) {
        const two = tokens.themes[theme].series[1];
        assert.ok(hueGap(hueOf(two).h, ph) < 12, `${primary} ${theme}: series 2 ${two} has hue ${hueOf(two).h}, brand hue ${ph}`);
      }
      assert.match(tokens.seriesFrom[1], /main brand hue at another lightness/);
    }
  });

  test('B-05: a second hue appears only when the brief names a second brand colour', () => {
    const { tokens } = deriveTokens(brandBrief({ primary: '#1F7A78', secondary: '#C9822B' }));
    assert.ok(hueGap(hueOf(tokens.themes.dark.series[1]).h, hueOf('#C9822B').h) < 12);
    assert.match(tokens.seriesFrom[1], /second brand colour/);
  });

  test('B-09: one teal and one warm grey (the grey given as the colour of the greys): teal is action and series 1, the greys are warm, no magenta anywhere', () => {
    const teal = '#1F7A78';
    const warmGrey = '#8C847A';
    const { tokens } = deriveTokens(brandBrief({ primary: teal, neutral: warmGrey }));
    assert.match(tokens.neutralFrom, /neutral colour/);
    for (const theme of ['light', 'dark']) {
      const t = tokens.themes[theme];
      assert.ok(hueGap(hueOf(t.action).h, hueOf(teal).h) < 8, `${theme} action ${t.action}`);
      assert.equal(t.series[0], t.action);
      for (const g of [t.ground, t.surface === '#FFFFFF' ? t.sunken : t.surface, t.ink, t.muted]) assert.ok(hueGap(hueOf(g).h, hueOf(warmGrey).h) < 20 || hueOf(g).s < 0.03, `${theme} grey ${g}`);
      assert.ok(hueGap(hueOf(t.series[2]).h, hueOf(warmGrey).h) < 20, `${theme} series 3 ${t.series[2]}`);
      for (const c of [...t.series, t.action]) {
        const { h, s } = hueOf(c);
        assert.ok(!(h >= 285 && h <= 350 && s > 0.2), `${theme}: ${c} is magenta`);
      }
      assert.ok(hueGap(hueOf(t.series[1]).h, hueOf(teal).h) < 12);
    }
  });

  test('B-09: the same two colours with the grey as a second brand colour give that grey as series 2 (the person chose the other role)', () => {
    const { tokens } = deriveTokens(brandBrief({ primary: '#1F7A78', secondary: '#8C847A' }));
    assert.ok(hueGap(hueOf(tokens.themes.light.series[1]).h, hueOf('#8C847A').h) < 12);
    assert.match(tokens.neutralFrom, /main brand hue/);
  });

  test('B-11: a black main colour warns that action and ink are the same; a black second colour is never an ink-like series', () => {
    const black = deriveTokens(brandBrief({ primary: '#000000', secondary: '#000000' }));
    assert.ok(black.tokens.warnings.some((w) => /nearly the colour of the text/.test(w)));
    for (const theme of ['light', 'dark']) {
      const t = black.tokens.themes[theme];
      assert.ok(ratio(t.series[1], t.ink) >= 1.5, `${theme} series 2 ${t.series[1]}`);
      assert.ok(ratio(t.series[2], t.ink) >= 1.5, `${theme} series 3 ${t.series[2]}`);
    }
  });

  test('the checklist asks for text labels (K1) when the series are close, and not when the tokens say they are not', () => {
    assert.match(run(['checklist', EXAMPLE]).out, /\| K1 \|/);
    const d = freshDir();
    const t = tokensCopy();
    t.needsLabels = false;
    const tp = join(d, 'tokens.json');
    writeFileSync(tp, JSON.stringify(t));
    assert.doesNotMatch(run(['checklist', EXAMPLE, '--tokens', tp]).out, /\| K1 \|/);
    t.needsLabels = true;
    writeFileSync(tp, JSON.stringify(t));
    assert.match(run(['checklist', EXAMPLE, '--tokens', tp]).out, /\| K1 \|/);
  });
});

// ------------------------------------------------------------------------------------------------ scan-output

describe('scan-output', () => {
  const page = (body) => { const p = join(freshDir(), 'page.html'); writeFileSync(p, body); return p; };
  const briefNoNames = () => { const b = exampleBrief(); b.inspirations = [{ kind: 'board', profile: 'board', mood: 'cards in columns' }]; return writeBrief(freshDir(), b); };
  const scan = (body, briefPath = EXAMPLE) => run(['scan-output', briefPath, page(body)]);
  const STRICT = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-AAAA'; script-src 'sha256-BBBB'; base-uri 'none'; form-action 'none'">`;
  const clean = (inner) => `<!doctype html><html><head>${STRICT}<title>t</title></head><body>${inner}</body></html>`;
  const H = ['https', '://h.example/a'].join('');

  test('a clean page with a strict policy passes with no finding and nothing to review', () => {
    const r = scan(clean(`<p>Hello</p><a href="#top">top</a><img src="pic.png" alt="x"><a href="mailto:${['a.b', 'c.example'].join(String.fromCharCode(64))}">mail</a>`));
    assert.equal(r.code, 0);
    assert.match(r.out, /1 files, 0 findings, 0 to review/);
  });

  test('the output says the scan is best effort', () => {
    const r = scan(clean('<p>x</p>'));
    assert.match(r.out, /scan-output is best effort/);
    assert.match(r.out, /build-page\.mjs check|network log/);
    assert.match(r.out, /It cannot see: addresses a script builds at run time in general/);
    assert.match(r.out, /look-alike letters from other alphabets/);
  });

  const addressCases = [
    ['link href', `<link rel="stylesheet" href="${H}.css">`, /href on <link>/],
    ['a href (a click, not a load)', `<a href="${H}">x</a>`, /href on <a> holds a absolute address \(in a link: opens on click/],
    ['area href', `<map><area href="${H}"></map>`, /href on <area>/],
    ['base href', `<base href="${H}/">`, /<base> element/],
    ['img src', `<img src="${H}.png">`, /src on <img>/],
    ['script src', `<script src="${H}.js"></script>`, /src on <script>/],
    ['srcset second candidate', `<img srcset="a.png 1x, ${H}.png 2x">`, /srcset on <img>/],
    ['video poster', `<video poster="${H}.png"></video>`, /poster on <video>/],
    ['form action', `<form action="${H}"></form>`, /action on <form>/],
    ['button formaction', `<button formaction="${H}">x</button>`, /formaction on <button>/],
    ['a ping', `<a href="#x" ping="${H}">x</a>`, /ping on <a>/],
    ['object data', `<object data="${H}.swf"></object>`, /data on <object>/],
    ['html manifest', `<html manifest="${H}.appcache"></html>`, /manifest on <html>/],
    ['body background', `<body background="${H}.png"></body>`, /background on <body>/],
    ['xlink:href', `<svg><use xlink:href="${H}#i"></use></svg>`, /xlink:href on <use>/],
    ['svg image href', `<svg><image href="${H}.png"></image></svg>`, /href on <image>/],
    ['protocol-relative address', '<img src="//h.example/a.png">', /protocol-relative address/],
    ['backslash protocol-relative', '<img src="/\\\\h.example/a.png">', /protocol-relative address/],
    ['data scheme', '<img src="data:image/png;base64,AAAA">', /data: scheme/],
    ['javascript scheme', '<a href="javascript:alert(1)">x</a>', /javascript: scheme/],
    ['vbscript scheme', '<a href="vbscript:x">x</a>', /vbscript: scheme/],
    ['unquoted value', `<img src=${H}.png>`, /src on <img>/],
    ['no space after a quote', `<img alt="x"src="${H}.png">`, /src on <img>/],
    ['single quotes and upper case', `<IMG SRC='${H}.png'>`, /src on <img>/],
    ['character references', '<a href="&#104;ttps&colon;&sol;&sol;h.example/a">x</a>', /absolute address/],
    ['tab inside the scheme', '<a href="jav&#x09;ascript:alert(1)">x</a>', /javascript: scheme/],
    ['leading control characters', '<a href="&#x01; https://h.example/a">x</a>', /absolute address/],
    ['meta refresh', `<meta http-equiv="refresh" content="5;url=${H}">`, /meta refresh/],
    ['iframe', '<iframe></iframe>', /<iframe> element/],
    ['embed', '<embed>', /<embed> element/],
    ['object', '<object></object>', /<object> element/],
    ['form', '<form></form>', /<form> element/],
    ['link without an address', '<link rel="icon">', /<link> element/],
    ['inline event handler', '<button onclick="x()">x</button>', /inline event handler onclick/],
    ['event handler with an odd name', '<p onmouseover=x>x</p>', /inline event handler onmouseover/],
    ['style attribute url', `<p style="background:url(${H}.png)">x</p>`, /style attribute loads from outside/],
  ];
  for (const [name, html, expected] of addressCases) {
    test(`flags: ${name}`, () => {
      const r = scan(clean(html));
      assert.equal(r.code, 3, r.out);
      assert.match(r.out, expected);
    });
  }

  const scriptCases = [['fe', 'tch(u)'], ['new XMLHttp', 'Request()'], ['navigator.send', 'Beacon(u)'], ['new Web', 'Socket(u)'], ['new Event', 'Source(u)'], ['imp', 'ort(u)'], ['import', 'Scripts(u)'], ['new Wor', 'ker(u)'], ['new Shared', 'Worker(u)']].map((p) => p.join(''));
  for (const code of scriptCases) {
    test(`flags in a script: ${code}`, () => {
      const r = scan(clean(`<script>var a = ${code};</script>`));
      assert.equal(r.code, 3);
      assert.match(r.out, /script uses /);
    });
  }

  const styleCases = [['@import', '@import "a.css";'], ['url with an address', `a{background:url(${H}.png)}`], ['url with a relative file', 'a{background:url("pic.png")}'], ['url with a protocol-relative address', 'a{background:url(//h.example/a.png)}'], ['image-set', 'a{background:image-set("a.png" 1x)}']];
  for (const [name, css] of styleCases) {
    test(`flags in a style: ${name}`, () => {
      const r = scan(clean(`<style>${css}</style>`));
      assert.equal(r.code, 3);
      assert.match(r.out, /style loads from outside/);
    });
  }

  test('does not flag: a fragment url in a style, a JSON data block that mentions fetch, comments, or ordinary text that merely mentions these words', () => {
    const words = ['we ' + ['fe', 'tch('].join('') + ' things', ['imp', 'ort( x'].join(''), ['XMLHttp', 'Request'].join(''), ['new Wor', 'ker'].join('')].join(', ');
    const prose = ['fe', 'tch( call, no XMLHttp', 'Request, no send', 'Beacon, no Web', 'Socket, no Event', 'Source, no imp', 'ort(, no import', 'Scripts, no new Wor', 'ker, no @import and no url( with an address'].join('');
    const r = scan(clean(`<style>a{fill:url(#grad)}</style><script type="application/json" id="d">{"a":"${words}"}</script><!-- <img src="${H}.png"> <script>${['fe', 'tch(1)'].join('')}</script> --><p>The page makes no ${prose}; see ${H} in prose.</p><p style="color:red">x</p>`));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /0 findings/);
  });

  test('a policy: absent or weak is reported to review (exit unchanged), a strict one is not', () => {
    const none = run(['scan-output', EXAMPLE, page('<html><body>x</body></html>')]);
    assert.equal(none.code, 0);
    assert.match(none.out, /REVIEW .*no content security policy meta/);
    const weak = run(['scan-output', EXAMPLE, page(`<html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'"></head></html>`)]);
    assert.match(weak.out, /REVIEW .*not strict/);
    const strict = scan(clean('<p>x</p>'));
    assert.doesNotMatch(strict.out, /REVIEW/);
  });

  test('a named inspiration in any letter case is a finding with its line', () => {
    const r = scan(clean('line one\nBuilt like A Phone Settings App\n'));
    assert.equal(r.code, 3);
    assert.match(r.out, /page\.html:\d+: names the product or vendor "A Phone Settings App"/);
  });

  test('B-03: a built-in vendor name is caught even when the profile was picked by letter and no product was named', () => {
    const r = run(['scan-output', briefNoNames(), page(clean('<p>Looks just like Trello</p>'))]);
    assert.equal(r.code, 3);
    assert.match(r.out, /names the product or vendor "Trello"/);
    assert.match(run(['scan-output', briefNoNames(), page(clean('<p>by Atlassian</p>'))]).out, /"Atlassian"/);
    assert.match(run(['scan-output', briefNoNames(), page(clean('<p style="font-family: SF Pro Text">x</p>'))]).out, /"SF Pro"/);
  });

  test('B-03: the built-in list holds the publishers named in the profile source tables', () => {
    const names = new Set(BUILTIN_NAMES.map(([n]) => n));
    for (const f of ['profile-board.md', 'profile-calm-system.md']) {
      const text = readFileSync(join(ROOT, 'references', f), 'utf8');
      for (const publisher of ['Apple', 'Atlassian']) if (text.includes(publisher)) assert.ok(names.has(publisher), publisher);
    }
    assert.ok(names.has('Trello'));
  });

  test('B-03: names hidden by a character reference, a soft hyphen, a comment or a tag are still caught', () => {
    const b = briefNoNames();
    for (const html of ['<p>Tr&#101;llo</p>', `<p>Tre${String.fromCharCode(0xad)}llo</p>`, '<p>Tre<!-- x -->llo</p>', '<p>Tr<b>ello</b></p>', `<p>Tre${String.fromCharCode(0x200b)}llo</p>`, '<p alt="x" title="Trello">x</p>']) {
      const r = run(['scan-output', b, page(clean(html))]);
      assert.equal(r.code, 3, html);
    }
  });

  test('B-10: names match whole words only, so "checkbox" is not "Box" and a plain "apple pie" is only a review line', () => {
    const b = exampleBrief();
    b.inspirations = [{ kind: 'other', profile: 'none', mood: 'x', named: 'Box' }];
    const bp = writeBrief(freshDir(), b);
    const none = run(['scan-output', bp, page(clean('<p>a checkbox and a Boxing day</p>'))]);
    assert.equal(none.code, 0);
    assert.doesNotMatch(none.out, /review: is this a product reference/, 'checkbox and Boxing are not the word Box');
    const common = run(['scan-output', bp, page(clean('<p>Put it in a box please</p>'))]);
    assert.equal(common.code, 0, 'a common word is only to review');
    assert.match(common.out, /REVIEW .*review: is this a product reference\? "box"/);
    const apple = run(['scan-output', briefNoNames(), page(clean('<p>Grandma made an apple pie</p>'))]);
    assert.equal(apple.code, 0);
    assert.match(apple.out, /review: is this a product reference\? "apple"/);
    const real = run(['scan-output', briefNoNames(), page(clean('<p>Trello board</p>'))]);
    assert.equal(real.code, 3);
  });

  test('a person-named product that is not a common word is a hard finding', () => {
    const b = exampleBrief();
    b.inspirations = [{ kind: 'other', profile: 'none', mood: 'x', named: 'Quartzline' }];
    const r = run(['scan-output', writeBrief(freshDir(), b), page(clean('<p>Our quartzline look</p>'))]);
    assert.equal(r.code, 3);
  });

  test('needs a brief and a file; an unreadable file exits 2', () => {
    assert.equal(run(['scan-output', EXAMPLE]).code, 2);
    assert.equal(run(['scan-output', EXAMPLE, join(freshDir(), 'none.html')]).code, 2);
  });

  test('parseHtml: comments are dropped, attributes are read in all three forms and references are decoded', () => {
    const ev = parseHtml('<!-- c --><a href=x/y title="a&amp;b"class=\'q\' data-z>t</a><!--> end');
    const start = ev.find((e) => e.type === 'start');
    assert.deepEqual(start.attrs.map((a) => [a.name, a.value]), [['href', 'x/y'], ['title', 'a&b'], ['class', 'q'], ['data-z', '']]);
    assert.ok(ev.filter((e) => e.type === 'comment').length === 2);
    assert.equal(decodeEntities('&#x41;&#66;&colon;&unknownthing;'), 'AB:&unknownthing;');
  });

  test('addressKind: relative, fragment, mail and telephone links are fine; the rest is named', () => {
    for (const v of ['', '#a', 'page.html', '/a/b', '../x', `mailto:${['a', 'b.example'].join(String.fromCharCode(64))}`, 'tel:123']) assert.ok(['relative', 'fragment'].includes(addressKind(v)), v);
    assert.equal(addressKind('//h.example'), 'protocol-relative address');
    assert.equal(addressKind('ftp://h.example'), 'absolute address');
    assert.equal(addressKind('  JavaScript:1'), 'javascript: scheme');
  });
});

// ------------------------------------------------------------------------------------------------ the skill folder

function allFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...allFiles(p));
    else out.push(p);
  }
  return out;
}

const SKILL = readFileSync(join(ROOT, 'SKILL.md'), 'utf8');

// the files that only the detailed edition has, as listed in editions.md (the backticked paths before the first colon)
function detailedOnly() {
  const editions = readFileSync(join(ROOT, 'references', 'editions.md'), 'utf8');
  const section = editions.split('## Detailed edition only')[1].split('\n## ')[0];
  const out = [];
  for (const line of section.split('\n').filter((l) => l.startsWith('- `'))) for (const m of line.split(': ')[0].matchAll(/`([^`]+)`/g)) out.push(m[1]);
  return out;
}
const MAX_BODY_LINES = 500; // the limit the security-check best-practice pass names for a SKILL.md body
const MAX_SKILL_BYTES = 9000; // our own, stricter budget: the file only routes, the detail is in references/

describe('SKILL.md', () => {
  const front = SKILL.match(/^---\n([\s\S]*?)\n---\n/);
  const field = (key) => front[1].match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1];

  test('stays under the size budget', () => {
    assert.ok(SKILL.split('\n').length < MAX_BODY_LINES);
    assert.ok(Buffer.byteLength(SKILL) <= MAX_SKILL_BYTES, `${Buffer.byteLength(SKILL)} bytes`);
  });

  test('the header: name equals the folder, description is third person, says when to use it, fits 1024 characters', () => {
    assert.ok(front);
    assert.equal(field('name'), basename(ROOT));
    assert.match(field('name'), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    const d = field('description');
    assert.ok(d.length <= 1024);
    assert.match(d, /^[A-Z][a-z]+s /);
    assert.doesNotMatch(d, /\b(I|you|your|my)\b/i);
    assert.match(d, /Use when /);
    assert.match(d, /dashboard/);
    assert.match(d, /status page/);
    assert.match(d, /in the style of/);
    assert.match(d, /restyle/);
    assert.match(d, /Asks first and generates second/);
    assert.ok((d.match(/\band\b/g) || []).length <= 2, 'the description needs "and" at most twice');
  });

  test('has a "Do not use this when" list, eight numbered steps each with a check, and a short example', () => {
    assert.match(SKILL, /## Do not use this when/);
    const steps = [...SKILL.matchAll(/^(\d+)\. \*\*([^*]+)\*\*/gm)];
    assert.deepEqual(steps.map((m) => Number(m[1])), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(steps.map((m) => m[2]), ['Interview.', 'Brief.', 'Profiles.', 'Tokens.', 'Build.', 'Check.', 'Show before and after.', 'Hand over.']);
    const stepLines = SKILL.split('\n').filter((l) => /^\d+\. \*\*/.test(l));
    for (const l of stepLines) assert.match(l, /Check: /);
    assert.match(SKILL, /## Example/);
  });

  test('names the script and its commands, and the seven hard limits', () => {
    assert.match(SKILL, /inspire\.mjs/);
    for (const c of ['check-brief', 'checklist', 'contrast', 'contrast-pairs', 'tokens', 'scan-output']) assert.ok(SKILL.includes(c), c);
    for (const id of ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7']) assert.match(SKILL, new RegExp(`\\| ${id} \\|`));
  });

  test('every file named in SKILL.md exists, unless editions.md lists it as detailed edition only', () => {
    const optional = new Set(detailedOnly());
    assert.ok(optional.size >= 7, [...optional].join(','));
    const named = new Set([...SKILL.matchAll(/`((?:references|examples|test|templates)\/[^`]+|(?:inspire|build-page)\.mjs)`/g)].map((m) => m[1]));
    assert.ok(named.size >= 8);
    for (const rel of named) assert.ok(existsSync(join(ROOT, rel)) || optional.has(rel), `${rel} is named but missing`);
  });

  test('every file in references/ is reachable from SKILL.md (one level deep)', () => {
    for (const name of readdirSync(join(ROOT, 'references'))) assert.ok(SKILL.includes(`references/${name}`), `${name} is not named in SKILL.md`);
  });

  test('every reference file over 100 lines has a contents list near the top', () => {
    for (const name of readdirSync(join(ROOT, 'references'))) {
      const text = readFileSync(join(ROOT, 'references', name), 'utf8');
      if (text.split('\n').length > 100) assert.match(text.split('\n').slice(0, 15).join('\n'), /## Contents/, name);
    }
  });

  test('brief-schema.md names every allowed value the script accepts (one owner, no drift)', () => {
    const doc = readFileSync(join(ROOT, 'references', 'brief-schema.md'), 'utf8');
    for (const [field, values] of Object.entries(ENUMS)) for (const v of values) assert.ok(doc.includes(`\`${v}\``), `${field}: ${v} is not documented`);
  });

  test('editions.md lists the basic and the detailed files and they exist now', () => {
    const editions = readFileSync(join(ROOT, 'references', 'editions.md'), 'utf8');
    const detailedOnlyList = ['references/new-profile.md', 'references/page-build.md', 'references/page-data-schema.md', 'templates/page.html', 'build-page.mjs'];
    for (const f of ['SKILL.md', 'inspire.mjs', 'references/interview.md', 'references/profile-board.md', 'references/profile-calm-system.md', 'references/contrast-rules.md', 'references/fix-catalogue.md', 'references/frames.md', ...detailedOnlyList]) {
      assert.ok(editions.includes(`\`${f}\``), `${f} not listed`);
      // the two detailed-only files may be absent in the basic edition; every other file must exist
      if (!detailedOnlyList.includes(f)) assert.ok(existsSync(join(ROOT, f)), `${f} missing`);
    }
    assert.match(editions, /copy this folder as is for the detailed edition/i);
    assert.match(editions, /For the basic edition remove the files listed above/);
  });

  test('the frames reference exists in both editions, is named in SKILL.md and listed in the basic table of editions.md, and holds the three frames, the source table and the own-choice list', () => {
    assert.ok(existsSync(join(ROOT, 'references', 'frames.md')), 'frames.md must ship in the basic edition too');
    const frames = readFileSync(join(ROOT, 'references', 'frames.md'), 'utf8');
    assert.ok(SKILL.includes('references/frames.md'));
    const editionsText = readFileSync(join(ROOT, 'references', 'editions.md'), 'utf8');
    assert.ok(editionsText.split('## Basic open edition')[1].split('\n## ')[0].includes('`references/frames.md`'), 'frames.md is in the basic table');
    assert.ok(!editionsText.split('## Detailed edition only')[1].includes('`references/frames.md`'), 'frames.md is not in the detailed-only list');
    assert.match(editionsText, /the frames in `references\/frames\.md` are the layout rules to follow/);
    assert.match(frames, /## Contents/);
    for (const f of ['dashboard', 'status', 'document']) assert.match(frames, new RegExp(`\\*\\*${f}\\*\\*`));
    for (const h of ['Where the numbers come from', 'Choose the frame', 'The skill\'s own choice', 'Where the source is silent or conflicting']) assert.ok(frames.includes(h), h);
    for (const n of ['1440', '960', '400 px', '1024 px', '768 px', '640 px', '232 px', '240', '320 px']) assert.ok(frames.includes(n), n);
    const own = frames.split("The skill's own choice, with no line")[1].split('## Where the source')[0];
    for (const w of ['no radio option is pre-selected', 'text blocks capped at 640 px in every frame', 'the side panel has 24 px padding', 'capped at 960 px in the status frame', 'theme control']) assert.ok(own.includes(w), w);
    assert.equal((frames.match(/astryx/gi) || []).length, (frames.match(/astryx\.atmeta\.com|meta\/astryx/g) || []).length, 'the source is named only in the addresses of the source table');
    assert.match(frames, /Never write the design system's name into a generated page/);
  });

  test('the design system is named in references/frames.md and in no other file a reader or the generator uses: not in SKILL.md, the generator, the template, the other references or the examples, so no generated page carries it (this test file names it only to check that)', () => {
    const files = ['SKILL.md', 'inspire.mjs', 'build-page.mjs', 'templates/page.html', ...readdirSync(join(ROOT, 'references')).map((f) => `references/${f}`), ...readdirSync(join(ROOT, 'examples')).map((f) => `examples/${f}`)];
    for (const f of files) {
      if (f === 'references/frames.md' || !existsSync(join(ROOT, f))) continue;
      assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /astryx/i, f);
    }
  });

  test('the fix catalogue has the frame, text width, board width and table-to-list entries', () => {
    const ids = ruleIds('fix-catalogue.md', /^F[A-Z][0-9]+$/);
    for (const id of ['FL5', 'FL6', 'FL7', 'FT7']) assert.ok(ids.includes(id), id);
  });

  test('the fix catalogue has the eight groups and at least 25 entries', () => {
    const text = readFileSync(join(ROOT, 'references', 'fix-catalogue.md'), 'utf8');
    const groups = ['Layout and spacing', 'Tables and phone width', 'Icons and status', 'Numbers and charts', 'Page order and decisions', 'Colour and contrast', 'Generated pages and safety', 'Tests and evidence'];
    for (const g of groups) assert.ok(text.includes(`\n## ${g}\n`), g);
    assert.ok(ruleIds('fix-catalogue.md', /^F[A-Z][0-9]+$/).length >= 25);
    const ids = ruleIds('fix-catalogue.md', /^F[A-Z][0-9]+$/);
    assert.equal(new Set(ids).size, ids.length, 'catalogue ids are unique');
  });
});

describe('editions', () => {
  const COPY_SKIP = () => new Set(detailedOnly());
  function basicCopy() {
    const dest = join(freshDir(), 'design-inspiration');
    const skip = COPY_SKIP();
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const from = join(dir, entry.name);
        const rel = from.slice(ROOT.length + 1);
        if (skip.has(rel)) continue;
        if (entry.isDirectory()) walk(from); else {
          mkdirSync(dirname(join(dest, rel)), { recursive: true });
          writeFileSync(join(dest, rel), readFileSync(from));
        }
      }
    };
    mkdirSync(dest, { recursive: true });
    walk(ROOT);
    return dest;
  }
  const mdFiles = (dir) => readdirSync(dir, { recursive: true }).filter((f) => /\.(md|json)$/.test(f)).map((f) => join(dir, f));

  test('B-16: in a basic copy, every file named anywhere in the remaining Markdown and JSON files exists, except on a line that says "detailed edition"', () => {
    const copy = basicCopy();
    assert.ok(!existsSync(join(copy, 'build-page.mjs')) && !existsSync(join(copy, 'templates')) && !existsSync(join(copy, 'references', 'new-profile.md')));
    assert.ok(existsSync(join(copy, 'references', 'frames.md')), 'a basic copy holds frames.md');
    const files = mdFiles(copy).filter((f) => !f.endsWith(join('references', 'editions.md')));
    assert.ok(files.length >= 8);
    const pattern = /(?<![A-Za-z0-9._/-])`?((?:references|templates|examples|test)\/[A-Za-z0-9._-]+|(?:inspire|build-page)\.mjs)`?/g; // not inside a web address
    let checked = 0;
    for (const f of files) {
      for (const line of readFileSync(f, 'utf8').split('\n')) {
        if (/detailed edition/i.test(line)) continue;
        for (const m of line.matchAll(pattern)) { checked += 1; assert.ok(existsSync(join(copy, m[1])), `${f.slice(copy.length + 1)} names ${m[1]}, which a basic copy does not have`); }
      }
    }
    assert.ok(checked >= 10, `only ${checked} names were checked`);
  });

  test('B-16: the pointers to detailed-only files in the shared files all say "detailed edition" on their line', () => {
    const detailed = detailedOnly().map((f) => f.split('/').pop());
    for (const file of ['SKILL.md', join('references', 'frames.md'), join('references', 'interview.md'), join('references', 'brief-schema.md'), join('references', 'contrast-rules.md'), join('references', 'fix-catalogue.md')]) {
      for (const line of readFileSync(join(ROOT, file), 'utf8').split('\n')) for (const name of detailed) if (line.includes(name)) assert.match(line, /detailed edition/i, `${file}: ${line.slice(0, 80)}`);
    }
  });

  test('B-16: a basic copy still works: its script validates the example, makes the checklist with the catalogue, derives tokens and scans a page', async () => {
    const copy = basicCopy();
    const mod = await import(`${pathToFileURL(join(copy, 'inspire.mjs')).href}?basic`);
    const io = () => { const o = { out: '', err: '' }; return [o, { out: (s) => { o.out += s; }, err: (s) => { o.err += s; } }]; };
    let [o, i] = io();
    assert.equal(mod.main(['check-brief', join(copy, 'examples', 'design-brief.example.json')], i), 0);
    [o, i] = io();
    assert.equal(mod.main(['checklist', join(copy, 'examples', 'design-brief.example.json'), '--catalogue'], i), 0);
    assert.match(o.out, /\| FL1 \|/);
    [o, i] = io();
    assert.equal(mod.main(['tokens', join(copy, 'examples', 'design-brief.example.json')], i), 0);
    assert.equal(JSON.parse(o.out).schema, 1);
    [o, i] = io();
    const page = join(copy, 'p.html');
    writeFileSync(page, '<p>Hello</p>');
    assert.equal(mod.main(['scan-output', join(copy, 'examples', 'design-brief.example.json'), page], i), 0);
    assert.match(o.out, /The deciding check for any page is the network log of a real browser/, 'the scan names the browser log');
  });

  test('B-01: SKILL.md says in one plain sentence what is shipped: the basic edition has no page generator, the detailed edition a small one', () => {
    assert.match(SKILL, /The basic edition ships no page generator/);
    assert.match(SKILL, /The detailed edition ships a small one, `build-page\.mjs`/);
    assert.match(SKILL, /In the basic edition build the page with the person's own project tools/);
    assert.match(SKILL, /Read `references\/frames\.md` and choose the frame for the page's purpose/);
    assert.match(SKILL, /following that frame's layout rules/);
  });

  test('B-01: editions.md lists the generator files as detailed-only and no longer claims more than SKILL.md says', () => {
    const only = detailedOnly();
    assert.ok(!only.includes('references/frames.md'), 'frames.md ships in the basic edition');
    for (const f of ['build-page.mjs', 'templates/page.html', 'references/page-data-schema.md', 'references/page-build.md', 'references/new-profile.md', 'examples/page.example.json', 'examples/page.example.html', 'test/build-page.test.mjs']) assert.ok(only.includes(f), f);
    const editions = readFileSync(join(ROOT, 'references', 'editions.md'), 'utf8');
    assert.doesNotMatch(editions, /When a file is missing, `SKILL\.md` says what to do instead/);
    assert.match(editions, /step 3 what to do without `new-profile\.md`/);
  });

  test('B-15: new-profile.md keeps its gates (ask first, announce the address, send nothing about the person, never install) and reads only with the tool\'s own page reader', (ctx) => {
    if (!existsSync(join(ROOT, 'references', 'new-profile.md'))) { ctx.skip('a basic copy has no new-profile.md'); return; }
    const text = readFileSync(join(ROOT, 'references', 'new-profile.md'), 'utf8');
    assert.match(text, /Ask the person first and wait for a yes/);
    assert.match(text, /Say the exact address before the first read/);
    assert.match(text, /Send nothing about the person/);
    assert.match(text, /Do not download, clone or install any third-party design package/);
    assert.match(text, /paste the guideline text/);
    assert.match(text, /only with the agent tool's own page-reading tool, never with a shell command/);
    assert.match(text, /unavailable or refused, stop and ask the person to paste the guideline text/);
    assert.match(readFileSync(join(ROOT, 'references', 'editions.md'), 'utf8'), /the only part that reads the web/);
    assert.ok(!existsSync(join(basicCopy(), 'references', 'new-profile.md')));
  });
});

describe('the script stays inside its promises', () => {
  // the scanner's own list of words it looks for in a page is data, not code that does those things
  const source = readFileSync(join(ROOT, 'inspire.mjs'), 'utf8').split('\n').filter((l) => !/^const JS_NETWORK = /.test(l)).join('\n');
  test('imports no network, process, worker or dynamic code module and calls no fetch', () => {
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(imports.sort(), ['node:fs', 'node:path', 'node:url']);
    const bad = [['child', '_process'], ['node:', 'net'], ['node:', 'http'], ['node:', 'https'], ['node:', 'dns'], ['node:', 'tls'], ['node:', 'worker_threads'], ['node:', 'vm'], ['fe', 'tch('], ['XMLHttp', 'Request'], ['Web', 'Socket'], ['ev', 'al('], ['new ', 'Function'], ['imp', 'ort('], ['process.', 'env'], ['sp', 'awn'], ['exec', 'Sync'], ['exec', 'File']].map((p) => p.join(''));
    for (const word of bad) assert.ok(!source.includes(word), `found ${word}`);
  });
  test('the only write calls are in createNoClobber and writeOut', () => {
    const writes = [...source.matchAll(/\b(writeFileSync|renameSync|linkSync|unlinkSync|appendFileSync|mkdirSync|rmSync|copyFileSync)\b/g)].map((m) => m.index);
    const start = source.indexOf('export function createNoClobber');
    const end = source.indexOf('// Commands');
    for (const i of writes) if (i > source.indexOf('import {', 0) + 300) assert.ok(i > start && i < end, `a write call outside writeOut at ${i}`);
  });
});

// ------------------------------------------------------------------------------------------------ privacy

const j = (...parts) => parts.join('');
const PRIVATE = [
  ['a personal path', new RegExp(j('/Us', 'ers/'))],
  ['a home path', new RegExp(j('/ho', 'me/'))],
  ['a ticket key', new RegExp(j('[A-Z]{2,5}', '-', '[0-9]+'))],
  ['the company name', new RegExp(j('sun', 'day'), 'i')],
  ['an email address', new RegExp(j('[\\w.+-]+', '@', '[\\w-]+\\.[A-Za-z]{2,}'))],
  ['a workspace folder name', new RegExp(j('tech', 'work'), 'i')],
  ['the workspace name', new RegExp(j('second', ' brain'), 'i')],
];

describe('privacy', () => {
  test('the scanner itself catches each planted pattern (so the test is not vacuous)', () => {
    const planted = [j('/Us', 'ers/x'), j('/ho', 'me/x'), j('AB', '-', '123'), j('Sun', 'day'), j('a', '@', 'b.example'), j('tech', 'work'), j('Second', ' Brain')];
    PRIVATE.forEach(([, re], i) => assert.match(planted[i], re));
  });

  test('no file of the skill holds a personal path, a ticket key, the company name, an email address or a workspace name', () => {
    const files = allFiles(ROOT);
    assert.ok(files.length >= 10); // 14 in the detailed edition, 12 in the basic one
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const [what, re] of PRIVATE) {
        const m = text.match(re);
        assert.ok(!m, `${file.slice(ROOT.length + 1)} holds ${what}: ${m && m[0]}`);
      }
    }
  });

  test('no file holds an em dash, an en dash or a private-use or invisible character', () => {
    for (const file of allFiles(ROOT)) {
      const text = readFileSync(file, 'utf8');
      const bad = new RegExp(`[${[0x2013, 0x2014].map((c) => String.fromCharCode(c)).join('')}${String.fromCharCode(0x200b)}-${String.fromCharCode(0x200f)}${String.fromCharCode(0x202a)}-${String.fromCharCode(0x202e)}${String.fromCharCode(0x2060)}-${String.fromCharCode(0x2069)}${String.fromCharCode(0xfeff)}]`);
      assert.ok(!bad.test(text), file.slice(ROOT.length + 1));
    }
  });

  test('no file is large, binary or a link', () => {
    for (const file of allFiles(ROOT)) {
      assert.ok(!lstatSync(file).isSymbolicLink());
      assert.ok(statSync(file).size < 100 * 1024, file);
      assert.ok(!readFileSync(file).includes(0), `${file} has a NUL byte`);
    }
  });
});

describe('pack-check (C-11): nothing that must not ship gets through', () => {
  const copyOfSkill = () => {
    const d = join(freshDir(), 'skill');
    cpSync(ROOT, d, { recursive: true, filter: (src) => !basename(src).startsWith('.') });
    return d;
  };
  const checkOut = (folder) => run(['pack-check', folder]);

  test('the skill folder itself passes: exit 0, no file listed', () => {
    const r = checkOut(ROOT);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /MUST NOT SHIP/);
    assert.match(r.out, /0 must not ship/);
  });
  test('a .DS_Store at the top and in a sub folder is listed and the exit code is 3', () => {
    const d = copyOfSkill();
    writeFileSync(join(d, '.DS_Store'), 'x');
    writeFileSync(join(d, 'references', '.DS_Store'), 'x');
    const r = checkOut(d);
    assert.equal(r.code, 3);
    assert.match(r.out, /MUST NOT SHIP \.DS_Store: hidden/);
    assert.match(r.out, /MUST NOT SHIP references\/\.DS_Store: hidden/);
    assert.match(r.out, /2 must not ship/);
    assert.ok(!r.out.includes(d), 'the output names paths inside the folder only');
  });
  test('a hidden folder with a file in it is listed (the folder and the file)', () => {
    const d = copyOfSkill();
    mkdirSync(join(d, '.git'));
    writeFileSync(join(d, '.git', 'config'), 'x');
    const r = checkOut(d);
    assert.equal(r.code, 3);
    assert.match(r.out, /MUST NOT SHIP \.git: hidden/);
    assert.match(r.out, /MUST NOT SHIP \.git\/config: hidden/);
  });
  test('a file over 1 MB is listed even when its name is documented', () => {
    const d = copyOfSkill();
    writeFileSync(join(d, 'examples', 'tokens.example.json'), 'x'.repeat(PACK_LIMITS.fileBytes + 1));
    const r = checkOut(d);
    assert.equal(r.code, 3);
    assert.match(r.out, /MUST NOT SHIP examples\/tokens\.example\.json: over 1 MB/);
    assert.doesNotMatch(r.out, /not in the file list/);
  });
  test('a file that editions.md does not name is listed, and so is a symbolic link', () => {
    const d = copyOfSkill();
    writeFileSync(join(d, 'notes.txt'), 'x');
    mkdirSync(join(d, 'extra'));
    writeFileSync(join(d, 'extra', 'a.md'), 'x');
    symlinkSync(join(d, 'SKILL.md'), join(d, 'link.md'));
    const r = checkOut(d);
    assert.equal(r.code, 3);
    assert.match(r.out, /MUST NOT SHIP notes\.txt: not in the file list of references\/editions\.md/);
    assert.match(r.out, /MUST NOT SHIP extra\/a\.md: not in the file list/);
    assert.match(r.out, /MUST NOT SHIP link\.md: symbolic link\n/);
  });
  test('a basic copy (the detailed-only files removed) passes; a folder without editions.md is an input error (exit 2)', () => {
    const d = copyOfSkill();
    for (const rel of detailedOnly()) rmSync(join(d, rel), { force: true });
    assert.equal(checkOut(d).code, 0);
    rmSync(join(d, 'references', 'editions.md'));
    const r = checkOut(d);
    assert.equal(r.code, 2);
    assert.match(r.err, /editions\.md/);
  });
  test('the documented list is read from editions.md: 25 files, the edition notes among them, and the walk is bounded', () => {
    const list = documentedFiles(readFileSync(join(ROOT, 'references', 'editions.md'), 'utf8'));
    assert.equal(list.size, 25);
    assert.ok(list.has('references/frames.md') && list.has('examples/page.dashboard.example.html') && list.has('examples/page.document.example.json'));
    assert.ok(list.has('references/editions.md') && list.has('build-page.mjs') && list.has('examples/page.example.html'));
    const d = copyOfSkill();
    mkdirSync(join(d, 'many'));
    for (let i = 0; i < PACK_LIMITS.entries + 5; i += 1) writeFileSync(join(d, 'many', `f${i}.txt`), '');
    const r = packCheck(d);
    assert.equal(r.truncated, true);
    assert.ok(r.entries <= PACK_LIMITS.entries);
    assert.equal(checkOut(d).code, 3);
  });
  test('editions.md tells the person to remove .DS_Store files before copying and names pack-check', () => {
    const editions = readFileSync(join(ROOT, 'references', 'editions.md'), 'utf8');
    assert.match(editions, /remove `\.DS_Store` files/);
    assert.match(editions, /node inspire\.mjs pack-check <folder>/);
  });
  test('pack-check only reads: the source has no write call inside it', () => {
    const source = readFileSync(join(ROOT, 'inspire.mjs'), 'utf8');
    const part = source.slice(source.indexOf('export function packCheck'), source.indexOf('const USAGE'));
    assert.ok(!/(writeFileSync|renameSync|unlinkSync|linkSync|mkdirSync|rmSync)/.test(part));
  });
});

describe('scan-output (C-12): CSS escapes, the end tag, script-built addresses, and what it says it cannot see', () => {
  const STRICT = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-AAAA'; script-src 'sha256-BBBB'; base-uri 'none'; form-action 'none'">`;
  const BS = String.fromCharCode(92);
  const H = ['https', '://h.example/a.png'].join('');
  const FETCH = ['fe', 'tch'].join('');
  const doc = (inner) => `<!doctype html><html><head>${STRICT}<title>t</title></head><body>${inner}</body></html>`;
  const lines = (inner) => scanHtml(doc(inner)).map((h) => `${h.level} ${h.what}`);
  const has = (list, re) => assert.ok(list.some((x) => re.test(x)), `${re} not in ${JSON.stringify(list)}`);

  test('unescapeCss decodes hex escapes (with the one space after them), character escapes and line-end escapes', () => {
    assert.equal(unescapeCss(`${BS}75${BS}72l(`), 'url(');
    assert.equal(unescapeCss(`${BS}000075 rl(`), 'url(');
    assert.equal(unescapeCss(`u${BS}72l(`), 'url(');
    assert.equal(unescapeCss(`${BS}40import`), '@import');
    assert.equal(unescapeCss(`a${BS}\nb`), 'ab');
    assert.equal(unescapeCss(`${BS}110000`), String.fromCharCode(0xfffd));
    assert.equal(unescapeCss('plain'), 'plain');
  });
  test('an escaped url( in a style block is a FINDING and the backslash is a review line', () => {
    const l = lines(`<style>a{background:u${BS}72l(${H})}</style>`);
    has(l, /^FINDING style loads from outside \(url\(/);
    has(l, /^REVIEW review: a backslash in a style block/);
  });
  test('an all-hex escaped url( and an escaped @import are findings', () => {
    has(lines(`<style>a{background:${BS}75${BS}72${BS}6c(${H})}</style>`), /^FINDING style loads from outside \(url\(/);
    has(lines(`<style>${BS}40import "${H}";</style>`), /^FINDING style loads from outside \(@import\)/);
  });
  test('an escaped url( in a style attribute is a finding and a review line', () => {
    const l = lines(`<p style="background:${BS}75rl(${H})">x</p>`);
    has(l, /^FINDING style attribute loads from outside/);
    has(l, /^REVIEW review: a backslash in a style attribute/);
  });
  test('any backslash in a style block is a review line even when nothing loads', () => {
    const l = lines(`<style>a{content:"x${BS}41"}</style>`);
    assert.deepEqual(l, ['REVIEW review: a backslash in a style block (a CSS escape can hide a word or an address)']);
    assert.deepEqual(lines('<style>a{color:red}</style>'), []);
  });
  test('"</scriptx" does not end a script: a network call after it is still found, and markup-looking text inside the script is not a tag', () => {
    has(lines(`<script>var a="</scriptx>"; ${FETCH}("x");</script>`), new RegExp(`^FINDING script uses ${FETCH}\\(`));
    assert.deepEqual(lines(`<script>var a="</scriptx><img src=${H}>";</script>`), []);
  });
  test('a real end tag still ends a script: "</script>", "</SCRIPT >", "</script/" and "</script" at the end of the text', () => {
    for (const end of ['</script>', '</SCRIPT >', '</script\n>', '</script/x>']) has(lines(`<script>var a=1;${end}<img src=${H}>`), /^FINDING src on <img>/);
    const tail = scanHtml(`<script>var a=1;</script`);
    assert.ok(Array.isArray(tail));
  });
  test('joining pieces of text into an address or a network call is a review line (plus, concat, join, comma list)', () => {
    const pieces = [
      `var u='ht'+'tp://x.example/';`,
      `var u="/"+"/"+"x.example";`,
      `var f='${FETCH.slice(0, 2)}'.concat('${FETCH.slice(2)}');`,
      `var f=['${FETCH.slice(0, 2)}','${FETCH.slice(2)}'].join('');`,
      "var u=`ht`+`tp://x.example`;",
      `var u='ht' + 'tps:' + '//x.example';`,
    ];
    for (const code of pieces) has(lines(`<script>${code}</script>`), /^REVIEW review: script builds an address or a network call from pieces of text/);
  });
  test('ordinary string joining in a script is not flagged, and the call words alone are still findings, not reviews', () => {
    assert.deepEqual(lines(`<script>var s='a'+'b';var t=['x','y'].join('');var l='Total: '+n+' items';</script>`), []);
    has(lines(`<script>${FETCH}('x')</script>`), /^FINDING script uses/);
    assert.ok(!lines(`<script>${FETCH}('x')</script>`).some((x) => /builds an address/.test(x)));
  });
  test('scriptBuildsAddress: a piece that is already whole in the text is not a join', () => {
    assert.equal(scriptBuildsAddress(`var a='${H}'+'x';`), false);
    assert.equal(scriptBuildsAddress("var a='ht'+'tp:';"), true);
    assert.equal(scriptBuildsAddress('var a=1;'), false);
  });
  test('the example page (the generator output) gets no new finding and no review line', () => {
    const r = run(['scan-output', EXAMPLE, join(ROOT, 'examples', 'page.example.html')]);
    if (existsSync(join(ROOT, 'examples', 'page.example.html'))) {
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /1 files, 0 findings, 0 to review/);
    }
  });
  test('the last line of the output and SKILL.md say what the scan cannot see: script-built addresses in general and look-alike names', () => {
    const r = run(['scan-output', EXAMPLE, (() => { const d = freshDir(); const f = join(d, 'p.html'); writeFileSync(f, doc('<p>x</p>')); return f; })()]);
    const last = r.out.trim().split('\n').pop();
    assert.equal(last, SCAN_LIMITS_TEXT);
    assert.match(last, /addresses a script builds at run time in general/);
    assert.match(last, /look-alike letters/);
    assert.match(SKILL, /scan-output[^|]*cannot see[^|]*script/i);
    assert.match(SKILL, /look-alike/);
  });
  test('the scan stays bounded on a hostile page: many backslashes and joins finish with at most scanHits lines', () => {
    const body = `<style>${`${BS}41`.repeat(50000)}</style><script>var a=${"'a'+".repeat(20000)}'b';</script>`;
    const hits = scanHtml(doc(body));
    assert.ok(hits.length <= LIMITS.scanHits + 2);
  });
});
