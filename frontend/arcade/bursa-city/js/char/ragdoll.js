import * as THREE from '../vendor/three.module.min.js';
import { G, clamp } from '../core/g.js';
import { SURF } from '../world/data.js';
import { B, BONES, Clips, FINGERS, LIMBS, PARENT, Pose } from './rig.js';

const H = 1 / 120;
const STRETCH = 1.023 ** 2;
// The two spine anchors and the shoulder/hip braces keep the torso from collapsing into a chain.
const NAMES = ['pelvis', 'spine_03', 'neck_01', 'head', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'];
const LINKS = [[0, 1], [0, 10], [0, 13], [10, 13], [1, 10], [1, 13], [1, 2], [2, 3], [2, 4], [2, 7], [4, 7], [1, 4], [1, 7], [4, 5], [5, 6], [7, 8], [8, 9], [10, 11], [11, 12], [13, 14], [14, 15]];
const LIMB = [[4, 5, 6], [7, 8, 9], [10, 11, 12], [13, 14, 15]];
const WEIGHT = [0.30, 0.40, 0.32, 0.75, 0.65, 1.2, 1.5, 0.65, 1.2, 1.5, 0.6, 0.9, 1.2, 0.6, 0.9, 1.2];
const RADIUS = [0.145, 0.145, 0.13, 0.12, 0.10, 0.067, 0.065, 0.10, 0.067, 0.065, 0.085, 0.076, 0.085, 0.085, 0.076, 0.085];
const GRIP = { [SURF.asphalt]: 0.68, [SURF.walk]: 0.65, [SURF.paved]: 0.58, [SURF.concrete]: 0.62, [SURF.building]: 0.52, [SURF.lawn]: 0.9, [SURF.pitch]: 0.88, [SURF.yard]: 0.81, [SURF.rail]: 0.78, [SURF.crop]: 0.9, [SURF.soil]: 0.92, [SURF.track]: 0.8 };
const HEAD = new THREE.Vector3(0, 0.09, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), d = a.clone();
const x = a.clone(), y = a.clone(), z = a.clone();
const q = new THREE.Quaternion(), r = q.clone();
const basis = new THREE.Matrix4();
const distance = (l, m, angle) => Math.sqrt(l * l + m * m + 2 * l * m * Math.cos(angle));

function axes(p, left, right, low, high) {
  x.subVectors(p[left], p[right]).normalize();
  y.subVectors(p[high], p[low]);
  y.addScaledVector(x, -y.dot(x)).normalize();
  z.crossVectors(x, y);
}

function frame(p, left, right, low, high, out) {
  axes(p, left, right, low, high);
  if (z.lengthSq() > 0.99) out.setFromRotationMatrix(basis.makeBasis(x, y, z));
  return out;
}

function fromBasis(local, out) {
  out.copy(x).multiplyScalar(local.x).addScaledVector(y, local.y).addScaledVector(z, local.z);
}

function link(p, i, j, min, max = min) {
  const u = p[i], v = p[j];
  const dx = v.x - u.x, dy = v.y - u.y, dz = v.z - u.z;
  const l2 = dx * dx + dy * dy + dz * dz;
  if (l2 >= min * min && l2 <= max * max || l2 < 1e-12) return;
  const l = Math.sqrt(l2);
  const w = WEIGHT[i], t = WEIGHT[j];
  const k = (l - clamp(l, min, max)) / (l * (w + t));
  u.x += dx * k * w; u.y += dy * k * w; u.z += dz * k * w;
  v.x -= dx * k * t; v.y -= dy * k * t; v.z -= dz * k * t;
}

export class Ragdoll {
  constructor(body, solved, matrix, velocity, { hit, power = 0 } = {}) {
    this.body = body;
    this.pose = new Pose();
    this.scale = new THREE.Vector3().setFromMatrixColumn(matrix, 0).length() || 1;
    this.radius = RADIUS.map((value) => value * this.scale);
    this.heading = Math.atan2(matrix.elements[8], matrix.elements[10]);
    this.yaw = new THREE.Quaternion().setFromAxisAngle(Y, this.heading);
    this.invYaw = this.yaw.clone().conjugate();
    const orient = new THREE.Quaternion().setFromRotationMatrix(basis.extractRotation(matrix));
    this.root = new THREE.Matrix4().makeRotationY(this.heading).scale(c.setScalar(this.scale)).copyPosition(matrix);
    this.p = NAMES.map((name) => {
      const i = B[name];
      const at = new THREE.Vector3().fromArray(solved.p, i * 3);
      if (name === 'head') at.add(a.copy(HEAD).applyQuaternion(q.fromArray(solved.q, i * 4)));
      return at.applyMatrix4(matrix);
    });
    const rest = NAMES.map((name) => new THREE.Vector3(...body.at[B[name]]));
    rest[3].add(HEAD);
    this.links = LINKS.map(([i, j]) => [i, j, rest[i].distanceTo(rest[j]) * this.scale]);
    this.limits = [[0, 1, 2, 0.65], [1, 2, 3, 0.79], ...LIMB.map(([i, j, k], n) => [i, j, k, n < 2 ? 2.48 : 2.38])].map(([i, j, k, max]) => [i, k, distance(rest[i].distanceTo(rest[j]), rest[j].distanceTo(rest[k]), max) * this.scale]);
    this.prev = this.p.map((p) => p.clone().addScaledVector(velocity, -H));
    this.motion = this.p.map(() => new THREE.Vector3());
    this.normal = this.p.map(() => new THREE.Vector3());
    this.grip = new Float32Array(this.p.length);
    this.contact = new Uint8Array(this.p.length);
    this.floor = new Float64Array(this.p.length);
    this.plane = new Float64Array(this.p.length);
    this.block = this.p.map(() => new THREE.Vector3());
    this.blocked = [];
    this.boxes = [];
    this.useBox = (car) => this.addBox(car);
    this.segs = [];
    this.posts = [];
    this.touchSeg = (s) => {
      const p = this.p[0], reach = this.reach;
      if (p.y - reach > s.y1 || p.y + reach < s.y0) return;
      const t = clamp((p.x - s.ax) * s.tx + (p.z - s.az) * s.tz, 0, s.L);
      if ((p.x - s.ax - s.tx * t) ** 2 + (p.z - s.az - s.tz * t) ** 2 < reach * reach) this.segs.push(s);
    };
    this.touchPost = (s) => {
      const p = this.p[0], reach = this.reach;
      if (p.y - reach < s.y1 && p.y + reach > s.y0 && (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < (reach + s.r) ** 2) this.posts.push(s);
    };
    this.time = 0;
    this.age = 0;
    this.quiet = 0;
    this.resting = false;
    this.pelvis = new THREE.Quaternion();
    this.chest = new THREE.Quaternion();
    this.hipOffset = frame(this.p, 10, 13, 0, 1, q).clone().conjugate().multiply(r.fromArray(solved.q, B.pelvis * 4).premultiply(orient));
    this.chestOffset = frame(this.p, 4, 7, 1, 2, q).clone().conjugate().multiply(r.fromArray(solved.q, B.spine_03 * 4).premultiply(orient));
    this.poleLocal = [new THREE.Vector3(0.5, 0, -1).applyQuaternion(this.chestOffset), new THREE.Vector3(-0.5, 0, -1).applyQuaternion(this.chestOffset), Z.clone().applyQuaternion(this.hipOffset)];
    this.poles = this.poleLocal.map((p) => p.clone());
    this.chestFront = Z.clone().applyQuaternion(this.chestOffset);
    this.front = Z.clone();
    this.rotation = BONES.map((_, i) => new THREE.Quaternion().fromArray(solved.q, i * 4).premultiply(orient).normalize());
    this.local = this.rotation.map((rot, i) => PARENT[i] < 0 ? rot.clone() : this.rotation[PARENT[i]].clone().conjugate().multiply(rot));
    this.startRotation = this.rotation.map((rot) => rot.clone());
    this.at = BONES.map((_, i) => new THREE.Vector3().fromArray(solved.p, i * 3).applyMatrix4(matrix));
    this.offset = body.at.map((at, i) => new THREE.Vector3(...at).sub(PARENT[i] < 0 ? a.set(0, 0, 0) : a.fromArray(body.at[PARENT[i]])));
    this.head = HEAD.clone().multiplyScalar(this.scale);
    for (const off of this.offset) off.multiplyScalar(this.scale);
    this.relax = [];
    if (Clips.idle) {
      for (const i of [B.hand_l, B.hand_r, B.head, ...FINGERS]) {
        const idle = new THREE.Quaternion().fromArray(Clips.idle.rot, i * 4).normalize();
        if (Math.abs(idle.dot(this.local[i])) < 0.9995) this.relax.push([i, idle]);
      }
    }
    this.aim = new Map([[B.spine_03, [B.neck_01, 2]], [B.clavicle_l, [B.upperarm_l, 4]], [B.clavicle_r, [B.upperarm_r, 7]]]);
    this.roll = new Map();
    for (const [i, j, k] of LIMB) {
      const id = B[NAMES[i]];
      this.aim.set(id, [B[NAMES[j]], j]);
      this.aim.set(B[NAMES[j]], [B[NAMES[k]], k]);
      a.subVectors(this.p[j], this.p[i]).normalize();
      b.subVectors(this.p[k], this.p[j]);
      b.addScaledVector(a, -b.dot(a));
      if (b.lengthSq() > 0.0016) this.roll.set(id, [k, b.clone().normalize().applyQuaternion(q.copy(this.rotation[id]).conjugate())]);
    }
    this.frames();
    if (hit && power > 0) {
      const kick = new THREE.Vector3().copy(velocity);
      if (kick.lengthSq() < 0.04) kick.subVectors(this.p[1], hit).addScaledVector(Y, 0.25);
      this.push(hit, kick.normalize().multiplyScalar(Math.min(5, power * 0.24)));
    } else if (velocity.x ** 2 + velocity.z ** 2 < 0.25) {
      // Break the symmetry of an upright idle without translating the whole body.
      this.prev[2].addScaledVector(a.set(-0.29, 0, 0.5).applyQuaternion(this.yaw), H);
      this.prev[3].addScaledVector(a, -H);
    }
    this.write(true);
  }

  frames() {
    frame(this.p, 10, 13, 0, 1, q.identity());
    this.pelvis.copy(q).multiply(this.hipOffset);
    frame(this.p, 4, 7, 1, 2, q.identity());
    this.chest.copy(q).multiply(this.chestOffset);
  }

  bendAxes() {
    const { p, poles, poleLocal } = this;
    axes(p, 10, 13, 0, 1);
    fromBasis(poleLocal[2], poles[2]);
    axes(p, 4, 7, 1, 2);
    fromBasis(poleLocal[0], poles[0]);
    fromBasis(poleLocal[1], poles[1]);
    fromBasis(this.chestFront, this.front);
  }

  push(point, impulse) {
    // The one-argument form is the existing Person.ragdoll re-hit path.
    if (!impulse) { impulse = point; point = this.p[1]; }
    const p = this.p;
    for (let i = 0; i < p.length; i++) {
      const w = 0.18 + 0.82 / (1 + 10 * p[i].distanceToSquared(point));
      this.prev[i].addScaledVector(impulse, -H * w);
    }
    this.resting = false;
    this.quiet = 0;
  }

  hinge(n, check = false) {
    const limb = LIMB[n];
    const i = limb[0], j = limb[1], k = limb[2];
    const { p } = this;
    b.subVectors(p[k], p[i]);
    const len = b.length();
    if (len < 1e-5) return 0;
    b.multiplyScalar(1 / len);
    a.copy(this.poles[Math.min(n, 2)]);
    a.addScaledVector(b, -a.dot(b)).normalize();
    c.subVectors(p[j], p[i]);
    const along = c.dot(b);
    const bend = c.dot(a);
    if (check) return -bend;
    if (bend >= 0 || a.lengthSq() < 0.9) return 0;
    const t = clamp(along / len, 0, 1);
    const wi = WEIGHT[i] * (1 - t), wk = WEIGHT[k] * t, wj = WEIGHT[j];
    const k0 = -bend / (wi * (1 - t) + wk * t + wj);
    p[i].addScaledVector(a, -wi * k0);
    p[j].addScaledVector(a, wj * k0);
    p[k].addScaledVector(a, -wk * k0);
    return -bend;
  }

  constrain(reverse) {
    const { p, links, limits } = this;
    this.bendAxes();
    if (!reverse) {
      this.separateLegs();
      const back = -0.13 * this.scale;
      for (let i = 4; i <= 7; i += 3) {
        const depth = back - a.subVectors(p[i + 1], p[i]).dot(this.front);
        if (depth > 0) p[i + 1].addScaledVector(this.front, depth * 0.30);
      }
    }
    for (const l of limits) link(p, l[0], l[1], l[2], Infinity);
    for (let i = 0; i < LIMB.length; i++) this.hinge(i);
    for (let n = 0; n < links.length; n++) {
      const l = links[reverse ? links.length - 1 - n : n];
      link(p, l[0], l[1], l[2]);
    }
    for (const i of this.blocked) {
      const n = this.block[i];
      const depth = this.plane[i] - p[i].dot(n);
      if (depth > 0) p[i].addScaledVector(n, depth);
    }
    for (let i = 0; i < p.length; i++) p[i].y = Math.max(p[i].y, this.floor[i]);
  }

  separateLegs() {
    const { p } = this;
    x.subVectors(p[10], p[13]).normalize();
    const gap = 0.068 * this.scale;
    const left = p[10].dot(x), right = p[13].dot(x);
    const lo = right + gap, hi = left - gap;
    const lk = p[11].dot(x), lf = p[12].dot(x), rk = p[14].dot(x), rf = p[15].dot(x);
    const splay = 0.24 * this.scale;
    p[11].addScaledVector(x, Math.min(0, left + splay - lk));
    p[14].addScaledVector(x, Math.max(0, right - splay - rk));
    // Keep the whole legs on opposite sides without fixing the split to the body's centre.
    const mid = clamp((Math.min(lk, lf) + Math.max(rk, rf)) * 0.5, lo, Math.max(lo, hi));
    p[11].addScaledVector(x, Math.max(0, mid + gap - lk));
    p[12].addScaledVector(x, Math.max(0, mid + gap - lf));
    p[14].addScaledVector(x, Math.min(0, mid - gap - rk));
    p[15].addScaledVector(x, Math.min(0, mid - gap - rf));
  }

  blockAt(i) {
    if (this.plane[i] === -Infinity) this.blocked.push(i);
    this.block[i].copy(this.normal[i]);
    this.plane[i] = this.p[i].dot(this.block[i]);
  }

  addBox(car) {
    if (car.gone) return;
    const x = car.pos?.x ?? car.x, y = car.pos?.y ?? car.y, z = car.pos?.z ?? car.z;
    const w = car.hw ?? car.width * 0.5, l = car.hl ?? car.length * 0.5;
    const top = car.top ?? car.height;
    const vx = car.vx ?? 0, vz = car.vz ?? 0;
    const reach = Math.max(l, w) + 2.1 + Math.hypot(vx, vz) * this.span;
    if (!(Math.abs(this.p[0].x - x) < reach && Math.abs(this.p[0].z - z) < reach && Math.abs(this.p[0].y - y - top / 2) < top / 2 + 2)) return;
    const h = car.h ?? car.heading;
    this.boxes.push({ x, y, z, w, l, top, s: Math.sin(h), c: Math.cos(h), vx, vz });
  }

  boxContact(p, radius, car, behind, out) {
    const { s, c, w, l, y, top, vx, vz } = car;
    const dx = p.x - car.x + vx * behind, dz = p.z - car.z + vz * behind;
    const u = dx * c - dz * s, v = dx * s + dz * c;
    const a = w + radius - Math.abs(u), b = l + radius - Math.abs(v);
    const h = y + top + radius - p.y;
    if (a <= 0 || b <= 0 || h <= 0 || p.y < y - radius) return false;
    if (h < a && h < b) {
      p.y += h;
      out.copy(Y);
    } else if (a < b) {
      const k = u < 0 ? -1 : 1;
      out.set(c * k, 0, -s * k);
      p.addScaledVector(out, a);
    } else {
      const k = v < 0 ? -1 : 1;
      out.set(s * k, 0, c * k);
      p.addScaledVector(out, b);
    }
    return true;
  }

  nearWall(p, last, radius) {
    const low = Math.min(p.y, last.y) - radius, high = Math.max(p.y, last.y) + radius;
    const reach = radius + Math.abs(last.x - p.x) + Math.abs(last.z - p.z);
    for (const s of this.segs) {
      if (low > s.y1 || high < s.y0) continue;
      const dx = p.x - s.ax, dz = p.z - s.az;
      if (Math.abs(dz * s.tx - dx * s.tz) > reach) continue;
      const t = dx * s.tx + dz * s.tz;
      if (t >= -reach && t <= s.L + reach) return true;
    }
    for (const s of this.posts) {
      if (low <= s.y1 && high >= s.y0 && (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < (reach + s.r) ** 2) return true;
    }
    return false;
  }

  collide(world, behind, sampleSlope) {
    const wet = G.sky?.isRaining ? 0.72 : 1;
    const solid = world?.solid;
    const walls = solid && (!solid.near || this.segs.length || this.posts.length);
    let touched = false;
    for (let i = 0; i < this.p.length; i++) {
      const p = this.p[i], last = this.prev[i], rad = this.radius[i];
      if (walls && (!solid.near || this.nearWall(p, last, rad))) {
        a.copy(p);
        // Catch a thin wall before a fast wrist or ankle reaches the other side.
        if (solid.ray) {
          b.subVectors(p, last);
          const len = Math.hypot(b.x, b.z);
          if (len > rad) {
            const hit = solid.ray(last.x, last.y, last.z, b.x / len, b.z / len, len, b.y / len);
            if (hit < len) {
              const wall = solid.hitSeg;
              if (wall) {
                let nx = -wall.tz, nz = wall.tx;
                if ((last.x - wall.ax) * nx + (last.z - wall.az) * nz < 0) { nx = -nx; nz = -nz; }
                const depth = rad - ((p.x - wall.ax) * nx + (p.z - wall.az) * nz);
                p.x += depth * nx;
                p.z += depth * nz;
              } else p.lerpVectors(last, p, Math.max(0, hit - rad) / len);
            }
          }
        }
        solid.push(p, rad, p.y - rad, rad * 2, 0);
        b.subVectors(p, a); b.y = 0;
        if (b.lengthSq() > 1e-12) {
          touched = true;
          this.normal[i].copy(b).normalize();
          this.contact[i] = 2;
          this.blockAt(i);
        }
      }
      for (const car of this.boxes) {
        if (!this.boxContact(p, rad, car, behind, this.normal[i])) continue;
        touched = true;
        this.contact[i] = this.normal[i].y > 0 ? 3 : 2;
        this.blockAt(i);
        this.grip[i] = 0.5 * wet;
        b.set(car.vx * H, 0, car.vz * H);
        const into = this.motion[i].sub(b).dot(this.normal[i]);
        if (into < 0) this.motion[i].addScaledVector(this.normal[i], -into * 1.08);
        this.motion[i].add(b);
      }
      const h = world?.height(p.x, p.z, p.y) ?? 0;
      this.floor[i] = h + rad;
      if (p.y > h + rad + 0.001) continue;
      touched = true;
      p.y = Math.max(p.y, h + rad);
      this.contact[i] = 1;
      const n = this.normal[i].copy(Y);
      if (world && sampleSlope) {
        const e = 0.13;
        const dx = world.height(p.x + e, p.z, p.y) - h;
        const dz = world.height(p.x, p.z + e, p.y) - h;
        if (Math.abs(dx) < e * 0.85 && Math.abs(dz) < e * 0.85) n.set(-dx, e, -dz).normalize();
      }
      this.grip[i] = (GRIP[world?.surface?.(p.x, p.z)] ?? 0.68) * wet;
    }
    return touched;
  }

  step(world, behind) {
    const { p, prev, motion, contact, normal } = this;
    this.age += H;
    contact.fill(0);
    this.blocked.length = 0;
    this.plane.fill(-Infinity);
    for (let i = 0; i < p.length; i++) {
      const v = motion[i].subVectors(p[i], prev[i]).multiplyScalar(0.992);
      v.y -= 9.81 * H * H;
      prev[i].copy(p[i]);
      p[i].add(v);
    }
    const touched = this.collide(world, behind, false);
    for (let n = 0; n < (touched ? 4 : 2); n++) this.constrain(n & 1);
    this.collide(world, behind, true);
    for (let retry = 0; retry < 5; retry++) {
      let stretched = false;
      for (const l of this.links) if (p[l[0]].distanceToSquared(p[l[1]]) > l[2] * l[2] * STRETCH) { stretched = true; break; }
      if (!stretched) {
        this.bendAxes();
        for (let n = 0; n < LIMB.length; n++) if (this.hinge(n, true) > 0.012) { stretched = true; break; }
      }
      if (!stretched) break;
      for (let n = 0; n < 8; n++) this.constrain(n & 1);
      this.collide(world, behind, true);
    }
    let speed = 0, energy = 0, supports = 0;
    for (let i = 0; i < p.length; i++) {
      a.subVectors(p[i], prev[i]);
      if (contact[i]) {
        const n = normal[i], v = a.dot(n);
        const impact = Math.max(0, -motion[i].dot(n));
        a.addScaledVector(n, -v);
        const t = a.length();
        const friction = contact[i] === 2 ? 0.25 : this.grip[i];
        if (t > 0) a.multiplyScalar(Math.max(0, 1 - friction * (impact + 9.81 * H * H) / t));
        a.addScaledVector(n, Math.max(0, motion[i].dot(n) * (contact[i] === 1 ? 0.08 : 0.7)));
        if (contact[i] !== 2) supports++;
      }
      prev[i].copy(p[i]).sub(a);
      const v2 = a.lengthSq();
      speed = Math.max(speed, v2);
      energy += v2;
    }
    if (supports >= 2 && speed < (0.28 * H) ** 2 && energy < p.length * (0.10 * H) ** 2) this.quiet += H;
    else this.quiet = speed < (0.42 * H) ** 2 ? Math.max(0, this.quiet - 2 * H) : 0;
    if (this.quiet > 0.38) {
      this.resting = true;
      for (let i = 0; i < p.length; i++) prev[i].copy(p[i]);
    }
  }

  update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.span = Math.min(dt, 0.1);
    this.boxes.length = 0;
    const cars = G.vehicles;
    cars?.around?.(this.p[0].x, this.p[0].z, 8, this.useBox);
    // The grid contains parked records; live cars are kept separately.
    if (cars?.list) for (const car of cars.list) this.addBox(car);
    if (this.resting) {
      for (const car of this.boxes) {
        if (car.vx ** 2 + car.vz ** 2 < 0.01) continue;
        for (let i = 0; i < this.p.length; i++) {
          if (!this.boxContact(a.copy(this.p[i]), this.radius[i], car, 0, b)) continue;
          this.push(this.p[i], c.set(car.vx, 0.55, car.vz));
          break;
        }
        if (!this.resting) break;
      }
      if (this.resting) return;
    }
    this.time += this.span;
    if (this.time + 1e-9 < H) return;
    const world = G.world;
    const solid = world?.solid;
    this.segs.length = this.posts.length = 0;
    if (solid?.near) {
      let speed = 0, size = 1.15 * this.scale;
      const hip = this.p[0];
      for (let i = 0; i < this.p.length; i++) {
        speed = Math.max(speed, this.p[i].distanceToSquared(this.prev[i]));
        size = Math.max(size, Math.abs(hip.x - this.p[i].x), Math.abs(hip.z - this.p[i].z), Math.abs(hip.y - this.p[i].y));
      }
      this.reach = size + 0.30 + Math.sqrt(speed) * (this.time / H + 2);
      solid.near(hip.x, hip.z, this.reach, this.touchSeg, this.touchPost);
    }
    while (!this.resting && this.time + 1e-9 >= H) {
      this.time -= H;
      this.step(world, Math.max(0, this.time));
    }
    if (this.resting) this.time = 0;
    this.write(false, world);
  }

  write(initial = false, world = G.world) {
    const { rotation: rot, at, offset, local, pose } = this;
    if (initial) {
      for (let i = 0; i < BONES.length; i++) {
        const u = PARENT[i];
        q.copy(u < 0 ? this.invYaw : rot[u]);
        if (u >= 0) q.conjugate();
        q.multiply(rot[i]).normalize().toArray(pose.r, i * 4);
      }
    } else {
      this.frames();
      const p = this.p[0];
      const floor = world?.height(p.x, p.z, p.y) ?? 0;
      this.root.setPosition(p.x, floor, p.z);
      at[B.Root].copy(p).sub(a.copy(offset[B.pelvis]).applyQuaternion(rot[B.Root]));
      const delta = this.startRotation[B.pelvis];
      if (this.relax.length) {
        const ease = 1 - Math.exp(-this.age * 3.5);
        for (const [i, idle] of this.relax) {
          q.copy(local[i]).slerp(idle, ease);
          q.toArray(pose.r, i * 4);
        }
      }
      for (const i of LIMBS) {
        const u = PARENT[i];
        if (u < 0) continue;
        at[i].copy(offset[i]).applyQuaternion(rot[u]).add(at[u]);
        if (i === B.pelvis) rot[i].copy(this.pelvis);
        else if (i === B.spine_01 || i === B.spine_02) rot[i].copy(delta).conjugate().premultiply(this.pelvis).multiply(this.startRotation[i]);
        else if (i === B.spine_03) rot[i].copy(this.chest);
        else rot[i].copy(rot[u]).multiply(local[i]);
        const aim = this.aim.get(i);
        if (aim) {
          a.copy(offset[aim[0]]).applyQuaternion(rot[i]).normalize();
          b.subVectors(this.p[aim[1]], at[i]).normalize();
          if (b.lengthSq() > 0.99) {
            rot[i].premultiply(q.setFromUnitVectors(a, b));
            const roll = this.roll.get(i);
            if (roll) {
              c.subVectors(this.p[roll[0]], this.p[aim[1]]);
              c.addScaledVector(b, -c.dot(b));
              const flex = c.length();
              if (flex > 0.015) {
                c.multiplyScalar(1 / flex);
                a.copy(roll[1]).applyQuaternion(rot[i]);
                a.addScaledVector(b, -a.dot(b)).normalize();
                const angle = Math.atan2(d.crossVectors(a, c).dot(b), a.dot(c));
                rot[i].premultiply(q.setFromAxisAngle(b, clamp(angle, -1, 1) * Math.min(1, flex * 8)));
              }
            }
          }
        } else if (i === B.neck_01) {
          a.copy(this.head).applyQuaternion(q.fromArray(pose.r, B.head * 4)).add(offset[B.head]).applyQuaternion(rot[i]).normalize();
          b.subVectors(this.p[3], at[i]).normalize();
          if (b.lengthSq() > 0.99) rot[i].premultiply(q.setFromUnitVectors(a, b));
        } else if (i !== B.pelvis && i !== B.spine_01 && i !== B.spine_02) continue;
        q.copy(rot[u]).conjugate().multiply(rot[i]).normalize().toArray(pose.r, i * 4);
      }
    }
    a.setFromMatrixPosition(this.root);
    b.copy(at[B.Root]).sub(a).applyQuaternion(this.invYaw).sub(offset[B.Root]).divideScalar(this.body.hipY * this.scale).toArray(pose.h);
  }

  /** The same world-space pose, rebased to the heading and ground root of the get-up. */
  up() {
    const front = a.copy(Z).applyQuaternion(this.chest).y < 0;
    b.subVectors(this.p[2], this.p[0]);
    const heading = b.x ** 2 + b.z ** 2 < 0.01 ? this.heading : Math.atan2(front ? b.x : -b.x, front ? b.z : -b.z);
    const { x, y, z } = this.p[0];
    const ground = G.world?.height(x, z, y) ?? 0;
    const root = new THREE.Matrix4().makeRotationY(heading).scale(c.setScalar(this.scale)).setPosition(x, ground, z);
    const pose = new Pose().copy(this.pose);
    q.setFromAxisAngle(Y, -heading);
    r.copy(q).multiply(this.rotation[B.Root]).toArray(pose.r, B.Root * 4);
    a.copy(this.at[B.Root]).sub(b.set(x, ground, z)).applyQuaternion(q).sub(this.offset[B.Root]);
    a.divideScalar(this.body.hipY * this.scale).toArray(pose.h);
    return { side: front ? 'front' : 'back', heading, pose, root };
  }
}
