/**
 * Feet on the ground, worked out after the clips: a foot that carries the body keeps its place in the world, soles follow
 * slopes, kerbs and stairs, and the hips come down to the lower foot. Whoever turns on the spot takes small steps.
 *
 * After src/characters/legs.ts of istanbul-two-sides by Muhammet Emin Akyüz (MIT, see js/vendor/ported.LICENSE), written anew
 * for our poses and without its way of braking.
 */
import * as THREE from '../vendor/three.module.min.js';
import { B } from './clips.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
const ease = (t) => t * t * (3 - 2 * t);
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

/** How far a planted foot may stay behind a walking and a standing body (m), and turn away from it (rad). */
const SLIP = 0.16, HALT = 0.34, TWIST = 0.6;
/** A sole lower than this may carry the body (m). */
const LOW = 0.045;
/** Seconds of a small step back under a standing body. */
const STEP = 0.3;

const hip = V(), at = V(), ankle = V(), heel = V(), ball = V(), mid = V(), to = V(), k1 = V(), k2 = V(), n = V(), axis = V(), v = V();
const qp = Q(), qt = Q(), qc = Q(), qf = Q(), r = Q();

class Leg {
  constructor(tail) {
    this.tail = tail;
    this.slip = new THREE.Vector2();
    this.from = new THREE.Vector2();
    this.spin = 0;
    this.reset();
  }
  reset() {
    this.fresh = true;
    this.slip.set(0, 0);
    this.twist = this.dy = this.slope = 0;
    this.step = -1;
    this.planted = false;
    this.probe = Infinity;
    this.under = this.front = 0;
  }
}

export class Feet {
  constructor() {
    this.legs = [new Leg('_l'), new Leg('_r')];
    this.w = 0;
    this.drop = 0;
    this.x = this.y = this.z = this.yaw = 0;
  }
  reset() {
    this.w = this.drop = 0;
    for (const l of this.legs) l.reset();
  }

  /**
   * Changes the pose P, whose solved form is `s`. `root` = {x, y, z, yaw, scale}; `want` 0..1: how far the legs follow the
   * ground; `lock`: may a foot stay behind; `speed`: how fast the body goes; `ground(x, z, y)`: height there.
   * True if anything changed: the caller solves again.
   */
  frame(P, s, kind, root, dt, { want = 1, lock = true, speed = 0, ground }) {
    this.w = damp(this.w, want, want < this.w ? 25 : 12, dt);
    if (this.w < 0.02) {
      if (!want) this.reset();
      return false;
    }
    const { x, y, z, yaw, scale: k } = root;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const moved = Math.hypot(x - this.x, z - this.z);
    let turned = yaw - this.yaw;
    turned -= Math.round(turned / (2 * Math.PI)) * 2 * Math.PI;
    // Put somewhere else, or carried by something.
    const jump = moved > Math.max(0.3, speed * dt * 3) || (speed < 0.3 && moved > 0.6 * dt + 0.01);
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    const still = speed < 0.3;
    let low = Infinity;
    for (const l of this.legs) {
      const f = B[`foot${l.tail}`];
      const t = B[`ball${l.tail}`];
      ankle.fromArray(s.p, f * 3);
      qf.fromArray(s.q, f * 4);
      const rest = kind.at[f];
      heel.set(0, -rest[1], -0.05).applyQuaternion(qf).add(ankle);
      ball.set(kind.at[t][0] - rest[0], -rest[1], kind.at[t][2] - rest[2]).applyQuaternion(qf).add(ankle);
      const fresh = l.fresh || jump;
      if (fresh) l.reset();
      l.fresh = false;
      // Middle of the sole in the world, as the clip has it.
      const mx = ((heel.x + ball.x) / 2) * k;
      const mz = ((heel.z + ball.z) / 2) * k;
      const wx = x + mx * cos + mz * sin;
      const wz = z + mz * cos - mx * sin;
      const dx = fresh ? 0 : wx - l.wx;
      const dz = fresh ? 0 : wz - l.wz;
      l.wx = wx;
      l.wz = wz;
      const sole = Math.min(heel.y, ball.y) * k;
      const fast = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
      l.planted = lock && !fresh && l.step < 0 && sole < LOW && fast < speed * 0.6 + 0.9;
      if (l.planted) {
        l.slip.x -= dx;
        l.slip.y -= dz;
        l.twist = clamp(l.twist - turned, -TWIST, TWIST);
        l.slip.clampLength(0, still ? HALT : Math.max(SLIP, l.slip.length() - dt));
      } else if (l.step < 0) {
        const e = Math.exp(-9 * dt);
        l.slip.multiplyScalar(e);
        l.twist *= e;
      }
      if (!still) l.step = -1;
      else if (l.step >= 0) {
        l.step = Math.min(1, l.step + dt / STEP);
        const e = 1 - ease(l.step);
        l.slip.copy(l.from).multiplyScalar(e);
        l.twist = l.spin * e;
        if (l.step >= 1) l.step = -1;
      }
      // The ground under heel and ball; a foot at rest asks only once.
      const px = wx + l.slip.x;
      const pz = wz + l.slip.y;
      if (!l.planted || Math.abs(px - l.px) + Math.abs(pz - l.pz) + Math.abs(yaw - l.asked) > 0.02 || fresh) {
        l.px = px;
        l.pz = pz;
        l.asked = yaw;
        const half = (Math.hypot(ball.x - heel.x, ball.z - heel.z) * k) / 2;
        const a = Math.atan2(ball.x - heel.x, ball.z - heel.z) + yaw + l.twist;
        const ux = Math.sin(a) * half;
        const uz = Math.cos(a) * half;
        l.under = ground(px - ux, pz - uz, y) - y;
        l.front = ground(px + ux, pz + uz, y) - y;
        l.half = half;
        // A foot on its way up is lifted before it gets to the step.
        l.next = l.planted || still ? -9 : ground(px + ux + sin * 0.2, pz + uz + cos * 0.2, y) - y;
        if (Math.abs(l.under) > 0.6) l.under = 0;
        if (Math.abs(l.front) > 0.6) l.front = l.under;
        if (Math.abs(l.next) > 0.6) l.next = -9;
      }
      const rise = (l.front - l.under) / Math.max(0.08, l.half * 2);
      const flat = Math.abs(rise) > 0.5;
      const e = 1 - Math.exp(-16 * dt);
      l.slope += ((flat ? 0 : Math.atan(rise)) - l.slope) * (fresh ? 1 : e);
      let up = flat ? Math.max(l.under, l.front) : (l.under + l.front) / 2;
      if (!l.planted) up = Math.max(up, l.next);
      // Out of the floor when the clip has the sole in it.
      up -= Math.min(0, sole);
      l.dy = fresh ? up : damp(l.dy, up, up > l.dy ? 40 : 24, dt);
      let need = l.dy;
      if (l.planted) {
        // Down as far as a foot that stays beside or behind the body needs it.
        hip.fromArray(s.p, B[`thigh${l.tail}`] * 3);
        const long = this.length(kind, l);
        const ax = (ankle.x - hip.x) * k + l.slip.x * cos - l.slip.y * sin;
        const az = (ankle.z - hip.z) * k + l.slip.x * sin + l.slip.y * cos;
        need = Math.min(need, l.dy + ankle.y * k + Math.sqrt(Math.max(0.2, (long * k) ** 2 - ax * ax - az * az)) - hip.y * k);
      }
      low = Math.min(low, Math.max(need, l.dy - 0.09));
    }
    if (still && lock && this.legs[0].step < 0 && this.legs[1].step < 0) {
      const off = (l) => (l.planted ? Math.max(l.slip.length() / 0.05, Math.abs(l.twist) / 0.25) : 0);
      const l = off(this.legs[0]) > off(this.legs[1]) ? this.legs[0] : this.legs[1];
      if (off(l) > 1) {
        l.step = 0;
        l.from.copy(l.slip);
        l.spin = l.twist;
      }
    }
    this.drop = damp(this.drop, clamp(low, -0.35, 0.1), 14, dt);
    const drop = (this.drop * this.w) / k;
    P.h[1] += drop / kind.hipY;
    qp.fromArray(s.q, B.pelvis * 4);
    for (const l of this.legs) this.bend(P, s, kind, l, drop, k, sin, cos);
    return true;
  }

  length(kind, l) {
    const [a, b, c] = [kind.at[B[`thigh${l.tail}`]], kind.at[B[`calf${l.tail}`]], kind.at[B[`foot${l.tail}`]]];
    return (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) + Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2])) * 0.998;
  }

  /** Brings the ankle to its place; the knee keeps its plane. */
  bend(P, s, kind, l, drop, k, sin, cos) {
    const i = B[`thigh${l.tail}`];
    const j = B[`calf${l.tail}`];
    const f = B[`foot${l.tail}`];
    const t = B[`ball${l.tail}`];
    hip.fromArray(s.p, i * 3);
    hip.y += drop;
    qt.fromArray(s.q, i * 4);
    qc.fromArray(s.q, j * 4);
    qf.fromArray(s.q, f * 4);
    ankle.fromArray(s.p, f * 3);
    // The sole turns about its middle: onto the slope, and back to the way it stood on the ground.
    const rest = kind.at[f];
    heel.set(0, -rest[1], -0.05).applyQuaternion(qf);
    ball.set(kind.at[t][0] - rest[0], -rest[1], kind.at[t][2] - rest[2]).applyQuaternion(qf);
    mid.addVectors(heel, ball).multiplyScalar(0.5).add(ankle);
    axis.set(ball.z - heel.z, 0, heel.x - ball.x).normalize();
    r.setFromAxisAngle(axis, -l.slope * this.w).multiply(qp0.setFromAxisAngle(Y, l.twist * this.w));
    to.subVectors(ankle, mid).applyQuaternion(r).add(mid);
    qf.premultiply(r);
    to.x += ((l.slip.x * cos - l.slip.y * sin) / k) * this.w;
    to.z += ((l.slip.x * sin + l.slip.y * cos) / k) * this.w;
    to.y += (l.dy * this.w + (l.step >= 0 ? Math.sin(Math.PI * l.step) * (0.03 + 0.1 * l.from.length()) : 0)) / k;

    k1.fromArray(kind.at[j]).sub(v.fromArray(kind.at[i])).applyQuaternion(qt);
    k2.fromArray(kind.at[f]).sub(v.fromArray(kind.at[j])).applyQuaternion(qc);
    n.subVectors(to, hip);
    const l1 = k1.length();
    const l2 = k2.length();
    const d = clamp(n.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9985);
    const now = Math.PI - k1.angleTo(k2);
    const then = Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    at.copy(X).applyQuaternion(qt);
    r.setFromAxisAngle(at, now - then);
    qc.premultiply(r);
    k2.applyQuaternion(r).add(k1).normalize();
    r.setFromUnitVectors(k2, n.normalize());
    qt.premultiply(r);
    qc.premultiply(r);
    write(P, i, qp, qt);
    write(P, j, qt, qc);
    write(P, f, qc, qf);
  }
}
const qp0 = Q();
const local = Q();
const write = (P, b, over, q) => local.copy(over).conjugate().multiply(q).toArray(P.r, b * 4);
