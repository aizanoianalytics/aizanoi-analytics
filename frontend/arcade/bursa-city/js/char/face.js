/**
 * Faces: where the eyes and the slit of the mouth are in a body, which points a jaw takes along, when one blinks and how
 * wide the mouth goes in talk. The bodies have no bones above the neck, so both work in the vertex and pixel shader.
 * No imports, so that tests can run it.
 */
const EYE = { least: 28, most: 110, low: 0.022, high: 0.042 };

/** Pieces of a mesh whose points hang together, seams of the picture closed. Returns the piece of every point. */
function pieces(pos, idx) {
  const n = pos.length / 3;
  const at = new Map();
  const up = new Int32Array(n);
  const same = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] * 2e4)},${Math.round(pos[i * 3 + 1] * 2e4)},${Math.round(pos[i * 3 + 2] * 2e4)}`;
    if (!at.has(key)) at.set(key, i);
    up[i] = same[i] = at.get(key);
  }
  const root = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let i = 0; i < idx.length; i += 3) {
    const a = root(same[idx[i]]);
    up[root(same[idx[i + 1]])] = a;
    up[root(same[idx[i + 2]])] = a;
  }
  return Int32Array.from(same, root);
}

/** The two eyeballs: round pieces of the same size side by side in the upper part of the body. Null where there are none. */
export function eyesOf(pos, idx, height) {
  const piece = pieces(pos, idx);
  const box = new Map();
  for (let i = 0; i < piece.length; i++) {
    let b = box.get(piece[i]);
    if (!b) box.set(piece[i], (b = { n: 0, lo: [9, 9, 9], hi: [-9, -9, -9], id: piece[i] }));
    b.n++;
    for (let k = 0; k < 3; k++) {
      const v = pos[i * 3 + k];
      if (v < b.lo[k]) b.lo[k] = v;
      if (v > b.hi[k]) b.hi[k] = v;
    }
  }
  const balls = [];
  for (const b of box.values()) {
    if (b.n < EYE.least || b.n > EYE.most || b.lo[1] < height * 0.8) continue;
    const [w, h, d] = [0, 1, 2].map((k) => b.hi[k] - b.lo[k]);
    if (w < EYE.low || w > EYE.high || Math.abs(w - h) > w * 0.12 || d > w * 0.8 || d < w * 0.3) continue;
    balls.push({ id: b.id, r: h / 2, x: (b.lo[0] + b.hi[0]) / 2, y: (b.lo[1] + b.hi[1]) / 2, z: b.hi[2] });
  }
  for (const a of balls)
    for (const b of balls)
      if (a.x > 0.015 && Math.abs(a.x + b.x) < 0.006 && Math.abs(a.y - b.y) < 0.004) return { pair: [a, b], piece, y: (a.y + b.y) / 2, x: a.x, z: a.z };
  return null;
}

/** Where the eyes are grown together with the face they lie by the tip of the nose, and cannot blink. */
function byNose(pos, height, female) {
  const x = female ? 0.0286 : 0.031;
  let at = -1;
  for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i]) < 0.01 && pos[i + 1] > height * 0.86 && (at < 0 || pos[i + 2] > pos[at + 2])) at = i;
  return { pair: [], piece: new Int32Array(pos.length / 3), x, y: pos[at + 1] + x * 0.95, z: pos[at + 2] - x * 1.35 };
}

/** Height of the slit between the lips below the eyes, by the width between those. */
export const slitBelow = (x, female) => x * (female ? 1.965 : 2.2);

/** The same measured: where, in the middle of the face, an under side and an upper side touch. */
export function slitOf({ pos, nor }, eyes, female) {
  const guess = slitBelow(eyes.x, female);
  const near = [];
  for (let i = 0; i < pos.length / 3; i++) {
    const y = eyes.y - pos[i * 3 + 1];
    if (Math.abs(pos[i * 3]) < 0.004 && Math.abs(y - guess) < 0.008 && pos[i * 3 + 2] > eyes.z - 0.03) near.push([y, nor[i * 3 + 1], pos[i * 3 + 2]]);
  }
  let best = null;
  for (const a of near)
    for (const b of near)
      if (a[1] < -0.4 && b[1] > 0.4 && Math.abs(a[0] - b[0]) < 0.0009 && Math.abs(a[2] - b[2]) < 0.0015 && (!best || a[2] + b[2] > best[1])) best = [(a[0] + b[0]) / 2, a[2] + b[2]];
  return best ? best[0] : guess;
}

const step = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far a point goes along with the jaw, 0..1. x, y, z against the middle between the fronts of the eyes; `ny` tells the lips apart. */
export function jaw(x, y, z, ny, slit) {
  const below = -slit - (y - 0.0012 * Math.sign(ny));
  if (below < 0 || y < -0.17 || z < -0.1) return 0;
  const wide = 0.027 + below * 1.1;
  return (1 - step(wide * 0.35, wide, Math.abs(x))) * step(-0.17, -0.125, y) * step(-0.1, -0.03, z);
}

/** Per point: jaw, height on the eyeball as 2 ± 1 (0 elsewhere) and the place of the lid in the picture. */
export function faceData({ pos, nor, uv, idx }, height, female) {
  const n = pos.length / 3;
  const out = new Float32Array(n * 4);
  const eyes = eyesOf(pos, idx, height) ?? byNose(pos, height, female);
  const lids = eyes.pair.map((e) => {
    // The skin a finger's width above the pupil.
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < n; i++) {
      if (eyes.piece[i] === e.id || nor[i * 3 + 2] < 0.2) continue;
      const d = (pos[i * 3] - e.x) ** 2 + (pos[i * 3 + 1] - e.y - 0.0125) ** 2 + (pos[i * 3 + 2] - e.z) ** 2;
      if (d < best) [best, at] = [d, i];
    }
    return [uv[at * 2], uv[at * 2 + 1]];
  });
  const slit = slitOf({ pos, nor }, eyes, female);
  const balls = new Set(eyes.pair.map((e) => e.id));
  for (let i = 0; i < n; i++) {
    const y = pos[i * 3 + 1];
    if (y < eyes.y - 0.2) continue;
    const k = eyes.pair.findIndex((e) => e.id === eyes.piece[i]);
    if (k >= 0) {
      out[i * 4 + 1] = 2 + (y - eyes.pair[k].y) / eyes.pair[k].r;
      out[i * 4 + 2] = lids[k][0];
      out[i * 4 + 3] = lids[k][1];
    } else if (!balls.has(eyes.piece[i])) out[i * 4] = jaw(pos[i * 3], y - eyes.y, pos[i * 3 + 2] - eyes.z, nor[i * 3 + 1], slit);
  }
  return { out, eyes: { x: eyes.x, y: eyes.y, z: eyes.z }, slit };
}

/**
 * Blinking: shut within 0.07 s, open again in 0.14, every one to eight seconds, now and then twice in a row. Times after
 * the blink template of TalkingHead by Mika Suominen (MIT, js/vendor/ported.LICENSE).
 */
export class Blink {
  constructor(random = Math.random) {
    this.random = random;
    this.left = random() * 5;
    this.t = 9;
  }
  /** 0 open … 1 shut */
  tick(dt) {
    this.t += dt;
    if ((this.left -= dt) <= 0) {
      this.t = 0;
      const r = this.random();
      this.left = this.random() < 0.15 ? 0.32 : 1 + 7 * r * r * 0.9 + r;
    }
    const { t } = this;
    return t < 0.07 ? t / 0.07 : t < 0.11 ? 1 : t < 0.25 ? 1 - (t - 0.11) / 0.14 : 0;
  }
}

/** Opening of a talking mouth, 0..1: syllables of uneven strength with short stops between the phrases. */
export function mouth(t, seed = 0) {
  const phrase = Math.sin(t * 1.9 + seed) + 0.6 * Math.sin(t * 0.83 + seed * 2.1);
  if (phrase < -0.75) return 0;
  const s = 0.5 + 0.5 * Math.sin(t * 23 + 1.7 * Math.sin(t * 5.1 + seed));
  return s * (0.45 + 0.55 * Math.abs(Math.sin(t * 7.3 + seed * 1.3)));
}
