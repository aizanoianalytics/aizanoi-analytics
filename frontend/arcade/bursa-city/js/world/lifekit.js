/**
 * Shapes of the small things of daily life, drawn straight into the mesh of a tile: they share one material, so a street
 * full of them costs one draw call. All face +z, stand on y = 0, and along walls z is metres from the wall.
 */
import { M } from '../gfx/props.js';
import { BLADES, LANDING, LANE, OFFICES, RUN } from './liferules.js';

const use = (m, preset, hex, k) => {
  m.data = M[preset];
  return m.tint(hex, k);
};
const pick = (list, u) => list[Math.floor(u * list.length) % list.length];
/** Between two points [x, y, z]: a square bar. */
export function beam(m, a, b, t, flat = t) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d) || 1;
  const s = Math.abs(d[1]) > 0.95 * L ? [1, 0, 0] : [d[2] / Math.hypot(d[0], d[2]), 0, -d[0] / Math.hypot(d[0], d[2])];
  const u = [(d[1] * s[2] - d[2] * s[1]) / L, (d[2] * s[0] - d[0] * s[2]) / L, (d[0] * s[1] - d[1] * s[0]) / L];
  const at = (p, i, j) => p.map((v, k) => v + (s[k] * i * t + u[k] * j * flat) / 2);
  for (const [i, j, k, l] of [[-1, -1, -1, 1], [-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1]]) m.quad(at(a, i, j), at(a, k, l), at(b, k, l), at(b, i, j));
}
/** A lying cylinder along x. */
function drum(m, x, y, z, r, L, seg = 9) {
  const p = (k, e) => [x + (e * L) / 2, y + Math.sin((k / seg) * Math.PI * 2) * r, z + Math.cos((k / seg) * Math.PI * 2) * r];
  for (let k = 0; k < seg; k++) {
    m.quad(p(k, -1), p(k, 1), p(k + 1, 1), p(k + 1, -1));
    for (const e of [-1, 1]) e > 0 ? m.tri(p(k, 1), [x + L / 2, y, z], p(k + 1, 1)) : m.tri(p(k + 1, -1), [x - L / 2, y, z], p(k, -1));
  }
}
const legs = (m, x, z, h, t = 0.05) => {
  for (const a of [-x, x]) for (const b of [-z, z]) m.box(a, h / 2, b, t, h, t, '-y+y');
};
const CLOTHS = [0x8d2f3a, 0x2f4a78, 0xd9d4c6, 0x3b3f45, 0x5f7a52, 0xc98a3c, 0x7d93b5, 0xb8655a, 0xefece4];
const CRATES = [0x2c5f94, 0xa3312a, 0x3c7a45];

/* ---------- before shops ---------- */

export const WARE = {
  pole(m) { // the barber's, white, red and blue
    use(m, 'steel', 0xc8ccce);
    m.tube(0, 1.42, 0.2, 0.1, 0.1, 0.07, 8).tube(0, 2.12, 0.2, 0.1, 0.07, 0.08, 8).box(0, 1.78, 0.07, 0.05, 0.05, 0.16);
    m.data = [0, 0.35, 0, 0.35];
    for (let i = 0; i < 9; i++) m.tint([0xf1f0ea, 0xb01f24, 0xf1f0ea, 0x1f4b8f][i % 4]).tube(0, 1.49 + i * 0.07, 0.2, 0.075, 0.075, 0.07, 8, false);
  },
  towels(m, r) {
    use(m, 'steel', 0xb9bdbf);
    for (const x of [-0.4, 0.4]) m.box(x, 0.5, 0.3, 0.025, 1, 0.025).box(x, 0.02, 0.3, 0.03, 0.03, 0.36);
    for (const z of [0.18, 0.42]) m.box(0, 1, z, 0.82, 0.02, 0.02);
    for (let i = 0; i < 6; i++) use(m, 'plain', pick([0xe9e5da, 0xd98c9c, 0x8fb0c9, 0xe9e5da, 0xc9b06a], r(i))).box(-0.26 + (i % 3) * 0.26, 0.72, i < 3 ? 0.18 : 0.42, 0.22, 0.56 - r(i + 9) * 0.16, 0.02);
  },
  bread(m) { // glass bread cabinet
    use(m, 'plain', 0xe8e3d6).box(0, 0.32, 0.26, 0.86, 0.64, 0.48, '-y');
    for (const x of [-0.41, 0.41]) m.box(x, 1.05, 0.26, 0.04, 0.84, 0.48);
    m.box(0, 1.5, 0.26, 0.9, 0.07, 0.52).box(0, 1.05, 0.03, 0.8, 0.84, 0.03);
    for (const y of [0.66, 0.94, 1.22]) {
      m.box(0, y, 0.26, 0.8, 0.02, 0.46);
      for (let i = 0; i < 5; i++) use(m, 'plain', i % 2 ? 0xb9803e : 0xc9924a).box(-0.32 + i * 0.16, y + 0.06, 0.27, 0.11, 0.09, 0.34);
      use(m, 'plain', 0xe8e3d6);
    }
    use(m, 'steel', 0xa9aeb0).box(0, 1.08, 0.5, 0.03, 0.84, 0.02);
  },
  fridge(m, r) { // drinks behind a lit door
    use(m, 'gloss', pick([0x9c1f24, 0x1d4f86, 0xe4e6e4], r(1))).data = [0, 0.4, 0.1, 0];
    m.box(0, 0.94, 0.28, 0.7, 1.88, 0.56, '-y');
    m.data = [0, 0.3, 0, 0.5];
    m.tint(0xdfeef0).box(0, 1.72, 0.565, 0.62, 0.2, 0.01, '-z');
    m.tint(0x33424a).box(0, 0.9, 0.565, 0.6, 1.34, 0.01, '-z');
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) m.tint(pick([0xc22a22, 0xe8a51e, 0x2f8f4a, 0x9fd0dd, 0xdadfe0, 0x7a3b18], r(j * 6 + i))).box(-0.24 + i * 0.096, 0.4 + j * 0.31, 0.574, 0.07, 0.2, 0.01, '-z');
  },
  gum(m, r) { // two globes of chewing gum and toys
    use(m, 'steel', 0x6d7173).tube(0, 0, 0.26, 0.17, 0.13, 0.05, 8).tube(0, 0.05, 0.26, 0.03, 0.03, 0.75, 6, false).box(0, 0.8, 0.26, 0.5, 0.04, 0.12);
    for (const x of [-0.13, 0.13]) {
      use(m, 'gloss', x < 0 ? 0xb3231f : 0x23568f).data = [0, 0.35, 0.1, 0];
      m.box(x, 0.92, 0.26, 0.2, 0.2, 0.2);
      use(m, 'plain', pick([0xd9a63c, 0x6fa3b8, 0xc05a6a], r(x > 0 ? 1 : 2))).sphere(x, 1.12, 0.26, 0.12, 8, 5);
    }
  },
  flour(m) {
    for (const [x, y, z, a] of [[-0.18, 0, 0.3, 0.1], [0.2, 0, 0.3, -0.2], [0, 0.17, 0.3, 0.3], [0.05, 0.34, 0.28, 0]]) m.at(x, y, z, a, () => use(m, 'plain', 0xd9cfb4).box(0, 0.085, 0, 0.62, 0.16, 0.38));
  },
  sacks(m, r) { // nuts and pulses in rolled-down sacks
    for (let i = 0; i < 4; i++) {
      const x = -0.55 + i * 0.37;
      use(m, 'plain', 0xb59b6c).tube(x, 0, 0.32, 0.16, 0.18, 0.5, 8, false);
      m.tint(0xc8b083).tube(x, 0.47, 0.32, 0.2, 0.18, 0.07, 8, false);
      m.tint(pick([0x7b4a22, 0xc79a4b, 0x8a9a3a, 0x5a2a1c, 0xe0c98c, 0xb5652c], r(i))).tube(x, 0.5, 0.32, 0.17, 0.05, 0.09, 8);
      m.tint(0xf1eee2).box(x, 0.66, 0.3, 0.12, 0.09, 0.01);
    }
  },
  melons(m) {
    use(m, 'plain', 0x6e5437).box(0, 0.08, 0.35, 0.95, 0.16, 0.6);
    for (let i = 0; i < 9; i++) m.tint(i % 4 === 3 ? 0xc2a73c : 0x2f5a2c).sphere(-0.3 + (i % 3) * 0.3 + (i > 7 ? 0.1 : 0), i > 6 ? 0.42 : 0.27, 0.18 + Math.floor((i % 6) / 3) * 0.3, 0.14, 7, 5);
  },
  tins(m, r) { // geraniums in olive oil tins
    for (let i = 0; i < 3; i++) {
      const x = -0.3 + i * 0.3;
      use(m, 'gloss', pick([0xb7a03c, 0x6f8a44, 0xa8332a, 0xc9c4b2], r(i))).data = [0, 0.45, 0.4, 0];
      m.box(x, 0.16, 0.2, 0.2, 0.32, 0.2, '-y');
      use(m, 'plain', 0x3f6a33).sphere(x, 0.44, 0.2, 0.16, 7, 5, 0.85);
      m.tint(pick([0xc02a3a, 0xd9617f, 0xe9e2dc], r(i + 5)));
      for (let k = 0; k < 4; k++) m.sphere(x + Math.sin(k * 1.9 + i) * 0.12, 0.52 + (k % 2) * 0.05, 0.2 + Math.cos(k * 1.9 + i) * 0.12, 0.035, 5, 3);
    }
  },
  menu(m, r, sign) { // board with a lamp over it
    use(m, 'plain', 0x4d3421).box(0, 1.1, 0.32, 0.58, 0.8, 0.05).box(-0.24, 0.35, 0.32, 0.04, 0.7, 0.04).box(0.24, 0.35, 0.32, 0.04, 0.7, 0.04).box(-0.24, 0.02, 0.32, 0.05, 0.04, 0.42).box(0.24, 0.02, 0.32, 0.05, 0.04, 0.42);
    sign(`menu${Math.floor(r(3) * 2)}`, 0.5, 0.7, 1.1, 0.349, 0.02);
  },
  wood(m) { // logs for the oven
    for (let j = 0; j < 4; j++) for (let i = 0; i < 5 - (j % 2); i++) use(m, 'plain', (i + j) % 3 ? 0x8a6a45 : 0xa58a5f).box(-0.34 + i * 0.17 + (j % 2) * 0.08, 0.08 + j * 0.15, 0.28, 0.15, 0.14, 0.42);
  },
  ices(m) {
    use(m, 'gloss', 0xe9ebea).data = [0, 0.3, 0.05, 0];
    m.box(0, 0.42, 0.35, 0.95, 0.84, 0.6, '-y').box(0, 0.42, 0.655, 0.8, 0.5, 0.01, '-z');
    [0xd76a86, 0xe9d28a, 0x6b3f24, 0x9bc07a, 0xf1ead9].forEach((c, i) => use(m, 'plain', c).box(-0.36 + i * 0.18, 0.55 - (i % 2) * 0.12, 0.662, 0.13, 0.13, 0.01, '-z'));
    use(m, 'glass', 0x9fb4bd).box(0, 0.86, 0.35, 0.9, 0.04, 0.55);
  },
  rail(m, r) { // clothes on a rail
    use(m, 'steel', 0xb5b9bb);
    for (const x of [-0.6, 0.6]) m.box(x, 0.75, 0.32, 0.03, 1.5, 0.03).box(x, 0.03, 0.32, 0.04, 0.04, 0.44);
    m.box(0, 1.5, 0.32, 1.24, 0.03, 0.03);
    for (let i = 0; i < 11; i++) {
      use(m, 'plain', pick(CLOTHS, r(i)));
      const h = 0.62 + r(i + 20) * 0.4;
      m.box(-0.52 + i * 0.104, 1.44 - h / 2, 0.32, 0.045, h, 0.4);
    }
  },
  dummy(m, r) {
    use(m, 'steel', 0x3b3e40).tube(0, 0, 0.32, 0.2, 0.16, 0.03, 9).tube(0, 0.03, 0.32, 0.02, 0.02, 0.85, 5, false);
    use(m, 'plain', pick(CLOTHS, r(1))).tube(0, 0.52, 0.32, 0.24, 0.15, 0.45, 9, false).tube(0, 0.97, 0.32, 0.15, 0.2, 0.3, 9, false).tube(0, 1.27, 0.32, 0.2, 0.07, 0.16, 9);
    m.tint(0xd8cbb8).tube(0, 1.42, 0.32, 0.055, 0.055, 0.09, 7);
  },
  balls(m, r) { // footballs in a hanging net
    use(m, 'steel', 0x8e9294).box(0, 2.05, 0.2, 0.03, 0.03, 0.4);
    for (let i = 0; i < 7; i++) use(m, 'plain', pick([0xe9e7df, 0xc93a2c, 0x2b5f9f, 0xe2b32f, 0x3c8a4c], r(i))).sphere(Math.sin(i * 2.4) * 0.12, 1.88 - i * 0.13, 0.3 + Math.cos(i * 2.4) * 0.1, 0.115, 8, 5);
  },
  brooms(m, r) {
    use(m, 'plain', 0x3a5f8a).tube(0, 0, 0.28, 0.2, 0.23, 0.55, 9, false);
    for (let i = 0; i < 6; i++) {
      const [x, z] = [Math.sin(i) * 0.14, 0.28 + Math.cos(i) * 0.12];
      use(m, 'plain', 0xa7793f).box(x, 0.85, z, 0.025, 1.1, 0.025);
      m.tint(pick([0xc22f2a, 0xe0b23a, 0x2f7a4a, 0x4a4a4a], r(i))).box(x, 1.45, z, 0.28, 0.13, 0.05);
    }
  },
  basins(m) {
    [0xc9343a, 0x2f7fb0, 0xe5c22f, 0x54a05c, 0xe7e2da].forEach((c, i) => use(m, 'plain', c).tube(-0.02 + (i % 2) * 0.03, i * 0.09, 0.32, 0.2, 0.28, 0.13, 11, i === 4));
  },
  ladder(m) {
    use(m, 'steel', 0xc3c7c9);
    for (const x of [-0.2, 0.2]) beam(m, [x, 0, 0.42], [x, 2.1, 0.05], 0.05);
    for (let i = 1; i < 8; i++) m.box(0, i * 0.26, 0.42 - (i * 0.26 * 0.37) / 2.1, 0.4, 0.03, 0.05);
  },
  carpets(m, r) {
    for (let i = 0; i < 4; i++) {
      use(m, 'plain', pick([0x7a2028, 0x2c3e63, 0x8a6a3a, 0x59313a, 0x496253], r(i))).tube(-0.28 + i * 0.19, 0, 0.18 + (i % 2) * 0.08, 0.09, 0.09, 1.5 + r(i + 4) * 0.4, 8);
      m.tint(0xd9cdb2).tube(-0.28 + i * 0.19, 0.55, 0.18 + (i % 2) * 0.08, 0.095, 0.095, 0.05, 8, false);
    }
  },
  rack(m, r) { // papers and postcards
    use(m, 'iron', 0x4b4f52).box(0, 0.85, 0.14, 0.62, 1.7, 0.04);
    for (let j = 0; j < 4; j++) {
      m.data = M.iron;
      m.tint(0x4b4f52).box(0, 0.32 + j * 0.37, 0.24, 0.62, 0.05, 0.16);
      for (let i = 0; i < 4; i++) use(m, 'plain', pick([0xe9e6da, 0xb8362c, 0x2d5c93, 0xd9ae3c, 0x4b8a58, 0xc9c4b6], r(j * 4 + i))).box(-0.225 + i * 0.15, 0.48 + j * 0.37, 0.25, 0.13, 0.27, 0.03);
    }
  },
  listings(m, r, sign) { // the estate agent's photographs
    use(m, 'steel', 0xaeb3b5).box(-0.36, 0.85, 0.3, 0.04, 1.7, 0.04).box(0.36, 0.85, 0.3, 0.04, 1.7, 0.04).box(-0.36, 0.02, 0.3, 0.05, 0.04, 0.44).box(0.36, 0.02, 0.3, 0.05, 0.04, 0.44);
    sign('listings', 0.7, 0.95, 1.18, 0.31, 0.03, true);
  },
  atm(m, r, sign) {
    use(m, 'gloss', 0x1d4a43).data = [0, 0.4, 0.2, 0];
    m.box(0, 0.98, 0.24, 0.74, 1.96, 0.44, '-y');
    use(m, 'steel', 0xb4b9ba).box(0, 0.95, 0.5, 0.56, 0.05, 0.12);
    m.data = [0, 0.3, 0, 0.7];
    m.tint(0x9fc4d6).box(0, 1.28, 0.465, 0.36, 0.27, 0.01, '-z');
    sign('atm', 0.7, 0.24, 1.8, 0.466, 0.6);
  },
  tyres(m) {
    use(m, 'plain', 0x1b1c1d);
    for (let i = 0; i < 5; i++) m.tube(0, i * 0.2, 0.34, 0.3, 0.3, 0.17, 12, i === 4);
    use(m, 'plain', 0x0a0a0a).tube(0, 0.975, 0.34, 0.17, 0.17, 0.01, 10);
  },
  boxes(m, r) {
    for (const [x, y, w, h] of [[-0.15, 0, 0.46, 0.5], [0.2, 0, 0.3, 0.36], [-0.12, 0.5, 0.4, 0.34], [0.2, 0.36, 0.28, 0.3]]) {
      use(m, 'plain', 0xb08a58, 0.85 + r(x * 9 + 3) * 0.2).box(x, y + h / 2, 0.28, w, h, 0.36);
      m.tint(0xd9cba6).box(x, y + h / 2, 0.462, w, 0.05, 0.005);
    }
  },
};

/* ---------- courtyards, parks, schools, mosques ---------- */

const chair = (m, x, z, a, c) => m.at(x, 0, z, a, () => {
  use(m, 'plain', c).box(0, 0.44, 0, 0.4, 0.04, 0.4).box(0, 0.68, -0.19, 0.38, 0.4, 0.03);
  legs(m, 0.17, 0.17, 0.44, 0.03);
});
const glass = (m, x, y, z) => {
  use(m, 'plain', 0xe6e2d8).tube(x, y, z, 0.05, 0.05, 0.01, 8);
  use(m, 'glass', 0xa8401a).tube(x, y + 0.01, z, 0.02, 0.028, 0.08, 6);
};
export const YARD = {
  /** Kamelya: the wooden arbour of every estate, six posts, a roof, benches and a table. */
  arbour(m, r) {
    const wood = pick([0x7d5433, 0x5d3f28, 0x8d6a45], r(1));
    use(m, 'plain', 0xa9a396).box(0, 0.05, 0, 3.7, 0.12, 3.7, '-y');
    use(m, 'plain', wood);
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) m.box(x, 1.2, z, 0.12, 2.3, 0.12, '-y+y');
    for (const s of [-1, 1]) {
      m.box(s * 1.6, 0.9, 0, 0.06, 0.08, 3.2).box(s * 1.6, 0.6, 0, 0.05, 0.06, 3.2);
      m.box(0, 2.3, s * 1.6, 3.5, 0.14, 0.12).box(s * 1.6, 2.3, 0, 0.12, 0.14, 3.5);
      m.box(s * 1.25, 0.5, 0, 0.42, 0.05, 2.9);
      for (const z of [-1.2, 1.2]) m.box(s * 1.25, 0.28, z, 0.36, 0.44, 0.06);
    }
    m.box(0, 0.8, 0, 1, 0.05, 1.9).box(0, 0.45, 0, 0.12, 0.7, 1.3);
    m.box(0, 0.9, -1.6, 3.2, 0.08, 0.06).box(0, 0.6, -1.6, 3.2, 0.06, 0.05);
    const e = 2.05, top = [0, 3.35, 0], c = [[-e, 2.38, -e], [e, 2.38, -e], [e, 2.38, e], [-e, 2.38, e]];
    use(m, 'plain', pick([0x7a3a2a, 0x4f5a4a, 0x6a4a3a], r(2)));
    for (let i = 0; i < 4; i++) m.tri(c[(i + 1) % 4], c[i], top);
    use(m, 'plain', wood, 0.7);
    for (let i = 0; i < 4; i++) m.tri(c[i], c[(i + 1) % 4], top);
    glass(m, 0.2, 0.83, 0.3);
    glass(m, -0.25, 0.83, -0.4);
  },
  /** Halı çırpma: the bars one beats carpets on. */
  carpetbar(m, r) {
    use(m, 'iron', 0x3f6a58);
    for (const x of [-1.2, 1.2]) m.tube(x, 0, 0, 0.035, 0.035, 1.75, 6, false);
    m.box(0, 1.75, 0, 2.5, 0.06, 0.06);
    if (r(1) < 0.6) {
      const c = pick([0x7a2028, 0x2c3e63, 0x6a4a2a], r(2));
      for (const z of [-0.05, 0.05]) use(m, 'plain', c).box(-0.2, 1.2, z, 1.4, 1.15, 0.02).tint(0xcdbd98).box(-0.2, 1.2, z * 1.25, 1.1, 0.8, 0.02).tint(c).box(-0.2, 1.2, z * 1.5, 0.8, 0.5, 0.02);
      m.tint(c).box(-0.2, 1.79, 0, 1.4, 0.02, 0.12);
    }
  },
  /** Washing between two posts. */
  washing(m, r) {
    use(m, 'steel', 0x8f9596);
    for (const x of [-2.4, 2.4]) m.tube(x, 0, 0, 0.035, 0.035, 2, 6, false).box(x, 1.95, 0, 0.05, 0.05, 0.9);
    for (const z of [-0.4, 0.4]) {
      m.data = M.plain;
      m.tint(0xd6d6d0).box(0, 1.93, z, 4.8, 0.012, 0.012);
      let x = -2.1;
      for (let i = 0; x < 1.9; i++) {
        const u = r(i * 3 + (z > 0 ? 50 : 0));
        const w = u < 0.3 ? 1.1 : u < 0.7 ? 0.42 : 0.24;
        if (r(i * 3 + 1) < 0.85) use(m, 'plain', w > 1 ? pick([0xf1eee6, 0xdfe6ea, 0xe9d9d3], r(i + 7)) : pick(CLOTHS, r(i + 9))).box(x + w / 2, 1.92 - (w > 1 ? 0.62 : 0.36), z, w, w > 1 ? 1.24 : 0.72, 0.012);
        x += w + 0.12;
      }
    }
  },
  /** A little house for the cats of the street, with a bowl. */
  cathouse(m, r) {
    const c = pick([0x9a5b34, 0x2f6a78, 0x7a8a3a, 0xa03d3a], r(1));
    use(m, 'plain', c).box(0, 0.32, 0, 0.7, 0.46, 0.5);
    legs(m, 0.3, 0.2, 0.1, 0.06);
    use(m, 'plain', 0x15110e).box(-0.15, 0.3, 0.251, 0.2, 0.24, 0.01, '-z').box(0.17, 0.3, 0.251, 0.2, 0.24, 0.01, '-z');
    use(m, 'plain', 0x4b3a2e);
    m.quad([-0.42, 0.56, 0.34], [0.42, 0.56, 0.34], [0.42, 0.74, 0], [-0.42, 0.74, 0]).quad([0.42, 0.56, -0.34], [-0.42, 0.56, -0.34], [-0.42, 0.74, 0], [0.42, 0.74, 0]);
    m.tint(c).tri([0.35, 0.55, 0.25], [0.35, 0.55, -0.25], [0.35, 0.72, 0]).tri([-0.35, 0.55, -0.25], [-0.35, 0.55, 0.25], [-0.35, 0.72, 0]);
    for (const [x, f] of [[-0.25, 0x7a4a22], [0.1, 0x6f9fb5]]) use(m, 'steel', 0xaab0b2).tube(x, 0, 0.55, 0.07, 0.09, 0.05, 8, false).data = M.plain, m.tint(f).tube(x, 0, 0.55, 0.07, 0.07, 0.035, 8);
  },
  /** Guard hut with its arm up, for the way into a closed estate. The way lies to the left, 3 m broad. */
  guard(m, r, sign) {
    use(m, 'plain', 0xb9b4a8).box(0, 0.06, 0, 2, 0.16, 2, '-y');
    use(m, 'plain', pick([0xe6e2d6, 0x6b7378, 0x8a5b3c], r(1))).box(0, 0.6, 0, 1.7, 0.96, 1.7, '-y');
    use(m, 'glass', 0x4c5d63).box(0, 1.55, 0, 1.6, 0.95, 1.6);
    use(m, 'steel', 0x5a6064);
    for (const x of [-0.81, 0.81]) for (const z of [-0.81, 0.81]) m.box(x, 1.55, z, 0.09, 0.95, 0.09);
    use(m, 'plain', 0x4a4f52).box(0, 2.12, 0.1, 2.2, 0.18, 2.3);
    sign('guvenlik', 1.5, 0.3, 2.42, 1.0, 0.25);
    use(m, 'plain', 0xd9a02c).box(-1.35, 0.5, 0.6, 0.3, 1, 0.3);
    for (let i = 0; i < 7; i++) {
      const [a, b] = [i / 7, (i + 1) / 7];
      use(m, 'plain', i % 2 ? 0xf0f0ea : 0xc22a1c);
      beam(m, [-1.4 - a * 0.9, 1 + a * 3, 0.6], [-1.4 - b * 0.9, 1 + b * 3, 0.6], 0.09);
    }
  },
  /** A table under the trees of a tea garden, four chairs. */
  teaset(m, r) {
    const c = pick([0x2f5f8a, 0xe6e2d6, 0x8a3a2c, 0x3f6f4a], r(1));
    use(m, 'plain', 0xb5483a).box(0, 0.73, 0, 0.8, 0.03, 0.8).tint(0xefe9da).box(0, 0.747, 0, 0.5, 0.004, 0.5);
    use(m, 'iron', 0x3a3f41).tube(0, 0, 0, 0.04, 0.04, 0.72, 5, false).box(0, 0.02, 0, 0.5, 0.03, 0.06).box(0, 0.02, 0, 0.06, 0.03, 0.5);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + (r(i + 3) - 0.5) * 0.4;
      chair(m, Math.sin(a) * 0.72, Math.cos(a) * 0.72, a + Math.PI, c);
    }
    glass(m, 0.2, 0.75, 0.15);
    glass(m, -0.2, 0.75, -0.2);
  },
  /** The stove hut of a tea garden: samovar, counter, a string of bulbs. */
  teahut(m, r, sign) {
    use(m, 'plain', 0x6e4b30).box(0, 0.5, 0.75, 3, 1, 0.14, '-y').box(-1.43, 1.25, 0, 0.14, 2.5, 1.6).box(1.43, 1.25, 0, 0.14, 2.5, 1.6).box(0, 1.25, -0.75, 3, 2.5, 0.12);
    use(m, 'plain', 0xcab58e).box(0, 1.03, 0.75, 3.1, 0.06, 0.4);
    use(m, 'plain', 0x7a3328).quad([-1.8, 2.45, 1.7], [1.8, 2.45, 1.7], [1.8, 2.85, -1], [-1.8, 2.85, -1]);
    m.tint(0x4a2a20).quad([1.8, 2.43, 1.7], [-1.8, 2.43, 1.7], [-1.8, 2.83, -1], [1.8, 2.83, -1]);
    use(m, 'steel', 0xc79a4a).tube(-0.8, 1.06, 0.7, 0.13, 0.16, 0.3, 9).tube(-0.8, 1.36, 0.7, 0.08, 0.1, 0.16, 8);
    for (let i = 0; i < 5; i++) glass(m, 0.1 + i * 0.13, 1.06, 0.78);
    sign('cay', 2.4, 0.42, 2.2, 0.8, 0.2);
  },
  /** Books for whoever wants one. */
  books(m, r) {
    use(m, 'plain', 0x2f6a78).box(0, 0.55, 0, 0.1, 1.1, 0.1).box(0, 1.45, -0.13, 0.8, 0.74, 0.04).box(-0.39, 1.45, 0, 0.04, 0.74, 0.3).box(0.39, 1.45, 0, 0.04, 0.74, 0.3).box(0, 1.1, 0, 0.8, 0.04, 0.3).box(0, 1.45, 0, 0.8, 0.03, 0.28);
    m.tint(0xa03d2c).quad([-0.5, 1.78, 0.24], [0.5, 1.78, 0.24], [0.5, 2.02, 0], [-0.5, 2.02, 0]).quad([0.5, 1.78, -0.24], [-0.5, 1.78, -0.24], [-0.5, 2.02, 0], [0.5, 2.02, 0]);
    for (let i = 0; i < 22; i++) {
      const h = 0.2 + r(i) * 0.09;
      use(m, 'plain', pick([0x8d2f3a, 0x2f4a78, 0xd0b25a, 0x4a6a4a, 0xe3ddcc, 0x5a3a5a, 0xc06a30], r(i + 30))).box(-0.33 + (i % 11) * 0.066, (i < 11 ? 1.12 : 1.465) + h / 2, 0, 0.05, h, 0.18);
    }
  },
  /** Stone table with a chess board, two stools. */
  chess(m) {
    use(m, 'plain', 0xaaa598).tube(0, 0, 0, 0.16, 0.12, 0.7, 8, false).box(0, 0.73, 0, 0.8, 0.07, 0.8);
    for (let i = 0; i < 16; i++) use(m, 'plain', 0x3a3a38).box(-0.21 + (i % 4) * 0.14 - (Math.floor(i / 4) % 2 ? 0.07 : 0) + 0.035, 0.768, -0.245 + Math.floor(i / 4) * 0.14 + 0.03, 0.07, 0.006, 0.07);
    for (const x of [-0.75, 0.75]) use(m, 'plain', 0xa29d90).tube(x, 0, 0, 0.2, 0.17, 0.44, 9);
  },
  /** Basketball hoop, its board over the yard in front of it. */
  hoop(m) {
    use(m, 'iron', 0x2d4f7a).tube(0, 0, 0, 0.09, 0.07, 3.3, 7, false);
    beam(m, [0, 3.2, 0], [0, 3.35, 1], 0.09);
    use(m, 'plain', 0xf0efe8).box(0, 3.4, 1.05, 1.5, 1, 0.05);
    use(m, 'plain', 0xb52a22).box(0, 3.24, 1.08, 0.6, 0.45, 0.02).tint(0xf0efe8).box(0, 3.24, 1.09, 0.5, 0.35, 0.02);
    use(m, 'iron', 0xd9581e);
    for (let i = 0; i < 10; i++) {
      const p = (k) => [Math.sin((k / 10) * 6.2832) * 0.23, 3.03, 1.34 + Math.cos((k / 10) * 6.2832) * 0.23];
      beam(m, p(i), p(i + 1), 0.025);
    }
  },
  /** Flag of the school yard. */
  flag(m) {
    use(m, 'plain', 0xb9b3a6).box(0, 0.15, 0, 1.4, 0.3, 1.4, '-y').box(0, 0.4, 0, 0.8, 0.25, 0.8, '-y');
    use(m, 'steel', 0xd9dcdd).tube(0, 0.5, 0, 0.055, 0.035, 7.6, 7);
    m.data = M.plain;
    const w = (k) => [0.04 + k * 0.5, 0, Math.sin(k * 1.4) * 0.13];
    for (let k = 0; k < 4; k++) for (const s of [0, 1]) {
      const [a, b] = [w(k + s), w(k + 1 - s)];
      m.tint(0xc01420).quad([a[0], 6.7, a[2]], [b[0], 6.7, b[2]], [b[0], 8, b[2]], [a[0], 8, a[2]]);
    }
    for (const s of [-1, 1]) m.tint(0xf6f1ea).at(0.75, 7.35, 0.13 + s * 0.012, s < 0 ? Math.PI : 0, () => {
      for (let i = 0; i < 9; i++) {
        const a = 0.7 + (i / 9) * 4.9, b = 0.7 + ((i + 1) / 9) * 4.9;
        const p = (q, R, dx) => [Math.cos(q) * R * s + dx * s, Math.sin(q) * R, 0];
        const c = [p(a, 0.33, 0), p(b, 0.33, 0), p(b, 0.265, 0.08), p(a, 0.265, 0.08)];
        m.quad(...(s > 0 ? c.reverse() : c));
      }
    });
  },
  /** Shoes stay outside: the shelves before a prayer room, a bench beside them. */
  shoes(m, r) {
    use(m, 'plain', 0x6f5137).box(0, 0.6, 0, 1.6, 0.04, 0.34).box(0, 0.9, 0, 1.6, 0.04, 0.34).box(0, 0.3, 0, 1.6, 0.04, 0.34).box(-0.8, 0.46, 0, 0.04, 0.92, 0.34).box(0.8, 0.46, 0, 0.04, 0.92, 0.34);
    for (let i = 0; i < 12; i++) if (r(i) < 0.75) use(m, 'plain', pick([0x1c1b1a, 0x3a2a1e, 0xe2dfd6, 0x4a5a6a, 0x5c4632], r(i + 20))).box(-0.62 + (i % 6) * 0.25, (i < 6 ? 0.32 : 0.62) + 0.05, 0.02, 0.2, 0.09, 0.26);
    use(m, 'plain', 0x8a6844).box(0, 0.44, 0.75, 1.6, 0.05, 0.36);
    for (const x of [-0.65, 0.65]) m.box(x, 0.22, 0.75, 0.06, 0.44, 0.3);
  },
  /** What lies about where they are building. */
  bricks(m) {
    for (const [x, z, c] of [[-0.6, 0, 0xa8583a], [0.6, 0.1, 0xb06444]]) {
      use(m, 'plain', 0x9a7a4c).box(x, 0.06, z, 1, 0.12, 1);
      for (let j = 0; j < 5; j++) use(m, 'plain', c, j % 2 ? 0.9 : 1).box(x, 0.21 + j * 0.19, z, 0.94 - (j % 2) * 0.04, 0.18, 0.94, '-y');
    }
    use(m, 'iron', 0x6a4632);
    for (let i = 0; i < 6; i++) beam(m, [-1.6, 0.05 + (i % 2) * 0.03, 1 + i * 0.05], [1.6, 0.05 + (i % 2) * 0.03, 0.9 + i * 0.06], 0.025);
  },
  barrow(m) {
    use(m, 'iron', 0x2f7a4a);
    m.quad([-0.3, 0.35, -0.35], [0.3, 0.35, -0.35], [0.36, 0.62, 0.45], [-0.36, 0.62, 0.45]);
    for (const s of [-1, 1]) beam(m, [s * 0.28, 0.22, 0.5], [s * 0.28, 0.6, -1], 0.04), m.quad([s * 0.3, 0.35, -s * 0.35], [s * 0.38, 0.62, -s * 0.42], [s * 0.4, 0.66, s * 0.46], [s * 0.3, 0.35, s * 0.3]);
    m.box(0, 0.36, 0, 0.6, 0.04, 0.7);
    use(m, 'plain', 0x1a1a1a);
    drum(m, 0, 0.18, 0.62, 0.18, 0.08);
  },
};

/* ---------- roofs ---------- */

export const ROOF = {
  /** Plastic water tank on its frame: blue, white or black. */
  tank(m, r) {
    use(m, 'steel', 0x8a8f91);
    legs(m, 0.5, 0.45, 0.5, 0.06);
    m.box(0, 0.5, 0, 1.2, 0.05, 1.05);
    use(m, 'gloss', pick([0x2f6fa8, 0xdfe2df, 0x2f6fa8, 0x1f2224], r(1))).data = [0, 0.5, 0.02, 0];
    if (r(2) < 0.5) {
      m.tube(0, 0.52, 0, 0.56, 0.56, 1.1, 11, false).tube(0, 1.62, 0, 0.56, 0.2, 0.2, 11).tube(0, 1.8, 0, 0.19, 0.19, 0.08, 8);
      for (const y of [0.8, 1.15]) m.tube(0, y, 0, 0.585, 0.585, 0.05, 11, false);
    } else {
      drum(m, 0, 1.06, 0, 0.52, 1.5, 11);
      m.tube(0, 1.52, 0, 0.17, 0.17, 0.13, 8);
    }
    use(m, 'steel', 0xb9bdbf).tube(0.62, -0.05, 0.2, 0.025, 0.025, 0.7, 5, false);
  },
  /** Stainless tank with its feed pipe, as on older blocks. */
  drumtank(m) {
    use(m, 'steel', 0x8a8f91);
    legs(m, 0.7, 0.3, 0.45, 0.05);
    m.data = [0, 0.35, 0.7, 0];
    m.tint(0xb7bcbd);
    drum(m, 0, 0.85, 0, 0.45, 1.8, 11);
    m.box(0, 1.35, 0, 0.3, 0.1, 0.3);
  },
  /** A chair, a crate and an ashtray: somebody has his evenings up here. */
  corner(m, r) {
    chair(m, 0, 0, 0.3, pick([0xe6e2d6, 0x2f5f8a, 0x8a3a2c], r(1)));
    chair(m, 1, 0.2, -0.5, pick([0xe6e2d6, 0x2f5f8a, 0x8a3a2c], r(2)));
    use(m, 'plain', pick(CRATES, r(3))).box(0.5, 0.16, 0.65, 0.5, 0.32, 0.36);
    glass(m, 0.45, 0.32, 0.6);
  },
};

/* ---------- walls and streets ---------- */

/** Tall lit sign that sticks out from the wall; read from both sides. */
export function blade(m, type, sign, solid) {
  solid(() => {
    use(m, 'iron', 0x3a3d3f);
    for (const y of [0.35, 2.05]) m.box(0, y, 0.14, 0.04, 0.05, 0.28);
    m.tint(0x26282a).box(0, 1.2, 0.56, 0.12, 2.3, 0.62);
  });
  for (const s of [-1, 1]) {
    m.data = [0, 0.4, 0, 0.32];
    m.color = [1, 1, 1];
    const [u, v, du, dv] = sign.uv(`b_${type}`);
    const [a, b] = [0.56 + s * 0.29, 0.56 - s * 0.29];
    m.quad([s * 0.062, 0.08, a], [s * 0.062, 0.08, b], [s * 0.062, 2.32, b], [s * 0.062, 2.32, a], du, dv, u, v);
  }
}

/** Little flags on a line between two houses, from a to b. */
export function bunting(m, a, b, sag, r) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const n = Math.round(L / 0.55);
  const p = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    const [q, w] = [p(i / n), p((i + 1) / n)];
    use(m, 'plain', 0xdadad2);
    m.quad(q, w, [w[0], w[1] + 0.015, w[2]], [q[0], q[1] + 0.015, q[2]]).quad(w, q, [q[0], q[1] + 0.015, q[2]], [w[0], w[1] + 0.015, w[2]]);
    const [c, e] = [p((i + 0.15) / n), p((i + 0.85) / n)];
    const tip = [(c[0] + e[0]) / 2, (c[1] + e[1]) / 2 - 0.42, (c[2] + e[2]) / 2];
    m.tint([0xc01c22, 0xf0eee6][i % 2] ?? pick(CLOTHS, r(i)));
    m.tri(c, tip, e).tri(e, tip, c);
  }
}

/** Fire escape or tower stairs: flights to and fro beside a wall; x runs along it, z away from it. */
export function escape(m, list, foot, hex = 0x4a5a58) {
  const W = LANE * 2;
  for (const [a, b, lane, dir] of list) {
    const z = lane * LANE + LANE / 2;
    const X = (t) => (dir > 0 ? t : RUN - t);
    const n = Math.max(3, Math.round((b - a) / 0.19));
    use(m, 'iron', hex, 1.25);
    for (let i = 0; i < n; i++) m.box(X(((i + 0.5) * RUN) / n), a + ((b - a) * (i + 0.7)) / n, z, RUN / n + 0.03, 0.035, LANE - 0.06);
    use(m, 'iron', hex);
    for (const o of [0.04, LANE - 0.04]) {
      const e = lane * LANE + o;
      beam(m, [X(0), a - 0.03, e], [X(RUN), b - 0.03, e], 0.04, 0.2);
    }
    const out = lane ? W - 0.03 : 0.03;
    for (const h of [0.5, 0.98]) beam(m, [X(0), a + h, out], [X(RUN), b + h, out], 0.035);
    for (const h of [0.98]) beam(m, [X(0), a + h, LANE], [X(RUN), b + h, LANE], 0.035);
    for (let i = 0; i <= 3; i++) m.box(X((i * RUN) / 3), a + ((b - a) * i) / 3 + 0.49, out, 0.03, 0.98, 0.03);
    // The landing at its upper end.
    const x = dir > 0 ? RUN + LANDING / 2 : -LANDING / 2;
    use(m, 'iron', hex, 1.25).box(x, b - 0.03, LANE, LANDING, 0.06, W);
    use(m, 'iron', hex);
    const far = dir > 0 ? RUN + LANDING : -LANDING;
    for (const h of [0.5, 0.98]) m.box(far, b + h, LANE, 0.035, 0.035, W).box(x, b + h, W - 0.03, LANDING, 0.035, 0.035);
  }
  const top = list.at(-1)[1];
  for (const x of [-LANDING, RUN + LANDING]) for (const z of [0.04, W - 0.04]) use(m, 'iron', hex, 0.9).box(x, (top + foot) / 2 + 0.4, z, 0.1, top - foot + 0.9, 0.1, '-y');
}

/* ---------- what is written ---------- */

const [CW, CH] = [2048, 1408];
/** One picture for all signs of this part: blades in two rows, boards, menus. */
export function signSheet(THREE) {
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const x = c.getContext('2d');
  x.fillStyle = '#888';
  x.fillRect(0, 0, CW, CH);
  const at = new Map();
  const cell = (key, px, py, w, h, draw) => {
    at.set(key, [(px + 1.5) / CW, 1 - (py + h - 1.5) / CH, (w - 3) / CW, (h - 3) / CH]);
    x.save();
    x.translate(px, py);
    x.beginPath();
    x.rect(0, 0, w, h);
    x.clip();
    draw(w, h);
    x.restore();
  };
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const paper = (back, w, h) => ((x.fillStyle = back), x.fillRect(0, 0, w, h));
  const write = (t, px, py, size, ink, w, weight = 900) => ((x.fillStyle = ink), (x.font = `${weight} ${size}px "Arial Black", Arial, sans-serif`), x.fillText(t, px, py, w));
  const INKS = [['#b3191f', '#fff'], ['#f4f1e6', '#1d3f77'], ['#123f7c', '#fff'], ['#f2c21e', '#1c1a14'], ['#1d5c39', '#fff'], ['#262527', '#f0c850'], ['#6d1f49', '#ffe9f2']];
  Object.entries(BLADES).forEach(([type, word], i) => {
    cell(`b_${type}`, (i % 16) * 128, Math.floor(i / 16) * 448, 128, 448, (w, h) => {
      const [back, ink] = INKS[(i * 3) % INKS.length];
      paper(back, w, h);
      x.strokeStyle = ink;
      x.lineWidth = 4;
      x.strokeRect(9, 9, w - 18, h - 18);
      // Letter under letter when it is short, else running up the sign.
      if (word.length < 7) [...word].forEach((q, k) => write(q, w / 2, h * ((k + 0.5) / word.length) * 0.92 + h * 0.04, Math.min(82, (h * 0.86) / word.length), ink, 84));
      else (x.translate(w / 2, h / 2), x.rotate(-Math.PI / 2), write(word, 0, 4, 74, ink, h - 46));
    });
  });
  OFFICES.forEach(([big, small], i) => cell(`o_${i}`, (i % 8) * 256, 896 + Math.floor(i / 8) * 80, 256, 80, (w, h) => {
    const [back, ink] = INKS[(i * 5 + 1) % INKS.length];
    paper(back, w, h);
    write(big, w / 2, 31, 33, ink, w - 20);
    write(small, w / 2, 62, 17, ink, w - 20, 'bold');
  }));
  const wide = [['guvenlik', 'GÜVENLİK', '#23303a', '#f2f0e6'], ['cay', 'ÇAY BAHÇESİ', '#7a2320', '#ffeccb'], ['atm', 'ATM  24 SAAT', '#1d4a43', '#f5efd6'], ['keep', 'DAMDAN SARKMAYINIZ', '#e9e4d4', '#8a1d16'], ['kosk', 'SAAT 21.30  SİNEMA', '#1c2140', '#ffe3a0']];
  wide.forEach(([key, t, back, ink], i) => cell(key, i * 384, 1056, 384, 72, (w, h) => (paper(back, w, h), write(t, w / 2, h / 2 + 2, 40, ink, w - 24))));
  const rows = [['KÖFTE', 'ADANA', 'İSKENDER', 'PİLAV', 'AYRAN'], ['ÇAY', 'KAHVE', 'TOST', 'SAHLEP', 'LİMONATA']];
  rows.forEach((list, i) => cell(`menu${i}`, i * 192, 1128, 192, 272, (w, h) => {
    paper(i ? '#20302a' : '#2b2018', w, h);
    write(i ? 'BUGÜN' : 'MENÜ', w / 2, 34, 34, '#f2d79a', w - 20);
    list.forEach((t, k) => ((x.textAlign = 'left'), write(t, 16, 84 + k * 40, 23, '#f1ede0', 104, 'bold'), (x.textAlign = 'right'), write(`${[260, 280, 360, 90, 45, 20, 70, 95, 80, 60][i * 5 + k]} TL`, w - 14, 84 + k * 40, 21, '#e8b95a', 60, 'bold')));
    x.textAlign = 'center';
  }));
  cell('listings', 384, 1128, 208, 272, (w, h) => {
    paper('#e8ebec', w, h);
    for (let i = 0; i < 9; i++) {
      const [px, py] = [12 + (i % 3) * 64, 12 + Math.floor(i / 3) * 88];
      x.fillStyle = ['#8fb0c7', '#b9c7a2', '#c9b9a0'][i % 3];
      x.fillRect(px, py, 56, 42);
      x.fillStyle = ['#d8cdb8', '#c98f6a', '#e6e2d8'][(i * 2) % 3];
      x.fillRect(px + 12, py + 12 - (i % 2) * 4, 30, 30 + (i % 2) * 4);
      write(i % 2 ? 'KİRALIK' : 'SATILIK', px + 28, py + 54, 12, i % 2 ? '#1d4f8c' : '#b3191f', 54);
      x.fillStyle = '#7b8184';
      for (let k = 0; k < 2; k++) x.fillRect(px + 4, py + 64 + k * 7, 48 - k * 14, 3);
    }
  });
  // A painted wall: hills, a tram, plane trees and a big sleeping cat.
  cell('mural', 592, 1128, 640, 272, (w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f2a65a');
    g.addColorStop(0.6, '#f6d9a0');
    g.addColorStop(1, '#5a8f7b');
    paper(g, w, h);
    const hill = (c, y, a, k) => {
      x.fillStyle = c;
      x.beginPath();
      x.moveTo(0, h);
      for (let q = 0; q <= w; q += 8) x.lineTo(q, y - Math.sin(q / k + a) * 26 - Math.sin(q / (k * 0.37)) * 7);
      x.lineTo(w, h);
      x.fill();
    };
    x.fillStyle = '#fff3d6';
    x.beginPath();
    x.arc(500, 66, 30, 0, 7);
    x.fill();
    hill('#6a7fa0', 120, 1, 120);
    hill('#3f6d72', 165, 3, 90);
    hill('#2f5a43', 215, 0.4, 150);
    for (let i = 0; i < 7; i++) (x.fillStyle = ['#d9583b', '#e9c46a', '#e76f51', '#264653'][i % 4]), x.fillRect(330 + i * 42, 168 - (i % 3) * 14, 36, 60 + (i % 3) * 14), (x.fillStyle = '#fbe9bd'), x.fillRect(338 + i * 42, 184, 8, 11), x.fillRect(352 + i * 42, 184, 8, 11);
    x.fillStyle = '#20242c';
    x.beginPath();
    x.ellipse(165, 214, 120, 46, 0, 0, 7);
    x.ellipse(262, 200, 34, 30, 0, 0, 7);
    x.fill();
    x.beginPath();
    x.moveTo(236, 186), x.lineTo(242, 152), x.lineTo(262, 174), x.lineTo(284, 152), x.lineTo(288, 188);
    x.fill();
    x.strokeStyle = '#f6d9a0';
    x.lineWidth = 3;
    for (const q of [250, 274]) x.beginPath(), x.arc(q, 198, 6, 0.2, 2.9), x.stroke();
    x.lineWidth = 16;
    x.strokeStyle = '#20242c';
    x.beginPath(), x.moveTo(60, 226), x.quadraticCurveTo(6, 236, 26, 184), x.stroke();
    write('MAHALLE BİZİM', 470, 252, 24, '#fff3d6', 300);
  });
  // The sheet of the shadow theatre: Karagöz on the left, Hacivat on the right, each cut from coloured leather.
  cell('perde', 1240, 1128, 400, 224, (w, h) => {
    const g = x.createRadialGradient(w / 2, h * 0.62, 10, w / 2, h * 0.6, w * 0.62);
    g.addColorStop(0, '#fff3c9');
    g.addColorStop(0.6, '#f3cf86');
    g.addColorStop(1, '#a8642c');
    paper(g, w, h);
    const shape = (c, pts) => ((x.fillStyle = c), x.beginPath(), pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))), x.closePath(), x.fill(), (x.strokeStyle = '#1c120c'), (x.lineWidth = 2.5), x.stroke());
    const dot = (c, a, b, r) => ((x.fillStyle = c), x.beginPath(), x.arc(a, b, r, 0, 7), x.fill(), x.stroke());
    // the ground and a cypress on either side
    shape('#7a4a1e', [[0, h], [0, h - 16], [w, h - 16], [w, h]]);
    for (const q of [26, w - 26]) shape('#2f6a3f', [[q - 15, h - 16], [q, 34], [q + 15, h - 16]]);
    const man = (px, s, coat, trousers, hat, beard) => {
      const p = (a, b) => [px + a * s, b];
      shape(trousers, [p(-24, 150), p(20, 150), p(26, 196), p(6, 196), p(0, 168), p(-14, 196), p(-34, 196)]);
      shape('#7d1f1a', [p(-36, 196), p(-12, 196), p(-10, 207), p(-40, 207)]);
      shape('#7d1f1a', [p(6, 196), p(28, 196), p(36, 207), p(6, 207)]);
      shape(coat, [p(-26, 88), p(22, 86), p(28, 152), p(-32, 152)]);
      for (let i = 0; i < 4; i++) dot('#f3cf5a', px, 98 + i * 14, 3);
      shape(coat, [p(14, 92), p(60, 104), p(74, 88), p(80, 94), p(62, 120), p(16, 112)]);
      dot('#d99a63', px + 82 * s, 88, 7);
      dot('#d99a63', px + 4 * s, 66, 23);
      shape('#d99a63', [p(22, 60), p(36, 72), p(20, 76)]);
      shape(beard, [p(-12, 74), p(24, 80), p(14, 100), p(-8, 96)]);
      dot('#1c120c', px + 15 * s, 60, 3);
      shape(hat, [p(-24, 52), p(-16, 24), p(22, 26), p(28, 52)]);
      shape('#e9dcc0', [p(-26, 54), p(-26, 45), p(30, 45), p(30, 54)]);
    };
    man(132, 1, '#a82a22', '#2f5f9a', '#c9862c', '#1c120c');
    man(272, -1, '#3f8a4a', '#8a5a2c', '#2f7a5a', '#5a3a20');
  });
  cell('karagoz', 1648, 1128, 392, 48, (w, h) => (paper('#7d2430', w, h), write('KARAGÖZ İLE HACİVAT', w / 2, h / 2 + 1, 27, '#f3d27a', w - 20)));
  cell('vagon', 1648, 1180, 392, 44, (w, h) => (paper('#9c2520', w, h), write('VAGON KIRAATHANESİ', w / 2, h / 2 + 1, 27, '#f0e4c4', w - 24)));
  cell('hat', 1648, 1228, 240, 44, (w, h) => (paper('#17191a', w, h), write('12  SON DURAK', w / 2, h / 2 + 1, 26, '#ffb545', w - 20)));
  cell('ipek', 1648, 1276, 280, 68, (w, h) => (paper('#4a3b22', w, h), write('BURSA İPEĞİ', w / 2, 24, 30, '#e9cf92', w - 20), write('bir koza, bin metre iplik', w / 2, 52, 17, '#e9cf92', w - 20, 'bold')));
  cell('capa', 1240, 1356, 280, 44, (w, h) => (paper('#24272a', w, h), write('NİLÜFER · NİKOLAYEV', w / 2, 23, 21, '#e9e2cc', w - 16)));
  // What one sees from the terrace, with the heights.
  cell('pano', 1648, 1348, 396, 52, (w, h) => {
    paper('#dfe7ea', w, h);
    x.fillStyle = '#5b7a8c';
    x.beginPath();
    x.moveTo(0, h);
    for (const [a, b] of [[0, 40], [50, 34], [92, 25], [128, 28], [170, 14], [196, 17], [226, 10], [262, 20], [300, 24], [344, 33], [396, 38], [396, h]]) x.lineTo(a, b);
    x.fill();
    x.fillStyle = '#fff';
    for (const [a, b] of [[170, 14], [226, 10]]) x.beginPath(), x.moveTo(a, b), x.lineTo(a - 12, b + 7), x.lineTo(a, b + 5), x.lineTo(a + 13, b + 8), x.fill();
    write('ULUDAĞ 2543 m', 226, 40, 13, '#fff', 130, 'bold');
    write('Kadıyayla', 92, 45, 9, '#fff', 70, 'bold');
    write('Sarıalan', 322, 45, 9, '#fff', 70, 'bold');
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, uv: (key) => at.get(key) };
}
