/** Caps, glasses, bags: things on the bodies of passers-by. One instanced call per kind, fitted to the head and back of each model. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { M } from '../gfx/props.js';
import { kit, wearable } from './held.js';
import { B } from './rig.js';
import { closet, dress, extras, girth } from './wardrobe.js';

const { ink, block, path, add } = kit;
const FAR = 45;

/** Part of a ball above `low` (−1 … 1 of its radius), flattened by nobody but the caller's scale. */
const dome = (m, r, low, color, material = M.plain) => {
  ink(m, color, material, 1);
  add(m, new THREE.SphereGeometry(r, 18, 9, 0, Math.PI * 2, 0, Math.acos(low)), [0, 0, 0]);
};

// Hats: a ball of radius 1 round the skull, y = 0 at its middle. Scaled to the head it sits on.
wearable('cap', (m) => {
  dome(m, 1.03, -0.04, 0xffffff);
  ink(m, 0xdddddd, M.plain, 1);
  const g = new THREE.SphereGeometry(1, 14, 5, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.42, Math.PI * 0.07);
  g.scale(0.95, 0.35, 1.55).translate(0, 0, 0.1);
  g.rotateX(0.08);
  // Seen from below too.
  const under = g.clone();
  const { index } = under;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  add(m, g, [0, 0, 0]);
  add(m, under, [0, -0.02, 0]);
  add(m, new THREE.SphereGeometry(0.07, 8, 5), [0, 1.05, 0]);
});
wearable('beanie', (m) => {
  dome(m, 1.05, -0.04, 0xffffff);
  ink(m, 0xc8c8c8, M.plain, 1);
  add(m, new THREE.TorusGeometry(1.03, 0.09, 7, 22).rotateX(Math.PI / 2).scale(1, 2, 1), [0, 0, 0]);
});
// Glasses: the middle between the eyes is 0, metres.
const frame = (m, color, lens) => {
  const [w, h] = lens ? [0.0295, 0.0195] : [0.0245, 0.0175];
  for (const s of [-1, 1]) {
    ink(m, color, M.gloss);
    // Eight corners make a rounded pane, a little lower on the outside.
    const rim = [[-1, 0.6], [-0.82, 1], [0.82, 1], [1, 0.6], [0.88, -0.6], [0.6, -1], [-0.6, -1], [-0.88, -0.6], [-1, 0.6]];
    const pane = rim.map(([x, y]) => [s * 0.0325 + x * w, -0.001 + y * h, 0.0165 - Math.max(0, x * s) * 0.004]);
    path(m, pane, lens ? 0.002 : 0.0015, 5);
    path(m, [[s * (0.0325 + w), 0.007, 0.013], [s * 0.073, 0.007, -0.002], [s * 0.0755, 0.002, -0.088]], 0.0017, 5);
    if (!lens) continue;
    ink(m, lens, M.glass);
    for (const back of [false, true])
      for (let i = 0; i < 8; i++) {
        const [a, b] = back ? [pane[i + 1], pane[i]] : [pane[i], pane[i + 1]];
        m.tri([s * 0.0325, -0.001, 0.0175], b, a);
      }
  }
  ink(m, color, M.gloss);
  path(m, [[-0.0325 + w, 0.004, 0.0165], [0, 0.007, 0.018], [0.0325 - w, 0.004, 0.0165]], 0.0016, 5);
};
wearable('glasses', (m) => frame(m, 0x231d1a));
wearable('sunglasses', (m) => frame(m, 0x17181a, 0x101316));
// A backpack: 0 on the back between the shoulder blades, metres.
wearable('backpack', (m) => {
  ink(m, 0xffffff, M.plain, 1);
  block(m, [0, -0.07, -0.085], [0.29, 0.42, 0.15], 0.035);
  ink(m, 0xc4c4c4, M.plain, 1);
  block(m, [0, -0.14, -0.175], [0.22, 0.2, 0.05], 0.012);
  ink(m, 0x1d1e20);
  m.box(0, 0.05, -0.162, 0.2, 0.006, 0.006);
  path(m, [[-0.035, 0.13, -0.05], [-0.03, 0.17, -0.055], [0.03, 0.17, -0.055], [0.035, 0.13, -0.05]], 0.006, 5);
});
// A shoulder bag: 0 on the shoulder.
wearable('bag', (m) => {
  ink(m, 0xffffff, M.gloss, 1);
  block(m, [0.075, -0.56, -0.05], [0.1, 0.23, 0.29], 0.025);
  ink(m, 0xb0b0b0, M.gloss, 1);
  block(m, [0.128, -0.5, -0.05], [0.012, 0.11, 0.27], 0.004);
  ink(m, 0xc9b26a, M.steel);
  m.box(0.135, -0.555, -0.05, 0.006, 0.018, 0.03);
  ink(m, 0x9a9a9a, M.gloss, 1);
  path(m, [[0.07, -0.46, 0.07], [0.045, -0.2, 0.05], [0.012, -0.02, 0.03], [0, 0.012, -0.02], [0.012, -0.02, -0.07], [0.045, -0.2, -0.13], [0.07, -0.46, -0.17]], 0.0055, 5);
});

const FITS = new Map();
/** Where things sit on a model, measured once: middle and radii of the skull, the back, the left shoulder. */
export function fit(kind) {
  if (FITS.has(kind)) return FITS.get(kind);
  const { position: p, joints } = kind.near.geometry.attributes;
  const { eyes, height: h, id } = kind;
  const out = { can: [], at: {} };
  FITS.set(kind, out);
  if (!eyes) return out;
  let [x, y0, z0, z1, back, top] = [0, 0, 9, -9, 9, 0];
  const head = B.head;
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (joints.getX(i) === head && py > eyes.y + 0.045) {
      x = Math.max(x, Math.abs(px));
      y0 = Math.max(y0, py);
      z0 = Math.min(z0, pz);
      z1 = Math.max(z1, pz);
    }
    if (Math.abs(px) < 0.1 && py > h * 0.68 && py < h * 0.79) back = Math.min(back, pz);
    if (px > 0.105 && px < 0.135 && py < eyes.y - 0.1) top = Math.max(top, py);
  }
  // Hair is no ball: as much wider as its furthest corner asks for.
  const mid = eyes.y + 0.04;
  const [ry, rz, cz] = [y0 - mid, (z1 - z0) / 2, (z0 + z1) / 2];
  let wide = 1;
  for (let i = 0; i < p.count; i++) if (joints.getX(i) === head && p.getY(i) > mid + 0.012) wide = Math.max(wide, Math.hypot(p.getX(i) / x, (p.getY(i) - mid) / ry, (p.getZ(i) - cz) / rz));
  const place = (sx, sy, sz, x0, y, z, rx = 0) => new THREE.Matrix4().makeRotationX(rx).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x0, y, z);
  out.at.cap = out.at.beanie = place(x * wide, ry * wide, rz * wide, 0, mid, cz, -0.05);
  const k = eyes.x / 0.031;
  out.at.glasses = out.at.sunglasses = place(k, k, k, 0, eyes.y, eyes.z);
  out.at.backpack = place(1, 1, 1, 0, h * 0.74, back + 0.005);
  out.at.bag = place(1, 1, 1, 0.12, top, 0.01 + (back + eyes.z) / 2 - 0.02);
  // Those with something on the head already, and hair no hat would go over.
  const bare = !/scarf|worker|old2?$|police|guard|fan/.test(id) && x * wide < 0.112 && ry * wide < 0.135 && ry > 0.05;
  if (bare) out.can.push('cap', 'beanie');
  if (!/^m_old$/.test(id)) out.can.push('glasses');
  out.can.push('backpack', 'bag');
  return out;
}

const BONE = { cap: 'head', beanie: 'head', glasses: 'head', sunglasses: 'head', backpack: 'spine_03', bag: 'spine_03' };
const COLOURS = {
  cap: [0x1b1c20, 0x26304a, 0x7a2424, 0xd8d4c8, 0x3d4630], beanie: [0x1b1c20, 0x3a3c40, 0x5a2230, 0x2f4a3a, 0x8c6a3a],
  backpack: [0x1b1c20, 0x26304a, 0x5a2230, 0x3d4630, 0x6d7278, 0xa8662a], bag: [0x2a1a14, 0x5a3420, 0x1b1c20, 0x7a2424, 0xb59a74, 0x3a4a5a],
};

/** Clothes, build and things for somebody of the crowd. */
export function dressUp(ped) {
  const { body } = ped;
  const { kind } = body;
  const { sky } = G;
  const { age } = kind.index;
  const season = closet({ month: sky.month, snow: sky.snow, rain: sky.now.rain, hour: sky.hour });
  body.dress = dress(kind.id, kind.keys?.[body.layer], age > 60 ? closet({}, true) : season);
  body.girth = girth(age);
  const sunny = sky.now.cloud < 0.6 && sky.hour > 9 && sky.hour < 18;
  body.worn = extras(kind.id, { season, sunny, age }, fit(kind).can).map((what) => ({
    kind: what === 'glasses' && sunny && age < 60 ? 'sunglasses' : what,
    tone: COLOURS[what]?.[Math.floor(Math.random() * COLOURS[what].length)] ?? 0xffffff,
  }));
}

const m = new THREE.Matrix4();
/** Draws what a body wears; `bone(b, out)` gives the matrix of one of its bones. */
export function drawWorn(body, bone) {
  if (body.distance > FAR) return;
  const { at } = fit(body.kind);
  for (const w of body.worn) {
    if (body.distance > 22 && /glasses/.test(w.kind)) continue;
    G.held.put(w.kind, m.multiplyMatrices(body.matrix, bone(B[BONE[w.kind]])).multiply(at[w.kind]), w);
  }
}
