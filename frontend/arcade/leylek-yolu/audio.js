// All sound is synthesised. The music is written as scale-degree phrases and
// played in Turkish makam tunings (53-comma steps), by a plucked kanun, a ney,
// a drone and a frame drum that listen to the flight.
const COMMA = 1200 / 53;
const MAKAM = {
  rast: [9, 8, 5, 9, 9, 8, 5],
  ussak: [8, 5, 9, 9, 4, 9, 9],
  huseyni: [8, 5, 9, 9, 8, 5, 9],
  hicaz: [5, 12, 5, 9, 8, 5, 9],
  nihavend: [9, 4, 9, 9, 4, 9, 9],
  segah: [5, 9, 8, 9, 5, 9, 8],
};
const MOOD = {
  title: ['huseyni', 196],
  uluabat: ['rast', 196],
  uludag: ['huseyni', 185],
  aizanoi: ['ussak', 208],
  frig: ['hicaz', 185],
  tuzgolu: ['nihavend', 196],
  toros: ['huseyni', 174.6],
  korfez: ['segah', 208],
  nil: ['hicaz', 196],
  savan: ['nihavend', 185],
  sina: ['hicaz', 208],
  kapadokya: ['segah', 196],
  kutahya: ['ussak', 220],
  yuva: ['rast', 208],
  gunluk: ['rast', 208],
  gezinti: ['ussak', 185],
};
// [degree, beats]; null rests. Each phrase fills eight beats.
const PHRASES = [
  [
    [4, 1.5],
    [5, 0.5],
    [4, 1],
    [3, 1],
    [2, 1],
    [1, 0.5],
    [2, 0.5],
    [0, 2],
  ],
  [
    [0, 1],
    [2, 1],
    [3, 0.5],
    [4, 1.5],
    [null, 0.5],
    [5, 0.5],
    [4, 0.5],
    [3, 0.5],
    [4, 2],
  ],
  [
    [7, 2],
    [6, 0.5],
    [5, 0.5],
    [4, 1],
    [5, 0.75],
    [4, 0.25],
    [3, 1],
    [4, 2],
  ],
  [
    [4, 0.5],
    [5, 0.5],
    [6, 1],
    [7, 2],
    [6, 0.5],
    [7, 0.5],
    [5, 1],
    [4, 2],
  ],
  [
    [2, 1.5],
    [3, 0.5],
    [1, 1],
    [2, 0.5],
    [1, 0.5],
    [0, 1],
    [-1, 1],
    [0, 2],
  ],
  [
    [8, 1],
    [7, 1],
    [6, 0.5],
    [7, 0.5],
    [5, 1],
    [4, 0.5],
    [5, 0.5],
    [3, 1],
    [2, 2],
  ],
  [
    [0, 0.5],
    [1, 0.5],
    [2, 1],
    [4, 1.5],
    [3, 0.5],
    [2, 1],
    [3, 1],
    [2, 2],
  ],
  [
    [4, 3],
    [null, 1],
    [5, 0.5],
    [4, 0.5],
    [2, 1],
    [3, 2],
  ],
  [
    [6, 0.75],
    [5, 0.25],
    [4, 1],
    [5, 0.75],
    [4, 0.25],
    [2, 1],
    [3, 0.5],
    [2, 0.5],
    [1, 1],
    [0, 2],
  ],
  [
    [0, 2],
    [null, 1],
    [1, 0.5],
    [2, 0.5],
    [4, 1],
    [2, 1],
    [4, 2],
  ],
];
// A round is twelve bars: an opening low in the scale, a climb to its height and
// a way home. Every round draws its own phrases, so an hour does not loop.
const ROUNDS = [
  [null, 'open', 'open', null, 'high', 'high', 'home', null, 'open', 'long', 'high', 'home'],
  [null, 'long', null, 'open', 'home', null, 'high', 'open', 'home', null, null, null],
  ['open', 'home', null, 'long', 'high', 'home', null, null, 'open', 'high', 'high', 'home'],
  [null, null, 'long', 'open', null, 'high', 'home', null, 'long', null, 'home', null],
];
const PART = { open: [0, 1, 6, 9], high: [2, 3, 5], home: [4, 8, 0], long: [7, 9, 1] };
const PLUCK = [
  [0, 4, 7, 4, 2, 4, 7, 9],
  [0, 3, 7, 5, 4, 3, 2, 4],
  [0, 4, 6, 7, 4, 2, 4, 1],
  [0, 2, 4, 7, 9, 7, 4, 2],
];
const DRUM = [
  ['d', 0],
  ['t', 1],
  ['t', 3],
  ['d', 4],
  ['t', 6],
  ['k', 7],
]; // düyek, eight eighths

export class Sound {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.level = { climb: 0, speed: 0, danger: 0, road: 0, dusk: 0 };
    this.mood = 'title';
    this.step = 0;
    this.next = 0;
  }

  get ready() {
    return !!this.ctx;
  }

  /** Must be called from a user gesture. */
  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.held) await this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const c = this.ctx,
      g = (v, to) => {
        const n = c.createGain();
        n.gain.value = v;
        n.connect(to);
        return n;
      };
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    comp.connect(c.destination);
    this.master = g(0.9, comp);
    this.musicBus = g(0, this.master);
    this.fxBus = g(0, this.master);
    const conv = c.createConvolver();
    conv.buffer = this.#hall(2.9);
    const wet = g(0.5, this.master);
    conv.connect(wet);
    this.musicSend = g(0.42, conv);
    this.fxSend = g(0.3, conv);
    this.musicBus.connect(this.musicSend);
    this.fxBus.connect(this.fxSend);
    this.noise = this.#noise(7);
    this.string = this.#string();
    this.applyVolume();
    // Wind: two filtered layers steered by speed, on two tapes out of step so no gust repeats.
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.windLow = c.createBiquadFilter();
    this.windLow.type = 'lowpass';
    this.windLow.frequency.value = 300;
    this.windGain = g(0, this.fxBus);
    src.connect(this.windLow);
    this.windLow.connect(this.windGain);
    this.windHigh = c.createBiquadFilter();
    this.windHigh.type = 'bandpass';
    this.windHigh.frequency.value = 900;
    this.windHigh.Q.value = 1.4;
    this.whistle = g(0, this.fxBus);
    const src2 = c.createBufferSource();
    src2.buffer = this.noise;
    src2.loop = true;
    src2.playbackRate.value = 0.83;
    src2.connect(this.windHigh);
    this.windHigh.connect(this.whistle);
    const slow = g(0.6, this.windLow);
    src2.connect(slow);
    src.start();
    src2.start();
    // Drone: tonic and fifth, breathing slowly.
    this.drone = g(0, this.musicBus);
    this.droneTone = c.createBiquadFilter();
    this.droneTone.type = 'lowpass';
    this.droneTone.frequency.value = 420;
    this.droneTone.connect(this.drone);
    this.droneOsc = [0.5, 0.75, 1, 1.004].map((r, i) => {
      const o = c.createOscillator();
      o.type = i < 2 ? 'triangle' : 'sawtooth';
      const k = g([0.5, 0.26, 0.09, 0.09][i], this.droneTone);
      o.connect(k);
      o.start();
      return { o, r };
    });
    this.setMood(this.mood);
    this.next = c.currentTime + 0.15;
    this.timer = setInterval(() => this.#schedule(), 90);
    if (this.held) c.suspend();
  }

  applyVolume() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.settings.music ** 1.5 * 1.5, t, 0.08);
    this.fxBus.gain.setTargetAtTime(this.settings.sound ** 1.5, t, 0.08);
  }
  hold(on) {
    this.held = on;
    if (!this.ctx) return;
    if (on) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }
  close() {
    clearInterval(this.timer);
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  setMood(id) {
    this.mood = MOOD[id] ? id : 'title';
    const [name, root] = MOOD[this.mood];
    this.scale = MAKAM[name];
    this.root = root;
    this.step = 0;
    this.bar = 0;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      for (const { o, r } of this.droneOsc) o.frequency.setTargetAtTime(root * r, t, 0.6);
    }
  }
  hz(degree) {
    const n = this.scale.length,
      oct = Math.floor(degree / n);
    let c = 0;
    for (let i = 0; i < degree - oct * n; i++) c += this.scale[i];
    return this.root * 2 ** (oct + (c * COMMA) / 1200);
  }

  #noise(sec) {
    const c = this.ctx,
      b = c.createBuffer(1, sec * c.sampleRate, c.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  #hall(sec) {
    const c = this.ctx,
      n = Math.floor(sec * c.sampleRate),
      b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n,
          k = 0.55 - t * 0.42;
        lp += (Math.random() * 2 - 1 - lp) * k;
        d[i] = lp * (1 - t) ** 3.2 * (i < 900 ? i / 900 : 1);
      }
    }
    return b;
  }
  #string() {
    // one Karplus-Strong string at 220 Hz, resampled for every note
    const c = this.ctx,
      sr = c.sampleRate,
      n = Math.floor(sr * 2.6),
      b = c.createBuffer(1, n, sr),
      d = b.getChannelData(0),
      p = Math.round(sr / 220),
      ring = new Float32Array(p);
    let last = 0;
    for (let i = 0; i < p; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.35 + w * 0.65;
      ring[i] = last * (i / p < 0.13 ? i / p / 0.13 : (1 - i / p) / 0.87) * 1.8;
    }
    this.stringHz = sr / p;
    for (let i = 0; i < n; i++) {
      const k = i % p,
        a = ring[k],
        e = ring[(k + 1) % p];
      d[i] = a * Math.min(1, (n - i) / (sr * 0.4), i / (sr * 0.0015));
      ring[k] = (a * 0.56 + e * 0.44) * 0.9972;
    }
    return b;
  }

  pluck(hz, t, vol, pan = 0, bus = this.musicBus) {
    const c = this.ctx,
      s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner?.();
    s.buffer = this.string;
    s.playbackRate.value = hz / this.stringHz;
    g.gain.value = vol;
    s.connect(g);
    if (p) {
      p.pan.value = pan;
      g.connect(p);
      p.connect(bus);
    } else g.connect(bus);
    s.start(t);
    s.stop(t + 2.6 / Math.max(0.5, s.playbackRate.value));
  }
  ney(hz, t, len, vol, slide) {
    const c = this.ctx,
      g = c.createGain(),
      o = c.createOscillator(),
      o2 = c.createOscillator(),
      g2 = c.createGain(),
      v = c.createOscillator(),
      vg = c.createGain(),
      n = c.createBufferSource(),
      nf = c.createBiquadFilter(),
      ng = c.createGain();
    o.type = 'sine';
    o2.type = 'triangle';
    o.frequency.setValueAtTime(slide || hz * 0.985, t);
    o.frequency.exponentialRampToValueAtTime(hz, t + 0.09);
    o2.frequency.setValueAtTime(hz * 2.003, t);
    g2.gain.value = 0.16;
    v.frequency.value = 5.1;
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(hz * 0.007, t + Math.min(0.6, len));
    v.connect(vg);
    vg.connect(o.frequency);
    n.buffer = this.noise;
    n.loop = true;
    nf.type = 'bandpass';
    nf.frequency.value = hz * 2;
    nf.Q.value = 5;
    ng.gain.value = 0.5;
    n.connect(nf);
    nf.connect(ng);
    ng.connect(g);
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.musicBus);
    const end = t + len;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.09);
    g.gain.setTargetAtTime(vol * 0.72, t + 0.1, 0.3);
    g.gain.setTargetAtTime(0, Math.max(t + 0.1, end - 0.05), 0.07);
    for (const x of [o, o2, v, n]) {
      x.start(t);
      x.stop(end + 0.4);
    }
  }
  drum(kind, t, vol) {
    const c = this.ctx,
      g = c.createGain();
    g.connect(this.musicBus);
    if (kind === 'd') {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(118, t);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.13);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.45);
    } else {
      const n = c.createBufferSource(),
        f = c.createBiquadFilter();
      n.buffer = this.noise;
      f.type = 'bandpass';
      f.frequency.value = kind === 't' ? 1700 : 2900;
      f.Q.value = 1.6;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * 0.55, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      n.connect(f);
      f.connect(g);
      n.start(t, Math.random());
      n.stop(t + 0.1);
    }
  }

  /** One of the phrases that fit this part, not the last one heard, freely ornamented. */
  #phrase(part) {
    const fits = PART[part].filter((n) => n !== this.lastPhrase);
    const n = (this.lastPhrase = fits[Math.floor(Math.random() * fits.length)]);
    const out = [];
    for (const [deg, len] of PHRASES[n]) {
      const turn = Math.random();
      if (deg !== null && len === 1 && turn < 0.22) out.push([deg, 0.5], [deg + 1, 0.25], [deg, 0.25]);
      else if (deg !== null && len >= 1.5 && turn < 0.3) out.push([deg + 1, 0.25], [deg, len - 0.25]);
      else if (deg !== null && len === 0.5 && turn < 0.12) out.push([null, len]);
      else out.push([deg, len]);
    }
    return out;
  }

  #schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const L = this.level,
      beat = 60 / (84 + L.road * 8 + L.danger * 10),
      eighth = beat / 2;
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.35) {
      const t = this.next,
        i = this.step % 16,
        bar = Math.floor(this.step / 16);
      if (i === 0) {
        const at12 = bar % 12;
        if (at12 === 0) {
          const others = ROUNDS.filter((x) => x !== this.round);
          this.round = others[Math.floor(Math.random() * others.length)];
        }
        this.pattern = PLUCK[(bar * 5 + Math.floor(bar / 12)) % PLUCK.length];
        if (this.round[at12]) {
          let at = 0,
            prev = 0;
          for (const [deg, len] of this.#phrase(this.round[at12])) {
            if (deg !== null) {
              const hz = this.hz(deg + 7);
              if (len >= 1.5 && deg > 0) this.ney(this.hz(deg + 8), t + at * beat - 0.0, 0.09, 0.05);
              this.ney(
                hz,
                t + at * beat + (len >= 1.5 ? 0.08 : 0),
                len * beat * 0.96,
                0.125 * (1 - L.danger * 0.5),
                prev,
              );
              prev = hz;
            }
            at += len;
          }
        }
      }
      // The kanun thickens and climbs with the lift.
      const e = i % 8,
        dense = L.climb > 0.25 || L.road > 0.3,
        deg = this.pattern[e] + (L.climb > 0.55 ? 7 : 0),
        on = e === 0 || dense || (e % 2 === 0 && (this.step >> 1) % 7 !== 3) || e === 5;
      if (on)
        this.pluck(
          this.hz(deg),
          t + (Math.random() - 0.5) * 0.012,
          (e === 0 ? 0.3 : 0.17) + L.climb * 0.07,
          (((e * 3) % 5) - 2) * 0.16,
        );
      if (L.climb > 0.4 && i % 2 === 0) this.pluck(this.hz(deg + 7), t + eighth * 0.5, 0.1 * L.climb, 0.4);
      if (e === 0) this.pluck(this.hz(this.pattern[0]) / 2, t, 0.26, -0.1);
      const beatVol = Math.max(L.road, L.danger, bar % 12 > 3 ? 0.42 : 0.12) * (1 - L.dusk * 0.5);
      if (beatVol > 0.1) for (const [k, at] of DRUM) if (at === e) this.drum(k, t, 0.42 * beatVol);
      if (L.danger > 0.3 && e % 2 === 0) this.drum('d', t, 0.3 * L.danger);
      this.step++;
      this.next += eighth * (e % 2 ? 0.96 : 1.04);
    }
  }

  /** Called every frame with the state of the flight, or null in menus. */
  update(f) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime,
      L = this.level,
      k = 0.06;
    const to = (key, v) => {
      L[key] += (v - L[key]) * k;
    };
    if (!f) {
      to('climb', 0);
      to('danger', 0);
      to('road', 0);
      to('dusk', 0);
      this.windGain.gain.setTargetAtTime(0.03, t, 0.4);
      this.whistle.gain.setTargetAtTime(0, t, 0.3);
      this.drone.gain.setTargetAtTime(0.09, t, 1);
      return;
    }
    const chase = f.world.eagles.some((e) => e.state === 'chase'),
      sp = Math.min(1, Math.max(0, (Math.hypot(f.vx, f.vz) - 16) / 34));
    to('climb', Math.min(1, Math.max(0, f.climbing / 8)));
    to('danger', chase || (f.air.storm && f.air.storm.kind !== 'rain') ? 1 : 0);
    to('road', f.inRibbon ? 1 : 0);
    to('dusk', Math.max(0, (f.dayT - 0.8) * 5));
    this.windGain.gain.setTargetAtTime(0.05 + sp * 0.3, t, 0.12);
    this.windLow.frequency.setTargetAtTime(260 + sp * 1500, t, 0.12);
    this.whistle.gain.setTargetAtTime(sp * sp * 0.13, t, 0.12);
    this.windHigh.frequency.setTargetAtTime(600 + sp * 1300, t, 0.15);
    this.drone.gain.setTargetAtTime(0.085 + L.dusk * 0.04, t, 0.8);
    this.droneTone.frequency.setTargetAtTime(330 + L.climb * 520, t, 0.4);
  }

  #burst(freq, q, len, vol, type = 'bandpass', at = 0, sweep = 1) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + at,
      n = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    n.buffer = this.noise;
    n.loop = true;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * sweep, t + len);
    f.Q.value = q;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, len * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    n.connect(f);
    f.connect(g);
    g.connect(this.fxBus);
    n.start(t, Math.random());
    n.stop(t + len + 0.05);
  }
  play(name, arg = 0) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    switch (name) {
      case 'flap':
        this.#burst(300, 0.8, 0.26, 0.24, 'bandpass', 0, 0.5);
        break;
      case 'call':
        for (let i = 0, t = 0; i < 17; i++) {
          const v = 0.5 * Math.sin(((i + 1) / 18) * Math.PI) + 0.06;
          this.#burst(1150 + (i % 2) * 260, 9, 0.045, v * 3.4, 'bandpass', t);
          this.#burst(2500, 7, 0.02, v * 1.3, 'bandpass', t);
          t += 0.086 - Math.min(i, 9) * 0.0045;
        }
        break;
      case 'joined':
        [0, 2, 4, 7].forEach((d, i) => this.pluck(this.hz(d + 7), now + i * 0.085, 0.4, 0.2, this.fxBus));
        for (let i = 0; i < 7; i++) this.#burst(1500, 9, 0.035, 0.16, 'bandpass', 0.25 + i * 0.06);
        break;
      case 'tile':
        [7, 11, 14, 18].forEach((d, i) => {
          const o = c.createOscillator(),
            g = c.createGain(),
            t = now + i * 0.07;
          o.frequency.value = this.hz(d) * 2;
          g.gain.setValueAtTime(0.16, t);
          g.gain.exponentialRampToValueAtTime(0.0006, t + 1.3);
          o.connect(g);
          g.connect(this.fxBus);
          o.start(t);
          o.stop(t + 1.4);
        });
        break;
      case 'eagle': {
        const o = c.createOscillator(),
          g = c.createGain(),
          f = c.createBiquadFilter();
        o.type = 'sawtooth';
        f.type = 'bandpass';
        f.frequency.value = 2100;
        f.Q.value = 3;
        for (let i = 0; i < 3; i++) {
          const t = now + i * 0.3;
          o.frequency.setValueAtTime(1500, t);
          o.frequency.linearRampToValueAtTime(2050, t + 0.05);
          o.frequency.exponentialRampToValueAtTime(1050, t + 0.26);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.2 - i * 0.04, t + 0.04);
          g.gain.linearRampToValueAtTime(0.0001, t + 0.27);
        }
        o.connect(f);
        f.connect(g);
        g.connect(this.fxBus);
        o.start(now);
        o.stop(now + 1);
        break;
      }
      case 'struck':
        this.#burst(220, 0.7, 0.4, 0.8, 'lowpass');
        this.#burst(1300, 5, 0.12, 0.4);
        break;
      case 'scared':
        this.pluck(this.hz(4), now, 0.4, 0, this.fxBus);
        this.pluck(this.hz(7), now + 0.1, 0.4, 0, this.fxBus);
        break;
      case 'strayed':
        this.pluck(this.hz(3), now, 0.3, 0, this.fxBus);
        this.pluck(this.hz(1), now + 0.16, 0.3, 0, this.fxBus);
        break;
      case 'thunder': {
        const v = Math.max(0.08, 0.75 - arg / 1700),
          d = arg / 900;
        this.#burst(140, 0.5, 2.6, v, 'lowpass', d, 0.4);
        this.#burst(420, 0.6, 0.5, v * 0.5, 'lowpass', d, 0.4);
        break;
      }
      case 'landed':
        this.#burst(180, 0.6, 0.35, 0.7, 'lowpass');
        break;
      case 'wet':
        this.#burst(700, 0.5, 0.8, 0.5, 'lowpass', 0, 0.3);
        break;
      case 'ribbon':
        this.#burst(500, 1.2, 0.9, 0.35, 'bandpass', 0, 3.2);
        [0, 4, 7, 9, 11].forEach((d, i) => this.pluck(this.hz(d + 7), now + i * 0.05, 0.28, 0, this.fxBus));
        break;
      case 'arrived':
        [0, 2, 4, 7, 4, 7, 9, 14].forEach((d, i) => {
          this.pluck(this.hz(d), now + i * 0.13, 0.5, 0, this.fxBus);
          this.pluck(this.hz(d + 7), now + i * 0.13 + 0.02, 0.32, 0.3, this.fxBus);
        });
        break;
      case 'night':
        [4, 3, 1, 0].forEach((d, i) => this.pluck(this.hz(d), now + i * 0.36, 0.42, 0, this.fxBus));
        break;
      case 'crown':
        [7, 9, 11].forEach((d, i) => this.pluck(this.hz(d), now + i * 0.07, 0.3, 0.2, this.fxBus));
        break;
      case 'feast':
        for (let i = 0; i < 12; i++) this.#burst(2600 + (i % 3) * 700, 12, 0.03, 0.5, 'bandpass', i * 0.045);
        [2, 4, 7].forEach((d, i) => this.pluck(this.hz(d + 7), now + 0.2 + i * 0.08, 0.36, 0, this.fxBus));
        break;
      case 'bump':
        this.#burst(120, 0.8, 0.3, 0.7, 'lowpass', 0, 1.8);
        this.#burst(900, 2, 0.5, 0.16, 'bandpass', 0.05, 0.4);
        break;
      case 'firework':
        this.#burst(90, 0.6, 0.7, 0.3, 'lowpass', 0.25, 0.5);
        for (let i = 0; i < 7; i++) this.#burst(3200, 5, 0.03, 0.08, 'bandpass', 0.45 + i * 0.07);
        break;
      case 'shutter':
        this.#burst(2400, 3, 0.03, 0.6);
        this.#burst(1500, 3, 0.05, 0.5, 'bandpass', 0.09);
        break;
      case 'kedi': {
        const o = c.createOscillator(),
          b = c.createBiquadFilter(),
          g = c.createGain();
        o.type = 'sawtooth';
        b.type = 'bandpass';
        b.Q.value = 4;
        o.frequency.setValueAtTime(520, now);
        o.frequency.linearRampToValueAtTime(760, now + 0.18);
        o.frequency.linearRampToValueAtTime(430, now + 0.75);
        b.frequency.setValueAtTime(900, now);
        b.frequency.linearRampToValueAtTime(2100, now + 0.25);
        b.frequency.linearRampToValueAtTime(800, now + 0.75);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.42, now + 0.1);
        g.gain.linearRampToValueAtTime(0.0001, now + 0.8);
        o.connect(b);
        b.connect(g);
        g.connect(this.fxBus);
        o.start(now);
        o.stop(now + 0.85);
        break;
      }
      case 'tribun':
        // A crowd is noise that breathes, with a lot of hands in it.
        this.#burst(900, 0.5, 3.4, 0.6, 'bandpass', 0, 1.3);
        this.#burst(1500, 0.7, 2.6, 0.4, 'bandpass', 0.25, 0.8);
        for (let i = 0; i < 40; i++) this.#burst(1700 + (i % 7) * 160, 4, 0.03, 0.22, 'bandpass', 0.2 + i * 0.062);
        break;
      case 'ziyaretci':
        [0, 2, 4, 1, 7].forEach((d, i) => {
          const o = c.createOscillator(),
            g = c.createGain(),
            t = now + i * 0.32;
          o.type = 'triangle';
          o.frequency.setValueAtTime(this.hz(d + 7) * 0.98, t);
          o.frequency.linearRampToValueAtTime(this.hz(d + 7), t + 0.08);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.24, t + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.6);
          o.connect(g);
          g.connect(this.fxBus);
          o.start(t);
          o.stop(t + 0.65);
        });
        break;
      case 'yaren':
      case 'midas':
        // Somebody clatters back.
        for (let i = 0; i < 14; i++) this.#burst(1500 + (i % 2) * 300, 9, 0.04, 0.7, 'bandpass', 0.5 + i * 0.07);
        [4, 7, 9, 11].forEach((d, i) => this.pluck(this.hz(d + 7), now + i * 0.1, 0.34, 0, this.fxBus));
        break;
      case 'hoca':
      case 'hezarfen':
      case 'flamingo':
      case 'yeniyil':
        [0, 4, 7, 9, 7, 11, 14].forEach((d, i) => this.pluck(this.hz(d + 7), now + i * 0.09, 0.34, 0, this.fxBus));
        break;
      case 'tap':
        this.pluck(this.hz(7), now, 0.22, 0, this.fxBus);
        break;
      case 'choose':
        [4, 7, 11].forEach((d, i) => this.pluck(this.hz(d), now + i * 0.06, 0.3, 0, this.fxBus));
        break;
      default:
    }
  }
}
