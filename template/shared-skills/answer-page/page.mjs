#!/usr/bin/env node
// Builds a page the person answers on, and reads the answers back. No network call, no program started.
//   node page.mjs build --data <questions.json> --out <page.html> [--target file|artifact]
//   node page.mjs chat  --data <questions.json>
//   node page.mjs read  --data <questions.json> [--file <pasted.txt> | --rows <rows.json>]   (default: standard input)
// Only `build` writes, and only the --out file: a new file, or the same page as this script built it before.
// Exit codes: 0 every open question answered, 3 usable but something to ask or read, 4 answers not usable, 2 usage or file error.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MARKER = '<!-- built by the answer-page skill -->';
const END = 'End of page answers';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NOTE_LIMIT = 2000;

export class Unusable extends Error {}

function need(condition, message) {
  if (!condition) throw new Error(`questions file: ${message}`);
}

function textField(value, name, required = false) {
  if (value === undefined && !required) return '';
  need(typeof value === 'string' && (!required || value.trim() !== ''), `${name} must be ${required ? 'a non-empty ' : ''}text`);
  return value;
}

function slugField(value, name) {
  need(typeof value === 'string' && SLUG.test(value) && value.length <= 60, `${name} must be lowercase letters, digits and single hyphens, 60 at most`);
  return value;
}

export function readSpec(raw) {
  need(raw && typeof raw === 'object' && !Array.isArray(raw), 'it must be one JSON object');
  need(Array.isArray(raw.items) && raw.items.length >= 1 && raw.items.length <= 30, 'items must be a list of 1 to 30 questions');
  const seen = new Set();
  const items = raw.items.map((item, index) => {
    const where = `item ${index + 1}`;
    need(item && typeof item === 'object', `${where} must be an object`);
    const id = slugField(item.id, `${where} id`);
    need(!seen.has(id), `${where}: the id ${id} is used twice`);
    seen.add(id);
    const status = item.status ?? 'open';
    need(status === 'open' || status === 'done', `${where}: status is open or done`);
    const choices = (item.choices ?? []).map((choice) => {
      need(choice && typeof choice === 'object', `${where}: each choice must be an object`);
      return {
        value: slugField(choice.value, `${where} choice value`),
        label: textField(choice.label, `${where} choice label`, true),
        means: textField(choice.means, `${where} choice means`),
        recommended: choice.recommended === true,
      };
    });
    if (status === 'open' && choices.length > 0) {
      need(choices.length >= 2 && choices.length <= 4, `${where}: give 2 to 4 choices, or none for a typed answer`);
      need(new Set(choices.map((choice) => choice.value)).size === choices.length, `${where}: two choices have the same value`);
      need(choices.filter((choice) => choice.recommended).length === 1, `${where}: mark exactly one choice as recommended`);
    }
    const link = textField(item.link, `${where} link`);
    need(link === '' || /^https:\/\/\S+$/.test(link), `${where}: a link starts with https://`);
    const clean = {
      id, status, title: textField(item.title, `${where} title`, true), what: textField(item.what, `${where} what`), link,
      why: textField(item.why, `${where} why`), reply: textField(item.reply, `${where} reply`, status === 'done'), choices,
    };
    // The revision changes when the question changes, so an answer to an older wording is never applied to a newer one.
    const { status: _status, ...content } = clean;
    return { ...clean, rev: createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 8) };
  });
  return { page: slugField(raw.page, 'page'), title: textField(raw.title, 'title', true), intro: textField(raw.intro, 'intro'), items };
}

const escapeHtml = (value) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderPage(spec, target = 'file') {
  const css = readFileSync(path.join(HERE, 'assets', 'page.css'), 'utf8');
  const script = `\n${readFileSync(path.join(HERE, 'assets', 'page.js'), 'utf8').replace(/\r\n/g, '\n')}`;
  const data = JSON.stringify(spec).replace(/</g, '\\u003c');
  const body = `${MARKER}\n<main id="app"><noscript>This page needs scripts. Ask your assistant to ask the questions in the chat.</noscript></main>\n<script type="application/json" id="page-data">${data}</script>\n<script>${script}</script>\n`;
  const head = `<title>${escapeHtml(spec.title)}</title>\n<style>\n${css}</style>\n`;
  // A published artifact page gets its document wrapper and its own security policy from the host.
  if (target === 'artifact') return head + body;
  const hash = createHash('sha256').update(script, 'utf8').digest('base64');
  const policy = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n${head}</head>\n<body>\n${body}</body>\n</html>\n`;
}

export function chatText(spec) {
  const open = spec.items.filter((item) => item.status === 'open');
  const lines = [spec.title, ...(spec.intro ? [spec.intro] : []), ''];
  open.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.title}`);
    for (const part of [item.what, item.link, item.reply && `Latest from your assistant: ${item.reply}`]) if (part) lines.push(`   ${part}`);
    item.choices.forEach((choice, at) => lines.push(`   ${String.fromCharCode(97 + at)}) ${choice.label}${choice.recommended ? ' (recommended)' : ''}${choice.means ? `: ${choice.means}` : ''}`));
    if (item.why) lines.push(`   Why: ${item.why}`);
    if (item.choices.length === 0) lines.push('   Type your answer.');
    lines.push('');
  });
  lines.push(open.length === 0 ? 'Nothing is waiting for you.' : 'Reply with the number and the letter, or your own words, for example "1a, 2: next week".');
  return `${lines.join('\n')}\n`;
}

export function parseBlock(text, spec) {
  const lines = text.split('\n').map((line) => line.trim());
  const start = lines.findIndex((line) => line.startsWith('Page answers '));
  if (start < 0) throw new Unusable('no line starts with "Page answers"');
  if (lines[start] !== `Page answers ${spec.page}`) throw new Unusable(`these answers are for another page, not ${spec.page}`);
  const end = lines.indexOf(END, start);
  if (end < 0) throw new Unusable(`the block is cut off: the line "${END}" is missing`);
  return lines.slice(start + 1, end).filter(Boolean).map((line) => {
    const match = line.match(/^(\S+) ([0-9a-f]{8}) (\S+) (".*")$/s);
    let note;
    try { note = match && JSON.parse(match[4]); } catch { note = null; }
    if (typeof note !== 'string') throw new Unusable(`this line cannot be read: ${line.slice(0, 80)}`);
    return { item: match[1], rev: match[2], choice: match[3] === '-' ? '' : match[3], note };
  });
}

export function parseRows(raw, spec) {
  if (!Array.isArray(raw)) throw new Unusable('the rows file must hold a JSON list, one object for each saved answer');
  // A saved row of a finished question is history. The page keeps it; it is not asked again.
  const done = new Set(spec.items.filter((item) => item.status === 'done').map((item) => item.id));
  return raw.filter((row) => row?.page === spec.page && !done.has(row.item)).map((row) => {
    if (![row.item, row.rev, row.choice, row.note].every((value) => typeof value === 'string')) throw new Unusable('a saved answer needs the text fields item, rev, choice and note');
    return { item: row.item, rev: row.rev, choice: row.choice, note: row.note };
  });
}

export function report(entries, spec) {
  const answers = [];
  const stale = [];
  const ignored = [];
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.item)) throw new Unusable(`the question ${entry.item} is answered twice`);
    seen.add(entry.item);
    const item = spec.items.find((candidate) => candidate.id === entry.item);
    const note = entry.note.trim();
    if (!item) ignored.push({ item: entry.item, reason: 'no such question' });
    else if (item.status === 'done') stale.push({ item: item.id, reason: 'the question is already done', choice: entry.choice, note });
    else if (item.rev !== entry.rev) stale.push({ item: item.id, reason: 'the question changed after this answer', choice: entry.choice, note });
    else if (entry.choice && !item.choices.some((choice) => choice.value === entry.choice)) ignored.push({ item: item.id, reason: `no such choice: ${entry.choice}` });
    else if (note.length > NOTE_LIMIT) ignored.push({ item: item.id, reason: `the note is longer than ${NOTE_LIMIT} characters` });
    else if (entry.choice || note) {
      const choice = item.choices.find((candidate) => candidate.value === entry.choice);
      answers.push({ item: item.id, title: item.title, choice: entry.choice, label: choice?.label ?? '', recommended: choice?.recommended ?? false, note });
    }
  }
  // A question with choices is settled by a choice; a typed question is settled by its note.
  const settled = new Set(answers.filter((answer) => answer.choice || spec.items.find((item) => item.id === answer.item).choices.length === 0).map((answer) => answer.item));
  const unanswered = spec.items.filter((item) => item.status === 'open' && !settled.has(item.id)).map((item) => item.id);
  const comments = answers.filter((answer) => answer.choice && answer.note).map((answer) => answer.item);
  const complete = unanswered.length === 0 && comments.length === 0 && stale.length === 0 && ignored.length === 0;
  return { page: spec.page, complete, answers, unanswered, comments, stale, ignored };
}

// Windows editors often start a text file with a byte order mark.
const readText = (file) => readFileSync(file, 'utf8').replace(/^\uFEFF/, '');

// A page is replaced only when this script built it for the same page name.
function builtHere(text, page) {
  const lines = text.replace(/\r\n/g, '\n');
  return (lines.startsWith('<!doctype html>') || lines.startsWith('<title>'))
    && lines.includes(`${MARKER}\n<main id="app">`) && lines.includes(`<script type="application/json" id="page-data">{"page":"${page}",`);
}

function writePage(out, html, page) {
  let current = null;
  try { current = lstatSync(out); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (current && (!current.isFile() || !builtHere(readFileSync(out, 'utf8'), page))) throw new Error(`${out} exists and is not this page as this skill built it; nothing written`);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, html, current ? {} : { flag: 'wx' });
}

function main(argv) {
  const [command, ...rest] = argv;
  const allowed = { build: ['--data', '--out', '--target'], chat: ['--data'], read: ['--data', '--file', '--rows'] }[command];
  if (!allowed) throw new Error('usage: page.mjs build|chat|read --data <questions.json> (see SKILL.md)');
  const options = {};
  for (let at = 0; at < rest.length; at += 2) {
    if (!allowed.includes(rest[at]) || rest[at + 1] === undefined) throw new Error(`unknown or incomplete option: ${rest[at]}`);
    options[rest[at].slice(2)] = rest[at + 1];
  }
  if (!options.data) throw new Error('--data <questions.json> is required');
  const spec = readSpec(JSON.parse(readText(options.data)));
  if (command === 'chat') {
    process.stdout.write(chatText(spec));
    return 0;
  }
  if (command === 'build') {
    const target = options.target ?? 'file';
    if (target !== 'file' && target !== 'artifact') throw new Error('--target is file or artifact');
    if (!options.out?.endsWith('.html')) throw new Error('--out <page.html> is required');
    const out = path.resolve(options.out);
    writePage(out, renderPage(spec, target), spec.page);
    console.log(out);
    return 0;
  }
  if (options.file && options.rows) throw new Error('give --file or --rows, not both');
  const source = readText(options.rows ?? options.file ?? 0);
  try {
    let entries;
    if (options.rows) {
      let rows;
      try { rows = JSON.parse(source); } catch { throw new Unusable('the rows file is not JSON'); }
      entries = parseRows(rows, spec);
    } else entries = parseBlock(source, spec);
    const result = report(entries, spec);
    console.log(JSON.stringify(result, null, 2));
    return result.complete ? 0 : 3;
  } catch (error) {
    if (!(error instanceof Unusable)) throw error;
    console.log(JSON.stringify({ page: spec.page, usable: false, reason: error.message }, null, 2));
    return 4;
  }
}

function startedAsProgram() {
  try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

if (process.argv[1] && startedAsProgram()) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`answer-page: ${error.message}`);
    process.exitCode = 2;
  }
}
