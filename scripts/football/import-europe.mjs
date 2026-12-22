// Turns a local clone of openfootball/champions-league (CC0) into europe.csv, the
// European cup matches that link the country ratings.
//
//   node scripts/football/import-europe.mjs <path to the clone>
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EUROPE_NAMES } from './europe-names.mjs';
import { DATA } from './matches.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const COUNTRY = { ROU: 'ROM', MCO: 'FRA', LIE: 'SUI' };
const HEADER = 'Season,Competition,Date,Neutral,HomeCountry,HomeTeam,AwayCountry,AwayTeam,Home90,Away90';

/** The score after 90 minutes: '4-3 pen. 1-1 a.e.t. (1-1, 0-1)' was 1-1. Null when awarded or not played. */
export function ninety(text) {
  if (/awarded|cancelled/.test(text)) return null;
  const found = /a\.e\.t\./.test(text) ? /\((\d+)-(\d+)/.exec(text) : /^(\d+)-(\d+)/.exec(text);
  return found ? [Number(found[1]), Number(found[2])] : null;
}

/** One football.txt file as [{ date, stage, home, homeCountry, away, awayCountry, score }]. */
export function parseCup(text, season) {
  const first = Number(season.slice(0, 4));
  const out = [];
  let stage = '';
  let date = null;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(#|=|$)/.test(line)) continue;
    if (line.startsWith('▪')) { stage = line.slice(1).trim(); continue; }
    const day = /^\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\w{3}) (\d+)(?: (\d{4}))?\s*$/.exec(line);
    if (day) {
      const month = MONTHS.indexOf(day[1]) + 1;
      // The 2019-20 season finished in August 2020; every other one ends by June.
      const year = day[3] ? Number(day[3]) : month >= 6 && !(date?.startsWith(String(first + 1)) && month > Number(date.slice(5, 7)) - 1) ? first : first + 1;
      date = `${year}-${String(month).padStart(2, '0')}-${day[2].padStart(2, '0')}`;
      continue;
    }
    const match = /^\s+(?:\d\d:\d\d\s+)?(.+?) \((\w{3})\)\s+v (.+?) \((\w{3})\)\s+(.*)$/.exec(line);
    if (!match) throw new Error(`${season}: cannot read "${line.trim()}"`);
    out.push({ date, stage, home: match[1], homeCountry: match[2], away: match[3], awayCountry: match[4], score: match[5].trim() });
  }
  return out;
}

function main(clone) {
  const rows = [];
  for (const season of readdirSync(clone).filter((name) => /^\d{4}-\d{2}$/.test(name) && statSync(path.join(clone, name)).isDirectory()).sort()) {
    for (const file of readdirSync(path.join(clone, season)).filter((name) => name.endsWith('.txt')).sort()) {
      const text = readFileSync(path.join(clone, season, file), 'utf8');
      const matches = parseCup(text, season);
      const stated = Number(/^# Matches\s+(\d+)/m.exec(text)?.[1]);
      if (stated !== matches.length) throw new Error(`${season}/${file}: ${matches.length} matches read, ${stated} stated`);
      for (const { date, stage, home, homeCountry, away, awayCountry, score } of matches) {
        const [hc, ac] = [homeCountry, awayCountry].map((code) => COUNTRY[code] ?? code);
        const [h, a] = [EUROPE_NAMES[hc]?.[home], EUROPE_NAMES[ac]?.[away]];
        const goals = ninety(score);
        if (!h || !a || !goals) continue;
        // Finals, and the 2020 knock-out rounds played in one city, have no home side.
        const neutral = /Final$/.test(stage) || (season === '2019-20' && date >= '2020-08-12') ? 1 : 0;
        rows.push([season, file.replace(/q?\.txt$/, ''), date, neutral, hc, h, ac, a, ...goals]);
      }
    }
  }
  rows.sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : a[5] < b[5] ? -1 : 1));
  writeFileSync(path.join(DATA, 'raw/europe.csv'), `${[HEADER, ...rows.map((row) => row.join(','))].join('\n')}\n`);
  console.log(`europe.csv: ${rows.length} matches, ${rows[0][2]} to ${rows.at(-1)[2]}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error('Usage: node scripts/football/import-europe.mjs <openfootball/champions-league clone>'); process.exitCode = 2; } else main(path.resolve(process.argv[2]));
}
