// Builds the model, simulator and time-machine data of the football centre.
//
//   node scripts/football/lab/build-lab.mjs          write frontend/analytics/football/lab/data
//   node scripts/football/lab/build-lab.mjs --check  fail when the committed files are stale
//
// Reads the season files made by ../build-football.mjs, so run that first.
// Deterministic: same season files and rules in, same bytes out. No network.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { COL, implied } from '../../../frontend/analytics/football/core.js';
import { ELO } from '../../../frontend/analytics/football/lab/elo.js';
import { FRESH_BASE, MODEL, SPREAD, expected, outcomes, replay } from '../../../frontend/analytics/football/lab/model.js';
import { SIDES, Tally, happened, logLoss } from '../../../frontend/analytics/football/lab/score.js';
import { between, simulation, table } from '../../../frontend/analytics/football/lab/simulate.js';
import { ROOT, loadIndex, walk } from './history.mjs';
import { CURRENT, DEDUCTIONS, LEFT_OUT, LEFT_OUT_EXTRA, PLAIN, RULES, SEASON_NOTES, TIE_BREAKS } from './rules.mjs';
import { PRIOR, seasonStrength } from './strength.mjs';

const OUT = path.join(ROOT, 'frontend/analytics/football/lab/data');
const files = new Map();
const emit = (name, value) => files.set(`${name}.json`, `${JSON.stringify(value)}\n`);
const round = (value, digits) => (value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits);
const startYear = (season) => Number(season.slice(0, 4));

// ------------------------------------------------------------- match backtest
const PERIODS = [['fit', 2004, 2015], ['check', 2016, 2019], ['test', 2020, 2100]];
const FORECASTERS = ['odds', 'goals', 'elo', 'average'];
const tallies = new Map();
const tally = (scope, who) => { const key = `${scope}|${who}`; if (!tallies.has(key)) tallies.set(key, new Tally()); return tallies.get(key); };
const bins = Object.fromEntries(FORECASTERS.map((who) => [who, Array.from({ length: 20 }, () => [0, 0, 0])]));
const gap = { n: 0, sum: 0, squares: 0 }; // log loss of our model minus the odds, match by match
const frequency = new Map(); // running share of home wins, draws and away wins per division

const index = loadIndex();
const seasons = walk(index, (item, match) => {
  if (match.ignored) return;
  const { row, base, home, away } = match;
  const division = item.league.id;
  if (!frequency.has(division)) frequency.set(division, { home: 0.45, draw: 0.27, away: 0.28 });
  const usual = frequency.get(division);
  const result = happened(row[COL.fh], row[COL.fa]);
  const odds = implied(row[COL.o1] ?? null, row[COL.ox] ?? null, row[COL.o2] ?? null);
  const period = PERIODS.find(([, from, to]) => startYear(item.season) >= from && startYear(item.season) <= to)?.[0];
  if (odds && period) {
    const chances = { odds, goals: outcomes(...expected(base, home, away)), elo: match.elo.chance, average: usual };
    for (const who of FORECASTERS) {
      tally(period, who).add(chances[who], result);
      if (period !== 'test') continue;
      tally(`league/${division}`, who).add(chances[who], result);
      tally(`season/${startYear(item.season)}`, who).add(chances[who], result);
      for (const side of SIDES) {
        const bin = bins[who][Math.min(19, Math.floor(chances[who][side] * 20))];
        bin[0] += 1; bin[1] += chances[who][side]; bin[2] += side === result;
      }
    }
    if (period === 'test') { const d = logLoss(chances.goals, result) - logLoss(chances.odds, result); gap.n += 1; gap.sum += d; gap.squares += d * d; }
  }
  for (const side of SIDES) usual[side] += ((side === result) - usual[side]) * 0.002;
});

const summary = (scope) => Object.fromEntries(FORECASTERS.map((who) => { const { n, rps, log, hits } = tally(scope, who).mean; return [who, [n, round(rps, 4), round(log, 4), round(hits, 4)]]; }));
const scopes = (kind) => [...new Set([...tallies.keys()].map((key) => key.split('|')[0]).filter((key) => key.startsWith(`${kind}/`)))];

// ------------------------------------------------------------------ simulator
const known = new Map(seasons.map((item) => [`${item.league.id}/${item.season}`, item]));
const nextSeason = (league, season) => { const at = league.seasons.findIndex(([name]) => name === season); const next = league.seasons[at + 1]?.[0]; return next && startYear(next) === startYear(season) + 1 ? next : null; };

/** How many clubs left the bottom of the league, when they were exactly the bottom clubs. */
function wentDown(item, order) {
  const next = nextSeason(item.league, item.season);
  if (!next) return null;
  const stayed = new Set(known.get(`${item.league.id}/${next}`).file.clubs.map(([slug]) => slug));
  const upper = index.leagues.find((league) => league.country === item.league.country && league.tier === item.league.tier - 1);
  const promoted = new Set(upper ? known.get(`${upper.id}/${next}`)?.file.clubs.map(([slug]) => slug) : []);
  const gone = order.flatMap((club, position) => { const [slug] = item.file.clubs[club]; return stayed.has(slug) || promoted.has(slug) ? [] : [position + 1]; });
  return gone.length && gone.every((place, at) => place === order.length - gone.length + 1 + at) ? gone.length : null;
}

const playable = [];
const simulator = new Map(Object.keys(RULES).map((id) => [id, {}]));
for (const item of seasons) {
  const { league, season, file, start, summary: [, n, expectedMatches, , status] } = item;
  const rule = RULES[league.id];
  const size = file.clubs.length;
  if (!rule || !PLAIN(league.id, season) || expectedMatches !== size * (size - 1)) continue;
  if (status !== 'open' && (n !== expectedMatches || file.rows.some((row) => row[COL.fh] == null))) continue;
  const key = `${league.id}/${season}`;
  const deductions = DEDUCTIONS[key] ?? {};
  const order = table(file, Infinity, rule.tie, deductions).order;
  const down = wentDown(item, order) ?? rule.down;
  const zones = status === 'open' && season === CURRENT ? rule.now : [['top', league.tier === 1 ? 'Top 4' : 'Top 2', 1, league.tier === 1 ? 4 : 2], ['bottom', `Bottom ${down}`, size - down + 1, size]];
  simulator.get(league.id)[season] = { start, zones, ...(Object.keys(deductions).length ? { deductions } : {}), ...(SEASON_NOTES[key] ? { note: SEASON_NOTES[key] } : {}) };
  if (status !== 'open' && startYear(season) >= 2020) playable.push({ item, rule, zones, order });
}
for (const [id, list] of simulator) emit(`start/${id}`, { league: id, tie: RULES[id].tie, seasons: list });
emit('simulator', {
  ties: TIE_BREAKS,
  leagues: [...simulator].map(([id, list]) => [id, Object.keys(list)]),
  leftOut: LEFT_OUT.map(([ids, why]) => [ids.map((id) => index.leagues.find((league) => league.id === id).name), why]), leftOutExtra: LEFT_OUT_EXTRA,
});

// --------------------------------------------------------- simulator backtest
const STAGES = [0, 0.25, 0.5, 0.75];
const seasonTest = STAGES.map((stage) => ({ stage, seasons: 0, clubs: 0, squares: 0, title: [0, 0], usual: [0, 0], bins: Array.from({ length: 10 }, () => [0, 0, 0]) }));
for (const { item, rule, zones, order } of playable) for (const stage of seasonTest) {
  const { file, start } = item;
  const size = file.clubs.length;
  const until = stage.stage ? file.rows[Math.floor(file.rows.length * stage.stage)][COL.day] : file.rows[0][COL.day] - 1;
  const result = simulation({ season: file, state: replay(file, start, { until }), until, rule: rule.tie, seed: 1 }).run(500);
  const final = table(file, Infinity, rule.tie);
  stage.seasons += 1;
  for (let club = 0; club < size; club += 1) {
    const place = order.indexOf(club) + 1;
    if (result.sd[club] > 0) { stage.clubs += 1; stage.squares += ((final.points[club] - result.mean[club]) / result.sd[club]) ** 2; }
    stage.title[0] += (result.positions[club][0] - (place === 1)) ** 2;
    stage.usual[0] += (1 / size - (place === 1)) ** 2;
    for (const [from, to] of [[1, 1], ...zones.map(([, , low, high]) => [low, high])]) {
      const chance = between(result.positions[club], from, to);
      const bin = stage.bins[Math.min(9, Math.floor(chance * 10))];
      bin[0] += 1; bin[1] += chance; bin[2] += place >= from && place <= to;
    }
  }
}

emit('model', {
  model: MODEL, elo: ELO, spread: SPREAD, through: index.through,
  periods: PERIODS.map(([name, from, to]) => ({ name, from, to: Math.min(to, startYear(seasons.reduce((last, item) => (item.season > last ? item.season : last), ''))), scores: summary(name) })),
  gap: { n: gap.n, mean: round(gap.sum / gap.n, 5), error: round(Math.sqrt((gap.squares / gap.n - (gap.sum / gap.n) ** 2) / gap.n), 5) },
  leagues: Object.fromEntries(scopes('league').map((scope) => [scope.split('/')[1], summary(scope)])),
  seasons: Object.fromEntries(scopes('season').map((scope) => [scope.split('/')[1], summary(scope)])),
  bins: Object.fromEntries(Object.entries(bins).map(([who, list]) => [who, list.map(([n, p, hits]) => [n, n ? round(p / n, 4) : null, hits])])),
  simulator: seasonTest.map((stage) => ({
    stage: stage.stage, seasons: stage.seasons, spread: round(Math.sqrt(stage.squares / stage.clubs), 3), title: round(stage.title[0] / stage.seasons, 4), blind: round(stage.usual[0] / stage.seasons, 4),
    bins: stage.bins.map(([n, p, hits]) => [n, n ? round(p / n, 4) : null, hits]),
  })),
});

// --------------------------------------------------------------- time machine
// [season, place, clubs, P, W, D, L, GF, GA, attack, defence, margin, error, deviations from the league's mean, status]
const eras = new Map(index.leagues.map((league) => [league.id, { league: league.id, seasons: {}, clubs: {} }]));
const everyone = [];
for (const { league, season, file, summary: [, , , , status] } of seasons) {
  const size = file.clubs.length;
  const skip = [...file.awarded, ...file.playoffs];
  const line = table(file, Infinity, RULES[league.id]?.tie ?? 'goals');
  const least = Math.max(10, status === 'partial' ? 0.6 * 2 * (size - 1) : 0);
  const typical = [...line.played].sort((a, b) => a - b)[size >> 1];
  if (typical < least) continue;
  const fit = seasonStrength(size, file.rows, { skip });
  const spread = Math.sqrt(fit.clubs.reduce((sum, club) => sum + club.net ** 2, 0) / size);
  const era = eras.get(league.id);
  era.seasons[season] = [round(fit.home, 4), round(fit.away, 4), round(spread, 3), status];
  line.order.forEach((club, position) => {
    if (line.played[club] < typical * 0.25) return;
    const [slug, name] = file.clubs[club];
    const { attack, defence, net, error } = fit.clubs[club];
    const [won, draws] = [line.wins[club], line.points[club] - 3 * line.wins[club]];
    const row = [season, position + 1, size, line.played[club], won, draws, line.played[club] - won - draws, line.scored[club], line.conceded[club], round(attack, 4), round(defence, 4), round(net, 3), round(error, 3), round(net / spread, 2)];
    (era.clubs[slug] ??= { name, rows: [] }).rows.push(row);
    if (status === 'full' && league.tier === 1) everyone.push([league.id, slug, name, ...row]);
  });
}
for (const [id, era] of eras) emit(`era/${id}`, era);
everyone.sort((a, b) => b[14] - a[14] || (a[1] < b[1] ? -1 : 1));
emit('era/top', { prior: PRIOR, count: everyone.length, rows: everyone.slice(0, 100) });

// --------------------------------------------------------------------- output
const stored = () => (existsSync(OUT) ? readdirSync(OUT, { recursive: true }).map((name) => name.replaceAll('\\', '/')).filter((name) => statSync(path.join(OUT, name)).isFile()) : []);
if (process.argv.includes('--check')) {
  const stale = [...files].filter(([name, text]) => !existsSync(path.join(OUT, name)) || readFileSync(path.join(OUT, name), 'utf8') !== text).map(([name]) => name);
  const extra = stored().filter((name) => !files.has(name));
  if (stale.length || extra.length) { console.error(`Football lab data is stale. Run node scripts/football/lab/build-lab.mjs. Changed: ${[...stale, ...extra].slice(0, 8).join(', ')}`); process.exit(1); }
  console.log(`Football lab data is up to date (${files.size} files).`);
} else {
  for (const name of stored()) if (!files.has(name)) rmSync(path.join(OUT, name));
  for (const [name, text] of files) { mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true }); writeFileSync(path.join(OUT, name), text); }
  console.log(`Wrote ${files.size} files, ${Math.round([...files.values()].reduce((sum, text) => sum + text.length, 0) / 1024)} KB.`);
}
