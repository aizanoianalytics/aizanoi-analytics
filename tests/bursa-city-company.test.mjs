import test from 'node:test';
import assert from 'node:assert/strict';
import { nerve } from '../frontend/arcade/bursa-city/js/char/temper.js';
import { DOGS, dogName, paceOf, wants } from '../frontend/arcade/bursa-city/js/game/companionrules.js';
import { counts, has, pack, pieceAt, pieces, share, spot, survey, unpack } from '../frontend/arcade/bursa-city/js/game/streetrules.js';

test('a dog is called after his coat and keeps up with a runner, not with a car', () => {
  assert.ok(DOGS[0].includes(dogName([0.1, 0.1, 0.1], 0.99)) && DOGS[2].includes(dogName([0.9, 0.85, 0.7], 0)));
  assert.ok(paceOf(3, 6.2) > 6.2 && paceOf(40, 30) < 8 && paceOf(2, 1.4) < 2.4);
  assert.equal(wants({ riding: false, stars: 0, busy: false, speed: 1.4 }), true);
  for (const odd of [{ riding: true }, { stars: 1 }, { busy: true }, { speed: 6 }]) assert.equal(wants({ riding: false, stars: 0, busy: false, speed: 1, ...odd }), false);
});

const road = (id, length, cls = 'residential', more = {}) => ({ id, cls, length, pts: [{ x: 0, z: id * 50, s: 0 }, { x: length / 2, z: id * 50, s: length / 2 }, { x: length, z: id * 50, s: length }], ...more });

test('streets are counted by the piece, and only those that are somebody’s', () => {
  const roads = [road(0, 40), road(1, 350), road(2, 200, 'service'), road(3, 200, 'primary', { tunnel: true }), road(4, 140, 'trunk')];
  assert.deepEqual(roads.map(counts), [true, true, false, false, true]);
  const plan = survey(roads);
  assert.equal(plan.n, 1 + pieces(350) + 2);
  assert.equal(pieceAt(plan, roads[2], 50), -1);
  assert.equal(pieceAt(plan, roads[1], 0), 1);
  assert.equal(pieceAt(plan, roads[1], 350), 5);
  assert.deepEqual(spot(roads[1], 100), [100, 50]);
  assert.deepEqual(plan.list.slice(1, 3).map((p) => [p.from, p.to]), [[0, 70], [70, 140]]);
});

test('what one has seen is kept in few letters, and another map begins anew', () => {
  const bits = unpack(undefined, 8000);
  for (const k of [0, 7, 8, 7999]) bits[k >> 3] |= 1 << (k & 7);
  const text = pack(bits, 8000);
  assert.ok(text.length < 1400);
  const back = unpack(text, 8000);
  assert.ok([0, 7, 8, 7999].every((k) => has(back, k)) && !has(back, 1));
  assert.ok(unpack(text, 7999).every((b) => !b) && unpack('8000:%%', 8000).every((b) => !b));
  assert.deepEqual([share(0, 9), share(1, 900), share(899, 900), share(900, 900)], [0, 1, 99, 100]);
});

test('when it bangs most run, some go down, and only those far off reach for the telephone', () => {
  const tally = (metres) => {
    const out = {};
    for (let uid = 0; uid < 900; uid++) {
      const act = nerve(uid, ['m_adult', 'f_young', 'm_old', 'm_hoodie'][uid % 4], { metres });
      out[act] = (out[act] ?? 0) + 1;
    }
    return out;
  };
  assert.ok(tally(10).cower > 100 && tally(10).run > tally(10).cower && !tally(10).film);
  assert.ok(tally(3).cower > 200);
  assert.ok(tally(42).film > 50 && tally(42).run > 500);
  assert.equal(nerve(77, 'm_adult', { metres: 10 }), nerve(77, 'm_adult', { metres: 10 }), 'the same every time');
});
