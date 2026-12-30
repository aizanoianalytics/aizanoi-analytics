import test from 'node:test';
import assert from 'node:assert/strict';
import { AGAIN, FIRST, MEMORY, REST, RETRY, STALE, Planner, draw, fits } from '../frontend/arcade/bursa-city/js/game/encounters/schedule.js';
import { STREET, address } from '../frontend/arcade/bursa-city/js/data/street-lines.js';

/** Small seeded generator, so that a failure comes back. */
const dice = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const kinds = [
  { id: 'simit', on: 'foot', hours: [6.5, 19] }, { id: 'football', on: 'foot', hours: [10, 20.5] }, { id: 'lift', on: 'car', dry: false },
  { id: 'wedding', on: 'foot', hours: [11, 23.5] }, { id: 'night', hours: [21, 5], dry: false }, { id: 'purse', dry: false }, { id: 'fair', weekend: true, dry: false },
];

test('a kind comes only when hour, weather, day and way of getting about allow it', () => {
  const [simit, , lift, , night, purse, fair] = kinds;
  assert.ok(fits(simit, { hour: 9 }));
  assert.ok(!fits(simit, { hour: 20 }));
  assert.ok(!fits(simit, { hour: 9, wet: 0.6 }), 'nobody sells simit in the rain');
  assert.ok(!fits(simit, { hour: 9, riding: true }));
  assert.ok(fits(lift, { riding: true, wet: 1 }));
  assert.ok(!fits(lift, { riding: true, bike: true }), 'no lift on a bicycle');
  assert.ok(!fits(lift, {}));
  assert.ok(fits(night, { hour: 23 }) && fits(night, { hour: 2 }) && !fits(night, { hour: 12 }), 'past midnight');
  assert.ok(fits(purse, { riding: true }) && fits(purse, {}));
  assert.ok(!fits(fair, {}) && fits(fair, { weekend: true }));
});

test('what happened last does not happen again at once', () => {
  const r = dice(3);
  const n = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 6000; i++) n[draw({ a: 1, b: 1, c: 1 }, ['c', 'b', 'a'], r)]++;
  assert.equal(n.a, 0);
  assert.ok(n.b < n.c, 'the one before it is rarer than the older one');
  assert.equal(draw({ a: 1 }, ['a'], r), 'a', 'unless there is nothing else');
  assert.equal(draw({}, [], r), null);
  assert.equal(draw({ a: 0, b: NaN, c: -1 }, [], r), null);
  assert.equal(draw({ a: 1, b: 1 }, [], () => 0.999999), 'b');
});

test('there is time to breathe between two of them, more for whoever stands about', () => {
  const p = new Planner(kinds, dice(11));
  const until = (o) => {
    let t = 0;
    while (!p.tick(0.1, o)) assert.ok((t += 0.1) < 600);
    return t;
  };
  const first = until({ moving: true });
  assert.ok(first >= FIRST[0] - 0.2 && first <= FIRST[1] + 0.2);
  p.begin('simit');
  for (let i = 0; i < 5000; i++) assert.equal(p.tick(0.1), false, 'never two at once');
  p.end(true);
  const second = until({ moving: true });
  assert.ok(second >= REST[0] - 0.2 && second <= REST[1] + 0.2);
  p.begin('purse');
  p.end(true);
  p.left = 10;
  assert.ok(until({ moving: false }) > 27);
  p.miss();
  assert.ok(until({ moving: true }) <= RETRY + 0.2);
});

test('the clock stands during a mission', () => {
  const p = new Planner(kinds, dice(5));
  for (let i = 0; i < 3000; i++) assert.equal(p.tick(0.1, { busy: true }), false);
  assert.ok(p.left >= FIRST[0]);
});

test('one nobody saw does not cost a full rest', () => {
  const p = new Planner(kinds, () => 0.5);
  p.begin('purse');
  p.end(false);
  const missed = p.left;
  p.begin('purse');
  p.end(true);
  assert.ok(missed < p.left * 0.5);
});

test('an hour of roaming brings variety, and no kind before its time', () => {
  const p = new Planner(kinds, dice(77));
  const log = [];
  const ctx = { hour: 15 };
  for (let t = 0; t < 3600; t += 0.25) {
    if (!p.tick(0.25)) continue;
    const id = p.pick(ctx);
    if (!id) { p.miss(); continue; }
    for (const q of log) if (q.id === id) assert.ok(p.now - q.at >= AGAIN - 1e-6, `${id} came back too early`);
    log.push({ id, at: p.now });
    p.begin(id);
    p.end(true);
  }
  assert.ok(log.length > 15 && log.length < 110, `${log.length} in an hour`);
  assert.ok(new Set(log.map((q) => q.id)).size >= 4);
  assert.ok(!log.some((q) => q.id === 'lift' || q.id === 'fair'));
  assert.equal(p.recent.length, MEMORY);
  assert.equal(STALE[0], 0);
});

test('lure makes a kind likelier', () => {
  const list = [{ id: 'a' }, { id: 'rage', lure: () => 50 }];
  const r = dice(2);
  let n = 0;
  for (let i = 0; i < 200; i++) n += new Planner(list, r).pick({}) === 'rage';
  assert.ok(n > 180);
});

test('every occasion has a few lines, none twice', () => {
  for (const [kind, list] of Object.entries(STREET)) {
    assert.ok(list.length > 0, kind);
    assert.equal(new Set(list).size, list.length, kind);
    for (const line of list) assert.ok(line.length < 100, line);
  }
});

test('nobody calls a woman brother', () => {
  assert.equal(address('Abi! Are you mad, abi?', true), 'Abla! Are you mad, abla?');
  assert.equal(address('My feet, oğlum!', true), 'My feet, kızım!');
  assert.equal(address('Abi, one round?', false), 'Abi, one round?');
});
