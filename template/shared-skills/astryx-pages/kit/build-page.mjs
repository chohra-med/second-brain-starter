#!/usr/bin/env node
// build-page.mjs: joins a theme file, asx-components.css and a page body into one HTML file,
// so an agent never hand-pastes CSS. Node 22, standard library only, no network. Deterministic:
// the same inputs give the same bytes (no date, no random value).
//
// usage: node build-page.mjs --theme <theme-slug.css> --body <body.html> --title "<Two to four words>" --out <page.html>
//        [--components <asx-components.css>]   (default: asx-components.css beside this script)
//        [--script <asx-page.js>]              (default: asx-page.js beside this script; copy, tabs, dialog, notes)
//        [--second-theme <theme-slug.css>]     (review, report and scenes layouts only: a second brand with a switch on the page)
//        [--labels "<First>,<Second>"]         (the names on that switch; default: the theme slugs)
// A page whose <main> says data-asx-layout="review", "report" or "scenes" also gets the files in layouts/ (styles, script and the
// layer tokens worked out from the theme). Every other page is built exactly as before: the same inputs give the same bytes.
// "scenes" is the scene review of one reel or film: review.css, then scenes.css, and the same decide.js.
//
//
// --body is either
//   (a) a fragment: the markup that goes inside <body>, optionally starting with one
//       <style data-asx-page>...</style> block (the small page block, placed after the components), or
//   (b) a whole page made from a template: it holds the markers
//       /* ASX:THEME:BEGIN */ ... /* ASX:THEME:END */, /* ASX:COMPONENTS:BEGIN */ ... /* ASX:COMPONENTS:END */,
//       <!-- ASX:FONTS:BEGIN --> ... <!-- ASX:FONTS:END --> and <!-- ASX:SCRIPT:BEGIN --> ... <!-- ASX:SCRIPT:END -->; the build refreshes what sits between them,
//       sets <title> and the data-astryx-theme attribute, and keeps everything else (including its page block).
//
// Checks (exit 1 on a failure): every var(--x) used is defined by the theme, the components or the page block;
// no colour value (hex, rgb, hsl) in the components, the page block or an inline style attribute;
// the theme does not make the page link a web font (an old theme with an asx-fonts-url line still builds, with one WARN line
// and a failed check: remove that line from the theme); every asx-bars row and every asx-share part has a text label;
// on a page with <main data-asx-layout="status-first">: the parts in the fixed order, nothing done under "needs",
// and the archive line last.
// Warnings (exit code unchanged): a lead over 40 words, a path printed twice in one card, a decision in the open form.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layoutTokens } from './layouts/layout-tokens.mjs';
import { checkLayout } from './layouts/layout-checks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
  else { console.error(`Unexpected argument: ${argv[i]}`); process.exit(2); }
}
for (const k of ['theme', 'body', 'title', 'out']) {
  if (!args[k]) { console.error(`build-page: --${k} is required`); process.exit(2); }
}
const componentsPath = path.resolve(args.components || path.join(here, 'asx-components.css'));
const scriptPath = path.resolve(args.script || path.join(here, 'asx-page.js'));
const read = (p) => {
  try { return fs.readFileSync(path.resolve(p), 'utf8'); }
  catch (e) { console.error(`build-page: cannot read ${p}: ${e.message}`); process.exit(2); }
};
let theme = read(args.theme).replace(/\r\n/g, '\n').trimEnd();
let components = read(componentsPath).replace(/\r\n/g, '\n').trimEnd();
let script = read(scriptPath).replace(/\r\n/g, '\n').trimEnd();
if (script.includes('</script')) { console.error('build-page: the script file contains </script'); process.exit(2); }
let body = read(args.body).replace(/\r\n/g, '\n');

const slugMatch = theme.match(/data-astryx-theme="([^"]+)"/);
if (!slugMatch) { console.error('build-page: the theme file has no data-astryx-theme selector'); process.exit(2); }
const slug = slugMatch[1];
// review and report layouts: their files are added only here, so no other page changes
const layout = (body.replace(/<!--[\s\S]*?-->/g, '').match(/<main\b[^>]*\bdata-asx-layout="(review|report|scenes)"/) || [])[1];
const layoutProblems = [];
let themesAttr = '';
if (args['second-theme'] && !layout) { console.error('build-page: --second-theme works only with the review, report or scenes layout'); process.exit(2); }
if (layout) {
  const lay = (f) => read(path.join(here, 'layouts', f)).replace(/\r\n/g, '\n').trimEnd();
  const themes = [theme];
  if (args['second-theme']) themes.push(read(args['second-theme']).replace(/\r\n/g, '\n').trimEnd());
  const made = themes.map(layoutTokens);
  for (const m of made) layoutProblems.push(...m.problems);
  const labels = (args.labels || '').split(',').map((x) => x.trim().replace(/["<>&:]/g, ''));
  if (themes.length > 1) themesAttr = ` data-asx-themes="${made.map((m, i) => `${m.slug}:${labels[i] || m.slug}`).join(',')}"`;
  theme = [...themes, ...made.map((m) => m.css)].join('\n');
  components = [components, lay('review.css'), ...(layout === 'report' ? [lay('report.css')] : []), ...(layout === 'scenes' ? [lay('scenes.css')] : [])].join('\n');
  script = [script, lay('decide.js')].join('\n');
  if (script.includes('</script')) { console.error('build-page: a layout script contains </script'); process.exit(2); }
}
const fontsMatch = theme.match(/asx-fonts-url:\s*(\S+)/);
const fontsBlock = fontsMatch
  ? `<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="${fontsMatch[1]}">`
  : '<!-- no web font: the brand uses the system font -->';
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const title = escapeHtml(args.title);
const fontWarning = fontsMatch
  ? `this theme makes the page link a web font from ${new URL(fontsMatch[1]).host}: opening the page sends a request to that host. Remove the asx-fonts-url line from the theme file.`
  : null;
if (fontWarning) console.error(`WARN ${fontWarning}`);

const M = {
  theme: ['/* ASX:THEME:BEGIN */', '/* ASX:THEME:END */'],
  components: ['/* ASX:COMPONENTS:BEGIN */', '/* ASX:COMPONENTS:END */'],
  fonts: ['<!-- ASX:FONTS:BEGIN -->', '<!-- ASX:FONTS:END -->'],
  page: ['/* ASX:PAGE:BEGIN */', '/* ASX:PAGE:END */'],
  script: ['<!-- ASX:SCRIPT:BEGIN -->', '<!-- ASX:SCRIPT:END -->'],
};

function between(text, [b, e], content, label) {
  const i = text.indexOf(b), j = text.indexOf(e);
  if (i < 0 || j < 0 || j < i) { console.error(`build-page: the body lacks the ${label} markers`); process.exit(2); }
  return text.slice(0, i + b.length) + '\n' + content + '\n' + text.slice(j);
}

let page;
if (/^\s*<!doctype/i.test(body)) {
  page = body;
  for (const k of ['theme', 'components', 'fonts', 'page', 'script']) {
    if (!page.includes(M[k][0]) || !page.includes(M[k][1])) { console.error(`build-page: the page lacks the ${k} markers`); process.exit(2); }
  }
} else {
  let pageCss = '';
  body = body.replace(/^\s*<style data-asx-page>([\s\S]*?)<\/style>\s*/i, (_, css) => { pageCss = css.trim(); return ''; });
  page = `<!doctype html>
<html lang="en" data-astryx-theme="${slug}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title></title>
${M.fonts[0]}
${M.fonts[1]}
<style>
${M.theme[0]}
${M.theme[1]}
${M.components[0]}
${M.components[1]}
${M.page[0]}
${pageCss}
${M.page[1]}
</style>
</head>
<body>
${body.trim()}
${M.script[0]}
${M.script[1]}
</body>
</html>
`;
}
page = between(page, M.theme, theme, 'theme');
page = between(page, M.components, components, 'components');
page = between(page, M.fonts, fontsBlock, 'fonts');
page = between(page, M.script, `<script>\n${script}\n</script>`, 'script');
page = page.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);
page = page.replace(/(<html\b[^>]*?)\s+data-astryx-theme="[^"]*"/, '$1');
page = page.replace(/(<html\b[^>]*?)\s+data-asx-themes="[^"]*"/, '$1');
page = page.replace(/<html\b/, `<html data-astryx-theme="${slug}"${themesAttr}`);

// ---------- checks ----------
const problems = [];
const pageBlock = (page.match(/\/\* ASX:PAGE:BEGIN \*\/([\s\S]*?)\/\* ASX:PAGE:END \*\//) || ['', ''])[1];
const defined = new Set([...(theme + components + pageBlock).matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((m) => m[1]));
const used = new Set([...(components + pageBlock + [...page.matchAll(/style="([^"]*)"/g)].map((m) => m[1]).join(' ')).matchAll(/var\((--[a-zA-Z0-9-]+)/g)].map((m) => m[1]));
for (const u of used) if (!defined.has(u)) problems.push(`token ${u} is used but no theme, component or page block defines it`);
const colourRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
for (const [label, css] of [['components', components], ['page block', pageBlock]]) {
  const m = stripComments(css).match(colourRe);
  if (m) problems.push(`a colour value (${m[0]}) sits in the ${label}; put it in the theme file as a token and use the token`);
}
for (const m of page.matchAll(/style="([^"]*)"/g)) if (colourRe.test(m[1])) problems.push(`an inline style attribute holds a colour value: ${m[1]}`);
if ((page.match(/<style\b/g) || []).length !== 1) problems.push('the page must hold exactly one <style> block');
if (fontWarning) problems.push(`font link: ${fontWarning}`);
// text labels: series colours are not required to reach 3:1 against each other, so a bar row or a share-bar part
// must always be named in text (the label of the row, or an entry of the key under the share bar)
const markup = page.slice(page.indexOf('<body'));
const textOf = (h) => h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
for (const ul of markup.matchAll(/<ul\b[^>]*class="[^"]*\basx-bars\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/g)) {
  let n = 0;
  for (const li of ul[1].matchAll(/<li\b(?![^>]*asx-bars__mark)[^>]*>([\s\S]*?)<\/li>/g)) {
    n++;
    const label = li[1].match(/<[^>]*class="[^"]*\basx-bars__label\b[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div|p)>/);
    if (!label || !textOf(label[1])) problems.push(`an asx-bars row (number ${n}) has no text label (asx-bars__label)`);
    const val = li[1].match(/<[^>]*class="[^"]*\basx-bars__value\b[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div|p)>/);
    if (!val || !textOf(val[1])) problems.push(`an asx-bars row (number ${n}) has no text value (asx-bars__value)`);
  }
}
for (const sh of markup.matchAll(/<div\b[^>]*class="[^"]*\basx-share\b(?!__)[^"]*"[^>]*>([\s\S]*?)<\/div>/g)) {
  const parts = (sh[1].match(/class="[^"]*\basx-share__seg\b/g) || []).length;
  const after = markup.slice(sh.index + sh[0].length);
  const stop = after.search(/<\/figure>/); // two share bars may share one key at the end of the figure
  const near = stop < 0 ? after : after.slice(0, stop);
  const key = near.match(/<ul\b[^>]*class="[^"]*\basx-key\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/);
  const named = key ? [...key[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].filter((li) => textOf(li[1].replace(/<span[^>]*asx-key__dot[^>]*><\/span>/, ''))).length : 0;
  if (named < parts) problems.push(`an asx-share bar has ${parts} parts but only ${named} named in the key under it (asx-key)`);
}

// ---------- page-shape checks ----------
// WARN lines tell the author; they do not change the exit code. The status-first checks are FAIL, because a page
// opts in to them with <main data-asx-layout="status-first">.
const warnings = [];
const html = markup.replace(/<script\b[\s\S]*?<\/script>/g, ''); // the page's own html, without the kit script
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const LEAD_MAX = 40;
for (const m of html.matchAll(/<p\b[^>]*class="[^"]*\basx-lead__answer\b[^"]*"[^>]*>([\s\S]*?)<\/p>/g)) {
  const words = textOf(m[1]).split(/\s+/).filter(Boolean).length;
  if (words > LEAD_MAX) warnings.push(`the lead (asx-lead__answer) has ${words} words; keep it to ${LEAD_MAX} or fewer: what is ready, and what the person does next`);
}
// a path shown twice: once as an asx-path line and again in a copy row of the same card
// a card starts at <article> or at an element with class asx-card or asx-decision; a <section> ends the card before it
const cardStarts = new Set([...html.matchAll(/<article\b|<[a-z]+\b[^>]*class="[^"]*\basx-(?:card|decision)\b(?!__)/g)].map((m) => m.index));
const bounds = [...new Set([...cardStarts, ...[...html.matchAll(/<section\b/g)].map((m) => m.index)])].sort((a, b) => a - b);
for (const m of html.matchAll(/<span\b[^>]*class="[^"]*\basx-path\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g)) {
  const p = decode(textOf(m[1]));
  if (!p) continue;
  const from = Math.max(-1, ...bounds.filter((i) => i <= m.index));
  if (!cardStarts.has(from)) continue; // not inside a card
  const to = Math.min(html.length, ...bounds.filter((i) => i > m.index));
  const pres = [...html.slice(from, to).matchAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/g)].map((x) => decode(textOf(x[1])));
  if (pres.some((t) => t.includes(p))) warnings.push(`the path ${p} is printed twice in one card (an asx-path line and a copy row); keep only the copy row`);
}
// a decision card in the open form: why, other options and what happens after belong in one fold
for (const m of html.matchAll(/<article\b[^>]*class="[^"]*\basx-decision\b[^"]*"[^>]*>([\s\S]*?)<\/article>/g)) {
  const inner = m[1];
  const at = inner.search(/class="[^"]*\basx-decision__(?:alt|after)\b/);
  if (at >= 0 && !/<details\b/.test(inner.slice(0, at))) {
    const id = (m[0].match(/\bid="([^"]+)"/) || [, 'without id'])[1];
    warnings.push(`the decision ${id} shows why, other options and what happens after open; put them in one <details class="asx-fold"> after the recommendation (the compact decision)`);
  }
}
// status-first page: the fixed order, no part for finished work, the archive line last
const STATUS_FIRST = ['needs', 'defaults', 'ready', 'before', 'notchecked', 'overview', 'notes'];
if (/<main\b[^>]*\bdata-asx-layout="status-first"/.test(html)) {
  const parts = [...html.matchAll(/<section\b[^>]*\bdata-asx-part="([^"]*)"/g)].map((m) => ({ name: m[1], at: m.index }));
  const seen = new Set();
  let last = -1;
  for (const p of parts) {
    const i = STATUS_FIRST.indexOf(p.name);
    if (i < 0) { problems.push(`status-first page: the part "${p.name}" is not one of ${STATUS_FIRST.join(', ')}; finished work goes to the archive page`); continue; }
    if (seen.has(p.name)) problems.push(`status-first page: the part "${p.name}" appears twice`);
    else if (i < last) problems.push(`status-first page: "${p.name}" comes after "${STATUS_FIRST[last]}"; the order is ${STATUS_FIRST.join(', ')}`);
    seen.add(p.name); last = Math.max(last, i);
  }
  for (const must of ['needs', 'notes']) if (!seen.has(must)) problems.push(`status-first page: the part "${must}" is missing${must === 'needs' ? ' (keep it, with "Nothing needs you now" when it is empty)' : ''}`);
  const needs = parts.find((p) => p.name === 'needs');
  if (needs) {
    const next = parts.find((p) => p.at > needs.at);
    const block = html.slice(needs.at, next ? next.at : html.length);
    // a finished item is a card or decision whose head carries the Done badge; a PASS badge in a results table is evidence, not an item
    if (/class="[^"]*\basx-(?:decision|card)__head\b[^"]*"[^>]*>(?:(?!<\/div>)[\s\S])*?\basx-badge is-done\b/.test(block)) problems.push('status-first page: a done item sits under "needs"; move it to the archive page');
  }
  const arch = [...html.matchAll(/<p\b[^>]*class="[^"]*\basx-archive\b[^"]*"[^>]*>([\s\S]*?)<\/p>/g)];
  if (!arch.length) problems.push('status-first page: the archive line (<p class="asx-archive">) is missing; it names the page that keeps finished work');
  else {
    const a = arch[arch.length - 1];
    if (parts.length && a.index < parts[parts.length - 1].at) problems.push('status-first page: the archive line must come after the last part');
    if (!/\basx-path\b|<a\b/.test(a[1])) problems.push('status-first page: the archive line names no archive page (an asx-path or a link)');
  }
}

// ---------- local links open something (17 Dec 2026) ----------
// A file:// or relative link to a file that does not exist, or to a #name its page does not hold, is a WARN.
// Web addresses are not checked: the build makes no network call.
{
  const outFile = path.resolve(args.out), outDir = path.dirname(outFile), pages = new Map();
  const hrefs = new Set([...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/\bhref="([^"]+)"/g)].map((m) => decode(m[1])));
  for (const href of hrefs) {
    if (href.startsWith('#') || (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^file:/i.test(href))) continue;
    const hash = href.indexOf('#'), where = (hash < 0 ? href : href.slice(0, hash)).split('?')[0], name = hash < 0 ? '' : href.slice(hash + 1);
    if (!where) continue;
    let file;
    try { file = /^file:/i.test(where) ? fileURLToPath(where) : path.resolve(outDir, decodeURIComponent(where)); }
    catch { warnings.push(`the link ${href} is not a file address that can be opened`); continue; }
    if (file === outFile) continue;
    if (!fs.existsSync(file)) { warnings.push(`the link ${href} points to a file that does not exist`); continue; }
    if (name && /\.html?$/i.test(file) && fs.statSync(file).isFile()) {
      if (!pages.has(file)) pages.set(file, fs.readFileSync(file, 'utf8'));
      const id = decodeURIComponent(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp(`\\bid="${id}"`).test(pages.get(file))) warnings.push(`the link ${href} jumps to #${name}, which ${path.basename(file)} does not hold`);
    }
  }
}

if (layout) {
  problems.push(...layoutProblems);
  const c = checkLayout(layout, html.replace(/<!--[\s\S]*?-->/g, ''), textOf);
  problems.push(...c.problems); warnings.push(...c.warnings);
}

fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
fs.writeFileSync(path.resolve(args.out), page);
console.log(`built ${path.resolve(args.out)} (${page.length} bytes, theme ${slug}, ${page.split('\n').length} lines)`);
for (const w of warnings) console.error(`WARN ${w}`);
if (problems.length) {
  for (const p of problems) console.error(`FAIL ${p}`);
  process.exit(1);
}
console.log('PASS every token used is defined; no colour value outside the theme; one style block');
