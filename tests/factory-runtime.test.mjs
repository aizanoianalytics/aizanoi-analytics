// Boots the real factory (engine, level, input, player, combat) in the stub DOM. Only what needs a GPU is replaced.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createWindow } from './fixtures/arcade-mini-dom.mjs';

const DIR = new URL('../frontend/arcade/factory/', import.meta.url);

async function boot({ query = '', reducedMotion = false } = {}) {
  const web = createWindow({ reducedMotion });
  const { window, document, clock } = web;
  const html = readFileSync(new URL('index.html', DIR), 'utf8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  for (const name of ['addEventListener', 'removeEventListener']) window[name] = window[name].bind(window);
  Object.assign(window, { URLSearchParams, screen: { width: 1280, height: 800 }, locks: 0 });
  window.location.search = `?noaudio=1&q=low${query}`;
  const view = document.querySelector('#view');
  document.pointerLockElement = null;
  view.requestPointerLock = () => { window.locks++; document.pointerLockElement = view; web.fire(document, 'pointerlockchange'); };
  document.exitPointerLock = () => { document.pointerLockElement = null; web.fire(document, 'pointerlockchange'); };
  const context = vm.createContext(window);
  const load = (file) => vm.runInContext(readFileSync(new URL(file, DIR), 'utf8'), context, { filename: file });
  for (const file of ['engine.js', 'vehicles.js', 'factory_interior.js']) load(file);
  const E = window.AZ_ENGINE, { THREE } = E;
  let loop = null;
  const material = () => new THREE.MeshStandardMaterial();
  window.AZ_ENGINE = {
    ...E,
    createRender: () => ({
      renderer: { domElement: view, capabilities: { getMaxAnisotropy: () => 1 }, setAnimationLoop(fn) { loop = fn; } },
      scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), viewCamera: new THREE.PerspectiveCamera(), post: {},
      setAtmosphere() {}, setQuality() {}, onLevelReady() {}, frame() {},
    }),
    createMaterials: () => ({ get: material, instanced: material, emissive: material, uniforms: {}, update() {} }),
    createGround: () => ({ update() {} }),
    createFX: () => ({ update() {} }),
    createWeapon: () => null,
    createEnemies: () => ({ list: [], clear() {}, update() {}, aliveCount: () => 0, spawn() {} }),
  };
  load('factory.js');
  for (let i = 0; !loop && i < 200; i++) { clock.advance(1); await new Promise((resolve) => { setImmediate(resolve); }); }
  assert.equal(window.__fatal, null); assert.ok(loop);
  const run = (seconds = 1 / 60) => { for (let i = Math.max(1, Math.round(seconds * 60)); i > 0; i--) { clock.advance(1000 / 60); loop(); } };
  const $ = (selector) => document.querySelector(selector);
  const press = (code, target = document.activeElement) => { const event = web.fire(target, 'keydown', { code }); web.fire(target, 'keyup', { code }); return event; };
  // A real mouse press and release: pointer events first, then the click.
  const mouse = (selector) => { const button = $(selector); web.fire(button, 'pointerdown'); button.focus(); web.fire(button, 'pointerup'); web.fire(button, 'click', { detail: 1 }); };
  return { ...web, G: window.__G, factory: window.__factory, run, press, mouse, $, THREE, view };
}

const land = (page) => { page.run(7); assert.equal(page.G.player.enabled, true, 'landed'); };

test('one press on Quality moves one step, and Battle Mode starts from the keyboard', async () => {
  const page = await boot(); const { $ } = page;
  assert.equal($('#mode-modal').hidden, false);
  assert.equal(page.document.activeElement.id, 'btn-start-tour', 'the dialog takes the focus');
  page.mouse('#btn-start-tour');
  assert.equal(page.factory.getMode(), 'tour'); assert.equal($('#mode-modal').hidden, true);
  assert.ok(page.document.activeElement === page.view, 'the scene has the keyboard');
  assert.equal(page.G.quality.name, 'low');
  page.mouse('#btn-quality'); assert.equal(page.G.quality.name, 'medium');
  assert.ok(page.document.activeElement === page.view, 'Space will jump, not press the button again');
  page.press('KeyG'); $('#btn-start-combat').focus();
  $('#btn-start-combat').click(); // what Enter does on a focused button
  assert.equal(page.factory.getMode(), 'combat'); assert.equal(page.window.locks, 1);
});

test('doors and terminals answer the touch USE button as well as the E key', async () => {
  const page = await boot({ query: '&mode=tour' }); const { $, G } = page;
  // Beside the interior sliding door.
  G.player.pos.set(17, 0.06, 1.5); page.run(0.2);
  const label = $('#prompt-text').textContent; assert.match(label, /\((Close|Open)\)/);
  page.press('KeyE'); page.run(0.1);
  const after = $('#prompt-text').textContent; assert.notEqual(after, label);
  page.fire(page.window, 'touchstart'); page.run(0.1);
  const use = $('.t-interact'); assert.ok(use.classList.contains('on'), 'the button is offered');
  const finger = { changedTouches: [{ identifier: 1, clientX: 0, clientY: 0 }] };
  page.fire(use, 'touchstart', finger); page.run(0.05); page.fire(use, 'touchend', finger); page.run(0.05);
  assert.equal($('#prompt-text').textContent, label);
});

test('the scene waits behind Help, and a lost mouse pauses a fight', async () => {
  const page = await boot({ query: '&mode=combat' }); const { $, G } = page;
  land(page); G.input.requestLock(); page.run(0.1);
  assert.equal($('#help-modal').hidden, true);
  page.document.exitPointerLock(); // the browser does this on Esc
  assert.equal($('#help-modal').hidden, false);
  const at = G.time.t, spot = G.player.pos.clone(), alive = G.enemies.aliveCount();
  page.run(3); assert.ok(G.time.t > at); assert.ok(G.player.pos.equals(spot)); assert.equal(G.enemies.aliveCount(), alive);
  page.press('KeyT'); assert.doesNotMatch($('#toast').textContent, /Atmosphere: Midday/, 'shortcuts rest');
  page.press('Escape'); page.run(0.1); assert.equal($('#help-modal').hidden, true, 'closed, and not reopened by the pause key');
  page.press('KeyP'); page.run(0.05); assert.equal($('#help-modal').hidden, false);
});

test('after a defeat the mode dialog leads back to the debrief, never to a frozen scene', async () => {
  const page = await boot({ query: '&mode=combat' }); const { $, G } = page;
  land(page); G.player.damage(1000, null); page.run(0.1);
  assert.equal($('#combat-over-modal').hidden, false); assert.equal(page.document.activeElement.id, 'btn-combat-retry');
  page.press('KeyG'); assert.equal($('#mode-modal').hidden, false); assert.equal($('#combat-over-modal').hidden, true);
  page.press('KeyG'); assert.equal($('#mode-modal').hidden, true); assert.equal($('#combat-over-modal').hidden, false);
  page.mouse('#btn-combat-retry'); assert.equal($('#combat-over-modal').hidden, true); page.run(7); assert.equal(G.player.alive, true);
});

test('troopers share their shapes and leave nothing behind', async () => {
  const page = await boot({ query: '&mode=combat' }); const { G, THREE } = page;
  const shapes = new Set(); let meshes = 0, disposed = 0;
  const troopers = [0, 1, 2].map((i) => G.enemies.spawn('cyborg', new THREE.Vector3(i * 3, 0, 40)));
  for (const en of troopers) {
    en.parts.grp.traverse((o) => { if (o.isMesh) { meshes++; shapes.add(o.geometry.uuid); } });
    en.parts.visorMat.addEventListener('dispose', () => disposed++);
  }
  assert.ok(meshes >= 150 && shapes.size <= 60, `${meshes} meshes, ${shapes.size} shapes`);
  G.enemies.clear();
  assert.equal(disposed, 3); assert.equal(G.enemies.list.length, 0);
});

test('an unchanged frame leaves the page alone', async () => {
  const page = await boot({ query: '&mode=tour' }); const { $, G } = page;
  G.player.pos.set(17, 0.06, 1.5); page.run(1);
  const nodes = ['#zone-name', '#coords-readout', '#compass-dir', '#prompt-text'].map((s) => $(s).firstChild);
  page.run(0.5);
  assert.ok(['#zone-name', '#coords-readout', '#compass-dir', '#prompt-text'].every((s, i) => $(s).firstChild === nodes[i]), 'live regions are not rewritten sixty times a second');
  const map = $('#minimap').getContext('2d'); const before = map.calls; page.run();
  assert.ok(map.calls - before < 20, `${map.calls - before} minimap calls in one frame`);
});

test('reduced motion switches the camera shake off', async () => {
  const page = await boot({ query: '&mode=combat', reducedMotion: true }); const { G } = page;
  land(page); page.run(3);
  const still = G.camera.rotation.z; G.player.addShake(1); page.run();
  assert.ok(Math.abs(G.camera.rotation.z - still) < 1e-4);
});

test('a whole battle can be won with the touch controls: three terminals, then the garage', async () => {
  const page = await boot({ query: '&mode=combat' }); const { $, G } = page;
  land(page); G.player.invulnerable = true;
  page.fire(page.window, 'touchstart'); page.run(0.1);
  const use = $('.t-interact'), finger = { changedTouches: [{ identifier: 1, clientX: 0, clientY: 0 }] };
  for (const [x, z] of [[11, -10.2], [9.2, 22.4], [23.2, -11.6]]) {
    G.player.pos.set(x, 0.06, z); G.player.vel.set(0, 0, 0); page.run(0.2);
    page.fire(use, 'touchstart', finger); page.run(0.05); page.fire(use, 'touchend', finger); page.run(4);
  }
  assert.equal($('#combat-objectives').textContent, '3 / 3'); assert.ok(G.enemies.aliveCount() > 0);
  G.player.pos.set(7.85, 0.04, 33.4); page.run(0.1);
  assert.equal($('#over-title').textContent, 'Extracted Safely'); assert.equal($('#combat-over-modal').hidden, false);
});
