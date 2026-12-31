/**
 * Clips and poses, without the page around them: reading the clip files, one common form for every body, sampling and forward
 * kinematics. Clips are stored as rotations against the rest pose in the axes of the model (x left, y up, z forward).
 */
import * as THREE from '../vendor/three.module.min.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Bone names, parents first; filled from the clip file. */
export const BONES = [];
export const B = {};
export const PARENT = [];
export const Clips = {};
/** bones that are left out for far bodies */
export let FINGERS = [];
export let LIMBS = [];
export let ALL = [];

export function open(buf) {
  const n = new DataView(buf).getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  const bin = 28 + n;
  const T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array };
  const W = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  j.read = (i) => {
    const a = j.accessors[i];
    const v = j.bufferViews[a.bufferView];
    return new T[a.componentType](buf.slice(bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + a.count * W[a.type] * T[a.componentType].BYTES_PER_ELEMENT));
  };
  j.blob = (i) => {
    const v = j.bufferViews[j.images[i].bufferView];
    return new Blob([new Uint8Array(buf, bin + (v.byteOffset ?? 0), v.byteLength)], { type: j.images[i].mimeType });
  };
  j.parent = [];
  j.nodes.forEach((d, i) => d.children?.forEach((c) => (j.parent[c] = i)));
  /** rest pose of a node in model space */
  j.world = (i) => {
    const d = j.nodes[i];
    const q = new THREE.Quaternion(...(d.rotation ?? [0, 0, 0, 1]));
    const p = new THREE.Vector3(...(d.translation ?? [0, 0, 0]));
    if (j.parent[i] === undefined) return { q, p };
    const up = j.world(j.parent[i]);
    return { q: up.q.clone().multiply(q), p: p.applyQuaternion(up.q).add(up.p) };
  };
  return j;
}

/** Half the angle by which the clips of the first file have the pelvis tipped back against the spine. */
const TILT = new THREE.Quaternion(Math.sin(0.302), 0, 0, Math.cos(0.302));
const TILT_BACK = TILT.clone().conjugate();

/** Stands the pelvis of a clip up again; spine and thighs keep their direction. Clips without the tilt stay as they are. */
function straighten(rot, hip, frames, hinge, hipY) {
  const n = BONES.length;
  const q = new THREE.Quaternion();
  const was = new THREE.Vector3();
  const now = new THREE.Vector3();
  const i = B.spine_01 * 4;
  if (2 * Math.atan2(rot[i] * Math.sign(rot[i + 3]), Math.abs(rot[i + 3])) > -0.4) return;
  for (let f = 0; f < frames; f++) {
    const o = f * n;
    q.fromArray(rot, (o + B.pelvis) * 4);
    was.copy(hinge).applyQuaternion(q);
    q.multiply(TILT_BACK).toArray(rot, (o + B.pelvis) * 4);
    // The hip joints, and with them the feet, stay where they were.
    was.sub(now.copy(hinge).applyQuaternion(q)).divideScalar(hipY);
    hip[f * 3] += was.x;
    hip[f * 3 + 1] += was.y;
    hip[f * 3 + 2] += was.z;
    for (const b of [B.spine_01, B.thigh_l, B.thigh_r]) q.fromArray(rot, (o + b) * 4).premultiply(TILT).toArray(rot, (o + b) * 4);
  }
}

/** A piece of a clip, played `rate` times as fast, under a name of its own; it stands still at its end until `long` seconds. */
function piece(name, from, a, b, rate = 1, long = 0) {
  const c = Clips[from];
  if (!c) return;
  const last = Math.max(1, Math.round(((b - a) * 30) / rate));
  const frames = Math.max(last, Math.round(long * 30)) + 1;
  const n = BONES.length * 4;
  const rot = new Float32Array(frames * n);
  const hip = new Float32Array(frames * 3);
  const pose = new Pose();
  for (let f = 0; f < frames; f++) {
    pose.sample({ ...c, loop: false }, a + ((b - a) * Math.min(f, last)) / last);
    rot.set(pose.r, f * n);
    hip.set(pose.h, f * 3);
  }
  Clips[name] = { name, frames, length: (frames - 1) / 30, loop: false, rot, hip, speed: 0 };
}

/** The arms and head of one clip over the legs of another. */
function over(name, legs) {
  const c = Clips[name];
  const l = Clips[legs];
  if (!c || !l) return;
  const n = BONES.length * 4;
  const mask = Float32Array.from(BONES, (b) => (/^(clavicle|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|neck|head|spine_03)/.test(b) ? 1 : b === 'spine_02' ? 0.6 : b === 'spine_01' ? 0.2 : 0));
  const pose = new Pose();
  const top = new Pose();
  const rot = new Float32Array(c.rot.length);
  const hip = new Float32Array(c.hip.length);
  for (let f = 0; f < c.frames; f++) {
    pose.sample(l, 0);
    pose.blend(top.sample(c, Math.min(f / 30, c.length - 1e-4)), 1, mask);
    rot.set(pose.r, f * n);
    hip.set(pose.h, f * 3);
  }
  Clips[name] = { ...c, rot, hip };
}

/** Better clips under the names the rest of the game knows. */
function improve() {
  // Fist and bat arrive at the moment, and the clips are as long, as in those they take the place of: the rules of the fight count on it.
  piece('hook', 'punch_l', 0.15, 0.87);
  piece('bat_a', 'bat_swing', 0.15, 1.15, 1.6);
  piece('bat_heavy', 'bat_slam', 0.1, 1.45, 1.55, 4.333);
  piece('rifle_aim', 'rifle_fire', 0, 0.07);
  piece('block', 'jab', 0, 0.06, 0.05);
  piece('bat_ready', 'bat_swing', 0, 0.05);
  for (const n of ['rifle_aim', 'block', 'bat_ready']) if (Clips[n]) Clips[n].loop = true;
  // Down to the height of our benches and chairs; the feet stay on the floor (feet.js).
  for (const n of ['sit_m', 'sit_f']) if (Clips[n]) for (let i = 1; i < Clips[n].hip.length; i += 3) Clips[n].hip[i] -= 0.075;
  for (const n of ['idle_fold', 'refuse', 'nod']) over(n, 'idle_m');
}

/** Ground speed of these is measured: how fast the lower foot moves back under the body. */
const GAITS = ['walk', 'walk_formal', 'walk_carry', 'jog', 'sprint', 'crouch_walk'];

/** Reads clip files in the order given: [{buf, about}]. The first one brings the bones. */
export function loadClips(files) {
  files.forEach(({ buf, about }, i) => {
    const names = bakeClips(open(buf), i === 0);
    for (const name of names) if (about[name]) Object.assign(Clips[name], about[name]);
  });
  improve();
}

function bakeClips(j, first) {
  const joints = j.skins[0].joints;
  const left = new Set(first ? joints : []);
  const names = [];
  // parents first
  while (left.size)
    for (const i of joints)
      if (left.has(i) && !left.has(j.parent[i])) {
        left.delete(i);
        const name = j.nodes[i].name;
        B[name] = BONES.length;
        BONES.push(name);
        PARENT.push(B[j.nodes[j.parent[i]].name] ?? -1);
      }
  ALL = BONES.map((_, i) => i);
  FINGERS = BONES.map((n, i) => (/^(index|middle|pinky|ring|thumb)_/.test(n) ? i : -1)).filter((i) => i >= 0);
  LIMBS = BONES.map((n, i) => i).filter((i) => !FINGERS.includes(i));
  const node = {};
  j.nodes.forEach((d, i) => (node[d.name] = i));
  const rest = BONES.map((n) => j.world(node[n]));
  const up = BONES.map((n) => j.world(j.parent[node[n]]));
  const n = BONES.length;
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const inv = rest.map((r) => r.q.clone().conjugate());
  const hipY = rest[B.pelvis].p.y;
  const hinge = rest[B.thigh_l].p.clone().add(rest[B.thigh_r].p).multiplyScalar(0.5).sub(rest[B.pelvis].p);
  for (const a of j.animations) {
    const tracks = [];
    let end = 0;
    for (const c of a.channels) {
      const b = B[j.nodes[c.target.node].name];
      const s = a.samplers[c.sampler];
      const t = j.read(s.input);
      if (b === undefined) continue;
      end = Math.max(end, t[t.length - 1]);
      tracks.push({ b, path: c.target.path, t, v: j.read(s.output) });
    }
    const frames = Math.round(end * 30) + 1;
    const rot = new Float32Array(frames * n * 4);
    const hip = new Float32Array(frames * 3);
    for (let k = 0; k < rot.length; k += 4) rot[k + 3] = 1;
    for (const { b, path, t, v } of tracks) {
      let k = 0;
      for (let f = 0; f < frames; f++) {
        const time = f / 30;
        while (k < t.length - 2 && t[k + 1] < time) k++;
        const m = t.length > 1 ? clamp((time - t[k]) / (t[k + 1] - t[k]), 0, 1) : 0;
        const k1 = Math.min(k + 1, t.length - 1);
        if (path === 'rotation') {
          q.fromArray(v, k * 4).slerp(new THREE.Quaternion().fromArray(v, k1 * 4), m);
          q.premultiply(up[b].q).multiply(inv[b]).normalize().toArray(rot, (f * n + b) * 4);
        } else if (path === 'translation' && b === B.pelvis) {
          p.fromArray(v, k * 3).lerp(new THREE.Vector3().fromArray(v, k1 * 3), m);
          p.applyQuaternion(up[b].q).add(up[b].p).sub(rest[b].p).divideScalar(hipY).toArray(hip, f * 3);
        }
      }
    }
    if (first) straighten(rot, hip, frames, hinge, hipY);
    names.push(a.name);
    Clips[a.name] = { name: a.name, frames, length: (frames - 1) / 30, loop: true, rot, hip, speed: 0 };
  }
  const body = { at: rest.map((r) => r.p.toArray()), hipY };
  const pose = new Pose();
  for (const name of GAITS) {
    const c = Clips[name];
    if (!names.includes(name)) continue;
    const feet = [[], []];
    for (let f = 0; f < c.frames; f++) {
      pose.sample(c, f / 30);
      const s = solve(pose, body, false);
      [B.ball_l, B.ball_r].forEach((b, k) => feet[k].push([s.p[b * 3 + 1], s.p[b * 3 + 2]]));
    }
    const speeds = [];
    for (const list of feet) {
      const low = Math.min(...list.map((x) => x[0]));
      for (let f = 1; f < list.length; f++) if (list[f][0] < low + 0.03) speeds.push((list[f - 1][1] - list[f][1]) * 30);
    }
    speeds.sort((x, y) => x - y);
    c.speed = Math.max(0.5, speeds[Math.floor(speeds.length * 0.6)] ?? 1);
  }
  return names;
}

/** Bones that reading and blending look after: while `few`, the fingers stay as they are. */
let some = null;
export function coarse(few) {
  some = few ? LIMBS : ALL;
}

/** One set of rotations against the rest pose plus the shift of the hips (in units of hip height). */
export class Pose {
  constructor() {
    this.r = new Float32Array(BONES.length * 4);
    this.h = new Float32Array(3);
    this.reset();
  }
  reset() {
    this.r.fill(0);
    for (let i = 3; i < this.r.length; i += 4) this.r[i] = 1;
    this.h.fill(0);
  }
  /** Only the fingers of another pose. */
  fingers(o) {
    const { r } = this;
    const s = o.r;
    for (let k = 0; k < FINGERS.length; k++) {
      const i = FINGERS[k] * 4;
      r[i] = s[i];
      r[i + 1] = s[i + 1];
      r[i + 2] = s[i + 2];
      r[i + 3] = s[i + 3];
    }
  }
  copy(o) {
    this.r.set(o.r);
    this.h.set(o.h);
    return this;
  }
  /** Reads a clip at a time; `mirror` is not needed: the clips are complete. */
  sample(c, time) {
    const n = BONES.length * 4;
    let f = time * 30;
    f = c.loop ? ((f % (c.frames - 1)) + c.frames - 1) % (c.frames - 1 || 1) : clamp(f, 0, c.frames - 1);
    const a = Math.floor(f);
    const m = f - a;
    const o = a * n;
    const w = Math.min(a + 1, c.frames - 1) * n;
    const { r, h } = this;
    const s = c.rot;
    const list = some ?? ALL;
    if (m < 0.02 && list === ALL) for (let i = 0; i < n; i++) r[i] = s[o + i];
    else
      for (let b = 0; b < list.length; b++) {
        const i = list[b] * 4;
        const d = s[o + i] * s[w + i] + s[o + i + 1] * s[w + i + 1] + s[o + i + 2] * s[w + i + 2] + s[o + i + 3] * s[w + i + 3];
        const y = d < 0 ? -m : m;
        const x = 1 - m;
        r[i] = s[o + i] * x + s[w + i] * y;
        r[i + 1] = s[o + i + 1] * x + s[w + i + 1] * y;
        r[i + 2] = s[o + i + 2] * x + s[w + i + 2] * y;
        r[i + 3] = s[o + i + 3] * x + s[w + i + 3] * y;
      }
    const b = Math.min(a + 1, c.frames - 1) * 3;
    for (let i = 0; i < 3; i++) h[i] = c.hip[a * 3 + i] * (1 - m) + c.hip[b + i] * m;
    return this;
  }
  /** Moves towards another pose; `mask` (weight per bone) limits it. */
  blend(o, w, mask) {
    if (w <= 0) return this;
    const { r } = this;
    const s = o.r;
    const list = some ?? ALL;
    for (let k = 0; k < list.length; k++) {
      const b = list[k], i = b * 4;
      let y = mask ? w * mask[b] : w;
      if (y <= 0) continue;
      const x = 1 - y;
      if (r[i] * s[i] + r[i + 1] * s[i + 1] + r[i + 2] * s[i + 2] + r[i + 3] * s[i + 3] < 0) y = -y;
      r[i] = r[i] * x + s[i] * y;
      r[i + 1] = r[i + 1] * x + s[i + 1] * y;
      r[i + 2] = r[i + 2] * x + s[i + 2] * y;
      r[i + 3] = r[i + 3] * x + s[i + 3] * y;
      const l = 1 / Math.sqrt(r[i] * r[i] + r[i + 1] * r[i + 1] + r[i + 2] * r[i + 2] + r[i + 3] * r[i + 3]);
      r[i] *= l;
      r[i + 1] *= l;
      r[i + 2] *= l;
      r[i + 3] *= l;
    }
    if (!mask) for (let i = 0; i < 3; i++) this.h[i] += (o.h[i] - this.h[i]) * w;
    return this;
  }
  /** Turns a bone further, about an axis of the model. */
  turn(b, x, y, z, angle) {
    const s = Math.sin(angle / 2);
    const cw = Math.cos(angle / 2);
    const ax = x * s;
    const ay = y * s;
    const az = z * s;
    const i = b * 4;
    const { r } = this;
    const bx = r[i];
    const by = r[i + 1];
    const bz = r[i + 2];
    const bw = r[i + 3];
    r[i] = cw * bx + ax * bw + ay * bz - az * by;
    r[i + 1] = cw * by + ay * bw + az * bx - ax * bz;
    r[i + 2] = cw * bz + az * bw + ax * by - ay * bx;
    r[i + 3] = cw * bw - ax * bx - ay * by - az * bz;
  }
}

let S = null;
/** Forward kinematics into a shared result: `q` rotations against rest and `p` joint positions, both in model space. */
export function solve(pose, body, far) {
  const n = BONES.length;
  S ??= { q: new Float32Array(n * 4), p: new Float32Array(n * 3) };
  const { q, p } = S;
  const { r, h } = pose;
  const list = far ? LIMBS : ALL;
  for (let k = 0; k < list.length; k++) {
    const b = list[k];
    const u = PARENT[b];
    const i = b * 4;
    const at = body.at[b];
    // Not hypot: that makes a list of its numbers every time, and this runs for every bone of everybody.
    const w = 1 / Math.sqrt(r[i] * r[i] + r[i + 1] * r[i + 1] + r[i + 2] * r[i + 2] + r[i + 3] * r[i + 3]);
    const bx = r[i] * w;
    const by = r[i + 1] * w;
    const bz = r[i + 2] * w;
    const bw = r[i + 3] * w;
    if (u < 0) {
      q[i] = bx;
      q[i + 1] = by;
      q[i + 2] = bz;
      q[i + 3] = bw;
      for (let c = 0; c < 3; c++) p[b * 3 + c] = at[c] + h[c] * body.hipY;
      continue;
    }
    const o = u * 4;
    const ax = q[o];
    const ay = q[o + 1];
    const az = q[o + 2];
    const aw = q[o + 3];
    q[i] = aw * bx + ax * bw + ay * bz - az * by;
    q[i + 1] = aw * by + ay * bw + az * bx - ax * bz;
    q[i + 2] = aw * bz + az * bw + ax * by - ay * bx;
    q[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
    const pa = body.at[u];
    const x = at[0] - pa[0];
    const y = at[1] - pa[1];
    const z = at[2] - pa[2];
    const tx = 2 * (ay * z - az * y);
    const ty = 2 * (az * x - ax * z);
    const tz = 2 * (ax * y - ay * x);
    p[b * 3] = p[u * 3] + x + aw * tx + ay * tz - az * ty;
    p[b * 3 + 1] = p[u * 3 + 1] + y + aw * ty + az * tx - ax * tz;
    p[b * 3 + 2] = p[u * 3 + 2] + z + aw * tz + ax * ty - ay * tx;
  }
  if (far)
    for (const b of FINGERS) {
      const u = PARENT[b];
      for (let c = 0; c < 4; c++) q[b * 4 + c] = q[u * 4 + c];
      p[b * 3] = NaN;
    }
  return S;
}
