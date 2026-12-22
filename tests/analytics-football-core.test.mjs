import test from 'node:test';
import assert from 'node:assert/strict';
import { COL, dayToIso, favourite, fold, headToHead, implied, isoToDay, isoToSnap, longestRuns, outcome, slugify, snapToIso, standings } from '../frontend/analytics/football/core.js';

const row = (home, away, fh, fa, hh = null, ha = null, day = 0) => { const cells = []; cells[COL.day] = day; cells[COL.time] = null; cells[COL.home] = home; cells[COL.away] = away; cells[COL.fh] = fh; cells[COL.fa] = fa; cells[COL.hh] = hh; cells[COL.ha] = ha; return cells; };

test('standings count points, then goal difference, then goals scored', () => {
  const rows = [row(0, 1, 2, 0), row(1, 2, 1, 1), row(2, 0, 3, 0)];
  assert.deepEqual(standings(3, rows).map(({ club, p, w, d, l, gf, ga, pts }) => [club, p, w, d, l, gf, ga, pts]), [[2, 2, 1, 1, 0, 4, 1, 4], [0, 2, 1, 0, 1, 2, 3, 3], [1, 2, 0, 1, 1, 1, 3, 1]]);
});

test('standings skip play-offs and matches without a result, and split by venue and half', () => {
  const rows = [row(0, 1, 2, 1, 0, 1), row(1, 0, null, null), row(1, 0, 5, 0)];
  assert.deepEqual(standings(2, rows, { skip: [2] }).map(({ club, pts, p }) => [club, pts, p]), [[0, 3, 1], [1, 0, 1]]);
  assert.deepEqual(standings(2, rows, { venue: 'home', skip: [2] }).map(({ club }) => club), [0]);
  assert.deepEqual(standings(2, rows, { half: true, skip: [2] }).map(({ club, pts }) => [club, pts]), [[1, 3], [0, 0]]);
});

test('snapshot numbers and dates convert both ways', () => {
  for (const [snap, iso] of [[0, '2000-07-01'], [1, '2000-07-15'], [12, '2001-01-01'], [598, '2025-06-01'], [628, '2026-09-01']]) { assert.equal(snapToIso(snap), iso); assert.equal(isoToSnap(iso), snap); }
  assert.equal(isoToSnap('2026-09-03'), 628);
  assert.equal(dayToIso(isoToDay('2026-09-03')), '2026-09-03');
});

test('implied chances remove the margin and never invent missing odds', () => {
  const chance = implied(2, 4, 4);
  assert.deepEqual([chance.home, chance.draw, chance.away, chance.margin], [0.5, 0.25, 0.25, 0]);
  assert.equal(implied(2, null, 4), null);
  assert.equal(favourite(2, 2), null);
  assert.equal(favourite(1.5, 6), 'H');
  assert.equal(outcome(null, 1), null);
});

test('runs end at a missing result and at a season marked as a break', () => {
  const games = [[0, 1, 0, 1, 2, 0], [0, 2, 0, 1, 1, 0], [1, 3, 0, 1, 1, 0], [1, 4, 0, 1, 0, 0]];
  assert.deepEqual(longestRuns(games).wins, { length: 3, from: 1, to: 3 });
  assert.equal(longestRuns(games, new Set([1])).wins.length, 2);
  assert.equal(longestRuns(games).unbeaten.length, 4);
  assert.equal(longestRuns([[0, 1, 0, 1, 1, 0], [0, 2, 0, 1, null, null], [0, 3, 0, 1, 1, 0]]).wins.length, 1);
});

test('head-to-head counts only the chosen opponent and keeps void matches out of totals', () => {
  const total = headToHead([[0, 1, 7, 1, 2, 1], [0, 2, 7, 0, 0, 0], [0, 3, 8, 1, 5, 0], [0, 4, 7, 1, null, null]], 7);
  assert.deepEqual([total.p, total.w, total.d, total.l, total.gf, total.ga, total.games.length], [2, 1, 1, 0, 2, 1, 3]);
});

test('search and slugs fold Turkish and other accents', () => {
  assert.equal(fold('İstanbul Başakşehir'), 'istanbul basaksehir');
  assert.equal(fold('Kasımpaşa'), 'kasimpasa');
  assert.equal(slugify('Borussia Mönchengladbach'), 'borussia-monchengladbach');
  assert.equal(slugify('Zagłębie Lubin'), 'zaglebie-lubin');
});
