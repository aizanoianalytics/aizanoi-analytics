/**
 * Everything that stands around in thousands (trees, balconies, lamps, parked cars). Positions are kept per 60 m tile;
 * one instanced mesh per kind and level of detail is refilled from the tiles in sight.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { rear } from './mirror.js';
import { Store, inBox, pack, spare } from './instances.js';
import { hidden, survey, unhide } from './seen.js';

const T = 60;
const sphere = new THREE.Sphere();
const frustum = new THREE.Frustum();
const mat = new THREE.Matrix4();
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
/** Beyond this nothing of the field is worth a place in the coarse shadow map. */
const SHADE = 165;
/** Too thin or small to leave a mark of its own in the coarse shadow map (22 cm a texel). */
const TINY = 0.95;

/** The sharp map takes the first of them, the coarse one all. */
function pick(renderer, object, camera, shadowCamera, geometry) {
  const sharp = shadowCamera === G.sky.sun.shadow.camera;
  object.count = sharp ? object.userData.near : object.userData.all;
  // Every second leaf is enough for the coarse one.
  if (!sharp && object.userData.thin) geometry.setDrawRange(0, object.userData.thin);
}
function around(t) {
  sphere.center.set(t.x, t.middle, t.z);
  sphere.radius = T * 0.75 + 12 + t.tall;
}
function sizeOf(g) {
  if (!g.boundingSphere) g.computeBoundingSphere();
  return g.boundingSphere.center.length() + g.boundingSphere.radius;
}

const sizeOfKind = (k) => Math.max(...k.lods.map((l) => sizeOf(l.geometry)));
/** Metres one may walk before it is asked again what there is to see. */
const STEP = 2.2;

export class Field {
  constructor(scene) {
    this.scene = scene;
    this.kinds = new Map();
    /** What throws shadows is drawn by meshes of its own, so that each picture gets no more than it needs: they only show
     *  while the shadow maps are drawn, and hold first what lies in the sharp map, then the rest for the coarse one. */
    this.casters = new THREE.Group();
    this.casters.name = 'casters';
    this.casters.visible = false;
    scene.add(this.casters);
    this.light = new THREE.Vector3();
    this.stale = true;
    this.hook();
    this.found = [];
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.dir = new THREE.Vector3();
    this.left = {};
    this.right = {};
    this.group = new THREE.Group();
    this.group.name = 'field';
    scene.add(this.group);
  }

  /** lods: [{geometry, material, near, far, cast}] ; several entries of one distance band draw several materials.
   *  With `each` the band is chosen for every single thing, not for its whole tile: needed for bands narrower than a tile. */
  define(name, lods, each = false) {
    this.kinds.set(name, { name, each, tiles: new Map(), reach: Math.max(...lods.map((l) => l.far ?? 250)), lods: lods.map((l) => ({ near: 0, far: 250, cast: false, receive: true, ...l, mesh: null, shade: null, drawn: [] })) });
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
    if (!t) k.tiles.set(key, (t = new Store({ x: (Math.floor((x + 8000) / T) + 0.5) * T - 8000, z: (Math.floor((z + 8000) / T) + 0.5) * T - 8000, y, key })));
    mat.compose(p.set(x, y, z), q.setFromEuler(e.set(ax, ry, az, 'YXZ')), s.set(sx, sy, sz));
    t.add(mat.elements, color);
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

  /** Everything is in its place: gives back the room kept for more. */
  settle() {
    for (const k of this.kinds.values()) pack([...k.tiles.values()]);
    spare();
  }

  hook() {
    const map = G.renderer?.shadowMap;
    if (!map) return;
    const draw = map.render;
    map.render = (lights, scene, camera) => {
      if (scene !== this.scene || !lights.length || (!map.autoUpdate && !map.needsUpdate)) return unhide(), draw.call(map, lights, scene, camera);
      const far = G.sky.far.shadow.needsUpdate;
      if (this.stale || far || this.light.dot(G.sky.lightDir) < 0.9998) this.shade(far);
      unhide();
      this.casters.visible = true;
      draw.call(map, lights, scene, camera);
      this.casters.visible = false;
    };
  }

  /** Fills the meshes that throw the shadows; `far`: the coarse map is due as well. */
  shade(far) {
    const { sun, lightDir } = G.sky;
    const cam = sun.shadow.camera;
    this.stale = false;
    this.light.copy(lightDir);
    // As the sharp map sees it; the picture may run on for a few metres before this is asked again.
    mat.lookAt(sun.position, sun.target.position, cam.up).invert();
    const e = mat.elements;
    const { x, y, z } = sun.position;
    const box = { ax: e[0], ay: e[4], az: e[8], bx: e[1], by: e[5], bz: e[9], u: 0, v: 0, r: sun.userData.size + 8 };
    box.u = box.ax * x + box.ay * y + box.az * z;
    box.v = box.bx * x + box.by * y + box.bz * z;
    const quick = { ...box, r: box.r + T * 0.75 + 6 };
    const eye = G.focus ?? G.camera.position;
    for (const k of this.kinds.values()) {
      if (!k.lods.some((l) => l.cast)) continue;
      for (const l of k.lods) {
        if (!l.cast) continue;
        l.size ??= sizeOf(l.geometry);
        const near = [], rest = [];
        for (const t of this.around(k, Math.min(l.far, SHADE) + T)) {
          const dist = Math.hypot(t.x - eye.x, t.z - eye.z);
          const some = inBox(quick, t.x, t.middle, t.z, t.tall);
          if (dist - T * 0.71 > Math.min(l.far, SHADE) || (!some && !far)) continue;
          for (let i = 0; i < t.n; i++) {
            const o = i * 16, m = t.m;
            if (m[o + 5] === 0) continue;
            const d = Math.hypot(m[o + 12] - eye.x, m[o + 14] - eye.z);
            if (d < l.near || d >= Math.min(l.far, SHADE)) continue;
            if (some && inBox(box, m[o + 12], m[o + 13], m[o + 14], l.size * Math.max(m[o + 5], 1))) near.push(t, i);
            else if (far && l.size > TINY) rest.push(t, i);
          }
        }
        const n = near.length / 2, all = n + rest.length / 2;
        const mesh = this.room(k, l, all, true);
        if (!mesh) continue;
        mesh.userData.near = n;
        mesh.userData.all = l.size > TINY ? all : 0;
        near.forEach((t, j) => j % 2 || t.copy(near[j + 1], mesh, j / 2));
        rest.forEach((t, j) => j % 2 || t.copy(rest[j + 1], mesh, n + j / 2));
      }
    }
  }

  update() {
    const c = G.camera;
    const d = c.getWorldDirection(p);
    if (!this.dirty && this.at.distanceToSquared(c.position) < STEP ** 2 && d.dot(this.dir) > 0.992) return;
    this.at.copy(c.position);
    this.dir.copy(d);
    this.stale = true;
    survey(c, STEP + 0.2);
    frustum.setFromProjectionMatrix(mat.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    // The two sides of the picture, let out by as much as one may turn before this is asked again.
    for (const [side, plane] of [[this.left, frustum.planes[1]], [this.right, frustum.planes[0]]]) Object.assign(side, { x: plane.normal.x, z: plane.normal.z, c: plane.constant + plane.normal.y * c.position.y });
    // Whoever looks steeply up or down, or into a mirror, has the sides of his picture elsewhere.
    this.level = Math.abs(d.y) < 0.55 && !rear.on;
    const scale = { lowest: 0.45, low: 0.6, medium: 0.85, high: 1, ultra: 1.35 }[G.settings.quality] ?? 1;
    for (const k of this.kinds.values()) this.fill(k, scale);
    this.dirty = false;
  }

  /** Whether thing `i` of a tile, about `size` large, can be left out: beside the picture or behind the houses. */
  gone(t, i, size, dist) {
    const o = i * 16, { m } = t;
    const x = m[o + 12], y = m[o + 13], z = m[o + 14];
    const r = size * Math.max(m[o + 5], Math.hypot(m[o], m[o + 2]));
    if (this.level && dist > 9) {
      const slack = r + 3.5 + dist * 0.15, { left, right } = this;
      if (left.x * x + left.z * z + left.c < -slack || right.x * x + right.z * z + right.c < -slack) return true;
    }
    return dist > 20 && hidden(x, z, r, y + r);
  }

  /** Tiles of a kind that may lie within `r` metres of the camera; good until it is asked again. */
  around(k, r) {
    const n = Math.ceil(r / T) + 1;
    if ((2 * n + 1) ** 2 > k.tiles.size) return k.tiles.values();
    const out = this.found;
    out.length = 0;
    const ci = Math.floor((this.at.x + 8000) / T);
    const cj = Math.floor((this.at.z + 8000) / T);
    for (let i = ci - n; i <= ci + n; i++)
      for (let j = cj - n; j <= cj + n; j++) {
        const t = k.tiles.get(i * 1000 + j);
        if (t) out.push(t);
      }
    return out;
  }

  /** Like `fill`, for kinds whose level is chosen thing by thing. `fixed` counts for both ends of a band here. */
  fillEach(k, scale) {
    const cam = this.at;
    const lists = k.lods.map(() => []);
    for (const t of this.around(k, k.reach * Math.max(scale, 1))) {
      const dist = Math.hypot(t.x - cam.x, t.z - cam.z);
      around(t);
      const seen = dist < T * 1.1 || frustum.intersectsSphere(sphere) || rear.sees(sphere);
      if (!seen) continue;
      for (let i = 0; i < t.n; i++) {
        if (t.m[i * 16 + 5] === 0) continue; // hidden
        const d = Math.hypot(t.m[i * 16 + 12] - cam.x, t.m[i * 16 + 14] - cam.z);
        let out;
        for (let j = 0; j < k.lods.length; j++) {
          const l = k.lods[j];
          if (d >= l.near && d < l.far * (l.fixed ? 1 : scale) && !(out ??= this.gone(t, i, (k.size ??= sizeOfKind(k)), d))) lists[j].push(t, i);
        }
      }
    }
    k.lods.forEach((l, j) => {
      const list = lists[j];
      const m = this.room(k, l, list.length / 2);
      if (!m) return;
      for (let n = 0; n < list.length; n += 2) list[n].copy(list[n + 1], m, n / 2);
    });
  }

  /** The mesh of a level with room for `n` things, marked for upload; null when there is nothing to draw. `shade`: the one
   *  for the shadow maps. */
  room(k, l, n, shade = false) {
    const which = shade ? 'shade' : 'mesh';
    if (!l[which] || l[which].instanceMatrix.count < n) {
      if (!n) return null;
      l[which]?.dispose();
      l[which]?.removeFromParent();
      const m = (l[which] = new THREE.InstancedMesh(l.geometry, l.material, Math.ceil(n * 1.3) + 8));
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.castShadow = shade;
      m.receiveShadow = l.receive;
      m.name = k.name;
      if (shade) {
        if (l.depth) m.customDepthMaterial = l.depth;
        m.onBeforeShadow = pick;
        if (l.thin) m.onAfterShadow = () => l.geometry.setDrawRange(0, Infinity);
        m.userData.thin = l.thin;
      }
      (shade ? this.casters : this.group).add(m);
    }
    const m = l[which];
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
    const size = (k.size ??= sizeOfKind(k));
    for (const t of this.around(k, k.reach * Math.max(scale, 1))) {
      const dist = Math.hypot(t.x - cam.x, t.z - cam.z);
      const close = dist < T * 1.1;
      around(t);
      if (!close && !frustum.intersectsSphere(sphere) && !rear.sees(sphere)) continue;
      let some = null;
      for (let j = 0; j < k.lods.length; j++) {
        const l = k.lods[j];
        const far = l.limit ? l.limit() : l.fixed ? l.far : l.far * scale;
        if (dist < (l.near ? l.near * scale : 0) || dist >= far) continue;
        some ??= this.some(t, size, cam);
        for (let q = 0; q < some.length; q++) lists[j].push(t, some[q]);
      }
    }
    k.lods.forEach((l, j) => {
      const list = lists[j];
      const { drawn } = l;
      let same = !this.dirty && drawn.length === list.length;
      for (let q = 0; same && q < list.length; q++) same = drawn[q] === list[q];
      if (same) return;
      l.drawn = list;
      const m = this.room(k, l, list.length / 2);
      if (!m) return;
      for (let n = 0; n < list.length; n += 2) list[n].copy(list[n + 1], m, n / 2);
    });
  }

  /** What of a tile is worth drawing. */
  some(t, size, cam) {
    const out = [];
    for (let i = 0; i < t.n; i++) {
      const o = i * 16;
      if (t.m[o + 5] !== 0 && !this.gone(t, i, size, Math.hypot(t.m[o + 12] - cam.x, t.m[o + 14] - cam.z))) out.push(i);
    }
    return out;
  }
}
