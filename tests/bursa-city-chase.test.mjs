import test from 'node:test';
import assert from 'node:assert/strict';
import { BESIDE, PARTS_FROM, PUSH, RAM_REST, TURN_FROM, share, station, turnsRound } from '../frontend/arcade/bursa-city/js/game/tactics.js';
import { drive, kindOf, temper } from '../frontend/arcade/bursa-city/js/veh/arcade.js';

const at = (along, side = 0, facing = 1, role) => ({ along, side, facing, role, d: Math.hypot(along, side) });

test('below three stars nobody plays a part', () => {
  assert.equal(PARTS_FROM, 3);
  for (const level of [0, 1, 2]) assert.deepEqual(share([at(-10), at(-15), at(20)], level), [null, null, null]);
});

test('one on the tail, one beside, one in front, and never two in front', () => {
  assert.deepEqual(share([at(-10), at(-14, 3), at(20)], 4), ['tail', 'flank', 'lead']);
  const crowd = share([at(-10), at(18), at(22), at(26)], 5);
  assert.equal(crowd.filter((p) => p === 'lead').length, 1);
  assert.equal(share([at(40, 0, -1), at(-9)], 3)[0], 'oncoming');
  assert.equal(share([at(30, 25, 0.1), at(-9)], 3)[0], 'side');
  assert.deepEqual(share([at(-120)], 5), [null]);
});

const beside = (level, rest, turns = 0) => {
  const s = { turns };
  let leaned = 0;
  for (let t = 0; t < 12; t += 0.1) {
    const w = station('flank', at(0, 2.9), { speed: 20, length: 4 }, s, { now: t, dt: 0.1, level, rest });
    if (w.lean) leaned += 0.1;
  }
  return leaned;
};
test('the push at the rear wheel comes from four stars on, not while they keep their distance', () => {
  assert.equal(beside(TURN_FROM - 1, false), 0);
  assert.equal(beside(TURN_FROM, true), 0);
  const leaned = beside(TURN_FROM, false);
  assert.ok(leaned > 0.4 && leaned < 2.4, `${leaned}`);
  assert.ok(BESIDE >= 1, 'one sees it coming');
  for (const level of [3, 4, 5]) assert.ok(RAM_REST[level] >= 5);
});

test('one that comes towards him turns round as they meet, not before', () => {
  assert.equal(turnsRound(at(60, 3, -1), 11, { speed: 20 }), false);
  assert.equal(turnsRound(at(25, 3, -1), 11, { speed: 20 }), true);
  assert.equal(turnsRound(at(-20, 0, 1), 15, { speed: 20 }), false);
});

test('the push turns a car, but not round, and who steers against it catches it', () => {
  const t = temper({ class: 'saloon', engine: 'diesel', power: 80e3, mass: 1040, top: 50, L: 2.6, kind: kindOf({ class: 'saloon', engine: 'diesel' }) });
  const go = (orders) => {
    const s = { u: 18, lat: 0, w: 0, steer: 0, shove: PUSH };
    let turned = 0;
    for (const [seconds, steer] of orders) for (let i = 0; i < seconds * 120; i++) {
      drive(s, { throttle: 0.6, brake: 0, steer, hand: false }, t, {}, 1 / 120);
      const d = s.w / 120;
      turned += d;
      [s.u, s.lat] = [s.u * Math.cos(d) + s.lat * Math.sin(d), s.lat * Math.cos(d) - s.u * Math.sin(d)];
    }
    return { turned, s };
  };
  const asleep = go([[2.5, 0]]);
  const awake = go([[0.4, 0], [0.5, 1], [1.6, 0]]);
  assert.ok(asleep.turned > 0.6 && asleep.turned < 1.4, `${asleep.turned}`);
  assert.ok(Math.abs(awake.turned) < 0.4, `${awake.turned}`);
  assert.ok(awake.s.u > 15 && asleep.s.shove === 0);
});
