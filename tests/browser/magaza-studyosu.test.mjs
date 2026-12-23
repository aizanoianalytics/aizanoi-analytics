// Aizanoi Store Studio in a real browser under its route-scoped CSP: both
// languages open clean at desktop width, the 3D shop floor loads, the phone
// layout does not scroll sideways and asks before the big download, and the
// TR | EN button carries the same world to the other version.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = (process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const policy = readFileSync(
  new URL('../../infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example', import.meta.url),
  'utf8',
).match(/Content-Security-Policy "([^"]+)"/)[1];

async function open({ path = '/arcade/magaza-studyosu/', viewport = { width: 1280, height: 800 }, locale = 'tr-TR' } = {}) {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport, locale, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  // The document is served the studio's own route-scoped headers.
  await page.route(`${base}/**`, async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
  });
  await page.goto(base + path);
  // The first visit builds ninety days of history behind a curtain; the world
  // is ready once that curtain has lifted and the first auto-save has happened.
  await page.waitForSelector('#sekmeler button', { timeout: 60000 });
  await page.waitForFunction(() => window.app && !window.app.hazirlaniyor && window.app.sonKayit != null, null, { timeout: 120000 });
  await settled(page);
  return { browser, page, errors };
}

// The screen is drawn and the day has stopped moving.
async function settled(page) {
  await page.waitForSelector('#sekmeler button', { timeout: 60000 });
  await page.waitForFunction(async () => {
    const app = window.app;
    if (!app?.sim || app.hazirlaniyor || !app.panel) return false;
    const curtain = () => document.getElementById('ilerleme').classList.contains('gizli');
    if (!curtain() || !document.getElementById('icerik').innerText.trim()) return false;
    const day = app.sim.d.gun;
    await new Promise((r) => { setTimeout(r, 400); });
    return curtain() && !app.hazirlaniyor && app.sim.d.gun === day;
  }, null, { timeout: 120000, polling: 250 });
}

const overflow = (page) => page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
const TABS = ['bugun', 'ekip', 'musteriler', 'olaylar', 'genel', 'personel', 'stok', 'pazarlama', 'finans', 'ekonomi', 'analiz', 'magazam', 'lab', 'admin'];

test('both languages open at desktop width with no console error, CSP violation or overflow', { timeout: 240000 }, async () => {
  for (const [path, lang, title, canonical] of [
    ['/arcade/magaza-studyosu/', 'tr', 'Aizanoi Mağaza Stüdyosu', '/arcade/magaza-studyosu/'],
    ['/arcade/magaza-studyosu/en/', 'en', 'Aizanoi Store Studio', '/arcade/magaza-studyosu/en/'],
  ]) {
    const { browser, page, errors } = await open({ path, locale: lang === 'tr' ? 'tr-TR' : 'en-US' });
    try {
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang, `${lang} page language`);
      assert.match(await page.title(), new RegExp(title), `${lang} title`);
      assert.equal(await page.evaluate(() => document.querySelector('link[rel=canonical]').getAttribute('href')), `https://aizanoianalytics.com${canonical}`);
      assert.equal(await page.evaluate(() => document.querySelectorAll('link[rel=alternate][hreflang]').length), 3, 'tr, en and x-default alternates');
      const { scroll, inner } = await overflow(page);
      assert.ok(scroll <= inner, `${lang} desktop overflow: ${scroll} > ${inner}`);
      for (const tab of TABS) {
        await page.evaluate((id) => window.app.sekmeAc(id), tab);
        await page.waitForTimeout(600);
        const now = await overflow(page);
        assert.ok(now.scroll <= now.inner, `${lang} ${tab} overflow: ${now.scroll} > ${now.inner}`);
      }
      assert.deepEqual(errors, [], `${lang} console/CSP errors`);
    } finally { await browser.close(); }
  }
});

test('the 3D shop floor loads and draws on a desktop', { timeout: 300000 }, async () => {
  const { browser, page, errors } = await open({ locale: 'tr-TR' });
  try {
    await page.evaluate(() => window.app.sekmeAc('magaza'));
    await page.waitForSelector('.sahne-ust', { timeout: 240000 });
    const drawn = await page.evaluate(() => ({
      canvas: document.querySelectorAll('#icerik canvas').length,
      buttons: [...document.querySelectorAll('.sahne-ust button')].map((b) => b.dataset.mod || b.textContent.trim()),
    }));
    assert.ok(drawn.canvas >= 4, `the shop floor canvas is in place: ${drawn.canvas}`);
    assert.ok(drawn.buttons.length >= 3, `camera controls are there: ${JSON.stringify(drawn.buttons)}`);
    const { scroll, inner } = await overflow(page);
    assert.ok(scroll <= inner, `3D overflow: ${scroll} > ${inner}`);
    assert.deepEqual(errors, [], '3D console/CSP errors');
  } finally { await browser.close(); }
});

test('the phone layout does not scroll sideways and the shop floor asks before it downloads', { timeout: 180000 }, async () => {
  const { browser, page, errors } = await open({ viewport: { width: 390, height: 844 } });
  try {
    const { scroll, inner } = await overflow(page);
    assert.ok(scroll <= inner, `phone overflow: ${scroll} > ${inner}`);
    for (const tab of ['ekip', 'musteriler', 'olaylar', 'genel', 'personel']) {
      await page.evaluate((id) => window.app.sekmeAc(id), tab);
      await page.waitForTimeout(500);
      const now = await overflow(page);
      assert.ok(now.scroll <= now.inner, `phone ${tab} overflow: ${now.scroll} > ${now.inner}`);
    }
    // On a phone the 69 MB shop floor must not start on its own.
    await page.evaluate(() => window.app.sekmeAc('magaza'));
    await page.waitForSelector('.sahne-yukle.sor', { timeout: 30000 });
    assert.equal(await page.evaluate(() => document.querySelectorAll('.sahne-yukle.sor button').length), 2, 'open 3D or keep the plan');
    await page.evaluate(() => document.querySelector('.sahne-yukle.sor [data-iki]').click());
    await page.waitForTimeout(800);
    const now = await overflow(page);
    assert.ok(now.scroll <= now.inner, `phone plan overflow: ${now.scroll} > ${now.inner}`);
    assert.deepEqual(errors, [], 'phone console/CSP errors');
  } finally { await browser.close(); }
});

test('the TR | EN button carries the same world to the other version', { timeout: 180000 }, async () => {
  const { browser, page, errors } = await open({ locale: 'tr-TR' });
  try {
    const before = await page.evaluate(() => ({ day: window.app.sim.d.gun, ids: window.app.sim.d.magazalar.map((m) => m.id).join(',') }));
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/arcade/magaza-studyosu/en/', { timeout: 60000 }),
      page.click('.dil a[lang="en"]'),
    ]);
    await settled(page);
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    const after = await page.evaluate(() => ({ day: window.app.sim.d.gun, ids: window.app.sim.d.magazalar.map((m) => m.id).join(','), name: window.app.sim.magaza('M1').ad }));
    assert.equal(after.ids, before.ids, 'the same three shops came along');
    assert.ok(Math.abs(after.day - before.day) <= 1, `the same day came along: ${before.day} then ${after.day}`);
    assert.match(after.name, /Mall|AVM/, 'the shop name arrived in English');
    assert.deepEqual(errors, [], 'language switch console/CSP errors');
  } finally { await browser.close(); }
});
