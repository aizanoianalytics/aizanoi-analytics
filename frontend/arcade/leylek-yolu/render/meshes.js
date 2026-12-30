// Everything solid is modelled here from a handful of primitives: the stork,
// the plants and the landmarks. No model files, no textures.
import { rng } from '../sim/noise.js';

const C = (s) => [
  parseInt(s.slice(0, 2), 16) / 255,
  parseInt(s.slice(2, 4), 16) / 255,
  parseInt(s.slice(4, 6), 16) / 255,
];

export class Builder {
  constructor() {
    this.out = [];
    this.k = 0;
    this.ox = 0;
    this.oy = 0;
    this.oz = 0;
    this.rot = 0;
  }
  at(x, y, z, rot = 0) {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.rot = rot;
    return this;
  }
  vert(p, n, c) {
    const s = Math.sin(this.rot),
      k = Math.cos(this.rot);
    this.out.push(
      p[0] * k - p[2] * s + this.ox,
      p[1] + this.oy,
      p[0] * s + p[2] * k + this.oz,
      n[0] * k - n[2] * s,
      n[1],
      n[0] * s + n[2] * k,
      c[0],
      c[1],
      c[2],
      c[3] ?? this.k,
    );
  }
  tri(a, b, c, col, n) {
    if (!n) {
      const ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2],
        vx = c[0] - a[0],
        vy = c[1] - a[1],
        vz = c[2] - a[2];
      n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(...n) || 1;
      n = n.map((v) => v / l);
    }
    this.vert(a, n, col);
    this.vert(b, n, col);
    this.vert(c, n, col);
  }
  quad(a, b, c, d, col, n) {
    this.tri(a, b, c, col, n);
    this.tri(a, c, d, col, n);
  }
  box(x, y, z, w, h, d, col, top = col) {
    const a = x - w / 2,
      b = x + w / 2,
      e = z - d / 2,
      f = z + d / 2,
      t = y + h;
    this.quad([a, y, f], [b, y, f], [b, t, f], [a, t, f], col);
    this.quad([b, y, e], [a, y, e], [a, t, e], [b, t, e], col);
    this.quad([b, y, f], [b, y, e], [b, t, e], [b, t, f], col);
    this.quad([a, y, e], [a, y, f], [a, t, f], [a, t, e], col);
    this.quad([a, t, f], [b, t, f], [b, t, e], [a, t, e], top);
  }
  gable(x, y, z, w, h, d, col, wall = col) {
    const a = x - w / 2,
      b = x + w / 2,
      e = z - d / 2,
      f = z + d / 2;
    this.quad([a, y, f], [x, y + h, f], [x, y + h, e], [a, y, e], col);
    this.quad([b, y, e], [x, y + h, e], [x, y + h, f], [b, y, f], col);
    this.tri([a, y, f], [b, y, f], [x, y + h, f], wall);
    this.tri([b, y, e], [a, y, e], [x, y + h, e], wall);
  }
  hip(x, y, z, w, h, d, col) {
    const a = x - w / 2,
      b = x + w / 2,
      e = z - d / 2,
      f = z + d / 2,
      p = [x, y + h, z];
    this.tri([a, y, f], [b, y, f], p, col);
    this.tri([b, y, f], [b, y, e], p, col);
    this.tri([b, y, e], [a, y, e], p, col);
    this.tri([a, y, e], [a, y, f], p, col);
  }
  /** Surface of revolution: profile [[radius, height, colour?], ...]. */
  lathe(x, y, z, profile, sides, col, { smooth = true, sx = 1, sz = 1 } = {}) {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, h0, c0] = profile[i],
        [r1, h1] = profile[i + 1],
        c = c0 || col;
      const dy = h1 - h0,
        dr = r0 - r1,
        l = Math.hypot(dy, dr) || 1;
      for (let j = 0; j < sides; j++) {
        const a0 = (j / sides) * 6.28318,
          a1 = ((j + 1) / sides) * 6.28318,
          am = (a0 + a1) / 2;
        const p = (r, a, h) => [x + Math.cos(a) * r * sx, y + h, z + Math.sin(a) * r * sz];
        const n = (a) => [(Math.cos(a) * dy) / l, dr / l, (Math.sin(a) * dy) / l];
        const n0 = smooth ? n(a0) : n(am),
          n1 = smooth ? n(a1) : n(am);
        const A = p(r0, a0, h0),
          B = p(r0, a1, h0),
          D = p(r1, a1, h1),
          E = p(r1, a0, h1);
        if (r0 > 0) {
          this.vert(A, n0, c);
          this.vert(D, n1, c);
          this.vert(B, n1, c);
        }
        if (r1 > 0) {
          this.vert(A, n0, c);
          this.vert(E, n0, c);
          this.vert(D, n1, c);
        }
      }
    }
  }
  cylinder(x, y, z, r, h, sides, col, r2 = r) {
    this.lathe(
      x,
      y,
      z,
      [
        [r, 0],
        [r2, h],
        [0, h],
      ],
      sides,
      col,
    );
  }
  dome(x, y, z, r, col, sides = 14, tall = 1) {
    const p = [];
    for (let i = 0; i <= 6; i++) {
      const a = ((i / 6) * Math.PI) / 2;
      p.push([Math.cos(a) * r, Math.sin(a) * r * tall]);
    }
    p[6][0] = 0;
    this.lathe(x, y, z, p, sides, col);
  }
  arch(x, y, z, w, h, d, col, dark) {
    // dark doorway with a pointed head, set proud of a wall facing +z
    const f = z + d;
    this.quad([x - w / 2, y, f], [x + w / 2, y, f], [x + w / 2, y + h * 0.62, f], [x - w / 2, y + h * 0.62, f], dark);
    this.tri([x - w / 2, y + h * 0.62, f], [x + w / 2, y + h * 0.62, f], [x, y + h, f], dark);
  }
  data() {
    return new Float32Array(this.out);
  }
}

/* ---------- stork ---------- */
export function buildStork(fine) {
  const b = new Builder();
  const white = C('fdf8ee'),
    cream = C('efe3d2'),
    black = C('2b2a38'),
    sheen = C('45435c'),
    red = C('d8452e'),
    dark = C('1d1a22');
  const S = fine ? 12 : 6;
  // Body, neck and head: rings along the flight direction (-z is forward).
  const rings = [
    [0.62, -0.005, 0.02, 0.012, white],
    [0.5, 0.0, 0.1, 0.03, white],
    [0.34, 0.0, 0.115, 0.075, white],
    [0.12, -0.012, 0.145, 0.13, white],
    [-0.1, -0.016, 0.15, 0.142, white],
    [-0.3, 0.0, 0.112, 0.108, white],
    [-0.44, 0.022, 0.062, 0.066, white],
    [-0.62, 0.03, 0.044, 0.047, white],
    [-0.8, 0.028, 0.04, 0.043, white],
    [-0.9, 0.032, 0.05, 0.053, white],
    [-0.98, 0.03, 0.046, 0.047, white],
    [-1.035, 0.024, 0.026, 0.026, red],
    [-1.2, 0.012, 0.017, 0.016, red],
    [-1.42, 0.0, 0.002, 0.002, red],
  ];
  const use = fine ? rings : rings.filter((_, i) => ![1, 4, 6, 8, 10, 12].includes(i));
  for (let i = 0; i + 1 < use.length; i++) {
    const [z0, y0, rx0, ry0, col] = use[i],
      [z1, y1, rx1, ry1, next] = use[i + 1];
    const c = next === red && col === white ? white : col;
    for (let j = 0; j < S; j++) {
      const a0 = (j / S) * 6.28318,
        a1 = ((j + 1) / S) * 6.28318;
      const p = (a, z, y, rx, ry) => [Math.cos(a) * rx, y + Math.sin(a) * ry, z],
        n = (a) => [Math.cos(a), Math.sin(a), 0];
      const under = Math.sin((a0 + a1) / 2) < -0.4 ? c.map((v) => v * 0.94) : c,
        col4 = [...under, 0];
      b.vert(p(a0, z0, y0, rx0, ry0), n(a0), col4);
      b.vert(p(a1, z1, y1, rx1, ry1), n(a1), col4);
      b.vert(p(a1, z0, y0, rx0, ry0), n(a1), col4);
      b.vert(p(a0, z0, y0, rx0, ry0), n(a0), col4);
      b.vert(p(a0, z1, y1, rx1, ry1), n(a0), col4);
      b.vert(p(a1, z1, y1, rx1, ry1), n(a1), col4);
    }
  }
  if (fine)
    for (const s of [-1, 1]) {
      // eye in its dark almond
      const e = (dx, dy) => [s * 0.0505, 0.042 + dy, -0.945 + dx];
      b.quad(e(-0.034, -0.008), e(0.026, -0.006), e(0.02, 0.014), e(-0.014, 0.016), [...dark, 0], [s, 0.2, 0]);
    }
  // Tail fan and trailing legs.
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.17;
    b.quad(
      [a * 0.12, 0.002, 0.42],
      [Math.sin(a - 0.09) * 0.42, 0, 0.42 + Math.cos(a) * 0.36],
      [Math.sin(a) * 0.45, 0.004, 0.46 + Math.cos(a) * 0.36],
      [Math.sin(a + 0.09) * 0.42, 0, 0.42 + Math.cos(a) * 0.36],
      [...white, 0],
      [0, 1, 0],
    );
  }
  for (const s of [-1, 1]) {
    const x = s * 0.045,
      w = 0.013;
    b.quad(
      [x - w, -0.045, 0.3],
      [x + w, -0.045, 0.3],
      [x + w, -0.03, 1.16],
      [x - w, -0.03, 1.16],
      [...red, 0],
      [0, 1, 0],
    );
    b.quad(
      [x, -0.045 - w, 0.3],
      [x, -0.045 + w, 0.3],
      [x, -0.03 + w, 1.16],
      [x, -0.03 - w, 1.16],
      [...red, 0],
      [1, 0, 0],
    );
    if (fine) b.tri([x - 0.03, -0.03, 1.27], [x, -0.03, 1.14], [x + 0.03, -0.03, 1.27], [...red, 0], [0, 1, 0]);
  }
  // Wings. Colour.w carries the span so the shader can bend them.
  const steps = fine ? 9 : 3,
    root = 0.1,
    arm = 0.78;
  const lead = (u) => -0.2 - 0.1 * Math.sin(Math.min(1, u * 1.35) * Math.PI) + u * 0.03;
  const chord = (u) => 0.41 - u * 0.075 - (u < 0.12 ? (0.12 - u) * 0.6 : 0);
  for (const s of [-1, 1]) {
    const V = (u, f, up = 0) => {
      const t = u * arm;
      return [s * (root + t), 0.055 + up + Math.sin(f * Math.PI) * 0.024 * (1 - u * 0.5), lead(u) + chord(u) * f];
    };
    const put = (p, n, c, u) => b.vert(p, n, [...c, Math.max(0.0001, u)]);
    const face = (A, B, D, E, c, ua, ub) => {
      const n = [0, 1, 0];
      put(A, n, c, ua);
      put(B, n, c, ub);
      put(D, n, c, ub);
      put(A, n, c, ua);
      put(D, n, c, ub);
      put(E, n, c, ua);
    };
    for (let i = 0; i < steps; i++) {
      const u0 = i / steps,
        u1 = (i + 1) / steps,
        sp0 = u0 * 0.62,
        sp1 = u1 * 0.62;
      const band = 0.5 - 0.16 * u0,
        band1 = 0.5 - 0.16 * u1;
      if (fine) {
        face(V(u0, 0), V(u1, 0), V(u1, band1 * 0.5), V(u0, band * 0.5), white, sp0, sp1);
        face(V(u0, band * 0.5), V(u1, band1 * 0.5), V(u1, band1), V(u0, band), cream, sp0, sp1);
      } else face(V(u0, 0), V(u1, 0), V(u1, band1), V(u0, band), white, sp0, sp1);
      if (fine) {
        // separate secondaries with rounded ends
        for (let k = 0; k < 2; k++) {
          const a = u0 + ((u1 - u0) * k) / 2,
            e = u0 + ((u1 - u0) * (k + 1)) / 2,
            m = (a + e) / 2,
            c = (i * 2 + k) % 2 ? black : sheen,
            sa = a * 0.62,
            se = e * 0.62;
          const bn = (u) => 0.5 - 0.16 * u;
          face(V(a, bn(a)), V(e, bn(e)), V(e, 0.94), V(a, 0.94), c, sa, se);
          put(V(a, 0.94), [0, 1, 0], c, sa);
          put(V(e, 0.94), [0, 1, 0], c, se);
          put(V(m, 1.02), [0, 1, 0], c, m * 0.62);
        }
      } else face(V(u0, band), V(u1, band1), V(u1, 1), V(u0, 1), black, sp0, sp1);
    }
    // Fingered primaries.
    const n = fine ? 8 : 4;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1),
        ang = 0.02 + t * 1.18,
        len = 0.5 - 0.17 * t * t + (i === 0 ? -0.08 : 0),
        wide = fine ? 0.052 : 0.1;
      const bx = root + arm - 0.01 - t * 0.05,
        bz = lead(1) + 0.012 + t * chord(1) * 0.8,
        dx = Math.cos(ang),
        dz = Math.sin(ang);
      const P = (l, w) => [s * (bx + dx * l - dz * w), 0.058 - t * 0.006, bz + dz * l + dx * w],
        U = (l) => 0.62 + 0.38 * Math.min(1, (l * dx) / 0.5),
        c = i % 2 ? black : sheen,
        nn = [0, 1, 0];
      const q = (l0, w0, l1, w1) => {
        put(P(l0, -w0), nn, c, U(l0));
        put(P(l1, -w1), nn, c, U(l1));
        put(P(l1, w1), nn, c, U(l1));
        put(P(l0, -w0), nn, c, U(l0));
        put(P(l1, w1), nn, c, U(l1));
        put(P(l0, w0), nn, c, U(l0));
      };
      q(-0.04, wide * 0.9, len * 0.45, wide);
      q(len * 0.45, wide * (fine ? 0.62 : 1), len * 0.88, wide * 0.5);
      put(P(len * 0.88, -wide * 0.5), nn, c, U(len));
      put(P(len, 0), nn, c, U(len));
      put(P(len * 0.88, wide * 0.5), nn, c, U(len));
    }
    // Shoulder join.
    face([s * 0.02, 0.1, -0.24], V(0, 0, 0), V(0, 0.95, 0), [s * 0.02, 0.09, 0.24], white, 0.0001, 0.0001);
  }
  return b.data();
}

/* ---------- plants: colour.w = 1 takes the instance tint ---------- */
export function buildPlants() {
  const trunk = [...C('6b4a3a'), 0],
    leaf = (v) => [v, v, v, 1];
  const make = (fn) => {
    const b = new Builder();
    fn(b);
    return b.data();
  };
  const blob = (b, x, y, z, r, v, tall = 0.9, n = 7) => {
    const p = [];
    for (let i = 0; i <= 5; i++) {
      const a = -Math.PI / 2 + (i / 5) * Math.PI;
      p.push([Math.cos(a) * r, Math.sin(a) * r * tall, leaf(v * (0.8 + (0.24 * i) / 5))]);
    }
    p[0][0] = 0.01;
    p[5][0] = 0;
    b.lathe(x, y, z, p, n, leaf(v));
  };
  return [
    make((b) => {
      b.cylinder(0, 0, 0, 0.35, 2, 5, trunk);
      b.lathe(
        0,
        1.2,
        0,
        [
          [0.2, 0, leaf(0.62)],
          [1.25, 1.4, leaf(0.68)],
          [1.5, 4, leaf(0.74)],
          [1.15, 7.2, leaf(0.8)],
          [0.5, 10.2, leaf(0.86)],
          [0, 12.4],
        ],
        7,
        leaf(0.75),
      );
    }), // cypress
    make((b) => {
      b.cylinder(0, 0, 0, 0.5, 3.6, 5, trunk, 0.35);
      blob(b, 0, 5.6, 0, 3, 0.74);
      blob(b, 1.6, 4.8, 0.8, 1.9, 0.68, 0.9, 6);
      blob(b, -1.5, 5.0, -0.7, 2.0, 0.7, 0.9, 6);
    }), // round
    make((b) => {
      b.cylinder(0, 0, 0, 0.4, 2, 5, trunk);
      for (let i = 0; i < 3; i++)
        b.lathe(
          0,
          1.4 + i * 2.3,
          0,
          [
            [0.4, 0, leaf(0.5)],
            [2.5 - i * 0.6, 0.15, leaf(0.6 + i * 0.09)],
            [0, 3.6],
          ],
          7,
          leaf(0.6 + i * 0.09),
        );
    }), // pine
    make((b) => {
      // palm
      b.lathe(
        0,
        0,
        0,
        [
          [0.5, 0],
          [0.34, 3],
          [0.3, 8],
        ],
        5,
        trunk,
      );
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.283,
          c = Math.cos(a),
          s = Math.sin(a),
          v = i % 2 ? 0.74 : 0.62;
        const P = (r, h, w) => [c * r - s * w, 8 + h, s * r + c * w];
        b.quad(P(0, 0, -0.25), P(2, 0.9, -0.62), P(2, 0.9, 0.62), P(0, 0, 0.25), leaf(v), [0, 1, 0]);
        b.quad(P(2, 0.9, -0.62), P(4, -0.9, -0.2), P(4, -0.9, 0.2), P(2, 0.9, 0.62), leaf(v * 1.08), [
          c * 0.5,
          0.85,
          s * 0.5,
        ]);
      }
      b.lathe(
        0,
        7.6,
        0,
        [
          [0.2, 0],
          [0.6, 0.3],
          [0, 0.9],
        ],
        5,
        [...C('c9702f'), 0],
      );
    }),
    make((b) => {
      b.cylinder(0, 0, 0, 0.28, 2.6, 5, trunk);
      b.lathe(
        0,
        1.8,
        0,
        [
          [0.2, 0, leaf(0.66)],
          [0.95, 1.6, leaf(0.72)],
          [1.1, 5, leaf(0.78)],
          [0.7, 8.6, leaf(0.84)],
          [0, 10.6],
        ],
        6,
        leaf(0.75),
      );
    }), // poplar
    make((b) => {
      // Acacia: a leaning trunk under a flat parasol.
      b.cylinder(0, 0, 0, 0.42, 3.4, 5, trunk, 0.3);
      for (const [x, z, y, r, v] of [
        [0, 0, 5.2, 4.4, 0.72],
        [2.6, 1, 4.6, 2.7, 0.66],
        [-2.4, -1.2, 4.8, 2.9, 0.68],
      ]) {
        b.quad([-0.2, 2.6, 0], [0.2, 2.6, 0], [x + 0.15, y, z], [x - 0.15, y, z], trunk);
        b.lathe(
          x,
          y - 0.4,
          z,
          [
            [0.3, 0, leaf(v * 0.72)],
            [r, 0.5, leaf(v)],
            [r * 0.8, 1.15, leaf(v * 1.12)],
            [0, 1.5],
          ],
          8,
          leaf(v),
        );
      }
    }),
  ];
}

/* ---------- landmarks ---------- */
const stone = C('eadcc0'),
  stone2 = C('d8c4a2'),
  marble = C('f4ecdd'),
  shade = C('b99f86'),
  tile = C('c65b40'),
  tile2 = C('a94a3c'),
  turq = C('2f9c9a'),
  turq2 = C('54bdb2'),
  cobalt = C('2b5aa0'),
  door = C('4a2f35'),
  wood = C('8a5a40'),
  gold = C('f0c25a'),
  straw = C('c99e5c'),
  white = C('fbf5e8');
const WALLS = [C('f6e9d2'), C('efd3b0'), C('e7b9a4'), C('d6dfd3'), C('f4dfa6'), C('c7d3de')],
  ROOFS = [tile, tile2, C('d1784a'), C('8f5a77'), C('4f7f86')];

function nest(b, x, y, z, birds = true) {
  b.lathe(
    x,
    y,
    z,
    [
      [0.7, 0],
      [1.5, 0.5],
      [1.65, 0.95],
      [1.1, 0.85],
      [0, 0.7],
    ],
    8,
    straw,
  );
  if (!birds) return;
  b.lathe(
    x + 0.2,
    y + 0.85,
    z,
    [
      [0, 0.7],
      [0.42, 0.95],
      [0.5, 1.35],
      [0.24, 1.8],
      [0.11, 2.2],
      [0.12, 2.75],
      [0.2, 2.95],
      [0, 3.15],
    ],
    6,
    white,
  );
  b.box(x + 0.2, y + 0.8, z, 0.12, 0.8, 0.12, C('d8452e'));
  b.box(x - 0.25, y + 1.65, z, 0.8, 0.34, 0.5, C('2b2a38'));
  b.tri([x + 0.3, y + 3.78, z - 0.07], [x + 1.15, y + 3.62, z], [x + 0.3, y + 3.9, z + 0.07], C('d8452e'));
}
function house(b, x, z, w, d, h, rot, r, g = 0) {
  const wall = WALLS[Math.floor(r() * WALLS.length)],
    roof = ROOFS[Math.floor(r() * ROOFS.length)];
  b.at(x, g, z, rot);
  b.box(0, -4, 0, w, h + 4, d, wall);
  if (r() < 0.45) {
    b.box(0, h * 0.5, d / 2 + 0.5, w * 0.62, h * 0.5, 1.2, wall);
    b.box(0, h * 0.5 - 0.3, d / 2 + 0.5, w * 0.68, 0.3, 1.4, wood);
  }
  if (r() < 0.55) b.gable(0, h, 0, w * 1.16, h * 0.42, d * 1.12, roof, wall);
  else b.hip(0, h, 0, w * 1.18, h * 0.46, d * 1.18, roof);
  b.arch(0, 0, d / 2, 1.7, 3, 0.08, wall, door);
  const n = Math.max(1, Math.floor(w / 3.4));
  for (let i = 0; i < n; i++)
    for (const side of [1, -1]) {
      const wx = (i - (n - 1) / 2) * 3;
      b.quad(
        [wx + 0.6 * side, h * 0.62, side * (d / 2 + 0.06)],
        [wx - 0.6 * side, h * 0.62, side * (d / 2 + 0.06)].map((v) => v),
        [wx - 0.6 * side, h * 0.86, side * (d / 2 + 0.06)],
        [wx + 0.6 * side, h * 0.86, side * (d / 2 + 0.06)],
        C('6f8aa0'),
        [0, 0, side],
      );
    }
  b.at(0, 0, 0);
}
function mosque(b, x, z, k, color = turq) {
  b.at(x, 0, z);
  b.box(0, -3, 0, 17 * k, 11 * k + 3, 17 * k, marble);
  b.box(0, 10.4 * k, 0, 18 * k, 0.9 * k, 18 * k, stone2);
  b.lathe(
    0,
    11 * k,
    0,
    [
      [7.6 * k, 0],
      [7.6 * k, 2.6 * k],
    ],
    14,
    stone,
  );
  b.dome(0, 13.6 * k, 0, 7.8 * k, color, 16, 0.86);
  b.lathe(
    0,
    20.2 * k,
    0,
    [
      [0.5 * k, 0],
      [0.8 * k, 0.8 * k],
      [0.2 * k, 1.6 * k],
      [0.5 * k, 2.3 * k],
      [0, 4 * k],
    ],
    6,
    gold,
  );
  b.arch(0, 0, 8.5 * k, 4 * k, 7.6 * k, 0.15, marble, cobalt);
  b.arch(0, 0, 8.5 * k, 2.4 * k, 5.4 * k, 0.3, marble, door);
  for (const s of [-1, 1])
    for (const f of [1, -1])
      b.arch(s * 5.4 * k, 3 * k, f > 0 ? 8.5 * k : -8.5 * k - 0.3, 1.6 * k, 4 * k, 0.15, marble, C('6f8aa0'));
  for (let i = 0; i < 3; i++) b.dome((i - 1) * 5.4 * k, 7 * k, 11.6 * k, 2.6 * k, color, 8);
  b.box(0, 0, 11.6 * k, 16.4 * k, 7 * k, 5 * k, stone);
  minaret(b, 11.4 * k, 8 * k, k, color);
  b.at(0, 0, 0);
}
function minaret(b, x, z, k, color) {
  b.box(x, -3, z, 4 * k, 11 * k, 4 * k, stone2);
  b.lathe(
    x,
    8 * k,
    z,
    [
      [1.7 * k, 0],
      [1.35 * k, 16 * k],
      [2.3 * k, 17.6 * k, color],
      [2.4 * k, 19 * k, stone2],
      [1.1 * k, 19 * k],
      [1.05 * k, 25 * k],
      [1.5 * k, 25 * k, color],
      [0, 33 * k],
    ],
    9,
    marble,
  );
}
function wallRing(b, r, h, sides, col, towers) {
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * 6.283,
      w = 2 * r * Math.tan(Math.PI / sides) + 1.5;
    b.at(Math.cos(a) * r, 0, Math.sin(a) * r, a + Math.PI / 2);
    b.box(0, -8, 0, w, h + 8, 3.2, col);
    for (let k = -3; k <= 3; k++) b.box((k * w) / 7, h, 0.9, w / 13, 1.8, 1.2, col);
    if (towers) {
      const t = (i / sides) * 6.283,
        R = r / Math.cos(Math.PI / sides);
      b.at(Math.cos(t) * R, 0, Math.sin(t) * R);
      b.cylinder(0, -8, 0, 5, h * 1.35 + 8, 10, stone2);
      b.lathe(
        0,
        h * 1.35,
        0,
        [
          [5.8, 0],
          [5.8, 2],
          [4.6, 2],
          [4.6, 0.3],
          [0, 0.3],
        ],
        10,
        stone,
      );
      if (i % 2)
        b.lathe(
          0,
          h * 1.35 + 1,
          0,
          [
            [5, 0],
            [0, 8],
          ],
          10,
          tile,
        );
    }
  }
  b.at(0, 0, 0);
}

function person(b, x, y, z, robe, turban, k = 1) {
  b.lathe(
    x,
    y,
    z,
    [
      [0.95 * k, 0],
      [0.7 * k, 1.6 * k],
      [0.8 * k, 2.6 * k],
      [0.3 * k, 3 * k],
      [0, 3.1 * k],
    ],
    8,
    robe,
  );
  b.dome(x, y + 3 * k, z, 0.5 * k, C('e6b48c'), 7, 1.3);
  b.lathe(
    x,
    y + 3.45 * k,
    z,
    [
      [0.55 * k, 0],
      [0.85 * k, 0.3 * k],
      [0.6 * k, 0.8 * k],
      [0, 1.1 * k],
    ],
    8,
    turban,
  );
}

const MARKS = {
  village(b, m, ground) {
    const r = rng(m.seed * 97 + 5);
    mosque(b, 0, 0, 1, m.palms ? turq2 : [turq, cobalt, turq2][m.seed % 3]);
    for (let i = 0, n = 0; i < 90 && n < 26; i++) {
      const a = r() * 6.283,
        d = 24 + Math.sqrt(r()) * 66,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d;
      if (n > 0 && b.spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 13)) continue;
      b.spots.push([x, z]);
      const g = ground(x, z);
      house(b, x, z, 7 + r() * 5, 6 + r() * 4, 5 + r() * 4, Math.round(r() * 4) * 1.5708 + (r() - 0.5) * 0.3, r, g);
      n++;
      if (m.nests && n % 4 === 0) {
        const nx = x + 7,
          nz = z + 5,
          ng = ground(nx, nz);
        b.cylinder(nx, ng - 2, nz, 0.28, 15, 5, wood);
        nest(b, nx, ng + 13, nz);
      }
    }
  },
  temple(b) {
    // Temple of Zeus: eight columns by fifteen on a tall stepped podium.
    const W = 35,
      L = 53,
      y0 = 7;
    for (let i = 0; i < 7; i++)
      b.box(0, i - 3, 0, W + 24 - i * 2.6, i === 0 ? 4 : 1.02, L + 24 - i * 2.6, i % 2 ? marble : stone);
    b.box(0, 0, 0, W + 5, y0, L + 5, stone);
    const col = (x, z, h, cap = true) => {
      b.box(x, y0, z, 2.9, 0.6, 2.9, stone2);
      b.lathe(
        x,
        y0 + 0.6,
        z,
        [
          [1.25, 0],
          [1.02, h],
        ],
        9,
        marble,
      );
      if (cap) {
        b.lathe(
          x,
          y0 + 0.6 + h,
          z,
          [
            [1.0, 0],
            [1.75, 1.0, stone2],
          ],
          9,
          stone2,
        );
        b.box(x, y0 + 1.6 + h, z, 3.3, 0.55, 3.3, marble);
      }
    };
    const H = 13,
      fallen = new Set([
        '3,14',
        '4,14',
        '5,14',
        '7,9',
        '7,10',
        '7,11',
        '7,12',
        '6,14',
        '2,14',
        '7,13',
        '7,14',
        '1,14',
      ]);
    for (let i = 0; i < 8; i++)
      for (let k = 0; k < 15; k++) {
        if (i > 0 && i < 7 && k > 0 && k < 14) continue;
        const x = (i / 7 - 0.5) * W,
          z = (0.5 - k / 14) * L,
          gone = fallen.has(`${i},${k}`);
        col(x, z, gone ? 1.5 + ((i * 7 + k * 5) % 6) : H, !gone);
      }
    b.box(0, y0 + H + 2.1, L / 2, W + 3.6, 2.6, 3.4, stone);
    b.box(-W / 2, y0 + H + 2.1, 4, 3.4, 2.6, L - 8, stone);
    b.box(W / 2, y0 + H + 2.1, 13, 3.4, 2.6, L - 27, stone);
    b.gable(0, y0 + H + 4.7, L / 2, W + 5, 7.5, 3.6, marble, stone2);
    b.box(-1, y0, 1, W - 13, 11, L - 17, stone2, shade);
    b.arch(-1, y0, 1 + (L - 17) / 2, 5, 9, 0.1, stone, door);
    nest(b, -W / 2, y0 + H + 4.7, -L / 2 + 10);
    nest(b, W / 2, y0 + H + 4.7, L / 2 - 8);
    nest(b, 0, y0 + H + 12.2, L / 2);
    nest(b, W / 2, y0 + H + 2.2, L / 2 - 26, false);
    const r = rng(9);
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.28,
        d = 46 + r() * 34;
      b.at(Math.cos(a) * d, 0, Math.sin(a) * d, r() * 3);
      if (r() < 0.5) b.cylinder(0, -0.5, 0, 1.2, 2.4, 8, marble);
      else b.box(0, -0.5, 0, 3.4, 1.8, 2, stone2);
    }
    b.at(0, 0, 0);
  },
  stadium(b) {
    for (let t = 0; t < 7; t++)
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI + (i / 12) * Math.PI,
          R = 24 + t * 4;
        b.at(Math.cos(a) * R, 0, Math.sin(a) * R, a + Math.PI / 2);
        b.box(0, -3, 0, R * 0.29, 5 + t * 2.1, 4.1, t % 2 ? marble : stone);
      }
    b.at(0, 0, 0);
    for (const s of [-1, 1])
      for (let t = 0; t < 5; t++) b.box(s * (24 + t * 4), -3, 60, 4.1, 5 + t * 2, 112, t % 2 ? stone : marble);
    b.box(0, -3, 3, 40, 13, 5, stone2);
    for (let i = -2; i <= 2; i++) b.arch(i * 8, 0, 5.5, 4, 8, 0.1, stone, door);
  },
  bridge(b) {
    for (let i = -2; i <= 2; i++) {
      b.box(i * 13, -9, 0, 4, 14, 8.6, stone2);
    }
    for (let i = -14; i <= 14; i++) {
      const u = i / 14,
        h = 7.4 - u * u * 2.6;
      b.box(i * 2.6, h - 1.4, 0, 2.65, 1.5, 8, marble);
      for (const s of [-1, 1]) b.box(i * 2.6, h, s * 3.8, 2.65, 1.1, 0.6, stone);
    }
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 13;
      for (let k = 0; k < 7; k++) {
        const a = (k / 6) * Math.PI;
        b.box(x + Math.cos(a) * 5, 1 + Math.sin(a) * 4.4, 0, 2, 1.6, 7.8, stone2);
      }
    }
  },
  midas(b) {
    const rock = C('d99b80'),
      rock2 = C('e7b392');
    b.lathe(
      0,
      -4,
      -9,
      [
        [30, 0],
        [27, 14, rock2],
        [24, 30],
        [15, 44, rock2],
        [0, 49],
      ],
      9,
      rock,
      { smooth: false, sz: 0.6 },
    );
    b.box(0, -3, 6, 34, 31, 10, rock2);
    b.gable(0, 28, 6, 36, 10, 10.4, rock, rock2);
    const z = 11.2; // carved geometric facade
    for (let i = -4; i <= 4; i++)
      for (let k = 0; k < 6; k++)
        if ((i + k) % 2 === 0) {
          const x = i * 3.4,
            y = 4 + k * 3.9,
            s = 1.35;
          b.quad([x - s, y, z], [x, y - s, z], [x + s, y, z], [x, y + s, z], C('a65a50'), [0, 0, 1]);
          b.quad(
            [x - s * 0.4, y, z + 0.05],
            [x, y - s * 0.4, z + 0.05],
            [x + s * 0.4, y, z + 0.05],
            [x, y + s * 0.4, z + 0.05],
            C('f3d3ae'),
            [0, 0, 1],
          );
        }
    b.box(0, 0, 11.2, 5.4, 8.6, 0.3, C('6a3a3e'));
    b.lathe(
      0,
      37,
      11.2,
      [
        [0.6, 0],
        [2.4, 1.4],
        [2.4, 2.4],
        [0.6, 3.8],
        [0, 3.8],
      ],
      8,
      rock2,
      { sz: 0.3 },
    );
  },
  chimneys(b, m, ground) {
    const r = rng(m.seed * 31),
      a1 = C('eec7a4'),
      a2 = C('dba48d'),
      a3 = C('8d6a72');
    for (let i = 0; i < 22; i++) {
      const x = (r() - 0.5) * 170,
        z = (r() - 0.5) * 190,
        h = 14 + r() * 30,
        w = 4 + r() * 4,
        g = ground(x, z);
      b.lathe(
        x,
        g - 6,
        z,
        [
          [w * 1.35, 0],
          [w, h * 0.4, a2],
          [w * 0.62, h * 0.86, a1],
          [w * 0.5, h, a1],
        ],
        8,
        a1,
      );
      b.lathe(
        x,
        g - 6 + h,
        z,
        [
          [w * 0.5, 0],
          [w * 1.0, 1.2],
          [w * 0.8, 4],
          [0, 7],
        ],
        8,
        a3,
      );
      if (r() < 0.5) b.box(x, g + h * 0.24, z + w * 0.85, 1.4, 2, 1, door);
    }
  },
  caravanserai(b) {
    const s = 58;
    for (let i = 0; i < 4; i++) {
      b.at(0, 0, 0, (i * Math.PI) / 2);
      b.box(0, -3, s / 2, s, 14, 5, i ? stone : stone2);
      for (let k = -3; k <= 3; k++)
        if (i || k) {
          b.box(k * 8.6, -3, s / 2 + 3, 3, 13, 2.4, stone2);
        }
      for (let k = -2; k <= 2; k++) b.arch(k * 9, 0, -s / 2 + 2.5, 6, 9, 0.1, stone, shade);
    }
    b.at(0, 0, 0);
    b.box(0, -3, s / 2 + 3, 15, 22, 8, marble);
    b.arch(0, 0, s / 2 + 7, 9, 16, 0.1, marble, turq);
    b.arch(0, 0, s / 2 + 7, 6, 12, 0.2, marble, C('efd9ae'));
    b.arch(0, 0, s / 2 + 7, 4, 8, 0.3, marble, door);
    b.box(0, 0, 0, 10, 8, 10, marble);
    b.hip(0, 8, 0, 11, 6, 11, turq);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        b.cylinder((x * s) / 2, -3, (z * s) / 2, 4.4, 17, 10, stone2);
        b.lathe(
          (x * s) / 2,
          14,
          (z * s) / 2,
          [
            [4.8, 0],
            [0, 6],
          ],
          10,
          tile,
        );
      }
    b.lathe(
      0,
      0,
      -s / 2 - 14,
      [
        [9, 0],
        [9, 13],
        [9.6, 13, turq],
        [0, 27],
      ],
      12,
      stone,
    );
    b.box(0, -3, -s / 2 - 14, 34, 14, 26, stone);
  },
  camels(b, m, ground) {
    const c = C('c58b56'),
      c2 = C('a8713f'),
      cloth = [C('c94a3a'), cobalt, turq, C('e2b03f')];
    for (let i = 0; i < 9; i++) {
      const x = Math.sin(i * 0.5) * 9,
        z = i * 11 - 45,
        g = ground(x, z);
      b.at(x, g, z, Math.PI / 2 + Math.cos(i * 0.5) * 0.3);
      b.lathe(
        0,
        3.2,
        0,
        [
          [0.3, -0.2],
          [1.5, 0.2],
          [1.6, 1.4],
          [0.8, 2.4],
          [0, 3.2],
        ],
        7,
        c,
        { sx: 1.5, sz: 0.7 },
      );
      for (const lx of [-1.4, 1.4]) for (const lz of [-0.5, 0.5]) b.box(lx, 0, lz, 0.4, 3.6, 0.4, c2);
      b.box(2.5, 4, 0, 0.6, 3, 0.6, c);
      b.box(3.1, 6.4, 0, 1.5, 0.8, 0.7, c2);
      b.box(0, 5.1, 0, 2, 1.2, 2.2, cloth[i % 4]);
    }
    b.at(0, 0, 0);
  },
  castle(b, m) {
    wallRing(b, m.sea ? 30 : 42, 13, m.sea ? 6 : 8, stone, true);
    b.box(-5, -8, -4, 18, 34, 18, stone2);
    for (let i = 0; i < 4; i++)
      for (let k = 0; k < 4; k++)
        if (i % 3 === 0 || k % 3 === 0) b.box(-5 + (i - 1.5) * 5.4, 26, -4 + (k - 1.5) * 5.4, 2.4, 2.6, 2.4, stone);
    b.box(-5, 26, -4, 0.4, 16, 0.4, wood);
    b.tri([-5, 41, -4], [6, 38.5, -4], [-5, 36, -4], C('c93c36'), [0, 0, 1]);
    b.tri([-5, 36, -4], [6, 38.5, -4], [-5, 41, -4], C('c93c36'), [0, 0, -1]);
    b.box(13, -4, 8, 12, 14, 14, WALLS[1]);
    b.gable(13, 10, 8, 14, 5, 15, tile, WALLS[1]);
  },
  minaret(b) {
    mosque(b, 0, 0, 0.85, cobalt);
    const r = rng(6);
    for (let i = 0; i < 7; i++) house(b, Math.cos(i) * (28 + i * 3), Math.sin(i) * (28 + i * 3), 8, 7, 6, i, r);
  },
  boats(b) {
    const r = rng(12),
      sails = [white, C('f2d9b0'), C('d9694f'), C('6fb0b2')];
    for (let i = 0; i < 9; i++) {
      const x = (r() - 0.5) * 170,
        z = (r() - 0.5) * 460;
      b.at(x, 0, z, r() * 6.28);
      b.lathe(
        0,
        0.2,
        0,
        [
          [0.9, -0.5],
          [2, 0.3, wood],
          [2.3, 1.1, C('5b3a34')],
          [1.9, 1.1],
          [0, 0.6],
        ],
        10,
        wood,
        { sx: 3.2, sz: 1 },
      );
      b.box(0, 0.8, 0, 0.35, 12, 0.35, wood);
      const s = sails[Math.floor(r() * 4)];
      b.tri([-5, 2, 0.1], [5.4, 3, 0.4], [1.4, 15, 0.1], s, [0, 0.2, 1]);
      b.tri([5.4, 3, 0.4], [-5, 2, 0.1], [1.4, 15, 0.1], s, [0, 0.2, -1]);
    }
    b.at(0, 0, 0);
  },
  waterwheel(b, m, ground) {
    MARKS.village(b, { seed: 52, nests: true }, ground);
    for (let i = 0; i < 9; i++) {
      b.box(58 + i * 9, -4, 20, 3, 18, 4, stone2);
      b.box(62.5 + i * 9, 12, 20, 9, 3, 4.6, stone);
    }
    b.box(47, -4, 20, 5, 17, 9, stone);
    b.k = 1;
    const cy = 13,
      R = 14,
      w = 24.6;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 6.283,
        c = Math.cos(a),
        s = Math.sin(a),
        c2 = Math.cos(a + 0.262),
        s2 = Math.sin(a + 0.262);
      const P = (k, C0, S0, z) => [C0 * k, cy + S0 * k, z];
      for (const z of [w - 1.4, w + 1.4]) {
        b.quad(P(R, c, s, z), P(R, c2, s2, z), P(R - 1.4, c2, s2, z), P(R - 1.4, c, s, z), wood, [0, 0, 1]);
        if (i % 2 === 0)
          b.quad(
            P(1, c, s, z),
            P(R - 1, Math.cos(a + 0.05), Math.sin(a + 0.05), z),
            P(R - 1, c, s, z),
            P(1, Math.cos(a + 0.6), Math.sin(a + 0.6), z),
            wood,
            [0, 0, 1],
          );
      }
      b.quad(
        P(R - 1.5, c, s, w - 1.4),
        P(R + 1.4, c, s, w - 1.4),
        P(R + 1.4, c, s, w + 1.4),
        P(R - 1.5, c, s, w + 1.4),
        straw,
        [-s, c, 0],
      );
    }
    b.k = 0;
    b.spin = [cy, 0.22];
  },
  huts(b, m, ground) {
    const r = rng(m.seed * 53),
      thatch = [C('c9a05a'), C('b98a48'), C('dbb670')];
    for (let i = 0, n = 0; i < 60 && n < 17; i++) {
      const a = r() * 6.283,
        d = n < 1 ? 0 : 16 + Math.sqrt(r()) * 52,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d;
      if (n && b.spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 13)) continue;
      b.spots.push([x, z]);
      n++;
      const g = ground(x, z),
        k = 3 + r() * 1.6;
      b.cylinder(x, g - 2, z, k, 5.4, 10, C('e2b98c'));
      for (let q = 0; q < 6; q++)
        b.box(x + Math.cos(q) * k, g + 1.2, z + Math.sin(q) * k, 0.7, 0.7, 0.7, C('a34b38'));
      b.box(x, g - 1, z + k - 0.1, 1.3, 3.6, 0.4, door);
      b.lathe(
        x,
        g + 2.8,
        z,
        [
          [k * 1.5, 0],
          [k * 1.05, 1.5, thatch[1]],
          [k * 0.5, 3.5],
          [0, 5.4],
        ],
        11,
        thatch[n % 3],
      );
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * 6.283;
      if (i % 13 === 0) continue;
      const x = Math.cos(a) * 78,
        z = Math.sin(a) * 78;
      b.cylinder(x, ground(x, z) - 1, z, 0.4, 3.6, 4, wood);
    }
  },
  elephants(b, m, ground) {
    const c = C('8f8792'),
      c2 = C('7a727f');
    for (const [i, k] of [1.15, 1, 1.05, 0.55, 0.9, 0.5].entries()) {
      const x = Math.sin(i * 1.9) * 9,
        z = i * 13 - 30;
      b.at(x, ground(x, z), z, 1.35 + Math.sin(i * 3) * 0.3);
      b.lathe(
        0,
        2.6 * k,
        0,
        [
          [0.4 * k, 0],
          [1.9 * k, 0.6 * k],
          [2.1 * k, 2 * k],
          [1.2 * k, 3.3 * k],
          [0, 3.7 * k],
        ],
        8,
        c,
        { sx: 1.45, sz: 0.85 },
      );
      for (const lx of [-1.7, 1.7])
        for (const lz of [-0.9, 0.9]) b.box(lx * k, 0, lz * k, 0.95 * k, 3.4 * k, 0.95 * k, c2);
      b.dome(3.3 * k, 4 * k, 0, 1.35 * k, c, 8, 1.1);
      b.box(3.3 * k, 3.4 * k, 0, 1.9 * k, 1.2 * k, 1.8 * k, c);
      b.box(4.5 * k, 0.6 * k, 0, 0.55 * k, 4 * k, 0.55 * k, c2);
      for (const e of [-1, 1]) {
        b.box(2.8 * k, 3.4 * k, e * 1.5 * k, 1.5 * k, 2.1 * k, 0.25 * k, c2);
        if (k > 0.8) b.box(4.7 * k, 2.6 * k, e * 0.6 * k, 1.6 * k, 0.25 * k, 0.25 * k, white);
      }
    }
    b.at(0, 0, 0);
  },
  sheep(b, m, ground) {
    const r = rng(77);
    for (let i = 0; i < 34; i++) {
      const a = r() * 6.283,
        d = Math.sqrt(r()) * 30,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d * 1.6,
        c = i % 9 === 4 ? C('5a4a4c') : white;
      b.at(x, ground(x, z), z, r() * 6);
      b.lathe(
        0,
        0.7,
        0,
        [
          [0.2, 0],
          [0.95, 0.4],
          [0.95, 1],
          [0, 1.6],
        ],
        6,
        c,
        { sx: 1.4 },
      );
      b.box(1.5, 1.4, 0, 0.7, 0.6, 0.5, C('4a3f45'));
    }
    const g = ground(-24, 8);
    b.at(-24, g, 8);
    person(b, 0, 0, 0, C('7a5c46'), C('e8dcc0'));
    b.box(1.1, 0, 0, 0.16, 4, 0.16, wood);
    b.at(0, 0, 0);
  },
  uchisar(b, m, ground) {
    // A whole village in one rock.
    const a1 = C('f0d9bd'),
      a2 = C('e2bfa0');
    b.lathe(
      0,
      -5,
      0,
      [
        [40, 0],
        [34, 16, a2],
        [27, 34],
        [22, 52, a2],
        [13, 64],
        [9, 76, a2],
        [0, 80],
      ],
      11,
      a1,
      { smooth: false, sz: 0.8 },
    );
    const r = rng(12);
    for (let i = 0; i < 60; i++) {
      const y = 6 + r() * 52,
        a = r() * 6.283,
        R = 38 - y * 0.42;
      b.at(Math.cos(a) * R, y - 4, Math.sin(a) * R * 0.8, a - Math.PI / 2);
      b.box(0, 0, 0, 1.9, 3, 5, door);
    }
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.283,
        d = 46 + r() * 30,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d;
      house(b, x, z, 7, 6, 5, a, r, ground(x, z));
    }
    b.at(0, 0, 0);
  },
  kilns(b, m, ground) {
    // The tile makers: bottle kilns and trays drying in the sun.
    const brick = C('c9714f'),
      brick2 = C('b45d42');
    for (const [x, z, k] of [
      [0, 0, 1.2],
      [24, -10, 1],
      [-22, 12, 0.9],
    ])
      b.lathe(
        x,
        ground(x, z) - 2,
        z,
        [
          [8 * k, 0],
          [8.4 * k, 7 * k, brick2],
          [6 * k, 14 * k],
          [2.6 * k, 21 * k, brick2],
          [2.4 * k, 28 * k],
          [3 * k, 28.5 * k],
          [0, 28.5 * k],
        ],
        12,
        brick,
      );
    const r = rng(5),
      glaze = [cobalt, turq, white, C('cf4430')];
    for (let i = 0; i < 5; i++)
      for (let k = 0; k < 9; k++) {
        const x = -26 + k * 5.4,
          z = 26 + i * 5;
        b.box(x, ground(x, z) + 0.6, z, 4.2, 0.35, 3.8, white, glaze[Math.floor(r() * 4)]);
      }
    for (let i = 0; i < 7; i++) {
      const x = -44 + i * 13,
        z = -40;
      house(b, x, z, 9, 7, 6, 0, r, ground(x, z));
    }
  },
  pyramids(b, m, ground) {
    const p1 = C('efcf98'),
      p2 = C('e3bb82');
    for (const [x, z, s, h] of [
      [0, 0, 190, 122],
      [-175, 165, 170, 112],
      [-330, 290, 96, 60],
      [118, 120, 34, 22],
      [118, 170, 34, 22],
    ]) {
      const g = ground(x, z) - 6,
        n = Math.round(h / 7);
      b.at(x, g, z);
      for (let i = 0; i < n; i++) {
        const w = s * (1 - i / n);
        b.box(0, (i * h) / n, 0, w, h / n + 0.1, w, i % 2 ? p1 : p2, p1);
      }
      b.hip(0, h - (h / n) * 0.4, 0, s / n, h / n, s / n, C('fbeccb'));
    }
    b.at(150, ground(150, -40) - 1, -40, 0.4);
    b.box(0, 0, 0, 14, 11, 42, p2);
    b.box(0, 0, 27, 5, 6, 14, p1);
    b.lathe(
      0,
      9,
      19,
      [
        [6, 0],
        [7.4, 5],
        [6.4, 11],
        [3, 15],
        [0, 15.5],
      ],
      9,
      p1,
    );
    b.at(0, 0, 0);
  },
};

/* ---------- things that move, and things nobody mentions ---------- */
const SILK = [
  ['cf4430', 'f8f3e4', 'f0c25a'],
  ['1f57a8', 'f8f3e4', '2aa3a3'],
  ['e2902f', 'fbe6a8', 'b53b2c'],
  ['7a4f92', 'f3d9c8', 'd9776f'],
  ['2f8f7a', 'f8f3e4', 'e0b83a'],
].map((set) => set.map(C));
const ACTORS = {
  balloon(b, look) {
    const [a, c, e] = SILK[look],
      n = 16;
    const at = (h) => 15.5 * Math.sqrt(Math.max(0, 1 - ((h - 2) / 15.6) ** 2)) * (h < -4 ? 1 + (h + 4) * 0.045 : 1);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 9; k++) {
        const h0 = -13 + k * 3.4,
          h1 = Math.min(17.5, h0 + 3.4),
          a0 = (i / n) * 6.2832,
          a1 = ((i + 1) / n) * 6.2832,
          P = (t, h) => [Math.cos(t) * Math.max(0.1, at(h)), h, Math.sin(t) * Math.max(0.1, at(h))],
          col = k === 4 ? (i % 2 ? e : c) : k === 5 ? c : i % 4 < 2 ? a : (i + k) % 8 === 6 ? e : c;
        b.quad(P(a0, h0), P(a0, h1), P(a1, h1), P(a1, h0), col);
      }
    for (const [x, z] of [
      [1.4, 1.4],
      [-1.4, 1.4],
      [1.4, -1.4],
      [-1.4, -1.4],
    ])
      b.quad([x, -19, z], [x + 0.12, -19, z], [x * 2.6 + 0.12, -12.6, z * 2.6], [x * 2.6, -12.6, z * 2.6], wood);
    b.box(0, -21.6, 0, 3.4, 2.8, 3.4, C('a8713f'), door);
    for (const x of [-0.8, 0.7]) b.dome(x, -18.8, 0, 0.5, C('3f5f8a'), 6, 1.6);
  },
  hezarfen(b) {
    const linen = C('f3e2bd'),
      robe = C('a8332c');
    b.lathe(
      0,
      -0.4,
      0.6,
      [
        [0.3, -0.4],
        [0.75, 0],
        [0.5, 0.8],
        [0, 1],
      ],
      7,
      robe,
      { sz: 3 },
    );
    b.dome(0, 0.1, -2, 0.5, C('e6b48c'), 7, 1.2);
    b.dome(0, 0.55, -2, 0.72, white, 8, 0.9);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x0 = s * (0.4 + i * 1.7),
          x1 = s * (2.1 + i * 1.7),
          y0 = 0.5 + Math.sin(i * 0.42) * 0.9,
          y1 = 0.5 + Math.sin((i + 1) * 0.42) * 0.9,
          len = 4.4 - i * 0.42;
        b.quad(
          [x0, y0, -1.6],
          [x1, y1, -1.5 + i * 0.1],
          [x1, y1 - 0.2, len - 1.7],
          [x0, y0 - 0.2, len - 1.2],
          i % 2 ? linen : C('e7c98f'),
          [0, 1, 0],
        );
        b.box((x0 + x1) / 2, (y0 + y1) / 2, -1.5, 1.8, 0.2, 0.2, wood);
      }
      b.quad([s * 0.2, 0, 2.2], [s * 0.6, 0, 2.2], [s * 0.7, 0, 4.4], [s * 0.3, 0, 4.4], C('2f4a78'), [0, 1, 0]);
    }
  },
  fisher(b) {
    b.lathe(
      0,
      0.1,
      0,
      [
        [0.8, -0.5],
        [1.7, 0.3, wood],
        [2, 1.1, C('2f7f8a')],
        [1.6, 1.1],
        [0, 0.5],
      ],
      10,
      wood,
      { sx: 1, sz: 3.4 },
    );
    person(b, 0, 0.6, 2.4, C('3f5f8a'), C('7a3a34'), 0.95);
    b.quad([0.5, 2.6, 2.2], [0.6, 2.7, 2.2], [4.4, 5.4, 0.4], [4.3, 5.3, 0.4], wood);
    nest(b, 0, 0.2, -4);
  },
  hoca(b) {
    const fur = C('9a8a84');
    person(b, 3.4, 0, 0, C('3f7a5c'), white, 1.5);
    b.dome(3.4, 5.4, 0, 1.55, white, 10, 0.9);
    b.quad([1.6, 3.4, 0.2], [1.6, 3.7, 0.2], [-2.4, 0.9, 0.2], [-2.4, 0.6, 0.2], wood);
    b.dome(-2.6, 0.2, 0.2, 0.7, C('b9854f'), 7);
    b.cylinder(1.4, 0, 2.4, 1.1, 1.6, 9, C('c9714f'), 1.3);
    b.at(9, 0, 1, 0.5);
    b.lathe(
      0,
      1.9,
      0,
      [
        [0.3, 0],
        [1.1, 0.5],
        [1, 1.7],
        [0, 2.1],
      ],
      8,
      fur,
      { sx: 1.8 },
    );
    for (const x of [-1.3, 1.3]) for (const z of [-0.5, 0.5]) b.box(x, 0, z, 0.36, 2.3, 0.36, fur);
    b.box(2.1, 3, 0, 0.8, 1.8, 0.7, fur);
    b.box(2.7, 4.3, 0, 1.7, 0.9, 0.8, C('b8a9a0'));
    for (const z of [-0.3, 0.3]) b.box(2.2, 5.1, z, 0.25, 1.5, 0.25, fur);
    b.box(0, 3.7, 0, 1.8, 0.35, 2, C('b53b2c'));
    b.at(0, 0, 0);
  },
  cat(b) {
    const c = C('e8953f'),
      l = white;
    b.lathe(
      0,
      0,
      0,
      [
        [1.1, 0],
        [1.25, 0.9],
        [0.7, 2.2],
        [0, 2.7],
      ],
      8,
      c,
      { sz: 1.2 },
    );
    b.dome(0, 2.3, -0.4, 0.85, c, 9, 1.1);
    b.box(0, 0, -1.1, 0.8, 1.7, 0.35, l);
    for (const x of [-0.45, 0.45]) {
      b.tri([x - 0.32, 3, -0.5], [x + 0.32, 3, -0.5], [x, 3.8, -0.4], c, [0, 0, -1]);
      b.box(x * 0.7, 2.6, -1.16, 0.2, 0.26, 0.12, C('2f6f4a'));
    }
    for (let i = 0; i < 6; i++)
      b.box(1.1 + Math.sin(i * 0.5) * 0.6, 0.2 + i * 0.45, 0.8, 0.4, 0.55, 0.4, i % 2 ? c : C('c9702f'));
  },
  ears(b) {
    const c = C('8d7f7b');
    for (const s of [-1, 1]) {
      const x = s * 0.17;
      b.quad(
        [x - 0.1, 0, 0],
        [x + 0.1, 0, 0],
        [x + s * 0.24 + 0.17, 0.75, 0.08],
        [x + s * 0.24 - 0.17, 0.75, 0.08],
        c,
        [0, 0.3, 1],
      );
      b.tri(
        [x + s * 0.24 - 0.17, 0.75, 0.08],
        [x + s * 0.24 + 0.17, 0.75, 0.08],
        [x + s * 0.34, 1.35, 0.12],
        c,
        [0, 0.3, 1],
      );
      b.tri([x, 0.1, 0.03], [x + s * 0.24 + 0.08, 0.72, 0.11], [x + s * 0.3, 1.1, 0.13], C('e6a9a4'), [0, 0.3, 1]);
    }
  },
  saucer(b) {
    b.lathe(
      0,
      0,
      0,
      [
        [2, -2],
        [10, -0.4, C('b9c4cf')],
        [13, 0.8, C('dfe6ea')],
        [9, 2.2, C('b9c4cf')],
        [4.6, 3],
        [4.4, 5, C('9fe0d8')],
        [2.4, 7, C('9fe0d8')],
        [0, 7.6],
      ],
      18,
      C('8794a5'),
    );
    for (let i = 0; i < 12; i++)
      b.dome(Math.cos(i * 0.5236) * 11, 0.9, Math.sin(i * 0.5236) * 11, 0.8, i % 2 ? gold : C('cf4430'), 6);
  },
};
export function buildActor(name) {
  const b = new Builder(),
    [kind, look] = name.split(':');
  ACTORS[kind](b, Number(look || 0));
  return b.data();
}

export function buildMark(m, ground) {
  const b = new Builder();
  b.spots = [];
  MARKS[m.kind](b, m, ground);
  return { data: b.data(), spin: b.spin || null };
}
