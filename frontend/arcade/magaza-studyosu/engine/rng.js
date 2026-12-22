// Belirlenimci rastgele sayı üreteci (mulberry32 + SplitMix32 türetme).
// Aynı tohum → aynı dünya. Math.random kullanılmaz.

export function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

// Form alanından gelen sayı: boş, eksik ya da sayı olmayan değerde varsayılana döner, sonucu sınırlar içinde tutar.
export function sayiAl(v, varsayilan, min, max) {
  const n = v === '' || v == null || typeof v === 'boolean' ? NaN : Number(v);
  return Math.max(min, Math.min(max, Number.isFinite(n) ? n : varsayilan));
}

export class Rng {
  constructor(seed) {
    this.s = (typeof seed === 'string' ? hash32(seed) : seed >>> 0) || 0x9e3779b9;
  }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  normal(mu = 0, sd = 1) {
    const u = Math.max(1e-12, this.next());
    const v = this.next();
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  lognormal(median, sigma) { return median * Math.exp(this.normal(0, sigma)); }
  poisson(lambda) {
    if (lambda <= 0) return 0;
    if (lambda > 40) return Math.max(0, Math.round(this.normal(lambda, Math.sqrt(lambda))));
    const L = Math.exp(-lambda);
    let k = 0, p = 1;
    do { k++; p *= this.next(); } while (p > L);
    return k - 1;
  }
  weighted(items, weightFn) {
    let total = 0;
    for (const it of items) total += Math.max(0, weightFn(it));
    if (total <= 0) return items[0];
    let r = this.next() * total;
    for (const it of items) {
      r -= Math.max(0, weightFn(it));
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }
  fork(label) { return new Rng(hash32(label + ':' + this.s)); }
  state() { return this.s; }
}

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const logistic = (x) => 1 / (1 + Math.exp(-x));
