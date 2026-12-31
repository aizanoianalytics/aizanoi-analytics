import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const base = new URL('../frontend/arcade/bursa-city/', import.meta.url);
globalThis.location ??= { search: '' };
const { ENGINES, EngineVoice } = await import(new URL('js/audio/engine-dsp.js', base));
const { Band, DRUMS, KEYS, PLUCK, VOICE } = await import(new URL('js/audio/music/band-dsp.js', base));
const { Music, STATIONS, THEMES, onAir } = await import(new URL('js/audio/music.js', base));
const { JINGLES } = await import(new URL('js/audio/music/jingles.js', base));
const { MIX, SOUND, TRIMS } = await import(new URL('js/audio/music/mix.js', base));
const { songSeconds, validateSong } = await import(new URL('js/audio/music/score.js', base));
const { RADIO } = await import(new URL('js/data/radio.js', base));
const { FAR, answer, behind, fall, roomOf, stepBack } = await import(new URL('js/audio/room.js', base));
const { NAMES, PARTS, PLACE } = await import(new URL('js/audio/occasions.js', base));

const SR = 48000, N = 128;
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

function engine(kind, { rpm, load, seconds = 1.2, full = true, start = 0, cab = 0 }) {
  const e = ENGINES[kind], v = new EngineVoice(SR, kind, full, 5, start), n = Math.ceil(seconds * SR / N);
  const l = new Float32Array(n * N), r = new Float32Array(n * N);
  for (let i = 0; i < n; i++) v.render(l.subarray(i * N, i * N + N), r.subarray(i * N, i * N + N), N, e.idle + (e.red - e.idle) * rpm, load, cab);
  return l;
}
/** Strength of one frequency. */
function tone(x, f) {
  let re = 0, im = 0;
  for (let i = 0; i < x.length; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / x.length), a = 2 * Math.PI * f * i / SR; re += x[i] * w * Math.cos(a); im += x[i] * w * Math.sin(a); }
  return Math.hypot(re, im) / x.length;
}

test('every engine runs clean: no bad numbers, no clipping, louder under load', () => {
  for (const kind of Object.keys(ENGINES)) {
    const idle = engine(kind, { rpm: 0, load: 0 }), pull = engine(kind, { rpm: 0.6, load: 1 });
    for (const x of [idle, pull]) assert.ok(x.every((v) => Number.isFinite(v) && Math.abs(v) < 0.97), kind);
    const a = rms(idle.subarray(SR / 2)), b = rms(pull.subarray(SR / 2));
    assert.ok(a > 0.004 && b > a * 1.8 && b < 0.35, `${kind}: idle ${a.toFixed(3)}, pull ${b.toFixed(3)}`);
  }
});

test('an engine sounds at the rate its cylinders fire', () => {
  for (const [kind, per] of [['petrol', 2], ['six', 3], ['heavy', 3], ['scooter2', 1]]) {
    const { idle, red } = ENGINES[kind], rpm = idle + (red - idle) * 0.5, f = (rpm / 60) * per;
    const x = engine(kind, { rpm: 0.5, load: 0.8, seconds: 2 }).subarray(SR);
    assert.ok(tone(x, f) > 3 * tone(x, f * 1.13), kind);
  }
});

test('a cold engine turns over before it runs, and a cabin takes the edge off', () => {
  const x = engine('petrol', { rpm: 0, load: 0, seconds: 1.6, start: 0.6 });
  assert.ok(rms(x.subarray(0, SR * 0.5)) > 0.001);
  const open = engine('petrol', { rpm: 0.6, load: 1, seconds: 1.5 }), shut = engine('petrol', { rpm: 0.6, load: 1, seconds: 1.5, cab: 1 });
  const edge = (y) => { let s = 0; for (let i = SR; i < y.length; i++) s += (y[i] - y[i - 1]) ** 2; return Math.sqrt(s) / rms(y.subarray(SR)); };
  assert.ok(edge(shut) < edge(open) * 0.75);
});

function band(notes, layers, seconds = 1, o = {}) {
  const b = new Band(SR), n = Math.ceil(seconds * SR / N), l = new Float32Array(n * N), r = new Float32Array(n * N);
  b.message({ do: 'song', id: 1, at: 0, layers, trim: 0.4, ...o });
  b.message({ do: 'notes', id: 1, list: notes });
  for (let i = 0; i < n; i++) { b.time = i * N / SR; b.render(l.subarray(i * N, i * N + N), r.subarray(i * N, i * N + N), N); }
  return l;
}

test('every instrument of the band is in tune', () => {
  for (const inst of [...Object.keys(PLUCK), ...Object.keys(VOICE), ...Object.keys(KEYS)]) {
    const x = band([[0.01, 0, inst, 57, 0.9, 0.9]], [{ inst, gain: 0.3, rev: 0 }]).subarray(SR * 0.3, SR * 0.85);
    let best = 0, at = 0;
    for (let c = -30; c <= 30; c += 3) { const s = tone(x, 220 * 2 ** (c / 1200)); if (s > best) { best = s; at = c; } }
    assert.ok(best > 1e-5 && Math.abs(at) <= 12, `${inst}: ${at} cents off`);
  }
});

test('every drum sounds and stops', () => {
  for (const ch of Object.keys(DRUMS)) {
    const x = band([[0.02, 0, '#', ch, 'pop', 0.9]], [{ inst: '#', gain: 0.8, rev: 0 }], 6);
    assert.ok(Math.max(...x.subarray(0, SR * 0.2)) > 0.002, ch);
    assert.ok(rms(x.subarray(SR * 5.5)) < 0.002, `${ch} rings on`);
  }
});

test('songs, jingles and themes are written without mistakes and have a measured mix', () => {
  const all = [...Object.values(STATIONS).flat(), ...Object.values(JINGLES).flat(), ...Object.values(THEMES)];
  assert.ok(Object.values(STATIONS).flat().length >= 40);
  for (const def of all) {
    // A pattern of half a bar simply plays twice.
    assert.deepEqual(validateSong(def).filter((x) => !/pattern (1|2)\.00 beats/.test(x)), [], def.id);
    assert.equal(MIX[def.id]?.length, def.layers.length + 1, `${def.id}: measure it again (mix.js)`);
    assert.ok(TRIMS[def.id] > 0.2 && TRIMS[def.id] < 3, def.id);
  }
  for (const list of Object.values(STATIONS)) for (const def of list) assert.ok(SOUND[def.id.split('-')[0]] && songSeconds(def) > 100, def.id);
  assert.deepEqual(RADIO.map((s) => s.id).sort(), Object.keys(STATIONS).sort());
  for (const s of RADIO) assert.ok(s.idents.length >= 8 && s.talk.length >= 18 && s.ads.length >= 6 && s.news.length >= 6, s.id);
});

test('a station plays on while nobody listens', () => {
  for (const id of Object.keys(STATIONS)) {
    const a = onAir(id, 100), b = onAir(id, 100 + a.left + 1);
    assert.notEqual(a.def, b.def);
    assert.ok(b.into <= 1.01 && a.into >= 0 && a.left > 0);
    assert.equal(a.row.filter((d) => d.jingle).length, STATIONS[id].length);
  }
});

test('a song renders evenly loud, without clipping', () => {
  const ctx = { currentTime: 0 }, m = new Music(ctx, {}), b = new Band(SR);
  m.band = { list: [], open: (layers, o) => (b.message({ do: 'song', id: 1, layers, ...o }), 1), flush() { b.message({ do: 'notes', id: 1, list: this.list }); this.list = []; }, close() {} };
  m._mode = 'x';
  m._startDef(STATIONS.kaset[0], { loop: false, at: 0.02, into: 8 });
  const n = SR * 12 / N, l = new Float32Array(n * N), r = new Float32Array(N);
  for (let i = 0; i < n; i++) { ctx.currentTime = b.time = i * N / SR; if (i % 8 === 0) m._pump(ctx.currentTime, ctx.currentTime + 0.65); b.render(l.subarray(i * N, i * N + N), r, N); }
  assert.ok(l.every((v) => Math.abs(v) < 0.99));
  const parts = [2, 5, 8, 11].map((s) => rms(l.subarray(s * SR, (s + 1) * SR)));
  assert.ok(Math.min(...parts) > 0.03 && Math.max(...parts) < 0.35, parts.join(' '));
});

test('rooms: open field, street, underpass, wall', () => {
  const field = roomOf(new Array(8).fill(FAR)), street = roomOf([8, 20, FAR, 20, 8, 20, FAR, 20]), vault = roomOf([5, 9, FAR, 9, 5, 9, FAR, 9], { roof: 4 });
  assert.equal(field.street, 0);
  assert.equal(field.hall, 0);
  assert.ok(street.street > 0.4 && street.hall === 0);
  assert.ok(vault.hall > 0.8);
  assert.ok(street.slap < 0.12 && street.slap >= 0.03);
  assert.deepEqual(behind(0, 9000), { gain: 1, cut: 9000 });
  assert.ok(behind(1, 9000).cut < 800 && behind(1, 9000).gain === 0.5);
  assert.ok(fall(0) === 1 && fall(10) === 0.5 && fall(100) < 0.03);
  assert.ok(stepBack({ story: true }) < stepBack({ distance: 3 }) && stepBack({ distance: 60 }) === 1);
  const a = answer(8000, 0.8, { early: [[0.05, 1]] });
  assert.ok(a.every(Number.isFinite) && Math.abs(a[a.length - 1]) < 1e-3);
});

test('recordings: every one is listed as CC0 with its page, and the folder stays small', () => {
  const rows = JSON.parse(readFileSync(new URL('data/sfx/index.json', base)));
  let size = 0;
  for (const r of rows) {
    assert.equal(r.license, 'CC0', r.file);
    assert.match(r.source, /https:\/\/(freesound\.org|kenney\.nl|opengameart\.org)\//, r.file);
    size += statSync(new URL(`data/sfx/${r.file}`, base)).size;
  }
  assert.ok(size < 3_000_000, `${size} bytes`);
  const named = new Set(rows.map((r) => r.name));
  for (const [name, parts] of Object.entries(PARTS)) { assert.ok(NAMES.includes(name) && PLACE[name], name); for (const [part] of parts) assert.ok(named.has(part) || ['siren', 'drill', 'gas_truck'].includes(part), part); }
});
