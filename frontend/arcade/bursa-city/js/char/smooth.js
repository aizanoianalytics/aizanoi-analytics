/** Rounds off a part of a body: every triangle there is cut into four, and the new points are lifted onto the curve the normals describe. */
import * as THREE from '../vendor/three.module.min.js';

/** How far the new points move from the flat edge to the curve. */
const LIFT = 0.75;

/** `soft`: per bone 1 where the body is rounded off. */
export function smooth(g, soft) {
  const pos = [...g.attributes.position.array];
  const nor = [...g.attributes.normal.array];
  const uv = [...g.attributes.uv.array];
  const joints = [...g.attributes.joints.array];
  const weights = [...g.attributes.weights.array];
  const idx = g.index.array;
  const n = pos.length / 3;
  // Along a seam of the picture the points are doubled: both sides must move alike, or it opens.
  const at = new Map();
  const same = new Int32Array(n);
  const sum = [];
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map((k) => Math.round(pos[i * 3 + k] * 1e5)).join();
    if (!at.has(key)) at.set(key, sum.push([0, 0, 0, 0]) - 1);
    const s = sum[(same[i] = at.get(key))];
    for (let k = 0; k < 3; k++) s[k] += nor[i * 3 + k];
    let share = 0;
    for (let k = 0; k < 4; k++) share += soft[joints[i * 4 + k]] * weights[i * 4 + k];
    s[3] = Math.max(s[3], share);
  }
  for (const s of sum) {
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    for (let k = 0; k < 3; k++) s[k] /= l;
  }
  const cut = new Map();
  const middle = (i, j) => {
    const a = sum[same[i]];
    const b = sum[same[j]];
    if (a[3] < 0.5 || b[3] < 0.5) return -1;
    const key = i < j ? i * 65536 + j : j * 65536 + i;
    if (cut.has(key)) return cut.get(key);
    const m = pos.length / 3;
    const half = [0, 1, 2].map((k) => (pos[j * 3 + k] - pos[i * 3 + k]) / 2);
    const up = half[0] * a[0] + half[1] * a[1] + half[2] * a[2];
    const down = half[0] * b[0] + half[1] * b[1] + half[2] * b[2];
    const q = [0, 1, 2].map((k) => nor[i * 3 + k] + nor[j * 3 + k]);
    const l = Math.hypot(...q) || 1;
    for (let k = 0; k < 3; k++) {
      pos.push(pos[i * 3 + k] + half[k] - (LIFT / 2) * (up * a[k] - down * b[k]));
      nor.push(q[k] / l);
    }
    uv.push((uv[i * 2] + uv[j * 2]) / 2, (uv[i * 2 + 1] + uv[j * 2 + 1]) / 2);
    const mix = new Map();
    for (const v of [i, j]) for (let k = 0; k < 4; k++) if (weights[v * 4 + k] > 0) mix.set(joints[v * 4 + k], (mix.get(joints[v * 4 + k]) ?? 0) + weights[v * 4 + k]);
    const top = [...mix].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4);
    const all = top.reduce((s, t) => s + t[1], 0);
    for (let k = 0; k < 4; k++) {
      joints.push(top[k]?.[0] ?? 0);
      weights.push(top[k] ? top[k][1] / all : 0);
    }
    cut.set(key, m);
    return m;
  };
  const out = [];
  for (let t = 0; t < idx.length; t += 3) {
    let v = [idx[t], idx[t + 1], idx[t + 2]];
    let e = [middle(v[0], v[1]), middle(v[1], v[2]), middle(v[2], v[0])];
    const cuts = e.filter((x) => x >= 0).length;
    if (!cuts) out.push(...v);
    else if (cuts === 3) out.push(v[0], e[0], e[2], e[0], v[1], e[1], e[2], e[1], v[2], e[0], e[1], e[2]);
    else {
      // Two soft corners: only the edge between them is cut.
      while (e[0] < 0) {
        v = [v[1], v[2], v[0]];
        e = [e[1], e[2], e[0]];
      }
      out.push(v[0], e[0], v[2], e[0], v[1], v[2]);
    }
  }
  const set = (name, list, size, Type) => g.setAttribute(name, new THREE.BufferAttribute(new Type(list), size));
  set('position', pos, 3, Float32Array);
  set('normal', nor, 3, Float32Array);
  set('uv', uv, 2, Float32Array);
  set('joints', joints, 4, Uint8Array);
  set('weights', weights, 4, Float32Array);
  g.setIndex(out);
  return g;
}
