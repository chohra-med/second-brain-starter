#!/usr/bin/env node
// Read-only portability check. Exit 0: all pass. 3: only REVIEW items. 1: at least one FAIL. 2: usage or read error.
import { existsSync, realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  NAME_RE, commandSkill, exceptionFor, excludedNames, geminiSettingsOk, generatedFiles, isGitWorkspace, isProtected, isShimEntry, listFiles,
  loadAdapters, loadManaged, loadRegistry, parseFrontMatter, plan, readText, realOrNull, scanRoot, treeHash,
} from './lib.mjs';
import { TOOLS } from './tools.mjs';

const CLAUDE_ONLY = [
  /AskUserQuestion/, /\bArtifactData\b/, /\bArtifactComments\b/, /\bArtifact tool\b/, /claude-in-chrome/, /--chrome\b/,
  /subagent_type/, /\bSendMessage\b/, /CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS/, /\bAgent tool\b/, /\bTeamCreate\b/,
];
const FALLBACK = /unavailable|not available|report it|report that|stop and report|examples, not requirements|if the host|has no Artifact/i;

export function runCheck(ws, { registryFile, includeUser = false, toolFilter = null, tools = TOOLS } = {}) {
  const reg = loadRegistry(ws, registryFile);
  const findings = [];
  const add = (id, level, subject, message, tool = null) => findings.push({ id, level, subject, message, tool });
  const excluded = excludedNames(reg);
  const adapters = loadAdapters(ws);
  const managed = loadManaged(ws);
  const selected = toolFilter ? tools.filter((t) => t.id === toolFilter) : tools;
  const wsReal = realOrNull(ws) ?? ws;
  const allowedRoots = [wsReal, ...reg.allowedSymlinkRoots.map((r) => realOrNull(r) ?? r)];
  const { actions, shimNames, commands } = plan(ws, reg, tools);
  // Current shims, and a shim left over from a command that is gone (P6 lists it as stale until it is pruned).
  const shimSet = new Set([...shimNames.values(), ...scanRoot(ws, '.agents/skills', 1).filter(isShimEntry).map((e) => e.name)]);

  // Every skill folder any tool might read in this workspace.
  const roots = [...new Set(tools.flatMap((t) => t.skills.roots))];
  const entries = roots.flatMap((root) => scanRoot(ws, root)).filter((e) => !excluded.has(e.name));
  const names = [...new Set(entries.map((e) => e.name))].sort();

  // P1 front matter, and P3 symlinks, per entry.
  const checkedReal = new Set();
  for (const e of entries) {
    if (e.isLink) {
      if (e.broken) { add('P3', 'FAIL', e.rel, `broken symlink (${e.linkText})`); continue; }
      if (!allowedRoots.some((r) => e.real === r || e.real.startsWith(`${r}${path.sep}`))) add('P3', 'FAIL', e.rel, `symlink leaves the workspace and the allowed roots: ${e.real}`);
    }
    if (!e.hasSkill || checkedReal.has(e.real)) continue;
    checkedReal.add(e.real);
    const fm = parseFrontMatter(readText(path.join(e.real, 'SKILL.md')));
    for (const err of fm.errors) add('P1', 'FAIL', e.rel, err);
    const { name, description } = fm.fields;
    if (name !== e.name) add('P1', 'FAIL', e.rel, `name "${name ?? ''}" differs from the folder name`);
    else if (!NAME_RE.test(name) || name.length > 64) add('P1', 'FAIL', e.rel, 'name is not lowercase kebab case of 64 characters or fewer');
    if (typeof description !== 'string' || description.length === 0) add('P1', 'FAIL', e.rel, 'no description');
    else if (description.length > 1024) add('P1', 'FAIL', e.rel, `description has ${description.length} characters (most 1,024)`);
    for (const f of listFiles(e.real)) {
      if (!f.isLink) continue;
      const target = realOrNull(f.full);
      if (!target) add('P3', 'FAIL', `${e.rel}/${f.rel}`, 'broken symlink inside a skill');
      else if (!allowedRoots.some((r) => target.startsWith(`${r}${path.sep}`))) add('P3', 'FAIL', `${e.rel}/${f.rel}`, 'symlink inside a skill leaves the workspace');
    }
  }

  // P2 shapes of the .agents / .claude pair.
  const agents = new Map(scanRoot(ws, '.agents/skills', 1).map((e) => [e.name, e]));
  const claude = new Map(scanRoot(ws, '.claude/skills', 1).map((e) => [e.name, e]));
  const shapes = {};
  for (const name of [...new Set([...agents.keys(), ...claude.keys()])].sort()) {
    if (excluded.has(name)) continue;
    const a = agents.get(name);
    const c = claude.get(name);
    const ex = exceptionFor(reg, name);
    let shape = null;
    if (shimSet.has(name)) shape = 'command-shim';
    else if (a && c) {
      if (a.real && c.real && a.real === c.real) shape = c.isLink ? 'S2 (.agents owner, Claude symlink)' : 'S2r (.claude owner, .agents symlink)';
      else if (c.isLink || a.isLink) add('P2', 'FAIL', name, 'a symlink in one folder does not point to the other folder\'s owner');
      else if (treeHash(a.real) === treeHash(c.real)) shape = 'S1 (byte-equal copies)';
      else {
        const m = adapters.get(name);
        const wrapper = path.join(a.real, 'SKILL.md');
        const link = `../../../.claude/skills/${name}/SKILL.md`;
        const files = listFiles(a.real).map((f) => f.rel);
        if (!m) add('P2', 'FAIL', name, 'the two copies differ and .skill-sync/adapters.json has no mapping for them');
        else if (files.length !== 1 || files[0] !== 'SKILL.md') add('P2', 'FAIL', name, `wrapper folder must hold only SKILL.md (has ${files.join(', ')})`);
        else if (!readText(wrapper).includes(link) || !existsSync(path.resolve(path.dirname(wrapper), link))) add('P2', 'FAIL', name, 'wrapper does not link to its .claude owner, or the link does not resolve');
        else {
          shape = 'S3 (.claude owner, .agents wrapper)';
          // A tool that reads only .agents/skills chooses the skill by the wrapper's description, so it should equal the owner's.
          const wrapperDescription = parseFrontMatter(readText(wrapper)).fields.description;
          const ownerDescription = parseFrontMatter(readText(path.join(c.real, 'SKILL.md'))).fields.description;
          if (typeof wrapperDescription === 'string' && typeof ownerDescription === 'string' && wrapperDescription.trim() !== ownerDescription.trim()) {
            add('P2', 'REVIEW', name, 'wrapper description differs from its owner\'s; a tool that reads only .agents/skills chooses the skill by the wrapper text');
          }
        }
      }
    } else if (ex) shape = `exception (${(ex.projections ?? []).join(', ')})`;
    else if (a) add('P2', 'FAIL', name, 'no Claude Code projection; run sync to add the symlink');
    else add('P2', 'FAIL', name, 'not in .agents/skills, so Codex, Gemini CLI, Antigravity, Cursor and Copilot do not see it; run sync');
    if (shape) shapes[name] = shape;
  }

  // P4 discovery simulation per tool.
  const git = isGitWorkspace(ws);
  const matrix = {};
  for (const tool of selected) {
    const row = { OK: 0, MISSING: [], UNKNOWN: [], BY_DESIGN: [], notes: [] };
    const s = tool.skills;
    if (s.outsideGit === 'none' && !git) row.notes.push(`project skills load only inside a git repository; needs the user setting ${s.userSetting}`);
    if (s.outsideGit === 'unknown' && !git) row.notes.push('project skill discovery outside a git repository is not documented');
    for (const name of names) {
      const own = entries.filter((e) => e.name === name && s.roots.includes(e.root) && e.hasSkill);
      let status = 'MISSING';
      for (const e of own) {
        const depthOk = e.depth <= s.depth;
        const depthKnown = depthOk || s.depthVerified !== false;
        const linkOk = !e.isLink || s.followsSymlinks === true;
        const linkKnown = !e.isLink || s.followsSymlinks !== null;
        if (depthOk && linkOk) { status = 'OK'; break; }
        if (!depthKnown || !linkKnown) status = 'UNKNOWN';
      }
      const ex = exceptionFor(reg, name);
      if (status === 'MISSING' && own.length === 0 && (ex || (shimSet.has(name) && tool.commands.kind === 'native'))) { row.BY_DESIGN.push(name); continue; }
      if (status === 'OK') row.OK += 1; else row[status].push(name);
    }
    if (s.outsideGit === 'none' && !git) row.needsSetting = s.userSetting;
    for (const name of row.MISSING) add('P4', 'FAIL', name, `${tool.label} cannot load it (rules in tools.mjs)`, tool.id);
    if (row.UNKNOWN.length) add('P4', 'REVIEW', row.UNKNOWN.join(', '), `${tool.label}: reachable only through an undocumented rule (symlink or depth)`, tool.id);
    for (const note of row.notes) add('P4', 'REVIEW', tool.label, note, tool.id);
    matrix[tool.id] = { label: tool.label, skills: row };
  }

  // P5 commands, P6 generated files.
  const rulesPath = path.join(ws, reg.rules.file);
  const rulesText = existsSync(rulesPath) ? readText(rulesPath) : '';
  const held = new Map(reg.commands.exclude.map((c) => [c.name, c.reason]));
  for (const cmd of commands) {
    if (!cmd.description) add('P5', 'FAIL', cmd.rel, 'no description in front matter');
    if (!rulesText.includes(`\`${cmd.name}\``)) add('P5', 'FAIL', cmd.rel, `${reg.rules.file} has no route line naming \`${cmd.name}\``);
    if (held.has(cmd.name)) add('P5', 'REVIEW', cmd.name, `adapters held: ${held.get(cmd.name)}`);
  }
  for (const act of actions) {
    if (act.kind === 'write') add('P6', 'FAIL', act.path, `missing or out of date (${act.reason}); run sync`);
    if (act.kind === 'symlink') add('P6', 'FAIL', act.path, `missing projection (${act.reason}); run sync`);
    if (act.kind === 'stale') add('P6', 'REVIEW', act.path, act.reason);
    if (act.kind === 'conflict') add(act.reason === 'starter-managed path' ? 'P10' : 'P6', act.level === 'refuse' ? 'FAIL' : 'REVIEW', act.path, act.reason);
  }
  for (const rel of generatedFiles(ws, tools)) {
    const m = readText(path.join(ws, rel)).match(/from (\S+) sha256 ([0-9a-f]{64})/);
    if (m && !existsSync(path.join(ws, m[1]))) add('P6', 'REVIEW', rel, `its owner ${m[1]} is gone`);
  }
  for (const tool of selected) {
    const cmdRow = { native: 0, adapter: 0, skill: 0, routeOnly: [] };
    for (const cmd of commands) {
      if (tool.commands.kind === 'native') { cmdRow.native += 1; continue; }
      if (tool.commands.kind === 'adapter' && existsSync(path.join(ws, tool.commands.dir, `${cmd.name}${tool.commands.ext}`))) { cmdRow.adapter += 1; continue; }
      const skill = commandSkill(cmd, shimNames);
      if (skill && matrix[tool.id] && !matrix[tool.id].skills.MISSING.includes(skill) && entries.some((e) => e.name === skill)) { cmdRow.skill += 1; continue; }
      cmdRow.routeOnly.push(cmd.name);
    }
    if (matrix[tool.id]) matrix[tool.id].commands = cmdRow;
  }

  // P7 rules.
  const claudePath = path.join(ws, reg.rules.claudeFile);
  if (!existsSync(rulesPath)) add('P7', 'FAIL', reg.rules.file, 'missing');
  else {
    const bytes = statSync(rulesPath).size;
    if (bytes > reg.rules.maxBytes) add('P7', 'FAIL', reg.rules.file, `${bytes} bytes; Antigravity truncates above ${reg.rules.maxBytes}`);
    else if (bytes > reg.rules.reviewBytes) add('P7', 'REVIEW', reg.rules.file, `${bytes} bytes; keep it under ${reg.rules.reviewBytes}`);
    for (const text of reg.rules.requiredText) if (!rulesText.includes(text)) add('P7', 'FAIL', reg.rules.file, `required text missing: "${text}"`);
    for (const m of rulesText.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const clean = decodeURIComponent(target.split('#')[0]);
      if (clean && !existsSync(path.resolve(path.dirname(rulesPath), clean))) add('P7', 'FAIL', reg.rules.file, `link does not resolve: ${target}`);
    }
  }
  const claudeImports = existsSync(claudePath) && readText(claudePath).includes(`@${reg.rules.file}`);
  if (!claudeImports) add('P7', 'FAIL', reg.rules.claudeFile, `does not import @${reg.rules.file}`);
  for (const tool of selected) {
    const r = tool.rules;
    let reach = true;
    let why = '';
    if (tool.id === 'claude-code') { reach = claudeImports; why = reach ? 'CLAUDE.md imports it' : 'CLAUDE.md does not import it'; }
    else if (r.setting) { reach = geminiSettingsOk(path.join(ws, r.setting.file), reg.rules.file); why = reach ? 'its project setting names it' : 'needs one project setting the person adds'; }
    else if (!r.reads.includes(reg.rules.file)) { reach = false; why = `reads ${r.reads.join(', ')}`; }
    else {
      const shadow = (r.shadowedBy ?? []).find((f) => existsSync(path.join(ws, f)));
      if (shadow) { reach = false; why = `${shadow} replaces it`; } else why = 'read natively';
      if (r.maxBytes && existsSync(rulesPath) && statSync(rulesPath).size > r.maxBytes) { reach = false; why = `over ${r.maxBytes} bytes`; }
    }
    if (!reach) add('P7', r.setting ? 'REVIEW' : 'FAIL', reg.rules.file, `${tool.label} does not reach it: ${why}`, tool.id);
    if (matrix[tool.id]) matrix[tool.id].rules = reach ? `yes (${why})` : `NO (${why})`;
  }

  // P8 Claude-only features without a fallback sentence.
  const owners = new Map();
  for (const name of names) {
    const c = claude.get(name);
    const a = agents.get(name);
    const ownerEntry = (c && c.hasSkill ? c : a);
    if (!ownerEntry?.hasSkill) continue;
    const ownerFile = path.join(ownerEntry.real, 'SKILL.md');
    const wrapper = a && a.real && c && a.real !== c.real ? path.join(a.real, 'SKILL.md') : null;
    owners.set(name, { ownerFile, wrapper, rel: path.relative(ws, path.join(ownerEntry.full, 'SKILL.md')).split(path.sep).join('/') });
  }
  for (const [, o] of owners) {
    const text = readText(o.ownerFile);
    const hits = CLAUDE_ONLY.filter((re) => re.test(text)).map((re) => re.source.replace(/\\b/g, ''));
    if (!hits.length) continue;
    const ok = FALLBACK.test(text) || (o.wrapper && existsSync(o.wrapper) && FALLBACK.test(readText(o.wrapper)));
    if (!ok) add('P8', 'REVIEW', o.rel, `names ${hits.join(', ')} without a fallback sentence for other tools`);
  }
  for (const cmd of commands) {
    const hits = CLAUDE_ONLY.filter((re) => re.test(cmd.text)).map((re) => re.source.replace(/\\b/g, ''));
    if (!hits.length) continue;
    const routeLine = rulesText.split('\n').find((l) => l.includes(`\`${cmd.name}\``)) ?? '';
    if (!FALLBACK.test(cmd.text) && !FALLBACK.test(routeLine)) add('P8', 'REVIEW', cmd.rel, `names ${hits.join(', ')} without a fallback sentence for other tools`);
  }

  // P9 listing budget.
  for (const tool of selected) {
    if (!tool.budget?.listChars) continue;
    const seen = new Map();
    const rootsToRead = [...tool.skills.roots.map((r) => path.join(ws, r)), ...(includeUser ? tool.skills.userRoots.map((r) => r.replace(/^~/, os.homedir())) : [])];
    for (const base of rootsToRead) {
      for (const e of scanRoot(path.dirname(base), path.basename(base), 1)) {
        if (!e.hasSkill || seen.has(e.name) || excluded.has(e.name)) continue;
        const fm = parseFrontMatter(readText(path.join(e.real, 'SKILL.md')));
        seen.set(e.name, e.name.length + String(fm.fields.description ?? '').length);
      }
    }
    const total = [...seen.values()].reduce((x, y) => x + y, 0);
    if (matrix[tool.id]) matrix[tool.id].listChars = total;
    if (total > tool.budget.listChars) add('P9', 'REVIEW', tool.label, `${seen.size} skills list ${total} characters of names and descriptions; documented budget ${tool.budget.listChars} (${tool.budget.note})${includeUser ? '' : '; add --include-user to count your home folders too'}`, tool.id);
  }

  // P10 is filled from the plan above; also refuse any shim that would land on a managed path.
  for (const name of shimSet) if (isProtected(managed, `.agents/skills/${name}`)) add('P10', 'FAIL', name, 'shim would land on a starter-managed path');

  // A waiver turns one named FAIL into REVIEW, with its reason shown; it never hides a finding.
  for (const f of findings) {
    const w = reg.waivers.find((x) => x.id === f.id && (f.subject === x.subject || f.subject.startsWith(`${x.subject}/`) || f.subject.split('/').pop() === x.subject));
    if (w && f.level === 'FAIL') { f.level = 'REVIEW'; f.message = `${f.message} [waived: ${w.reason}]`; }
  }
  const fails = findings.filter((f) => f.level === 'FAIL').length;
  const reviews = findings.filter((f) => f.level === 'REVIEW').length;
  return { workspace: ws, registry: reg.path, git, shapes, matrix, findings, fails, reviews, exit: fails ? 1 : reviews ? 3 : 0 };
}

function printHuman(result) {
  const lines = [];
  lines.push(`agent-portability check: ${result.workspace}`);
  lines.push(`registry: ${result.registry ?? '(defaults)'}; git repository: ${result.git ? 'yes' : 'no'}`);
  const shapeCounts = {};
  for (const s of Object.values(result.shapes)) shapeCounts[s] = (shapeCounts[s] ?? 0) + 1;
  lines.push(`skill shapes: ${Object.entries(shapeCounts).map(([k, v]) => `${v} ${k}`).join('; ')}`);
  lines.push('');
  lines.push('tool | skills OK | missing | unknown | by design | commands (native/adapter/skill/route only) | rules');
  for (const [, row] of Object.entries(result.matrix)) {
    const s = row.skills;
    const c = row.commands ?? { native: 0, adapter: 0, skill: 0, routeOnly: [] };
    lines.push(`${row.label} | ${s.OK}${s.needsSetting ? ' (after a user setting)' : ''} | ${s.MISSING.length} | ${s.UNKNOWN.length} | ${s.BY_DESIGN.length} | ${c.native}/${c.adapter}/${c.skill}/${c.routeOnly.length}${c.routeOnly.length ? ` (${c.routeOnly.join(', ')})` : ''} | ${row.rules}${row.listChars ? ` | listed chars ${row.listChars}` : ''}`);
  }
  lines.push('');
  for (const level of ['FAIL', 'REVIEW']) {
    for (const f of result.findings.filter((x) => x.level === level)) lines.push(`${level} ${f.id} ${f.subject}: ${f.message}`);
  }
  lines.push('');
  lines.push(`result: ${result.fails} FAIL, ${result.reviews} REVIEW, exit ${result.exit}`);
  return lines.join('\n');
}

function usage(msg) {
  if (msg) console.error(`check: ${msg}`);
  console.error('usage: node check.mjs --workspace <dir> [--tool <id>] [--json] [--include-user] [--registry <file>]');
  return 2;
}

export function main(argv) {
  const args = { json: false, includeUser: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--workspace') args.ws = argv[(i += 1)];
    else if (a === '--tool') args.tool = argv[(i += 1)];
    else if (a === '--registry') args.registry = argv[(i += 1)];
    else if (a === '--json') args.json = true;
    else if (a === '--include-user') args.includeUser = true;
    else return usage(`unknown option ${a}`);
  }
  if (!args.ws) return usage('--workspace is required');
  const ws = path.resolve(args.ws);
  if (!existsSync(ws) || !statSync(ws).isDirectory()) return usage(`not a folder: ${ws}`);
  if (args.tool && !TOOLS.some((t) => t.id === args.tool)) return usage(`unknown tool ${args.tool}; one of ${TOOLS.map((t) => t.id).join(', ')}`);
  let result;
  try {
    result = runCheck(ws, { registryFile: args.registry, includeUser: args.includeUser, toolFilter: args.tool ?? null });
  } catch (error) {
    console.error(`check: read error: ${error.message}`);
    return 2;
  }
  console.log(args.json ? JSON.stringify(result, null, 2) : printHuman(result));
  return result.exit;
}

// Run as a script also when started through a symlink (for example the .claude/skills projection).
if (process.argv[1] && [process.argv[1], realpathSync(process.argv[1])].some((file) => import.meta.url === pathToFileURL(file).href)) process.exitCode = main(process.argv.slice(2));
