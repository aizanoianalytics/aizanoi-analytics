/**
 * Cuts the ground of Bursa City into squares of 12 by 12 tiles that are fetched when somebody comes near:
 *   node scripts/bursa-city/pack-ground.mjs OLD_ground.bin OUTDIR
 * Writes ground.bin (what there is) and ground_<i>_<j>.bin (one square each). js/world/plots.js reads them.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { unpack } from '../../frontend/arcade/bursa-city/js/world/unpack.js';

const PLOT = 12;
const zigzag = (v) => (v << 1) ^ (v >> 31);

const [, , from, to] = process.argv;
const file = readFileSync(from);
const buf = await unpack(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const dv = new DataView(buf);
const [magic, nx, nz, ns] = [0, 4, 8, 12].map((o) => dv.getUint32(o, true));
if (magic !== 0x42475331 && !(nx && nz && ns < 32)) throw new Error('not the ground');
const plots = new Map();
let next = 16;
for (let j = 0; j < nz; j++)
  for (let i = 0; i < nx; i++) {
    let o = next;
    const n = dv.getUint32(o, true);
    const counts = Array.from({ length: ns }, (_, k) => dv.getUint32(o + 4 + k * 4, true));
    next += 4 + ns * 4 + n * 4 + ((n + 3) & ~3);
    for (const c of counts) next += (c * 2 + 3) & ~3;
    if (!n) continue;
    o += 4 + ns * 4;
    const xz = new Int16Array(buf, o, n * 2);
    o += n * 4;
    const sid = new Uint8Array(buf, o, n);
    o += (n + 3) & ~3;
    const index = [];
    for (const c of counts) {
      const src = new Uint16Array(buf, o, c);
      // Triangles in the survey run clockwise seen from above.
      for (let q = 0; q < c; q += 3) index.push(src[q], src[q + 2], src[q + 1]);
      o += (c * 2 + 3) & ~3;
    }
    if (!index.length) continue;
    // Corners in the order the triangles ask for them: a new one is then always the next.
    const place = new Int32Array(n).fill(-1), order = [];
    for (const v of index) if (place[v] < 0) place[v] = order.push(v) - 1;
    const m = order.length;
    const half = (list) => [Uint8Array.from(list, (v) => zigzag(v) & 255), Uint8Array.from(list, (v) => (zigzag(v) >> 8) & 255)];
    const steps = (e) => order.map((v, k) => ((xz[v * 2 + e] - (k ? xz[order[k - 1] * 2 + e] : 0)) << 16) >> 16);
    let top = 0;
    const back = index.map((v) => (place[v] === top ? top++ - place[v] : top - place[v]));
    const key = `${Math.floor(i / PLOT)}_${Math.floor(j / PLOT)}`;
    if (!plots.has(key)) plots.set(key, []);
    plots.get(key).push({ i, j, corners: m, index: index.length, parts: [...half(steps(0)), ...half(steps(1)), ...half(back), Uint8Array.from(order, (v) => sid[v])] });
  }
let sum = 0;
const about = { plot: PLOT, nx, nz, plots: {} };
for (const [key, tiles] of plots) {
  const out = gzipSync(Buffer.concat([0, 1, 2, 3, 4, 5, 6].flatMap((k) => tiles.map((t) => t.parts[k]))), { level: 9 });
  writeFileSync(path.join(to, `ground_${key}.bin`), out);
  about.plots[key] = tiles.map((t) => [t.i, t.j, t.corners, t.index]).flat();
  sum += out.length;
}
writeFileSync(path.join(to, 'ground.bin'), gzipSync(JSON.stringify(about), { level: 9 }));
console.log(`${plots.size} squares, ${(file.length / 1e6).toFixed(1)} -> ${(sum / 1e6).toFixed(1)} MB`);
