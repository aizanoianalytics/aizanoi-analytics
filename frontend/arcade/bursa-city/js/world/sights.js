/**
 * What makes a detour worth it: a stage with a clef, a stone water lily, a shadow theatre, a market in the open, a
 * half-pipe, a stork; paint on blind gables, the names of the parks at their gates, flags and lights on the avenues.
 *
 * Planned after everything else and only on ground that is still free, with dice by place: nothing moves for it.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { NOOKS } from '../data/nooks.js';
import { festive } from '../data/festive.js';
import { M, propMaterial } from '../gfx/props.js';
import { Mesher } from '../gfx/mesher.js';
import { SURF } from './data.js';
import { inCity } from './bounds.js';
import { F } from './facades.js';
import { publicPlace } from './names.js';
import { face, signMaterial, solid } from './dressing.js';
import { beam } from './lifekit.js';
import { deck, frame } from './nooks.js';
import { MURALS, paintSheet } from './murals.js';

const GREEN = new Set([SURF.lawn, SURF.yard, SURF.paved]);
const ROUGH = new Set([SURF.lawn, SURF.yard, SURF.soil, SURF.crop, SURF.track, SURF.paved]);
const OPEN = new Set([SURF.lawn, SURF.yard, SURF.paved, SURF.concrete, SURF.apron, SURF.service]);
const TAU = Math.PI * 2;
const use = (m, preset, hex, k) => ((m.data = M[preset]), m.tint(hex, k));
const glow = (m, hex, k) => ((m.data = [0, 0.5, 0, k]), m.tint(hex));
/** Place in the frame of something at p that looks along `a`: s to its side, d before it. */
const from = (p, a, s, d) => [p[0] + Math.cos(a) * s + Math.sin(a) * d, p[1] - Math.sin(a) * s + Math.cos(a) * d];
/** Looks at the nearest street, where people come from. */
const facing = (world, p) => {
  const road = world.nearestRoad(p[0], p[1], (r) => r.cls !== 'service');
  return road ? Math.atan2(road.x - p[0], road.z - p[1]) : 0;
};
/** A round slab that follows no slope: its foot goes into the ground. */
const disc = (m, r, y0, y1, seg = 24) => m.tube(0, y0, 0, r, r, y1 - y0, seg);
/** Something one steps on, round, `h` over the ground in the middle. */
function podium(world, p, r, h, inner = 0) {
  const y = world.terrain(...p) + h;
  world.floors.push({ x0: p[0] - r, x1: p[0] + r, z0: p[1] - r, z1: p[1] + r, indoors: true, at: (x, z) => ((q) => (q < r && q >= inner ? y : null))(Math.hypot(x - p[0], z - p[1])) });
}
/** The crowns, by cells of 12 m: posts say where a trunk stands, not how far its leaves hang over. */
let crowns = null;
const cell = (x, z) => Math.floor(x / 12) * 4096 + Math.floor(z / 12);
function plantCrowns(world) {
  crowns = new Map();
  for (const [x, z] of world.trees) (crowns.get(cell(x, z)) ?? crowns.set(cell(x, z), []).get(cell(x, z))).push([x, z]);
}
function treesWithin(x, z, r) {
  let n = 0;
  for (let i = -Math.ceil(r / 12); i <= Math.ceil(r / 12); i++) for (let j = -Math.ceil(r / 12); j <= Math.ceil(r / 12); j++)
    for (const t of crowns.get(cell(x + i * 12, z + j * 12)) ?? []) if (Math.hypot(t[0] - x, t[1] - z) < r) n++;
  return n;
}
/** Trees in a strip `wide` to either side of the way from (x, z) along (fx, fz), from `near` to `far` metres out. */
function treesBefore(x, z, fx, fz, near, far, wide) {
  let n = 0;
  for (let d = near; d <= far; d += 6) for (const [i, j] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]])
    for (const t of crowns.get(cell(x + fx * d + i * 12, z + fz * d + j * 12)) ?? []) {
      const [dx, dz] = [t[0] - x, t[1] - z], along = dx * fx + dz * fz;
      if (along >= d - 3 && along < d + 3 && Math.abs(dx * fz - dz * fx) < wide) n++;
    }
  return n;
}
/** As life.spot, first under the open sky, then with a tree close by, then anywhere. */
function clearing(life, at, reach, r, surfaces, opts, open, test = null) {
  for (const [keep, room] of [[open, r + 3], [open * 0.75, r + 1], [open * 0.6, 0], [0, 0]]) {
    const p = life.spot(...at, reach, r, surfaces, opts, (x, z) => (!keep || !treesWithin(x, z, keep)) && (!room || !life.ground.hits(x, z, room)) && (!test || test(x, z)));
    if (p) return p;
  }
  return null;
}
/** Both sides of a flat shape. */
const both = (m, a, b, c, d) => m.quad(a, b, c, d).quad(b, a, d, c);
/** A bench without a back, along x. */
function bench(m, x, z, a, w = 1.8) {
  m.at(x, 0, z, a, () => {
    use(m, 'plain', 0x9d9789).box(-w / 2 + 0.25, 0.2, 0, 0.18, 0.44, 0.38, '-y').box(w / 2 - 0.25, 0.2, 0, 0.18, 0.44, 0.38, '-y');
    for (const q of [-0.14, 0, 0.14]) use(m, 'plain', 0x8a5f3c, 1 + q * 0.6).box(0, 0.45, q, w, 0.05, 0.12);
  });
}

const SIGHTS = {
  clef(life, n) {
    const { world } = life;
    const p = clearing(life, n.at, 75, 4.6, GREEN, { step: 0.55 }, 7);
    if (!p) return null;
    const a = facing(world, p);
    life.put(true, p[0], world.terrain(...p), p[1], a, (m) => {
      use(m, 'plain', 0xb9b2a3);
      disc(m, 2.7, -0.8, 0.36, 28);
      use(m, 'plain', 0x8f3a2e);
      disc(m, 2.45, 0.36, 0.38, 28);
      // The clef, bent out of one pipe: [side, height] in units of its size, drawn after the sign itself.
      const c = [[0.02, 0.36], [0.2, 0.3], [0.2, 0.44], [0.02, 0.5], [-0.2, 0.42], [-0.24, 0.24], [-0.02, 0.1], [0.26, 0.14], [0.36, 0.34], [0.24, 0.56], [-0.02, 0.6], [-0.3, 0.7], [-0.4, 0.95], [-0.2, 1.2], [0.12, 1.42], [0.22, 1.66], [0.12, 1.84], [-0.02, 1.7], [-0.02, 1.4], [0.1, 0.6], [0.16, 0], [0.08, -0.18], [-0.12, -0.16], [-0.1, -0.02]];
      const S = 2, curve = new THREE.CatmullRomCurve3(c.map(([x, y]) => new THREE.Vector3(x * S, 0.8 + y * S, -1.6)));
      m.data = [0, 0.35, 0.2, 0.22];
      m.tint(0xb8231c);
      const pts = curve.getPoints(60).map((q) => q.toArray());
      for (let i = 1; i < pts.length; i++) beam(m, pts[i - 1], pts[i], 0.13);
      use(m, 'steel', 0x9aa0a2).box(0.3, 0.7, -1.6, 0.1, 0.8, 0.1);
      // Three rows to sit on, bent around the stage.
      for (const [r, h] of [[4, 0.42], [5.05, 0.72]]) for (let i = 0; i < 9; i++) {
        const u = -1.05 + (i * 2.1) / 8;
        m.at(Math.sin(u) * r, 0, Math.cos(u) * r, u, () => {
          use(m, 'plain', i % 2 ? 0xa8a192 : 0xb0a99a).box(0, h / 2 - 0.4, 0, (r * 2.1) / 8 + 0.02, h + 0.8, 0.62, '-y');
          use(m, 'plain', 0x8a6844).box(0, h + 0.03, 0, (r * 2.1) / 8 - 0.12, 0.05, 0.46);
        });
      }
    }, 'clef');
    podium(world, p, 2.7, 0.38);
    life.hold(...p, 5.3, 2.4, [[0.3, -1.6, 0.2], [-0.4, -1.6, 0.25]], a);
    for (const [r, h] of [[4, 0.42], [5.05, 0.72]]) for (const u of [-1.05, -0.8, -0.53, 0.53, 0.8, 1.05]) {
      const [x, z] = from(p, a, Math.sin(u) * r, Math.cos(u) * r);
      world.solid.addPost(x, z, 0.36, world.terrain(x, z) - 1, world.terrain(x, z) + h, 'life');
    }
    life.bare(...p, 4.6);
    return { x: p[0], z: p[1], y: world.terrain(...p) + 0.38, r: 4.5, look: a + Math.PI };
  },

  lily(life, n) {
    const { world } = life;
    const p = clearing(life, n.at, 90, 4, GREEN, { step: 0.45 }, 8);
    if (!p) return null;
    const y = world.terrain(...p);
    life.put(true, p[0], y, p[1], 0, (m) => {
      const R = 3.1, seg = 28;
      for (let i = 0; i < seg; i++) {
        const [u, v] = [(i / seg) * TAU, ((i + 1) / seg) * TAU];
        const at = (r, h, q) => [Math.sin(q) * r, h, Math.cos(q) * r];
        use(m, 'plain', i % 2 ? 0xb7ae9b : 0xaca391);
        m.quad(at(R + 0.4, -0.7, u), at(R + 0.4, -0.7, v), at(R + 0.4, 0.42, v), at(R + 0.4, 0.42, u)).quad(at(R, 0.42, u), at(R + 0.4, 0.42, u), at(R + 0.4, 0.42, v), at(R, 0.42, v)).quad(at(R, 0.1, v), at(R, 0.1, u), at(R, 0.42, u), at(R, 0.42, v));
        m.data = [0, 0.05, 0.1, 0];
        m.tint(0x1b3a35).tri([0, 0.27, 0], at(R, 0.27, u), at(R, 0.27, v));
      }
      // Leaves on the water, each with its notch.
      for (let i = 0; i < 11; i++) {
        const [q, d, r] = [i * 2.4, 1.35 + (i % 3) * 0.5, 0.26 + (i % 4) * 0.06];
        m.data = [0, 0.45, 0, 0];
        m.tint(i % 3 ? 0x3f7a3a : 0x55863a);
        const c = [Math.sin(q) * d, 0.285, Math.cos(q) * d];
        for (let k = 0; k < 9; k++) {
          const [b, e] = [q + 0.25 + (k * 5.8) / 9, q + 0.25 + ((k + 1) * 5.8) / 9];
          m.tri(c, [c[0] + Math.sin(b) * r, 0.285, c[2] + Math.cos(b) * r], [c[0] + Math.sin(e) * r, 0.285, c[2] + Math.cos(e) * r]);
        }
      }
      use(m, 'plain', 0xa49b89).tube(0, 0, 0, 0.5, 0.34, 1, 12);
      // The flower: three rings of petals, each a hollow blade.
      for (const [count, len, lift, wide, hex, off] of [[10, 1.75, 0.42, 0.42, 0xe8e2da, 0], [9, 1.4, 0.85, 0.36, 0xf1e6e4, 0.3], [7, 0.95, 1.25, 0.28, 0xf3d9dd, 0.1]])
        for (let i = 0; i < count; i++) m.at(0, 0.95, 0, (i / count) * TAU + off, () => {
          const at = (t, s) => {
            const w = wide * Math.sin(Math.PI * (0.14 + 0.86 * t) ** 0.85) * s;
            return [w, Math.sin(t * lift * 1.25) * len * 0.95 + (s * s - 1) * 0.07 * (1 - t), Math.cos(t * lift) * t * len];
          };
          m.data = [0, 0.38, 0, 0.03];
          for (let k = 0; k < 5; k++) for (const [s0, s1] of [[-1, 0], [0, 1]]) {
            m.tint(hex, 0.78 + k * 0.055);
            both(m, at(k / 5, s0), at(k / 5, s1), at((k + 1) / 5, s1), at((k + 1) / 5, s0));
          }
        });
      m.data = [0, 0.5, 0, 0.4];
      m.tint(0xe0a92c).sphere(0, 1.12, 0, 0.3, 10, 6, 0.8);
    }, 'lily');
    life.hold(...p, 4, 0.45, [[0, 0, 3.5]]);
    world.solid.addPost(p[0], p[1], 1.3, y - 1, y + 2.4, 'life');
    const a = facing(world, p);
    for (const s of [-1, 1]) {
      const q = from(p, a, s * 4.7, 0.6);
      if (life.free(...q, 0.9, GREEN)) life.put(false, q[0], world.height(...q), q[1], a + s * 1.57, (m) => bench(m, 0, 0, 0)), life.hold(...q, 0.9, 0.5, [[-0.5, 0, 0.25], [0.5, 0, 0.25]], a + s * 1.57);
    }
    return { x: p[0], z: p[1], y, r: 6.5 };
  },

  shadow(life, n) {
    const { world } = life;
    const p = clearing(life, n.at, 80, 3.2, GREEN, { step: 0.45 }, 6);
    if (!p) return null;
    const a = facing(world, p);
    life.put(true, p[0], world.terrain(...p), p[1], a, (m, r, sign) => {
      use(m, 'plain', 0x6a4427).box(0, 0.12, -1.6, 4, 0.75, 1.9, '-y');
      use(m, 'plain', 0x7d2430).box(-1.75, 1.7, -1, 0.5, 2.5, 0.7).box(1.75, 1.7, -1, 0.5, 2.5, 0.7).box(0, 2.85, -1, 4, 0.45, 0.8).box(0, 0.75, -0.95, 3.1, 0.55, 0.6);
      m.tint(0x4f1720).box(0, 1.75, -1.95, 3.9, 2.4, 1.2, '-y+z');
      use(m, 'plain', 0xd9ae4a);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) m.box(s * (1.56 + i * 0.13), 1.75, -0.63, 0.03, 2.2, 0.03);
      for (let i = 0; i < 16; i++) m.tint(i % 2 ? 0xd9ae4a : 0x7d2430).tri([-2 + i * 0.25, 2.64, -0.58], [-1.875 + i * 0.25, 2.42, -0.58], [-1.75 + i * 0.25, 2.64, -0.58]);
      sign('perde', 2.95, 1.65, 1.82, -0.62, 0.42);
      sign('karagoz', 3.2, 0.36, 2.86, -0.59, 0.12);
      for (const [z, w] of [[1.1, 2.8], [2.1, 3.2]]) for (const x of [-w / 4 - 0.1, w / 4 + 0.1]) bench(m, x, z, 0, w / 2);
    }, 'shadow');
    life.hold(...p, 3.4, 3, [[-1.4, -1.5, 0.8], [0, -1.6, 0.9], [1.4, -1.5, 0.8]], a);
    for (const [z, w] of [[1.1, 1.3], [2.1, 1.5]]) for (const x of [-w, -w / 2, w / 2, w]) world.solid.addPost(...from(p, a, x, z), 0.24, world.terrain(...p) - 1, world.terrain(...p) + 0.5, 'life');
    const at = from(p, a, 0, 2.9);
    return { x: at[0], z: at[1], y: world.height(...at), r: 4, look: a + Math.PI };
  },

  terrace(life, n) {
    const { world } = life;
    // Uludağ stands in the south-east: no house may stand in front of it, and as few trees as can be.
    const [fx, fz] = [Math.sin(0.92), Math.cos(0.92)];
    let p = null;
    for (const most of [0, 1, 3, 99]) p ??= life.spot(...n.at, 260, 3.4, ROUGH, { step: 0.9 }, (x, z) => [10, 18, 28, 40, 55, 70].every((d) => world.surface(x + fx * d, z + fz * d) !== SURF.building) && treesBefore(x, z, fx, fz, 3, 60, 9) <= most);
    if (!p) return null;
    const a = 0.92, y = world.terrain(...p);
    const top = 0.55;
    life.put(true, p[0], y, p[1], a, (m) => {
      use(m, 'plain', 0x9f998b).box(0, top / 2 - 0.6, 0, 6, top + 1.2, 4.4, '-y+y');
      for (let i = 0; i < 20; i++) use(m, 'plain', 0x8c6545, 0.86 + ((i * 7) % 5) * 0.06).box(-2.85 + i * 0.3, top - 0.02, 0, 0.27, 0.06, 4.4, '-y');
      use(m, 'iron', 0x3c4346);
      for (let i = 0; i <= 6; i++) m.box(-2.95 + (i * 5.9) / 6, top + 0.52, 2.12, 0.05, 1.04, 0.05);
      for (const s of [-1, 1]) for (const z of [0, 1.05]) m.box(s * 2.95, top + 0.52, z, 0.05, 1.04, 0.05);
      m.box(0, top + 1.06, 2.12, 6, 0.06, 0.09);
      for (const s of [-1, 1]) m.box(s * 2.95, top + 1.06, 1.05, 0.09, 0.06, 2.2);
      use(m, 'glass', 0x9fb4b6).box(0, top + 0.5, 2.12, 5.8, 0.72, 0.012);
      // The board leans on two feet and names what one sees.
      use(m, 'iron', 0x3c4346).box(-0.9, top + 0.45, 1.55, 0.07, 0.9, 0.07).box(0.9, top + 0.45, 1.55, 0.07, 0.9, 0.07);
      m.at(0, top + 0.98, 1.55, 0, () => {
        both(m, [-1.35, -0.02, -0.34], [1.35, -0.02, -0.34], [1.35, 0.3, 0.3], [-1.35, 0.3, 0.3]);
      });
      for (const s of [-1.6, 1.6]) m.at(0, top, 0, 0, () => bench(m, s, -0.6, 0, 2));
      use(m, 'plain', 0x9f998b).box(0, top / 2 - 0.35, -2.5, 2.4, top * 0.5 + 0.55, 0.7, '-y');
    }, 'terrace');
    // The printed face of the board, seen from behind it, where one stands.
    life.put(true, p[0], y, p[1], a, Object.assign((m, r, sign) => {
      const [u, v, du, dv] = sign.uv('pano');
      m.data = [0, 0.4, 0, 0.05];
      m.color = [1, 1, 1];
      m.quad([1.3, top + 0.975, 1.23], [-1.3, top + 0.975, 1.23], [-1.3, top + 1.275, 1.83], [1.3, top + 1.275, 1.83], du, dv, u, v);
    }, { raw: true }));
    const f = frame(p[0], p[1], Math.sin(a), Math.cos(a));
    deck(world, f, -3, 3, -2.2, 2.2, y + top + 0.01);
    deck(world, f, -1.2, 1.2, -2.85, -2.2, y + top * 0.5);
    for (const [q, w] of [[[-3, 2.15], [3, 2.15]], [[-3, -0.1], [-3, 2.15]], [[3, -0.1], [3, 2.15]]]) world.solid.addSeg(...f.at(...q), ...f.at(...w), y - 1, y + top + 1.05, 'life');
    life.hold(...p, 3.6, 1, [[0, 1.55, 0.3]], a);
    for (const s of [-2.2, -1, 1, 2.2]) world.solid.addPost(...from(p, a, s, -0.6), 0.26, y - 1, y + top + 0.45, 'life');
    life.bare(...p, 3.2);
    return { x: p[0], z: p[1], y: y + top, r: 4, look: a };
  },

  bazaar(life, n) {
    const { world } = life;
    const room = (x, z, a) => [-4.4, 0, 4.4].every((s) => [-2.4, 2.4].every((d) => life.free(...from([x, z], a, s, d), 1.5, OPEN, { step: 0.7 })));
    let a = 0;
    const p = clearing(life, n.at, 190, 1.5, OPEN, { step: 0.5 }, 7.5, (x, z) => [0, 0.79, 1.57, 2.36].some((q) => room(x, z, facing(world, [x, z]) + q) && ((a = facing(world, [x, z]) + q), true)));
    if (!p) return null;
    const FRUIT = [[0xb8281c, 0.055], [0xd9781e, 0.06], [0xd9bf2e, 0.055], [0x3c1f3a, 0.06], [0x3f7a2c, 0.05], [0xa8b13a, 0.055], [0x9a6a3f, 0.055], [0xc9502e, 0.05]];
    for (let i = 0; i < 6; i++) {
      const [s, d] = [((i % 3) - 1) * 3.3, i < 3 ? -2.4 : 2.4];
      const [x, z] = from(p, a, s, d), turn = a + (i < 3 ? 0 : Math.PI);
      const y = world.height(x, z);
      life.put(true, x, y, z, turn, (m, r) => {
        use(m, 'steel', 0x9a9ea0);
        for (const u of [-1.4, 1.4]) for (const v of [-0.9, 0.95]) m.box(u, 1.15, v, 0.04, 2.3 + (v < 0 ? 0.3 : 0), 0.04);
        // Striped sheets over the stalls, sagging between the poles, as in every open market.
        const [c1, c2] = [[0x2b5f9a, 0xe9e6dc], [0xb0352b, 0xe9e6dc], [0x2f7a4c, 0xe5d9a0], [0xc98a2c, 0xe9e6dc]][Math.floor(r(1) * 4)];
        for (let k = 0; k < 8; k++) {
          const [u0, u1] = [-1.6 + k * 0.4, -1.2 + k * 0.4], sag = (u) => -0.16 * (1 - (u / 1.6) ** 2);
          use(m, 'plain', k % 2 ? c1 : c2);
          both(m, [u0, 2.32 + sag(u0), 1.35], [u1, 2.32 + sag(u1), 1.35], [u1, 2.62 + sag(u1), -1.05], [u0, 2.62 + sag(u0), -1.05]);
          both(m, [u0, 2.12 + sag(u0), 1.36], [u1, 2.12 + sag(u1), 1.36], [u1, 2.32 + sag(u1), 1.35], [u0, 2.32 + sag(u0), 1.35]);
        }
        use(m, 'plain', 0x2e5a3c).box(0, 0.4, 0.2, 2.8, 0.75, 1.1, '-y+y');
        m.quad([-1.45, 0.72, 0.85], [1.45, 0.72, 0.85], [1.45, 0.98, -0.35], [-1.45, 0.98, -0.35]);
      }, 'bazaar');
      life.put(false, x, y, z, turn, (m, r) => {
        for (let k = 0; k < 8; k++) {
          const [hex, size] = FRUIT[Math.floor(r(k + 3) * FRUIT.length)];
          const [cx, row] = [-1.05 + (k % 4) * 0.7, k < 4 ? 0 : 1];
          const [cz, cy] = [0.52 - row * 0.58, 0.8 + row * 0.13];
          use(m, 'plain', [0x2c5f94, 0x9a3a2a, 0x3c7a45, 0x33363a][Math.floor(r(k + 13) * 4)]).box(cx, cy + 0.05, cz + 0.27, 0.62, 0.14, 0.03).box(cx - 0.31, cy + 0.07, cz, 0.03, 0.12, 0.54).box(cx + 0.31, cy + 0.07, cz, 0.03, 0.12, 0.54);
          use(m, 'plain', hex, 0.55).box(cx, cy + 0.06, cz, 0.58, 0.1, 0.5);
          m.data = [0, 0.45, 0, 0];
          for (let q = 0; q < 16; q++) m.tint(hex, 0.8 + r(k * 16 + q + 40) * 0.4).sphere(cx - 0.21 + (q % 4) * 0.14 + (Math.floor(q / 4) % 2) * 0.05, cy + 0.13 + (q % 4 === 1 || q % 4 === 2 ? 0.04 : 0), cz - 0.18 + Math.floor(q / 4) * 0.12, size * 1.25, 5, 3);
          if (r(k + 90) < 0.7) use(m, 'plain', 0xf1ecd8).box(cx, cy + 0.3, cz - 0.1, 0.16, 0.12, 0.01), use(m, 'plain', 0x8a6a45).box(cx, cy + 0.2, cz - 0.1, 0.01, 0.12, 0.01);
        }
        use(m, 'steel', 0xc4c8c9).tube(1.15, 1.02, -0.2, 0.16, 0.16, 0.05, 10).box(1.15, 0.98, -0.2, 0.22, 0.1, 0.24);
        use(m, 'plain', 0xb08a58).box(-1.75, 0.2, -0.3, 0.42, 0.4, 0.4, '-y').box(-1.72, 0.52, -0.33, 0.4, 0.24, 0.36);
      });
      life.hold(x, z, 1.7, 2, [[-1, 0.2, 0.55], [0, 0.2, 0.6], [1, 0.2, 0.55]], turn);
    }
    return { x: p[0], z: p[1], y: world.height(...p), r: 4.5, look: a + 1.57 };
  },

  wagon(life, n) {
    const { world } = life;
    let a = 0;
    const p = clearing(life, n.at, 170, 1.6, GREEN, { step: 0.4 }, 8, (x, z) => [0, 1.57, 0.79, 2.36].some((q) => {
      const t = facing(world, [x, z]) + q;
      return [-4, -2, 2, 4].every((s) => life.free(...from([x, z], t, s, 0), 1.6, GREEN, { step: 0.55 })) && life.free(...from([x, z], t, 0, 3), 1.2, GREEN, { step: 0.55 }) && ((a = t), true);
    }));
    if (!p) return null;
    const y = Math.max(...[-4, 0, 4].map((s) => world.terrain(...from(p, a, s, 0))));
    life.put(true, p[0], y, p[1], a, (m, r, sign) => {
      const [L, W] = [9.4, 2.4];
      for (const z of [-0.72, 0.72]) use(m, 'steel', 0x7a5b47).box(0, 0.05, z, 11.4, 0.14, 0.08);
      for (let i = 0; i < 13; i++) use(m, 'plain', 0x54402f).box(-5.4 + i * 0.9, -0.12, 0, 0.24, 0.24, 2.3);
      use(m, 'iron', 0x26292a).box(0, 0.62, 0, L - 0.5, 0.3, 1.9);
      for (const x of [-3.1, -1.9, 1.9, 3.1]) for (const z of [-0.72, 0.72]) for (let k = 0; k < 8; k++) {
        const [u, v] = [(k / 8) * TAU, ((k + 1) / 8) * TAU], s = Math.sign(z), o = z + s * 0.06;
        const t = [[x, 0.42, o], [x + Math.cos(u) * 0.36, 0.42 + Math.sin(u) * 0.36, o], [x + Math.cos(v) * 0.36, 0.42 + Math.sin(v) * 0.36, o]];
        m.tint(k % 2 ? 0x4a4d4e : 0x3d4041);
        s > 0 ? m.tri(...t) : m.tri(t[0], t[2], t[1]);
      }
      // Red below, cream above, a row of windows, a rounded roof.
      use(m, 'gloss', 0x9c2520).data = [0, 0.4, 0.05, 0];
      m.box(0, 1.25, 0, L, 0.95, W);
      m.tint(0xe8dfc4).box(0, 1.78, 0, L + 0.02, 0.12, W + 0.02).box(0, 2.78, 0, L, 0.3, W);
      for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) m.box(-L / 2 + 0.07 + (i * (L - 0.14)) / 8, 2.24, s * (W / 2 - 0.05), 0.14, 0.82, 0.1);
      m.data = [0, 0.12, 0, 0.13];
      m.tint(0x8a7a55).box(0, 2.24, 0, L - 0.12, 0.8, W - 0.16);
      use(m, 'plain', 0x8f8a7c);
      for (const [z0, y0, z1, y1] of [[-1.25, 2.9, -0.8, 3.16], [-0.8, 3.16, 0, 3.25], [0, 3.25, 0.8, 3.16], [0.8, 3.16, 1.25, 2.9]]) m.quad([-L / 2 - 0.15, y1, z1], [-L / 2 - 0.15, y0, z0], [L / 2 + 0.15, y0, z0], [L / 2 + 0.15, y1, z1]);
      for (const e of [-1, 1]) for (const [q, w] of [[-1.25, -0.8], [-0.8, 0.8], [0.8, 1.25]]) {
        const h = (z) => (Math.abs(z) > 1 ? 2.9 : 3.16), c = [[(e * L) / 2, 2.9, q], [(e * L) / 2, 2.9, w], [(e * L) / 2, h(w), w], [(e * L) / 2, h(q), q]];
        m.quad(...(e < 0 ? c : c.reverse()));
      }
      use(m, 'plain', 0x3a2a20).box(-3.9, 1.85, W / 2 + 0.02, 0.95, 2, 0.05);
      m.data = [0, 0.12, 0, 0.2];
      m.tint(0xd8b77a).box(-3.9, 2.3, W / 2 + 0.05, 0.62, 0.7, 0.02);
      use(m, 'plain', 0x7a5a3a).box(-3.9, 0.2, W / 2 + 0.75, 1.2, 0.4, 0.35, '-y').box(-3.9, 0.38, W / 2 + 0.3, 1.2, 0.76, 0.6, '-y');
      sign('vagon', 3.2, 0.34, 1.32, W / 2 + 0.03, 0.05);
      sign('hat', 1.5, 0.28, 2.8, W / 2 + 0.03, 0.4);
      // An awning over the tables, bulbs along its edge.
      use(m, 'plain', 0x9c2520);
      for (let k = 0; k < 10; k++) m.tint(k % 2 ? 0x9c2520 : 0xe8dfc4), both(m, [-2.6 + k * 0.7, 2.28, 3.3], [-1.9 + k * 0.7, 2.28, 3.3], [-1.9 + k * 0.7, 2.62, 1.22], [-2.6 + k * 0.7, 2.62, 1.22]);
      use(m, 'iron', 0x2c3032).box(-2.55, 1.1, 3.25, 0.05, 2.36, 0.05).box(4.35, 1.1, 3.25, 0.05, 2.36, 0.05);
      glow(m, 0xffd08a, 1);
      for (let k = 0; k < 11; k++) m.sphere(-2.5 + k * 0.69, 2.22, 3.3, 0.045, 6, 4);
      for (const x of [-1.2, 1, 3.2]) {
        use(m, 'plain', 0x6e4b30).box(x, 0.72, 2.4, 0.8, 0.05, 0.8);
        use(m, 'iron', 0x2c3032).tube(x, 0, 2.4, 0.04, 0.04, 0.7, 6, false);
        for (const s of [-1, 1]) use(m, 'plain', 0x3f6a58).box(x + s * 0.7, 0.44, 2.4, 0.4, 0.05, 0.4).box(x + s * 0.88, 0.7, 2.4, 0.04, 0.45, 0.38).box(x + s * 0.7, 0.2, 2.4, 0.05, 0.44, 0.3);
      }
    }, 'wagon');
    life.hold(...p, 2, 3, [], a);
    const f = frame(p[0], p[1], Math.sin(a), Math.cos(a));
    for (const [q, w] of [[[-4.7, 1.2], [4.7, 1.2]], [[-4.7, -1.2], [4.7, -1.2]], [[-4.7, -1.2], [-4.7, 1.2]], [[4.7, -1.2], [4.7, 1.2]]]) world.solid.addSeg(...f.at(...q), ...f.at(...w), y - 1, y + 3.2, 'life');
    for (const x of [-1.2, 1, 3.2]) world.solid.addPost(...from(p, a, x, 2.4), 0.5, y - 1, y + 0.9, 'life');
    for (const s of [-4, -2, 0, 2, 4]) life.ground.add(...from(p, a, s, 0), 1.6), life.bare(...from(p, a, s, 1), 2.2);
    const at = from(p, a, 0, 3.4);
    return { x: at[0], z: at[1], y: world.height(...at), r: 5, look: a + Math.PI };
  },

  skate(life, n) {
    const { world } = life;
    let a = 0;
    const p = clearing(life, n.at, 260, 2.6, OPEN, { step: 0.45 }, 8, (x, z) => [0, 0.79, 1.57, 2.36].some((q) => [-5, -2.6, 2.6, 5].every((d) => life.free(...from([x, z], q, 0, d), 2.4, OPEN, { step: 0.75 })) && ((a = q), true)));
    if (!p) return null;
    const [HALF, R, W] = [6.6, 2.2, 2.5];
    const base = Math.max(...[-6, -3, 0, 3, 6].map((d) => world.terrain(...from(p, a, 0, d)))) + 0.12;
    /** The curve: flat in the middle, a quarter of a circle at either end, then a deck to turn on. */
    const rise = (d) => {
      const q = Math.abs(d) - (HALF - 1 - 1.75);
      return q <= 0 ? 0 : q >= 1.75 ? 1.42 : R - Math.sqrt(Math.max(0, R * R - (q * 1.16) ** 2));
    };
    life.put(true, p[0], base, p[1], a, (m) => {
      const N = 34, z = (i) => -HALF + (2 * HALF * i) / N;
      for (let i = 0; i < N; i++) {
        const [z0, z1, y0, y1] = [z(i), z(i + 1), rise(z(i)), rise(z(i + 1))];
        use(m, 'plain', Math.abs((z0 + z1) / 2) > HALF - 1 ? 0x6b6f70 : 0xa9a69c, 0.94 + (i % 3) * 0.04);
        m.quad([-W, y0, z1 > z0 ? z0 : z1], [-W, y1, z1], [W, y1, z1], [W, y0, z0]);
        // Painted by whoever comes at night.
        for (const s of [-1, 1]) {
          use(m, 'plain', [0x2f7f8a, 0xd9702e, 0xe0b23a, 0x8a3f6a, 0x3f6f9a][Math.floor(i / 3) % 5]);
          const c = [[s * W, -1, z0], [s * W, -1, z1], [s * W, y1, z1], [s * W, y0, z0]];
          m.quad(...(s < 0 ? c : c.reverse()));
        }
      }
      for (const e of [-1, 1]) {
        for (let k = 0; k < 5; k++) {
          const [x0, x1] = [-W + k, -W + k + 1], c = [[x0, -1, e * HALF], [x1, -1, e * HALF], [x1, rise(HALF), e * HALF], [x0, rise(HALF), e * HALF]];
          use(m, 'plain', [0x2f7f8a, 0xd9702e, 0xe0b23a, 0x3f6f9a, 0x8a4a5a][k]);
          m.quad(...(e > 0 ? c : c.reverse()));
        }
        use(m, 'steel', 0xb9bdbf).box(0, 1.44, e * (HALF - 1), W * 2, 0.06, 0.06);
        for (const h of [0.55, 1.05]) m.box(0, 1.42 + h, e * (HALF - 0.04), W * 2, 0.04, 0.04);
        for (const x of [-W + 0.05, 0, W - 0.05]) m.box(x, 1.95, e * (HALF - 0.04), 0.05, 1.05, 0.05);
      }
    }, 'skate');
    const f = frame(p[0], p[1], Math.sin(a), Math.cos(a));
    const c = [[-W, -HALF], [W, -HALF], [-W, HALF], [W, HALF]].map(([t, o]) => f.at(t, o));
    world.floors.push({
      x0: Math.min(...c.map((q) => q[0])), x1: Math.max(...c.map((q) => q[0])), z0: Math.min(...c.map((q) => q[1])), z1: Math.max(...c.map((q) => q[1])), step: 1.4,
      at(x, z) {
        const [dx, dz] = [x - f.x, z - f.z], [t, o] = [dx * f.nz - dz * f.nx, dx * f.nx + dz * f.nz];
        return Math.abs(t) > W || Math.abs(o) > HALF ? null : base + rise(o);
      },
    });
    for (const e of [-1, 1]) world.solid.addSeg(...f.at(-W, e * HALF), ...f.at(W, e * HALF), base - 1, base + 2.4, 'life');
    // One gets in at the flat middle; beside the slopes is a wall.
    for (const e of [-1, 1]) for (const s of [-1, 1]) for (const [d0, d1] of [[4.7, 5.2], [5.2, HALF]]) world.solid.addSeg(...f.at(s * W, e * d0), ...f.at(s * W, e * d1), base - 1, base + rise(d0) - 0.05, 'life');
    for (const d of [-5, -2.5, 0, 2.5, 5]) life.ground.add(...from(p, a, 0, d), 2.6), life.bare(...from(p, a, 0, d), 2.6);
    return { x: p[0], z: p[1], y: base, r: 6, look: a };
  },

  cocoon(life, n) {
    const { world } = life;
    const p = clearing(life, n.at, 90, 2.4, GREEN, { step: 0.5 }, 7);
    if (!p) return null;
    const a = facing(world, p);
    life.put(true, p[0], world.terrain(...p), p[1], a, (m, r, sign) => {
      use(m, 'plain', 0x9d9789).box(0, 0.15, 0, 3.2, 0.9, 2.2, '-y');
      m.tint(0xada795).box(0, 0.64, 0, 2.7, 0.1, 1.8);
      // A leaf of the mulberry for a bed, on it the cocoon wound of thread.
      use(m, 'iron', 0x5d6f43);
      for (let i = 0; i < 12; i++) {
        const [u, v] = [(i / 12) * TAU, ((i + 1) / 12) * TAU], q = (t) => [Math.cos(t) * 1.7, 0.95 + Math.cos(t * 2) * 0.1 + Math.abs(Math.sin(t)) * 0.28, Math.sin(t) * 0.95];
        const [b, c] = [q(u), q(v)];
        m.tri([0, 0.72, 0], c, b).tri([0, 0.72, 0], b, c);
      }
      const [N, S, o] = [30, 18, m.count];
      const half = (x) => 0.6 * Math.max(0, 1 - Math.abs(x / 1.2) ** 2.6) ** 0.5 * (1 - 0.13 * Math.exp(-((x / 0.35) ** 2)));
      m.data = [0, 0.38, 0, 0.03];
      for (let i = 0; i <= N; i++) {
        const x = -1.2 * Math.cos((i / N) * Math.PI), w = half(x), slope = (half(x + 0.01) - half(x - 0.01)) / 0.02;
        m.tint(0xefe6cf, i % 2 ? 1 : 0.93);
        for (let k = 0; k <= S; k++) {
          const q = (k / S) * TAU, L = Math.hypot(1, Math.min(9, Math.abs(slope)));
          m.vert(x, 1.5 + Math.sin(q) * w, Math.cos(q) * w, -Math.sign(slope) * Math.min(9, Math.abs(slope)) / L, Math.sin(q) / L, Math.cos(q) / L);
        }
      }
      for (let i = 0; i < N; i++) for (let k = 0; k < S; k++) {
        const q = o + i * (S + 1) + k;
        m.i.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2);
      }
      sign('ipek', 1.7, 0.42, 0.34, 1.102, 0.06);
    }, 'cocoon');
    life.hold(...p, 2.4, 2, [[-0.9, 0, 0.95], [0, 0, 1.05], [0.9, 0, 0.95]], a);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4.5, look: a + Math.PI };
  },

  stork(life, n) {
    const { world } = life;
    const p = clearing(life, n.at, 330, 1, ROUGH, { step: 0.7 }, 14, (x, z) => { const q = world.nearestRoad(x, z); return q && q.d > q.road.width / 2 + 2 && q.d < 26; });
    if (!p) return null;
    const a = facing(world, p), H = 8.4;
    life.put(true, p[0], world.terrain(...p), p[1], a, (m, r) => {
      use(m, 'plain', 0x6b563f).tube(0, -0.4, 0, 0.17, 0.12, H + 0.4, 8, false);
      for (const q of [0, 1.05, 2.1]) beam(m, [Math.sin(q) * 0.75, H - 0.02, Math.cos(q) * 0.75], [-Math.sin(q) * 0.75, H - 0.02, -Math.cos(q) * 0.75], 0.07);
      for (let i = 0; i < 90; i++) {
        const [q, d, h] = [r(i) * TAU, 0.35 + r(i + 100) * 0.42, r(i + 200) * 0.55], t = q + 1.2 + r(i + 300) * 0.9, L = 0.35 + r(i + 400) * 0.4;
        use(m, 'plain', 0x6f5a40, 0.6 + r(i + 500) * 0.7);
        beam(m, [Math.sin(q) * d, H + h, Math.cos(q) * d], [Math.sin(q) * d + Math.sin(t) * L, H + h + (r(i + 600) - 0.4) * 0.16, Math.cos(q) * d + Math.cos(t) * L], 0.028);
      }
      use(m, 'plain', 0x7a6547).tube(0, H + 0.02, 0, 0.55, 0.72, 0.5, 11);
      /** A stork on two long legs, looking along its own +z. */
      const bird = (x, z, turn, one) => m.at(x, H + 0.52, z, turn, () => {
        use(m, 'plain', 0xc2442a);
        beam(m, [0.06, 0, 0], [0.05, 0.62, -0.02], 0.028);
        one ? beam(m, [-0.05, 0.62, 0], [-0.03, 0.36, 0.16], 0.028) : beam(m, [-0.06, 0, 0], [-0.05, 0.62, -0.02], 0.028);
        use(m, 'plain', 0xeeeae0).sphere(0, 0.8, 0, 0.21, 9, 6, 0.86).sphere(0, 0.78, -0.16, 0.17, 8, 5, 0.8);
        use(m, 'plain', 0x17181a).sphere(0, 0.75, -0.34, 0.13, 7, 5, 0.6);
        both(m, [-0.12, 0.76, -0.3], [0.12, 0.76, -0.3], [0.04, 0.66, -0.66], [-0.04, 0.66, -0.66]);
        use(m, 'plain', 0xeeeae0);
        beam(m, [0, 0.9, 0.14], [0, 1.18, 0.26], 0.1);
        beam(m, [0, 1.16, 0.25], [0, 1.42, 0.24], 0.075);
        m.sphere(0, 1.46, 0.26, 0.075, 7, 5);
        use(m, 'plain', 0xc2442a);
        beam(m, [0, 1.46, 0.32], [0, 1.38, 0.66], 0.03);
      });
      bird(0.12, 0.1, 0.4, true);
    }, 'stork');
    life.hold(...p, 1, H, [[0, 0, 0.2]]);
    return { x: p[0], z: p[1], y: world.height(...p), r: 7 };
  },

  anchor(life, n) {
    const { world } = life;
    const p = clearing(life, n.at, 90, 2.3, GREEN, { step: 0.5 }, 7);
    if (!p) return null;
    const a = facing(world, p);
    life.put(true, p[0], world.terrain(...p), p[1], a, (m, r, sign) => {
      use(m, 'plain', 0xa59e8f).box(0, 0.05, 0, 3.4, 0.7, 2.4, '-y');
      m.tint(0x4a4c4d).box(0, 0.75, -0.1, 1.9, 0.75, 1.2, '-y');
      sign('capa', 1.7, 0.5, 0.8, 0.505, 0.05);
      m.at(0, 1.1, -0.1, 0.35, () => {
        m.data = [0, 0.5, 0.4, 0];
        m.tint(0x23282c);
        beam(m, [0, 0.12, 0], [0, 2.9, 0], 0.2);
        beam(m, [-0.95, 2.35, 0], [0.95, 2.35, 0], 0.15);
        for (const s of [-1, 1]) {
          m.sphere(s * 0.98, 2.35, 0, 0.14, 8, 5);
          let last = [0, 0.12, 0];
          for (let k = 1; k <= 7; k++) {
            const q = (k / 7) * 1.25, w = [s * Math.sin(q) * 1.35, 0.12 + (1 - Math.cos(q)) * 1.35, 0];
            beam(m, last, w, 0.22 - k * 0.012);
            last = w;
          }
          for (const z of [-0.06, 0.06]) both(m, [last[0] - s * 0.34, last[1] - 0.12, z], [last[0] + s * 0.12, last[1] - 0.24, z], [last[0] + s * 0.22, last[1] + 0.34, z], [last[0] - s * 0.05, last[1] + 0.3, z]);
        }
        for (let k = 0; k < 12; k++) beam(m, [Math.sin((k / 12) * TAU) * 0.24, 3.12 + Math.cos((k / 12) * TAU) * 0.24, 0], [Math.sin(((k + 1) / 12) * TAU) * 0.24, 3.12 + Math.cos(((k + 1) / 12) * TAU) * 0.24, 0], 0.07);
        // The chain hangs from the ring and lies about.
        for (let k = 0; k < 17; k++) {
          const t = k / 16, c = [0.2 + t * 1.5, Math.max(-0.68, 2.9 - t * 5.4 + t * t * 1.4), 0.15 + t * 0.75];
          m.box(c[0], c[1], c[2], k % 2 ? 0.15 : 0.05, 0.13, k % 2 ? 0.05 : 0.15);
        }
      });
      for (const s of [-1, 1]) {
        use(m, 'steel', 0xcfd3d4).tube(s * 2.2, 0, -0.9, 0.05, 0.035, 5.6, 7);
        m.data = M.plain;
        const w = (k) => [s * 2.2 + 0.04 + k * 0.42, 0, -0.9 + Math.sin(k * 1.5) * 0.1];
        for (let k = 0; k < 4; k++) for (const [y0, y1, hex] of s < 0 ? [[4.5, 5.45, 0xc01420]] : [[4.5, 4.98, 0xe3c02c], [4.98, 5.45, 0x2a62ad]]) both(m.tint(hex), [w(k)[0], y0, w(k)[2]], [w(k + 1)[0], y0, w(k + 1)[2]], [w(k + 1)[0], y1, w(k + 1)[2]], [w(k)[0], y1, w(k)[2]]);
      }
    }, 'anchor');
    life.hold(...p, 2.4, 4, [[-0.6, 0, 0.8], [0.6, 0, 0.8], [-2.2, -0.9, 0.1], [2.2, -0.9, 0.1]], a);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4.5, look: a + Math.PI };
  },

  lights(life, n) {
    const { world } = life;
    const p = life.spot(...n.at, 90, 3.6, GREEN, { step: 0.5 });
    if (!p) return null;
    const a = facing(world, p), c = [[-3.2, -3.2], [3.2, -3.2], [3.2, 3.2], [-3.2, 3.2]];
    const base = c.map(([s, d]) => world.terrain(...from(p, a, s, d)) - world.terrain(...p));
    life.put(true, p[0], world.terrain(...p), p[1], a, (m, r) => {
      const tops = c.map(([s, d], i) => [s, base[i] + 3.7, d]);
      c.forEach(([s, d], i) => {
        use(m, 'plain', 0x5d4531).box(s, base[i] + 1.7, d, 0.11, 4, 0.11);
        for (let k = 0; k < 3; k++) use(m, 'plain', k % 2 ? 0xd9d2bd : 0x8f2f2a).box(s, base[i] + 1.25 + k * 0.12, d, 0.13, 0.12, 0.13);
      });
      for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]]) {
        const L = Math.hypot(tops[j][0] - tops[i][0], tops[j][2] - tops[i][2]), N = Math.round(L / 0.62);
        const at = (t) => [0, 1, 2].map((q) => tops[i][q] + (tops[j][q] - tops[i][q]) * t - (q === 1 ? 4 * 0.42 * t * (1 - t) : 0));
        for (let k = 0; k < N; k++) {
          use(m, 'plain', 0x1c1d1e);
          beam(m, at(k / N), at((k + 1) / N), 0.012);
          const q = at((k + 0.5) / N);
          glow(m, [0xffd08a, 0xff9a5a, 0xffe2b0, 0xffd08a][Math.floor(r(k + i * 9 + j) * 4)], 1);
          m.sphere(q[0], q[1] - 0.06, q[2], 0.05, 6, 4);
        }
      }
      for (const [s, d, q] of [[-1.5, 0.9, 0.3], [1.5, -0.7, 1.1], [0.2, -2, 0.7]]) m.at(s, 0, d, q, () => {
        use(m, 'plain', 0x7a5236).box(0, 0.7, 0, 0.9, 0.05, 0.9);
        use(m, 'iron', 0x34393b).tube(0, 0, 0, 0.04, 0.04, 0.7, 6, false);
        for (const e of [0, 1.57, 3.14, 4.71]) m.at(Math.sin(e) * 0.75, 0, Math.cos(e) * 0.75, e, () => use(m, 'plain', 0x3a7a83).box(0, 0.43, 0, 0.36, 0.05, 0.36).box(0, 0.2, 0, 0.3, 0.44, 0.04).box(0, 0.68, 0.16, 0.36, 0.4, 0.03));
        glow(m, 0xffc070, 0.8).box(0, 0.8, 0, 0.09, 0.14, 0.09);
      });
    }, 'lights');
    life.hold(...p, 3.6, 3.6, [...c.map(([s, d]) => [s, d, 0.1]), [-1.5, 0.9, 0.55], [1.5, -0.7, 0.55], [0.2, -2, 0.55]], a);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4.5 };
  },
};

/* ---------- painted gables, names of the parks ---------- */

/** What may be painted over: bare wall and small windows; nothing with a balcony, a stair or a door. */
const QUIET = new Set([F.plain, F.pvc, F.shutter, F.bath, F.wood, F.ac, F.modern]);
/** Side walls that one sees from a street, the ones with the fewest windows first: [wall, rank, x, z of the middle]. */
export function sideWalls(world) {
  const { walls, cells } = world.facades;
  const out = [];
  for (const w of walls) {
    if (w.b.own || w.runs || w.blind || w.named || w.shop || w.L < 6 || w.L > 15 || w.y1 - w.y0 < 7.5 || !['coop', 'apart', 'newapart'].includes(w.b.style)) continue;
    const [x, z] = [(w.ax + w.bx) / 2, (w.az + w.bz) / 2];
    if (!inCity(x, z, 40)) continue;
    let [quiet, panes] = [true, 0];
    for (let i = w.start; quiet && i < w.start + w.bays * w.rows; i++) quiet = QUIET.has(cells[i * 2]), panes += cells[i * 2] === F.plain ? 0 : 1;
    if (!quiet) continue;
    // Room to stand back, and a street from which one looks up at it.
    if ([2, 5, 8, 12, 16].some((d) => [-0.35, 0, 0.35].some((q) => world.surface(x + (w.nx + w.nz * q) * d, z + (w.nz - w.nx * q) * d) === SURF.building))) continue;
    const road = world.nearestRoad(x + w.nx * 12, z + w.nz * 12, (r) => ['primary', 'secondary', 'tertiary', 'residential'].includes(r.cls));
    if (!road || road.d > 26 || (road.x - x) * w.nx + (road.z - z) * w.nz < 3) continue;
    out.push([w, road.d + (24 * panes) / (w.bays * w.rows) - (road.road.cls === 'residential' ? 0 : 15) + 14 * treesBefore(x, z, w.nx, w.nz, 1, 19, w.L / 2 + 3), x, z]);
  }
  return out.sort((a, b) => a[1] - b[1]);
}

/** The walls of the underpass, painted by the district as such walls are: tiles on one side, water lilies and hills on the other. */
function underpass(world, m, uv) {
  const [lily, hills, tiles] = ['lily', 'mountain', 'tiles'].map((n) => MURALS.findIndex((q) => q.name === n));
  for (const w of world.retaining ?? []) {
    const { a, b, nx, nz } = w;
    if (Math.min(a[3] - a[2], b[3] - b[2]) < 1.2) continue;
    const step = Math.round(w.s / 5);
    const i = w.side ? tiles : (((step >> 2) % 2) + 2) % 2 ? lily : hills;
    if (i < 0) continue;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [u, v, du, dv] = uv(`mural${i}`);
    // As much of the picture as fits the height, counted from its foot; a hand's breadth of bare wall below and above.
    const p = (q, y) => [q[0] + nx * 0.03, y, q[1] + nz * 0.03];
    const high = (q) => q[3] - q[2] - 0.2;
    const part = (q) => Math.min(1, high(q) / L / 2);
    const quad = [p(a, a[2] + 0.18), p(b, b[2] + 0.18), p(b, b[3] - 0.02), p(a, a[3] - 0.02)];
    m.data = [0, 0.85, 0, 0.035];
    m.color = [1, 1, 1];
    // Seen from the road the wall runs the other way on one of the two sides.
    if ((b[0] - a[0]) * nz - (b[1] - a[1]) * nx < 0) m.quad(quad[1], quad[0], quad[3], quad[2], du, dv * Math.max(part(a), part(b)), u, v);
    else m.quad(...quad, du, dv * Math.max(part(a), part(b)), u, v);
  }
}

function gables(life, m, uv) {
  const { world } = life;
  const done = [];
  for (const [w, rank, x, z] of sideWalls(world)) {
    if (rank > 45) break; // behind trees nobody sees it
    if (done.length >= MURALS.length) break;
    if (done.some((q) => Math.hypot(q.x - x, q.z - z) < 420)) continue;
    const ground = Math.max(world.terrain(w.ax + w.nx, w.az + w.nz), world.terrain(w.bx + w.nx, w.bz + w.nz));
    const [lo, hi] = [Math.max(w.y0 + 0.1, ground + 2.9), w.y1 - 0.5];
    const wide = Math.min(w.L - 0.5, (hi - lo) * 0.62), high = Math.min(hi - lo, wide / 0.5);
    if (high < 5.5) continue;
    const [tx, tz] = [(w.bx - w.ax) / w.L, (w.bz - w.az) / w.L];
    const p = (s, y) => [x + tx * s + w.nx * 0.035, y, z + tz * s + w.nz * 0.035];
    m.data = [0, 0.85, 0, 0.035];
    m.color = [1, 1, 1];
    const [u, v, du, dv] = uv(`mural${done.length}`);
    // The picture is as tall as two and a half of its widths at most; wider walls show less of its sky.
    const part = Math.min(1, high / wide / 2);
    m.quad(p(-wide / 2, lo), p(wide / 2, lo), p(wide / 2, lo + high), p(-wide / 2, lo + high), du, dv * part, u, v);
    const at = [x + w.nx * 9, z + w.nz * 9];
    done.push({ x: at[0], z: at[1], y: world.height(...at), look: Math.atan2(-w.nx, -w.nz) });
  }
  return done;
}

const SHORT = 24;
function parkNames(life, m, uv) {
  const { world } = life;
  const names = [];
  for (const [label, tag, x, z] of world.pois) {
    if (names.length === 45) break;
    if (!/leisure=park/.test(tag) || !publicPlace(label, tag) || label.length > SHORT || !inCity(x, z, 30)) continue;
    const road = world.nearestRoad(x, z, (r) => r.cls !== 'service');
    if (!road || road.d > 90) continue;
    // On the grass behind the pavement, where the way in would be.
    const [nx, nz] = [(x - road.x) / (road.d || 1), (z - road.z) / (road.d || 1)];
    const k = road.road.width / 2 + 3.6;
    const p = life.spot(road.x + nx * k, road.z + nz * k, 18, 1, GREEN, { step: 0.4 }, (a, b) => world.nearestRoad(a, b).d > world.nearestRoad(a, b).road.width / 2 + 2.4);
    if (!p) continue;
    names.push([label.replace(/(^|\s)\S/g, (c) => c.toLocaleUpperCase('tr')), p, Math.atan2(-nx, -nz)]);
  }
  names.forEach(([, p, a], i) => {
    const y = world.height(...p) - 0.03;
    m.at(p[0], y, p[1], a, () => {
      solid(m, () => {
        use(m, 'plain', 0x6f4d30);
        for (const s of [-1.02, 1.02]) m.box(s, 0.78, 0, 0.13, 1.7, 0.13, '-y');
        m.tint(0x59402a).box(0, 1.02, 0, 1.92, 0.66, 0.07).box(0, 1.55, 0, 2.3, 0.09, 0.2);
        use(m, 'plain', 0x9d9789).box(0, 0.05, 0, 2.5, 0.2, 0.5, '-y');
      });
      m.data = [0, 0.6, 0, 0.05];
      face(m, 1.84, 0.58, 1.02, 0.041, uv(`park${i}`));
    });
    life.hold(...p, 1.1, 1.6, [[-1.02, 0, 0.12], [1.02, 0, 0.12], [-0.4, 0, 0.12], [0.4, 0, 0.12]], a);
  });
  if (G.debug) world.parkBoards = names.map(([label, p, a]) => [label, ...p, a]);
  return names.map((q) => q[0]);
}

/* ---------- flags and lights on the avenues, by the calendar ---------- */

function decorations(world) {
  const kinds = {
    flags(m) {
      use(m, 'steel', 0xb9bdbf).box(0.45, 5.62, 0, 0.9, 0.035, 0.035).box(0.45, 4.1, 0, 0.9, 0.025, 0.025);
      m.data = M.plain;
      for (const s of [-1, 1]) {
        const c = [[0.12, 4.12, s * 0.008], [0.88, 4.12, s * 0.008], [0.88, 5.6, s * 0.008], [0.12, 5.6, s * 0.008]];
        m.tint(0xc01420).quad(...(s > 0 ? c : c.reverse()));
        // Crescent and star, upright as on hanging flags.
        m.tint(0xf4efe6);
        const at = (x, y) => [0.5 + x * s, y, s * 0.014];
        const arc = (q, r, drop) => at(Math.sin(q) * r, 4.98 + Math.cos(q) * r - drop);
        for (let i = 0; i < 12; i++) {
          const [q, w] = [-2.5 + (i * 5) / 12, -2.5 + ((i + 1) * 5) / 12];
          both(m, arc(q, 0.158, 0.045), arc(w, 0.158, 0.045), arc(w, 0.2, 0), arc(q, 0.2, 0));
        }
        for (let i = 0; i < 5; i++) {
          const q = (i / 5) * TAU, e = (t, r) => at(Math.sin(t) * r, 4.62 + Math.cos(t) * r);
          const t = [e(q, 0.115), e(q - 2.2, 0.05), e(q + 2.2, 0.05)];
          m.tri(...t).tri(t[0], t[2], t[1]);
        }
      }
    },
    lights(m) {
      // A snowflake of light tubes and three small stars under it.
      use(m, 'steel', 0x8b8f92).box(0.35, 5.2, 0, 0.7, 0.03, 0.03);
      const c = [0.95, 5.2];
      for (let i = 0; i < 6; i++) {
        const q = (i / 6) * TAU, d = [Math.sin(q), Math.cos(q)], p = (r, s = 0) => [c[0] + d[0] * r + d[1] * s, c[1] + d[1] * r - d[0] * s, 0];
        glow(m, i % 2 ? 0xbfe0ff : 0xfff2d8, 1);
        beam(m, p(0.08), p(0.82), 0.04);
        for (const [r, L] of [[0.42, 0.2], [0.62, 0.16]]) for (const s of [-1, 1]) beam(m, p(r), p(r + L * 0.8, s * L), 0.032);
      }
      for (let i = 0; i < 3; i++) glow(m, 0xffd08a, 1).sphere(0.4 + i * 0.5, 3.95 - (i === 1 ? 0.25 : 0), 0, 0.09, 7, 5).tint(0x2a2d2e).box(0.4 + i * 0.5, 4.3, 0, 0.012, 0.7, 0.012);
    },
  };
  const list = [];
  const taken = new Set();
  for (const [x, z, , main] of world.lamps) {
    if (main !== 1 || !inCity(x, z, 10)) continue;
    const road = world.nearestRoad(x, z, (r) => r.cls === 'primary' || r.cls === 'secondary');
    if (!road || road.d > 14 || !/Fatih Sultan Mehmet Bulvarı|Ata Bulvarı|Nilüfer Hatun|Beşevler Cad|Cumhuriyet/.test(road.road.name)) continue;
    const key = `${Math.round(x / 34)},${Math.round(z / 34)}`;
    if (taken.has(key)) continue;
    taken.add(key);
    // Turned to whoever comes along the street, on the pavement's side of the mast, so that no lorry takes it with it.
    const side = (x - road.x) * road.tz - (z - road.z) * road.tx < 0 ? Math.PI : 0;
    list.push([x, world.height(x, z), z, Math.atan2(road.tx, road.tz) + side]);
  }
  const mats = {};
  for (const name in kinds) {
    const m = new Mesher({ extra: true });
    kinds[name](m);
    const material = (mats[name] = propMaterial({ key: 'prop-festive', side: THREE.FrontSide }));
    material.visible = false;
    G.field.define(`festive_${name}`, [{ geometry: m.build(), material, far: 260, cast: false }]);
    for (const [x, y, z, a] of list) G.field.add(`festive_${name}`, x, y, z, a);
  }
  world.festive = { count: list.length, mats };
}
/** Once in a while: is there something to celebrate? */
export function dressUp(date) {
  const f = G.world?.festive;
  if (!f) return;
  const now = festive(date);
  for (const name in f.mats) f.mats[name].visible = name === now;
}

export function planSights(life, group) {
  const { world } = life;
  plantCrowns(world);
  const found = (n, p) => (p ? world.nooks.push({ ...n, r: 4, ...p }) : G.debug && console.warn(`no room for the sight ${n.id}`));
  for (const n of NOOKS) if (SIGHTS[n.kind]) found(n, SIGHTS[n.kind](life, n));
  // One mesh for all gables and park signs: a single draw call, whoever looks at it.
  const sheet = paintSheet();
  const m = new Mesher({ extra: true });
  sheet.names(parkNames(life, m, sheet.uv));
  const walls = gables(life, m, sheet.uv);
  world.murals = walls;
  underpass(world, m, sheet.uv);
  const n = NOOKS.find((q) => q.kind === 'gables');
  const far = (q) => Math.hypot(q.x - n.at[0], q.z - n.at[1]);
  const first = [...walls].sort((a, b) => far(a) - far(b))[0];
  found(n, first && { ...first, r: 9 });
  const mesh = new THREE.Mesh(m.build(), signMaterial('sights', sheet.map(), { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor = vec4(1.); diffuseColor.rgb *= mix(.8, 1.04, bcNoise(vWPos.xz * .9 + vWPos.y * .7)) * mix(.9, 1.03, bcNoise(vec2(vWPos.x + vWPos.z, vWPos.y * .25) * 5.));' } }));
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.name = 'sights';
  group.add(mesh);
  decorations(world);
  crowns = null;
}
