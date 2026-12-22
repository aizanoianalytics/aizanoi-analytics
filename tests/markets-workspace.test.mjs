// Behaviour of the Markets pages: the modules are imported and run, not read as text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const core = await import('../frontend/analytics/markets/core.js');
const { marketCsv } = await import('../frontend/analytics/markets/dashboard.js');

test('US holidays and early closes follow the exchange calendar', () => {
  // NYSE holidays of 2026 and 2027.
  const closed = ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
    '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'];
  const early = ['2026-11-27', '2026-12-24', '2027-11-26'];
  const found = { closed: [], early: [] };
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 86400000) {
    const day = new Date(t);
    if ([0, 6].includes(day.getUTCDay())) continue;
    const iso = day.toISOString().slice(0, 10);
    const state = core.usHolidayState(iso);
    if (state) found[state].push(iso);
  }
  assert.deepEqual(found, { closed, early });
  assert.equal(core.usHolidayState('2027-12-31'), '', 'a Saturday New Year is not moved into the old year');
  assert.match(core.marketSessionState('us', new Date('2026-12-25T16:00:00Z')).label, /^US market closed/);
  assert.equal(core.marketSessionState('us', new Date('2026-12-24T17:30:00Z')).open, true);
  assert.equal(core.marketSessionState('us', new Date('2026-12-24T18:30:00Z')).open, false);
});

test('a performance filter hides nothing until its limit is filled in', () => {
  const rows = [{ ticker: 'A', return1m: .05 }, { ticker: 'B', return1m: -.05 }];
  const names = (performance) => core.filterRows(rows, { performance }).map((r) => r.ticker).join('');
  assert.equal(names({ horizon: 'return1m', op: 'gt', min: null, max: null }), 'AB');
  assert.equal(names({ horizon: 'return1m', op: 'between', min: 0, max: null }), 'AB');
  assert.equal(names({ horizon: 'return1m', op: 'gt', min: 0 }), 'A');
  assert.equal(names({ horizon: 'return1m', op: 'between', min: .1, max: 0 }), 'A', 'limits in either order');
  assert.deepEqual(core.activeFilterChips({ performance: { horizon: 'return1m', op: 'gt', min: null } }), []);
});

test('Bollinger bands use the population deviation; a missing close is not a zero', () => {
  const candles = Array.from({ length: 20 }, (_, i) => ({ t: i, c: i % 2 ? 11 : 9 }));
  const bands = core.indicatorSeries(candles);
  assert.equal(bands.bollingerUpper[19], 12);
  assert.equal(bands.bollingerLower[19], 8);
  const gap = core.indicatorSeries([...candles, { t: 20, c: null }]);
  assert.equal(gap.sma20[20], null);
});

test('an index filter shows the name of the index, not the id in the data', () => {
  assert.deepEqual(['sp500', 'nyse_us100', 'djia', 'extra', 'New Index'].map(core.membershipLabel), ['S&P 500', 'NYSE U.S. 100', 'Dow Jones', 'Other well-known names', 'New Index']);
  assert.equal(core.activeFilterChips({ membership: 'nasdaq100' })[0].label, 'Index Nasdaq-100');
});

test('the notice tells old data and missed instruments, per market', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  const health = { status: 'partial', completedAt: '2026-12-22T11:00:00Z',
    us: { status: 'partial', expected: 506, failedCurrentRefresh: ['X', 'Y'], latestObservationAt: '2026-12-21T05:00:00Z' },
    crypto: { status: 'complete', latestObservationAt: '2026-12-21T00:00:00Z' } };
  assert.equal(core.dataNotice(health, 'us', now), 'The last refresh missed 2 of 506 names; they show their previous close.');
  assert.equal(core.dataNotice(health, 'crypto', now), '', 'a US problem is not shown on the crypto page');
  assert.match(core.dataNotice(health, 'crypto', now + 10 * 86400000), /^These figures are 11 days old: .* Dec 21, 2026\.$/);
  assert.equal(core.dataNotice(null, 'us', now), '');
});

test('CSV keeps names whole and does not run formulas', () => {
  const lines = marketCsv([{ ticker: '=A"1', name: 'Größe, "Inc"', exchange: 'NYSE', latestPrice: 1.5, return1d: .0123, return1w: null }]).split('\r\n');
  assert.equal(lines[1], `"'=A""1","Größe, ""Inc""","NYSE",1.5,1.23,,,`);
});

// ---- instrument workspace in a small DOM stub

async function openWorkspace(search, payload, zone) {
  const root = { innerHTML: '', contains: (node) => node?.inRoot === true, querySelector: (selector) => ({ focus() { focused.push(selector); } }) };
  const listeners = {};
  const focused = [];
  const document = {
    title: '', activeElement: null,
    querySelector: (selector) => (selector === '[data-instrument-root]' ? root : null),
    addEventListener: (type, fn) => (listeners[type] ??= []).push(fn),
  };
  const before = process.env.TZ;
  process.env.TZ = zone;
  Object.assign(globalThis, {
    document, location: { search, pathname: '/x' }, history: { replaceState() {} }, CSS: { escape: (v) => v },
    fetch: async (path) => ({ ok: true, json: async () => (path.includes('/history/') ? payload : { ticker: 'T', name: 'Test', slug: 't', latestPrice: 1 }) }),
  });
  await import(`../frontend/analytics/markets/instrument/app.js?run=${Math.random()}`);
  await new Promise((resolve) => { setTimeout(resolve, 10); });
  const fire = (type, target, event = {}) => listeners[type].forEach((fn) => fn({ target, preventDefault() {}, ...event }));
  const control = (attribute, value) => ({ inRoot: true, value, hasAttribute: (n) => n === attribute, getAttribute: () => '', matches: (s) => s === `[${attribute}]`, closest: (s) => (s.includes(`[${attribute}]`) ? {} : null) });
  return { root, document, focused, fire, control, close() { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; } };
}

test('dates are the trading day for a visitor in any time zone, and keyboard focus survives a redraw', async () => {
  const day = (iso, c) => ({ t: Date.parse(iso) / 1000, c });
  const daily = [day('2026-06-10T04:00:00Z', 10), day('2026-06-11T04:00:00Z', 11), day('2026-06-12T04:00:00Z', 12)];
  const page = await openWorkspace('?market=us&symbol=t', { ticker: 'T', name: 'Test', exchange: 'NYSE', daily, fourHour: [] }, 'America/Los_Angeles');
  try {
    assert.match(page.root.innerHTML, /As of Jun 12, 2026/);
    assert.match(page.root.innerHTML, /from Jun 10, 2026 to Jun 12, 2026/);
    // Two arrow keys in a row: the chart must get its focus back after each redraw.
    const chart = page.control('data-chart-svg');
    page.document.activeElement = chart;
    page.fire('keydown', chart, { key: 'ArrowLeft' });
    assert.match(page.root.innerHTML, /Selected value: Jun 11, 2026 · Close \$11\.00/);
    page.fire('keydown', chart, { key: 'ArrowLeft' });
    assert.match(page.root.innerHTML, /Selected value: Jun 10, 2026/);
    assert.deepEqual(page.focused, ['[data-chart-svg]', '[data-chart-svg]']);
  } finally { page.close(); }
});

test('a selected four-hour bar shows its day and stays selected on daily bars', async () => {
  const bar = (iso, c) => ({ t: Date.parse(iso) / 1000, c });
  const daily = [bar('2026-06-10T00:00:00Z', 10), bar('2026-06-11T00:00:00Z', 11), bar('2026-06-12T00:00:00Z', 12)];
  const fourHour = ['00', '04', '08', '12'].map((h, i) => bar(`2026-06-11T${h}:00:00Z`, 20 + i));
  const page = await openWorkspace('?market=crypto&symbol=t&frequency=4h', { ticker: 'T', name: 'Test', daily, fourHour }, 'UTC');
  try {
    const chart = page.control('data-chart-svg');
    page.fire('keydown', chart, { key: 'Home' });
    page.fire('keydown', chart, { key: 'ArrowRight' });
    assert.match(page.root.innerHTML, /Selected value: Jun 11, 2026, 04:00 UTC · Close 21\.00 USDT/);
    assert.match(page.root.innerHTML, /data-selected-date value="2026-06-11"/);
    page.fire('change', page.control('data-frequency', '1d'));
    assert.match(page.root.innerHTML, /Selected value: Jun 11, 2026 · Close 11\.00 USDT/);
  } finally { page.close(); }
});

test('in dark mode no Markets surface keeps a light background under light text', () => {
  const css = (name) => readFileSync(new URL(`../frontend/analytics/markets/${name}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const ux = css('markets-ux.css');
  const [light, dark] = [css('markets.css') + ux.slice(0, ux.indexOf('@media (prefers-color-scheme')), ux.slice(ux.indexOf('@media (prefers-color-scheme'))];
  const dashboard = readFileSync(new URL('../frontend/analytics/markets/dashboard.js', import.meta.url), 'utf8');
  const missing = new Set();
  for (const [, selectors, body] of light.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const background = /background(?:-color)?:\s*([^;]+)/.exec(body)?.[1] ?? '';
    if (!/#(?:f|e)/i.test(background)) continue;
    for (const selector of selectors.split(',')) {
      const name = [...selector.matchAll(/\.(market-[\w-]+)/g)].at(-1)?.[1];
      if (name && dashboard.includes(name) && !dark.includes(`.${name}`)) missing.add(selector.trim());
    }
  }
  assert.deepEqual([...missing], []);
});
