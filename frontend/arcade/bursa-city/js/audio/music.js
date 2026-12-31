// Live radio and score for Bursa City. Every station plays its own songs in an order of its own and goes on playing
// while nobody listens; themes loop. Everything is scheduled from tick() with a look-ahead clock and played by the band
// in the audio worklet (music/band-dsp.js), or by the small synthesiser of music/engine.js where there is no worklet.

import { Synth, mtof } from './music/engine.js';
import { BandLink, hasBand, loadBand } from './music/band.js';
import { buildPlan, parsePattern, degToMidi, songSeconds } from './music/score.js';
import { POP } from './music/pop.js';
import { ROCK } from './music/rock.js';
import { KESTANE } from './music/kestane.js';
import { CARSI } from './music/carsi.js';
import { GECE } from './music/gece.js';
import { TRAFIK } from './music/trafik.js';
import { KASET } from './music/kaset.js';
import { DAG } from './music/dag.js';
import { THEMES } from './music/themes.js';
import { JINGLES } from './music/jingles.js';
import { MIX, SOUND, TRIMS } from './music/mix.js';

const STATIONS = { pop: POP, rock: ROCK, kestane: KESTANE, carsi: CARSI, gece: GECE, trafik: TRAFIK, kaset: KASET, dag: DAG };
const LOOKAHEAD = 0.65;
const FADE = 0.24;
const HALT_FADE = 0.72;
const NOWHERE = { title: null, artist: null, bpm: 0 };
// Output trims for the small synthesiser; the band has its own in music/mix.js.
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

/** Repeatable chance: a song varies from verse to verse, but always the same way. */
const dice = (seed) => {
  let s = seed | 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
};
const hash = (t) => [...t].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7);
const TURKISH = new Set(['baglama', 'saz', 'oud', 'kanun', 'klarnet', 'keman', 'flute', 'kaval', 'strings']);
// What a drummer plays into the next part: the last beat of a section, by kit.
const FILLS = {
  pop: ['S.TW', 'SST.', '.STT'], rock: ['SSTW', 'STWK', 'S.TW'], eighty: ['T.TW', 'TTWW', 'S.TW'], darbuka: ['EQEQ', 'D.EE', 'EEDD'],
  jazz: ['.R.S'], bossa: ['R.RR'], march: ['SSSS', 'S.SS'], davul: ['LlLl', 'L.ll'],
};

/** What a station has on air at a moment: songs in an order of its own, a jingle after each. `at`: seconds since it began. */
export function onAir(id, at, turn = 0) {
  const list = STATIONS[id];
  const order = list.map((_, i) => i).sort((a, b) => ((a * 7 + turn * 3 + 5) % 11) - ((b * 7 + turn * 3 + 5) % 11) || a - b);
  const jingles = JINGLES[id] ?? [];
  const row = [];
  for (const [n, i] of order.entries()) {
    row.push(list[i]);
    if (jingles.length) row.push(jingles[n % jingles.length]);
  }
  const long = row.map(songSeconds);
  const round = long.reduce((a, b) => a + b, 0);
  let t = ((at % round) + round) % round;
  let k = 0;
  while (k < row.length - 1 && t >= long[k]) t -= long[k++];
  return { row, k, def: row[k], into: t, left: long[k] - t };
}

export class Music {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.dest = destination || ctx.destination;
    this.synth = null;
    this.band = null;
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
    this._row = null;
    // Every session finds the stations somewhere else in their programme.
    this._began = Math.random() * 3600;
    /** Called when a song or a jingle comes on air: (def, seconds until it sounds). */
    this.onItem = null;
  }

  get now() {
    return { title: this._meta.title, artist: this._meta.artist, bpm: this._meta.bpm };
  }

  // ---- public controls ----------------------------------------------------
  /** Tunes in to a station where its programme is now; `at` (seconds of its programme) for tests. */
  station(id, at) {
    if (id === null || id === undefined) {
      if (this._mode === 'station') this._halt(this.ctx.currentTime);
      return;
    }
    if (!STATIONS[id]) return;
    if (this._mode === 'station' && this._id === id) return;
    this._mode = 'station';
    this._id = id;
    this._theme = null;
    const air = onAir(id, at ?? this.ctx.currentTime + this._began + hash(id) % 900);
    this._row = air;
    // The last seconds of a song are no welcome.
    if (air.left < 9) this._step();
    else this._startDef(air.def, { loop: false, at: this.ctx.currentTime + 0.06, into: air.into });
  }

  _step(at) {
    const r = this._row;
    r.k = (r.k + 1) % r.row.length;
    this._startDef(r.row[r.k], { loop: false, at: at ?? this.ctx.currentTime + 0.06 });
  }

  /** On to the next song of the station. */
  skip() {
    if (this._mode === 'station') this._step();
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
  /** The instrument: the band if this browser can, else the small synthesiser. False while the band is on its way. */
  _tune() {
    if (this.band || this.synth) return true;
    if (hasBand(this.ctx)) { this.band = new BandLink(this.ctx, this.dest); return true; }
    if (this.ctx.audioWorklet && !this._gaveUp) {
      this._waiting ??= loadBand(this.ctx).then((ok) => { this._gaveUp = !ok; });
      return false;
    }
    const s = this.synth = new Synth(this.ctx, this.dest);
    // The game's own mix has a limiter; a second one here would only flatten the music.
    s.comp.disconnect(s.limiter);
    s.limiter.disconnect(s.out);
    s.comp.connect(s.out);
    return true;
  }

  _startDef(def, opts) {
    const ctx = this.ctx;
    this._meta = def.jingle ? { ...this._meta } : { title: def.title ?? null, artist: def.artist ?? null, bpm: def.bpm || 0 };
    if (!this._tune()) {
      const same = this._wish = { def };
      void this._waiting.then(() => { if (this._wish === same && this._mode !== 'idle') this._startDef(def, { ...opts, at: ctx.currentTime + 0.06 }); });
      return;
    }
    this._wish = null;
    const at = Math.max(opts.at ?? ctx.currentTime + 0.06, ctx.currentTime + 0.02);
    if (this._session) this._retire(this._session, at, def.jingle || this._def?.jingle ? 0.6 : FADE);
    const plan = buildPlan(def);
    this._plan = plan;
    this._def = def;
    this._loop = !!opts.loop;
    this._bar = Math.min(plan.bars.length - 1, Math.max(0, Math.round((opts.into ?? 0) / plan.barDur)));
    this._nextBar = at;
    this._session = this._newSession(def, at);
    this.synth?.setDelayTime(plan.beatLen * (def.delayBeats ?? 0.75), at);
    this.onItem?.(def, at - ctx.currentTime, this._bar === 0);
  }

  _halt(at) {
    if (this._session) this._retire(this._session, at, HALT_FADE);
    this._session = null;
    this._plan = null;
    this._def = null;
    this._wish = null;
    this._mode = 'idle';
    this._id = null;
    this._theme = null;
    this._loop = false;
    this._meta = { ...NOWHERE };
  }

  _pump(now, horizon) {
    this.synth?.cleanup(now);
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
          this._round = (this._round ?? 0) + 1;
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
    if (this._mode === 'station' && this._id) this._step(at);
    else if (this._mode === 'theme' && this._loop) this._bar = 0;
    else this._halt(at);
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

  _newSession(def, t0) {
    if (!this.band) return this._synthSession(def, t0, def.trim ?? TRIM[def.id] ?? 1);
    const mix = MIX[def.id] ?? [];
    this._sound = def.sound ?? SOUND[def.id.split('-')[0]] ?? {};
    const layers = (def.layers ?? []).map((y, i) => ({
      inst: this._played(y), gain: (y.gain ?? 0.3) * (mix[i] ?? 1), pan: y.pan ?? 0, rev: y.rev ?? 0.25, dly: y.dly ?? 0, drive: y.drive ?? 0,
      pump: y.pump ?? (def.pump && ['pad', 'strings', 'organ', 'synbrass'].includes(y.inst) ? def.pump : 0),
    }));
    layers.push({ inst: '#', gain: (def.drumGain ?? 0.85) * (mix[layers.length] ?? 1), rev: def.drumRev ?? 0.1, dly: def.drumDly ?? 0, drive: 0 });
    const kind = this._sound;
    const id = this.band.open(layers, { at: t0, trim: TRIMS[def.id] ?? 1, beat: 60 / def.bpm, sound: { ...kind, echo: def.delayBeats ?? kind.echo } });
    return { id, buses: layers.map((_, li) => ({ li })), drumBus: { li: layers.length - 1 } };
  }

  /** The band's instrument for a layer: the scores name a few of them more loosely. */
  _played(y) {
    if (y.drive && y.inst === 'guitar') return 'egit';
    return (y.kind === 'melody' && this._sound.lead?.[y.inst]) || this._sound.play?.[y.inst] || y.inst;
  }

  _synthSession(def, t0, trim = 1) {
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
    if (session.id) {
      this.band.close(session.id, at, fade);
      return;
    }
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
  /** The drummer's bar: fills into the next part, more cymbals when the part comes back. */
  _drums(def, bar, chance) {
    const dr = def.drums?.[bar.section];
    if (!dr) return null;
    const cfg = typeof dr === 'string' || Array.isArray(dr) ? { pattern: dr } : dr;
    const kit = cfg.kit || def.kit || 'pop';
    const many = Array.isArray(cfg.pattern);
    let pat = (many ? cfg.pattern[bar.bar % cfg.pattern.length] : cfg.pattern).replace(/\s+/g, '');
    const fills = FILLS[kit];
    if (fills && def.fills !== false && pat.length % 4 === 0 && pat.length >= 12 && bar.of >= 4) {
      if (bar.last && bar.section !== 'ending') pat = pat.slice(0, -4) + fills[Math.floor(chance() * fills.length)];
      // Halfway through a part a small turn, not a full stop.
      else if (!many && bar.of >= 8 && bar.bar === bar.of / 2 - 1) pat = pat.slice(0, -2) + fills[0].slice(-2);
    }
    return { kit, pat, gain: cfg.gain ?? 1 };
  }

  _scheduleBar(plan, idx, t) {
    const def = plan.def;
    const bar = plan.bars[idx];
    const part = plan.parts[bar.section];
    const session = this._session;
    if (!session) return;
    const I = this._intensity;
    const chance = dice(hash(def.id) + idx * 7919 + 1);
    const near = () => chance() + chance() - 1;
    this._chance = chance;
    this._near = near;

    const drums = this._drums(def, bar, chance);
    if (drums) {
      const { pat, kit } = drums;
      const stepDur = plan.barDur / pat.length;
      const g = drums.gain * (def.drumLevel ?? 1) * (0.78 + 0.42 * I);
      const beat = pat.length / plan.beatsPerBar;
      for (let s = 0; s < pat.length; s++) {
        const ch = pat[s];
        if (ch === '.') continue;
        // Hands are never even: the beat is a little stronger, what lies between it softer and, with swing, later.
        const on = s % beat === 0, strong = on ? 1 : s % (beat / 2) === 0 ? 0.86 : 0.7;
        const soft = 'HPQFMXl'.includes(ch) ? strong : 0.92 + 0.08 * strong;
        const late = (s % 2 && beat % 4 === 0 ? (def.swing ?? 0) * stepDur : 0) + near() * 0.0035;
        const loud = Math.min(1.15, 0.95 * g * soft * (1 + near() * 0.09));
        const at = Math.max(t, t + s * stepDur + late);
        if (session.id) this.band.list.push([at, session.drumBus.li, '#', ch, kit, loud]);
        else this.synth.drum(session.drumBus, kit, ch, at, loud);
      }
      // A cymbal opens a new part.
      if (session.id && def.crash !== false && bar.bar === 0 && idx && ['chorus', 'solo'].includes(bar.section) && ['pop', 'rock', 'eighty'].includes(kit)) {
        this.band.list.push([t, session.drumBus.li, '#', 'Z', kit, 0.55 * g]);
      }
    }

    // Layers
    const layers = def.layers || [];
    const comps = layers.filter((y) => y.kind === 'chordPat' && (!y.sections || y.sections.includes(bar.section)));
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      if (layer.sections && !layer.sections.includes(bar.section)) continue;
      if (layer.nth != null && bar.nth < layer.nth) continue;
      if (layer.minI != null && I < layer.minI) continue;
      if (layer.maxI != null && I > layer.maxI) continue;
      if ((layer.octave ?? 0) >= 24 && I < 0.35) continue;
      // The first verse leaves room: the last of several accompaniments joins the second time.
      if (session.id && layer.nth == null && bar.section === 'verse' && bar.nth === 1 && comps.length > 1 && layer === comps.at(-1)) continue;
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
    if (session.id) this.band.flush(session.id);
  }

  _voice(bus, inst, midi, t, dur, vel, layer, extra) {
    if (this.band) {
      const o = layer.opts ?? {};
      const loud = Math.min(1.2, vel * (1 + this._near() * 0.08));
      const inst2 = this._played(layer);
      const plucked = !['strings', 'keman', 'brass', 'tuba', 'klarnet', 'flute', 'kaval', 'akordeon', 'organ', 'pad', 'synbass', 'synlead', 'synbrass'].includes(inst2);
      const opts = o.atk != null || o.rel != null || o.bright != null || layer.glide != null ? { atk: o.atk, rel: o.rel, bright: o.bright, glide: layer.glide } : undefined;
      // Nobody comes in on the dot: the melody lies back a little, the bass leans on the beat.
      const late = this._near() * 0.005 + (layer.kind === 'melody' ? 0.006 : 0);
      this.band.list.push([Math.max(0, t + late), bus.li, inst2, midi, plucked ? Math.max(dur, layer.ring ?? 0.24) : dur, loud, opts]);
      return;
    }
    const o = layer.opts ? { ...layer.opts, ...(extra || {}) } : { ...(extra || {}) };
    inst = { klarnet: 'flute', kaval: 'flute', keman: 'strings', tuba: 'bass', synbass: 'bass', akordeon: 'organ', synlead: 'organ', synbrass: 'brass', dx: 'rhodes', bell: 'rhodes', piano: 'rhodes', kanun: 'pluck' }[inst] ?? inst;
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
    if (inst === 'pad' && this.band) {
      for (const note of notes) this._voice(bus, inst, note, t, dur, vel * 0.9 / Math.sqrt(notes.length / 3), layer);
    } else if (inst === 'pad') {
      this.synth.pad(bus, notes, t, dur, vel, layer.opts || {});
    } else if (inst === 'guitar' || inst === 'saz' || inst === 'baglama' || inst === 'pluck' || inst === 'oud' || inst === 'kanun') {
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
      const swung = Math.abs((ev.beat * 2) % 1 - 0.5) < 0.01 ? (plan.def.swing ?? 0) * plan.beatLen * 0.25 : 0;
      const tt = t + ev.beat * plan.beatLen + swung;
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
      // The second time round a singer adds something: a touch of the note above, a turn on a long one.
      const adorn = this.band && !isCounter && TURKISH.has(layer.inst) && n.dur >= 0.75 && (bar.nth > 1 || n.dur >= 1.5) && this._chance() < 0.42;
      if (adorn) {
        const up = degToMidi(n.deg + 1, key, scale) + n.acc + oct, touch = Math.min(0.085, dur * 0.2);
        if (n.dur >= 1.5 && this._chance() < 0.6) {
          this._voice(bus, layer.inst, midi, tt, dur * 0.5, vel, layer);
          this._voice(bus, layer.inst, up, tt + dur * 0.5, touch, vel * 0.8, layer);
          this._voice(bus, layer.inst, midi, tt + dur * 0.5 + touch, dur * 0.5 - touch, vel * 0.9, layer);
        } else {
          this._voice(bus, layer.inst, up, tt, touch, vel * 0.75, layer);
          this._voice(bus, layer.inst, midi, tt + touch, dur - touch, vel, layer);
        }
      } else this._voice(bus, layer.inst, midi, tt, dur, vel, layer);
      // The last chorus has a second voice.
      if (this.band && bar.final && bar.section === 'chorus' && !isCounter && !layer.third) {
        this._voice(bus, layer.inst, degToMidi(n.deg + (layer.octave >= 12 ? -2 : 2), key, scale) + n.acc + oct, tt, dur, vel * 0.42, layer);
      }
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
