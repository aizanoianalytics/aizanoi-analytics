// Real-browser contract for the football lab: simulator, time machine, arena
// and model page render, fit the phone, pass axe and answer their controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import axeCore from 'axe-core';
import { chromium } from 'playwright';

const base = process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173';
const shots = 'artifacts/diagnostics/football';
const PAGES = [
  ['simulator', '#/simulator/T1/2023-24', 'Season simulator: Süper Lig 2023–24'], ['simulator-now', '#/simulator/D1', 'Season simulator: Bundesliga'], ['time-machine', '#/time-machine', 'Galatasaray 2012–13 v Galatasaray 2023–24'],
  ['arena', '#/arena', 'Prediction arena'], ['arena-round', '#/arena/replay-t1-2025-26', 'Süper Lig 2025–26, last 54 matches'], ['model', '#/model', 'The match model'], ['simulator-closed', '#/simulator/T1/2009-10', 'Season simulator'],
];

/** Waits until the page whose title starts with `title` is drawn and every simulation has ended. */
const settled = async (page, title) => {
  await page.waitForFunction((text) => { const root = document.querySelector('[data-football]'); return !root.hasAttribute('aria-busy') && !root.querySelector('[aria-busy="true"]') && root.querySelector('h1') && document.title.startsWith(text); }, title, { timeout: 45000 });
  await page.waitForTimeout(150);
};

test('football lab pages and controls in a real browser', async (t) => {
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  for (const [device, viewport, colorScheme] of [['phone', { width: 360, height: 780 }, 'light'], ['small-dark', { width: 320, height: 640 }, 'dark'], ['desktop', { width: 1280, height: 900 }, 'light']]) {
    const context = await browser.newContext({ viewport, colorScheme, serviceWorkers: 'block', hasTouch: device !== 'desktop', bypassCSP: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
    await page.goto(`${base}/analytics/football/`);
    for (const [name, hash, title] of PAGES) {
      await page.evaluate((next) => { location.hash = next; }, hash);
      await settled(page, title);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${device} ${name} fits the screen`);
      await page.screenshot({ path: `${shots}/${device}-lab-${name}.png`, fullPage: true });
      await page.addScriptTag({ content: axeCore.source });
      const violations = await page.evaluate(async () => (await globalThis.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })).violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.slice(0, 3).map((node) => node.html.slice(0, 200)) })));
      assert.deepEqual(violations.filter((item) => ['critical', 'serious'].includes(item.impact)), [], `${device} ${name}`);
    }
    assert.deepEqual(errors, [], device);
    await context.close();
  }

  const policy = readFileSync('infra/nginx/snippets/aizanoi-static-security-headers.conf.example', 'utf8').match(/Content-Security-Policy "([^"]+)"/)[1];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/analytics/football/', async (route) => { const response = await route.fetch(); await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } }); });
  const page = await context.newPage();
  const blocked = [];
  page.on('console', (message) => { if (/Content Security Policy/i.test(message.text())) blocked.push(message.text()); });
  await page.goto(`${base}/analytics/football/#/simulator/T1/2023-24/2024-01-11`);
  await settled(page, 'Season simulator');
  assert.match(await page.locator('h1').innerText(), /^On 11 Jan 2024 Fenerbahçe were favourites, but Galatasaray finished first$/);
  assert.match(await page.locator('output').innerText(), /11 Jan 2024: 190 of 380/);
  const leader = page.locator('.fc-table tbody tr').first();
  assert.match(await leader.innerText(), /Fenerbahçe[\s\S]*93[\s\S]*2\s+99/);
  await page.getByRole('slider').focus();
  await page.getByRole('slider').press('Home');
  await page.waitForFunction(() => document.querySelector('[role="status"].fc-note')?.textContent.startsWith('380 remaining'), null, { timeout: 45000 });
  assert.match(page.url(), /#\/simulator\/T1\/2023-24\/2023-08-1\d$/);

  await page.goto(`${base}/analytics/football/#/time-machine`);
  await settled(page, 'Galatasaray');
  await page.getByRole('button', { name: 'Galatasaray, choose another club' }).nth(1).click();
  const second = page.getByRole('combobox', { name: 'Instead of Galatasaray' });
  await second.fill('barcelona');
  await page.getByRole('option', { name: /^Barcelona/ }).first().waitFor();
  await second.press('Enter');
  await page.waitForFunction(() => location.hash.includes('barcelona/'));
  await settled(page, 'Galatasaray 2012–13 v Barcelona');
  await page.getByRole('columnheader', { name: /^Barcelona/ }).waitFor();
  assert.deepEqual(blocked, [], 'nothing is blocked by the production CSP');
  await context.close();
});
