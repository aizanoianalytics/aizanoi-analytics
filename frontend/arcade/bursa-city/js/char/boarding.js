/**
 * Where the body, the hands and the door are while somebody gets into a vehicle, and backwards while getting out.
 * Space of the vehicle: x left, y up, z ahead; angles in degrees.
 *
 * The tracks, the way of the hands over the door and the whole-body solver are adapted from src/vehicles/boarding.ts and
 * src/vehicles/bodyPose.ts of istanbul-two-sides by Muhammet Emin Akyüz (MIT, see js/vendor/ported.LICENSE); the way onto a
 * bike and the solver on our own poses are new.
 */
import * as THREE from '../vendor/three.module.min.js';
import { B, PARENT } from './clips.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const D = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Value `i` of a track of [time, …values] at time t. */
function lin(k, t, i) {
  let n = 1;
  while (n < k.length - 1 && k[n][0] < t) n++;
  const a = k[n - 1];
  const b = k[n];
  return a[i] + (b[i] - a[i]) * clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
}
/** Straight segments rounded off by a short average, so that nothing halts at a key. */
export const track = (k, t, i, w = 0.09) => (lin(k, t - w, i) + 2 * lin(k, t - w / 2, i) + 3 * lin(k, t, i) + 2 * lin(k, t + w / 2, i) + lin(k, t + w, i)) / 9;
const spin = Q();
const turn = (yaw, lean, roll, out) => out.setFromAxisAngle(Y, yaw * D).multiply(spin.setFromAxisAngle(X, lean * D)).multiply(spin.setFromAxisAngle(Z, roll * D));

const limb = () => ({ p: V(), q: Q() });
/** Index 0 is the left side. A hand has the direction of its fingers `f` and of its palm `n`; `reach` 0: the arm hangs. */
const posture = () => ({ hip: V(), hips: Q(), chest: Q(), head: Q(), hand: [{ p: V(), f: V(), n: V() }, { p: V(), f: V(), n: V() }], reach: [0, 0], foot: [limb(), limb()] });

/** Standing places [x, z] outside the closed door and beside the open one. */
export function places(i) {
  const d = i.door;
  const w = i.width / 2;
  if (i.bus) return [[-w - 0.45, d.rear], [-w - 0.45, d.rear]];
  return [[w + 0.3, d.rear - (d.top > 1.6 ? 0.2 : 0.12)], [w + 0.17, clamp(i.seat[2] + 0.02, d.rear + 0.26, d.rear + 0.31)]];
}
/** Ankles of a driver with the feet on the pedals. */
const pedal = (i) => i.seat[2] + 0.7;

/** Down into a car: hip first, head last; the back stays bent until the head is below the door frame. */
function sink(i, g0, g1) {
  const { door: d } = i, w = i.width / 2, [sx, , sz] = i.seat, f = i.floor, b = d.bottom, r = -(i.recline ?? 24), [[ax, az], [bx, bz]] = places(i), pz = pedal(i), y = i.seat[1], cz = bz - 0.02, fz = Math.min(sz + 0.36, d.front - 0.44);
  return {
    time: 2.75,
    hip: [[0, ax, g0 + 0.88, az],
      [0.28, ax - 0.07, g0 + 0.83, az + 0.17],
      [0.42, ax - 0.03, g0 + 0.85, az + 0.12],
      [0.62, ax + 0.04, g0 + 0.87, az - 0.09],
      [0.82, ax + 0.05, g0 + 0.87, az],
      [1.2, w + 0.22, g1 + 0.84, bz - 0.04],
      [1.42, sx + 0.42, Math.max(y + 0.21, g1 + 0.7), cz],
      [1.62, sx + 0.17, y + 0.1, (cz + sz) / 2],
      [1.85, sx + 0.02, y + 0.01, sz],
      [2.0, sx, y, sz]],
    hips: [[0, -88, 2, 0],
      [0.3, -70, 8, 0],
      [0.8, -62, 4, 0],
      [1.15, -18, 14, 0],
      [1.42, 0, 22, -8],
      [1.65, 0, 6, -18],
      [1.9, 0, -14, -12],
      [2.15, 0, r, 0]],
    chest: [[0, -88, 4, 0],
      [0.28, -44, 20, 4],
      [0.45, -52, 15, 0],
      [0.62, -66, 2, 0],
      [0.82, -56, 6, 0],
      [1.1, -20, 20, 0],
      [1.4, 0, 27, -17],
      [1.65, 0, 22, -38],
      [1.95, 4, 8, -36],
      [2.15, 2, -4, -24],
      [2.4, 0, r + 8, -6],
      [2.65, 0, r + 4, 0]],
    head: [[0, -85, 14, 0],
      [0.8, -60, 14, 0],
      [1.1, -22, 26, 0],
      [1.4, 0, 26, -10],
      [1.65, 12, 22, -26],
      [1.95, 24, 16, -28],
      [2.15, 20, 12, -22],
      [2.4, 14, 6, -2],
      [2.7, 0, 2, 0]],
    foot: [
      [[0, ax, g0 + 0.1, az + 0.1, -88, 0],
      [0.7, ax, g0 + 0.1, az + 0.1, -88, 0],
      [0.88, (ax + bx) / 2 + 0.05, Math.max(g0, g1) + 0.2, (az + bz) / 2 + 0.08, -50, 12],
      [1.06, bx, g1 + 0.1, bz + 0.1, -14, 0],
      [1.84, bx, g1 + 0.1, bz + 0.1, -10, 6],
      [2.0, w + 0.06, b + 0.3, fz, 0, 24],
      [2.16, sx + 0.27, Math.max(f + 0.22, b + 0.24), fz + 0.14, 4, 8],
      [2.36, sx + 0.15, f + 0.105, pz - 0.05, 6, -20]],
      [[0, ax, g0 + 0.1, az - 0.1, -88, 0],
      [0.9, ax, g0 + 0.1, az - 0.1, -80, 6],
      [1.1, w + 0.26, Math.max(g0, g1) + 0.3, bz - 0.12, -30, 22],
      [1.3, w + 0.02, b + 0.32, fz - 0.04, -8, 8],
      [1.5, sx + 0.08, Math.max(f + 0.18, b + 0.2), fz + 0.14, -4, -5],
      [1.75, sx - 0.06, f + 0.115, sz + 0.56, -5, -8],
      [2.1, sx - 0.1, f + 0.115, pz, -6, -30]],
    ],
  };
}

/** Up into a high cab: right foot on the floor, left foot on the step, then onto the seat. */
function climb(i, g0, g1) {
  const { door: d } = i, w = i.width / 2, [sx, , sz] = i.seat, f = i.floor, b = d.bottom, r = -(i.recline ?? 14), [[ax, az], [bx, bz]] = places(i), pz = pedal(i), y = i.seat[1];
  return {
    time: 2.75,
    hip: [[0, ax, g0 + 0.88, az],
      [0.3, ax - 0.04, g0 + 0.86, az + 0.08],
      [0.62, ax + 0.04, g0 + 0.87, az - 0.08],
      [0.82, ax + 0.06, g0 + 0.87, az + 0.04],
      [1.15, w + 0.2, g1 + 0.86, bz],
      [1.4, w + 0.07, b + 0.6, bz - 0.08],
      [1.62, w - 0.14, y + 0.07, bz - 0.09],
      [1.85, sx + 0.1, y + 0.05, sz - 0.04],
      [2.05, sx, y, sz]],
    hips: [[0, -88, 2, 0],
      [0.3, -70, 6, 0],
      [0.8, -62, 4, 0],
      [1.15, -18, 14, 0],
      [1.45, -4, 14, 4],
      [1.7, 0, 8, 0],
      [2.05, 0, r, -8],
      [2.4, 0, r, 0]],
    chest: [[0, -88, 4, 0],
      [0.3, -55, 8, 4],
      [0.62, -66, 2, 0],
      [0.82, -56, 6, 0],
      [1.15, -20, 18, 2],
      [1.4, -4, 24, 0],
      [1.68, 0, 32, -14],
      [1.95, 0, 8, -26],
      [2.2, 0, r + 6, -22],
      [2.45, 0, r + 4, -6],
      [2.65, 0, r + 4, 0]],
    head: [[0, -85, 14, 0],
      [0.8, -60, 14, 0],
      [1.1, -22, 16, 0],
      [1.4, 0, 22, 0],
      [1.68, 8, 26, -12],
      [1.9, 18, 14, -14],
      [2.3, 14, 5, 0],
      [2.7, 0, 2, 0]],
    foot: [
      [[0, ax, g0 + 0.1, az + 0.1, -88, 0],
      [0.7, ax, g0 + 0.1, az + 0.1, -88, 0],
      [0.88, (ax + bx) / 2 + 0.05, Math.max(g0, g1) + 0.2, (az + bz) / 2 + 0.08, -50, 12],
      [1.04, bx, g1 + 0.1, bz + 0.1, -14, 0],
      [1.32, bx, g1 + 0.12, bz + 0.1, -10, 16],
      [1.5, w - 0.04, b + 0.13, bz + 0.04, 0, 4],
      [1.8, w - 0.04, b + 0.13, bz + 0.04, 0, 10],
      [1.98, w - 0.1, f + 0.2, bz + 0.12, 0, 10],
      [2.14, sx + 0.2, f + 0.17, bz + 0.34, 2, 0],
      [2.36, sx + 0.15, f + 0.105, pz - 0.05, 6, -20]],
      [[0, ax, g0 + 0.1, az - 0.1, -88, 0],
      [0.85, ax, g0 + 0.1, az - 0.1, -80, 6],
      [1.02, w + 0.22, b + 0.2, bz - 0.05, -30, 16],
      [1.18, w - 0.02, f + 0.24, bz + 0.1, -8, 4],
      [1.34, sx + 0.22, f + 0.115, bz + 0.3, -4, 0],
      [1.75, sx + 0.18, f + 0.115, bz + 0.34, -4, 0],
      [2.05, sx - 0.1, f + 0.115, pz, -6, -30]],
    ],
  };
}

/** Through the folding front door of a bus and past the dashboard to the seat on the other side. */
function aboard(i, g) {
  const w = i.width / 2, [sx, , sz] = i.seat, a = i.floor + 0.1, h = i.floor + 0.86, r = -(i.recline ?? 10), [[ax, z]] = places(i), pz = pedal(i), y = i.seat[1];
  return {
    time: 3.6,
    hip: [[0, ax, g + 0.88, z],
      [0.6, ax, g + 0.88, z],
      [0.95, -w - 0.1, g + 0.96, z],
      [1.3, -w + 0.45, h, z],
      [1.65, -w + 1.02, h, z - 0.04],
      [2.0, 0.1, h, z - 0.23],
      [2.35, 0.42, h - 0.02, z - 0.25],
      [2.62, 0.6, y + 0.16, sz - 0.14],
      [2.9, sx - 0.05, y + 0.03, sz - 0.03],
      [3.1, sx, y, sz]],
    hips: [[0, 88, 2, 0],
      [0.6, 88, 4, 0],
      [1.5, 84, 5, 0],
      [1.88, 18, 6, 0],
      [2.3, 6, 8, 0],
      [2.7, 4, 14, 0],
      [3.1, 0, r, 0]],
    chest: [[0, 88, 4, 0],
      [0.6, 88, 9, 0],
      [1.5, 80, 7, 0],
      [1.88, 14, 8, 0],
      [2.3, 4, 14, 0],
      [2.7, 0, 24, 0],
      [3.15, 0, r + 4, 0]],
    head: [[0, 88, 6, 0],
      [1.4, 80, 12, 0],
      [1.8, 30, 12, 0],
      [2.6, 20, 16, 0],
      [3.2, 0, 3, 0]],
    foot: [
      [[0, ax, g + 0.1, z - 0.1, 88, 0],
      [0.9, ax, g + 0.1, z - 0.1, 88, 14],
      [1.06, -w + 0.02, a + 0.14, z - 0.1, 88, 10],
      [1.2, -w + 0.55, a, z - 0.1, 88, 0],
      [1.52, -w + 0.55, a, z - 0.1, 84, 14],
      [1.68, -0.22, a + 0.09, z - 0.18, 60, 10],
      [1.84, 0.16, a, z - 0.24, 14, 0],
      [2.12, 0.16, a, z - 0.24, 8, 6],
      [2.26, 0.36, a + 0.08, z - 0.24, 6, 0],
      [2.4, 0.5, a, z - 0.18, 4, 0],
      [2.72, 0.5, a, z - 0.18, 4, 10],
      [2.94, 0.72, a + 0.07, z + 0.26, 4, 0],
      [3.2, sx + 0.12, a, pz - 0.06, 6, -16]],
      [[0, ax, g + 0.1, z + 0.1, 88, 0],
      [0.58, ax, g + 0.1, z + 0.1, 88, 12],
      [0.76, -w - 0.1, a + 0.14, z + 0.1, 88, 12],
      [0.9, -w + 0.16, a, z + 0.1, 88, 0],
      [1.2, -w + 0.16, a, z + 0.1, 88, 14],
      [1.36, -w + 0.7, a + 0.09, z + 0.06, 88, 10],
      [1.5, -0.32, a, z - 0.02, 76, 0],
      [1.84, -0.3, a, z - 0.04, 40, 12],
      [2.0, -0.08, a + 0.08, z - 0.2, 14, 4],
      [2.12, 0.1, a, z - 0.24, 6, 0],
      [2.4, 0.1, a, z - 0.24, 4, 12],
      [2.58, 0.36, a + 0.08, z - 0.2, 2, 4],
      [2.76, 0.45, a + 0.03, z + 0.04, 0, 0],
      [2.9, 0.44, a + 0.03, z + 0.08, 0, 6],
      [3.12, 0.58, a + 0.06, z + 0.36, -4, 0],
      [3.35, sx - 0.1, a + 0.01, pz, -6, -24]],
    ],
  };
}

/** Onto a two-wheeler from its left: left foot stays beside it, the right leg goes over the saddle, then the feet go up. */
function mount(i) {
  const w = i.width / 2, [, y, z] = i.seat, x = w + 0.24;
  return {
    time: 1.35,
    hip: [[0, x, 0.88, z + 0.1], [0.3, x - 0.08, 0.87, z + 0.08], [0.65, 0.17, Math.max(0.93, y + 0.1), z + 0.03], [0.95, 0.03, y + 0.05, z], [1.15, 0, y, z]],
    hips: [[0, -80, 2, 0], [0.3, -20, 6, 0], [0.65, 0, 14, -10], [0.95, 0, 6, 0], [1.2, 0, 4, 0]],
    chest: [[0, -80, 4, 0], [0.3, -14, 14, 0], [0.65, 0, 26, -12], [0.95, 0, 16, 0], [1.2, 0, 12, 0]],
    head: [[0, -70, 12, 0], [0.4, -10, 20, 0], [0.8, 0, 12, 0], [1.2, 0, 2, 0]],
    foot: [
      [[0, x, 0.1, z + 0.22, -80, 0], [0.12, x, 0.1, z + 0.22, -80, 0], [0.26, x - 0.02, 0.16, z + 0.22, -30, 6], [0.38, x - 0.06, 0.1, z + 0.2, -4, 0], [1.0, x - 0.06, 0.1, z + 0.2, -4, 0], [1.3, 0.16, 0.32, z + 0.24, 0, 4]],
      [[0, x, 0.1, z, -80, 0], [0.22, x, 0.1, z, -70, 10], [0.45, 0.28, 0.62, z - 0.5, -50, 50], [0.62, -0.05, y + 0.14, z - 0.5, -40, 60], [0.8, -0.3, 0.6, z - 0.2, -10, 30], [1.05, -0.3, 0.12, z + 0.16, 4, 0], [1.3, -0.16, 0.32, z + 0.24, 0, 4]],
    ],
  };
}

/** Getting out runs the track of getting in backwards, this much faster. */
export const EXIT_RATE = 1.3;

const a = V(), b = V(), c = V(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const swing = Q();
/** A point fixed to the door, for a door opened by `k`. */
const onDoor = (d, k, p, out) => out.set(p[0] - d.hinge[0], p[1] - d.hinge[1], p[2] - d.hinge[2]).applyQuaternion(swing.setFromAxisAngle(Y, -d.open * k)).add(a.fromArray(d.hinge));

/** One way in, for a vehicle described by {seat, floor, width, door: {hinge, rear, front, bottom, top, handle, pull, open}, wheel, bus, bike}. */
export class Boarding {
  /** `g0`, `g1`: height of the ground at the two standing places; `mirror`: through the door on the right. */
  constructor(info, { g0 = 0, g1 = g0, mirror = false, drives = true } = {}) {
    this.i = info;
    this.mirror = mirror;
    this.drives = drives;
    this.k = info.bike ? mount(info) : info.bus ? aboard(info, g0) : info.seat[1] > 0.95 ? climb(info, g0, g1) : sink(info, g0, g1);
    this.pose = posture();
    const [[x, z]] = info.bike ? [[info.width / 2 + 0.24, info.seat[2] + 0.1]] : places(info);
    /** Where one stands before the closed door. */
    this.stand = [mirror ? -x : x, g0, z];
  }
  get time() {
    return this.k.time;
  }
  /** How far the door is open at time t. */
  door(t) {
    if (this.i.bike) return 0;
    if (this.i.bus) return smoothstep(0.1, 0.8, t) * (1 - smoothstep(2.6, 3.3, t));
    return smoothstep(0.32, 1, t) * (1 - 0.42 * smoothstep(1.72, 2.12, t) - 0.58 * smoothstep(2.05, 2.66, t));
  }

  at(t) {
    const { i, k, pose: o } = this;
    const set = (n, q) => turn(track(n, t, 1), track(n, t, 2), track(n, t, 3), q);
    o.hip.set(track(k.hip, t, 1), track(k.hip, t, 2), track(k.hip, t, 3));
    set(k.hips, o.hips);
    set(k.chest, o.chest);
    set(k.head, o.head);
    for (let s = 0; s < 2; s++) {
      const f = k.foot[s];
      o.foot[s].p.set(track(f, t, 1, 0.05), track(f, t, 2, 0.05), track(f, t, 3, 0.05));
      turn(track(f, t, 4), track(f, t, 5), 0, o.foot[s].q);
    }
    this.rest(0, o);
    this.rest(1, o);
    if (i.bike) {
      o.reach[0] = smoothstep(0.1, 0.45, t);
      o.reach[1] = smoothstep(0.35, 0.8, t);
    } else if (i.bus) {
      o.reach[0] = smoothstep(2.8, 3.4, t);
      o.reach[1] = smoothstep(2.5, 3.1, t);
    } else {
      o.reach[1] = smoothstep(1.05, 1.6, t);
      const d = i.door;
      const open = this.door(t);
      const h = o.hand[0];
      // The outer handle, later the pull inside, and last the wheel.
      const inside = t > 1.5;
      const take = inside ? smoothstep(1.62, 1.95, t) : smoothstep(0, 0.28, t) * (1 - smoothstep(0.48, 0.74, t));
      const wheel = smoothstep(2.4, 2.72, t);
      onDoor(d, open, inside ? [d.pull[0], d.pull[1], Math.max(d.pull[2], d.hinge[2] - 0.58)] : d.handle, c);
      if (inside) {
        a.set(0.35, -0.1, 0.9);
        b.set(0.85, -0.3, -0.35);
      } else {
        a.set(-0.85, 0.3, -0.35);
        b.set(0.3, 0.9, 0);
      }
      swing.setFromAxisAngle(Y, -d.open * open);
      a.applyQuaternion(swing).normalize();
      b.applyQuaternion(swing).normalize();
      c.addScaledVector(a, -0.092).addScaledVector(b, -0.03);
      h.p.lerp(c, 1 - wheel);
      h.f.lerp(a, 1 - wheel).normalize();
      h.n.lerp(b, 1 - wheel).normalize();
      o.reach[0] = take;
    }
    return this.mirror ? flip(o) : o;
  }

  /** Hand `s` (0 left) in its place at the end: on the wheel or the handlebar, or on the leg of a passenger. */
  rest(s, o) {
    const { i } = this;
    const h = o.hand[s];
    const q = s ? -1 : 1;
    const wheel = this.drives && i.wheel;
    if (!wheel) {
      h.p.set(o.hip.x + q * 0.12, o.hip.y + 0.17, o.hip.z + 0.27);
      h.f.set(-q * 0.25, -0.1, 1).normalize();
      h.n.set(0, -1, -0.1).normalize();
      return;
    }
    if (i.bike) {
      h.f.set(0, -0.25, 1).normalize();
      h.n.set(0, -1, -0.25).normalize();
      h.p.set(wheel.at[0] + q * wheel.r, wheel.at[1], wheel.at[2]);
    } else {
      h.f.set(-q * 0.22, 0.3, 0.93).normalize();
      h.n.set(-q * 0.93, -0.3, 0.05).normalize();
      const angle = (s ? 168 : 12) * D;
      h.p.fromArray(wheel.at).addScaledVector(X, Math.cos(angle) * wheel.r).addScaledVector(a.crossVectors(X, b.fromArray(wheel.axis)), Math.sin(angle) * wheel.r);
    }
    h.p.addScaledVector(h.f, -0.088).addScaledVector(h.n, -0.034);
  }
}

/** The same through the other door. */
function flip(o) {
  const v = (p) => (p.x = -p.x);
  const q = (r) => {
    r.y = -r.y;
    r.z = -r.z;
  };
  v(o.hip);
  for (const r of [o.hips, o.chest, o.head]) q(r);
  for (const h of o.hand) {
    v(h.p);
    v(h.f);
    v(h.n);
  }
  for (const f of o.foot) {
    v(f.p);
    q(f.q);
  }
  o.hand.reverse();
  o.foot.reverse();
  o.reach.reverse();
  return o;
}

/** Rotation that takes a1 to b1 exactly and a2 as near to b2 as possible. */
const e1 = V(), e2 = V(), e3 = V();
function frame(m, u, v) {
  e1.copy(u).normalize();
  e3.crossVectors(e1, v).normalize();
  e2.crossVectors(e3, e1);
  return m.makeBasis(e1, e2, e3);
}
function aim(a1, b1, a2, b2, out) {
  frame(m1, b1, b2);
  frame(m2, a1, a2);
  return out.setFromRotationMatrix(m1.multiply(m2.transpose()));
}

const q0 = Q(), q1 = Q(), hq = Q(), root = V(), knee = V(), goal = V(), pole = V(), u1 = V(), u2 = V(), f0 = V(), n0 = V(), ab = V(), cb = V(), axis = V(), c0 = V();
const turned = {}; // bone -> its turn in the space of the target
const spot = {};
const slot = (list, k, make) => (list[k] ??= make());

/** Puts bone `k`, turned by `q`, into the pose; its parent was put before. */
function put(P, kind, k, q) {
  const u = PARENT[k];
  const mine = slot(turned, k, Q).copy(q);
  const at = slot(spot, k, V);
  if (k === B.pelvis) {
    mine.toArray(P.r, k * 4);
    return;
  }
  const up = turned[u];
  at.fromArray(kind.at[k]).sub(ab.fromArray(kind.at[u])).applyQuaternion(up).add(spot[u]);
  q1.copy(up).conjugate().multiply(mine).toArray(P.r, k * 4);
}

/** Two bones and the end: `to` for the joint of the end, the middle joint towards `pole`. */
function limbTo(P, kind, i, j, k, to, end) {
  const u = PARENT[i];
  root.fromArray(kind.at[i]).sub(ab.fromArray(kind.at[u])).applyQuaternion(turned[u]).add(spot[u]);
  u1.fromArray(kind.at[j]).sub(ab.fromArray(kind.at[i]));
  u2.fromArray(kind.at[k]).sub(ab.fromArray(kind.at[j]));
  const l1 = u1.length();
  const l2 = u2.length();
  goal.subVectors(to, root);
  const d = clamp(goal.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.996);
  goal.normalize();
  pole.addScaledVector(goal, -pole.dot(goal)).normalize();
  const x = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  knee.copy(goal).multiplyScalar(l1 * x).addScaledVector(pole, l1 * Math.sqrt(Math.max(0, 1 - x * x)));
  // The joint bends in the plane of the pole: its axis goes along.
  axis.crossVectors(pole, goal);
  const bends = i === B.thigh_l || i === B.thigh_r ? 1 : -1;
  cb.copy(X).multiplyScalar(bends);
  put(P, kind, i, aim(u1, knee, cb, axis, q0));
  goal.multiplyScalar(d).sub(knee);
  put(P, kind, j, aim(u2, goal, cb, axis, q0));
  put(P, kind, k, end);
}

const SPINE = [['spine_01', 0.35], ['spine_02', 0.7], ['spine_03', 1]];
/** Writes a posture (its lengths in units of the body) into the pose. The fingers stay as they are. */
export function pose(o, P, kind) {
  const at = kind.at[B.pelvis];
  slot(spot, B.pelvis, V).copy(o.hip);
  P.h[0] = (o.hip.x - at[0]) / kind.hipY;
  P.h[1] = (o.hip.y - at[1]) / kind.hipY;
  P.h[2] = (o.hip.z - at[2]) / kind.hipY;
  put(P, kind, B.pelvis, o.hips);
  for (const [n, w] of SPINE) put(P, kind, B[n], q0.slerpQuaternions(o.hips, o.chest, w));
  put(P, kind, B.neck_01, q0.slerpQuaternions(o.chest, o.head, 0.5));
  put(P, kind, B.head, o.head);
  for (let s = 0; s < 2; s++) {
    const tail = s ? '_r' : '_l';
    const q = s ? -1 : 1;
    const h = o.hand[s];
    const w = o.reach[s];
    put(P, kind, B[`clavicle${tail}`], o.chest);
    const k = B[`upperarm${tail}`];
    const c = B[`clavicle${tail}`];
    root.fromArray(kind.at[k]).sub(ab.fromArray(kind.at[c])).applyQuaternion(turned[c]).add(spot[c]);
    // The hanging arm, then towards the target.
    b.set(q * 0.09, -0.49, 0.07).applyQuaternion(o.hips).add(root).lerp(h.p, w);
    f0.set(0, -1, 0.12).applyQuaternion(o.hips).lerp(h.f, w).normalize();
    n0.set(-q, 0, -0.15).applyQuaternion(o.hips).lerp(h.n, w).normalize();
    pole.set(q * 0.55, -0.35 - 0.65 * w, -0.8 + 0.65 * w).applyQuaternion(o.chest);
    // How the hand lies at rest: along its fingers, out of its palm.
    a.setFromMatrixColumn(kind.grip[s ? 0 : 1], 2);
    e1.setFromMatrixColumn(kind.grip[s ? 0 : 1], 0).multiplyScalar(s ? 1 : -1);
    c0.copy(e1);
    aim(a, f0, c0, n0, hq);
    limbTo(P, kind, k, B[`lowerarm${tail}`], B[`hand${tail}`], b, hq);
    const f = o.foot[s];
    pole.set(q * 0.22, 0.35, 1).applyQuaternion(o.hips);
    pole.y += 0.75;
    limbTo(P, kind, B[`thigh${tail}`], B[`calf${tail}`], B[`foot${tail}`], f.p, f.q);
  }
}

const known = new WeakMap();
/** What the tracks need to know about a model, measured in it once: `model` as in veh/models.js, `size` = {width}. */
export function describe(model, { width, floor, wheel, bus = false, bike = false }) {
  let i = known.get(model);
  if (i) return i;
  const { at } = model;
  const seat = at.seat ?? at.seat_fl;
  const s = [Math.abs(seat.x), seat.y, seat.z];
  i = { seat: s, floor: floor ?? s[1] - 0.36, width, wheel, bus, bike };
  if (bus) i.door = { rear: 3.8, top: 2 };
  else if (!bike) {
    const hinge = at.door_fl;
    const box = hinge ? bounds(model) : null;
    const h = hinge ? hinge.toArray() : [width / 2 - 0.05, s[1], s[2] + 0.9];
    const d = (i.door = box ?? { rear: s[2] - 0.2, front: s[2] + 0.9, bottom: i.floor, top: s[1] + 0.8, outer: width / 2 });
    d.hinge = h;
    d.open = hinge ? 1.1 : 0;
    // Handles sit just below the window, a hand's breadth from the rear edge.
    const belt = Math.min(d.bottom + 0.62 * Math.min(1, d.top - d.bottom), s[1] + 0.42);
    d.handle = [d.outer + 0.02, belt, d.rear + 0.13];
    d.pull = [d.outer - 0.12, Math.min(belt - 0.06, s[1] + 0.22), d.rear + 0.42];
  }
  known.set(model, i);
  return i;
}
/** Extent of the left front door in the frame of the vehicle. */
function bounds(model) {
  const { position: p, skinIndex } = model.geometry.attributes;
  const part = model.part('door_fl');
  const d = { rear: Infinity, front: -Infinity, bottom: Infinity, top: -Infinity, outer: 0 };
  for (let i = 0; i < p.count; i++) {
    if (skinIndex.getX(i) !== part) continue;
    const y = p.getY(i);
    const z = p.getZ(i);
    d.rear = Math.min(d.rear, z);
    d.front = Math.max(d.front, z);
    d.bottom = Math.min(d.bottom, y);
    d.top = Math.max(d.top, y);
  }
  // The skin near the handle, without the mirror.
  for (let i = 0; i < p.count; i++) if (skinIndex.getX(i) === part && p.getZ(i) < d.rear + 0.35) d.outer = Math.max(d.outer, p.getX(i));
  return d.outer ? d : null;
}
