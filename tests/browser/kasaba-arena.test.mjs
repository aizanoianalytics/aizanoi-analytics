import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173';
const route = `${base}/arcade/kasaba-arena/`;
const policy = readFileSync(new URL('../../infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example', import.meta.url), 'utf8')
  .match(/Content-Security-Policy "([^"]+)"/)[1];
const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'];

// CI serves the frontend from a plain static server: the loopback world API is
// not present there. These cases therefore prove the cabinet's static delivery,
// wasm compilation under the route-scoped CSP and a truthful offline report.
// The shared-world round trip (checkpoint, login, admin command) is verified
// against the live host and recorded in docs/KASABA_ARENA_V2.md.
async function cabinet(options, run) {
  const browser = await chromium.launch({ headless: true, args: GL_ARGS });
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  const page = await context.newPage();
  const pageErrors = [];
  const requests = [];
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/arcade/kasaba-arena/')) {
      requests.push({ url, status: response.status(), type: response.headers()['content-type'] || '' });
    }
  });
  await context.route('**/*', async (routeHandler) => {
    const url = new URL(routeHandler.request().url());
    if (url.origin !== new URL(base).origin) { await routeHandler.abort(); return; }
    const response = await routeHandler.fetch();
    if (url.pathname.startsWith('/arcade/kasaba-arena/')) {
      await routeHandler.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
    } else {
      await routeHandler.fulfill({ response });
    }
  });
  await page.addInitScript(() => {
    window.__kaViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__kaViolations.push({ directive: event.violatedDirective, blocked: event.blockedURI });
    });
  });
  try {
    await run({ page, pageErrors, requests });
  } finally {
    await Promise.race([context.unrouteAll({ behavior: 'ignoreErrors' }), new Promise((resolve) => { setTimeout(resolve, 2000); })]);
    await browser.close();
  }
}

test('Kasaba Arena serves its five files and compiles the WebAssembly module under the route-scoped CSP', { timeout: 240000 }, async () => {
  await cabinet({ viewport: { width: 1280, height: 800 } }, async ({ page, pageErrors, requests }) => {
    // Listen before opening the page: on a fast run the module arrives before `load`.
    const wasmServed = page.waitForResponse((item) => item.url().split('?')[0].endsWith('/arcade/kasaba-arena/kb-view.wasm'), { timeout: 90000 });
    wasmServed.catch(() => {});
    const response = await page.goto(route, { waitUntil: 'load', timeout: 90000 });
    assert.equal(response?.status(), 200, 'route must answer 200');
    assert.equal(await page.title(), 'Kasaba Arena');
    await wasmServed;

    for (const asset of ['player.css', 'player.js', 'mq.js', 'kb-view.wasm']) {
      const hit = requests.find((item) => item.url.includes(`/arcade/kasaba-arena/${asset}`));
      assert.ok(hit, `${asset} must be requested`);
      assert.equal(hit.status, 200, `${asset} returned ${hit.status}`);
    }
    const wasm = requests.find((item) => item.url.split('?')[0].endsWith('kb-view.wasm'));
    assert.match(wasm.type, /application\/wasm/, `.wasm must be served as application/wasm (got ${wasm.type})`);
    const shell = requests.find((item) => item.url.split('?')[0].endsWith('/arcade/kasaba-arena/'));
    assert.match(shell.type, /text\/html/);

    // The module really instantiates: mq.js publishes the wasm exports and the
    // view installs its canvas keyboard handler under the production CSP.
    await page.waitForFunction(
      () => window.wasm_exports && typeof window.wasm_exports.kb_state_apply === 'function',
      null,
      { timeout: 120000 },
    );
    const state = await page.evaluate(() => ({
      apply: typeof window.wasm_exports.kb_state_apply,
      alloc: typeof window.wasm_exports.kb_state_alloc,
      keydown: typeof document.getElementById('glcanvas')?.onkeydown,
    }));
    assert.deepEqual(state, { apply: 'function', alloc: 'function', keydown: 'function' });

    const violations = await page.evaluate(() => window.__kaViolations || []);
    assert.deepEqual(violations, [], `CSP violations under the production policy: ${JSON.stringify(violations)}`);
    assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
  });
});

test('without the world API the cabinet reports the missing server instead of faking a town', { timeout: 180000 }, async () => {
  await cabinet({ viewport: { width: 1280, height: 800 } }, async ({ page, pageErrors, requests }) => {
    await page.goto(route, { waitUntil: 'load', timeout: 90000 });
    await page.waitForFunction(
      () => /Sunucuya bağlanılamadı|Oyun başlatılamadı/.test(document.getElementById('status')?.textContent || ''),
      null,
      { timeout: 90000 },
    );
    const status = await page.locator('#status').textContent();
    assert.match(status, /Sunucuya bağlanılamadı|Oyun başlatılamadı/, `unexpected status: ${status}`);
    assert.equal(await page.locator('#status').isVisible(), true, 'the connection state stays visible');
    // The client must reach for its own same-origin API and nothing else.
    const api = requests.filter((item) => item.url.includes('/arcade/kasaba-arena/api/'));
    assert.ok(api.length >= 1, 'player.js must poll ./api/state');
    assert.ok(api.every((item) => item.url.startsWith(route)), 'API calls stay same-origin under the route');
    assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
  });
});

test('the admin dialog opens, exposes the weather presets and refuses a password without a server', { timeout: 180000 }, async () => {
  await cabinet({ viewport: { width: 1280, height: 800 } }, async ({ page }) => {
    await page.goto(route, { waitUntil: 'load', timeout: 90000 });
    await page.locator('#admin-open').click();
    const dialog = page.locator('#admin');
    assert.equal(await dialog.evaluate((el) => el.open), true, 'Yönetim opens a modal dialog');
    assert.equal(await dialog.locator('[data-preset]').count(), 7, 'seven weather presets');
    assert.equal(await dialog.locator('#admin-login-form').isVisible(), true);
    await page.locator('#admin-password').fill('not-the-password');
    await page.locator('#admin-login-form button[type="submit"]').click();
    await page.waitForFunction(
      () => (document.getElementById('admin-login-status')?.textContent || '').length > 0,
      null,
      { timeout: 30000 },
    );
    assert.equal(await dialog.locator('#admin-panel').isVisible(), false, 'a refused login must not reveal the panel');
    assert.equal(await page.locator('#admin-password').inputValue(), '', 'the password field is cleared after the attempt');
    await page.locator('#admin-close').click();
    assert.equal(await dialog.evaluate((el) => el.open), false);
  });
});

test('Kasaba Arena keeps route hygiene: trailing-slash redirect, 404 for a missing asset and no HTML served in place of the binary', async () => {
  await cabinet({ viewport: { width: 1024, height: 768 } }, async ({ page }) => {
    const redirect = await page.request.get(`${base}/arcade/kasaba-arena`, { maxRedirects: 0 });
    assert.equal(redirect.status(), 301, `slash-less request returned ${redirect.status()}`);
    const target = new URL(redirect.headers().location, base);
    assert.equal(target.pathname, '/arcade/kasaba-arena/', 'slash-less request must redirect to the directory form');

    // Under the production-like Nginx fixture the route must carry its own policy.
    const direct = await page.request.get(route, { maxRedirects: 0 });
    const served = direct.headers()['content-security-policy'];
    if (served) {
      assert.match(served, /script-src 'self' 'wasm-unsafe-eval'/, 'served policy must allow WebAssembly compilation on this route');
      assert.doesNotMatch(served, /'unsafe-eval'|'unsafe-inline'/, `served policy widened: ${served}`);
      const binary = await page.request.get(`${base}/arcade/kasaba-arena/kb-view.wasm`);
      assert.match(binary.headers()['content-type'] || '', /application\/wasm/);
      assert.equal(binary.headers()['x-content-type-options'], 'nosniff', 'route must keep the hardened header set');
      const api = await page.request.get(`${base}/arcade/kasaba-arena/api/state`, { maxRedirects: 0 });
      assert.notEqual(api.status(), 200, 'without a backend the API path must not be served as static content');
      assert.doesNotMatch(api.headers()['content-type'] || '', /text\/html/, 'the API path must never fall back to the SPA shell');
    }

    const missing = await page.request.get(`${base}/arcade/kasaba-arena/missing-asset.wasm`, { maxRedirects: 0 });
    assert.equal(missing.status(), 404, `missing wasm asset returned ${missing.status()}`);
    assert.doesNotMatch(missing.headers()['content-type'] || '', /application\/wasm/, 'missing asset must not claim to be wasm');
  });
});

test('Arcade catalog card opens the cabinet on the same origin', { timeout: 120000 }, async () => {
  await cabinet({ viewport: { width: 1280, height: 800 } }, async ({ page }) => {
    await page.goto(`${base}/arcade/`, { waitUntil: 'load' });
    const card = page.locator('article.card', { has: page.locator('h2', { hasText: 'Kasaba Arena' }) });
    assert.equal(await card.count(), 1, 'Arcade landing must carry exactly one Kasaba Arena card');
    const link = card.locator('a', { hasText: 'Play' });
    assert.equal(await link.getAttribute('href'), '/arcade/kasaba-arena/');
    assert.equal(await card.locator('a', { hasText: 'Open app' }).getAttribute('href'), '/?app=kasaba-arena');
    await link.click();
    await page.waitForURL('**/arcade/kasaba-arena/', { timeout: 30000 });
    await page.locator('#glcanvas').waitFor({ state: 'attached', timeout: 60000 });
    await page.locator('#admin-open').waitFor({ state: 'visible', timeout: 60000 });
  });
});
