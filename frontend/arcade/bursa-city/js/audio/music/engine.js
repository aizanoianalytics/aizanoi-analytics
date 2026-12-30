// WebAudio voices for the game's radio stations, menu and mission themes.
// Everything is synthesised: warm Karplus-Strong plucks, bowed string ensemble,
// brass section, vintage Rhodes, ney flute, natural drums, and stereo convolution reverb.

const MAX_UNITS = 150;

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Warmer damping & steeper harmonic rolloff so acoustic plucks sound woody, not harpsichord-bright.
const KS_SPECS = {
  baglama: { t60: 1.55, lp: 0.28, len: 2.0, level: 0.92, expo: 1.04, pick: 0.24 },
  saz:     { t60: 1.95, lp: 0.30, len: 2.5, level: 0.92, expo: 1.08, pick: 0.23 },
  pluck:   { t60: 1.25, lp: 0.35, len: 1.7, level: 0.72, expo: 1.24, pick: 0.26 },
  oud:     { t60: 1.45, lp: 0.34, len: 1.9, level: 0.90, expo: 1.22, pick: 0.28 },
  guitar:  { t60: 2.15, lp: 0.30, len: 2.8, level: 0.80, expo: 1.12, pick: 0.25 },
  strings: { t60: 6.50, lp: 0.32, len: 4.0, level: 0.60, expo: 1.25 },
  upright: { t60: 2.10, lp: 0.34, len: 2.6, level: 0.92, expo: 1.38 },
};

function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 2147483648) - 1;
  };
}

function holdEnv(p, t, peak, atk, dur, rel, sus = 0.72, dec = 0.32) {
  const tOn = t + atk;
  const tRel = Math.max(tOn + 0.02, t + dur);
  const hold = Math.max(0.0001, peak * sus);
  const decEnd = Math.min(tOn + dec, tRel - 0.004);
  p.setValueAtTime(0.00001, t);
  p.linearRampToValueAtTime(peak, tOn);
  if (decEnd > tOn + 0.012) p.linearRampToValueAtTime(hold, decEnd);
  const holdFrom = decEnd > tOn + 0.012 ? decEnd : tOn;
  if (tRel > holdFrom + 0.002) p.setValueAtTime(hold, tRel);
  p.linearRampToValueAtTime(0.00001, tRel + rel);
  return tRel + rel;
}

function limiterCurve() {
  const n = 4096;
  const c = new Float32Array(n);
  const th = 0.72;
  const k = 1.05;
  const tk = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= th ? a : th + (1 - th) * Math.tanh(((a - th) / (1 - th)) * k) / tk;
    c[i] = Math.sign(x) * y;
  }
  return c;
}

function driveCurve(amount) {
  const n = 1024;
  const c = new Float32Array(n);
  const amt = Math.min(amount, 2.2);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    // Asymmetric warm tube-like soft saturation.
    c[i] = Math.tanh((x + 0.08 * x * x) * amt) * 0.88;
  }
  return c;
}

export class Synth {
  constructor(ctx, destination, opts = {}) {
    this.ctx = ctx;
    this.dest = destination || ctx.destination;
    this.baseOut = opts.out ?? 0.84;
    this.duckLevel = 0.25;
    this.maxUnits = opts.maxUnits ?? MAX_UNITS;
    this._units = [];

    // Master: bus -> warm radio mastering EQ -> gentle glue compression -> output trim -> destination.
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;
    // Warm analog-radio mastering tilt: clean tight low end, smooth non-harsh top end.
    this.eqLow = ctx.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 120;
    this.eqLow.gain.value = -1.8;
    this.eqHigh = ctx.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 3800;
    this.eqHigh.gain.value = -2.2;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 16;
    this.comp.ratio.value = 2.2;
    this.comp.attack.value = 0.016;
    this.comp.release.value = 0.26;
    this.limiter = ctx.createWaveShaper();
    this.limiter.curve = limiterCurve();
    this.limiter.oversample = '4x';
    this.out = ctx.createGain();
    this.out.gain.value = this.baseOut;
    this.bus.connect(this.eqLow);
    this.eqLow.connect(this.eqHigh);
    this.eqHigh.connect(this.comp);
    this.comp.connect(this.limiter);
    this.limiter.connect(this.out);
    this.out.connect(this.dest);

    // Stereo decorrelated warm convolution reverb.
    this.conv = ctx.createConvolver();
    this.conv.normalize = true;
    this.conv.buffer = this._impulse(1.35);
    this.revIn = ctx.createGain();
    this.revIn.gain.value = 1;
    this.revLevel = ctx.createGain();
    this.revLevel.gain.value = 0.72;
    this.revIn.connect(this.conv);
    this.conv.connect(this.revLevel);
    this.revLevel.connect(this.bus);

    // Tempo-synced warm feedback delay.
    this.dlyIn = ctx.createGain();
    this.dlyIn.gain.value = 1;
    this.delay = ctx.createDelay(1.5);
    this.delay.delayTime.value = 0.33;
    this.dlyFb = ctx.createGain();
    this.dlyFb.gain.value = 0.28;
    this.fbLp = ctx.createBiquadFilter();
    this.fbLp.type = 'lowpass';
    this.fbLp.frequency.value = 1850;
    this.dlyWet = ctx.createGain();
    this.dlyWet.gain.value = 0.32;
    this.dlyIn.connect(this.delay);
    this.delay.connect(this.fbLp);
    this.fbLp.connect(this.dlyFb);
    this.dlyFb.connect(this.delay);
    this.delay.connect(this.dlyWet);
    this.dlyWet.connect(this.bus);

    this._noise = this._noiseBuffer(2.4, 0.5, false);
    this._pink = this._noiseBuffer(2.4, 0.5, true);
    this._ksCache = new Map();
    this._voiced = [];
    // Warmer harmonic profiles: lush organ, mellow rounded brass, woody ney flute, bowed strings.
    this._organWave = this._periodic([0, 1, 0.65, 0.42, 0.26, 0.16, 0.12, 0.06, 0.05, 0.02]);
    this._brassWave = this._periodic([0, 1, 0.86, 0.64, 0.42, 0.24, 0.12, 0.05, 0.02]);
    this._fluteWave = this._periodic([0, 1, 0.30, 0.15, 0.07, 0.032, 0.014, 0.006]);
    this._stringWave = this._periodic([0, 1, 0.56, 0.38, 0.26, 0.19, 0.13, 0.09, 0.06, 0.04, 0.025, 0.015]);
    this._driveCurves = new Map();
  }

  _to(node, bus, end) {
    node.connect(bus);
    this._voiced.push({ node, end: end + 0.04 });
  }

  cleanup(now) {
    const v = this._voiced;
    if (!v.length) return;
    let w = 0;
    for (let i = 0; i < v.length; i++) {
      const it = v[i];
      if (it.end <= now) {
        try { it.node.disconnect(); } catch (e) { /* already gone */ }
      } else {
        v[w++] = it;
      }
    }
    v.length = w;
  }

  setOut(v, t = this.ctx.currentTime, ramp = 0.15) {
    const g = this.out.gain;
    if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(t);
    else g.cancelScheduledValues(t);
    g.linearRampToValueAtTime(v, t + ramp);
  }

  setDelayTime(sec, t = this.ctx.currentTime) {
    const d = Math.max(0.05, Math.min(1.4, sec));
    const p = this.delay.delayTime;
    if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(t);
    else p.cancelScheduledValues(t);
    p.linearRampToValueAtTime(d, t + 0.08);
  }

  setDelayMix(level, fb, wet) {
    this.dlyFb.gain.value = fb;
    this.dlyWet.gain.value = wet;
    this.dlyIn.gain.value = level;
  }

  driveCurve(amount) {
    const key = amount.toFixed(2);
    let c = this._driveCurves.get(key);
    if (!c) {
      c = driveCurve(amount);
      this._driveCurves.set(key, c);
    }
    return c;
  }

  _periodic(amps) {
    const real = new Float32Array(amps.length);
    const imag = new Float32Array(amps.length);
    for (let i = 0; i < amps.length; i++) imag[i] = amps[i];
    return this.ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  _noiseBuffer(sec, gain, pink) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * sec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const rng = makeRng(pink ? 7717 : 3313);
    let lp = 0;
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const w = rng();
      if (!pink) {
        d[i] = w * gain;
      } else {
        lp += (w - lp) * 0.32;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.296516;
        d[i] = (lp * 1.1 + b0 * 0.25 + b1 * 0.1) * gain;
      }
    }
    return buf;
  }

  // Stereo decorrelated warm room impulse response.
  _impulse(sec) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * sec);
    const buf = this.ctx.createBuffer(2, len, sr);
    const pre = Math.floor(sr * 0.014);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      const rng = makeRng(ch === 0 ? 9101 : 4729);
      let lp = 0;
      let lp2 = 0;
      for (let i = 0; i < len; i++) {
        const w = rng();
        const x = i / len;
        const damp = 0.38 - 0.26 * x;
        lp += (w - lp) * damp;
        lp2 += (lp - lp2) * (0.26 - 0.18 * x);
        let v = lp2 * Math.pow(1 - x, 2.5) * 1.1;
        if (i < pre) v *= i / pre;
        d[i] = v;
      }
      const taps = ch === 0 ? [0.017, 0.031, 0.049, 0.073] : [0.021, 0.037, 0.056, 0.081];
      for (const tap of taps) {
        const j = Math.floor(tap * sr);
        if (j < len) d[j] += 0.12;
      }
    }
    return buf;
  }

  // ---- voice budget ------------------------------------------------------
  _ok(t, end, units = 1) {
    const ends = this._units;
    let w = 0;
    for (let i = 0; i < ends.length; i++) {
      if (ends[i] > t) ends[w++] = ends[i];
    }
    ends.length = w;
    if (w + units > this.maxUnits) return false;
    const hold = Math.max(end, t + 0.02);
    for (let i = 0; i < units; i++) ends.push(hold);
    return true;
  }

  _osc(type, freq, t, end, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    if (detune) o.detune.value = detune;
    o.start(t);
    o.stop(end + 0.03);
    return o;
  }

  _noiseSrc(t, dur, pink) {
    const s = this.ctx.createBufferSource();
    s.buffer = pink ? this._pink : this._noise;
    s.loop = true;
    s.start(t);
    s.stop(t + dur + 0.03);
    return s;
  }

  _gain(v = 0) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }

  _filter(type, freq, q = 0.8) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  _pan(node, pan) {
    if (!pan) return node;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(p);
    return p;
  }

  // ---- Karplus-Strong plucked acoustic strings ----------------------------
  _ksEntry(inst, freq) {
    const key = inst + ':' + freq.toFixed(3);
    const hit = this._ksCache.get(key);
    if (hit) return hit;
    if (this._ksCache.size > 320) this._ksCache.clear();
    const spec = KS_SPECS[inst] || KS_SPECS.pluck;
    const sr = this.ctx.sampleRate;
    const N = Math.max(4, Math.round(sr / freq));
    const fInt = sr / N;
    const total = Math.floor(spec.len * sr);
    const ring = new Float32Array(N);
    const rng = makeRng(Math.round(freq * 97) + inst.length * 131 + inst.charCodeAt(0) * 17);
    const maxK = Math.max(1, Math.min(24, Math.floor(N * 0.42)));
    const expo = spec.expo ?? 1.1;
    const amp = new Float32Array(maxK + 1);
    const ph = new Float32Array(maxK + 1);
    for (let k = 1; k <= maxK; k++) {
      let a = 1 / Math.pow(k, expo);
      if (spec.pick) a *= 0.35 + 0.65 * Math.abs(Math.sin(Math.PI * k * spec.pick));
      amp[k] = a;
      ph[k] = rng() * Math.PI;
    }
    for (let i = 0; i < N; i++) {
      let v = 0;
      for (let k = 1; k <= maxK; k++) v += amp[k] * Math.sin((2 * Math.PI * k * i) / N + ph[k]);
      ring[i] = v + rng() * 0.03;
    }
    let mean = 0;
    for (let i = 0; i < N; i++) mean += ring[i];
    mean /= N;
    for (let i = 0; i < N; i++) ring[i] -= mean;
    const out = new Float32Array(total);
    const decay = Math.pow(10, -3 / (spec.t60 * fInt));
    // Pitch-dependent string damping keeps high-register plucks warm and woody instead of tinny.
    const hiFactor = Math.max(0, Math.min(1, (freq - 380) / 900));
    const a = Math.min(0.48, spec.lp + hiFactor * 0.14);
    const b = 1 - a;
    let idx = 0;
    let bodyLp = 0;
    const baseCut = inst === 'upright' ? 920 : inst === 'oud' ? 2250 : inst === 'guitar' ? 2650 : inst === 'pluck' ? 2300 : 2850;
    const bodyCut = Math.max(1200, baseCut * (1 - hiFactor * 0.28));
    const bodyA = 1 - Math.exp(-2 * Math.PI * bodyCut / sr);
    const pickLen = (inst === 'guitar' || inst === 'baglama' || inst === 'saz') ? Math.floor(sr * 0.0035) : 0;
    for (let n = 0; n < total; n++) {
      const cur = ring[idx];
      const nxt = ring[(idx + 1) % N];
      bodyLp += (cur - bodyLp) * bodyA;
      const pick = n < pickLen ? (1 - n / pickLen) * rng() * 0.18 : 0;
      out[n] = bodyLp + pick;
      ring[idx] = decay * (a * cur + b * nxt);
      idx = (idx + 1) % N;
    }
    let peak = 0;
    for (let n = 0; n < total; n++) {
      const v = Math.abs(out[n]);
      if (v > peak) peak = v;
    }
    const norm = peak > 0 ? 0.85 / peak : 1;
    for (let n = 0; n < total; n++) out[n] *= norm;
    const buf = this.ctx.createBuffer(1, total, sr);
    buf.copyToChannel(out, 0);
    const entry = { buf, fInt };
    this._ksCache.set(key, entry);
    return entry;
  }

  ks(bus, inst, midi, t, dur, vel, o = {}) {
    if (!bus || vel <= 0) return;
    const freq = mtof(midi);
    const stringy = inst === 'strings';
    const ens = o.ensemble ?? (stringy ? 6 : 0);
    const voices = ens ? [-ens, ens] : [0];
    const hard = stringy ? 0.004 : 0.004;
    const atk = Math.max(hard, o.atk ?? (stringy ? 0.22 : 0.0075));
    const rel = o.rel ?? (stringy ? 0.5 : Math.min(0.22, Math.max(0.05, dur * 0.32)));
    const ring = o.ring ?? (stringy ? 0 : 0.26);
    const len = Math.max(dur, ring, atk + rel + 0.03);
    const end = t + len + rel;
    if (!this._ok(t, end, voices.length)) return;
    const entry = this._ksEntry(inst, freq);
    // Gentle high-register trim so very high plucks stay sweet and never pierce.
    const hiTrim = freq > 900 ? Math.max(0.55, 900 / freq) : 1;
    const peak = (vel / Math.sqrt(voices.length)) * hiTrim * (o.level ?? 1) * (KS_SPECS[inst] ? KS_SPECS[inst].level : 0.85);
    for (const cents of voices) {
      const src = this.ctx.createBufferSource();
      src.buffer = entry.buf;
      src.playbackRate.value = (freq / entry.fInt) * Math.pow(2, cents / 1200);
      const g = this._gain(0);
      const p = g.gain;
      p.setValueAtTime(0.00001, t);
      p.linearRampToValueAtTime(peak, t + atk);
      const sus = o.sus ?? 1;
      const tRel = Math.max(t + atk + 0.01, t + len);
      p.setValueAtTime(peak * sus, tRel);
      p.linearRampToValueAtTime(0.00001, tRel + rel);
      src.connect(g);
      this._to(g, bus, end);
      src.start(t);
      src.stop(end + 0.03);
    }
  }

  // ---- Lush bowed string ensemble (warm arabesk / cinematic strings) ------
  strings(bus, midi, t, dur, vel, o = {}) {
    if (!bus || vel <= 0) return;
    const f = mtof(midi);
    const atk = Math.max(0.03, o.atk ?? 0.22);
    const rel = o.rel ?? 0.48;
    const end = t + Math.max(dur, atk + 0.05) + rel + 0.04;
    if (!this._ok(t, end, 2)) return;
    const det = o.ensemble ?? 7;
    const filt = this._filter('lowpass', Math.min(2400, Math.max(950, f * 3.4)), 0.65);
    const g = this._gain(0);
    const hiTrim = f > 800 ? Math.max(0.58, 800 / f) : 1;
    const amp = 0.42 * hiTrim;
    for (const c of [-det, det]) {
      const osc = this._osc('sawtooth', f, t, end, c);
      osc.setPeriodicWave(this._stringWave);
      const og = this._gain(amp);
      osc.connect(og);
      og.connect(filt);
    }
    // Gentle delayed expressive vibrato on sustained string notes.
    if (dur > 0.35) {
      const lfo = this._osc('sine', 5.1, t, end);
      const lg = this._gain(0);
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(f * 0.0045, t + Math.min(0.4, atk + 0.22));
      lfo.connect(lg);
      lg.connect(filt.frequency);
    }
    filt.connect(g);
    this._to(g, bus, end);
    holdEnv(g.gain, t, vel * 0.72, atk, dur, rel, 0.85, 0.35);
  }

  // ---- Warm Vintage FM Rhodes ---------------------------------------------
  rhodes(bus, midi, t, dur, vel, o = {}) {
    const f = mtof(midi);
    const atk = o.atk ?? 0.006;
    const rel = o.rel ?? 0.16;
    const end = t + Math.max(dur, atk + 0.05) + rel;
    if (!this._ok(t, end, 3)) return;
    const car = this._osc('sine', f, t, end);
    const mod = this._osc('sine', f * (o.ratio ?? 2), t, end);
    const idx = this._gain(0);
    // Warm tine bark on attack that quickly settles into a smooth electric-piano tone.
    const f0 = f * ((o.index ?? 1.2) * 1.65) * (0.45 + vel * 0.65);
    idx.gain.setValueAtTime(f0, t);
    idx.gain.exponentialRampToValueAtTime(Math.max(1, f0 * 0.18), t + 0.32);
    mod.connect(idx);
    idx.connect(car.frequency);
    const filt = this._filter('lowpass', 2700, 0.55);
    const g = this._gain(0);
    const p = g.gain;
    const tOn = t + atk;
    const tRel = Math.max(tOn + 0.02, t + dur);
    const hold = Math.max(0.0001, vel * 0.62 * (o.sus ?? 0.52));
    p.setValueAtTime(0.00001, t);
    p.linearRampToValueAtTime(vel * 0.62, tOn);
    const decEnd = Math.min(tOn + 0.5, tRel - 0.005);
    if (decEnd > tOn + 0.015) p.linearRampToValueAtTime(hold, decEnd);
    if (tRel > (decEnd > tOn + 0.015 ? decEnd : tOn) + 0.002) p.setValueAtTime(hold, tRel);
    p.linearRampToValueAtTime(0.00001, tRel + rel);
    car.connect(filt);
    filt.connect(g);
    this._to(g, bus, end);
  }

  // ---- Warm Sub / Electric Bass -------------------------------------------
  bass(bus, midi, t, dur, vel, o = {}) {
    const f = mtof(midi);
    const atk = o.atk ?? 0.008;
    const rel = o.rel ?? 0.08;
    const end = t + Math.max(dur, atk + 0.04) + rel + 0.02;
    if (!this._ok(t, end, 2)) return;
    const saw = this._osc(o.wave ?? 'sawtooth', f, t, end);
    const sub = this._osc('sine', f, t, end);
    const filt = this._filter('lowpass', 220, 1.0);
    const cut = o.cut ?? 260;
    const env = o.env ?? 1.45;
    filt.frequency.setValueAtTime(cut * env, t);
    filt.frequency.exponentialRampToValueAtTime(cut, t + Math.min(0.16, Math.max(0.05, dur * 0.6)));
    const g = this._gain(0);
    const sg = this._gain(0.75);
    sub.connect(sg);
    saw.connect(filt);
    sg.connect(filt);
    filt.connect(g);
    this._to(g, bus, end);
    holdEnv(g.gain, t, vel * 0.34, atk, dur, rel, 0.8, 0.24);
  }

  // ---- Warm Analog Pad ----------------------------------------------------
  pad(bus, notes, t, dur, vel, o = {}) {
    if (!notes.length) return;
    const units = Math.min(8, notes.length * 2);
    const atk = o.atk ?? 0.34;
    const rel = o.rel ?? 0.58;
    const end = t + dur + rel + 0.04;
    if (!this._ok(t, end, units)) return;
    const cut = Math.min(o.cut ?? 640, 720);
    const open = Math.min(o.open ?? 1850, 2100);
    const filt = this._filter('lowpass', cut, o.q ?? 0.6);
    filt.frequency.setValueAtTime(cut, t);
    filt.frequency.linearRampToValueAtTime(open, t + dur * 0.42 + atk);
    filt.frequency.linearRampToValueAtTime(cut * 1.1, t + dur + rel);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.00001, t);
    g.gain.linearRampToValueAtTime(vel * 0.88, t + atk);
    g.gain.setValueAtTime(vel * 0.88, t + dur);
    g.gain.linearRampToValueAtTime(0.00001, end + 0.04);
    filt.connect(g);
    this._to(g, bus, end);
    const wave = o.wave ?? 'sawtooth';
    const det = o.detune ?? 5;
    const amp = 0.48 / Math.sqrt(notes.length);
    for (let i = 0; i < notes.length; i++) {
      const f = mtof(notes[i]);
      const osc = this._osc(wave, f, t, end, i % 2 ? det : -det);
      const og = this._gain(amp);
      osc.connect(og);
      og.connect(filt);
    }
  }

  // ---- Warm Drawbar Organ -------------------------------------------------
  organ(bus, midi, t, dur, vel, o = {}) {
    const f = mtof(midi);
    const atk = o.atk ?? 0.012;
    const rel = o.rel ?? 0.08;
    const end = t + Math.max(dur, atk + 0.03) + rel + 0.03;
    if (!this._ok(t, end, 2)) return;
    const filt = this._filter('lowpass', Math.min(o.cut ?? 2400, 2600), 0.55);
    const g = this._gain(0);
    const a = this._osc('sawtooth', f, t, end, -3);
    a.setPeriodicWave(this._organWave);
    const b = this._osc('sawtooth', f, t, end, 3);
    b.setPeriodicWave(this._organWave);
    const ag = this._gain(0.45);
    a.connect(ag);
    b.connect(ag);
    ag.connect(filt);
    filt.connect(g);
    this._to(g, bus, end);
    holdEnv(g.gain, t, vel * 0.85, atk, dur, rel, o.sus ?? 0.85, 0.2);
  }

  // ---- Warm Ensemble Brass Band Voice (bell formant + lip scoop + breath puff) ---
  brass(bus, midi, t, dur, vel, o = {}) {
    const f = mtof(midi);
    const atk = o.atk ?? 0.052;
    const rel = o.rel ?? 0.12;
    const end = t + Math.max(dur, atk + 0.05) + rel + 0.04;
    if (!this._ok(t, end, 3)) return;
    const a = this._osc('sawtooth', f, t, end, -8);
    a.setPeriodicWave(this._brassWave);
    const b = this._osc('sawtooth', f, t, end, 8);
    b.setPeriodicWave(this._brassWave);
    // Natural horn lip-buzz pitch scoop into note onset.
    for (const osc of [a, b]) {
      const baseDet = osc === a ? -8 : 8;
      osc.detune.setValueAtTime(baseDet - 22, t);
      osc.detune.linearRampToValueAtTime(baseDet, t + Math.min(0.036, atk));
    }
    if (dur > 0.28) {
      const lfo = this._osc('sine', 5.0, t, end);
      const lg = this._gain(0);
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(f * 0.0042, t + Math.min(0.28, atk + 0.18));
      lfo.connect(lg);
      lg.connect(a.frequency);
      lg.connect(b.frequency);
    }
    // Warm brass-bell resonance around 860 Hz + smooth lowpass ceiling (eliminates boxy GM buzz).
    const bell = this._filter('peaking', 860, 1.0);
    bell.gain.value = 2.6;
    const filt = this._filter('lowpass', 360, 0.62);
    const hi = Math.min(o.open ?? 1380, 1480);
    filt.frequency.setValueAtTime(Math.min(o.cut ?? 380, 420), t);
    filt.frequency.linearRampToValueAtTime(hi, t + Math.min(0.09, Math.max(0.035, dur * 0.35)));
    filt.frequency.linearRampToValueAtTime(Math.max(760, hi * 0.66), t + Math.max(0.16, dur));
    const g = this._gain(0);
    const ag = this._gain(0.46);
    a.connect(ag);
    b.connect(ag);
    ag.connect(bell);
    bell.connect(filt);
    filt.connect(g);
    this._to(g, bus, end);
    const hiTrim = f > 680 ? Math.max(0.65, 680 / f) : 1;
    holdEnv(g.gain, t, vel * 0.78 * hiTrim, atk, dur, rel, o.sus ?? 0.80, 0.26);
    // Soft lip/air onset puff for realistic horn articulation.
    const puff = this._noiseSrc(t, 0.06, true);
    const pbp = this._filter('bandpass', 1100, 1.4);
    const pg = this._gain(0);
    pg.gain.setValueAtTime(0.00001, t);
    pg.gain.linearRampToValueAtTime(vel * 0.06, t + 0.012);
    pg.gain.exponentialRampToValueAtTime(0.00001, t + 0.055);
    puff.connect(pbp);
    pbp.connect(pg);
    this._to(pg, bus, t + 0.07);
  }

  // ---- Warm Woody Ney-like Flute (articulated breath chiff + warm tube body) ---
  flute(bus, midi, t, dur, vel, o = {}) {
    const f = mtof(midi);
    const atk = o.atk ?? 0.082;
    const rel = o.rel ?? 0.20;
    const end = t + Math.max(dur, atk + 0.05) + rel + 0.05;
    if (!this._ok(t, end, 2)) return;
    const osc = this._osc('sine', f, t, end);
    osc.setPeriodicWave(this._fluteWave);
    osc.detune.setValueAtTime(o.scoop ?? -22, t);
    osc.detune.linearRampToValueAtTime(0, t + Math.min(0.095, atk));
    const lfo = this._osc('sine', o.vibRate ?? 5.2, t, end);
    const lg = this._gain(0);
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(f * (o.vib ?? 0.0062), t + Math.max(0.22, atk + 0.14));
    lfo.connect(lg);
    lg.connect(osc.frequency);
    const body = this._filter('peaking', 720, 1.05);
    body.gain.value = 2.2;
    const filt = this._filter('lowpass', Math.min(2350, Math.max(1150, f * 2.5)), 0.55);
    const g = this._gain(0);
    osc.connect(body);
    body.connect(filt);
    filt.connect(g);
    this._to(g, bus, end);
    const hiTrim = f > 680 ? Math.max(0.58, 680 / f) : 1;
    const envEnd = holdEnv(g.gain, t, vel * 0.86 * hiTrim, atk, dur, rel, 0.84, 0.32);
    // Expressive breath chiff: stronger initial air articulation settling into a gentle woody whisper.
    const ns = this._noiseSrc(t, end - t + 0.05, true);
    const bp = this._filter('bandpass', Math.max(1450, Math.min(3100, f * 2.8)), 1.5);
    const ng = this._gain(0);
    ns.connect(bp);
    bp.connect(ng);
    this._to(ng, bus, end);
    const p = ng.gain;
    const br = vel * (o.breath ?? 0.14) * 0.72;
    p.setValueAtTime(0.00001, t);
    p.linearRampToValueAtTime(br * 1.9, t + Math.min(0.032, atk * 0.6));
    p.linearRampToValueAtTime(br * 0.72, t + atk + 0.06);
    p.setValueAtTime(br * 0.72, t + Math.max(dur, atk + 0.06));
    p.linearRampToValueAtTime(0.00001, envEnd);
  }

  // ---- Warm Acoustic & Turkish Drums --------------------------------------
  drum(bus, kit, ch, t, vel) {
    if (!bus || vel <= 0) return false;
    if (!this._ok(t, t + 0.75, 1)) return false;
    const dend = t + 1.15;
    switch (ch) {
      case 'K': {
        const f0 = kit === 'jazz' ? 92 : kit === 'bossa' ? 86 : kit === 'march' ? 68 : kit === 'darbuka' ? 108 : 136;
        const f1 = kit === 'march' ? 40 : kit === 'bossa' ? 46 : 44;
        const dec = kit === 'jazz' ? 0.18 : kit === 'bossa' ? 0.14 : kit === 'march' ? 0.32 : kit === 'rock' ? 0.25 : 0.19;
        const o = this._osc('sine', f0, t, t + dec + 0.03);
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f1, t + (kit === 'march' ? 0.095 : 0.058));
        const g = this._gain(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vel * (kit === 'jazz' || kit === 'bossa' ? 0.52 : 0.68), t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g);
        this._to(g, bus, dend);
        if (kit === 'rock' || kit === 'pop') this._click(bus, t, vel * 0.11, 1200, 0.011);
        return true;
      }
      case 'S': {
        const dec = kit === 'march' ? 0.21 : kit === 'rock' ? 0.19 : 0.15;
        this._burst(bus, t, vel * (kit === 'march' ? 0.60 : 0.65), 1850, 0.85, dec, true);
        const o = this._osc('sine', 190, t, t + 0.14);
        o.frequency.setValueAtTime(192, t);
        o.frequency.exponentialRampToValueAtTime(114, t + 0.068);
        const g = this._gain(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vel * 0.48, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        o.connect(g);
        this._to(g, bus, dend);
        return true;
      }
      case 'C': {
        const ns = this._noiseSrc(t, 0.22, true);
        const bp = this._filter('bandpass', 1450, 1.25);
        const g = this._gain(0);
        const p = g.gain;
        const v = vel * 0.72;
        p.setValueAtTime(0.00001, t);
        p.linearRampToValueAtTime(v, t + 0.004);
        p.linearRampToValueAtTime(v * 0.14, t + 0.015);
        p.linearRampToValueAtTime(v * 0.82, t + 0.026);
        p.linearRampToValueAtTime(v * 0.12, t + 0.037);
        p.linearRampToValueAtTime(v * 0.68, t + 0.049);
        p.exponentialRampToValueAtTime(0.0001, t + 0.19);
        ns.connect(bp);
        bp.connect(g);
        this._to(g, bus, dend);
        return true;
      }
      case 'H':
      case 'O':
      case 'P': {
        const dec = ch === 'O' ? 0.22 : ch === 'P' ? 0.024 : 0.042;
        const gain = ch === 'O' ? 0.46 : ch === 'P' ? 0.28 : 0.52;
        this._burst(bus, t, vel * gain, 8200, 1.0, dec, true, 'bandpass');
        return true;
      }
      case 'Y': {
        const dec = kit === 'jazz' ? 0.38 : kit === 'march' ? 0.28 : 0.30;
        this._burst(bus, t, vel * 0.44, 6800, 0.9, dec, true, 'bandpass');
        return true;
      }
      case 'Z': {
        this._burst(bus, t, vel * 0.54, 4800, 0.7, 0.92, true, 'bandpass');
        return true;
      }
      case 'B': {
        // Soft warm jazz brush sweep (no harsh white-noise burst).
        const ns = this._noiseSrc(t, 0.28, true);
        const bp = this._filter('bandpass', 3100, 0.75);
        const g = this._gain(0);
        holdEnv(g.gain, t, vel * 0.58, 0.024, 0.14, 0.08, 0.28, 0.1);
        ns.connect(bp);
        bp.connect(g);
        this._to(g, bus, dend);
        return true;
      }
      case 'R': {
        // Warm wooden cross-stick rimshot (soft attack prevents click spikes).
        const o = this._osc('sine', 690, t, t + 0.065);
        o.frequency.setValueAtTime(740, t);
        o.frequency.exponentialRampToValueAtTime(520, t + 0.035);
        const g = this._gain(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vel * 0.38, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        o.connect(g);
        this._to(g, bus, dend);
        this._click(bus, t, vel * 0.14, 2100, 0.016);
        return true;
      }
      case 'T':
      case 'W': {
        const hi = ch === 'T' ? 186 : 128;
        const lo = ch === 'T' ? 108 : 74;
        const o = this._osc('sine', hi, t, t + 0.32);
        o.frequency.setValueAtTime(hi, t);
        o.frequency.exponentialRampToValueAtTime(lo, t + 0.14);
        const g = this._gain(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vel * 0.56, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        o.connect(g);
        this._to(g, bus, dend);
        return true;
      }
      case 'D': {
        // Turkish darbuka 'dum': rich warm resonant skin thump.
        const o = this._osc('sine', 112, t, t + 0.28);
        o.frequency.setValueAtTime(114, t);
        o.frequency.exponentialRampToValueAtTime(64, t + 0.085);
        const g = this._gain(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vel * 0.84, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g);
        this._to(g, bus, dend);
        this._click(bus, t, vel * 0.08, 950, 0.012);
        return true;
      }
      case 'E': {
        // Turkish darbuka 'tek': crisp woody rim snap without harsh white-noise spike.
        this._burst(bus, t, vel * 0.54, 2950, 2.2, 0.036, true);
        const o = this._osc('sine', 620, t, t + 0.07);
        const g = this._gain(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vel * 0.26, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
        o.connect(g);
        this._to(g, bus, dend);
        return true;
      }
      case 'Q': {
        this._burst(bus, t, vel * 0.44, 4200, 1.8, 0.028, true);
        return true;
      }
      case 'G': {
        const filt = this._filter('bandpass', 880, 2.2);
        const g = this._gain(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vel * 0.22, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        for (const f of [540, 810]) {
          const o = this._osc('triangle', f, t, t + 0.08);
          o.connect(filt);
        }
        filt.connect(g);
        this._to(g, bus, dend);
        return true;
      }
      case 'M': {
        const ns = this._noiseSrc(t, 0.14, true);
        const bp = this._filter('bandpass', 5600, 1.5);
        const g = this._gain(0);
        holdEnv(g.gain, t, vel * 0.48, 0.014, 0.055, 0.045, 0.32, 0.1);
        ns.connect(bp);
        bp.connect(g);
        this._to(g, bus, dend);
        return true;
      }
      case 'F': {
        this._burst(bus, t, vel * 0.24, 2100, 1.8, 0.028, true);
        return true;
      }
      default:
        return false;
    }
  }

  _click(bus, t, vel, freq, dec) {
    if (vel <= 0) return;
    const ns = this._noiseSrc(t, dec + 0.05, true);
    const hp = this._filter('highpass', freq, 0.7);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec + 0.01);
    ns.connect(hp);
    hp.connect(g);
    this._to(g, bus, t + dec + 0.08);
  }

  _burst(bus, t, vel, freq, q, dec, pink, type = 'bandpass') {
    const ns = this._noiseSrc(t, dec + 0.08, pink);
    const f = this._filter(type, freq, q);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.0035);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec + 0.02);
    ns.connect(f);
    f.connect(g);
    this._to(g, bus, t + dec + 0.1);
  }
}
