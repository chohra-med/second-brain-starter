import assert from 'node:assert/strict';
import test from 'node:test';
import {link, mkdtemp, mkdir, writeFile, rm, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {planContext} from '../tools/context-plan.mjs';

test('plans only indexed projects and reports newest three entries', async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'brain-context-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  async function make(relative,text) {
    const file=path.join(root,relative);
    await mkdir(path.dirname(file),{recursive:true});
    await writeFile(file,text);
  }
  await make('00-Meta/Profile.md','# Profile');
  await make('01-Projects/Index.md','| Project | Record map |\n| --- | --- |\n| One | [One](One/README.md) |\n| Two | [Two](Two/README.md) |\n');
  await make('01-Projects/One/README.md','# Map');
  await make('01-Projects/One/progress.md','# Progress\n' + Array.from({length:5},(_,i)=>'## 2026-01-0'+(i+1)+'\nEntry\n').join(''));
  await symlink(path.join(root,'01-Projects/One'),path.join(root,'01-Projects/Two'),'dir');
  const results=await planContext(root,['One']);
  assert.equal(results.shared[0].relativePath,'00-Meta/Profile.md');
  assert.equal(results.projects[0].records.find(r=>r.read==='newest-three').startLine,6);
  await assert.rejects(planContext(root,['Two']),/regular path/);
  await assert.rejects(planContext(root,['One','Missing']),/absent from index/);
  await assert.rejects(planContext(root,['../Other']),/distinct project/);
});


test('keeps applicable Harness owners and orders dated spans across selected projects', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'brain-context-two-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  async function make(relative, text) {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), {recursive: true});
    await writeFile(file, text);
  }
  await make('01-Projects/Index.md', '| Project | Record map |\n| --- | --- |\n| A | [A](A/README.md) |\n| B | [B](B/README.md) |\n| C | [C](C/README.md) |\n');
  await make('01-Projects/A/README.md', 'Project A');
  await make('01-Projects/B/README.md', 'Project B');
  await make('01-Projects/A/CLAUDE.md', '@AGENTS.md');
  await make('01-Projects/A/AGENTS.md', 'Local scope');
  await make('01-Projects/A/SPEC-HARNESS.md', 'Harness rule');
  await make('01-Projects/A/.claude/commands/sdd.md', 'Harness route');
  await make('01-Projects/A/progress.md', '## 2026-12-14\nA\n## 2026-12-02\nB\n## 2026-12-13\nC\n## 2026-12-12\nD\n');
  const result = await planContext(root, ['A', 'B']);
  assert.deepEqual(result.projects.map(({name}) => name), ['A', 'B']);
  const records = result.projects[0].records;
  assert.ok(records.some(row => row.relativePath.endsWith('/SPEC-HARNESS.md')));
  assert.ok(records.some(row => row.relativePath.endsWith('/.claude/commands/sdd.md')));
  const progress = records.find(row => row.relativePath.endsWith('/progress.md'));
  assert.deepEqual(progress.spans.map(({startLine}) => startLine), [1, 5, 7]);
  assert.equal(progress.startLine, undefined);
  await rm(path.join(root, '01-Projects/A/AGENTS.md'));
  await assert.rejects(planContext(root, ['A']), /Required AGENTS.md/);
});

test('selected scope refuses a file linked to an unselected project', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'brain-context-link-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const projects = path.join(root, '01-Projects');
  await mkdir(path.join(projects, 'A'), {recursive: true});
  await mkdir(path.join(projects, 'B'));
  await writeFile(path.join(projects, 'Index.md'), '| Project | Record map |\n| --- | --- |\n| A | [A](A/README.md) |\n| B | [B](B/README.md) |\n');
  await writeFile(path.join(projects, 'A', 'README.md'), 'Selected project');
  const selected = path.join(projects, 'A', 'Decisions.md');
  const unselected = path.join(projects, 'B', 'Decisions.md');
  await writeFile(unselected, 'Unselected canary');
  await link(unselected, selected);
  await assert.rejects(planContext(root, ['A']), /regular path/);
  await rm(selected);
  await writeFile(selected, 'Selected decisions');
  const plan = await planContext(root, ['A']);
  assert.ok(plan.projects[0].records.some(record => record.relativePath.endsWith('/A/Decisions.md')));
  assert.ok(plan.projects[0].records.every(record => record.relativePath.startsWith('01-Projects/A/')));
});

test('only a row in the project index can register a project', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'brain-context-index-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const projects = path.join(root, '01-Projects');
  for (const name of ['A', 'Comment', 'Outside', 'Fenced']) {
    await mkdir(path.join(projects, name), {recursive: true});
    await writeFile(path.join(projects, name, 'README.md'), name);
  }
  await writeFile(path.join(projects, 'Index.md'), [
    '| Project | Record map | Source location | Status |',
    '| --- | --- | --- | --- |',
    '| A | [A](A/README.md) | [Outside](Outside/README.md) | Active |',
    '<!-- template [Map](Comment/README.md) -->',
    '',
    '```md',
    '| Project | Record map | Source location | Status |',
    '| --- | --- | --- | --- |',
    '| Fenced | [Fenced](Fenced/README.md) | none | Active |',
    '```',
  ].join('\n'));
  for (const name of ['Comment', 'Outside', 'Fenced']) {
    await assert.rejects(planContext(root, [name]), /absent from index/);
  }
  assert.equal((await planContext(root, ['A'])).projects[0].name, 'A');
});

test('escaped pipes preserve the project index column boundaries', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'brain-context-index-pipe-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const projects = path.join(root, '01-Projects');
  for (const name of ['OnCall', 'Even', 'LabelOnly', 'SourceOnly', 'BrokenRow']) {
    await mkdir(path.join(projects, name), {recursive: true});
    await writeFile(path.join(projects, name, 'README.md'), name);
  }
  await writeFile(path.join(projects, 'Index.md'), [
    '| Project | Record map | Source location | Status |',
    '| --- | --- | --- | --- |',
    String.raw`| Orchard \| On-call | [Map \| schedule](OnCall/README.md) | [Source](SourceOnly/README.md) | Active |`,
    String.raw`| Shift \\| [Map](Even/README.md) | none | Active |`,
    String.raw`| Shortcut \| [Map](LabelOnly/README.md) | no record | none | Active |`,
    String.raw`| Incomplete | [Map](BrokenRow/README.md) | none | Active \|`,
  ].join('\n'));

  await t.test('registered rows retain their record-map link', async () => {
    const plan = await planContext(root, ['OnCall', 'Even']);
    assert.deepEqual(plan.projects.map(project => project.name), ['OnCall', 'Even']);
    assert.deepEqual(plan.projects[0].records.map(record => record.relativePath), ['01-Projects/OnCall/README.md']);
    await assert.rejects(planContext(root, ['OnCall', 'OnCall']), /distinct project/);
  });
  for (const name of ['LabelOnly', 'SourceOnly', 'BrokenRow']) {
    await t.test(`rejects ${name} outside the record-map column or a complete row`, async () => {
      await assert.rejects(planContext(root, [name]), /absent from index/);
    });
  }
});

test('only complete rows in a supported index table grant project membership', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'brain-context-index-width-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const projects = path.join(root, '01-Projects');
  for (const name of ['Valid', 'Short', 'Extra', 'Other']) {
    await mkdir(path.join(projects, name), {recursive: true});
    await writeFile(path.join(projects, name, 'README.md'), name);
  }
  const narrow = '| Project | Record map |';
  const wide = '| Project | Record map | Source location | Status |';
  const two = '| --- | --- |';
  const four = '| --- | :--- | ---: | :---: |';
  const narrowRow = '| Valid | [Map](Valid/README.md) |';
  const wideRow = String.raw`| Orchard \| On-call | [Map \| schedule](Valid/README.md) | none | Active |`;
  const writeIndex = lines => writeFile(path.join(projects, 'Index.md'), lines.join('\n') + '\n');
  const acceptsValid = async () => {
    const plan = await planContext(root, ['Valid']);
    assert.deepEqual(plan.projects.map(project => project.name), ['Valid']);
  };
  const denies = name => assert.rejects(planContext(root, [name]), /absent from index/);

  for (const [label, header, separator, row] of [
    ['short separator', wide, two, wideRow],
    ['extra separator cells', narrow, four, narrowRow],
    ['unsupported header', '| Project | Record map | Source location |', '| --- | --- | --- |',
      '| Valid | [Map](Valid/README.md) | none |'],
  ]) {
    await t.test(`rejects a table with ${label}`, async () => {
      await writeIndex([header, separator, row]);
      await denies('Valid');
    });
  }
  await t.test('rejects short registration rows in a four-cell table', async () => {
    await writeIndex([wide, four, '| Short | [Map](Short/README.md) |', wideRow]);
    await acceptsValid();
    await denies('Short');
  });
  await t.test('rejects extra registration cells and preserves a valid two-cell table', async () => {
    await writeIndex([narrow, two, '| Extra | [Map](Extra/README.md) | none |', narrowRow]);
    await acceptsValid();
    await denies('Extra');
  });
  await t.test('does not register links from adjacent ordinary tables', async () => {
    const unrelated = '| Caption | Evidence | Source | Status |';
    const otherRow = '| Other | [Map](Other/README.md) | none | Active |';
    await writeIndex([unrelated, four, otherRow, wide, four, wideRow, unrelated, four, otherRow]);
    await acceptsValid();
    await denies('Other');
  });
});
