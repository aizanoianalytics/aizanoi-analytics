// Runs the prediction arena from files. It calls no model and needs no key.
//
//   open    --id 2027-w02 --fixtures fixtures.csv [--leagues T1,E0] [--title "..."]
//   replay  --id replay-t1-2025-26 --league T1 --season 2025-26 --last 45
//   prompt  --id 2027-w02 > prompt.txt
//   submit  --id 2027-w02 --entrant <id> --model <exact model name> --file answer.json [--method api|chat]
//   settle  --id 2027-w02
//   check   [--write]
//
// See index.md in this folder for the weekly routine.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { COL, dayToIso, implied, isoToDay, outcome } from '../../../frontend/analytics/football/core.js';
import { fault } from '../../../frontend/analytics/football/lab/arena.js';
import { ELO, fromRatings } from '../../../frontend/analytics/football/lab/elo.js';
import { MODEL, expected, outcomes } from '../../../frontend/analytics/football/lab/model.js';
import { SIDES, happened } from '../../../frontend/analytics/football/lab/score.js';
import { table } from '../../../frontend/analytics/football/lab/simulate.js';
import { ALIASES, DISPLAY } from '../config.mjs';
import { ROOT, loadIndex, walk } from '../lab/history.mjs';
import { RULES } from '../lab/rules.mjs';
import { Store } from './store.mjs';

const ARENA = path.join(ROOT, 'frontend/analytics/football/arena');
const PROMPTS = { v1: 'prompt-v1.md' };
export const PROMPT = 'v1';
const STALE_DAYS = 21;
const DAY = 86400000;
const round4 = (value) => Math.round(value * 1e4) / 1e4;
const chances = (chance) => Object.fromEntries(SIDES.map((side) => [side, round4(chance[side])]));

/** Football-Data.co.uk gives UK clock time. Returns the UTC instant. */
export function ukToUtc(iso, clock) {
  const guess = Date.parse(`${iso}T${clock}:00Z`);
  const shown = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(guess);
  const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
  const ahead = (minutes(shown) - minutes(clock) + 1440) % 1440;
  return new Date(guess - ahead * 60000).toISOString();
}

/** Rows of the upcoming-fixtures file published by Football-Data.co.uk. */
export function readFixtures(csv) {
  const [head, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.replaceAll(',', '').trim());
  const names = head.split(',').map((name) => name.trim());
  for (const name of ['Div', 'Date', 'Time', 'HomeTeam', 'AwayTeam']) if (!names.includes(name)) throw new Error(`The fixtures file has no ${name} column.`);
  return lines.map((line) => {
    const cells = line.split(',');
    const get = (name) => { const at = names.indexOf(name); return at < 0 ? '' : (cells[at] ?? '').trim(); };
    const [day, month, year] = get('Date').split('/');
    const odds = ['B365H', 'B365D', 'B365A'].map((name) => Number(get(name)) || null);
    return { division: get('Div'), kickoff: ukToUtc(`${year.length === 2 ? `20${year}` : year}-${month}-${day}`, get('Time')), home: get('HomeTeam'), away: get('AwayTeam'), odds: odds.every(Boolean) ? odds : null };
  });
}

/** Where a club stands before a match, from rows played earlier. This is all an entrant is told. */
export function clubFacts(file, order, line, club, before) {
  const last = file.rows.filter((row) => row[COL.day] < before && row[COL.fh] != null && (row[COL.home] === club || row[COL.away] === club)).slice(-5);
  return {
    place: line.played[club] ? order.indexOf(club) + 1 : null, played: line.played[club], points: line.points[club], scored: line.scored[club], conceded: line.conceded[club],
    lastFive: last.map((row) => {
      const atHome = row[COL.home] === club;
      const side = outcome(row[COL.fh], row[COL.fa]);
      const rival = file.clubs[row[atHome ? COL.away : COL.home]][1];
      return `${side === 'D' ? 'D' : (side === 'H') === atHome ? 'W' : 'L'} ${atHome ? row[COL.fh] : row[COL.fa]}-${atHome ? row[COL.fa] : row[COL.fh]} ${atHome ? 'home to' : 'away at'} ${rival}`;
    }),
  };
}

const facts = (file, division, home, away, before) => {
  const line = table(file, before - 1, RULES[division]?.tie ?? 'goals');
  return { home: clubFacts(file, line.order, line, home, before), away: clubFacts(file, line.order, line, away, before) };
};

const HOUSE = [
  { entrant: 'aizanoi-goals', model: `${MODEL.id} ${MODEL.version}` },
  { entrant: 'aizanoi-elo', model: `${ELO.id} ${ELO.version}` },
  { entrant: 'league-average', model: 'home, draw and away shares of the league so far' },
  { entrant: 'betting-odds', model: 'Bet365 1X2 odds from Football-Data.co.uk, bookmaker margin removed' },
];

/** Every league match with the house forecasts made before it, and the closing state of every season. */
function history() {
  const shares = new Map();
  const before = new Map();
  const seasons = walk(loadIndex(), (item, match) => {
    const { row, position, base, home, away, elo, ignored } = match;
    const division = item.league.id;
    if (!shares.has(division)) shares.set(division, { home: 0.45, draw: 0.27, away: 0.28 });
    const share = shares.get(division);
    before.set(`${division}/${item.season}/${position}`, { 'aizanoi-goals': outcomes(...expected(base, home, away)), 'aizanoi-elo': elo.chance, 'league-average': { ...share } });
    if (ignored) return;
    const side = happened(row[COL.fh], row[COL.fa]);
    for (const key of SIDES) share[key] += ((key === side) - share[key]) * 0.002;
  });
  return { seasons, shares, before };
}

const saveHouse = (store, round, at, made) => {
  for (const { entrant, model } of HOUSE) {
    const predictions = round.matches.flatMap((match) => { const chance = made(entrant, match); return chance ? [{ match: match.id, ...chances(chance) }] : []; });
    if (predictions.length) store.seal(`rounds/${round.id}/p/${entrant}.json`, { round: round.id, entrant, model, prompt: null, method: 'house', recordedAt: at, predictions }, at);
  }
};

export function openRound(store, { id, csv, leagues = null, title = id, now = new Date() }) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('A round id has lower-case letters, digits and hyphens only.');
  const at = now.toISOString();
  const { seasons, shares } = history();
  const latest = new Map(seasons.map((item) => [item.league.id, item]));
  const oddsOf = new Map();
  const matches = readFixtures(csv).filter((row) => (!leagues || leagues.includes(row.division)) && latest.has(row.division)).map((row) => {
    const item = latest.get(row.division);
    const { country } = item.league;
    const find = (raw) => {
      const kept = ALIASES[country]?.[raw] ?? raw;
      const name = DISPLAY[country]?.[kept] ?? kept;
      const club = item.file.clubs.findIndex(([, text]) => text === name);
      if (club < 0) throw new Error(`${row.division}: “${raw}” is not in the ${item.season} season file.`);
      return club;
    };
    const [home, away] = [find(row.home), find(row.away)];
    const day = isoToDay(row.kickoff.slice(0, 10));
    const last = item.file.rows.at(-1)[COL.day];
    if (day - last > STALE_DAYS) throw new Error(`${row.division}: results stop on ${dayToIso(last)}, too long before ${row.kickoff.slice(0, 10)}. Update the match data first.`);
    if (Date.parse(row.kickoff) <= now.getTime()) throw new Error(`${row.home} v ${row.away} has already kicked off.`);
    const [homeClub, awayClub] = [item.file.clubs[home], item.file.clubs[away]];
    const match = { id: `${row.division}-${row.kickoff.slice(0, 10)}-${homeClub[0]}-${awayClub[0]}`, league: row.division, season: item.season, kickoff: row.kickoff, home: homeClub, away: awayClub, facts: facts(item.file, row.division, home, away, day) };
    oddsOf.set(match.id, { item, home, away, odds: row.odds });
    return match;
  }).sort((a, b) => (a.kickoff < b.kickoff ? -1 : a.kickoff > b.kickoff ? 1 : a.id < b.id ? -1 : 1));
  if (!matches.length) throw new Error('No fixtures are left after filtering.');
  const round = { id, kind: 'live', title, openedAt: at, prompt: PROMPT, matches };
  store.seal(`rounds/${id}/round.json`, round, at);
  saveHouse(store, round, at, (entrant, match) => {
    const { item, home, away, odds } = oddsOf.get(match.id);
    if (entrant === 'aizanoi-goals') return outcomes(...expected(item.end.base, item.end.clubs[home], item.end.clubs[away]));
    if (entrant === 'aizanoi-elo') return fromRatings(item.elo.base, item.elo.ratings[home], item.elo.ratings[away]).chance;
    if (entrant === 'league-average') return shares.get(match.league);
    return odds && implied(...odds);
  });
  return round;
}

/** The last matches of a finished season, for testing the arena. Never ranked with live rounds. */
export function replayRound(store, { id, league, season, last, now = new Date() }) {
  const at = now.toISOString();
  const { seasons, before } = history();
  const item = seasons.find((entry) => entry.league.id === league && entry.season === season);
  if (!item) throw new Error('There is no such season.');
  const first = item.file.rows.length - last;
  const results = {};
  const made = new Map();
  const matches = item.file.rows.flatMap((row, position) => {
    if (position < first || row[COL.fh] == null || item.file.awarded.includes(position) || item.file.playoffs.includes(position)) return [];
    const [home, away] = [row[COL.home], row[COL.away]];
    const iso = dayToIso(row[COL.day]);
    const time = row[COL.time] == null ? '12:00' : `${String(Math.floor(row[COL.time] / 100)).padStart(2, '0')}:${String(row[COL.time] % 100).padStart(2, '0')}`;
    const match = { id: `${league}-${iso}-${item.file.clubs[home][0]}-${item.file.clubs[away][0]}`, league, season, kickoff: ukToUtc(iso, time), home: item.file.clubs[home], away: item.file.clubs[away], facts: facts(item.file, league, home, away, row[COL.day]) };
    results[match.id] = [row[COL.fh], row[COL.fa]];
    made.set(match.id, { ...before.get(`${league}/${season}/${position}`), 'betting-odds': implied(row[COL.o1] ?? null, row[COL.ox] ?? null, row[COL.o2] ?? null) });
    return [match];
  });
  const round = { id, kind: 'replay', title: `${item.league.name} ${season.replace('-', '–')}, last ${matches.length} matches`, openedAt: at, prompt: PROMPT, matches };
  store.seal(`rounds/${id}/round.json`, round, at);
  saveHouse(store, round, at, (entrant, match) => made.get(match.id)[entrant]);
  store.write(`rounds/${id}/results.json`, results);
  return round;
}

/** The text every AI entrant gets: the same words and the same facts. */
export function promptFor(round) {
  const about = (name, club) => `${name}: ${club.place ? `place ${club.place}, ` : ''}${club.points} points from ${club.played} matches, goals ${club.scored}-${club.conceded}. Last five, oldest first: ${club.lastFive.join('; ') || 'none yet'}.`;
  const intro = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), PROMPTS[round.prompt]), 'utf8').trim();
  const names = new Map(loadIndex().leagues.map((league) => [league.id, league.name]));
  return `${intro}\n\n${round.matches.map((match) => `Match ${match.id}\n${names.get(match.league)} ${match.season}, kick-off ${match.kickoff.slice(0, 16).replace('T', ' ')} UTC\n${match.home[1]} (home) v ${match.away[1]} (away)\n${about(match.home[1], match.facts.home)}\n${about(match.away[1], match.facts.away)}`).join('\n\n')}\n`;
}

export function submit(store, { id, entrant, model, answer, method = 'api', now = new Date() }) {
  const round = store.read(`rounds/${id}/round.json`);
  const listed = store.read('entrants.json').entrants.find((item) => item.id === entrant);
  if (!listed) throw new Error(`Add ${entrant} to entrants.json first.`);
  if (listed.kind !== 'ai') throw new Error(`${entrant} is a house entrant; its forecasts are made when a round opens.`);
  if (!model) throw new Error('Give the exact model name with --model.');
  if (!['api', 'chat'].includes(method)) throw new Error('The method is api or chat.');
  const known = new Map(round.matches.map((match) => [match.id, match]));
  const seen = new Set();
  const late = [];
  const predictions = answer.predictions.flatMap((item) => {
    const match = known.get(item.match);
    if (!match) throw new Error(`Unknown match ${item.match}.`);
    if (seen.has(item.match)) throw new Error(`${item.match} is forecast twice.`);
    seen.add(item.match);
    const wrong = fault(item);
    if (wrong) throw new Error(`${item.match}: ${wrong}.`);
    if (round.kind === 'live' && now.getTime() >= Date.parse(match.kickoff)) { late.push(item.match); return []; }
    return [{ match: item.match, home: item.home, draw: item.draw, away: item.away }];
  });
  if (!predictions.length) throw new Error('Every match in this answer has already kicked off.');
  const at = now.toISOString();
  store.seal(`rounds/${id}/p/${entrant}.json`, { round: id, entrant, model, prompt: round.prompt, method, recordedAt: at, predictions }, at);
  return { recorded: predictions.length, late, missing: round.matches.filter((match) => !seen.has(match.id)).map((match) => match.id) };
}

/** Fill in results from the season files. A match moved by more than three days is void for everyone. */
export function settle(store, { id, load }) {
  const round = store.read(`rounds/${id}/round.json`);
  const results = store.read(`rounds/${id}/results.json`, {});
  const open = [];
  for (const match of round.matches) {
    if (results[match.id]) continue;
    const file = load(match.league, match.season);
    const [home, away] = [match.home, match.away].map(([slug]) => file.clubs.findIndex(([other]) => other === slug));
    const day = isoToDay(match.kickoff.slice(0, 10));
    const position = file.rows.findIndex((row) => row[COL.home] === home && row[COL.away] === away && row[COL.day] >= day - 1);
    const row = file.rows[position];
    if (row && row[COL.fh] != null) results[match.id] = row[COL.day] - day > 3 || file.awarded.includes(position) ? 'void' : [row[COL.fh], row[COL.fa]];
    else if (file.rows.at(-1)[COL.day] - day > 10) results[match.id] = 'void';
    else open.push(match.id);
  }
  store.write(`rounds/${id}/results.json`, results);
  return open;
}

export const refresh = (store) => store.write('index.json', store.index());

async function main() {
  const { positionals: [command], values } = parseArgs({ allowPositionals: true, options: Object.fromEntries(['id', 'fixtures', 'leagues', 'title', 'league', 'season', 'last', 'entrant', 'model', 'file', 'method', 'write'].map((name) => [name, { type: name === 'write' ? 'boolean' : 'string' }])) });
  const store = new Store(ARENA);
  if (command === 'open') { const round = openRound(store, { id: values.id, csv: readFileSync(values.fixtures, 'utf8'), leagues: values.leagues?.split(','), title: values.title }); refresh(store); console.log(`Opened ${round.id} with ${round.matches.length} matches. First kick-off ${round.matches[0].kickoff}.`); } else if (command === 'replay') { const round = replayRound(store, { id: values.id, league: values.league, season: values.season, last: Number(values.last) }); refresh(store); console.log(`Made replay ${round.id} with ${round.matches.length} matches.`); } else if (command === 'prompt') console.log(promptFor(store.read(`rounds/${values.id}/round.json`)));
  else if (command === 'submit') { const done = submit(store, { id: values.id, entrant: values.entrant, model: values.model, method: values.method, answer: JSON.parse(readFileSync(values.file, 'utf8')) }); refresh(store); console.log(`Recorded ${done.recorded} forecasts.${done.late.length ? ` Too late: ${done.late.join(', ')}.` : ''}${done.missing.length ? ` Missing: ${done.missing.join(', ')}.` : ''}`); } else if (command === 'settle') { const { loadSeason } = await import('../lab/history.mjs'); const open = settle(store, { id: values.id, load: loadSeason }); refresh(store); console.log(open.length ? `Still to come: ${open.join(', ')}.` : 'Every match has a result.'); } else if (command === 'check') {
    if (values.write) refresh(store);
    const problems = store.problems();
    if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
    console.log('The arena record is intact.');
  } else { console.error('Commands: open, replay, prompt, submit, settle, check. See scripts/football/arena/index.md.'); process.exit(1); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
