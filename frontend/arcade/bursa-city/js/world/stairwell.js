/**
 * The stairs of an old block without a lift: a tower of its own high above the house, built for a mission and taken
 * away after it. One storey is a landing with two flats and two flights with a half landing between them.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { M, propMaterial } from '../gfx/props.js';

const HALF = 1.5; // half the width
const DEEP = 2.3; // the landing, from the end wall to the first step
const STEPS = 8;
const RISE = 0.175;
const RUN = 0.28;
const FLIGHT = STEPS * RUN;
const BACK = DEEP + FLIGHT;
const LONG = BACK + 1.7; // the half landing is the rest
const STOREY = 2 * STEPS * RISE;
const GAP = 0.11; // half the eye between the flights
const PAINT = 1.25;
const SLAB = 0.19;

const [WALL, OIL, LINE, CEILING, STONE] = [0xd8d2c2, 0x8fa092, 0x5d6b60, 0xdedad0, 0xb7b0a4];
const DOORS = [0x4b2d1f, 0x5a3a28, 0x3b2a24, 0x6b4630, 0x47382f];
const MATS = [0x5b4636, 0x7a3f36, 0x3e5560, 0x6a6a5c, 0x8b6b3f];
const SHOES = [0x23211f, 0x5c3b27, 0xc9c4b8, 0x31425e, 0x7d2f35];
const NAMES = ['', 'YILMAZ', 'AYDIN', '', 'KORKMAZ', 'ÇETİN', 'SARI', '', 'ÖZDEMİR', 'KOÇ', 'AKSOY', 'ŞAHİN'];

const OILY = [0, 0.42, 0, 0];
const MATT = [0, 0.95, 0, 0];
const WOOD = [0, 0.45, 0, 0];
// The fourth number: up to 1 a lamp of the house, 2 the daylight behind a pane.
const LAMP = [0, 0.5, 0, 0.9];
const PANE = [0, 0.4, 0, 2];
const GLOW = `
float pane = step(1.5, vExtra.w);
totalEmissiveRadiance += diffuseColor.rgb * mix(vExtra.w * 1.6, mix(1.15, .05, uSky.x), pane);
// After dark the lamps light the walls.
totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .86, .66) * uSky.x * .13 * (1. - pane);`;

/** Speckled stone, a slab of 25 cm. */
function terrazzo() {
  const S = 256;
  const canvas = Object.assign(document.createElement('canvas'), { width: S, height: S });
  const g = canvas.getContext('2d');
  const r = seeded(31);
  g.fillStyle = '#dcd8d0';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = ['#a49d92', '#f1eee7', '#8b857d', '#bda995', '#b7b3a9'][Math.floor(r() * 5)];
    g.beginPath();
    g.ellipse(r() * S, r() * S, 0.8 + r() * 3, 0.8 + r() * 1.8, r() * 3, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Everything that is written in the house, one line to a strip of the picture. */
function letters(lines) {
  const [W, H] = [512, 64];
  const rows = THREE.MathUtils.ceilPowerOfTwo(lines.length);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H * rows });
  const g = canvas.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach(([words, ground, ink, shape], i) => {
    // `shape` is width by height of the plate: letters keep their form on any of them.
    const k = W / H / shape;
    g.fillStyle = ground;
    g.fillRect(0, i * H, W, H);
    g.fillStyle = ink;
    let size = 48;
    do g.font = `700 ${(size -= 2)}px Arial, sans-serif`;
    while (g.measureText(words).width * k > W - 40 && size > 12);
    g.setTransform(k, 0, 0, 1, W / 2, i * H + H / 2 + 2);
    g.fillText(words, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, rows };
}

export function stairwell(world, { x, z, y = 340, floors = 5 }) {
  const m = new Mesher({ extra: true });
  const stone = new Mesher({ extra: true });
  const text = new Mesher({ extra: true });
  const lines = [];
  const slabs = [];
  const segs = [];
  const top = floors * STOREY;
  const total = top + STOREY - 0.08;

  const use = (data, hex, k = 1, mesh = m) => {
    mesh.data = data;
    mesh.tint(hex, k);
  };
  const wall = (ax, az, bx, bz, y0, y1) => {
    const s = world.solid.addSeg(x + ax, z + az, x + bx, z + bz, y + y0, y + y1, 'stairs');
    if (s) segs.push(s);
  };
  const floor = (x0, x1, z0, z1, high) => slabs.push({
    indoors: true,
    x0: x + x0, x1: x + x1, z0: z + z0, z1: z + z1,
    at: (px, pz) => y + (typeof high === 'number' ? high : high(pz - z)),
  });
  /** A plate `w` wide that looks along +z of the frame it is put up in: [words, ground, ink]. */
  const write = (line, w, h, cx, cy, d = 0.012) => {
    const first = text.count;
    const row = lines.push([...line, w / h]) - 1;
    const [a, b, c, e] = [cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2];
    text.m = m.m;
    use([0, 0.55, 0, 0], 0xffffff, 1, text);
    text.quad([a, c, d], [b, c, d], [b, e, d], [a, e, d]);
    // Its strip can be worked out only when all lines are known.
    for (let k = first; k < text.count; k++) text.t[k * 2 + 1] += row * 2;
  };

  // Thick walls all round keep the sun out of the corners.
  use(MATT, WALL);
  m.box(0, total / 2, LONG / 2, 2 * HALF + 1, total + 1, LONG + 1);
  // The shell, painted white above and with oil paint up to the chest; every face looks inwards.
  const band = (y0, a, b, slope = 0) => {
    for (const s of [-1, 1]) {
      const [ya, yb] = s < 0 ? [y0 + 2 * slope, y0 + slope] : [y0, y0 + slope];
      const strip = (off, lo, hi) => {
        const X = s * (HALF - off);
        const p = [[X, ya + lo, a], [X, yb + lo, b], [X, yb + hi, b], [X, ya + hi, a]];
        m.quad(...(s > 0 ? p : [p[1], p[0], p[3], p[2]]));
      };
      use(OILY, OIL);
      strip(0.006, 0, PAINT);
      use(OILY, LINE);
      strip(0.008, PAINT - 0.02, PAINT + 0.02);
    }
  };
  /** The same paint on an end wall. */
  const across = (h) => {
    use(OILY, OIL);
    m.quad([-HALF, 0, 0.006], [HALF, 0, 0.006], [HALF, h, 0.006], [-HALF, h, 0.006]);
    use(OILY, LINE);
    m.quad([-HALF, h - 0.02, 0.008], [HALF, h - 0.02, 0.008], [HALF, h + 0.02, 0.008], [-HALF, h + 0.02, 0.008]);
  };
  use(MATT, WALL);
  for (let i = 0; i <= floors; i++) {
    const a = i * STOREY;
    const b = i === floors ? total : a + STOREY;
    m.quad([-HALF, a, LONG], [-HALF, a, 0], [-HALF, b, 0], [-HALF, b, LONG]);
    m.quad([HALF, a, 0], [HALF, a, LONG], [HALF, b, LONG], [HALF, b, 0]);
    m.quad([-HALF, a, 0], [HALF, a, 0], [HALF, b, 0], [-HALF, b, 0]);
    m.quad([HALF, a, LONG], [-HALF, a, LONG], [-HALF, b, LONG], [HALF, b, LONG]);
  }
  wall(-HALF, 0, HALF, 0, -1, total + 1);
  wall(HALF, 0, HALF, LONG, -1, total + 1);
  wall(HALF, LONG, -HALF, LONG, -1, total + 1);
  wall(-HALF, LONG, -HALF, 0, -1, total + 1);

  const ceiling = (h, a, b) => {
    use(MATT, CEILING);
    m.quad([-HALF, h, a], [HALF, h, a], [HALF, h, b], [-HALF, h, b]);
  };
  const paving = (h, a, b) => {
    use([0, 0.4, 0, 0], STONE, 1, stone);
    stone.quad([-HALF, h, b], [HALF, h, b], [HALF, h, a], [-HALF, h, a], 2 * HALF, b - a);
  };
  ceiling(total, 0, LONG);
  paving(0, DEEP, LONG); // what shows between the lowest flights

  /** A wooden rail from `a` to `b`, both [x, y, z]. */
  const rail = (a, b) => {
    const [p, q] = a[2] > b[2] ? [a, b] : [b, a];
    const [w, h] = [0.028, 0.026];
    use([0, 0.4, 0, 0], 0x6d4526);
    const side = (x0, y0, x1, y1) =>
      m.quad([p[0] + x0, p[1] + y0, p[2]], [p[0] + x1, p[1] + y1, p[2]], [q[0] + x1, q[1] + y1, q[2]], [q[0] + x0, q[1] + y0, q[2]]);
    side(-w, h, w, h);
    side(w, h, w, -h);
    side(w, -h, -w, -h);
    side(-w, -h, -w, h);
  };
  /** Half a storey: on the side `s`, from z0 along `dir`, starting at the height y0. */
  const flight = (s, z0, dir, y0) => {
    const [xa, xb] = s > 0 ? [GAP, HALF] : [-HALF, -GAP];
    const [mid, w] = [(xa + xb) / 2, xb - xa];
    const z1 = z0 + dir * FLIGHT;
    const r = s * (GAP - 0.03);
    for (let k = 0; k < STEPS; k++) {
      const h = y0 + (k + 1) * RISE;
      const c = z0 + dir * (k + 0.5) * RUN;
      use([0, 0.45, 0, 0], STONE, 1.06, stone);
      stone.box(mid, h - 0.02, c - dir * 0.012, w, 0.04, RUN + 0.024, '-y');
      use([0, 0.6, 0, 0], STONE, 0.74, stone);
      stone.box(mid, h - 0.11, c, w, 0.14, RUN, '-y+y');
      use(MATT, 0x3c3a37);
      m.box(mid, h + 0.0015, c - dir * (RUN / 2 - 0.03), w - 0.12, 0.003, 0.028, '-y');
      use(M.iron, 0x2f3a38);
      for (const o of [0.25, 0.75]) {
        const head = y0 + (k + o) * RISE + 0.98;
        m.box(r, (h - 0.1 + head) / 2, z0 + dir * (k + o) * RUN, 0.014, head - h + 0.1, 0.014, '-y+y');
      }
    }
    // The slab below, and its flank towards the eye of the stairs.
    const [ya, yb] = [y0 - SLAB, y0 + STOREY / 2 - SLAB];
    const e = (s > 0 ? xa : xb) - s * 0.004;
    use(MATT, CEILING, 0.86);
    const [near, far] = dir > 0 ? [xa, xb] : [xb, xa];
    m.quad([near, ya, z0], [far, ya, z0], [far, yb, z1], [near, yb, z1]);
    m.quad([e, ya, z0], [e, yb, z1], [e, yb + 0.23, z1], [e, ya + 0.23, z0]);
    rail([r, y0 + 0.98, z0], [r, y0 + STOREY / 2 + 0.98, z1]);
    // In pieces that rise with the steps, so that the view passes above them.
    for (let k = 0; k < 4; k++)
      wall(r, z0 + (dir * FLIGHT * k) / 4, r, z0 + (dir * FLIGHT * (k + 1)) / 4, y0 + 2 * k * RISE - 0.1, y0 + 2 * (k + 1) * RISE + 0.95);
    const step = (pz) => Math.min(STEPS, Math.max(1, Math.floor(((pz - z0) * dir) / RUN) + 1));
    floor(s > 0 ? 0 : -HALF - 0.3, s > 0 ? HALF + 0.3 : 0, Math.min(z0, z1), Math.max(z0, z1), (pz) => y0 + step(pz) * RISE);
  };

  /** The hall of the flat that expects the visitor, lamp on. */
  const hall = () => {
    use(M.steel, 0x7d6a55, 0.7);
    m.box(0, 1.05, 0.01, 1.02, 2.1, 0.02, '-z-y');
    use([0, 0.9, 0, 0.3], 0xe6cfa4);
    m.box(0, 1.02, 0.02, 0.9, 2, 0.01, '-z-y');
    use([0, 0.6, 0, 0.1], 0x8a5a34);
    m.box(0, 0.09, 0.026, 0.9, 0.18, 0.004, '-z-y');
    m.box(-0.12, 1.72, 0.03, 0.5, 0.06, 0.012, '-z');
    for (const [cx, hex] of [[-0.27, 0x3f4d5e], [-0.08, 0x7a4a3c]]) {
      use([0, 0.9, 0, 0.1], hex);
      m.box(cx, 1.34, 0.034, 0.16, 0.72, 0.02, '-z');
    }
    // The leaf stands open into the flat.
    use(WOOD, DOORS[1]);
    m.box(0.43, 1.02, 0.04, 0.06, 2, 0.05, '-z-y');
  };
  const door = (r, no) => {
    const hex = DOORS[Math.floor(r() * DOORS.length)];
    use(M.steel, 0x7d6a55, 0.7);
    m.box(0, 1.05, 0.02, 1.02, 2.1, 0.04, '-z-y');
    use(WOOD, hex);
    m.box(0, 1.02, 0.045, 0.9, 2, 0.03, '-z-y');
    use(WOOD, hex, 1.35);
    for (const [cy, h] of [[0.42, 0.56], [1.05, 0.4], [1.62, 0.5]]) m.box(0, cy, 0.064, 0.62, h, 0.012, '-z');
    use(M.steel, 0xc9a85c);
    m.box(0.38, 1.02, 0.066, 0.05, 0.22, 0.014, '-z');
    m.box(0.34, 1.05, 0.1, 0.13, 0.022, 0.022);
    m.box(0, 1.52, 0.074, 0.03, 0.03, 0.012, '-z');
    use(M.plain, 0xe9e6dc);
    m.box(0.66, 1.34, 0.012, 0.07, 0.07, 0.024, '-z');
    write([`${no}`, '#e8dfc4', '#2a231a'], 0.2, 0.1, 0, 1.76, 0.073);
    if (NAMES[no - 1]) write([NAMES[no - 1], '#c9b27a', '#241c10'], 0.24, 0.04, 0, 1.42, 0.073);
  };
  const shoe = (px, pz, turn, hex) => m.at(px, 0, pz, turn, () => {
    use([0, 0.6, 0, 0], hex);
    m.box(0, 0.03, 0.02, 0.09, 0.05, 0.25, '-y');
    m.box(0, 0.075, -0.05, 0.08, 0.06, 0.12, '-y');
  });
  const plant = (r) => m.at(-HALF + 0.25, 0, 0.24, 0, () => {
    use(M.plain, 0xa8603c);
    m.tube(0, 0, 0, 0.1, 0.14, 0.24, 12);
    for (let i = 0; i < 16; i++) {
      const [out, up] = [0.1 + r() * 0.13, 0.5 + r() * 0.5];
      const [c, s] = [Math.cos(i * 2.4), Math.sin(i * 2.4)];
      const leaf = [[c * 0.03 - s * 0.05, 0.22, s * 0.03 + c * 0.05], [c * 0.03 + s * 0.05, 0.22, s * 0.03 - c * 0.05],
        [c * out + s * 0.03, up, s * out - c * 0.03], [c * out - s * 0.03, up, s * out + c * 0.03]];
      use([0, 0.55, 0, 0], 0x4d7238, 0.7 + r() * 0.6);
      m.quad(...leaf);
      m.quad(leaf[1], leaf[0], leaf[3], leaf[2]);
    }
  });
  /** A shoe cupboard under the floor plate, as in half the houses of the quarter. */
  const cupboard = (h) => {
    use([0, 0.6, 0, 0], 0x8a6a4a);
    m.box(0.75, 0.42, 0.16, 0.8, 0.84, 0.28, '-z-y');
    use([0, 0.6, 0, 0], 0x8a6a4a, 1.25);
    for (const cy of [0.22, 0.6]) m.box(0.75, cy, 0.305, 0.74, 0.34, 0.014, '-z');
    wall(0.35, 0.3, 1.15, 0.3, h - 0.1, h + 0.84);
  };

  const landing = (i) => {
    const h = i * STOREY;
    const r = seeded(700 + i);
    paving(h, 0, DEEP);
    floor(-HALF - 0.3, HALF + 0.3, -0.3, DEEP, h);
    band(h, 0, DEEP);
    if (i) {
      ceiling(h - SLAB, 0, DEEP);
      m.quad([-HALF, h - SLAB, DEEP], [HALF, h - SLAB, DEEP], [HALF, h, DEEP], [-HALF, h, DEEP]);
    }
    const over = i === floors ? total : h + STOREY - SLAB;
    use(M.steel, 0x9a9890);
    m.tube(0, over - 0.03, 1.1, 0.16, 0.17, 0.03, 20, false);
    use(LAMP, 0xfff0d2);
    m.sphere(0, over - 0.03, 1.1, 0.145, 16, 8, 0.45);
    m.at(0, h, 0, 0, () => {
      across(PAINT);
      write([i ? `${i}. KAT` : 'ZEMİN KAT', '#24405f', '#f4f2ea'], 0.62, 0.155, 0, 1.78);
      if (i) plant(r);
      if (i && i % 2 === 0) cupboard(h);
    });
    for (const s of [-1, 1])
      m.at(s * HALF, h, 1.12, (-s * Math.PI) / 2, () => {
        if (i === floors && s > 0) hall();
        else door(r, i * 2 + (s < 0 ? 1 : 2));
        // One flat on the second floor misses its mat.
        if (i !== 2 || s < 0) {
          use(MATT, MATS[Math.floor(r() * MATS.length)]);
          m.box(0, 0.008, 0.33, 0.66, 0.016, 0.4, '-y');
        }
        if (r() > 0.75) return;
        const hex = SHOES[Math.floor(r() * SHOES.length)];
        for (const k of [0, 0.12]) shoe(k - 0.72, 0.17, (r() - 0.5) * 0.5, hex);
      });
  };
  const rest = (h) => {
    paving(h, BACK, LONG);
    floor(-HALF - 0.3, HALF + 0.3, BACK, LONG + 0.3, h);
    band(h, BACK, LONG);
    ceiling(h - SLAB, BACK, LONG);
    m.quad([HALF, h - SLAB, BACK], [-HALF, h - SLAB, BACK], [-HALF, h, BACK], [HALF, h, BACK]);
    m.at(0, h, LONG, Math.PI, () => {
      across(0.95);
      // Frosted panes let in the day, over a ribbed radiator.
      use([0, 0.5, 0, 0], 0xe7e5dd);
      m.box(0, 1.62, 0.025, 1.36, 1.06, 0.05, '-z');
      m.box(0, 1.06, 0.07, 1.46, 0.04, 0.14, '-z');
      m.box(0, 1.62, 0.066, 0.05, 0.92, 0.02, '-z');
      for (let k = 0; k < 12; k++) m.box(-0.44 + k * 0.08, 0.5, 0.075, 0.055, 0.58, 0.09, '-z');
      use(PANE, 0xdfe9ea);
      for (const s of [-1, 1]) m.box(s * 0.32, 1.62, 0.052, 0.56, 0.92, 0.012, '-z');
    });
  };
  for (let i = 0; i <= floors; i++) {
    landing(i);
    if (i === floors) break;
    const h = i * STOREY;
    band(h, DEEP, BACK, STOREY / 2);
    flight(1, DEEP, 1, h);
    rest(h + STOREY / 2);
    flight(-1, BACK, -1, h + STOREY / 2);
  }

  // Under the first flights is the cellar door, at the top the balustrade of the last landing.
  use(MATT, WALL, 0.94);
  m.quad([-GAP, 0, DEEP], [-HALF, 0, DEEP], [-HALF, STOREY - SLAB, DEEP], [-GAP, STOREY - SLAB, DEEP]);
  m.quad([-GAP, 0, BACK], [-GAP, 0, DEEP], [-GAP, STOREY - SLAB, DEEP], [-GAP, STOREY / 2 - SLAB, BACK]);
  wall(-HALF, DEEP, 0, DEEP, -0.1, STOREY - 0.2);
  m.at(-HALF / 2 - 0.05, 0, DEEP, Math.PI, () => {
    use(M.iron, 0x6d7370);
    m.box(0, 0.98, 0.02, 0.86, 1.96, 0.04, '-z-y');
    write(['SIĞINAK · DEPO', '#b9302a', '#ffffff'], 0.5, 0.1, 0, 1.62, 0.045);
  });
  use(M.iron, 0x2f3a38);
  for (let k = 0; k < 10; k++) m.box(GAP + 0.06 + k * 0.14, top + 0.48, DEEP - 0.03, 0.014, 0.96, 0.014, '-y+y');
  use([0, 0.4, 0, 0], 0x6d4526);
  m.box((GAP + HALF) / 2, top + 0.98, DEEP - 0.03, HALF - GAP + 0.06, 0.05, 0.056);
  wall(0, DEEP - 0.03, HALF, DEEP - 0.03, top - 0.1, top + 1);

  // The entrance: letter boxes, meters and the word of the management.
  for (let k = 0; k < 12; k++) {
    const [cx, cy] = [-1.33 + (k % 6) * 0.17, 1.42 - Math.floor(k / 6) * 0.26];
    use(M.steel, 0x9da3a5);
    m.box(cx, cy, 0.06, 0.16, 0.24, 0.12, '-z');
    use(M.plain, 0x26282a);
    m.box(cx, cy + 0.07, 0.122, 0.11, 0.016, 0.004, '-z');
    write([`${k + 1}`, '#f0ead8', '#222222'], 0.1, 0.034, cx, cy - 0.05, 0.123);
  }
  use([0, 0.5, 0.2, 0], 0xc8c6bc);
  m.box(1.02, 1.4, 0.07, 0.66, 0.9, 0.14, '-z');
  use([0, 0.5, 0.2, 0], 0x9b998f);
  m.box(1.02, 1.4, 0.142, 0.012, 0.84, 0.004, '-z');
  write(['ELEKTRİK SAYAÇLARI', '#f2c230', '#1c1a14'], 0.42, 0.06, 1.02, 1.79, 0.145);
  write(['ASANSÖR YOKTUR', '#f6f3e6', '#7a1f1a'], 0.52, 0.07, 0, 1.63);
  write(['Aidat her ayın 5’ine kadar · Yönetim', '#f6f3e6', '#22303c'], 0.6, 0.075, -0.95, 1.02);

  // The mat of the second floor, on the way to the third.
  m.at(-0.55, 2.5 * STOREY, BACK + 0.7, 0.5, () => {
    use(MATT, 0xa8392f);
    m.box(0, 0.009, 0, 0.66, 0.018, 0.42, '-y');
    use(MATT, 0xe0c06a);
    m.box(0, 0.0195, 0, 0.5, 0.003, 0.28, '-y');
  });

  const { map, rows } = letters(lines);
  for (let k = 0; k < text.count; k++) {
    const v = text.t[k * 2 + 1];
    const row = Math.floor(v / 2);
    text.t[k * 2 + 1] = 1 - (row + 1 - (v - row * 2)) / rows;
  }
  const speckle = terrazzo();
  speckle.repeat.set(4, 4);
  const group = new THREE.Group();
  group.name = 'stairwell';
  for (const [mesh, key, tex] of [[m, 'plain', null], [stone, 'stone', speckle], [text, 'text', map]]) {
    const o = new THREE.Mesh(mesh.build(), propMaterial({ key: `stairs-${key}`, map: tex, fs: { emissivemap_fragment: GLOW } }));
    o.material.shadowSide = THREE.FrontSide;
    o.castShadow = o.receiveShadow = true;
    group.add(o);
  }
  group.position.set(x, y, z);
  G.scene.add(group);
  world.floors = [...(world.floors ?? []), ...slabs];
  G.covered = true;

  return {
    floors,
    group,
    /** Where one stands on a landing, back to the end wall. */
    landing: (i) => ({ x, z: z + 1.5, y: y + i * STOREY, heading: 0 }),
    /** Before the flat on the left (-1) or the right (1), looking away from its door. */
    flat: (i, s) => ({ x: x + s * (HALF - 0.45), z: z + 1.12, y: y + i * STOREY, heading: (-s * Math.PI) / 2 }),
    has: (p) => p.y > y - 1.5 && Math.abs(p.x - x) < HALF + 0.5 && p.z > z - 0.5 && p.z < z + LONG + 0.5,
    remove() {
      G.scene.remove(group);
      for (const o of group.children) {
        o.geometry.dispose();
        o.material.dispose();
      }
      speckle.dispose();
      map.dispose();
      world.floors = world.floors.filter((f) => !slabs.includes(f));
      world.solid.drop(segs);
      G.covered = false;
    },
  };
}
