import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOWS, CONTACT, COUNTER, GAP, PARRY, STAGGER, UNHURT, WARY, WINDUP, breaks, parried, turns, wary,
} from '../frontend/arcade/bursa-city/js/game/brawl.js';
import {
  BLOOM, CALM, HELP, Hitstop, LEAP, Press, Recoil, STOP, STOP_MOST, canReload, filled, pick, pixels, side, spreadOf, startle,
} from '../frontend/arcade/bursa-city/js/game/feel.js';

const DT = 1 / 60;

test('a click during a blow is kept for a moment, once', () => {
  const press = new Press();
  press.tick(DT, true, 0.3);
  for (let i = 0; i < 12; i++) press.tick(DT, false, 0.3);
  assert.equal(press.take(), true, 'a fifth of a second later it still counts');
  assert.equal(press.take(), false, 'never twice');
  press.tick(DT, true, 0.3);
  for (let i = 0; i < 20; i++) press.tick(DT, false, 0.3);
  assert.equal(press.take(), false, 'an old click is forgotten');
});

test('jab, cross and hook follow each other faster than the memory of a click fades', () => {
  for (const blow of BLOWS) {
    assert.ok(blow.wait < blow.rest, 'the fist lands before the next one starts');
    const arrives = (CONTACT[blow.clip] - blow.from) / blow.rate;
    assert.ok(Math.abs(arrives - blow.wait) < 0.07, `${blow.clip}: harm and picture belong together`);
  }
  assert.ok(BLOWS[2].power > BLOWS[0].power * 1.5, 'the third one is the heavy one');
  assert.ok(BLOWS[0].rest < STAGGER[0] && BLOWS[1].rest < STAGGER[1], 'who was hit cannot answer in between');
});

test('a blow holds the world for a moment and never for long', () => {
  const stop = new Hitstop();
  assert.equal(stop.scale(DT), 1);
  stop.hit(STOP.fists[2]);
  let lost = 0;
  for (let i = 0; i < 30; i++) lost += DT * (1 - stop.scale(DT));
  assert.ok(Math.abs(lost - STOP.fists[2] * 0.95) < 1e-6, 'exactly the pause, whatever the frame rate');
  const many = new Hitstop();
  lost = 0;
  for (let i = 0; i < 12; i++) {
    many.hit(0.08);
    lost += DT * (1 - many.scale(DT));
  }
  assert.ok(lost <= STOP_MOST, 'blows in one instant do not freeze the game');
  assert.ok(STOP.fists[0] < STOP.fists[1] && STOP.fists[1] < STOP.fists[2] && STOP.guard < STOP.fists[0]);
});

test('a guard raised in time parries; holding it or hammering the key does not', () => {
  assert.equal(parried(10, 9.9, 5), true);
  assert.equal(parried(10, 9.9 - PARRY.time, 5), false, 'held for long: an ordinary guard');
  assert.equal(parried(10, 9.9, 9.8), false, 'hammered');
  assert.ok(PARRY.time < WINDUP.fists, 'it takes watching, not luck');
  assert.ok(PARRY.stun > BLOWS[2].wait + BLOWS[2].rest && COUNTER > 1, 'long enough for the answer');
});

test('nobody strikes from outside the picture while somebody in it can', () => {
  const list = [{ id: 'behind', d: 1, able: true, seen: false }, { id: 'front', d: 3, able: true, seen: true }];
  assert.deepEqual([...turns(list)], ['front']);
  assert.deepEqual([...turns(list.slice(0, 1))], ['behind'], 'alone he may');
  assert.deepEqual([...turns([{ ...list[0], busy: true }, list[1]])], ['behind', 'front'], 'a blow already begun goes on');
  assert.ok(GAP > UNHURT && UNHURT >= 0.3, 'two attacks never land together');
});

test('opponents guard now and then, and a hook or a bat goes through', () => {
  let guard = 0, back = 0;
  for (let i = 0; i < 1000; i++) ({ guard: () => guard++, back: () => back++ })[wary(i / 1000)]?.();
  assert.ok(guard / 1000 <= 0.25 && guard / 1000 >= 0.1 && back / 1000 <= 0.1);
  assert.ok(WARY.delay[1] < BLOWS[0].wait, 'the guard is up when the fist comes');
  assert.equal(breaks(0, 'fists'), false);
  assert.equal(breaks(2, 'fists'), true);
  assert.equal(breaks(0, 'bat'), true);
});

test('a gun kicks, comes back by itself and leaves the aim where it was', () => {
  for (const step of [1 / 144, 1 / 60, 1 / 25]) {
    const r = new Recoil();
    r.kick(0.02, 0.5);
    let top = 0;
    for (let t = 0; t < 0.3; t += step) {
      r.update(step);
      top = Math.max(top, r.pitch);
    }
    assert.ok(top > 0.015 && top < 0.03, `peak ${top} at ${step}`);
    for (let t = 0; t < 3; t += step) r.update(step);
    assert.ok(Math.abs(r.pitch) < 1e-4 && Math.abs(r.yaw) < 1e-4 && r.punch < 0.01);
  }
  const fast = new Recoil();
  for (let i = 0; i < 40; i++) {
    fast.kick(0.065);
    for (let k = 0; k < 6; k++) fast.update(DT);
  }
  assert.ok(fast.pitch < 0.25, 'no climb into the sky');
});

test('spread: aimed and still is best; the hip, running and quick fire open it', () => {
  const still = spreadOf(0.012, { aim: true });
  assert.equal(still, 0.012);
  assert.ok(spreadOf(0.012, { aim: false }) > still * 2);
  assert.ok(spreadOf(0.012, { aim: true, speed: 1.6 }) > still);
  assert.ok(spreadOf(0.012, { aim: true, bloom: BLOOM * 3 }) > still * 2);
  assert.ok(spreadOf(0.012, { aim: true, crouch: true }) < still);
  assert.ok(spreadOf(0.012, { aim: false, speed: 6.2, bloom: 0.04 }) <= 0.05, 'never hopeless');
  assert.ok(BLOOM / CALM <= 0.6, 'half a second of patience and an aimed shot is steady again');
  assert.ok(Math.abs(pixels(Math.PI / 6, 60, 1000) - 500) < 1e-6, 'the crosshair measures the same angle');
});

test('aim help finds who means harm and nobody else', () => {
  const near = { ped: 1, foe: true, angle: 0.12, d: 8 };
  assert.equal(pick([{ foe: false, angle: 0, d: 5 }, near]), near);
  assert.equal(pick([{ foe: true, angle: HELP.angle + 0.01, d: 5 }]), null);
  assert.equal(pick([{ foe: true, angle: 0.01, d: HELP.range + 1 }]), null);
});

test('magazines', () => {
  assert.equal(filled(8, 24), 8);
  assert.equal(filled(8, 3), 3);
  assert.equal(canReload(8, 24, 8), false);
  assert.equal(canReload(8, 24, 0), true);
  assert.equal(canReload(8, 3, 3), false, 'nothing left in the pockets');
  assert.equal(canReload(8, 0, 0), false);
});

test('the arc points to where it came from, the way the camera looks', () => {
  // The view along +z: +x is on the left of the picture.
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is ${b}`);
  near(side(0, 5, 0), 0);
  near(side(-5, 0, 0), Math.PI / 2);
  near(side(5, 0, 0), -Math.PI / 2);
  near(side(5, 0, Math.PI / 2), 0);
});

test('people need a moment before they jump out of the way, and a few never do', () => {
  assert.equal(startle(0.1), Infinity);
  for (let h = 0.18; h <= 1; h += 0.05) assert.ok(startle(h) >= 0.15 && startle(h) <= 0.46);
  assert.ok((LEAP.speed * LEAP.seconds) / 2 > 1.2, 'the leap clears the width of a car');
});

test('every sound of the guns is CC0, small, credited and on disk', () => {
  const root = 'frontend/arcade/bursa-city/data/';
  const rows = JSON.parse(readFileSync(`${root}sfx/index.json`, 'utf8')).filter((r) => /^(pistol|reload)/.test(r.name));
  const credits = readFileSync(`${root}credits.json`, 'utf8');
  assert.ok(rows.length >= 6);
  for (const row of rows) {
    assert.equal(row.license, 'CC0');
    assert.ok(readFileSync(`${root}sfx/${row.file}`).length < 20000);
    assert.ok(credits.includes(row.source), row.source);
  }
});
