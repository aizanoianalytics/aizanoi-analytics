import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fault, scoreRound, standings } from '../frontend/analytics/football/lab/arena.js';
import { promptFor, readFixtures, settle, submit, ukToUtc } from '../scripts/football/arena/arena.mjs';
import { Store } from '../scripts/football/arena/store.mjs';

const KICKOFF = '2027-01-10T16:00:00.000Z';
const side = { place: 1, played: 18, points: 40, scored: 30, conceded: 10, lastFive: ['W 1-0 home to Rizespor'] };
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
const send = (store, at, predictions = [{ match: 'm1', home: 0.6, draw: 0.25, away: 0.15 }, { match: 'm2', home: 0.6, draw: 0.25, away: 0.15 }]) => submit(store, { id: 'r1', entrant: 'model-x', model: 'model-x-2027-01', answer: { predictions }, now: new Date(at) });

test('the public arena record is intact and holds no unlisted AI model', () => {
  assert.deepEqual(new Store('frontend/analytics/football/arena').problems(), []);
});

test('a forecast is recorded once, with its time, and cannot be replaced', (t) => {
  const store = arena(t);
  assert.deepEqual(send(store, '2027-01-09T12:00:00Z'), { recorded: 2, late: [], missing: [] });
  const sheet = store.read('rounds/r1/p/model-x.json');
  assert.deepEqual([sheet.recordedAt, sheet.model, sheet.prompt], ['2027-01-09T12:00:00.000Z', 'model-x-2027-01', 'v1']);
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
  assert.throws(() => submit(store, { id: 'r1', entrant: 'nobody', model: 'x', answer: { predictions: [even('m1')] } }), /entrants\.json/);
  assert.throws(() => submit(store, { id: 'r1', entrant: 'league-average', model: 'x', answer: { predictions: [even('m1')] } }), /house entrant/);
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
  for (const part of ['Match m1', 'a (home) v b (away)', 'place 1, 40 points from 18 matches', 'W 1-0 home to Rizespor', '2027-01-10 16:00 UTC']) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /\bElo\b|\bratings?\b|B365/i);
});

test('fixture files are read in UK time, summer and winter', () => {
  assert.equal(ukToUtc('2027-01-10', '16:00'), '2027-01-10T16:00:00.000Z');
  assert.equal(ukToUtc('2026-08-15', '19:30'), '2026-08-15T18:30:00.000Z');
  const [first] = readFixtures('\uFEFFDiv,Date,Time,HomeTeam,AwayTeam,Referee,B365H,B365D,B365A\r\nT1,10/01/2027,16:00,Galatasaray,Goztep,,1.4,4.75,7\r\n,,,,,,,,\r\n');
  assert.deepEqual(first, { division: 'T1', kickoff: '2027-01-10T16:00:00.000Z', home: 'Galatasaray', away: 'Goztep', odds: [1.4, 4.75, 7] });
  assert.throws(() => readFixtures('Div,Date\nT1,1/1/2027'), /no Time column/);
});
