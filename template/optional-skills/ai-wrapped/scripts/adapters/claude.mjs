// Claude Code adapter. Three places, three levels of detail:
//   1. ~/.claude/projects/**.jsonl      transcripts: every model reply with its token counts (Claude Code deletes these
//                                        after cleanupPeriodDays, 30 by default, so they rarely cover a whole year)
//   2. ~/.claude/stats-cache.json       Claude Code's own day totals: messages, sessions, input+output tokens per model,
//                                        and one running total per model WITH its cache counts (modelUsage). It can
//                                        stop being updated, so check lastComputedDate.
//   3. ~/.claude/history.jsonl          prompt history: only the timestamp and session id of each line are read
// Replies are deduplicated by message id across ALL files, so a resumed or forked session is not counted twice.
// A session = one top-level transcript (sub-agent files belong to their parent and never count as sessions).
// It is marked human when its id has a typed prompt in history.jsonl; with no history file, when it was not started
// by the SDK (entrypoint sdk-*). The prompt history also gives the sessions of months whose transcripts are gone.
import fs from 'node:fs';
import path from 'node:path';
import { safeModel, num, lines, exists, empty } from './common.mjs';

export function collect({ home, dir }) {
  const root = dir || path.join(home, '.claude');
  const projects = path.join(root, 'projects');
  const out = empty('claude', 'Claude Code', '~/.claude', 'not-installed', 'No ~/.claude folder on this machine.');
  if (!exists(root)) return out;

  // 3 (read first, the transcripts need its session ids). prompt history: timestamp and session id only
  const hist = path.join(root, 'history.jsonl');
  const histSess = new Map(); let histTs = null;
  if (exists(hist)) {
    histTs = [];
    for (const line of lines(hist)) {
      let o; try { o = JSON.parse(line); } catch { continue; }
      if (typeof o.timestamp !== 'number') continue;
      histTs.push(o.timestamp);
      if (typeof o.sessionId === 'string') { let a = histSess.get(o.sessionId); if (!a) histSess.set(o.sessionId, a = []); a.push(o.timestamp); }
    }
  }

  // 1. transcripts
  const seen = new Set();
  let perFileCalls = 0, perFileTokens = 0, dupCalls = 0, dupTokens = 0, files = 0, projectDirs = 0;
  let pds = [];
  try { pds = fs.readdirSync(projects, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch {}
  for (const pd of pds) {
    projectDirs++;
    const pdir = path.join(projects, pd.name);
    let entries = [];
    try { entries = fs.readdirSync(pdir, { withFileTypes: true }); } catch {}
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
      const group = [path.join(pdir, e.name)];
      const sub = path.join(pdir, e.name.slice(0, -6), 'subagents');
      try { for (const s of fs.readdirSync(sub, { withFileTypes: true })) if (s.isFile() && /^agent-.*\.jsonl$/.test(s.name)) group.push(path.join(sub, s.name)); } catch {}
      const records = []; let entry = '';
      group.forEach((file, idx) => {
        files++;
        const byId = new Map(), anon = [];
        for (const line of lines(file)) {
          if (line.indexOf('"assistant"') < 0) continue;
          let o; try { o = JSON.parse(line); } catch { continue; }
          if (o.type !== 'assistant' || !o.message || !o.message.usage) continue;
          if (idx === 0 && !entry && typeof o.entrypoint === 'string') entry = o.entrypoint;
          const m = o.message; if (m.model === '<synthetic>') continue;
          const ts = Date.parse(o.timestamp); if (Number.isNaN(ts)) continue;
          const u = m.usage, cc = u.cache_creation || {};
          const w1 = num(cc.ephemeral_1h_input_tokens);
          const w5 = cc.ephemeral_5m_input_tokens != null ? num(cc.ephemeral_5m_input_tokens) : Math.max(0, num(u.cache_creation_input_tokens) - w1);
          const rec = { ts, model: safeModel(m.model), input: num(u.input_tokens), output: num(u.output_tokens), cacheRead: num(u.cache_read_input_tokens), w5, w1, sub: idx > 0 };
          if (typeof m.id === 'string' && m.id) byId.set(m.id, rec); else anon.push(rec);
        }
        for (const [id, r] of byId) {
          const n = r.input + r.output + r.cacheRead + r.w5 + r.w1;
          perFileCalls++; perFileTokens += n;
          if (seen.has(id)) { dupCalls++; dupTokens += n; continue; }
          seen.add(id); records.push(r);
        }
        for (const r of anon) { perFileCalls++; perFileTokens += r.input + r.output + r.cacheRead + r.w5 + r.w1; records.push(r); }
      });
      if (records.length) out.sessions.push({ records, human: histTs ? histSess.has(e.name.slice(0, -6)) : !/^sdk/.test(entry) });
    }
  }

  // 2. day totals kept by Claude Code itself
  try {
    const sc = JSON.parse(fs.readFileSync(path.join(root, 'stats-cache.json'), 'utf8'));
    const tok = new Map((sc.dailyModelTokens || []).map((d) => [d.date, d.tokensByModel || {}]));
    for (const d of sc.dailyActivity || []) {
      if (!/^\d{4}-\d\d-\d\d$/.test(d.date)) continue;
      const models = {}; let io = 0;
      for (const [k, v] of Object.entries(tok.get(d.date) || {})) { models[safeModel(k)] = num(v); io += num(v); }
      out.daily.push({ date: d.date, messages: num(d.messageCount), sessions: num(d.sessionCount), ioTokens: io, models });
    }
    // the running total per model over ALL the days above, cache counts included (the days themselves only have input+output)
    out.dailyTotals = {};
    for (const [k, u] of Object.entries(sc.modelUsage || {})) out.dailyTotals[safeModel(k)] = { input: num(u.inputTokens), output: num(u.outputTokens), cacheRead: num(u.cacheReadInputTokens), cacheWrite: num(u.cacheCreationInputTokens) };
  } catch {}

  if (histTs) out.prompts = { ts: histTs, sessionTs: [...histSess.values()].map((a) => a[a.length - 1]), bySession: [...histSess.values()] };

  // plan and retention: three keys, nothing else from these files
  try {
    const acc = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8')).oauthAccount || {};
    const t = String(acc.organizationType || '');
    const names = { claude_max: 'Claude Max', claude_pro: 'Claude Pro', claude_team: 'Claude Team', claude_enterprise: 'Claude Enterprise' };
    const tier = String(acc.organizationRateLimitTier || '').match(/(max_\d+x)/);
    out.planTier = tier ? tier[1] : t === 'claude_pro' ? 'pro' : null;
    if (names[t]) out.plan = names[t]; else if (/subscription/.test(String(acc.billingType || ''))) out.plan = 'a subscription';
  } catch {}
  let cleanup = null;
  try { const s = JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8')); if (typeof s.cleanupPeriodDays === 'number') cleanup = s.cleanupPeriodDays; } catch {}

  const any = out.sessions.length || out.daily.length || (out.prompts && out.prompts.ts.length);
  out.status = out.sessions.length ? 'found' : any ? 'partial' : 'no-token-counts';
  out.note = out.sessions.length ? `${files} transcript files in ${projectDirs} project folders.` : any ? 'No transcripts left, only day totals or prompt history.' : 'Folder exists but holds no usage logs.';
  out.extra = { files, projectDirs, perFileCalls, perFileTokens, dupCalls, dupTokens, cleanupPeriodDays: cleanup };
  return out;
}
