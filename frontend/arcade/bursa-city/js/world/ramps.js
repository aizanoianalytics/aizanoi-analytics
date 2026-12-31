/** The ramps of the stunt jumps: heaps of earth, boards on a building site, loading ramps. Drawn from the shared field, driven on as raised floors. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { JUMPS, RAMPS, rise } from '../game/stuntrules.js';
import { M, propMaterial } from '../gfx/props.js';
import { Mesher } from '../gfx/mesher.js';

/** Metres over which a heap of earth falls away at its sides and behind its lip. */
const SIDE = 1.5;
const TAIL = 2.2;
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Height of the ramp over its ground line at `x` to the side and `z` along it, null beside it. */
export function shape(kind, x, z) {
  const { length, half } = RAMPS[kind];
  const loose = kind === 'dirt';
  const side = Math.abs(x);
  if (z < 0 || z > length + (loose ? TAIL : 0) || side > half + (loose ? SIDE : 0)) return null;
  const h = rise(kind, z / length);
  if (!loose) return h;
  return h * ease(clamp01((half + SIDE - side) / SIDE)) * ease(clamp01((length + TAIL - z) / TAIL));
}

function heap() {
  const m = new Mesher({ extra: true });
  m.data = M.plain;
  const { length, half } = RAMPS.dirt;
  const nx = 14, nz = 22;
  const wide = half + SIDE, long = length + TAIL;
  const bump = (x, z) => 0.05 * Math.sin(x * 5.1 + z * 2.3) * Math.sin(z * 3.7 - x);
  const at = (i, j) => {
    const x = -wide + (2 * wide * i) / nx, z = (long * j) / nz;
    const h = shape('dirt', x, Math.min(z, long)) ?? 0;
    const edge = i === 0 || i === nx || j === 0 || j === nz;
    // Smooth where the wheels run, lumpy at the sides; the rim goes into the ground.
    return [x, edge ? -0.3 : h + bump(x, z) * (Math.abs(x) > half ? 1.6 : 0.25), z];
  };
  const base = m.count;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const [a, b, c, d] = [at(Math.max(0, i - 1), j), at(Math.min(nx, i + 1), j), at(i, Math.max(0, j - 1)), at(i, Math.min(nz, j + 1))];
      const n = new THREE.Vector3(-(b[1] - a[1]) / (b[0] - a[0]), 1, -(d[1] - c[1]) / (d[2] - c[2])).normalize();
      const p = at(i, j);
      const track = Math.abs(Math.abs(p[0]) - 0.8) < 0.42 ? 0.78 : 1;
      m.tint(i % 3 && (i * 7 + j * 5) % 4 ? '#8a6b49' : '#7a5d3f', track * (0.9 + 0.16 * Math.sin(i * 12.9 + j * 78.2)));
      m.vert(...p, n.x, n.y, n.z, p[0], p[2]);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const q = base + j * (nx + 1) + i;
      m.i.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2);
    }
  // Two marker poles with a red and white band, as beside any heap in a street.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) m.tint(k % 2 ? '#f0ece2' : '#c22a22').tube(s * (half + 0.7), 1 + k * 0.3, length - 0.5, 0.035, 0.035, 0.3, 6, k === 4);
  }
  return m.build();
}

const stripes = (m, x0, x1, y, z, t) => {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    m.tint(i % 2 ? '#1b1b1b' : '#e8b51c').box(a + (x1 - x0) / n / 2, y, z, (x1 - x0) / n, 0.14, t);
  }
};

/** Boards on scaffold poles. */
function boards() {
  const m = new Mesher({ extra: true });
  const { length, height, half } = RAMPS.site;
  const y = (z) => (height * z) / length;
  const tilt = Math.atan2(height, length);
  m.data = M.plain;
  const planks = 9;
  for (let i = 0; i < planks; i++) {
    const w = (2 * half) / planks;
    const x = -half + w * (i + 0.5);
    m.tint(['#b08a55', '#a57f4c', '#bb9661', '#9c7746'][(i * 5) % 4], 0.95);
    const a = x - w * 0.47, b = x + w * 0.47;
    m.quad([a, 0.02, 0], [a, y(length), length], [b, y(length), length], [b, 0.02, 0], 1, 4);
    m.quad([b, -0.05, 0], [b, y(length) - 0.07, length], [a, y(length) - 0.07, length], [a, -0.05, 0], 1, 4);
    m.quad([b, y(length) - 0.07, length], [b, y(length), length], [a, y(length), length], [a, y(length) - 0.07, length]);
  }
  m.data = M.iron;
  m.tint('#8d9296');
  for (const x of [-half + 0.08, 0, half - 0.08])
    for (let k = 1; k <= 4; k++) {
      const z = (length * k) / 4 - 0.12;
      m.tube(x, -0.4, z, 0.035, 0.035, y(z) + 0.34, 6, false);
    }
  for (let k = 2; k <= 4; k++) {
    const z = (length * k) / 4 - 0.12;
    m.box(0, y(z) - 0.12, z, 2 * half, 0.06, 0.06);
    if (k > 2) m.box(0, y(z) * 0.45, z, 2 * half, 0.05, 0.05);
  }
  m.data = M.plain;
  stripes(m, -half, half, y(length) - 0.12, length + 0.02, 0.05);
  // Side rails low enough to be seen and not felt.
  for (const s of [-1, 1]) {
    m.tint('#c9a36a');
    const x = s * (half + 0.05);
    m.quad([x, 0, 0], [x, y(length), length], [x, y(length) - 0.22, length], [x, -0.2, 0], 1, 1);
    m.quad([x, -0.2, 0], [x, y(length) - 0.22, length], [x, y(length), length], [x, 0, 0], 1, 1);
  }
  void tilt;
  return m.build();
}

/** Concrete with a steel lip. */
function dock() {
  const m = new Mesher({ extra: true });
  const { length, half } = RAMPS.dock;
  const n = 10;
  m.data = M.plain;
  for (let j = 0; j < n; j++) {
    const [z0, z1] = [(length * j) / n, (length * (j + 1)) / n];
    const [y0, y1] = [rise('dock', j / n), rise('dock', (j + 1) / n)];
    m.tint(j % 2 ? '#a3a19b' : '#9a9892', 0.97);
    m.quad([-half, y0 + 0.02, z0], [-half, y1 + 0.02, z1], [half, y1 + 0.02, z1], [half, y0 + 0.02, z0], 1, 1);
    m.tint('#8b8983', 0.92);
    m.quad([half, -0.5, z0], [half, y0 + 0.02, z0], [half, y1 + 0.02, z1], [half, -0.5, z1]);
    m.quad([-half, -0.5, z1], [-half, y1 + 0.02, z1], [-half, y0 + 0.02, z0], [-half, -0.5, z0]);
  }
  const top = rise('dock', 1);
  m.tint('#84827c', 0.9).quad([-half, -0.5, length], [half, -0.5, length], [half, top, length], [-half, top, length]);
  m.data = M.iron;
  m.tint('#70757a').box(0, top + 0.012, length - 0.13, 2 * half, 0.03, 0.26);
  m.data = M.plain;
  stripes(m, -half, half, top - 0.1, length + 0.03, 0.06);
  // Rubber buffers under the lip.
  m.tint('#202022').box(-half * 0.6, top * 0.5, length + 0.09, 0.3, 0.5, 0.18).box(half * 0.6, top * 0.5, length + 0.09, 0.3, 0.5, 0.18);
  return m.build();
}

/** Puts them all up; returns [{...jump, foot, lip, y0, y1}]. */
export function buildRamps(world) {
  const material = propMaterial({ key: 'ramp', side: THREE.DoubleSide });
  for (const [kind, make] of [['dirt', heap], ['site', boards], ['dock', dock]]) G.field.define(`ramp_${kind}`, [{ geometry: make(), material, far: 320, cast: true }]);
  return JUMPS.map((jump) => {
    const { kind, x, z, h } = jump;
    const { length, half } = RAMPS[kind];
    const [s, c] = [Math.sin(h), Math.cos(h)];
    const y0 = world.height(x, z, 1e9);
    const lip = { x: x + s * length, z: z + c * length };
    const y1 = world.height(lip.x, lip.z, 1e9);
    const loose = kind === 'dirt';
    const [wide, long] = [half + (loose ? SIDE : 0), length + (loose ? TAIL : 0)];
    const xs = [-wide, wide].flatMap((a) => [a * c, a * c + s * long]).map((v) => v + x);
    const zs = [-wide, wide].flatMap((a) => [-a * s, -a * s + c * long]).map((v) => v + z);
    const slope = (y1 - y0) / length;
    (world.floors ??= []).push({
      name: 'ramp', step: 1.4, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs),
      at(px, pz) {
        const dx = px - x, dz = pz - z;
        const along = dx * s + dz * c;
        const up = shape(kind, dx * c - dz * s, along);
        return up === null ? null : y0 + slope * along + up;
      },
    });
    if (!loose) {
      // Too steep to be driven into from behind or from the side, and never in the way of whoever goes up.
      const p = (a, b) => [x + a * c + b * s, z - a * s + b * c];
      const high = (b) => y0 + slope * b + rise(kind, b / length);
      const wall = (a, b, top) => world.solid.addSeg(...a, ...b, Math.min(y0, y1) - 1, top, { name: 'ramp' });
      wall(p(-half, length), p(half, length), high(length) - 0.85);
      for (let k = 5; k < 10; k++) for (const e of [-1, 1]) wall(p(e * half, (length * k) / 10), p(e * half, (length * (k + 1)) / 10), high((length * k) / 10) - 0.45);
    }
    G.vehicles?.clear(x + s * length * 0.5, z + c * length * 0.5, length * 0.6 + 1.5);
    G.field.add(`ramp_${kind}`, x, y0 + 0.01, z, h, 1, 1, 1, null, -Math.atan(slope));
    return { ...jump, lip, foot: { x, z }, y0, y1, top: y1 + rise(kind, 1) };
  });
}
