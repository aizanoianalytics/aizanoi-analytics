import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CABS, DARES, DARE_PAY, FILTERS, FIRST, GOALS, LEASH, darePay, dashMarks, due, fareTime, farePay, fileName, goal, line, medal,
  nextFirst, openBook, percent, reached, rowBonus, tether,
} from '../frontend/arcade/bursa-city/js/game/funrules.js';
import { JUMPS } from '../frontend/arcade/bursa-city/js/game/stuntrules.js';
import { NOOKS } from '../frontend/arcade/bursa-city/js/data/nooks.js';
import { inCity } from '../frontend/arcade/bursa-city/js/world/bounds.js';

test('every line of the City Book has three rising marks that rise in pay, and none asks for more than there is', () => {
  assert.equal(new Set(GOALS.map((g) => g.id)).size, GOALS.length);
  for (const g of GOALS) {
    assert.equal(g.marks.length, 3);
    assert.equal(g.pays.length, 3);
    for (const l of [g.marks, g.pays]) assert.ok(l[0] < l[1] && l[1] < l[2], g.id);
  }
  assert.equal(goal('corners').marks[2], NOOKS.length);
  assert.equal(goal('jumps').marks[2], JUMPS.length);
  assert.equal(goal('dares').marks[2], DARES.length);
});

test('a line says how far, what comes next and what it pays', () => {
  const g = goal('jumps');
  assert.deepEqual(line(g, 0), { n: 0, level: 0, next: 3, pays: 750, share: 0 });
  assert.deepEqual(line(g, 5), { n: 5, level: 1, next: 7, pays: 2000, share: 0.5 });
  assert.deepEqual(line(g, 14), { n: 14, level: 3, next: null, pays: 0, share: 1 });
  assert.equal(reached(g, undefined), 0);
});

test('each mark is paid once, and marks passed at one go are all paid', () => {
  const g = goal('goals');
  assert.deepEqual(due(g, 5, 0), [[1, 250], [2, 750]]);
  assert.deepEqual(due(g, 5, 2), []);
  assert.deepEqual(due(g, 15, 2), [[3, 2000]]);
  assert.deepEqual(due(g, 0, undefined), []);
});

test('a mark once paid stays, also when there is more to find since', () => {
  const g = GOALS.find((q) => q.id === 'corners');
  assert.deepEqual(line(g, 12, 3), { n: 12, level: 3, next: null, pays: 0, share: 1 });
  assert.equal(line(g, 6, 2).level, 2);
  assert.equal(line(g, 6, 2).next, g.marks[2]);
  assert.equal(line(g, 12, 1).level, 2);
  const only = percent({ corners: 12 }, { corners: 3 });
  assert.equal(only, percent({ corners: g.marks[2] }));
  assert.ok(percent({ corners: 12 }) < only);
});

test('the whole book is a hundred percent, more of one thing does not make up for another', () => {
  assert.equal(percent({}), 0);
  assert.equal(percent(Object.fromEntries(GOALS.map((g) => [g.id, g.marks[2]]))), 100);
  assert.equal(percent({ teas: 9999 }), Math.floor(100 / GOALS.length));
  const almost = Object.fromEntries(GOALS.map((g) => [g.id, g.marks[2]]));
  almost.jumps -= 1;
  assert.ok(percent(almost) < 100);
});

test('an old save without a book opens, a spoilt one is tidied', () => {
  assert.deepEqual(openBook(undefined), { count: {}, paid: {}, first: {}, dares: {}, whole: false });
  const b = openBook({ count: { teas: 3.7, nonsense: 4, goals: 'x', races: -2 }, paid: { teas: 9 }, first: { car: true, boat: true }, dares: { home_dash: [41.2, 2], x: [1, 1], bin: 3, west_shave: [4, 7] }, whole: 'yes' });
  assert.deepEqual(b, { count: { teas: 3 }, paid: { teas: 3 }, first: { car: true }, dares: { home_dash: [41.2, 2], west_shave: [4, 3] }, whole: false });
});

test('the first steps come one after the other', () => {
  assert.equal(nextFirst({}).id, 'car');
  assert.equal(nextFirst({ car: true, bat: true }).id, 'jump');
  assert.equal(nextFirst(Object.fromEntries(FIRST.map((s) => [s.id, true]))), null);
});

test('a fare pays by the way, the tip by haste and care, and never for a late one', () => {
  const ride = { metres: 1000, time: 110, smooth: 1 };
  const fast = farePay('taxi', { ...ride, left: 60 });
  const slow = farePay('taxi', { ...ride, left: 5 });
  const late = farePay('taxi', { ...ride, left: 0 });
  const wild = farePay('taxi', { ...ride, left: 60, smooth: 0 });
  assert.equal(fast.fare, late.fare);
  assert.equal(late.tip, 0);
  assert.ok(fast.tip > slow.tip && slow.tip > 0 && wild.tip < fast.tip && wild.tip > 0);
  assert.ok(farePay('taxi', { ...ride, left: 60, streak: 6 }).tip > fast.tip);
  assert.ok(farePay('minibus', { ...ride, heads: 3 }).fare > farePay('minibus', { ...ride, heads: 2 }).fare);
  assert.ok(CABS.taxi.heads[0] === 1 && CABS.minibus.heads[1] === 3);
});

test('the clock of a fare can be beaten at town speed, also after many in a row', () => {
  for (const metres of [300, 900, 1500]) for (const streak of [0, 5, 40]) {
    const t = fareTime(metres, streak);
    assert.ok(metres / t < 13.5, `${metres} ${streak}`);
    assert.ok(t > 25);
  }
  assert.ok(fareTime(900, 5) < fareTime(900, 0));
  assert.deepEqual([0, 1, 4, 5, 6, 10].map(rowBonus), [0, 0, 0, 500, 0, 1000]);
});

test('challenges lie in the city, well apart, and their medals can be told from each other', () => {
  for (const d of DARES) {
    assert.ok(inCity(d.x, d.z, 40), d.id);
    for (const o of DARES) assert.ok(o === d || Math.hypot(o.x - d.x, o.z - d.z) > 200, `${d.id} ${o.id}`);
    const [a, b, c] = d.marks;
    assert.ok(d.kind === 'dash' || d.kind === 'sky' ? a > b && b > c : a < b && b < c, d.id);
  }
  for (const kind of ['skittles', 'drift', 'near', 'dash', 'sky', 'pop']) assert.ok(DARES.filter((d) => d.kind === kind).length >= 2, kind);
});

test('medals: more is better, for a dash less is, and only a better one pays', () => {
  assert.deepEqual([4, 5, 10, 16, 40].map((n) => medal(n, [5, 10, 16])), [0, 1, 2, 3, 3]);
  const marks = dashMarks(DARES.find((d) => d.kind === 'dash'), 270);
  assert.ok(marks[0] > marks[1] && marks[1] > marks[2]);
  // Gold needs running nearly all the way, but not more than the legs give.
  assert.ok(270 / marks[2] < 7.4 && 270 / marks[2] > 6);
  assert.ok(270 / marks[0] < 5);
  assert.equal(medal(marks[2], marks, true), 3);
  assert.equal(medal(marks[0] + 1, marks, true), 0);
  assert.equal(darePay(2, 0), DARE_PAY[2]);
  assert.equal(darePay(3, 2), DARE_PAY[3] - DARE_PAY[2]);
  assert.equal(darePay(2, 2), 0);
  assert.equal(darePay(1, 3), 0);
});

test('the photo camera stays on its leash and out of the ground', () => {
  const c = { x: 10, y: 5, z: -4 };
  const p = tether({ x: 300, y: 5, z: -4 }, c, 0);
  assert.ok(Math.abs(p.x - (10 + LEASH)) < 1e-9 && p.z === -4);
  assert.equal(tether({ x: 10, y: -3, z: -4 }, c, 2).y, 2.35);
  assert.deepEqual(tether({ x: 12, y: 6, z: -4 }, c, 0), { x: 12, y: 6, z: -4 });
});

test('a picture is named after the day and hour in the city', () => {
  assert.equal(fileName(new Date(Date.UTC(2024, 4, 11)), 17.5), 'bursa-city_2024-05-11_1730.jpg');
  assert.equal(fileName(new Date(Date.UTC(2024, 4, 11)), 24.25, 3), 'bursa-city_2024-05-11_0015_3.jpg');
  assert.equal(FILTERS[0].sat, 1);
  assert.equal(new Set(FILTERS.map((f) => f.name)).size, FILTERS.length);
});
