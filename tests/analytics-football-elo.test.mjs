// The rating method on small made-up leagues, where the right answer is known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chances, expected } from '../frontend/analytics/football/core.js';
import { SCALE, SETTINGS, countryScale, rateLeagues } from '../scripts/football/elo.mjs';
import { readSeasons } from '../scripts/football/matches.mjs';
import { ninety, parseCup } from '../scripts/football/import-europe.mjs';

const club = (name) => ({ name });
const match = (day, home, away, fh, fa, extra = {}) => ({ division: 'T1', season: '2023-24', country: 'TUR', day, home, away, fh, fa, values: Array(29).fill(null), ...extra });
const rate = (matches, hooks) => rateLeagues(matches, readSeasons(matches), () => 1, SETTINGS, hooks);

test('a win moves points from the loser to the winner and an upset moves more', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(club);
  const { ratings } = rate([match(1, a, b, 1, 0), match(1, c, d, 0, 1)]);
  assert.ok(ratings.get(a) > 1500 && ratings.get(b) < 1500);
  assert.ok(Math.abs(ratings.get(a) + ratings.get(b) - 3000) < 1e-9);
  assert.ok(ratings.get(d) - 1500 > ratings.get(a) - 1500, 'the away win was less expected');
});

test('ratings before a match never know its result, and void or awarded matches change nothing', () => {
  const [a, b] = ['a', 'b'].map(club);
  const seen = [];
  const { ratings } = rate([match(1, a, b, 3, 0), match(8, b, a, null, null)], { onMatch: (item, home, away) => seen.push([home, away]) });
  assert.deepEqual(seen[0], [1500, 1500]);
  assert.deepEqual(seen[1], [ratings.get(b), ratings.get(a)]);
});

test('a new season pulls clubs towards the average and keeps the top division at 1500', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(club);
  const next = { season: '2024-25' };
  let before = null;
  const seen = [];
  const { ratings } = rate([match(1, a, b, 5, 0), match(2, a, b, 5, 0), match(400, a, b, null, null, next), match(401, c, a, null, null, next)], { onDay: (day, live) => { if (day === 400) before = live.get(a) - live.get(b); }, onMatch: (item, home, away) => seen.push([home, away]) });
  assert.ok(Math.abs(seen[2][0] - seen[2][1] - before * SETTINGS.carry) < 1e-9, 'the gap between two known clubs shrinks');
  assert.ok(Math.abs([a, b, c].reduce((sum, item) => sum + ratings.get(item), 0) / 3 - 1500) < 1e-9);
  assert.ok(ratings.get(c) < 1500, 'an unknown club enters below the average');
});

test('country levels come from cup results only and need enough of them', () => {
  const cups = Array.from({ length: 80 }, (_, index) => ({ day: index, home: index % 2 ? 'ENG' : 'TUR', away: index % 2 ? 'TUR' : 'ENG', gap: 0, neutral: true, won: index % 4 === 0 ? 0.5 : index % 2 ? 1 : 0 }));
  const two = { ...SCALE, anchor: ['ENG', 'TUR'] };
  const scale = countryScale(cups, 100, two);
  assert.equal(scale.get('ENG').placed, true);
  assert.ok(scale.get('ENG').level > 50 && scale.get('TUR').level < -50);
  assert.ok(Math.abs(scale.get('ENG').level + scale.get('TUR').level) < 1e-6);
  assert.equal(countryScale(cups.slice(0, 20), 100, two).get('ENG').placed, false);
  assert.equal(countryScale(cups, 0, two).size, 0, 'later matches are never used');
});

test('chances add up, favour the stronger side and mirror when the sides swap', () => {
  const map = { spread: 167.6, draw: 0.6108 };
  const [home, draw, away] = chances(120, map);
  assert.ok(Math.abs(home + draw + away - 1) < 1e-12 && home > draw && home > away);
  assert.deepEqual(chances(-120, map).map((value) => value.toFixed(12)), [away, draw, home].map((value) => value.toFixed(12)));
  assert.equal(expected(0), 0.5);
});

test('cup files give the score after 90 minutes and a year for every date', () => {
  assert.deepEqual([ninety('4-3 pen. 1-1 a.e.t. (1-1, 0-1)'), ninety('2-0 (1-0)'), ninety('0-0'), ninety('3-0    [awarded]')], [[1, 1], [2, 0], [0, 0], null]);
  const text = '= Cup\n\n▪ Group A\n  Wed Sep 14 2011\n    20:45  Lille OSC (FRA)   v CSKA Moskva (RUS)   2-2 (1-0)\n  Tue Feb 14\n    20:45  AC Milan (ITA)   v Arsenal FC (ENG)   4-0 (2-0)\n';
  assert.deepEqual(parseCup(text, '2011-12').map(({ date, home, awayCountry }) => [date, home, awayCountry]), [['2011-09-14', 'Lille OSC', 'RUS'], ['2012-02-14', 'AC Milan', 'ENG']]);
});
