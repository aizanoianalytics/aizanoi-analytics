import { G, clamp, seeded, TAU } from '../core/g.js';
import { ENGINES } from './engine-dsp.js';

const DSP = new URL('./engine-dsp.js', import.meta.url);
const IDLE = 0.13; // where vehicle.js leaves the needle of an idling engine

// [idleRpm, redlineRpm, firingOrder, grit, wobble, baseCut, exhaustBodyHz, clatterGain, noiseGain, strokes]
const models = {
  carb:      [780,  5800, [1, 3, 4, 2],       0.24, 0.12, 390, 142, 0.08, 0.44, 4],
  petrol:    [820,  6800, [1, 3, 4, 2],       0.12, 0.04, 460, 160, 0.03, 0.34, 4],
  diesel:    [760,  4400, [1, 3, 4, 2],       0.32, 0.08, 320, 116, 0.36, 0.46, 4],
  heavy:     [590,  2450, [1, 5, 3, 6, 2, 4], 0.36, 0.11, 275, 86,  0.40, 0.50, 4],
  scooter2:  [1500, 8600, [1],                0.30, 0.10, 620, 250, 0.12, 0.38, 2],
  scooter4:  [1450, 8800, [1],                0.16, 0.06, 560, 225, 0.08, 0.38, 4],
  motorbike: [1150, 10800, [1, 2],            0.22, 0.05, 610, 205, 0.09, 0.40, 4],
  // Cars with a voice of their own.
  six:       [740,  7000, [1, 5, 3, 6, 2, 4], 0.15, 0.03, 500, 150, 0.02, 0.36, 4],
  rev:       [880,  8000, [1, 3, 4, 2],       0.17, 0.05, 540, 192, 0.03, 0.38, 4],
  small:     [860,  6500, [1, 3, 4, 2],       0.15, 0.07, 430, 182, 0.06, 0.30, 4],
  tuned:     [840,  6000, [1, 3, 4, 2],       0.36, 0.15, 440, 124, 0.08, 0.52, 4],
  diesel6:   [640,  4400, [1, 4, 2, 5, 3, 6], 0.24, 0.05, 310, 96,  0.20, 0.42, 4],
  tractor:   [610,  2300, [1, 3, 2],          0.46, 0.22, 250, 80,  0.50, 0.56, 4],
};

const byId = {
  shaheen: 'carb', kestrel: 'carb', taurus: 'carb', lineo: 'diesel', dobla: 'diesel',
  transa: 'diesel', minibus: 'diesel', citybus: 'heavy', kamyon: 'heavy', ambulans: 'diesel',
  w123: 'diesel', estate: 'diesel', duster: 'diesel', fluans: 'diesel', merzes: 'diesel',
  scooter: 'scooter4', courier: 'scooter4', motor: 'motorbike', tractor: 'tractor', bicycle: 'none',
};

/** Which cars do not sound like the others with their kind of engine. */
const VOICE = { bavyer: 'six', civik: 'rev', shaheen: 'tuned', fyesta: 'small', clio2: 'small', merzes: 'diesel6', estate: 'diesel6' };

export function engineClass(v) {
  if (!v) return 'petrol';
  if (Object.hasOwn(VOICE, v.id)) return VOICE[v.id];
  const kind = v?.engine?.type ?? v?.spec?.class ?? G.vehicles?.spec?.(v?.id)?.class ?? v?.class;
  if (v?.id === 'scooter' && (v.engine?.stroke === 2 || kind === 'two-stroke')) return 'scooter2';
  if (v?.id === 'citybus' || v?.id === 'kamyon') return 'heavy';
  if (Object.hasOwn(models, kind)) return kind;
  if (Object.hasOwn(byId, v?.id)) return byId[v.id];
  return ({ bus: 'heavy', truck: 'heavy', van: 'diesel', minibus: 'diesel', scooter: 'scooter4', motor: 'motorbike', bicycle: 'none' })[kind] ?? 'petrol';
}

const target = (p, v, t, speed = 0.04) => p.setTargetAtTime(v, t, speed);
const distance = (a, b) => a && b ? Math.hypot(a.x - b.x, a.z - b.z, (a.y ?? 0) - (b.y ?? 0)) : Infinity;
const road = (s) => (['asphalt', 'paved', 'asphalt', 'paved', 'gravel', 'grass', 'grass', 'paved', 'paved', 'paved', 'tile', 'grass', 'gravel', 'gravel'][s]
  ?? ({ road: 'asphalt', sidewalk: 'paved', cobble: 'paved', dirt: 'gravel', sand: 'gravel', concrete: 'paved', field: 'gravel', track: 'gravel', soil: 'gravel' })[s] ?? s) || 'asphalt';

export class Engines {
  constructor(audio) {
    this.a = audio;
    // Engines that stood still when last heard of: the starter turns before they run.
    this.cold = new WeakSet();
    this.live = new Map();
    this.near = 0;
    this.waves = new Map();
    this.pulseWaves = new Map();
    this.noiseBuf = null;
    this.clock = 0;
  }

  // Broadband pink/brown noise buffer at native sample rate for combustion roar & mechanical clatter.
  noise() {
    if (this.noiseBuf) return this.noiseBuf;
    const ctx = this.a.ctx;
    const sr = ctx.sampleRate || 48000;
    const len = Math.floor(sr * 3.0);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const rng = seeded(4217);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.996 * b0 + w * 0.055;
      b1 = 0.975 * b1 + w * 0.11;
      b2 = 0.88 * b2 + w * 0.24;
      d[i] = (b0 + b1 + b2 + w * 0.14) * 0.55;
    }
    this.noiseBuf = buf;
    return buf;
  }

  // Firing-order exhaust waveform: warm fundamental + strong cylinder firing harmonic, smooth rolloff.
  wave(kind, detail) {
    const key = `${kind}:${detail}`;
    if (this.waves.has(key)) return this.waves.get(key);
    const [, , order, grit] = models[kind];
    const cyl = order.length;
    const n = detail ? 48 : 20;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let h = 1; h < n; h++) {
      // Accentuate firing-order multiples while rolling off upper harmonics smoothly (no synth buzz).
      const firing = h % cyl === 0 ? 1.65 : h === cyl * 2 ? 1.05 : 0.36 + 0.3 * grit;
      const roll = Math.exp(-h * (detail ? 0.125 : 0.165)) / (1 + 0.28 * h / cyl);
      for (let c = 0; c < cyl; c++) {
        const id = order[c];
        const strength = (1 + grit * 0.4 * Math.sin(id * 7.17)) * firing;
        const angle = TAU * h * (c + grit * 0.05 * Math.sin(id * 2.29)) / cyl;
        real[h] += strength * roll * Math.cos(angle);
        imag[h] -= strength * roll * Math.sin(angle);
      }
    }
    const w = this.a.ctx.createPeriodicWave(real, imag);
    this.waves.set(key, w);
    return w;
  }

  // Smooth bounded pulse wave used to AM-modulate exhaust/clatter noise without phase-inversion crackle.
  pulseWave() {
    if (this.pulseWaves.has('p')) return this.pulseWaves.get('p');
    const real = new Float32Array(7);
    const imag = new Float32Array(7);
    for (let h = 1; h < 7; h++) real[h] = Math.exp(-h * 0.48);
    const w = this.a.ctx.createPeriodicWave(real, imag);
    this.pulseWaves.set('p', w);
    return w;
  }

  /** The engine in the audio worklet (engine-dsp.js); until that is loaded, and where there is none, `make` builds one of nodes. */
  load() {
    return this.loading ??= this.a.ctx.audioWorklet ? this.a.ctx.audioWorklet.addModule(DSP).then(() => { this.worklet = true; }, () => {}) : Promise.resolve();
  }

  work(v, kind, full) {
    const a = this.a, ctx = a.ctx;
    const start = full && this.cold.has(v) ? 0.55 + 0.45 * clamp(1 - (v.health ?? 100) / 100, 0, 1) + (kind === 'heavy' || kind === 'tractor' ? 0.3 : 0) : 0;
    this.cold.delete(v);
    return a.voice({ at: full ? null : v.pos, priority: full ? 9 : 3, volume: 0, attack: 0.1, group: 'engine', near: full }, (out, at) => {
      const node = new AudioWorkletNode(ctx, 'engine', { outputChannelCount: [2], processorOptions: { kind, full, start, seed: (this.count = (this.count ?? 0) + 1) } });
      // The worklet lives as long as this silent source feeds it.
      const life = ctx.createConstantSource();
      life.offset.value = 0;
      life.connect(node).connect(out);
      life.start(at);
      const p = node.parameters;
      return { nodes: [life, node], sources: [life], detail: { knobs: { rpm: p.get('rpm'), load: p.get('load'), cab: p.get('cab'), cut: p.get('cut'), whine: p.get('whine'), cogs: p.get('cogs'), ill: p.get('ill') } } };
    });
  }

  /** Revs, load and place of an engine in the worklet. */
  turn(rec, v, kind, full, rpm, load, doppler, cabin, t) {
    const { idle, red } = ENGINES[kind], k = rec.engine.detail.knobs, speed = Math.abs(v.speed ?? 0);
    const revs = (idle + (red - idle) * clamp((rpm - IDLE) / (1 - IDLE), 0, 1)) * doppler;
    target(k.rpm, revs, t, 0.02);
    target(k.load, load, t, 0.03);
    target(k.cut, clamp(rec.shift * 1.15, 0, 1), t, 0.012);
    target(k.cab, cabin ? 1 : 0, t, 0.06);
    // Straight teeth sing: loud in reverse, softly in a bus or a lorry.
    const sing = v.engine.gear === -1 ? 0.045 : kind === 'heavy' ? 0.014 : kind === 'diesel' ? 0.004 : 0;
    if (full) {
      target(k.whine, clamp(speed * (v.engine.gear === -1 ? 118 : 46), 0, 3600), t, 0.04);
      target(k.cogs, sing * clamp(speed / 4, 0, 1) * (0.4 + 0.6 * load), t, 0.06);
    }
    target(k.ill, clamp((45 - (v.health ?? 100)) / 45, 0, 1), t, 0.2);
    // A hot exhaust carries further than its idle; the ear is given a little help at the bottom.
    const quiet = 1.5 - 0.5 * clamp((rpm - IDLE) * 1.6 + load * 0.6, 0, 1);
    rec.engine.set({ at: full ? null : v.pos, volume: (full ? (cabin ? 0.6 : 0.5) : 0.62) * quiet });
  }

  make(v, kind, full) {
    const a = this.a;
    const ctx = a.ctx;
    if (kind === 'tractor') {
      const idleAsset = a.samples?.get('tractor_idle')?.[0];
      const pullAsset = a.samples?.get('tractor_pull')?.[0];
      if (idleAsset && pullAsset) {
        return a.voice({ at: full ? null : v.pos, priority: full ? 9 : 3, volume: 0, attack: 0.18 }, (out, at) => {
          const nodes = [], sources = [];
          const hold = (n) => { nodes.push(n); return n; };
          const lp = hold(ctx.createBiquadFilter());
          lp.type = 'lowpass';
          lp.frequency.value = 1200;
          lp.Q.value = 0.55;
          lp.connect(out);
          const mkSrc = (asset, gainVal, offset) => {
            const src = hold(ctx.createBufferSource());
            src.buffer = asset.buffer;
            src.loop = true;
            src.loopEnd = asset.end;
            const g = hold(a.node(gainVal));
            src.connect(g).connect(lp);
            src.start(at, offset * asset.end);
            sources.push(src);
            return { src, g };
          };
          const idle = mkSrc(idleAsset, 1, 0.13);
          const pull = mkSrc(pullAsset, 0, 0.37);
          return {
            nodes,
            sources,
            detail: { sampleTractor: true, idleSrc: idle.src, pullSrc: pull.src, idleGain: idle.g, pullGain: pull.g, lp, harm: full ? true : null },
          };
        });
      }
    }
    const [, , , grit, , cut, bodyHz, clatG, noiseG] = models[kind];
    return a.voice({ at: full ? null : v.pos, priority: full ? 9 : 3, volume: 0, attack: 0.18 }, (out, at) => {
      const nodes = [], sources = [];
      const hold = (n) => { nodes.push(n); return n; };
      const osc = (type, hz, dest) => {
        const n = hold(ctx.createOscillator());
        n.type = type;
        n.frequency.value = hz;
        n.connect(dest);
        n.start(at);
        sources.push(n);
        return n;
      };
      // Main exhaust lowpass + warm muffler body resonance.
      const lp = hold(ctx.createBiquadFilter());
      lp.type = 'lowpass';
      lp.frequency.value = cut;
      lp.Q.value = 0.6;
      const body = hold(ctx.createBiquadFilter());
      body.type = 'peaking';
      body.frequency.value = bodyHz;
      body.Q.value = 1.3;
      body.gain.value = 4.8;
      const motorGain = hold(a.node(full ? 0.72 : 1.0));
      lp.connect(body).connect(motorGain).connect(out);

      let tail = lp;
      if (full) {
        const sh = hold(ctx.createWaveShaper());
        sh.oversample = '4x';
        sh.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * (1.05 + 0.95 * grit)));
        sh.connect(lp);
        tail = sh;
      }
      const motor = osc('sine', 25, tail);
      motor.setPeriodicWave(this.wave(kind, full));
      const state = { motor, lp, body, motorGain };

      if (full) {
        // 1. Sub-fundamental / warm exhaust presence (gentle low-passed 2nd harmonic).
        const intake = hold(a.node(0));
        const plenum = hold(ctx.createBiquadFilter());
        plenum.type = 'bandpass';
        plenum.frequency.value = bodyHz * 2.2;
        plenum.Q.value = 0.85;
        plenum.connect(intake).connect(out);
        const harm = osc('sine', 50, plenum);

        // 2. Firing-rate AM-modulated exhaust roar & tailpipe cavity resonance.
        const ns = hold(ctx.createBufferSource());
        ns.buffer = this.noise();
        ns.loop = true;
        ns.start(at);
        sources.push(ns);

        const exhBp = hold(ctx.createBiquadFilter());
        exhBp.type = 'bandpass';
        exhBp.frequency.value = bodyHz * 1.8;
        exhBp.Q.value = 0.72;
        const pipeBp = hold(ctx.createBiquadFilter());
        pipeBp.type = 'bandpass';
        pipeBp.frequency.value = bodyHz * 2.9;
        pipeBp.Q.value = 1.15;
        const exhAmp = hold(a.node(noiseG));
        const pipeAmp = hold(a.node(noiseG * 0.45));
        const exhBase = hold(a.node(noiseG * 0.45));
        ns.connect(exhBp).connect(exhAmp).connect(out);
        ns.connect(pipeBp).connect(pipeAmp).connect(out);
        exhBp.connect(exhBase).connect(out);

        // Firing-pulse modulator stays strictly below DC bias so gain never inverts phase (zero crackle).
        const chugDepth = hold(a.node(noiseG * 0.52));
        const chugOsc = osc('sine', 26, chugDepth);
        chugOsc.setPeriodicWave(this.pulseWave());
        chugDepth.connect(exhAmp.gain);
        const pipeDepth = hold(a.node(noiseG * 0.25));
        chugOsc.connect(pipeDepth).connect(pipeAmp.gain);

        // 3. Mechanical diesel clatter / valvetrain tick (strictly positive AM to avoid sharp clicks).
        const clatBp = hold(ctx.createBiquadFilter());
        clatBp.type = 'bandpass';
        clatBp.frequency.value = kind === 'tractor' ? 1350 : kind === 'heavy' ? 1500 : 1950;
        clatBp.Q.value = 1.5;
        const clatAmp = hold(a.node(clatG * 0.42));
        const clatMod = hold(a.node(clatG * 0.28));
        ns.connect(clatBp).connect(clatAmp).connect(out);
        chugOsc.connect(clatMod).connect(clatAmp.gain);

        // 4. Intake air rush on throttle load (smooth broadband induction).
        const airBp = hold(ctx.createBiquadFilter());
        airBp.type = 'bandpass';
        airBp.frequency.value = bodyHz * 3.5;
        airBp.Q.value = 0.65;
        const airGain = hold(a.node(0));
        ns.connect(airBp).connect(airGain).connect(out);

        // 5. Dual-rate subtle mechanical pitch roughness (idle lope + cycle-to-cycle micro-jitter at high RPM).
        const wobble = hold(a.node(0));
        wobble.connect(motor.detune);
        osc('sine', 3.1, wobble);
        const rough = hold(a.node(0));
        rough.connect(motor.detune);
        osc('sine', 13.7, rough);

        // 6. Subtle airy turbo spool ONLY for diesel/heavy under high boost (never loud hiss).
        let turbo = null, boost = null;
        if (kind === 'diesel' || kind === 'heavy' || kind === 'diesel6') {
          const tBp = hold(ctx.createBiquadFilter());
          tBp.type = 'bandpass';
          tBp.frequency.value = 2600;
          tBp.Q.value = 6.0;
          boost = hold(a.node(0));
          ns.connect(tBp).connect(boost).connect(out);
          turbo = tBp;
        }
        Object.assign(state, {
          intake, harm, wobble, rough, turbo, boost,
          exhBp, pipeBp, exhAmp, pipeAmp, exhBase, chugOsc, chugDepth, pipeDepth,
          clatBp, clatAmp, clatMod, airBp, airGain,
        });
      }
      return { nodes, sources, detail: state };
    });
  }

  rolling(rec, v, spd, full) {
    const a = this.a;
    const wet = G.sky?.weather;
    const isWet = wet === 'rain' || wet === 'drizzle' || wet === 'storm' || !!G.sky?.isRaining;
    const rawSurf = v.surface !== undefined && v.surface !== null ? v.surface : G.world?.surface?.(v.pos.x, v.pos.z);
    const surface = road(rawSurf);
    if (v.onGround !== false && spd > 1.2) {
      const u = clamp((spd - 1.2) / 26, 0, 1);
      const lvl = u ** 1.12;
      // Debounce surface edge crossings (~0.11 s) so straddling a kerb or boundary never clicks or thrashes.
      let targetSurf = rec.surface ?? surface;
      if (surface !== targetSurf) {
        if (rec.pendingSurf !== surface) {
          rec.pendingSurf = surface;
          rec.pendingAt = this.clock;
        } else if (this.clock - rec.pendingAt >= 0.11) {
          targetSurf = surface;
        }
      } else {
        rec.pendingSurf = null;
      }
      if ((rec.surface !== targetSurf || !rec.roll?.active) && (!rec.roll || rec.roll.active || this.clock >= rec.retry)) {
        rec.roll?.stop(0.28);
        rec.roll = a.play('tyre_roll', { at: full ? null : v.pos, surface: targetSurf, volume: 0, priority: 4, offset: true, attack: 0.24 });
        rec.surface = targetSurf;
        rec.retry = this.clock + 0.23;
      }
      if (isWet) {
        if (!rec.spray?.active && (!rec.spray || this.clock >= rec.retry)) {
          rec.spray?.stop(0.26);
          rec.spray = a.play('tyre_roll', { at: full ? null : v.pos, wet: true, volume: 0, priority: 3, offset: true, attack: 0.24 });
        }
      } else if (rec.spray) {
        rec.spray.stop(0.26);
        rec.spray = null;
      }
      const isLoose = targetSurf === 'gravel';
      const isSoft = targetSurf === 'grass' || targetSurf === 'snow';
      const rollSample = isLoose || isSoft ? !!a.samples?.get('tyre_gravel')?.length : !!a.samples?.get('tyre_roll')?.length;
      const wetSample = !!a.samples?.get('tyre_wet')?.length;
      // Gentle speed-following low-pass, smooth level, and only slight pitch shift (0.91..1.08) for natural rolling.
      const cabin = full && a.inCabin();
      const rollCut = cabin
        ? (isLoose ? 420 + 1350 * u : isSoft ? 280 + 850 * u : 340 + 1150 * u)
        : isLoose
          ? 680 + 3900 * u
          : isSoft
            ? 360 + 1900 * u
            : (targetSurf === 'paved' ? 600 : targetSurf === 'tile' ? 740 : 460) + 2900 * u;
      const rollGain = (isLoose ? 0.38 : isSoft ? 0.25 : 0.34) * (rollSample ? 1.62 : 1) * (full ? (cabin ? 0.68 : 1) : 0.4);
      rec.roll?.set({
        at: full ? null : v.pos,
        volume: lvl * rollGain,
        rate: 0.91 + 0.17 * u,
        cut: rollCut,
        fade: 0.16,
      });
      rec.spray?.set({
        at: full ? null : v.pos,
        volume: lvl * (wetSample ? 0.36 : 0.26) * (full ? (cabin ? 0.62 : 1) : 0.4),
        rate: 0.93 + 0.14 * u,
        cut: cabin ? 450 + 1450 * u : 850 + 4800 * u,
        fade: 0.18,
      });
    } else if (spd < 0.9 || v.onGround === false) {
      rec.roll?.stop(0.18);
      rec.spray?.stop(0.22);
      rec.roll = null;
      rec.spray = null;
      rec.surface = null;
      rec.pendingSurf = null;
    }
    this.skid(rec, v, spd, full, surface);
  }

  /** Rubber on the road: a heavy car groans, a light one squeals, on a wet or loose surface it is only a rub. */
  skid(rec, v, spd, full, surface) {
    // On the spot the tyres turn, though the car does not.
    if (full && v.arc?.burn) spd = Math.max(spd, v.arc.burn * 7);
    const slip = v.onGround === false ? 0 : v.slip ?? 0;
    const least = full ? 0.19 : 0.38;
    if (slip > least && spd > 2) {
      const cabin = full && this.a.inCabin();
      const loose = surface === 'gravel' || surface === 'grass';
      const wet = (G.sky?.wet ?? 0) > 0.3;
      const weight = clamp((v.mass ?? 1200) / 1200, 0.2, 4);
      if (!rec.skid?.active) rec.skid = this.a.play('skid', { volume: 0, at: full ? null : v.pos, priority: full ? 5 : 3, attack: 0.056 });
      rec.skid.set({
        at: full ? null : v.pos,
        volume: clamp(slip, 0, 1) * (cabin ? 0.29 : full ? 0.5 : 0.42) * (loose ? 0.45 : wet ? 0.5 : 1),
        rate: (0.84 + 0.013 * spd + 0.09 * slip) * clamp(weight ** -0.16, 0.8, 1.24),
        cut: (cabin ? 2400 : 7200) * (loose ? 0.3 : wet ? 0.4 : 1),
      });
    } else if (slip < least * 0.63 || spd <= 2) {
      rec.skid?.stop(0.09);
      rec.skid = null;
    }
  }

  update(dt) {
    const p = G.player;
    const own = p?.vehicle;
    this.clock += dt;
    const cars = (G.vehicles?.list ?? []).flatMap((v) => {
      const d = distance(p?.pos, v.pos);
      if (v.engine && !v.engine.on) this.cold.add(v);
      return v !== own && v.health !== 0 && d < 105 ? [{ v, d }] : [];
    });
    this.near = cars.filter(({ d }) => d < 48).length;
    const list = cars.filter(({ v }) => v.engine?.on || (v.siren && v.pos))
      .sort((a, b) => a.d - b.d + (this.live.has(b.v) ? 3 : 0) - (this.live.has(a.v) ? 3 : 0)).slice(0, 6);
    if (own?.pos && !own.aircraft) list.unshift({ v: own, d: 0 });
    const keep = new Set(list.map(({ v }) => v));
    const stop = (r) => {
      r.engine?.stop(0.15);
      r.roll?.stop(0.14);
      r.spray?.stop(0.18);
      r.skid?.stop(0.11);
      r.siren?.stop(0.55);
    };
    for (const [v, r] of this.live) {
      if (!keep.has(v) || r.full !== (v === own)) { stop(r); this.live.delete(v); }
    }
    let passing = 0;
    for (const { v, d } of list) {
      const full = v === own;
      const kind = engineClass(v);
      const rec = this.live.get(v) ?? { full, distance: d, speed: Math.abs(v.speed ?? 0), load: 0, shift: 0, retry: 0 };
      this.live.set(v, rec);
      const e = v.engine;
      const speed = Math.abs(v.speed ?? 0);
      // Coming nearer raises the tone, going away lowers it; smoothed, because positions come in steps.
      const delta = clamp((d - rec.distance) / Math.max(0.018, dt), -61, 61);
      rec.drift = (rec.drift ?? 0) + ((full ? 0 : delta) - (rec.drift ?? 0)) * (1 - Math.exp(-dt * 9));
      const doppler = 343 / (343 + rec.drift);
      if (e?.on && kind !== 'none') {
        const work = this.worklet && ENGINES[kind];
        if (rec.kind !== kind || !rec.engine?.active || (work && !rec.engine.detail?.knobs)) {
          rec.engine?.stop(0.12);
          rec.engine = work ? this.work(v, kind, full) : this.make(v, kind, full);
          rec.kind = kind;
          rec.gear = e.gear;
          rec.load = clamp(e.load ?? 0, 0, 1);
        }
        const t = this.a.ctx.currentTime;
        const n = rec.engine.detail;
        const [idle, red, order, grit, wobble, cut, bodyHz, clatG, noiseG, strokes] = models[kind];
        const cyl = order.length;
        const rpm = clamp(e.rpm ?? 0, 0, 1);
        const load = clamp(e.load ?? 0, 0, 1);
        const cabin = full && this.a.inCabin();
        if (e.gear !== rec.gear) {
          rec.shift = 1;
          // The lever in its gate, for whoever sits next to it.
          if (full && !v.bike && kind !== 'heavy' && rec.gear !== undefined && this.clock > (rec.lever ?? 0)) {
            this.a.play('gear_shift', { volume: cabin ? 1 : 0.42, near: true });
            rec.lever = this.clock + 0.35;
          }
        }
        rec.gear = e.gear;
        rec.shift *= Math.exp(-dt * 10);
        const cycles = (idle + (red - idle) * rpm) / (strokes === 2 ? 60 : 120);
        // Firing frequency (Hz) = cycles * cylinders (e.g. 4-cyl 4-stroke idle 780 rpm -> 26 Hz).
        const firingHz = cycles * cyl;
        const flutter = 1 + wobble * 0.08 * (1 - rpm) ** 2 * Math.sin(this.clock * 19);
        const hz = cycles * flutter * (1 - 0.1 * rec.shift) * doppler;
        if (n?.knobs) this.turn(rec, v, kind, full, rpm, load, doppler, cabin, t);
        else if (n?.sampleTractor) {
          const pull = clamp(rpm * 0.65 + load * 0.55 - 0.10, 0, 1);
          const ph = pull * Math.PI * 0.5;
          target(n.idleGain.gain, Math.cos(ph), t, 0.09);
          target(n.pullGain.gain, Math.sin(ph), t, 0.09);
          target(n.idleSrc.playbackRate, clamp((0.88 + 0.34 * rpm) * (1 - 0.06 * rec.shift) * doppler, 0.5, 1.8), t, 0.07);
          target(n.pullSrc.playbackRate, clamp((0.84 + 0.38 * rpm) * (1 - 0.06 * rec.shift) * doppler, 0.5, 1.8), t, 0.07);
          target(n.lp.frequency, (1350 + load * 2400 + rpm * 1900) * (cabin ? 0.48 : 1), t, 0.07);
          rec.engine.set({
            at: full ? null : v.pos,
            volume: (full ? (cabin ? 1.02 : 1.42) : 0.85) * (0.72 + 0.24 * load + 0.16 * rpm) * (1 - 0.28 * rec.shift),
            cut: cabin ? 1450 : 22000,
          });
        } else if (n) {
          target(n.motor.frequency, hz, t, 0.055);
          target(n.lp.frequency, (cut + load * (520 + 420 * grit) + rpm * 460) * (cabin ? 0.56 : 1), t, 0.05);
          target(n.lp.Q, 0.58 + 0.32 * grit * load, t, 0.06);
          target(n.body.frequency, bodyHz * (0.94 + 0.38 * rpm), t, 0.06);
          const volBase = full ? (kind === 'heavy' ? 0.30 : kind === 'tractor' ? 0.33 : kind === 'scooter4' ? 0.44 : kind === 'scooter2' ? 0.39 : 0.36) * (cabin ? 0.72 : 1) : 0.22;
          rec.engine.set({
            at: full ? null : v.pos,
            volume: volBase * (0.58 + 0.36 * load + 0.24 * rpm) * (1 - 0.36 * rec.shift),
            cut: cabin ? 1550 : 22000,
          });
          if (full) {
            const overrun = clamp((rec.load - load) * 2.2, 0, 1);
            const cFreq = cabin ? 0.76 : 1;
            const cAir = cabin ? 0.58 : 1;
            const cClat = cabin ? 0.50 : 1;
            // Taper pure oscillator slightly at high RPM so mechanical exhaust roar dominates (less synthy glide).
            target(n.motorGain.gain, 0.78 - 0.30 * rpm, t, 0.06);
            // Warm intake harmonic tracks firing frequency smoothly.
            target(n.harm.frequency, Math.min(420, firingHz * 2.01), t, 0.06);
            target(n.intake.gain, (0.03 + 0.10 * load + 0.05 * rpm + 0.10 * overrun) * (cabin ? 0.85 : 1), t, 0.05);
            // Subtle idle lope + high-RPM mechanical cycle micro-roughness.
            target(n.wobble.gain, 38 * wobble * (1 - rpm) ** 2, t, 0.08);
            target(n.rough.gain, (8 + 18 * grit) * (0.35 + 0.65 * rpm) * (0.6 + 0.4 * load + 0.5 * overrun), t, 0.06);
            // Cylinder firing pulse AM-modulation on exhaust air & tailpipe cavity (always positive, zero crackle).
            target(n.chugOsc.frequency, clamp(firingHz * doppler, 10, 250), t, 0.045);
            const burble = (kind === 'carb' || kind === 'motorbike' || kind === 'scooter2' || kind === 'tuned' || kind === 'six' || kind === 'rev') ? overrun * 0.45 : overrun * 0.25;
            const chugEnv = (0.55 + 0.45 * (1 - rpm * 0.35)) * (0.72 + 0.58 * load + burble);
            target(n.exhBp.frequency, bodyHz * (1.45 + 2.1 * rpm + 0.65 * load) * cFreq, t, 0.05);
            target(n.pipeBp.frequency, bodyHz * (2.5 + 2.6 * rpm + 0.8 * load) * cFreq, t, 0.05);
            const exhLvl = noiseG * chugEnv * cAir;
            target(n.exhAmp.gain, exhLvl, t, 0.05);
            target(n.chugDepth.gain, exhLvl * (0.58 - 0.22 * rpm), t, 0.05);
            const pipeLvl = noiseG * (0.28 + 0.55 * rpm + 0.42 * load) * cAir;
            target(n.pipeAmp.gain, pipeLvl, t, 0.05);
            target(n.pipeDepth.gain, pipeLvl * 0.45, t, 0.05);
            target(n.exhBase.gain, noiseG * (0.30 + 0.52 * load + 0.48 * rpm) * cAir, t, 0.05);
            // Diesel / tractor mechanical clatter strongest at idle and low-mid load (positive AM).
            const clatLvl = clatG * (0.55 + 0.42 * load) * (1 - 0.35 * rpm) * cClat;
            target(n.clatAmp.gain, clatLvl * 0.48, t, 0.05);
            target(n.clatMod.gain, clatLvl * 0.32, t, 0.05);
            // Intake induction air rush opens up under throttle.
            target(n.airBp.frequency, bodyHz * (2.5 + 2.6 * rpm) * cFreq, t, 0.06);
            target(n.airGain.gain, (0.04 + 0.38 * load * (0.35 + 0.65 * rpm)) * (0.68 + 0.32 * grit) * cAir, t, 0.06);
            // Subtle filtered-air turbo spool on diesel/heavy under boost.
            if (n.turbo && n.boost) {
              target(n.turbo.frequency, (2100 + 1900 * rpm + 850 * load) * cFreq, t, 0.14);
              const spool = load > 0.4 ? ((load - 0.4) / 0.6) ** 1.7 * (0.3 + 0.7 * rpm) : 0;
              target(n.boost.gain, (kind === 'heavy' ? 0.08 : 0.07) * spool * cAir, t, 0.16);
            }
          }
        }
        if (kind === 'heavy' && rec.speed > 2.0 && speed < 1.5 && load < 0.22 && this.clock > (rec.brake ?? 0)) {
          this.a.play('bus_kneel', { at: full ? null : v.pos, volume: cabin ? 0.34 : 0.55, rate: 1.15, cut: cabin ? 1300 : 22000 });
          rec.brake = this.clock + 3;
        }
        rec.load += (load - rec.load) * (1 - Math.exp(-dt * 5));
      } else {
        rec.engine?.stop(0.14);
        rec.engine = null;
      }
      // What one hears of a car that passes is mostly its tyres.
      if (full || (d < (rec.roll ? 46 : 38) && speed > 3 && (rec.roll || ++passing <= 3))) this.rolling(rec, v, speed, full);
      else {
        rec.roll?.stop(0.4);
        rec.spray?.stop(0.4);
        rec.roll = rec.spray = rec.surface = null;
        if (d < 60) this.skid(rec, v, speed, false, 'asphalt');
      }
      if (v.siren) {
        const cabin = full && this.a.inCabin();
        // On somebody's heels the wail turns into a yelp, as the driver leans on the switch.
        const tune = v.id !== 'ambulans' && d < 32 && this.clock % 13 > 8.5 ? 'siren_yelp' : 'siren';
        if (!rec.siren?.active || (rec.tune !== tune && this.clock - (rec.tuned ?? -9) > 2.5)) {
          rec.siren?.stop(0.06);
          rec.siren = this.a.play(tune, { at: full ? null : v.pos, vehicle: v, loop: true, offset: ((v.pos.x * 7 + v.pos.z) % 10) / 10, attack: 0.05 });
          rec.tune = tune;
          rec.tuned = this.clock;
        }
        rec.siren.set({ at: full ? null : v.pos, volume: cabin ? 0.52 : 1, cut: cabin ? 1200 : 22000, rate: doppler });
      } else {
        rec.siren?.stop(0.55);
        rec.siren = null;
      }
      rec.distance = d;
      rec.speed = speed;
    }
  }
}
