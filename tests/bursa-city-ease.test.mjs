import test from 'node:test';
import assert from 'node:assert/strict';
import { AIM, COMFORT, FIGHTS, POLICE, bend, comfortFrom, follow, helpOf, safe, steering, stick, tilted, trigger } from '../frontend/arcade/bursa-city/js/core/comfort.js';
import { activePad, familyOf, padName, standard } from '../frontend/arcade/bursa-city/js/core/pads.js';
import { nextBox } from '../frontend/arcade/bursa-city/js/ui/spatial.js';
import { byStreet, groupOf, known, nearest, status, WANTS } from '../frontend/arcade/bursa-city/js/game/nearrules.js';
import { MARK, pack, unpack } from '../frontend/arcade/bursa-city/js/ui/savefile.js';
import { report, STARS } from '../frontend/arcade/bursa-city/js/game/law.js';
import { dictionary } from '../frontend/arcade/bursa-city/js/ui/words.js';

test('every comfort has a sensible start, and nonsense in a save falls back to it', () => {
  const first = comfortFrom(undefined);
  for (const [name, [start, may]] of Object.entries(COMFORT)) {
    assert.equal(first[name], start);
    if (typeof start === 'string') assert.ok(may.includes(start), name);
    if (typeof start === 'number') assert.ok(start >= may[0] && start <= may[1], name);
  }
  const odd = comfortFrom({ police: 'brutal', textsize: 9, tips: 'yes', lang: 'tr', shake: 0, deadzone: null });
  assert.deepEqual([odd.police, odd.textsize, odd.tips, odd.lang, odd.shake, odd.deadzone], ['normal', 1, true, 'tr', 0, 0.14]);
});

test('a stick rests in its dead zone, keeps its direction and reaches the full way though it is worn', () => {
  assert.equal(stick(0.1, 0.08).push, 0);
  const slant = stick(0.3, 0.3);
  assert.ok(Math.abs(slant.x - slant.y) < 1e-9 && slant.x > 0);
  assert.equal(stick(0.97, 0).x, 1);
  assert.equal(stick(0.7, 0.7).push, 1, 'the corners of a round stick are full steps too');
  assert.ok(Math.abs(bend(-0.5)) < 0.5 && bend(-0.5) < 0);
  assert.equal(trigger(0.03), 0);
  assert.equal(trigger(0.98), 1);
});

test('the base of the touch stick follows the thumb, and a tipped phone steers the way it is tipped', () => {
  const base = follow({ x: 100, y: 100 }, 200, 100, 50);
  assert.deepEqual([base.x, base.y], [150, 100]);
  assert.ok(tilted({ beta: 20, gamma: 0 }, 90) > 0.5);
  assert.ok(tilted({ beta: 20, gamma: 0 }, 270) < -0.5);
  assert.equal(tilted({ beta: 1 }, 90), 0);
});

test('steering help follows the street, leaves corners alone and gives way to the hands', () => {
  const at = { steer: 0, speed: 12, heading: 0, way: 0.2, off: 0, width: 8 };
  assert.ok(steering(at, 'light') < 0, 'the street bends to the left, so does the wheel');
  assert.ok(steering({ ...at, way: 0.2 + Math.PI }, 'light') < 0, 'a street has two directions');
  assert.equal(steering(at, 'off'), 0);
  assert.equal(steering({ ...at, way: 1.2 }, 'strong'), 0);
  assert.equal(steering({ ...at, steer: 0.9 }, 'strong'), 0.9);
  assert.ok(steering({ ...at, way: 0, off: 2 }, 'strong') < 0 && steering({ ...at, way: 0, off: 2 }, 'light') === 0);
  assert.equal(helpOf({ steerhelp: 'auto' }, 'keys'), 'off');
  assert.equal(helpOf({ steerhelp: 'auto' }, 'touch'), 'light');
});

test('a calm police needs more to come and forgets sooner', () => {
  let calm = 0, level = 0, normal = 0;
  for (let i = 0; i < 2; i++) ({ level: normal } = report(normal, i ? 0.6 : 0, 'theft', POLICE.normal.weight));
  let heat = 0;
  for (let i = 0; i < 2; i++) ({ level: calm, heat } = report(level, heat, 'theft', POLICE.calm.weight));
  assert.equal(normal, 1);
  assert.equal(calm, 0);
  assert.ok(STARS[1] === 1 && POLICE.calm.cool < 1 && POLICE.strict.cool > 1);
  assert.ok(FIGHTS.easy < FIGHTS.normal && FIGHTS.normal < FIGHTS.hard && AIM.off === null);
});

test('gamepads are told apart, named, and brought into one order', () => {
  assert.equal(familyOf('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps');
  assert.equal(familyOf('Xbox 360 Controller'), 'xbox');
  assert.equal(padName(0, 'ps'), '✕');
  assert.equal(padName(7), 'RT');
  const b = (v = 0) => ({ pressed: v > 0.5, value: v });
  const linux = { mapping: '', connected: true, index: 0, id: 'x', axes: [0, 0, 1, 0.5, 0, -1, 0, -1], buttons: Array.from({ length: 11 }, (_, i) => b(i === 7 ? 1 : 0)) };
  const s = standard(linux);
  assert.ok(s.buttons[6].pressed && !s.buttons[7].pressed, 'the left trigger is an axis there');
  assert.ok(s.buttons[9].pressed && s.buttons[12].pressed);
  assert.equal(s.axes[2], 0.5);
  const quiet = { mapping: 'standard', connected: true, index: 0, id: 'mouse', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => b()) };
  const used = { ...quiet, index: 1, id: 'pad', buttons: quiet.buttons.map((q, i) => (i === 0 ? b(1) : q)) };
  assert.equal(activePad([quiet, used]).raw.id, 'pad');
  assert.equal(activePad([quiet, { ...used, buttons: quiet.buttons }]).raw.id, 'pad', 'it stays the one in use');
  assert.equal(activePad([null, null]), null);
});

test('arrows lead to the button that stands there', () => {
  const box = (x, y, w = 80, h = 30) => ({ x0: x, y0: y, x1: x + w, y1: y + h });
  const all = [box(0, 0), box(90, 0), box(180, 0), box(0, 40), box(90, 40), box(400, 80), box(0, 300)];
  assert.equal(nextBox(all[0], all, 'right'), 1);
  assert.equal(nextBox(all[1], all, 'down'), 4);
  assert.equal(nextBox(all[4], all, 'up'), 1);
  assert.equal(nextBox(all[4], all, 'down'), 5, 'the next row, though it begins far to the right');
  assert.equal(nextBox(all[2], all, 'right'), -1);
});

test('the nearest place is one that is open, unless the open one is far away', () => {
  const list = [{ id: 'a', x: 100, z: 0, open: false }, { id: 'b', x: 300, z: 0, open: true }];
  assert.equal(nearest(list, { x: 0, z: 0 }).id, 'b');
  assert.equal(nearest([list[0], { id: 'c', x: 3000, z: 0, open: true }], { x: 0, z: 0 }).id, 'a');
  assert.equal(nearest([], { x: 0, z: 0 }), null);
  assert.equal(status({ hours: [9, 17.5] }, true), 'Open until 17:30');
  assert.equal(status({ hours: [6, 24] }, false), 'Closed, opens at 06:00');
  assert.equal(groupOf('tea'), 'food');
  assert.ok(known({ visitedHubs: ['station_ata'] }, 'station_ata') && !known({}, 'station_ata'));
  assert.ok(byStreet(100) > 100 && new Set(WANTS.map((w) => w.id)).size === WANTS.length);
});

test('saved games go into a file and come back; other files are turned away', () => {
  const file = pack((slot) => (slot === 2 ? { version: 2, char: 'kerem' } : null));
  assert.ok(file.includes(MARK));
  assert.deepEqual(unpack(file), { 2: { version: 2, char: 'kerem' } });
  assert.equal(pack(() => null), null);
  assert.equal(unpack('{"game":"other","saves":{"1":{}}}'), null);
  assert.equal(unpack('no json'), null);
});

test('colours for colour-blind eyes stay apart, and the dictionary puts sentences together', () => {
  const six = ['#b32a1c', '#e9b44c', '#2f6649', '#195a94', '#5f4281'].map(safe);
  assert.equal(new Set(six).size, 5);
  const d = dictionary({ Fair: 'Açık', 'Slot {=}': '{}. yuva', 'Your {} waits, {=} m {}': '{1} bekliyor, {2} m {3}', taxi: 'taksin', ahead: 'ileride', Open: 'Açık' });
  assert.equal(d.say('Slot 3'), '3. yuva');
  assert.equal(d.say('Your taxi waits, 40 m ahead'), 'taksin bekliyor, 40 m ileride');
  assert.equal(d.say('12:40 · Fair'), '12:40 · Açık');
  assert.equal(d.say('15,300 TL'), '15.300 TL');
  assert.equal(d.say('+1,234.50 TL'), '+1.234,50 TL');
  assert.equal(d.say('Nobody knows this'), 'Nobody knows this');
  assert.deepEqual([...d.missing], ['Nobody knows this']);
});

test('the Turkish dictionary is whole: every part has its place, nothing is empty', async () => {
  const { TR } = await import('../frontend/arcade/bursa-city/js/data/tr.js');
  const all = Object.entries(TR);
  assert.ok(all.length > 1900);
  for (const [from, to] of all) {
    assert.ok(typeof to === 'string' && to.trim(), from);
    const holes = (from.match(/\{[=#]?\}/g) ?? []).length;
    const used = [...to.matchAll(/\{(\d?)\}/g)].map((m) => m[1]);
    assert.ok(used.every((n) => n === '' || (n >= 1 && n <= holes)), from);
    if (holes > 1 && used.length) assert.ok(used.every(Boolean) || used.length === holes, from);
    if (!holes) assert.ok(!used.length, from);
  }
  const { say } = dictionary(TR);
  assert.equal(say('Hold Shift to block, Shift + Space steps aside. Raise your guard just as the blow comes: he staggers, and your next one is a hook.').match(/Shift/g).length, 2);
  assert.equal(say('2 KESTEL in 40 s: ring\u00a012\u00a0m on your left · 1 EMEK is here: wait here'), '2 KESTEL 40 sn sonra: halka 12 m solda · 1 EMEK burada: burada bekle');
  assert.equal(say('BursaRay: the green ring leads to the turnstile · 24 m on your left, down the stairs'), 'BursaRay: yeşil halka turnikeye götürür · 24 m solda, merdivenden aşağı');
  assert.equal(say('+3,750 TL'), '+3.750 TL');
});
