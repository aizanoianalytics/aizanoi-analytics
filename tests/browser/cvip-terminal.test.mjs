import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, request } from 'playwright';
import { statSync } from 'node:fs';

const base = process.env.AIZANOI_PRODUCTION_BASE_URL || 'http://127.0.0.1:4173';
const password = process.env.CVIP_TERMINAL_PAGE_PASSWORD || 'aizanoi-ci-terminal-test';

test('CI Nginx fixture keeps temporary auth artifacts non-world-readable', { skip: !process.env.AIZANOI_PRODUCTION_BASE_URL }, () => {
  const port = new URL(base).port;
  for (const [label, suffix] of [['Basic Auth verifier', 'terminal.htpasswd'], ['page-lock verifier', 'terminal-lock-config.js']]) {
    const mode = statSync(`/tmp/aizanoi-production-${port}-${suffix}`).mode & 0o777;
    assert.ok([0o600, 0o640].includes(mode), `${label} should be 0600 or 0640, received ${mode.toString(8)}`);
  }
});

test('C-VIP Terminal requires per-visit unlock, serves Wasm under route CSP and renders the 3D scene', { timeout: 240000 }, async () => {
  const anonymous = await request.newContext();
  const denied = await anonymous.get(`${base}/arcade/cvip-terminal/`);
  assert.equal(denied.status(), 401, 'Nginx Basic Auth must protect the standalone route');
  await anonymous.dispose();

  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage']
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 640, height: 400 },
      serviceWorkers: 'block',
      httpCredentials: { username: 'aizanoi', password }
    });
    const page = await context.newPage();
    const errors = [];
    const violations = [];
    const wasmResponses = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('requestfailed', (request) => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
    page.on('response', (response) => {
      if (response.url().split('?')[0].endsWith('.wasm')) wasmResponses.push(response);
    });
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (event) => {
      window.__cvipViolations = [...(window.__cvipViolations || []), `${event.violatedDirective}:${event.blockedURI}`];
    }));

    const lockConfigResponse = page.waitForResponse((item) => item.url().endsWith('/arcade/cvip-terminal/lock-config.js'), { timeout: 15000 });
    const response = await page.goto(`${base}/arcade/cvip-terminal/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const verifierResponse = await lockConfigResponse;
    assert.equal(response?.status(), 200);
    assert.equal(verifierResponse.status(), 200, 'the authenticated lock verifier must load');
    assert.match(await verifierResponse.text(), /CVIP_TERMINAL_PASSWORD_SHA256 = "[0-9a-f]{64}"/);
    assert.equal(await page.locator('#terminal-password').count(), 1, 'every fresh visit starts behind the lock');
    assert.equal(wasmResponses.length, 0, 'the 3D application must not load before unlock');

    await page.locator('#terminal-password').fill('definitely-wrong-ci-password');
    await page.getByRole('button', { name: 'Terminali aç' }).click();
    await page.getByRole('alert').waitFor({ timeout: 5000 });
    assert.equal(await page.getByRole('alert').innerText(), 'Parola yanlış. Tekrar deneyin.');

    const wasm = page.waitForResponse((item) => item.url().split('?')[0].endsWith('.wasm'), { timeout: 120000 });
    await page.locator('#terminal-password').fill(password);
    await page.getByRole('button', { name: 'Terminali aç' }).click();
    const binary = await wasm;
    assert.equal(binary.status(), 200);
    assert.match(binary.headers()['content-type'] || '', /^application\/wasm(?:;|$)/i);
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 120000 });
    const dogAsset = await page.evaluate(async () => {
      const response = await fetch('./karakter/kopek.json');
      const model = await response.json();
      return { status: response.status, contentType: response.headers.get('content-type') || '', hasModel: !!model && typeof model === 'object' && Object.keys(model).length > 0 };
    });
    assert.equal(dogAsset.status, 200, JSON.stringify(dogAsset));
    assert.match(dogAsset.contentType, /^application\/json(?:;|$)/i);
    assert.equal(dogAsset.hasModel, true, JSON.stringify(dogAsset));
    await page.waitForTimeout(1500);

    const state = await page.evaluate(() => ({
      locked: !!document.querySelector('#terminal-password'),
      canvases: document.querySelectorAll('canvas').length,
      violations: window.__cvipViolations || []
    }));
    assert.equal(state.locked, false, JSON.stringify(state));
    assert.ok(state.canvases > 0, JSON.stringify(state));
    assert.deepEqual(state.violations, [], JSON.stringify(state));
    const customerButton = page.getByRole('button', { name: 'Müşteri ol' });
    await customerButton.waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Müşteri ol' && !button.disabled), { timeout: 30000 });
    const buttonBox = await customerButton.boundingBox();
    assert.ok(buttonBox, 'customer-role button must have a clickable rectangle');
    const clickPoint = { x: buttonBox.x + buttonBox.width / 2, y: buttonBox.y + buttonBox.height / 2 };
    const hitTarget = await page.evaluate(({ x, y }) => {
      const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'Müşteri ol');
      const hit = document.elementFromPoint(x, y);
      return !!button && !!hit && (hit === button || button.contains(hit));
    }, clickPoint);
    assert.equal(hitTarget, true, 'the visible customer-role control must be the actual hit target');
    // Use real pointer input at the proved hit point; locator.click can stall on this animated WebGL shell.
    await page.mouse.click(clickPoint.x, clickPoint.y);
    await page.getByRole('button', { name: 'Çık' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('img', { name: /^Aşama 1/ }).waitFor({ state: 'visible', timeout: 10000 });
    assert.deepEqual(errors, [], JSON.stringify(errors));
    assert.deepEqual(await page.evaluate(() => window.__cvipViolations || []), [], 'customer-role flow must remain CSP-clean');

    const screenshot = process.env.CVIP_TERMINAL_SCREENSHOT_PATH;
    if (screenshot) await page.screenshot({ path: screenshot, fullPage: false, timeout: 90000 });

    await page.close();
    const revisit = await context.newPage();
    const revisitResponse = await revisit.goto(`${base}/arcade/cvip-terminal/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    assert.equal(revisitResponse?.status(), 200);
    await revisit.locator('#terminal-password').waitFor({ state: 'visible', timeout: 10000 });
  } finally {
    await browser.close();
  }
});
