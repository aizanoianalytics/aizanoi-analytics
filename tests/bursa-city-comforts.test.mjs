import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ahead, arrived, deed, left, metres, nextTurn, snap } from '../frontend/arcade/bursa-city/js/game/guide.js';
import { BREATH, breathe } from '../frontend/arcade/bursa-city/js/game/tough.js';

// What makes roaming the city comfortable: the way to a pin in words, breath that lasts, a tap that hits the marker.
const street = [{ x: 0, z: 0 }, { x: 0, z: 100 }, { x: 80, z: 100 }];
const from = (x, z, index = 0) => ({ x, z, index });

test('the next turn is named with its side and its distance', () => {
  const far = nextTurn(street, from(0, 0), { heading: 0 });
  assert.equal(far.turn, 'left', 'heading grows to the left in this world');
  assert.ok(Math.abs(far.d - 100) < 6, String(far.d));
  assert.ok(nextTurn(street, from(0, 95)).d < 10);
  const mirrored = street.map(({ x, z }) => ({ x: -x, z }));
  assert.equal(nextTurn(mirrored, from(0, 0)).turn, 'right');
});

test('a line that begins behind the car is a turn round, and the last stretch leads to the place itself', () => {
  assert.equal(nextTurn(street, from(0, 0), { heading: Math.PI }).turn, 'back');
  assert.deepEqual(nextTurn(street, from(20, 100, 1)), { d: 60, turn: 'arrive' });
  assert.equal(nextTurn([{ x: 0, z: 0 }, { x: 0, z: 900 }], from(0, 0)).turn, 'straight');
});

test('a gentle bend is no turn, a corner drawn in several points is one', () => {
  const bend = Array.from({ length: 40 }, (_, i) => ({ x: 200 - 200 * Math.cos(i / 40), z: 200 * Math.sin(i / 40) }));
  assert.notEqual(nextTurn(bend, { ...bend[0], index: 0 }).turn, 'left');
  const round = [{ x: 0, z: 0 }, { x: 0, z: 60 }, { x: 1, z: 64 }, { x: 4, z: 67 }, { x: 8, z: 68 }, { x: 90, z: 68 }];
  const next = nextTurn(round, from(0, 0));
  assert.equal(next.turn, 'left');
  assert.ok(next.d > 50 && next.d < 72, String(next.d));
});

test('distances read like a sign, and the line is measured from where one stands', () => {
  assert.equal(left(street, from(0, 40)), 140);
  assert.deepEqual([metres(3), metres(43), metres(348), metres(1240)], ['5 m', '45 m', '350 m', '1.2 km']);
  assert.equal(ahead(street, from(0, 0), 500).end, true);
  assert.ok(arrived(6, false) && !arrived(12, false) && arrived(12, true));
});

test('a tap on the map lands on the marker under the finger, else on the ground', () => {
  const spots = [{ x: 100, y: 100, name: 'a' }, { x: 110, y: 100, name: 'b' }];
  assert.equal(snap(spots, 107, 101).name, 'b');
  assert.equal(snap(spots, 140, 100), null);
});

test('a sprint lasts long enough to cross a quarter, and breath comes back within seconds', () => {
  let t = 0;
  for (let b = 1; b > 0.02; t += 0.05) b = breathe(b, true, true, 0.05);
  assert.ok(t > 30 && t < 60, `${t} s`);
  assert.ok(1 / BREATH.rest < 6);
  assert.equal(breathe(0.99, false, false, 1), 1);
  assert.equal(breathe(0.01, true, true, 1), 0);
});

const ROOT = 'frontend/arcade/bursa-city/js';
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory()
  ? (/^(vendor|minigames)$/.test(f.name) ? [] : files(`${dir}/${f.name}`)) : f.name.endsWith('.js') ? [`${dir}/${f.name}`] : []));

test('nobody calls the police, the fight, the shops or the railway by a name that is gone', () => {
  // `G.police?.add?.()` failed without a word when the police were rebuilt: the optional call hides it.
  const own = { police: 'game/police.js', combat: 'game/combat.js', shops: 'game/shops.js', transit: 'game/transit.js', input: 'core/input.js', cam: 'core/camera.js' };
  const code = files(ROOT).map((f) => [f, readFileSync(f, 'utf8')]);
  for (const [name, home] of Object.entries(own)) {
    const text = readFileSync(`${ROOT}/${home}`, 'utf8');
    for (const [file, body] of code) for (const [, called] of body.matchAll(new RegExp(`\\bG\\.${name}\\??\\.(\\w+)(?:\\?\\.)?\\(`, 'g'))) {
      assert.match(text, new RegExp(`^  (?:async )?(?:get )?${called}\\(|${called} = `, 'm'), `${file} calls G.${name}.${called}`);
    }
  }
});

test('a stolen order really has the police after it', () => {
  assert.match(readFileSync(`${ROOT}/game/activities/theft.js`, 'utf8'), /G\.police\?\.set\?\.\(Math\.max\(1, G\.police\.level\)\)/);
});

test('settings know the arrows on the road, and a save tells the picture that it was made', () => {
  const state = readFileSync(`${ROOT}/game/state.js`, 'utf8');
  assert.match(state, /roadline: true/);
  assert.match(state, /\['shadows', 'invertY', 'subtitles', 'blood', 'roadline'\]/);
  assert.match(state, /G\.emit\('saved', \{ slot \}\)/);
});

test('what the key does right here is told apart from advice', () => {
  assert.equal(deed('Interact: First Light Bakery (closed)'), 'First Light Bakery (closed)');
  assert.equal(deed('Interact  Talk to Zafer'), 'Talk to Zafer');
  assert.equal(deed('Press Interact to hand back the carrier.'), 'Hand back the carrier');
  for (const advice of ['Press Interact.', 'Hold Interact to skip.', 'Keep between 10 and 36 metres.', '', null]) assert.equal(deed(advice), '');
});

test('the train driver sees whoever stands on the crossing, and nobody beside the track', async () => {
  const { inTheWay } = await import('../frontend/arcade/bursa-city/js/game/transit/flow.js');
  const nose = { x: 0, y: 10, z: 0, heading: Math.PI / 2 }; // it runs towards +x
  assert.ok(Math.abs(inTheWay(nose, { x: 30, y: 10, z: 1 }, 10) - 30) < 1e-6);
  assert.equal(inTheWay(nose, { x: 30, y: 10, z: 4 }, 10), 0);
  assert.equal(inTheWay(nose, { x: -5, y: 10, z: 0 }, 10), 0);
  assert.equal(inTheWay(nose, { x: 100, y: 10, z: 0 }, 10), 0);
  assert.equal(inTheWay(nose, { x: 30, y: 16, z: 0 }, 10), 0);
});
