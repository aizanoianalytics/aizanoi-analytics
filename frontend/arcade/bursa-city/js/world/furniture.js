/**
 * Shapes of everything that stands in the street or hangs on a house. All face +z and stand on y = 0.
 * Paint masks take the colour of the single instance.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { card } from '../gfx/textures.js';
import { Mesher } from '../gfx/mesher.js';
import { propMaterial, M } from '../gfx/props.js';
import { crate, price } from './stall.js';

/** Width balcony shapes are drawn at; the field stretches them to the bay. */
export const BALCONY = 3.2;
const DEEP = 1.2;

/** Signals run on the shader clock, so lamps need no per-frame work. Seconds: green, amber, red. */
export const CYCLE = 44;
const lights = /* glsl */ `
if (vExtra.w > 1.5) {
  float t = mod(uSky.w + vPhase * ${CYCLE}., ${CYCLE}.), which = vExtra.w;
  float on = which < 2.5 ? step(20., t) : which < 3.5 ? step(17., t) * step(t, 20.) + step(42.5, t) : step(t, 17.);
  totalEmissiveRadiance += diffuseColor.rgb * on * 9.; diffuseColor.rgb *= .25;
} else`;

/** Sprigs standing above the cut of a hedge, from a to b; `lean` is how far their tips hang over (x, z). */
export function sprigs(m, a, b, [lx, lz], high = 0.125, u0 = 0) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const N = Math.hypot(lx, 0.12, lz);
  const n = [lx / N, 0.12 / N, lz / N];
  const o = m.vert(...a, ...n, u0, 0.02);
  m.vert(...b, ...n, u0 + L, 0.02);
  m.vert(b[0] + lx, b[1] + high, b[2] + lz, ...n, u0 + L, 0.98);
  m.vert(a[0] + lx, a[1] + high, a[2] + lz, ...n, u0, 0.98);
  m.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
}

/** The field entries of a free-standing clipped hedge, its length along x. */
export function hedgeKind(long, high, deep, far) {
  const { hedge, hedgetips } = G.mats;
  const [m, tips] = [new Mesher({ extra: true }), new Mesher({ extra: true })];
  m.data = tips.data = M.plain;
  m.box(0, high / 2, 0, long, high, deep, '-y');
  for (const [k, lean] of [[-0.48, -0.035], [-0.16, 0.03], [0.16, -0.03], [0.48, 0.035]]) sprigs(tips, [-long / 2, high - 0.01, k * deep], [long / 2, high - 0.01, k * deep], [0, lean], 0.12, k * 5);
  return [{ geometry: m.build(), material: hedge, far, cast: true }, { geometry: tips.build(), material: hedgetips, far: 45 }];
}

export async function buildFurniture() {
  const plain = propMaterial({ fs: {} });
  const railing = propMaterial({ key: 'cut', map: bars(), cut: 0.3, side: THREE.DoubleSide });
  const rails = propMaterial({ key: 'cut', map: bars(true), cut: 0.3, side: THREE.DoubleSide });
  const fence = propMaterial({ key: 'cut', map: await card('chainlink', { repeat: true }), cut: 0.3, side: THREE.DoubleSide });
  const flowers = propMaterial({ key: 'cut', map: await card('flowers'), cut: 0.35, side: THREE.DoubleSide });
  const ivy = propMaterial({ key: 'cut', map: await card('ivy'), cut: 0.35, side: THREE.DoubleSide });
  const wood = propMaterial({ key: 'mapped', map: await card('wood_planks', { repeat: true }) });
  const hedge = propMaterial({ key: 'mapped', map: await card('hedge', { repeat: true }) });
  const goods = propMaterial({ key: 'mapped', map: await card('goods') });
  const hedgetips = propMaterial({
    key: 'tips', map: await card('hedge_tips', { repeat: true }), cut: 0.4, side: THREE.DoubleSide,
    fs: { '-normal_fragment_begin': 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;' },
  });
  for (const m of [ivy, hedge, hedgetips]) (m.defines ??= {}).LEAFY = '';
  const signal = propMaterial({
    key: 'signal',
    vertex: 'varying float vPhase;', fragment: 'varying float vPhase;',
    vs: { begin_vertex: `vPhase = 0.;\n#ifdef USE_INSTANCING_COLOR\nvPhase = instanceColor.r;\n#endif` },
    fs: { emissivemap_fragment: `${lights} totalEmissiveRadiance += diffuseColor.rgb * vExtra.w * uLamp.x * 7.;` },
  });
  G.mats = { ...G.mats, plain, railing, rails, fence, flowers, ivy, wood, hedge, hedgetips, goods };

  const F = G.field;
  /** One kind from [material, builder] pairs; the same shapes at every distance up to `far`. */
  const kind = (name, far, parts, { cast = true, ...rest } = {}) =>
    F.define(name, parts.map(([material, fn]) => {
      const m = new Mesher({ extra: true });
      fn(m);
      return { far, cast, material, geometry: m.build(), ...rest };
    }));

  balconies(kind, plain, railing);
  houses(kind, plain, flowers);
  street(kind, plain, wood, signal, railing);
  shops(kind, plain, flowers, wood, goods);
}

/** Plain welded railing: a metre of upright bars. */
function bars(rails = false) {
  const c = document.createElement('canvas');
  [c.width, c.height] = [256, rails ? 128 : 64];
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  for (let i = 0; i < 9; i++) x.fillRect(((i + 0.5) * 256) / 9 - 3, 0, 7, c.height);
  if (rails) for (const y of [4, 112]) x.fillRect(0, y, 256, 7);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const use = (m, preset, hex, k) => {
  m.data = M[preset];
  m.tint(hex, k);
  return m;
};

/* ---------- balconies ---------- */

function slab(m) {
  use(m, 'paint', 0xffffff, 0.96).box(0, -0.07, DEEP / 2, BALCONY, 0.16, DEEP, '-z');
  use(m, 'plain', 0xb9b4a8).box(0, 0.015, DEEP / 2, BALCONY - 0.1, 0.02, DEEP - 0.08, '-y');
}
const post = (m, x, z, h, r = 0.02, y = 0) => m.box(x, y + h / 2, z, r * 2, h, r * 2, '-y');

function balconies(kind, plain, railing) {
  const W = BALCONY / 2 - 0.05;
  const Z = DEEP - 0.06;
  const rails = (m) => {
    for (const y of [0.1, 0.98]) {
      m.box(0, y, Z, W * 2, 0.04, 0.04);
      for (const x of [-W, W]) m.box(x, y, Z / 2, 0.04, 0.04, Z);
    }
    for (const x of [-W, -W / 3, W / 3, W]) post(m, x, Z, 0.98);
  };
  kind('balcony_iron', 210, [
    [plain, (m) => { slab(m); use(m, 'iron', 0xd8d6d0); rails(m); }],
    [railing, (m) => {
      use(m, 'iron', 0xd8d6d0);
      m.quad([-W, 0.08, Z], [W, 0.08, Z], [W, 0.98, Z], [-W, 0.98, Z], 3, 1);
      m.quad([W, 0.08, Z], [W, 0.08, 0], [W, 0.98, 0], [W, 0.98, Z], 1, 1);
      m.quad([-W, 0.08, 0], [-W, 0.08, Z], [-W, 0.98, Z], [-W, 0.98, 0], 1, 1);
    }],
  ]);
  kind('balcony_solid', 260, [[plain, (m) => {
    slab(m);
    use(m, 'paint', 0xffffff, 0.94);
    m.box(0, 0.42, DEEP - 0.06, BALCONY, 0.86, 0.12, '-y');
    for (const x of [-1, 1]) m.box(x * (BALCONY / 2 - 0.06), 0.42, DEEP / 2 - 0.06, 0.12, 0.86, DEEP - 0.12, '-y-z');
    use(m, 'plain', 0xcfcabd).box(0, 0.87, DEEP - 0.06, BALCONY + 0.04, 0.04, 0.18);
    use(m, 'steel', 0xb9bcc0);
    m.box(0, 1.02, DEEP - 0.06, BALCONY - 0.1, 0.035, 0.035);
    for (const x of [-1.4, -0.5, 0.5, 1.4]) post(m, x, DEEP - 0.06, 0.15, 0.015, 0.88);
  }]]);
  kind('balcony_glass', 230, [[plain, (m) => {
    slab(m);
    use(m, 'glass', 0x54686a);
    m.box(0, 0.5, Z, BALCONY - 0.12, 0.8, 0.02);
    for (const x of [-W, W]) m.box(x, 0.5, Z / 2, 0.02, 0.8, Z);
    use(m, 'steel', 0xc4c6c8);
    m.box(0, 1, Z, BALCONY - 0.05, 0.05, 0.05);
    for (const x of [-W, W]) m.box(x, 1, Z / 2, 0.05, 0.05, Z);
    for (const x of [-W, 0, W]) post(m, x, Z, 1, 0.02);
  }]]);
  // Glazed in by the owner: the most common alteration of those houses.
  kind('balcony_closed', 260, [[plain, (m) => {
    slab(m);
    use(m, 'paint', 0xffffff, 0.94).box(0, 0.42, DEEP / 2, BALCONY, 0.86, DEEP, '-y-z');
    use(m, 'glass', 0x3c4a52).box(0, 1.62, DEEP / 2 - 0.03, BALCONY - 0.06, 1.6, DEEP - 0.06, '-y-z+y');
    use(m, 'gloss', 0xe9e9e6);
    m.data = [0, 0.4, 0, 0];
    for (const y of [0.88, 2.42]) m.box(0, y, DEEP / 2, BALCONY + 0.02, 0.09, DEEP + 0.02, '-z');
    for (const x of [-1.57, -0.8, 0, 0.8, 1.57]) m.box(x, 1.64, DEEP - 0.02, 0.07, 1.5, 0.06, '-y+y');
    for (const x of [-1.58, 1.58]) m.box(x, 1.64, DEEP / 2, 0.05, 1.5, 0.07, '-y+y');
    use(m, 'plain', 0xb8b2a6).box(0, 2.52, DEEP / 2, BALCONY + 0.06, 0.12, DEEP + 0.06, '-z');
  }]]);

  // The later fashion: sheets of clear glass from the parapet to the slab above, which slide and fold away.
  kind('balcony_cam', 260, [[plain, (m) => {
    slab(m);
    use(m, 'paint', 0xffffff, 0.94);
    m.box(0, 0.42, DEEP - 0.06, BALCONY, 0.86, 0.12, '-y');
    for (const x of [-1, 1]) m.box(x * (BALCONY / 2 - 0.06), 0.42, DEEP / 2 - 0.06, 0.12, 0.86, DEEP - 0.12, '-y-z');
    use(m, 'glass', 0x6c7b80).box(0, 1.68, DEEP / 2 - 0.05, BALCONY - 0.1, 1.6, DEEP - 0.1, '-y-z+y');
    use(m, 'steel', 0xc2c5c8);
    for (const y of [0.88, 2.5]) m.box(0, y, DEEP / 2, BALCONY + 0.01, 0.05, DEEP + 0.01, '-z');
    for (const x of [-1.06, -0.53, 0, 0.53, 1.06]) m.box(x, 1.69, DEEP - 0.05, 0.018, 1.6, 0.012, '-y+y-z');
    use(m, 'paint', 0xffffff, 0.9).box(0, 2.62, DEEP / 2, BALCONY, 0.2, DEEP, '-z');
  }]]);

  /* what people keep on them */
  kind('laundry', 110, [[plain, (m) => {
    use(m, 'steel', 0xc9ccd0);
    for (const z of [0, 0.16, 0.32]) m.box(0, 1.2, z, 2.1, 0.008, 0.008);
    for (const x of [-1.05, 1.05]) m.box(x, 1.2, 0.12, 0.02, 0.02, 0.5);
    const cloths = [[-0.8, 0.42, 0.62, 0xe8e6e0], [-0.32, 0.4, 0.5, 0x7d93b5], [0.12, 0.34, 0.66, 0xffffff], [0.5, 0.3, 0.4, 0xb2473f], [0.84, 0.28, 0.58, 0x3f4a5c]];
    cloths.forEach(([x, w, h, c], i) => {
      use(m, i === 2 ? 'paint' : 'plain', c);
      const z = [0, 0.16, 0.32][i % 3];
      m.box(x, 1.2 - h / 2, z, w, h, 0.012);
    });
  }]], { cast: false });
  kind('dish', 160, [[plain, (m) => {
    use(m, 'steel', 0x9a9c9e);
    m.box(0, 0, 0.14, 0.04, 0.04, 0.3);
    m.data = [0, 0.55, 0.1, 0];
    m.tint(0xd4d3cf);
    // Turksat stands in the south-east; a shallow bowl of rings.
    const ring = 12;
    const old = m.m;
    m.at(0, 0.05, 0.34, 0, () => {
      const c = m.count;
      for (let j = 0; j <= 3; j++)
        for (let k = 0; k <= ring; k++) {
          const a = (k / ring) * Math.PI * 2;
          const r = (j / 3) * 0.42;
          m.vert(Math.sin(a) * r, Math.cos(a) * r * 1.08, r * r * 0.7, -Math.sin(a) * r * 1.4, -Math.cos(a) * r * 1.4, 1, 0, 0);
        }
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < ring; k++) {
          const q = c + j * (ring + 1) + k;
          m.i.push(q, q + ring + 1, q + 1, q + 1, q + ring + 1, q + ring + 2, q, q + 1, q + ring + 1, q + 1, q + ring + 2, q + ring + 1);
        }
      use(m, 'iron', 0x55585a).box(0, -0.2, 0.22, 0.02, 0.02, 0.42);
      m.box(0, -0.05, 0.42, 0.06, 0.1, 0.08);
    });
    m.m = old;
  }]], { cast: false });
  kind('ac', 130, [[plain, (m) => {
    m.data = [0, 0.5, 0.05, 0];
    m.tint(0xdedcd4).box(0, 0.3, 0.18, 0.8, 0.56, 0.3);
    use(m, 'iron', 0x2c2e30).tube(0, 0, 0, 0.001, 0.001, 0.01, 3, false);
    const k = m.count;
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      m.vert(-0.12 + Math.sin(a) * 0.22, 0.3 - Math.cos(a) * 0.22, 0.336, 0, 0, 1);
    }
    for (let i = 1; i < 12; i++) m.i.push(k, k + i, k + i + 1);
    use(m, 'steel', 0x8d9093);
    for (const x of [-0.3, 0.3]) m.box(x, 0, 0.16, 0.04, 0.04, 0.34);
  }]], { cast: false });
  kind('tent', 180, [[plain, (m) => {
    // Striped awning that is let down over a balcony.
    const n = 10;
    for (let i = 0; i < n; i++) {
      const [a, b] = [-1.5 + (3 * i) / n, -1.5 + (3 * (i + 1)) / n];
      use(m, i % 2 ? 'plain' : 'paint', i % 2 ? 0xe9e2cf : 0xffffff);
      m.quad([a, 1.9, 1.5], [b, 1.9, 1.5], [b, 2.6, 0.05], [a, 2.6, 0.05]);
      m.quad([b, 1.9, 1.5], [a, 1.9, 1.5], [a, 2.6, 0.05], [b, 2.6, 0.05]);
      m.quad([a, 1.68, 1.5], [b, 1.68, 1.5], [b, 1.9, 1.5], [a, 1.9, 1.5]);
      m.quad([b, 1.68, 1.5], [a, 1.68, 1.5], [a, 1.9, 1.5], [b, 1.9, 1.5]);
    }
  }]]);
}

/* ---------- on and around houses ---------- */

function houses(kind, plain, flowers) {
  kind('pots', 90, [
    [plain, (m) => {
      use(m, 'plain', 0x9c5539);
      for (const x of [-0.45, 0, 0.45]) m.box(x, 0.08, 0, 0.38, 0.16, 0.16);
    }],
    [flowers, (m) => {
      use(m, 'plain', 0xffffff);
      for (const x of [-0.45, 0, 0.45]) for (const s of [-1, 1]) m.quad([x - 0.24, 0.1, s * 0.09], [x + 0.24, 0.1, -s * 0.09], [x + 0.24, 0.52, -s * 0.09], [x - 0.24, 0.52, s * 0.09]);
    }],
  ], { cast: false });
  kind('chimney', 330, [[plain, (m) => {
    use(m, 'paint', 0xffffff, 0.9).box(0, 0.2, 0, 0.55, 1.9, 0.55, '-y');
    use(m, 'plain', 0x9a948a).box(0, 1.2, 0, 0.72, 0.1, 0.72);
    use(m, 'plain', 0x2b2826).box(0, 1.33, 0, 0.4, 0.18, 0.4);
    use(m, 'plain', 0x9a948a).box(0, 1.45, 0, 0.66, 0.07, 0.66);
  }]]);
  kind('stack', 200, [[plain, (m) => {
    use(m, 'steel', 0xb8babc).tube(0, 0, 0, 0.09, 0.09, 1.5, 7);
    m.tube(0, 1.5, 0, 0.16, 0.03, 0.12, 7);
  }]]);
  // Solar water heater: two collectors and the barrel.
  kind('solar', 260, [[plain, (m) => {
    const [y0, y1, z0, z1] = [0.25, 1.35, 0.9, -0.25];
    for (const x of [-0.52, 0.52]) {
      m.data = [0, 0.12, 0.3, 0];
      m.tint(0x10151d).quad([x - 0.48, y0, z0], [x + 0.48, y0, z0], [x + 0.48, y1, z1], [x - 0.48, y1, z1]);
      use(m, 'steel', 0x8c9095);
      m.quad([x + 0.48, y0 - 0.06, z0], [x - 0.48, y0 - 0.06, z0], [x - 0.48, y1 - 0.06, z1], [x + 0.48, y1 - 0.06, z1]);
      m.quad([x - 0.48, y0 - 0.06, z0], [x + 0.48, y0 - 0.06, z0], [x + 0.48, y0, z0], [x - 0.48, y0, z0]);
    }
    use(m, 'steel', 0x9da0a3);
    for (const x of [-0.98, 0.98]) for (const [z, h] of [[0.8, 0.35], [-0.25, 1.3], [-0.65, 1.3]]) m.box(x, h / 2 - 0.4, z, 0.04, h + 0.8, 0.04);
    m.data = [0, 0.4, 0.5, 0];
    m.tint(0xc9cdd1);
    const o = m.m;
    const t = new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.85, 1.58, -0.45);
    m.m = o ? o.clone().multiply(t) : t;
    m.tube(0, 0, 0, 0.25, 0.25, 1.7, 10);
    m.m = o;
    m.box(-0.85, 1.58, -0.45, 0.02, 0.4, 0.4);
  }]]);
  // Six photovoltaic panels on a frame.
  kind('pv', 420, [[plain, (m) => {
    m.data = [0, 0.1, 0.35, 0];
    for (let i = 0; i < 6; i++) m.tint(i % 2 ? 0x0c1626 : 0x0e1a2c).quad([i * 1.06 - 3.17, 0.25, 0.8], [i * 1.06 - 2.13, 0.25, 0.8], [i * 1.06 - 2.13, 1.05, -0.8], [i * 1.06 - 3.17, 1.05, -0.8]);
    use(m, 'steel', 0x9a9da0).quad([3.2, 0.22, 0.8], [-3.2, 0.22, 0.8], [-3.2, 1.02, -0.8], [3.2, 1.02, -0.8]);
    for (const x of [-2.6, 0, 2.6]) m.box(x, 0.48, -0.72, 0.05, 1, 0.05);
  }]]);
  kind('antenna', 90, [[plain, (m) => {
    use(m, 'steel', 0x8f9194).box(0, 1.1, 0, 0.03, 2.2, 0.03);
    m.box(0, 2.05, 0, 0.02, 0.02, 1);
    for (let i = 0; i < 6; i++) m.box(0, 2.05, -0.45 + i * 0.17, 0.7 - i * 0.07, 0.01, 0.01);
  }]], { cast: false });
  kind('stairhouse', 400, [[plain, (m) => {
    use(m, 'paint', 0xffffff, 0.92).box(0, 1.2, 0, 3, 2.6, 4, '-y');
    use(m, 'plain', 0x8c867c).box(0, 2.55, 0, 3.3, 0.12, 4.3);
    use(m, 'iron', 0x59524a).box(0, 0.95, 2.01, 0.9, 2, 0.04);
  }]]);
  kind('bell', 60, [[plain, (m) => {
    // Lamp over the house door.
    use(m, 'lamp', 0xffd9a0).box(0, 2.62, 0.1, 0.26, 0.1, 0.12);
  }]], { cast: false });
  kind('gasbox', 80, [[plain, (m) => {
    m.data = [0, 0.5, 0.2, 0];
    // Sheet steel cabinet of the gas company: sloping lid, door with frame, louvres, lock and a warning plate.
    m.tint(0xc9a126).box(0, 0.55, 0.14, 0.48, 0.6, 0.24);
    m.tint(0xb8911f).box(0, 0.865, 0.15, 0.53, 0.03, 0.3);
    m.tint(0xd2ab34).box(0, 0.545, 0.266, 0.42, 0.52, 0.014);
    m.tint(0x6d5512);
    for (let i = 0; i < 4; i++) for (const y of [0.33, 0.7]) m.box(0, y + i * 0.022, 0.275, 0.26, 0.007, 0.006);
    m.tint(0x2b2b2b).box(0.165, 0.55, 0.278, 0.022, 0.05, 0.014);
    m.tint(0xe9e6dc).box(-0.03, 0.555, 0.2745, 0.2, 0.09, 0.004);
    m.tint(0xb3261e).box(-0.03, 0.585, 0.277, 0.2, 0.026, 0.003);
    m.tint(0x4a4a4a).box(-0.03, 0.553, 0.277, 0.15, 0.007, 0.003).box(-0.03, 0.535, 0.277, 0.11, 0.007, 0.003);
    use(m, 'steel', 0xc99a1e).tube(0.15, -0.1, 0.08, 0.02, 0.02, 0.4, 5, false);
  }]], { cast: false });
}

/* ---------- street ---------- */

function street(kind, plain, wood, signal, railing) {
  const mast = (m, h, reach, hex) => {
    use(m, 'steel', hex);
    m.tube(0, 0, 0, 0.11, 0.055, h, 7, false);
    m.box(0, 0.45, 0, 0.26, 0.9, 0.26);
    const n = 4;
    let [py, pz] = [h - 0.05, 0];
    for (let i = 1; i <= n; i++) {
      const y = h - 0.05 + Math.sin((i / n) * 1.4) * 0.55;
      const z = (reach * i) / n;
      const old = m.m;
      const t = new THREE.Matrix4().makeRotationX(Math.PI / 2 - Math.atan2(y - py, z - pz)).setPosition(0, py, pz);
      m.m = old ? old.clone().multiply(t) : t;
      m.tube(0, 0, 0, 0.04, 0.04, Math.hypot(y - py, z - pz), 5, false);
      m.m = old;
      [py, pz] = [y, z];
    }
    use(m, 'plain', 0x6d7072).box(0, py + 0.05, pz + 0.25, 0.26, 0.12, 0.62);
    use(m, 'lamp', 0xffc27a).box(0, py - 0.02, pz + 0.27, 0.2, 0.04, 0.48, '+y');
  };
  kind('lamp_main', 420, [[plain, (m) => mast(m, 9.6, 1.9, 0x9a9ea2)]]);
  kind('lamp_side', 260, [[plain, (m) => mast(m, 6.2, 1.1, 0x8b8f92)]]);
  kind('lamp_park', 200, [[plain, (m) => {
    // A post with a flat hat; the light falls out below it.
    use(m, 'steel', 0x343a3c).tube(0, 0, 0, 0.075, 0.05, 3.3, 7, false);
    m.tube(0, 0, 0, 0.12, 0.11, 0.35, 7);
    m.tube(0, 3.56, 0, 0.34, 0.26, 0.07, 10);
    for (const a of [-1, 1]) m.box(a * 0.13, 3.42, 0, 0.02, 0.3, 0.02);
    use(m, 'lamp', 0xffe2b0).tube(0, 3.28, 0, 0.11, 0.17, 0.27, 9);
  }]]);
  kind('bin', 150, [[plain, (m) => {
    // Galvanised four-wheel container with a domed lid.
    m.data = [0, 0.5, 0.55, 0];
    m.tint(0x9fa3a5);
    const b = [[-0.5, 0.2, -0.38], [0.5, 0.2, -0.38], [0.5, 0.2, 0.38], [-0.5, 0.2, 0.38]];
    const t = [[-0.62, 1.05, -0.48], [0.62, 1.05, -0.48], [0.62, 1.05, 0.48], [-0.62, 1.05, 0.48]];
    m.quad(b[3], b[2], t[2], t[3]);
    m.quad(b[2], b[1], t[1], t[2]);
    m.quad(b[1], b[0], t[0], t[1]);
    m.quad(b[0], b[3], t[3], t[0]);
    m.tint(0x85898b);
    for (const x of [-0.3, 0, 0.3]) m.box(x, 0.62, 0.45, 0.05, 0.8, 0.05);
    let [py, pz] = [1.05, 0.5];
    for (let i = 1; i <= 5; i++) {
      const a = (i / 5) * Math.PI;
      const [y, z] = [1.05 + Math.sin(a) * 0.3, Math.cos(a) * 0.5];
      m.quad([-0.64, py, pz], [0.64, py, pz], [0.64, y, z], [-0.64, y, z]);
      [py, pz] = [y, z];
    }
    m.box(-0.63, 1.16, 0, 0.02, 0.24, 0.7);
    m.box(0.63, 1.16, 0, 0.02, 0.24, 0.7);
    m.box(0, 1.05, 0.52, 1.34, 0.05, 0.05);
    use(m, 'plain', 0x1c1c1d);
    for (const x of [-0.42, 0.42]) for (const z of [-0.3, 0.3]) m.box(x, 0.1, z, 0.07, 0.2, 0.2);
  }]]);
  kind('bench', 130, [
    [wood, (m) => {
      use(m, 'plain', 0xb07c50);
      for (const z of [0.12, 0.27, 0.42]) m.box(0, 0.46, z, 1.7, 0.045, 0.12);
      for (const y of [0.64, 0.82]) m.box(0, y, 0.02 - (y - 0.6) * 0.15, 1.7, 0.12, 0.035);
    }],
    [plain, (m) => {
      use(m, 'iron', 0x20342a);
      for (const x of [-0.7, 0.7]) {
        m.box(x, 0.43, 0.24, 0.05, 0.05, 0.5);
        m.box(x, 0.21, 0.46, 0.05, 0.44, 0.05);
        m.box(x, 0.45, -0.02, 0.05, 0.92, 0.05);
      }
    }],
  ]);
  kind('signal', 220, [[signal, (m) => {
    use(m, 'steel', 0x9c9fa1).tube(0, 0, 0, 0.07, 0.06, 3.5, 7);
    use(m, 'plain', 0x151617).box(0, 3.05, 0.14, 0.34, 0.95, 0.2);
    [[3.36, 0xff2a16, 2], [3.05, 0xffa000, 3], [2.74, 0x18e070, 4]].forEach(([y, c, w]) => {
      m.data = [0, 0.4, 0, w];
      m.tint(c);
      const k = m.count;
      m.vert(0, y, 0.255, 0, 0, 1);
      for (let i = 0; i <= 10; i++) m.vert(Math.sin((i / 10) * 6.2832) * 0.11, y - Math.cos((i / 10) * 6.2832) * 0.11, 0.25, 0, 0, 1);
      for (let i = 0; i < 10; i++) m.i.push(k, k + i + 1, k + i + 2);
      use(m, 'plain', 0x151617).box(0, y + 0.12, 0.32, 0.26, 0.02, 0.16);
    });
  }]]);
  kind('shelter', 260, [[plain, (m) => {
    use(m, 'steel', 0x8f959a);
    for (const x of [-1.9, 0, 1.9]) m.box(x, 1.25, -0.6, 0.07, 2.5, 0.07);
    for (const x of [-1.9, 1.9]) m.box(x, 1.25, 0.55, 0.06, 2.5, 0.06);
    m.data = [0, 0.4, 0.2, 0];
    m.tint(0x2d6f45).box(0, 2.55, 0, 4.2, 0.12, 1.6);
    use(m, 'glass', 0x7f9296);
    m.box(0, 1.3, -0.62, 3.7, 1.7, 0.02);
    m.box(-1.9, 1.3, 0, 0.02, 1.7, 0.95);
    use(m, 'steel', 0xa9adb0).box(0, 0.48, -0.35, 2.6, 0.05, 0.36);
    for (const x of [-1, 1]) m.box(x, 0.24, -0.35, 0.05, 0.48, 0.3);
    use(m, 'warm', 0xf2efe6).box(1.9, 1.35, 0, 0.12, 1.75, 1.1);
  }]]);
  kind('stop', 160, [[plain, (m) => {
    use(m, 'steel', 0x9a9ea2).tube(0, 0, 0, 0.035, 0.035, 2.8, 6);
    // The cases round the pole; dressing.js pastes the printed faces on.
    m.data = [0, 0.45, 0, 0.05];
    m.tint(0x1f4fa0).box(0, 2.5, 0, 0.54, 0.68, 0.09);
    use(m, 'steel', 0x8b9094).box(0, 1.6, 0, 0.42, 0.6, 0.08);
  }]]);
  kind('phone', 150, [[plain, (m) => {
    // Card telephone under its blue hood.
    use(m, 'steel', 0x8b9094).box(0, 1.05, -0.2, 0.12, 2.1, 0.1);
    m.data = [0, 0.35, 0.05, 0];
    m.tint(0x1767a8);
    m.box(0, 2.05, 0, 0.95, 0.12, 0.6);
    for (const x of [-0.46, 0.46]) m.box(x, 1.55, -0.02, 0.05, 0.95, 0.5);
    m.box(0, 1.55, -0.25, 0.9, 0.95, 0.05);
    // A white handset on the back, for whoever comes along the road.
    use(m, 'plain', 0xf0f1ee).box(0, 1.58, -0.28, 0.09, 0.42, 0.012);
    for (const y of [1.41, 1.75]) m.box(0.06, y, -0.28, 0.2, 0.11, 0.012);
    use(m, 'plain', 0x2a2d30).box(0, 1.45, -0.12, 0.3, 0.45, 0.18);
    use(m, 'plain', 0x131415).box(-0.2, 1.45, -0.05, 0.06, 0.24, 0.07);
  }]]);
  kind('bollard', 90, [[plain, (m) => {
    use(m, 'iron', 0x2a2b2c).tube(0, 0, 0, 0.055, 0.045, 0.75, 7);
    m.sphere(0, 0.78, 0, 0.06, 7, 4);
  }]], { cast: false });
  kind('transformer', 200, [[plain, (m) => {
    m.data = [0, 0.6, 0.2, 0];
    m.tint(0x8a9a86).box(0, 0.75, 0, 1.6, 1.5, 0.65, '-y');
    m.tint(0x70806d).box(0, 1.53, 0, 1.7, 0.06, 0.75);
    use(m, 'plain', 0xe2c21b).box(0.4, 1.05, 0.33, 0.22, 0.2, 0.01);
  }]]);
  kind('postbox', 120, [[plain, (m) => {
    m.data = [0, 0.4, 0.1, 0];
    m.tint(0xe4b400).box(0, 1.05, 0, 0.45, 0.6, 0.35);
    m.tint(0x1d1d1e).box(0, 1.22, 0.18, 0.3, 0.03, 0.01);
    use(m, 'steel', 0x55585a).box(0, 0.38, 0, 0.08, 0.76, 0.08);
  }]]);
  kind('cone', 100, [[plain, (m) => {
    use(m, 'plain', 0x1b1b1b).box(0, 0.02, 0, 0.36, 0.04, 0.36);
    use(m, 'plain', 0xe5521a).tube(0, 0.04, 0, 0.14, 0.09, 0.3, 8, false);
    use(m, 'plain', 0xf1f1ee).tube(0, 0.34, 0, 0.09, 0.065, 0.14, 8, false);
    use(m, 'plain', 0xe5521a).tube(0, 0.48, 0, 0.065, 0.03, 0.2, 8);
  }]]);
  kind('barrier', 160, [[plain, (m) => {
    for (let i = 0; i < 5; i++) use(m, 'plain', i % 2 ? 0xf1f1ee : 0xc92a1b).box(-0.8 + i * 0.4, 0.85, 0, 0.4, 0.26, 0.03);
    use(m, 'steel', 0x8d9194);
    for (const x of [-0.75, 0.75]) m.box(x, 0.45, 0, 0.05, 0.9, 0.05).box(x, 0.03, 0, 0.06, 0.06, 0.6);
  }]]);
  // Guard rail beside the kerb where people should not cross.
  kind('guard', 140, [
    [plain, (m) => {
      use(m, 'iron', 0x1f5a37);
      for (const x of [-1, 1]) m.box(x, 0.5, 0, 0.05, 1, 0.05);
      m.box(0, 0.98, 0, 2, 0.04, 0.04).box(0, 0.16, 0, 2, 0.04, 0.04);
    }],
    [railing, (m) => use(m, 'iron', 0x3f8a5c).quad([-1, 0.12, 0], [1, 0.12, 0], [1, 0.98, 0], [-1, 0.98, 0], 2, 1)],
  ]);
}

/* ---------- in front of shops ---------- */

function shops(kind, plain, flowers, wood, goods) {
  kind('awning', 200, [[plain, (m) => {
    // Drawn 1 m wide per stripe pair at 3.2 m, stretched to the shop.
    const n = 9;
    for (let i = 0; i < n; i++) {
      const [a, b] = [-1.6 + (3.2 * i) / n, -1.6 + (3.2 * (i + 1)) / n];
      use(m, i % 2 ? 'plain' : 'paint', i % 2 ? 0xe8e4d8 : 0xffffff);
      m.quad([a, -0.45, 1.35], [b, -0.45, 1.35], [b, 0, 0.05], [a, 0, 0.05]);
      m.quad([b, -0.45, 1.35], [a, -0.45, 1.35], [a, 0, 0.05], [b, 0, 0.05]);
      m.quad([a, -0.68, 1.35], [b, -0.68, 1.35], [b, -0.45, 1.35], [a, -0.45, 1.35]);
      m.quad([b, -0.68, 1.35], [a, -0.68, 1.35], [a, -0.45, 1.35], [b, -0.45, 1.35]);
    }
  }]]);
  kind('sign_e', 220, [[plain, (m) => {
    // The lit red E every pharmacy hangs out.
    m.data = [0, 0.35, 0, 0.7];
    m.tint(0xc8141a).box(0, 0, 0.55, 0.12, 0.8, 0.8);
    m.data = [0, 0.4, 0, 1];
    m.tint(0xffffff);
    // One letter for each side, so that it reads the right way round from both.
    for (const e of [-1, 1]) {
      m.box(e * 0.035, 0, 0.55 + e * 0.19, 0.07, 0.52, 0.1);
      for (const y of [-0.21, 0, 0.21]) m.box(e * 0.035, y, 0.55 - e * 0.03, 0.07, 0.1, 0.34);
    }
    use(m, 'iron', 0x333333).box(0, 0.2, 0.08, 0.05, 0.05, 0.2);
  }]], { cast: false });
  kind('sign_box', 180, [[plain, (m) => {
    m.data = [1, 0.4, 0, 0.35];
    m.tint(0xffffff).box(0, 0, 0.5, 0.14, 0.7, 0.7);
    m.data = [0, 0.4, 0, 0.5];
    m.tint(0xf3f1ea).box(0, 0, 0.5, 0.15, 0.56, 0.56);
    // An arrow to the door and two lines of small print
    m.tint(0x2b2d31);
    for (const [y, w] of [[-0.09, 0.4], [-0.18, 0.28]]) m.box(0, y, 0.5, 0.156, 0.035, w);
    for (let i = 0; i < 5; i++) m.box(0, 0.05 + i * 0.03, 0.5, 0.156, 0.032, 0.05 + i * 0.07);
    use(m, 'iron', 0x333333).box(0, 0.2, 0.08, 0.05, 0.05, 0.16);
  }]], { cast: false });
  const chair = (m, x, z, ry) => m.at(x, 0, z, ry, () => {
    m.box(0, 0.44, 0, 0.42, 0.04, 0.42);
    for (const y of [0.62, 0.74, 0.86]) m.box(0, y, -0.2, 0.36, 0.06, 0.02);
    for (const a of [-0.19, 0.19]) m.box(a, 0.67, -0.2, 0.035, 0.46, 0.035);
    for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) m.box(a, 0.22, b, 0.035, 0.44, 0.035);
  });
  kind('teatable', 120, [[plain, (m) => {
    use(m, 'plain', 0x4a2f1d).box(0, 0.72, 0, 0.75, 0.04, 0.75);
    m.box(0, 0.36, 0, 0.07, 0.7, 0.07).box(0, 0.03, 0, 0.45, 0.05, 0.45);
    use(m, 'plain', 0x5b3a22);
    chair(m, 0.62, 0, -Math.PI / 2);
    chair(m, -0.62, 0, Math.PI / 2);
    chair(m, 0, 0.62, Math.PI);
    use(m, 'glass', 0xb0471c).tube(0.15, 0.74, 0.1, 0.022, 0.028, 0.08, 7);
    m.tube(-0.18, 0.74, -0.05, 0.022, 0.028, 0.08, 7);
  }]]);
  kind('parasol', 170, [[plain, (m) => {
    use(m, 'steel', 0xb5b5b0).tube(0, 0, 0, 0.025, 0.025, 2.4, 6);
    for (let i = 0; i < 8; i++) {
      const [a, b] = [(i / 8) * 6.2832, ((i + 1) / 8) * 6.2832];
      const p = [Math.sin(a) * 1.35, 2.05, Math.cos(a) * 1.35];
      const q = [Math.sin(b) * 1.35, 2.05, Math.cos(b) * 1.35];
      use(m, i % 2 ? 'plain' : 'paint', i % 2 ? 0xece6d6 : 0xffffff);
      m.tri(p, q, [0, 2.5, 0]);
      m.tri(q, p, [0, 2.5, 0]);
    }
  }]]);
  kind('crates', 110, [
    [plain, (m) => {
      use(m, 'plain', 0x6d5136);
      for (const [y, z] of [[0.24, 0.98], [0.5, 0.6], [0.78, 0.22]]) m.box(0, y / 2, z - 0.08, 2.5, y, 0.4, '-y-z');
    }],
    [goods, (m) => {
      // Fruit stand: crates on three steps, the price stuck in each.
      const fruit = [0, 14, 5, 15, 8, 9, 4, 3, 1, 6, 2, 11];
      let k = 0;
      for (const [y, z] of [[0.24, 0.9], [0.5, 0.52], [0.78, 0.14]])
        for (const x of [-0.93, -0.31, 0.31, 0.93]) {
          const i = fruit[k];
          crate(m, i, x, y, z, { w: 0.6, d: 0.38, h: 0.2, wood: k % 3 !== 1, hex: 0x2f6f4a, sides: x < -0.9 ? '-x+z' : x > 0.9 ? '+x+z' : '+z', s: (k * 0.37) % 1, t: (k * 0.61) % 1, high: 0.08 });
          price(m, i, x + ((k % 3) - 1) * 0.13, y + 0.23, z - 0.02, 0.15);
          k++;
        }
    }],
  ]);
  kind('buckets', 90, [
    [plain, (m) => {
      for (const [x, z, c] of [[-0.5, 0.3, 0x2e6a9e], [0, 0.36, 0x3c3d3e], [0.5, 0.3, 0x2e6a9e], [-0.25, 0.7, 0x3c3d3e], [0.3, 0.72, 0x2e6a9e]]) use(m, 'plain', c).tube(x, 0, z, 0.13, 0.17, 0.34, 8, false);
    }],
    [flowers, (m) => {
      use(m, 'plain', 0xffffff);
      for (const [x, z] of [[-0.5, 0.3], [0, 0.36], [0.5, 0.3], [-0.25, 0.7], [0.3, 0.72]]) for (const s of [-1, 1]) m.quad([x - 0.26, 0.25, z + s * 0.12], [x + 0.26, 0.25, z - s * 0.12], [x + 0.26, 0.85, z - s * 0.12], [x - 0.26, 0.85, z + s * 0.12]);
    }],
  ], { cast: false });
  kind('board', 90, [
    [wood, (m) => {
      use(m, 'plain', 0x7a5232);
      m.quad([-0.32, 0, 0.28], [0.32, 0, 0.28], [0.32, 1.05, 0.03], [-0.32, 1.05, 0.03]);
      m.quad([0.32, 0, -0.28], [-0.32, 0, -0.28], [-0.32, 1.05, -0.03], [0.32, 1.05, -0.03]);
    }],
    [plain, (m) => {
      use(m, 'plain', 0x1d2a22).quad([-0.27, 0.12, 0.262], [0.27, 0.12, 0.262], [0.27, 0.98, 0.058], [-0.27, 0.98, 0.058]);
      use(m, 'plain', 0xe9e6da);
      for (let i = 0; i < 5; i++) m.quad([-0.2, 0.3 + i * 0.13, 0.222 - i * 0.031], [-0.02 + ((i * 7) % 5) * 0.05, 0.3 + i * 0.13, 0.222 - i * 0.031], [-0.02 + ((i * 7) % 5) * 0.05, 0.33 + i * 0.13, 0.215 - i * 0.031], [-0.2, 0.33 + i * 0.13, 0.215 - i * 0.031]);
    }],
  ], { cast: false });
  kind('icebox', 110, [[plain, (m) => {
    m.data = [1, 0.35, 0.05, 0];
    m.tint(0xffffff).box(0, 0.45, 0.35, 1.3, 0.8, 0.65, '-y');
    use(m, 'glass', 0x9fb4bd).box(0, 0.88, 0.35, 1.24, 0.05, 0.6);
    use(m, 'warm', 0xf5f3ec).box(0, 1.25, 0.05, 1.2, 0.5, 0.05);
  }]], { cast: false });
}
