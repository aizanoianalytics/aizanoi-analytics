import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

const requestedCrypto = [
  'AAVE-USD','ADA-USD','APT21794-USD','ARB11841-USD','ATOM-USD','AVAX-USD',
  'BCH-USD','BTC-USD','DOGE-USD','DOT-USD','ETC-USD','ETH-USD','FIL-USD',
  'GRAM-USD','HBAR-USD','INJ-USD','LINK-USD','LTC-USD','NEAR-USD','ONDO-USD',
  'OP-USD','POL28321-USD','RENDER-USD','RUNE-USD','S32684-USD','SAND-USD',
  'SOL-USD','SUI20947-USD','TAO22974-USD','THETA-USD','UNI7083-USD',
  'VIRTUAL-USD','XLM-USD','XRP-USD','ZEC-USD',
];

test('Aizanoi Markets is registered as an Analytics set', () => {
  const catalog = read('frontend/analytics/catalog.js');
  assert.match(catalog, /id:'aizanoi-markets'/);
  assert.match(catalog, /landing:'\/analytics\/markets\/'/);
  assert.match(catalog, /title:'Aizanoi Markets'/);
});

test('Markets landing exposes simplified Markets and Aizanoi Picks navigation', () => {
  assert.equal(existsSync('frontend/analytics/markets/index.html'), true);
  const html = read('frontend/analytics/markets/index.html');
  const dashboard = read('frontend/analytics/markets/dashboard.js');
  assert.match(html, /<title>Aizanoi Markets — Aizanoi Analytics<\/title>/);
  assert.match(html, /data-markets-root/);
  assert.match(html + dashboard, /data-nav="\$\{view\}"/);
  assert.match(dashboard, /\['main', 'picks'\]\.map/);
  assert.match(html, /closing prices for the companies in the major US indexes/);
  assert.match(html, /name="twitter:site" content="@AizanoiHQ"/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /not investment advice/i);
  for (const legacy of ['Signals', 'Explorer', 'Crypto risk', 'Data health', 'Rate of change 20']) {
    assert.doesNotMatch(html + dashboard, new RegExp(legacy, 'i'), legacy);
  }
});

test('browser loads static shards and never calls upstream providers directly', () => {
  const app = read('frontend/analytics/markets/dashboard.js');
  assert.match(app, /\/analytics\/markets\/data/);
  assert.match(app, /summary\/\$\{market\}\/index\.json/);
  assert.doesNotMatch(app, /finance\.yahoo\.com/);
});

test('crypto universe maps ambiguous names to the intended instruments', () => {
  const config = JSON.parse(read('scripts/markets/crypto-universe.json'));
  // Schema v3: active contract is providerSymbol (Binance USDT pair).
  const expectedSymbols = [
    'AAVEUSDT','ADAUSDT','APTUSDT','ARBUSDT','ATOMUSDT','AVAXUSDT',
    'BCHUSDT','BTCUSDT','DOGEUSDT','DOTUSDT','ETCUSDT','ETHUSDT','FILUSDT',
    'GRAMUSDT','HBARUSDT','INJUSDT','LINKUSDT','LTCUSDT','NEARUSDT','ONDOUSDT',
    'OPUSDT','POLUSDT','RENDERUSDT','RUNEUSDT','SUSDT','SANDUSDT',
    'SOLUSDT','SUIUSDT','TAOUSDT','THETAUSDT','UNIUSDT',
    'VIRTUALUSDT','XLMUSDT','XRPUSDT','ZECUSDT',
  ];
  assert.deepEqual(config.map((entry) => entry.providerSymbol), expectedSymbols);
  assert.equal(config.find((entry) => entry.name === 'Sonic').providerSymbol, 'SUSDT');
  assert.equal(config.find((entry) => entry.name === 'Aptos').providerSymbol, 'APTUSDT');
  assert.equal(config.find((entry) => entry.name === 'Sui').providerSymbol, 'SUIUSDT');
});

test('dashboard labels publication and observation separately in the status strip', () => {
  const dashboard = read('frontend/analytics/markets/dashboard.js');
  assert.match(dashboard, /market-status-strip/);
  // Compact close-price framing labels observation as "As of close" alongside
  // the published snapshot timestamp.
  assert.match(dashboard, /As of close/);
  assert.match(dashboard, /<span>Published <strong>/);
  assert.match(dashboard, /Source/);
});

test('Markets is included in canonical sitemap generation', () => {
  const builder = read('scripts/news/build-news.mjs');
  assert.match(builder, /\['\/analytics\/markets\/', '\d{4}-\d{2}-\d{2}'\]/);
  assert.match(read('frontend/sitemap.xml'), /https:\/\/aizanoianalytics\.com\/analytics\/markets\//);
});

test('Markets pipeline and frontend each document their ownership boundary', () => {
  assert.equal(existsSync('frontend/analytics/markets/index.md'), true);
  assert.equal(existsSync('scripts/markets/index.md'), true);
  assert.match(read('scripts/index.md'), /markets\/index\.md/);
});

test('operator runbook documents staged bootstrap, split refreshes and health checks', () => {
  const operations = read('docs/HERMES_OPERATIONS.md');
  assert.match(operations, /Aizanoi Markets refresh loop/);
  assert.match(operations, /--mode bootstrap --data-root \/var\/lib\/aizanoi-markets\/public/);
  assert.match(operations, /--mode us-daily/);
  assert.match(operations, /--mode crypto-hourly/);
  assert.match(operations, /--mode health-check/);
  assert.match(operations, /schema v3/);
});

test('Nginx keeps mutable market data outside immutable release trees', () => {
  const nginx = read('infra/nginx/aizanoianalytics.com.conf.example');
  assert.match(nginx, /location \^~ \/analytics\/markets\/data\//);
  assert.match(nginx, /alias \/var\/lib\/aizanoi-markets\/public\//);
  assert.match(nginx, /expires -1/);
});

test('legacy metrics module is absent; shared core owns canonical indicators', () => {
  assert.equal(existsSync('frontend/analytics/markets/metrics.js'), false);
  assert.match(read('frontend/analytics/markets/core.js'), /wilderRsi/);
});
