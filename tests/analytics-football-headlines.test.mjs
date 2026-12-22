import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standings } from '../frontend/analytics/football/core.js';
import { clubLead, countriesLead, groupLead, historyLead, leadPath, matchLead, moversLead, pairLead, ratingsLead, seasonLead, the, trendLead } from '../frontend/analytics/football/headlines.js';

const DATA = 'frontend/analytics/football/data/';
const read = (name) => JSON.parse(readFileSync(`${DATA}${name}.json`, 'utf8'));
const line = (name, pts, p = 38, l = 5) => ({ name, pts, p, l, w: 20 });
const season = (state, lines, more = {}) => seasonLead({ state, have: 380, expected: 380, date: '1 May 2020', lines, ...more }).title;

test('a season with missing matches never names a winner', () => {
  const { title, say } = seasonLead({ state: 'partial', have: 130, expected: 306, date: '1 May 2003', lines: [line('A', 39), line('B', 30)] });
  assert.equal(title, '130 of 306 matches are in the data');
  assert.ok(!say.some((part) => part.hot || part.own));
});

test('running, cut and stopped seasons say when they stop and never claim a finish', () => {
  assert.equal(season('open', [line('A', 9, 3), line('B', 7, 3)]), 'A led by 2 points on 1 May 2020');
  assert.equal(season('cut', [line('A', 8, 3), line('B', 7, 3)]), 'A led by 1 point on 1 May 2020');
  assert.equal(season('cut', [line('A', 8), line('B', 7)], { note: 'Two tournaments.' }), 'A had the most points on 1 May 2020, 1 more than B');
  assert.equal(season('open', [line('A', 9, 3), line('B', 9, 3), line('C', 6, 3)]), 'A and B were level on 9 points on 1 May 2020');
  assert.equal(season('open', ['A', 'B', 'C', 'D'].map((name) => line(name, 6, 2))), '4 clubs were level at the top on 1 May 2020');
  assert.equal(season('short', [line('A', 69, 35), line('B', 69, 36)]), 'A and B were level on 69 points when it stopped');
  assert.equal(season('open', []), 'No results here yet');
});

test('a complete season states the gap, a tie, an unbeaten run or a strong second place', () => {
  assert.equal(season('full', [line('A', 80), line('B', 79), line('C', 60)]), 'A finished 1 point ahead of B');
  assert.equal(season('full', [line('A', 82), line('B', 82), line('C', 60)]), 'A and B finished level on 82 points');
  assert.equal(season('full', [line('A', 90, 34, 0), line('B', 73, 34), line('C', 60, 34)]), 'A did not lose a single match');
  assert.equal(season('full', [line('A', 102), line('B', 99), line('C', 67)]), 'B took 99 points and came second');
  assert.equal(season('full', [line('A', 80), line('B', 70)], { note: 'Play-offs.' }), 'A took the most points, 10 more than B');
});

test('every published season gets a sentence that its own table supports', () => {
  const index = read('index');
  for (const league of index.leagues) for (const [name, have, expected, , state] of league.seasons) {
    const data = read(`m/${league.id}/${name}`);
    const lines = standings(data.clubs.length, data.rows, { skip: data.playoffs }).map((row) => ({ ...row, name: data.clubs[row.club][1] }));
    const { title } = seasonLead({ state, have, expected, date: 'D', lines, note: data.note ?? league.note });
    const where = `${league.id} ${name}: ${title}`;
    assert.doesNotMatch(title, /undefined|NaN|null/, where);
    if (state === 'partial') assert.match(title, /matches are in the data$/, where);
    if (state !== 'full') assert.doesNotMatch(title, /finished|came second|did not lose/, where);
    if (lines[0].pts === lines[1].pts) assert.match(title, /level|in the data/, where);
    if (/did not lose/.test(title)) assert.equal(lines[0].l, 0, where);
  }
});

test('ratings: a lead, a near tie and an estimate are worded differently', () => {
  const rows = (...values) => values.map((value, position) => ({ name: 'ABCD'[position], value }));
  const title = (list, more) => ratingsLead({ rows: list, place: 'X', date: 'D', latest: true, ...more }).title;
  assert.equal(title(rows(1700, 1675, 1570)), 'A and B stand clear of the rest in X');
  assert.equal(title(rows(1700, 1695, 1690)), 'A and B are almost level at the top in X');
  assert.equal(title(rows(1700, 1650, 1640), { latest: false }), 'A led X by 50 points');
  assert.equal(title(rows(1700, 1650, 1640), { estimated: true }), 'By our estimate, A lead X by 50 points');
  assert.equal(title([]), 'No club in X had a rating');
});

test('a club: one season, gone, at its peak, top of its country', () => {
  const seasons = (count, pos = 4) => Array.from({ length: count }, (_, step) => ({ season: String(2000 + step), label: String(2000 + step), pos, top: true, complete: true }));
  const rating = { value: 1600, date: 'D', latest: true, peak: 1700, peakDate: 'P', rank: 2, of: 18 };
  const title = (list, rate, more) => clubLead({ name: 'A', country: 'X', seasons: list, rating: rate, matches: 30, ...more }).title;
  assert.equal(title(seasons(1), rating), 'A have one season here, 2000');
  assert.equal(title(seasons(3), { ...rating, latest: false }), 'A last appear here in 2002');
  assert.equal(title(seasons(3), { ...rating, value: 1700 }), 'A have never been rated higher');
  assert.equal(title(seasons(3), { ...rating, rank: 1 }), 'A are the highest-rated club in X');
  assert.equal(title(seasons(4, 1), rating), 'A came first in 4 of 4 complete seasons');
  assert.equal(title(seasons(4, 1), rating, { summed: true }), 'A had the most points in 4 of 4 complete seasons');
  assert.equal(title(seasons(3), rating), 'A are rated 2nd of 18 in X');
  assert.equal(title(seasons(3).map((row) => ({ ...row, pos: 1, complete: false })), { ...rating, value: 1500 }), 'A are 200 points below their peak');
  assert.equal(title([], null), 'A');
});

test('a match: awarded, missing, upset, comeback and draws', () => {
  const title = (score, more) => matchLead({ home: 'A', away: 'B', score, ...more });
  assert.equal(title(null), 'A v B has no result here');
  assert.equal(title([3, 0], { awarded: true }), 'This result looks awarded, not played');
  assert.equal(title([0, 1], { chance: { home: 0.75, draw: 0.14, away: 0.11 } }), 'B won a match the odds gave them 11% to win');
  assert.equal(title([3, 2], { half: [0, 2] }), 'A came from behind to beat B');
  assert.equal(title([1, 1], { chance: { home: 0.7, draw: 0.2, away: 0.1 } }), 'B held A to a draw');
  assert.equal(title([0, 0]), 'A and B drew without a goal');
  assert.equal(title([0, 2]), 'B won away at A');
  assert.equal(title([0, 2], { neutral: true }), 'B beat A by 2 goals');
});

test('two clubs: the lead counts wins only and says when a meeting may be missing', () => {
  const path = leadPath([[1, 0], [1, 1], [0, 2], [0, 1], [0, 3], [0, 1], [2, 0], [1, 0], [null, null], [4, 0]].map(([scored, conceded]) => ({ scored, conceded })));
  assert.deepEqual(path.map((game) => game.lead), [1, 1, 0, -1, -2, -3, -2, -1, 0]);
  assert.equal(pairLead({ first: 'A', second: 'B', path }).title, 'A and B have 4 wins each');
  assert.equal(pairLead({ first: 'A', second: 'B', path: path.slice(0, 6) }).title, 'B have never been further ahead than now, by 3 wins');
  assert.equal(pairLead({ first: 'A', second: 'B', path: path.slice(0, 1), holes: true }).title, 'In our data, A and B have met once in the league');
  assert.equal(pairLead({ first: 'A', second: 'B', path: [] }).title, 'A and B have no league meeting here');
  assert.equal(groupLead({ clubs: ['A', 'B', 'C'], rows: [{ name: 'A', value: 1600 }, { name: 'B', value: 1650 }], estimated: false }), 'A, B and C side by side');
  assert.equal(groupLead({ clubs: ['A', 'B'], rows: [{ name: 'A', value: 1600 }, { name: 'B', value: 1650 }], estimated: true }), 'A and B side by side');
});

test('other pages: uncertain orders and ties are said to be so', () => {
  assert.match(countriesLead([{ name: 'A', level: 50, error: 20 }, { name: 'B', level: 20, error: 20 }]), /B is too close to call$/);
  assert.equal(countriesLead([{ name: 'A', level: 150, error: 10 }, { name: 'B', level: 20, error: 10 }]), 'A has the strongest top division');
  assert.match(historyLead({ leaders: [{ name: 'A', dates: 9 }, { name: 'B', dates: 9 }], total: 20 }), /^A and B share/);
  assert.equal(moversLead({ rises: [{ name: 'A', move: 90 }], falls: [{ name: 'B', move: -120 }] }), 'B lost the most, 120 points');
  const text = (value) => value.toFixed(1);
  assert.equal(trendLead({ label: 'Goals', text, series: [{ name: 'Süper Lig', points: [[2000, 3], [2001, null], [2002, 2.5]] }] }), 'Goals in the Süper Lig: down from 3.0 to 2.5');
  assert.equal(trendLead({ label: 'Goals', text, series: [{ name: 'A', points: [[2000, 3]] }, { name: 'B', points: [[2000, 2]] }] }), 'Goals: A was highest in 2000, at 3.0');
  assert.equal(the('La Liga'), 'La Liga');
  assert.equal(the('Süper Lig'), 'the Süper Lig');
});
