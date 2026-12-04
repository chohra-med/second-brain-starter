// Google Antigravity adapter. Verified against real files on macOS (IDE and CLI builds, December 2026):
//   ~/.gemini/antigravity/brain/<conversation>/.system_generated/logs/**.jsonl
//   ~/.gemini/antigravity-cli/brain/<conversation>/.system_generated/logs/**.jsonl
// Each step the model produced is one JSON line with:
//   step_index, created_at, model, input_tokens, cache_read_tokens, output_tokens
// A message you typed is a line with "type":"USER_INPUT": only its step_index and created_at are read.
// input_tokens is fresh input only (cache_read_tokens is separate). The same step is stored in several files
// (transcript, transcript_full and their chunks), so steps are merged by step_index inside a conversation.
// Other Antigravity stores (the .pb and .db files) are binary and are not read.
import fs from 'node:fs';
import path from 'node:path';
import { safeModel, num, lines, walk, exists, empty } from './common.mjs';

export function collect({ home, dir }) {
  const base = dir || path.join(home, '.gemini');
  const roots = [path.join(base, 'antigravity', 'brain'), path.join(base, 'antigravity-cli', 'brain')];
  const out = empty('antigravity', 'Antigravity', '~/.gemini/antigravity', 'not-installed', 'No ~/.gemini/antigravity folder on this machine.');
  if (!roots.some(exists)) return out;
  let convs = 0, files = 0;
  out.turns = []; // the time of each message you typed, nothing else
  for (const root of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch {}
    for (const d of dirs) {
      const logs = path.join(root, d.name, '.system_generated', 'logs');
      if (!exists(logs)) continue;
      convs++;
      const steps = new Map(), typed = new Map();
      for (const file of walk(logs, (n) => n.endsWith('.jsonl'), 3)) {
        files++;
        for (const line of lines(file)) {
          if (line.indexOf('"USER_INPUT"') >= 0) { try { const o = JSON.parse(line); const ts = Date.parse(o.created_at); if (o.type === 'USER_INPUT' && typeof o.step_index === 'number' && !Number.isNaN(ts)) typed.set(o.step_index, ts); } catch {} continue; }
          if (line.indexOf('"input_tokens"') < 0) continue;
          let o; try { o = JSON.parse(line); } catch { continue; }
          if (typeof o.input_tokens !== 'number' || typeof o.step_index !== 'number') continue;
          const ts = Date.parse(o.created_at); if (Number.isNaN(ts)) continue;
          const had = steps.get(o.step_index);
          if (had && had.model !== 'unknown') continue;
          steps.set(o.step_index, { ts, model: o.model ? safeModel(o.model) : 'unknown', input: num(o.input_tokens), output: num(o.output_tokens), cacheRead: num(o.cache_read_tokens), w5: 0, w1: 0, sub: false });
        }
      }
      if (steps.size) out.sessions.push({ records: [...steps.values()] });
      for (const ts of typed.values()) out.turns.push(ts);
    }
  }
  out.status = out.sessions.length ? 'found' : 'no-token-counts';
  out.note = out.sessions.length ? `${convs} conversations with step logs, ${out.sessions.length} with token counts.` : 'Installed, but no step logs with token counts were found.';
  out.extra = { files, conversations: convs };
  return out;
}
