import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173';
const shellPolicy = readFileSync(new URL('../../infra/nginx/snippets/aizanoi-static-security-headers.conf.example', import.meta.url), 'utf8')
  .match(/Content-Security-Policy "([^"]+)"/)[1];
const routePolicy = readFileSync(new URL('../../infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example', import.meta.url), 'utf8')
  .match(/Content-Security-Policy "([^"]+)"/)[1];
const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'];

for (const [name, viewport, launcher] of [
  ['desktop', { width: 1440, height: 900 }, '.az-desktop-shortcut[data-app="kasaba-arena"]:visible'],
  ['tablet', { width: 834, height: 1112 }, '.az-tablet-app[data-app="kasaba-arena"]:visible'],
  ['phone', { width: 390, height: 844 }, '.az-phone-app[data-app="kasaba-arena"]:visible'],
]) {
  test(`Kasaba Arena opens as an in-shell ${name} app, boots the framed cabinet and releases it on close`, { timeout: 240000 }, async () => {
    const browser = await chromium.launch({ headless: true, args: GL_ARGS });
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      // The CI static server has no loopback world API; its 404 report is the
      // documented offline signal, not a shell defect.
      const where = message.location()?.url || '';
      if (where.includes('/arcade/kasaba-arena/api/') && /404|Failed to load resource/.test(message.text())) return;
      errors.push(message.text());
    });
    try {
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(base).origin) { await route.abort(); return; }
        const response = await route.fetch();
        const policy = url.pathname.startsWith('/arcade/kasaba-arena/') ? routePolicy : shellPolicy;
        await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
      });
      await page.goto(`${base}/?kasaba-test=${Date.now()}`, { waitUntil: 'domcontentloaded' });
      await page.locator(launcher).click({ timeout: 30000 });
      const win = page.locator('.az-window[data-app-id="kasaba-arena"]:visible');
      await win.locator('iframe.ka-app-frame').waitFor({ state: 'visible', timeout: 30000 });
      assert.equal(await win.locator('.az-empty-state').count(), 0, 'shell placeholder must be replaced');
      assert.equal(await win.locator('iframe').count(), 1, 'the app owns exactly one frame');
      assert.equal(await win.locator('iframe').getAttribute('src'), '/arcade/kasaba-arena/');
      assert.match(await win.locator('iframe').getAttribute('allow'), /fullscreen/);
      const box = await win.locator('iframe').boundingBox();
      assert.ok(box.width >= 200 && box.height >= 150, `frame has no usable size: ${JSON.stringify(box)}`);
      const frame = page.frameLocator('.az-window[data-app-id="kasaba-arena"] iframe.ka-app-frame');
      await frame.locator('#glcanvas').waitFor({ state: 'attached', timeout: 120000 });
      assert.equal(await frame.locator('#glcanvas').count(), 1, 'the framed cabinet keeps its canvas');
      // The shared-world API is not present in the CI static server; the framed
      // document must still boot its shell and report that state truthfully.
      await frame.locator('#admin-open').waitFor({ state: 'visible', timeout: 60000 });
      // The 6 MB download is announced first; the state after it is what matters here.
      await frame.locator('#status').filter({ hasNotText: 'indiriliyor' }).waitFor({ state: 'attached', timeout: 120000 });
      assert.match(await frame.locator('#status').textContent(), /Bağlanıyor|Sunucuya bağlanılamadı|Oyun başlatılamadı/);
      await win.locator('a', { hasText: 'Full screen' }).waitFor({ state: 'visible' });
      assert.equal(await win.locator('a', { hasText: 'Full screen' }).getAttribute('href'), '/arcade/kasaba-arena/');
      await win.locator('[data-action="close"]').click();
      await page.waitForFunction(() => !document.querySelector('.az-window[data-app-id="kasaba-arena"]'), null, { timeout: 15000 });
      assert.equal(await page.locator('.az-window[data-app-id="kasaba-arena"]').count(), 0, 'closing must remove the framed app');
      assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    } finally {
      await Promise.race([context.unrouteAll({ behavior: 'ignoreErrors' }), new Promise((resolve) => { setTimeout(resolve, 2000); })]);
      await browser.close();
    }
  });
}
