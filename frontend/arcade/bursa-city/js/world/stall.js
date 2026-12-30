/** Fruit and vegetables on show: heaps, crates and market tables, all cut from the one sheet `goods`. */
import { M } from '../gfx/props.js';

/** The heaps in the order of the sheet (art/scripts/goods_pack.py), each 0.6 m square. */
export const GOODS = ['tomato', 'orange', 'lemon', 'aubergine', 'pepper', 'cucumber', 'apple', 'pear', 'potato', 'onion', 'carrot', 'strawberry', 'peach', 'cherry', 'parsley', 'lettuce'];
const [CELLS, ROWS] = [4, 6];
const SIDE = 0.6;
const PLASTIC = 20, WOOD = 21, CLOTH = 22, MAT = 23;
const CRATES = [0x2f6f4a, 0x2b4f8c, 0x9c2f27, 0x33363a, 0x2f6f4a, 0xb8892e];

/** Lower left corner of a tile, a little inside its edge, and the size left. */
const EDGE = 0.012;
const tile = (i) => [((i % CELLS) + EDGE) / CELLS, 1 - (Math.floor(i / CELLS) + 1 - EDGE) / ROWS, (1 - 2 * EDGE) / CELLS, (1 - 2 * EDGE) / ROWS];

const skin = (m, i, k = 1, hex = 0xffffff) => {
  m.data = M.plain;
  m.tint(hex, k);
  return tile(i);
};
/** A flat piece of a tile, `w` x `h` parts of it. */
const sheet = (m, i, a, b, c, d, { k = 1, hex, w = 1, h = 1 } = {}) => {
  const [u, v, du, dv] = skin(m, i, k, hex);
  m.quad(a, b, c, d, du * w, dv * h, u, v);
};

/**
 * Goods lying in a box: level with the rim along the edges and heaped in the middle.
 * `y` is the height at the back and front rim; the tile starts at the part `s`, `t` (0..1).
 */
export function heap(m, i, x, z, w, d, [yb, yf], high, s = 0, t = 0) {
  const [u, v, du, dv] = tile(i);
  m.data = [0, 0.5, 0, 0];
  const fu = Math.min(1, w / SIDE), fv = Math.min(1, d / SIDE);
  const o = m.count;
  const up = (a, b) => (a === 1 && b === 1 ? 1 : a === 1 || b === 1 ? 0.42 : 0) * high;
  for (let b = 0; b < 3; b++)
    for (let a = 0; a < 3; a++) {
      const mid = a === 1 && b === 1;
      m.tint(0xffffff, mid ? 1.05 : a === 1 || b === 1 ? 0.82 : 0.6);
      const n = [(a - 1) * 0.75, 1, (b - 1) * 0.75 + (yb - yf) / d];
      const L = Math.hypot(...n);
      m.vert(x + ((a - 1) * w) / 2, yb + ((yf - yb) * b) / 2 + up(a, b), z + ((b - 1) * d) / 2, n[0] / L, n[1] / L, n[2] / L,
        u + du * (s * (1 - fu) + (a / 2) * fu), v + dv * (1 - t * (1 - fv) - (b / 2) * fv));
    }
  for (const [a, b, c, e] of [[0, 3, 4, 1], [1, 4, 5, 2], [3, 6, 7, 4], [4, 7, 8, 5]])
    // Every cell is folded along the line to the top.
    if (b === 4 || a === 3) m.i.push(o + a, o + b, o + e, o + b, o + c, o + e);
    else m.i.push(o + a, o + b, o + c, o + a, o + c, o + e);
}

/** A crate standing on y, open at the top; `goods` null leaves it empty. */
export function crate(m, goods, x, y, z, { w = 0.58, d = 0.39, h = 0.24, wood = false, hex = 0xffffff, sides = '-x+x+z-z', s = 0, t = 0, high = 0.09 } = {}) {
  const [a, b, e, f] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
  const i = wood ? WOOD : PLASTIC;
  const o = { hex: wood ? 0xffffff : hex, k: wood ? 0.92 : 1 };
  if (sides.includes('+z')) sheet(m, i, [a, y, f], [b, y, f], [b, y + h, f], [a, y + h, f], o);
  if (sides.includes('-z')) sheet(m, i, [b, y, e], [a, y, e], [a, y + h, e], [b, y + h, e], o);
  if (sides.includes('+x')) sheet(m, i, [b, y, f], [b, y, e], [b, y + h, e], [b, y + h, f], { ...o, w: 0.66 });
  if (sides.includes('-x')) sheet(m, i, [a, y, e], [a, y, f], [a, y + h, f], [a, y + h, e], { ...o, w: 0.66 });
  if (goods === null) return;
  heap(m, goods, x, z, w - 0.03, d - 0.03, [y + h - 0.015, y + h - 0.015], high, s, t);
}

/** The price on a piece of cardboard, leaning back. */
export function price(m, i, x, y, z, size = 0.17) {
  m.data = M.plain;
  m.tint(0xffffff);
  const h = size, w = size / 2, lean = size * 0.28;
  m.quad([x - w, y, z], [x + w, y, z], [x + w, y + h, z - lean], [x - w, y + h, z - lean],
    0.96 / 8, 0.96 / (ROWS * 2), ((i % 8) + 0.02) / 8, 1 - (8 + Math.floor(i / 8) + 0.98) / (ROWS * 2));
}

/**
 * One table of the market with its seller's side at -z. `roofed` leaves the awning away, for halls.
 * Takes five numbers from `rng`.
 */
export function buildStall(k, world, x, z, heading, color, rng, { roofed = false } = {}) {
  const gy = world.terrain(x, z);
  const pick = () => Math.floor(rng() * GOODS.length);
  const kinds = [];
  const low = [];
  for (let q = 0; q < 3; q++) {
    kinds.push(pick());
    if (q < 2) low.push(pick());
  }
  // Eight heaps out of five draws; neighbours never show the same.
  const show = [];
  for (let q = 0; q < 8; q++) {
    let i = (kinds[q % 3] + [0, 5, 11][Math.floor(q / 3)]) % 16;
    while (show.includes(i)) i = (i + 1) % 16;
    show.push(i);
  }
  const [W, zb, zf, yb, yf] = [2.3, -0.4, 0.72, 0.98, 0.74];
  const at = (t) => yb + (yf - yb) * t;
  const p = k.plain();
  p.at(x, gy, z, heading, () => {
    p.data = M.steel;
    p.tint(0x7d8486, 0.85);
    if (roofed) {
      for (const sx of [-1.12, 1.12]) p.box(sx, 1.05, -0.5, 0.04, 2.1, 0.04, '-y');
      p.box(0, 2.08, -0.5, 2.24, 0.035, 0.035, '-x+x');
      p.data = [0, 0.4, 0, 0.9];
      p.tint(0xfff2d8);
      for (const sx of [-0.55, 0.6]) p.tube(sx, 1.72, -0.46, 0.02, 0.045, 0.1, 5, false);
      p.data = M.plain;
      p.tint(0x222426);
      for (const sx of [-0.55, 0.6]) p.box(sx, 1.95, -0.46, 0.012, 0.26, 0.012, '-y+y');
    } else for (const sx of [-1.12, 1.12]) for (const [sz, h] of [[-0.62, 2.28], [0.8, 2.02]]) p.box(sx, h / 2, sz, 0.04, h, 0.04, '-y+y');
    // Scales at the seller's hand.
    const sx = kinds[0] % 2 ? 0.86 : -0.86;
    p.data = M.plain;
    p.tint(0xd9d9d4);
    p.box(sx, 1.1, -0.5, 0.3, 0.1, 0.26, '-y');
    p.data = M.steel;
    p.tint(0xb9bec2);
    p.box(sx, 1.17, -0.5, 0.32, 0.025, 0.24, '-y');
  });
  const m = k.goods();
  m.at(x, gy, z, heading, () => {
    const h = W / 2;
    sheet(m, MAT, [-h, 0.1, zf + 0.02], [h, 0.1, zf + 0.02], [h, yf, zf], [-h, yf, zf], { k: 0.95 });
    sheet(m, MAT, [h, 0.1, zf + 0.02], [h, 0.1, zb], [h, yb, zb], [h, yf, zf], { k: 0.8 });
    sheet(m, MAT, [-h, 0.1, zb], [-h, 0.1, zf + 0.02], [-h, yf, zf], [-h, yb, zb], { k: 0.8 });
    sheet(m, WOOD, [h, 0.72, zb], [-h, 0.72, zb], [-h, yb + 0.07, zb], [h, yb + 0.07, zb], { k: 0.8, h: 0.6 });
    sheet(m, WOOD, [-h, yf - 0.02, zf + 0.03], [h, yf - 0.02, zf + 0.03], [h, yf + 0.09, zf + 0.03], [-h, yf + 0.09, zf + 0.03], { h: 0.3 });
    for (const s of [-1, 1]) {
      const c = [[s * h, at(0) - 0.02, zb], [s * h, at(1) - 0.02, zf + 0.03], [s * h, at(1) + 0.09, zf + 0.03], [s * h, at(0) + 0.07, zb]];
      sheet(m, WOOD, ...(s < 0 ? c : [c[1], c[0], c[3], c[2]]), { k: 0.85, h: 0.3 });
    }
    const cw = W / 4, cd = (zf - zb) / 2;
    show.forEach((i, q) => {
      const [a, b] = [q % 4, q >> 2];
      const cx = -h + (a + 0.5) * cw, cz = zb + (b + 0.5) * cd;
      const y = [at(b / 2) + 0.05, at((b + 1) / 2) + 0.05];
      heap(m, i, cx, cz, cw, cd, y, 0.1 + ((i * 7) % 5) * 0.012, (q * 0.37) % 1, (q * 0.61) % 1);
      price(m, i, cx + (((q * 5) % 3) - 1) * 0.12, y[0] + (b ? 0.07 : 0.1), cz - (b ? 0.16 : 0.2), 0.16);
    });
    low.forEach((i, q) => {
      const cx = -0.8 + q * 0.78;
      crate(m, i, cx, 0, 1.12, { hex: CRATES[(i + q) % 6], wood: (i + q) % 3 === 0, h: 0.3, w: 0.6, d: 0.42, sides: '-x+x+z', s: q * 0.7, t: 0.3 });
    });
    if (roofed) return;
    // Tarpaulin falling to the front, seen from both sides, with a loose edge.
    const [a, b, c, d] = [[-1.4, 1.98, 1.12], [1.4, 1.98, 1.12], [1.4, 2.34, -0.82], [-1.4, 2.34, -0.82]];
    sheet(m, CLOTH, a, b, c, d, { hex: color });
    sheet(m, CLOTH, b, a, d, c, { hex: color, k: 0.7 });
    sheet(m, CLOTH, [-1.4, 1.78, 1.14], [1.4, 1.78, 1.14], b, a, { hex: color, k: 0.92, h: 0.2 });
    sheet(m, CLOTH, [1.4, 1.78, 1.13], [-1.4, 1.78, 1.13], [-1.4, 1.98, 1.11], [1.4, 1.98, 1.11], { hex: color, k: 0.6, h: 0.2 });
  });
  k.plain();
  world.solid.addPost(x, z, 1.05, gy - 1, gy + 1.1, 'stall');
  (world.counters ??= []).push({ x: x - Math.sin(heading) * 0.88, z: z - Math.cos(heading) * 0.88, y: world.height(x, z), heading });
}
