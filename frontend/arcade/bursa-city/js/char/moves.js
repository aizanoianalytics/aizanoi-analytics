/**
 * What the clip files do not have, put together out of a standing one when it is first asked for: small habits (a scratch, a
 * yawn, a look at the watch), gestures (a hand on the heart, two fingers in the mouth), a squat at the kerb, and arms over
 * the head. Two bones an arm and two a leg, bent to a point.
 *
 * Which habits there are and that a hand takes two thirds of a second to rise is an idea of MrArun005/nightfall-drive (MIT,
 * src/game/habits.js); the movements are worked out anew for these bodies.
 */
import * as THREE from '../vendor/three.module.min.js';
import { B, Bodies, Clips, PARENT, Pose, solve } from './rig.js';

const V = () => new THREE.Vector3();
const [S, E, W, T, u, pole, D, F] = Array.from({ length: 8 }, V);
const swing = new THREE.Quaternion();
const now = new THREE.Quaternion();
const over = new THREE.Quaternion();
const at = (s, b, out) => out.set(s.p[b * 3], s.p[b * 3 + 1], s.p[b * 3 + 2]);

/** Turns bone b so that what pointed along `from` points along `to`. */
function aim(pose, s, b, from, to) {
  swing.setFromUnitVectors(from.normalize(), to.normalize());
  now.fromArray(s.q, b * 4).premultiply(swing);
  over.fromArray(s.q, PARENT[b] * 4).conjugate().multiply(now).normalize().toArray(pose.r, b * 4);
}
/** The end of two bones to a point; the joint between them goes towards `out`, by `w` of the way. */
function bend(pose, kind, [a, b, c], to, out, w = 1) {
  let s = solve(pose, kind, false);
  at(s, a, S);
  at(s, b, E);
  at(s, c, W);
  const l1 = S.distanceTo(E), l2 = E.distanceTo(W);
  T.set(to[0], to[1], to[2]);
  if (w < 1) T.lerpVectors(W, T, w);
  u.copy(T).sub(S);
  const d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(u.length(), l1 + l2 - 0.004));
  u.normalize();
  const k = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  pole.copy(E).sub(S).addScaledVector(u, -pole.copy(E).sub(S).dot(u));
  // From where the joint is now round to where it is wanted.
  pole.normalize().multiplyScalar(1 - w).addScaledVector(D.set(out[0], out[1], out[2]).normalize(), w);
  pole.addScaledVector(u, -pole.dot(u)).normalize();
  D.copy(u).multiplyScalar(l1 * k).addScaledVector(pole, l1 * Math.sqrt(1 - k * k));
  aim(pose, s, a, F.copy(E).sub(S), D);
  s = solve(pose, kind, false);
  at(s, b, E);
  at(s, c, W);
  aim(pose, s, b, F.copy(W).sub(E), D.copy(T).sub(E));
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10));
/** Up within `a` seconds, there until `b` before the end. */
const rise = (t, long, a = 0.66, b = 0.66) => Math.min(ease(t / a), ease((long - t) / b));
const TAU = Math.PI * 2;
const mirror = (h) => h && { ...h, at: [-h.at[0], h.at[1], h.at[2]], out: [-h.out[0], h.out[1], h.out[2]], f: h.f && [-h.f[0], h.f[1], h.f[2]] };

/**
 * seconds; loop; move(t, m) with t in seconds and m the marks of the body: { r, l: {at: wrist (from joint `on`), out: elbow, f: fingers, w},
 * lean, side, look, nod, tilt, shrug (radians), down (metres the hips go down, the feet stay) }.
 */
const MOVES = {
  // ---- habits
  scratch_head: { s: 2.9, move: (t, m) => {
    const w = rise(t, 2.9, 0.8, 0.7), k = Math.sin(t * TAU * 3.4) * 0.012 * w;
    return { r: { at: [-0.12, m.eye + 0.045 + k, m.head - 0.045 + k], out: [-1, 0.05, 0.1], f: [0.8, 0.55, -0.1], w }, nod: 0.16 * w, tilt: 0.12 * w, look: 0.12 * w * Math.sin(t * 1.6) };
  } },
  rub_neck: { s: 3.2, move: (t, m) => {
    const w = rise(t, 3.2, 0.8, 0.7), k = Math.sin(t * TAU * 1.5) * 0.016 * w;
    return { r: { at: [-0.13, m.eye - 0.12 + k, m.head - 0.06], out: [-0.75, 0.1, 0.9], f: [0.85, 0.15, -0.5], w }, nod: 0.26 * w, tilt: (0.14 * Math.sin(t * 2.1)) * w, shrug: 0.06 * w };
  } },
  yawn: { s: 3.8, move: (t, m) => {
    const w = rise(t, 3.8, 0.75, 0.75), k = Math.sin((Math.min(3.8, Math.max(0, t - 0.4)) / 3.4) * Math.PI);
    return { r: { at: [-0.075, m.eye - 0.125, m.face + 0.1], out: [-0.6, -0.9, 0.35], f: [0.55, 0.8, -0.2], w }, nod: -0.26 * k, lean: -0.08 * k, shrug: 0.14 * k };
  } },
  watch: { s: 2.4, move: (t, m) => {
    const w = rise(t, 2.4, 0.6, 0.55);
    return { l: { at: [-0.02, m.chest - 0.09, m.front + 0.19], out: [0.95, -0.35, 0], f: [-1, -0.05, 0.12], w }, nod: 0.38 * w, look: 0.06 * w };
  } },
  stretch: { s: 4.2, move: (t, m) => {
    const w = rise(t, 4.2, 1, 0.9), k = Math.sin(((t - 1) / 2.2) * TAU) * 0.09 * w;
    const h = { at: [-0.1, m.eye + 0.44, m.head - 0.02], out: [-1, 0, 0.25], f: [0.3, 1, 0], w };
    return { r: h, l: mirror(h), lean: -0.13 * w, nod: -0.24 * w, side: k, shrug: 0.2 * w };
  } },
  hitch: { s: 2.3, move: (t, m) => {
    const w = rise(t, 2.3, 0.6, 0.55), k = ease((t - 0.8) / 0.35) * 0.045;
    const h = { at: [-0.185, m.hip + 0.06 + k, 0.06], out: [-1, 0, -0.5], f: [0.35, -0.9, 0.25], w };
    return { r: h, l: mirror(h), nod: 0.2 * w, side: 0.05 * w * Math.sin(t * 5), shrug: 0.08 * w * k * 20 };
  } },
  rub_hands: { s: 3, move: (t, m) => {
    const w = rise(t, 3, 0.6, 0.6), k = Math.sin(t * TAU * 2.4) * 0.03;
    return {
      r: { at: [-0.045, m.chest - 0.08 + k * 0.5, m.front + 0.2 + k], out: [-0.9, -0.8, 0], f: [0.25, 0.5, 0.8], w },
      l: { at: [0.045, m.chest - 0.08 - k * 0.5, m.front + 0.2 - k], out: [0.9, -0.8, 0], f: [-0.25, 0.5, 0.8], w }, shrug: 0.13 * w, lean: 0.05 * w,
    };
  } },
  scratch_nose: { s: 1.7, move: (t, m) => {
    const w = rise(t, 1.7, 0.55, 0.5), k = Math.sin(t * TAU * 4) * 0.006 * w;
    return { r: { at: [-0.07, m.eye - 0.165 + k, m.face + 0.095], out: [-0.5, -1, 0.1], f: [0.45, 0.85, -0.3], w }, nod: 0.1 * w };
  } },
  hips: { s: 5.5, move: (t, m) => {
    const w = rise(t, 5.5, 0.75, 0.7);
    const h = { at: [-0.225, m.hip + 0.1, -0.005], out: [-1, 0.1, -0.35], f: [0.55, -0.6, 0.5], w };
    return { r: h, l: mirror(h), lean: -0.05 * w, look: 0.32 * w * Math.sin((t / 5.5) * TAU) };
  } },
  // ---- gestures
  heart: { s: 1.9, move: (t, m) => {
    const w = rise(t, 1.9, 0.45, 0.5), k = Math.sin(Math.min(1, Math.max(0, (t - 0.45) / 0.9)) * Math.PI);
    return { r: { at: [-0.045, m.chest - 0.05, m.front + 0.055], out: [-1, -0.55, 0.15], f: [1, 0.22, 0.05], w }, nod: 0.3 * k, lean: 0.13 * k };
  } },
  whistle: { s: 1.7, move: (t, m) => {
    const w = rise(t, 1.7, 0.42, 0.45);
    return { r: { at: [-0.09, m.eye - 0.165, m.face + 0.1], out: [-1, -0.6, 0.2], f: [0.6, 0.75, -0.25], w }, nod: -0.1 * w, lean: -0.05 * w };
  } },
  point: { s: 3, move: (t, m) => {
    const w = rise(t, 3, 0.45, 0.5), k = Math.sin(t * 7) * 0.012 * w;
    return { r: { at: [-0.2, m.shoulder + 0.02 + k, m.front + 0.48], out: [-0.7, -0.9, 0], f: [0.04, 0.03, 1], w }, lean: 0.03 * w, side: -0.03 * w };
  } },
  temper: { s: 1.9, move: (t, m) => {
    // The palm up and out: "What is it to you?"
    const w = rise(t, 1.9, 0.35, 0.45), k = Math.sin(t * TAU * 2.1) * 0.035 * w;
    const h = { at: [-0.36, m.chest + 0.03 + k, m.front + 0.24], out: [-0.6, -1, -0.1], f: [-0.55, 0.45, 0.75], w };
    return { r: h, l: mirror(h), nod: -0.13 * w, lean: 0.08 * w, shrug: 0.12 * w };
  } },
  // ---- down low
  squat: { s: 4, loop: true, move: (t, m) => {
    const k = Math.sin((t / 4) * TAU) * 0.008;
    const h = { at: [-0.16, m.knee + 0.05, 0.47], out: [-1, -0.1, 0.1], f: [0.5, -0.75, 0.55], w: 1 };
    return { down: m.hip - 0.3 + k, back: -0.13, feet: 0.15, r: h, l: mirror(h), lean: 0.62, nod: -0.4 };
  } },
  cower: { s: 1.2, loop: true, move: (t, m) => {
    // Small, the arms over the head; it trembles.
    const k = Math.sin(t * TAU * 10 / 1.2) * 0.004;
    const h = { on: B.head, at: [-0.1 + k, 0.1, 0.02], out: [-0.9, 0.1, 0.9], f: [0.75, 0.25, -0.6], w: 1 };
    return { down: m.hip - 0.4 + k, back: -0.06, feet: 0.13, r: h, l: mirror(h), lean: 0.72, nod: 0.3 };
  } },
  kneel: { s: 2, loop: true, move: (t, m) => {
    // Beside somebody who lies there: both hands go down to him.
    const k = Math.sin((t / 2) * TAU) * 0.035;
    const h = { at: [-0.11, 0.3 + k, 0.62], out: [-1, 0.2, 0], f: [0.15, -0.65, 0.6], w: 1 };
    return { down: m.hip - 0.4, back: -0.1, feet: 0.14, r: h, l: { ...mirror(h), at: [0.11, 0.3 - k, 0.6] }, lean: 0.78, nod: 0.1 };
  } },
};
export const HABITS = ['scratch_head', 'rub_neck', 'yawn', 'watch', 'stretch', 'hitch', 'rub_hands', 'scratch_nose', 'hips'];
/** These go on while one walks. */
export const ON_THE_WAY = ['scratch_nose', 'watch', 'rub_neck', 'yawn'];

/** Where things are on a body, metres. */
function marks(kind) {
  const s = solve(new Pose(), kind, false);
  const p = (b, i) => s.p[B[b] * 3 + i];
  const eye = kind.eyes?.y ?? p('head', 1) + 0.1;
  const face = kind.eyes?.z ?? 0.1;
  return { eye, face, head: p('head', 2), chest: p('spine_03', 1), shoulder: p('upperarm_l', 1), front: face - 0.01, hip: p('thigh_l', 1), knee: p('calf_l', 1) * 0.98, ankle: p('foot_l', 1) };
}
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();

/** The clip of a name for a man or a woman, made on first use. Null for a name that is not one of these. */
export function move(name, female = false) {
  const plan = MOVES[name];
  if (!plan) return null;
  const id = `${name}_${female ? 'f' : 'm'}`;
  if (Clips[id]) return Clips[id];
  const base = Clips[female ? 'idle_f' : 'idle_m'] ?? Clips.idle;
  const kind = Bodies[female ? 'f_adult' : 'm_adult'] ?? Object.values(Bodies)[0];
  const m = marks(kind);
  const frames = Math.round(plan.s * 30) + 1;
  const pose = new Pose();
  const rot = new Float32Array(frames * pose.r.length);
  const hip = new Float32Array(frames * 3);
  for (let f = 0; f < frames; f++) {
    pose.sample(base, 0);
    const o = plan.move(Math.min(plan.s, f / 30), m);
    let ankles = null;
    if (o.down) {
      // Where the feet stand and how they lie, before the hips go down.
      const s = solve(pose, kind, false);
      ankles = [B.foot_l, B.foot_r].map((b, i) => ({ to: [(i ? -1 : 1) * o.feet, s.p[b * 3 + 1], 0.02], q: [...s.q.slice(b * 4, b * 4 + 4)] }));
      pose.h[1] -= o.down / kind.hipY;
      pose.h[2] += o.back / kind.hipY;
      pose.turn(B.pelvis, 1, 0, 0, o.lean * 0.35);
    }
    if (o.lean) for (const [b, w] of [[B.spine_01, 0.3], [B.spine_02, 0.35], [B.spine_03, 0.35]]) pose.turn(b, 1, 0, 0, o.lean * w);
    if (o.side) for (const b of [B.spine_01, B.spine_02]) pose.turn(b, 0, 0, 1, -o.side * 0.5);
    if (o.shrug) for (const [b, w] of [[B.clavicle_l, 1], [B.clavicle_r, -1]]) pose.turn(b, 0, 0, 1, o.shrug * w);
    for (const [b, w] of [[B.neck_01, 0.4], [B.head, 0.6]]) {
      if (o.look) pose.turn(b, 0, 1, 0, o.look * w);
      if (o.nod) pose.turn(b, 1, 0, 0, o.nod * w);
      if (o.tilt) pose.turn(b, 0, 0, 1, -o.tilt * w);
    }
    if (ankles) [['l', 1], ['r', -1]].forEach(([side, k], i) => {
      const foot = B[`foot_${side}`], calf = B[`calf_${side}`];
      bend(pose, kind, [B[`thigh_${side}`], calf, foot], ankles[i].to, [k * 0.35, 0.35, 1]);
      const s = solve(pose, kind, false);
      q0.fromArray(s.q, calf * 4).conjugate().multiply(q1.fromArray(ankles[i].q)).normalize().toArray(pose.r, foot * 4);
    });
    for (const [side, h] of [['r', o.r], ['l', o.l]]) {
      if (!h || h.w <= 0.001) continue;
      const hand = B[`hand_${side}`];
      let to = h.at;
      if (h.on !== undefined) {
        at(solve(pose, kind, false), h.on, W);
        to = [W.x + to[0], W.y + to[1], W.z + to[2]];
      }
      bend(pose, kind, [B[`upperarm_${side}`], B[`lowerarm_${side}`], hand], to, h.out, h.w);
      if (!h.f) continue;
      const s = solve(pose, kind, false);
      at(s, hand, W);
      at(s, B[`middle_01_${side}`], E).sub(W).normalize();
      aim(pose, s, hand, F.copy(E), D.set(h.f[0], h.f[1], h.f[2]).normalize().lerp(E, 1 - h.w));
    }
    rot.set(pose.r, f * pose.r.length);
    hip.set(pose.h, f * 3);
  }
  return (Clips[id] = { name: id, frames, length: (frames - 1) / 30, loop: !!plan.loop, rot, hip, speed: 0 });
}
