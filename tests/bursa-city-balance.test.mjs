import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CRIMES, arrestSeconds, arrestTick, carsFor, chaseSpeed, confiscated, dropAfter, fineFor, officerPace, report, STARS,
} from '../frontend/arcade/bursa-city/js/game/law.js';
import * as tough from '../frontend/arcade/bursa-city/js/game/tough.js';
import * as brawl from '../frontend/arcade/bursa-city/js/game/brawl.js';

// The balance the owner asked for: police that can be shaken off, fines that leave money, fights a beginner wins.
// Modules that need the page are read as text; the pure rules are called.
const read = (file) => readFileSync(`frontend/arcade/bursa-city/js/${file}`, 'utf8');
const number = (text, pattern) => Number(text.match(pattern)?.[1] ?? NaN);

/** Seconds of standing still beside the police until the arrest. */
function untilArrest(riding, speed = 0) {
  let t = 0;
  for (let i = 0; i < 6000; i++) if ((t = arrestTick(t, true, speed, 1 / 60)) >= arrestSeconds(riding)) return (i + 1) / 60;
  return Infinity;
}

test('an arrest takes three seconds of standing still, longer in a car, and moving away undoes it quickly', () => {
  assert.ok(untilArrest(false) >= 2.9, 'on foot');
  assert.ok(untilArrest(true) >= 4.4, 'in a car');
  assert.equal(untilArrest(false, 1), Infinity, 'whoever walks on is not arrested');
  assert.equal(arrestTick(2.9, false, 0, 1), 0, 'one second away wipes the clock');
});

test('an arrest costs a tenth at one and two stars, never more than 16 per cent, never a debt', () => {
  assert.equal(fineFor(1, 5000), 500);
  assert.equal(fineFor(2, 5000), 500);
  for (let level = 0; level <= 5; level++) for (const wallet of [0, 9, 240, 5000, 40000]) {
    const fine = fineFor(level, wallet);
    assert.ok(Number.isInteger(fine) && fine >= 0 && fine <= wallet * 0.16, `${level} stars, ${wallet} TL`);
  }
  assert.equal(fineFor(5, 1e6), 7500, 'capped');
  assert.equal(fineFor(3, -50), 0);
  assert.equal(confiscated(2, 'pistol'), false);
  assert.equal(confiscated(5, 'bat'), false);
});

test('the police of one and two stars are outrun on foot and by any car', () => {
  assert.ok(officerPace(2) < 6.2 * 0.7);
  assert.ok(chaseSpeed(1) < chaseSpeed(2) && chaseSpeed(2) <= 16);
  assert.equal(carsFor(1), 1);
  for (let level = 1; level < 5; level++) assert.ok(dropAfter(level) <= 24, `${level} stars go one at a time within seconds`);
  assert.equal(carsFor(2), 1, 'one car up to two stars');
});

test('stars come slowly: the first scrape or shove is let off, and no brawl calls the whole force', () => {
  const after = (kind, times) => {
    let s = { level: 0, heat: 0 };
    for (let i = 0; i < times; i++) s = report(s.level, s.heat, kind);
    return s.level;
  };
  for (const kind of ['assault', 'theft', 'collision', 'weapon', 'trespass', 'speed', 'red']) assert.equal(after(kind, 1), 0, kind);
  assert.equal(after('assault', 2), 1);
  assert.equal(after('collision', 2), 0);
  assert.equal(after('assault', 50), 2, 'brawling alone never calls the whole force');
  assert.equal(after('shot', 1), 1);
  assert.equal(after('shot', 2), 1, 'a second shot is not a second star yet');
  assert.ok(after('shot', 50) === 4 && after('explosion', 1) === 2);
  assert.ok(Object.values(CRIMES).every(([, most, , weight]) => most <= 5 && weight > 0));
  assert.ok(STARS.every((w, i) => !i || w > STARS[i - 1]));
});

test('people and cars take more than their health says, the player and his car the most', () => {
  assert.ok(tough.PLAYER > tough.PEOPLE && tough.PEOPLE > 1 && tough.CARS >= 1.5 && tough.OWN > 1);
  assert.equal(tough.taken(16, tough.PLAYER), 10);
  assert.ok(tough.BURN[0] >= 10, 'time to get out of a burning car');
});

test('wounds close by themselves soon after the last blow', () => {
  const player = read('char/player.js');
  const rest = number(player, /export const REST = ([\d.]+)/);
  const mend = number(player, /export const MEND = ([\d.]+)/);
  assert.ok(rest > 0 && rest <= 6);
  assert.ok(mend >= 4 && (100 - 25) / mend <= 20, 'from a quarter to full in twenty seconds');
});

test('a new game can afford a pistol, or a bat many times over', () => {
  const start = number(read('game/state.js'), /money: id === 'kerem' \? (\d+)/);
  const [, bat, pistol, rounds] = read('game/shops.js').match(/GOODS = \{ bat: (\d+), pistol: (\d+), rounds: (\d+) \}/).map(Number);
  assert.ok(start >= pistol + rounds, 'the first pistol and a refill');
  assert.ok(bat * 5 <= start);
});

test('two at most attack at once and the others keep their distance', () => {
  const list = [4, 1, 3, 2].map((d, i) => ({ id: i, d, able: true, busy: i === 0, seen: true }));
  const now = brawl.turns(list);
  assert.equal(now.size, brawl.ATTACKERS);
  assert.ok(now.has(0), 'who has begun keeps the turn');
  assert.ok(now.has(1), 'then the nearest');
  assert.ok(brawl.RING > 2.5);
});

test('blows are announced, can be stepped out of, and three opponents need long to win', () => {
  for (const [weapon, seconds] of Object.entries(brawl.WINDUP)) assert.ok(seconds >= 0.6 && seconds > brawl.COMMIT * 2, weapon);
  const from = { x: 0, z: 0 };
  assert.equal(brawl.lands(from, 0, { x: 0, z: 1.2 }, 1.9), true);
  assert.equal(brawl.lands(from, 0, { x: 1.5, z: 0.3 }, 1.9), false, 'stepped aside');
  assert.equal(brawl.lands(from, 0, { x: 0, z: 2.4 }, 1.9), false, 'stepped back');
  // The worst case: somebody who never moves, hit as often as the rules allow.
  const mean = brawl.HARM.fists.reduce((a, b) => a + b) / 3;
  const each = brawl.WINDUP.fists + (brawl.PAUSE[0] + brawl.PAUSE[1]) / 2;
  assert.ok(100 / ((mean * brawl.ATTACKERS) / each) > 15, 'fifteen seconds without lifting a hand');
  assert.ok(brawl.GUARD <= 0.15);
});
