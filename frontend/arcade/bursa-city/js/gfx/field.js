/**
 * Everything that stands around in thousands (trees, balconies, lamps, parked cars). Positions are kept per 60 m tile;
 * one instanced mesh per kind and level of detail is refilled from the tiles in sight.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { rear } from './mirror.js';

const T = 60;
const sphere = new THREE.Sphere(new THREE.Vector3(), T * 0.75 + 12);
const frustum = new THREE.Frustum();
const mat = new THREE.Matrix4();
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s = new THREE.Vector3();

export class Field {
  constructor(scene) {
    this.scene = scene;
    this.kinds = new Map();
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.dir = new THREE.Vector3();
    this.group = new THREE.Group();
    this.group.name = 'field';
    scene.add(this.group);
  }

  /** lods: [{geometry, material, near, far, cast}] ; several entries of one distance band draw several materials.
   *  With `each` the band is chosen for every single thing, not for its whole tile: needed for bands narrower than a tile. */
  define(name, lods, each = false) {
    this.kinds.set(name, { name, each, tiles: new Map(), reach: Math.max(...lods.map((l) => l.far ?? 250)), lods: lods.map((l) => ({ near: 0, far: 250, cast: false, receive: true, ...l, mesh: null, key: '' })) });
    return this;
  }
  has(name) {
    return this.kinds.has(name);
  }

  /** Returns a handle for `hide`. Colour is 0..1 rgb; `ax`/`az` tilt. */
  add(name, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, color = null, ax = 0, az = 0) {
    const k = this.kinds.get(name);
    if (!k) throw new Error(`no field kind ${name}`);
    const key = Math.floor((x + 8000) / T) * 1000 + Math.floor((z + 8000) / T);
    let t = k.tiles.get(key);
    if (!t) k.tiles.set(key, (t = { x: (Math.floor((x + 8000) / T) + 0.5) * T - 8000, z: (Math.floor((z + 8000) / T) + 0.5) * T - 8000, y, m: [], c: [], n: 0 }));
    mat.compose(p.set(x, y, z), q.setFromEuler(e.set(ax, ry, az, 'YXZ')), s.set(sx, sy, sz));
    t.m.push(...mat.elements);
    t.c.push(...(color ?? [1, 1, 1]));
    t.n++;
    this.dirty = true;
    return { t, i: t.n - 1 };
  }
  hidden({ t, i }) {
    return !t.m[i * 16 + 5];
  }

  hide({ t, i }) {
    t.m.fill(0, i * 16, i * 16 + 15);
    this.at.x = 1e9;
    this.dirty = true;
  }

  update() {
    const c = G.camera;
    const d = c.getWorldDirection(p);
    if (!this.dirty && this.at.distanceToSquared(c.position) < 20 && d.dot(this.dir) > 0.992) return;
    this.at.copy(c.position);
    this.dir.copy(d);
    frustum.setFromProjectionMatrix(mat.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    const scale = { lowest: 0.45, low: 0.6, medium: 0.85, high: 1, ultra: 1.35 }[G.settings.quality] ?? 1;
    for (const k of this.kinds.values()) this.fill(k, scale);
    this.dirty = false;
  }

  /** Tiles of a kind that may lie within `r` metres of the camera. */
  around(k, r) {
    const n = Math.ceil(r / T) + 1;
    if ((2 * n + 1) ** 2 > k.tiles.size) return k.tiles;
    const out = [];
    const ci = Math.floor((this.at.x + 8000) / T);
    const cj = Math.floor((this.at.z + 8000) / T);
    for (let i = ci - n; i <= ci + n; i++)
      for (let j = cj - n; j <= cj + n; j++) {
        const t = k.tiles.get(i * 1000 + j);
        if (t) out.push([i * 1000 + j, t]);
      }
    return out;
  }

  /** Like `fill`, for kinds whose level is chosen thing by thing. `fixed` counts for both ends of a band here. */
  fillEach(k, scale) {
    const cam = this.at;
    const lists = k.lods.map(() => []);
    for (const [, t] of this.around(k, k.reach * Math.max(scale, 1))) {
      const dist = Math.hypot(t.x - cam.x, t.z - cam.z);
      sphere.center.set(t.x, t.y, t.z);
      const seen = dist < T * 1.1 || frustum.intersectsSphere(sphere) || rear.sees(sphere);
      if (!seen && dist > 110) continue;
      for (let i = 0; i < t.n; i++) {
        if (t.m[i * 16 + 5] === 0) continue; // hidden
        const d = Math.hypot(t.m[i * 16 + 12] - cam.x, t.m[i * 16 + 14] - cam.z);
        k.lods.forEach((l, j) => {
          const f = l.fixed ? 1 : scale;
          if (d >= l.near && d < l.far * f && (seen || l.cast)) lists[j].push(t, i);
        });
      }
    }
    k.lods.forEach((l, j) => {
      const list = lists[j];
      const m = this.room(k, l, list.length / 2);
      if (!m) return;
      const a = m.instanceMatrix.array, c = m.instanceColor.array;
      for (let n = 0; n < list.length; n += 2) {
        const t = list[n], i = list[n + 1], o = n / 2;
        for (let v = 0; v < 16; v++) a[o * 16 + v] = t.m[i * 16 + v];
        for (let v = 0; v < 3; v++) c[o * 3 + v] = t.c[i * 3 + v];
      }
    });
  }

  /** The mesh of a level with room for `n` things, marked for upload; null when there is nothing to draw. */
  room(k, l, n) {
    if (!l.mesh || l.mesh.instanceMatrix.count < n) {
      if (!n) return null;
      l.mesh?.dispose();
      l.mesh?.removeFromParent();
      const m = (l.mesh = new THREE.InstancedMesh(l.geometry, l.material, Math.ceil(n * 1.3) + 8));
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = l.cast;
      m.receiveShadow = l.receive;
      m.name = k.name;
      if (l.depth) m.customDepthMaterial = l.depth;
      this.group.add(m);
    }
    const m = l.mesh;
    m.count = n;
    m.visible = n > 0;
    if (!n) return null;
    for (const [a, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * w);
      a.needsUpdate = true;
    }
    return m;
  }

  fill(k, scale) {
    if (k.each) return this.fillEach(k, scale);
    const cam = this.at;
    const lists = k.lods.map(() => []);
    for (const [key, t] of this.around(k, k.reach * Math.max(scale, 1))) {
      const dist = Math.hypot(t.x - cam.x, t.z - cam.z);
      const close = dist < T * 1.1;
      sphere.center.set(t.x, t.y, t.z);
      const seen = close || frustum.intersectsSphere(sphere) || rear.sees(sphere);
      k.lods.forEach((l, i) => {
        const far = l.fixed ? l.far : l.far * scale;
        if (dist < (l.near ? l.near * scale : 0) || dist >= far) return;
        if (seen || (l.cast && dist < 110)) lists[i].push(key);
      });
    }
    k.lods.forEach((l, i) => {
      const list = lists[i];
      const sign = list.join();
      if (sign === l.key && !this.dirty) return;
      l.key = sign;
      let n = 0;
      for (const key of list) n += k.tiles.get(key).n;
      const m = this.room(k, l, n);
      if (!m) return;
      let o = 0;
      for (const key of list) {
        const t = k.tiles.get(key);
        m.instanceMatrix.array.set(t.m, o * 16);
        m.instanceColor.array.set(t.c, o * 3);
        o += t.n;
      }
    });
  }
}
