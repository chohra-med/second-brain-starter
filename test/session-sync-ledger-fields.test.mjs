// Ledger fields of the session-sync skill: `since` on a folded item and the optional `parent` on a fact.
// Every write goes to a fresh folder under the system temp folder; no real ledger is opened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'template', 'shared-skills', 'session-sync');
const SCRIPT = path.join(SKILL, 'session-sync.mjs');
const { foldItems, foldLedger, readFacts, writeFact } = await import(pathToFileURL(path.join(SKILL, 'state.mjs')).href);
const run = (home, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, SESSION_SYNC_HOME: home, SESSION_SYNC_LEDGER: '', SESSION_SYNC_ME: '' } });

const temp = () => mkdtempSync(path.join(os.tmpdir(), 'ledger-fields-'));
let serial = 0;
// One fact as writeFact makes it, with a chosen time. The id starts with the time stamp, so the fold order is the time order.
function fact(item, state, source, at, extra = {}) {
  serial += 1;
  const stamp = at.replace(/[-:.]/g, '');
  const base = { v: 1, id: `${stamp}-t-${String(serial).padStart(4, '0')}`, item, type: item.split(':')[0], state, source, at, by: 't', refs: [], words: null, typed_at: null, evidence: null, checked_at: null, text: null };
  if (source === 'git') Object.assign(base, { evidence: '/nowhere/git-check.json', checked_at: at });
  if (source === 'person') Object.assign(base, { words: 'the words', refs: ['typed in a tab'] });
  return { ...base, ...extra };
}
const T = (n) => `2026-12-0${n}T10:00:00.000Z`;
const one = (facts, item = 'task:PROJ-1') => foldItems(facts).find((i) => i.item === item);
const writeFiles = (dir, facts) => { mkdirSync(path.join(dir, 'facts'), { recursive: true }); for (const f of facts) writeFileSync(path.join(dir, 'facts', `${f.id}.json`), `${JSON.stringify(f)}\n`); };

test('since: an item that first appears takes the at of that fact; the two new keys come after every existing key', () => {
  const i = one([fact('task:PROJ-1', 'working', 'lead', T(1))]);
  assert.equal(i.since, T(1));
  assert.equal(i.parent, null);
  assert.deepEqual(Object.keys(i).slice(-3), ['fact', 'since', 'parent'], 'since and parent are appended, so every existing key keeps its place');
});

test('since: the same state applied again keeps since (a re-report from another source, a later git check of the same state)', () => {
  const a = one([fact('task:PROJ-1', 'working', 'lead', T(1)), fact('task:PROJ-1', 'working', 'session', T(2))]);
  assert.equal(a.state, 'working');
  assert.equal(a.at, T(2), 'the item time is the newest record, as before');
  assert.equal(a.since, T(1), 'since is when working began');
  const g = one([fact('task:PROJ-1', 'pushed', 'git', T(1)), fact('task:PROJ-1', 'pushed', 'git', T(3))]);
  assert.equal(g.checked_at, T(3));
  assert.equal(g.since, T(1), 'a later git check of the same state is not a new state');
  const p = one([fact('task:PROJ-1', 'review', 'person', T(1)), fact('task:PROJ-1', 'review', 'person', T(2))]);
  assert.equal(p.since, T(1));
});

test('since: a change of the applied state moves it, also back to an earlier state', () => {
  const f = [fact('task:PROJ-1', 'working', 'lead', T(1)), fact('task:PROJ-1', 'review', 'lead', T(2))];
  assert.equal(one(f).since, T(2));
  assert.equal(one([...f, fact('task:PROJ-1', 'working', 'session', T(3))]).since, T(3));
});

test('since: an unverified claim is noted and does not move it', () => {
  const i = one([fact('task:PROJ-1', 'working', 'lead', T(1)), fact('task:PROJ-1', 'merged', 'session', T(2))]);
  assert.equal(i.state, 'working');
  assert.equal(i.reported, 'merged, not verified');
  assert.equal(i.since, T(1));
});

test('since: a held item keeps it when a later fact is not applied (the item ended; git repeats its last state)', () => {
  const held = one([fact('task:PROJ-1', 'merged', 'git', T(1)), fact('task:PROJ-1', 'working', 'lead', T(2))]);
  assert.equal(held.state, 'merged');
  assert.match(held.later, /not applied: the item ended/);
  assert.equal(held.since, T(1));
  const repeat = one([fact('task:PROJ-1', 'pushed', 'git', T(1)), fact('task:PROJ-1', 'review', 'lead', T(2)), fact('task:PROJ-1', 'pushed', 'git', T(3))]);
  assert.equal(repeat.state, 'review');
  assert.match(repeat.later, /git repeats its last state/);
  assert.equal(repeat.since, T(2));
  const person = one([fact('task:PROJ-1', 'merged', 'git', T(1)), fact('task:PROJ-1', 'working', 'person', T(2))]);
  assert.equal(person.state, 'working', 'a person fact moves an ended item');
  assert.equal(person.since, T(2));
});

test('since: an item shown as unknown (only unverified claims, or an applied unknown) has since null; its first applied state sets it', () => {
  const claims = [fact('task:PROJ-1', 'merged', 'session', T(1))];
  assert.equal(one(claims).state, 'unknown');
  assert.equal(one(claims).since, null);
  assert.equal(one([...claims, fact('task:PROJ-1', 'working', 'lead', T(2))]).since, T(2));
  assert.equal(one([fact('task:PROJ-1', 'working', 'lead', T(1)), fact('task:PROJ-1', 'unknown', 'lead', T(2))]).since, null);
});

test('since and parent: the same facts give the same bytes, whatever order they are given or written in', () => {
  const facts = [
    fact('task:PROJ-1', 'working', 'lead', T(1)), fact('task:PROJ-2', 'open', 'lead', T(1), { parent: 'task:PROJ-1' }),
    fact('task:PROJ-1', 'working', 'session', T(2)), fact('task:PROJ-2', 'merged', 'session', T(3)), fact('task:PROJ-1', 'pushed', 'git', T(4)),
  ];
  assert.deepEqual(foldItems([...facts].reverse()), foldItems(facts));
  const [a, b] = [temp(), temp()];
  try {
    writeFiles(a, facts);
    writeFiles(b, [...facts].reverse());
    foldLedger(a);
    foldLedger(b);
    for (const f of ['state.json', 'state.js']) assert.equal(readFileSync(path.join(a, f), 'utf8'), readFileSync(path.join(b, f), 'utf8'), f);
    const first = readFileSync(path.join(a, 'state.json'), 'utf8');
    foldLedger(a);
    assert.equal(readFileSync(path.join(a, 'state.json'), 'utf8'), first, 'a second fold writes the same bytes');
    const items = JSON.parse(first).items;
    assert.equal(items.find((i) => i.item === 'task:PROJ-2').parent, 'task:PROJ-1');
    assert.equal(items.find((i) => i.item === 'task:PROJ-1').since, T(4));
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('parent: writeFact stores it (null when not given); the fold carries the newest non-null parent of all the item\'s facts', () => {
  const dir = temp();
  try {
    const plain = writeFact(dir, { item: 'task:PROJ-2', state: 'open', source: 'lead', by: 'test' });
    assert.equal(plain.parent, null);
    assert.equal(plain.v, 1);
    const linked = writeFact(dir, { item: 'task:PROJ-2', state: 'working', source: 'lead', by: 'test', parent: 'task:PROJ-1' });
    assert.equal(linked.parent, 'task:PROJ-1');
    const onDisk = JSON.parse(readFileSync(path.join(dir, 'facts', `${linked.id}.json`), 'utf8'));
    assert.equal(onDisk.parent, 'task:PROJ-1');
    assert.deepEqual(Object.keys(onDisk).slice(-2), ['text', 'parent'], 'the new field comes after every existing fact field');
    writeFact(dir, { item: 'task:PROJ-2', state: 'working', source: 'session', by: 'test' });
    const s = foldLedger(dir);
    assert.equal(s.bad.length, 0);
    assert.equal(s.items.find((i) => i.item === 'task:PROJ-2').parent, 'task:PROJ-1', 'a later fact without a parent keeps it (nothing clears it)');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // newest wins, and a parent from a noted claim or from a fact held back as later counts too (a link, never a state)
  assert.equal(one([fact('task:PROJ-2', 'working', 'lead', T(1), { parent: 'task:PROJ-1' }), fact('task:PROJ-2', 'working', 'lead', T(2), { parent: 'task:PROJ-9' })], 'task:PROJ-2').parent, 'task:PROJ-9');
  assert.equal(one([fact('task:PROJ-2', 'merged', 'session', T(1), { parent: 'task:PROJ-1' })], 'task:PROJ-2').parent, 'task:PROJ-1', 'from an unverified claim (state unknown)');
  const held = one([fact('task:PROJ-2', 'merged', 'git', T(1)), fact('task:PROJ-2', 'working', 'lead', T(2), { parent: 'task:PROJ-1' })], 'task:PROJ-2');
  assert.equal(held.state, 'merged');
  assert.equal(held.parent, 'task:PROJ-1', 'from a fact shown as later');
  // a claim that the held rule skips entirely (no reported, no later) still gives its parent
  const skipped = one([fact('task:PROJ-2', 'merged', 'git', T(1)), fact('task:PROJ-2', 'pushed', 'session', T(2), { parent: 'task:PROJ-1' })], 'task:PROJ-2');
  assert.equal(skipped.state, 'merged');
  assert.equal(skipped.reported, null, 'the claim is skipped, not noted');
  assert.equal(skipped.later, null, 'the claim is skipped, not shown as later');
  assert.equal(skipped.since, T(1));
  assert.equal(skipped.parent, 'task:PROJ-1', 'from a claim that the held rule skips');
});

test('parent: writeFact refuses a value that is not an item and the item itself, and writes no file', () => {
  const dir = temp();
  try {
    for (const bad of ['PROJ-1', 'task:', 'Task:PROJ-1', 'task:PROJ 1', '', 12, ['task:PROJ-1'], { item: 'task:PROJ-1' }]) {
      assert.throws(() => writeFact(dir, { item: 'task:PROJ-2', state: 'open', source: 'lead', by: 'test', parent: bad }), /--parent is <type>:<key>/, JSON.stringify(bad));
    }
    assert.throws(() => writeFact(dir, { item: 'task:PROJ-2', state: 'open', source: 'lead', by: 'test', parent: 'task:PROJ-2' }), /never the item itself/);
    let files = [];
    try { files = readdirSync(path.join(dir, 'facts')); } catch { /* never created */ }
    assert.deepEqual(files, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parent: readFacts keeps a fact whose only fault is an invalid parent (its state counts, the fold ignores that parent) and names it in badParent; another fault still sends a fact to bad', () => {
  const dir = temp();
  const home = temp();
  try {
    const good = [fact('task:PROJ-1', 'open', 'lead', T(1)), fact('task:PROJ-2', 'open', 'lead', T(1), { parent: null }), fact('task:PROJ-3', 'open', 'lead', T(1), { parent: 'task:PROJ-1' })];
    delete good[0].parent;
    const linked = fact('task:PROJ-5', 'open', 'lead', T(1), { parent: 'task:PROJ-1' });
    const badParent = [
      ...[['not an item'], [123], [['task:PROJ-1']], [''], ['task:PROJ-4']].map(([p]) => fact('task:PROJ-4', 'working', 'lead', T(2), { parent: p })),
      fact('task:PROJ-5', 'review', 'lead', T(2), { parent: 'not an item' }),
    ];
    const broken = fact('task:PROJ-6', 'working', 'lead', T(2), { parent: 'task:PROJ-1', state: 'no such state' });
    writeFiles(dir, [...good, linked, ...badParent, broken]);
    const r = readFacts(dir);
    assert.deepEqual(r.facts.map((f) => f.id).sort(), [...good, linked, ...badParent].map((f) => f.id).sort(), 'a fact whose only fault is its parent is kept');
    assert.deepEqual(r.badParent.sort(), badParent.map((f) => `${f.id}.json`).sort());
    assert.deepEqual(r.bad, [`${broken.id}.json`], 'any other fault still sends the fact to bad');
    const s = foldLedger(dir);
    assert.deepEqual(s.badParent.sort(), r.badParent);
    const four = s.items.find((i) => i.item === 'task:PROJ-4');
    assert.equal(four.state, 'working', 'its state counts');
    assert.equal(four.since, T(2));
    assert.equal(four.parent, null, 'an invalid parent is ignored, also the item itself');
    const five = s.items.find((i) => i.item === 'task:PROJ-5');
    assert.equal(five.state, 'review');
    assert.equal(five.parent, 'task:PROJ-1', 'an invalid parent never replaces a valid one');
    assert.equal(s.items.find((i) => i.item === 'task:PROJ-3').parent, 'task:PROJ-1');
    assert.equal(s.items.find((i) => i.item === 'task:PROJ-6'), undefined, 'a bad fact folds nothing');
    const cli = run(home, 'ledger-fold', '--ledger', dir);
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stderr, /^1 fact file\(s\) skipped: /m);
    assert.match(cli.stderr, /^6 fact file\(s\) with an invalid parent, parent ignored: /m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('CLI: ledger-add --parent round trip through session-sync.mjs (fact, fold, refusals with exit 2 and no file)', () => {
  const dir = temp();
  const home = temp();
  try {
    const add = run(home, 'ledger-add', '--ledger', dir, '--item', 'task:PROJ-2', '--state', 'working', '--source', 'lead', '--by', 'test', '--parent', 'task:PROJ-1');
    assert.equal(add.status, 0, add.stderr);
    const id = add.stdout.trim().replace(/^added /, '');
    const written = JSON.parse(readFileSync(path.join(dir, 'facts', `${id}.json`), 'utf8'));
    assert.equal(written.parent, 'task:PROJ-1');
    const plain = run(home, 'ledger-add', '--ledger', dir, '--item', 'task:PROJ-1', '--state', 'open', '--source', 'lead', '--by', 'test');
    assert.equal(plain.status, 0, plain.stderr);
    const base = ['ledger-add', '--ledger', dir, '--item', 'task:PROJ-2', '--state', 'working', '--source', 'lead', '--by', 'test'];
    for (const [value, message] of [['task:PROJ-2', /never the item itself/], ['PROJ-1', /--parent is <type>:<key>/]]) {
      const r = run(home, ...base, '--parent', value);
      assert.equal(r.status, 2, value);
      assert.match(r.stderr, message);
    }
    // --parent with no value: parseArgs refuses it. --parent followed by another option: parseArgs takes that option's name as the value
    // (the next word becomes a loose word), and the ITEM rule refuses it, because an option name starts with --.
    const none = run(home, ...base, '--parent');
    assert.equal(none.status, 2);
    assert.match(none.stderr, /--parent needs a value/);
    const next = run(home, ...base, '--parent', '--text', 'hello');
    assert.equal(next.status, 2);
    assert.match(next.stderr, /--parent is <type>:<key>/);
    // the swallowed option is lost: here --by, so the --by check (which runs before the --parent check) refuses first; still exit 2, no file
    const swallowed = run(home, 'ledger-add', '--ledger', dir, '--item', 'task:PROJ-2', '--state', 'working', '--source', 'lead', '--parent', '--by', 'test');
    assert.equal(swallowed.status, 2);
    assert.match(swallowed.stderr, /--by is 1 to 40/);
    assert.equal(readdirSync(path.join(dir, 'facts')).length, 2, 'a refused ledger-add writes no fact');
    const fold = run(home, 'ledger-fold', '--ledger', dir);
    assert.equal(fold.status, 0, fold.stderr);
    const state = JSON.parse(readFileSync(path.join(dir, 'state.json'), 'utf8'));
    const child = state.items.find((i) => i.item === 'task:PROJ-2');
    assert.equal(child.parent, 'task:PROJ-1');
    assert.equal(child.since, written.at);
    assert.equal(state.items.find((i) => i.item === 'task:PROJ-1').parent, null);
    assert.match(readFileSync(path.join(dir, 'state.js'), 'utf8'), /"parent":"task:PROJ-1"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});
