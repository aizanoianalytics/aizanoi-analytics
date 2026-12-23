// The committed lab files must be exactly what the build makes from the season
// files, and known seasons must come out right.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { table } from '../frontend/analytics/football/lab/simulate.js';
import { RULES } from '../scripts/football/lab/rules.mjs';

const read = (name) => JSON.parse(readFileSync(`frontend/analytics/football/${name}.json`, 'utf8'));

test('lab data is up to date with the season files', { timeout: 300000 }, () => {
  assert.match(execFileSync('node', ['scripts/football/lab/build-lab.mjs', '--check'], { encoding: 'utf8' }), /up to date/);
});

test('the Süper Lig tie-break rule crowns the right champions', () => {
  const champions = { '2000-01': 'fenerbahce', '2005-06': 'galatasaray', '2010-11': 'fenerbahce', '2018-19': 'galatasaray', '2020-21': 'besiktas', '2021-22': 'trabzonspor', '2023-24': 'galatasaray', '2025-26': 'galatasaray' };
  for (const [season, slug] of Object.entries(champions)) {
    const file = read(`data/m/T1/${season}`);
    assert.equal(file.clubs[table(file, Infinity, RULES.T1.tie).order[0]][0], slug, season);
  }
});

test('places cover sensible ground in every league', () => {
  for (const [id, rule] of Object.entries(RULES)) {
    const { seasons } = read(`lab/data/start/${id}`);
    assert.ok(Object.keys(seasons).length, id);
    for (const [season, { start, zones }] of Object.entries(seasons)) {
      const size = read(`data/m/${id}/${season}`).clubs.length;
      assert.equal(start.clubs.length, size);
      for (const [, label, from, to] of zones) assert.ok(from >= 1 && from <= to && to <= size, `${id} ${season} ${label}`);
      assert.equal(zones.at(-1)[3], size, `${id} ${season}: the last zone ends at the bottom`);
    }
    assert.equal(rule.now.at(-1)[3] - rule.now.at(-1)[2] + 1, rule.down, `${id}: direct relegation places`);
  }
});

test('the published scores tell the truth about the model', () => {
  const { periods, simulator } = read('lab/data/model');
  const { odds, goals, elo, average } = periods.find((period) => period.name === 'test').scores;
  assert.ok(goals[1] < elo[1] && elo[1] < average[1], 'both our models beat the league average');
  assert.ok(odds[1] < goals[1], 'if this ever fails, the model page must stop saying that the odds are better');
  for (const stage of simulator) assert.ok(stage.spread > 0.9 && stage.spread < 1.1, 'final points land as widely as the simulator says');
});
