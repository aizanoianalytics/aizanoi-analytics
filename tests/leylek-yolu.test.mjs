import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { APPS } from '../frontend/js/v3/registry.js';
import { LEGS, TILE_COUNT, endlessLeg } from '../frontend/arcade/leylek-yolu/sim/legs.js';
import { Flight, sinkRate } from '../frontend/arcade/leylek-yolu/sim/flight.js';
import { Pilot } from '../frontend/arcade/leylek-yolu/sim/pilot.js';
import { createTerrain } from '../frontend/arcade/leylek-yolu/sim/terrain.js';
import { PERK_IDS, offer, tally } from '../frontend/arcade/leylek-yolu/sim/perks.js';
import { rng } from '../frontend/arcade/leylek-yolu/sim/noise.js';
import { TEXT } from '../frontend/arcade/leylek-yolu/i18n.js';
import { clean, daySeed, tilesFound } from '../frontend/arcade/leylek-yolu/save.js';

const ROOT = 'frontend/arcade/leylek-yolu';
const read = (file) => readFileSync(file, 'utf8');
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );

function fly(leg, { flock = leg.flock, skill = 1, perks = [], limit = 900 } = {}) {
  const f = new Flight(leg, { flock, perks }),
    pilot = new Pilot({ skill }),
    seen = {};
  for (let i = 0; i < limit * 60 && f.mode !== 'arrived' && f.mode !== 'night'; i++) {
    f.step(1 / 60, pilot.steer(f));
    for (const e of f.drain()) seen[e.type] = (seen[e.type] || 0) + 1;
    assert.ok(Number.isFinite(f.x + f.y + f.z + f.v + f.yaw), 'state must stay finite');
    assert.ok(f.y >= f.terrain.floor(f.x, f.z) - 3, 'the leader must not pass through the ground');
  }
  return { f, seen };
}

test('every leg of the journey can be finished before sunset, by a skilled and by a clumsy pilot', () => {
  for (const skill of [1, 0.2]) {
    let flock = 4;
    for (const leg of LEGS) {
      const { f } = fly(leg, { flock, skill });
      assert.equal(f.mode, 'arrived', `${leg.id} at skill ${skill}`);
      assert.ok(f.dayT < 0.97, `${leg.id} must leave daylight to spare`);
      assert.ok(f.flock > 0, `${leg.id} must arrive with company`);
      if (skill === 1) assert.ok(f.grade(flock) >= 2, `${leg.id} must reward good flying`);
      flock = f.flock;
    }
  }
});

test('gliding straight without using lift does not finish a leg untouched', () => {
  for (const leg of LEGS) {
    const f = new Flight(leg, { flock: 10 });
    for (let i = 0; i < 60 * 400 && f.mode === 'fly'; i++) f.step(1 / 60, { x: 0, y: 0 });
    assert.notEqual(f.mode, 'arrived', `${leg.id} must ask for soaring`);
  }
});

/** A first-timer: sees a spiral ahead, flies in, holds the turn, leaves near the top. Slow, uneven hands. */
function firstTimer(seed) {
  const r = rng(seed),
    done = new Set();
  let spiral = null,
    side = 0,
    lean = 0,
    poor = 0;
  const toward = (f, x, z) => {
    const e = Math.atan2(x - f.x, -(z - f.z)) - f.yaw,
      a = Math.atan2(Math.sin(e), Math.cos(e));
    return Math.max(-1, Math.min(1, a * 1.5 + (r() - 0.5) * 0.3));
  };
  return (f) => {
    const g = f.world.goal,
      out = { x: toward(f, g.x, g.z), y: 0, flap: f.air.agl < 42 && !f.winded };
    if (f.air.storm) {
      spiral = null;
      out.x = f.x > f.air.storm.x ? 0.5 : -0.5;
      return out;
    }
    if (!spiral && f.y < f.terrain.floor(g.x, g.z) + Math.hypot(g.x - f.x, g.z - f.z) / 9 + 60) {
      const near = f.world.thermals
        .filter((t) => !done.has(t.id) && t.z < f.z && Math.hypot(t.x - f.x, t.z - f.z) < 900)
        .sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z));
      spiral = near[0] || null;
      side = 0;
      poor = 0;
    }
    if (!spiral) return out;
    out.x = toward(f, spiral.x, spiral.z);
    const d = Math.hypot(spiral.x - f.x, spiral.z - f.z);
    if (!side && d < spiral.r * 0.8) {
      side = r() < 0.5 ? -1 : 1;
      lean = 0.55 + r() * 0.35;
    }
    if (side) {
      out.x = side * lean;
      poor = f.climbing > 0.3 ? 0 : poor + 1 / 30;
    }
    if (f.y > spiral.top - 60 || poor > 8 || spiral.z > f.z + 300) {
      done.add(spiral.id);
      spiral = null;
    }
    return out;
  };
}
const play = (leg, hand, flock) => {
  const f = new Flight(leg, { flock });
  for (let i = 0; i < 30 * 900 && f.mode !== 'arrived' && f.mode !== 'night'; i++) f.step(1 / 30, hand(f));
  return f;
};

test('somebody who only knows the hints can finish every leg, and flapping straight ahead is the poorer way', () => {
  for (const [i, leg] of LEGS.entries()) {
    const flock = Math.max(leg.flock, 6 + i * 4);
    let arrived = 0,
      met = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const f = play(leg, firstTimer(seed * 13 + i), flock);
      if (f.mode === 'arrived') arrived++;
      met += f.met;
    }
    assert.ok(arrived >= 5, `${leg.id}: a first-timer arrived ${arrived} times in 6`);
    assert.ok(met > 0, `${leg.id}: turning with circling storks must win company`);
    const straight = play(
      leg,
      (f) => {
        const g = f.world.goal,
          e = Math.atan2(g.x - f.x, -(g.z - f.z)) - f.yaw;
        return { x: Math.atan2(Math.sin(e), Math.cos(e)) * 1.5, y: 0, flap: true };
      },
      flock,
    );
    assert.ok(straight.met === 0 && straight.grade(flock) < 3, `${leg.id}: flapping past everybody earns no company`);
  }
});

test('a flock that has all been left behind ends the flight, and wandering forgives it', () => {
  const dive = (leg) => play(leg, () => ({ x: 0, y: -1 }), 4);
  const lost = dive(LEGS[0]);
  assert.ok(lost.mode === 'night' && lost.scattered && lost.time < lost.daylight);
  const free = new Flight(endlessLeg(5, { zen: true }), { flock: 1 });
  for (let i = 0; i < 30 * 200; i++) free.step(1 / 30, { x: 0, y: -1 });
  assert.notEqual(free.mode, 'night');
  assert.equal(new Flight(LEGS[0], { extra: 40 }).daylight, LEGS[0].daylight + 40, 'a retry can have more light');
  for (const leg of LEGS) assert.ok(leg.flock >= 4, `${leg.id} never starts alone`);
});

test('flight physics trades speed, bank and height the right way round', () => {
  assert.ok(sinkRate(44, 0) > sinkRate(26, 0) && sinkRate(26, 0.9) > sinkRate(26, 0));
  const run = (input, seconds) => {
    const f = new Flight(LEGS[0], {});
    f.world.thermals.length = 0;
    f.y = 400;
    for (let i = 0; i < seconds * 60; i++) f.step(1 / 60, input);
    return f;
  };
  const level = run({ x: 0, y: 0 }, 4),
    dive = run({ x: 0, y: -1 }, 4),
    climb = run({ x: 0, y: 1 }, 2),
    right = run({ x: 1, y: 0 }, 2);
  assert.ok(dive.v > level.v + 10 && dive.y < level.y - 25);
  assert.ok(climb.v < 26 && climb.y > run({ x: 0, y: 0 }, 2).y);
  assert.ok(right.yaw > 0.8 && right.x > 10, 'right input turns right');
  assert.ok(run({ x: 0, y: 0, flap: true }, 3).y > run({ x: 0, y: 0 }, 3).y + 12);
});

test('landing costs company and the flock takes off again', () => {
  const f = new Flight(LEGS[0], { flock: 20 });
  f.world.thermals.length = 0;
  const seen = [];
  for (let i = 0; i < 60 * 90 && !seen.includes('aloft'); i++) {
    f.step(1 / 60, { x: 0, y: -0.6 });
    seen.push(...f.drain().map((e) => e.type));
  }
  assert.ok(seen.includes('landed') && seen.includes('aloft'));
  assert.ok(f.flock < 20 && f.lost > 0 && f.landings === 1 && f.mode === 'fly');
});

test('the endless sky is the same for everyone on a date, ends at sunset, and wandering never ends', () => {
  const a = fly(endlessLeg(20261223)).f,
    b = fly(endlessLeg(20261223)).f;
  assert.equal(a.mode, 'night');
  assert.equal(a.distance, b.distance);
  assert.ok(a.distance > 2500);
  assert.notDeepEqual(endlessLeg(20261223).segments, endlessLeg(20261225).segments);
  const zen = new Flight(endlessLeg(7, { zen: true })),
    pilot = new Pilot();
  for (let i = 0; i < 60 * 800; i++) zen.step(1 / 60, pilot.steer(zen));
  assert.notEqual(zen.mode, 'night');
  assert.ok(zen.world.thermals.length < 90, 'old slices are dropped');
  assert.equal(daySeed(new Date(2026, 11, 23)), 20261223);
});

test('terrain is deterministic, finite and keeps its promises to landmarks', () => {
  for (const leg of LEGS) {
    const t = createTerrain(leg, leg.seed),
      u = createTerrain(leg, leg.seed),
      o = {};
    for (let i = 0; i < 1500; i++) {
      const x = ((i * 137) % 2400) - 1200,
        z = -((i * 211) % t.length);
      t.sample(x, z, o);
      assert.ok(Number.isFinite(o.h) && o.r >= 0 && o.p >= 0 && o.p <= 15);
      assert.equal(o.h, u.height(x, z));
    }
    for (const [x, s, up] of leg.tiles) {
      const y = t.floor(x, -s) + up;
      assert.ok(up >= 20 && y < Math.max(leg.thermals.top, t.floor(x, -s) + 220) + 60, `${leg.id} tile within reach`);
      assert.ok(Math.abs(x) < 1100 && s < t.length);
    }
  }
  assert.equal(createTerrain(LEGS[4], LEGS[4].seed).heat(0, -2100), 0, 'salt makes no lift');
  assert.equal(TILE_COUNT, 24);
});

test('perks change what they say, and offers never repeat an owned one', () => {
  for (const id of PERK_IDS) assert.notDeepEqual(tally([id]), tally([]), id);
  const got = offer(['kanat', 'goz'], rng(3));
  assert.equal(new Set(got).size, 3);
  assert.ok(!got.includes('kanat') && !got.includes('goz'));
  assert.equal(offer(PERK_IDS.slice(1), rng(1)).length, 1);
});

test('Turkish and English cover the same words', () => {
  const shape = (v) =>
    Array.isArray(v)
      ? v.map(shape)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, shape(v[k])]),
          )
        : typeof v;
  assert.deepEqual(shape(TEXT.tr), shape(TEXT.en));
  for (const lang of ['tr', 'en']) {
    for (const id of PERK_IDS) assert.ok(TEXT[lang].perks[id]);
    for (const leg of LEGS) assert.ok(TEXT[lang].legs[leg.id]);
  }
});

test('saved progress survives damage, gaps and strangers', () => {
  for (const junk of [null, 5, 'x', [], { reached: 1, legs: [], tiles: 'no', settings: null }]) {
    const s = clean(junk);
    assert.deepEqual(Object.keys(s.reached), ['uluabat']);
    assert.equal(tilesFound(s), 0);
  }
  const s = clean({
    lang: 'de',
    settings: { music: 9, sound: 0, quality: 'low' },
    reached: {
      uluabat: { flock: 4 },
      aizanoi: { flock: 80 },
      uludag: { flock: 1e9, perks: ['kanat', 'kanat', 'nope'] },
      nil: { flock: 3 },
    },
    tiles: { uluabat: [0, 0, 7, 2], x: [1] },
    legs: { uluabat: { feathers: 99 } },
  });
  assert.equal(s.lang, null);
  assert.equal(s.settings.music, 0.7);
  assert.equal(s.settings.sound, 0);
  assert.equal(s.settings.quality, 'low');
  assert.deepEqual(Object.keys(s.reached), ['uluabat', 'uludag', 'aizanoi'], 'a stop beyond a gap is not reached');
  assert.equal(s.reached.uludag.flock, 999);
  assert.deepEqual(s.reached.uludag.perks, ['kanat']);
  assert.deepEqual(s.tiles, { uluabat: [0, 2] });
  assert.equal(s.legs.uluabat.feathers, 3);
});

test('the standalone page is self-contained under the site-wide policy', () => {
  const html = read(`${ROOT}/index.html`);
  assert.match(html, /<link rel="canonical" href="https:\/\/aizanoianalytics\.com\/arcade\/leylek-yolu\/">/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)|<style| style=| on[a-z]+=/i);
  let bytes = 0;
  for (const file of files(ROOT)) {
    bytes += statSync(file).size;
    if (!/\.(js|css|html)$/.test(file)) continue;
    const src = read(file);
    assert.doesNotMatch(
      src,
      /\beval\(|new Function|\.innerHTML\s*=|setAttribute\('style'|XMLHttpRequest|\bfetch\(|sendBeacon|WebSocket/,
      file,
    );
    for (const [url] of src.matchAll(/https?:\/\/[^\s"'`)]+/g))
      assert.match(url, /^https:\/\/aizanoianalytics\.com\/|^http:\/\/www\.w3\.org\/2000\/svg$/, `${file}: ${url}`);
  }
  const share = statSync(path.join(ROOT, 'share.jpg')).size; // only link previews ask for it
  assert.ok(share < 200 * 1024, `the share picture stays light (${share})`);
  assert.ok(bytes - share < 420 * 1024, `the whole game stays small (${bytes - share})`);
  assert.match(read(`${ROOT}/fonts/OFL-fondamento.txt`), /SIL Open Font License, Version 1\.1/);
  assert.equal(
    (read(`${ROOT}/save.js`) + read(`${ROOT}/main.js`)).match(/'leylek-yolu:v1'/g).length,
    1,
    'one storage key',
  );
});

test('AizanoiOS exposes the game as its own desktop app', () => {
  const app = APPS.find((a) => a.id === 'leylek-yolu');
  assert.ok(app);
  assert.equal(app.module, '/js/v3/apps/leylek-yolu/src/index.js');
  assert.match(read('frontend/js/v3/brand-platform.js'), /'football-centre','bursa-city','leylek-yolu','cvip-terminal','recycle-bin'/);
  assert.match(read(`frontend${app.icon}`), /<svg[^>]*viewBox="2 2 60 60"/);
  const src = read('frontend/js/v3/apps/leylek-yolu/src/index.js');
  assert.match(src, /const ROUTE = '\/arcade\/leylek-yolu\/';/);
  assert.match(src, /frame\.src = 'about:blank';\s+root\.remove\(\);/);
  assert.doesNotMatch(src, /\.innerHTML|\.style\.|localStorage|fetch\(|import /);
  const css = read('frontend/js/v3/apps/leylek-yolu/src/app.css');
  assert.doesNotMatch(css, /url\(|@import|font-size:\s*(?:[0-9]|10)(?:\.\d+)?px/);
  const arcade = read('frontend/arcade/index.html');
  assert.match(arcade, /href="\/arcade\/leylek-yolu\/"/);
  assert.match(arcade, /href="\/\?app=leylek-yolu"/);
});
