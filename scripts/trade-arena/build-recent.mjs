#!/usr/bin/env node
// Writes frontend/arcade/trade-arena/data/recent/: short copies of the archive for races that start after the
// bots' data cutoff. data/raw/ is only read. Run again whenever data/raw/ or engine/recent.js changes.
//   node scripts/trade-arena/build-recent.mjs          write
//   node scripts/trade-arena/build-recent.mjs --check  exit 1 when a copy is missing, stale or unexpected
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { RECENT_FROM, WARMUP_BARS } from '../../frontend/arcade/trade-arena/engine/recent.js';

const DATA = fileURLToPath(new URL('../../frontend/arcade/trade-arena/data/', import.meta.url));
const UNUSED = new Set(['tq', 'rawClose', 'dividends', 'splits']); // columns no race reads

/** The columns of one archive file from WARMUP_BARS before `from` to its end. */
export function recentCopy(archive, from) {
  const n = archive.t.length;
  let before = archive.t.findIndex(t => t >= Date.parse(from));
  if (before < 0) before = n;
  const first = Math.max(0, before - WARMUP_BARS);
  return Object.fromEntries(Object.entries(archive).filter(([k]) => !UNUSED.has(k))
    .map(([k, v]) => [k, Array.isArray(v) && v.length === n ? v.slice(first) : v]));
}

function main(check) {
  const problems = [];
  let bytes = 0;
  for (const [group, from] of Object.entries(RECENT_FROM)) {
    const source = path.join(DATA, 'raw', group), target = path.join(DATA, 'recent', group);
    const names = readdirSync(source).filter(name => name.endsWith('.json')).sort();
    mkdirSync(target, { recursive: true });
    for (const name of names) {
      const text = JSON.stringify(recentCopy(JSON.parse(readFileSync(path.join(source, name), 'utf8')), from)) + '\n';
      const file = path.join(target, name);
      bytes += text.length;
      if (!check) writeFileSync(file, text);
      else if (!existsSync(file) || readFileSync(file, 'utf8') !== text) problems.push(`stale ${group}/${name}`);
    }
    for (const name of readdirSync(target)) if (!names.includes(name)) { if (check) problems.push(`unexpected ${group}/${name}`); else rmSync(path.join(target, name)); }
  }
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; return; }
  console.log(`${check ? 'checked' : 'wrote'} data/recent: ${(bytes / 1e6).toFixed(1)} MB`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main(process.argv.includes('--check'));
