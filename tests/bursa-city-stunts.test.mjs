import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BAYS, BALANCE, Flight, JUMPS, KEEP, MOST, NEAR, RAMPS, SMOKE, Streak, TORN, cleared, flightOf, gates, jumpBook, keepCar, lipAngle,
  narrow, note, prize, rise, rivalPace, smoking, stakeFor, tear, trickName, turnBack, verdict, wheelie, yard,
} from '../frontend/arcade/bursa-city/js/game/stuntrules.js';
import { inCity } from '../frontend/arcade/bursa-city/js/world/bounds.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('ten to fourteen jumps, each with a name of its own, and well apart', () => {
  assert.ok(JUMPS.length >= 10 && JUMPS.length <= 14);
  assert.equal(new Set(JUMPS.map((j) => j.id)).size, JUMPS.length);
  assert.equal(new Set(JUMPS.map((j) => j.name)).size, JUMPS.length);
  for (const a of JUMPS) {
    assert.ok(RAMPS[a.kind], a.id);
    // The run-up and the landing lie inside the land one may drive on, or the player is turned back on the way.
    for (const d of [-70, 0, 70]) assert.ok(inCity(a.x + Math.sin(a.h) * d, a.z + Math.cos(a.h) * d, 15), `${a.id} at ${d}`);
    for (const b of JUMPS) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) > 100, `${a.id} ${b.id}`);
  }
});

test('a ramp starts level with the ground, never steps, and throws a car at town speed over a road', () => {
  for (const kind of Object.keys(RAMPS)) {
    near(rise(kind, 0), 0);
    near(rise(kind, 1), RAMPS[kind].height);
    for (let t = 0; t < 1; t += 0.05) {
      const step = rise(kind, t + 0.05) - rise(kind, t);
      assert.ok(step >= 0 && step < 0.25, `${kind} at ${t}: ${step}`);
    }
    const slow = flightOf(10, lipAngle(kind), RAMPS[kind].height);
    const town = flightOf(18, lipAngle(kind), RAMPS[kind].height);
    assert.ok(town.far > 16 && town.far < 34, `${kind} ${town.far}`);
    assert.ok(slow.far < town.far && slow.air < town.air);
  }
});

const fly = (turns, seconds, end = {}) => {
  const f = new Flight();
  f.start({ x: 0, y: 1, z: 0, pitch: 0, roll: 0, yaw: 0, speed: 20 });
  const n = Math.round(seconds * 60);
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    // As the game hands them over: angles may come back turned round.
    f.tick(1 / 60, { x: 0, y: 2, z: 20 * seconds * k, pitch: turnBack((turns.pitch ?? 0) * k), roll: turnBack((turns.roll ?? 0) * k), yaw: turnBack((turns.yaw ?? 0) * k) });
  }
  return f.land({ x: 0, z: 20 * seconds, ...end });
};
const T = Math.PI * 2;

test('turns in the air are counted, most of one is enough, half of one is not', () => {
  assert.equal(fly({ pitch: T }, 1.4).flips, 1);
  assert.equal(fly({ pitch: T * 0.75 }, 1.4).flips, 1);
  assert.equal(fly({ pitch: T * 0.5 }, 1.4).flips, 0);
  assert.equal(fly({ roll: -2 * T }, 1.8).rolls, 2);
  assert.equal(fly({ yaw: Math.PI }, 1.2).spin, 180);
  assert.equal(trickName(fly({ pitch: T, roll: T }, 1.5)), 'Barrel roll + backflip');
  assert.equal(trickName(fly({ pitch: -T }, 1.5)), 'Front flip');
  assert.equal(trickName(fly({}, 1)), 'Air');
});

test('the prize grows with air, distance and turns, and there is none on the roof', () => {
  const plain = prize(fly({}, 1));
  assert.ok(plain > 20 && plain < 120, String(plain));
  assert.ok(prize(fly({}, 1.6)) > plain);
  assert.ok(prize(fly({ roll: T }, 1)) >= plain + 100);
  assert.equal(prize(fly({ roll: T * 1.5 }, 1, { upright: false })), 0);
  assert.equal(prize(fly({}, 0.3)), 0);
  assert.ok(prize(fly({ roll: 9 * T }, 6)) <= 900);
  assert.equal(cleared(fly({}, 0.5)), false);
  assert.equal(cleared(fly({}, 1.1)), true);
});

test('the book of jumps keeps the best of each and lets nothing odd from an old save in', () => {
  for (const odd of [undefined, null, 5, 'x', [], { nowhere: [1, 1, 1] }, { [JUMPS[0].id]: [1, null, 2] }, { [JUMPS[0].id]: true }]) assert.deepEqual(jumpBook(odd), {});
  const book = jumpBook({ [JUMPS[1].id]: [20, 1.2, 0] });
  assert.equal(note(book, JUMPS[1].id, { far: 15, air: 1.4, flips: 1, rolls: 0 }), false);
  assert.deepEqual(book[JUMPS[1].id], [20, 1.4, 1]);
  assert.equal(note(book, JUMPS[2].id, { far: 15, air: 1.4, flips: 0, rolls: 0 }), true);
  assert.deepEqual(jumpBook(JSON.parse(JSON.stringify(book))), book);
});

test('a run at the wheel pays once when it ends, more for different things, and nothing after a crash', () => {
  const run = (fn) => {
    const s = new Streak();
    fn(s);
    let cash = 0;
    let times = 0;
    for (let t = 0; t < KEEP + 1; t += 1 / 30) {
      const c = s.tick(1 / 30);
      if (c) times++;
      cash += c;
    }
    assert.ok(times <= 1);
    assert.equal(s.live, false);
    return cash;
  };
  const one = run((s) => s.add('near'));
  assert.ok(one > 0 && one < 30);
  const drift = run((s) => s.add('drift', 40));
  assert.ok(run((s) => (s.add('near'), s.add('drift', 40))) > one + drift);
  assert.equal(run((s) => (s.add('near'), s.crash(9))), 0);
  assert.ok(run((s) => (s.add('drift', 60), s.crash(3))) < run((s) => s.add('drift', 60)));
  assert.equal(run((s) => s.add('drift', 1e6)), MOST);
});

test('a close pass counts once, at speed, without touching, and not beside a car one creeps past', () => {
  const pass = ({ gap = 0.5, speed = 18, closing = 9, touch = false, back = false } = {}) => {
    const m = {};
    let n = 0;
    for (let ahead = 12; ahead > -12; ahead -= 0.25) {
      const at = back ? -ahead : ahead;
      if (narrow(m, { ahead: at, gap, reach: 4.4, speed, closing, touched: touch && Math.abs(ahead) < 0.3 })) n++;
    }
    return n;
  };
  assert.equal(pass(), 1);
  assert.equal(pass({ gap: NEAR.gap + 0.1 }), 0);
  assert.equal(pass({ speed: 8 }), 0);
  assert.equal(pass({ closing: 2 }), 0);
  assert.equal(pass({ touch: true }), 0);
  assert.equal(pass({ back: true }), 0); // being overtaken is no feat
});

test('a wheelie is a matter of balance: held too long it goes over, let go it comes down', () => {
  const run = (hand, seconds = 8) => {
    const s = {};
    for (let t = 0; t < seconds; t += 1 / 60) if (wheelie(s, { pull: hand(s, t), speed: 9 }, 1 / 60)) return { over: t, s };
    return { over: 0, s };
  };
  const held = run(() => 1);
  assert.ok(held.over > 1 && held.over < 4, String(held.over));
  const fair = run((s) => (s.a > BALANCE - 0.05 || (s.a > 0.5 && s.v > 0.3) ? 0 : 1));
  assert.equal(fair.over, 0);
  assert.ok(fair.s.a > 0.35, String(fair.s.a));
  const s = { a: 0.6, v: 0 };
  let n = 0;
  while (s.a > 0 && n++ < 240) wheelie(s, { speed: 9 }, 1 / 60);
  assert.ok(n < 120);
  const stand = {};
  for (let i = 0; i < 60; i++) wheelie(stand, { pull: 1, speed: 0 }, 1 / 60);
  assert.equal(stand.a, 0);
  const nose = {};
  for (let i = 0; i < 90; i++) wheelie(nose, { dive: 1, speed: 9 }, 1 / 60);
  assert.ok(nose.a < -0.3 && nose.a > -0.6);
});

test('a car shows what it has been through, step by step', () => {
  assert.deepEqual([100, 60, 50, 30, 10].map(smoking), [0, 0, 1, 2, 3]);
  assert.ok(SMOKE.every((v, i) => !i || v > SMOKE[i - 1]));
  assert.equal(tear(0, 3, 1, 90), 0);
  assert.equal(tear(3, 7, 0.9, 90), 3 | TORN.front);
  assert.equal(tear(0, 7, -0.9, 90), TORN.rear);
  assert.equal(tear(0, 9, 0.9, 90), TORN.front | TORN.screen);
  assert.equal(tear(0, 1, 0, 20), TORN.screen | TORN.glass);
});

test('a race from the light: gates along the way, a rival within reach, one winner', () => {
  const way = Array.from({ length: 90 }, (_, i) => [i * 10, Math.sin(i / 9) * 20]);
  const list = gates(way);
  assert.ok(list.length >= 4 && list.length <= 6);
  assert.deepEqual([list.at(-1).x, list.at(-1).z], way.at(-1));
  assert.ok(rivalPace(15, -100) > 15 && rivalPace(15, 100) < 15);
  assert.ok(rivalPace(15, 1e4) >= 10 && rivalPace(15, -1e4) <= 20);
  assert.equal(verdict({ count: 1, moved: 2 }), null);
  assert.equal(verdict({ count: 1, moved: 8 }), 'jumped');
  const at = (me, him, crashed) => verdict({ count: 0, me, him, last: 4, crashed });
  assert.equal(at(2, 3), null);
  assert.equal(at(4, 3), 'won');
  assert.equal(at(3, 4), 'lost');
  assert.equal(at(4, 4), 'won');
  assert.equal(at(1, 0, true), 'lost');
  assert.deepEqual([100, 300, 5000, 20000].map(stakeFor), [0, 250, 500, 1000]);
});

test('the bays at home hold three cars and forget what cannot be put together', () => {
  const car = (plate, id = 'civik') => ({ id, plate, x: 1, z: 2, heading: 0 });
  let list = [];
  for (const p of ['a', 'b', 'c', 'd']) list = keepCar(list, car(p));
  assert.equal(list.length, BAYS);
  assert.deepEqual(list.map((c) => c.plate), ['b', 'c', 'd']);
  assert.deepEqual(keepCar(list, { ...car('c'), x: 9 }).map((c) => c.plate), ['b', 'd', 'c']);
  assert.deepEqual(yard(undefined, () => true), []);
  assert.deepEqual(yard({ a: 1 }, () => true), []);
  assert.deepEqual(yard([car('a'), null, 3, car('b', 'nosuch'), { ...car('c'), x: null }], (id) => id !== 'nosuch').map((c) => c.plate), ['a']);
});

test('a quarter of an hour of ordinary bad driving does not finish the car', async () => {
  const { CARS, OWN, OWN_HIT, SCRAPE, taken } = await import('../frontend/arcade/bursa-city/js/game/tough.js');
  const harm = (dv) => taken(Math.max(0, dv - SCRAPE) * 3.1 * OWN_HIT, CARS * OWN);
  // Every half minute a proper crash (8 m/s lost), six scrapes a minute, one bad one (13 m/s) every five minutes.
  const sum = 30 * harm(8) + 90 * harm(3) + 3 * harm(13);
  assert.ok(sum < 86, `loses ${sum.toFixed(0)} of 100`);
  assert.ok(sum > 45, 'and still is no tank');
});
