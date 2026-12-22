// Real-browser contract for /analytics/football/: every page renders, fits the
// phone, passes axe and answers search, sorting and keyboard use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import axeCore from 'axe-core';
import { chromium } from 'playwright';

const base = process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173';
const shots = 'artifacts/diagnostics/football';
const DERBY = '#/match/T1/2025-26/';
const PAGES = [
  ['home', '#/', 'Football centre'], ['table', '#/league/T1/2023-24', 'Süper Lig'], ['matches', '#/league/T1/2025-26/matches', 'Süper Lig'], ['stats', '#/league/T1/2025-26/stats', 'Süper Lig'], ['seasons', '#/league/T1/2025-26/history', 'Süper Lig'],
  ['partial', '#/league/T1/2002-03', 'Süper Lig'], ['club', '#/club/galatasaray', 'Galatasaray'], ['rivals', '#/club/galatasaray/rivals', 'Galatasaray'], ['elo', '#/elo', 'Elo ratings'], ['countries', '#/elo/countries', 'Elo ratings'], ['alltime', '#/elo/history', 'Elo ratings'],
  ['alltime-tr', '#/elo/history/TUR', 'Elo ratings'], ['compare', '#/compare/galatasaray/fenerbahce', 'Galatasaray v Fenerbahçe'], ['cross', '#/compare/galatasaray/real-madrid', 'Galatasaray v Real Madrid'], ['trends', '#/trends', 'League trends'], ['odds', '#/odds', 'Odds and results'], ['records', '#/records/T1', 'Süper Lig records'], ['data', '#/data', 'About the data'],
];

const settled = async (page, heading) => {
  await page.waitForFunction((text) => { const root = document.querySelector('[data-football]'); return !root.hasAttribute('aria-busy') && !root.querySelector('[aria-busy]') && root.querySelector('h1')?.textContent === text; }, heading, { timeout: 15000 });
  await page.waitForTimeout(150);
};

// Names the elements that push the page wider than the screen, so a failure says what to fix.
const overflowing = (page) => page.evaluate(() => {
  const limit = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= limit) return [];
  return [...document.querySelectorAll('main *')].filter((node) => node.getBoundingClientRect().right > limit + 0.5 && !node.parentElement.closest('.fc-scroll, .fc-tabs, .fc-choice'))
    .slice(0, 6).map((node) => `${node.tagName.toLowerCase()}.${node.getAttribute('class') ?? ''} ends at ${Math.round(node.getBoundingClientRect().right)} of ${limit}`).concat(`scroll width ${document.documentElement.scrollWidth}`);
});

test('football centre pages, search and keyboard use in a real browser', async (t) => {
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  for (const [device, viewport] of [['phone', { width: 360, height: 780 }], ['tablet', { width: 820, height: 1100 }], ['desktop', { width: 1280, height: 900 }]]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', hasTouch: device !== 'desktop', bypassCSP: true });
    const page = await context.newPage();
    const errors = [];
    const wide = {};
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
    await page.goto(`${base}/analytics/football/`);
    for (const [name, hash, heading] of PAGES) {
      await page.evaluate((next) => { location.hash = next; }, hash);
      await settled(page, heading);
      const found = await overflowing(page);
      if (found.length) wide[name] = found;
      await page.screenshot({ path: `${shots}/${device}-${name}.png`, fullPage: ['home', 'club', 'compare', 'stats'].includes(name) });
      if (device === 'tablet') continue;
      await page.addScriptTag({ content: axeCore.source });
      const violations = await page.evaluate(async () => (await globalThis.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })).violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.slice(0, 3).map((node) => node.html.slice(0, 200)) })));
      assert.deepEqual(violations.filter((item) => ['critical', 'serious'].includes(item.impact)), [], `${device} ${name}`);
    }
    assert.deepEqual(wide, {}, `${device}: every page fits the screen`);
    if (device === 'phone') {
      await page.evaluate(() => { location.hash = '#/trends'; });
      await settled(page, 'League trends');
      await page.locator('.fc-twin summary').first().click();
      await page.locator('.fc-twin .fc-table').first().waitFor();
      assert.deepEqual(await overflowing(page), [], 'an open chart table scrolls inside its card');
      await page.evaluate(() => { location.hash = '#/data'; });
      await settled(page, 'About the data');
      const small = await page.evaluate(() => [...document.querySelectorAll('.fc-nav a, .fc-tabs a, .fc-choice button, select')].filter((node) => node.offsetParent && node.getBoundingClientRect().height < 44).length);
      assert.equal(small, 0, 'navigation and controls keep a 44px touch height');
    }
    assert.deepEqual(errors, [], device);
    await context.close();
  }

  // The interaction pass runs under the production Content-Security-Policy.
  const policy = readFileSync('infra/nginx/snippets/aizanoi-static-security-headers.conf.example', 'utf8').match(/Content-Security-Policy "([^"]+)"/)[1];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/analytics/football/', async (route) => { const response = await route.fetch(); await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } }); });
  const page = await context.newPage();
  const blocked = [];
  page.on('console', (message) => { if (/Content Security Policy/i.test(message.text())) blocked.push(message.text()); });
  await page.goto(`${base}/analytics/football/`);
  await settled(page, 'Football centre');
  const box = page.getByRole('combobox', { name: 'Find a club or a league' });
  await box.fill('basaksehir');
  await page.getByRole('option', { name: /Başakşehir/ }).waitFor();
  await box.press('Enter');
  await settled(page, 'İstanbul Başakşehir');
  await page.goBack();
  await settled(page, 'Football centre');

  await page.goto(`${base}/analytics/football/#/league/T1/2023-24/table`);
  await settled(page, 'Süper Lig');
  const first = page.locator('.fc-table tbody tr').first();
  assert.match(await first.innerText(), /Galatasaray[\s\S]*102/);
  await page.getByRole('button', { name: 'Away' }).click();
  assert.match(await first.innerText(), /\t19\t/);
  await page.goto(`${base}/analytics/football/#/league/T1/2023-24/stats`);
  await page.getByRole('button', { name: 'Conceded' }).click();
  assert.equal(await page.locator('th[aria-sort]').getAttribute('aria-sort'), 'descending');

  await page.goto(`${base}/analytics/football/#/club/galatasaray`);
  await settled(page, 'Galatasaray');
  const chart = page.locator('.fc-plot svg').first();
  await chart.focus();
  await chart.press('ArrowLeft');
  await page.locator('.fc-tip').first().waitFor({ state: 'visible' });

  await page.goto(`${base}/analytics/football/#/compare/galatasaray/fenerbahce`);
  await settled(page, 'Galatasaray v Fenerbahçe');
  await page.locator(`a[href^="${DERBY}"]`).first().click();
  await page.locator('.fc-score .result').waitFor();
  await page.screenshot({ path: `${shots}/desktop-match.png`, fullPage: true });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(200);
  assert.deepEqual(await overflowing(page), [], 'match page fits the phone');
  const placed = await page.evaluate(() => {
    const box = (node) => node.getBoundingClientRect();
    const inOrder = (nodes) => nodes.every((node, index) => !index || (box(node).left >= box(nodes[index - 1]).right - 1 && Math.abs(box(node).top - box(nodes[index - 1]).top) < 12));
    const names = [...document.querySelectorAll('.fc-score h1 a')];
    return {
      names: inOrder(names) && names.every((node) => node.scrollWidth <= node.clientWidth + 1 || getComputedStyle(node).display === 'inline'),
      sides: inOrder([...document.querySelectorAll('.fc-versus > div')]),
      rows: [...document.querySelectorAll('.fc-duel-row')].every((row) => inOrder([...row.children].slice(0, 3))),
    };
  });
  assert.deepEqual(placed, { names: true, sides: true, rows: true }, 'the home side is on the left and each label sits between its two numbers');
  await page.screenshot({ path: `${shots}/phone-match.png`, fullPage: true });

  await page.goto(`${base}/analytics/football/#/club/does-not-exist`);
  await settled(page, 'Page not found');
  assert.deepEqual(blocked, [], 'nothing is blocked by the production CSP');
  await context.close();
});
