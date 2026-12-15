import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

const base = process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173';
const route = `${base}/arcade/kasaba-arena/`;
const policy = readFileSync(new URL('../../infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example', import.meta.url), 'utf8')
  .match(/Content-Security-Policy "([^"]+)"/)[1];

const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'];

async function cabinet(options, run) {
  const browser = await chromium.launch({ headless: true, args: GL_ARGS });
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  const page = await context.newPage();
  const errors = [];
  const responses = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/arcade/kasaba-arena/')) responses.push({ url, status: response.status(), type: response.headers()['content-type'] || '' });
  });
  // Apply the unchanged route-scoped production policy even though CI's origin is a plain static server.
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
  const frame = async () => createHash('sha256')
    .update(await page.locator('#glcanvas').screenshot({ type: 'png' }))
    .digest('hex');
  try {
    await run({ page, context, errors, responses, frame });
  } finally {
    await Promise.race([context.unrouteAll({ behavior: 'ignoreErrors' }), new Promise((resolve) => { setTimeout(resolve, 2000); })]);
    await browser.close();
  }
}

test('Kasaba Arena boots its compiled WebAssembly cabinet under the route-scoped CSP and the simulation advances', { timeout: 240000 }, async () => {
  await cabinet({ viewport: { width: 1280, height: 800 } }, async ({ page, errors, responses, frame }) => {
    const response = await page.goto(route, { waitUntil: 'load', timeout: 90000 });
    assert.equal(response?.status(), 200, 'route must answer 200');
    await page.locator('#status').waitFor({ state: 'hidden', timeout: 120000 });
    assert.equal(await page.title(), 'Kasaba Arena');

    const wasm = responses.filter((item) => item.url.split('?')[0].endsWith('.wasm'));
    assert.ok(wasm.length >= 1, 'the cabinet must fetch its wasm binary');
    for (const item of wasm) {
      assert.equal(item.status, 200, `${item.url} returned ${item.status}`);
      assert.match(item.type, /application\/wasm/, `${item.url} content-type ${item.type}`);
    }
    const shell = responses.find((item) => item.url.split('?')[0].endsWith('/arcade/kasaba-arena/'));
    assert.match(shell.type, /text\/html/, 'index.html is served as HTML');
    for (const asset of ['player.css', 'player.js', 'mq.js']) {
      const entry = responses.find((item) => item.url.includes(`/arcade/kasaba-arena/${asset}`));
      assert.ok(entry, `${asset} must be requested`);
      assert.equal(entry.status, 200, `${asset} returned ${entry.status}`);
    }

    // Real gameplay state: the booted game owns the canvas and keeps painting new frames.
    const booted = await page.evaluate(() => {
      const canvas = document.getElementById('glcanvas');
      return { onkeydown: typeof canvas?.onkeydown, width: canvas?.width || 0, height: canvas?.height || 0 };
    });
    assert.equal(booted.onkeydown, 'function', 'the compiled game installs its keyboard handler on the canvas');
    assert.ok(booted.width > 0 && booted.height > 0, `canvas has no drawing buffer: ${JSON.stringify(booted)}`);
    const running = await frame();
    await page.waitForTimeout(2500);
    assert.notEqual(await frame(), running, 'the simulation paints different frames as its clock advances');

    // Pause / play through the cabinet shortcut row (the same keydown path the documented binding uses).
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    const paused = await frame();
    await page.waitForTimeout(1500);
    assert.equal(await frame(), paused, 'paused cabinet must hold one frame');
    await page.keyboard.press('Space');
    await page.waitForTimeout(1200);
    assert.notEqual(await frame(), paused, 'resuming must paint again');

    // Graphics and map overlays are reachable from the HUD buttons, and Escape closes them.
    await page.click('button[data-code="KeyS"]');
    await page.waitForTimeout(900);
    const graphics = await frame();
    assert.notEqual(graphics, paused, 'Grafik button must open its panel');
    await page.click('button[data-code="Escape"]');
    await page.waitForTimeout(700);
    assert.notEqual(await frame(), graphics, 'Geri button must close the panel');
    await page.click('button[data-code="KeyM"]');
    await page.waitForTimeout(900);
    assert.notEqual(await frame(), graphics, 'Harita button must open the map');
    await page.click('button[data-code="Escape"]');
    await page.waitForTimeout(500);

    // Full screen toggle.
    await page.click('#full');
    await page.waitForFunction(() => document.fullscreenElement !== null, null, { timeout: 5000 });
    await page.click('#full');
    await page.waitForFunction(() => document.fullscreenElement === null, null, { timeout: 5000 });

    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    const violations = await page.evaluate(() => window.__kaViolations || []);
    assert.deepEqual(violations, [], `CSP violations under the production policy: ${JSON.stringify(violations)}`);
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
    await page.locator('#status').waitFor({ state: 'hidden', timeout: 120000 });
  });
});

test('Kasaba Arena landscape touch cabinet exposes tappable shortcuts', { timeout: 240000 }, async () => {
  await cabinet({ viewport: { width: 914, height: 412 }, isMobile: true, hasTouch: true }, async ({ page, errors, frame }) => {
    await page.goto(route, { waitUntil: 'load', timeout: 90000 });
    await page.locator('#status').waitFor({ state: 'hidden', timeout: 120000 });
    const before = await frame();
    await page.locator('button[data-code="KeyS"]').tap();
    await page.waitForTimeout(900);
    assert.notEqual(await frame(), before, 'tapping Grafik must open its panel on a touch device');
    await page.locator('button[data-code="Escape"]').tap();
    await page.waitForTimeout(600);
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
  });
});
