#!/usr/bin/env node
// Builds the AI Wrapped page from the logs on this machine, then exports one 1080x1920 PNG per card.
// Usage: node build.mjs [--source claude|codex|antigravity|all] [--year 2026 | --from D --to D | --period all] [--sample]
//                       [--out DIR] [--no-png] [--stats FILE] [--tz ZONE] [--prices FILE]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { render } from './render.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.resolve(HERE, '..');
const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const sample = a.includes('--sample');
const out = path.resolve(opt('--out', path.join(SKILL, 'out', sample ? 'sample' : '')));
fs.mkdirSync(out, { recursive: true });
const pass = [];
for (const k of ['--source', '--year', '--from', '--to', '--period', '--tz', '--prices', '--claude-dir', '--codex-dir', '--antigravity-dir']) if (opt(k, null)) pass.push(k, opt(k));
if (sample) pass.push('--sample');
const statsFile = opt('--stats', null);
if (!statsFile) console.log('reading logs in place (this can take a minute on a busy machine)...');
const stats = statsFile ? fs.readFileSync(statsFile, 'utf8') : execFileSync('node', [path.join(HERE, 'stats.mjs'), ...pass], { maxBuffer: 1 << 28 }).toString();
const D = JSON.parse(stats);
fs.writeFileSync(path.join(out, 'stats.json'), JSON.stringify(D, null, 1) + '\n');
const page = render(D);
fs.writeFileSync(path.join(out, 'ai-wrapped.html'), page.full);                // open this one in a browser
fs.writeFileSync(path.join(out, 'ai-wrapped.artifact.html'), page.fragment);   // same page without the document shell, for hosts that add their own
for (const s of D.sources) console.log(`${s.label}: ${s.calls ? `${s.firstDate} to ${s.lastDate}, ${s.sessions} sessions` : s.status + ' (' + s.note + ')'}`);
if (D.coverage && D.coverage.noLogMonths.length) console.log('months with no logs:', D.coverage.noLogMonths.join(', '));
console.log('wrote', path.join(out, 'ai-wrapped.html'));
if (!a.includes('--no-png') && !D.empty) {
  try { execFileSync('python3', [path.join(HERE, 'export-png.py'), path.join(out, 'ai-wrapped.html'), path.join(out, 'png')], { stdio: 'inherit' }); }
  catch { console.log('PNG export skipped: it needs Python Playwright (pip install playwright && playwright install chromium). The HTML page is complete without it.'); }
}
