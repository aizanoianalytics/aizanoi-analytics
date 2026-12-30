import assert from 'node:assert/strict';
import test from 'node:test';
import { contact, exposureFor, golden, litShare } from '../frontend/arcade/bursa-city/js/gfx/daylight.js';
import { Store, inBox } from '../frontend/arcade/bursa-city/js/gfx/instances.js';
import { NAMES, PLACE, occasion } from '../frontend/arcade/bursa-city/js/audio/occasions.js';

test('late afternoon turns gold, noon, night and closed skies do not', () => {
  assert.equal(golden(0.9, true), 0);
  assert.ok(golden(0.3, true) > 0.7);
  assert.ok(golden(0.3, true) > 2 * golden(0.3, false), 'mornings stay cooler');
  assert.equal(golden(-0.15, true), 0);
  assert.ok(golden(0.3, true, 1) < 0.15);
  for (let h = -0.2, last = golden(-0.2, true); h < 1; h += 0.01) {
    const now = golden(h, true);
    assert.ok(Math.abs(now - last) < 0.14, 'no jumps');
    last = now;
  }
});

test('windows are lit at supper and dark at four', () => {
  assert.ok(litShare(20.5) > 0.55 && litShare(4) < 0.1);
  assert.equal(litShare(24), litShare(0));
  for (let h = 0; h < 24; h += 0.1) assert.ok(litShare(h) >= 0.05 && litShare(h) <= 0.7 && Math.abs(litShare(h + 0.1) - litShare(h)) < 0.03);
});

test('exposure rises into the night, contact shadows are strongest where the sun throws none', () => {
  assert.ok(exposureFor(1, 0, 0) > exposureFor(0, 1, 0) && exposureFor(0, 1, 0) > exposureFor(0, 0, 0));
  assert.ok(contact(1, 0) > contact(0, 0) && contact(1, 1) < 0.8);
});

test('the store keeps what it is given while it grows and after it is trimmed', () => {
  const s = new Store({ x: 30, z: 30, y: 5 });
  for (let i = 0; i < 37; i++) {
    const m = Array.from({ length: 16 }, (_, k) => i * 100 + k);
    m[13] = i;
    assert.equal(s.add(m, i % 2 ? [0.25, 0.5, 1.25] : null), i);
  }
  s.trim();
  assert.equal(s.m.length, 37 * 16);
  assert.equal(s.m[36 * 16 + 12], 3612);
  assert.deepEqual([...s.c.slice(3, 6)], [0.25, 0.5, 1.25]);
  assert.deepEqual([...s.c.slice(6, 9)], [1, 1, 1]);
  assert.equal(s.middle + s.tall, 36);
  assert.equal(s.x, 30);
  const mesh = { instanceMatrix: { array: new Float32Array(40 * 16) }, instanceColor: { array: new Float32Array(40 * 3) } };
  s.copyAll(mesh, 1);
  s.copy(7, mesh, 0);
  assert.equal(mesh.instanceMatrix.array[12], 712);
  assert.equal(mesh.instanceMatrix.array[16 + 7 * 16 + 12], 712);
});

test('a caster up the beam counts however far it stands, one beside the beam does not', () => {
  // Light from the side, 45 degrees high, along x: across it run z and the slanting axis.
  const k = Math.SQRT1_2;
  const box = { ax: 0, ay: 0, az: 1, bx: -k, by: k, bz: 0, u: 0, v: 0, r: 50 };
  assert.ok(inBox(box, 0, 0, 0, 1));
  assert.ok(inBox(box, 300, 300, 0, 1), 'far up the beam');
  assert.ok(!inBox(box, 300, 0, 0, 1));
  assert.ok(!inBox(box, 0, 0, 60, 1) && inBox(box, 0, 0, 60, 12));
});

test('sounds of the neighbourhood keep their hours', () => {
  const heard = (o) => {
    const out = new Set();
    for (let k = 0; k <= 1; k += 0.02) out.add(occasion({ wet: 0, rain: false, night: 0, month: 6, a: 'yard', ...o }, null, [0, k]));
    return out;
  };
  assert.ok(heard({ h: 23, night: 1 }).has('scops_owl'));
  assert.ok(!heard({ h: 23, night: 1, month: 12 }).has('scops_owl'));
  assert.ok(heard({ h: 11 }).has('carpet_beat') && !heard({ h: 22, night: 1 }).has('carpet_beat'));
  assert.ok(heard({ h: 15, wet: 0.8 }).has('gutter_drip') && !heard({ h: 15 }).has('gutter_drip'));
  assert.ok(!heard({ h: 15, wet: 0.8 }).has('ball_bounce'));
  assert.deepEqual([...heard({ h: 11, car: true })], [null]);
  assert.equal(occasion({ h: 11, a: 'yard', month: 6, wet: 0, night: 0 }, null, [0.9, 0]), null, 'silence in between');
  for (const n of NAMES) assert.equal(PLACE[n].length, 2);
});
