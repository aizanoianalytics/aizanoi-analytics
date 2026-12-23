/* Races after the bots' cutoff download short copies of the archive. They must be the very same races. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepareMarket, snapshot, history } from '../frontend/arcade/trade-arena/engine/market.js';
import { benchmarks, DEFAULT_RULES } from '../frontend/arcade/trade-arena/engine/sim.js';
import { recentUrl, recentLoader, RECENT_FROM } from '../frontend/arcade/trade-arena/engine/recent.js';

const base = new URL('../frontend/arcade/trade-arena/', import.meta.url);
const json = (url) => JSON.parse(readFileSync(new URL(url, base), 'utf8'));
const ms = (day) => Date.parse(day);

test('the committed copies are exactly what the generator makes from the archive', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/trade-arena/build-recent.mjs', import.meta.url)), '--check'], { stdio: 'pipe' });
});

test('a short copy is used only when the race starts late enough; other files stay on the archive', () => {
  assert.equal(recentUrl('data/raw/crypto/1h/BTC.json', ms('2026-09-01')), 'data/recent/crypto/1h/BTC.json');
  assert.equal(recentUrl('data/raw/crypto/1h/BTC.json', ms('2026-08-31')), null);
  assert.equal(recentUrl('data/raw/stocks/1d/BRK.B.json', ms('2025-06-01')), 'data/recent/stocks/1d/BRK.B.json');
  assert.equal(recentUrl('data/raw/context/1d/SPY.json', ms('2026-09-01')), null);
  assert.equal(recentUrl('data/fx-usdtry.json', ms('2026-09-01')), null);
});

test('a missing copy falls back to the full file', async () => {
  const asked = [];
  const load = recentLoader(async (url) => { asked.push(url); if (url.includes('recent')) throw new Error('HTTP 404'); return 'full'; }, ms('2026-09-01'));
  assert.equal(await load('data/raw/crypto/4h/ETH.json'), 'full');
  assert.deepEqual(asked, ['data/recent/crypto/4h/ETH.json', 'data/raw/crypto/4h/ETH.json']);
});

test('market, features, funding, benchmarks and warm-up are identical with short and full files', () => {
  const context = Object.fromEntries(['SPY', 'XU100'].map((s) => [s, json(`data/raw/context/1d/${s}.json`)]));
  const races = [
    ['crypto', 'crypto/1h', '1h', RECENT_FROM['crypto/1h'], '2026-09-20', ['BTC', 'S'], true],
    ['crypto', 'crypto/4h', '4h', RECENT_FROM['crypto/4h'], '2025-03-01', ['BTC', 'VIRTUAL'], false],
    ['crypto', 'crypto/1d', '1d', RECENT_FROM['crypto/1d'], '2026-10-30', ['BTC', 'ETH', 'GRAM', 'S'], false],
    ['stocks', 'stocks/1d', '1d', RECENT_FROM['stocks/1d'], '2026-10-30', ['AAPL', 'BRK.B', 'PLTR'], true],
    ['bist', 'bist/1d', '1d', '2025-08-08', '2026-10-30', ['THYAO', 'ASTOR'], false],
  ];
  for (const [market, group, tf, start, end, symbols, blind] of races) {
    const cfg = { market, tf, start: ms(start), end: ms(end) + 86399999, blind, seed: 7 };
    const build = (pick) => prepareMarket(symbols.map((symbol) => ({
      symbol, name: symbol, market: market === 'crypto' ? 'crypto' : 'stocks', sector: 'x', exchange: market === 'bist' ? 'BIST' : null, currency: market === 'bist' ? 'TRY' : 'USD',
      cols: json(pick(`data/raw/${group}/${symbol}.json`)),
    })), cfg, context, market === 'crypto' ? Object.fromEntries(symbols.map((s) => [s, json(pick(`data/raw/crypto/funding/${s}.json`))])) : {});
    const full = build((url) => url), short = build((url) => { const u = recentUrl(url, cfg.start); assert.ok(u, url); return u; });
    assert.deepEqual(short.timeline, full.timeline);
    assert.ok(full.timeline.length > 100, group);
    assert.deepEqual(benchmarks(short, DEFAULT_RULES), benchmarks(full, DEFAULT_RULES));
    assert.deepEqual(history(short), history(full));
    for (let i = 0; i < full.assets.length; i++) {
      assert.deepEqual(short.assets[i].cols.t, full.assets[i].cols.t);
      for (const name of Object.keys(full.assets[i].F)) assert.deepEqual(short.assets[i].F[name], full.assets[i].F[name], `${group} ${symbols[i]} ${name}`);
    }
    for (let k = 0; k < full.timeline.length; k += 7) assert.deepEqual(snapshot(short, k), snapshot(full, k));
  }
});

test('the hourly race downloads a small part of what it used to', () => {
  const size = (dir) => statSync(new URL(`data/${dir}/crypto/1h/BTC.json`, base)).size;
  assert.ok(size('recent') * 20 < size('raw'), `${size('recent')} of ${size('raw')} bytes`);
});
