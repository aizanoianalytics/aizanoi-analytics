import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FRESH_BASE, MODEL, expected, forecast, learn, outcomes, replay, scoreGrid } from '../frontend/analytics/football/lab/model.js';
import { between, rank, remaining, seeded, simulation, table } from '../frontend/analytics/football/lab/simulate.js';
import { Tally, happened, logLoss, pick, rps } from '../frontend/analytics/football/lab/score.js';
import { exchange, fromRatings } from '../frontend/analytics/football/lab/elo.js';
import { normal } from '../frontend/analytics/football/views/time-machine.js';
import { seasonStrength } from '../scripts/football/lab/strength.mjs';

const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);
const row = (day, home, away, i, j) => [day, null, home, away, i, j];
const club = (attack = 0, defence = 0) => ({ attack, defence, played: 0 });
const season = (size, rows) => ({ clubs: Array.from({ length: size }, (_, n) => [`club-${n}`, `Club ${n}`]), rows, awarded: [], playoffs: [] });
const fresh = (size) => ({ base: [FRESH_BASE.home, FRESH_BASE.away, FRESH_BASE.shot], clubs: Array.from({ length: size }, () => [0, 0]) });

test('scorelines add up to one and the draw correction only moves low scores', () => {
  const grid = scoreGrid(1.6, 1.1);
  near(grid.flat().reduce((sum, value) => sum + value, 0), 1);
  const { home, draw, away } = outcomes(1.6, 1.1);
  near(home + draw + away, 1);
  assert.ok(home > away && draw > outcomes(1.6, 1.1, 0).draw);
  near(grid[3][2] / grid[2][3], scoreGrid(1.6, 1.1, 0)[3][2] / scoreGrid(1.6, 1.1, 0)[2][3]);
});

test('equal clubs differ only by home advantage, and not at all on neutral ground', () => {
  const [home, away] = expected(FRESH_BASE, club(), club());
  assert.ok(home > away);
  const [left, right] = expected(FRESH_BASE, club(), club(), true);
  near(left, right);
});

test('a heavy win raises the winner and lowers the loser', () => {
  const [base, home, away] = [{ ...FRESH_BASE }, club(), club()];
  learn(base, home, away, row(1, 0, 1, 5, 0));
  assert.ok(home.attack > 0 && home.defence > 0 && away.attack < 0 && away.defence < 0);
});

test('a forecast never sees the match itself or later ones', () => {
  const rows = [row(1, 0, 1, 3, 0), row(8, 1, 2, 0, 2), row(15, 2, 0, 1, 1)];
  const seen = [];
  replay(season(3, rows), fresh(3), { each: ({ position, home, away }) => seen.push([position, home.attack, away.attack]) });
  const other = [];
  replay(season(3, [rows[0], row(8, 1, 2, 9, 0), rows[2]]), fresh(3), { each: ({ position, home, away }) => other.push([position, home.attack, away.attack]) });
  assert.deepEqual(seen.slice(0, 2), other.slice(0, 2), 'changing a result leaves its own forecast and earlier ones alone');
  assert.notDeepEqual(seen[2], other[2]);
  assert.deepEqual(replay(season(3, rows), fresh(3), { until: 1 }), replay(season(3, rows.slice(0, 1)), fresh(3)));
});

test('awarded results teach the model nothing', () => {
  const file = season(2, [row(1, 0, 1, 3, 0)]);
  file.awarded = [0];
  assert.equal(forecast(replay(file, fresh(2)), 0, 1).goals[0], forecast(replay(season(2, []), fresh(2)), 0, 1).goals[0]);
});

test('the remaining fixtures are the ones a home-and-away league still owes', () => {
  const file = season(4, [row(1, 0, 1, 1, 0), row(9, 1, 0, 2, 2)]);
  assert.equal(remaining(file, 0).length, 12);
  assert.equal(remaining(file, 1).length, 11);
  assert.ok(!remaining(file, 9).some(([home, away]) => home + away === 1));
});

test('level clubs are split by the rule of their league', () => {
  const line = { points: [10, 10, 4], scored: [9, 20, 3], conceded: [3, 5, 9], wins: [3, 2, 1] };
  const met = new Map([['0/1', [1, 0]], ['1/0', [0, 0]]]);
  const score = (home, away) => met.get(`${home}/${away}`);
  assert.deepEqual(rank(line, 'goals', score, () => 0), [1, 0, 2]);
  assert.deepEqual(rank(line, 'direct', score, () => 0), [0, 1, 2]);
  assert.deepEqual(rank(line, 'wins', score, () => 0), [0, 1, 2]);
});

test('the simulator is seeded, counts every place once and keeps settled facts', () => {
  const rows = [];
  let day = 0;
  for (let home = 0; home < 4; home += 1) for (let away = 0; away < 4; away += 1) if (home !== away) { day += 1; rows.push(row(day, home, away, home === 0 ? 4 : 1, away === 0 ? 4 : 1)); }
  const file = season(4, rows);
  const play = (seed, until) => simulation({ season: file, state: replay(file, fresh(4), { until }), until, rule: 'goals', seed }).run(400);
  assert.deepEqual(play(5, 6), play(5, 6));
  assert.notDeepEqual(play(5, 6).mean, play(6, 6).mean);
  const result = play(5, 6);
  for (const chances of result.positions) near(between(chances, 1, 4), 1);
  for (let place = 0; place < 4; place += 1) near(result.positions.reduce((sum, chances) => sum + chances[place], 0), 1);
  const nearly = play(1, day - 1);
  assert.equal(nearly.left, 1);
  assert.equal(nearly.positions[0][0], 1, 'a club that is out of reach always wins');
  assert.equal(table(file, day, 'goals', { 'club-0': 30 }).order.at(-1), 0, 'a deduction counts');
});

test('the random numbers are uniform enough to simulate with', () => {
  const random = seeded(1);
  let sum = 0;
  for (let n = 0; n < 100000; n += 1) sum += random();
  near(sum / 100000, 0.5, 0.005);
});

test('scoring rewards honest chances', () => {
  assert.equal(rps({ home: 1, draw: 0, away: 0 }, 'home'), 0);
  assert.equal(rps({ home: 1, draw: 0, away: 0 }, 'away'), 1);
  assert.equal(rps({ home: 1, draw: 0, away: 0 }, 'draw'), 0.5);
  near(logLoss({ home: 1 / 3, draw: 1 / 3, away: 1 / 3 }, 'draw'), Math.log(3));
  assert.equal(happened(1, 1), 'draw');
  assert.equal(pick({ home: 0.4, draw: 0.4, away: 0.2 }), null);
  const tally = new Tally();
  tally.add({ home: 0.5, draw: 0.3, away: 0.2 }, 'home');
  assert.deepEqual(tally.mean, { n: 1, rps: rps({ home: 0.5, draw: 0.3, away: 0.2 }, 'home'), log: Math.log(2), hits: 1 });
});

test('Elo forecasts follow the gap and points exchanged follow the surprise', () => {
  const even = fromRatings(FRESH_BASE, 1500, 1500).chance;
  const strong = fromRatings(FRESH_BASE, 1800, 1500).chance;
  assert.ok(strong.home > even.home);
  assert.ok(exchange(strong, 1, 0) < exchange(even, 1, 0) && exchange(strong, 0, 1) < exchange(even, 0, 1));
  assert.ok(exchange(even, 4, 0) > exchange(even, 1, 0));
});

test('season strength is centred, and symmetric seasons give equal clubs', () => {
  const rows = [];
  for (let home = 0; home < 6; home += 1) for (let away = 0; away < 6; away += 1) if (home !== away) rows.push(row(1, home, away, home === 0 ? 4 : 1, away === 0 ? 2 : 1));
  const { clubs } = seasonStrength(6, rows);
  near(clubs.reduce((sum, item) => sum + item.attack, 0), 0, 1e-9);
  assert.ok(clubs[0].net > 0.5 && clubs[0].error > 0);
  for (const other of clubs.slice(2)) near(other.net, clubs[1].net, 1e-6);
});

test('normal distribution function', () => { near(normal(0), 0.5, 1e-6); near(normal(1.959964), 0.975, 1e-5); near(normal(-1), 0.158655, 1e-5); });

test('model settings stay frozen under their version', () => {
  assert.equal(MODEL.version, '1.0.0');
  assert.deepEqual([MODEL.step, MODEL.early, MODEL.settle, MODEL.base, MODEL.shots, MODEL.rho, MODEL.keep, ...MODEL.newcomer], [0.021, 0.6, 8, 0.001, 0.375, -0.075, 0.6, -0.12, -0.12], 'a new setting needs a new version and new test seasons');
});

test('lab pages build nodes, call no other site and keep the credit', () => {
  const files = [...readdirSync('frontend/analytics/football/lab').filter((name) => name.endsWith('.js')).map((name) => `lab/${name}`), ...['simulator', 'time-machine', 'arena', 'model'].map((name) => `views/${name}.js`)];
  for (const name of files) {
    const source = readFileSync(`frontend/analytics/football/${name}`, 'utf8');
    assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|document\.write|setAttribute\('style'|Math\.random/, name);
    assert.doesNotMatch(source, /fetch\(\s*['"`]https?:/, name);
    if (name.startsWith('views/')) assert.match(source, /credit\(\)/, `${name} credits the data`);
  }
  assert.match(readFileSync('frontend/analytics/football/lab/parts.js', 'utf8'), /Football-Data\.co\.uk[\s\S]*not for commercial use[\s\S]*not betting advice/);
});

test('lab styles stay inside the football centre', () => {
  const css = readFileSync('frontend/analytics/football/lab.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector] of css.matchAll(/(?:^|[}{])\s*([^{}@]+)\{/g)) assert.match(selector.trim(), /^\.fc /);
});
