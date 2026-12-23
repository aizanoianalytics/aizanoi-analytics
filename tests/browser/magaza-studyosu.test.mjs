// Aizanoi Store Studio (second version) in a real browser under its production
// CSP: both languages, desktop and phone width, console-error-free boot, no
// horizontal overflow, a keyboard help dialog that keeps focus, and an older
// save (the first version's localStorage key) that still opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { Simulasyon } from '../../frontend/arcade/magaza-studyosu/engine/sim.js';

const base = (process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const policy = readFileSync(
  new URL('../../infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example', import.meta.url),
  'utf8',
).match(/Content-Security-Policy "([^"]+)"/)[1];

async function open({ path = '/arcade/magaza-studyosu/', viewport = { width: 1280, height: 800 }, locale = 'tr-TR', save = null } = {}) {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport, locale, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (save) await page.addInitScript((s) => {
    // The first version kept its world under this key; version 2 reads it when IndexedDB is empty.
    if (!localStorage.getItem('magaza-studio-kayit')) localStorage.setItem('magaza-studio-kayit', s);
  }, save);
  // The document is served the studio's own route-scoped headers.
  await page.route(`${base}/**`, async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
  });
  await page.goto(base + path);
  await settled(page);
  return { browser, page, errors };
}

// The first visit builds ninety days of history behind a curtain; wait until that
// curtain is gone and the day counter has stopped moving.
async function settled(page) {
  await page.waitForSelector('#sekmeler button', { timeout: 60000 });
  await page.waitForFunction(async () => {
    const app = window.app;
    if (!app?.sim || app.hazirlaniyor) return false;
    const curtain = () => document.getElementById('ilerleme').classList.contains('gizli');
    if (!curtain()) return false;
    const day = app.sim.d.gun;
    await new Promise((r) => setTimeout(r, 300));
    return curtain() && !app.hazirlaniyor && app.sim.d.gun === day;
  }, null, { timeout: 120000, polling: 250 });
}

const overflow = (page) => page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
const TABS = ['bugun', 'ekip', 'musteriler', 'olaylar', 'genel', 'personel', 'stok', 'pazarlama', 'finans', 'ekonomi', 'analiz', 'magazam', 'lab', 'admin'];

test('the studio opens at desktop width in both languages with no console error, CSP violation or overflow', { timeout: 240000 }, async () => {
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
        await page.waitForTimeout(700);
        const now = await overflow(page);
        assert.ok(now.scroll <= now.inner, `${lang} ${tab} overflow: ${now.scroll} > ${now.inner}`);
      }
      await page.evaluate(() => window.app.sekmeAc('genel'));
      await page.waitForTimeout(700);
      const charts = await page.evaluate(() => [...document.querySelectorAll('canvas.grafik')].map((c) => c.getAttribute('aria-label') || ''));
      assert.ok(charts.length >= 2, `${lang} overview charts`);
      assert.ok(charts.every((label) => label.length > 0), `${lang} every chart carries a readable summary: ${JSON.stringify(charts)}`);
      // Help is a real dialog: focus moves in, keys rest, Escape returns focus.
      await page.focus('#yardim-btn');
      await page.keyboard.press('?');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'yardim-kapat', 'focus moves into the help dialog');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'yardim-btn', 'focus returns to the help button');
      assert.deepEqual(errors, [], `${lang} console/CSP errors`);
    } finally { await browser.close(); }
  }
});

test('the phone layout does not scroll sideways and the shop floor asks before it downloads', { timeout: 180000 }, async () => {
  const { browser, page, errors } = await open({ viewport: { width: 390, height: 844 }, locale: 'tr-TR' });
  try {
    const { scroll, inner } = await overflow(page);
    assert.ok(scroll <= inner, `phone overflow: ${scroll} > ${inner}`);
    for (const tab of TABS.slice(0, 6)) {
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

test('the language button carries the world to the other version', { timeout: 120000 }, async () => {
  const { browser, page, errors } = await open({ locale: 'tr-TR' });
  try {
    const before = await page.evaluate(() => ({ day: window.app.sim.d.gun, ids: window.app.sim.d.magazalar.map((m) => m.id).join(',') }));
    await Promise.all([page.waitForURL((url) => url.pathname === '/arcade/magaza-studyosu/en/', { timeout: 60000 }), page.click('.dil a[lang="en"]')]);
    await settled(page);
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    const after = await page.evaluate(() => ({ day: window.app.sim.d.gun, ids: window.app.sim.d.magazalar.map((m) => m.id).join(','), name: window.app.sim.magaza('M1').ad }));
    assert.equal(after.ids, before.ids, 'the same three shops came along');
    assert.ok(Math.abs(after.day - before.day) <= 1, `the same day came along: ${before.day} then ${after.day}`);
    assert.match(after.name, /Mall|AVM/, 'the shop name arrived in English');
    assert.deepEqual(errors, [], 'language switch console/CSP errors');
  } finally { await browser.close(); }
});

test('an older save (first version key, missing the new settings) opens and runs on', { timeout: 120000 }, async () => {
  const sim = new Simulasyon({});
  sim.gunIlerle(3);
  const old = JSON.parse(sim.kaydet());
  delete old.dil;
  delete old.ayar.vardiya;
  const oldDay = old.gun;
  const { browser, page, errors } = await open({ locale: 'tr-TR', save: JSON.stringify(old) });
  try {
    assert.equal(await page.evaluate(() => window.app.sim.d.gun), oldDay, 'the old world was resumed, not replaced');
    assert.equal(await page.evaluate(() => window.app.sim.d.magazalar.length), 3);
    assert.ok(await page.evaluate(() => Number.isFinite(window.app.sim.ayar.vardiya.acilis)), 'the missing rota default was filled');
    assert.deepEqual(errors, [], 'old save console/CSP errors');
  } finally { await browser.close(); }
});
