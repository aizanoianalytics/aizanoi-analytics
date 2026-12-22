// The committed football-centre files must be exactly what the build script
// makes from the raw CSVs, and must match facts that are known independently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COL, dayToIso, standings } from '../frontend/analytics/football/core.js';
import { checkFootballData } from '../scripts/football/build-football.mjs';
import { correctDate, readMatches, seasonOf } from '../scripts/football/matches.mjs';

const read = (name) => JSON.parse(readFileSync(`frontend/analytics/football/data/${name}.json`, 'utf8'));
const index = read('index');
const league = (id) => index.leagues.find((item) => item.id === id);

test('generated files are current, complete and free of strays', () => {
  assert.deepEqual(checkFootballData(), []);
});

test('every raw match is published exactly once', () => {
  const { matches: raw } = readMatches();
  let total = 0;
  for (const { id, seasons, matches } of index.leagues) {
    const rows = seasons.reduce((sum, [season]) => sum + read(`m/${id}/${season}`).rows.length, 0);
    assert.equal(rows, matches, id);
    total += rows;
  }
  assert.equal(total, raw.length);
  assert.equal(index.counts.matches, raw.length);
  assert.ok(total >= 238858);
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
});

test('season boundaries follow the calendar of each league', () => {
  assert.equal(seasonOf('T1', '2020-07-26'), '2019-20');
  assert.equal(seasonOf('T1', '2020-09-11'), '2020-21');
  assert.equal(seasonOf('BRA', '2021-02-25'), '2020');
  assert.equal(seasonOf('SWE', '2019-04-01'), '2019');
  assert.equal(seasonOf('ARG', '2014-09-01'), '2014');
  assert.equal(seasonOf('JAP', '2025-10-01'), '2025');
  assert.equal(seasonOf('JAP', '2027-03-01'), '2026-27');
});

test('a season that is over is not called running, and a season note reaches its page', () => {
  for (const id of ['CHN', 'FIN', 'IRL', 'BRA']) assert.equal(league(id).seasons.find(([season]) => season === '2025')[4], 'full', id);
  for (const { id, seasons } of index.leagues) if (['open', 'cut'].includes(seasons.at(-1)[4]) && seasons.at(-1)[2]) assert.ok(seasons.at(-1)[1] < seasons.at(-1)[2], id);
  assert.match(read('m/T1/2009-10').note, /Ankaraspor were expelled/);
  assert.equal(read('m/T1/2010-11').note, undefined);
});

test('incomplete, missing, shortened and awarded football is declared, not hidden', () => {
  // Filling a gap from the source must turn these statuses, never leave them stale.
  for (const { id, seasons } of index.leagues) for (const [season, n, expected, , status] of seasons.slice(0, -1)) assert.equal(status === 'partial', expected !== null && n < expected * 0.995, `${id} ${season}`);
  const [, played, expected, , status] = league('F1').seasons.find(([season]) => season === '2019-20');
  assert.deepEqual([played, expected, status], [279, null, 'short']);
  assert.equal(read('m/T1/2022-23').awarded.length, 29);
  assert.ok(league('T1').coverage.shots[0] > 0);
  assert.equal(league('BRA').coverage.shots[0], 0);
});

test('ratings are ours: anchored in each country and never compared without cup evidence', () => {
  const now = read('elo/current');
  assert.equal(now.through, index.through);
  const byCountry = Map.groupBy(now.clubs, ([, country]) => country);
  assert.ok(byCountry.get('TUR').some(([slug]) => slug === 'galatasaray'));
  for (const [country, clubs] of byCountry) {
    const top = clubs.filter(([, , division]) => index.leagues.find(({ id }) => id === division).tier === 1);
    const mean = top.reduce((sum, row) => sum + row[4], 0) / top.length;
    assert.ok(Math.abs(mean - now.average) < 25, `${country}: top division averages ${mean.toFixed(0)}`);
  }
  const scale = read('elo/scale');
  assert.equal(scale.from, index.scaleFrom);
  for (const [country, list] of Object.entries(scale.countries)) for (const item of list) if (item?.[3]) assert.ok(item[1] <= 60 && item[2] >= 30, country);
  // No South American, Asian or North American league meets a European one, so none can be placed.
  for (const code of ['ARG', 'BRA', 'CHN', 'JPN', 'MEX', 'USA']) assert.equal(scale.countries[code], undefined);
  for (const [, , country] of read('elo/history').europe.peaks) assert.ok(scale.countries[country]);
});

test('clubs that no longer play here leave the ranking', () => {
  // Decided from the data and not from a list of clubs: a refresh can bring any club back.
  const newest = new Map(index.leagues.map(({ id, seasons }) => [id, seasons.at(-1)[0]]));
  const ranked = new Set(read('elo/current').clubs.map(([slug]) => slug));
  const [here, gone] = [[], []];
  for (const [slug, , , rating, division, season] of read('clubs')) (season === newest.get(division) ? here : gone).push([slug, rating]);
  assert.ok(here.some(([slug]) => slug === 'galatasaray') && gone.length > 100);
  for (const [slug, rating] of gone) assert.ok(rating === null && !ranked.has(slug), `${slug} is ranked without a season`);
  // The winter break of a league that plays from spring to autumn is no reason to drop its clubs.
  const playing = new Set(index.leagues.filter(({ current }) => current).map(({ id }) => id));
  for (const [slug, , , rating, division, season] of read('clubs')) if (playing.has(division) && season === newest.get(division) && read(`c/${slug}`).seasons.at(-1)[11] !== 'playoff') assert.ok(rating !== null, `${slug} is not ranked`);
  for (const slug of ranked) assert.ok(here.some(([name]) => name === slug), slug);
});
