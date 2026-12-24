// The world as a desktop visitor uses it: the real page, bootstrap, engine and
// models, run in Node by tests/fixtures/world-runtime-harness.mjs. One world is
// shared by the whole file, so the order of these tests is the order of a visit.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../frontend/worlds/shared/vendor/three.module.js';
import { enterWorld } from './fixtures/world-runtime-harness.mjs';
import { compactAizanoiLayout, TELEPORTS, TOUR_STOPS } from '../frontend/worlds/aizanoi-225/js/city-data.js';
import { STEP_UP_MAX } from '../frontend/worlds/shared/engine/collision.js';

const { BUILDINGS, WATERS, BOUNDS, LAYOUT } = compactAizanoiLayout();
const byId = new Map(BUILDINGS.map((b) => [b.id, b]));

const b = await enterWorld({ skipIntro: false });
const world = globalThis.__WORLD_DEBUG__;
const { collision, camera } = world;
after(() => setImmediate(() => process.exit()));

const eye = () => ({ ...world.player });
const foot = () => world.player.y - 1.7;
/** Unit vector the camera looks along, seen from above. */
const heading = () => { const v = camera.getWorldDirection(new THREE.Vector3()); return { x: v.x, z: v.z }; };
const hold = (code, key, frames) => { b.key('keydown', code, key); b.frames(frames); b.key('keyup', code, key); b.frames(2); };
/** Stand somewhere, looking along yaw (0 = north). */
function stand(x, z, yaw = 0) {
  world.teleport('temple');
  collision.settle();
  const place = { x, y: collision.getGroundLevel(x, z) + 1.7, z };
  camera.position.copy(place);
  camera.rotation.set(0, yaw, 0, 'YXZ');
  world.place(place);
  b.frames(2);
}

test('Enter leads into the flyover, which ends exactly where the visitor stands', () => {
  assert.ok(b.el('intro-modal').classList.contains('hidden'), 'the entry card must be gone');
  assert.equal(world.player.controlsEnabled, false);
  b.frames(2);
  const heights = [];
  for (let i = 0; i < 449; i++) {
    b.frames(1);
    const p = eye();
    heights.push(p.y);
    // The camera may not pass through anything on the way.
    assert.ok(!(p.y > 1.9 && p.y < 11 && collision.isBlocked(p.x, p.z, p.y - 1.7)),
      `the flyover runs through a building at (${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)})`);
    assert.ok(p.x > BOUNDS.minX && p.x < BOUNDS.maxX && p.z > BOUNDS.minZ && p.z < BOUNDS.maxZ, 'the flyover leaves the world');
  }
  const last = eye();
  b.frames(30);
  assert.equal(world.player.controlsEnabled, true);
  assert.ok(Math.max(...heights) > 40, 'it must be a flyover');
  // Focus used to fall on the first button of the page: the one that leaves.
  assert.equal(document.activeElement, b.el('viewport'));
  const now = eye();
  assert.ok(Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) < 0.6, 'the landing must not jump');
  const temple = byId.get('temple');
  const h = heading();
  const toTemple = Math.hypot(temple.x - now.x, temple.z - now.z);
  assert.ok((h.x * (temple.x - now.x) + h.z * (temple.z - now.z)) / toTemple > 0.99, 'the first view is the temple');
});

test('W walks the way the visitor looks, and stops when released', () => {
  const from = eye();
  const h = heading();
  hold('KeyW', 'w', 30);
  const to = eye();
  const moved = Math.hypot(to.x - from.x, to.z - from.z);
  assert.ok(moved > 8 && moved < 20, `half a second of walking moved ${moved.toFixed(1)}`);
  assert.ok(((to.x - from.x) * h.x + (to.z - from.z) * h.z) / moved > 0.99);
  b.frames(30);
  assert.ok(Math.hypot(eye().x - to.x, eye().z - to.z) < 0.01, 'still walking after the key was released');
});

test('two keys walk diagonally at the same speed, and arrows turn', () => {
  stand(-70, 100);
  let from = eye();
  hold('KeyW', 'w', 30);
  const straight = Math.hypot(eye().x - from.x, eye().z - from.z);
  stand(-70, 100);
  from = eye();
  b.key('keydown', 'KeyW', 'w');
  hold('KeyD', 'd', 30);
  b.key('keyup', 'KeyW', 'w');
  const diagonal = Math.hypot(eye().x - from.x, eye().z - from.z);
  assert.ok(Math.abs(diagonal / straight - 1) < 0.15, `diagonal ${diagonal.toFixed(1)} vs straight ${straight.toFixed(1)}`);
  stand(-70, 100, 0);
  hold('ArrowLeft', 'ArrowLeft', 30);
  const h = heading();
  assert.ok(h.x < -0.5, 'left arrow must turn towards the west when facing north');
});

test('keys follow the finger, not the printed letter, and shortcuts are not keys', () => {
  stand(-70, 100);
  // Turkish F keyboard: the key right of S prints "e". It must walk, not inspect.
  hold('KeyD', 'e', 10);
  assert.ok(eye().x > -69, 'the D position must strafe right on every layout');
  assert.ok(b.el('info-card').classList.contains('hidden'), 'walking right must not open the inspector');
  // Cmd+S: macOS never reports the release of S.
  const from = eye();
  b.key('keydown', 'KeyS', 's', { metaKey: true });
  b.frames(30);
  assert.ok(Math.hypot(eye().x - from.x, eye().z - from.z) < 0.01, 'a browser shortcut walked the visitor away');
});

test('losing the window or the tab lets go of every key', () => {
  for (const lose of [
    () => b.fire(window, 'blur'),
    () => { document.hidden = true; b.fire(document, 'visibilitychange'); document.hidden = false; },
  ]) {
    stand(-70, 100);
    b.key('keydown', 'KeyW', 'w');
    b.frames(5);
    lose();
    const from = eye();
    b.frames(30);
    assert.ok(Math.hypot(eye().x - from.x, eye().z - from.z) < 0.01, 'walked on alone after focus loss');
    b.key('keyup', 'KeyW', 'w');
  }
});

test('a dialog has the floor: no walking behind it, and Escape or its backdrop closes it', () => {
  stand(-70, 100);
  b.el('viewport').click();
  assert.equal(document.pointerLockElement, b.el('viewport'));
  b.key('keydown', 'KeyW', 'w');
  b.el('btn-sources').click();
  assert.equal(document.pointerLockElement, null, 'the dialog needs the mouse');
  const from = eye();
  b.frames(20);
  hold('KeyW', 'w', 20);
  assert.ok(Math.hypot(eye().x - from.x, eye().z - from.z) < 0.01, 'the visitor walked behind the dialog');
  assert.ok(b.el('research-modal').contains(document.activeElement), 'focus must move into the dialog');
  assert.equal(b.document.querySelector('.hud-top').inert, true);

  b.key('keydown', 'Escape', 'Escape');
  assert.ok(b.el('research-modal').classList.contains('hidden'));
  assert.deepEqual(b.navigations, [], 'closing a dialog must not leave the world');
  b.el('btn-teleport').click();
  b.fire(b.el('teleport-menu'), 'pointerdown');
  assert.ok(b.el('teleport-menu').classList.contains('hidden'), 'a tap beside the dialog must close it');
  assert.equal(b.document.querySelector('.hud-top').inert, false, 'the HUD must be usable again');
});

test('Space presses the focused button instead of being swallowed by jump', () => {
  b.el('btn-map').focus();
  const before = b.el('btn-map').getAttribute('aria-pressed');
  b.key('keydown', 'Space', ' ');
  b.key('keyup', 'Space', ' ');
  assert.notEqual(b.el('btn-map').getAttribute('aria-pressed'), before);
  b.el('btn-map').click();
  document.activeElement = document.body;
  stand(-70, 100);
  b.key('keydown', 'Space', ' ');
  b.frames(6);
  assert.ok(foot() > 0.5, 'Space must still jump when nothing is focused');
  b.key('keyup', 'Space', ' ');
  b.frames(90);
  assert.ok(Math.abs(foot()) < 1e-6);
});

test('fast travel sets the visitor down in the open, facing the monument', () => {
  for (const { id } of TELEPORTS) {
    assert.equal(world.teleport(id), true);
    b.frames(3);
    const p = eye();
    assert.ok(!collision.isBlocked(p.x, p.z, p.y - 1.7), `${id}: set down inside something`);
    assert.ok(!collision.inRiver(p.x, p.z) || foot() > 0, `${id}: set down in the river`);
    const target = byId.get(id);
    const h = heading();
    const d = Math.hypot(target.x - p.x, target.z - p.z);
    if (d > 6) assert.ok((h.x * (target.x - p.x) + h.z * (target.z - p.z)) / d > 0.9, `${id}: facing away from it`);
    // And never boxed in: at least three of eight directions are walkable.
    let ways = 0;
    for (let i = 0; i < 8; i++) {
      const at = { position: new THREE.Vector3(p.x, p.y, p.z) };
      const step = new THREE.Vector3(Math.sin(i * Math.PI / 4) * 0.4, 0, Math.cos(i * Math.PI / 4) * 0.4);
      for (let k = 0; k < 10; k++) collision.moveAndSlide(at.position, step, 1 / 60);
      if (Math.hypot(at.position.x - p.x, at.position.z - p.z) > 3) ways += 1;
    }
    assert.ok(ways >= 3, `${id}: only ${ways} of 8 directions lead anywhere`);
  }
});

test('what blocks is what is drawn', () => {
  // Stand-ins for the old hand-typed boxes, which lay beside the buildings.
  const temple = byId.get('temple');
  assert.ok(collision.isBlocked(temple.x, temple.z, 0.8), 'the cella is solid');
  assert.ok(!collision.isBlocked(temple.x + 4, temple.z + temple.d / 2 + 2.5, 0), 'there was an invisible wall south of the temple');
  const bath = byId.get('greatbath');
  assert.ok(collision.isBlocked(bath.x, bath.z, 0), 'the bath hall could be walked through');
  const stadium = byId.get('stadium');
  assert.ok(!collision.isBlocked(stadium.x, stadium.z, 0), 'the track is open');
  assert.ok(collision.isBlocked(stadium.x + 6.6, stadium.z, 0), 'its stands are not');
  const theatre = byId.get('theatre');
  assert.ok(collision.isBlocked(theatre.x, theatre.z + 16 * 0.39, 0), 'the stage building is solid');
});

test('every step is walked up: temple, bridges, theatre seats', () => {
  const temple = byId.get('temple');
  stand(temple.x, temple.z + temple.d / 2 + 2, 0);
  hold('KeyW', 'w', 12);
  b.frames(20);
  assert.ok(foot() > 0.6, `the temple steps were not climbed (${foot().toFixed(2)})`);

  // Over the bridge, bank to bank, on the deck and never through the water.
  for (const id of ['bridge2', 'bridge3']) {
    const bridge = byId.get(id);
    const p = new THREE.Vector3(bridge.x - 16, 1.7, bridge.z);
    collision.settle();
    let highest = 0;
    for (let i = 0; i < 400; i++) {
      const before = p.y;
      collision.moveAndSlide(p, new THREE.Vector3(0.12, 0, 0), 1 / 60);
      assert.ok(Math.abs(p.y - before) <= STEP_UP_MAX + 0.2, `${id}: thrown ${(p.y - before).toFixed(2)} at once`);
      if (collision.inRiver(p.x, p.z)) assert.ok(p.y - 1.7 > 1.8, `${id}: crossed through the water`);
      highest = Math.max(highest, p.y - 1.7);
    }
    assert.ok(p.x > bridge.x + 12, `${id}: stopped at ${(p.x - bridge.x).toFixed(1)} from its middle`);
    assert.ok(highest > 2.2 && highest < 2.6, `${id}: deck height ${highest.toFixed(2)}`);
    // The parapet holds.
    const q = new THREE.Vector3(bridge.x, highest + 1.7, bridge.z);
    collision.settle();
    for (let i = 0; i < 60; i++) collision.moveAndSlide(q, new THREE.Vector3(0, 0, 0.2), 1 / 60);
    assert.ok(Math.abs(q.z - bridge.z) < 1.2, `${id}: walked off the bridge through its parapet`);
  }
});

test('the eyes glide over steps the feet take at once', () => {
  const temple = byId.get('temple');
  stand(temple.x, temple.z + temple.d / 2 + 2, 0);
  let jolt = 0;
  b.key('keydown', 'KeyW', 'w');
  for (let i = 0; i < 20; i++) { const y = eye().y; b.frames(1); jolt = Math.max(jolt, Math.abs(eye().y - y)); }
  b.key('keyup', 'KeyW', 'w');
  b.frames(40);
  assert.ok(jolt < 0.2, `the picture jumped ${jolt.toFixed(2)} in one frame`);
  assert.ok(Math.abs(foot() - 0.78) < 0.02, `ended at ${foot().toFixed(2)}`);
});

test('the river is waded, not walked on, and can always be left', () => {
  const river = WATERS[0];
  const mid = river.points[2];
  const p = new THREE.Vector3(mid.x, 1.7, 8);
  p.x = river.points[2].x + (river.points[1].x - river.points[2].x) * ((8 - river.points[2].z) / (river.points[1].z - river.points[2].z));
  p.x = 24.4;
  collision.settle();
  collision.moveAndSlide(p, new THREE.Vector3(), 1 / 60);
  assert.ok(p.y - 1.7 < -0.3, `standing on the water at ${(p.y - 1.7).toFixed(2)}`);
  for (let i = 0; i < 120; i++) collision.moveAndSlide(p, new THREE.Vector3(0.2, 0, 0), 1 / 60);
  assert.ok(Math.abs(p.y - 1.7) < 0.01 && !collision.inRiver(p.x, p.z), 'the east bank must be climbable');
});

test('a random walk of ten minutes never gets stuck, falls out or sinks', () => {
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const p = new THREE.Vector3(-31, 1.7, 40);
  collision.settle();
  let angle = 0;
  let stuck = 0;
  let anchor = p.clone();
  const step = new THREE.Vector3();
  for (let i = 0; i < 36000; i++) {
    if (i % 40 === 0) angle = rand() * Math.PI * 2;
    if (rand() < 0.02) collision.jump(12);
    collision.moveAndSlide(p, step.set(Math.sin(angle) * 1.03, 0, Math.cos(angle) * 1.03), 1 / 60);
    assert.ok(p.x >= BOUNDS.minX && p.x <= BOUNDS.maxX && p.z >= BOUNDS.minZ && p.z <= BOUNDS.maxZ, 'left the world');
    assert.ok(p.y > 1.2 && p.y < 16, `height ${p.y.toFixed(1)}`);
    assert.ok(!collision.isBlocked(p.x, p.z, p.y - 1.7), `inside a wall at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    if (i % 600 === 599) {
      stuck = Math.hypot(p.x - anchor.x, p.z - anchor.z) < 0.5 ? stuck + 1 : 0;
      assert.ok(stuck < 2, `stuck at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) for twenty seconds`);
      anchor = p.clone();
    }
  }
});

test('someone set down inside a wall is freed instead of pinned', () => {
  const bath = byId.get('greatbath');
  const p = new THREE.Vector3(bath.x, 1.7, bath.z);
  collision.settle();
  collision.moveAndSlide(p, new THREE.Vector3(), 1 / 60);
  assert.ok(!collision.isBlocked(p.x, p.z, p.y - 1.7));
});

test('Inspect names what is in front of the visitor, at its real evidence level', () => {
  const card = b.el('info-card');
  world.teleport('macellum');
  b.frames(2);
  b.key('keydown', 'KeyE', 'e');
  b.key('keyup', 'KeyE', 'e');
  b.frames(2);
  assert.match(card.querySelector('.info-title').textContent, /Macellum/, 'a tap shorter than a frame must count');
  assert.match(card.querySelector('.info-meta').innerHTML, /archaeological/);
  assert.doesNotMatch(card.querySelector('.info-meta').innerHTML, /standing/);
  // A house used to be introduced as the last fast-travel target.
  const house = [...new Set([...collision.grid.cells.values()].flat())].find((box) => box.id === 'fabric' && box.w > 8 * LAYOUT.fit && box.d > 8 * LAYOUT.fit);
  for (const [dx, dz, yaw] of [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) {
    const x = house.x + dx * (Math.max(house.w, house.d) / 2 + 4);
    const z = house.z + dz * (Math.max(house.w, house.d) / 2 + 4);
    if (collision.isBlocked(x, z, 0)) continue;
    stand(x, z, yaw);
    b.key('keydown', 'KeyE', 'e');
    b.key('keyup', 'KeyE', 'e');
    b.frames(2);
    assert.equal(card.querySelector('.info-title').textContent, 'Houses and shops');
    assert.match(card.querySelector('.info-meta').innerHTML, /plausible/);
    return;
  }
  assert.fail('no side of the house was reachable');
});

test('evidence mode tints everything drawn, invented houses included, and restores it', () => {
  const colours = () => {
    const seen = new Map();
    world.scene.traverse((o) => { if (o.isMesh) seen.set(o.uuid, o.material.uuid); });
    return seen;
  };
  const before = colours();
  const fabric = world.scene.children.find((o) => o.name === 'residential-fabric');
  assert.ok(fabric.children.length, 'there must be houses');
  world.toggleEvidence();
  fabric.traverse((o) => { if (o.isMesh) assert.equal(o.material.color.getHex(), 0xd59a55, 'houses are plausible, not archaeological'); });
  assert.match(b.el('monuments-list').textContent, /Houses and shops/);
  world.toggleEvidence();
  assert.deepEqual(colours(), before);
});

test('the tour flies to every stop, faces it, waits for dialogs and gives the camera back', () => {
  b.el('btn-tour').focus();
  b.el('btn-tour').click();
  assert.equal(b.el('btn-tour').getAttribute('aria-pressed'), 'true');
  for (const [i, stop] of TOUR_STOPS.entries()) {
    b.frames(170);
    const p = eye();
    const target = byId.get(stop.id);
    const d = Math.hypot(target.x - p.x, target.z - p.z);
    const h = heading();
    assert.ok(d < 80, `${stop.id}: the tour stopped ${d.toFixed(0)} units away, it never flew`);
    if (d > 6) assert.ok((h.x * (target.x - p.x) + h.z * (target.z - p.z)) / d > 0.9, `${stop.id}: the tour looks away from it`);
    assert.ok(!collision.isBlocked(p.x, p.z, p.y - 1.7), `${stop.id}: stands inside something`);
    assert.match(b.el('tour-evidence').textContent, /DPU Aizanoi/, `${stop.id}: no source shown`);
    if (i < TOUR_STOPS.length - 1) b.el('btn-tour-next').click();
  }
  const waiting = b.el('tour-auto-timer').textContent;
  b.el('btn-sources').click();
  b.frames(300);
  assert.equal(b.el('tour-auto-timer').textContent, waiting, 'the tour ran on behind a dialog');
  b.key('keydown', 'Escape', 'Escape');

  b.el('btn-tour-close').focus();
  b.el('btn-tour-close').click();
  assert.equal(b.el('btn-tour').getAttribute('aria-pressed'), 'false', 'the button must know the tour ended');
  assert.equal(document.activeElement, b.el('btn-tour'));
  const from = eye();
  b.frames(30);
  assert.ok(Math.hypot(eye().x - from.x, eye().z - from.z) < 0.01, 'the camera glided back after the tour');
});

test('fast travel during a tour flight arrives and stays', () => {
  b.el('btn-tour').click();
  b.frames(20);
  world.teleport('macellum');
  b.frames(200);
  const p = eye();
  const m = byId.get('macellum');
  assert.ok(Math.hypot(p.x - m.x, p.z - m.z) < 30, 'the tour flight carried the visitor off again');
});

test('the minimap turns with the visitor: what is ahead is up', () => {
  const ctx = b.el('minimap').getContext('2d');
  let turned = null;
  ctx.rotate = (angle) => { turned ??= angle; };
  for (const yaw of [0, Math.PI / 2, 1, -2]) {
    stand(-70, 100, yaw);
    turned = null;
    b.frames(6);
    const ahead = heading();
    // Canvas: x right, y down; rotate(a) maps (x, y) to (x cos a - y sin a, x sin a + y cos a).
    const x = ahead.x * Math.cos(turned) - ahead.z * Math.sin(turned);
    const y = ahead.x * Math.sin(turned) + ahead.z * Math.cos(turned);
    assert.ok(Math.abs(x) < 1e-6 && y < -0.99, `yaw ${yaw}: ahead is drawn at (${x.toFixed(2)}, ${y.toFixed(2)})`);
  }
  delete ctx.rotate;
});

test('the sun crosses the southern sky', () => {
  let sun = null;
  world.scene.traverse((o) => { if (o.isDirectionalLight) sun = o; });
  assert.ok(sun.position.z - sun.target.position.z > 0, '+z is south; at 39 degrees north the sun never stands in the north');
});

test('mute is remembered, and the button says so', () => {
  const audio = world.audio;
  b.el('btn-audio').click();
  assert.equal(localStorage.getItem('aizanoi-world-muted-v1'), '1');
  assert.equal(b.el('btn-audio').getAttribute('aria-pressed'), 'true');
  // Quick on/off must not lose volume to the fade in between.
  for (let i = 0; i < 3; i++) { b.el('btn-audio').click(); audio.masterGain.gain.value = 0.3; b.el('btn-audio').click(); }
  b.el('btn-audio').click();
  assert.equal(audio.masterGain.gain.value, 1);
});

test('sound stops with the tab and comes back with it', () => {
  const { ctx } = world.audio;
  ctx.resume();
  document.visibilityState = 'hidden';
  b.fire(document, 'visibilitychange');
  assert.equal(ctx.state, 'suspended');
  document.visibilityState = 'visible';
  b.fire(document, 'visibilitychange');
  assert.equal(ctx.state, 'running');
});

test('drawing the city stays cheap enough for a phone', () => {
  world.teleport('temple');
  b.frames(2);
  const gl = b.el('viewport').getContext('webgl2');
  const before = gl.drawCalls;
  b.frames(1);
  const calls = gl.drawCalls - before;
  // 2,304 before static batching. The ceiling leaves room for new content, not
  // for going back.
  assert.ok(calls > 50 && calls < 420, `${calls} draw calls in one frame`);
  let lights = 0;
  world.scene.traverse((o) => { if (o.isPointLight) lights += 1; });
  assert.ok(lights <= 2, `${lights} point lights are paid for by every pixel`);
});

test('Escape leaves only on a second press with nothing open', () => {
  stand(-70, 100);
  b.navigations.length = 0;
  b.el('btn-evidence').click();
  b.key('keydown', 'Escape', 'Escape', { timeStamp: 1000 });
  assert.ok(b.el('evidence-panel').classList.contains('hidden'));
  assert.deepEqual(b.navigations, []);
  b.key('keydown', 'Escape', 'Escape', { timeStamp: 2000 });
  assert.deepEqual(b.navigations, [], 'one stray press threw the visit away');
  assert.match(b.el('world-toast').textContent, /again/);
  b.key('keydown', 'Escape', 'Escape', { timeStamp: 3000 });
  assert.deepEqual(b.navigations, ['/worlds/']);
});

test('losing the graphics context stops the world and offers a reload', () => {
  b.fire(b.el('viewport'), 'webglcontextlost');
  const overlay = b.el('gl-lost-overlay');
  assert.ok(overlay, 'no notice');
  assert.equal(document.activeElement, b.el('btn-gl-reload'));
  assert.doesNotMatch(overlay.innerHTML, /style=/, 'the CSP discards inline styles');
  const gl = b.el('viewport').getContext('webgl2');
  const calls = gl.drawCalls;
  b.frames(10);
  assert.equal(gl.drawCalls, calls, 'still drawing into a dead context');
  assert.equal(world.audio.ctx.state, 'suspended');
  b.el('btn-gl-reload').click();
  assert.equal(b.navigations.at(-1), 'reload');
});
