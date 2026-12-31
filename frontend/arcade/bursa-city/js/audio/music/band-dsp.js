/**
 * The band behind the radio: plucked strings, bowed strings, reeds, keys, synthesisers, drums, a room, an echo and a
 * mixing desk, computed sample by sample in an AudioWorklet. The scores (music.js) send notes with their moment.
 * Runs in Node as well, where every song is rendered and measured. No imports: Safari wants a worklet in one file.
 *
 * Own code. The string is the well-known loop of Karplus and Strong with Jaffe and Smith's all-pass tuning,
 * the oscillators use polynomial band-limited steps (Välimäki), the room is a feedback delay network (Jot).
 */
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 1234567;
const noise = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed / 2147483648; };
const tiny = (x) => (x < 1e-18 && x > -1e-18 ? 0 : x);

class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
  set(type, f, q, db, sr) {
    const w = TAU * clamp(f, 10, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40), r = 2 * Math.sqrt(A) * al;
    let b0, b1, b2, a0, a1, a2;
    if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = b1; a2 = 1 - al / A; }
    else if (type === 'low') { b0 = A * (A + 1 - (A - 1) * c + r); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - r); a0 = A + 1 + (A - 1) * c + r; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - r; }
    else if (type === 'high') { b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r); a0 = A + 1 - (A - 1) * c + r; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r; }
    else if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = tiny(this.b2 * x - this.a2 * y); return y; }
}

/** One cycle out of a few partials. */
const TABLE = 2048;
const table = (amps) => {
  const t = new Float32Array(TABLE + 1); let top = 0;
  for (let i = 0; i <= TABLE; i++) { let v = 0; for (let k = 1; k < amps.length; k++) v += amps[k] * Math.sin(TAU * k * i / TABLE); t[i] = v; top = Math.max(top, Math.abs(v)); }
  for (let i = 0; i <= TABLE; i++) t[i] /= top;
  return t;
};
const WAVES = {
  klarnet: table([0, 1, 0.04, 0.62, 0.05, 0.36, 0.07, 0.22, 0.08, 0.13, 0.06, 0.07, 0.03, 0.04]),
  ney: table([0, 1, 0.42, 0.3, 0.1, 0.09, 0.03, 0.02]),
  organ: table([0, 1, 0.75, 0.5, 0.32, 0.02, 0.2, 0.02, 0.16, 0, 0.06]),
  kaval: table([0, 1, 0.18, 0.24, 0.05, 0.05]),
  reed: table([0, 0.7, 1, 0.75, 0.6, 0.42, 0.35, 0.22, 0.16, 0.12, 0.09, 0.06, 0.04]),
};

/**
 * Plucked: t60 ring in seconds at A3, soft: loop damping (0..1, more is brighter), pick: where it is struck, edge: brightness
 * of the stroke, twin: cents between the two strings of a course.
 * Voices: osc: [wave, cents, level, side], cut/env/dec: filter in Hz and how it opens, a/d/s/r: loudness, vib: [Hz, cents, after seconds],
 * air: breath, glide: seconds from the last note of the layer. eq: body of the instrument, one filter for the whole layer.
 */
const PLUCK = {
  baglama: { t60: 1.9, soft: 0.62, pick: 0.13, edge: 0.75, twin: 4, level: 0.62, eq: [['hp', 130, 0.7, 0], ['peak', 420, 1.2, 4], ['peak', 1050, 1.4, 3], ['peak', 3000, 1.1, 4]] },
  saz: { t60: 2.6, soft: 0.6, pick: 0.11, edge: 0.8, twin: 5, level: 0.62, eq: [['hp', 100, 0.7, 0], ['peak', 260, 1.2, 4], ['peak', 860, 1.4, 3], ['peak', 2700, 1.1, 4]] },
  pluck: { t60: 1.3, soft: 0.5, pick: 0.22, edge: 0.55, twin: 0, level: 0.6, eq: [['hp', 120, 0.7, 0], ['peak', 700, 1, 2]] },
  kanun: { t60: 2.1, soft: 0.68, pick: 0.09, edge: 0.95, twin: 3, level: 0.56, eq: [['hp', 160, 0.7, 0], ['peak', 620, 1.2, 3], ['peak', 3600, 1, 4]] },
  oud: { t60: 1.5, soft: 0.42, pick: 0.2, edge: 0.45, twin: 4, level: 0.72, eq: [['hp', 70, 0.7, 0], ['peak', 180, 1.2, 4], ['peak', 430, 1.3, 4], ['high', 3500, 0.7, -3]] },
  guitar: { t60: 2.8, soft: 0.55, pick: 0.17, edge: 0.6, twin: 0, level: 0.68, eq: [['hp', 80, 0.7, 0], ['peak', 210, 1.2, 3], ['peak', 2400, 1, 2]] },
  egit: { t60: 4.2, soft: 0.72, pick: 0.12, edge: 0.8, twin: 0, level: 0.55, eq: [['hp', 90, 0.7, 0]] },
  upright: { t60: 1.7, soft: 0.3, pick: 0.28, edge: 0.4, twin: 0, level: 1, eq: [['hp', 34, 0.7, 0], ['peak', 95, 0.9, 3], ['peak', 700, 1, 3]] },
  bass: { t60: 3, soft: 0.42, pick: 0.16, edge: 0.55, twin: 0, level: 0.95, eq: [['hp', 34, 0.7, 0], ['peak', 90, 0.8, 2], ['peak', 850, 0.9, 4]] },
};
const VOICE = {
  strings: { osc: [['saw', -9, 0.3, -0.8], ['saw', -3, 0.3, 0.5], ['saw', 4, 0.3, -0.4], ['saw', 11, 0.3, 0.9]], cut: 900, key: 2.4, top: 4200, env: 0.25, dec: 0.5, a: 0.16, d: 0.5, s: 0.86, r: 0.34, vib: [5.2, 7, 0.3], air: 0.012, eq: [['hp', 150, 0.7, 0], ['peak', 520, 1.1, 2], ['peak', 2700, 1, 2]] },
  keman: { osc: [['saw', -5, 0.42, -0.3], ['saw', 5, 0.42, 0.3]], cut: 1100, key: 2.6, top: 5200, env: 0.35, dec: 0.4, a: 0.055, d: 0.4, s: 0.85, r: 0.16, vib: [5.9, 17, 0.2], air: 0.02, glide: 0.07, eq: [['hp', 170, 0.7, 0], ['peak', 480, 1.4, 3], ['peak', 1250, 1.4, 2], ['peak', 3100, 1.1, 4]] },
  brass: { osc: [['saw', -6, 0.42, -0.4], ['saw', 7, 0.42, 0.4]], cut: 420, key: 1.2, top: 3600, env: 1.5, dec: 0.3, a: 0.03, d: 0.25, s: 0.75, r: 0.09, vib: [5.1, 8, 0.28], scoop: 35, eq: [['hp', 110, 0.7, 0], ['peak', 900, 1, 3], ['peak', 2300, 1.2, 2]] },
  tuba: { osc: [['saw', -4, 0.4, 0], ['sine', 0, 0.6, 0]], cut: 260, key: 1.5, top: 900, env: 1.2, dec: 0.16, a: 0.018, d: 0.2, s: 0.7, r: 0.07, scoop: 20 },
  klarnet: { osc: [['klarnet', 0, 0.8, 0]], cut: 1500, key: 2, top: 5000, env: 0.3, dec: 0.3, a: 0.035, d: 0.3, s: 0.9, r: 0.09, vib: [5.6, 15, 0.2], air: 0.035, glide: 0.06, scoop: 45, eq: [['peak', 1500, 1, 3], ['peak', 3200, 1.2, 2]] },
  flute: { osc: [['ney', 0, 0.8, 0]], cut: 1300, key: 2, top: 4200, env: 0.2, dec: 0.4, a: 0.075, d: 0.3, s: 0.88, r: 0.2, vib: [5, 11, 0.26], air: 0.12, glide: 0.05, scoop: 30, eq: [['peak', 750, 1, 2]] },
  kaval: { osc: [['kaval', 0, 0.8, 0]], cut: 1600, key: 2, top: 4600, env: 0.2, dec: 0.3, a: 0.05, d: 0.3, s: 0.88, r: 0.14, vib: [5.4, 9, 0.24], air: 0.1, glide: 0.045, scoop: 20 },
  akordeon: { osc: [['reed', -9, 0.36, -0.5], ['reed', 0, 0.42, 0], ['reed', 10, 0.36, 0.5]], cut: 2200, key: 1, top: 5200, env: 0, dec: 0.2, a: 0.03, d: 0.2, s: 0.92, r: 0.07, eq: [['hp', 160, 0.7, 0], ['peak', 1100, 1, 2]] },
  organ: { osc: [['organ', -2, 0.45, -0.4], ['organ', 3, 0.45, 0.4]], cut: 3200, key: 0.5, top: 5200, env: 0.2, dec: 0.05, a: 0.006, d: 0.1, s: 0.95, r: 0.06, vib: [6.3, 6, 0], eq: [['hp', 90, 0.7, 0]] },
  pad: { osc: [['saw', -8, 0.3, -0.9], ['saw', 7, 0.3, 0.9], ['saw', 0, 0.2, 0]], cut: 520, key: 0.8, top: 3400, env: 1.4, dec: -1.6, a: 0.4, d: 0.5, s: 0.95, r: 0.7, eq: [['hp', 150, 0.7, 0]] },
  synbass: { osc: [['saw', 0, 0.55, 0], ['pulse', 3, 0.3, 0], ['sine', 0, 0.55, 0]], cut: 170, key: 1, top: 2600, env: 6, dec: 0.13, a: 0.003, d: 0.2, s: 0.7, r: 0.05, q: 1.6 },
  synlead: { osc: [['saw', -7, 0.4, -0.3], ['saw', 7, 0.4, 0.3], ['pulse', 0, 0.25, 0]], cut: 1500, key: 1.6, top: 6500, env: 0.7, dec: 0.3, a: 0.012, d: 0.3, s: 0.82, r: 0.14, vib: [5.4, 12, 0.22], glide: 0.045, eq: [['hp', 180, 0.7, 0]] },
  synbrass: { osc: [['saw', -10, 0.32, -0.8], ['saw', 9, 0.32, 0.8], ['saw', 0, 0.3, 0]], cut: 700, key: 1, top: 5600, env: 2.6, dec: 0.35, a: 0.014, d: 0.3, s: 0.72, r: 0.16, eq: [['hp', 150, 0.7, 0]] },
};
// Struck keys: a carrier, a modulator (ratio, how much, how fast it dies) and a bright tine on top.
const KEYS = {
  rhodes: { ratio: 1, index: 1.3, fall: 0.5, tine: [14, 0.3, 0.09], ring: 2.1, level: 0.62, trem: 4.6, eq: [['hp', 90, 0.7, 0], ['high', 4200, 0.7, -2]] },
  dx: { ratio: 1, index: 1.1, fall: 0.3, tine: [14, 0.7, 0.16], ring: 1.9, level: 0.58, trem: 0, eq: [['hp', 110, 0.7, 0]] },
  bell: { ratio: 3.5, index: 1.7, fall: 0.7, tine: [7.1, 0.25, 0.25], ring: 2.4, level: 0.4, trem: 0, eq: [['hp', 200, 0.7, 0]] },
  piano: { ratio: 2, index: 0.95, fall: 0.35, tine: [5.02, 0.4, 0.05], ring: 1.7, level: 0.66, trem: 0, eq: [['hp', 70, 0.7, 0], ['peak', 2600, 1, 2]] },
};

class Pluck {
  constructor() { this.a = new Float32Array(2048); this.b = new Float32Array(2048); }
  start(sr, p, m, len, vel, o) {
    const f = hz(m), bright = clamp(p.soft * (0.86 + 0.2 * vel), 0.1, 0.9), t60 = p.t60 * clamp((220 / f) ** 0.55, 0.35, 1.6) * (o.ring ?? 1);
    this.p = p; this.k = bright; this.hold = Math.max(1, Math.round(len * sr)); this.off = 0;
    this.g = 10 ** (-3 / (f * t60)); this.gOff = 10 ** (-3 / (f * 0.16)); this.w = 0; this.amp = vel * p.level * clamp((330 / f) ** 0.18, 0.75, 1.2);
    this.two = p.twin > 0; this.lpA = 0; this.lpB = 0; this.xA = 0; this.yA = 0; this.xB = 0; this.yB = 0; this.e = 0; this.quiet = 0;
    const lag = (1 - bright) / bright;
    this.tune(sr / f - lag, sr / (f * 2 ** (p.twin / 1200)) - lag);
    // The stroke: noise, dull or sharp, with the hole that the place of the plectrum leaves.
    const n = Math.min(2000, Math.ceil(sr / f)), gap = Math.max(1, Math.round(n * p.pick)), edge = clamp(p.edge * (0.55 + 0.55 * vel), 0.08, 1);
    const { a, b } = this; a.fill(0); b.fill(0); let l1 = 0, l2 = 0, sum = 0;
    for (let i = 0; i < n; i++) { l1 += (noise() - l1) * edge; l2 += (l1 - l2) * edge; b[i] = l2; sum += l2; }
    sum /= n; let top = 1e-6;
    for (let i = 0; i < n; i++) { a[i] = b[i] - sum - (b[(i - gap + n) % n] - sum) * 0.92; top = Math.max(top, Math.abs(a[i])); }
    for (let i = 0; i < n; i++) a[i] *= 0.9 / top;
    for (let i = 0; i < n; i++) b[i] = a[(i + 7) % n] * 0.9;
    for (let i = n; i < 2048; i++) b[i] = 0;
    this.w = n; return this;
  }
  tune(da, db) {
    const split = (d) => { const i = Math.max(1, Math.floor(d - 0.3)), f = d - i; return [i, (1 - f) / (1 + f)]; };
    [this.ia, this.ca] = split(da); [this.ib, this.cb] = split(db);
  }
  render(l, r, from, n) {
    const { a, b, k, ia, ib, ca, cb, two, amp } = this; let { w, lpA, lpB, xA, yA, xB, yB, e } = this, top = 0;
    for (let i = from; i < n; i++) {
      const g = this.off++ < this.hold ? this.g : this.gOff;
      const x = a[(w - ia) & 2047]; yA = ca * (x - yA) + xA; xA = x; lpA += (yA - lpA) * k; a[w] = tiny(lpA * g);
      let v = yA;
      if (two) { const y = b[(w - ib) & 2047]; yB = cb * (y - yB) + xB; xB = y; lpB += (yB - lpB) * k; b[w] = tiny(lpB * g); v = v * 0.62 + yB * 0.55; }
      w = (w + 1) & 2047; e += (1 - e) * 0.03; v *= amp * e;
      l[i] += v; r[i] += v; const m = v < 0 ? -v : v; if (m > top) top = m;
    }
    this.w = w; this.lpA = lpA; this.lpB = lpB; this.xA = xA; this.yA = yA; this.xB = xB; this.yB = yB; this.e = e;
    this.quiet = top < 0.0004 ? this.quiet + n : 0;
    return this.quiet < 1500;
  }
}

class Osc {
  constructor() { this.ph = new Float64Array(4); this.s1 = 0; this.s2 = 0; this.t1 = 0; this.t2 = 0; this.n1 = 0; this.n2 = 0; }
  start(sr, p, m, len, vel, o, before) {
    this.p = p; this.sr = sr; this.f = hz(m); this.vel = vel; this.t = 0; this.env = 0; this.hold = len; this.gone = false;
    this.a = o.atk ?? p.a; this.r = o.rel ?? p.r; this.cutBy = o.bright ?? 1;
    for (let i = 0; i < 4; i++) this.ph[i] = (noise() + 1) / 2;
    this.s1 = this.s2 = this.t1 = this.t2 = 0; this.vibPh = (noise() + 1) * 3; this.vibRate = (p.vib?.[0] ?? 0) * (1 + noise() * 0.05);
    const slide = o.glide ?? p.glide;
    this.from = slide && before ? before : 0; this.slide = slide ?? 0; this.scoop = this.from ? 0 : p.scoop ?? 0;
    return this;
  }
  render(l, r, from, n) {
    const { p, sr, osc = p.osc } = this, dt = 1 / sr, count = osc.length;
    // Slow movements once a call (128 samples), the loudness sample by sample.
    const t = this.t; let bend = 0;
    if (p.vib) { this.vibPh += TAU * this.vibRate * (n - from) * dt; bend += Math.sin(this.vibPh) * p.vib[1] * clamp((t - p.vib[2]) / 0.3, 0, 1); }
    if (this.scoop) bend -= this.scoop * Math.exp(-t / 0.028);
    if (this.from) bend += 1200 * Math.log2(this.from / this.f) * Math.exp(-t / (this.slide * 0.5));
    const f = this.f * 2 ** (bend / 1200);
    // A negative `dec` opens and closes again, as a pad does; otherwise the filter snaps open and falls.
    const swell = p.dec < 0 ? Math.sin(Math.PI * clamp(t / Math.max(0.5, this.hold), 0, 1)) : Math.exp(-t / p.dec);
    const cut = Math.min(p.top, (p.cut + p.key * f) * (1 + p.env * swell * (0.4 + 0.6 * this.vel)) * (0.7 + 0.4 * this.vel) * this.cutBy);
    const g = Math.tan(Math.PI * clamp(cut, 40, sr * 0.4) / sr), k = 1 / (p.q ?? 0.75), h = 1 / (1 + g * (g + k));
    let { s1, s2, t1, t2 } = this; const { ph, vel } = this;
    const up = 1 / Math.max(1, this.a * sr), fall = Math.exp(-dt / p.d), down = Math.exp(-dt / (this.r * 0.38));
    const airA = p.air ? 1 - Math.exp(-TAU * clamp(f * 3, 900, 3600) * dt) : 0, airLevel = (p.air ?? 0) * (1 + 1.6 * Math.exp(-t / 0.05));
    let env = this.env, body = this.body ?? 0, state = this.state ?? 0; if (t === 0) { env = 0; state = 0; body = 1; }
    const total = this.hold * sr; let at = Math.round(t * sr);
    const inc = this.inc ??= new Float64Array(4); for (let j = 0; j < count; j++) inc[j] = f * 2 ** (osc[j][1] / 1200) * dt;
    for (let i = from; i < n; i++, at++) {
      if (at >= total) state = 2;
      if (state === 0) { env += up; if (env >= 1) { env = 1; state = 1; } } else if (state === 1) env = p.s + (env - p.s) * fall; else env *= down;
      let x = 0, y = 0;
      for (let j = 0; j < count; j++) {
        let q = ph[j] + inc[j]; if (q >= 1) q -= 1; ph[j] = q;
        const [kind, , lev, side] = osc[j], d = inc[j]; let v;
        if (kind === 'saw') { v = 2 * q - 1; if (q < d) { const u = q / d; v -= u + u - u * u - 1; } else if (q > 1 - d) { const u = (q - 1) / d; v -= u * u + u + u + 1; } }
        else if (kind === 'pulse') { const c = 0.42; v = q < c ? 1 : -1; let u; if (q < d) { u = q / d; v += u + u - u * u - 1; } else if (q > 1 - d) { u = (q - 1) / d; v += u * u + u + u + 1; } let z = q - c; if (z < 0) z += 1; if (z < d) { u = z / d; v -= u + u - u * u - 1; } else if (z > 1 - d) { u = (z - 1) / d; v -= u * u + u + u + 1; } }
        else if (kind === 'sine') v = Math.sin(TAU * q);
        else { const w = WAVES[kind], z = q * TABLE, e = z | 0; v = w[e] + (w[e + 1] - w[e]) * (z - e); }
        v *= lev; x += v * (1 - side); y += v * (1 + side);
      }
      if (airA) { const w = noise(); this.n1 += (w - this.n1) * airA; this.n2 += (this.n1 - this.n2) * airA * 0.5; const b = (this.n1 - this.n2) * airLevel * 3; x += b; y += b; }
      // state-variable low-pass, one for each side
      let hp = (x - (k + g) * s1 - s2) * h, bp = g * hp + s1, lo = g * bp + s2; s1 = g * hp + bp; s2 = g * bp + lo; x = lo;
      hp = (y - (k + g) * t1 - t2) * h; bp = g * hp + t1; lo = g * bp + t2; t1 = g * hp + bp; t2 = g * bp + lo; y = lo;
      const e = env * vel * 0.5; l[i] += x * e; r[i] += y * e;
    }
    this.s1 = tiny(s1); this.s2 = tiny(s2); this.t1 = tiny(t1); this.t2 = tiny(t2); this.env = env; this.state = state; this.body = body; this.t = at / sr;
    return !(state === 2 && env < 0.0005);
  }
}

class Key {
  start(sr, p, m, len, vel) {
    this.p = p; const f = hz(m); this.c = 0; this.m = 0; this.q = 0; this.dc = TAU * f / sr; this.dm = this.dc * p.ratio; this.dq = this.dc * p.tine[0]; if (this.dq > 2.4) this.dq = this.dc * Math.floor(2.4 / this.dc);
    this.hold = len * sr; this.at = 0; this.e = vel * p.level * clamp((300 / f) ** 0.2, 0.7, 1.15); this.ring = Math.exp(-1 / (sr * p.ring * clamp((262 / f) ** 0.5, 0.4, 1.5) * 0.4)); this.off = Math.exp(-1 / (sr * 0.05));
    this.i = p.index * (0.45 + 0.9 * vel); this.fi = Math.exp(-1 / (sr * p.fall)); this.z = p.tine[1] * vel; this.fz = Math.exp(-1 / (sr * p.tine[2])); this.up = 0; this.tr = 0; this.dt = TAU * p.trem / sr; return this;
  }
  render(l, r, from, n) {
    let { c, m, q, e, i: idx, z, up, tr, at } = this; const { dc, dm, dq, fi, fz, dt } = this;
    for (let i = from; i < n; i++, at++) {
      c += dc; m += dm; q += dq; e *= at < this.hold ? this.ring : this.off; idx *= fi; z *= fz; if (up < 1) up += 0.006;
      const v = (Math.sin(c + idx * Math.sin(m)) + z * Math.sin(q)) * e * up; tr += dt; const s = dt ? Math.sin(tr) * 0.28 : 0;
      l[i] += v * (1 + s); r[i] += v * (1 - s);
    }
    this.c = c % TAU; this.m = m % TAU; this.q = q % TAU; this.e = e; this.i = idx; this.z = z; this.up = up; this.tr = tr; this.at = at;
    return e > 0.0004;
  }
}

/**
 * A drum is a few ringing modes and a burst of filtered noise.
 * modes: [Hz, bend: how much higher it starts, seconds, level], hiss: [Hz, q, seconds, level, type], more bursts for claps.
 */
const DRUMS = {
  K: { modes: [[50, 2.4, 0.24, 1], [96, 1.6, 0.05, 0.35]], hiss: [[1900, 0.8, 0.006, 0.3, 'bp']] },
  S: { modes: [[186, 0.5, 0.09, 0.55], [331, 0.25, 0.055, 0.3]], hiss: [[2100, 0.55, 0.12, 0.8, 'bp'], [6200, 0.7, 0.07, 0.45, 'hp']] },
  C: { modes: [], hiss: [[1250, 1.3, 0.1, 1.4, 'bp']], claps: 3 },
  H: { modes: [], metal: 0.034, level: 0.36 }, P: { modes: [], metal: 0.022, level: 0.24 }, O: { modes: [], metal: 0.24, level: 0.32 },
  Y: { modes: [], metal: 0.42, level: 0.24, ping: 0.3 }, Z: { modes: [], metal: 1.1, level: 0.4, hiss: [[5200, 0.5, 0.9, 0.3, 'hp']] },
  B: { modes: [], hiss: [[3300, 0.6, 0.12, 0.55, 'bp']], slow: 0.03 },
  R: { modes: [[1720, 0.02, 0.022, 0.5], [540, 0.05, 0.03, 0.4]], hiss: [[3000, 1, 0.008, 0.4, 'bp']] },
  T: { modes: [[142, 0.6, 0.22, 0.8], [230, 0.5, 0.09, 0.2]], hiss: [[1200, 0.8, 0.02, 0.2, 'bp']] }, W: { modes: [[94, 0.6, 0.28, 0.85], [150, 0.5, 0.1, 0.2]], hiss: [[900, 0.8, 0.02, 0.2, 'bp']] },
  // darbuka: dum, tek, ka · davul: L with the mallet, l with the switch · bendir, zil (finger cymbals), kaşık (spoons)
  D: { modes: [[78, 0.55, 0.2, 0.95], [182, 0.12, 0.07, 0.25]], hiss: [[700, 0.8, 0.012, 0.25, 'bp']] },
  E: { modes: [[415, 0.05, 0.05, 0.34], [905, 0.03, 0.04, 0.3], [1480, 0.02, 0.026, 0.2]], hiss: [[4200, 0.8, 0.018, 0.55, 'bp']] },
  Q: { modes: [[520, 0.04, 0.032, 0.22], [1130, 0.03, 0.026, 0.22]], hiss: [[3500, 0.9, 0.013, 0.42, 'bp']] },
  L: { modes: [[58, 0.7, 0.32, 1.1], [121, 0.4, 0.13, 0.35]], hiss: [[420, 0.7, 0.03, 0.35, 'bp']] },
  l: { modes: [[330, 0.04, 0.04, 0.16]], hiss: [[2600, 0.7, 0.03, 0.5, 'bp']] },
  N: { modes: [[104, 0.3, 0.16, 0.7]], hiss: [[1700, 0.6, 0.09, 0.2, 'bp']] },
  J: { modes: [[2310, 0, 0.34, 0.12], [3480, 0, 0.3, 0.13], [5120, 0, 0.22, 0.1]], hiss: [] },
  X: { modes: [[1210, 0.02, 0.018, 0.4], [2240, 0.02, 0.014, 0.35]], hiss: [[3200, 1, 0.007, 0.4, 'bp']], flam: 1 },
  G: { modes: [[562, 0, 0.09, 0.28], [845, 0, 0.08, 0.28]], hiss: [] },
  M: { modes: [], hiss: [[6400, 0.8, 0.04, 0.4, 'bp']], slow: 0.012 },
  F: { modes: [[380, 0.05, 0.03, 0.12]], hiss: [[2400, 1, 0.014, 0.28, 'bp']] },
};
// What the kits change: tone of the kick and the snare, length, how much room.
const KITS = {
  pop: {}, rock: { S: { tune: 0.95, long: 1.35 }, K: { tune: 1.05 } }, jazz: { K: { tune: 1.35, long: 0.6, level: 0.6 }, S: { tune: 1.15, long: 0.8, level: 0.6 } },
  bossa: { K: { tune: 1.15, long: 0.6, level: 0.65 } }, march: { K: { tune: 0.9, long: 1.5 }, S: { tune: 1.2, long: 1.3 } }, darbuka: {},
  eighty: { K: { tune: 1.08, long: 0.8 }, S: { tune: 0.92, long: 2.1, level: 1.1, gate: 0.2 }, T: { tune: 0.9, long: 1.5 }, W: { tune: 0.9, long: 1.5 } }, davul: {},
};

class Hit {
  constructor() { this.f = [new Biquad(), new Biquad()]; this.hp = new Biquad(); }
  start(sr, kit, ch, vel) {
    const d = DRUMS[ch], k = KITS[kit]?.[ch] ?? {}; if (!d) return null;
    const loose = 1 + noise() * 0.012, long = (k.long ?? 1) * (0.85 + 0.2 * vel);
    this.d = d; this.vel = vel * (k.level ?? 1) * (d.level ?? 1); this.sr = sr; this.at = 0; this.gate = (k.gate ?? 0) * sr;
    this.m = d.modes.map(([f, bend, len, lev]) => ({ w: TAU * f * loose * (k.tune ?? 1) / sr, bend, p: 0, e: lev, k: Math.exp(-1 / (sr * len * long)), bk: 1, bf: Math.exp(-1 / (sr * 0.018)) }));
    this.h = (d.hiss ?? []).map(([f, q, len, lev, type], i) => { this.f[i].set(type, f * loose, q, 0, sr); this.f[i].z1 = this.f[i].z2 = 0; return { e: lev * (0.6 + 0.5 * vel), k: Math.exp(-1 / (sr * len * long)), lev }; });
    this.slow = d.slow ? 1 / (d.slow * sr) : 0.02; this.up = 0; this.claps = d.claps ?? 0; this.flam = d.flam ? Math.round(sr * 0.028) : 0;
    if (d.metal) { this.hp.set('hp', 6800, 0.7, 0, sr); this.hp.z1 = this.hp.z2 = 0; this.me = 1; this.mk = Math.exp(-1 / (sr * d.metal * long)); this.mp = this.mp ?? [0, 0.3, 0.6, 0.1, 0.8, 0.45]; this.mw = [3051, 4237, 5418, 6113, 7340, 8321].map((f) => f * loose / sr); this.ping = 0; this.pe = d.ping ?? 0; }
    return this;
  }
  render(l, r, from, n) {
    const { d, m, h, f, sr } = this; let live = 0;
    for (let i = from; i < n; i++) {
      const at = this.at++; let v = 0; if (this.up < 1) this.up += this.slow;
      for (let j = 0; j < m.length; j++) { const o = m[j]; o.p += o.w * (1 + o.bend * o.bk); o.bk *= o.bf; o.e *= o.k; v += Math.sin(o.p) * o.e; }
      if (this.claps && at === Math.round(sr * 0.0105) * (4 - this.claps)) { this.claps--; h[0].e = h[0].lev * (this.claps ? 0.9 : 1.1); }
      if (this.flam && at === this.flam) { for (let j = 0; j < m.length; j++) m[j].e = d.modes[j][3] * 0.9; this.flam = 0; }
      for (let j = 0; j < h.length; j++) { const o = h[j]; o.e *= o.k; if (this.claps) o.e *= 0.9965; v += f[j].run(noise() * o.e); }
      if (d.metal) {
        let q = 0; for (let j = 0; j < 6; j++) { let p = this.mp[j] + this.mw[j]; if (p >= 1) p -= 1; this.mp[j] = p; q += p < 0.5 ? 1 : -1; }
        this.me *= this.mk; v += this.hp.run((q * 0.17 + noise() * 0.35) * this.me); if (this.pe) { this.pe *= 0.9996; this.ping += TAU * 5230 / sr; v += Math.sin(this.ping) * this.pe * 0.22; }
      }
      if (this.gate && at > this.gate) this.vel *= 0.997;
      v *= this.vel * this.up; l[i] += v; r[i] += v; live = Math.max(live, Math.abs(v));
    }
    return this.at < 1200 || live > 0.0003;
  }
}

/** The room: eight delays that feed each other, each a little duller at every turn. */
class Room {
  constructor(sr) {
    this.len = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797].map((x) => Math.round(x * sr / 48000)); this.b = this.len.map(() => new Float32Array(4096)); this.w = 0;
    this.lp = new Float64Array(8); this.pre = new Float32Array(4096); this.y = new Float64Array(8); this.size(1.6, 0.45, 0.018); this.sr = sr; this.still = 1e9;
  }
  size(t60, dull, pre) { const sr = this.sr ?? 48000; this.g = this.len.map((x) => 10 ** (-3 * x / (sr * t60))); this.dull = dull; this.wait = Math.round(pre * sr); }
  render(inL, inR, outL, outR, n) {
    const { b, len, lp, y, g, dull, pre } = this; let top = 0;
    for (let i = 0; i < n; i++) { const m = Math.abs(inL[i]) + Math.abs(inR[i]); if (m > top) top = m; }
    this.still = top > 1e-6 ? 0 : this.still + n; if (this.still > 48000 * 6) return;
    for (let i = 0; i < n; i++) {
      const w = this.w; pre[w] = inL[i]; pre[(w + 2048) & 4095] = inR[i]; // two halves would overlap only for a wait beyond 40 ms
      const xl = pre[(w - this.wait) & 4095], xr = pre[(w + 2048 - this.wait) & 4095]; let sum = 0;
      for (let j = 0; j < 8; j++) { const v = b[j][(w - len[j]) & 4095]; lp[j] += (v - lp[j]) * (1 - dull); y[j] = lp[j] * g[j]; sum += y[j]; }
      sum *= 0.25;
      for (let j = 0; j < 8; j++) b[j][w] = tiny(y[j] - sum + (j & 1 ? xr : xl) * 0.35);
      outL[i] += y[0] - y[2] + y[4] - y[7]; outR[i] += y[1] - y[3] + y[5] - y[6];
      this.w = (w + 1) & 4095;
    }
  }
}

const EMPTY = new Float32Array(256);
class Layer {
  constructor(sr, o = {}) {
    this.sr = sr; this.l = new Float32Array(256); this.r = new Float32Array(256); this.set(o); this.last = 0; this.quiet = 1e9; this.lpL = 0; this.lpR = 0;
  }
  set(o) {
    const p = clamp(o.pan ?? 0, -1, 1), g = o.gain ?? 0.3;
    this.gl = g * Math.min(1, 1 - p * 0.85); this.gr = g * Math.min(1, 1 + p * 0.85); this.rev = o.rev ?? 0.25; this.dly = o.dly ?? 0; this.drive = o.drive ?? 0; this.pump = o.pump ?? 0;
    const eq = (PLUCK[o.inst] ?? VOICE[o.inst] ?? KEYS[o.inst])?.eq ?? [];
    this.eq = eq.map(([t, f, q, db]) => [new Biquad().set(t, f, q, db, this.sr), new Biquad().set(t, f, q, db, this.sr)]);
    if (this.drive) this.amp = [new Biquad().set('hp', 160, 0.7, 0, this.sr), new Biquad().set('peak', 780, 0.8, 5, this.sr), new Biquad().set('lp', 3900, 0.8, 0, this.sr), new Biquad().set('lp', 4700, 0.6, 0, this.sr), new Biquad().set('peak', 2300, 1.2, 4, this.sr)];
    this.mono = !!o.mono;
  }
}

class Song {
  constructor(sr, o, at) {
    this.id = o.id; this.sr = sr; this.at = at; this.trim = o.trim ?? 1; this.gain = 0; this.goal = 1; this.step = 1 / (0.09 * sr); this.layers = o.layers.map((x) => new Layer(sr, x)); this.beat = o.beat ?? 0.5;
    const e = o.sound ?? {}; this.room = e.room ?? [1.5, 0.45, 0.016]; this.low = e.low ?? 0; this.high = e.high ?? 0; this.echo = (e.echo ?? 0.75) * this.beat; this.back = e.back ?? 0.34; this.wide = e.wide ?? 1;
    this.voices = []; this.queue = []; this.squeeze = 1; this.kicked = 0;
  }
}

export class Band {
  constructor(sr) {
    this.sr = sr; this.songs = []; this.room = new Room(sr); this.spare = { pluck: [], osc: [], key: [], hit: [] }; this.time = 0;
    this.sl = new Float32Array(256); this.srr = new Float32Array(256); this.dl = new Float32Array(256); this.dr = new Float32Array(256); this.ml = new Float32Array(256); this.mr = new Float32Array(256);
    this.eL = new Float32Array(131072); this.eR = new Float32Array(131072); this.ew = 0; this.elp = 0; this.erp = 0; this.eTime = 0.3; this.eBack = 0.3;
    this.lowL = new Biquad(); this.lowR = new Biquad(); this.highL = new Biquad(); this.highR = new Biquad(); this.cut = [new Biquad().set('hp', 32, 0.7, 0, sr), new Biquad().set('hp', 32, 0.7, 0, sr)];
    this.env = 0; this.idle = 1e9; this.limit = 1; this.count = 0;
  }
  message(m) {
    if (m.do === 'song') {
      const s = new Song(this.sr, m, m.at ?? this.time); this.songs.push(s); this.room.size(...s.room); this.eTime = clamp(s.echo, 0.05, 1.3); this.eBack = s.back;
      for (const [a, b] of [[this.lowL, this.highL], [this.lowR, this.highR]]) { a.set('low', 110, 0.7, s.low, this.sr); b.set('high', 5200, 0.7, s.high, this.sr); }
    } else if (m.do === 'notes') { const s = this.songs.find((x) => x.id === m.id); if (s) { s.queue.push(...m.list); s.queue.sort((a, b) => a[0] - b[0]); } }
    else if (m.do === 'end') { const s = this.songs.find((x) => x.id === m.id); if (s) { s.goal = 0; s.step = 1 / (Math.max(0.02, m.fade ?? 0.24) * this.sr); s.over = m.at ?? this.time; } }
    else if (m.do === 'silence') this.songs.length = 0;
  }
  /** note: [time, layer, instrument, midi, seconds, loudness, options] ; for a drum: [time, layer, '#', sign, kit, loudness] */
  begin(s, e, wait) {
    const [, li, inst] = e, layer = s.layers[li]; if (!layer) return;
    const { sr, spare } = this; let v, kind;
    if (inst === '#') { kind = 'hit'; v = (spare.hit.pop() ?? new Hit()).start(sr, e[4], e[3], e[5]); if (e[3] === 'K' || e[3] === 'D' || e[3] === 'L') s.kicked = Math.max(s.kicked, e[5]); if (!v) return; if ('HP'.includes(e[3])) for (const o of s.voices) if (o.open) o.v.me *= 0.05; }
    else {
      const o = e[6] ?? {};
      if (PLUCK[inst]) { kind = 'pluck'; v = (spare.pluck.pop() ?? new Pluck()).start(sr, PLUCK[inst], e[3], e[4], e[5], o); }
      else if (KEYS[inst]) { kind = 'key'; v = (spare.key.pop() ?? new Key()).start(sr, KEYS[inst], e[3], e[4], e[5]); }
      else { const p = VOICE[inst] ?? VOICE.pad; kind = 'osc'; const near = layer.last && e[0] - layer.until < 0.09 && Math.abs(Math.log2(layer.last / hz(e[3]))) < 0.6 ? layer.last : 0; v = (spare.osc.pop() ?? new Osc()).start(sr, p, e[3], e[4], e[5], o, near); if (p.glide) { layer.last = hz(e[3]); layer.until = e[0] + e[4]; } }
    }
    if (s.voices.length > 72) { const old = s.voices.shift(); spare[old.kind].push(old.v); }
    s.voices.push({ v, kind, li, wait, open: inst === '#' && e[3] === 'O' });
  }
  render(L, R, n) {
    const { sr, sl, srr, dl, dr, ml, mr } = this, end = this.time + n / sr;
    if (!this.songs.length && this.idle > sr * 7) { L.fill(0); R.fill(0); this.time = end; return; }
    sl.fill(0); srr.fill(0); dl.fill(0); dr.fill(0); ml.fill(0); mr.fill(0); let wide = 1; this.count = 0;
    for (let si = this.songs.length - 1; si >= 0; si--) {
      const s = this.songs[si]; if (s.goal) wide = s.wide;
      while (s.queue.length && s.queue[0][0] < end) { const e = s.queue.shift(); if (e[0] > this.time - 0.12) this.begin(s, e, clamp(Math.round((e[0] - this.time) * sr), 0, n - 1)); }
      for (const y of s.layers) { y.l.fill(0, 0, n); y.r.fill(0, 0, n); y.used = false; }
      let k = 0;
      for (const o of s.voices) { const y = s.layers[o.li]; y.used = true; const on = o.v.render(y.l, y.r, o.wait, n); o.wait = 0; if (on) s.voices[k++] = o; else this.spare[o.kind].push(o.v); }
      s.voices.length = k; this.count += k;
      if (s.kicked) { s.squeeze = Math.min(s.squeeze, 1 - 0.62 * Math.min(1, s.kicked)); s.kicked = 0; }
      const from = s.gain, over = s.goal === 0 && end >= s.over; let g = from;
      if (s.goal && end >= s.at) g = Math.min(1, g + s.step * n); else if (over) g = Math.max(0, g - s.step * n); s.gain = g;
      const q0 = s.squeeze; s.squeeze += (1 - s.squeeze) * (1 - Math.exp(-n / (sr * 0.13)));
      for (const y of s.layers) {
        y.quiet = y.used ? 0 : y.quiet + n; if (y.quiet > 9000) continue;
        const { l, r, eq } = y;
        for (const [a, b] of eq) for (let i = 0; i < n; i++) { l[i] = a.run(l[i]); r[i] = b.run(r[i]); }
        if (y.drive) { const [h, p, a, b, c] = y.amp, d = 2 + y.drive * 9; for (let i = 0; i < n; i++) { let x = h.run((l[i] + r[i]) * 0.5) * d; x = p.run(x); x = x > 0 ? Math.tanh(x) : Math.tanh(x * 0.8) * 1.1; x = b.run(a.run(c.run(x))) * 0.42; l[i] = x; r[i] = x; } }
        const t = s.trim; for (let i = 0; i < n; i++) {
          let e = (from + (g - from) * i / n) * t; if (y.pump) e *= 1 - y.pump * (1 - (q0 + (s.squeeze - q0) * i / n));
          const x = l[i] * y.gl * e, z = r[i] * y.gr * e; ml[i] += x; mr[i] += z; sl[i] += x * y.rev; srr[i] += z * y.rev; dl[i] += x * y.dly; dr[i] += z * y.dly;
        }
      }
      if (over && g <= 0) this.songs.splice(si, 1);
    }
    // ---- echo from side to side, room, desk
    const d = Math.min(131000, this.eTime * sr) | 0, { eL, eR } = this;
    for (let i = 0; i < n; i++) {
      const w = this.ew, a = eL[(w - d) & 131071], b = eR[(w - d) & 131071]; this.elp += (a - this.elp) * 0.3; this.erp += (b - this.erp) * 0.3;
      eL[w] = tiny((dl[i] + dr[i]) * 0.5 + this.erp * this.eBack); eR[w] = tiny(this.elp * this.eBack + dr[i] * 0.2); ml[i] += this.elp * 0.8; mr[i] += this.erp * 0.8; sl[i] += this.elp * 0.2; srr[i] += this.erp * 0.2; this.ew = (w + 1) & 131071;
    }
    this.room.render(sl, srr, ml, mr, n); let top = 0;
    for (let i = 0; i < n; i++) {
      let x = this.highL.run(this.lowL.run(this.cut[0].run(ml[i]))), y = this.highR.run(this.lowR.run(this.cut[1].run(mr[i])));
      const mid = (x + y) * 0.5, side = (x - y) * 0.5 * wide; x = mid + side; y = mid - side;
      // glue: about 2 to 1 above -16 dB, slow; then a limiter that only sees the peaks
      const p = Math.max(Math.abs(x), Math.abs(y)); this.env += (p - this.env) * (p > this.env ? 0.0016 : 0.00009);
      const g = this.env > 0.16 ? (0.16 / this.env) ** 0.42 : 1; x *= g * 1.5; y *= g * 1.5;
      const m = Math.max(Math.abs(x), Math.abs(y)) * this.limit; if (m > 0.82) this.limit *= 0.82 / m; this.limit += (1 - this.limit) * 0.00012;
      L[i] = Math.tanh(x * this.limit); R[i] = Math.tanh(y * this.limit); if (p > top) top = p;
    }
    this.idle = top > 1e-5 || this.songs.length ? 0 : this.idle + n; this.time = end;
  }
}
export { DRUMS, EMPTY, KEYS, PLUCK, VOICE };

if (typeof registerProcessor === 'function') {
  registerProcessor('band', class extends AudioWorkletProcessor {
    constructor() { super(); this.b = new Band(sampleRate); this.port.onmessage = (e) => { if (e.data.do === 'close') this.shut = true; else for (const m of Array.isArray(e.data) ? e.data : [e.data]) this.b.message(m); }; }
    process(_, [[l, r]]) { if (this.shut) return false; this.b.time = currentTime; this.b.render(l, r ?? l, l.length); return true; }
  });
}
