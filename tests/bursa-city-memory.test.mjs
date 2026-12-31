import assert from 'node:assert/strict';
import test from 'node:test';
import { Blocks, firstBytes } from '../frontend/arcade/bursa-city/js/world/blocks.js';
import { Store, pack } from '../frontend/arcade/bursa-city/js/gfx/instances.js';
import { Tempo, firstQuality } from '../frontend/arcade/bursa-city/js/gfx/tempo.js';
import { releaseGeometry, releaseTexture } from '../frontend/arcade/bursa-city/js/gfx/release.js';

test('the surface map in blocks answers like the map itself, also at its ragged edges', () => {
  const [w, h] = [101, 67];
  const data = Uint8Array.from({ length: w * h }, (_, k) => {
    const [i, j] = [k % w, Math.floor(k / w)];
    return i < 40 ? 9 : (i * 7 + j * 3) % 14;
  });
  const b = new Blocks(data, w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) assert.equal(b.get(i, j), data[j * w + i], `${i},${j}`);
  assert.ok(b.data.length < data.length / 2, 'half a byte a square, and nothing for even ground');
});

test('the worker reads the first channel only', () => {
  const out = new Uint8Array(4);
  firstBytes(new Uint8ClampedArray([5, 1, 2, 255, 250, 9, 9, 255]), out, 1);
  assert.deepEqual([...out], [0, 5, 250, 0]);
});

test('tiles that moved together keep their things and can still grow', () => {
  const stores = [0, 3, 6].map((n, k) => {
    const s = new Store({ x: 0, z: 0, y: 0 });
    for (let i = 0; i < n; i++) s.add(Float32Array.from({ length: 16 }, (_, v) => k * 1000 + i * 16 + v), [k, i, 0.5]);
    return s;
  });
  const was = stores.map((s) => [[...s.m.subarray(0, s.n * 16)], [...s.c.subarray(0, s.n * 3)]]);
  pack(stores);
  stores.forEach((s, k) => assert.deepEqual([[...s.m], [...s.c]], was[k]));
  assert.equal(stores[1].m.buffer, stores[2].m.buffer);
  for (const s of stores) s.add(new Float32Array(16).fill(7), null);
  assert.equal(stores[0].m[0], 7);
  assert.equal(stores[1].m[3 * 16], 7);
  assert.deepEqual([...stores[2].m.subarray(0, 96)], was[2][0], 'a neighbour that grew wrote over nobody');
});

test('only what never changes gives its copy back', () => {
  const attribute = (usage, n = 300) => ({ isBufferAttribute: true, usage, array: new Float32Array(n), onUpload(f) { this.done = f; } });
  const g = { userData: {}, boundingSphere: {}, index: attribute(35044), attributes: { a: attribute(35044), b: attribute(35048), c: { ...attribute(35044), isInstancedBufferAttribute: true } } };
  releaseGeometry(g);
  assert.equal(g.attributes.a.array.length, 300, 'until it is uploaded');
  g.attributes.a.done.call(g.attributes.a);
  assert.equal(g.attributes.a.array.length, 0);
  assert.ok(g.attributes.a.array instanceof Float32Array);
  assert.equal(g.attributes.b.done, undefined);
  assert.equal(g.attributes.c.done, undefined);
  const kept = { userData: { keep: true }, attributes: { a: attribute(35044) } };
  releaseGeometry(kept);
  assert.equal(kept.attributes.a.done, undefined);
  let told = 0;
  const t = { image: { data: new Uint8Array(4), width: 2, height: 2 }, onUpdate: () => told++ };
  releaseTexture(t).onUpdate(t);
  assert.deepEqual([t.image.data, t.image.width, told, t.onUpdate], [null, 2, 1, null]);
});

test('a machine starts with what it can be expected to draw', () => {
  assert.equal(firstQuality(), 'high');
  assert.equal(firstQuality({ gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', memory: 8, cores: 16 }), 'high');
  assert.equal(firstQuality({ gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', memory: 8, cores: 8 }), 'low');
  assert.equal(firstQuality({ gpu: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', memory: 8, cores: 8 }), 'medium');
  assert.equal(firstQuality({ gpu: 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', memory: 8, cores: 12 }), 'medium');
  assert.equal(firstQuality({ gpu: 'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)', memory: 8, cores: 12 }), 'high');
  assert.equal(firstQuality({ gpu: 'Apple GPU', coarse: true, cores: 6 }), 'low');
  assert.equal(firstQuality({ gpu: 'Mali-G52', coarse: true, memory: 3, cores: 8 }), 'lowest');
  assert.equal(firstQuality({ gpu: 'Google SwiftShader' }), 'lowest');
});

/** Frames of `cost(auto, quality)` milliseconds for `seconds`; every change is written down. */
function play(cost, seconds, quality = 'high', picked = false) {
  const t = new Tempo(), log = [];
  let time = 0;
  while (time < seconds * 1000) {
    const ms = cost(t.auto, quality);
    time += ms;
    const next = t.step(ms, quality, picked);
    if (!next) continue;
    ({ quality } = next);
    log.push({ time: time / 1000, ...next });
  }
  return { t, log, quality };
}
const STEP = { lowest: 0.15, low: 0.3, medium: 0.6, high: 1 };

test('a slow machine finds its quality within seconds and then leaves it alone', () => {
  const { log, quality } = play((a, q) => 80 * STEP[q] * (0.3 + 0.7 * a * a), 300);
  assert.ok(['low', 'lowest'].includes(quality));
  const settled = log.filter((l, i) => i && l.quality !== log[i - 1].quality).at(-1);
  assert.ok(settled.time < 8, `took ${settled.time} s`);
  assert.ok(log.filter((l) => l.time > 60).length < 8, `${log.length} changes`);
});

test('a machine on the edge does not pump', () => {
  // Fast enough at 0.9, too slow at 0.95.
  const { log } = play((a) => (a > 0.92 ? 27 : 15), 900);
  const late = log.filter((l) => l.time > 300);
  assert.ok(late.length <= 6, `${late.length} changes in ten minutes`);
});

test('a fast machine is never touched, and a chosen quality is kept', () => {
  assert.equal(play(() => 16.7, 120).log.length, 0);
  assert.equal(play(() => 8.3, 120).log.length, 0);
  const own = play(() => 60, 60, 'high', true);
  assert.equal(own.quality, 'high');
  assert.equal(own.t.auto, 0.55);
});

test('a phone that shows thirty pictures a second to save its battery keeps its quality', () => {
  const { t, quality, log } = play(() => 33.3, 120, 'low');
  assert.equal(quality, 'low');
  assert.equal(t.auto, 1);
  assert.ok(log.length < 8);
});

test('a machine just short of sixty pictures gives up some pixels for them, but only if that helps', () => {
  const near = play((a) => Math.max(16.7, 7 + 15 * a * a), 60);
  assert.equal(near.quality, 'high');
  assert.ok(near.t.auto >= 0.72 && near.t.auto < 0.95, `${near.t.auto}`);
  assert.ok(near.t.ms < 18.5);
  // Held up by the processor, or a screen of fifty hertz.
  for (const ms of [20, 23]) {
    const { t, log } = play(() => ms, 300);
    assert.equal(t.auto, 1);
    assert.ok(log.length <= 2, `${log.length} changes`);
  }
});
