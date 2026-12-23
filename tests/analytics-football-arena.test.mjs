import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fault, scoreRound, standings } from '../frontend/analytics/football/lab/arena.js';
import { addOdds, openRound, paste, promptFor, readFixtures, settle, submit, toUtc } from '../scripts/football/arena/arena.mjs';
import { dayToIso } from '../frontend/analytics/football/core.js';
import { remaining } from '../frontend/analytics/football/lab/simulate.js';
import { readAnswer } from '../frontend/analytics/football/lab/prompt.js';
import { Store } from '../scripts/football/arena/store.mjs';

const KICKOFF = '2027-01-10T16:00:00.000Z';
const side = { place: 1, played: 18, points: 40, scored: 30, conceded: 10, lastFive: ['W 1-0 home to Rizespor', 'L 0-10 away at Goztepe'] };
const match = (id, home, away, kickoff = KICKOFF) => ({ id, league: 'T1', season: '2026-27', kickoff, home: [home, home], away: [away, away], facts: { home: side, away: side } });
const round = { id: 'r1', kind: 'live', title: 'Round 1', openedAt: '2027-01-08T10:00:00.000Z', prompt: 'v1', matches: [match('m1', 'a', 'b'), match('m2', 'c', 'd', '2027-01-11T16:00:00.000Z')] };
const even = (id) => ({ match: id, home: 0.4, draw: 0.3, away: 0.3 });

function arena(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'arena-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = new Store(dir);
  store.write('entrants.json', { entrants: [{ id: 'league-average', kind: 'baseline' }, { id: 'model-x', kind: 'ai' }] });
  store.seal('rounds/r1/round.json', round, round.openedAt);
  store.seal('rounds/r1/p/league-average.json', { round: 'r1', entrant: 'league-average', model: 'x', prompt: null, method: 'house', recordedAt: round.openedAt, predictions: [even('m1'), even('m2')] }, round.openedAt);
  return store;
}
const send = (store, at, predictions = [{ match: 'm1', home: 0.6, draw: 0.25, away: 0.15 }, { match: 'm2', home: 0.6, draw: 0.25, away: 0.15 }]) => submit(store, { id: 'r1', entrant: 'model-x', model: 'Model X', web: false, predictions, now: new Date(at) });

test('the public arena record is intact and holds no unlisted AI model', () => {
  assert.deepEqual(new Store('frontend/analytics/football/arena').problems(), []);
});

test('a forecast is recorded once, with its time, and cannot be replaced', (t) => {
  const store = arena(t);
  assert.deepEqual(send(store, '2027-01-09T12:00:00Z'), { recorded: 2, late: [] });
  const sheet = store.read('rounds/r1/p/model-x.json');
  assert.deepEqual([sheet.recordedAt, sheet.model, sheet.prompt, sheet.web], ['2027-01-09T12:00:00.000Z', 'Model X', 'v1', false]);
  assert.throws(() => send(store, '2027-01-09T13:00:00Z'), /already recorded/);
  assert.deepEqual(store.problems(), []);
});

test('late forecasts are refused, match by match', (t) => {
  const store = arena(t);
  assert.deepEqual(send(store, '2027-01-10T16:00:00Z').late, ['m1']);
  assert.throws(() => send(arena(t), '2027-01-12T00:00:00Z'), /already kicked off/);
});

test('changing, removing or reordering a record is detected', (t) => {
  const store = arena(t);
  send(store, '2027-01-09T12:00:00Z');
  const file = store.path('rounds/r1/p/model-x.json');
  const before = readFileSync(file, 'utf8');
  writeFileSync(file, before.replace('0.6', '0.7'));
  assert.ok(store.problems().some((text) => /changed after it was recorded/.test(text)));
  writeFileSync(file, before);
  const ledger = store.read('ledger.json');
  store.write('ledger.json', [ledger[0], ledger[2], ledger[1]]);
  assert.ok(store.problems().some((text) => /does not follow/.test(text)));
  store.write('ledger.json', ledger.map((entry, at) => (at === 2 ? { ...entry, at: '2027-01-08T00:00:00.000Z' } : entry)));
  assert.ok(store.problems().length > 0);
});

test('bad answers and unknown entrants are refused', (t) => {
  const store = arena(t);
  assert.throws(() => send(store, '2027-01-09T12:00:00Z', [{ match: 'm1', home: 0.6, draw: 0.6, away: 0.1 }]), /add up/);
  assert.throws(() => send(store, '2027-01-09T12:00:00Z', [{ match: 'm1', home: 0.99, draw: 0.005, away: 0.005 }]), /outside/);
  assert.throws(() => send(store, '2027-01-09T12:00:00Z', [even('m9')]), /Unknown match/);
  assert.throws(() => send(store, '2027-01-09T12:00:00Z', [even('m1'), even('m1')]), /twice/);
  assert.throws(() => submit(store, { id: 'r1', entrant: 'nobody', model: 'x', web: false, predictions: [even('m1')] }), /entrants\.json/);
  assert.throws(() => submit(store, { id: 'r1', entrant: 'league-average', model: 'x', web: false, predictions: [even('m1')] }), /house entrant/);
  assert.equal(fault({ home: 0.5, draw: 0.3, away: Number.NaN }), 'away is not a number');
});

test('a skipped or late match scores as thirds, and void matches count for nobody', () => {
  const sheet = (entrant, recordedAt, predictions) => ({ entrant, recordedAt, predictions });
  const sheets = [sheet('league-average', '2027-01-08T10:00:00Z', [even('m1'), even('m2')]), sheet('model-x', '2027-01-10T20:00:00Z', [{ match: 'm1', home: 0.9, draw: 0.05, away: 0.05 }])];
  const lines = scoreRound(round, sheets, { m1: [1, 0], m2: [0, 0] });
  const own = lines.filter((line) => line.entrant === 'model-x');
  assert.deepEqual(own.map((line) => line.missed), [true, true]);
  assert.ok(Math.abs(own[0].rps - ((2 / 3) ** 2 + (1 / 3) ** 2) / 2) < 1e-12);
  assert.equal(scoreRound(round, sheets, { m1: 'void', m2: [0, 0] }).length, 2);
});

test('standings compare each entrant with the yardstick on its own matches', () => {
  const line = (entrant, id, rps) => ({ round: 'r', match: id, entrant, missed: false, rps, log: 1, hit: false });
  const [first, second, third] = standings([line('league-average', 'a', 0.2), line('league-average', 'b', 0.4), line('late-joiner', 'b', 0.3), line('steady', 'a', 0.2), line('steady', 'b', 0.38)]);
  assert.deepEqual([first.entrant, second.entrant, third.entrant], ['late-joiner', 'steady', 'league-average']);
  assert.ok(Math.abs(first.skill - 0.25) < 1e-12);
  assert.equal(third.skill, 0);
});

test('results come from the season file, and moved or awarded matches are void', (t) => {
  const file = (rows, awarded = []) => () => ({ clubs: [['a', 'a'], ['b', 'b'], ['c', 'c'], ['d', 'd']], rows, awarded });
  const day = (Date.parse('2027-01-10T00:00:00Z') - Date.UTC(2000, 0, 1)) / 86400000;
  let store = arena(t);
  assert.deepEqual(settle(store, { id: 'r1', load: file([[day, null, 0, 1, 2, 1]]) }), ['m2']);
  assert.deepEqual(store.read('rounds/r1/results.json'), { m1: [2, 1] });
  store = arena(t);
  settle(store, { id: 'r1', load: file([[day + 9, null, 0, 1, 2, 1], [day + 1, null, 2, 3, 3, 0]], [1]) });
  assert.deepEqual(store.read('rounds/r1/results.json'), { m1: 'void', m2: 'void' });
});

test('the prompt gives every model the same facts and no odds of ours', () => {
  const text = promptFor(round);
  for (const part of ['1. a (home) v b (away), 2027-01-10', '2. c (home) v d (away)', 'a: place 1, 40 pts, 18 played, goals 30-10, last five W 1-0, L 0-10', '1: 45 27 28']) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /\bElo\b|\bratings?\b|B365/i);
  const matchday = { ...round, matches: Array.from({ length: 10 }, (_, at) => match(`m${at}`, 'İstanbul Başakşehir', 'Fatih Karagümrük')) };
  assert.ok(promptFor(matchday).length < 4000, 'a matchday fits a phone message');
});

test('fixture files are read in UK time, or in the zone they name', () => {
  assert.equal(toUtc('2027-01-15', '20:00', 'Europe/Istanbul'), '2027-01-15T17:00:00.000Z');
  assert.equal(toUtc('2027-01-15', '20:00', 'America/New_York'), '2027-01-16T01:00:00.000Z');
  assert.equal(readFixtures(readFileSync('scripts/football/arena/fixtures/2027-super-lig-17.csv', 'utf8'))[1].kickoff, '2027-01-16T10:30:00.000Z');
  assert.equal(toUtc('2027-01-10', '16:00'), '2027-01-10T16:00:00.000Z');
  assert.equal(toUtc('2026-08-15', '19:30'), '2026-08-15T18:30:00.000Z');
  const [first] = readFixtures('\uFEFFDiv,Date,Time,HomeTeam,AwayTeam,Referee,B365H,B365D,B365A\r\nT1,10/01/2027,16:00,Galatasaray,Goztep,,1.4,4.75,7\r\n,,,,,,,,\r\n');
  assert.deepEqual(first, { division: 'T1', kickoff: '2027-01-10T16:00:00.000Z', home: 'Galatasaray', away: 'Goztep', odds: [1.4, 4.75, 7] });
  assert.throws(() => readFixtures('Div,Date\nT1,1/1/2027'), /no Time column/);
});

const three = { matches: [match('m1', 'Schalke 04', 'Köln'), match('m2', 'Mainz 05', 'Bayern'), match('m3', 'Göztepe', 'Rizespor')] };
const chances = (text) => { const { predictions, missing, wrong } = readAnswer(three, text.split('\n')); return { got: predictions.map(({ home, draw, away }) => [home, draw, away].map((value) => Math.round(value * 1000) / 10)), missing, wrong }; };
const WANTED = { got: [[45, 27, 28], [20, 25, 55], [50, 30, 20]], missing: [], wrong: [] };

test('the reader takes the shapes that chat apps really give back', () => {
  for (const [shape, text] of Object.entries({
    plain: '1: 45 27 28\n2: 20 25 55\n3: 50 30 20',
    chatty: 'Here are my forecasts for 3 matches:\n\n**1:** 45 27 28\n**2:** 20 25 55\n**3:** 50 30 20\n\nGood luck!',
    percent: '1. 45% / 27% / 28%\n2. 20% / 25% / 55%\n3. 50% / 30% / 20%',
    named: '1. Schalke 04 v Köln: 45-27-28\n2. Mainz 05 v Bayern: 20-25-55\n3. Göztepe v Rizespor: 50-30-20',
    table: '| # | Home | Draw | Away |\n|---|---|---|---|\n| 1 | 45 | 27 | 28 |\n| 2 | 20 | 25 | 55 |\n| 3 | 50 | 30 | 20 |',
    words: '- 1: Home 45, Draw 27, Away 28\n- 2: Home 20, Draw 25, Away 55\n- 3: Home 50, Draw 30, Away 20',
    shares: '1: 0.45 0.27 0.28\n2: 0.2 0.25 0.55\n3: 0.5 0.3 0.2',
    turkish: '1: 45,0 27,0 28,0\n2: 20,0 25,0 55,0\n3: 50,0 30,0 20,0',
    twice: '1: 45 27 28\n1: 45 27 28\n2: 20 25 55\n3: 50 30 20',
  })) assert.deepEqual(chances(text), WANTED, shape);
});

test('the reader reports trouble and never fills a gap', () => {
  assert.deepEqual(chances('1: 45 27 28\n3: 50 30 20'), { got: [[45, 27, 28], [50, 30, 20]], missing: [2], wrong: [] });
  const trouble = (text) => chances(`${text}\n2: 20 25 55\n3: 50 30 20`);
  assert.match(trouble('1: 45 27').wrong[0], /Match 1: has 2 numbers/);
  assert.match(trouble('1: 45 27 40').wrong[0], /adds up to 112/);
  assert.match(trouble('1: 0 30 70').wrong[0], /below 1/);
  assert.match(trouble('1: 45 27 28\n1: 50 25 25').wrong[0], /twice/);
  assert.match(trouble('1: Away 45, Draw 27, Home 28').wrong[0], /another order/);
  assert.match(trouble('1. Göztepe v Rizespor: 45 27 28').wrong[0], /another match/);
  assert.match(trouble('7: 45 27 28').wrong[0], /no match 7/);
  for (const text of ['1: 45 27', '1: 45 27 40', '1: 45 27 28\n1: 50 25 25']) assert.equal(trouble(text).got.length, 2, 'the bad match stays out');
});

test('pasted answers are checked first, then sealed one by one', (t) => {
  const store = arena(t);
  const now = new Date('2027-01-09T12:00:00Z');
  const text = 'hello\nModel: Model X | web: kapalı\n1: 45 27 28\n2: 60 22 18\n\n**Model: New One 2.5 | web search: açık**\n1: 50 25 25\n2: 40 30 30\nModel: Half | web: no\n1: 45 27 28\nModel: Silent\n1: 45 27 28\n2: 45 27 28\nModel: League average | web: off\n1: 45 27 28\n2: 45 27 28';
  const look = paste(store, { id: 'r1', text, now });
  assert.deepEqual(look.stray, ['hello']);
  assert.deepEqual(look.reports.map((report) => [report.entrant, report.web, report.stops.length === 0]), [['model-x', false, true], ['new-one-2-5', true, true], ['half', false, false], ['silent', null, false], ['league-average', false, false]]);
  assert.match(look.reports[2].stops[0], /No line for match 2/);
  assert.match(look.reports[3].stops[0], /web search/);
  assert.equal(store.has('rounds/r1/p/model-x.json'), false, 'a first look writes nothing');
  assert.deepEqual(paste(store, { id: 'r1', text, record: true, now }).reports.map((report) => report.recorded), [true, true, false, false, false]);
  assert.deepEqual(store.read('entrants.json').entrants.at(-1).name, 'New One 2.5');
  assert.equal(store.read('rounds/r1/p/new-one-2-5.json').web, true);
  assert.deepEqual(store.problems(), []);
  assert.match(paste(store, { id: 'r1', text, record: true, now }).reports[0].stops[0], /already answered/);
  const half = paste(store, { id: 'r1', text: 'Model: Half | web: no\n1: 45 27 28', record: true, partial: true, now });
  assert.deepEqual([half.reports[0].recorded, half.reports[0].missing], [true, [2]]);
  assert.equal(paste(store, { id: 'r1', text: 'Model: Late | web: no\n1: 45 27 28\n2: 45 27 28', record: true, now: new Date('2027-01-10T17:00:00Z') }).reports[0].late, 1);
  assert.equal(paste(store, { id: 'r1', text: 'Model: Later | web: no\n1: 45 27 28\n2: 45 27 28', record: true, now: new Date('2027-01-12T17:00:00Z') }).reports[0].recorded, false);
});

test('a live round opens with house forecasts for a real matchday, from results before it', (t) => {
  const read = (name) => JSON.parse(readFileSync(`frontend/analytics/football/data/${name}.json`, 'utf8'));
  const [season] = read('index').leagues.find((league) => league.id === 'T1').seasons.at(-1);
  const file = read(`m/T1/${season}`);
  const day = file.rows.at(-1)[0];
  const busy = new Set();
  const fixtures = remaining(file, day).filter((pair) => { if (pair.some((club) => busy.has(club))) return false; pair.forEach((club) => busy.add(club)); return true; });
  if (!fixtures.length) { t.skip('the season is over'); return; }
  const [year, month, date] = dayToIso(day + 5).split('-');
  const csv = `Div,Date,Time,HomeTeam,AwayTeam,B365H,B365D,B365A\n${fixtures.map(([home, away]) => `T1,${date}/${month}/${year},17:00,${file.clubs[home][1]},${file.clubs[away][1]},2,3.4,3.8`).join('\n')}`;
  const store = arena(t);
  const now = new Date(`${dayToIso(day + 3)}T10:00:00Z`);
  const opened = openRound(store, { id: 'live', csv, leagues: ['T1'], now });
  assert.equal(opened.matches.length, fixtures.length);
  for (const entrant of ['aizanoi-goals', 'aizanoi-elo', 'league-average', 'betting-odds']) {
    const { predictions } = store.read(`rounds/live/p/${entrant}.json`);
    assert.equal(predictions.length, fixtures.length, entrant);
    for (const item of predictions) assert.equal(fault(item), null, `${entrant} ${item.match}`);
  }
  assert.throws(() => openRound(store, { id: 'gap', csv, matchday: 34, now }), /results before matchday 34/);
  const bare = csv.replaceAll(',2,3.4,3.8', '').replace(',B365H,B365D,B365A', '');
  openRound(store, { id: 'bare', csv: bare, now });
  assert.equal(store.has('rounds/bare/p/betting-odds.json'), false);
  assert.throws(() => addOdds(store, { id: 'bare', csv: bare, now }), /No odds/);
  assert.equal(addOdds(store, { id: 'bare', csv, now }), fixtures.length);
  assert.deepEqual(store.read('rounds/bare/p/betting-odds.json').predictions, store.read('rounds/live/p/betting-odds.json').predictions);
  assert.throws(() => openRound(store, { id: 'late', csv, now: new Date(`${dayToIso(day + 6)}T10:00:00Z`) }), /already kicked off/);
  assert.throws(() => openRound(store, { id: 'stale', csv: csv.replaceAll(`/${year},`, `/${Number(year) + 1},`), now }), /too long before/);
});
