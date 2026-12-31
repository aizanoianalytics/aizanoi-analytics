/** One animated person: gaits, looping clips, one-shot actions, held poses, looking and aiming, drawn through rig.js. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, smooth, wrap } from '../core/g.js';
import { hidden } from '../gfx/seen.js';
import { inSight } from '../gfx/sight.js';
import { pose as postured } from './boarding.js';
import { Feet } from './feet.js';
import { drawWorn } from './worn.js';
import { restFeet, steady, steerWith } from './hands.js';
import { Blink, mouth } from './face.js';
import { HABITS, ON_THE_WAY, move } from './moves.js';
import { B, BONES, Bodies, Clips, Crowd, Pose, alive, coarse, dyed, giveRow, solve, store, takeRow } from './rig.js';

const FULL = new Set(['roll', 'climb', 'fall_down', 'get_up', 'knockback', 'jump_start', 'land', 'sit_down', 'stand_up', 'bat_heavy', 'bat_a', 'kick', 'dodge_back', 'dodge_l', 'dodge_r']);
/** one-shots that end in a pose worth keeping */
const STAY = new Set(['fall_down', 'hands_up', 'sit_down']);
/** Clips with both hands on a wheel or a bar. */
const HANDS = /^(drive|ride_bike|pedal)$/;
const SITS = /^(drive|sit)$/;
/** From the floor up to the ankle. */
const ANKLE = 0.11;
/** Nobody starts these in step with a neighbour. */
const RANDOM = /^(sit|drive|tea|tavla|ride_bike|pedal|talk|listen|phone|idle|guard)/;
/** Hands on something with the pistol or rifle up. */
const AIMED = /^(pistol|rifle)_(aim|idle)$/;
const SEATED = /^(sit|drive|tea|tavla|ride_bike|pedal)/;
/** Close to the ground, the feet flat on it. */
const LOW = /^(squat|cower|kneel)$/;
/** Loops in which one stands on both feet: these keep their place on the ground. */
const STANDS = /^(idle|talk|phone|listen|refuse|guard|block|pistol|rifle|bat|consume|lean|insult)/;
/** One-shots that move the feet off the spot themselves. */
const LEAPS = /^(roll|climb|fall|get_up|knockback|jump|land|sit|stand|dodge|swim|death)/;
/**
 * The clip of a name for a man and for a woman: the names are those the game asks for. The people come from Microsoft
 * Rocketbox, and so do these clips, taken from people for these very bodies.
 */
const HIS = { idle: 'idle_m', walk: 'walk_m', walk_formal: 'walk_m', stroll: 'stroll_m', jog: 'run_m', sprint: 'sprint_m', talk: 'talk_m', talk2: 'talk_2', phone: 'phone_m', listen: 'listen_m', sit: 'sit_m', wave: 'wave_m', fall: 'fall_m', land: 'land_m', jump: 'jump_m', look: 'idle_look', shift: 'idle_shift' };
const HERS = { ...HIS, idle: 'idle_f', walk: 'walk_f', walk_formal: 'walk_f', stroll: 'stroll_f', jog: 'run_f', talk: 'talk_f', talk2: 'talk_f2', phone: 'phone_f', listen: 'listen_f', sit: 'sit_f', look: 'idle_look_f', shift: 'idle_shift_f' };
/** Some men stroll with looser arms. */
const LOOSE = { ...HIS, stroll: 'walk_relaxed' };
const FAR = 24;
/** Feet are looked after up to here. */
const NEAR = 17;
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
  for (const n in Clips) {
    if (!Clips[n].speed) continue;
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

const old1 = new THREE.Quaternion();
const old2 = new THREE.Quaternion();
const tmp = new THREE.Vector3();
const NEW = new Float32Array(3);
/** Half of the rotation vector of a quaternion, into `out` at i. */
function half(q, out, i, k = 1) {
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const l = Math.hypot(q.x, q.y, q.z);
  const s = l < 1e-6 ? k : (Math.atan2(l, q.w) / l) * k;
  out[i] = q.x * s;
  out[i + 1] = q.y * s;
  out[i + 2] = q.z * s;
}
const ROOT = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
const how = { want: 0, lock: true, speed: 0, ground: null };
const M2 = new THREE.Matrix4();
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
  // As in person.js: one shape for all, whatever comes later.
  brolly = undefined; worn = undefined; gait = null; loopRate = 1; stance = null; board = null; airborne = false; ground = null; hidden = false;
  distance = 1e9; seen = false; holds = 0; treads = 0; steadied = 0; hipAt = null; solved = null; bones = undefined; blink = undefined; open = 0;
  overOn = false; overTime = 0; overRate = 1; grip = undefined; swings = false; stiff = false; second = false; struck = undefined; reach = undefined;
  stay = undefined; aimYaw = 0; main = false; row = -1; shown = false; waited = 0; speed = 0;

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
    this.prev = new Pose();
    this.lastDt = 0;
    /** What is left of the pose before the last cut: half rotation vectors and their speeds, the shift of the hips. */
    this.off = new Float32Array(BONES.length * 3);
    this.way = new Float32Array(BONES.length * 3);
    this.offH = new Float32Array(3);
    this.first = null;
    this.feet = new Feet();
    this.rest = 4 + Math.random() * 14;
    this.headX = this.headY = 0;
    this.matrix = new THREE.Matrix4();
    this.held = null;
    /** Colours of the clothes against the picture ({top, legs}, wardrobe.js), and −1 … 1 slender or stout. */
    this.dress = null;
    this.girth = 0;
    this.ragdoll = null;
    this.skip = Math.floor(Math.random() * 8);
    this.waited = 0;
  }

  set(model, variant = 0) {
    this.kind = Bodies[model] ?? Bodies.m_adult ?? Object.values(Bodies)[0];
    const { index } = this.kind;
    this.names = index.sex === 'female' ? HERS : Math.random() < 0.35 ? LOOSE : HIS;
    /** Old people walk bent. */
    this.stoop = index.age > 60 ? 0.1 + Math.random() * 0.12 : 0;
    this.paces = null;
    this.layer = clamp(Math.trunc(variant) || 0, 0, this.kind.layers - 1);
  }

  /** The next pose may be any other: what is between them dies away while the limbs keep their swing. */
  cut(seconds = 0.2) {
    // Nobody has seen a pose of this body yet: nothing to go on from.
    if (!this.seen) return void (this.fade = 0);
    this.old.copy(this.last);
    this.fade = 1;
    this.fadeTime = seconds;
    this.first = null;
    this.swings = this.lastDt > 0 && !this.stiff;
    if (this.swings) {
      const { off, way } = this;
      for (let b = 0; b < BONES.length; b++) {
        old1.fromArray(this.last.r, b * 4).multiply(old2.fromArray(this.prev.r, b * 4).conjugate());
        half(old1, way, b * 3, 1 / this.lastDt);
        // Never faster than a limb goes.
        const v = Math.hypot(way[b * 3], way[b * 3 + 1], way[b * 3 + 2]);
        if (v > 5) for (let i = 0; i < 3; i++) way[b * 3 + i] *= 5 / v;
      }
      off.fill(0);
    } else this.way.fill(0);
    this.stiff = false;
  }

  /** The body was in this pose a moment ago (somebody else moved it). */
  from(pose) {
    this.seen = true;
    this.last.copy(pose);
    this.stiff = true;
  }

  /** The frame of the body jumps: `m` takes the old one into the new one. The last pose goes along. */
  rebase(m) {
    const { hipY, at } = this.kind;
    const p = tmp.set(this.last.h[0] * hipY + at[B.pelvis][0], this.last.h[1] * hipY + at[B.pelvis][1], this.last.h[2] * hipY + at[B.pelvis][2]).applyMatrix4(m);
    for (let i = 0; i < 3; i++) this.last.h[i] = (p.getComponent(i) - at[B.pelvis][i]) / hipY;
    old2.setFromRotationMatrix(M2.extractRotation(m));
    old1.fromArray(this.last.r, B.pelvis * 4).premultiply(old2).toArray(this.last.r, B.pelvis * 4);
    old1.fromArray(this.prev.r, B.pelvis * 4).premultiply(old2).toArray(this.prev.r, B.pelvis * 4);
  }

  /** Lays what is left of the old pose over P. After orangeduck's inertialized transitions (MIT, js/vendor/ported.LICENSE). */
  carry(dt) {
    const n = BONES.length;
    const { off, way, offH, old } = this;
    if (!this.first) {
      for (let b = 0; b < n; b++) {
        const i = b * 3;
        // The old pose, moved on by its own swing, against the new one.
        const l = Math.hypot(way[i], way[i + 1], way[i + 2]) * dt;
        const s = l > 1e-6 ? Math.sin(l) / l * dt : dt;
        old1.set(way[i] * s, way[i + 1] * s, way[i + 2] * s, Math.cos(l)).multiply(old2.fromArray(old.r, b * 4));
        half(old1.multiply(old2.fromArray(P.r, b * 4).conjugate()).normalize(), off, i);
      }
      for (let i = 0; i < 3; i++) offH[i] = old.h[i] - P.h[i];
      this.first = this.old.copy(P);
      this.second = true;
    } else {
      if (this.second && dt > 0) {
        // Now the speed of the new pose is known too: only the difference has to die away.
        this.second = false;
        for (let b = 0; b < n; b++) {
          old1.fromArray(P.r, b * 4).multiply(old2.fromArray(old.r, b * 4).conjugate());
          half(old1, NEW, 0, 1 / dt);
          for (let i = 0; i < 3; i++) way[b * 3 + i] = clamp(way[b * 3 + i] - NEW[i], -5, 5) * (this.swings ? 1 : 0);
        }
      }
      const y = 1.386 / clamp(this.fadeTime * 0.42, 0.045, 0.24);
      const e = Math.exp(-y * dt);
      for (let i = 0; i < n * 3; i++) {
        const j = way[i] + off[i] * y;
        off[i] = e * (off[i] + j * dt);
        way[i] = e * (way[i] - j * y * dt);
      }
      for (let i = 0; i < 3; i++) offH[i] *= Math.exp(-y * 0.6 * dt);
    }
    for (let b = 0; b < n; b++) {
      const i = b * 3;
      const l = Math.hypot(off[i], off[i + 1], off[i + 2]);
      if (l < 1e-4) continue;
      const s = Math.sin(l) / l;
      old1.set(off[i] * s, off[i + 1] * s, off[i + 2] * s, Math.cos(l)).multiply(old2.fromArray(P.r, b * 4)).toArray(P.r, b * 4);
    }
    for (let i = 0; i < 3; i++) P.h[i] += offH[i];
  }

  /**
   * loop: true replaces the base until the next call ('idle' and the gaits give it back to the feet);
   * loop: false plays once on top and resolves when done.
   */
  play(name, { loop = Clips[name]?.loop ?? false, rate = 1, fade = 0.18, full, from = 0, to = 1 } = {}) {
    if (this.held?.kind === 'shotgun' && name === 'pistol_shoot') {
      name = 'rifle_fire';
      to = 0.6;
    } else if (this.held?.kind === 'shotgun' && name === 'pistol_reload') {
      name = 'rifle_reload';
      rate *= Clips.rifle_reload.length / Clips.pistol_reload.length;
    }
    const c = this.clip(name);
    if (!c) return Promise.resolve(false);
    if (loop || STAY.has(name)) {
      this.end(false);
      const back = name === 'idle' || name === 'walk' || name === 'jog' || name === 'sprint';
      const next = back ? null : name;
      // The style of walking is not a pose of its own.
      this.gait = name === 'walk_carry' || name === 'walk_formal' || name === 'walk_text' ? name : null;
      const pose = this.gait ? null : next;
      if (pose === this.loop && loop) return Promise.resolve(true);
      this.cut(fade);
      this.loop = pose;
      this.loopTime = loop && RANDOM.test(name) ? Math.random() * c.length : 0;
      this.loopRate = rate;
      return loop ? Promise.resolve(true) : new Promise((done) => (this.stay = { done, left: c.length / rate }));
    }
    this.end(false);
    if (name === 'get_up' || name === 'stand_up') {
      this.cut(fade);
      this.loop = null;
    }
    return new Promise((done) => {
      this.action = { name, c, t: from * c.length, end: to * c.length, rate, fade: Math.min(fade, c.length / 3), w: 0, full: full ?? FULL.has(name), done };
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

  /** A blow or a bullet that goes along (x, z) in the world. */
  flinch(x, z, heading, power = 0.6, head = false) {
    const l = Math.hypot(x, z);
    if (l < 1e-3 || this.ragdoll) return;
    const s = Math.sin(heading);
    const c = Math.cos(heading);
    this.struck = { x: (x * c - z * s) / l, z: (x * s + z * c) / l, t: 0, power, head };
  }

  /** Overlay on the upper body while the legs go on ('pistol_aim', 'phone', 'block', …) or null. */
  overlay(name, rate = 1) {
    if (name && !this.clip(name)) name = null;
    if (name && this.over !== name) {
      this.over = name;
      this.overTime = 0;
      this.overRate = rate;
    }
    this.overOn = !!name;
  }

  /** The clip this person has for a name. */
  clip(name) {
    return Clips[this.names[name]] ?? Clips[name] ?? move(name, this.names === HERS);
  }

  gaits() {
    const v = Math.abs(this.speed) / this.scale;
    const { names } = this;
    if (this.crouch > 0.5) return [['crouch', 0], ['crouch_walk', Clips.crouch_walk.speed]];
    if (this.gait === 'walk_text' && v < 1.3) return [[names.idle, 0], ['walk_text', Clips.walk_text.speed]];
    const list = (this.paces ??= [[names.idle, 0], ...['stroll', 'walk', 'jog', 'sprint'].map((n) => [names[n], Clips[names[n]].speed])]);
    list[0][0] = this.stance && Clips[this.stance] ? this.stance : names.idle;
    for (let i = 1; i < 4; i++) if (v <= list[i][1]) return [list[i - 1], list[i]];
    return [list[3], list[4]];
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
    const rate = v < 0.05 ? 0 : a[1] ? v / pace : clamp(v / b[1], 0.6, 1);
    this.phase = (this.phase + (dt * rate * Math.sign(this.speed || 1)) / cycle + 1) % 1;
    P.sample(ca, this.at(ca, a[0]));
    if (t > 0.001) P.blend(Q.sample(cb, this.at(cb, b[0])), a[1] ? t : smooth(0, 0.45, t));
  }
  /** The moment of a gait that belongs to the present step. */
  at(c, n) {
    return phase[n] === undefined ? this.clock : ((this.phase + phase[n]) % 1) * c.length;
  }

  /** Arms and shoulders of the overlay, in step with the legs where the clip is a gait. */
  arms(dt) {
    if (this.over === 'rifle_idle') {
      const v = Math.abs(this.speed);
      Q.sample(Clips.rifle_idle, this.overTime);
      // Low while one walks, across the chest at a run.
      if (v > 1.8) Q.blend(F0.sample(Clips.rifle_run, this.at(Clips.rifle_run, 'rifle_run')), smooth(1.8, 3, v));
      return Q;
    }
    return Q.sample(this.clip(this.over), this.overTime);
  }

  /** Whoever stands about shifts the weight, looks round, scratches his head; some of it goes on while one walks. */
  fidget(dt) {
    const a = this.action;
    const walks = Math.abs(this.speed) > 0.15;
    if (a?.idle) {
      if ((walks && !a.walk) || Math.abs(this.speed) > 2 || this.over || this.loop || this.look || this.stance) this.end();
      return;
    }
    if (a || this.loop || this.over || this.stance || this.crouch > 0.1 || this.held) return void (this.rest = Math.max(this.rest, 5));
    if (walks) {
      // One in a while, and only at a stroll.
      if (Math.abs(this.speed) > 1.8 || this.main || (this.rest -= dt * 0.3) > 0) return;
    } else if ((this.rest -= dt) > 0) return;
    this.rest = 8 + Math.random() * 16;
    const u = Math.random();
    const what = walks ? ON_THE_WAY[Math.floor(u * ON_THE_WAY.length)] : u < 0.24 ? 'look' : u < 0.45 ? 'shift' : this.habit();
    void this.play(what, { loop: false, fade: walks || u >= 0.45 ? 0.2 : 0.5 });
    if (this.action) Object.assign(this.action, { idle: true, walk: walks });
  }
  /** What goes with the hour and the weather, never twice in a row. */
  habit() {
    const { sky } = G;
    const h = sky?.hour ?? 12;
    let name = 'yawn';
    if (!((h < 8.5 || h > 21.5) && Math.random() < 0.35)) {
      const cold = (sky?.snow ?? 0) > 0.1 || (sky?.month ?? 5) < 3 || (sky?.month ?? 5) > 10;
      name = cold && Math.random() < 0.4 ? 'rub_hands' : HABITS[Math.floor(Math.random() * HABITS.length)];
      if (name === 'rub_hands' && !cold || name === 'hitch' && this.names === HERS || name === this.did) name = 'scratch_nose';
    }
    return (this.did = name);
  }

  animate(dt) {
    this.clock += dt;
    this.fidget(dt);
    const c = this.clip(this.loop);
    if (this.board) {
      P.sample(this.clip('idle'), this.clock);
      postured(this.board, P, this.kind);
    } else if (c) {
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
      P.blend(this.arms(dt), this.overW, this.over === 'bat_idle' ? arm : upper);
      // Fists before the chin, not before the eyes.
      if (this.over === 'block') for (const b of [B.upperarm_l, B.upperarm_r]) P.turn(b, 1, 0, 0, 0.3 * this.overW);
      // The fist round an umbrella is before the shoulder, not at the ear.
      if (this.brolly?.up) P.turn(B.upperarm_r, 1, 0, 0, 0.42 * this.overW);
      // A pistol nobody points at anything is held low.
      // The arms of somebody who shoves, without his bent back: level again.
      if (this.over === 'push') for (const b of [B.upperarm_l, B.upperarm_r]) P.turn(b, 1, 0, 0, 0.85 * this.overW);
      // Hands on the toggles, high beside the head.
      if (this.reach) for (const [b, k] of [[B.upperarm_l, 1], [B.upperarm_r, -1]]) P.turn(b, 0, 0, 1, k * 0.55 * this.overW);
      if (this.over === 'pistol_idle') for (const b of [B.upperarm_l, B.upperarm_r]) P.turn(b, 1, 0, 0, 0.7 * this.overW);
    } else if (!this.overOn) this.over = null;
    const a = this.action;
    if (a) {
      a.t += dt * a.rate;
      const w = Math.min(1, a.t / a.fade, Math.max(0, (a.end - a.t) / a.fade));
      Q.sample(a.c, a.t);
      // In a stance the feet stay apart while the fists fly.
      const legs = a.full ? 1 : this.stance === 'guard' ? 0 : 1 - clamp((Math.abs(this.speed) - 0.2) / 0.8, 0, 1);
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
    if (this.gait === 'walk_carry') P.blend(Q.sample(Clips.walk_carry, 0), 1 - this.overW, upper);
    if (this.stoop && !this.loop && !this.board) {
      P.turn(B.spine_02, 1, 0, 0, this.stoop);
      P.turn(B.neck_01, 1, 0, 0, -this.stoop * 0.6);
    }
    if (this.fade > 0) {
      this.carry(dt);
      this.fade = Math.max(0, this.fade - dt / (this.fadeTime * 3));
    }
    if (dt > 0) {
      this.prev.copy(this.last);
      this.lastDt = dt;
    }
    this.last.copy(P);
    this.seen = true;
  }

  /** 2: feet that carry the body stay where they are; 1: they only keep out of the floor; 0: the clip has its way. */
  standing() {
    if (this.airborne || this.board) return 0;
    const a = this.action;
    if (a && (a.full || LEAPS.test(a.name))) return LEAPS.test(a.name) ? 0 : 1;
    if (!this.loop) return 2;
    return STANDS.test(this.loop) ? 2 : SEATED.test(this.loop) || LOW.test(this.loop) ? 1 : 0;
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
    const f = this.struck;
    if (f) {
      // Thrown back the way the blow went, the head after the shoulders.
      f.t += dt;
      const k = f.power * Math.min(1, f.t / 0.06) * Math.exp(-Math.max(0, f.t - 0.06) * 7);
      const late = f.power * Math.min(1, f.t / 0.11) * Math.exp(-Math.max(0, f.t - 0.11) * 6);
      P.turn(B.spine_01, f.z, 0, -f.x, k * 0.3);
      P.turn(B.spine_02, f.z, 0, -f.x, k * 0.4);
      P.turn(B.spine_03, 0, 1, 0, -f.x * k * 0.5);
      P.turn(B.neck_01, f.z, 0, -f.x, late * (f.head ? 0.9 : 0.35));
      if (f.head) P.turn(B.head, 0, 1, 0, -f.x * late * 0.9);
      if (f.t > 0.8) this.struck = null;
    }
    if (this.overW > 0.01 && this.aimPitch) {
      P.turn(B.spine_02, 1, 0, 0, -this.aimPitch * 0.5 * this.overW);
      P.turn(B.spine_03, 1, 0, 0, -this.aimPitch * 0.5 * this.overW);
    }
    if (this.aimYaw && this.overW > 0.01) {
      // Out of the seat: the back turns as far as it goes, the shoulders do the rest.
      const k = this.aimYaw * this.overW;
      P.turn(B.spine_01, 0, 1, 0, k * 0.28);
      P.turn(B.spine_02, 0, 1, 0, k * 0.34);
      P.turn(B.spine_03, 0, 1, 0, k * 0.38);
    }
    if (this.lean) P.turn(B.pelvis, 0, 0, 1, this.lean);
    if (this.tilt) P.turn(B.spine_01, 1, 0, 0, this.tilt);
  }

  /** Whether somebody whom nobody saw in the last frame would be seen at `pos` now. */
  appears(pos) {
    const at = G.camera.position;
    const x = pos.x - at.x, z = pos.z - at.z;
    const d2 = x * x + z * z;
    return !this.hidden && d2 < SIGHT * SIGHT && (d2 < 196 || (inSight(pos.x, pos.y + 0.9, pos.z, 1.6) && !(d2 > 900 && hidden(pos.x, pos.z, 0.9, pos.y + 2.1))));
  }

  /**
   * Advances and draws. `seat` = {matrix, x, y, z, wheel}: the hips go to that point of the vehicle's frame, a driver's
   * hands to its wheel.
   */
  update(dt, pos, heading, seat = null) {
    const cam = G.camera;
    const d = Math.hypot(pos.x - cam.position.x, pos.y + 1 - cam.position.y, pos.z - cam.position.z);
    this.distance = d;
    this.shown = !this.hidden && d < SIGHT && (d < 14 || (inSight(pos.x, pos.y + 0.9, pos.z, 1.4) && !(d > 30 && hidden(pos.x, pos.z, 0.9, pos.y + 2.1))));
    if (!this.shown) {
      giveRow(this.row);
      this.row = -1;
      this.seen = false;
      this.fade = 0;
      // Nobody sees it, but clips still have to end.
      if (this.action || this.stay || this.loop) this.ticks(dt);
      return;
    }
    const fresh = this.row < 0;
    if (fresh && (this.row = takeRow()) < 0) return this.ticks(dt);
    if (fresh && this.dress) dyed(this.row, this.dress.top, this.dress.legs);
    this.waited += dt;
    if (d < 13) this.live(dt);
    // At sixty pictures a second a pose may stand for two of them sooner than at thirty.
    const every = G.dt < 0.024 ? (d < 18 ? 1 : d < 40 ? 2 : d < 62 ? 3 : 4) : d < 26 ? 1 : d < 55 ? 2 : 4;
    const far = d > FAR;
    if (fresh || this.main || (G.frame + this.skip) % every === 0) {
      const step = this.waited;
      this.waited = 0;
      if (this.ragdoll) {
        P.copy(this.ragdoll.pose);
        this.feet.reset();
      }
      else {
        // Ten steps away nobody sees a finger move.
        const few = d > 11 && this.seen && !this.main;
        if (few) {
          coarse(true);
          P.fingers(this.last);
        }
        this.animate(step);
        if (few) coarse(false);
        this.finish(step, heading, pos);
      }
      let s = solve(P, this.kind, far);
      if (!seat && !this.ragdoll && this.ground) {
        const mode = d > NEAR ? 0 : this.standing();
        const root = ROOT;
        root.x = pos.x;
        root.y = pos.y;
        root.z = pos.z;
        root.yaw = heading;
        root.scale = this.scale;
        how.want = mode ? 1 : 0;
        how.lock = mode === 2;
        how.speed = Math.abs(this.speed);
        how.ground = this.ground;
        if (this.feet.frame(P, s, this.kind, root, step, how)) s = solve(P, this.kind, far);
      } else this.feet.reset();
      const hold = seat?.wheel && !this.board && HANDS.test(this.loop) && !far && !this.ragdoll;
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
      this.treads = damp(this.treads ?? 0, !this.board && SITS.test(this.loop) && ankle > s.p[B.foot_l * 3 + 1] ? 1 - this.overW : 0, 9, step);
      if (this.treads > 0.02 && ankle > -9) {
        restFeet(P, s, this.kind, ankle, seat.legs / this.scale, seat.wheel ? 0.5 : 0.2, this.treads);
        s = solve(P, this.kind, far);
      }
      // The free hand comes up under the raised pistol.
      const two = this.held && !far && !this.ragdoll && AIMED.test(this.over) && !/reload/.test(this.action?.name) ? G.held?.grip(this.held.kind) : null;
      this.steadied = damp(this.steadied ?? 0, two?.second ? this.overW : 0, 14, step);
      if (two?.second && this.steadied > 0.02) {
        const gun = boneMatrix(s, this.kind, B.hand_r, M2).multiply(this.kind.grip[0]).multiply(two.matrix);
        steady(P, s, this.kind, gun, two.second.at, 1, this.steadied);
        s = solve(P, this.kind, far);
      }
      store(this.row, s, this.kind, !!seat?.eyes);
      this.hipAt ??= [0, 0, 0];
      for (let i = 0; i < 3; i++) this.hipAt[i] = s.p[B.pelvis * 3 + i];
      this.solved = s;
      if (this.worn && d < 45 && (this.worn.length || this.brolly?.up)) {
        this.bones ??= [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
        if (this.brolly?.up) boneMatrix(s, this.kind, B.hand_r, this.bones[2]);
        boneMatrix(s, this.kind, B.head, this.bones[0]);
        boneMatrix(s, this.kind, B.spine_03, this.bones[1]);
      }
      if (this.held) {
        const left = this.held.hand === 'left' ? 1 : 0;
        this.grip = boneMatrix(s, this.kind, left ? B.hand_l : B.hand_r, this.grip ?? new THREE.Matrix4()).multiply(this.kind.grip[left]);
      }
    }
    const k = this.scale;
    if (this.ragdoll) {
      this.matrix.copy(this.ragdoll.root);
    } else if (this.board) {
      this.matrix.copy(seat.matrix);
      if (k !== 1) this.matrix.multiply(M2.makeScale(k, k, k));
    } else if (seat) {
      const h = this.hipAt;
      this.matrix.copy(seat.matrix).multiply(M2.makeTranslation(seat.x - h[0] * k, seat.y - h[1] * k, seat.z - h[2] * k));
      if (k !== 1) this.matrix.multiply(M2.makeScale(k, k, k));
    } else {
      this.matrix.makeRotationY(heading);
      if (k !== 1) this.matrix.multiply(M2.makeScale(k, k, k));
      this.matrix.setPosition(pos.x, pos.y, pos.z);
    }
    Crowd.put(this.kind, this.matrix, this.row, this.layer, this.tone, far, this.girth, d);
    if (this.worn && this.bones && d < 45) drawWorn(this, (b) => this.bones[b === B.head ? 0 : b === B.hand_r ? 2 : 1]);
    if (this.held && this.grip && d < 60) G.held?.put(this.held.kind, M2.multiplyMatrices(this.matrix, this.grip), this.held);
  }

  /** Eyes and mouth, for whoever is near enough to see them. */
  live(dt) {
    this.blink ??= new Blink();
    const down = this.ragdoll && (this.who?.health ?? 1) <= 0;
    const talks = !down && (G.time < (this.who?.talking ?? 0) || /^(talk|sit_talk|insult|phone$)/.test(this.loop ?? ''));
    this.open = damp(this.open ?? 0, talks ? mouth(G.time, this.skip) : 0, 26, dt);
    const shut = this.blink.tick(dt);
    alive(this.row, down ? 1 : shut, down ? 0.35 : this.open);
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
