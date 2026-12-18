// inspire.mjs: the helper of the design-inspiration skill.
// Node 22 or newer, no packages. It reads files only: no network, no child process. The only write is --out.
//   node inspire.mjs check-brief <design-brief.json>
//   node inspire.mjs checklist <design-brief.json> [--catalogue] [--tokens <tokens.json>] [--out <file.md>] [--force]
//   node inspire.mjs contrast <foreground> <background> [--need <ratio>]
//   node inspire.mjs contrast-pairs <tokens.json> [--all]
//   node inspire.mjs tokens <design-brief.json> [--out <tokens.json>] [--force]
//   node inspire.mjs scan-output <design-brief.json> <file>...
//   node inspire.mjs pack-check <skill-folder>
// Exit codes: 0 ok, 2 usage or input error (one plain line per problem), 3 a finding (for pack-check: a file that must not ship).

import { existsSync, linkSync, lstatSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const MAX_INSPIRATIONS = 2;
export const MARGIN = 0.02; // a derived shade aims this far above the bar; a brand colour is kept if it meets the bar
const BRIEF_MAX_BYTES = 64 * 1024;
const TEXT_MAX_BYTES = 512 * 1024;
const SCAN_MAX_BYTES = 2 * 1024 * 1024;
const FONT_FALLBACK = 'system-ui, sans-serif';

// Hard caps: every search and scan below is bounded, whatever the input. `counters` lets a test prove it.
export const LIMITS = Object.freeze({ fitSteps: 220, seriesShift: 0.4, scanBytes: 2 * 1024 * 1024, htmlEvents: 200000, scanHits: 500 });
export const counters = { steps: 0 };

class UsageError extends Error {}

// ---------------------------------------------------------------------------------------------------------------
// Colour maths (WCAG 2.2 relative luminance)
// ---------------------------------------------------------------------------------------------------------------

const HEX6 = /^#[0-9A-Fa-f]{6}$/;
const HEX_ANY = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

export function parseHex(value) {
  const text = String(value ?? '').trim();
  if (!HEX_ANY.test(text)) throw new UsageError(`not a colour: ${text || '(empty)'}. Use #RGB or #RRGGBB.`);
  const full = text.length === 4 ? `#${[...text.slice(1)].map((c) => c + c).join('')}` : text;
  return [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16));
}

export function toHex(rgb) {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function luminance([r, g, b]) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function ratio(a, b) {
  const [hi, lo] = [luminance(parseHex(a)), luminance(parseHex(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const floor2 = (n) => (Math.floor(n * 100) / 100).toFixed(2);

export function rgbToHsl([r, g, b]) {
  const [R, G, B] = [r, g, b].map((v) => v / 255);
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === R) h = (G - B) / d + (G < B ? 6 : 0);
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  return [h * 60, s, l];
}

export function hslHex(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Move only the lightness, in steps of half a percent in direction dir, until test(hex, margin) holds.
// The starting colour is kept exactly when it already meets the bar (margin 0).
function fit(startHex, dir, test) {
  const start = toHex(parseHex(startHex));
  counters.steps += 1;
  if (test(start, 0)) return { hex: start, changed: false, failed: false };
  const [h, s, l0] = rgbToHsl(parseHex(start));
  let l = l0;
  for (let i = 0; i < LIMITS.fitSteps; i += 1) {
    l = clamp(l + dir * 0.005, 0, 1);
    const hex = hslHex(h, s, l);
    counters.steps += 1;
    if (test(hex, MARGIN)) return { hex, changed: true, failed: false };
    if (l === 0 || l === 1) break;
  }
  return { hex: hslHex(h, s, l), changed: true, failed: true };
}

const meets = (fg, bgs, need, margin) => bgs.every((bg) => ratio(fg, bg) >= need + margin);

// ---------------------------------------------------------------------------------------------------------------
// Design brief
// ---------------------------------------------------------------------------------------------------------------

export const ENUMS = Object.freeze({
  purpose: ['decide', 'monitor', 'lookup', 'report'],
  audience: ['me-laptop', 'me-laptop-phone', 'team', 'anyone'],
  density: ['roomy', 'balanced', 'compact'],
  mood: ['calm', 'warm', 'cool', 'bold'],
  themes: ['follow-device', 'light', 'dark', 'both-switch'],
  never: ['red-unless-blocked', 'jargon', 'self-moving', 'unsourced-numbers'],
  kind: ['board', 'calm-system', 'dense-table', 'editorial', 'other'],
  profile: ['board', 'calm-system', 'custom', 'none'],
});
const BUILTIN_PROFILE_FILE = Object.freeze({ board: 'profile-board.md', 'calm-system': 'profile-calm-system.md' });
const TOP_KEYS = ['schema', 'brand', 'purpose', 'audience', 'density', 'mood', 'themes', 'never', 'neverOwn', 'inspirations', 'answers'];
const cc = (...codes) => codes.map((c) => String.fromCharCode(c)).join('');
// control characters, zero-width and direction-changing characters (built from character codes so this file holds none)
const INVISIBLE = new RegExp(`[${cc(0)}-${cc(0x1f)}${cc(0x7f)}${cc(0x200b)}-${cc(0x200f)}${cc(0x202a)}-${cc(0x202e)}${cc(0x2060)}-${cc(0x2069)}${cc(0xfeff)}]`);
const WEBISH = new RegExp(`(?:^|[\\s("'<])(?:[a-z][a-z0-9+.-]{1,15}:${'/'}${'/'}|${'/'}${'/'}[a-z0-9]|www\\.)`, 'i');
const SECURE_URL = new RegExp(`^https:${'/'}${'/'}[A-Za-z0-9.-]+(?:${'/'}[A-Za-z0-9._~%${'/'}-]*)?$`);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const len = (s) => [...s].length;

export function validateBrief(doc) {
  const problems = [];
  const add = (path, message) => problems.push(`${path}: ${message}`);
  if (!isObj(doc)) return ['brief: must be a JSON object'];

  const strictKeys = (obj, allowed, path) => {
    for (const key of Object.keys(obj)) if (!allowed.includes(key)) add(path ? `${path}.${key}` : key, 'unknown field');
  };
  const text = (obj, key, path, max, required) => {
    const v = obj[key];
    if (v === undefined) { if (required) add(path, 'required'); return; }
    if (typeof v !== 'string' || len(v.trim()) < 1) add(path, 'must be a non-empty text');
    else if (len(v) > max) add(path, `at most ${max} characters`);
  };
  const choice = (obj, key, path, list, required) => {
    const v = obj[key];
    if (v === undefined) { if (required) add(path, 'required'); return; }
    if (!list.includes(v)) add(path, `must be one of: ${list.join(', ')}`);
  };

  strictKeys(doc, TOP_KEYS, '');
  if (doc.schema !== 1) add('schema', 'must be the number 1');

  // brand
  if (!isObj(doc.brand)) add('brand', 'required object');
  else {
    strictKeys(doc.brand, ['name', 'colours', 'fontName'], 'brand');
    text(doc.brand, 'name', 'brand.name', 60, true);
    if (doc.brand.fontName !== undefined && !/^[A-Za-z0-9 ]{1,40}$/.test(String(doc.brand.fontName))) add('brand.fontName', 'letters, digits and spaces only, 1 to 40 characters');
    if (!isObj(doc.brand.colours)) add('brand.colours', 'required object');
    else {
      strictKeys(doc.brand.colours, ['primary', 'secondary', 'neutral'], 'brand.colours');
      if (doc.brand.colours.primary === undefined) add('brand.colours.primary', 'required');
      for (const key of ['primary', 'secondary', 'neutral']) {
        const v = doc.brand.colours[key];
        if (v !== undefined && !(typeof v === 'string' && HEX6.test(v))) add(`brand.colours.${key}`, 'not a #RRGGBB colour (six hex digits, no short form)');
      }
    }
  }

  choice(doc, 'purpose', 'purpose', ENUMS.purpose, true);
  choice(doc, 'audience', 'audience', ENUMS.audience, true);
  choice(doc, 'density', 'density', ENUMS.density, true);
  choice(doc, 'mood', 'mood', ENUMS.mood, true);
  choice(doc, 'themes', 'themes', ENUMS.themes, true);

  if (!Array.isArray(doc.never)) add('never', 'required list (may be empty)');
  else {
    doc.never.forEach((v, i) => { if (!ENUMS.never.includes(v)) add(`never[${i}]`, `must be one of: ${ENUMS.never.join(', ')}`); });
    if (new Set(doc.never).size !== doc.never.length) add('never', 'repeats a value');
  }
  if (doc.neverOwn !== undefined) {
    if (!Array.isArray(doc.neverOwn)) add('neverOwn', 'must be a list');
    else {
      if (doc.neverOwn.length > 5) add('neverOwn', 'at most 5 items');
      doc.neverOwn.forEach((v, i) => { if (typeof v !== 'string' || len(v.trim()) < 1 || len(v) > 120) add(`neverOwn[${i}]`, 'text of 1 to 120 characters'); });
    }
  }

  // inspirations
  const profilesSeen = new Set();
  if (!Array.isArray(doc.inspirations)) add('inspirations', 'required list of 1 or 2 items');
  else {
    if (doc.inspirations.length < 1) add('inspirations', 'at least 1 item');
    if (doc.inspirations.length > MAX_INSPIRATIONS) add('inspirations', `at most ${MAX_INSPIRATIONS} items`);
    doc.inspirations.forEach((item, i) => {
      const p = `inspirations[${i}]`;
      if (!isObj(item)) { add(p, 'must be an object'); return; }
      strictKeys(item, ['kind', 'profile', 'mood', 'named', 'sourceGuidelines', 'profileFile'], p);
      choice(item, 'kind', `${p}.kind`, ENUMS.kind, true);
      choice(item, 'profile', `${p}.profile`, ENUMS.profile, true);
      text(item, 'mood', `${p}.mood`, 200, true);
      if (item.named !== undefined) text(item, 'named', `${p}.named`, 60, false);
      if (item.profile === 'board' && item.kind !== 'board') add(`${p}.profile`, 'the board profile fits kind board only; use custom or none');
      if (item.profile === 'calm-system' && item.kind !== 'calm-system') add(`${p}.profile`, 'the calm-system profile fits kind calm-system only; use custom or none');
      if (item.sourceGuidelines !== undefined) {
        const v = item.sourceGuidelines;
        if (typeof v !== 'string' || v.length > 200 || !SECURE_URL.test(v)) add(`${p}.sourceGuidelines`, 'one secure web address, no query, no fragment, no login part, at most 200 characters');
      }
      if (item.profile === 'custom') {
        const v = item.profileFile;
        if (typeof v !== 'string' || !isRelativeMd(v)) add(`${p}.profileFile`, 'required for a custom profile: a relative path inside the brief folder that ends in .md');
      } else if (item.profileFile !== undefined) add(`${p}.profileFile`, 'only allowed when profile is custom');
      const key = item.profile === 'custom' ? `custom:${item.profileFile}` : item.profile;
      if (item.profile !== 'none') {
        if (profilesSeen.has(key)) add(`${p}.profile`, 'the same profile is listed twice');
        profilesSeen.add(key);
      }
    });
  }

  if (doc.answers !== undefined) {
    if (!isObj(doc.answers)) add('answers', 'must be an object');
    else {
      strictKeys(doc.answers, ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'], 'answers');
      for (const [k, v] of Object.entries(doc.answers)) if (typeof v !== 'string' || len(v) > 500) add(`answers.${k}`, 'text of at most 500 characters');
    }
  }

  // every string: no hidden characters; no web address except sourceGuidelines
  const walk = (value, path) => {
    if (typeof value === 'string') {
      if (INVISIBLE.test(value)) add(path, 'contains a control or invisible character');
      if (!/^inspirations\[\d+\]\.sourceGuidelines$/.test(path) && WEBISH.test(value)) add(path, 'a web address is only allowed in sourceGuidelines; write the product name instead');
    } else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (isObj(value)) for (const [k, v] of Object.entries(value)) {
      if (INVISIBLE.test(k)) add(path ? `${path}.${k}` : k, 'field name contains a control or invisible character');
      walk(v, path ? `${path}.${k}` : k);
    }
  };
  walk(doc, '');
  return problems;
}

function isRelativeMd(v) {
  return v.length <= 120 && /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.md$/.test(v) && !v.split('/').some((seg) => seg === '..' || seg === '.' || seg.startsWith('.'));
}

function readText(path, max) {
  let st;
  try { st = statSync(path); } catch (e) { throw new UsageError(`cannot read ${path}: ${e.code || e.message}`); }
  if (!st.isFile()) throw new UsageError(`not a file: ${path}`);
  if (st.size > max) throw new UsageError(`file too large (${st.size} bytes, limit ${max}): ${path}`);
  return readFileSync(path, 'utf8');
}

function loadBrief(path) {
  const raw = readText(path, BRIEF_MAX_BYTES);
  let doc;
  try { doc = JSON.parse(raw); } catch (e) { throw new UsageError(`brief: not valid JSON (${e.message})`); }
  const problems = validateBrief(doc);
  if (problems.length) { const err = new UsageError(problems.join('\n')); err.problems = problems; throw err; }
  return doc;
}

// ---------------------------------------------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------------------------------------------

const STATUS_HUES = Object.freeze([['attention', 38], ['waiting', 268], ['progress', 190], ['todo', null], ['done', 145], ['blocked', 4]]);
export const STATUS_NAMES = STATUS_HUES.map(([n]) => n);
// Space steps sit on the 4 px scale of the layout frames (references/frames.md). Density moves row and control spacing only.
const SPACE = Object.freeze({ roomy: [6, 12, 16, 20, 24, 32], balanced: [4, 8, 12, 16, 24, 32], compact: [2, 4, 8, 12, 16, 24] });
// One type scale for every density: supporting 12 px, body 14, large and level-3 heading 17 (1.063 rem, the tokens file holds three decimals), level-2 heading 20, level-1 heading 24 (in rem).
// The frames derive the page title of a document page from xl (1.75 times); density never changes type.
const TYPE = Object.freeze({ xs: 0.75, sm: 0.875, md: 1.063, lg: 1.25, xl: 1.5 });
const RADIUS = Object.freeze({ calm: [6, 10, 14], warm: [8, 12, 20], cool: [4, 6, 10], bold: [2, 4, 6] });

// Lightness search for a series colour: keep the fitted brand colour when it already stands 3:1 from its neighbour;
// otherwise move only lightness, the smallest step first, by at most maxShift. When nothing reaches 3:1, a brand colour
// is kept as fitted (useBest false) unless it is under 1.3:1 from its neighbour, and a derived colour takes the best separated shade in range (useBest true).
function pickSeries(start, dir, test, against, maxShift, useBest) {
  let base = fit(start, dir, test);
  if (base.failed) base = fit(start, -dir, test);
  const worst = (h) => Math.min(...against.map((a) => ratio(h, a)));
  if (!base.failed && worst(base.hex) >= 3) return base;
  const [h, s, l0] = rgbToHsl(parseHex(base.hex));
  let best = null;
  for (let step = 1; step <= Math.min(Math.round(maxShift / 0.005), Math.round(LIMITS.seriesShift / 0.005)); step += 1) {
    for (const sign of [dir, -dir]) {
      const hex = hslHex(h, s, clamp(l0 + sign * step * 0.005, 0, 1));
      counters.steps += 1;
      if (!test(hex, MARGIN)) continue;
      const w = worst(hex);
      if (w >= 3) return { hex, changed: true, failed: false };
      if (!best || w > best.w) best = { hex, w };
    }
  }
  // a colour that is almost the same as its neighbour (under 1.3:1) is moved even when it is a brand colour
  return (useBest || worst(base.hex) < 1.3) && best && best.w > worst(base.hex) ? { hex: best.hex, changed: true, failed: false } : base;
}

export function deriveTokens(brief) {
  const colours = brief.brand.colours;
  const primary = toHex(parseHex(colours.primary));
  const [ph, ps] = rgbToHsl(parseHex(primary));
  const nHsl = colours.neutral ? rgbToHsl(parseHex(colours.neutral)) : null;
  const nh = nHsl ? nHsl[0] : ph;
  const ns = nHsl ? Math.min(nHsl[1], 0.2) : 0.06;
  const changes = [];
  const failures = [];
  const warnings = [];

  const buildTheme = (theme) => {
    const dark = theme === 'dark';
    const dir = dark ? 1 : -1;
    const N = (l, s = ns) => hslHex(nh, s, l);
    const ground = dark ? N(0.08) : N(0.96);
    const surface = dark ? N(0.12) : '#FFFFFF';
    const sunken = dark ? N(0.16) : N(0.93);
    const track = dark ? N(0.22) : N(0.86);
    const surfaces = [ground, surface, sunken];
    const note = (token, r) => { if (r.failed) failures.push(`${theme} ${token}: no shade reaches the bar`); };

    const ink = fit(N(dark ? 0.93 : 0.1), dir, (h, m) => meets(h, surfaces, 4.5, m)); note('ink', ink);
    const muted = fit(N(dark ? 0.68 : 0.4), dir, (h, m) => meets(h, surfaces, 4.5, m)); note('muted', muted);
    const line = fit(N(dark ? 0.42 : 0.6), dir, (h, m) => meets(h, surfaces, 3, m)); note('line', line);

    const labels = ['#FFFFFF', N(0.06)];
    const bestLabel = (h) => (ratio(labels[0], h) >= ratio(labels[1], h) ? labels[0] : labels[1]);
    const action = fit(primary, dir, (h, m) => meets(h, surfaces, 4.5, m) && meets(h, [track], 3, m) && ratio(bestLabel(h), h) >= 4.5 + m);
    note('action', action);
    if (action.changed) changes.push({ theme, token: 'action', from: primary, to: action.hex, reason: 'brand colour moved in lightness only, to meet text 4.5:1 on all surfaces, 3:1 against the track and 4.5:1 for the label on it' });

    const status = {};
    for (const [name, hue] of STATUS_HUES) {
      const h = hue === null ? nh : hue;
      const s = hue === null ? Math.max(ns, 0.1) : clamp(ps, 0.45, 0.75);
      const soft = hslHex(h, clamp(s * 0.7, 0.05, 0.6), dark ? 0.17 : 0.93);
      const fg = fit(hslHex(h, s, dark ? 0.72 : 0.32), dir, (x, m) => meets(x, [...surfaces, soft], 4.5, m) && meets(x, [track], 3, m));
      note(`status ${name}`, fg);
      status[name] = { fg: fg.hex, soft };
    }

    // Series (B-04, B-05, B-11): series 1 is the action tint; series 2 is the brand's second colour, or the same hue as the
    // main colour at another lightness (never a rotated hue); series 3 comes from the neutral. Each must meet 3:1 on every
    // surface and the track, stay 1.5:1 away from ink, and, where the brand's lightness range allows, be 3:1 from its neighbour.
    const seriesTest = (x, m) => meets(x, surfaces, 3, m) && meets(x, [track], 3, m) && ratio(x, ink.hex) >= 1.5;
    const secondary = colours.secondary ? toHex(parseHex(colours.secondary)) : null;
    const two = pickSeries(secondary ?? primary, dir, seriesTest, [action.hex], 0.3, !secondary); note('series2', two);
    if (secondary && two.hex !== secondary) changes.push({ theme, token: 'series2', from: secondary, to: two.hex, reason: 'brand colour moved in lightness only, to meet 3:1 on all surfaces and against the track, and to be told apart from series 1' });
    const three = pickSeries(N(dark ? 0.7 : 0.34), dir, seriesTest, [two.hex], 0.4, true); note('series3', three);
    const series = [action.hex, two.hex, three.hex];
    if (ratio(action.hex, ink.hex) < 1.5) warnings.push(`${theme}: the action colour is nearly the colour of the text; underline links and mark the selected state by more than colour`);

    return { ground, surface, sunken, ink: ink.hex, muted: muted.hex, line: line.hex, track, action: action.hex, onAction: bestLabel(action.hex), status, series };
  };

  const light = buildTheme('light');
  const dark = buildTheme('dark');
  const font = brief.brand.fontName ? `"${brief.brand.fontName}", ${FONT_FALLBACK}` : FONT_FALLBACK;
  const tokens = {
    schema: 1,
    brand: brief.brand.name,
    font,
    space: SPACE[brief.density],
    type: { ...TYPE },
    radius: Object.fromEntries(['sm', 'md', 'lg'].map((k, i) => [k, RADIUS[brief.mood][i]])),
    themes: { light, dark },
    needsLabels: false,
    seriesFrom: ['action (the main brand colour)', colours.secondary ? 'second brand colour' : 'main brand hue at another lightness', 'the neutral'],
    neutralFrom: colours.neutral ? 'neutral colour (hue and a little saturation only)' : 'main brand hue (low saturation)',
    warnings,
    changes,
  };
  for (const theme of ['light', 'dark']) {
    for (const p of pairsFor(tokens.themes[theme]).filter((x) => x.kind === 'seriesPair' && ratio(x.fg, x.bg) < x.need)) {
      tokens.needsLabels = true;
      warnings.push(`${theme}: ${p.name} are ${floor2(ratio(p.fg, p.bg))}:1 apart; give every chart series a text label or a key entry`);
    }
  }
  return { tokens, failures };
}

const SURFACE_KEYS = ['ground', 'surface', 'sunken'];

export function pairsFor(theme) {
  const pairs = [];
  const add = (kind, name, fg, bg, need) => pairs.push({ kind, name, fg, bg, need });
  for (const sn of SURFACE_KEYS) {
    const bg = theme[sn];
    add('text', `ink on ${sn}`, theme.ink, bg, 4.5);
    add('text', `muted on ${sn}`, theme.muted, bg, 4.5);
    add('text', `action on ${sn}`, theme.action, bg, 4.5);
    for (const name of STATUS_NAMES) add('text', `${name} on ${sn}`, theme.status[name].fg, bg, 4.5);
    add('graphic', `line on ${sn}`, theme.line, bg, 3);
    theme.series.forEach((c, i) => add('graphic', `series${i + 1} on ${sn}`, c, bg, 3));
  }
  add('seriesPair', 'series1 and series2', theme.series[0], theme.series[1], 3);
  add('seriesPair', 'series2 and series3', theme.series[1], theme.series[2], 3);
  add('text', 'onAction on action', theme.onAction, theme.action, 4.5);
  for (const name of STATUS_NAMES) add('text', `${name} on its soft fill`, theme.status[name].fg, theme.status[name].soft, 4.5);
  theme.series.forEach((c, i) => add('fillTrack', `series${i + 1} against track`, c, theme.track, 3));
  for (const name of STATUS_NAMES) add('fillTrack', `${name} against track`, theme.status[name].fg, theme.track, 3);
  add('fillTrack', 'action against track', theme.action, theme.track, 3);
  return pairs;
}

export function validateTokens(doc) {
  const problems = [];
  if (!isObj(doc) || !isObj(doc.themes)) return ['tokens: must be an object with themes.light and themes.dark'];
  for (const theme of ['light', 'dark']) {
    const t = doc.themes[theme];
    if (!isObj(t)) { problems.push(`themes.${theme}: required object`); continue; }
    for (const key of [...SURFACE_KEYS, 'ink', 'muted', 'line', 'track', 'action', 'onAction']) if (!(typeof t[key] === 'string' && HEX6.test(t[key]))) problems.push(`themes.${theme}.${key}: not a #RRGGBB colour`);
    if (!isObj(t.status)) problems.push(`themes.${theme}.status: required object`);
    else for (const name of STATUS_NAMES) {
      const s = t.status[name];
      if (!isObj(s) || !HEX6.test(String(s.fg)) || !HEX6.test(String(s.soft))) problems.push(`themes.${theme}.status.${name}: needs fg and soft as #RRGGBB`);
    }
    if (doc.needsLabels !== undefined && typeof doc.needsLabels !== 'boolean') problems.push('needsLabels: must be true or false');
    if (!Array.isArray(t.series) || t.series.length !== 3 || !t.series.every((c) => typeof c === 'string' && HEX6.test(c))) problems.push(`themes.${theme}.series: needs 3 colours as #RRGGBB`);
  }
  return problems;
}

// ---- strict grammar for a tokens file (the page generator builds CSS from these values only) ----------------------
// Colours are exactly #RRGGBB. A length is a number (type in rem, space and radius in px) or text: a number with up to
// three decimals and px, rem or em, or the single character 0. A font list holds generic families and quoted names of
// letters, digits, spaces and hyphens. Unknown keys are errors. No value may hold markup, a brace, a semicolon, a
// comment opener, a backslash, an at-sign, url( , expression( or a control character.
const BC = String.fromCharCode(92);
const TOKEN_FORBIDDEN = new RegExp(`[<>{};@${BC}${BC}${cc(0)}-${cc(0x1f)}${cc(0x7f)}-${cc(0x9f)}${cc(0x2028)}${cc(0x2029)}]|${'/'}\\*|url\\(|expression\\(`, 'i');
const TEXT_FORBIDDEN = new RegExp(`[<>{}${BC}${BC}${cc(0)}-${cc(0x1f)}${cc(0x7f)}-${cc(0x9f)}${cc(0x2028)}${cc(0x2029)}]|${'/'}\\*|url\\(|expression\\(`, 'i');
const LENGTH_TEXT = /^(?:0|\d{1,4}(?:\.\d{1,3})?(?:px|rem|em))$/;
const FONT_NAME = /^"[A-Za-z0-9 -]{1,40}"$/;
export const GENERIC_FONTS = Object.freeze(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded']);
export const TOKEN_KEYS = Object.freeze({
  top: ['schema', 'brand', 'font', 'space', 'type', 'radius', 'themes', 'needsLabels', 'seriesFrom', 'neutralFrom', 'warnings', 'changes'],
  type: ['xs', 'sm', 'md', 'lg', 'xl'],
  radius: ['sm', 'md', 'lg'],
  theme: ['ground', 'surface', 'sunken', 'ink', 'muted', 'line', 'track', 'action', 'onAction', 'status', 'series'],
  change: ['theme', 'token', 'from', 'to', 'reason'],
});
const show = (k) => JSON.stringify(String(k).slice(0, 40));

export function isTokenLength(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 && v <= 1000 && Math.round(v * 1000) / 1000 === v;
  return typeof v === 'string' && LENGTH_TEXT.test(v);
}
export function isTokenFont(v) {
  if (typeof v !== 'string' || v.length > 200 || TOKEN_FORBIDDEN.test(v)) return false;
  const items = v.split(', ');
  return items.length >= 1 && items.length <= 6 && items.every((x) => FONT_NAME.test(x) || GENERIC_FONTS.includes(x));
}

export function validateTokensStrict(doc) {
  const problems = validateTokens(doc);
  if (!isObj(doc)) return problems;
  const bad = (path, msg) => problems.push(`${path}: ${msg}`);
  const known = (o, allowed, path) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) bad(`${path ? `${path}.` : ''}${show(k)}`, 'unknown key'); };
  const prose = (v, path, max) => {
    if (typeof v !== 'string' || v.length < 1 || v.length > max) bad(path, `must be text of 1 to ${max} characters`);
    else if (TEXT_FORBIDDEN.test(v)) bad(path, 'holds a character or sequence that is not allowed (markup, brace, backslash, comment opener, url( , expression( or control character)');
  };
  known(doc, TOKEN_KEYS.top, '');
  if (doc.schema !== 1) bad('schema', 'must be the number 1');
  prose(doc.brand, 'brand', 60);
  if (!isTokenFont(doc.font)) bad('font', 'must be a list of generic families (serif, sans-serif, system-ui and so on) and quoted names of letters, digits, spaces and hyphens, at most 6');
  if (!Array.isArray(doc.space) || doc.space.length !== 6) bad('space', 'needs six lengths');
  else doc.space.forEach((v, i) => { if (!isTokenLength(v)) bad(`space[${i}]`, 'not a length (a number up to 1000 with up to 3 decimals, or a number of px, rem or em, or 0)'); });
  for (const group of ['type', 'radius']) {
    const g = doc[group];
    if (!isObj(g)) { bad(group, 'required object'); continue; }
    known(g, TOKEN_KEYS[group], group);
    for (const k of TOKEN_KEYS[group]) if (!isTokenLength(g[k])) bad(`${group}.${k}`, 'required length (a number up to 1000 with up to 3 decimals, or a number of px, rem or em, or 0)');
  }
  if (isObj(doc.themes)) {
    known(doc.themes, ['light', 'dark'], 'themes');
    for (const name of ['light', 'dark']) {
      const t = doc.themes[name];
      if (!isObj(t)) continue;
      known(t, TOKEN_KEYS.theme, `themes.${name}`);
      if (isObj(t.status)) {
        known(t.status, STATUS_NAMES, `themes.${name}.status`);
        for (const sn of STATUS_NAMES) if (isObj(t.status[sn])) known(t.status[sn], ['fg', 'soft'], `themes.${name}.status.${sn}`);
      }
    }
  }
  if (doc.seriesFrom !== undefined) {
    if (!Array.isArray(doc.seriesFrom) || doc.seriesFrom.length > 6) bad('seriesFrom', 'must be a list of at most 6 texts');
    else doc.seriesFrom.forEach((v, i) => prose(v, `seriesFrom[${i}]`, 120));
  }
  if (doc.neutralFrom !== undefined) prose(doc.neutralFrom, 'neutralFrom', 120);
  if (doc.warnings !== undefined) {
    if (!Array.isArray(doc.warnings) || doc.warnings.length > 40) bad('warnings', 'must be a list of at most 40 texts');
    else doc.warnings.forEach((v, i) => prose(v, `warnings[${i}]`, 300));
  }
  if (doc.changes !== undefined) {
    if (!Array.isArray(doc.changes) || doc.changes.length > 60) bad('changes', 'must be a list of at most 60 objects');
    else doc.changes.forEach((c, i) => {
      const cp = `changes[${i}]`;
      if (!isObj(c)) { bad(cp, 'must be an object'); return; }
      known(c, TOKEN_KEYS.change, cp);
      if (!['light', 'dark'].includes(c.theme)) bad(`${cp}.theme`, 'must be light or dark');
      prose(c.token, `${cp}.token`, 40);
      for (const k of ['from', 'to']) if (!(typeof c[k] === 'string' && HEX6.test(c[k]))) bad(`${cp}.${k}`, 'not a #RRGGBB colour');
      prose(c.reason, `${cp}.reason`, 300);
    });
  }
  return problems;
}

export function findPairProblems(tokens) {
  const out = [];
  let count = 0;
  for (const theme of ['light', 'dark']) {
    for (const p of pairsFor(tokens.themes[theme])) {
      count += 1;
      const r = ratio(p.fg, p.bg);
      // two series that are close are a finding unless the tokens say every series needs a text label
      const note = r < p.need && p.kind === 'seriesPair' && tokens.needsLabels === true;
      out.push({ theme, ...p, ratio: r, pass: r >= p.need || note, note });
    }
  }
  return { all: out, count, findings: out.filter((p) => !p.pass), notes: out.filter((p) => p.note) };
}

const pairLine = (p) => `${p.theme} ${p.kind} ${p.name}: ${p.fg} on ${p.bg} = ${floor2(p.ratio)}:1, needs ${p.need}`;

// ---------------------------------------------------------------------------------------------------------------
// Rule tables
// ---------------------------------------------------------------------------------------------------------------

function parseRows(text, idRe, cells, label) {
  const rows = [];
  text.split('\n').forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) return;
    const parts = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (!idRe.test(parts[0] ?? '')) return;
    if (parts.length !== cells) throw new UsageError(`${label}:${i + 1}: row ${parts[0]} has ${parts.length} cells, expected ${cells}`);
    rows.push({ id: parts[0], cells: parts });
  });
  return rows;
}

function readOwn(rel, max = TEXT_MAX_BYTES) {
  return readText(join(HERE, rel), max);
}

function loadProfileRules(item, briefDir) {
  if (item.profile === 'none') return null;
  if (item.profile !== 'custom') {
    const file = BUILTIN_PROFILE_FILE[item.profile];
    const rows = parseRows(readOwn(join('references', file)), /^[BC][0-9]+$/, 5, file);
    return { name: item.profile, rows };
  }
  const target = resolve(briefDir, item.profileFile);
  let real;
  try { real = realpathSync(target); } catch { throw new UsageError(`profileFile not found: ${item.profileFile}`); }
  const dirReal = realpathSync(briefDir);
  if (real !== dirReal && !real.startsWith(dirReal + sep)) throw new UsageError(`profileFile leaves the brief folder: ${item.profileFile}`);
  const rows = parseRows(readText(real, TEXT_MAX_BYTES), /^[A-Z]{1,3}[0-9]+$/, 5, item.profileFile);
  if (!rows.length) throw new UsageError(`profileFile has no rule rows: ${item.profileFile}`);
  const seen = new Set();
  for (const r of rows) {
    if (/^[BCFHK]/.test(r.id)) throw new UsageError(`${item.profileFile}: rule id ${r.id} uses a reserved prefix (B, C, F, H or K)`);
    if (seen.has(r.id)) throw new UsageError(`${item.profileFile}: rule id ${r.id} appears twice`);
    seen.add(r.id);
  }
  return { name: `custom ${item.profileFile}`, rows };
}

const BOXES = '| [ ] | [ ] | [ ] |';

export function buildChecklist(brief, briefDir, { catalogue = false, needsLabels = deriveTokens(brief).tokens.needsLabels } = {}) {
  const out = [];
  const profiles = brief.inspirations.map((i) => loadProfileRules(i, briefDir)).filter(Boolean);
  out.push(`# Rule checklist for ${brief.brand.name}`);
  out.push('');
  out.push(`Profiles: ${profiles.length ? profiles.map((p) => p.name).join(', ') : 'none'}.`);
  out.push('Mark each row PASS, FAIL or NOT CHECKED. A row you did not look at is NOT CHECKED, never PASS. Give the evidence beside each mark.');
  for (const p of profiles) {
    out.push('', `## Profile ${p.name}`, '', '| ID | Rule | How to check | PASS | FAIL | NOT CHECKED |', '|---|---|---|---|---|---|');
    for (const r of p.rows) out.push(`| ${r.id} | ${r.cells[1]} | ${r.cells[3]} ${BOXES}`);
  }
  const limits = parseRows(readOwn('SKILL.md'), /^H[0-9]+$/, 3, 'SKILL.md');
  out.push('', '## Hard limits', '', '| ID | Limit | How to check | PASS | FAIL | NOT CHECKED |', '|---|---|---|---|---|---|');
  for (const r of limits) out.push(`| ${r.id} | ${r.cells[1]} | ${r.cells[2]} ${BOXES}`);
  if (needsLabels) {
    out.push('', '## Conditional rows (the series colours are less than 3:1 apart)', '', '| ID | Rule | How to check | PASS | FAIL | NOT CHECKED |', '|---|---|---|---|---|---|');
    out.push(`| K1 | Every chart series has a text label or a key entry; colour is never the only way to tell series apart. | Look at each figure: each series is named next to its bar or in a key. ${BOXES}`);
  }
  if (catalogue) {
    const rows = parseRows(readOwn(join('references', 'fix-catalogue.md')), /^F[A-Z][0-9]+$/, 5, 'fix-catalogue.md');
    out.push('', '## Fix catalogue: look for these defects (PASS means the defect is absent)', '', '| ID | Defect | How to spot it | PASS | FAIL | NOT CHECKED |', '|---|---|---|---|---|---|');
    for (const r of rows) out.push(`| ${r.id} | ${r.cells[1]} | ${r.cells[2]} ${BOXES}`);
  }
  return `${out.join('\n')}\n`;
}

// ---------------------------------------------------------------------------------------------------------------
// Output scan (best effort)
// ---------------------------------------------------------------------------------------------------------------

const cc2 = (...codes) => codes.map((c) => String.fromCharCode(c)).join('');
const INVISIBLE_IN_TEXT = new RegExp(`[${cc2(0xad)}${cc2(0x200b)}-${cc2(0x200f)}${cc2(0x2060)}${cc2(0xfeff)}]`, 'g');
const ENTITY_MAP = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', sol: '/', bsol: '\\', tab: '\t', newline: '\n', nbsp: ' ', lpar: '(', rpar: ')', period: '.', num: '#', comma: ',', semi: ';', equals: '=', excl: '!', quest: '?', lsqb: '[', rsqb: ']', lbrace: '{', rbrace: '}', commat: '@', shy: '', hyphen: '-', dash: '-' });

export function decodeEntities(s) {
  return s.replace(/&(?:#[xX]([0-9a-fA-F]{1,6})|#([0-9]{1,7})|([A-Za-z][A-Za-z0-9]{1,31}));?/g, (m, hx, dc, nm) => {
    if (hx || dc) {
      const cp = hx ? parseInt(hx, 16) : parseInt(dc, 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return Object.hasOwn(ENTITY_MAP, nm.toLowerCase()) ? ENTITY_MAP[nm.toLowerCase()] : m;
  });
}

const INLINE_TAGS = new Set(['a', 'b', 'i', 'u', 'em', 'strong', 'span', 'small', 'sup', 'sub', 'code', 'mark', 'wbr', 'abbr', 'cite', 'q', 's', 'font']);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp']);

// A small tag reader, not a browser parser: comments are dropped, attributes may be quoted, unquoted or follow a
// quote without a space, character references in values are decoded, script and style bodies are kept as raw text.
export function parseHtml(src) {
  const events = [];
  const push = (e) => { if (events.length >= LIMITS.htmlEvents) throw new UsageError(`the page has more than ${LIMITS.htmlEvents} tags and texts; too many to scan`); events.push(e); };
  const lower = src.toLowerCase();
  const n = src.length;
  let i = 0;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt === -1) { push({ type: 'text', text: src.slice(i), at: i }); break; }
    if (lt > i) push({ type: 'text', text: src.slice(i, lt), at: i });
    if (src.startsWith('<!--', lt)) {
      let end = n;
      if (src.startsWith('<!-->', lt)) end = lt + 5;
      else if (src.startsWith('<!--->', lt)) end = lt + 6;
      else {
        const a = src.indexOf('-->', lt + 4);
        const b = src.indexOf('--!>', lt + 4);
        if (a !== -1 && (b === -1 || a < b)) end = a + 3;
        else if (b !== -1) end = b + 4;
      }
      push({ type: 'comment', at: lt });
      i = end;
      continue;
    }
    if (src.startsWith('<!', lt) || src.startsWith('<?', lt)) {
      const gt = src.indexOf('>', lt);
      push({ type: 'decl', at: lt });
      i = gt === -1 ? n : gt + 1;
      continue;
    }
    const m = /^<(\/?)([A-Za-z][^\s/>]*)/.exec(src.slice(lt, lt + 300));
    if (!m) { push({ type: 'text', text: '<', at: lt }); i = lt + 1; continue; }
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    let j = lt + m[0].length;
    const attrs = [];
    for (;;) {
      while (j < n && /[\s/]/.test(src[j])) j += 1;
      if (j >= n) break;
      if (src[j] === '>') { j += 1; break; }
      let s = j;
      while (j < n && !/[\s/>=]/.test(src[j])) j += 1;
      if (j === s) { j += 1; continue; }
      const an = src.slice(s, j).toLowerCase();
      while (j < n && /\s/.test(src[j])) j += 1;
      let value = '';
      if (src[j] === '=') {
        j += 1;
        while (j < n && /\s/.test(src[j])) j += 1;
        if (src[j] === '"' || src[j] === "'") {
          const e = src.indexOf(src[j], j + 1);
          if (e === -1) { value = src.slice(j + 1); j = n; } else { value = src.slice(j + 1, e); j = e + 1; }
        } else {
          s = j;
          while (j < n && !/[\s>]/.test(src[j])) j += 1;
          value = src.slice(s, j);
        }
      }
      attrs.push({ name: an, value: decodeEntities(value) });
    }
    if (closing) { push({ type: 'end', name, at: lt }); i = j; continue; }
    push({ type: 'start', name, attrs, at: lt });
    i = j;
    if (RAW_TEXT.has(name)) {
      // an end tag is "</name" followed by whitespace, "/", ">" or the end of the text ("</scriptx" is not one)
      let close = lower.indexOf(`</${name}`, i);
      while (close !== -1 && !/[\s/>]/.test(src[close + name.length + 2] ?? '>')) close = lower.indexOf(`</${name}`, close + 1);
      const stop = close === -1 ? n : close;
      push({ type: 'raw', name, attrs, text: src.slice(i, stop), at: i });
      if (close === -1) { i = n; } else { const gt = src.indexOf('>', close); i = gt === -1 ? n : gt + 1; }
    }
  }
  return events;
}

const ADDRESS_ATTRS = new Set(['href', 'src', 'srcset', 'poster', 'action', 'formaction', 'ping', 'data', 'manifest', 'background', 'xlink:href', 'codebase']);
const LOAD_ELEMENTS = new Set(['base', 'link', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'form']);
// The words a script uses to reach the network. Joined from pieces so this file holds no such call itself.
const jn = (...parts) => parts.join('');
const JS_NETWORK = [
  [jn('fe', 'tch', '\\s*\\('), jn('fe', 'tch', '(')],
  [jn('XMLHttp', 'Request'), jn('XMLHttp', 'Request')],
  [jn('send', 'Beacon'), jn('send', 'Beacon')],
  [jn('Web', 'Socket'), jn('Web', 'Socket')],
  [jn('Event', 'Source'), jn('Event', 'Source')],
  [jn('imp', 'ort', '\\s*\\('), jn('imp', 'ort', '(')],
  [jn('import', 'Scripts'), jn('import', 'Scripts')],
  [jn('new\\s+(?:Shared)?Wor', 'ker'), jn('new Wor', 'ker')],
].map(([source, label]) => [new RegExp(`\\b${source}`, 'i'), label]);

// The kind of address a value is: 'relative' (fine), 'fragment' (fine), or what makes it a finding.
export function addressKind(value) {
  const v = String(value).replace(/[\t\n\r]/g, '').replace(/^[\u0000- ]+/, '').trim();
  if (v === '' || v.startsWith('#')) return 'fragment';
  if (/^[\\/]{2}/.test(v) || /^[\\/][\\/]/.test(v)) return 'protocol-relative address';
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(v);
  if (!scheme) return 'relative';
  const s = scheme[1].toLowerCase();
  if (s === 'mailto' || s === 'tel') return 'relative';
  if (s === 'data' || s === 'javascript' || s === 'vbscript') return `${s}: scheme`;
  return 'absolute address';
}

// CSS escapes: a backslash and 1 to 6 hex digits (and one space after them) is a character; a backslash and any other
// character is that character; a backslash at a line end is nothing. Decoded before matching.
export function unescapeCss(css) {
  return css.replace(/\\(?:([0-9a-fA-F]{1,6})[ \t\n\r\f]?|([\s\S]))/g, (m, hx, ch) => {
    if (hx) { const cp = parseInt(hx, 16); return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : '\ufffd'; }
    return /[\n\r\f]/.test(ch) ? '' : ch;
  });
}

function cssFindings(raw) {
  const out = [];
  const css = unescapeCss(raw);
  if (/@import\b/i.test(css)) out.push('@import');
  if (/image-set\s*\(/i.test(css)) out.push('image-set(');
  for (const m of css.matchAll(/url\s*\(\s*(["']?)([^)"']*)\1\s*\)/gi)) if (addressKind(decodeEntities(m[2])) !== 'fragment') out.push(`url(${m[2].slice(0, 40)})`);
  return out;
}

// Script text that joins string pieces: the pieces are put together and the result is tested for what a network
// call or an address is made of. Only a hit that is not there before joining counts.
const JOIN_JUNCTION = /(["'`])\s*(?:\+|,)\s*(["'`])|(["'`])\s*\)?\s*\.\s*concat\s*\(\s*(["'`])|(["'`])\s*\]\s*\.\s*join\s*\(\s*(["'`])\6\s*\)/g;
const NETWORK_WORDS = [jn('fe', 'tch'), jn('XMLHttp', 'Request'), jn('send', 'Beacon'), jn('Web', 'Socket'), jn('Event', 'Source'), jn('import', 'Scripts')];
const ADDRESS_PIECES = [/\bhttps?:/i, /(?:^|[^:\w])\/\/[a-z0-9]/i, /\bwww\./i, ...NETWORK_WORDS.map((w) => new RegExp(`\\b${w}\\b`, 'i'))];
export function scriptBuildsAddress(text) {
  const joined = text.replace(JOIN_JUNCTION, '').replace(/(["'`])\s*,\s*(["'`])/g, '');
  if (joined === text) return false;
  return ADDRESS_PIECES.some((re) => re.test(joined) && !re.test(text));
}

const COMMON_WORDS = new Set(['apple', 'box', 'linear', 'notion', 'slack', 'square', 'stripe', 'swift', 'pages', 'calm', 'pocket', 'things', 'mail', 'notes', 'settings', 'phone', 'app', 'board', 'card', 'sheet', 'glass', 'mood']);
export const BUILTIN_NAMES = Object.freeze([
  ['Trello', false], ['Atlassian', false], ['Jira', false], ['SF Pro', false], ['SF Symbols', false], ['Human Interface Guidelines', false],
  ['Apple', true], ['iPhone', true], ['iPad', true], ['macOS', true], ['iOS', true], ['San Francisco', true], ['Liquid Glass', true],
]);

function nameMatcher(name) {
  const body = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu');
}

export function scanHtml(text, personNames = []) {
  const events = parseHtml(text);
  const hits = [];
  const lineStarts = [0];
  for (let k = 0; k < text.length; k += 1) if (text.charCodeAt(k) === 10) lineStarts.push(k + 1);
  const lineAt = (at) => { let lo = 0; let hi = lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= at) lo = mid; else hi = mid - 1; } return lo + 1; };
  const add = (at, level, what) => { if (hits.length > LIMITS.scanHits) return; if (hits.length === LIMITS.scanHits) { hits.push({ line: lineAt(at), level: 'FINDING', what: `more than ${LIMITS.scanHits} findings; the scan stopped adding lines` }); return; } if (!hits.some((h) => h.line === lineAt(at) && h.what === what)) hits.push({ line: lineAt(at), level, what }); };
  const segs = [];
  let gap = false;
  const pushSeg = (text, at, joins) => { segs.push({ text, at, joinPrev: joins && !gap && segs.length > 0 }); gap = false; };
  let csp = null;
  for (const ev of events) {
    if (ev.type === 'comment') continue;
    if ((ev.type === 'start' || ev.type === 'end') && !INLINE_TAGS.has(ev.name)) gap = true;
    if (ev.type === 'decl' || ev.type === 'raw') gap = true;
    if (ev.type === 'text') pushSeg(decodeEntities(ev.text), ev.at, true);
    if (ev.type === 'start') {
      if (LOAD_ELEMENTS.has(ev.name)) add(ev.at, 'FINDING', `<${ev.name}> element`);
      const attr = (nm) => ev.attrs.find((a) => a.name === nm)?.value;
      if (ev.name === 'meta') {
        const eq = String(attr('http-equiv') ?? '').trim().toLowerCase();
        if (eq === 'refresh') add(ev.at, 'FINDING', 'meta refresh');
        if (eq === 'content-security-policy') csp = String(attr('content') ?? '');
      }
      for (const a of ev.attrs) {
        if (a.name.length > 2 && a.name.startsWith('on')) add(ev.at, 'FINDING', `inline event handler ${a.name}`);
        if (a.name === 'style') {
          for (const f of cssFindings(a.value)) add(ev.at, 'FINDING', `style attribute loads from outside (${f})`);
          if (a.value.includes('\\')) add(ev.at, 'REVIEW', 'review: a backslash in a style attribute (a CSS escape can hide a word or an address)');
        }
        if (ADDRESS_ATTRS.has(a.name)) {
          const tokens = a.name === 'srcset' ? a.value.split(/[\s,]+/).filter(Boolean) : [a.value];
          for (const tk of tokens) {
            const kind = addressKind(tk);
            if (kind === 'relative' || kind === 'fragment') continue;
            const click = (ev.name === 'a' || ev.name === 'area') && a.name === 'href' ? ' (in a link: opens on click, not a load)' : '';
            add(ev.at, 'FINDING', `${a.name} on <${ev.name}> holds a ${kind}${click}`);
          }
        } else if (a.value) { pushSeg(a.value, ev.at, false); gap = true; }
      }
    }
    if (ev.type === 'raw') {
      const isData = ev.name === 'script' && /json/i.test(ev.attrs.find((a) => a.name === 'type')?.value ?? '');
      if (ev.name === 'script' && !isData) {
        for (const [re, label] of JS_NETWORK) { const m = re.exec(ev.text); if (m) add(ev.at + m.index, 'FINDING', `script uses ${label}`); }
        if (scriptBuildsAddress(ev.text)) add(ev.at, 'REVIEW', 'review: script builds an address or a network call from pieces of text');
      }
      if (ev.name === 'style') {
        for (const f of cssFindings(ev.text)) add(ev.at, 'FINDING', `style loads from outside (${f})`);
        if (ev.text.includes('\\')) add(ev.at, 'REVIEW', 'review: a backslash in a style block (a CSS escape can hide a word or an address)');
      }
      pushSeg(ev.name === 'textarea' || ev.name === 'title' ? decodeEntities(ev.text) : ev.text, ev.at, false);
      gap = true;
    }
  }
  const strict = csp !== null && /default-src\s+'none'/i.test(csp) && /script-src\s+[^;]*'sha256-/i.test(csp) && !/'unsafe-|\*|https?:/i.test(csp);
  if (!strict) hits.push({ line: 0, level: 'REVIEW', what: csp === null ? "no content security policy meta; a strict one has default-src 'none' and hashed script-src and style-src" : 'the content security policy is not strict (needs default-src none, hashed script-src, no unsafe or host source)' });

  // product and vendor names: whole words, any case, after tags and comments are dropped and references decoded
  const matchers = [
    ...BUILTIN_NAMES.map(([name, review]) => ({ name, review })),
    ...personNames.map((name) => ({ name, review: COMMON_WORDS.has(name.trim().toLowerCase()) })),
  ].map((m) => ({ ...m, re: nameMatcher(m.name) }));
  let plain = '';
  const starts = [];
  for (const sg of segs) {
    if (!sg.joinPrev && plain) plain += ' ';
    starts.push({ from: plain.length, at: sg.at });
    plain += sg.text.replace(INVISIBLE_IN_TEXT, '').normalize('NFKC');
  }
  for (const m of matchers) {
    m.re.lastIndex = 0;
    for (let r = m.re.exec(plain); r; r = m.re.exec(plain)) {
      let k = 0;
      while (k + 1 < starts.length && starts[k + 1].from <= r.index) k += 1;
      add(starts[k].at, m.review ? 'REVIEW' : 'FINDING', m.review ? `review: is this a product reference? "${r[0]}"` : `names the product or vendor "${r[0]}"`);
    }
  }
  return hits.sort((a, b) => a.line - b.line);
}

// ---------------------------------------------------------------------------------------------------------------
// ---------------------------------------------------------------------------------------------------------------
// Writing (the only write of this program)
// ---------------------------------------------------------------------------------------------------------------

// Create target only when it does not exist. A hard link does that atomically; on a file system without hard links
// the same is done with an exclusive create. `link` can be replaced in a test.
export function createNoClobber(tmp, target, content, link = linkSync) {
  try { link(tmp, target); return; } catch (e) {
    if (e.code === 'EEXIST') throw new UsageError(`${target} already exists; use --force to replace it`);
    if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EMLINK'].includes(e.code)) throw e;
  }
  try { writeFileSync(target, content, { flag: 'wx', mode: 0o644 }); } catch (e) {
    if (e.code === 'EEXIST') throw new UsageError(`${target} already exists; use --force to replace it`);
    throw e;
  }
}

export function writeOut(outPath, content, { force = false, protect = [] } = {}) {
  const abs = resolve(outPath);
  const name = basename(abs);
  if (!/\.(json|md)$/i.test(name)) throw new UsageError('--out must end in .json or .md');
  const dir = dirname(abs);
  let realDir;
  try { realDir = realpathSync(dir); } catch { throw new UsageError(`the folder for --out does not exist: ${dir}`); }
  const target = join(realDir, name);
  let existing = null;
  try { existing = lstatSync(target); } catch { /* not there */ }
  if (existing && existing.isSymbolicLink()) throw new UsageError(`--out is a symbolic link, refused: ${target}`);
  for (const p of protect) {
    let real;
    try { real = realpathSync(p); } catch { continue; }
    if (real === target) throw new UsageError('--out would overwrite an input file, refused');
  }
  const tmp = join(realDir, `.${name}.${process.pid}.tmp`);
  writeFileSync(tmp, content, { flag: 'wx', mode: 0o644 });
  try {
    if (force) renameSync(tmp, target);
    else {
      createNoClobber(tmp, target, content);
      unlinkSync(tmp);
    }
  } catch (e) {
    try { unlinkSync(tmp); } catch { /* already gone */ }
    throw e;
  }
  return target;
}

// ---------------------------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------------------------

// pack-check: lists the files of a skill folder that must not ship. The allowed list is the one in references/editions.md
// (the basic table and "Detailed edition only"); everything else is listed: dotfiles (such as .DS_Store), files over 1 MB,
// symbolic links and any file the list does not name. Reads only; bounded by PACK_LIMITS.
export const PACK_LIMITS = Object.freeze({ entries: 2000, depth: 6, fileBytes: 1024 * 1024 });
export function documentedFiles(editionsText) {
  const files = new Set();
  const basic = (editionsText.split('## Basic open edition')[1] ?? '').split('\n## ')[0];
  const detailed = (editionsText.split('## Detailed edition only')[1] ?? '').split('\n## ')[0];
  const take = (line) => { for (const m of line.matchAll(/`([A-Za-z0-9._/-]+\.[A-Za-z0-9]+)`/g)) files.add(m[1]); };
  for (const line of basic.split('\n').filter((l) => l.startsWith('|'))) take(line);
  for (const line of detailed.split('\n').filter((l) => l.startsWith('- `'))) take(line.split(': ')[0]);
  return files;
}
export function packCheck(folder) {
  const root = resolve(folder);
  let editions;
  try { editions = readFileSync(join(root, 'references', 'editions.md'), 'utf8'); } catch { throw new UsageError('pack-check: this folder has no references/editions.md, so there is no documented file list'); }
  const allowed = documentedFiles(editions);
  if (allowed.size < 5) throw new UsageError('pack-check: references/editions.md names too few files to check against');
  const found = [];
  let entries = 0;
  let truncated = false;
  const walk = (dir, rel, depth) => {
    for (const name of readdirSync(dir).sort()) {
      if (entries >= PACK_LIMITS.entries) { truncated = true; return; }
      entries += 1;
      const path = rel ? `${rel}/${name}` : name;
      const st = lstatSync(join(dir, name));
      const why = [];
      if (path.split('/').some((seg) => seg.startsWith('.'))) why.push('hidden file or folder (for example .DS_Store)');
      if (st.isSymbolicLink()) why.push('symbolic link');
      else if (st.isDirectory()) {
        if (depth >= PACK_LIMITS.depth) why.push(`deeper than ${PACK_LIMITS.depth} folders`);
        else walk(join(dir, name), path, depth + 1);
      } else {
        if (st.size > PACK_LIMITS.fileBytes) why.push(`over ${PACK_LIMITS.fileBytes / 1024 / 1024} MB (${st.size} bytes)`);
        if (!allowed.has(path)) why.push('not in the file list of references/editions.md');
      }
      if (why.length) found.push({ path, why });
    }
  };
  walk(root, '', 0);
  return { found, entries, truncated, documented: allowed.size };
}

// What scan-output says it cannot see, in its last output line (SKILL.md says the same)
export const SCAN_LIMITS_TEXT = 'scan-output is best effort, not a browser. It cannot see: addresses a script builds at run time in general (only some joining of text pieces is flagged for review), names written with look-alike letters from other alphabets, text inside images, or anything a browser reads differently from this small tag reader. '
  + 'The deciding check for any page is the network log of a real browser; for a page from the generator of the detailed edition, build-page.mjs check also proves the page is exactly generator output.';

const USAGE = [
  'Usage: node inspire.mjs <command> ...',
  '  check-brief <design-brief.json>',
  '  checklist <design-brief.json> [--catalogue] [--tokens <tokens.json>] [--out <file.md>] [--force]',
  '  contrast <foreground> <background> [--need <ratio>]',
  '  contrast-pairs <tokens.json> [--all]',
  '  tokens <design-brief.json> [--out <tokens.json>] [--force]',
  '  scan-output <design-brief.json> <file>...',
  '  pack-check <skill-folder>',
  'Exit 0 ok, 2 usage or input error, 3 a finding.',
].join('\n');

function parseArgs(argv, valueOpts, flagOpts) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (valueOpts.includes(key)) {
        if (i + 1 >= argv.length) throw new UsageError(`--${key} needs a value`);
        opts[key] = argv[i + 1];
        i += 1;
      } else if (flagOpts.includes(key)) opts[key] = true;
      else throw new UsageError(`unknown option --${key}`);
    } else pos.push(a);
  }
  return { pos, opts };
}

function readTokens(path) {
  const raw = readText(path, TEXT_MAX_BYTES);
  let doc;
  try { doc = JSON.parse(raw); } catch (e) { throw new UsageError(`tokens: not valid JSON (${e.message})`); }
  const problems = validateTokensStrict(doc);
  if (problems.length) { const err = new UsageError(problems.join('\n')); err.problems = problems; throw err; }
  return doc;
}

export function main(argv = process.argv.slice(2), io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  const [cmd, ...rest] = argv;
  try {
    switch (cmd) {
      case 'check-brief': {
        const { pos } = parseArgs(rest, [], []);
        if (pos.length !== 1) throw new UsageError('check-brief needs one file');
        loadBrief(pos[0]);
        io.out(`OK ${basename(pos[0])}\n`);
        return 0;
      }
      case 'checklist': {
        const { pos, opts } = parseArgs(rest, ['out', 'tokens'], ['catalogue', 'force']);
        if (pos.length !== 1) throw new UsageError('checklist needs one file');
        const brief = loadBrief(pos[0]);
        const needsLabels = opts.tokens ? readTokens(opts.tokens).needsLabels === true : undefined;
        const text = buildChecklist(brief, dirname(resolve(pos[0])), { catalogue: Boolean(opts.catalogue), needsLabels });
        if (opts.out) io.out(`wrote ${writeOut(opts.out, text, { force: Boolean(opts.force), protect: [pos[0]] })}\n`);
        else io.out(text);
        return 0;
      }
      case 'contrast': {
        const { pos, opts } = parseArgs(rest, ['need'], []);
        if (pos.length !== 2) throw new UsageError('contrast needs a foreground and a background colour');
        const r = ratio(pos[0], pos[1]);
        const need = opts.need === undefined ? null : Number(opts.need);
        if (need !== null && !(need >= 1 && need <= 21)) throw new UsageError('--need must be a number from 1 to 21');
        io.out([`Contrast ${floor2(r)}:1 (${pos[0]} on ${pos[1]})`, `Text, needs 4.5:1: ${r >= 4.5 ? 'passes' : 'fails'}`, `Large text and graphics, needs 3:1: ${r >= 3 ? 'passes' : 'fails'}`].join('\n') + '\n');
        if (need !== null && r < need) { io.err(`FINDING ${floor2(r)}:1 is under ${need}:1\n`); return 3; }
        return 0;
      }
      case 'contrast-pairs': {
        const { pos, opts } = parseArgs(rest, [], ['all']);
        if (pos.length !== 1) throw new UsageError('contrast-pairs needs one tokens file');
        const { all, count, findings, notes } = findPairProblems(readTokens(pos[0]));
        const line = (p) => `${p.note ? 'NOTE' : p.pass ? 'PASS' : 'FINDING'} ${pairLine(p)}${p.note ? ' (every series needs a text label or key entry)' : ''}\n`;
        if (opts.all) for (const p of all) io.out(line(p));
        else { for (const p of findings) io.out(line(p)); for (const p of notes) io.out(line(p)); }
        io.out(`${count} pairs, ${findings.length} findings${notes.length ? `, ${notes.length} notes` : ''}\n`);
        return findings.length ? 3 : 0;
      }
      case 'tokens': {
        const { pos, opts } = parseArgs(rest, ['out'], ['force']);
        if (pos.length !== 1) throw new UsageError('tokens needs one brief file');
        const brief = loadBrief(pos[0]);
        const { tokens, failures } = deriveTokens(brief);
        const shape = validateTokensStrict(tokens);
        if (shape.length) throw new UsageError(`the brief gives a value a tokens file cannot hold, nothing written:\n${shape.join('\n')}`);
        const { findings } = findPairProblems(tokens);
        for (const c of tokens.changes) io.err(`CHANGE ${c.theme} ${c.token}: ${c.from} -> ${c.to}\n`);
        io.err(`NOTE neutral: ${tokens.neutralFrom}; series from: ${tokens.seriesFrom.join(', ')}\n`);
        for (const w of tokens.warnings) io.err(`WARNING ${w}\n`);
        if (failures.length || findings.length) {
          for (const f of failures) io.err(`FINDING ${f}\n`);
          for (const p of findings) io.err(`FINDING ${pairLine(p)}\n`);
          io.err('nothing written\n');
          return 3;
        }
        const json = `${JSON.stringify(tokens, null, 2)}\n`;
        if (opts.out) io.out(`wrote ${writeOut(opts.out, json, { force: Boolean(opts.force), protect: [pos[0]] })}\n`);
        else io.out(json);
        return 0;
      }
      case 'scan-output': {
        const { pos } = parseArgs(rest, [], []);
        if (pos.length < 2) throw new UsageError('scan-output needs a brief and at least one file');
        const brief = loadBrief(pos[0]);
        const names = brief.inspirations.map((i) => i.named).filter((n) => typeof n === 'string' && n.trim().length >= 2);
        let findings = 0;
        let reviews = 0;
        for (const file of pos.slice(1)) {
          for (const h of scanHtml(readText(file, SCAN_MAX_BYTES), names)) {
            if (h.level === 'FINDING') findings += 1; else reviews += 1;
            io.out(`${h.level} ${file}${h.line ? `:${h.line}` : ''}: ${h.what}\n`);
          }
        }
        io.out(`${pos.length - 1} files, ${findings} findings, ${reviews} to review\n`);
        io.out(`${SCAN_LIMITS_TEXT}\n`);
        return findings ? 3 : 0;
      }
      case 'pack-check': {
        const { pos } = parseArgs(rest, [], []);
        if (pos.length !== 1) throw new UsageError('pack-check needs one folder');
        const r = packCheck(pos[0]);
        for (const f of r.found) io.out(`MUST NOT SHIP ${f.path}: ${f.why.join('; ')}\n`);
        if (r.truncated) io.out(`MUST NOT SHIP the folder has more than ${PACK_LIMITS.entries} entries; the rest was not read\n`);
        io.out(`${r.entries} entries checked against ${r.documented} documented files, ${r.found.length + (r.truncated ? 1 : 0)} must not ship\n`);
        return r.found.length || r.truncated ? 3 : 0;
      }
      default:
        io.err(`${USAGE}\n`);
        return 2;
    }
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(`${e.message}\n`);
      return 2;
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}

