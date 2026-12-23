import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaLead, chanceText, eraLead, modelLead, roundLead, simulatorLead } from '../frontend/analytics/football/lab/headlines.js';

const two = (a, b) => ({ first: { name: 'A', chance: a }, second: { name: 'B', chance: b } });
const rows = (a, b, n) => [{ name: 'A', skill: a, n }, { name: 'B', skill: b, n }];

test('a chance never rounds to certainty', () => {
  assert.deepEqual([0.724, 0.996, 1, 0.004, 0].map(chanceText), ['72%', 'over 99%', '100%', 'under 1%', '0%']);
});

test('the simulator names a favourite only when there is one', () => {
  assert.equal(simulatorLead({ ...two(0.72, 0.28), winner: 'B', date: '11 Jan 2024' }), 'On 11 Jan 2024 A were favourites, but B finished first');
  assert.equal(simulatorLead({ ...two(0.41, 0.2), winner: 'C' }), 'Before the first match A were favourites, but C finished first');
  assert.equal(simulatorLead({ ...two(0.72, 0.28), winner: 'A' }), 'A were favourites, at 72%');
  assert.equal(simulatorLead(two(0.86, 0.05)), 'A are favourites, at 86%');
  assert.equal(simulatorLead({ ...two(0.95, 0.05), winner: 'A' }), 'A were all but certain to finish first');
  assert.equal(simulatorLead(two(0.34, 0.31)), 'A and B have almost equal chances');
  assert.equal(simulatorLead({ ...two(0.34, 0.31), winner: 'C' }), 'A and B had almost equal chances');
});

test('the time machine claims an order only as firmly as the errors allow', () => {
  const [one, other] = [{ club: 'A', season: '2012–13' }, { club: 'B', season: '2023–24' }];
  assert.equal(eraLead({ first: one, second: other, sure: 0.04 }), 'B 2023–24 dominated their league more');
  assert.equal(eraLead({ first: one, second: other, sure: 0.7 }), 'A 2012–13 probably dominated their league more');
  assert.equal(eraLead({ first: one, second: { ...other, club: 'A' }, sure: 0.1 }), 'The 2023–24 side probably dominated their league more');
  assert.equal(eraLead({ first: one, second: other, sure: 0.45 }), 'Too close to call');
});

test('the arena never crowns anyone early, on a tie or below the baseline', () => {
  assert.equal(arenaLead({ rows: [], open: false, enough: 100 }), 'No live round has been played yet');
  assert.equal(arenaLead({ rows: [], open: true, enough: 100 }), 'The first round is waiting for its results');
  assert.equal(arenaLead({ rows: rows(0.02, 0.05, 9), enough: 100 }), '9 matches in, the order is mostly luck');
  assert.equal(arenaLead({ rows: rows(0.02, 0.05, 120), enough: 100 }), 'B forecast best so far');
  assert.equal(arenaLead({ rows: rows(0.05, 0.05, 120), enough: 100 }), 'A and B are level after 120 matches');
  assert.equal(arenaLead({ rows: rows(0, -0.05, 120), enough: 100 }), 'Nobody beats the league average so far');
});

test('a round says how far it is before it names anyone', () => {
  assert.equal(roundLead({ rows: [], done: 0, total: 9 }), 'The matches are still to be played');
  assert.equal(roundLead({ rows: rows(0.02, 0.05), done: 8, total: 9 }), '8 of 9 matches played');
  assert.equal(roundLead({ rows: rows(0.02, 0.05), done: 9, total: 9 }), 'B forecast these matches best');
  assert.equal(roundLead({ rows: rows(0.02, 0.02), done: 9, total: 9 }), 'A and B scored the same');
  assert.equal(roundLead({ rows: rows(-0.1, 0), done: 9, total: 9 }), 'Nobody beat the league average here');
});

test('the model page never calls the model better than it is', () => {
  assert.equal(modelLead({ ours: 0.2092, odds: 0.2042, average: 0.2287 }), 'Our model is good, but the odds are better');
  assert.equal(modelLead({ ours: 0.2, odds: 0.2042, average: 0.2287 }), 'Our model keeps up with the betting odds');
  assert.equal(modelLead({ ours: 0.23, odds: 0.2042, average: 0.2287 }), 'Our model does not beat the league average');
});
