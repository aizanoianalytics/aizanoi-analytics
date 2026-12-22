// Chooses the rating settings and measures how well the ratings predict.
//
//   node scripts/football/study-elo.mjs            report on the current settings
//   node scripts/football/study-elo.mjs --tune     search the settings again
//
// Settings are chosen on seasons that start in 2005 to 2014 and judged on seasons from 2015 on,
// which the search never sees. The country scale is chosen on cup matches to August 2020 and
// judged on later ones. Every forecast uses only matches played before that day.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chances, implied, isoToDay } from '../../frontend/analytics/football/core.js';
import { SCALE, SETTINGS, countryScale, rateLeagues } from './elo.mjs';
import { DATA, LEAGUE, keptName, parseCsv, readMatches, readSeasons } from './matches.mjs';

const { matches, clubs } = readMatches();
const seasons = readSeasons(matches);
const tierOf = (division) => LEAGUE.get(division).tier;
const TRAIN = [2005, 2014];
const startOf = (match) => Number(match.date.slice(0, 4)) - (match.season.length > 4 && match.date.slice(5) < '07-01' ? 1 : 0);
const resultOf = (fh, fa) => (fh > fa ? 0 : fh === fa ? 1 : 2);

const countable = (match) => match.fh !== null && match.fa !== null && !match.awarded;
function forecasts(settings, keep) {
  const out = [];
  rateLeagues(matches, seasons, tierOf, settings, { onMatch: (match, rh, ra, edge) => { if (rh !== null && ra !== null && countable(match) && keep(match)) out.push([rh - ra + edge, resultOf(match.fh, match.fa), match]); } });
  return out;
}
const logLoss = (rows, map) => { let sum = 0; for (const [difference, result] of rows) sum -= Math.log(chances(difference, map)[result]); return sum / rows.length; };

/** Smallest value of f on [low, high] by golden section. */
function minimise(f, low, high, rounds = 24) {
  const ratio = (Math.sqrt(5) - 1) / 2;
  let [a, b] = [low, high];
  let [c, d] = [b - ratio * (b - a), a + ratio * (b - a)];
  let [fc, fd] = [f(c), f(d)];
  for (let i = 0; i < rounds; i += 1) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - ratio * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + ratio * (b - a); fd = f(d); }
  }
  return (a + b) / 2;
}
function fitMap(rows) {
  let map = { spread: 220, draw: 0.6 };
  for (let round = 0; round < 3; round += 1) {
    map = { ...map, spread: minimise((spread) => logLoss(rows, { ...map, spread }), 120, 400, 16) };
    map = { ...map, draw: minimise((draw) => logLoss(rows, { ...map, draw }), 0.3, 1, 16) };
  }
  return map;
}
const inTrain = (match) => { const year = startOf(match); return year >= TRAIN[0] && year <= TRAIN[1]; };
const inTest = (match) => startOf(match) > TRAIN[1];

function tune() {
  const grid = {
    k: [8, 10, 12, 14, 16, 20, 24], margin: [0, 0.5, 0.75, 1, 1.25, 1.5, 2], homeStep: [0, 0.1, 0.2, 0.4, 0.8, 1.5], carry: [0.75, 0.8, 0.85, 0.9, 0.95, 1],
    entry: [0, 20, 40, 60, 80, 120], tierGap: [0, 50, 100, 150, 200], newcomer: [0, 0.5, 1, 1.5, 2, 3], newcomerGames: [5, 10, 15, 30],
  };
  let best = { ...SETTINGS };
  const score = (settings) => { const rows = forecasts(settings, inTrain); return logLoss(rows, fitMap(rows)); };
  let value = score(best);
  for (let round = 0; round < 3; round += 1) {
    const before = value;
    for (const [name, options] of Object.entries(grid)) for (const option of options) {
      if (option === best[name]) continue;
      const trial = score({ ...best, [name]: option });
      if (trial < value - 1e-7) { value = trial; best = { ...best, [name]: option }; }
    }
    console.log(`round ${round + 1}: ${value.toFixed(5)}`, JSON.stringify(best));
    if (before - value < 1e-6) break;
  }
  return best;
}

export function cupRows(settings = SETTINGS) {
  const { header, rows } = parseCsv(readFileSync(path.join(DATA, 'raw/europe.csv'), 'utf8'));
  const at = Object.fromEntries(header.map((name, index) => [name, index]));
  const cups = rows.map((row) => ({
    day: isoToDay(row[at.Date]), home: row[at.HomeCountry], away: row[at.AwayCountry], neutral: row[at.Neutral] === '1',
    clubs: [clubs.get(`${row[at.HomeCountry]}|${row[at.HomeTeam]}`), clubs.get(`${row[at.AwayCountry]}|${row[at.AwayTeam]}`)], goals: [Number(row[at.Home90]), Number(row[at.Away90])],
  }));
  return cups;
}

const percent = (value) => `${(value * 100).toFixed(1)}%`;
function table(rows, sets) {
  const lines = sets.map(([name, get]) => {
    let loss = 0; let hit = 0; let rps = 0;
    for (const row of rows) {
      const p = get(row); const r = row[1];
      loss -= Math.log(p[r]); if (p.indexOf(Math.max(...p)) === r) hit += 1;
      const [a, b] = [p[0] - (r === 0), p[0] + p[1] - (r <= 1)]; rps += (a * a + b * b) / 2;
    }
    return `  ${name.padEnd(26)} log loss ${(loss / rows.length).toFixed(4)}   RPS ${(rps / rows.length).toFixed(4)}   favourite right ${percent(hit / rows.length)}`;
  });
  return lines.join('\n');
}

const settings = process.argv.includes('--tune') ? tune() : SETTINGS;
const train = forecasts(settings, inTrain);
const map = fitMap(train);
const test = forecasts(settings, inTest);
console.log(`Chances: spread ${map.spread.toFixed(1)}, draw ${map.draw.toFixed(4)} (from ${train.length} training matches)`);
// Baseline: how often each result came up in the same division before that day.
const seen = new Map(); const base = new Map();
for (const match of matches) {
  if (!countable(match)) continue;
  const counts = seen.get(match.division) ?? [45, 27, 28];
  const total = counts[0] + counts[1] + counts[2];
  base.set(match, counts.map((count) => count / total));
  const next = [...counts]; next[resultOf(match.fh, match.fa)] += 1; seen.set(match.division, next);
}
const oddsOf = (match) => { const c = implied(match.values[4], match.values[5], match.values[6]); return c && [c.home, c.draw, c.away]; };
const report = (title, rows) => { const priced = rows.filter(([, , match]) => oddsOf(match)); if (priced.length) console.log(`${title}: ${priced.length} matches with odds\n${table(priced, [['League frequencies', ([, , m]) => base.get(m)], ['Our Elo', ([d]) => chances(d, map)], ['Bookmaker odds', ([, , m]) => oddsOf(m)]])}`); };
report('Judged on seasons from 2015', test);
report('Süper Lig', test.filter(([, , m]) => m.division === 'T1'));
report('Premier League', test.filter(([, , m]) => m.division === 'E0'));
report('16 extra leagues', test.filter(([, , m]) => !['E', 'S', 'I', 'D', 'F', 'T', 'N', 'P', 'B', 'G'].some((l) => new RegExp(`^${l}[C0-9]+$`).test(m.division))));

// Country scale: forecast each cup match from the cup matches before its day.
const cups = cupRows();
const byDay = Map.groupBy(cups, (cup) => cup.day);
const days = [...byDay.keys()].sort((a, b) => a - b);
let next = 0;
const settle = (day, live) => { while (next < days.length && days[next] < day) { for (const cup of byDay.get(days[next])) { const [h, a] = cup.clubs.map((club) => live.get(club)); cup.gap = h === undefined || a === undefined ? null : h - a; } next += 1; } };
const { ratings } = rateLeagues(matches, seasons, tierOf, settings, { onDay: settle });
settle(Infinity, ratings);
const usable = cups.filter((cup) => cup.gap !== null && cup.gap !== undefined).map((cup) => ({ ...cup, won: cup.goals[0] > cup.goals[1] ? 1 : cup.goals[0] < cup.goals[1] ? 0 : 0.5 }));
console.log(`Cup matches between rated clubs: ${usable.length} of ${cups.length}`);
const scoreScale = (scale, from, to = '2100-07-01') => {
  const rows = []; let current; let month = null;
  for (const cup of usable) {
    if (cup.day < isoToDay(from) || cup.day >= isoToDay(to) || cup.home === cup.away) continue;
    const key = Math.floor(cup.day / 14);
    if (key !== month) { month = key; current = countryScale(usable, cup.day, scale); }
    const step = (country) => current.get(country)?.level ?? 0;
    const edge = cup.neutral ? 0 : scale.home;
    rows.push([cup.gap + edge + step(cup.home) - step(cup.away), resultOf(...cup.goals), cup.gap + edge, cup]);
  }
  return rows;
};
if (process.argv.includes('--tune') || process.argv.includes('--tune-scale')) {
  let best = { ...SCALE };
  const cost = (scale) => logLoss(scoreScale(scale, '2013-07-01', '2020-09-01'), map); 
  let value = cost(best);
  for (const [name, options] of Object.entries({ halfLife: [365, 730, 1095, 1825, 3650], prior: [100, 150, 200, 300, 400], home: [30, 45, 60, 75] })) for (const option of options) {
    const trial = cost({ ...best, [name]: option }); if (trial < value) { value = trial; best = { ...best, [name]: option }; }
  }
  console.log('scale', JSON.stringify(best));
}
const cupTest = scoreScale(SCALE, '2020-09-01');
const share = [0, 1, 2].map((r) => cupTest.filter((row) => row[1] === r).length / cupTest.length);
console.log(`Cup matches between countries since September 2020: ${cupTest.length}\n${table(cupTest, [['Result frequencies', () => share], ['Country levels ignored', ([, , d]) => chances(d, map)], ['With country levels', ([d]) => chances(d, map)]])}`);
const now = countryScale(usable, matches.at(-1).day + 1, SCALE);
console.log([...now].sort((a, b) => b[1].level - a[1].level).map(([name, { level, error, n, placed }]) => `${name} ${level.toFixed(0)} ±${(1.96 * error).toFixed(0)} n=${n}${placed ? '' : ' (not placed)'}`).join('\n'));
console.log([...ratings].filter(([club]) => club.country === 'TUR').sort((a, b) => b[1] - a[1]).slice(0, 8).map(([club, value]) => `${club.name} ${value.toFixed(0)}`).join(', '));
