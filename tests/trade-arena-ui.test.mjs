/* Trade Arena page logic that needs no browser: stored data of any shape, the funding pane, the idle chart. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, cleanPick, cleanHistory, cleanBasket } from '../frontend/arcade/trade-arena/ui/saved.js';
import { createWindow } from './fixtures/arcade-mini-dom.mjs';

const defaults = { preset: 'crypto-season', bots: ['a'], blind: false, short: false, gross: 1 };

test('a stored race set-up of any shape becomes a usable one', () => {
  for (const text of [null, '', 'null', '7', '[]', '"x"', '{broken']) assert.deepEqual(cleanPick(parse(text), defaults), defaults);
  assert.deepEqual(cleanPick({ bots: 'all', advisorBots: {}, gross: 9, tf: '5m', market: 'moon', start: '"><img>', end: 20250101, blind: 'yes', basketMarket: 3 }, defaults), defaults);
  assert.deepEqual(cleanPick({ bots: ['b', 'b', null, 4], gross: 1.5, market: 'bist', tf: '4h', start: '2025-02-01', noise: true, basketMarket: 'mixed', advisorBots: ['x'] }, defaults),
    { ...defaults, bots: ['b'], gross: 1.5, market: 'bist', tf: '1d', start: '2025-02-01', noise: true, basketMarket: 'mixed', advisorBots: ['x'] });
});

test('a damaged race history keeps its good records and never breaks the League page', () => {
  assert.deepEqual(cleanHistory(parse('null')), []);
  assert.deepEqual(cleanHistory({ stats: [] }), []);
  const good = { identityVersion: 2, stats: [{ id: 'a', final: 1, totalReturn: 0 }, { id: 'b', final: 2, totalReturn: 1 }] };
  const cleaned = cleanHistory([null, 5, good, { stats: 'x' }, { stats: [null, { id: 'c' }, good.stats[0]] }]);
  assert.deepEqual(cleaned.map((h) => h.stats.length), [2, 0, 1]);
  assert.deepEqual(cleaned[0], good);
});

test('a stored basket loses only its unusable rows', () => {
  assert.equal(cleanBasket(parse('{"rows":5}')), null);
  assert.deepEqual(cleanBasket({ value: 'x', shorts: 1, rows: [null, { s: 'BTC', w: 30, px: '"onfocus=' }, { s: 'ETH', w: null }, { s: 'NVDA', w: -5, px: 180 }] }),
    { value: 100000, shorts: false, rows: [{ s: 'BTC', w: 30 }, { s: 'NVDA', w: -5, px: 180 }] });
});

test('funding is shown on the price chart’s own bars', async () => {
  const { fundingByBar } = await import('../frontend/arcade/trade-arena/ui/util.js');
  const H = 3600000, day = 24 * H, at = [0, 8, 16, 24, 32, 40, 48].map((h) => h * H), rate = [1, 2, 3, 4, 5, 9, 7];
  assert.deepEqual(fundingByBar([0, day, 2 * day], { t: at, rate }), [2, 6, 7]);
  const hourly = fundingByBar(Array.from({ length: 10 }, (_, i) => (i + 7) * H), { t: at, rate });
  assert.equal(hourly.length, 10);
  assert.deepEqual(hourly.filter(Number.isFinite), [2, 3]);
  assert.deepEqual([hourly[1], hourly[9]], [2, 3]);
  assert.ok(fundingByBar([5 * day], { t: at, rate }).every(Number.isNaN));
});

test('the race chart settles its axis, so a paused race can stop drawing', async () => {
  const env = createWindow();
  const keep = {};
  for (const name of ['document', 'getComputedStyle', 'ResizeObserver', 'devicePixelRatio']) { keep[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { configurable: true, value: env.window[name] }); }
  try {
    const { RaceChart } = await import('../frontend/arcade/trade-arena/ui/race-chart.js');
    const box = env.document.createElement('div'), canvas = env.document.createElement('canvas');
    box.append(canvas);
    const chart = new RaceChart(canvas, { bots: [{ color: '#112233', name: 'a', short: 'a' }], benches: [], timeline: [0, 1, 2, 3], tf: '1d', cash: 100 });
    chart.curves = [[100, 150, 90, 400]];
    chart.set(3, 0);
    assert.equal(chart.settled, false, 'the axis eases towards a new range');
    let draws = 0;
    while (!chart.settled && draws < 200) { chart.set(3, 0); draws++; }
    assert.ok(draws < 60, `settled after ${draws} draws`);
  } finally { for (const [name, value] of Object.entries(keep)) { if (value) Object.defineProperty(globalThis, name, value); else delete globalThis[name]; } }
});

test('the standings give the BIST 100 benchmark its own badge', () => {
  const source = readFileSync(new URL('../frontend/arcade/trade-arena/ui/race-view.js', import.meta.url), 'utf8');
  const roster = JSON.parse(readFileSync(new URL('../frontend/arcade/trade-arena/bots/roster.json', import.meta.url), 'utf8'));
  const badges = Function(`return ${source.match(/initials: (\{ 'BTC hold'[^}]+\})/)[1]}`)();
  assert.deepEqual(Object.keys(roster.benchmarks).filter((name) => !badges[name]), ['Equal weight']);
});
