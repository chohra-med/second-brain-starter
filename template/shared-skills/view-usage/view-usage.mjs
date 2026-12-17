#!/usr/bin/env node
// view-usage: reads the Claude Code transcripts on this machine, counts where the tokens went and
// ranks findings from rules.json. It reads only the projects folder, the prices file and the rules file,
// and writes only inside the folder given with --out. Standard library only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProjects, dayOf } from './lib/scan.mjs';
import { computeMetrics } from './lib/metrics.mjs';
import { computeFindings, ruleProblem } from './lib/findings.mjs';
import { summaryText, reviewMarkdown } from './lib/report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERSION = '1.0.0';
const DEFAULT_PROJECTS = path.join(os.homedir(), '.claude', 'projects');
const DEFAULT_PRICES = path.join(HERE, 'prices.json');
const DEFAULT_RULES = path.join(HERE, 'rules.json');
const CLASSES = ['input', 'output', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h'];
const SESSION_RE = /^[A-Za-z0-9-]{1,64}$/;
const PATH_RE = /^[^\n\r\t]{1,300}$/;
const ESTIMATE_NOTE = 'Spend figures are estimates at list prices for the same tokens. They are not a bill and not a subscription allowance.';

const USAGE = `Usage: node <path to>/view-usage.mjs [options]

Reads the Claude Code transcript files on this machine and prints where the tokens went,
with ranked findings. With --out it also writes usage.json, review.md and summary.txt there.

Options:
  --projects-dir DIR     folder with the transcripts (default: ~/.claude/projects)
  --since DATE           keep from DATE (YYYY-MM-DD, UTC, included)
  --until DATE           keep up to DATE (YYYY-MM-DD, UTC, included)
  --since-by call|start  call (default): keep calls in range. start: keep whole sessions
                         whose first timestamp is in range (matches usage-dashboard)
  --project TEXT         keep project folders whose name contains TEXT
  --session ID           keep sessions whose id starts with ID (repeatable)
  --top N                rows shown per table in the text output (default 10; 0 = all)
  --labels none|keys     keys: also show ticket keys from the session's custom title
  --prices FILE          price file (default: prices.json beside this script)
  --rules FILE           rules file (default: rules.json beside this script)
  --out DIR              write usage.json, review.md and summary.txt into DIR
  --json                 print the full JSON object instead of the text summary
  --help                 print this text

Exit codes: 0 clean, 1 finished with bad input lines, 2 wrong use.
`;

class UsageError extends Error {}

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const VALUE_FLAGS = {
  '--projects-dir': 'projectsDir',
  '--since': 'since',
  '--until': 'until',
  '--since-by': 'sinceBy',
  '--project': 'project',
  '--session': 'sessionIds',
  '--top': 'top',
  '--labels': 'labels',
  '--prices': 'prices',
  '--rules': 'rules',
  '--out': 'out',
};
const REPEATABLE = new Set(['--session']);

function checkDate(flag, value) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (d === null || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new UsageError(`${flag} needs a date in the form YYYY-MM-DD, got: ${value}`);
  }
  return value;
}

function parseArgs(argv) {
  const o = {
    projectsDir: null, since: null, until: null, sinceBy: 'call', project: null, sessionIds: [],
    top: null, labels: 'none', prices: null, rules: null, out: null, json: false, help: false,
  };
  const seen = new Set();
  const once = (a) => {
    if (seen.has(a)) throw new UsageError(`${a} given more than once`);
    seen.add(a);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help') return { ...o, help: true };
    if (a === '--json') {
      once(a);
      o.json = true;
      continue;
    }
    if (!has(VALUE_FLAGS, a)) throw new UsageError(`unknown option: ${a}`);
    if (!REPEATABLE.has(a)) once(a);
    const v = argv[i + 1];
    if (v === undefined || v === '' || v.startsWith('--')) throw new UsageError(`missing value for ${a}`);
    i++;
    if (a === '--session') {
      if (!SESSION_RE.test(v)) throw new UsageError(`--session needs a session id, got: ${v}`);
      o.sessionIds.push(v);
    } else {
      o[VALUE_FLAGS[a]] = v;
    }
  }
  if (o.since !== null) o.since = checkDate('--since', o.since);
  if (o.until !== null) o.until = checkDate('--until', o.until);
  if (o.since !== null && o.until !== null && o.since > o.until) throw new UsageError('--since is later than --until');
  if (!['call', 'start'].includes(o.sinceBy)) throw new UsageError(`--since-by needs call or start, got: ${o.sinceBy}`);
  if (!['none', 'keys'].includes(o.labels)) throw new UsageError(`--labels needs none or keys, got: ${o.labels}`);
  if (o.top !== null) {
    if (!/^\d+$/.test(o.top)) throw new UsageError(`--top needs a whole number, 0 or more, got: ${o.top}`);
    o.top = Number(o.top);
  }
  return o;
}

function readJson(file, label) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw new UsageError(`cannot read ${label} file: ${file}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError(`${label} file is not valid JSON: ${file}`);
  }
}

// The price file must give five non-negative numbers for every model, the same shape as usage-dashboard.
function loadPrices(file) {
  const doc = readJson(file, 'price');
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(doc) || !isObj(doc.models)) throw new UsageError(`price file has no models object: ${file}`);
  for (const [model, row] of Object.entries(doc.models)) {
    for (const k of CLASSES) {
      if (!isObj(row) || typeof row[k] !== 'number' || !Number.isFinite(row[k]) || row[k] < 0) {
        throw new UsageError(`price file: model ${model} needs a non-negative number for ${k}`);
      }
    }
  }
  return doc;
}

// The type each metrics value must have in rules.json. A bad value is a wrong-use error naming the key.
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNumList = (v) => Array.isArray(v) && v.every(isNum);
const isStrList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const METRIC_TYPES = {
  bigResultTokens: ['number', isNum],
  bashResultTokens: ['number', isNum],
  contextLimitTokens: ['number', isNum],
  excessLimitsTokens: ['a list of numbers', isNumList],
  bandEdgesTokens: ['a list of numbers', isNumList],
  coldGapMinutes: ['number', isNum],
  warmGapMinutes: ['number', isNum],
  firstCallsPerSkillUse: ['number', isNum],
  scheduledContextFloorTokens: ['number', isNum],
  scheduledContextFactor: ['number', isNum],
  workingActiveRatio: ['number', isNum],
  shortWindowDays: ['number', isNum],
  topRows: ['number', isNum],
  stubToolNames: ['a list of strings', isStrList],
  gateTypeSuffixes: ['a list of strings', isStrList],
  priceSensitivity: ['an object with midTierCacheReadAlt', (v) => isObj(v) && isNum(v.midTierCacheReadAlt)],
  ignoreServers: ['an object with prefixes and names lists and uuidNames', (v) => isObj(v) && isStrList(v.prefixes) && isStrList(v.names) && typeof v.uuidNames === 'boolean'],
  modelAliases: ['an object of strings', (v) => isObj(v) && Object.values(v).every((x) => typeof x === 'string')],
  stageSuffixes: ['an object of non-empty lists of strings', (v) => isObj(v) && Object.values(v).every((x) => isStrList(x) && x.length > 0)],
  cacheBreakMinWriteTokens: ['number', isNum],
  cacheBreakMinWriteShare: ['number', isNum],
};

// The rules file must carry the metrics block, a tiers object and a rules list; every metrics value must have its
// type; every rule must have the fields the evaluator and the report read, and a known id; tiers are lists of strings.
function checkRules(rules, label) {
  if (!isObj(rules) || !isObj(rules.metrics) || !Array.isArray(rules.rules) || !isObj(rules.tiers)) {
    throw new UsageError(`rules file needs a metrics object, a tiers object and a rules list: ${label}`);
  }
  for (const [key, [what, ok]] of Object.entries(METRIC_TYPES)) {
    if (!(key in rules.metrics)) throw new UsageError(`rules file metrics.${key} is missing (expected ${what}): ${label}`);
    if (!ok(rules.metrics[key])) throw new UsageError(`rules file metrics.${key} must be ${what}: ${label}`);
  }
  if (isObj(rules.metrics.stageSuffixes) && ('other' in rules.metrics.stageSuffixes || 'main' in rules.metrics.stageSuffixes)) {
    throw new UsageError(`rules file metrics.stageSuffixes must not use the reserved stage names other or main: ${label}`);
  }
  for (const [key, list] of Object.entries(rules.tiers)) {
    if (!isStrList(list)) throw new UsageError(`rules file tiers.${key} must be a list of strings: ${label}`);
  }
  if (!('top' in rules.tiers)) throw new UsageError(`rules file tiers.top is missing: ${label}`);
  rules.rules.forEach((rule, i) => checkRule(rule, i, label));
  const ids = rules.rules.map((rule) => rule.id);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup !== undefined) throw new UsageError(`rules file rules[${dup}].id is listed twice: ${label}`);
  return rules;
}

// One rule: its shape, its threshold keys, its texts and its placeholders (see ruleProblem in lib/findings.mjs).
function checkRule(rule, index, label) {
  const problem = ruleProblem(rule);
  if (!problem) return;
  const at = rule !== null && typeof rule === 'object' && typeof rule.id === 'string' ? `rules[${rule.id}]` : `rules[${index}]`;
  throw new UsageError(`rules file ${at}.${problem.key} ${problem.what}: ${label}`);
}

// Writes the files as a set: each goes to a temporary name first, and all are renamed into place at the end.
// A symbolic link in the way is refused, never written through.
function writeSet(outDir, files) {
  const st = lstatOrNull(outDir);
  if (st !== null && st.isSymbolicLink()) throw new UsageError(`refusing to write into a symbolic link: ${outDir}`);
  fs.mkdirSync(outDir, { recursive: true });
  for (const name of Object.keys(files)) {
    const target = path.join(outDir, name);
    const link = lstatOrNull(target);
    if (link !== null && link.isSymbolicLink()) throw new UsageError(`refusing to write through a symbolic link: ${target}`);
  }
  const temps = [];
  try {
    for (const [name, text] of Object.entries(files)) {
      const tmp = path.join(outDir, `.${name}.${process.pid}.tmp`);
      fs.writeFileSync(tmp, text, { flag: 'wx' });
      temps.push([tmp, path.join(outDir, name)]);
    }
    for (const [tmp, target] of temps) fs.renameSync(tmp, target);
  } catch (err) {
    for (const [tmp] of temps) fs.rmSync(tmp, { force: true });
    throw err;
  }
}

function lstatOrNull(p) {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

function checkFolder(dir) {
  let st;
  try {
    st = fs.statSync(dir);
  } catch {
    throw new UsageError(`projects folder not found: ${dir}`);
  }
  if (!st.isDirectory()) throw new UsageError(`projects folder is not a folder: ${dir}`);
}

// Bad input entries carry a path and a fixed reason; a path that does not match the shape is replaced.
const cleanBad = (b) => ({ path: PATH_RE.test(b.path) ? b.path : '(unreadable path)', line: b.line, reason: b.reason });

async function run(argv) {
  const o = parseArgs(argv);
  if (o.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const projectsDir = path.resolve(o.projectsDir ?? DEFAULT_PROJECTS);
  checkFolder(projectsDir);
  const rules = checkRules(readJson(path.resolve(o.rules ?? DEFAULT_RULES), 'rules'), o.rules ?? DEFAULT_RULES);
  const pricesDoc = loadPrices(path.resolve(o.prices ?? DEFAULT_PRICES));
  const prices = pricesDoc.models;

  const dateFilter = o.since !== null || o.until !== null;
  const inRange = (day) => (o.since === null || day >= o.since) && (o.until === null || day <= o.until);
  const keepCall = dateFilter && o.sinceBy === 'call' ? (ts) => ts !== null && inRange(dayOf(ts)) : () => true;
  const beforeWindow = o.since !== null && o.sinceBy === 'call' ? (ts) => ts !== null && dayOf(ts) < o.since : () => false;
  const scan = await scanProjects({ projectsDir, prices, project: o.project, sessionIds: o.sessionIds, keepCall, beforeWindow });

  let sessions = scan.sessions;
  if (dateFilter && o.sinceBy === 'start') {
    sessions = sessions.filter((s) => s.start !== null && inRange(dayOf(s.start)));
  } else if (dateFilter) {
    sessions = sessions.filter((s) => s.threads.some((t) => t.slots.length > 0));
  }

  const filters = { since: o.since, until: o.until, sinceBy: o.sinceBy, project: o.project, sessionIds: o.sessionIds, labels: o.labels };
  const metrics = computeMetrics({ sessions, meta: scan.meta }, {
    prices,
    pricesAsOf: pricesDoc.asOf,
    labels: o.labels,
    thresholds: rules.metrics,
    meta: { version: VERSION, rulesVersion: rules.version, projectsDir, filters, generatedAt: new Date().toISOString() },
  });
  const findings = computeFindings(metrics, rules, { prices, tiers: rules.tiers, cfg: rules.metrics });
  const usage = {
    ...metrics,
    ...findings,
    badInput: scan.meta.bad.map(cleanBad),
    estimateNote: ESTIMATE_NOTE,
  };

  const outDir = o.out === null ? null : path.resolve(o.out);
  if (outDir !== null) {
    writeSet(outDir, {
      'usage.json': `${JSON.stringify(usage, null, 2)}\n`,
      'review.md': reviewMarkdown(usage, { top: o.top, filters }),
      'summary.txt': summaryText(usage, { top: o.top, filters, outDir }),
    });
  }
  if (o.json) process.stdout.write(`${JSON.stringify(usage, null, 2)}\n`);
  else process.stdout.write(summaryText(usage, { top: o.top, filters, outDir }));
  return usage.badInput.length > 0 ? 1 : 0;
}

// A reader that closes the pipe early (for example `| head`) ends the run quietly.
process.stdout.on('error', (err) => {
  if (err.code === 'EPIPE') process.exit(0);
  throw err;
});

try {
  process.exitCode = await run(process.argv.slice(2));
} catch (err) {
  process.stderr.write(`view-usage: ${err instanceof UsageError ? err.message : `unexpected error: ${err.message}`}\n`);
  process.exitCode = 2;
}
