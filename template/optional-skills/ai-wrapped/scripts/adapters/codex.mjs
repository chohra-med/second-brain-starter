// OpenAI Codex CLI adapter. Reads ~/.codex/sessions/**.jsonl and ~/.codex/archived_sessions/**.jsonl.
// Token fields, as they appear in real rollout files:
//   {"type":"token_usage_record","payload":{"response_id":..., "usage":{input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens, total_tokens}}}
//   {"type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{...same fields...},"last_token_usage":{...}}}}
// input_tokens INCLUDES cached_input_tokens (OpenAI convention), so fresh input = input_tokens - cached_input_tokens.
// output_tokens includes reasoning_output_tokens. The model name comes from the latest {"type":"turn_context"} line.
// One rollout file is one THREAD, and most threads are not conversations you started. The first line says which:
//   {"type":"session_meta","payload":{"id":..., "source": "vscode"|"cli"|"exec"|{"subagent":...}, "thread_source": "user"|"agent_created_thread"|"automation"|...}}
// source {subagent:{thread_spawn}} = a sub-agent a conversation spawned; {subagent:{other:"guardian"}} = an automatic review;
// "exec" = a scripted `codex exec` run. A session is marked human when it is a top-level thread ("vscode" = the desktop
// app, "cli") that no agent or automation created. One conversation can have several rollout files with the same id:
// they are merged. Tokens are counted from every file, whoever started it.
// The plan of each month comes from rate_limits.plan_type on the token_count events.
// A turn you started is an {"type":"event_msg","payload":{"type":"task_started"}} line in a thread you started: only its time is read.
// Method: usage records, deduplicated by response id across files, when a file has them; otherwise the growth of the
// running total between token_count events (repeated events add nothing).
import path from 'node:path';
import { safeModel, num, lines, walk, exists, empty } from './common.mjs';

const rec = (ts, model, u) => {
  const cached = num(u.cached_input_tokens);
  return { ts, model, input: Math.max(0, num(u.input_tokens) - cached), output: num(u.output_tokens), cacheRead: cached, w5: num(u.cache_write_input_tokens), w1: 0, sub: false };
};

export function collect({ home, dir }) {
  const root = dir || path.join(home, '.codex');
  const out = empty('codex', 'Codex CLI', '~/.codex/sessions', 'not-installed', 'No ~/.codex folder on this machine.');
  if (!exists(root)) return out;
  const seenFile = new Set(), seenResp = new Set();
  out.turns = []; // the time of each turn you started, nothing else
  let files = 0, altTokens = 0, plan = null;
  const byId = new Map(), planMonths = {}, kinds = { human: 0, scripted: 0, agentCreated: 0, spawned: 0, review: 0, duplicateFiles: 0 };
  const RANK = ['free', 'go', 'plus', 'prolite', 'pro'];
  for (const sub of ['sessions', 'archived_sessions']) {
    for (const file of walk(path.join(root, sub), (n) => n.endsWith('.jsonl'))) {
      const base = path.basename(file);
      if (seenFile.has(base)) continue;
      seenFile.add(base); files++;
      let model = 'unknown', meta = null; const started = [];
      const fromRecords = [], fromCounts = [];
      let prev = null;
      for (const line of lines(file)) {
        const isCtx = line.indexOf('"turn_context"') >= 0, isCount = line.indexOf('"token_count"') >= 0, isRec = line.indexOf('"token_usage_record"') >= 0;
        if (!meta && line.indexOf('"session_meta"') >= 0 && line.indexOf('"session_meta"') < 200) { try { meta = JSON.parse(line).payload || {}; } catch {} continue; }
        if (line.indexOf('"task_started"') >= 0) { try { const o = JSON.parse(line); const ts = Date.parse(o.timestamp); if (o.type === 'event_msg' && o.payload && o.payload.type === 'task_started' && !Number.isNaN(ts)) started.push(ts); } catch {} continue; }
        if (!isCtx && !isCount && !isRec) continue;
        let o; try { o = JSON.parse(line); } catch { continue; }
        const p = o.payload || {};
        if (o.type === 'turn_context') { if (p.model) model = safeModel(p.model); continue; }
        const ts = Date.parse(o.timestamp); if (Number.isNaN(ts)) continue;
        if (o.type === 'token_usage_record' && p.usage) {
          const id = typeof p.response_id === 'string' ? p.response_id : null;
          if (id) { if (seenResp.has(id)) continue; seenResp.add(id); }
          fromRecords.push(rec(ts, model, p.usage));
        } else if (o.type === 'event_msg' && p.type === 'token_count') {
          const pt = p.rate_limits && p.rate_limits.plan_type;
          if (typeof pt === 'string' && /^[a-z_]{2,20}$/.test(pt)) { plan = pt; const mo = String(o.timestamp).slice(0, 7), had = planMonths[mo]; if (!had || RANK.indexOf(pt) > RANK.indexOf(had)) planMonths[mo] = pt; }
          const info = p.info; if (!info || !info.total_token_usage) continue;
          const cur = info.total_token_usage;
          let d;
          if (prev && num(cur.total_tokens) >= num(prev.total_tokens)) {
            if (num(cur.total_tokens) === num(prev.total_tokens)) { prev = cur; continue; }
            d = {}; for (const k of ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens']) d[k] = Math.max(0, num(cur[k]) - num(prev[k]));
          } else d = prev ? (info.last_token_usage || cur) : cur;
          prev = cur;
          fromCounts.push(rec(ts, model, d));
        }
      }
      const tot = (a) => a.reduce((s, r) => s + r.input + r.output + r.cacheRead + r.w5, 0);
      altTokens += tot(fromCounts);
      const records = fromRecords.length ? fromRecords : fromCounts;
      // which kind of thread this file is
      const src = meta ? meta.source : null, ts = meta ? String(meta.thread_source || '') : '';
      const kind = src && typeof src === 'object' ? (JSON.stringify(src).indexOf('thread_spawn') >= 0 ? 'spawned' : 'review') : src === 'exec' ? 'scripted' : ts === 'agent_created_thread' || ts === 'automation' ? 'agentCreated' : 'human';
      const id = meta && typeof meta.id === 'string' ? meta.id : base;
      if (kind === 'human') for (const ts of started) out.turns.push(ts);
      const had = byId.get(id);
      if (had) { kinds.duplicateFiles++; for (const r of records) had.records.push(r); if (records.length && !had.listed) { had.listed = true; out.sessions.push(had); } continue; }
      kinds[kind]++;
      const sess = { records, human: kind === 'human', kind, listed: records.length > 0 };
      byId.set(id, sess);
      if (records.length) out.sessions.push(sess);
    }
  }
  const plans = { free: null, plus: 'ChatGPT Plus', pro: 'ChatGPT Pro', team: 'ChatGPT Team', business: 'ChatGPT Business', enterprise: 'ChatGPT Enterprise', edu: 'ChatGPT Edu' };
  out.plan = plan && plans[plan] ? plans[plan] : null;
  out.status = out.sessions.length ? 'found' : 'no-token-counts';
  out.note = out.sessions.length ? `${files} session files, ${out.sessions.length} with token counts.` : `${files} session files, none with token counts.`;
  out.planMonths = planMonths;
  out.extra = { files, runningTotalTokens: altTokens, threads: kinds };
  return out;
}
