// The committed football-centre files must be exactly what the build script
// makes from the raw CSVs, and must match facts that are known independently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COL, dayToIso, standings } from '../frontend/analytics/football/core.js';
import { checkFootballData, correctDate, seasonOf } from '../scripts/football/build-football.mjs';

const read = (name) => JSON.parse(readFileSync(`frontend/analytics/football/data/${name}.json`, 'utf8'));
const index = read('index');
const league = (id) => index.leagues.find((item) => item.id === id);

test('generated files are current, complete and free of strays', () => {
  assert.deepEqual(checkFootballData(), []);
});

test('every raw match is published exactly once', () => {
  let total = 0;
  for (const { id, seasons, matches } of index.leagues) {
    const rows = seasons.reduce((sum, [season]) => sum + read(`m/${id}/${season}`).rows.length, 0);
    assert.equal(rows, matches, id);
    total += rows;
  }
  assert.equal(total, 238858);
});

test('computed tables reproduce well-known final standings', () => {
  for (const [id, season, club, points, goals] of [['T1', '2023-24', 'Galatasaray', 102, 92], ['E0', '2017-18', 'Manchester City', 100, 106], ['SP1', '2011-12', 'Real Madrid', 100, 121], ['D1', '2012-13', 'Bayern Munich', 91, 98], ['I1', '2013-14', 'Juventus', 102, 80], ['BRA', '2019', 'Flamengo', 90, 86]]) {
    const data = read(`m/${id}/${season}`);
    const [first] = standings(data.clubs.length, data.rows, { skip: data.playoffs });
    assert.deepEqual([data.clubs[first.club][1], first.pts, first.gf], [club, points, goals], `${id} ${season}`);
  }
});

test('swapped dates are corrected in the extra leagues only', () => {
  assert.equal(correctDate('BRA', '2016-11-12'), '2016-12-11');
  assert.equal(correctDate('BRA', '2016-11-20'), '2016-11-20');
  assert.equal(correctDate('T1', '2016-11-12'), '2016-11-12');
  const brazil = read('m/BRA/2016');
  const void_ = brazil.rows.find((row) => row[COL.fh] == null);
  assert.equal(dayToIso(void_[COL.day]), '2016-12-11');
  assert.equal(league('BRA').to, '2024-10-18');
});

test('season boundaries follow the calendar of each league', () => {
  assert.equal(seasonOf('T1', '2020-07-26'), '2019-20');
  assert.equal(seasonOf('T1', '2020-09-11'), '2020-21');
  assert.equal(seasonOf('BRA', '2021-02-25'), '2020');
  assert.equal(seasonOf('SWE', '2019-04-01'), '2019');
  assert.equal(seasonOf('ARG', '2014-09-01'), '2014');
});

test('incomplete, missing and awarded football is declared, not hidden', () => {
  assert.deepEqual(league('T1').missing, ['2009-10']);
  assert.equal(league('T1').seasons.find(([season]) => season === '2002-03')[4], 'partial');
  assert.equal(league('T1').seasons.at(-1)[4], 'open');
  assert.equal(read('m/T1/2022-23').awarded.length, 29);
  assert.equal(league('T1').coverage.shots[1], '2017-18');
  assert.equal(league('BRA').coverage.shots[0], 0);
});

test('continued ratings leave out clubs that no longer play here', () => {
  const file = read('elo/2026');
  const slugs = new Set(file.clubs.map(([slug]) => slug));
  assert.ok(slugs.has('galatasaray'));
  for (const gone of ['a-aachen', 'aachen', 'ankaragucu', 'spartak-moscow']) assert.equal(slugs.has(gone), false, gone);
  assert.ok(file.clubs.length < 300);
});
