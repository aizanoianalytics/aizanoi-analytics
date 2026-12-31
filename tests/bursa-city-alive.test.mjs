import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPER, canStop, idm, mayCross, passRoom, roomBehind, stopWithin, temperOf, wantsLane, waysCross, yields } from '../frontend/arcade/bursa-city/js/veh/flow.js';
import { abreast, avoid, keepUp } from '../frontend/arcade/bursa-city/js/char/steer.js';
import { REASONS, REMEMBERS, calls, company, prayers, reason, regard } from '../frontend/arcade/bursa-city/js/char/purpose.js';
import { ROAD } from '../frontend/arcade/bursa-city/js/data/road-lines.js';

const dice = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('drivers follow one another without touching and without jerking', () => {
  const o = { v: 11, x: 0 };
  let lead = { v: 11, x: 24 };
  let least = Infinity;
  let hard = 0;
  for (let t = 0; t < 60; t += 0.05) {
    // The one ahead brakes to a stop after five seconds and drives on after twenty.
    lead.v = Math.max(0, Math.min(11, lead.v + (t > 5 && t < 20 ? -2.5 : 1.5) * 0.05));
    lead.x += lead.v * 0.05;
    const a = idm(o.v, 12, lead.x - o.x - 4.4, o.v - lead.v);
    hard = Math.min(hard, a);
    o.v = Math.max(0, o.v + a * 0.05);
    o.x += o.v * 0.05;
    least = Math.min(least, lead.x - o.x - 4.4);
  }
  assert.ok(least > 1, `bumper to bumper: ${least}`);
  assert.ok(hard > -5.5, `braked with ${hard}`);
  assert.ok(o.v > 9, 'and off again');
});

test('every temper is found in the street, and the minibus is never timid', () => {
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    seen.add(temperOf(i));
    assert.notEqual(temperOf(i, 'minibus'), 'timid');
    assert.equal(temperOf(i, 'driving'), 'timid');
  }
  assert.deepEqual([...seen].sort(), Object.keys(TEMPER).sort());
  assert.ok(TEMPER.hasty.near < TEMPER.timid.near && TEMPER.hasty.patience < TEMPER.calm.patience);
});

test('a lane is changed for a gain only, and never into somebody', () => {
  const me = { v: 10, v0: 16 };
  const free = { gap: 1e3, v: 16 };
  const nobody = { gap: 1e3, v: 0 };
  assert.ok(wantsLane(me, { gap: 12, v: 5 }, free, nobody));
  assert.ok(!wantsLane(me, free, free, nobody), 'no reason to');
  assert.ok(!wantsLane(me, { gap: 12, v: 5 }, { gap: 3, v: 5 }, nobody), 'no room there');
  assert.ok(!wantsLane(me, { gap: 12, v: 5 }, free, { gap: 4, v: 17 }), 'somebody comes fast from behind');
  const push = { gap: 17, v: 12.5, v0: 13 };
  assert.ok(wantsLane(me, { gap: 16, v: 8 }, free, push, { polite: 0, changes: 0.05 }) || !wantsLane(me, { gap: 16, v: 8 }, free, push, { polite: 1, changes: 0.2 }), 'manners never make one bolder');
});

test('two ways through a junction: straight on against a crossing road, but not beside each other', () => {
  const line = (x0, z0, x1, z1) => Array.from({ length: 11 }, (_, i) => [x0 + ((x1 - x0) * i) / 10, z0 + ((z1 - z0) * i) / 10]);
  assert.ok(waysCross(line(2, -8, 2, 8), line(-8, 2, 8, 2)));
  assert.ok(!waysCross(line(2, -8, 2, 8), line(-2, 8, -2, -8)));
  assert.ok(roomBehind(7, 4.4) && !roomBehind(5, 4.4));
});

test('at a zebra one stops for whoever is on it or steps on it, not for those already past', () => {
  assert.ok(yields(2, 0.9, [{ b: 2.4, vb: 0 }], false));
  assert.ok(yields(2, 0.9, [{ b: -1.5, vb: 1.3 }], false), 'coming');
  assert.ok(!yields(2, 0.9, [{ b: -2.6, vb: -1.3 }], false), 'going');
  assert.ok(yields(2, 0.9, [{ b: 5, vb: 0, waits: true }], true));
  assert.ok(!yields(2, 0.9, [{ b: 5, vb: 0, waits: true }], false), 'not everybody lets people over');
  assert.ok(!canStop(12, 6) && canStop(5, 6));
  assert.ok(stopWithin(0, 2.3) === 0 && stopWithin(10, 2.3) > 5);
});

test('nobody steps before a car that does not stop, and patience only makes a little bolder', () => {
  assert.ok(mayCross([], 5));
  assert.ok(!mayCross([{ time: 2 }], 5));
  assert.ok(mayCross([{ time: 2, stops: true }], 5));
  assert.ok(!mayCross([{ time: 4 }], 5) && mayCross([{ time: 4 }], 5, 9));
  assert.ok(!mayCross([{ time: 2.2 }], 5, 99), 'never at the price of the legs');
  const p = passRoom(11, 4, 9);
  assert.ok(p.free > p.own && p.own > 20 && p.own < 60);
});

/** Lets people walk for some seconds and gives the least distance between any two. */
function walk(people, seconds) {
  const out = { x: 0, z: 0, scale: 1 };
  let least = Infinity;
  let twist = 0;
  for (let t = 0; t < seconds; t += 1 / 30) {
    for (const p of people) {
      const d = Math.hypot(p.to[0] - p.pos.x, p.to[1] - p.pos.z);
      if (d < 0.4) {
        p.speed = 0;
        continue;
      }
      p.me.x = p.pos.x;
      p.me.z = p.pos.z;
      avoid(p.me, (p.to[0] - p.pos.x) / d, (p.to[1] - p.pos.z) / d, p.pace, people.filter((o) => o !== p), t, out);
      const h = Math.atan2(out.x, out.z);
      const turn = Math.atan2(Math.sin(h - p.heading), Math.cos(h - p.heading));
      p.heading += turn * Math.min(1, 6 / 30);
      twist = Math.max(twist, Math.abs(turn * 6));
      p.speed = p.pace * out.scale;
      p.pos.x += (Math.sin(p.heading) * p.speed) / 30;
      p.pos.z += (Math.cos(p.heading) * p.speed) / 30;
    }
    for (const a of people) for (const b of people) if (a !== b) least = Math.min(least, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z));
  }
  return { least, twist, there: people.every((p) => Math.hypot(p.to[0] - p.pos.x, p.to[1] - p.pos.z) < 0.6) };
}
const someone = (x, z, tx, tz, pace = 1.35) => ({ pos: { x, z }, to: [tx, tz], pace, speed: pace, heading: Math.atan2(tx - x, tz - z), me: { side: 0, until: 0 } });

test('people pass each other: head on, from behind, crossing, and through a throng', () => {
  for (const [name, list, room] of [
    ['head on', [someone(0, 0, 0, 14), someone(0.05, 14, 0.05, 0)], 0.5],
    ['from behind', [someone(0, 0, 0, 24, 1.8), someone(0, 2.5, 0, 24.5, 0.9)], 0.45],
    ['crossing', [someone(0, 0, 0, 12), someone(-6, 6, 6, 6)], 0.5],
    ['two against three', [someone(-0.4, 0, -0.4, 16), someone(0.4, 0, 0.4, 16), someone(-0.7, 16, -0.7, 0), someone(0, 16.5, 0, 0.5), someone(0.7, 16, 0.7, 0)], 0.3],
  ]) {
    const r = walk(list, 30);
    assert.ok(r.there, `${name}: all arrive`);
    assert.ok(r.least > room, `${name}: ${r.least.toFixed(2)} m apart`);
    assert.ok(r.twist < 9, `${name}: nobody whirls round`);
  }
});

test('companions keep their place beside each other', () => {
  assert.ok(Math.abs(abreast(0, false)[0] - abreast(1, false)[0]) > 1.2);
  assert.ok(Math.abs(abreast(0, true)[0]) < 0.3 && abreast(1, true)[1] > abreast(0, true)[1]);
  assert.ok(keepUp(1, 0, 1.2).speed > 1.2 && keepUp(-1, 0, 1.2).speed < 1.2);
  assert.ok(keepUp(0, 0.5, 1.2).turn < 0, 'to the right is a smaller heading');
  assert.equal(keepUp(0, 0, 1.2).speed, 1.2);
});

test('the hour decides where people go', () => {
  const count = (day, model = 'm_adult') => {
    const n = {};
    const r = dice(4);
    for (let i = 0; i < 3000; i++) {
      const w = reason(model, day, () => true, r);
      n[w] = (n[w] ?? 0) + 1;
    }
    return n;
  };
  const base = { weekday: 3, weekend: false, month: 9, match: false };
  const morning = count({ ...base, hour: 8 });
  assert.ok(morning.work > (morning.stroll ?? 0));
  assert.ok(count({ ...base, hour: 8, weekday: 0, weekend: true }).school === undefined, 'no school on Sunday');
  assert.ok(count({ ...base, hour: 8, month: 6 }).school === undefined, 'nor in July');
  const evening = count({ ...base, hour: 20.5 });
  assert.ok(evening.stroll > (evening.work ?? 0) * 5);
  const friday = count({ ...base, hour: 12.8, weekday: 5 }, 'm_old');
  assert.ok(friday.mosque > 1200, 'Friday noon');
  assert.ok(!count({ ...base, hour: 12.8, weekday: 5 }, 'f_young').mosque);
  assert.ok(count({ ...base, hour: 18, match: true }, 'm_young').match > 1000);
  assert.equal(reason('m_adult', { ...base, hour: 8 }, () => false, () => 0.5) in REASONS, true);
  assert.equal(calls(3), 0);
  for (const m of [0, 5]) for (let i = 1, p = prayers(m); i < 5; i++) assert.ok(p[i] > p[i - 1]);
});

test('company fits, and what the player did fades', () => {
  const r = dice(9);
  for (let i = 0; i < 300; i++) for (const m of ['m_old', 'f_scarf', 'm_young', 'f_suit']) {
    const c = company(m, 'stroll', r);
    assert.match(c.model, /^[mf]_/);
    if (/old|young/.test(m)) assert.equal(c.kid, false);
  }
  const e = { score: -3, at: 100 };
  assert.equal(regard(e, 100), -3);
  assert.ok(regard(e, 100 + REMEMBERS / 2) > -3 && regard(e, 100 + REMEMBERS / 2) < 0);
  assert.equal(regard(e, 101 + REMEMBERS), 0);
  assert.equal(regard(undefined, 5), 0);
});

test('drivers have enough to say', () => {
  for (const k in ROAD) assert.ok(ROAD[k].length > 3 && new Set(ROAD[k]).size === ROAD[k].length, k);
});

test('talks overheard have an answer and lines that can be read in passing', async () => {
  const { KIDS, PAIRS } = await import('../frontend/arcade/bursa-city/js/data/overheard.js');
  for (const talk of [...PAIRS, ...KIDS]) {
    assert.ok(talk.length >= 2 && talk.length <= 6, talk[0]);
    for (const line of talk) assert.ok(line.length <= 90, line);
  }
});
