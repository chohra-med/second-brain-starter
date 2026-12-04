// Shared helpers for the log adapters. Standard library only.
// An adapter returns { id, label, status, note, location, sessions, daily, prompts, plan, extra }.
//   sessions: [{ records: [{ ts, model, input, output, cacheRead, w5, w1, sub }] }]   detailed, one record per model reply
//   daily:    [{ date, messages, sessions, ioTokens, models: {name: tokens} }]       day totals only (no hours, no cache split)
//   prompts:  { ts: [ms, ...], sessions: n }                                          timestamps of typed prompts, nothing else
// Adapters read token counts, model names and timestamps. They never return prompt text, paths or names of projects.
import fs from 'node:fs';
import path from 'node:path';

const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9_.:\/\-\[\]]{0,63}$/;
export const safeModel = (m) => (typeof m === 'string' && MODEL_RE.test(m) ? m : 'unknown');
export const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function* walk(dir, test, depth = 8) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth > 0) yield* walk(p, test, depth - 1); }
    else if (e.isFile() && test(e.name, p)) yield p;
  }
}

export function* lines(file) {
  let buf;
  try { buf = fs.readFileSync(file, 'utf8'); } catch { return; }
  let start = 0;
  while (start < buf.length) {
    let end = buf.indexOf('\n', start);
    if (end < 0) end = buf.length;
    if (end > start) yield buf.slice(start, end);
    start = end + 1;
  }
}

export const exists = (p) => { try { fs.statSync(p); return true; } catch { return false; } };
export const empty = (id, label, location, status, note) => ({ id, label, location, status, note, sessions: [], daily: [], prompts: null, plan: null, extra: {} });
