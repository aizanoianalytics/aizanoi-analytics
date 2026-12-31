import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { cacheOrder, misses, packModel } from '../scripts/bursa-city/pack-models.mjs';
import { unglb } from '../frontend/arcade/bursa-city/js/gfx/unglb.js';

/** A plain GLB of one mesh. */
function glb({ pos, nor, idx }) {
  const four = (n) => (n + 3) & ~3;
  const parts = [Float32Array.from(pos), Float32Array.from(nor), Uint16Array.from(idx), new Uint8Array([9, 8, 7, 6, 5])];
  let at = 0;
  const bufferViews = parts.map((p) => {
    const v = { buffer: 0, byteOffset: at, byteLength: p.byteLength };
    at = four(at + p.byteLength);
    return v;
  });
  const json = {
    asset: { version: '2.0' }, buffers: [{ byteLength: at }], bufferViews, images: [{ bufferView: 3, mimeType: 'image/webp' }],
    accessors: [
      { bufferView: 0, componentType: 5126, type: 'VEC3', count: pos.length / 3 },
      { bufferView: 1, componentType: 5126, type: 'VEC3', count: nor.length / 3 },
      { bufferView: 2, componentType: 5123, type: 'SCALAR', count: idx.length },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }],
  };
  const text = new TextEncoder().encode(JSON.stringify(json));
  const n = four(text.length);
  const out = new Uint8Array(28 + n + at);
  const dv = new DataView(out.buffer);
  [0x46546c67, 2, out.length, n, 0x4e4f534a].forEach((v, i) => dv.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + n).set(text, 20);
  dv.setUint32(20 + n, at, true);
  dv.setUint32(24 + n, 0x004e4942, true);
  parts.forEach((p, i) => out.set(new Uint8Array(p.buffer), 28 + n + bufferViews[i].byteOffset));
  return out;
}
function read(buf) {
  const n = new DataView(buf).getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  const get = (i, T, w) => new T(buf, 28 + n + j.bufferViews[j.accessors[i].bufferView].byteOffset, j.accessors[i].count * w);
  const v = j.bufferViews[j.images[0].bufferView];
  return { pos: get(0, Float32Array, 3), nor: get(1, Float32Array, 3), idx: get(2, Uint16Array, 1), image: [...new Uint8Array(buf, 28 + n + v.byteOffset, v.byteLength)] };
}
/** A wavy sheet of 20 by 20 squares, its triangles in no order at all. */
function sheet() {
  const pos = [], nor = [], tris = [];
  for (let j = 0; j <= 20; j++) for (let i = 0; i <= 20; i++) (pos.push(i * 0.1, Math.sin(i + j) * 0.2, j * 0.1), nor.push(0, 1, 0));
  for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) {
    const a = j * 21 + i;
    tris.push([a, a + 21, a + 1], [a + 1, a + 21, a + 22]);
  }
  tris.sort((a, b) => ((a[0] * 7919) % 101) - ((b[0] * 7919) % 101));
  return { pos, nor, idx: tris.flat() };
}
const shape = ({ pos, idx }) => {
  const out = [];
  for (let i = 0; i < idx.length; i += 3) {
    const c = [0, 1, 2].map((k) => [0, 1, 2].map((e) => pos[idx[i + k] * 3 + e].toFixed(3)).join());
    const first = c.indexOf([...c].sort()[0]);
    out.push([...c.slice(first), ...c.slice(0, first)].join('|'));
  }
  return out.sort();
};

test('a packed model comes back with the same triangles, turned the same way', async () => {
  const s = sheet();
  const plain = glb(s), packed = packModel(plain);
  assert.ok(packed.length < plain.length / 3);
  const back = read(await unglb(new Uint8Array(packed).buffer));
  assert.deepEqual(shape(back), shape(s));
  assert.deepEqual(back.image, [9, 8, 7, 6, 5]);
  for (let i = 0; i < back.nor.length; i += 3) assert.ok(Math.abs(back.nor[i + 1] - 1) < 1e-3);
  assert.equal(packModel(packed), null, 'nothing is packed twice');
});

test('the order of triangles suits the cache of the graphics card', () => {
  const { idx } = sheet();
  assert.ok(misses(idx) > 1.2);
  assert.ok(misses(cacheOrder(idx, 441)) < 0.8);
});

test('a plain model goes through untouched', async () => {
  const { buffer } = glb(sheet());
  assert.equal(await unglb(buffer), buffer);
});

test('all models of the game are packed', () => {
  const dir = new URL('../frontend/arcade/bursa-city/data/models/', import.meta.url);
  for (const d of ['city', 'people', 'veh'])
    for (const f of readdirSync(new URL(`${d}/`, dir))) if (f.endsWith('.glb')) assert.equal(readFileSync(new URL(`${d}/${f}`, dir)).toString('latin1', 0, 4), 'BCM1', `${f}: run scripts/bursa-city/pack-models.mjs on it`);
});
