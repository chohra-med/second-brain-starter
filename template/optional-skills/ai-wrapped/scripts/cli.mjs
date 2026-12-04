#!/usr/bin/env node
// ai-wrapped: one entry point. `ai-wrapped reel` renders the 9:16 film, `ai-wrapped page` builds the scroll page,
// `ai-wrapped stats` prints the numbers as JSON. Every flag after the command is passed through. Add --sample for the demo.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [cmd = 'help', ...rest] = process.argv.slice(2);
const MAP = { reel: 'reel.mjs', page: 'build.mjs', stats: 'stats.mjs' };
if (!MAP[cmd]) {
  console.log(`ai-wrapped: your year with AI coding tools, from the logs on this machine.

  ai-wrapped reel  [--sample]   render the 9:16 reel (1080x1920 mp4)
  ai-wrapped page  [--sample]   build the scroll page and a PNG per card
  ai-wrapped stats [--sample]   print the numbers as JSON

  Common flags: --source claude|codex|antigravity|all, --year 2026, --from D --to D, --period all, --tz ZONE, --prices FILE
  Reel flags:   --out FILE.mp4, --music FILE, --html-only, --story ID|all (one short video per scene)
  Nothing is uploaded. Use --sample for anything you plan to post.`);
  process.exit(cmd === 'help' || cmd === '--help' || cmd === '-h' ? 0 : 2);
}
process.exit(spawnSync('node', [path.join(HERE, MAP[cmd]), ...rest], { stdio: 'inherit' }).status ?? 1);
