import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCK, brush, drive, kindOf, steady, steerLimit, temper } from '../frontend/arcade/bursa-city/js/veh/arcade.js';
import {
  arrestSeconds, arrestTick, breath, chaseSpeed, confiscated, dropAfter, fineFor, hidingPace, officerPace, sightRange,
} from '../frontend/arcade/bursa-city/js/game/law.js';

// Data sheets as in js/veh/specs.js, masses as measured in the game.
const SHEETS = {
  hatch: { class: 'hatchback', engine: 'petrol', power: 78e3, mass: 1100, top: 49, L: 2.55 },
  shaheen: { class: 'saloon', engine: 'carb', power: 62e3, mass: 995, top: 41, L: 2.42 },
  lineo: { class: 'saloon', engine: 'diesel', power: 80e3, mass: 1040, top: 50, L: 2.6 },
  bavyer: { class: 'sport', engine: 'petrol', power: 185e3, mass: 1450, top: 66, L: 2.7 },
  van: { class: 'van', engine: 'diesel', power: 88e3, mass: 1950, top: 43, L: 3.3 },
  bus: { class: 'bus', engine: 'heavy', power: 190e3, mass: 11000, top: 24, L: 5.9 },
  scooter: { class: 'scooter', engine: 'scooter4', power: 6.5e3, mass: 112, top: 26, L: 1.3 },
};
const car = (id) => temper({ ...SHEETS[id], kind: kindOf(SHEETS[id]) });
const DT = 1 / 120;

/** Drives a list of [seconds, pedals]; the velocity stays where it was while the car turns under it, as in vehicle.js. */
function ride(id, u, orders, road = {}) {
  const t = car(id);
  const s = { u, lat: 0, w: 0, steer: 0 };
  const out = { s, turned: 0, slid: 0, x: 0, z: 0 };
  for (const [seconds, c] of orders)
    for (let i = 0; i < seconds / DT; i++) {
      drive(s, { throttle: 0, brake: 0, steer: 0, hand: false, ...c }, t, road, DT);
      const d = s.w * DT;
      out.turned += d;
      [s.u, s.lat] = [s.u * Math.cos(d) + s.lat * Math.sin(d), s.lat * Math.cos(d) - s.u * Math.sin(d)];
      out.slid = Math.max(out.slid, Math.abs(s.lat));
      out.x += (s.u * Math.sin(out.turned) + s.lat * Math.cos(out.turned)) * DT;
      out.z += (s.u * Math.cos(out.turned) - s.lat * Math.sin(out.turned)) * DT;
    }
  return out;
}
const deg = (r) => (r * 180) / Math.PI;

test('the wheel is quick in a side street and calm on the avenue', () => {
  const t = car('lineo');
  assert.equal(steerLimit(t, 0), LOCK);
  assert.ok(steerLimit(t, 14) < LOCK / 2 && steerLimit(t, 28) < LOCK / 3);
  assert.ok(Math.abs(ride('lineo', 25, [[2, { throttle: 1 }]]).turned) < 1e-9, 'hands off the wheel it runs straight');
});

test('left is left, and the wheels cross the middle faster than they leave it', () => {
  assert.ok(ride('lineo', 10, [[0.5, { steer: -1 }]]).turned > 0.2);
  const t = car('lineo');
  const s = { u: 18, lat: 0, w: 0, steer: 0 };
  for (let i = 0; i < 60; i++) drive(s, { throttle: 0.5, brake: 0, steer: -1 }, t, {}, DT);
  let time = 0;
  while (s.steer > 0) {
    drive(s, { throttle: 0.5, brake: 0, steer: 1 }, t, {}, DT);
    time += DT;
  }
  assert.ok(time < 0.08, `opposite lock took ${time.toFixed(3)} s`);
});

test('no car slides in ordinary driving, a flick of the wheel leaves it straight', () => {
  for (const id of ['hatch', 'lineo', 'van', 'bus', 'scooter']) {
    const r = ride(id, 14, [[1.5, { steer: -1, throttle: 0.4 }]]);
    assert.ok(r.slid < 1.2, `${id} slid ${r.slid.toFixed(1)} m/s`);
  }
  for (const id of ['hatch', 'shaheen', 'bavyer', 'van']) {
    const r = ride(id, 18, [[0.4, { steer: -1, throttle: 0.5 }], [0.4, { steer: 1, throttle: 0.5 }], [0.6, {}]]);
    assert.ok(Math.abs(deg(r.turned)) < 8 && Math.abs(r.s.lat) < 0.3, `${id} ended ${deg(r.turned).toFixed(0)}° off`);
  }
});

test('a tug at the handbrake takes a street corner and the car drives on out of it', () => {
  const corner = [[0.55, { hand: true, steer: -1 }], [0.6, { throttle: 1, steer: -1 }], [0.6, { throttle: 1 }]];
  for (const id of ['hatch', 'lineo', 'shaheen', 'bavyer']) {
    const r = ride(id, 14, corner);
    assert.ok(deg(r.turned) > 75 && deg(r.turned) < 130, `${id} turned ${deg(r.turned).toFixed(0)}°`);
    assert.ok(r.s.u > 6, `${id} comes out at ${r.s.u.toFixed(1)} m/s`);
    assert.ok(Math.abs(r.s.lat) < (car(id).lean ? 6.5 : 3), `${id} still slides ${r.s.lat.toFixed(1)} m/s`);
    assert.ok(r.z < 21 && r.x < 14, `${id} needed ${r.x.toFixed(0)} x ${r.z.toFixed(0)} m`);
  }
  assert.ok(deg(ride('bus', 14, corner).turned) < 50, 'a bus does not');
});

test('a slide never gives a car more speed than it had', () => {
  const r = ride('lineo', 20, [[0.6, { hand: true, steer: -1 }]]);
  const before = Math.hypot(r.s.u, r.s.lat);
  const t = car('lineo');
  for (let i = 0; i < 30; i++) drive(r.s, { throttle: 0.0001, brake: 0, steer: 0 }, t, {}, DT);
  assert.ok(Math.hypot(r.s.u, r.s.lat) <= before);
});

test('the kinds of car really differ', () => {
  const to50 = (id) => {
    const s = { u: 0, lat: 0, w: 0, steer: 0 };
    let time = 0;
    for (; s.u < 13.9 && time < 60; time += DT) drive(s, { throttle: 1, brake: 0, steer: 0 }, car(id), {}, DT);
    return time;
  };
  const [sport, hatch, old, van, scooter, bus] = ['bavyer', 'hatch', 'shaheen', 'van', 'scooter', 'bus'].map(to50);
  assert.ok(sport < hatch && hatch < old + 0.2 && old < van && van < scooter + 3 && scooter < bus, [sport, hatch, old, van, scooter, bus].map((v) => v.toFixed(1)).join(' '));
  const turn = (id) => ride(id, 10, [[0.8, { steer: -1 }]]).turned;
  assert.ok(turn('hatch') > turn('shaheen') && turn('shaheen') > turn('van') && turn('van') > turn('bus'));
  assert.equal(kindOf({ class: 'saloon', engine: 'carb' }), 'old');
  assert.equal(kindOf({ class: 'minibus', engine: 'diesel' }), 'minibus');
  assert.equal(kindOf({ class: 'tractor' }), 'heavy');
});

test('braking to a stop stands first, only holding on goes backwards, and never fast', () => {
  const t = car('lineo');
  const s = { u: 8, lat: 0, w: 0, steer: 0 };
  const c = { throttle: 0, brake: 1, steer: 0 };
  let stood = 0;
  let time = 0;
  for (; s.u > -0.5 && time < 5; time += DT) {
    drive(s, c, t, {}, DT);
    if (Math.abs(s.u) < 0.05) stood += DT;
  }
  assert.ok(stood > 0.2 && time < 2.5, `stood ${stood.toFixed(2)} s, backwards after ${time.toFixed(2)} s`);
  for (let i = 0; i < 1200; i++) drive(s, c, t, {}, DT);
  assert.ok(s.u < -5 && s.u > -9);
});

test('a wall takes the way into it and leaves the way along it; nose first one works oneself free', () => {
  const s = { vx: 3, vz: 14, w: 0 };
  assert.equal(brush(s, -1, 0, 1, 1.5), 3);
  assert.ok(s.vx < 0 && s.vz > 13 && Math.abs(s.w) < 0.6);
  assert.equal(brush(s, -1, 0, 1, 1.5), 0, 'already on its way off');
  const t = car('lineo');
  const free = { u: 0, lat: 0, w: 0, steer: 0 };
  let turned = 0;
  for (let i = 0; i < 180; i++) {
    free.pinned = 0;
    free.u = 0;
    drive(free, { throttle: 1, brake: 0, steer: -1 }, t, {}, DT);
    turned += free.w * DT;
  }
  assert.ok(deg(turned) > 45, `turned ${deg(turned).toFixed(0)}° in 1.5 s`);
});

test('another car pushes the player, it does not spin them', () => {
  assert.ok(Math.abs(steady(0, 5)) <= 0.45 && Math.abs(steady(0.3, -6)) <= 0.45);
  assert.equal(steady(1, -0.4), 0.6, 'what calms the car is taken whole');
});

test('grass is slower than asphalt and less of a hindrance to a 4x4', () => {
  const speed = (road) => ride('lineo', 0, [[4, { throttle: 1 }]], road).s.u;
  assert.ok(speed({}) > speed({ mu: 1.02, drag: 0.035 }) && speed({ mu: 1.02, drag: 0.035 }) > speed({ mu: 0.82, drag: 0.12 }));
});

test('one star: an arrest needs standing still, and nobody is caught in passing', () => {
  let t = 0;
  for (let i = 0; i < 28; i++) t = arrestTick(t, true, 0, 0.1);
  assert.ok(t < arrestSeconds(false));
  t = arrestTick(t, true, 3, 0.5);
  assert.ok(t < 1.5, 'walking off undoes it quickly');
  assert.ok(arrestSeconds(true) > arrestSeconds(false));
});

test('one and two stars can be shaken off on foot and in any car', () => {
  const sprint = 6.2;
  for (const level of [1, 2]) {
    const [run, rest] = breath(level);
    // A sprint of eleven seconds and an officer who has to stop for breath on the way.
    const gained = 11 * sprint - officerPace(level) * Math.min(11, run);
    assert.ok(gained > 24 && rest > 3);
    assert.ok(gained + rest * 3.2 > sightRange(level) * 0.85, 'after his rest the runner is about out of sight, any corner does the rest');
    assert.ok(chaseSpeed(level) <= 16, 'not faster than 58 km/h');
    assert.ok(sightRange(level) < sightRange(4) && sightRange(level, { low: true }) < sightRange(level) * 0.6);
  }
  assert.ok(dropAfter(1) <= 12 && dropAfter(2) <= 16);
  assert.ok(hidingPace(5) < 0.5 && hidingPace(60) === 1, 'who stays on the spot is still looked for there');
});

test('the fine is a tenth, never a debt, and weapons stay at one and two stars', () => {
  assert.equal(fineFor(1, 5000), 500);
  assert.equal(fineFor(2, 5000), 500);
  assert.equal(fineFor(1, 0), 0);
  assert.equal(fineFor(5, -20), 0);
  assert.ok(!confiscated(1, 'pistol') && !confiscated(2, 'shotgun') && confiscated(3, 'pistol') && !confiscated(5, 'bat'));
});
