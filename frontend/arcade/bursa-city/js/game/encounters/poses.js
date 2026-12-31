/** Arms for things the clips know nothing of (a drum, a zurna, a saz, a tray on the head, a sofa): two bones an arm, bent to a point. */
import * as THREE from '../../vendor/three.module.min.js';
import { B, Bodies, Clips, PARENT, Pose, solve } from '../../char/rig.js';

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

/** Wrist of one side to a point of the model (left, up, ahead); the elbow hangs towards `out`. */
export function reach(pose, kind, side, to, out) {
  const [a, b, c] = [B[`upperarm_${side}`], B[`lowerarm_${side}`], B[`hand_${side}`]];
  let s = solve(pose, kind, false);
  at(s, a, S);
  at(s, b, E);
  at(s, c, W);
  const l1 = S.distanceTo(E), l2 = E.distanceTo(W);
  T.set(...to);
  u.copy(T).sub(S);
  const d = Math.min(u.length(), l1 + l2 - 0.004);
  u.normalize();
  const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const k = Math.max(-1, Math.min(1, cos));
  pole.set(...out).addScaledVector(u, -pole.dot(u)).normalize();
  D.copy(u).multiplyScalar(l1 * k).addScaledVector(pole, l1 * Math.sqrt(1 - k * k));
  aim(pose, s, a, F.copy(E).sub(S), D);
  s = solve(pose, kind, false);
  at(s, b, E);
  at(s, c, W);
  aim(pose, s, b, F.copy(W).sub(E), D.copy(T).sub(E));
}

/** A clip out of a standing one: `arms(t)` gives {r, l} for t from 0 to 1. */
function make(name, seconds, arms) {
  const base = Clips.idle_m ?? Clips.idle;
  const kind = Bodies.m_adult ?? Object.values(Bodies)[0];
  const frames = Math.round(seconds * 30) + 1;
  const pose = new Pose();
  const rot = new Float32Array(frames * pose.r.length);
  const hip = new Float32Array(frames * 3);
  for (let f = 0; f < frames; f++) {
    pose.sample(base, 0);
    const { r, l } = arms(f / (frames - 1));
    if (r) reach(pose, kind, 'r', r, r[3] ?? [-0.7, -0.7, -0.25]);
    if (l) reach(pose, kind, 'l', l, l[3] ?? [0.7, -0.7, -0.25]);
    rot.set(pose.r, f * pose.r.length);
    hip.set(pose.h, f * 3);
  }
  Clips[name] = { name, frames, length: (frames - 1) / 30, loop: true, rot, hip, speed: 0 };
}

const TAU = Math.PI * 2;
/** In time with street-music.js: the drum has a beat of half a second. */
const beat = (t, list) => list.reduce((m, b) => Math.max(m, Math.exp(-260 * (((t - b + 1.5) % 1) - 0.5) ** 2)), 0);

/** Once, when the first of them is needed. */
export function poses() {
  if (Clips.idle_davul) return;
  make('idle_davul', 2, (t) => {
    const r = beat(t, [0, 0.25, 0.5, 0.625]), l = beat(t, [0.125, 0.1875, 0.375, 0.5625, 0.75, 0.875]);
    return { r: [-0.47 + 0.13 * r, 1.06 - 0.03 * r, 0.26], l: [0.4 - 0.06 * l, 1.1, 0.24] };
  });
  make('idle_zurna', 2, (t) => ({
    r: [-0.035, 1.35 + 0.006 * Math.sin(t * TAU * 6), 0.4, [-0.9, -0.5, 0]], l: [0.05, 1.41 + 0.006 * Math.sin(t * TAU * 5 + 1), 0.28, [0.9, -0.5, 0]],
  }));
  make('idle_saz', 4, (t) => ({
    r: [-0.13 + 0.012 * Math.sin(t * TAU * 16), 1.07 + 0.035 * Math.sin(t * TAU * 16), 0.29, [-0.9, -0.3, 0.1]],
    l: [0.44 + 0.06 * Math.sin(t * TAU) + 0.03 * Math.sin(t * TAU * 3), 1.15 + 0.012 * Math.sin(t * TAU), 0.27, [0.8, -0.6, 0]],
  }));
  make('idle_tray', 2, (t) => ({ r: [-0.3, 1.72 + 0.004 * Math.sin(t * TAU), 0.06, [-1, 0, 0.35]] }));
  make('idle_sofa', 1.5, (t) => ({ r: [-0.3, 0.84 + 0.008 * Math.sin(t * TAU), 0.32], l: [0.3, 0.84 + 0.008 * Math.sin(t * TAU + 1), 0.32] }));
  // The one in front has it behind him.
  make('idle_sofa_front', 1.5, () => ({ r: [-0.27, 0.86, -0.2, [-0.6, 0, -1]], l: [0.27, 0.86, -0.2, [0.6, 0, -1]] }));
  // Clapping, and one hand up to call somebody over.
  make('idle_clap', 0.5, (t) => {
    const g = 0.05 + 0.13 * (0.5 - 0.5 * Math.cos(t * TAU));
    return { r: [-g, 1.24, 0.36, [-0.8, -0.8, 0]], l: [g, 1.25, 0.34, [0.8, -0.8, 0]] };
  });
}
