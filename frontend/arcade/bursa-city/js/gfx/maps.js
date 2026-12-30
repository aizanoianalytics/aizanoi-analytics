/** Two pictures of the whole quarter every shader reads: lamp light with ground shade, and the height of the terrain. */
import * as THREE from '../vendor/three.module.min.js';
import { U } from './shading.js';
import { STATIONS } from '../world/landmarks/stations.js';

/** Size of the lamp picture; a texel covers Q metres. */
const Q = 3;
let W = 0;
let H = 0;
const SODIUM = [1, 0.56, 0.2];
const WHITE = [0.95, 0.86, 0.68];
const PARK = [1, 0.8, 0.52];

const LAMPS = { out: null, x0: 0, z0: 0 };
/** How bright the lamps make the ground at a place, 0..1. */
export function lampAt(x, z) {
  const i = Math.floor((x - LAMPS.x0) / Q), j = Math.floor((z - LAMPS.z0) / Q);
  return !LAMPS.out || i < 0 || j < 0 || i >= W || j >= H ? 0 : (LAMPS.out[(j * W + i) * 4] / 255) ** 2;
}

export function buildMaps(world) {
  const { x0, z0, x1, z1, pad } = world;
  W = Math.round((x1 - x0) / Q);
  H = Math.round((z1 - z0) / Q);
  U.uArea.value.set(x0 - pad, z0 - pad, x1 - x0 + 2 * pad, z1 - z0 + 2 * pad);
  U.uRect.value.set(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
  U.uHeightMap.value = heightMap(world);
  U.uLampMap.value = lampMap(world);
  U.uHeadMap.value = headMap(world);
}

function heightMap(world) {
  const { gx, gz, H: h } = world;
  const d = new Uint16Array(h.length);
  for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(h[i]);
  const t = new THREE.DataTexture(d, gx, gz, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function lampMap(world) {
  const light = new Float32Array(W * H * 3);
  const glow = (x, z, r, power, c) => {
    const cx = (x - world.x0) / Q - 0.5;
    const cz = (z - world.z0) / Q - 0.5;
    const R = r / Q;
    for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(H - 1, cz + R); j++)
      for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(W - 1, cx + R); i++) {
        const q = 1 - ((i - cx) ** 2 + (j - cz) ** 2) / (R * R);
        if (q <= 0) continue;
        const o = (j * W + i) * 3;
        const p = q * q * q * power * 1.35; // round pools, with some dark between them
        light[o] += c[0] * p;
        light[o + 1] += c[1] * p;
        light[o + 2] += c[2] * p;
      }
  };
  for (const [x, z, a, main] of world.lamps) {
    if (main === 2) {
      glow(x, z, 18, 0.55, PARK);
      continue;
    }
    // The head hangs over the road, not over the foot of the pole.
    const k = main ? 1.8 : 1.1;
    glow(x + Math.sin(a) * k, z + Math.cos(a) * k, main ? 24 : 18, main ? 0.85 : 0.62, SODIUM);
  }
  for (const s of world.shops ?? []) glow(s.x + Math.sin(s.heading) * 1.5, s.z + Math.cos(s.heading) * 1.5, 9.5, 0.42, WHITE);
  // The lamps under the roofs of the stations, along either line.
  for (const { pts } of world.lines ?? [])
    for (let i = 3; i < pts.length; i += 3) {
      const [ax, az, bx, bz] = [pts[i - 3], pts[i - 2], pts[i], pts[i + 1]];
      if (!STATIONS.some((s) => Math.hypot(s.x - ax, s.z - az) < 200)) continue;
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 5));
      for (let k = 0; k < n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        if (STATIONS.some((s) => Math.hypot(s.x - x, s.z - z) < 60)) glow(x, z, 9, 0.16, WHITE);
      }
    }

  const shade = new Float32Array(W * H);
  const { surf, sw } = world;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const o = j * Q * sw + i * Q;
      let n = 0;
      for (let b = 0, q = o; b < Q; b++, q += sw) n += (surf[q] === 10) + (surf[q + 1] === 10) + (surf[q + 2] === 10);
      if (n) shade[j * W + i] = n / (Q * Q);
    }
  blur(shade);
  blur(shade);
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    // Where several lamps meet the light levels off but keeps its colour, instead of turning into a flat white patch.
    const m = Math.max(light[i * 3], light[i * 3 + 1], light[i * 3 + 2]);
    if (m > 0) {
      const k3 = (0.72 * (1 - Math.exp(-1.35 * m))) / m;
      for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.sqrt(light[i * 3 + k] * k3) * 255;
    }
    out[i * 4 + 3] = shade[i] ? 255 * (1 - 0.62 * Math.min(1, shade[i] * 1.15)) : 255;
  }
  LAMPS.out = out;
  LAMPS.x0 = world.x0;
  LAMPS.z0 = world.z0;
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The lamp heads alone, as small round spots: what a wet road mirrors. */
function headMap(world) {
  const R = 5 / Q;
  const out = new Uint8Array(W * H);
  for (const [x, z, a, main] of world.lamps) {
    const k = main === 2 ? 0 : main ? 1.8 : 1.1;
    const cx = (x + Math.sin(a) * k - world.x0) / Q - 0.5, cz = (z + Math.cos(a) * k - world.z0) / Q - 0.5;
    for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(H - 1, cz + R); j++)
      for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(W - 1, cx + R); i++) {
        const q = 1 - ((i - cx) ** 2 + (j - cz) ** 2) / (R * R);
        if (q > 0) out[j * W + i] = Math.max(out[j * W + i], q * 255);
      }
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RedFormat);
  t.unpackAlignment = 1;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Mean of three neighbours, along and across. */
function blur(a) {
  for (let j = 0; j < H; j++) {
    const e = (j + 1) * W;
    let before = a[j * W], here = before;
    for (let o = j * W; o < e; o++) {
      const after = o + 1 < e ? a[o + 1] : here;
      a[o] = (before + here + after) / 3;
      before = here;
      here = after;
    }
  }
  // Down the columns, but walked along the rows: jumping through memory would take five times as long.
  const before = a.slice(0, W), here = a.slice(0, W);
  for (let j = 0; j < H; j++) {
    const o = j * W, last = j === H - 1;
    for (let i = 0; i < W; i++) {
      const after = last ? here[i] : a[o + W + i];
      a[o + i] = (before[i] + here[i] + after) / 3;
      before[i] = here[i];
      here[i] = after;
    }
  }
}
