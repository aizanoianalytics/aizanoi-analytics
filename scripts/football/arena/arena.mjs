// Runs the prediction arena from files. It calls no model and needs no key.
//
//   open    --id 2027-w02 --fixtures fixtures.csv --leagues T1 [--until 2027-01-11] [--matchday 17] [--title "..."]
//   odds    --id 2027-w02 --fixtures fixtures.csv   seal the betting odds when the fixtures came without them
//   prompt  --id 2027-w02                        the text to paste into every model's chat
//   paste   --id 2027-w02 --file answers.txt     read the pasted answers; add --record to seal them
//   settle  --id 2027-w02
//   check   [--write]
//   replay  --id replay-t1-2025-26 --league T1 --season 2025-26 --last 54
//
// See index.md in this folder for the weekly routine.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { COL, dayToIso, fold, implied, isoToDay, outcome, slugify } from '../../../frontend/analytics/football/core.js';
import { fault } from '../../../frontend/analytics/football/lab/arena.js';
import { MODEL, expected, outcomes } from '../../../frontend/analytics/football/lab/model.js';
import { PROMPT, promptText, readAnswer, splitAnswers } from '../../../frontend/analytics/football/lab/prompt.js';
import { SIDES, happened } from '../../../frontend/analytics/football/lab/score.js';
import { table } from '../../../frontend/analytics/football/lab/simulate.js';
import { DISPLAY } from '../config.mjs';
import { ROOT, loadIndex, loadSeason, walk } from '../lab/history.mjs';
import { RULES } from '../lab/rules.mjs';
import { keptName } from '../matches.mjs';
import { Store } from './store.mjs';

const ARENA = path.join(ROOT, 'frontend/analytics/football/arena');
const STALE_DAYS = 21;
/** One person pastes the answers from a phone, so a round stays about one matchday long. */
const MOST = 12;
const DAY = 86400000;
const round4 = (value) => Math.round(value * 1e4) / 1e4;
const chances = (chance) => Object.fromEntries(SIDES.map((side) => [side, round4(chance[side])]));

/** The UTC instant of a clock time in one time zone. */
export function toUtc(iso, clock, zone = 'Europe/London') {
  const guess = Date.parse(`${iso}T${clock}:00Z`);
  const shown = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(guess);
  const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
  // Between 12 hours behind and 12 hours ahead of UTC.
  const ahead = ((minutes(shown) - minutes(clock) + 2160) % 1440) - 720;
  return new Date(guess - ahead * 60000).toISOString();
}

/** Rows of an upcoming-fixtures file in Football-Data.co.uk's columns. Times are UK time unless a Zone column says otherwise. */
export function readFixtures(csv) {
  const [head, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.replaceAll(',', '').trim());
  const names = head.split(',').map((name) => name.trim());
  for (const name of ['Div', 'Date', 'Time', 'HomeTeam', 'AwayTeam']) if (!names.includes(name)) throw new Error(`The fixtures file has no ${name} column.`);
  return lines.map((line) => {
    const cells = line.split(',');
    const get = (name) => { const at = names.indexOf(name); return at < 0 ? '' : (cells[at] ?? '').trim(); };
    const [day, month, year] = get('Date').split('/');
    const odds = ['B365H', 'B365D', 'B365A'].map((name) => Number(get(name)) || null);
    return { division: get('Div'), kickoff: toUtc(`${year.length === 2 ? `20${year}` : year}-${month}-${day}`, get('Time'), get('Zone') || undefined), home: get('HomeTeam'), away: get('AwayTeam'), odds: odds.every(Boolean) ? odds : null };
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
  { entrant: 'aizanoi-elo', model: 'aizanoi-elo, see analytics/football/ELO.md' },
  { entrant: 'league-average', model: 'home, draw and away shares of the league so far' },
  { entrant: 'betting-odds', model: 'Bet365 1X2 odds from Football-Data.co.uk, bookmaker margin removed' },
];

/** Every league match with the house forecasts made before it, and the closing state of every season. */
let past = null;
function history() {
  if (past) return past;
  const shares = new Map();
  const before = new Map();
  const { seasons, elo: ratings } = walk(loadIndex(), (item, match) => {
    const { row, position, base, home, away, elo, ignored } = match;
    const division = item.league.id;
    if (!shares.has(division)) shares.set(division, { home: 0.45, draw: 0.27, away: 0.28 });
    const share = shares.get(division);
    before.set(`${division}/${item.season}/${position}`, { 'aizanoi-goals': outcomes(...expected(base, home, away)), 'aizanoi-elo': elo, 'league-average': { ...share } });
    if (ignored) return;
    const side = happened(row[COL.fh], row[COL.fa]);
    for (const key of SIDES) share[key] += ((key === side) - share[key]) * 0.002;
  });
  past = { seasons, ratings, shares, before };
  return past;
}

const saveHouse = (store, round, at, made) => {
  for (const { entrant, model } of HOUSE) {
    const predictions = round.matches.flatMap((match) => { const chance = made(entrant, match); return chance ? [{ match: match.id, ...chances(chance) }] : []; });
    if (predictions.length) store.seal(`rounds/${round.id}/p/${entrant}.json`, { round: round.id, entrant, model, prompt: null, web: null, recordedAt: at, predictions }, at);
  }
};

/** Refuse to forecast from old results. A long gap is fine when nearly every earlier matchday is in, as after a winter break. */
function current({ league, file }, day, matchday) {
  const last = file.rows.at(-1)[COL.day];
  if (matchday) {
    const [held, due] = [file.rows.filter((row) => row[COL.fh] != null).length, ((matchday - 1) * file.clubs.length) / 2];
    if (held < due - 3) throw new Error(`${league.id}: only ${held} of the ${due} results before matchday ${matchday} are in the match data. Update it first.`);
  } else if (day - last > STALE_DAYS) throw new Error(`${league.id}: results stop on ${dayToIso(last)}, too long before ${dayToIso(day)}. Update the match data first, or give --matchday after a break.`);
}

const clubIn = ({ league, season, file }, raw) => {
  const kept = keptName(league.country, raw);
  const name = DISPLAY[league.country]?.[kept] ?? kept;
  const club = file.clubs.findIndex(([, text]) => fold(text) === fold(name));
  if (club < 0) throw new Error(`${league.id}: “${raw}” is not in the ${season} season file.`);
  return club;
};

export function openRound(store, { id, csv, leagues = null, until = null, matchday = null, title = id, now = new Date() }) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('A round id has lower-case letters, digits and hyphens only.');
  const at = now.toISOString();
  const { seasons, ratings, shares } = history();
  const latest = new Map(seasons.map((item) => [item.league.id, item]));
  const oddsOf = new Map();
  const matches = readFixtures(csv).filter((row) => (!leagues || leagues.includes(row.division)) && (!until || row.kickoff.slice(0, 10) <= until) && latest.has(row.division)).map((row) => {
    const item = latest.get(row.division);
    const [home, away] = [clubIn(item, row.home), clubIn(item, row.away)];
    const day = isoToDay(row.kickoff.slice(0, 10));
    current(item, day, matchday);
    if (Date.parse(row.kickoff) <= now.getTime()) throw new Error(`${row.home} v ${row.away} has already kicked off.`);
    const [homeClub, awayClub] = [item.file.clubs[home], item.file.clubs[away]];
    const match = { id: `${row.division}-${row.kickoff.slice(0, 10)}-${homeClub[0]}-${awayClub[0]}`, league: row.division, season: item.season, kickoff: row.kickoff, home: homeClub, away: awayClub, facts: facts(item.file, row.division, home, away, day) };
    oddsOf.set(match.id, { item, home, away, odds: row.odds });
    return match;
  }).sort((a, b) => (a.kickoff < b.kickoff ? -1 : a.kickoff > b.kickoff ? 1 : a.id < b.id ? -1 : 1));
  if (!matches.length) throw new Error('No fixtures are left after filtering.');
  if (matches.length > MOST) throw new Error(`${matches.length} matches are too many for one round by hand (at most ${MOST}). Choose fewer with --leagues or --until.`);
  const round = { id, kind: 'live', title, openedAt: at, prompt: PROMPT, matches };
  store.seal(`rounds/${id}/round.json`, round, at);
  saveHouse(store, round, at, (entrant, match) => {
    const { item, home, away, odds } = oddsOf.get(match.id);
    if (entrant === 'aizanoi-goals') return outcomes(...expected(item.end.base, item.end.clubs[home], item.end.clubs[away]));
    if (entrant === 'aizanoi-elo') return ratings.next(item.league.country, match.home[1], match.away[1]);
    if (entrant === 'league-average') return shares.get(match.league);
    return odds && implied(...odds);
  });
  return round;
}

/** Seal the betting odds of an open round from a fixtures file that has them. Matches that have kicked off are left out. */
export function addOdds(store, { id, csv, load = loadSeason, league = (division) => loadIndex().leagues.find((item) => item.id === division), now = new Date() }) {
  const round = store.read(`rounds/${id}/round.json`);
  const { entrant, model } = HOUSE.find((item) => item.entrant === 'betting-odds');
  const rows = readFixtures(csv).filter((row) => row.odds);
  const predictions = round.matches.flatMap((match) => {
    if (now.getTime() >= Date.parse(match.kickoff)) return [];
    const item = { league: league(match.league), season: match.season, file: load(match.league, match.season) };
    const row = rows.find((other) => other.division === match.league && Math.abs(Date.parse(other.kickoff) - Date.parse(match.kickoff)) < 4 * DAY && item.file.clubs[clubIn(item, other.home)][0] === match.home[0] && item.file.clubs[clubIn(item, other.away)][0] === match.away[0]);
    return row ? [{ match: match.id, ...chances(implied(...row.odds)) }] : [];
  });
  if (!predictions.length) throw new Error('No odds were found for a match of this round that is still to come.');
  const at = now.toISOString();
  store.seal(`rounds/${id}/p/${entrant}.json`, { round: id, entrant, model, prompt: null, web: null, recordedAt: at, predictions }, at);
  return predictions.length;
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
    const match = { id: `${league}-${iso}-${item.file.clubs[home][0]}-${item.file.clubs[away][0]}`, league, season, kickoff: toUtc(iso, time), home: item.file.clubs[home], away: item.file.clubs[away], facts: facts(item.file, league, home, away, row[COL.day]) };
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

export const promptFor = (round) => { const names = new Map(loadIndex().leagues.map((league) => [league.id, league.name])); return promptText(round, (id) => names.get(id)); };

/** Seal one entrant's forecasts. Matches that have kicked off are refused. */
export function submit(store, { id, entrant, model, web, predictions, now = new Date() }) {
  const round = store.read(`rounds/${id}/round.json`);
  const listed = store.read('entrants.json').entrants.find((item) => item.id === entrant);
  if (!listed) throw new Error(`Add ${entrant} to entrants.json first.`);
  if (listed.kind !== 'ai') throw new Error(`${entrant} is a house entrant; its forecasts are made when a round opens.`);
  if (!model) throw new Error('The model name is missing.');
  if (typeof web !== 'boolean') throw new Error('Say whether web search was on.');
  const known = new Map(round.matches.map((match) => [match.id, match]));
  const seen = new Set();
  const late = [];
  const kept = predictions.flatMap(({ match: key, home, draw, away }) => {
    const match = known.get(key);
    if (!match) throw new Error(`Unknown match ${key}.`);
    if (seen.has(key)) throw new Error(`${key} is forecast twice.`);
    seen.add(key);
    const wrong = fault({ home, draw, away });
    if (wrong) throw new Error(`${key}: ${wrong}.`);
    if (round.kind === 'live' && now.getTime() >= Date.parse(match.kickoff)) { late.push(key); return []; }
    return [{ match: key, home, draw, away }];
  });
  if (!kept.length) throw new Error('Every match in this answer has already kicked off.');
  const at = now.toISOString();
  store.seal(`rounds/${id}/p/${entrant}.json`, { round: id, entrant, model, prompt: round.prompt, web, recordedAt: at, predictions: kept }, at);
  return { recorded: kept.length, late };
}

/**
 * Read a text file of pasted answers. Without `record` nothing is written, so
 * the report can be checked first. An answer with a missing or unreadable match
 * is not recorded unless `partial` is set; the gaps then score as thirds.
 */
export function paste(store, { id, text, record = false, partial = false, now = new Date() }) {
  const round = store.read(`rounds/${id}/round.json`);
  const { blocks, stray } = splitAnswers(text);
  const seen = new Set();
  const reports = blocks.map(({ model, web, lines }) => {
    const { entrants } = store.read('entrants.json');
    const entrant = slugify(model);
    const listed = entrants.find((item) => item.id === entrant);
    const { predictions, missing, wrong } = readAnswer(round, lines);
    const stops = [];
    if (!entrant) stops.push('The model name is missing.');
    if (web === null) stops.push('It does not say whether web search was on or off.');
    if (listed && listed.kind !== 'ai') stops.push('This name belongs to one of our own entrants.');
    if (seen.has(entrant)) stops.push('This model appears twice in the text.');
    if (store.has(`rounds/${id}/p/${entrant}.json`)) stops.push('This model has already answered in this round.');
    if (!predictions.length) stops.push('No forecast could be read.');
    else if (!partial) stops.push(...wrong, ...(missing.length ? [`No line for ${missing.length === 1 ? 'match' : 'matches'} ${missing.join(', ')}.`] : []));
    seen.add(entrant);
    const late = round.matches.filter((match) => predictions.some((item) => item.match === match.id) && round.kind === 'live' && now.getTime() >= Date.parse(match.kickoff)).length;
    if (predictions.length && late === predictions.length) stops.push('Every match has already kicked off.');
    const report = { model, entrant, web, read: predictions.length, late, missing, wrong, stops, isNew: !listed, recorded: false };
    if (record && !stops.length) {
      if (!listed) store.write('entrants.json', { entrants: [...entrants, { id: entrant, name: model, kind: 'ai', note: 'Answers the round’s text in its own chat, pasted by hand.' }] });
      submit(store, { id, entrant, model, web, predictions, now });
      report.recorded = true;
    }
    return report;
  });
  return { reports, stray };
}

const describe = (report, total) => [
  `${report.model || '(no model name)'}, web search ${report.web === null ? 'not stated' : report.web ? 'on' : 'off'}: ${report.read} of ${total} matches read${report.isNew && report.entrant ? ', new entrant' : ''}`,
  ...(report.late ? [`  ${report.late} already kicked off and will not count`] : []),
  ...(report.stops.length ? report.stops.map((text) => `  ${text}`) : [...report.wrong.map((text) => `  ${text}`), ...(report.missing.length ? [`  Left out: ${report.missing.join(', ')}`] : [])]),
  `  ${report.recorded ? 'RECORDED' : report.stops.length ? 'NOT RECORDED' : 'Ready to record'}`,
].join('\n');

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

const OPTIONS = { id: 'string', fixtures: 'string', leagues: 'string', until: 'string', matchday: 'string', title: 'string', league: 'string', season: 'string', last: 'string', file: 'string', record: 'boolean', partial: 'boolean', write: 'boolean' };

function main() {
  const { positionals: [command], values } = parseArgs({ allowPositionals: true, options: Object.fromEntries(Object.entries(OPTIONS).map(([name, type]) => [name, { type }])) });
  const store = new Store(ARENA);
  const commands = {
    open() { const round = openRound(store, { id: values.id, csv: readFileSync(values.fixtures, 'utf8'), leagues: values.leagues?.split(','), until: values.until, matchday: Number(values.matchday) || null, title: values.title }); console.log(`Opened ${round.id} with ${round.matches.length} matches. First kick-off ${round.matches[0].kickoff}.`); },
    odds() { console.log(`Recorded the odds of ${addOdds(store, { id: values.id, csv: readFileSync(values.fixtures, 'utf8') })} matches.`); },
    replay() { const round = replayRound(store, { id: values.id, league: values.league, season: values.season, last: Number(values.last) }); console.log(`Made replay ${round.id} with ${round.matches.length} matches.`); },
    prompt() { process.stdout.write(promptFor(store.read(`rounds/${values.id}/round.json`))); },
    paste() {
      const { reports, stray } = paste(store, { id: values.id, text: readFileSync(values.file, 'utf8'), record: values.record, partial: values.partial });
      const total = store.read(`rounds/${values.id}/round.json`).matches.length;
      if (stray.length) console.log(`Ignored ${stray.length} ${stray.length === 1 ? 'line' : 'lines'} before the first “Model:” line.`);
      console.log(reports.length ? reports.map((report) => describe(report, total)).join('\n') : 'No answer found. Each one starts with a line like “Model: GPT-6.2 Sol | web: off”.');
      if (!values.record && reports.some((report) => !report.stops.length)) console.log('Nothing was written. Run it again with --record to seal the ready ones; they cannot be changed afterwards.');
      if (!reports.length || reports.some((report) => report.stops.length)) process.exitCode = 1;
    },
    settle() { const open = settle(store, { id: values.id, load: loadSeason }); console.log(open.length ? `Still to come: ${open.join(', ')}.` : 'Every match has a result.'); },
    check() { if (values.write) refresh(store); const problems = store.problems(); console.log(problems.length ? problems.join('\n') : 'The arena record is intact.'); if (problems.length) process.exitCode = 1; },
  };
  if (!Object.hasOwn(commands, command ?? '')) { console.error(`Commands: ${Object.keys(commands).join(', ')}. See scripts/football/arena/index.md.`); process.exitCode = 1; return; }
  commands[command]();
  if (['open', 'odds', 'replay', 'settle'].includes(command) || values.record) refresh(store);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
