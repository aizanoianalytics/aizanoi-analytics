/**
 * Packs the models of Bursa City for the road: node scripts/bursa-city/pack-models.mjs FILE.glb...   (in place; packed ones are left alone)
 *
 * A plain GLB holds every number in 32 bits and says the same thing over and over. Here positions, texture places and so on are
 * rounded to 16 bits of their own range (a twentieth of a millimetre on a car), normals to 12, weights to 8; triangles are put in
 * the order that lets the graphics card reuse the corners it has just worked out, corners in the order the triangles ask for them;
 * then only the differences from one number to the next are kept, gzipped. js/gfx/unglb.js turns it back into a plain GLB.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Triangles in an order that suits a cache of 24 corners: always the next one with the most corners at hand (after Forsyth 2006). */
export function cacheOrder(index, corners) {
  const CACHE = 24, n = index.length / 3;
  const use = Array.from({ length: corners }, () => []);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) use[index[t * 3 + k]].push(t);
  const left = use.map((l) => l.length), place = new Int32Array(corners).fill(-1), done = new Uint8Array(n);
  const worth = (v) => {
    if (!left[v]) return -1;
    const p = place[v];
    const near = p < 0 ? 0 : p < 3 ? 0.75 : (1 - (p - 3) / (CACHE - 3)) ** 1.5;
    return near + 2 / Math.sqrt(left[v]);
  };
  const value = new Float32Array(corners);
  for (let v = 0; v < corners; v++) value[v] = worth(v);
  const out = new Uint32Array(index.length);
  let cache = [], next = 0;
  for (let o = 0; o < n; o++) {
    let best = -1, top = -1;
    for (const v of cache) for (const t of use[v]) {
      if (done[t]) continue;
      const s = value[index[t * 3]] + value[index[t * 3 + 1]] + value[index[t * 3 + 2]];
      if (s > top) [best, top] = [t, s];
    }
    if (best < 0) {
      while (done[next]) next++;
      best = next;
    }
    done[best] = 1;
    const tri = [index[best * 3], index[best * 3 + 1], index[best * 3 + 2]];
    out.set(tri, o * 3);
    for (const v of tri) left[v]--;
    const before = cache;
    cache = [...tri, ...before.filter((v) => !tri.includes(v))];
    for (const v of cache.splice(CACHE)) {
      place[v] = -1;
      value[v] = worth(v);
    }
    cache.forEach((v, i) => {
      place[v] = i;
      value[v] = worth(v);
    });
  }
  return out;
}

/** Corners worked out per triangle with a first-in-first-out cache. */
export function misses(index, size = 24) {
  const q = [];
  let m = 0;
  for (const v of index) if (!q.includes(v)) {
    m++;
    q.push(v);
    if (q.length > size) q.shift();
  }
  return m / (index.length / 3);
}

const zigzag = (v) => (v << 1) ^ (v >> 31);

/** How the numbers of an accessor are kept: bits per number and whether they are rounded to a range. */
function keep(name, type) {
  // The shade of a corner: the game reads eight bits of it.
  if (/COLOR/.test(name) && type === 5123) return { bits: 8, range: [0, 65535] };
  if (type !== 5126) return null;
  if (/NORMAL|TANGENT/.test(name)) return { bits: 12, range: [-1, 1] };
  if (/WEIGHTS/.test(name)) return { bits: 8, range: [0, 1] };
  return { bits: 16 };
}

export function packModel(file) {
  const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const dv = new DataView(buf);
  if (dv.getUint32(0) !== 0x676c5446) return null;
  const n = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  const bin = 28 + n;
  const read = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = TYPES[a.componentType], at = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (v.byteStride && v.byteStride !== WIDTH[a.type] * T.BYTES_PER_ELEMENT) throw new Error('interleaved');
    return new T(buf.slice(at, at + a.count * WIDTH[a.type] * T.BYTES_PER_ELEMENT));
  };
  const data = json.accessors.map((_, i) => read(i));
  const role = json.accessors.map(() => '');
  // Sets of corners that belong together, each with its lists of triangles.
  const sets = new Map();
  for (const m of json.meshes ?? [])
    for (const p of m.primitives) {
      for (const [name, i] of Object.entries(p.attributes)) role[i] = name;
      if (p.indices === undefined || (p.mode ?? 4) !== 4) continue;
      role[p.indices] = 'INDEX';
      const key = Object.values(p.attributes).sort((a, b) => a - b).join();
      if (!sets.has(key)) sets.set(key, { corners: Object.values(p.attributes), lists: new Set() });
      sets.get(key).lists.add(p.indices);
    }
  const shared = {};
  for (const s of sets.values()) for (const i of new Set(s.corners)) shared[i] = (shared[i] ?? 0) + 1;
  for (const { corners, lists } of sets.values()) {
    if (corners.some((i) => shared[i] > 1)) continue;
    const count = json.accessors[corners[0]].count;
    for (const l of lists) data[l].set(cacheOrder(data[l], count));
    const to = new Int32Array(count).fill(-1);
    let next = 0;
    for (const l of lists) for (const v of data[l]) if (to[v] < 0) to[v] = next++;
    for (let v = 0; v < count; v++) if (to[v] < 0) to[v] = next++;
    for (const l of lists) data[l].forEach((v, k) => (data[l][k] = to[v]));
    for (const i of new Set(corners)) {
      const w = WIDTH[json.accessors[i].type], old = data[i], now = new old.constructor(old.length);
      for (let v = 0; v < count; v++) for (let k = 0; k < w; k++) now[to[v] * w + k] = old[v * w + k];
      data[i] = now;
    }
  }
  const streams = [], about = [];
  json.accessors.forEach((a, i) => {
    const w = WIDTH[a.type], d = data[i], count = a.count;
    const how = keep(role[i], a.componentType);
    const wide = how ? how.bits > 8 : d.BYTES_PER_ELEMENT > 1;
    if (d.BYTES_PER_ELEMENT === 4 && !how && d.some((v) => v > 65535)) throw new Error('more corners than 16 bits can count');
    const lows = [], highs = [], info = { w: wide ? 2 : 1 };
    if (how) info.r = [];
    for (let k = 0; k < w; k++) {
      let [lo, hi] = how?.range ?? [Infinity, -Infinity];
      if (how && !how.range) for (let v = 0; v < count; v++) [lo, hi] = [Math.min(lo, d[v * w + k]), Math.max(hi, d[v * w + k])];
      if (!count) [lo, hi] = [0, 0];
      const top = how ? 2 ** how.bits - 1 : 0, step = how ? (hi - lo) / top || 1 : 1;
      if (how) info.r.push(lo, step);
      let last = 0;
      for (let v = 0; v < count; v++) {
        const q = how ? Math.round((d[v * w + k] - lo) / step) : d[v * w + k];
        const z = zigzag(wide ? ((q - last) << 16) >> 16 : ((q - last) << 24) >> 24);
        lows.push(z & 255);
        if (wide) highs.push((z >> 8) & 255);
        last = q;
      }
    }
    about.push(info);
    streams.push(Uint8Array.from(lows), Uint8Array.from(highs));
  });
  const blobs = (json.images ?? []).map((im) => {
    const v = json.bufferViews[im.bufferView];
    return new Uint8Array(buf, bin + (v.byteOffset ?? 0), v.byteLength);
  });
  const head = Buffer.from(JSON.stringify({ json, about, blobs: blobs.map((b) => b.length) }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const packed = gzipSync(Buffer.concat([size, head, ...streams]), { level: 9 });
  const front = Buffer.alloc(8);
  front.write('BCM1');
  front.writeUInt32LE(packed.length, 4);
  return Buffer.concat([front, packed, ...blobs]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  for (const f of process.argv.slice(2)) {
    const was = readFileSync(f), now = packModel(was);
    if (!now) console.log(`${f}: packed already`);
    else {
      writeFileSync(f, now);
      console.log(`${f}: ${(was.length / 1e3).toFixed(0)} -> ${(now.length / 1e3).toFixed(0)} KB`);
    }
  }
