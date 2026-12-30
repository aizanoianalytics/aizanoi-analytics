/** Ataevler Medical Centre: a two-storey clinic with its emergency bay on Ali Rıza Bey Caddesi, where OSM has a hospital plot but no building. */
import * as THREE from '../../vendor/three.module.min.js';
import { seeded } from '../../core/g.js';
import { propMaterial } from '../../gfx/props.js';
import { SURF } from '../data.js';
import { Kit, use, rod, bar, addFloor } from './kit.js';

/** Middle of the plot's street edge; +x east along the street, +z out to it. */
const AT = { x: 16.75, z: -54.4, ry: Math.atan2(-0.375, 0.927) };
const HALF = 18;
const FRONT = -14;
const BACK = -31;
const STOREY = 3.7;
const BAY = 4.5;
/** Ways over the verge to the pavement: from, to, how far out. */
const WAYS = [[-2.5, 2.5, 3.6], [5, 17, 3.8]];
const PAVED = { x0: -22, x1: 23, z0: FRONT, z1: -2.6 };

const SIGNS = {
  name: ['ATAEVLER TIP MERKEZİ', '#f4f7f7', '#0d6470', 58],
  acil: ['ACİL  24', '#c4161c', '#ffffff', 84],
  h: ['H', '#14589c', '#ffffff', 104],
  poli: ['POLİKLİNİK · LABORATUVAR', '#0d6470', '#ffffff', 44],
};

/** What is seen through the glass: a room drawn flat, floor to ceiling. */
function shell(x, ox, oy, w, h, wall, floor) {
  const horizon = oy + h * 0.7;
  const g = (y0, y1, a, b) => {
    const f = x.createLinearGradient(0, y0, 0, y1);
    f.addColorStop(0, a);
    f.addColorStop(1, b);
    x.fillStyle = f;
    x.fillRect(ox, y0, w, y1 - y0);
  };
  g(oy, oy + h * 0.2, '#d9dcd6', '#b4b8b2');
  g(oy + h * 0.2, horizon, wall, '#a9a595');
  g(horizon, oy + h, floor, '#6d6a62');
  x.fillStyle = '#fffef2';
  for (let i = 0; i < w / 128; i++) {                               // ceiling panels, nearer ones lower and longer
    x.fillRect(ox + 34 + i * 128, oy + h * 0.13, 60, 5);
    x.fillRect(ox + 14 + i * 128, oy + h * 0.045, 90, 8);
  }
}
const rects = (x, colour, list) => {
  x.fillStyle = colour;
  for (const r of list) x.fillRect(...r);
};

function foyer(x, ox, oy, w, h) {
  shell(x, ox, oy, w, h, '#cfcabb', '#9b978c');
  const at = (a, b, c, d) => [ox + a, oy + b, c, d];
  rects(x, '#1f7f8a', [at(0, 120, w, 9), at(360, 128, 290, 62)]);   // band and reception desk
  rects(x, '#e7e4da', [at(352, 122, 306, 9)]);
  rects(x, '#5d6a6c', [at(60, 80, 62, 101), at(134, 80, 62, 101), at(880, 80, 70, 101)]);
  rects(x, '#b9c3c4', [at(66, 86, 50, 90), at(140, 86, 50, 90), at(887, 87, 56, 88)]);
  rects(x, '#14202a', [at(440, 60, 126, 44), at(400, 104, 24, 18), at(590, 104, 24, 18)]);
  x.fillStyle = '#ff7a3c';
  x.font = 'bold 30px Arial, sans-serif';
  x.textAlign = 'center';
  x.fillText('A 047', ox + 503, oy + 84);
  for (const [px, tone] of [[470, '#e8ecec'], [545, '#2f6f7a']]) {  // two people at the desk
    rects(x, tone, [at(px - 13, 98, 26, 26)]);
    rects(x, '#3a2a20', [at(px - 7, 76, 14, 9)]);
    rects(x, '#c79a7c', [at(px - 6, 82, 12, 15)]);
  }
  for (const a of [215, 252, 289, 690, 727, 764, 801]) {            // waiting chairs
    rects(x, '#2c5e86', [at(a, 148, 30, 24), at(a, 176, 30, 8)]);
    rects(x, '#4d5254', [at(a + 2, 184, 3, 16), at(a + 25, 184, 3, 16)]);
  }
  for (const a of [330, 675, 985]) {                                // plants
    rects(x, '#e2ded2', [at(a - 9, 174, 18, 24)]);
    x.fillStyle = '#3d6a39';
    for (let i = 0; i < 9; i++) {
      x.beginPath();
      x.ellipse(ox + a + Math.sin(i * 2.4) * 11, oy + 152 + Math.cos(i * 1.7) * 17, 5, 13, i, 0, 7);
      x.fill();
    }
  }
}

function cubicles(x, ox, oy, w, h) {
  shell(x, ox, oy, w, h, '#d2d6d2', '#8f9695');
  const at = (a, b, c, d) => [ox + a, oy + b, c, d];
  for (const a of [20, 190, 360]) {
    for (let i = 0; i < 7; i++) rects(x, i % 2 ? '#7fb3b3' : '#93c2c0', [at(a + i * 8, 70, 8, 116)]);
    rects(x, '#eef0ec', [at(a + 62, 142, 72, 12), at(a + 62, 132, 20, 11)]);
    rects(x, '#6d7476', [at(a + 62, 154, 72, 5), at(a + 68, 159, 4, 28), at(a + 126, 159, 4, 28), at(a + 142, 90, 3, 97)]);
    rects(x, '#1b2a33', [at(a + 96, 92, 30, 22)]);
    rects(x, '#59d08a', [at(a + 99, 102, 24, 2)]);
  }
}

function office(x, ox, oy, w, h) {
  shell(x, ox, oy, w, h, '#d6d0c0', '#97928a');
  const at = (a, b, c, d) => [ox + a, oy + b, c, d];
  rects(x, '#e9e8e2', [at(30, 62, 92, 126), at(390, 62, 92, 126)]);
  rects(x, '#a8b0b0', [at(75, 66, 2, 118), at(435, 66, 2, 118), at(34, 124, 84, 2), at(394, 124, 84, 2)]);
  rects(x, '#7b5b3f', [at(180, 144, 150, 9), at(186, 153, 8, 42), at(316, 153, 8, 42)]);
  rects(x, '#1c252b', [at(230, 112, 46, 30)]);
  rects(x, '#f3efe2', [at(170, 66, 50, 40), at(292, 60, 62, 46)]);
  rects(x, '#1f7f8a', [at(298, 66, 50, 8)]);
}

function signMaterial() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 768;
  const x = c.getContext('2d');
  Object.values(SIGNS).forEach(([text, bg, fg, size], i) => {
    const ox = (i % 2) * 512, oy = (i >> 1) * 128;
    x.fillStyle = bg;
    x.fillRect(ox, oy, 512, 128);
    x.fillStyle = fg;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `bold ${size}px Arial, sans-serif`;
    x.fillText(text, ox + 256, oy + 68, 480);
  });
  foyer(x, 0, 256, 1024, 256);
  cubicles(x, 0, 512, 512, 256);
  office(x, 512, 512, 512, 256);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return propMaterial({ key: 'clinic-signs', map, fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor.rgb = vColor;' } });
}

/** `part`: the middle share of the picture's width, for a sign that is nearly square. */
function sign(m, key, x, y, z, w, h, glow, part = 1) {
  const i = Object.keys(SIGNS).indexOf(key);
  const u = (i % 2) / 2 + 0.002 + (1 - part) / 4, v = i < 2 ? 0.836 : 0.669;
  m.data = [0, 0.4, 0, glow];
  m.color = [1, 1, 1];
  m.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], 0.496 * part, 0.164, u, v);
}

function lit(m, glow = 0.42) {
  m.data = [0, 0.14, 0.12, glow];
  m.color = [0.2, 0.19, 0.15];
}

/** Part of a drawn room: 0 foyer, 1 cubicles, 2 office. By day it is only a dim view behind the glass. */
function view(m, room, x, y, z, w, h, from = 0, share = 1) {
  const [u, v, uw] = [[0, 1 / 3, 1], [0, 0, 0.5], [0.5, 0, 0.5]][room];
  m.data = [0, 0.2, 0, 0.3];
  m.color = [0.5, 0.52, 0.52];
  m.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z],
    uw * share - 0.004, 1 / 3 - 0.006, u + uw * from + 0.002, v + 0.003);
}

function pane(m, rng, chance) {
  if (rng() < chance) lit(m, 0.08 + rng() * 0.2);
  else use(m, 'glass', 0x2a3f4a, 0.9);
}

/** A window in a wall facing +z of the current frame. */
function windowAt(m, rng, x, y, w, h, chance) {
  use(m, 'plain', 0xd9dcda);
  m.box(x, y - h / 2 - 0.05, 0.08, w + 0.24, 0.1, 0.24, '-z');
  use(m, 'iron', 0x4a5257);
  m.box(x, y, 0.02, w + 0.12, h + 0.12, 0.08, '-z');
  pane(m, rng, chance);
  m.box(x, y, 0.045, w, h, 0.06, '-z');
  use(m, 'iron', 0x4a5257);
  m.box(x + w * 0.17, y, 0.08, 0.06, h, 0.05, '-z');
  m.box(x - w * 0.165, y + h * 0.22, 0.08, w * 0.63, 0.05, 0.05, '-z');
}

/** One outer wall, `len` wide, facing +z of the current frame; `skip(bay, level)` leaves windows out. */
function wall(m, rng, len, bays, skip = () => false) {
  const w = len / bays;
  for (let lv = 0; lv < 2; lv++)
    for (let i = 0; i < bays; i++)
      if (!skip(i, lv)) windowAt(m, rng, -len / 2 + (i + 0.5) * w, lv * STOREY + 2.05, 2.3, 1.55, lv ? 0.4 : 0.7);
  use(m, 'plain', 0x1f7f8a);
  m.box(0, STOREY + 0.05, 0.05, len, 0.42, 0.12, '-z');
  use(m, 'plain', 0x8f9695);
  m.box(0, 0.1, 0.04, len, 0.8, 0.1, '-z');
}

export function buildClinic(world, mats, parent) {
  const rng = seeded(112);
  const sin = Math.sin(AT.ry), cos = Math.cos(AT.ry);
  const out = (x, z) => [AT.x + x * cos + z * sin, AT.z - x * sin + z * cos];
  const local = (x, z) => [(x - AT.x) * cos - (z - AT.z) * sin, (x - AT.x) * sin + (z - AT.z) * cos];
  const lay = (x, z) => world.terrain(...out(x, z)) + 0.17;
  const y0 = lay(0, FRONT + 1);
  const low = Math.min(...[[-HALF, FRONT], [HALF, FRONT], [-HALF, BACK], [HALF, BACK]].map(([x, z]) => lay(x, z)), y0) - 0.8;
  const top = 2 * STOREY + 0.75, mid = (FRONT + BACK) / 2, deep = FRONT - BACK;
  const block = (...pts) => pts.forEach((p, i) => i && world.solid.addSeg(...out(...pts[i - 1]), ...out(...p), low, y0 + top));
  const fence = (y1, ...pts) => pts.forEach((p, i) => i && world.solid.addSeg(...out(...pts[i - 1]), ...out(...p), low, y0 + y1));
  const kit = new Kit('clinic');
  const m = kit.plain();
  const s = kit.map();

  // The forecourt follows the ground.
  const step = 1.5;
  m.at(AT.x, 0, AT.z, AT.ry, () => {
    use(m, 'plain', 0xa9a7a0);
    for (let x = PAVED.x0; x < PAVED.x1; x += step)
      for (let z = PAVED.z0; z < PAVED.z1 - 0.01; z += step) {
        const a = Math.min(x + step, PAVED.x1), b = Math.min(z + step, PAVED.z1);
        m.tint(x >= 5 && x < 17 ? 0x6f7173 : 0xa9a7a0, 0.94 + rng() * 0.1);
        m.quad([x, lay(x, b), b], [a, lay(a, b), b], [a, lay(a, z), z], [x, lay(x, z), z]);
      }
    for (const [x0, x1, end] of WAYS)
      for (let x = x0; x < x1; x += step)
        for (let z = PAVED.z1; z < end - 0.01; z += step) {
          const a = Math.min(x + step, x1), b = Math.min(z + step, end);
          m.tint(x0 > 0 ? 0x6f7173 : 0xa9a7a0, 0.94 + rng() * 0.1);
          m.quad([x, lay(x, b), b], [a, lay(a, b), b], [a, lay(a, z), z], [x, lay(x, z), z]);
        }
    m.tint(0xb9b7af);
    for (let z = PAVED.z0; z < PAVED.z1 - 0.01; z += step) {
      const b = Math.min(z + step, PAVED.z1), { x0, x1 } = PAVED;
      m.quad([x1, lay(x1, b) - 0.5, b], [x1, lay(x1, z) - 0.5, z], [x1, lay(x1, z), z], [x1, lay(x1, b), b]);
      m.quad([x0, lay(x0, z) - 0.5, z], [x0, lay(x0, b) - 0.5, b], [x0, lay(x0, b), b], [x0, lay(x0, z), z]);
    }
    m.tint(0xb3271f);
    for (const x of [5.2, 16.6])
      for (let z = FRONT; z < PAVED.z1 - 0.01; z += step) {
        const b = Math.min(z + step, PAVED.z1);
        m.quad([x, lay(x, b) + 0.02, b], [x + 0.18, lay(x, b) + 0.02, b], [x + 0.18, lay(x, z) + 0.02, z], [x, lay(x, z) + 0.02, z]);
      }
  });
  const ends = [[PAVED.x0, PAVED.z0], [PAVED.x1, PAVED.z0], [PAVED.x0, 4], [PAVED.x1, 4]].map((p) => out(...p));
  const xs = ends.map((p) => p[0]), zs = ends.map((p) => p[1]);
  addFloor(world, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (x, z) => {
    const [a, b] = local(x, z);
    const way = b >= PAVED.z1 && WAYS.some(([x0, x1, end]) => a > x0 && a < x1 && b < end);
    return way || (a > PAVED.x0 && a < PAVED.x1 && b > PAVED.z0 - 0.5 && b < PAVED.z1) ? world.terrain(x, z) + 0.17 : null;
  });
  // Nothing grows there or inside the walls.
  for (let x = PAVED.x0; x <= PAVED.x1; x += 0.5)
    for (let z = BACK - 1; z <= 3; z += 0.5) {
      if (z > PAVED.z1 && !WAYS.some(([x0, x1]) => x >= x0 && x <= x1)) continue;
      if (z < FRONT && Math.abs(x) > HALF + 1) continue;
      const p = out(x, z);
      world.surf[Math.floor(p[1] - world.z0) * world.sw + Math.floor(p[0] - world.x0)] = SURF.paved;
    }

  m.at(AT.x, y0, AT.z, AT.ry, () => {
    use(m, 'plain', 0xe9e8e2);
    m.box(0, (low - y0 + top) / 2, mid, HALF * 2, top - (low - y0), deep, '-y+y');
    use(m, 'plain', 0x9d9c97);
    m.box(0, top - 0.6, mid, HALF * 2, 0.1, deep, '-y');
    use(m, 'plain', 0xc9ccca);
    for (const z of [FRONT, BACK]) m.box(0, top - 0.24, z, HALF * 2 + 0.3, 0.64, 0.4);
    for (const x of [-HALF, HALF]) m.box(x, top - 0.24, mid, 0.4, 0.64, deep);
    // The middle of the front is glass, the emergency door stands east of it.
    m.at(0, 0, FRONT, 0, () => wall(m, rng, HALF * 2, (HALF * 2) / BAY, (i, lv) => i === 3 || i === 4 || (!lv && (i === 5 || i === 6))));
    m.at(0, 0, BACK, Math.PI, () => wall(m, rng, HALF * 2, (HALF * 2) / BAY));
    m.at(HALF, 0, mid, Math.PI / 2, () => wall(m, rng, deep, 4));
    m.at(-HALF, 0, mid, -Math.PI / 2, () => wall(m, rng, deep, 4));

    // Glass hall with the main door.
    use(m, 'plain', 0x1f7f8a);
    m.box(0, top / 2 + 0.25, FRONT + 0.45, 9, top + 0.9, 0.9, '-z-y');
    for (let i = 0; i < 6; i++)
      for (let lv = 1; lv < 3; lv++) {
        pane(m, rng, 0.85);
        m.box(-3.5 + i * 1.4, 1.35 + lv * 2.3, FRONT + 0.93, 1.32, 2.2, 0.06, '-z');
      }
    use(m, 'steel', 0xb8bfc2);
    for (const x of [-4.2, -2.8, 2.8, 4.2]) m.box(x, 1.3, FRONT + 0.95, 0.07, 2.5, 0.06);
    m.box(0, 2.52, FRONT + 0.95, 8.4, 0.08, 0.06);
    for (const x of [-1.4, 0, 1.4]) m.box(x, 1.25, FRONT + 0.97, 0.09, 2.5, 0.07);
    use(m, 'plain', 0xf1f2f0);
    m.box(0, 2.75, FRONT + 1.9, 5.4, 0.22, 2.1);

    // Emergency: a deep canopy an ambulance can stand under.
    m.box(11, 3.65, FRONT + 3.1, 9.6, 0.5, 6.2);
    use(m, 'plain', 0xc4161c);
    m.box(11, 3.65, FRONT + 6.22, 9.7, 0.62, 0.08);
    use(m, 'lamp', 0xf2f4ea);
    for (const x of [8.4, 13.6]) m.box(x, 3.38, FRONT + 3, 0.3, 0.06, 4);
    use(m, 'steel', 0xb8bfc2);
    for (const x of [9.25, 11, 12.75]) m.box(x, 1.35, FRONT + 0.16, 0.1, 2.7, 0.08);
    for (const x of [6.7, 15.3]) {
      const base = lay(x, FRONT + 5.7) - y0;
      use(m, 'steel', 0xb8bfc2);
      m.tube(x, base - 0.2, FRONT + 5.7, 0.17, 0.17, 3.7 - base, 10, false);
      world.solid.addPost(...out(x, FRONT + 5.7), 0.22, y0 + base - 0.5, y0 + 3.5);
    }

    // Roof: stair head, condensers, a mast.
    use(m, 'plain', 0xd8d8d2);
    m.box(-9, top + 0.75, mid - 2, 5, 2.7, 4.2, '-y');
    for (let i = 0; i < 5; i++) {
      const x = 2 + i * 2.3, z = mid - 3 + (i % 2) * 2;
      use(m, 'plain', 0xc2c5c4);
      m.box(x, top - 0.05, z, 1.5, 1, 0.9, '-y');
      use(m, 'iron', 0x2f3437);
      m.box(x, top - 0.05, z + 0.46, 0.8, 0.75, 0.04);
    }
    use(m, 'steel', 0xb8bfc2);
    rod(m, [-9, top + 2, mid - 2], [-9, top + 5, mid - 2], 0.05, 0.03);

    // Planters with box hedges, rails beside the way in.
    for (const x of [-7.4, -13.2]) {
      const base = lay(x, FRONT + 1.8) - y0;
      use(m, 'plain', 0xb9b5ab);
      m.box(x, base + 0.2, FRONT + 1.8, 4.2, 0.7, 1);
      use(m, 'plain', 0x3f5d2e);
      for (let i = 0; i < 7; i++) m.sphere(x - 1.8 + i * 0.6, base + 0.6, FRONT + 1.8 + (rng() - 0.5) * 0.2, 0.36 + rng() * 0.1, 7, 4, 0.75);
      fence(base + 0.55, [x - 2.1, FRONT + 1.3], [x + 2.1, FRONT + 1.3], [x + 2.1, FRONT + 2.3], [x - 2.1, FRONT + 2.3], [x - 2.1, FRONT + 1.3]);
    }
    use(m, 'steel', 0xaab1b4);
    for (const x of [-2.9, 2.9]) {
      const b0 = lay(x, FRONT + 1) - y0, b1 = lay(x, FRONT + 4) - y0;
      bar(m, [x, b0 + 0.95, FRONT + 1], [x, b1 + 0.95, FRONT + 4], 0.05);
      for (const [z, b] of [[FRONT + 1.2, b0], [FRONT + 3.9, b1]]) rod(m, [x, b - 0.1, z], [x, b + 0.95, z], 0.03);
      fence(0.95, [x, FRONT + 1], [x, FRONT + 4]);
    }
    use(m, 'plain', 0x0d6470);
    m.box(20.4, lay(20.4, -4.2) - y0 + 2.1, -4.2, 2.3, 4.4, 0.34);
    fence(4.2, [19.25, -4.2], [21.55, -4.2]);
  });
  s.at(AT.x, y0, AT.z, AT.ry, () => {
    view(s, 0, 0, 1.3, FRONT + 0.93, 8.4, 2.4);
    view(s, 1, 11, 1.35, FRONT + 0.14, 3.4, 2.6);
    sign(s, 'name', 0, top - 0.05, FRONT + 0.96, 8.4, 1.15, 0.2);
    sign(s, 'acil', 11, 3.65, FRONT + 6.28, 3.4, 0.6, 0.5);
    sign(s, 'poli', -11, STOREY + 0.05, FRONT + 0.13, 7.6, 0.55, 0.3);
    for (const turn of [0, Math.PI]) s.at(20.4, lay(20.4, -4.2) - y0, -4.2, turn, () => {
      sign(s, 'h', 0, 3.25, 0.19, 1.3, 1.3, 0.45, 0.27);
      sign(s, 'name', 0, 2.05, 0.19, 2.1, 0.5, 0.3);
      sign(s, 'acil', 0, 1.35, 0.19, 2.1, 0.5, 0.5);
    });
  });
  block([-HALF, FRONT], [HALF, FRONT], [HALF, BACK], [-HALF, BACK], [-HALF, FRONT]);
  block([-4.5, FRONT], [-4.5, FRONT + 0.95], [4.5, FRONT + 0.95], [4.5, FRONT]);

  kit.flush(parent, { ...mats, lmMap: signMaterial() }, { range: 480 });
  world.clinic = { x: AT.x, z: AT.z, y: y0, heading: AT.ry };
  return world.clinic;
}
