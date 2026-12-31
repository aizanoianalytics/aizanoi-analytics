/**
 * An engine as sound: every cylinder that fires sends a pulse of pressure through its branch of the exhaust,
 * breathes in through the intake and lets the valve gear tick. Runs as an AudioWorklet in the game and as plain
 * code in Node, where the tests measure it. No imports: Safari wants a worklet in one file.
 *
 * Own code. The build-up (pulse train, pipes as delay lines, block resonances) follows what is common to
 * Firing Order (Meenic, MIT) and Ghost Piston; no code or numbers were taken.
 */
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, x) => a + (b - a) * x;

/**
 * idle, red: revs per minute · fire: where in the cycle (0..1) each cylinder fires · rough: how uneven the cylinders are
 * pipe: length of the two branches in milliseconds there and back · echo: how much comes back · tail: body tone in Hz
 * open: how bright the exhaust is at rest, under load and with revs (Hz) · air: gas rushing with each pulse · rasp: bite under load
 * breathe: intake growl · tick: valve gear · knock: diesel combustion · turbo · burble: grumble when the foot comes off
 * boom: what of it fills the cabin (Hz) · gain: evens out the loudness between the kinds
 */
const even = (n) => Array.from({ length: n }, (_, i) => i / n);
export const ENGINES = {
  petrol: { idle: 820, red: 6500, fire: even(4), rough: 0.05, pipe: [4.3, 5.1], echo: 0.42, tail: 118, open: [520, 1500, 1250], air: 0.3, rasp: 0.3, breathe: 0.5, tick: 0.1, knock: 0, turbo: 0, burble: 0.12, boom: 92, gain: 0.95 },
  carb: { idle: 760, red: 5600, fire: [0, 0.245, 0.5, 0.757], rough: 0.13, pipe: [5.2, 6.3], echo: 0.48, tail: 104, open: [560, 1450, 1050], air: 0.4, rasp: 0.32, breathe: 0.85, tick: 0.2, knock: 0, turbo: 0, burble: 0.3, boom: 86, gain: 0.84 },
  tuned: { idle: 860, red: 6100, fire: [0, 0.243, 0.5, 0.76], rough: 0.17, pipe: [6.4, 7.7], echo: 0.6, tail: 82, open: [780, 2300, 1500], air: 0.5, rasp: 0.62, breathe: 0.9, tick: 0.12, knock: 0, turbo: 0, burble: 0.75, boom: 74, gain: 0.83 },
  small: { idle: 860, red: 6300, fire: even(4), rough: 0.08, pipe: [3.4, 4.1], echo: 0.36, tail: 150, open: [600, 1500, 1300], air: 0.3, rasp: 0.24, breathe: 0.55, tick: 0.18, knock: 0, turbo: 0, burble: 0.12, boom: 108, gain: 0.78 },
  rev: { idle: 900, red: 8000, fire: even(4), rough: 0.05, pipe: [3.7, 4.2], echo: 0.52, tail: 132, open: [620, 2300, 2100], air: 0.34, rasp: 0.6, breathe: 1, tick: 0.12, knock: 0, turbo: 0, burble: 0.45, boom: 104, gain: 0.75 },
  six: { idle: 700, red: 6800, fire: even(6), rough: 0.045, pipe: [4.8, 5.4], echo: 0.52, tail: 96, open: [560, 1950, 1700], air: 0.3, rasp: 0.42, breathe: 0.8, tick: 0.06, knock: 0, turbo: 0, burble: 0.4, boom: 80, gain: 0.78 },
  diesel: { idle: 800, red: 4500, fire: even(4), rough: 0.09, pipe: [5.4, 6.2], echo: 0.34, tail: 98, open: [480, 1050, 700], air: 0.34, rasp: 0.18, breathe: 0.35, tick: 0.1, knock: 0.62, turbo: 0.5, burble: 0, boom: 82, gain: 0.97 },
  diesel6: { idle: 660, red: 4400, fire: even(6), rough: 0.05, pipe: [5.6, 6.2], echo: 0.38, tail: 84, open: [470, 1150, 800], air: 0.32, rasp: 0.2, breathe: 0.4, tick: 0.06, knock: 0.4, turbo: 0.6, burble: 0, boom: 72, gain: 1.24 },
  heavy: { idle: 580, red: 2300, fire: even(6), rough: 0.07, pipe: [8.6, 9.9], echo: 0.4, tail: 66, open: [430, 900, 620], air: 0.55, rasp: 0.2, breathe: 0.5, tick: 0.08, knock: 0.6, turbo: 0.85, burble: 0, boom: 60, gain: 1.15 },
  tractor: { idle: 620, red: 2200, fire: even(3), rough: 0.14, pipe: [6.6, 7.4], echo: 0.46, tail: 76, open: [640, 1150, 700], air: 0.5, rasp: 0.34, breathe: 0.3, tick: 0.16, knock: 0.8, turbo: 0, burble: 0, boom: 70, gain: 1.29 },
  scooter4: { idle: 1500, red: 8400, fire: [0], rough: 0.09, pipe: [2.4, 2.4], echo: 0.44, tail: 205, open: [760, 1700, 1400], air: 0.45, rasp: 0.36, breathe: 0.7, tick: 0.2, knock: 0, turbo: 0, burble: 0.2, boom: 150, gain: 0.68 },
  scooter2: { idle: 1500, red: 8200, fire: [0], two: true, rough: 0.16, pipe: [2.9, 2.9], echo: 0.62, tail: 262, open: [900, 1900, 1300], air: 0.45, rasp: 0.5, breathe: 0.6, tick: 0.12, knock: 0, turbo: 0, burble: 0.3, boom: 170, gain: 0.52 },
  motorbike: { idle: 1150, red: 10400, fire: [0, 0.375], rough: 0.08, pipe: [3.1, 3.5], echo: 0.55, tail: 150, open: [760, 2500, 2100], air: 0.42, rasp: 0.62, breathe: 0.9, tick: 0.16, knock: 0, turbo: 0, burble: 0.5, boom: 120, gain: 0.73 },
};

/** Two-pole resonator; `run` gives about unit gain at its own tone. */
class Tone {
  constructor() { this.b = 0; this.a1 = 0; this.a2 = 0; this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0; }
  set(hz, q, sr) {
    const w = TAU * clamp(hz, 20, sr * 0.42) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    this.b = al / a0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - al) / a0;
    return this;
  }
  run(x) {
    const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = Math.abs(y) < 1e-20 ? 0 : y;
    return y;
  }
}

/** A pipe with an open end: what comes back is turned over and has lost its edge. */
class Pipe {
  constructor(ms, sr) { this.buf = new Float32Array(1024); this.d = ms * sr / 1000; this.w = 0; this.lp = 0; }
  run(x, back, speed) {
    const d = this.d * speed, i = d | 0, f = d - i, { buf, w } = this;
    const y = buf[(w - i) & 1023] * (1 - f) + buf[(w - i - 1) & 1023] * f;
    this.lp += (y - this.lp) * 0.42;
    const o = x - this.lp * back;
    buf[w] = Math.abs(o) < 1e-15 ? 0 : o;
    this.w = (w + 1) & 1023;
    return o;
  }
}

export class EngineVoice {
  /** `full`: the player's own car, with everything; the others leave out what cannot be heard across a street. */
  constructor(sr, kind = 'petrol', full = true, seed = 1, start = 0) {
    const e = ENGINES[kind] ?? ENGINES.petrol;
    this.sr = sr; this.e = e; this.full = full;
    this.s = (Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995) | 0 || 7;
    this.n = e.fire.length;
    this.phase = this.rnd(); this.last = this.phase;
    this.own = e.fire.map(() => 1 + e.rough * 1.6 * (this.rnd() * 2 - 1));
    this.fast = [0, 0]; this.slow = [0, 0]; this.puff = 0; this.suck = 0; this.tap = 0; this.bang = 0; this.pop = 0; this.thump = 0; this.haze = 0; this.hit = 0;
    this.s1 = [0, 0]; this.s2 = [0, 0]; this.l1 = 0; this.l2 = 0; this.r1 = 0; this.r2 = 0; this.pink = 0; this.dc = [0, 0]; this.px = [0, 0]; this.edge = 0; this.wallL = 0; this.wallR = 0;
    this.pipes = [new Pipe(e.pipe[0], sr), new Pipe(e.pipe[1], sr)];
    this.tail = new Tone().set(e.tail, 0.9, sr); this.tail2 = new Tone().set(e.tail * 2.7, 1.2, sr);
    this.gas = new Tone(); this.lung = new Tone(); this.throat = new Tone();
    this.block = [new Tone().set(e.red < 3000 ? 860 : 1180, 2.6, sr), new Tone().set(e.red < 3000 ? 1500 : 2050, 2.8, sr), new Tone().set(e.red < 3000 ? 2250 : 3150, 2.6, sr)];
    this.boom = new Tone().set(e.boom, 1.1, sr); this.cogs = new Tone().set(1250, 0.8, sr); this.thud = new Tone().set(92, 1.2, sr);
    this.rpm = e.idle; this.load = 0; this.cab = 0; this.drift = 0; this.boost = 0; this.whinePh = 0; this.turboPh = 0; this.lifted = 9; this.pulled = 0; this.gear = 0; this.clunk = 0; this.crankPh = 0; this.cracks = 0; this.crackIn = 0;
    // Seconds of starter motor still to come, then the revs jump up and settle.
    this.crank = start; this.flare = 0; this.ill = 0;
    this.out = 0;
  }
  rnd() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s; return (s >>> 0) / 4294967296; }
  /** One cylinder fires (or, with the foot off, only pumps). `late`: samples since the exact moment. */
  fire(i, late) {
    const { e, load } = this, revs = clamp((this.rpm - e.idle) / (e.red - e.idle), 0, 1.1), side = this.n > 1 ? i & 1 : 0;
    const wild = e.rough * mix(2.1, 0.55, clamp(revs * 3, 0, 1));
    let a = this.own[i] * (1 + wild * (this.rnd() + this.rnd() - 1) * 1.5);
    if (this.crank > 0) a *= 0.3;
    else {
      // An old engine misses a beat now and then while it idles.
      if (e.rough > 0.1 && revs < 0.06 && this.rnd() < 0.05) a *= 0.35;
      // A beaten one misses them all the time.
      if (this.ill > 0.02 && this.rnd() < this.ill * 0.3) a *= 0.15;
      const off = this.lifted < 9 ? clamp(1 - load * 9, 0, 1) * clamp(revs * 4, 0, 1) : 0;
      a *= mix(0.46 + 0.54 * load, 0.24, off) * mix(0.82, 1.12, revs);
      if (off > 0.5 && e.burble && revs > 0.22) {
        a *= 1 + e.burble * (this.rnd() * 2 - 0.6);
        if (this.lifted < 1.6 && this.rnd() < e.burble * 0.055) this.pop += 0.75 + 0.6 * this.rnd();
      }
    }
    this.fast[side] += a * (1 + this.kick * late); this.slow[side] += a;
    this.puff += a * mix(0.5, 1, load); this.suck += (0.12 + 0.88 * load * load) * (0.85 + 0.3 * this.rnd());
    if (this.full || e.knock) {
      this.tap += (0.4 + 0.6 * this.rnd()) * mix(0.5, 1, revs);
      this.bang += (0.65 + 0.7 * this.rnd()) * mix(1, 0.62, revs) * mix(0.72, 1, load);
    }
  }
  /** `revs` in rpm, `load`, `cab` (0 outside, 1 in the cabin), `cut` (0..1 while the gear changes), `whine` in Hz (gearbox), into l and r. */
  render(l, r, n, revs, load, cab = 0, cut = 0, whine = 0, whineAmt = 0) {
    const { e, sr, full } = this, dt = 1 / sr, block = n * dt;
    // ---- once a block: everything that moves slowly
    this.drift += (this.rnd() * 2 - 1 - this.drift) * 0.03;
    let want = revs;
    if (this.crank > 0) { this.crank -= block; want = 210 + 30 * Math.sin(this.crankPh); if (this.crank <= 0) this.flare = 1; }
    else { this.flare *= Math.exp(-block * 3.4); want = Math.max(want, e.idle) + this.flare * e.red * 0.2; }
    const crisp = this.crank > 0 ? 30 : 24;
    this.rpm += (want * (1 + this.drift * 0.05 * e.rough * 4) - this.rpm) * (1 - Math.exp(-block * crisp));
    load *= 1 - 0.9 * cut;
    this.load += (load - this.load) * (1 - Math.exp(-block * 26));
    this.cab += (cab - this.cab) * (1 - Math.exp(-block * 8));
    if (load > 0.35) { this.pulled = Math.min(1, this.pulled + block * 2); this.lifted = 9; }
    else if (load < 0.1 && this.pulled > 0.3 && cut < 0.3) {
      this.lifted = 0; this.pulled = 0;
      // The sporty ones crack once or twice as the throttle shuts at high revs.
      if (this.full && this.e.burble > 0.35 && this.rpm > this.e.idle + (this.e.red - this.e.idle) * 0.55) { this.cracks = this.rnd() < 0.5 ? 1 : 2; this.crackIn = 0.05 + 0.04 * this.rnd(); }
    }
    if (this.cracks > 0 && (this.crackIn -= block) <= 0) { this.cracks--; this.crackIn = 0.07 + 0.09 * this.rnd(); this.pop += 1.5 + 0.7 * this.rnd(); }
    if (this.lifted < 9) this.lifted = Math.min(8.9, this.lifted + block);
    if (cut > 0.75 && this.gear < 0.4) this.clunk += 0.9;
    this.gear = cut;
    const rev = clamp((this.rpm - e.idle) / (e.red - e.idle), 0, 1.1), L = this.load, inside = this.cab;
    this.boost += (L * clamp(rev * 2.2, 0, 1) - this.boost) * (1 - Math.exp(-block * (L * rev * 2 > this.boost ? 1.9 : 4)));
    const perSample = this.rpm / (e.two ? 60 : 120) * dt, gap = 1 / Math.max(6, perSample * sr * this.n);
    // A pulse is short against the gap to the next one, but never shorter than a real blow-down.
    const td = clamp(gap * 0.3, 0.0011, 0.0085), kD = Math.exp(-dt / td), kU = Math.exp(-dt / (td * 2.1)); this.kick = dt / td;
    const kP = Math.exp(-dt / clamp(gap * 0.42, 0.0016, 0.012)), kI = Math.exp(-dt / clamp(gap * 0.36, 0.0016, 0.009));
    const kT = Math.exp(-dt / 0.0011), kB = Math.exp(-dt / 0.0022), kPop = Math.exp(-dt / 0.0065), kC = Math.exp(-dt / 0.012);
    const open = 1 - Math.exp(-TAU * (e.open[0] + e.open[1] * L + e.open[2] * rev) * dt), sharp = 1 - Math.exp(-TAU * mix(1100, 3600, L * 0.6 + rev * 0.4) * dt);
    const speed = 1 / (1 + 0.16 * L * rev), wall = 1 - Math.exp(-TAU * 430 * dt), bite = e.rasp * (0.18 + 0.82 * L) * mix(0.35, 1, rev);
    this.gas.set(mix(330, 980, rev) * mix(0.9, 1.25, L), 0.7, sr);
    this.lung.set(mix(e.tail * 2, e.tail * 5.2, rev), 1.5, sr); this.throat.set(mix(520, 1150, rev), 1.1, sr);
    const airy = e.air * mix(0.35, 1, L) * mix(0.7, 1.15, rev), growl = e.breathe * mix(0.15, 1, L) * mix(0.45, 1.1, rev);
    const ticks = e.tick * mix(1, 0.55, L), knock = e.knock * mix(1, 0.8, rev);
    const fTurbo = mix(1700, 5200, clamp(this.boost * 0.75 + rev * 0.3, 0, 1)), aTurbo = full ? e.turbo * this.boost ** 1.5 * 0.016 : 0;
    const starter = this.crank > 0 ? 1 : 0, level = e.gain * (this.crank > 0 ? 0.75 : 1) * (1 - 0.4 * cut);
    const { fast, slow, s1, s2, dc, px } = this, one = this.n < 2;
    let peak = 0;
    for (let k = 0; k < n; k++) {
      // ---- the crank turns; whoever's moment lies in this step, fires
      let p = this.phase + perSample;
      if (p >= 1) p -= 1;
      for (let i = 0; i < this.n; i++) {
        let d = p - e.fire[i]; if (d < 0) d += 1;
        if (d < perSample) this.fire(i, d / perSample);
      }
      this.phase = p;
      const w = this.rnd() * 2 - 1;
      this.haze += (w - this.haze) * 0.2; this.pink += (this.haze - this.pink) * 0.2;
      // ---- exhaust: pulse, its pipe, the silencer
      fast[0] *= kD; fast[1] *= kD; slow[0] *= kU; slow[1] *= kU; this.puff *= kP;
      const rush = this.gas.run(this.pink * 4.6 * (0.03 + this.puff)) * airy;
      let a = fast[0] * 1.62 - slow[0] * 0.62, b = one ? 0 : fast[1] * 1.62 - slow[1] * 0.62;
      s1[0] += (a - s1[0]) * sharp; s1[1] += (b - s1[1]) * sharp;
      a = this.pipes[0].run(s1[0] + rush * 0.6, e.echo, speed); b = one ? a : this.pipes[1].run(s1[1] + rush * 0.6, e.echo, speed);
      if (this.pop > 0.001 || this.thump > 0.001) { this.pop *= kPop; this.thump += (this.pop - this.thump) * 0.045; const q = this.thump * (0.8 + this.pink * 0.9); a += q; b += q * 0.8; }
      // the mean of an even row of pulses is silence, not pressure
      const ha = a - px[0] + 0.9965 * dc[0], hb = b - px[1] + 0.9965 * dc[1]; px[0] = a; px[1] = b; dc[0] = ha; dc[1] = hb;
      const both = (ha + hb) * 0.5, body = this.tail.run(both) * 1.5 + this.tail2.run(both) * 0.8;
      this.l1 += (ha * 0.72 + hb * 0.28 - this.l1) * open; this.r1 += (hb * 0.72 + ha * 0.28 - this.r1) * open;
      this.l2 += (this.l1 - this.l2) * open; this.r2 += (this.r1 - this.r2) * open;
      let x = this.l2 + body, y = this.r2 + body;
      // Driven hard, the pressure folds over: that is the bite, and what a small speaker can still play.
      const h = Math.tanh(both * 2.3) - both * 0.6; this.edge += (h - this.edge) * 0.38; s2[0] += (this.edge - s2[0]) * 0.055;
      const rasp = (this.edge - s2[0]) * bite; x += rasp; y += rasp * 0.92;
      // ---- intake
      this.suck *= kI;
      const draw = this.suck - 0.18; const lung = (this.lung.run(draw * 1.3 + this.pink * this.suck * 1.6) * 1.5 + this.throat.run(draw + this.pink * 2.6 * this.suck) * 0.7) * growl;
      // ---- metal: valve gear, diesel knock, starter
      let metal = 0;
      if (full || e.knock) {
        this.tap *= kT; this.bang *= kB;
        const hitS = this.tap * w * ticks * 0.8 + this.bang * (0.5 + 0.8 * w) * knock;
        this.hit += (hitS - this.hit) * 0.45;
        metal = this.block[0].run(this.hit) * 1.3 + this.block[1].run(this.hit) + this.block[2].run(this.hit) * 0.62;
      }
      if (this.clunk > 0.002) { this.clunk *= kC; metal += this.thud.run(this.clunk * w) * 0.8; }
      if (starter) {
        this.crankPh += TAU * 5.2 * dt; this.whinePh += (330 + 46 * Math.sin(this.crankPh)) * dt; if (this.whinePh > 1) this.whinePh -= 1;
        const ph = TAU * this.whinePh; metal += (Math.sin(ph) + 0.5 * Math.sin(2 * ph + 0.4) + 0.3 * Math.sin(5 * ph)) * 0.075 + this.cogs.run(w) * 0.12 * (1 + 0.6 * Math.sin(this.crankPh));
      } else if (whineAmt > 0.001) {
        this.whinePh += whine * dt; if (this.whinePh > 1) this.whinePh -= 1;
        const ph = TAU * this.whinePh; metal += (Math.sin(ph) + 0.35 * Math.sin(2 * ph)) * whineAmt;
      }
      if (aTurbo > 1e-4) { this.turboPh += fTurbo * (1 + 0.004 * this.drift) * dt; if (this.turboPh > 1) this.turboPh -= 1; metal += Math.sin(TAU * this.turboPh) * aTurbo; }
      // ---- where one listens from
      this.wallL += (x - this.wallL) * wall; this.wallR += (y - this.wallR) * wall;
      const hum = this.boom.run(both) * 1.5;
      const outL = x + lung * 0.75 + metal * 0.85, outR = y + lung * 0.75 + metal * 0.85;
      const inL = this.wallL * 0.72 + hum + lung * 0.62 + metal * 0.5, inR = this.wallR * 0.72 + hum + lung * 0.62 + metal * 0.5;
      const vl = (outL + (inL - outL) * inside) * level, vr = (outR + (inR - outR) * inside) * level;
      l[k] = Math.tanh(vl * 0.3); r[k] = Math.tanh(vr * 0.3);
      const m = Math.abs(l[k]); if (m > peak) peak = m;
    }
    this.out = peak;
  }
}

if (typeof registerProcessor === 'function') {
  const knob = (name, defaultValue, maxValue) => ({ name, defaultValue, minValue: 0, maxValue, automationRate: 'k-rate' });
  registerProcessor('engine', class extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [knob('rpm', 800, 14000), knob('load', 0, 1), knob('cab', 0, 1), knob('cut', 0, 1), knob('whine', 0, 4000), knob('cogs', 0, 1), knob('ill', 0, 1)];
    }
    constructor(o) {
      super();
      const { kind, full, seed, start } = o.processorOptions ?? {};
      this.v = new EngineVoice(sampleRate, kind, full, seed, start);
      this.spare = new Float32Array(128);
    }
    // Lives as long as the silent source that feeds it.
    process(inputs, [out], p) {
      const on = inputs[0].length > 0;
      if (!on && this.was) return false;
      this.was ||= on;
      const [l, r = this.spare] = out;
      this.v.ill = p.ill[0];
      this.v.render(l, r, l.length, p.rpm[0], p.load[0], p.cab[0], p.cut[0], p.whine[0], p.cogs[0]);
      return true;
    }
  });
}
