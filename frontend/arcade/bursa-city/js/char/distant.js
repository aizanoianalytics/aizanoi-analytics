/**
 * The people further down the street: a body of ninety triangles for each, all of them in one draw call, walking along the
 * pavement graph for next to nothing. Whoever comes near turns into a real passer-by in the same clothes, and a passer-by
 * who has gone far turns into one of these, so the street has people as far as one can see and nobody pops up in it.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, pick, rnd } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { Bodies } from './rig.js';
import { closet, dress } from './wardrobe.js';

const COUNT = { lowest: 0, low: 18, medium: 36, high: 64, ultra: 96 };
const CAP = 96;
/** Real people are near, these are far: metres from the eye. */
export const TURN = 58;
const BACK = 74;
const REACH = 165;

/** One body: feet at 0, 1.75 m high, looking along +z. part: 0 skin, 1 top, 2 legs, 3 hair, 4 shoes. */
function figure() {
  const pos = [];
  const nor = [];
  const part = [];
  const swing = [];
  const box = (x, y, z, w, h, d, p, s = 0, pivot = 0, taper = 1) => {
    const c = (sx, sy, sz) => [x + (sx * w * (sy > 0 ? 1 : taper)) / 2, y + (sy * h) / 2, z + (sz * d * (sy > 0 ? 1 : taper)) / 2];
    for (const [n, a, b] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
      const v = (i, j) => c(n[0] + a[0] * i + b[0] * j, n[1] + a[1] * i + b[1] * j, n[2] + a[2] * i + b[2] * j);
      const q = [v(-1, -1), v(1, -1), v(1, 1), v(-1, 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(...q[k]);
        nor.push(...n);
        part.push(p);
        swing.push(s, pivot);
      }
    }
  };
  for (const s of [-1, 1]) {
    box(s * 0.09, 0.5, 0, 0.15, 0.82, 0.16, 2, s, 0.9, 0.72);
    box(s * 0.09, 0.05, 0.04, 0.1, 0.1, 0.25, 4, s, 0.9);
    box(s * 0.235, 1.17, 0, 0.1, 0.56, 0.11, 1, -s * 0.8, 1.42, 0.8);
    box(s * 0.235, 0.85, 0, 0.075, 0.13, 0.08, 0, -s * 0.8, 1.42);
  }
  box(0, 1.16, 0, 0.4, 0.58, 0.22, 1, 0, 0, 0.84);
  box(0, 1.48, 0.01, 0.1, 0.1, 0.1, 0);
  // The head: two blocks with the corners off, the hair behind and above the face.
  box(0, 1.61, 0.012, 0.145, 0.2, 0.17, 0, 0, 0, 0.8);
  box(0, 1.665, -0.018, 0.17, 0.16, 0.19, 3, 0, 0, 0.94);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('swing', new THREE.Float32BufferAttribute(swing, 2));
  return g;
}

const colour = (key, by) => (key ? key.map((c, i) => clamp(c * (by?.[i] ?? 1), 0.004, 0.85)) : [0.08, 0.08, 0.1]);
const HAIR = [[0.012, 0.009, 0.007], [0.03, 0.016, 0.009], [0.055, 0.03, 0.014], [0.012, 0.012, 0.013]];

export class Distant {
  constructor(peds) {
    this.peds = peds;
    this.list = [];
    this.wait = 0;
    const g = figure();
    this.tops = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.legs = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.hair = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2).setUsage(THREE.DynamicDrawUsage);
    for (const [n, a] of [['dTop', this.tops], ['dLegs', this.legs], ['dHair', this.hair], ['dGait', this.gait]]) g.setAttribute(n, a);
    const material = patch(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }), {
      key: 'distant',
      vertex: 'attribute float part; attribute vec2 swing; attribute vec3 dTop, dLegs, dHair; attribute vec2 dGait; varying vec3 vCloth;',
      fragment: 'varying vec3 vCloth;',
      vs: {
        begin_vertex: /* glsl */ `
vCloth = part < .5 ? vec3(.46, .25, .16) : part < 1.5 ? dTop : part < 2.5 ? dLegs : part < 3.5 ? dHair : vec3(.02);
if (swing.x != 0.) {
  float a = sin(dGait.x) * swing.x * dGait.y;
  vec2 q = transformed.yz - vec2(swing.y, 0.);
  float s = sin(a), c = cos(a);
  // The knee gives as the leg comes forward.
  if (part > 1.5 && transformed.y < .5) q.y -= max(0., cos(dGait.x) * sign(swing.x)) * dGait.y * (.5 - transformed.y) * .8;
  transformed.yz = vec2(q.x * c + q.y * s, q.y * c - q.x * s) + vec2(swing.y, 0.);
}`,
      },
      fs: { map_fragment: 'diffuseColor.rgb = vCloth;' },
    });
    const m = (this.mesh = new THREE.InstancedMesh(g, material, CAP));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.name = 'people:far';
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.count = 0;
    m.visible = false;
    G.scene.add(m);
  }

  get target() {
    const n = COUNT[G.settings.quality] ?? 36;
    const p = this.peds;
    // As many as the hour, the weather and the place leave of the crowd.
    return Math.min(CAP, Math.round((n * p.target) / Math.max(1, p.most)));
  }

  /** Clothes and body, as the real one will have them. */
  look(model) {
    const kind = Bodies[model];
    const layer = Math.floor(Math.random() * kind.layers);
    const { sky } = G;
    return { model, layer, dress: dress(model, kind.keys?.[layer], closet({ month: sky.month, snow: sky.snow, rain: sky.now.rain, hour: sky.hour }, /old/.test(model))) };
  }
  add(at, to, look, x, z, speed) {
    const nav = G.nav;
    if (this.list.length >= CAP) return null;
    const q = { at, to, look, x, z, y: nav.NY[at], h: 0, side: rnd(-0.5, 0.5), v: speed ?? rnd(1.1, 1.5) * (/old/.test(look.model) ? 0.75 : 1), phase: rnd(0, 6), i: 0, hold: 0, owed: 0 };
    this.list.push(q);
    this.paint = true;
    return q;
  }
  /** A real one goes on as one of these. */
  take(ped) {
    const nav = G.nav;
    if (!Bodies[ped.who] || !nav.closestNodes(ped.pos.x, ped.pos.z, 14, -1, 1)) return false;
    const n = nav.candIdx[0];
    if (Math.abs(nav.NY[n] - ped.pos.y) > 1) return false;
    const q = this.add(n, n, { model: ped.who, layer: ped.body.layer, dress: ped.body.dress, name: ped.name, worn: ped.body.worn, girth: ped.body.girth, scale: ped.body.scale }, ped.pos.x, ped.pos.z, Math.max(1, ped.speed));
    if (!q) return false;
    Object.assign(q, { y: ped.pos.y, h: ped.heading, side: 0 });
    ped.toFar = true;
    return true;
  }

  /** Where to at a node: on along the pavement, over a street at a zebra only, back at the end of it. */
  turn(q) {
    const nav = G.nav;
    const { NX, NZ, off, to, edgeFlag } = nav;
    const u = q.to;
    const [fx, fz] = [Math.sin(q.h), Math.cos(q.h)];
    let best = -1;
    let sum = 0;
    for (let e = off[u]; e < off[u + 1]; e++) {
      const v = to[e];
      if (edgeFlag[e] === 2 || v === q.at) continue;
      const dx = NX[v] - NX[u];
      const dz = NZ[v] - NZ[u];
      const d = Math.hypot(dx, dz) || 1;
      if (d > 90) continue;
      const w = edgeFlag[e] === 1 ? 0.12 : Math.max(0.05, 0.5 + (dx * fx + dz * fz) / d);
      sum += w;
      if (Math.random() * sum < w) best = v;
    }
    const back = q.at;
    q.at = u;
    q.to = best >= 0 ? best : back;
    if (q.to === u) q.dead = true;
  }

  /** Four times a second: who comes, who goes, who becomes a real one. */
  manage(eye, first) {
    const nav = G.nav;
    const { peds } = this;
    const want = this.target;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const q = this.list[i];
      const d = Math.hypot(q.x - eye.x, q.z - eye.z);
      if (d < (peds.near ? TURN : 44)) {
        const seen = peds.sees({ x: q.x, y: q.y, z: q.z });
        // Behind the back there is no need of him; before the eyes he stays, as a body that stands a closer look.
        if (seen || peds.crowd.length < peds.target) {
          if (peds.crowd.length > peds.target + 6 && d > 40) continue;
          this.real(q);
        }
        this.drop(i);
      } else if (q.dead || d > REACH + 25 || (this.list.length > want + 4 && !peds.sees(q))) this.drop(i);
    }
    let need = want - this.list.length;
    if (need <= 0) return;
    need = first ? need : Math.min(3, need);
    for (let i = 0; i < need * 2 && need > 0; i++) {
      const a = rnd(-Math.PI, Math.PI);
      const r = first ? rnd(TURN + 6, REACH) : rnd(BACK, REACH);
      if (!nav.closestNodes(eye.x + Math.sin(a) * r, eye.z + Math.cos(a) * r, 22, -1, 3)) continue;
      const n = nav.candIdx[Math.floor(Math.random() * 3)] ?? nav.candIdx[0];
      const [x, z] = [nav.NX[n], nav.NZ[n]];
      const d = Math.hypot(x - eye.x, z - eye.z);
      if (d < TURN + 4 || Math.abs(nav.NY[n] - nav.groundY(x, z)) > 0.6 || (!first && d < REACH - 12 && peds.sees({ x, z }))) continue;
      const q = this.add(n, n, this.look(peds.someone(x, z)), x, z);
      if (!q) return;
      q.h = rnd(-3, 3);
      this.turn(q);
      need--;
      // Some go in pairs.
      if (Math.random() < 0.3) {
        const mate = this.add(q.at, q.to, this.look(peds.someone(x + 1, z)), x, z, q.v);
        if (mate) Object.assign(mate, { side: q.side + 0.75, h: q.h, with: q });
      }
    }
  }
  real(q) {
    const { peds } = this;
    const { look } = q;
    const ped = peds.person(q.x, q.z, q.y, { heading: q.h, variant: look.layer, ...(look.scale ? { scale: look.scale } : {}), ...(look.name ? { name: look.name } : {}) }, look.model);
    ped.body.dress = look.dress;
    if (look.worn) ped.body.worn = look.worn;
    if (look.girth !== undefined) ped.body.girth = look.girth;
    ped.speed = q.v;
    ped.wasFar = true;
    peds.street.begin(ped, true);
    peds.stroll(ped);
  }
  drop(i) {
    this.list.splice(i, 1);
    this.paint = true;
  }

  update(dt) {
    const eye = G.camera.position;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.25;
      const jump = !this.last || Math.hypot(eye.x - this.last.x, eye.z - this.last.z) > 60;
      if (jump) this.list.length = 0;
      this.last = { x: eye.x, z: eye.z };
      if (this.target > 0) this.manage(eye, jump);
      else this.list.length = 0;
    }
    const { mesh, list } = this;
    const { NX, NZ, NY } = G.nav;
    const m = mesh.instanceMatrix.array;
    const g = this.gait.array;
    const frame = dt;
    // So far off every second picture does for a step, as long as the pictures come quickly.
    const all = this.paint || frame > 0.024;
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      if (!all && ((i + G.frame) & 1)) {
        q.owed += frame;
        continue;
      }
      dt = frame + q.owed;
      q.owed = 0;
      const gx = NX[q.to] - Math.cos(q.h) * q.side;
      const gz = NZ[q.to] + Math.sin(q.h) * q.side;
      const dx = gx - q.x;
      const dz = gz - q.z;
      const d = Math.hypot(dx, dz);
      const step = q.v * dt;
      if (d < Math.max(0.7, step)) this.turn(q);
      else {
        const h = Math.atan2(dx, dz);
        const turn = Math.atan2(Math.sin(h - q.h), Math.cos(h - q.h));
        q.h += turn * Math.min(1, dt * 5);
        q.x += (dx / d) * step;
        q.z += (dz / d) * step;
        q.y += (NY[q.to] - q.y) * Math.min(1, step / d);
      }
      q.phase += step * 4.4;
      const k = q.look.scale ?? 1;
      const s = Math.sin(q.h) * k;
      const c = Math.cos(q.h) * k;
      const o = i * 16;
      m[o] = c;
      m[o + 1] = 0;
      m[o + 2] = -s;
      m[o + 4] = 0;
      m[o + 5] = k;
      m[o + 6] = 0;
      m[o + 8] = s;
      m[o + 9] = 0;
      m[o + 10] = c;
      m[o + 12] = q.x;
      m[o + 13] = q.y + Math.abs(Math.sin(q.phase)) * 0.025;
      m[o + 14] = q.z;
      m[o + 15] = 1;
      g[i * 2] = q.phase;
      g[i * 2 + 1] = 0.5;
    }
    mesh.count = list.length;
    mesh.visible = list.length > 0;
    if (!list.length) return;
    mesh.instanceMatrix.needsUpdate = true;
    this.gait.needsUpdate = true;
    if (!this.paint) return;
    this.paint = false;
    list.forEach((q, i) => {
      const { model, layer, dress: by } = q.look;
      const keys = Bodies[model].keys?.[layer];
      this.tops.set(colour(keys?.top, by?.top), i * 3);
      this.legs.set(colour(keys?.legs, by?.legs), i * 3);
      q.tint ??= /scarf/.test(model) ? pick([[0.2, 0.05, 0.06], [0.05, 0.08, 0.2], [0.3, 0.26, 0.2], [0.03, 0.12, 0.1]]) : /old/.test(model) ? [0.3, 0.29, 0.28] : pick(HAIR);
      this.hair.set(q.tint, i * 3);
    });
    this.tops.needsUpdate = this.legs.needsUpdate = this.hair.needsUpdate = true;
  }
  clear() {
    this.list.length = 0;
    this.last = null;
    this.wait = 0;
  }
}
