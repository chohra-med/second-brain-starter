import path from 'node:path';
import { createHash } from 'node:crypto';
import { lstat, opendir, readFile, realpath } from 'node:fs/promises';

export class PackageScanError extends Error {
  constructor(report) {
    super(`Package scan failed with ${report.findings.length} finding(s).`);
    this.name = 'PackageScanError';
    this.code = 'PACKAGE_SCAN_FAILED';
    this.report = report;
  }
}

const OMITTED_ROOT_MEMBERS = new Set(['.git']);
const PRIVATE_PATH_SEGMENT = /^(?:\.env(?:\..*)?|\.codex|private|credentials?)$/i;
const PREMIUM_MARKER = /\b(?:agentic[-_ ]os|premium[-_ ]only|paid[-_ ]private)\b/i;
const PERSONAL_PATH = /(?:^|[\s"'`])(?:\/Users\/[^/\s]+|\/home\/[^/\s]+|[A-Za-z]:\\Users\\[^\\\s]+)/;
const AUTHORIZATION = /\bauthorization\s*:\s*(?:bearer|basic|token)\s+\S+/i;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/;
const CREDENTIAL = /\b(?:api[-_]?key|secret|access[-_]?token|password)\s*["']?\s*[:=]\s*["']?[A-Za-z0-9_./+\-=]{8,}/i;
const EMBEDDED_CREDENTIAL = /(?:api[-_]?key|secret|access[-_]?token|password)\s*["']?\s*[:=]\s*["']?[A-Za-z0-9_./+\-=]{8,}/i;
const PRIVATE_KEY = /-----BEGIN(?: [A-Z]+)? PRIVATE KEY-----/;

function syntheticTestPattern(member) {
  if (member !== 'test/transaction.test.mjs') return null;
  return ['API', '_KEY', '=', 'not', '-', 'a', '-', 'secret'].join('');
}

function portableRelative(value, label) {
  if (typeof value !== 'string' || value.length === 0 || path.isAbsolute(value) || value.includes('\\')) {
    throw new TypeError(`${label} must be a non-empty portable relative path.`);
  }
  const segments = value.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new TypeError(`${label} must not contain traversal segments.`);
  }
  return value;
}

function relativePath(root, candidate) {
  const relative = path.relative(root, candidate);
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
    throw new TypeError(`Scan member escapes its supplied root: ${candidate}`);
  }
  return relative.split(path.sep).join('/');
}

function addFinding(findings, rule, member) {
  findings.push({ rule, path: member });
}

function inspectPath(member, findings) {
  const segments = member.split('/');
  if (segments.some((segment) => PRIVATE_PATH_SEGMENT.test(segment))) addFinding(findings, 'PRIVATE_PATH', member);
}

// A credential match whose gap after the colon or equals sign crosses a line break counts only when the value on
// the next line is not code. A value followed, after optional spaces, by an equals sign, an opening bracket or a
// dot is a statement or a call that starts the next line, not a secret. Same-line matches are unchanged.
// That exemption does not hold when the next line carries a key-like value: a first token, or a quoted string
// (a hard-coded default inside a call), of 16 or more characters that mixes letters and digits, or of 8 to 15
// characters that mixes letters and digits and is not a path, a file name or an env var NAME in capitals.
const KEY_LIKE_TOKEN = /^(?=[A-Za-z0-9_./+\-=]*\d)(?=[A-Za-z0-9_./+\-=]*[A-Za-z])[A-Za-z0-9_./+\-=]{16,}$/;
const KEY_LIKE_QUOTED = /(["'`])(?=[A-Za-z0-9_./+\-=]*\d)(?=[A-Za-z0-9_./+\-=]*[A-Za-z])[A-Za-z0-9_./+\-=]{16,}\1/;
const KEY_LIKE_SHORT = /(["'`])(?=[A-Za-z0-9_+\-=]*\d)(?=[A-Za-z0-9_+\-=]*[A-Za-z])(?![A-Z0-9_]+\1)[A-Za-z0-9_+\-=]{8,15}\1/;
function keyLikeLine(token, line) {
  return KEY_LIKE_TOKEN.test(token) || KEY_LIKE_QUOTED.test(line) || KEY_LIKE_SHORT.test(line);
}
function credentialInText(text) {
  for (let from = 0; from < text.length;) {
    const rest = text.slice(from);
    const match = rest.match(CREDENTIAL);
    if (!match) return false;
    const gap = match[0].slice(match[0].search(/[:=]/) + 1).match(/^\s*/)[0];
    const end = match.index + match[0].length;
    const value = match[0].slice(match[0].search(/[:=]/) + 1).replace(/^\s*["']?/, '');
    if (!/[\r\n]/.test(gap) || !/^[ \t]*[=(.]/.test(rest.slice(end)) || keyLikeLine(value, (value + rest.slice(end)).split(/\r?\n/)[0])) return true;
    from += match.index + 1;
  }
  return false;
}

function rulesForContent(text) {
  return [
    ['AUTHORIZATION_MATERIAL', AUTHORIZATION],
    ['JWT_MATERIAL', JWT],
    ['PRIVATE_KEY_MATERIAL', PRIVATE_KEY],
    ['CREDENTIAL_MATERIAL', CREDENTIAL],
    ['PERSONAL_ABSOLUTE_PATH', PERSONAL_PATH],
    ['PREMIUM_MARKER', PREMIUM_MARKER],
  ].filter(([, pattern]) => (pattern === CREDENTIAL ? credentialInText(text) : pattern.test(text))).map(([rule]) => rule);
}

function decodeUtf16(bytes, littleEndian) {
  const malformed = bytes.length % 2 !== 0;
  const copy = Buffer.from(malformed ? bytes.subarray(0, -1) : bytes);
  if (!littleEndian) copy.swap16();
  return { text: copy.toString('utf16le'), malformed };
}

function utf16Candidate(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decodeUtf16(bytes.subarray(2), true);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeUtf16(bytes.subarray(2), false);
  if (bytes.length < 4) return null;
  const evenNulls = bytes.filter((_, index) => index % 2 === 0 && bytes[index] === 0).length;
  const oddNulls = bytes.filter((_, index) => index % 2 === 1 && bytes[index] === 0).length;
  const threshold = Math.floor(bytes.length / 4);
  if (oddNulls > threshold) return decodeUtf16(bytes, true);
  if (evenNulls > threshold) return decodeUtf16(bytes, false);
  return null;
}

// A wrapped decode is retained only if it matches a content rule. Each such
// match contains an ASCII stem. Three bytes always contain three complete
// adjacent Base64 sextets, even if the stem begins off a quartet boundary.
const WRAPPED_STEMS = ['aut', 'eyj', '---', 'api', 'sec', 'acc', 'pas',
  '/us', '/ho', '\\us', 'age', 'pre', 'pai'];
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_RUN = /^[A-Za-z0-9+/_-]+={0,2}$/;
const WRAPPED_SIGNAL = (() => {
  const signals = new Set();
  for (const stem of WRAPPED_STEMS) {
    for (let mask = 0; mask < 8; mask += 1) {
      const bytes = [...stem].map((letter, index) => (
        mask & (1 << index) ? letter.toUpperCase() : letter
      ).charCodeAt(0));
      const bits = (bytes[0] << 16) | (bytes[1] << 8) | bytes[2];
      for (const shift of [6, 4, 2]) {
        const triple = [12, 6, 0].map((offset) => {
          const character = BASE64_ALPHABET[(bits >> (shift + offset)) & 63];
          return character === '+' ? '[+\\-]' : character === '/' ? '[/_]' : character;
        }).join('');
        signals.add(triple);
      }
    }
  }
  return new RegExp([...signals].join('|'));
})();

function decodedTextCandidates(text) {
  const candidates = new Set();
  const unicode = text.replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)));
  if (unicode !== text) candidates.add(unicode);
  const html = text.replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (entity, hex, decimal) => {
    const codePoint = Number.parseInt(hex ?? decimal, hex ? 16 : 10);
    return Number.isInteger(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
  });
  if (html !== text) candidates.add(html);
  const percent = text.replace(/(?:%[0-9a-f]{2})+/gi, (token) => {
    try {
      return decodeURIComponent(token);
    } catch {
      return token;
    }
  });
  if (percent !== text) candidates.add(percent);
  const decodeBase64Candidate = (compact, whitespaceWrapped) => {
    if (compact.length < 16 || !BASE64_RUN.test(compact)) return;
    try {
      const padded = `${compact.replaceAll('-', '+').replaceAll('_', '/')}${'='.repeat((4 - (compact.length % 4)) % 4)}`;
      const decoded = Buffer.from(padded, 'base64').toString('utf8');
      const decodedRules = rulesForContent(decoded);
      const embeddedCredential = whitespaceWrapped ? null : decoded.match(EMBEDDED_CREDENTIAL);
      if (embeddedCredential?.index != null) candidates.add(decoded.slice(embeddedCredential.index));
      else if (decoded && (decodedRules.length > 0 || (!whitespaceWrapped && !decoded.includes('\uFFFD')))) candidates.add(decoded);
    } catch {
      // A base64-looking word is not a finding by itself.
    }
  };
  // Keep wrapped candidates bounded to lexical runs inside whitespace tokens.
  // Punctuation at a token edge is a delimiter, not encoded material.
  const positions = [];
  for (const [run] of text.matchAll(/[A-Za-z0-9+/_-]+={0,2}/g)) {
    if (run.length > 16) {
      const starts = [];
      const ends = [];
      for (let width = 1; width <= 16; width += 1) {
        starts.push(run.slice(-width));
        ends.push(run.slice(0, width));
      }
      for (const segment of run.split(/[+/_-]+/)) {
        if (segment.length > 0 && segment.length <= 16) {
          starts.push(segment);
          ends.push(segment);
        }
      }
      for (let width = 1; width <= 16; width += 1) {
        if (/[+/_-]/.test(run[width])) ends.push(run.slice(0, width));
        const start = run.length - width;
        if (/[+/_-]/.test(run[start - 1])) starts.push(run.slice(start));
      }
      positions.push({ original: run, starts: new Set(starts), ends: new Set(ends) });
      continue;
    }
    const alternatives = new Set([run]);
    for (const edge of ['-', '_', '/', '+', '=']) {
      if (run.startsWith(edge)) alternatives.add(run.slice(1));
      if (run.endsWith(edge)) alternatives.add(run.slice(0, -1));
    }
    for (const [index, character] of [...run].entries()) {
        if (!/[+/_-]/.test(character)) continue;
        const before = run.slice(0, index);
        const after = run.slice(index + 1);
      if (before) alternatives.add(before);
      if (after) alternatives.add(after);
    }
    const interpretations = [...alternatives].filter(Boolean);
    positions.push({ original: run, starts: interpretations, ends: interpretations });
  }
  // The cache only avoids duplicate work. Eviction never skips a candidate.
  const recent = new Set();
  function inspectWrapped(compact) {
    if (compact.length < 16 || recent.has(compact) || !BASE64_RUN.test(compact)) return;
    if (recent.size === 4096) recent.clear();
    recent.add(compact);
    decodeBase64Candidate(compact, true);
  }
  for (let start = 0; start < positions.length; start += 1) {
    for (const seed of positions[start].starts) {
      if (!BASE64_RUN.test(seed) || seed.length > 16) continue;
      let compact = seed;
      let hasSignal = WRAPPED_SIGNAL.test(seed);
      if (hasSignal) inspectWrapped(seed);
      for (let end = start + 1; end < positions.length && end < start + 128; end += 1) {
        const { original, ends } = positions[end];
        const tail = compact.slice(-2);
        for (const alternative of ends) {
          if (hasSignal || WRAPPED_SIGNAL.test(tail + alternative)) inspectWrapped(compact + alternative);
        }
        if (original.length > 16) break;
        compact += original;
        // The original is one of the short token's endpoint alternatives.
        if (!hasSignal) hasSignal = WRAPPED_SIGNAL.test(tail + original);
      }
    }
  }

  // Four fixed phase decodes cover any Base64 payload fused into a longer legal-
  // alphabet run: one phase leaves the preceding context length divisible by 4.
  for (const token of text.match(/[A-Za-z0-9+/_-]{16,}={0,2}/g) ?? []) {
    for (let phase = 0; phase < 4 && token.length - phase >= 16; phase += 1) {
      decodeBase64Candidate(token.slice(phase), false);
    }
  }
  return candidates;
}

function normalizedContentCandidates(bytes, utf16, syntheticPattern = null) {
  const initial = [bytes.toString('utf8'), ...(utf16 ? [utf16.text] : [])].map((text, index) => ({
    text: syntheticPattern ? text.replaceAll(syntheticPattern, '') : text,
    encoded: index > 0,
  }));
  const candidates = [];
  const seen = new Set();
  const queue = initial.map((candidate) => ({ ...candidate, depth: 0 }));
  while (queue.length > 0) {
    const candidate = queue.shift();
    const key = `${candidate.encoded}:${candidate.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(candidate);
    if (candidate.depth >= 2) continue;
    for (const text of decodedTextCandidates(candidate.text)) {
      queue.push({ text, encoded: true, depth: candidate.depth + 1 });
    }
  }
  return candidates;
}

export function sensitiveContentRules(bytes) {
  const buffer = Buffer.from(bytes);
  const utf16 = utf16Candidate(buffer);
  const rules = normalizedContentCandidates(buffer, utf16).flatMap(({ text }) => rulesForContent(text));
  if (utf16?.malformed) rules.push('MALFORMED_UTF16');
  return [...new Set(rules)];
}

function inspectContent(bytes, member, findings, memo = null) {
  const syntheticPattern = syntheticTestPattern(member);
  // The hits depend only on the bytes and the synthetic pattern, so one scan can reuse them
  // for identical content (source and archive trees, repeated diff entries). Findings are
  // still added per member, in the same order as an uncached scan.
  const key = memo ? `${syntheticPattern ?? ''}\0${createHash('sha256').update(bytes).digest('hex')}` : null;
  let hits = key ? memo.get(key) : undefined;
  if (!hits) {
    hits = [];
    const utf16 = utf16Candidate(bytes);
    if (utf16?.malformed) hits.push([false, 'MALFORMED_UTF16']);
    for (const candidate of normalizedContentCandidates(bytes, utf16, syntheticPattern)) {
      for (const rule of rulesForContent(candidate.text)) hits.push([candidate.encoded, rule]);
    }
    if (key) memo.set(key, hits);
  }
  for (const [encoded, rule] of hits) addFinding(findings, encoded ? `ENCODED_${rule}` : rule, member);
}

async function scanTree({ root, label, allowlist = null, memo = null }) {
  const rootStat = await lstat(root);
  if (rootStat.isSymbolicLink()) throw new TypeError(`${label} root must not be a symlink.`);
  if (!rootStat.isDirectory()) throw new TypeError(`${label} root must be a directory.`);
  const rootReal = await realpath(root);
  const paths = [];
  const findings = [];

  async function walk(directory) {
    const handle = await opendir(directory);
    const entries = [];
    for await (const entry of handle) entries.push(entry.name);
    for (const name of entries.sort()) {
      if (directory === rootReal && OMITTED_ROOT_MEMBERS.has(name)) continue;
      const memberPath = path.join(directory, name);
      const member = relativePath(rootReal, memberPath);
      const stat = await lstat(memberPath);
      if (stat.isSymbolicLink()) {
        addFinding(findings, 'SYMLINK_MEMBER', member);
        continue;
      }
      if (stat.isDirectory()) {
        await walk(memberPath);
        continue;
      }
      if (!stat.isFile()) {
        addFinding(findings, 'NON_REGULAR_MEMBER', member);
        continue;
      }
      paths.push(member);
      inspectPath(member, findings);
      if (allowlist && !allowlist.has(member)) addFinding(findings, 'UNALLOWLISTED_MEMBER', member);
      inspectContent(await readFile(memberPath), member, findings, memo);
    }
  }

  await walk(rootReal);
  return { label, root: rootReal, paths, findings };
}

export async function readAllowlist(allowlistPath) {
  const lines = (await readFile(allowlistPath, 'utf8')).split(/\r?\n/);
  const entries = lines.filter((line) => line && !line.startsWith('#')).map((line) => portableRelative(line, 'Allowlist entry'));
  if (new Set(entries).size !== entries.length) throw new TypeError('Allowlist contains duplicate entries.');
  return new Set(entries);
}

export function scanDiffEntries(entries, memo = null) {
  if (!Array.isArray(entries)) throw new TypeError('Diff entries must be an array.');
  const findings = [];
  const paths = [];
  for (const entry of entries) {
    const member = portableRelative(entry?.path, 'Diff entry path');
    paths.push(member);
    inspectPath(member, findings);
    for (const bytes of [entry.before, entry.after]) {
      if (bytes !== undefined && bytes !== null) inspectContent(Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes)), member, findings, memo);
    }
  }
  return { paths: paths.sort(), findings };
}

export async function scanPackage({ sourceRoot, allowlistPath, archiveRoot = null, diffEntries = [] }) {
  const allowlist = await readAllowlist(allowlistPath);
  const memo = new Map();
  const source = await scanTree({ root: sourceRoot, label: 'source', allowlist, memo });
  const archive = archiveRoot ? await scanTree({ root: archiveRoot, label: 'archive', allowlist, memo }) : null;
  const diff = scanDiffEntries(diffEntries, memo);
  const findings = [...source.findings, ...(archive?.findings ?? []), ...diff.findings]
    .sort((left, right) => left.path.localeCompare(right.path) || left.rule.localeCompare(right.rule));
  return {
    clean: findings.length === 0,
    allowlist: [...allowlist].sort(),
    source,
    archive,
    diff,
    findings,
  };
}

export async function assertCleanPackage(options) {
  const report = await scanPackage(options);
  if (!report.clean) throw new PackageScanError(report);
  return report;
}
