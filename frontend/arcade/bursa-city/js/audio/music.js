// Live radio and score for Bursa City. Six stations with five original songs each,
// plus looping themes. Everything is scheduled from tick() with a look-ahead clock.

import { Synth, mtof } from './music/engine.js';
import { buildPlan, parsePattern, degToMidi } from './music/score.js';
import { POP } from './music/pop.js';
import { ROCK } from './music/rock.js';
import { KESTANE } from './music/kestane.js';
import { CARSI } from './music/carsi.js';
import { GECE } from './music/gece.js';
import { TRAFIK } from './music/trafik.js';
import { THEMES } from './music/themes.js';

const STATIONS = { pop: POP, rock: ROCK, kestane: KESTANE, carsi: CARSI, gece: GECE, trafik: TRAFIK };
const LOOKAHEAD = 0.65;
const FADE = 0.24;
const HALT_FADE = 0.72;
const NOWHERE = { title: null, artist: null, bpm: 0 };
// Per-piece output trims, set so every song and theme sits near -16 LUFS.
const TRIM = {
  'pop-simit': 0.855, 'pop-turnitup': 0.809, 'pop-kettle': 0.617, 'pop-teaglass': 1.02, 'pop-twostops': 0.728,
  'rock-findik': 0.656, 'rock-ekspres': 0.7, 'rock-tozlu': 0.601, 'rock-yedisekiz': 0.575, 'rock-kirmizi': 0.602,
  'kes-fali': 0.94, 'kes-yarim': 0.961, 'kes-eskikapi': 0.946, 'kes-dokuzsekiz': 0.86, 'kes-kisortasi': 0.895,
  'carsi-macgunu': 0.938, 'carsi-caymolasi': 0.737, 'carsi-doksan': 0.703, 'carsi-dokuzsekiz': 0.911, 'carsi-uzatma': 0.77,
  'gece-nilufer': 0.581, 'gece-sis': 0.538, 'gece-uykusuz': 0.527, 'gece-ayva': 0.578, 'gece-sabaha': 0.564,
  'trf-izmiryolu': 0.475, 'trf-yavasserit': 0.483, 'trf-sabircay': 0.458, 'trf-besevler': 0.473, 'trf-sondakika': 0.484,
  'menu': 0.441, 'chase': 0.396, 'stealth': 0.869, 'tension': 0.899, 'sad': 0.662,
  'win': 0.634, 'morning': 0.477,
};

export class Music {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.synth = new Synth(ctx, destination || ctx.destination);
    this._mode = 'idle';
    this._id = null;
    this._theme = null;
    this._def = null;
    this._plan = null;
    this._session = null;
    this._old = [];
    this._bar = 0;
    this._nextBar = 0;
    this._loop = false;
    this._intensity = 0.65;
    this._ducked = false;
    this._meta = { ...NOWHERE };
    this._lookahead = LOOKAHEAD;
    this._stationIdx = {};
    for (const id of Object.keys(STATIONS)) this._stationIdx[id] = 0;
  }

  get now() {
    return { title: this._meta.title, artist: this._meta.artist, bpm: this._meta.bpm };
  }

  // ---- public controls ----------------------------------------------------
  station(id) {
    if (id === null || id === undefined) {
      if (this._mode === 'station') this._halt(this.ctx.currentTime);
      return;
    }
    const list = STATIONS[id];
    if (!list) return;
    if (this._mode === 'station' && this._id === id) return;
    const idx = this._stationIdx[id] % list.length;
    this._mode = 'station';
    this._id = id;
    this._theme = null;
    this._stationIdx[id] = (idx + 1) % list.length;
    this._startDef(list[idx], { loop: false, at: this.ctx.currentTime + 0.06 });
  }

  theme(name) {
    if (name === null || name === undefined) {
      if (this._mode === 'theme') this._halt(this.ctx.currentTime);
      return;
    }
    const def = THEMES[name];
    if (!def) return;
    if (this._mode === 'theme' && this._theme === name) return;
    this._mode = 'theme';
    this._theme = name;
    this._id = null;
    this._loop = name !== 'win';
    this._startDef(def, { loop: this._loop, at: this.ctx.currentTime + 0.06 });
  }

  intensity(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    this._intensity = Math.max(0, Math.min(1, n));
  }

  duck(on) {
    const flag = !!on;
    if (flag === this._ducked) return;
    this._ducked = flag;
    const level = this.synth.baseOut * (flag ? this.synth.duckLevel : 1);
    this.synth.setOut(level, this.ctx.currentTime, flag ? 0.12 : 0.35);
  }

  tick() {
    const now = this.ctx.currentTime;
    this._cleanup(now);
    this._pump(now, now + this._lookahead);
  }

  // Schedule every bar that starts before `until`; used offline and by tick().
  _fill(until) {
    const now = this.ctx.currentTime;
    this._pump(now, until);
  }

  // ---- transport ----------------------------------------------------------
  _startDef(def, opts) {
    const ctx = this.ctx;
    const at = Math.max(opts.at ?? ctx.currentTime + 0.06, ctx.currentTime + 0.02);
    if (this._session) this._retire(this._session, at);
    const plan = buildPlan(def);
    const trim = def.trim ?? TRIM[def.id] ?? 1;
    this._session = this._newSession(def, at, trim);
    this._plan = plan;
    this._def = def;
    this._loop = !!opts.loop;
    this._bar = 0;
    this._nextBar = at;
    this._meta = { title: def.title ?? null, artist: def.artist ?? null, bpm: def.bpm || 0 };
    this.synth.setDelayTime(plan.beatLen * (def.delayBeats ?? 0.75), at);
  }

  _halt(at) {
    if (this._session) this._retire(this._session, at, HALT_FADE);
    this._session = null;
    this._plan = null;
    this._def = null;
    this._mode = 'idle';
    this._id = null;
    this._theme = null;
    this._loop = false;
    this._meta = { ...NOWHERE };
  }

  _pump(now, horizon) {
    this.synth.cleanup(now);
    if (!this._plan) return;
    let plan = this._plan;
    if (this._nextBar < now - 0.05) {
      const skip = Math.max(1, Math.ceil((now + 0.04 - this._nextBar) / plan.barDur));
      this._nextBar += skip * plan.barDur;
      this._bar += skip;
      if (this._loop) this._bar %= plan.bars.length;
      else if (this._bar > plan.bars.length) this._bar = plan.bars.length;
    }
    let guard = 0;
    while (this._nextBar < horizon && guard++ < 5000) {
      if (this._bar >= plan.bars.length) {
        if (this._loop) {
          this._bar = 0;
        } else {
          this._songEnded(this._nextBar);
          if (!this._plan) return;
          plan = this._plan;
        }
      }
      this._scheduleBar(plan, this._bar, this._nextBar);
      this._nextBar += plan.barDur;
      this._bar++;
    }
  }

  _songEnded(at) {
    if (this._mode === 'station' && this._id) {
      const list = STATIONS[this._id];
      const idx = this._stationIdx[this._id] % list.length;
      this._stationIdx[this._id] = (idx + 1) % list.length;
      this._startDef(list[idx], { loop: false, at });
    } else if (this._mode === 'theme' && this._loop) {
      this._bar = 0;
    } else {
      this._halt(at);
    }
  }

  // ---- session buses ------------------------------------------------------
  _chain(node, layer, session) {
    const ctx = this.ctx;
    const nodes = [node];
    let tail = node;
    if (layer.drive) {
      const sh = ctx.createWaveShaper();
      sh.curve = this.synth.driveCurve(layer.drive);
      sh.oversample = '4x';
      // Warm guitar/amp speaker cabinet voicing: midrange body presence + smooth top-end rolloff.
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 920;
      mid.Q.value = 1.1;
      mid.gain.value = 4.2;
      const cab = ctx.createBiquadFilter();
      cab.type = 'lowpass';
      cab.frequency.value = 2350;
      cab.Q.value = 0.72;
      tail.connect(sh);
      sh.connect(mid);
      mid.connect(cab);
      tail = cab;
      nodes.push(sh, mid, cab);
    }
    if (layer.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, layer.pan));
      tail.connect(p);
      tail = p;
      nodes.push(p);
    }
    const gain = layer.gain ?? 0.3;
    const main = ctx.createGain();
    main.gain.value = gain;
    const rev = ctx.createGain();
    rev.gain.value = gain * (layer.rev ?? 0.25);
    const dly = ctx.createGain();
    dly.gain.value = gain * (layer.dly ?? 0);
    tail.connect(main);
    main.connect(session.mix);
    if (rev.gain.value > 0) {
      tail.connect(rev);
      rev.connect(session.rev);
    }
    if (dly.gain.value > 0) {
      tail.connect(dly);
      dly.connect(session.dly);
    }
    nodes.push(main, rev, dly);
    return { input: node, nodes };
  }

  _newSession(def, t0, trim = 1) {
    const ctx = this.ctx;
    const session = {
      mix: ctx.createGain(),
      rev: ctx.createGain(),
      dly: ctx.createGain(),
      buses: [],
      nodes: [],
    };
    for (const g of [session.mix, session.rev, session.dly]) {
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(trim, t0 + 0.18);
      session.nodes.push(g);
    }
    session.mix.connect(this.synth.bus);
    session.rev.connect(this.synth.revIn);
    session.dly.connect(this.synth.dlyIn);
    for (const layer of def.layers || []) {
      const bus = this._chain(ctx.createGain(), layer, session);
      session.buses.push(bus.input);
      session.nodes.push(...bus.nodes);
    }
    const drumLayer = {
      gain: def.drumGain ?? 0.85,
      rev: def.drumRev ?? 0.1,
      dly: def.drumDly ?? 0,
      pan: 0,
      drive: def.drumDrive ?? 0,
    };
    const drum = this._chain(ctx.createGain(), drumLayer, session);
    session.drumBus = drum.input;
    session.nodes.push(...drum.nodes);
    return session;
  }

  _retire(session, at, fade = FADE) {
    for (const g of [session.mix, session.rev, session.dly]) {
      const p = g.gain;
      if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(at);
      else p.cancelScheduledValues(at);
      p.linearRampToValueAtTime(0.0001, at + fade);
    }
    this._old.push({ session, disconnectAt: at + fade + 1.9 });
  }

  _cleanup(now) {
    if (!this._old.length) return;
    let w = 0;
    for (const item of this._old) {
      if (item.disconnectAt <= now) {
        for (const n of item.session.nodes) {
          try {
            n.disconnect();
          } catch (e) {
            // already disconnected
          }
        }
      } else {
        this._old[w++] = item;
      }
    }
    this._old.length = w;
  }

  // ---- bar scheduling -----------------------------------------------------
  _scheduleBar(plan, idx, t) {
    const def = plan.def;
    const bar = plan.bars[idx];
    const part = plan.parts[bar.section];
    const session = this._session;
    if (!session) return;
    const I = this._intensity;

    // Drums
    const dr = def.drums && def.drums[bar.section];
    if (dr) {
      let cfg = dr;
      if (typeof cfg === 'string' || Array.isArray(cfg)) cfg = { pattern: cfg };
      const kit = cfg.kit || def.kit || 'pop';
      const raw = Array.isArray(cfg.pattern) ? cfg.pattern[bar.bar % cfg.pattern.length] : cfg.pattern;
      const pat = raw.replace(/\s+/g, '');
      if (pat.length) {
        const stepDur = plan.barDur / pat.length;
        const g = (cfg.gain ?? 1) * (def.drumLevel ?? 1) * (0.78 + 0.42 * I);
        for (let s = 0; s < pat.length; s++) {
          const ch = pat[s];
          if (ch === '.') continue;
          this.synth.drum(session.drumBus, kit, ch, t + s * stepDur, Math.min(1.15, 0.95 * g));
        }
      }
    }

    // Layers
    const layers = def.layers || [];
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      if (layer.sections && !layer.sections.includes(bar.section)) continue;
      if (layer.minI != null && I < layer.minI) continue;
      if (layer.maxI != null && I > layer.maxI) continue;
      if ((layer.octave ?? 0) >= 24 && I < 0.35) continue;
      const bus = session.buses[li];
      if (!bus) continue;
      let vel = (layer.vel ?? 0.8) * (layer.dyn ? 0.8 + 0.3 * I : 1) * (0.82 + 0.28 * I);
      if ((layer.octave ?? 0) >= 24 && layer.kind === 'chordPat') vel *= 0.52;
      const kind = layer.kind;
      if (kind === 'chord') {
        this._chordLayer(bus, layer, bar, part, plan, t, vel, false);
      } else if (kind === 'pitchPat') {
        this._patternLayer(bus, layer, bar, plan, t, vel, false);
      } else if (kind === 'chordPat') {
        this._patternLayer(bus, layer, bar, plan, t, vel, true);
      } else if (kind === 'melody' || kind === 'counter') {
        this._melodyLayer(bus, layer, bar, part, plan, t, vel, kind === 'counter');
      }
    }
  }

  _voice(bus, inst, midi, t, dur, vel, layer, extra) {
    const o = layer.opts ? { ...layer.opts, ...(extra || {}) } : { ...(extra || {}) };
    if (inst === 'bass') vel *= 0.8;
    else if (inst === 'upright') vel *= 1.2;
    switch (inst) {
      case 'strings':
        this.synth.strings(bus, midi, t, dur, vel, {
          atk: o.atk ?? 0.22,
          rel: o.rel ?? 0.5,
          ensemble: o.ensemble ?? 7,
        });
        break;
      case 'rhodes':
        this.synth.rhodes(bus, midi, t, dur, vel, o);
        break;
      case 'bass':
        this.synth.bass(bus, midi, t, dur, vel, o);
        break;
      case 'organ':
        this.synth.organ(bus, midi, t, dur, vel, o);
        break;
      case 'brass':
        this.synth.brass(bus, midi, t, dur, vel, o);
        break;
      case 'flute':
        this.synth.flute(bus, midi, t, dur, vel, o);
        break;
      default:
        if (o.ring == null) o.ring = layer.ring ?? 0.24;
        this.synth.ks(bus, inst, midi, t, dur, vel, o);
    }
  }

  _strum(bus, layer, chord, up, t, dur, vel) {
    const notes = chord.notes.map((n) => n + (layer.octave ?? 12));
    const arr = up ? notes.slice().reverse() : notes;
    const gap = layer.strum ?? 0.016;
    for (let i = 0; i < arr.length; i++) {
      this._voice(bus, layer.inst, arr[i], t + i * gap, dur, vel * (i === 0 ? 1 : 0.84), layer);
    }
  }

  _chordLayer(bus, layer, bar, part, plan, t, vel, counter) {
    const inst = layer.inst;
    const chord = bar.chord;
    const notes = chord.notes.map((n) => n + (layer.octave ?? 12));
    const dur = plan.barDur * (layer.gate ?? 0.94);
    if (inst === 'pad') {
      this.synth.pad(bus, notes, t, dur, vel, layer.opts || {});
    } else if (inst === 'guitar' || inst === 'saz' || inst === 'baglama' || inst === 'pluck' || inst === 'oud') {
      this._strum(bus, layer, chord, false, t, dur, vel);
    } else {
      for (let i = 0; i < notes.length; i++) {
        this._voice(bus, inst, notes[i], t, dur, vel * (i === 0 ? 1 : 0.85), layer);
      }
    }
  }

  _barEvents(pattern, barIndex, bpb) {
    const raw = Array.isArray(pattern) ? pattern[barIndex % pattern.length] : pattern;
    const parsed = parsePattern(raw);
    const out = [];
    const reps = Math.max(1, Math.ceil(bpb / parsed.beats - 1e-6));
    for (let r = 0; r < reps; r++) {
      for (const ev of parsed.events) {
        const beat = ev.beat + r * parsed.beats;
        if (beat < bpb - 1e-6) out.push({ beat, dur: ev.dur, val: ev.val });
      }
    }
    return out;
  }

  _patternLayer(bus, layer, bar, plan, t, vel, isChord) {
    const events = this._barEvents(layer.pattern, bar.bar, plan.beatsPerBar);
    const chord = bar.chord;
    const oct = layer.octave ?? (isChord ? 12 : 0);
    for (const ev of events) {
      const tt = t + ev.beat * plan.beatLen;
      const dur = Math.min(ev.dur, plan.beatsPerBar - ev.beat + 0.001) * plan.beatLen * (layer.gate ?? 0.9);
      // Musical phrasing: downbeats slightly firmer, offbeat 16ths softer so arps breathe naturally.
      const frac = ev.beat - Math.floor(ev.beat);
      const accent = frac < 0.02 ? 1.0 : Math.abs(frac - 0.5) < 0.05 ? 0.86 : 0.74;
      const evVel = vel * accent;
      if (!isChord) {
        const off = parseFloat(ev.val);
        if (!Number.isFinite(off)) continue;
        const midi = chord.root + oct + off;
        this._voice(bus, layer.inst, midi, tt, Math.max(0.04, dur), evVel, layer);
      } else if (ev.val === 'T' || ev.val === 'U') {
        this._strum(bus, layer, chord, ev.val === 'U', tt, Math.max(0.1, dur), evVel);
      } else {
        const m = /^c(\d+)([+-]\d+)?$/.exec(ev.val);
        if (!m) continue;
        const idx = parseInt(m[1], 10);
        const extra = m[2] ? parseInt(m[2], 10) : 0;
        const len = chord.notes.length;
        const midi = chord.notes[idx % len] + 12 * Math.floor(idx / len) + oct + extra;
        this._voice(bus, layer.inst, midi, tt, Math.max(0.04, dur), evVel, layer);
      }
    }
  }

  _melodyLayer(bus, layer, bar, part, plan, t, vel, isCounter) {
    const bars = isCounter ? part.counterBars : part.melBars;
    if (!bars || !bars.length) return;
    const mb = bar.bar % bars.length;
    const notes = bars[mb];
    const oct = layer.octave ?? 0;
    const key = plan.def.key;
    const scale = plan.def.scale;
    for (const n of notes) {
      const midi = degToMidi(n.deg, key, scale) + n.acc + oct;
      const tt = t + (n.beat - mb * plan.beatsPerBar) * plan.beatLen;
      const dur = n.dur * plan.beatLen * (layer.gate ?? 0.94);
      this._voice(bus, layer.inst, midi, tt, dur, vel, layer);
      if (layer.double) {
        this._voice(bus, layer.inst, midi + layer.double, tt, dur, vel * 0.55, layer);
      }
      if (layer.third) {
        const midi3 = degToMidi(n.deg + 2, key, scale) + n.acc + oct + (layer.double || 0);
        this._voice(bus, layer.inst, midi3, tt, dur, vel * 0.45, layer);
      }
    }
  }
}

export { STATIONS, THEMES, mtof };
