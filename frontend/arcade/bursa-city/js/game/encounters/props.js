/** Small things people in the street have with them, cut from simple shapes; one material for all, one mesh for each. */
import * as THREE from '../../vendor/three.module.min.js';
import { G } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import { M, propMaterial } from '../../gfx/props.js';

const TAU = Math.PI * 2;
let material;
const shapes = new Map();

function add(m, g, x = 0, y = 0, z = 0, turn = null) {
  if (turn) g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)));
  g.translate(x, y, z);
  const { position: p, normal: n } = g.attributes;
  const o = m.count;
  for (let i = 0; i < p.count; i++) m.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
  if (g.index) for (const i of g.index.array) m.i.push(o + i);
  else for (let i = 0; i < p.count; i++) m.i.push(o + i);
  g.dispose();
}
const use = (m, hex, data = M.plain) => ((m.data = data), m.tint(hex));
const ball = (m, hex, r, x, y, z, flat = 1, data = M.plain) => {
  use(m, hex, data);
  add(m, new THREE.SphereGeometry(r, 12, 8).scale(1, flat, 1), x, y, z);
};
const ring = (m, hex, r, thick, x, y, z, turn) => {
  use(m, hex);
  add(m, new THREE.TorusGeometry(r, thick, 6, 12), x, y, z, turn);
};
const rod = (m, hex, r0, r1, a, b, data = M.plain, n = 8) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), n);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  use(m, hex, data);
  add(m, g, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
};

const SHAPES = {
  ball(m) {
    ball(m, 0xf2f0e8, 0.115, 0, 0, 0, 1, [0, 0.45, 0, 0]);
    // The black panels, a little proud of the leather.
    for (const [x, y, z] of [[0, 1, 0], [0, -1, 0], [0.89, 0.45, 0], [0.28, 0.45, 0.85], [-0.72, 0.45, 0.53], [-0.72, 0.45, -0.53], [0.28, 0.45, -0.85],
      [0.72, -0.45, 0.53], [-0.28, -0.45, 0.85], [-0.89, -0.45, 0], [-0.28, -0.45, -0.85], [0.72, -0.45, -0.53]]) {
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(x, y, z).normalize());
      use(m, 0x1d1f21, [0, 0.45, 0, 0]);
      const e = new THREE.Euler().setFromQuaternion(q);
      add(m, new THREE.CircleGeometry(0.036, 5), x * 0.1155, y * 0.1155, z * 0.1155, [e.x, e.y, e.z]);
    }
  },
  handbag(m) {
    use(m, 0x6d2f33, M.gloss).box(0, 0.12, 0, 0.3, 0.22, 0.11);
    use(m, 0x54242a, M.gloss).box(0, 0.19, 0.056, 0.3, 0.09, 0.012);
    ring(m, 0x54242a, 0.1, 0.009, 0, 0.23, 0, null);
    use(m, 0xc9a24b, M.steel).box(0, 0.155, 0.065, 0.03, 0.022, 0.01);
  },
  wallet(m) {
    use(m, 0x4a2c1b, M.gloss).box(0, 0.016, 0, 0.125, 0.026, 0.095);
    use(m, 0x5f9a72).box(0.012, 0.03, 0.006, 0.12, 0.006, 0.07);
    use(m, 0x36200f, M.gloss).box(-0.055, 0.016, 0, 0.012, 0.03, 0.096);
  },
  sofa(m) {
    const cloth = 0x8d4b3a, dark = 0x74392c;
    use(m, dark).box(0, 0.2, 0, 0.84, 0.24, 1.9);
    use(m, cloth).box(0.06, 0.4, -0.42, 0.7, 0.2, 0.8).box(0.06, 0.4, 0.42, 0.7, 0.2, 0.8);
    use(m, cloth).box(-0.36, 0.58, 0, 0.2, 0.6, 1.9);
    use(m, dark).box(0.02, 0.42, -0.9, 0.8, 0.36, 0.16).box(0.02, 0.42, 0.9, 0.8, 0.36, 0.16);
    use(m, 0xcaa75c).box(-0.1, 0.62, -0.62, 0.14, 0.3, 0.32).box(-0.1, 0.62, 0.62, 0.14, 0.3, 0.32);
    for (const x of [-0.36, 0.36]) for (const z of [-0.85, 0.85]) use(m, 0x3b2415).box(x, 0.04, z, 0.06, 0.1, 0.06);
  },
  /** The round tray as it is carried on the head, simit in rings one over the other. */
  tray(m) {
    use(m, 0x9a6b3d);
    add(m, new THREE.CylinderGeometry(0.36, 0.34, 0.035, 20), 0, 0.03, 0);
    ring(m, 0xdad3c2, 0.075, 0.035, 0, -0.01, 0, [Math.PI / 2, 0, 0]);
    for (let y = 0; y < 5; y++) for (let i = 0; i < 9 - y; i++) {
      const a = (i / (9 - y)) * TAU + y * 0.5;
      const r = 0.25 - y * 0.012;
      ring(m, (i + y) % 3 ? 0xb8752f : 0xa8652a, 0.074, 0.021, Math.sin(a) * r, 0.07 + y * 0.04, Math.cos(a) * r, [Math.PI / 2 + 0.15, 0, a]);
    }
  },
  stand(m) {
    const w = 0x7a5230;
    for (const s of [-1, 1]) {
      rod(m, w, 0.018, 0.018, [s * 0.24, 0, -0.22], [s * 0.24, 0.78, 0.2]);
      rod(m, w, 0.018, 0.018, [s * 0.24, 0, 0.22], [s * 0.24, 0.78, -0.2]);
    }
    rod(m, w, 0.014, 0.014, [-0.24, 0.4, 0], [0.24, 0.4, 0]);
    use(m, 0x9a6b3d);
    add(m, new THREE.CylinderGeometry(0.33, 0.33, 0.03, 18), 0, 0.8, 0);
    // The flask and glasses of the one who sells tea with it.
    use(m, 0xb9bec2, M.steel);
    add(m, new THREE.CylinderGeometry(0.085, 0.095, 0.3, 14), -0.1, 0.965, 0);
    rod(m, 0x2b2b2b, 0.03, 0.03, [-0.1, 1.11, 0], [-0.1, 1.15, 0]);
    for (const [x, z] of [[0.12, 0.1], [0.2, -0.02], [0.08, -0.12]]) {
      use(m, 0x9c3413, M.glass);
      add(m, new THREE.CylinderGeometry(0.026, 0.02, 0.07, 8), x, 0.85, z);
    }
  },
  /** Held across the belly by a strap, skins left and right. */
  davul(m) {
    use(m, 0x8d3a25, M.gloss);
    add(m, new THREE.CylinderGeometry(0.29, 0.29, 0.3, 24), 0, 0, 0, [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) {
      use(m, 0xe9dfc6);
      add(m, new THREE.CylinderGeometry(0.27, 0.27, 0.012, 24), s * 0.156, 0, 0, [0, 0, Math.PI / 2]);
      ring(m, 0x3b2415, 0.29, 0.014, s * 0.14, 0, 0, [0, Math.PI / 2, 0]);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU, b = ((i + 0.5) / 10) * TAU, c = ((i + 1) / 10) * TAU;
      const p = (s, t) => [s * 0.14, Math.sin(t) * 0.3, Math.cos(t) * 0.3];
      rod(m, 0xeadfc8, 0.005, 0.005, p(-1, a), p(1, b), M.plain, 4);
      rod(m, 0xeadfc8, 0.005, 0.005, p(1, b), p(-1, c), M.plain, 4);
    }
    rod(m, 0x26221d, 0.014, 0.014, [0.12, 0.27, -0.08], [0.16, 0.5, -0.26], M.plain, 5);
  },
  tokmak(m) {
    rod(m, 0x6b4426, 0.011, 0.014, [0, 0, -0.05], [0, 0, 0.27]);
    ball(m, 0x54341c, 0.035, 0, 0, 0.29);
  },
  cubuk(m) { rod(m, 0xc8a66b, 0.006, 0.004, [0, 0, -0.05], [0, 0, 0.36], M.plain, 5); },
  /** Mouthpiece at the origin, the bell ahead. */
  zurna(m) {
    rod(m, 0x9a5b2b, 0.013, 0.02, [0, 0, 0.05], [0, 0, 0.36], M.gloss, 10);
    rod(m, 0x9a5b2b, 0.02, 0.058, [0, 0, 0.36], [0, 0, 0.47], M.gloss, 12);
    rod(m, 0xd8c27a, 0.004, 0.006, [0, 0, 0], [0, 0, 0.05], M.steel, 6);
    use(m, 0xd8c27a, M.steel);
    add(m, new THREE.CylinderGeometry(0.024, 0.024, 0.004, 12), 0, 0, 0.03, [Math.PI / 2, 0, 0]);
  },
  /** The bowl at the origin, the long neck towards the player's left (+x). */
  saz(m) {
    use(m, 0x8a4f22, M.gloss);
    add(m, new THREE.SphereGeometry(0.14, 14, 10).scale(1.35, 1, 0.75), 0, 0, 0);
    use(m, 0xd8a867, M.gloss);
    add(m, new THREE.CylinderGeometry(0.128, 0.128, 0.012, 18).scale(1.38, 1, 1), 0, 0, 0.045, [Math.PI / 2, 0, 0]);
    rod(m, 0x4e2c14, 0.016, 0.013, [0.15, 0, 0.045], [0.78, 0, 0.045], M.gloss);
    use(m, 0x2b180b).box(0.08, 0, 0.056, 0.006, 0.07, 0.01);
    for (const y of [-0.012, 0, 0.012]) rod(m, 0xd9dadc, 0.0012, 0.0012, [-0.1, y, 0.066], [0.78, y * 0.6, 0.062], M.steel, 3);
    for (const [x, y] of [[0.8, 0.035], [0.83, -0.035], [0.86, 0.035]]) rod(m, 0x2b180b, 0.006, 0.006, [x, 0, 0.045], [x, y, 0.045], M.plain, 5);
    rod(m, 0x4e2c14, 0.013, 0.012, [0.78, 0, 0.045], [0.88, 0, 0.045]);
  },
  /** An open instrument case with coins and a few notes. */
  case(m) {
    use(m, 0x23272b).box(0, 0.05, 0, 0.95, 0.1, 0.34);
    use(m, 0x7a2230).box(0, 0.095, 0, 0.88, 0.016, 0.28);
    use(m, 0x23272b);
    add(m, new THREE.BoxGeometry(0.95, 0.34, 0.05), 0, 0.24, -0.22, [-0.3, 0, 0]);
    use(m, 0x7a2230);
    add(m, new THREE.BoxGeometry(0.88, 0.28, 0.01), 0, 0.24, -0.19, [-0.3, 0, 0]);
    for (let i = 0; i < 14; i++) {
      use(m, i % 3 ? 0xd9c06a : 0xc7cbd0, M.steel);
      add(m, new THREE.CylinderGeometry(0.013, 0.013, 0.004, 8), Math.sin(i * 2.4) * 0.3, 0.107 + (i % 2) * 0.003, Math.cos(i * 1.7) * 0.1);
    }
    use(m, 0x6d9a7a).box(-0.18, 0.108, 0.03, 0.14, 0.003, 0.06);
    use(m, 0xb98363).box(0.2, 0.109, -0.04, 0.14, 0.003, 0.06);
  },
  melons(m) {
    // Heaped on a cloth: three layers, one cut open on top.
    use(m, 0x3b5f8c).box(0, 0.006, 0, 2.1, 0.012, 1.5);
    const at = [];
    for (let y = 0; y < 3; y++) for (let i = 0; i < 6 - y * 2; i++) for (let k = 0; k < 4 - y; k++) at.push([(i - (5 - y * 2) / 2) * 0.31, 0.16 + y * 0.23, (k - (3 - y) / 2) * 0.31]);
    at.forEach(([x, y, z], i) => {
      ball(m, i % 3 ? 0x2f5a2c : 0x3f7338, 0.155, x, y, z, 0.94, [0, 0.42, 0, 0]);
      for (let k = 0; k < 4; k++) ring(m, 0x1c3a1b, 0.1552, 0.0042, x, y, z, [0, (k * Math.PI) / 4 + i, 0]);
    });
    use(m, 0x9e2b2b, [0, 0.35, 0, 0]);
    add(m, new THREE.CylinderGeometry(0.15, 0.15, 0.012, 18), 0.1, 0.86, 0.1, [0.5, 0, 0]);
    ball(m, 0x2f5a2c, 0.155, 0.1, 0.78, 0.055, 0.8);
  },
  crate(m) {
    for (const [x, z, w, d] of [[0, 0.19, 0.56, 0.02], [0, -0.19, 0.56, 0.02], [0.28, 0, 0.02, 0.4], [-0.28, 0, 0.02, 0.4]]) use(m, 0xa57a45).box(x, 0.06, z, w, 0.08, d).box(x, 0.18, z, w, 0.08, d);
    use(m, 0x8a6236).box(0, 0.015, 0, 0.56, 0.02, 0.4);
  },
  triangle(m) {
    const p = [[-0.22, 0.03, 0], [0.22, 0.03, 0], [0, 0.42, 0]];
    for (let i = 0; i < 3; i++) rod(m, 0xd22a1f, 0.022, 0.022, p[i], p[(i + 1) % 3], [0, 0.3, 0, 0.25], 6);
    use(m, 0x55585a).box(0, 0.012, 0, 0.36, 0.024, 0.14);
  },
  balloons(m) {
    const c = [0xe24b4b, 0xf4f1ea, 0xf2c14e, 0x4d8fd1, 0xf4f1ea, 0xd15b8f, 0x5fb27a];
    c.forEach((hex, i) => {
      const a = i * 2.4, r = i ? 0.24 : 0;
      const at = [Math.sin(a) * r, 1.05 + (i % 3) * 0.2, Math.cos(a) * r];
      ball(m, hex, 0.15, ...at, 1.18, [0, 0.22, 0, 0]);
      rod(m, 0xdadada, 0.002, 0.002, [0, 0, 0], [at[0], at[1] - 0.16, at[2]], M.plain, 3);
    });
  },
  /** A bow and flowers for a bonnet. */
  bow(m) {
    for (const s of [-1, 1]) {
      use(m, 0xc02636, M.gloss);
      add(m, new THREE.SphereGeometry(0.14, 10, 6).scale(1.2, 0.35, 0.6), s * 0.15, 0.05, 0);
      add(m, new THREE.BoxGeometry(0.09, 0.01, 0.6), s * 0.14, 0.02, 0.3, [0.05, s * 0.35, 0]);
    }
    for (let i = 0; i < 9; i++) ball(m, i % 2 ? 0xf6f0ec : 0xe8a0b0, 0.05, Math.sin(i * 0.7) * 0.12, 0.1 + (i % 3) * 0.02, Math.cos(i * 0.7) * 0.12);
  },
  bench(m) {
    use(m, 0x6b4a2c).box(0, 0.21, 0, 0.3, 0.035, 0.3);
    for (const x of [-0.12, 0.12]) for (const z of [-0.12, 0.12]) rod(m, 0x54381f, 0.014, 0.012, [x, 0, z], [x, 0.2, z]);
  },
  scooterbag(m) { use(m, 0x365f8a).box(0, 0.15, 0, 0.3, 0.3, 0.16); use(m, 0xe3b33c).box(0, 0.12, 0.085, 0.22, 0.14, 0.02); },
};

const e = new THREE.Euler();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const one = new THREE.Vector3();
const M4 = new THREE.Matrix4();

/** A thing on the ground or on somebody. */
export class Prop {
  constructor(kind, x = 0, y = 0, z = 0, heading = 0) {
    material ??= propMaterial({ key: 'street', side: THREE.DoubleSide });
    if (!shapes.has(kind)) {
      const m = new Mesher({ extra: true });
      SHAPES[kind](m);
      shapes.set(kind, m.build());
    }
    this.kind = kind;
    this.mesh = new THREE.Mesh(shapes.get(kind), material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.name = `street:${kind}`;
    this.at(x, y, z, heading);
    G.scene.add(this.mesh);
  }
  get pos() {
    return this.mesh.position;
  }
  at(x, y, z, heading = this.mesh.rotation.y) {
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(0, heading, 0);
    return this;
  }
  /** On somebody: `at` in his own frame (left, up, ahead), turned by `turn`; with `bone` on that joint instead, `at` from there. */
  wear(ped, at, turn = [0, 0, 0], bone = null) {
    this.on = ped && { ped, at, turn, bone };
    return this;
  }
  /** After the people have been placed. */
  follow() {
    const o = this.on;
    if (!o) return;
    const { ped, at, turn, bone } = o;
    this.mesh.visible = ped.body.shown && !ped.gone;
    if (!this.mesh.visible) return;
    const k = ped.body.scale;
    M4.makeRotationY(ped.heading).setPosition(ped.pos.x, ped.pos.y, ped.pos.z);
    p.set(...at).multiplyScalar(k);
    if (bone) {
      const b = ped.body.joint(bone, one);
      q.setFromRotationMatrix(M4);
      p.applyQuaternion(q).add(b);
    } else p.applyMatrix4(M4);
    q.setFromRotationMatrix(M4).multiply(ROT.setFromEuler(e.set(...turn, 'YXZ')));
    this.mesh.position.copy(p);
    this.mesh.quaternion.copy(q);
    this.mesh.scale.setScalar(this.on.size ?? 1);
  }
  remove() {
    this.mesh.removeFromParent();
    this.gone = true;
  }
}
const ROT = new THREE.Quaternion();
