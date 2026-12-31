/** Flying, bangers, cheats, shares, tills, shifts and searching police: the rules, without a city. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../frontend/arcade/bursa-city/js/', import.meta.url);
const get = (f) => import(new URL(f, root));
const air = await get('game/airrules.js');
const bang = await get('game/bangrules.js');
const roam = await get('game/roamrules.js');
const { skyCourse, skyMarks } = await get('game/funrules.js');
const law = await get('game/law.js');
const { Typed } = await get('game/cheatwords.js');
const { Roofs } = await get('world/roofs.js');

const machine = () => ({ vx: 0, vy: 0, vz: 0, h: 0, w: 0, pitch: 0, roll: 0, spool: 0, onGround: true, y: 0, u: 0 });
const fly = (s, c, seconds, floor = 0, lift = 1) => {
  for (let t = 0; t < seconds; t += 0.02) {
    air.heliStep(s, { ahead: 0, turn: 0, up: 0, on: true, ...c }, floor, 0.02, lift);
    s.x = (s.x ?? 0) + s.vx * 0.02;
    s.y += s.vy * 0.02;
    s.z = (s.z ?? 0) + s.vz * 0.02;
    if (s.y < floor) Object.assign(s, { y: floor, vy: Math.max(0, s.vy), onGround: true });
  }
  return s;
};

test('the helicopter waits for its rotor, climbs, and hovers when it is left alone', () => {
  const s = fly(machine(), { up: 1 }, 0.8);
  assert.equal(s.y, 0);
  fly(s, { up: 1 }, 5);
  assert.ok(s.y > 25, `${s.y}`);
  fly(s, {}, 3);
  const { y } = s;
  fly(s, {}, 5);
  assert.ok(Math.abs(s.y - y) < 0.5 && Math.hypot(s.vx, s.vz) < 0.2);
});
test('it flies where the nose points, turns left for left, and stops within a street', () => {
  const s = fly(machine(), { up: 1 }, 6);
  fly(s, { ahead: 1 }, 7);
  assert.ok(s.vz > 40 && Math.abs(s.vx) < 1);
  const at = s.z;
  fly(s, {}, 6);
  assert.ok(s.z - at < 130 && s.vz < 1);
  fly(s, { turn: -1 }, 1);
  assert.ok(s.h > 0.8, 'left is positive');
  assert.ok(s.roll < 0, 'the left side goes down');
});
test('it never climbs out of the city, nor lands like a stone', () => {
  const s = fly(machine(), { up: 1 }, 60);
  assert.ok(s.y < air.HELI.high + 8);
  let worst = 0;
  while (s.y > 0.01) {
    fly(s, { up: -1 }, 0.02);
    if (s.y < 0.5) worst = Math.min(worst, s.vy);
  }
  assert.ok(worst > -3.2, `${worst}`);
  assert.equal(air.heliHarm(2), 0);
  assert.ok(air.heliHarm(20) > 90);
});
test('a broken one comes down', () => {
  const s = fly(machine(), { up: 1 }, 8);
  fly(s, { up: 1 }, 20, 0, 0);
  assert.equal(s.y, 0);
});
test('falling has an end, the canopy glides, a braked landing is free and a dive is not', () => {
  const f = { vx: 0, vy: 0, vz: 0 };
  for (let t = 0; t < 20; t += 0.02) air.fallStep(f, { dir: 0, push: 1 }, 0.02);
  assert.ok(f.vy > -36 && f.vy < -30);
  assert.ok(f.vz > 10);
  const glide = (ahead, gas = 0) => {
    const s = { vx: 0, vy: -30, vz: 0, h: 0, w: 0 };
    let y = 100;
    for (let t = 0; t < 10; t += 0.02) (air.canopyStep(s, { turn: 0, ahead, gas }, y, 0.02), y += s.vy * 0.02);
    return s;
  };
  assert.equal(air.setDown(-glide(-1).vy), 0);
  assert.equal(air.setDown(-glide(0).vy), 0);
  assert.ok(glide(0).vz / -glide(0).vy > 3, 'three metres on for one down');
  assert.ok(glide(1).vz > glide(0).vz);
  assert.ok(glide(0, 1).vy > 3, 'the motor climbs');
  assert.ok(air.setDown(12) > 30);
});
test('roofs: flat with a wall round them, pitched ones rise to the middle', () => {
  const house = { pts: [0, 0, 10, 0, 10, 10, 0, 10], n: 4, x0: 0, x1: 10, z0: 0, z1: 10, top: 12, base: 0, style: 'apart', roof: 0 };
  const r = new Roofs([house, { ...house, pts: [20, 0, 30, 0, 30, 10, 20, 10], x0: 20, x1: 30, roof: 1 }]);
  assert.ok(Math.abs(r.height(5, 5) - 12.03) < 1e-6);
  assert.ok(r.height(5, 0.1) > 12.8);
  assert.ok(r.height(25, 5) > r.height(25, 1));
  assert.equal(r.height(15, 5), -Infinity);
});
test('bangers fly farther the longer one holds, and hurt nobody four steps away', () => {
  const reach = (held) => {
    const v = bang.throwOf(0, 0, held);
    for (let t = 0; ; t += 0.01) if (bang.arcOf({ x: 0, y: 1.6, z: 0 }, v, t)[1] < 0) return bang.arcOf({ x: 0, y: 1.6, z: 0 }, v, t)[2];
  };
  assert.ok(reach(0.05) > 3 && reach(0.05) < 9);
  assert.ok(reach(1) > 18 && reach(1) < 34);
  assert.equal(bang.burstOf(5), null);
  assert.ok(bang.burstOf(0.5).harm < 60, 'nobody dies of one');
});
test('cheats are caught out of the keys, in order and in time', async () => {
  const t = new Typed(['yavas', 'zengin']);
  const type = (word, gap = 100, at = 0) => [...word].map((c, i) => t.key(c, at + i * gap)).at(-1);
  assert.equal(type('xxyavas'), 'yavas');
  assert.equal(type('ZENGİN'.toLocaleLowerCase('tr'), 100, 5000), 'zengin');
  assert.equal(type('zengin', 2000, 1e5), null);
  const words = [...readFileSync(new URL('game/cheats.js', root), 'utf8').matchAll(/word: '(\w+)'/g)].map((m) => m[1]);
  assert.ok(words.length >= 20);
  assert.equal(new Set(words).size, words.length);
  for (const w of words) {
    assert.ok(/^[a-z]{5,}$/.test(w) && !/[mopf]/.test(w), `${w} would open the map, the phone or a car`);
    for (const v of words) assert.ok(v === w || !v.includes(w), `${w} hides in ${v}`);
  }
});
test('a till fills for two days, and every share pays for itself within five', () => {
  for (const f of roam.FIRMS) {
    assert.equal(roam.till(f, 0), 0);
    assert.equal(roam.till(f, 24), f.day);
    assert.equal(roam.till(f, 999), f.day * roam.FULL);
    assert.ok(f.price / f.day < 5);
  }
  assert.equal(roam.till(roam.FIRMS[0], NaN), 0);
  assert.ok(roam.isFree(['garage'], 'garage', 'Repair'));
  assert.ok(!roam.isFree(['garage'], 'garage', 'Engine tune'));
  assert.ok(!roam.isFree([], 'tea', 'Simit'));
});
test('beads lie far apart and the same on every visit', () => {
  const list = Array.from({ length: 400 }, (_, i) => ({ x: (i * 37) % 200, z: (i * 91) % 170 }));
  const a = roam.spreadOut(list, 20);
  assert.equal(a.length, 20);
  assert.deepEqual(a, roam.spreadOut(list, 20));
  let least = 1e9;
  for (const p of a) for (const q of a) if (p !== q) least = Math.min(least, Math.hypot(p.x - q.x, p.z - q.z));
  assert.ok(least > 20);
  assert.equal(roam.LUCK.at(-1).at, roam.BEADS);
});
test('a bank rings at once, a shop gives one time; robbery weighs more than a scrape', () => {
  for (const r of [0, 0.5, 1]) {
    assert.ok(roam.alarmAt('bank', r) < 0.2);
    assert.ok(roam.alarmAt('grocer', r) >= 0.4 && roam.alarmAt('grocer', r) < 0.9);
  }
  assert.ok(law.CRIMES.robbery[3] > law.CRIMES.assault[3]);
  assert.ok(law.CRIMES.bang[3] < 1, 'one banger alone brings no star');
});
test('police who search see forwards only, and say where one went', () => {
  assert.ok(law.looksAt(0, 0, 30));
  assert.ok(!law.looksAt(0, 0, -30));
  assert.ok(law.looksAt(0, 0, -5), 'right behind the bumper is too near');
  assert.ok(!law.looksAt(0, 30, 0));
  assert.equal(law.compass(0), 'south');
  assert.equal(law.compass(Math.PI), 'north');
  assert.equal(law.compass(Math.PI / 2), 'east');
  assert.equal(law.compass(-Math.PI / 2), 'west');
  assert.equal(law.hue([0.8, 0.8, 0.78]), 'white');
  assert.equal(law.hue([0.27, 0.01, 0.01]), 'red');
  assert.equal(law.hue([0.01, 0.01, 0.01]), 'black');
});
test('shifts pay more the longer they go on, and a throw at speed earns the better tip', () => {
  for (const s of Object.values(roam.SHIFTS)) assert.ok(s.pay(5, 0) > s.pay(1, 0));
  assert.ok(roam.tipOf(12, 15) > roam.tipOf(3, 4));
  assert.ok(roam.rideTime(1000, 0) > 100);
});

test('a round of rings in the air clears the houses, can be climbed and comes home', () => {
  const from = { x: 0, y: 0, z: 0 };
  const top = (x, z) => 8 + 9 * (Math.sin(x / 60) > 0.2 && Math.cos(z / 50) > 0);
  const { rings, metres } = skyCourse(from, 0.4, top, () => true);
  assert.equal(rings.length, 9);
  let last = { ...from, y: 4 };
  for (const r of rings) {
    assert.ok(r.y > top(r.x, r.z) + 4);
    assert.ok(Math.abs(r.y - last.y) <= 20.001, 'no steeper than the motor climbs');
    last = r;
  }
  assert.ok(Math.hypot(last.x, last.z) < 330, 'not across the province');
  assert.ok(metres > 700 && metres < 800);
  assert.equal(skyCourse(from, 0, () => 300, () => true), null);
  assert.equal(skyCourse(from, 0, top, (x) => x > 1e6), null);
  const [bronze, silver, gold] = skyMarks({ marks: [1.65, 1.3, 1.08] }, metres);
  assert.ok(bronze > silver && silver > gold && gold > metres / 14.5, 'gold can be flown');
});

test('callers help a search only at high stars, sooner with each, and not for ever', () => {
  assert.ok(law.TIP.slice(0, 3).every((s) => s === Infinity));
  assert.ok(law.TIP[3] > law.TIP[4] && law.TIP[4] > law.TIP[5]);
  for (const level of [3, 4, 5]) assert.ok(law.TIP[level] < law.dropAfter(level), 'before the star is gone');
  assert.ok(law.TIPS <= 3);
  assert.ok(law.reinforce(4) > law.reinforce(1));
});
