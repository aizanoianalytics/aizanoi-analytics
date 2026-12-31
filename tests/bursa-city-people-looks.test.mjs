import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Blink, eyesOf, faceData, jaw, mouth, slitBelow } from '../frontend/arcade/bursa-city/js/char/face.js';
import { TOPS, closet, dress, dye, extras, girth, mainColour, plain, skinny } from '../frontend/arcade/bursa-city/js/char/wardrobe.js';
import { unglb } from '../frontend/arcade/bursa-city/js/gfx/unglb.js';
import { darkAdapted, exposureFor } from '../frontend/arcade/bursa-city/js/gfx/daylight.js';

const dir = new URL('../frontend/arcade/bursa-city/data/models/people/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', dir)));

/** The detailed mesh of a body as plain arrays. */
async function near(id) {
  const file = readFileSync(new URL(`${id}.glb`, dir));
  const buf = await unglb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const dv = new DataView(buf);
  const n = dv.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  const T = { 5126: [Float32Array, 1], 5125: [Uint32Array, 1], 5123: [Uint16Array, 65535], 5122: [Int16Array, 32767], 5121: [Uint8Array, 255], 5120: [Int8Array, 127] };
  const W = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const read = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], [C, most] = T[a.componentType], w = W[a.type];
    const gap = v.byteStride ?? C.BYTES_PER_ELEMENT * w;
    const out = new Float64Array(a.count * w);
    for (let k = 0; k < a.count; k++) {
      const part = new C(buf.slice(28 + n + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + k * gap, 28 + n + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + k * gap + C.BYTES_PER_ELEMENT * w));
      for (let c = 0; c < w; c++) out[k * w + c] = a.normalized ? part[c] / most : part[c];
    }
    return out;
  };
  const p = j.meshes[j.nodes.find((d) => d.name?.startsWith('near')).mesh].primitives[0];
  return { pos: read(p.attributes.POSITION), nor: read(p.attributes.NORMAL), uv: read(p.attributes.TEXCOORD_0), idx: read(p.indices) };
}

test('every body has two eyes, a mouth below them and a jaw that leaves the rest alone', async () => {
  for (const id of Object.keys(index)) {
    const g = await near(id);
    const { height, sex } = index[id];
    const f = faceData(g, height, sex === 'female');
    assert.ok(f.eyes, `${id}: no eyes`);
    assert.ok(Math.abs(f.slit - slitBelow(f.eyes.x, sex === 'female')) < 0.007, `${id}: mouth at ${f.slit}`);
    let [balls, chin, upper] = [0, 0, 0];
    for (let i = 0; i < f.out.length / 4; i++) {
      if (f.out[i * 4 + 1]) balls++;
      const y = g.pos[i * 3 + 1] - f.eyes.y;
      if (f.out[i * 4] > 0.5) chin++;
      if (y > -f.slit + 0.0015 && f.out[i * 4] > 0) upper++;
    }
    assert.ok(id === 'f_old' ? !balls : balls >= 60 && balls < 240, `${id}: ${balls} points of the eyes`);
    assert.ok(chin > 30, `${id}: ${chin} points in the chin`);
    assert.equal(upper, 0, `${id}: the upper lip moves`);
  }
});

test('the jaw takes the chin, not the ears, the nape or the chest', () => {
  assert.ok(jaw(0, -0.09, 0.02, 0, 0.068) > 0.9);
  assert.equal(jaw(0.08, -0.07, -0.05, 0, 0.068), 0);
  assert.equal(jaw(0, -0.09, -0.12, 0, 0.068), 0);
  assert.equal(jaw(0, -0.2, 0, 0, 0.068), 0);
  // Two points in one place: the under side of the upper lip stays, the upper side of the lower one goes.
  assert.equal(jaw(0, -0.0684, 0.025, -1, 0.0684), 0);
  assert.ok(jaw(0, -0.0684, 0.025, 1, 0.0684) > 0.9);
});

test('no eyes in a mesh without round pieces', () => {
  assert.equal(eyesOf(new Float64Array([0, 1.6, 0, 1, 1.6, 0, 0, 1.7, 0]), [0, 1, 2], 1.7), null);
});

test('people blink some ten to thirty times a minute and keep their eyes open otherwise', () => {
  let n = 0;
  const random = () => (n = (n * 16807 + 11) % 2147483647) / 2147483647;
  const b = new Blink(random);
  let [times, shut, was] = [0, 0, 0];
  for (let i = 0; i < 60 * 300; i++) {
    const v = b.tick(1 / 60);
    assert.ok(v >= 0 && v <= 1);
    if (v > 0.6 && was <= 0.6) times++;
    if (v > 0.5) shut++;
    was = v;
  }
  assert.ok(times > 50 && times < 150, `${times} in five minutes`);
  assert.ok(shut / (60 * 300) < 0.08);
});

test('a talking mouth opens and closes', () => {
  const list = Array.from({ length: 600 }, (_, i) => mouth(i / 60, 3));
  assert.ok(Math.max(...list) > 0.7 && Math.max(...list) <= 1);
  assert.ok(list.filter((v) => v < 0.08).length > 60);
});

test('clothes follow the season', () => {
  assert.equal(closet({ month: 0 }), 'winter');
  assert.equal(closet({ month: 6, hour: 14 }), 'summer');
  assert.equal(closet({ month: 6, hour: 14, rain: 0.8 }), 'mild');
  assert.equal(closet({ month: 5, snow: 1 }), 'winter');
  for (const k of ['winter', 'mild', 'summer', 'old']) assert.ok(TOPS[k].length > 5);
});

test('dye keeps skin tones and stays tame', () => {
  assert.deepEqual(dye([0.45, 0.24, 0.15], [0, 0, 1]), [1, 1, 1]);
  assert.ok(skinny([0.6, 0.32, 0.2]) && !skinny([0.02, 0.05, 0.2]) && !skinny([0.5, 0.5, 0.5]));
  for (const f of dye([0.005, 0.005, 0.005], [0.9, 0.9, 0.9])) assert.ok(f <= 3);
});

test('uniforms and the people of the story keep their clothes', () => {
  for (const id of ['kerem', 'defne', 'm_police', 'm_worker', 'm_guard', 'nermin']) {
    assert.equal(plain(id), false);
    assert.deepEqual(dress(id, { top: [0.1, 0.1, 0.4], legs: [0.1, 0.1, 0.1] }, 'mild', () => 0.99), { top: [1, 1, 1], legs: [1, 1, 1] });
  }
  assert.ok(plain('f_scarf'));
});

test('the main colour is that of the most points', () => {
  const c = mainColour([0.9, 0.1, 0.1, 0.1, 0.1, 0.5, 0.11, 0.1, 0.52, 0.1, 0.11, 0.51]);
  assert.ok(c[2] > 0.45 && c[0] < 0.2);
});

test('nobody carries more than two things, and only what fits', () => {
  for (let i = 0; i < 500; i++) {
    const list = extras(i % 2 ? 'f_young' : 'm_young', { season: 'winter', age: 22 }, ['glasses', 'backpack']);
    assert.ok(list.length <= 2 && list.every((k) => k === 'glasses' || k === 'backpack'));
    const g = girth(20 + (i % 60));
    assert.ok(g >= -1 && g <= 1);
  }
});

test('the eye opens on dark roads only, further in the wet, never by day', () => {
  assert.equal(darkAdapted(0, 0, 1), 1);
  assert.equal(darkAdapted(1, 0.6, 1), 1);
  assert.ok(darkAdapted(1, 0, 1) > darkAdapted(1, 0, 0) && darkAdapted(1, 0, 0) > 1.2);
  assert.ok(exposureFor(1, 1, 0) * darkAdapted(1, 0, 1) < 4);
});
