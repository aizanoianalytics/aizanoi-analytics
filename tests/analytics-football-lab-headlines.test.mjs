import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaLead, chanceOf, eraLead, modelLead, roundLead, simulatorLead } from '../frontend/analytics/football/lab/headlines.js';

const two = (a, b) => ({ first: { name: 'A', chance: a }, second: { name: 'B', chance: b }, runs: 10000 });

test('a chance takes the right article and never rounds to certainty', () => {
  assert.deepEqual([0.72, 0.81, 0.08, 0.11, 0.18, 0.9, 0.996, 0.004].map(chanceOf), ['a 72%', 'an 81%', 'an 8%', 'an 11%', 'an 18%', 'a 90%', 'a more than 99%', 'a less than 1%']);
});

test('the simulator names a favourite only when there is one', () => {
  assert.equal(simulatorLead({ ...two(0.72, 0.28), winner: 'B' }), 'A had a 72% chance of first place, but B took it');
  assert.equal(simulatorLead({ ...two(0.72, 0.28), winner: 'A' }), 'A had a 72% chance of first place, and took it');
  assert.equal(simulatorLead(two(0.86, 0.05)), 'A have an 86% chance of first place');
  assert.equal(simulatorLead(two(0.34, 0.31)), 'A and B have almost the same chance of first place');
  assert.equal(simulatorLead({ ...two(0.41, 0.2), winner: 'C' }), 'No club was more likely than not to finish first; A came closest');
  assert.equal(simulatorLead({ ...two(1, 0), winner: 'A' }), 'A finished first in all 10,000 runs');
});

test('the time machine claims an order only as firmly as the errors allow', () => {
  const [one, two] = [{ club: 'A', season: '2012–13' }, { club: 'B', season: '2023–24' }];
  assert.equal(eraLead({ first: one, second: two, sure: 0.05 }), 'B 2023–24 dominated more than A 2012–13');
  assert.equal(eraLead({ first: one, second: two, sure: 0.7 }), 'A 2012–13 probably dominated more than B 2023–24');
  assert.equal(eraLead({ first: one, second: two, sure: 0.45 }), 'A 2012–13 and B 2023–24 are too close to call');
  assert.equal(eraLead({ first: one, second: { ...two, club: 'A' }, sure: 0.05 }), 'A dominated more in 2023–24 than in 2012–13');
  assert.equal(eraLead({ first: one, second: { ...two, club: 'A' }, sure: 0.5 }), 'A in 2012–13 and 2023–24: too close to call');
});

test('the arena never crowns anyone early, on a tie or below the baseline', () => {
  const rows = (a, b, n) => [{ name: 'A', skill: a, n }, { name: 'B', skill: b, n }];
  assert.equal(arenaLead({ rows: [], open: false, enough: 100 }), 'The first live round is still to come');
  assert.equal(arenaLead({ rows: [], open: true, enough: 100 }), 'The first round is open');
  assert.equal(arenaLead({ rows: rows(0.02, 0.05, 9), enough: 100 }), 'B leads after 9 matches, too few to trust');
  assert.equal(arenaLead({ rows: rows(0.02, 0.05, 120), enough: 100 }), 'B forecasts best after 120 matches');
  assert.equal(arenaLead({ rows: rows(0.05, 0.05, 120), enough: 100 }), 'A and B are level after 120 matches');
  assert.equal(arenaLead({ rows: rows(0, -0.05, 120), enough: 100 }), 'Nobody has beaten the league average after 120 matches');
  const round = { title: 'Round', rows: rows(0.02, 0.05), played: 9, total: 9 };
  assert.equal(roundLead({ ...round, replay: true }), 'B came closest in this replay');
  assert.equal(roundLead(round), 'B forecast this round best');
  assert.equal(roundLead({ ...round, played: 8 }), 'Round');
  assert.equal(roundLead({ ...round, rows: rows(-0.1, 0) }), 'Round');
});

test('the model page never calls the model better than it is', () => {
  assert.equal(modelLead({ ours: 0.085, odds: 0.107 }), 'Our model beats the league average, but not the betting odds');
  assert.equal(modelLead({ ours: 0.12, odds: 0.107 }), 'Our model beats the league average and keeps up with the odds');
  assert.equal(modelLead({ ours: -0.01, odds: 0.107 }), 'Our model does not beat the league average');
});
