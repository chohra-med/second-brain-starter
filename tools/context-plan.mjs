#!/usr/bin/env node
import {createHash} from 'node:crypto';
import {lstat, open, realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const workspaceRoute = [
  '00-Meta/AGENTS.md', '00-Meta/Profile.md', '00-Meta/Word-Map.md',
  '00-Meta/Decisions.md', '00-Meta/Working-Agreement.md',
];
const projectRoute = [
  'CLAUDE.md', 'AGENTS.md', 'SPEC-HARNESS.md', 'RULES.md', 'CONTRIBUTING.md',
  '.claude/commands/sdd.md', 'README.md', 'FACTS.md', 'roadmap.md', 'Decisions.md', 'progress.md',
];
const namePattern = /^[A-Za-z0-9][A-Za-z0-9_. -]{0,100}$/;
const LIMIT = 2 * 1024 * 1024;

async function readRecord(root, relative, required = false) {
  let target = root;
  const parts = relative.split('/');
  try {
    for (const [index, segment] of parts.entries()) {
      target = path.join(target, segment);
      const entry = await lstat(target);
      if (entry.isSymbolicLink()
          || (index < parts.length - 1 ? !entry.isDirectory() : !entry.isFile() || entry.nlink !== 1)) {
        throw new Error('Expected regular path at ' + relative);
      }
    }
    const resolved = await realpath(target);
    if (path.relative(root,resolved) !== parts.join(path.sep)) throw new Error('Record left its expected path');
    const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const current = await handle.stat({bigint: true});
      if (!current.isFile() || current.nlink !== 1n || current.size > BigInt(LIMIT)) {
        throw new Error('Record exceeds the context plan limits at ' + relative);
      }
      const buffer = Buffer.alloc(Number(current.size) + 1);
      const {bytesRead} = await handle.read(buffer, 0, buffer.length, 0);
      const observed = await lstat(target, {bigint: true});
      const stamp = ['dev', 'ino', 'size', 'mode', 'mtimeNs', 'ctimeNs', 'nlink'];
      if (BigInt(bytesRead) !== current.size || stamp.some(key => observed[key] !== current[key])
          || await realpath(target) !== resolved) {
        throw new Error('Record changed while it was read at ' + relative);
      }
      return buffer.subarray(0,bytesRead);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (!required && error.code === 'ENOENT') return null;
    throw error;
  }
}

function describe(name, content) {
  if (content === null) return null;
  const result = {
    relativePath: name,
    bytes: content.length,
    sha256: createHash('sha256').update(content).digest('hex'),
    read: 'full',
  };
  if (name.endsWith('/progress.md')) {
    const lines = content.toString('utf8').split('\n');
    const headings = lines.flatMap((line, index) => line.startsWith('## ') ? [{line, index}] : []);
    const entries = headings.flatMap(({line, index}, position) => {
      const match = /^## (\d{4}-\d\d-\d\d)\b/.exec(line);
      const end = headings[position + 1]?.index ?? lines.length;
      return match ? [{date: match[1], startLine: index + 1, endLine: end}] : [];
    });
    const newest = entries.sort((a, b) => b.date.localeCompare(a.date) || b.startLine - a.startLine)
      .slice(0, 3).sort((a, b) => a.startLine - b.startLine);
    if (newest.length) {
      result.read = 'newest-three';
      result.spans = newest.map(({startLine, endLine}) => ({startLine, endLine}));
      if (newest.every((span, index) => !index || newest[index - 1].endLine + 1 === span.startLine)) {
        result.startLine = newest[0].startLine;
      }
    }
  }
  return result;
}

function tableCells(line) {
  const row = /^ {0,3}(\|.*\|)\s*$/.exec(line)?.[1];
  if (!row) return null;
  const cells = [];
  let start = 1;
  let escaped = false;
  for (let index = 1; index < row.length; index++) {
    const character = row[index];
    if (character === '|' && !escaped) {
      cells.push(row.slice(start, index).trim());
      start = index + 1;
    }
    escaped = character === '\\' && !escaped;
  }
  // An escaped final pipe belongs to the cell, so the row has no closing delimiter.
  return start === row.length ? cells : null;
}

function indexedProjects(index) {
  const names = new Set();
  const isSeparator = cells => cells?.length && cells.every(cell => /^:?-{3,}:?$/.test(cell));
  let width = 0;
  let fence = '';
  const markdown = index.toString('utf8').replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const lines = markdown.split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = '';
      if (width) break;
      continue;
    }
    if (fence) continue;
    const cells = tableCells(line);
    const next = tableCells(lines[index + 1] ?? '');
    if (width) {
      // The next table's header and separator cannot be project registrations.
      if (!cells || isSeparator(cells) || isSeparator(next)) break;
      if (cells.length !== width) continue;
      const record = /^\[[^\]]+\]\(([^/#()]+)\/README\.md\)$/.exec(cells[1] ?? '');
      if (record && namePattern.test(record[1])) names.add(record[1]);
      continue;
    }
    if (cells?.[0] === 'Project' && cells[1] === 'Record map'
        && (cells.length === 2 || (cells.length === 4 && cells[2] === 'Source location' && cells[3] === 'Status'))
        && isSeparator(next) && next.length === cells.length) {
      width = cells.length;
      index++;
    }
  }
  return names;
}

export async function planContext(target, projects) {
  if (!path.isAbsolute(target)) throw new Error('Supply an absolute workspace directory');
  if (!projects.length || new Set(projects).size !== projects.length || projects.some(name => !namePattern.test(name))) {
    throw new Error('Supply one or more distinct project folder names');
  }
  const root = await realpath(target);
  const index = await readRecord(root, '01-Projects/Index.md', true);
  const names = indexedProjects(index);
  for (const name of projects) if (!names.has(name)) throw new Error('Project absent from index: '+name);
  const collect = async list => (await Promise.all(list.map(async name=>describe(name, await readRecord(root,name))))).filter(Boolean);
  const shared = await collect(workspaceRoute);
  return {
    shared,
    projects: await Promise.all(projects.map(async name=>{
      const prefix = '01-Projects/' + name + '/';
      const inputs = new Map();
      for (const leaf of projectRoute) inputs.set(leaf, await readRecord(root, prefix + leaf, leaf === 'README.md'));
      if (inputs.get('CLAUDE.md')?.toString('utf8').split(/\r?\n/).some(line =>
        ['@AGENTS.md', '@./AGENTS.md'].includes(line.trim())) && !inputs.get('AGENTS.md')) {
        throw new Error('Required AGENTS.md is absent for ' + name);
      }
      return {name, records: [...inputs].map(([leaf, value]) => describe(prefix + leaf, value)).filter(Boolean)};
    })),
    reminder: 'The workspace route and original project records govern all instructions. Read applicable project and source rules separately.',
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [, , target, ...names] = process.argv;
  try {
    if (!target || !names.length) throw new Error('Use node tools/context-plan.mjs /absolute/workspace Project [Project …]');
    process.stdout.write(JSON.stringify(await planContext(target, names), null, 2) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 2;
  }
}

