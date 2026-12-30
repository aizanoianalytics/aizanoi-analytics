/** The mirrors of the car one sits in: one small picture of the street behind, shared by the inner mirror and the two outside. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp } from '../core/g.js';
import { K } from '../veh/models.js';
import { eyeOf } from '../veh/specs.js';

const W = 512;
const H = 128;
/** Every how many frames the picture is renewed; 0: never, the glass then only shows the colour of the haze. */
const EVERY = { lowest: 0, low: 5, medium: 4, high: 3, ultra: 2 };
/** Nothing further off than this is looked up for the mirror. */
const REACH = 190;
/** Too small to be made out in it. */
const SMALL = /^(meadow|clutter_|green_|scenery_)/;

/**
 * Where the models have mirrors, in the frame of the car: middle and size. `out` is the left one, the right one lies opposite.
 * `in` gives way to one of ours; vans and buses (null) have none.
 */
const PLACES = {
  shaheen: { in: [0, 1.29, 0.65, 0.19, 0.05, 0.02], out: [0.83, 0.98, 0.76, 0.16, 0.08, 0.05] },
  kestrel: {},
  taurus: { in: [0, 1.22, 0.45, 0.2, 0.07, 0.07], out: [0.8, 0.96, 0.58, 0.14, 0.1, 0.03] },
  lineo: { in: [0, 1.33, 0.47, 0.3, 0.07, 0.02], out: [0.89, 1.02, 0.67, 0.16, 0.12, 0.04] },
  fluans: { in: [0, 1.32, 0.34, 0.27, 0.08, 0.03], out: [0.78, 1.02, 0.85, 0.2, 0.12, 0.21] },
  fyesta: { out: [0.77, 1.05, 0.59, 0.21, 0.13, 0.19] },
  dobla: { out: [1.01, 1.13, 0.87, 0.1, 0.15, 0.03] },
  clio2: { out: [0.82, 0.97, 0.58, 0.2, 0.1, 0.08] },
  hatch_new: { in: [-0.04, 1.29, 0.27, 0.23, 0.06, 0.04], out: [0.8, 0.95, 0.67, 0.22, 0.13, 0.18] },
  suv: { in: [0, 1.45, 0.36, 0.18, 0.05, 0.07], out: [0.89, 1.2, 0.585, 0.22, 0.13, 0.2] },
  estate: { in: [0, 1.42, 0.47, 0.23, 0.06, 0.03], out: [0.89, 1.17, 0.78, 0.27, 0.15, 0.08] },
  duster: { in: [0, 1.39, 0.43, 0.18, 0.04, 0.07], out: [0.88, 1.12, 0.71, 0.2, 0.12, 0.16] },
  bavyer: { out: [0.86, 0.98, 0.56, 0.22, 0.13, 0.15] },
  merzes: { in: [0, 1.53, 0.47, 0.18, 0.05, 0.07], out: [0.97, 1.25, 0.66, 0.23, 0.13, 0.25] },
  w123: { out: [0.83, 1, 0.68, 0.19, 0.1, 0.04] },
  civik: { out: [0.87, 0.98, 0.73, 0.25, 0.12, 0.13] },
  transa: { in: null, out: [1.18, 1.56, 1.41, 0.35, 0.39, 0.12] },
  minibus: { in: null, out: [1.02, 1.45, 1.48, 0.14, 0.19, 0.04] },
  citybus: { in: null, out: [1.34, 2.23, 4.96, 0.16, 0.59, 0.19] },
  ambulans: { in: null, out: [1.31, 1.36, 2.13, 0.2, 0.31, 0.07] },
  kamyon: { in: null, out: [1.35, 2.3, 3.5, 0.2, 0.65, 0.04] },
  tractor: { in: null },
};

const frustum = new THREE.Frustum();
const m4 = new THREE.Matrix4();

/** Whether something can be seen in the mirrors: whoever leaves out what the camera does not see has to ask here too. */
export const rear = {
  on: false,
  sees(sphere) {
    return rear.on && sphere.center.distanceToSquared(G.camera.position) < (REACH + sphere.radius) ** 2 && frustum.intersectsSphere(sphere);
  },
};

export class Mirrors {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(13.5, W / H, 0.1, 600);
    this.target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.glass = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.target.texture } },
      vertexShader: 'attribute vec4 box; varying vec2 vUv; varying vec4 vBox; void main(){ vUv = uv; vBox = box; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
uniform sampler2D t; varying vec2 vUv; varying vec4 vBox; // place on the glass and its half size, in centimetres
void main(){
  float r = min(vBox.z, vBox.w) * .5;
  vec2 q = abs(vBox.xy) - vBox.zw + r;
  float d = length(max(q, 0.)) - r; // to the edge
  if (d > 0.) discard;
  vec3 c = texture2D(t, vUv).rgb * vec3(.9, .94, .95);
  gl_FragColor = vec4(c * mix(.25, 1., smoothstep(0., .22, -d)), 1.);
}`,
    });
    this.shell = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.made = {};
    this.age = 0;
  }

  /** `v` is the car one sits in, or null. */
  use(v) {
    if (v === this.v) return;
    this.v = v;
    this.group.removeFromParent();
    this.group.clear();
    const on = !!v && !!PLACES[v.id];
    if (on) {
      const [glass, shell] = (this.made[v.id] ??= this.build(v));
      if (glass) this.group.add(new THREE.Mesh(glass, this.glass));
      if (shell) this.group.add(new THREE.Mesh(shell, this.shell));
      v.look.group.add(this.group);
    }
    this.age = 1e9;
    this.has = on && this.group.children.length > 0;
  }

  /** With the camera of this frame. `body`: how the car leans on its springs. */
  aim(body) {
    const { v, camera: c } = this;
    const was = rear.on;
    rear.on = !!this.has && EVERY[G.settings.quality] !== 0;
    // The trees behind come and go with the mirror.
    if (was !== rear.on && G.field) G.field.dirty = true;
    if (!this.has) return;
    this.group.matrix.copy(body);
    this.group.matrixWorldNeedsUpdate = true;
    if (!rear.on) return;
    v.frame(m4).multiply(body);
    c.position.set(0, Math.min(v.height * 0.82, 2.1), -v.length / 2 - 0.12).applyMatrix4(m4);
    c.quaternion.setFromRotationMatrix(m4).multiply(TILT);
    c.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
  }

  /** After the main picture, whose shadows and matrices serve for this one too. */
  render() {
    const r = G.renderer;
    if (!this.has || G.paused) return;
    const every = EVERY[G.settings.quality] ?? 3;
    if (every !== this.every) this.age = 1e9;
    this.every = every;
    if (!every) {
      if (this.age < 1e8) return;
      this.age = 0;
      const old = r.getClearColor(new THREE.Color());
      const alpha = r.getClearAlpha();
      r.setClearColor(G.scene.fog?.color ?? 0x808890, 1);
      r.setRenderTarget(this.target);
      r.clear();
      r.setClearColor(old, alpha);
      return;
    }
    if (++this.age < every) return;
    this.age = 0;
    const { scene } = G;
    const { shadowMap } = r;
    const auto = shadowMap.autoUpdate;
    scene.matrixWorldAutoUpdate = shadowMap.autoUpdate = false;
    const left = [...scene.children, ...(G.field?.group.children ?? [])].filter((o) => o.visible && SMALL.test(o.name));
    for (const o of left) o.visible = false;
    r.setRenderTarget(this.target);
    r.render(scene, this.camera);
    for (const o of left) o.visible = true;
    scene.matrixWorldAutoUpdate = true;
    shadowMap.autoUpdate = auto;
  }

  build(v) {
    const spec = PLACES[v.id];
    const model = v.look.model;
    const seat = G.player.place;
    const [above, ahead] = eyeOf(v);
    const eye = new THREE.Vector3(seat.x, seat.y + above, seat.z + ahead);
    const glass = new Sheets();
    const shell = new Sheets();
    if (spec.in !== null) {
      if (spec.in) clear(model, spec.in);
      const at = hang(model, seat);
      const n = facing(at, eye);
      glass.quad(at, n, 0.25, 0.068, [0.86, 0.14]);
      shell.box(at, n, 0.264, 0.082, 0.026);
      shell.stem(at.clone().addScaledVector(n, -0.02), at.clone().add(new THREE.Vector3(-0.01, 0.07, 0.09)));
    }
    if (spec.out)
      for (const side of [1, -1]) {
        const [x, y, z, w, h, d] = spec.out;
        const at = new THREE.Vector3(x * side, y, z);
        const n = facing(at, eye);
        // Just in front of what the model has there.
        const front = reach(model, at, [w, h, d], n) + 0.003;
        at.addScaledVector(n, front);
        // Tall ones are bent: they show more to the side.
        const part = clamp(((w / h) * H) / W, 0.16, 0.5);
        glass.quad(at, n, w * 0.86, h * 0.86, side > 0 ? [0.5 + part, 0.5] : [0.5, 0.5 - part]);
      }
    return [glass.geometry(), shell.geometry()];
  }
}

const TILT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.035);

/** Half way between the driver's eye and straight back: so a mirror is turned. */
function facing(at, eye) {
  return eye.clone().sub(at).normalize().add(new THREE.Vector3(0, 0, -1)).normalize();
}

/** How far the model comes out of the middle of a box towards `n`. */
function reach(model, at, size, n) {
  const { position } = model.geometry.attributes;
  const p = new THREE.Vector3();
  let far = 0;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).sub(at);
    if (Math.abs(p.x) < size[0] / 2 + 0.01 && Math.abs(p.y) < size[1] / 2 + 0.01 && Math.abs(p.z) < size[2] / 2 + 0.01) far = Math.max(far, p.dot(n));
  }
  return far;
}

/** Takes away what the model has for an inner mirror: a blank slab. */
function clear(model, [x, y, z, w, h, d]) {
  const { index, attributes } = model.geometry;
  const p = new THREE.Vector3();
  const box = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(w + 0.02, h + 0.02, d + 0.02));
  for (let i = 0; i < index.count; i += 3) {
    if (![0, 1, 2].every((k) => box.containsPoint(p.fromBufferAttribute(attributes.position, index.array[i + k])))) continue;
    index.array[i + 1] = index.array[i + 2] = index.array[i];
    index.needsUpdate = true;
  }
}

/** The place of the inner mirror: under the roof, a hand behind the windscreen, near enough to the driver to be in the picture. */
function hang(model, seat) {
  const { position, extra } = model.geometry.attributes;
  const idx = model.geometry.index.array;
  const x = seat.x * 0.32;
  const y = seat.y + 0.76;
  const ray = new THREE.Ray(new THREE.Vector3(x, y + 0.05, seat.z + 0.1), new THREE.Vector3(0, 0, 1));
  const [a, b, c, hit] = [0, 0, 0, 0].map(() => new THREE.Vector3());
  let z = seat.z + 0.62;
  for (let i = 0; i < idx.length; i += 3) {
    if ((extra.array[idx[i] * 4 + 3] & 63) !== K.glass) continue;
    a.fromBufferAttribute(position, idx[i]);
    b.fromBufferAttribute(position, idx[i + 1]);
    c.fromBufferAttribute(position, idx[i + 2]);
    if (ray.intersectTriangle(a, b, c, false, hit)) z = Math.min(z, hit.z);
  }
  return new THREE.Vector3(x, y, z - 0.09);
}

/** Collects flat pieces that all look towards their own `n`. */
class Sheets {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.box_ = [];
  }

  axes(n) {
    const x = new THREE.Vector3(0, 1, 0).cross(n).normalize();
    return [x, n.clone().cross(x)];
  }

  corners(p, uv, box) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[i].toArray());
      this.uv.push(...uv[i]);
      this.box_.push(...box[i]);
    }
  }

  /** `u`: what the left and the right edge show, seen by the driver. */
  quad(at, n, w, h, [l, r]) {
    const [x, y] = this.axes(n);
    const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    this.corners(
      p.map(([a, b]) => at.clone().addScaledVector(x, (a * w) / 2).addScaledVector(y, (b * h) / 2)),
      p.map(([a, b]) => [a < 0 ? l : r, (b + 1) / 2]),
      p.map(([a, b]) => [a * w * 50, b * h * 50, w * 50, h * 50]),
    );
  }

  /** The housing: a flat box behind the glass, narrower at its back. */
  box(at, n, w, h, d) {
    const [x, y] = this.axes(n);
    const ring = (k, back) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
      at.clone().addScaledVector(x, (a * w * k) / 2).addScaledVector(y, (b * h * k) / 2).addScaledVector(n, back));
    const f = ring(1, -0.002);
    const b = ring(0.86, -d);
    const none = [0, 0, 0, 0].map(() => [0, 0, 0, 0]);
    this.corners(f, none, none);
    for (let i = 0; i < 4; i++) {
      const o = (i + 1) % 4;
      this.corners([b[i], b[o], f[o], f[i]], none, none);
    }
    this.corners([b[1], b[0], b[3], b[2]], none, none);
  }

  stem(a, b) {
    const none = [0, 0, 0, 0].map(() => [0, 0, 0, 0]);
    const off = [[-0.008, -0.008], [0.008, -0.008], [0.008, 0.008], [-0.008, 0.008]];
    const ring = (p) => off.map(([x, y]) => p.clone().add(new THREE.Vector3(x, y, 0)));
    const [f, g] = [ring(a), ring(b)];
    for (let i = 0; i < 4; i++) {
      const o = (i + 1) % 4;
      this.corners([g[o], g[i], f[i], f[o]], none, none);
    }
  }

  geometry() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('box', new THREE.Float32BufferAttribute(this.box_, 4));
    g.computeVertexNormals();
    return g;
  }
}
