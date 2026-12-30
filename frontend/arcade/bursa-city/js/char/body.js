/** One animated person: gaits, looping clips, one-shot actions, held poses, looking and aiming, drawn through rig.js. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, smooth, wrap } from '../core/g.js';
import { rear } from '../gfx/mirror.js';
import { restFeet, steady, steerWith } from './hands.js';
import { B, BONES, Bodies, Clips, Crowd, Pose, giveRow, solve, store, takeRow } from './rig.js';

const FULL = new Set(['roll', 'climb', 'fall_down', 'get_up', 'knockback', 'jump_start', 'land', 'sit_down', 'stand_up', 'bat_heavy']);
/** one-shots that end in a pose worth keeping */
const STAY = new Set(['fall_down', 'hands_up', 'sit_down']);
/** Clips with both hands on a wheel or a bar. */
const HANDS = /^(drive|ride_bike|pedal)$/;
const SITS = /^(drive|sit)$/;
/** From the floor up to the ankle. */
const ANKLE = 0.11;
const SEATED = /^(sit|drive|tea|tavla|ride_bike|pedal)/;
const FAR = 24;
export const SIGHT = 150;

let P, Q, F0;
let upper = null;
/** The right arm alone: what carries a bat. */
let arm = null;

let phase = null;

function prepare() {
  P = new Pose();
  Q = new Pose();
  F0 = new Pose();
  const under = (names, w, spine = {}) => {
    const m = new Float32Array(BONES.length);
    BONES.forEach((n, i) => {
      if (n in spine) m[i] = spine[n];
      else if (names.test(n)) m[i] = w;
    });
    return m;
  };
  const top = /^(clavicle|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|neck|head)/i;
  upper = under(top, 1, { spine_01: 0.35, spine_02: 0.75, spine_03: 1 });
  arm = under(/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky).*_r$/i, 1, { clavicle_r: 0.4 });
  // Where in each gait the left foot is furthest forward, so that gaits can be mixed in step.
  phase = {};
  const any = Object.values(Bodies)[0];
  for (const n of ['walk', 'walk_formal', 'walk_carry', 'jog', 'sprint', 'crouch_walk']) {
    const c = Clips[n];
    if (!c) continue;
    let best = -Infinity;
    for (let f = 0; f < c.frames - 1; f++) {
      P.sample(c, f / 30);
      const s = solve(P, any, true);
      const z = s.p[B.ball_l * 3 + 2] - s.p[B.ball_r * 3 + 2];
      if (z > best) [best, phase[n]] = [z, f / (c.frames - 1)];
    }
  }
}

const M = new THREE.Matrix4();
const M2 = new THREE.Matrix4();
const ball = new THREE.Sphere(new THREE.Vector3(), 1.4);
const frustum = new THREE.Frustum();
let seen = -1;
const reach = { at: new THREE.Vector3(), axis: null, R: 0, turn: 0 };
const bar = { grips: [{ at: new THREE.Vector3() }, { at: new THREE.Vector3() }] };

/** Matrix of a bone in the space of the model, relative to its rest pose. */
function boneMatrix(s, body, b, out) {
  const q = new THREE.Quaternion().fromArray(s.q, b * 4);
  out.makeRotationFromQuaternion(q);
  const at = new THREE.Vector3(...body.at[b]).applyQuaternion(q);
  return out.setPosition(s.p[b * 3] - at.x, s.p[b * 3 + 1] - at.y, s.p[b * 3 + 2] - at.z);
}

export class Body {
  constructor(model, { variant = 0, scale = 1, tone = 1, formal = false } = {}) {
    if (!P) prepare();
    this.set(model, variant);
    this.scale = scale;
    this.tone = tone;
    this.formal = formal;
    this.row = -1;
    this.phase = Math.random();
    this.clock = Math.random() * 3;
    /** what the owner sets each frame */
    this.speed = 0;
    this.strafe = 0;
    this.crouch = 0;
    this.lean = 0;
    this.tilt = 0;
    this.look = null;
    this.aimPitch = 0;
    this.shown = false;
    this.loop = null;
    this.loopTime = 0;
    this.action = null;
    this.over = null;
    this.overW = 0;
    this.fade = 0;
    this.fadeTime = 0.2;
    this.old = new Pose();
    this.last = new Pose();
    this.headX = this.headY = 0;
    this.matrix = new THREE.Matrix4();
    this.held = null;
    this.ragdoll = null;
    this.skip = Math.floor(Math.random() * 8);
    this.waited = 0;
  }

  set(model, variant = 0) {
    this.kind = Bodies[model] ?? Bodies.m_adult ?? Object.values(Bodies)[0];
    this.layer = clamp(Math.trunc(variant) || 0, 0, this.kind.layers - 1);
  }

  /** Freezes the present pose and lets it fade out over the new one. */
  cut(seconds = 0.2) {
    this.old.copy(this.last);
    this.fade = 1;
    this.fadeTime = seconds;
  }

  /**
   * loop: true replaces the base until the next call ('idle' and the gaits give it back to the feet);
   * loop: false plays once on top and resolves when done.
   */
  play(name, { loop = Clips[name]?.loop ?? false, rate = 1, fade = 0.18, full, from = 0, to = 1 } = {}) {
    const c = Clips[name];
    if (!c) return Promise.resolve(false);
    if (loop || STAY.has(name)) {
      this.end(false);
      const back = name === 'idle' || name === 'walk' || name === 'jog' || name === 'sprint';
      const next = back ? null : name;
      // The style of walking is not a pose of its own.
      this.gait = name === 'walk_carry' || name === 'walk_formal' ? name : null;
      const pose = this.gait ? null : next;
      if (pose === this.loop && loop) return Promise.resolve(true);
      this.cut(fade);
      this.loop = pose;
      this.loopTime = loop ? (SEATED.test(name) ? Math.random() * c.length : 0) : 0;
      this.loopRate = rate;
      return loop ? Promise.resolve(true) : new Promise((done) => (this.stay = { done, left: c.length / rate }));
    }
    this.end(false);
    if (name === 'get_up' || name === 'stand_up') {
      this.cut(fade);
      this.loop = null;
    }
    return new Promise((done) => {
      this.action = { c, t: from * c.length, end: to * c.length, rate, fade: Math.min(fade, c.length / 3), w: 0, full: full ?? FULL.has(name), done };
    });
  }

  /** Stops a one-shot. */
  end(ok = true) {
    const a = this.action;
    this.action = null;
    if (a) {
      this.cut(0.15);
      a.done(ok);
    }
    if (this.stay) {
      const { done } = this.stay;
      this.stay = null;
      done(ok);
    }
  }

  /** Overlay on the upper body while the legs go on ('pistol_aim', 'phone', 'block', …) or null. */
  overlay(name, rate = 1) {
    if (name && !Clips[name]) name = null;
    if (name && this.over !== name) {
      this.over = name;
      this.overTime = 0;
      this.overRate = rate;
    }
    this.overOn = !!name;
  }

  gaits() {
    const v = Math.abs(this.speed) / this.scale;
    if (this.gait === 'walk_carry') return [['idle', 0], ['walk_carry', Clips.walk_carry.speed]];
    if (this.crouch > 0.5) return [['crouch', 0], ['crouch_walk', Clips.crouch_walk.speed]];
    const walk = this.gait === 'walk_formal' || this.formal ? 'walk_formal' : 'walk';
    const list = [['idle', 0], [walk, Clips[walk].speed], ['jog', Clips.jog.speed], ['sprint', Clips.sprint.speed]];
    for (let i = 1; i < 3; i++) if (v <= list[i][1]) return [list[i - 1], list[i]];
    return [list[2], list[3]];
  }

  walkPose(dt) {
    const v = Math.abs(this.speed) / this.scale;
    const [a, b] = this.gaits();
    const t = clamp((v - a[1]) / (b[1] - a[1]), 0, 1);
    const ca = Clips[a[0]];
    const cb = Clips[b[0]];
    // Stride length of the mix; above the fastest gait the legs simply go quicker.
    const cycle = a[1] ? ca.length * (1 - t) + cb.length * t : cb.length;
    const pace = a[1] ? a[1] + (b[1] - a[1]) * t : b[1];
    const rate = v < 0.05 ? 0 : a[1] ? v / pace : clamp(v / b[1], 0.45, 1);
    this.phase = (this.phase + (dt * rate * Math.sign(this.speed || 1)) / cycle + 1) % 1;
    const at = (c, n) => (phase[n] === undefined ? this.clock : ((this.phase + phase[n]) % 1) * c.length);
    P.sample(ca, at(ca, a[0]));
    if (t > 0.001) P.blend(Q.sample(cb, at(cb, b[0])), a[1] ? t : smooth(0, 0.55, t));
  }

  animate(dt) {
    this.clock += dt;
    const c = Clips[this.loop];
    if (c) {
      this.loopTime += dt * (this.loopRate ?? 1);
      P.sample(c, this.loopTime);
      if (this.stay && (this.stay.left -= dt) <= 0) {
        const { done } = this.stay;
        this.stay = null;
        done(true);
      }
    } else {
      this.walkPose(dt);
      if (this.strafe) {
        P.turn(B.pelvis, 0, 1, 0, this.strafe);
        P.turn(B.spine_01, 0, 1, 0, -this.strafe * 0.5);
        P.turn(B.spine_02, 0, 1, 0, -this.strafe * 0.5);
      }
    }
    this.overW = damp(this.overW, this.overOn ? 1 : 0, 14, dt);
    if (this.over && this.overW > 0.01) {
      this.overTime += dt * this.overRate;
      P.blend(Q.sample(Clips[this.over], this.overTime), this.overW, this.over === 'bat_idle' ? arm : upper);
      // A pistol nobody points at anything is held low.
      if (this.over === 'pistol_idle') for (const b of [B.upperarm_l, B.upperarm_r]) P.turn(b, 1, 0, 0, 0.7 * this.overW);
    } else if (!this.overOn) this.over = null;
    const a = this.action;
    if (a) {
      a.t += dt * a.rate;
      const w = Math.min(1, a.t / a.fade, Math.max(0, (a.end - a.t) / a.fade));
      Q.sample(a.c, a.t);
      const legs = a.full ? 1 : 1 - clamp((Math.abs(this.speed) - 0.2) / 0.8, 0, 1);
      if (c && !a.full && SEATED.test(this.loop)) P.blend(Q, w, upper);
      else {
        P.blend(Q, w, upper);
        P.blend(Q, w * legs);
      }
      if (a.t >= a.end) {
        this.action = null;
        a.done(true);
      }
    }
    if (this.fade > 0) {
      this.fade = Math.max(0, this.fade - dt / this.fadeTime);
      F0.copy(this.old);
      P.blend(F0, smooth(0, 1, this.fade));
    }
    this.last.copy(P);
  }

  /** Additions that are not part of the clips. */
  finish(dt, heading, pos) {
    let hx = 0;
    let hy = 0;
    if (this.look) {
      const t = this.look.pos ?? this.look;
      const d = Math.hypot(t.x - pos.x, t.z - pos.z);
      const yaw = wrap(Math.atan2(t.x - pos.x, t.z - pos.z) - heading);
      if (d > 0.4 && Math.abs(yaw) < 1.9) {
        hy = clamp(yaw, -1.15, 1.15);
        hx = clamp(Math.atan2((t.y ?? pos.y) - pos.y + (this.look.high ?? 0), d), -0.5, 0.5);
      }
    }
    this.headY = damp(this.headY, hy, 7, dt);
    this.headX = damp(this.headX, hx, 7, dt);
    if (Math.abs(this.headY) + Math.abs(this.headX) > 0.01) {
      const share = [[B.spine_03, 0.2], [B.neck_01 ?? B.neck, 0.35], [B.Head ?? B.head, 0.45]];
      for (const [b, w] of share) {
        if (b === undefined) continue;
        P.turn(b, 0, 1, 0, this.headY * w);
        P.turn(b, 1, 0, 0, -this.headX * w);
      }
    }
    if (this.overW > 0.01 && this.aimPitch) {
      P.turn(B.spine_02, 1, 0, 0, -this.aimPitch * 0.5 * this.overW);
      P.turn(B.spine_03, 1, 0, 0, -this.aimPitch * 0.5 * this.overW);
    }
    if (this.lean) P.turn(B.pelvis, 0, 0, 1, this.lean);
    if (this.tilt) P.turn(B.spine_01, 1, 0, 0, this.tilt);
  }

  /**
   * Advances and draws. `seat` = {matrix, x, y, z, wheel}: the hips go to that point of the vehicle's frame, a driver's
   * hands to its wheel.
   */
  update(dt, pos, heading, seat = null) {
    const cam = G.camera;
    if (seen !== G.frame) {
      seen = G.frame;
      frustum.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    }
    const d = Math.hypot(pos.x - cam.position.x, pos.y + 1 - cam.position.y, pos.z - cam.position.z);
    ball.center.set(pos.x, pos.y + 0.9, pos.z);
    this.distance = d;
    this.shown = !this.hidden && d < SIGHT && (d < 14 || frustum.intersectsSphere(ball) || rear.sees(ball));
    if (!this.shown) {
      giveRow(this.row);
      this.row = -1;
      // Nobody sees it, but clips still have to end.
      if (this.action || this.stay || this.loop) this.ticks(dt);
      return;
    }
    const fresh = this.row < 0;
    if (fresh && (this.row = takeRow()) < 0) return this.ticks(dt);
    this.waited += dt;
    const every = d < 26 ? 1 : d < 55 ? 2 : 4;
    const far = d > FAR;
    if (fresh || this.main || (G.frame + this.skip) % every === 0) {
      const step = this.waited;
      this.waited = 0;
      if (this.ragdoll) P.copy(this.ragdoll.pose);
      else {
        this.animate(step);
        this.finish(step, heading, pos);
      }
      let s = solve(P, this.kind, far);
      const hold = seat?.wheel && HANDS.test(this.loop) && !far && !this.ragdoll;
      this.holds = damp(this.holds ?? 0, hold && !this.action ? 1 - this.overW : 0, 9, step);
      if (hold && this.holds > 0.02) {
        const { wheel } = seat;
        const h = B.pelvis * 3;
        const k = this.scale;
        // From the vehicle's frame into that of the body.
        const into = (p, out) => out.set((p.x - seat.x) / k + s.p[h], (p.y - seat.y) / k + s.p[h + 1], (p.z - seat.z) / k + s.p[h + 2]);
        if (wheel.grips) {
          for (let i = 0; i < 2; i++) {
            into(wheel.grips[i].at, bar.grips[i].at);
            bar.grips[i].out = wheel.grips[i].out;
          }
        } else {
          into(wheel.at, reach.at);
          reach.axis = wheel.axis;
          reach.R = wheel.R / k;
          reach.turn = wheel.turn;
        }
        steerWith(P, s, this.kind, wheel.grips ? bar : reach, this.holds);
        s = solve(P, this.kind, far);
      }
      // Clear of the floor on a high seat, the feet stay as they are.
      const h = B.pelvis * 3 + 1;
      const ankle = seat?.floor === undefined || far || this.ragdoll ? -9 : (seat.floor + ANKLE - seat.y) / this.scale + s.p[h];
      this.treads = damp(this.treads ?? 0, SITS.test(this.loop) && ankle > s.p[B.foot_l * 3 + 1] ? 1 - this.overW : 0, 9, step);
      if (this.treads > 0.02 && ankle > -9) {
        restFeet(P, s, this.kind, ankle, seat.legs / this.scale, seat.wheel ? 0.5 : 0.2, this.treads);
        s = solve(P, this.kind, far);
      }
      // The free hand comes up under the raised pistol.
      const two = this.held && !far && !this.ragdoll && /^pistol_(aim|idle)$/.test(this.over) ? G.held?.grip(this.held.kind) : null;
      this.steadied = damp(this.steadied ?? 0, two?.second ? this.overW : 0, 14, step);
      if (two?.second && this.steadied > 0.02) {
        const gun = boneMatrix(s, this.kind, B.hand_r, M2).multiply(this.kind.grip[0]).multiply(two.matrix);
        steady(P, s, this.kind, gun, two.second.at, 1, this.steadied);
        s = solve(P, this.kind, far);
      }
      store(this.row, s, this.kind, !!seat?.eyes);
      this.hipAt = [s.p[B.pelvis * 3], s.p[B.pelvis * 3 + 1], s.p[B.pelvis * 3 + 2]];
      this.solved = s;
      if (this.held) {
        const left = this.held.hand === 'left' ? 1 : 0;
        this.grip = boneMatrix(s, this.kind, left ? B.hand_l : B.hand_r, this.grip ?? new THREE.Matrix4()).multiply(this.kind.grip[left]);
      }
    }
    const k = this.scale;
    if (this.ragdoll) {
      this.matrix.copy(this.ragdoll.root);
    } else if (seat) {
      const h = this.hipAt;
      this.matrix.copy(seat.matrix).multiply(M2.makeTranslation(seat.x - h[0] * k, seat.y - h[1] * k, seat.z - h[2] * k));
      if (k !== 1) this.matrix.multiply(M2.makeScale(k, k, k));
    } else {
      this.matrix.makeRotationY(heading);
      if (k !== 1) this.matrix.multiply(M2.makeScale(k, k, k));
      this.matrix.setPosition(pos.x, pos.y, pos.z);
    }
    Crowd.put(this.kind, this.matrix, this.row, this.layer, this.tone, far);
    if (this.held && this.grip && d < 60) G.held?.put(this.held.kind, M2.multiplyMatrices(this.matrix, this.grip), this.held);
  }

  ticks(dt) {
    this.loopTime += dt;
    const a = this.action;
    if (a && (a.t += dt * a.rate) >= a.end) {
      this.action = null;
      a.done(true);
    }
    if (this.stay && (this.stay.left -= dt) <= 0) {
      const { done } = this.stay;
      this.stay = null;
      done(true);
    }
  }

  /** The pose of now, solved, for starting a ragdoll. */
  now() {
    P.copy(this.last);
    return solve(P, this.kind, false);
  }

  /** World position of a bone from the last drawn pose of this body. */
  joint(name, out = new THREE.Vector3()) {
    const s = this.now();
    const b = B[name] * 3;
    return out.set(s.p[b], s.p[b + 1], s.p[b + 2]).applyMatrix4(this.matrix);
  }

  dispose() {
    this.end(false);
    giveRow(this.row);
    this.row = -1;
    this.hidden = true;
  }
}
