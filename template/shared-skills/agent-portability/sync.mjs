#!/usr/bin/env node
// Plans, and with --apply writes, the projections every agent tool needs. Dry run by default.
// Exit 0: nothing to do, or everything applied. 3: changes planned (dry run) or an item needs the person.
// 1: refused (a file not made by this tool, a file or folder where a link goes, a starter-managed path or a symlinked
// parent); nothing was written.
// 2: usage or read error.
import { existsSync, mkdirSync, realpathSync, renameSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadRegistry, plan, symlinkedParent } from './lib.mjs';
import { TOOLS } from './tools.mjs';

const USER_CONFIG = {
  hermes: [
    'Hermes Agent loads project skills only inside a git repository, after `hermes skills trust`.',
    'For this workspace add its skill folder to ~/.hermes/config.yaml (review it first; this tool writes nothing there):',
    '',
    'skills:',
    '  external_dirs:',
    '    - "WORKSPACE/.agents/skills"',
  ],
  codex: [
    'Codex lists skills within a budget: 2% of the context window, or 8,000 characters when the window is unknown.',
    'If skills go missing from its list, raise the budget in ~/.codex/config.toml (review first; this tool writes nothing there):',
    '',
    '[skills]',
    'max_context_tokens = 10000',
    '',
    'Codex saves an approval as the exact command, so the same kind of command asks again with other arguments.',
    'For a routine you approve often, put it behind one small script and approve that script with a rule file in the rules folder of the Codex home folder',
    'that lists its allowed subcommands. A rule matches every command that starts with the listed words, so list only subcommands that are safe with any arguments.',
    'Use it only for helpers whose listed subcommands only read and change nothing outside the machine (review first; this tool writes nothing there):',
    '',
    'prefix_rule(',
    '    pattern = ["/path/to/your/script", ["status", "list"]],',
    '    decision = "allow",',
    '    justification = "Read-only helper",',
    '    match = ["/path/to/your/script status"],',
    '    not_match = ["/path/to/your/script delete"],',
    ')',
  ],
  opencode: [
    'OpenCode reads both .claude/skills and .agents/skills; the .agents copy wins by name.',
    'To skip the duplicate scan, start OpenCode with this variable set:',
    '',
    'OPENCODE_DISABLE_CLAUDE_CODE_SKILLS=1',
  ],
  'gemini-cli': [
    'Gemini CLI reads AGENTS.md only when its project settings name it. This tool never touches that file.',
    'File:',
    '  WORKSPACE/.gemini/settings.json',
    'JSON it needs (merge the context key into any content already there):',
    '',
    '{ "context": { "fileName": ["AGENTS.md"] } }',
  ],
};

export function runSync(ws, { apply = false, prune = false, registryFile } = {}) {
  const reg = loadRegistry(ws, registryFile);
  const { actions } = plan(ws, reg, TOOLS, { prune });
  const changes = actions.filter((a) => ['write', 'symlink', 'delete'].includes(a.kind));
  const refused = actions.filter((a) => a.kind === 'conflict' && a.level === 'refuse');
  const person = actions.filter((a) => a.level === 'person' || a.kind === 'stale');
  const done = [];
  if (apply && refused.length === 0) {
    for (const a of changes) {
      const full = path.join(ws, a.path);
      if (symlinkedParent(ws, a.path)) throw new Error(`a parent of ${a.path} became a symlink during the run`);
      if (a.kind === 'write') {
        mkdirSync(path.dirname(full), { recursive: true });
        const tmp = `${full}.agent-portability-${process.pid}.tmp`;
        writeFileSync(tmp, a.content, { flag: 'wx' });
        renameSync(tmp, full);
      } else if (a.kind === 'symlink') {
        mkdirSync(path.dirname(full), { recursive: true });
        symlinkSync(a.target, full, 'dir');
      } else if (a.kind === 'delete') {
        unlinkSync(full);
      }
      done.push(a);
    }
  }
  const exit = refused.length ? 1 : apply ? (person.length ? 3 : 0) : (changes.length || person.length ? 3 : 0);
  return { workspace: ws, apply, actions, changes, refused, person, done, exit };
}

function printHuman(r) {
  const lines = [`agent-portability sync (${r.apply ? 'apply' : 'dry run'}): ${r.workspace}`];
  const label = { write: 'write', symlink: 'link ', delete: 'delete', conflict: 'STOP ', stale: 'stale', setting: 'PERSON' };
  for (const a of r.actions) lines.push(`${label[a.kind] ?? a.kind} ${a.path}${a.target ? ` -> ${a.target}` : ''}  (${a.reason})`);
  if (!r.actions.length) lines.push('nothing to do');
  if (r.refused.length) lines.push(`refused: ${r.refused.length} item(s); nothing was written`);
  else if (r.apply) lines.push(`applied: ${r.done.length} change(s)`);
  else if (r.changes.length) lines.push(`planned: ${r.changes.length} change(s); run again with --apply to write them`);
  if (r.person.length) lines.push(`for the person: ${r.person.length} item(s) above`);
  lines.push(`exit ${r.exit}`);
  return lines.join('\n');
}

function usage(msg) {
  if (msg) console.error(`sync: ${msg}`);
  console.error('usage: node sync.mjs --workspace <dir> [--apply] [--prune] [--json] [--registry <file>]\n       node sync.mjs --workspace <dir> --print-user-config <hermes|codex|opencode|gemini-cli>');
  return 2;
}

export function main(argv) {
  const args = { apply: false, prune: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--workspace') args.ws = argv[(i += 1)];
    else if (a === '--apply') args.apply = true;
    else if (a === '--prune') args.prune = true;
    else if (a === '--json') args.json = true;
    else if (a === '--registry') args.registry = argv[(i += 1)];
    else if (a === '--print-user-config') args.print = argv[(i += 1)];
    else return usage(`unknown option ${a}`);
  }
  if (!args.ws) return usage('--workspace is required');
  const ws = path.resolve(args.ws);
  if (!existsSync(ws) || !statSync(ws).isDirectory()) return usage(`not a folder: ${ws}`);
  if (args.print) {
    const text = USER_CONFIG[args.print];
    if (!text) return usage(`no user setting for ${args.print}`);
    console.log(text.join('\n').replaceAll('WORKSPACE', ws));
    return 0;
  }
  let result;
  try {
    result = runSync(ws, { apply: args.apply, prune: args.prune, registryFile: args.registry });
  } catch (error) {
    console.error(`sync: ${error.message}`);
    return 2;
  }
  if (args.json) {
    const slim = { ...result, actions: result.actions.map(({ content, ...rest }) => rest) };
    delete slim.changes; delete slim.refused; delete slim.person; delete slim.done;
    console.log(JSON.stringify(slim, null, 2));
  } else console.log(printHuman(result));
  return result.exit;
}

// Run as a script also when started through a symlink (for example the .claude/skills projection).
if (process.argv[1] && [process.argv[1], realpathSync(process.argv[1])].some((file) => import.meta.url === pathToFileURL(file).href)) process.exitCode = main(process.argv.slice(2));
