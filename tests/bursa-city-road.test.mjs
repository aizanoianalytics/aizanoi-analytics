import test from 'node:test';
import assert from 'node:assert/strict';
import { COST, STEP, cost, steps } from '../frontend/arcade/bursa-city/js/core/steps.js';
import { Cutter, HIDDEN, LASTS, PAST, lens, shots } from '../frontend/arcade/bursa-city/js/core/filmrules.js';
import { COURSES, EVERY, Recorder, courseOf, gap, gapText, keep, pack, unpack, where } from '../frontend/arcade/bursa-city/js/game/ghostrules.js';
import { FULL, brim, glass, sway, teaBonus, teaShare } from '../frontend/arcade/bursa-city/js/game/tearules.js';
import { RADARS, flashes, radarBook, radarNote } from '../frontend/arcade/bursa-city/js/game/radarrules.js';
import { CALL, callTimes, farePay, rateOf, stopPay } from '../frontend/arcade/bursa-city/js/game/funrules.js';
import { Streak } from '../frontend/arcade/bursa-city/js/game/stuntrules.js';
import { SOFT, keySteer } from '../frontend/arcade/bursa-city/js/veh/keysteer.js';
import { BURN, drive, temper, wake } from '../frontend/arcade/bursa-city/js/veh/arcade.js';

test('a long frame is played in two steps, unless the processor is what is slow', () => {
  assert.deepEqual(steps(16.7), [1, 0.0167]);
  assert.equal(steps(0)[1], 0.001);
  const [n, s] = steps(83);
  assert.equal(n, 2);
  assert.ok(Math.abs(s - 0.083) < 1e-9);
  assert.deepEqual(steps(140), [2, 2 * STEP]);
  assert.deepEqual(steps(83, COST + 1), [1, STEP]);
  assert.deepEqual(steps(3000), [1, STEP], 'a tab in the background is no slow machine');
  let c = 5;
  c = cost(c, 60);
  assert.ok(c < COST, 'one hiccup does not halve the time');
  for (let i = 0; i < 12; i++) c = cost(c, 60);
  assert.ok(c > COST);
});

test('a car needs the same time to 50 km/h at 60, 15 and 10 pictures a second', () => {
  const t = temper({ power: 80000, mass: 1250, top: 52, L: 2.6 });
  const need = (ms) => {
    const v = { u: 0, lat: 0, w: 0, steer: 0 };
    let clock = 0;
    while (v.u < 50 / 3.6 && clock < 20) {
      const [n, real] = steps(ms);
      for (let k = 0; k < n; k++) for (let i = 0, m = Math.ceil((real / n) * 120); i < m; i++) drive(v, { throttle: 1, brake: 0, steer: 0, hand: false }, t, {}, real / n / m);
      clock += ms / 1000;
    }
    return clock;
  };
  const best = need(16.7);
  assert.ok(Math.abs(need(66) - best) < 0.12);
  assert.ok(Math.abs(need(100) - best) < 0.16);
});

test('the film camera cuts when it has to, never twice to the same shot, and by hand only to those that show the road', () => {
  let r = 0.3;
  const c = new Cutter(() => (r = (r * 7.31 + 0.17) % 1));
  assert.ok(c.tick(0.02, { speed: 10 }));
  const seen = new Set();
  let before = null;
  for (let i = 0; i < 60; i++) {
    assert.ok(c.next({ speed: 10 }, () => true));
    assert.notEqual(c.kind, before);
    seen.add(before = c.kind);
  }
  assert.equal(seen.size, Object.keys(shots()).length);
  for (let i = 0; i < 30; i++) {
    c.next({ speed: 10, hand: true }, () => true);
    assert.ok(c.kind !== 'kerb' && c.kind !== 'side');
  }
  c.next({ speed: 0 }, () => true);
  assert.notEqual(c.kind, 'kerb');
  c.next({ speed: 10 }, (k) => k === 'low');
  assert.equal(c.kind, 'low');
  c.seen = false;
  assert.ok(!c.tick(HIDDEN * 0.6, { speed: 10 }));
  assert.ok(c.tick(HIDDEN * 0.6, { speed: 10 }));
  c.next({ speed: 10 }, (k) => k === 'kerb');
  assert.ok(!c.tick(LASTS.kerb + 1, { speed: 10 }), 'it stays until he has gone by');
  c.past = PAST + 1;
  assert.ok(c.tick(0.02, { speed: 10 }));
  assert.ok(!c.next({ speed: 10 }, () => false));
  assert.ok(lens(5) > lens(20) && lens(200) === 18 && lens(1) === 55);
});

test('a run is packed small and comes back within a hand’s breadth', () => {
  const rec = new Recorder();
  const at = (t) => ({ x: 400 * Math.sin(t / 9), y: 12 + Math.sin(t), z: -300 * Math.cos(t / 11) });
  for (let t = 0; t < 90; t += 1 / 60) {
    rec.tick(1 / 60, at(t + 1 / 60), Math.sin(t / 5) * 7);
    if (Math.abs((t % 15) - 14.99) < 0.009) rec.gate();
  }
  const saved = JSON.parse(JSON.stringify(pack(rec)));
  assert.ok(JSON.stringify(saved).length < 5200, String(JSON.stringify(saved).length));
  const run = unpack(saved);
  const out = {};
  for (let t = EVERY + 0.02; t < 89; t += 0.37) {
    where(run, t, out);
    const p = at(t);
    assert.ok(Math.hypot(out.x - p.x, out.y - p.y, out.z - p.z) < 0.5, `${t}`);
  }
  where(run, 1, out);
  assert.ok(Math.hypot(out.x - at(1).x, out.z - at(1).z) < 0.5, 'and back to the start');
  assert.equal(where(run, 500, {}).speed, 0);
  for (const bad of [null, {}, { t: 4, g: [], r: '' }, { t: 4, g: [], r: '§' }, { t: 4, g: ['x'], r: saved.r }, { t: 4, g: [], r: '0123' }]) assert.equal(unpack(bad), null);
});

test('only the better run is kept, the oldest course goes first, and another way is another course', () => {
  const all = {};
  assert.ok(keep(all, 'a', { t: 50 }));
  assert.ok(!keep(all, 'a', { t: 51 }));
  assert.ok(keep(all, 'a', { t: 49 }));
  assert.equal(all.a.t, 49);
  for (let i = 0; i < COURSES + 3; i++) keep(all, `c${i}`, { t: 9 });
  assert.equal(Object.keys(all).length, COURSES);
  assert.ok(!all.a);
  assert.equal(courseOf('x', [{ x: 1, z: 2 }]), courseOf('x', [{ x: 1, z: 2 }]));
  assert.notEqual(courseOf('x', [{ x: 1, z: 2 }]), courseOf('x', [{ x: 1, z: 9 }]));
  assert.ok(Math.abs(gap({ gates: [10, 20] }, 1, 19.2) + 0.8) < 1e-9);
  assert.equal(gap({ gates: [10] }, 1, 19.2), null);
  assert.equal(gap(null, 0, 1), null);
  assert.equal(gapText(0.84), '+0.8 s');
  assert.equal(gapText(-1.2), '−1.2 s');
});

test('gas and brake together: smoke on the spot, round the nose with the wheel turned, and a leap off', () => {
  const t = temper({ power: 90000, mass: 1200, top: 52, L: 2.6 });
  const run = (c, s, seconds) => { for (let i = 0; i < seconds * 120; i++) drive(s, { throttle: 1, brake: 1, steer: 0, hand: false, ...c }, t, {}, 1 / 120); return s; };
  const s = run({}, { u: 0, lat: 0, w: 0, steer: 0 }, 1.5);
  assert.ok(s.burn > 0.95 && Math.abs(s.u) < 0.3 && s.slide > 0.6);
  run({ steer: -1 }, s, 1.5);
  assert.ok(s.w > BURN.turn * 0.9, 'left is left');
  assert.ok(Math.abs(s.lat + s.w * t.L * 0.5) < 0.3, 'the nose stays where it is');
  const off = run({ brake: 0 }, { ...s, w: 0, lat: 0, u: 0 }, 1).u;
  assert.equal(s.burn > 0, true);
  const plain = run({ brake: 0 }, { u: 0, lat: 0, w: 0, steer: 0 }, 1).u;
  assert.ok(off > plain * 1.08 && off < plain * 1.35, `${off} ${plain}`);
  assert.ok(!run({}, { u: 18, lat: 0, w: 0, steer: 0 }, 0.3).burn, 'at speed the brake brakes');
  const bus = temper({ power: 180000, mass: 11000, top: 28, L: 6, kind: 'heavy' });
  const b = { u: 0, lat: 0, w: 0, steer: 0 };
  drive(b, { throttle: 1, brake: 1, steer: 0, hand: false }, bus, {}, 1 / 60);
  assert.ok(!b.burn);
});

test('slipstream: close behind and in line, at speed', () => {
  assert.equal(wake(5, 0, 25), 1);
  assert.equal(wake(20, 0, 25), 0);
  assert.equal(wake(5, 2.5, 25), 0);
  assert.equal(wake(5, 0, 11), 0);
  assert.ok(wake(11, 0.4, 20) > 0.4);
});

test('what falls over keeps a run alive and adds a little, but multiplies nothing', () => {
  const s = new Streak();
  s.add('near');
  s.add('smash', 1);
  s.add('burnout', 2);
  s.add('draft', 1);
  assert.equal(s.times, 1);
  assert.equal(s.points, 12 + 3 + 2 + 2);
  s.add('drift', 10);
  assert.equal(s.times, 1.5);
});

test('the tea stays in the glass of a gentle driver, and not in that of a wild one', () => {
  const g = glass();
  for (let i = 0; i < 600; i++) sway(g, { side: 2.5 * Math.sin(i / 40), ahead: 2 * Math.sin(i / 55) }, 1 / 60);
  assert.equal(g.level, 1);
  for (let i = 0; i < 240; i++) sway(g, { side: i % 60 < 30 ? 10 : -10, ahead: -9 }, 1 / 60);
  assert.ok(g.level < 0.75, String(g.level));
  assert.ok(brim(0.3) > brim(1), 'half a glass is harder to spill');
  assert.equal(teaBonus(1, 200), 40);
  assert.equal(teaBonus(FULL - 0.01, 200), 0);
  assert.ok(teaShare(0) === 0.4 && teaShare(1) === 1);
});

test('night and rain pay more, and a stop that was no wait pays the one who called', () => {
  assert.equal(rateOf(14, 0), 1);
  assert.equal(rateOf(23, 0), 1.3);
  assert.equal(rateOf(3, 1), 1.56);
  assert.equal(farePay('taxi', { metres: 1000, rate: 1.3 }).fare, 310);
  const at = callTimes(3, () => 0.5);
  assert.equal(at.length, 2);
  assert.ok(at[0] < at[1] && at[1] < 0.9);
  assert.deepEqual(callTimes(1), []);
  assert.ok(stopPay(100, 3) > stopPay(100, 0) && CALL.within > 8);
});

test('speed cameras: a little is let pass, and the best figure stays', () => {
  assert.ok(!flashes(54, 50) && flashes(56, 50));
  assert.equal(new Set(RADARS.map((r) => r.id)).size, RADARS.length);
  const [{ id }] = RADARS;
  const book = radarBook({ [id]: 88.4, nowhere: 200, other: 'x' });
  assert.deepEqual(book, { [id]: 88 });
  assert.ok(!radarNote(book, id, 70));
  assert.equal(book[id], 88);
  assert.ok(radarNote(book, RADARS[1].id, 91));
  assert.deepEqual(radarBook(undefined), {});
});

test('a steering key goes straight through in town and softly at speed, never in a slide', () => {
  assert.equal(keySteer(0, 1, 11, 0, 0.016), 1);
  let s = 0;
  const at = [];
  for (let i = 0; i < 60; i++) at.push(s = keySteer(s, -1, 28, 0, 1 / 60));
  assert.ok(at[0] === -SOFT.first && at[8] > -0.65 && at[59] === -1);
  assert.equal(keySteer(-1, 1, 28, 0, 0.016), SOFT.first, 'the other way at once');
  assert.equal(keySteer(-1, 0, 28, 0, 0.016), 0);
  assert.equal(keySteer(0, 1, 28, 0.3, 0.016), 1, 'countersteering has the whole wheel');
});
