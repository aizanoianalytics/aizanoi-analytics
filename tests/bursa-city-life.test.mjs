import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLADES, CLAD, COUNTER, LANDING, LANE, OFFICES, RUN, besideDoor, bladeShare, cameUpon, cladding, flights, stairAt, storeys, turnsNuts, waresOf,
} from '../frontend/arcade/bursa-city/js/world/liferules.js';
import { NOOKS, foundNooks, nookKey } from '../frontend/arcade/bursa-city/js/data/nooks.js';
import { LEVELS } from '../frontend/arcade/bursa-city/js/data/levels.js';
import { SHOPS } from '../frontend/arcade/bursa-city/js/data/shops.js';

const file = (name) => readFileSync(new URL(`../frontend/arcade/bursa-city/${name}`, import.meta.url), 'utf8');

test('wares beside a shop leave the door and the counter free, or are not put out at all', () => {
  let placed = 0;
  for (let w = 1.5; w < 10; w += 0.3)
    for (const door of [-w / 3, 0, w / 3])
      for (const turn of [true, false]) {
        const wide = 0.8, s = besideDoor(w, door, wide, 0.3, turn);
        if (s === null) continue;
        placed++;
        assert.ok(Math.abs(s) + wide / 2 <= w / 2, 'inside its own front');
        assert.ok(Math.abs(s - door) >= 0.6 + wide / 2, 'not before the door');
        assert.ok(Math.hypot(s, 0.9) - (wide / 2 - 0.05) >= COUNTER - 0.08, 'customers have room');
      }
  assert.ok(placed > 50);
  assert.equal(besideDoor(2, 0, 0.8, 0.3), null);
});

test('every trade that puts something out or hangs a sign is one the city has', () => {
  for (const type of Object.keys(BLADES)) assert.ok(SHOPS[type], type);
  const kit = file('js/world/lifekit.js');
  for (const type of Object.keys(SHOPS)) for (const [thing, wide] of waresOf(type)) {
    assert.match(kit, new RegExp(`\\n  ${thing}\\(m`), `${thing} is drawn`);
    assert.ok(wide > 0.3 && wide < 2);
  }
  assert.ok(OFFICES.length === 16 && OFFICES.every(([big]) => big.length < 18));
});

test('only offices nobody buys from turn into roasteries, and the avenues hang out most signs', () => {
  assert.ok(turnsNuts('lawyer', 0.1) && !turnsNuts('lawyer', 0.9));
  for (const type of ['bank', 'barber', 'grocer', 'tea', 'bakery', 'clothes', 'phone']) assert.equal(turnsNuts(type, 0), false);
  assert.ok(bladeShare('primary') > bladeShare('tertiary') && bladeShare('tertiary') > bladeShare('residential'));
});

test('cladding never uses the numbers of sheds and brick shells', () => {
  for (const style of ['coop', 'apart', 'newapart', 'house', 'industrial', 'construction'])
    for (let u = 0; u < 1; u += 0.05) {
      const k = cladding(style, 5, u);
      assert.ok(CLAD[k] < 0.4);
      if (!['coop', 'apart', 'newapart'].includes(style)) assert.equal(k, 0);
    }
  assert.equal(cladding('newapart', 2, 0), 0);
});

test('mapped storeys only ever raise plain houses', () => {
  assert.equal(storeys(5, 13, 0), 13);
  assert.equal(storeys(5, 13, 4), 5, 'a shop keeps its house');
  assert.equal(storeys(5, 2, 0), 5);
  assert.equal(storeys(5, undefined, 0), 5);
  assert.equal(storeys(2, 9, 0), 2);
  const { list, fields } = JSON.parse(file('data/world/buildings.json'));
  const [lv, sh] = [fields.indexOf('levels'), fields.indexOf('shops')];
  assert.ok(Object.keys(LEVELS).length > 40);
  for (const [id, n] of Object.entries(LEVELS)) assert.equal(storeys(list[id][lv], n, list[id][sh]), n, `building ${id}`);
});

test('stairs climb without a gap and keep a head of room between their flights', () => {
  for (const H of [3, 7.6, 12.4, 21.9]) {
    const list = flights(H);
    assert.equal(list[0][0], 0);
    assert.ok(Math.abs(list.at(-1)[1] - H) < 1e-9);
    let y = 0;
    for (const [i, [, , lane, dir]] of list.entries()) {
      const o = lane * LANE + LANE / 2;
      for (let k = 0; k <= 60; k++) {
        const t = dir > 0 ? (k / 60) * (RUN + LANDING / 2) : RUN - (k / 60) * (RUN + LANDING / 2);
        const h = stairAt(list, t, o, y);
        assert.ok(h !== null && h >= y - 1e-6 && h - y < 0.4, `flight ${i} at ${t}`);
        y = h;
      }
      if (i + 2 < list.length) assert.ok(list[i + 2][0] - list[i][0] > 2.1, 'headroom');
    }
    assert.ok(Math.abs(y - H) < 1e-6);
  }
  assert.equal(stairAt(flights(6), 20, 0.5), null);
});

test('a corner is found by being there, on the same level, and stays found in the save', () => {
  const n = { x: 10, y: 20, z: 5, r: 3 };
  assert.ok(cameUpon({ x: 11, y: 20.5, z: 6 }, n));
  assert.ok(!cameUpon({ x: 11, y: 2, z: 6 }, n), 'not from the street below');
  assert.ok(!cameUpon({ x: 14, y: 20, z: 5 }, n));
  assert.ok(NOOKS.length >= 8 && new Set(NOOKS.map((q) => q.id)).size === NOOKS.length);
  const save = { [nookKey('loft')]: true, sign_01: true };
  assert.deepEqual(foundNooks(NOOKS, save).map((q) => q.id), ['loft']);
  assert.deepEqual(foundNooks(NOOKS, undefined), []);
  assert.deepEqual(foundNooks(undefined, save), []);
});
