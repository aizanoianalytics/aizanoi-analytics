import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jutAt, jutDepth, jutRuns, laneArrows, medianHalf, medianPlant, signalled, speedSign, stops, stretches, turnOf, waits } from '../frontend/arcade/bursa-city/js/world/streetrules.js';

const read = (name) => readFileSync(new URL(`../frontend/arcade/bursa-city/js/${name}`, import.meta.url), 'utf8');

test('upper floors step out only on houses with storeys above, and under a tiled roof no further than the eaves', () => {
  assert.equal(jutDepth({ style: 'apart', levels: 2, roof: 0 }, 0, 0.5), 0);
  assert.equal(jutDepth({ style: 'school', levels: 5, roof: 0 }, 0, 0.5), 0);
  assert.equal(jutDepth({ style: 'apart', levels: 5, roof: 0 }, 0.9, 0.5), 0);
  assert.equal(jutDepth({ style: 'apart', levels: 5, roof: 1 }, 0.1, 0.99), 0.5);
  for (const size of [0, 0.5, 0.999]) {
    const d = jutDepth({ style: 'coop', levels: 5, roof: 0 }, 0.1, size);
    assert.ok(d >= 0.8 && d <= 1.2, `${d} m keeps a pavement under it`);
  }
});

test('rooms step out, balconies and stairs stay back between them, and every bay is covered once', () => {
  const cols = ['W', 'B', 'L', 'S', 'L', 'b', 'W'];
  const runs = jutRuns(cols, 1);
  assert.deepEqual(runs, [[0, 1, 1], [1, 2, 0], [2, 3, 1], [3, 4, 0], [4, 5, 1], [5, 6, 0], [6, 7, 1]]);
  cols.forEach((c, k) => assert.equal(jutAt(runs, k + 0.5), 'WL'.includes(c) ? 1 : 0));
  assert.equal(jutAt(null, 2), 0);
  assert.equal(jutAt(runs, 7), 0, 'past the end there is no wall');
  assert.equal(jutRuns(['S', 'B'], 1), null);
});

test('a median never reaches into the lanes beside it and is planted only where a trunk fits', () => {
  assert.equal(medianHalf(1), 0);
  assert.equal(medianHalf(20), 0);
  for (let gap = 1.2; gap <= 14; gap += 0.1) assert.ok(medianHalf(gap) * 2 <= gap - 0.59, `gap ${gap}`);
  assert.equal(medianPlant(0.4, 0), null);
  assert.equal(medianPlant(0.8, 0), 'oleander');
  assert.ok(new Set([0, 1, 2, 3, 4, 5, 6, 7].map((k) => medianPlant(2, k))).size === 3);
  assert.deepEqual(stretches([1, 1, 0, 1, 1, 1, 0].map(Boolean), 3), [[3, 5]]);
  assert.deepEqual(stretches([], 1), []);
});

test('arrows on the asphalt point where the lane may go', () => {
  // Driving north (0, -1): east is right.
  assert.equal(turnOf(0, -1, 0, -1), 0);
  assert.equal(turnOf(0, -1, 1, 0), 1);
  assert.equal(turnOf(0, -1, -1, 0), -1);
  assert.equal(turnOf(0, -1, 0, 1), null);
  assert.deepEqual(laneArrows(3, [-1, 0, 1]), [-1, 0, 1]);
  assert.deepEqual(laneArrows(2, [0, 1]), [0, 1]);
  assert.deepEqual(laneArrows(2, [-1, 0, 1]), [-1, 0]);
  assert.deepEqual(laneArrows(1, [1]), [1]);
  assert.deepEqual(laneArrows(3, [0, null]), [], 'nothing to choose, nothing painted');
  assert.deepEqual(laneArrows(3, []), []);
});

test('the smaller street waits: a stop sign two classes down, give way one class down', () => {
  assert.equal(waits('residential', 'secondary'), 'dur');
  assert.equal(waits('tertiary', 'secondary'), 'yolver');
  assert.equal(waits('primary', 'residential'), null);
  assert.equal(waits('residential', 'residential'), null);
  assert.equal(waits('service', 'primary'), null);
  assert.ok(signalled(['primary', 'primary', 'secondary']));
  assert.ok(!signalled(['primary', 'residential', 'residential']));
  assert.ok(!stops('primary', ['residential']), 'an avenue does not stop for a side street');
  assert.ok(stops('residential', ['tertiary']));
  assert.equal(speedSign('primary'), 'h50');
  assert.equal(speedSign('residential'), 'h30');
  assert.equal(speedSign('trunk'), null);
});

test('the parts of the city throw dice of their own, so one more balcony moves no bus stop', () => {
  const dressing = read('world/dressing.js');
  assert.match(dressing, /const r = \(skip\) => seeded\(2013, skip\)/);
  for (const part of ['balconies', 'roofs', 'shopFronts', 'street', 'stops']) assert.match(dressing, new RegExp(`${part}\\(world, r\\(\\d+\\)\\)`), part);
  // The starting points are where the common row of dice lay before: bus stops, shops and boards kept their places.
  assert.match(dressing, /stops\(world, r\(835738\)\)/);
  assert.equal((read('world/clutter.js').match(/^ {2}turn\(\d+\);$/gm) ?? []).length, 12);
  assert.equal((read('world/scenery.js').match(/^ {2}next\(\d+\);$/gm) ?? []).length, 11);
});

test('a town avenue has no motorway barriers', () => {
  const rule = read('world/clutter.js').match(/const highway = (\/.*\/)\.test/)[1];
  const highway = new RegExp(rule.slice(1, -1));
  assert.ok(highway.test('İzmir Yolu'));
  assert.ok(!highway.test('Ata Bulvarı'));
});
