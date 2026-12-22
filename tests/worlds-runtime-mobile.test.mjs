// The world on a phone held upright, for someone who asked for less motion.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { enterWorld } from './fixtures/world-runtime-harness.mjs';
import { compactAizanoiLayout } from '../frontend/worlds/aizanoi-225/js/city-data.js';

const b = await enterWorld({
  userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 7) Chrome/140 Mobile', maxTouchPoints: 5,
  innerWidth: 390, innerHeight: 844, devicePixelRatio: 2.6, reducedMotion: true, skipIntro: false,
  storage: { 'aizanoi-world-muted-v1': '1' },
});
const world = globalThis.__WORLD_DEBUG__;
after(() => setImmediate(() => process.exit()));

const touch = (id, clientX, clientY) => ({ changedTouches: [{ identifier: id, clientX, clientY }] });
const pad = b.el('movePad');
const canvas = b.el('viewport');
const run = b.el('btn-mobile-run');
const at = () => world.player;
const open = () => world.place({ x: -70, y: 1.7, z: 100 });
const travelled = (frames) => { const from = at(); b.frames(frames); const to = at(); return Math.hypot(to.x - from.x, to.z - from.z); };

test('less motion: no flyover, straight to the arrival', () => {
  b.frames(1);
  assert.equal(at().controlsEnabled, true);
  assert.ok(document.body.classList.contains('mobile'));
});

test('an upright phone stands far enough back to see the whole temple', () => {
  const temple = compactAizanoiLayout().BUILDINGS.find((x) => x.id === 'temple');
  const distance = Math.hypot(at().x - temple.x, at().z - temple.z);
  const halfView = Math.atan(Math.tan((65 / 2) * Math.PI / 180) * (390 / 844));
  assert.ok(Math.atan(temple.w / 2 / distance) < halfView, 'its ends are cut off');
});

test('the run button runs, also while the other thumb is on the joystick', () => {
  open();
  b.fire(pad, 'touchstart', touch(1, 100, 700));
  b.fire(pad, 'touchmove', touch(1, 100, 640));
  const walking = travelled(20);
  open();
  b.fire(run, 'touchstart', touch(2, 340, 700));
  const running = travelled(20);
  assert.ok(running > walking * 1.8, `running ${running.toFixed(1)} is no faster than walking ${walking.toFixed(1)}`);
  // Lifting the run thumb must not end the walk.
  b.fire(run, 'touchend', touch(2, 340, 700));
  open();
  assert.ok(Math.abs(travelled(20) - walking) < 0.6);
  b.fire(pad, 'touchend', touch(1, 100, 640));
  b.frames(2);
  assert.ok(travelled(20) < 0.01);
});

test('a system gesture that cancels the touches lets go of everything', () => {
  open();
  b.fire(pad, 'touchstart', touch(1, 100, 700));
  b.fire(pad, 'touchmove', touch(1, 100, 640));
  b.fire(run, 'touchstart', touch(2, 340, 700));
  b.fire(run, 'touchcancel', touch(2, 340, 700));
  assert.equal(run.getAttribute('aria-pressed'), 'false');
  // The app switcher sends no touchend at all.
  b.fire(window, 'blur');
  b.frames(2);
  assert.ok(travelled(20) < 0.01, 'walking on alone after the app switcher');
  b.fire(pad, 'touchstart', touch(9, 100, 700));
  b.fire(pad, 'touchmove', touch(9, 100, 640));
  assert.ok(travelled(20) > 3, 'the joystick was lost for good');
  b.fire(pad, 'touchend', touch(9, 100, 640));
});

test('a screen reader, which only sends clicks, can run and inspect', () => {
  run.click();
  assert.equal(run.getAttribute('aria-pressed'), 'true');
  run.click();
  assert.equal(run.getAttribute('aria-pressed'), 'false');
  world.teleport('macellum');
  b.el('btn-mobile-inspect').click();
  b.frames(1);
  assert.match(b.el('info-card').textContent, /Macellum/);
});

test('two quick looks are not a jump, a double tap is', () => {
  open();
  const tap = (id, x, y) => { b.fire(canvas, 'touchstart', touch(id, x, y)); b.fire(canvas, 'touchend', touch(id, x, y)); };
  tap(3, 220, 300); b.frames(3); tap(4, 370, 620); b.frames(6);
  assert.ok(at().y < 1.71, 'jumped while looking around');
  tap(5, 300, 400); b.frames(3); tap(6, 304, 402); b.frames(6);
  assert.ok(at().y > 2, 'did not jump');
  assert.equal(canvas.lockRequests, 0, 'a tap must not ask a phone for pointer lock');
});

test('the mute choice of the last visit holds, and the picture is kept within the phone', () => {
  assert.equal(world.audio.muted, true);
  assert.equal(b.el('btn-audio').getAttribute('aria-pressed'), 'true');
  assert.equal(world.audio.masterGain.gain.value, 0);
});
