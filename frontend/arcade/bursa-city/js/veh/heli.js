/** The helicopter as it is drawn: a light four-seater, lofted from a handful of ribs; also the canopies that hang from nothing. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { M, propMaterial } from '../gfx/props.js';
import { kit } from '../char/held.js';

const { add, path, lathe, block } = kit;
const N = 28;
/** Ribs of the cabin: z, height of the middle, half width, half height above and below it, how square. */
const RIBS = [
  [2.36, 1.02, 0.05, 0.05, 0.05, 2], [2.28, 1.04, 0.34, 0.22, 0.2, 2.1], [2.02, 1.1, 0.56, 0.46, 0.36, 2.2], [1.6, 1.18, 0.69, 0.68, 0.5, 2.4],
  [1.05, 1.24, 0.76, 0.8, 0.6, 2.7], [0.35, 1.28, 0.79, 0.83, 0.66, 3], [-0.45, 1.3, 0.78, 0.82, 0.66, 3], [-1.0, 1.36, 0.68, 0.75, 0.6, 2.8],
  [-1.6, 1.52, 0.46, 0.55, 0.42, 2.4], [-2.2, 1.7, 0.24, 0.27, 0.22, 2], [-3.4, 1.8, 0.15, 0.15, 0.15, 2], [-5.4, 1.92, 0.09, 0.09, 0.09, 2], [-5.62, 1.92, 0.01, 0.01, 0.01, 2],
];

/** The skin between the ribs, split by `glass(z, y, x)` into plates and panes. */
function hull(glass) {
  const p = [];
  for (const [z, y, w, up, low, e] of RIBS)
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const s = Math.sin(a), c = Math.cos(a);
      p.push(Math.sign(s) * Math.abs(s) ** (2 / e) * w, y + Math.sign(c) * Math.abs(c) ** (2 / e) * (c > 0 ? up : low), z);
    }
  const plates = [], panes = [];
  for (let k = 0; k < RIBS.length - 1; k++)
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const [a, b, c, d] = [k * N + i, k * N + j, (k + 1) * N + j, (k + 1) * N + i];
      const mid = (o) => (p[a * 3 + o] + p[b * 3 + o] + p[c * 3 + o] + p[d * 3 + o]) / 4;
      (glass(mid(2), mid(1), Math.abs(mid(0))) ? panes : plates).push(a, c, b, a, d, c);
    }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  whole.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  whole.setIndex([...plates, ...panes]);
  whole.computeVertexNormals();
  return [plates, panes].map((index) => whole.clone().setIndex(index));
}

const LIVERY = {
  sky: { body: '#e9e6dc', low: '#b3312b', stripe: '#1f3f66' },
  police: { body: '#e8ebee', low: '#1d3a6b', stripe: '#c0392b' },
};
const shapes = {};
function shape(name) {
  if (shapes[name]) return shapes[name];
  const look = LIVERY[name] ?? LIVERY.sky;
  const [plates, panes] = hull((z, y, x) => (z > 0.42 && z < 2.2 && y > 1.12 + (z > 1.3 ? (z - 1.3) * -0.12 : 0) && !(y > 1.86 && x < 0.5 && z < 1.05)) || (z < 0.36 && z > -0.98 && y > 1.36 && y < 1.92 && x > 0.5));
  const m = new Mesher({ extra: true });
  // Two colours: the plates below the belt line are the other one.
  m.data = M.gloss.slice();
  m.data[0] = 0;
  const pos = plates.attributes.position;
  for (const [hex, low] of [[look.body, false], [look.low, true]]) {
    const idx = plates.index.array.filter((_, i, all) => {
      const t = i - (i % 3);
      const y = (pos.getY(all[t]) + pos.getY(all[t + 1]) + pos.getY(all[t + 2])) / 3;
      const z = (pos.getZ(all[t]) + pos.getZ(all[t + 1]) + pos.getZ(all[t + 2])) / 3;
      return y < (z < -1.6 ? 1.78 : 1.0) === low;
    });
    m.tint(hex);
    add(m, plates.clone().setIndex([...idx]), [0, 0, 0]);
  }
  plates.dispose();
  m.tint(look.stripe);
  for (const s of [-1, 1]) m.box(s * 0.775, 1.07, -0.1, 0.03, 0.09, 1.7);
  // Motor under a hood, mast, exhaust.
  m.tint(look.body);
  block(m, [0, 2.17, -0.35], [0.62, 0.34, 1.5], 0.09);
  m.tint('#2b2e31');
  m.data = M.iron;
  block(m, [0, 2.17, 0.44], [0.44, 0.2, 0.06], 0.02);
  lathe(m, [0, 2.3, -0.2], [[0, 0], [0.13, 0], [0.07, 0.24], [0.05, 0.52], [0, 0.52]], 14);
  lathe(m, [0.2, 2.2, -1.02], [[0.001, 0], [0.08, 0], [0.09, 0.3], [0.07, 0.3], [0.06, 0.05]], 12, [0, 0.35, -1]);
  // Tail: fin, plane, guard.
  m.data = M.gloss.slice();
  m.data[0] = 0;
  m.tint(look.low);
  for (const [pts, thick] of [[[[-5.0, 1.95], [-5.75, 3.0], [-6.0, 3.0], [-5.55, 1.9]], 0.05], [[[-5.05, 1.88], [-5.5, 1.2], [-5.7, 1.2], [-5.5, 1.88]], 0.04]]) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y))), { depth: thick, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
    g.translate(0, 0, -thick / 2).rotateY(Math.PI / 2);
    add(m, g, [0, 0, 0]);
  }
  m.tint(look.body);
  m.box(0, 1.86, -4.35, 1.7, 0.045, 0.42);
  for (const s of [-1, 1]) m.box(s * 0.86, 1.9, -4.4, 0.04, 0.34, 0.5);
  // Skids.
  m.tint('#3a3e42');
  m.data = M.iron;
  for (const s of [-1, 1]) {
    path(m, [[s * 0.98, 0.32, 2.05], [s * 0.98, 0.1, 1.72], [s * 0.98, 0.05, 1.45], [s * 0.98, 0.05, -1.35], [s * 0.98, 0.09, -1.5]], 0.045, 8);
    for (const z of [0.95, -0.75]) path(m, [[s * 0.98, 0.07, z], [s * 0.72, 0.5, z], [s * 0.3, 0.74, z]], 0.035, 8);
    // Step below the door.
    m.box(s * 0.93, 0.35, 0.45, 0.16, 0.025, 0.42);
  }
  // Inside: floor, seats, desk with two dials, stick.
  m.tint('#34383b');
  m.data = M.plain;
  m.box(0, 0.8, 0.35, 1.36, 0.05, 2.5);
  m.box(0, 1.3, -0.95, 1.2, 0.95, 0.05);
  for (const z of [0.28, -0.62]) for (const x of [-0.36, 0.36]) {
    m.tint('#6b2f28');
    block(m, [x, 0.96, z], [0.5, 0.14, 0.5], 0.04);
    block(m, [x, 1.3, z - 0.27], [0.48, 0.66, 0.12], 0.04);
  }
  m.tint('#1e2124');
  block(m, [0, 1.13, 1.42], [1.0, 0.34, 0.22], 0.05);
  for (const x of [-0.36, 0.36]) path(m, [[x, 0.82, 0.95], [x, 1.05, 0.92], [x, 1.2, 0.86]], 0.015, 6);
  m.tint('#d9e8c8');
  m.data = [0, 0.4, 0, 0.5];
  for (const x of [-0.3, -0.12, 0.12, 0.3]) m.box(x, 1.17, 1.305, 0.11, 0.11, 0.01);
  // Lamps: red left, green right, white at the tail.
  for (const [hex, x, y, z] of [['#ff3b2f', 0.87, 1.98, -4.62], ['#35e06f', -0.87, 1.98, -4.62], ['#fff6e0', 0, 0.62, 1.75]]) {
    m.tint(hex);
    m.data = [0, 0.4, 0, 1];
    m.sphere(x, y, z, z > 0 ? 0.1 : 0.045, 8, 5);
  }
  // Frames of the panes.
  m.tint(look.body);
  m.data = M.gloss.slice();
  m.data[0] = 0;
  const rib = (pts) => path(m, pts, 0.018, 6);
  rib([[0, 2.05, 1.1], [0, 1.88, 1.6], [0, 1.57, 2.02], [0, 1.27, 2.28]]);
  const rotor = new Mesher({ extra: true });
  rotor.data = M.iron;
  rotor.tint('#3f4347').tube(0, 0, 0, 0.12, 0.09, 0.12, 12);
  for (let k = 0; k < 3; k++) rotor.at(0, 0.05, 0, (k / 3) * Math.PI * 2, (q) => {
    q.tint('#33373a').box(0, 0.02, 2.5, 0.22, 0.035, 4.6);
    q.tint('#e2c33a').box(0, 0.02, 4.7, 0.222, 0.037, 0.24);
  });
  const tail = new Mesher({ extra: true });
  tail.data = M.iron;
  tail.tint('#33373a');
  for (let k = 0; k < 2; k++) tail.box(0, 0, 0, 0.03, k ? 0.09 : 1.3, k ? 1.3 : 0.09);
  return (shapes[name] = { body: m.build(), panes, rotor: rotor.build(), tail: tail.build() });
}

let steel = null, glass = null, blur = null;
const disc = () => new THREE.RingGeometry(0.4, 4.85, 48).rotateX(-Math.PI / 2);
let plate = null;

export class HeliLook {
  constructor(livery = 'sky') {
    const s = shape(livery);
    steel ??= propMaterial({ key: 'heli', solid: true, side: THREE.DoubleSide });
    glass ??= new THREE.MeshStandardMaterial({ color: '#7fa0a8', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
    blur ??= new THREE.MeshBasicMaterial({ color: '#2a2d30', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
    plate ??= disc();
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    const mesh = (g, m, cast = true) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = cast;
      o.receiveShadow = cast;
      this.group.add(o);
      return o;
    };
    mesh(s.body, steel);
    mesh(s.panes, glass, false);
    this.rotor = mesh(s.rotor, steel);
    this.rotor.position.set(0, 2.76, -0.2);
    this.disc = mesh(plate, blur, false);
    this.disc.position.set(0, 2.83, -0.2);
    this.tail = mesh(s.tail, steel);
    this.tail.position.set(0.14, 1.95, -5.52);
    this.model = { at: { seat_fl: new THREE.Vector3(0.36, 1.03, 0.3), seat_fr: new THREE.Vector3(-0.36, 1.03, 0.3) }, names: [], floorY: 0.83 };
    G.scene.add(this.group);
  }
  turn(angle, spool) {
    this.rotor.rotation.y = angle;
    this.tail.rotation.x = angle * 3.1;
    this.disc.visible = spool > 0.55;
    // Only the ones under way are a blur.
    this.rotor.visible = true;
  }
  dispose() {
    this.group.removeFromParent();
  }
}

// ---- canopies -------------------------------------------------------------------------------------------------------
const SPAN = 7.6, CHORD = 2.5, CELLS = 14;
/** A ram-air canopy: an arched wing of cells, its lines, and with `motor` a cage with a propeller on the back. */
export class CanopyLook {
  constructor(colors = ['#c8352c', '#f2ead8', '#2f6d4c'], motor = false) {
    const m = new Mesher({ extra: true });
    m.data = [0, 0.75, 0, 0];
    const at = (i, z, low) => {
      const a = (i / CELLS - 0.5) * 1.5;
      const r = SPAN / 1.5;
      // Nose blunt, tail thin.
      const t = z < 0.5 ? 0.3 * Math.sin((0.25 + z * 0.75) * Math.PI) : 0.3 * (1 - (z - 0.5) / 0.5) * 0.93;
      const high = r - (low ? t * 0.35 : -t * 0.65);
      return [Math.sin(a) * high, Math.cos(a) * high - r + 6.2, (0.5 - z) * CHORD];
    };
    const Z = [0, 0.06, 0.18, 0.36, 0.6, 0.82, 1];
    for (let i = 0; i < CELLS; i++) {
      m.tint(colors[i % 4 === 0 || i % 4 === 3 ? 0 : i % 2 ? 1 : 2] ?? colors[0]);
      for (let k = 0; k < Z.length - 1; k++) {
        m.quad(at(i, Z[k], false), at(i + 1, Z[k], false), at(i + 1, Z[k + 1], false), at(i, Z[k + 1], false));
        m.quad(at(i + 1, Z[k], true), at(i, Z[k], true), at(i, Z[k + 1], true), at(i + 1, Z[k + 1], true));
      }
      m.quad(at(i, 0, true), at(i + 1, 0, true), at(i + 1, 0, false), at(i, 0, false));
    }
    m.tint('#d9d4c6');
    m.data = [0, 0.9, 0, 0];
    for (const z of [0.12, 0.5, 0.85]) for (let i = 0; i <= CELLS; i += 2) {
      const a = at(i, z, true);
      path(m, [[a[0] < 0 ? -0.24 : 0.24, 1.72, 0], a], 0.006, 3);
    }
    if (motor) {
      m.tint('#4b5054');
      m.data = M.iron;
      const hoop = new THREE.TorusGeometry(0.72, 0.018, 6, 28);
      add(m, hoop, [0, 1.12, -0.52]);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        path(m, [[0, 1.12, -0.42], [Math.sin(a) * 0.72, 1.12 + Math.cos(a) * 0.72, -0.52]], 0.009, 4);
      }
      m.tint('#b3312b');
      m.data = M.gloss;
      block(m, [0, 1.1, -0.36], [0.34, 0.42, 0.24], 0.05);
    }
    cloth ??= propMaterial({ key: 'canopy', solid: true, side: THREE.DoubleSide });
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.mesh = new THREE.Mesh(m.build(), cloth);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    if (motor) {
      this.prop = new THREE.Mesh(new THREE.CircleGeometry(0.66, 28), new THREE.MeshBasicMaterial({ color: '#30343a', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
      this.prop.position.set(0, 1.12, -0.5);
      this.group.add(this.prop);
    }
    G.scene.add(this.group);
  }
  dispose() {
    this.group.removeFromParent();
    this.mesh.geometry.dispose();
    this.prop?.geometry.dispose();
    this.prop?.material.dispose();
  }
}
let cloth = null;
