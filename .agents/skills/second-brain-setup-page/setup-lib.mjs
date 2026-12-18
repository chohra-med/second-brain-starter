// Shared by build.mjs (renders the setup pages) and answers.mjs (checks a pasted answers block).
// Reads one choices file, resolves an "extends" base and its overrides, and computes the choices
// fingerprint that the page prints in its answers block. No network, no process, no writes.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const KINDS = new Set(['choice', 'multi', 'text']);
const ID = /^[A-Z][0-9]{1,2}$/;
const CODE = /^[a-z][a-z0-9-]{0,23}$/;

function fail(message) {
  const error = new Error(message);
  error.code = 'CHOICES_INVALID';
  throw error;
}

export function loadForm(file) {
  const own = JSON.parse(readFileSync(file, 'utf8'));
  let items = { ...own.items };
  if (own.extends) {
    const base = JSON.parse(readFileSync(path.join(path.dirname(file), own.extends), 'utf8'));
    items = { ...base.items, ...own.items };
    for (const [id, change] of Object.entries(own.overrides ?? {})) {
      if (!items[id]) fail(`override for unknown item ${id}`);
      items[id] = { ...items[id], ...change };
    }
  }
  const order = [];
  for (const section of own.sections) {
    for (const id of section.items) {
      if (!items[id]) fail(`section ${section.id} names unknown item ${id}`);
      if (order.includes(id)) fail(`item ${id} is listed twice`);
      order.push(id);
    }
  }
  const resolved = order.map((id) => validateItem(id, items[id]));
  if (own.steps) {
    const ids = own.steps.flatMap((step) => step.items);
    if (own.steps.length > 7 || ids.length !== order.length || new Set(ids).size !== ids.length
        || ids.some((id) => !order.includes(id))) fail('setup steps must cover every question once');
    const keys = own.steps.map((step) => step.id);
    if (new Set(keys).size !== keys.length || keys.some((key) => !CODE.test(key))) fail('invalid or duplicate setup step');
    for (const step of own.steps) {
      if (!step.borrow) continue;
      const source = own.steps.find((entry) => entry.id === step.borrow.from);
      if (!source || source === step || step.borrow.items.some((id) => !source.items.includes(id))) fail('invalid setup step reflow');
    }
  }
  return { ...own, items: resolved, byId: Object.fromEntries(resolved.map((item) => [item.id, item])), fingerprint: fingerprint(own, resolved) };
}

function validateItem(id, raw) {
  if (!ID.test(id)) fail(`bad item id ${id}`);
  const item = { id, ...raw };
  if (!KINDS.has(item.kind)) fail(`${id}: unknown kind ${item.kind}`);
  for (const key of ['title', 'why', 'does']) if (typeof item[key] !== 'string' || !item[key]) fail(`${id}: missing ${key}`);
  if (item.kind === 'text') {
    if (!Array.isArray(item.fields) || item.fields.length < 1 || item.fields.length > 3) fail(`${id}: a text item needs 1 to 3 fields`);
    if (item.rec !== undefined && item.rec !== null) fail(`${id}: a text item has no recommendation`);
    item.rec = null;
    return item;
  }
  if (!Array.isArray(item.options) || item.options.length < 2) fail(`${id}: needs at least two options`);
  const codes = item.options.map((option) => option.code);
  for (const code of codes) if (!CODE.test(code)) fail(`${id}: bad option code ${code}`);
  // "none" is reserved: the answers block writes it for a multi item with nothing ticked.
  if (codes.includes('none')) fail(`${id}: the option code none is reserved`);
  if (new Set(codes).size !== codes.length) fail(`${id}: option codes repeat`);
  if (item.kind === 'choice' && item.rec !== null && !codes.includes(item.rec)) fail(`${id}: recommendation ${item.rec} is not an option`);
  if (item.kind === 'multi' && (!Array.isArray(item.rec) || item.rec.some((code) => !codes.includes(code)))) fail(`${id}: multi recommendation must list known codes`);
  if (item.rec !== null && !item.recWhy) fail(`${id}: a recommendation needs its reason`);
  if (item.text && item.text.for !== 'always' && !(Array.isArray(item.text.for) && item.text.for.every((code) => codes.includes(code)))) fail(`${id}: text.for must be "always" or known codes`);
  return item;
}

// The fingerprint covers what an answer means: ids, kinds, option codes, recommendations, text slots and
// conditions. Wording changes alone do not change it; a new or removed option does.
export function fingerprint(form, items) {
  const canonical = {
    form: form.form,
    version: form.version,
    items: items.map((item) => ({
      id: item.id,
      kind: item.kind,
      options: (item.options ?? []).map((option) => option.code),
      rec: item.rec,
      text: item.kind === 'text' ? item.fields.length : item.text ? item.text.for : null,
      showIf: item.showIf ?? null,
    })),
    sections: form.sections.map((section) => ({ items: section.items, showIf: section.showIf ?? null })),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 12);
}

// Which item ids are visible for a set of answers, following section and item conditions.
export function visibleIds(form, codesById) {
  const holds = (condition) => !condition || Object.entries(condition).every(([id, allowed]) => (codesById[id] ?? []).some((code) => allowed.includes(code)));
  const ids = [];
  for (const section of form.sections) {
    if (!holds(section.showIf)) continue;
    for (const id of section.items) if (holds(form.byId[id].showIf)) ids.push(id);
  }
  return ids;
}

// Presentation only. The canonical sections still determine eligibility and export order.
// The generator embeds this same function in the offline page.
export function setupSteps(groups, eligible) {
  const steps = groups.map((group) => ({ ...group, items: group.items.filter((id) => eligible.includes(id)) }));
  for (const step of steps) {
    if (!step.borrow || step.items.length >= 3) continue;
    const source = steps.find((entry) => entry.id === step.borrow.from);
    const move = step.borrow.items.filter((id) => source.items.includes(id));
    step.items.push(...move);
    source.items = source.items.filter((id) => !move.includes(id));
  }
  return steps.filter((step) => step.items.length);
}

// Keep this heuristic self-contained so the generator and the v1 checker run the same check.
export function looksLikeSecret(text) {
  const knownShapes = [
    /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/i,
    /\b(?:gh[pousr]_[A-Za-z0-9]{24,}|github_pat_[A-Za-z0-9_]{24,}|glpat-[A-Za-z0-9_-]{16,})\b/,
    /\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{15,}|AIza[A-Za-z0-9_-]{35})\b/,
    /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
    /\beyJ[A-Za-z0-9_-]{7,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
    /\bbearer[ \t]+[A-Za-z0-9._~+\/=-]{12,}/i,
    /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]{1,120}:[^\s/@]{3,120}@[\w.-]+/i,
  ];
  if (knownShapes.some((pattern) => pattern.test(text))) return true;

  const assignment = /\b(?:[a-z][a-z0-9]{0,20}[_.-]){0,3}(?:password|passwd|passphrase|api[ _-]?(?:key|token|secret)|(?:access|refresh|auth)[ _-]?token|(?:client|webhook|signing)[ _-]?(?:secret|key)|secret[ _-]?access[ _-]?key|token|secret)[ \t]*([=:])[ \t]*(?:"([^"\r\n]{6,})"|'([^'\r\n]{6,})'|([^\s,;(){}<>"'\x60]{6,}))/gi;
  for (const match of text.matchAll(assignment)) {
    if (match[2] || match[3] || match[1] === '=') return true;
    // A colon can introduce prose. Keep ordinary descriptions after a field label.
    if (/^(?:required|optional|unknown|redacted|example|placeholder)$/i.test(match[4])) continue;
    const tail = text.slice(match.index + match[0].length);
    if (/[^A-Za-z]/.test(match[4]) || /^[ \t]*(?:$|[\r\n,;])/.test(tail)) return true;
  }
  return false;
}
