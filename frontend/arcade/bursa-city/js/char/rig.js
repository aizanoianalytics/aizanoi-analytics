/**
 * People: models, clips and drawing. Everybody of one model is drawn in one instanced call. The pose of each visible
 * body is one row of a float texture that the CPU writes and the vertex shader reads.
 *
 * Clips are stored as rotations against the rest pose in the axes of the model (x left, y up, z forward), so they fit
 * every body whatever the roll of its bones is, and "no rotation" is the rest pose.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { smooth } from './smooth.js';

const dir = new URL('../../data/models/people/', import.meta.url);
export const ROWS = 156;
const CAP = 48;

/** Bone names, parents first; filled from the clip file. */
export const BONES = [];
export const B = {};
export const PARENT = [];
export const Clips = {};
export const Bodies = {};
/** bones that are left out for far bodies */
export let FINGERS = [];
export let LIMBS = [];

function open(buf) {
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

function bakeClips(j) {
  const joints = j.skins[0].joints;
  const left = new Set(joints);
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
    Clips[a.name] = { name: a.name, frames, length: (frames - 1) / 30, loop: true, rot, hip, speed: 0 };
  }
  // Ground speed of the gaits: how fast the lower foot moves back under the body.
  const body = { at: rest.map((r) => r.p.toArray()), hipY };
  const pose = new Pose();
  for (const name of ['walk', 'walk_formal', 'walk_carry', 'jog', 'sprint', 'crouch_walk']) {
    const c = Clips[name];
    if (!c) continue;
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
    if (m < 0.02) for (let i = 0; i < n; i++) r[i] = s[o + i];
    else
      for (let i = 0; i < n; i += 4) {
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
    for (let b = 0, i = 0; i < r.length; b++, i += 4) {
      let y = mask ? w * mask[b] : w;
      if (y <= 0) continue;
      const x = 1 - y;
      if (r[i] * s[i] + r[i + 1] * s[i + 1] + r[i + 2] * s[i + 2] + r[i + 3] * s[i + 3] < 0) y = -y;
      r[i] = r[i] * x + s[i] * y;
      r[i + 1] = r[i + 1] * x + s[i + 1] * y;
      r[i + 2] = r[i + 2] * x + s[i + 2] * y;
      r[i + 3] = r[i + 3] * x + s[i + 3] * y;
      const l = 1 / Math.hypot(r[i], r[i + 1], r[i + 2], r[i + 3]);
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
    const w = 1 / Math.hypot(r[i], r[i + 1], r[i + 2], r[i + 3]);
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
let ALL = [];

let poses = null;
/** Writes the skin matrices of a solved pose into a row of the pose texture. `headless`: for the one whose eyes the camera looks through. */
export function store(row, s, body, headless = false) {
  const a = poses.image.data;
  const { q, p } = s;
  let o = row * poses.image.width * 4;
  for (let b = 0; b < BONES.length; b++, o += 12) {
    if (p[b * 3] !== p[b * 3]) {
      // finger of a far body: the matrix of its parent
      const from = row * poses.image.width * 4 + PARENT[b] * 12;
      a.copyWithin(o, from, from + 12);
      continue;
    }
    const x = q[b * 4];
    const y = q[b * 4 + 1];
    const z = q[b * 4 + 2];
    const w = q[b * 4 + 3];
    const at = body.at[b];
    const m0 = 1 - 2 * (y * y + z * z);
    const m1 = 2 * (x * y - z * w);
    const m2 = 2 * (x * z + y * w);
    const m3 = 2 * (x * y + z * w);
    const m4 = 1 - 2 * (x * x + z * z);
    const m5 = 2 * (y * z - x * w);
    const m6 = 2 * (x * z - y * w);
    const m7 = 2 * (y * z + x * w);
    const m8 = 1 - 2 * (x * x + y * y);
    a[o] = m0;
    a[o + 1] = m1;
    a[o + 2] = m2;
    a[o + 3] = p[b * 3] - m0 * at[0] - m1 * at[1] - m2 * at[2];
    a[o + 4] = m3;
    a[o + 5] = m4;
    a[o + 6] = m5;
    a[o + 7] = p[b * 3 + 1] - m3 * at[0] - m4 * at[1] - m5 * at[2];
    a[o + 8] = m6;
    a[o + 9] = m7;
    a[o + 10] = m8;
    a[o + 11] = p[b * 3 + 2] - m6 * at[0] - m7 * at[1] - m8 * at[2];
  }
  if (headless) {
    for (const n of ['neck_01', 'head']) {
      const o = (row * poses.image.width + B[n] * 3) * 4;
      a.fill(0, o, o + 12);
      for (let i = 0; i < 3; i++) a[o + i * 4 + 3] = p[B.neck_01 * 3 + i] - (i === 1 ? 0.14 : 0);
    }
  }
  poses.needsUpdate = true;
}

const HEAD = /* glsl */ `
attribute vec4 look; attribute vec4 joints; attribute vec4 weights;
uniform highp sampler2D uPoses;
mat4 poseBone(float j) {
  ivec2 p = ivec2(int(j + .5) * 3, int(look.x + .5));
  return transpose(mat4(texelFetch(uPoses, p, 0), texelFetch(uPoses, p + ivec2(1, 0), 0), texelFetch(uPoses, p + ivec2(2, 0), 0), vec4(0., 0., 0., 1.)));
}
mat4 poseSkin() {
  mat4 m = poseBone(joints.x) * weights.x;
  if (weights.y > 0.) m += poseBone(joints.y) * weights.y;
  if (weights.z > 0.) m += poseBone(joints.z) * weights.z;
  if (weights.w > 0.) m += poseBone(joints.w) * weights.w;
  return m;
}`;

/** Metres round the lens in which nobody is drawn but for the arms: from the driver's seat one's own head would fill the picture. */
export const LENS = { value: 0 };

async function loadModel(id, index) {
  const get = async (f) => {
    const r = await fetch(new URL(f, dir));
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r;
  };
  const j = open(await (await get(`${id}.glb`)).arrayBuffer());
  const skin = j.skins[0].joints.map((i) => B[j.nodes[i].name]);
  const at = [];
  j.skins[0].joints.forEach((i, k) => (at[skin[k]] = j.world(i).p.toArray()));
  const geo = {};
  for (const d of j.nodes) {
    if (d.mesh === undefined) continue;
    const p = j.meshes[d.mesh].primitives[0];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(j.read(p.attributes.POSITION), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(j.read(p.attributes.NORMAL), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(j.read(p.attributes.TEXCOORD_0), 2));
    const joint = Uint8Array.from(j.read(p.attributes.JOINTS_0), (k) => skin[k]);
    g.setAttribute('joints', new THREE.BufferAttribute(joint, 4));
    g.setAttribute('weights', new THREE.BufferAttribute(j.read(p.attributes.WEIGHTS_0), 4));
    g.setIndex(new THREE.BufferAttribute(j.read(p.indices), 1));
    geo[d.name.replace(/\.\d+$/, '')] = g;
  }
  // The two whose eyes one looks through have their own arms before them.
  if (id === 'kerem' || id === 'defne') smooth(geo.near, BONES.map((n) => (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n) ? 1 : 0)));
  const pictures = await Promise.all([createImageBitmap(j.blob(0)), ...index.variants.map((v, i) => get(`${id}_v${i + 1}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b)))]);
  const size = pictures[0].width;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size * pictures.length;
  const c = canvas.getContext('2d');
  pictures.forEach((p, i) => c.drawImage(p, 0, i * size, size, size));
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const material = patch(new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }), {
    key: 'person',
    uniforms: { uPoses: { value: poses }, uLayers: { value: pictures.length }, uLens: LENS, uArm: { value: BONES.map((n) => (/^(lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n) ? 1 : 0)) } },
    vertex: `${HEAD}\nuniform float uLayers; uniform float uArm[${BONES.length}]; varying float vTone; varying float vArm;\nfloat arm(float j) { return uArm[int(j + .5)]; }`,
    fragment: 'varying float vTone; varying float vArm; uniform float uLens;',
    vs: {
      uv_vertex: 'vMapUv = vec2(uv.x, (clamp(uv.y, .002, .998) + look.y) / uLayers); vTone = look.z; vArm = dot(vec4(arm(joints.x), arm(joints.y), arm(joints.z), arm(joints.w)), weights);',
      beginnormal_vertex: 'mat4 poseM = poseSkin(); objectNormal = mat3(poseM) * objectNormal;',
      begin_vertex: 'transformed = (poseM * vec4(transformed, 1.)).xyz;',
    },
    fs: { map_fragment: 'if (vArm < .5 && dot(vViewPosition, vViewPosition) < uLens * uLens) discard; diffuseColor.rgb *= vTone;' },
  });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => {
    s.uniforms.uPoses = { value: poses };
    s.vertexShader = s.vertexShader.replace('void main() {', `${HEAD}\nvoid main() {`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (poseSkin() * vec4(transformed, 1.)).xyz;');
  };
  depth.customProgramCacheKey = () => 'person-depth';
  const draw = (g) => {
    const look = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('look', look);
    const m = new THREE.InstancedMesh(g, material, CAP);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.customDepthMaterial = depth;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.count = 0;
    m.visible = false;
    G.scene.add(m);
    return m;
  };
  // The frame of a held thing: z along the fingers, y towards the thumb, x out of the right palm.
  const v = (n) => new THREE.Vector3(...at[B[n]]);
  const grip = ['r', 'l'].map((s) => {
    const z = v(`middle_01_${s}`).sub(v(`hand_${s}`)).normalize();
    const y = v(`index_01_${s}`).sub(v(`pinky_01_${s}`));
    y.addScaledVector(z, -y.dot(z)).normalize();
    const x = y.clone().cross(z);
    const o = v(`hand_${s}`).lerp(v(`middle_01_${s}`), 0.85).addScaledVector(x, s === 'r' ? 0.03 : -0.03);
    return new THREE.Matrix4().makeBasis(x, y, z).setPosition(o);
  });
  Bodies[id] = { id, index, at, hipY: at[B.pelvis][1], height: index.height, near: draw(geo.near), far: draw(geo.far), layers: pictures.length, grip };
}

/** Collects the bodies of this frame: call `begin`, `put` for each body, `end`. */
export const Crowd = {
  begin() {
    for (const id in Bodies) Bodies[id].near.count = Bodies[id].far.count = 0;
  },
  put(body, matrix, row, layer, tone, far) {
    const m = far ? body.far : body.near;
    if (m.count >= CAP) return;
    matrix.toArray(m.instanceMatrix.array, m.count * 16);
    const a = m.geometry.attributes.look.array;
    const o = m.count * 4;
    a[o] = row;
    a[o + 1] = layer;
    a[o + 2] = tone;
    m.count++;
  },
  end() {
    for (const id in Bodies)
      for (const m of [Bodies[id].near, Bodies[id].far]) {
        m.visible = m.count > 0;
        if (!m.count) continue;
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, m.count * 16);
        m.instanceMatrix.needsUpdate = true;
        const look = m.geometry.attributes.look;
        look.clearUpdateRanges();
        look.addUpdateRange(0, m.count * 4);
        look.needsUpdate = true;
      }
  },
};

const free = [];
export const takeRow = () => free.pop() ?? -1;
export const giveRow = (r) => r >= 0 && free.push(r);

export async function loadPeople(progress = () => {}) {
  const [file, about, index] = await Promise.all([
    fetch(new URL('anims.glb', dir)).then((r) => r.arrayBuffer()),
    fetch(new URL('anims.json', dir)).then((r) => r.json()),
    fetch(new URL('index.json', dir)).then((r) => r.json()),
  ]);
  const j = open(file);
  ALL = j.skins[0].joints.map((_, i) => i);
  bakeClips(j);
  for (const n in about) if (Clips[n]) Clips[n].loop = about[n].loop;
  poses = new THREE.DataTexture(new Float32Array(BONES.length * 3 * ROWS * 4), BONES.length * 3, ROWS, THREE.RGBAFormat, THREE.FloatType);
  poses.needsUpdate = true;
  for (let i = ROWS - 1; i >= 0; i--) free.push(i);
  const ids = Object.keys(index);
  let done = 0;
  await Promise.all(ids.map((id) => loadModel(id, index[id]).then(() => progress(++done / ids.length))));
}
