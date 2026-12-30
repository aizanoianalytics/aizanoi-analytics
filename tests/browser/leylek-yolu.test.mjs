import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = (process.env.ANCIENT_WORLD_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const route = `${base}/arcade/leylek-yolu/?debug`;
const policy = readFileSync(
  new URL('../../infra/nginx/snippets/aizanoi-static-security-headers.conf.example', import.meta.url),
  'utf8',
).match(/Content-Security-Policy "([^"]+)"/)[1];
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
// The browser here draws in software, so pictures are kept small and light.
const light = { settings: { quality: 'low', music: 0, sound: 0 } };

async function open(options, fn, { save = light, url = route, ready = '.title' } = {}) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.LEYLEK_CHROMIUM || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block', ...options }),
      page = await context.newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.route(`${base}/**`, async (r) => {
      if (r.request().resourceType() !== 'document') return r.continue();
      const response = await r.fetch();
      await r.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
    });
    await page.addInitScript((s) => {
      if (!localStorage.getItem('leylek-yolu:v1')) localStorage.setItem('leylek-yolu:v1', JSON.stringify(s));
    }, save);
    await page.goto(url);
    if (ready) await page.waitForSelector(ready, { timeout: 60000 });
    await fn(page, context);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
const axeClean = async (page, label) => {
  const found = await page.evaluate(async () =>
    (await window.axe.run(document, { resultTypes: ['violations'] })).violations
      .filter((v) => ['serious', 'critical'].includes(v.impact))
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  );
  assert.deepEqual(found, [], label);
};
/** Flies the current leg to its end with the autopilot, without drawing. */
const finish = (page) =>
  page.evaluate(async () => {
    const { Pilot } = await import('./sim/pilot.js'),
      app = window.leylek,
      draw = app.scene.render;
    app.scene.render = () => {};
    app.pilot = new Pilot();
    for (let i = 0; i < 60 * 900 && app.mode === 'fly'; i++) app.frame(1 / 60);
    app.pilot = null;
    app.scene.render = draw;
    return app.flight.mode;
  });

test(
  'keyboard journey: title, briefing, flight, rest, arrival, advice, map and saved progress',
  { timeout: 170000 },
  async () => {
    await open({ viewport: { width: 800, height: 500 }, bypassCSP: true }, async (page) => {
      await page.addScriptTag({ path: axe });
      await axeClean(page, 'title');
      assert.equal(
        await page.evaluate(() => document.activeElement.classList.contains('primary')),
        true,
        'the first choice has focus',
      );
      await page.keyboard.press('Enter');
      await page.waitForSelector('.brief');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => window.leylek.mode === 'fly', null, { timeout: 60000 });
      await page.keyboard.down('ArrowRight');
      await page.waitForFunction(() => window.leylek.flight.yaw > 0.25, null, { timeout: 40000 });
      await page.keyboard.up('ArrowRight');
      await page.keyboard.press('e');
      await page.waitForFunction(() => window.leylek.flight.call > 0, null, { timeout: 20000 });
      await page.keyboard.press('Escape');
      await page.waitForSelector('.pause');
      const t = await page.evaluate(() => window.leylek.flight.time);
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => window.leylek.flight.time), t, 'time stands still at rest');
      await axeClean(page, 'pause');
      await page.keyboard.press('Escape');
      await page.waitForFunction((was) => window.leylek.flight.time > was, t, { timeout: 20000 });
      assert.equal(await finish(page), 'arrived');
      await page.waitForSelector('.result');
      await axeClean(page, 'result');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.perk');
      await axeClean(page, 'advice');
      assert.deepEqual(
        await page.evaluate(() => JSON.parse(localStorage.getItem('leylek-yolu:v1')).reached.uludag?.perks),
        [],
        'the next leg is already open while the advice is still unread',
      );
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.map', { timeout: 60000 });
      assert.equal(await page.locator('.stop:not(:disabled)').count(), 2);
      await axeClean(page, 'map');
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('leylek-yolu:v1')));
      assert.ok(saved.reached.uludag.flock > 4);
      assert.equal(saved.reached.uludag.perks.length, 1);
      assert.ok(saved.legs.uluabat.feathers >= 2);
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('az'))), [
        'leylek-yolu:v1',
      ]);
      await page.reload();
      await page.waitForSelector('.title', { timeout: 60000 });
      await page.click('.menu .primary');
      await page.waitForSelector('.map');
      assert.equal(await page.locator('.stop.here').innerText(), 'Uludağ');
    });
  },
);

test(
  'touch flight on a phone: drag to steer, hold to flap, no overflow in either orientation',
  { timeout: 120000 },
  async () => {
    await open(
      { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' },
      async (page, context) => {
        for (const size of [
          { width: 390, height: 844 },
          { width: 320, height: 568 },
          { width: 844, height: 390 },
        ]) {
          await page.setViewportSize(size);
          await page.waitForTimeout(200);
          const box = await page.evaluate(() => ({
            over: document.documentElement.scrollWidth - innerWidth,
            small: [...document.querySelectorAll('#screens button')].filter(
              (b) => b.getBoundingClientRect().height < 44,
            ).length,
          }));
          assert.deepEqual(box, { over: 0, small: 0 }, JSON.stringify(size));
        }
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await page.evaluate(() => window.leylek.scene.calm), true, 'reduced motion calms the camera');
        await page.tap('.menu .primary');
        await page.waitForSelector('.brief');
        await page.tap('.brief .primary');
        await page.waitForFunction(() => window.leylek.mode === 'fly', null, { timeout: 60000 });
        const cdp = await context.newCDPSession(page),
          touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
        await touch('touchStart', [{ x: 140, y: 500, id: 1 }]);
        await touch('touchMove', [{ x: 85, y: 500, id: 1 }]);
        await page.waitForFunction(() => window.leylek.flight.yaw < -0.2, null, { timeout: 40000 });
        const b = await page.locator('.is-flap').boundingBox();
        assert.ok(b.width >= 88 && b.x + b.width <= 390);
        await touch('touchStart', [
          { x: 85, y: 500, id: 1 },
          { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 2 },
        ]);
        await page.waitForFunction(() => window.leylek.flight.flap > 0.5, null, { timeout: 20000 });
        await touch('touchEnd', []);
        await page.waitForFunction(() => window.leylek.flight.flap < 0.2 && !window.leylek.input.pointer, null, {
          timeout: 20000,
        });
      },
    );
  },
);

test(
  'inside AizanoiOS the game opens from its icon, stops when minimised and leaves nothing behind',
  { timeout: 150000 },
  async () => {
    await open(
      { viewport: { width: 1280, height: 760 } },
      async (page) => {
        await page.click('.az-desktop-shortcut[data-app="leylek-yolu"]', { clickCount: 2 });
        await page.waitForSelector('.ly-app-frame', { timeout: 30000 });
        const game = async () => {
          for (let i = 0; i < 60; i++) {
            const f = page.frames().find((x) => x.url().includes('/arcade/leylek-yolu/'));
            if (f) return f;
            await page.waitForTimeout(250);
          }
          throw new Error('no game frame');
        };
        const frame = await game();
        await frame.waitForSelector('.title', { timeout: 60000 });
        await page.waitForTimeout(300);
        await page.keyboard.press('Enter');
        await frame.waitForSelector('.brief', { timeout: 15000 });
        await frame.evaluate(() => {
          window.drawn = 0;
          const p = WebGL2RenderingContext.prototype,
            d = p.drawArrays;
          p.drawArrays = function count(...a) {
            window.drawn++;
            return d.apply(this, a);
          };
        });
        const drawn = async (ms) => {
          const a = await frame.evaluate(() => window.drawn);
          await page.waitForTimeout(ms);
          return (await frame.evaluate(() => window.drawn)) - a;
        };
        await frame.waitForFunction(() => window.drawn > 0, null, { timeout: 20000 });
        await page.click('.az-window[data-app-id="leylek-yolu"] [data-action="minimize"]');
        await page.waitForTimeout(2500);
        assert.equal(await drawn(1200), 0, 'a minimised game draws nothing');
        await page.evaluate(() => window.AIZANOI_OS.openApp('leylek-yolu'));
        await frame.waitForFunction((was) => window.drawn > was, await frame.evaluate(() => window.drawn), {
          timeout: 20000,
        });
        await page.click('.az-window[data-app-id="leylek-yolu"] [data-action="close"]');
        await page.waitForFunction(
          () => !document.querySelector('.ly-app-frame, link[data-az-leylek-yolu-css]'),
          null,
          { timeout: 15000 },
        );
        assert.equal(page.frames().filter((x) => x.url().includes('/arcade/leylek-yolu/')).length, 0);
      },
      { url: `${base}/`, ready: '.az-desktop-shortcut[data-app="leylek-yolu"]:visible' },
    );
  },
);

test(
  'spring, the notebook, settings and the still camera open, read well and leave the way they came',
  { timeout: 150000 },
  async () => {
    const stops = ['uluabat', 'uludag', 'aizanoi', 'frig', 'tuzgolu', 'toros', 'korfez', 'nil'];
    const save = {
      ...light,
      reached: Object.fromEntries(stops.map((id) => [id, { flock: 20, perks: [] }])),
      legs: { nil: { feathers: 2, flock: 40, time: 300 } },
      finished: true,
    };
    await open(
      { viewport: { width: 800, height: 600 }, bypassCSP: true, acceptDownloads: true },
      async (page) => {
        await page.addScriptTag({ path: axe });
        await page.evaluate(() => {
          for (let i = 0; i < 7; i++) document.querySelector('.logo').click();
        });
        assert.equal(await page.evaluate(() => window.leylek.scene.look), 2, 'somebody knocked seven times');
        await page.click('text=Secret Notebook 1/9');
        await page.waitForSelector('.eggs .on');
        await axeClean(page, 'notebook');
        await page.keyboard.press('Escape');
        await page.click('text=Settings');
        await axeClean(page, 'settings');
        await page.uncheck('.set:has-text("Easy flying") input');
        await page.keyboard.press('Escape');
        await page.click('.menu .primary');
        await page.waitForSelector('.map');
        assert.equal(await page.locator('.stop').count(), 5);
        assert.equal(await page.locator('.stop.here').innerText(), 'Savanna');
        await axeClean(page, 'spring map');
        await page.click('.turn');
        assert.equal(await page.locator('.stop').count(), 8);
        await page.click('.turn');
        await page.click('.stop.here');
        await page.click('.brief .primary');
        await page.waitForFunction(() => window.leylek.mode === 'fly', null, { timeout: 60000 });
        assert.equal(await page.evaluate(() => window.leylek.state.settings.assist), false);
        await page.keyboard.press('Escape');
        await page.click('text=Take a photo');
        await page.waitForSelector('.photo');
        await axeClean(page, 'still camera');
        const yaw = await page.evaluate(() => window.leylek.scene.shot.yaw);
        await page.keyboard.press('ArrowLeft');
        assert.notEqual(await page.evaluate(() => window.leylek.scene.shot.yaw), yaw);
        const [card] = await Promise.all([
          page.waitForEvent('download', { timeout: 60000 }),
          page.click('text=Shoot'),
        ]);
        assert.equal(card.suggestedFilename(), 'leylek-yolu-savanna.png');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.pause');
        assert.equal(await page.evaluate(() => window.leylek.scene.shot), null);
      },
      { save },
    );
  },
);

test('a browser without WebGL 2 gets a plain explanation instead of a blank page', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.LEYLEK_CHROMIUM || undefined,
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage({ locale: 'tr-TR' });
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function without(kind, ...rest) {
        return kind === 'webgl2' ? null : get.call(this, kind, ...rest);
      };
    });
    await page.goto(route);
    await page.waitForSelector('.page', { timeout: 20000 });
    assert.match(await page.locator('.page').innerText(), /WebGL 2/);
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'tr');
  } finally {
    await browser.close();
  }
});
