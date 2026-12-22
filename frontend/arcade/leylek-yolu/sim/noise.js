// Small deterministic noise kit. Everything in the world derives from these.
export function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
export const rand2 = (ix, iz, seed) => hash2(ix, iz, seed) / 4294967296;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise in -1..1 with quintic smoothing. */
export function vnoise(x, z, seed) {
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const fx = x - ix,
    fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = rand2(ix, iz, seed),
    b = rand2(ix + 1, iz, seed);
  const c = rand2(ix, iz + 1, seed),
    d = rand2(ix + 1, iz + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export function fbm(x, z, octaves, seed) {
  let sum = 0,
    amp = 0.5,
    norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += vnoise(x, z, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    const nx = x * 1.63 - z * 1.21;
    z = x * 1.21 + z * 1.63;
    x = nx;
  }
  return sum / norm;
}

/** Ridged noise in 0..1, sharp crests. */
export function ridged(x, z, octaves, seed) {
  let sum = 0,
    amp = 0.5,
    norm = 0,
    weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(vnoise(x, z, seed + i * 31));
    n *= n * weight;
    weight = Math.min(1, n * 1.8);
    sum += n * amp;
    norm += amp;
    amp *= 0.5;
    const nx = x * 1.7 - z * 1.05;
    z = x * 1.05 + z * 1.7;
    x = nx;
  }
  return sum / norm;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
/** Frame-rate independent approach. */
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
