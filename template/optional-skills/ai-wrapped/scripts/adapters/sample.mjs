// Sample data: an invented year for three tools, so the demo runs on a machine with no logs.
// Deterministic (seeded), built with the same record shape the real adapters return, so it exercises the whole pipeline.
import { empty } from './common.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function collectSample({ year }) {
  const r = rng(20260101 + year);
  const pick = (arr, w) => { let x = r() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < arr.length; i++) { x -= w[i]; if (x <= 0) return arr[i]; } return arr[arr.length - 1]; };
  const tools = [
    { id: 'claude', label: 'Claude Code', location: '~/.claude', share: 0.62, from: 0, to: 11, models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'], w: [60, 22, 12, 6], cache: [0.9, 0.035], plan: 'Claude Pro' },
    { id: 'codex', label: 'Codex CLI', location: '~/.codex/sessions', share: 0.26, from: 2, to: 10, models: ['gpt-sample-large', 'gpt-sample-mini'], w: [70, 30], cache: [0.8, 0], plan: null },
    { id: 'antigravity', label: 'Antigravity', location: '~/.gemini/antigravity', share: 0.12, from: 7, to: 11, models: ['gemini-sample-pro', 'gemini-sample-flash'], w: [65, 35], cache: [0.7, 0], plan: null },
  ];
  const out = tools.map((t) => ({ ...empty(t.id, t.label, t.location, 'found', 'Sample data, not real logs.'), plan: t.plan, planTier: t.id === 'claude' ? 'pro' : null }));
  const hourW = [1, 0.5, 0.2, 0, 0, 0.1, 0.6, 2, 4, 6, 7, 6, 4, 5, 7, 8, 7, 6, 5, 4, 5, 6, 4, 2];
  const now = Date.UTC(year, 11, 3, 12);
  const monthLoad = [0.5, 0.6, 0.8, 0.7, 1, 1.2, 0.4, 0.9, 1.3, 1.5, 1.9, 0.6];
  for (let doy = 0; doy < 366; doy++) {
    const day = Date.UTC(year, 0, 1 + doy);
    if (day > now || new Date(day).getUTCFullYear() !== year) break;
    const mo = new Date(day).getUTCMonth(), wd = new Date(day).getUTCDay();
    const off = (mo === 6 && new Date(day).getUTCDate() > 10 && new Date(day).getUTCDate() < 26) || r() < (wd === 0 || wd === 6 ? 0.45 : 0.1);
    if (off) continue;
    const nSess = 1 + Math.floor(r() * 4 * monthLoad[mo]);
    for (let s = 0; s < nSess; s++) {
      const avail = tools.filter((t) => mo >= t.from && mo <= t.to);
      const tool = pick(avail, avail.map((t) => t.share));
      const hour = pick(hourW.map((_, i) => i), hourW);
      let ts = day + hour * 3.6e6 + Math.floor(r() * 3.6e6);
      const n = 6 + Math.floor(r() * r() * 160 * monthLoad[mo]);
      const model = pick(tool.models, tool.w);
      const records = [];
      let ctx = 18000 + r() * 20000;
      for (let i = 0; i < n; i++) {
        ts += 5000 + Math.floor(r() * r() * r() * 5e5);
        ctx = Math.min(180000, ctx + 600 + r() * 2600);
        const read = Math.round(ctx * tool.cache[0]), write = Math.round(ctx * tool.cache[1] * (0.6 + r()));
        records.push({ ts, model: r() < 0.9 ? model : pick(tool.models, tool.w), input: Math.round(40 + r() * (tool.id === 'claude' ? 300 : ctx * 0.2)), output: Math.round(120 + r() * r() * 2600), cacheRead: read, w5: tool.id === 'claude' ? Math.round(write * 0.3) : 0, w1: tool.id === 'claude' ? Math.round(write * 0.7) : 0, sub: tool.id === 'claude' && r() < 0.3 });
      }
      const o = out[tools.indexOf(tool)]; o.sessions.push({ records });
      (o.turns || (o.turns = [])).push(...records.filter((_, i) => i % 9 === 0).map((x) => x.ts - 4000)); // a typed prompt every few replies
    }
  }
  return out;
}
