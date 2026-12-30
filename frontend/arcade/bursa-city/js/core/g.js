/**
 * The one shared context. Every system hangs itself on G and reads the others from it at call time,
 * so modules never import each other in circles.
 */
import * as THREE from '../vendor/three.module.min.js';

const listeners = new Map();

export const G = {
  THREE,
  scene: null,
  camera: null,
  renderer: null,
  /** seconds of play (stands still while paused) and the last step */
  time: 0,
  dt: 0,
  frame: 0,
  paused: true,
  /** 'boot' | 'menu' | 'play' | 'cutscene' | 'minigame' */
  mode: 'boot',
  world: null,
  player: null,
  settings: null,
  debug: new URLSearchParams(location.search).has('debug'),

  on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type)?.delete(fn);
  },
  once(type, fn) {
    const off = G.on(type, (d) => {
      off();
      fn(d);
    });
    return off;
  },
  emit(type, data) {
    const set = listeners.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(data);
      } catch (e) {
        console.error(`event ${type}`, e);
      }
    }
  },
};

export const { PI } = Math;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach: moves a towards b, `rate` per second. */
export const damp = (a, b, rate, dt) => lerp(b, a, Math.exp(-rate * dt));
export const wrap = (a) => {
  a = (a + PI) % TAU;
  return (a < 0 ? a + TAU : a) - PI;
};
export const dampAngle = (a, b, rate, dt) => a + wrap(b - a) * (1 - Math.exp(-rate * dt));
export const dist2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;

/** Small seeded generator (mulberry32) for everything that must look the same on every visit; `skip` starts it that many throws later. */
export function seeded(seed, skip = 0) {
  let a = (seed + Math.imul(skip, 0x6d2b79f5)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (list, r = Math.random()) => list[Math.floor(r * list.length)];
export function pickWeighted(table, r = Math.random()) {
  let sum = 0;
  for (const k in table) sum += table[k];
  r *= sum;
  let last;
  for (const k in table) {
    last = k;
    if ((r -= table[k]) <= 0) return k;
  }
  return last;
}

/** Kuruş inside, lira outside: 1234.5 -> "1,234.50 TL". */
export const money = (v) =>
  `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })} TL`;
