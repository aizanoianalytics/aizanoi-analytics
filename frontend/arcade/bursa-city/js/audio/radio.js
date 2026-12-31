import { G, clamp } from '../core/g.js';
import { RADIO } from '../data/radio.js';
import { Tape } from './tape.js';
import { t, told } from '../ui/words.js';

const valid = (n) => Number.isInteger(n) && n >= 0 && n < RADIO.length ? n : -1;
const timeOf = (sky) => {
  const mins = Math.floor((sky?.hour ?? 12) * 60) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
};

export class Radio {
  constructor(audio) {
    this.a = audio;
    const ctx = audio.ctx;
    this.loc = audio.node(0);
    this.program = audio.node();
    this.cut = ctx.createBiquadFilter();
    this.cut.frequency.value = 7600;
    this.cut.Q.value = 0.58;
    this.pan = ctx.createStereoPanner();
    this.program.connect(this.loc).connect(this.cut).connect(this.pan).connect(audio.duck.radio);
    this.music = audio.makeMusic(this.program);
    // The station speaks where a station speaks: over the jingle, and now and then into the first bars of a song.
    this.music.onItem = (def, wait, fresh) => {
      if (this.index < 0 || !fresh) return;
      if (def.jingle) { this.sign = true; this.next = this.t + wait + 0.4; }
      else if (this.t + wait < this.next - 9) this.next = this.t + wait + 2.2;
    };
    this.tape = new Tape(audio, this.program);
    this.index = -1;
    this.t = 0;
    this.next = Infinity;
    this.slots = new Map();
    this.exitAt = -Infinity;
    this.volume = 0;
    this.voiceUntil = 0;
    this.turns = 0;
    this.door = false;
    this.done = new Set();
    this.news = [];
    audio.off.push(G.on('enterVehicle', (e) => this.enter(e?.vehicle ?? G.player?.vehicle)));
    audio.off.push(G.on('exitVehicle', (e) => this.exit(e?.vehicle)));
    for (const type of ['start', 'load', 'newGame']) audio.off.push(G.on(type, () => { this.done = new Set(G.state?.done ?? []); this.news.length = 0; this.wish = null; }));
    audio.off.push(G.on('radio:set', (e) => {
      const id = typeof e === 'string' || typeof e === 'number' ? e : e?.id ?? e?.station ?? -1;
      if (this.inside || this.car) this.select(id ?? -1, this.inside ?? this.car, true);
      else this.wish = id ?? -1; // picked on the phone, on foot: for the next car
    }));
  }

  get now() {
    return { station: RADIO[this.index] ?? null, ...this.music.now };
  }

  enter(v) {
    if (!v || v.id === 'bicycle' || this.inside === v) return;
    this.inside = this.car = v;
    this.door = false;
    this.select(this.wish ?? valid(v.radioStation), v, false);
    this.wish = null;
  }

  exit(v = this.car, open) {
    if (!v || v !== this.car) return;
    this.inside = null;
    this.exitAt = this.t;
    this.door = open ?? true;
  }

  select(index, v = this.inside ?? this.car, manual = true) {
    const n = typeof index === 'string' ? RADIO.findIndex((s) => s.id === index) : valid(index);
    if (v) v.radioStation = n;
    if (v && v !== this.car) return n;
    if (this.index === n) return n;
    if (manual) {
      this.a.play('ui_move', { bus: 'ui', volume: 0.3, priority: 6 });
      G.ui?.notify?.(n < 0 ? 'Radio off' : `${RADIO[n].freq} · ${RADIO[n].name}`, { title: 'Radio', seconds: 2 });
    }
    this.index = n;
    this.music.station(RADIO[n]?.own ? null : RADIO[n]?.id ?? null);
    this.next = n < 0 || RADIO[n].own ? Infinity : this.t + 1.1;
    this.turns = 0;
    this.voiceUntil = 0;
    return n;
  }

  cycle(dir = 1, v = G.player?.vehicle ?? this.inside) {
    if (!v) return -1;
    return this.select(((valid(v.radioStation) + 1 + dir) % (RADIO.length + 1) + RADIO.length + 1) % (RADIO.length + 1) - 1, v);
  }

  format(text) {
    const hour = G.sky?.hour ?? 12;
    const values = { weather: t(G.sky?.weather ?? 'fair'), time: timeOf(G.sky), hour: String(Math.floor(hour)), station: RADIO[this.index]?.name ?? '', dj: RADIO[this.index]?.dj ?? '' };
    return text.replace(/\{\{?(weather|time|hour|station|dj)\}\}?|%(weather|time|hour|station|dj)%/gi, (_, a, b) => values[(a ?? b).toLowerCase()]);
  }

  storyLine(s, id) {
    const entry = s.story?.[id];
    if (!entry) return null;
    if (typeof entry === 'string') return entry;
    return G.state?.flags?.[entry.flag] ? entry.yes : entry.no;
  }

  headlines(s, next) {
    if (this.news.length) {
      const id = this.news.shift();
      const m = G.missions?.list?.find?.((m) => m.id === id);
      if (m?.radioNews) return m.radioNews;
      const story = this.storyLine(s, id) ?? s.news.find((n) => n.mission === id)?.text;
      if (story) return story;
      const lines = [
        'From Ataevler: after a busy spell, things around the neighbourhood are getting back to normal.',
        'A local update: it has been a busy day around Ataevler. We\'ll have more from the neighbourhood as it comes in.',
      ];
      return lines[this.done.size % lines.length];
    }
    if (this.done.size && next % 5 === 4 && s.story) {
      const done = G.state?.done ?? [...this.done];
      for (let k = done.length - 1; k >= 0; k--) {
        const line = this.storyLine(s, done[k]);
        if (line) return line;
      }
    }
    const d = G.sky?.date ?? new Date(G.state?.date ?? Date.UTC(2024, 4, 11));
    const date = d instanceof Date && Number.isFinite(+d) ? d.toISOString().slice(0, 10) : '2024-05-11';
    const items = s.news.filter((n) => (!n.after || date >= n.after) && (!n.before || date <= n.before) && (!n.mission || this.done.has(n.mission)) && (!n.flag || G.state?.flags?.[n.flag]));
    return items.length ? items[Math.max(0, items.length - 1 - next % Math.min(8, items.length))].text : 'Local headlines at the top of the hour. It\'s {time}, and outside it\'s {weather}.';
  }

  talk(s) {
    const i = this.slots.get(s.id) ?? 0;
    this.slots.set(s.id, i + 1);
    const slot = this.turns++;
    const kind = slot === 0 || this.sign ? 'idents' : this.news.length || slot % 4 === 3 ? 'news' : slot % 4 === 2 ? 'ads' : 'talk';
    this.sign = false;
    const w = G.sky?.weather;
    const warn = kind === 'talk' && s.weather?.[w]?.length && (s.id === 'trafik' || i % 2 === 0) ? s.weather[w] : null;
    const list = warn ?? s[kind];
    const raw = kind === 'news' ? this.headlines(s, i) : list[i % list.length];
    // Told first, filled in after: the hour and the weather are in no dictionary.
    const text = told(this.format(t(raw)));
    const sec = clamp(1.45 + text.length * 0.046, 2.5, 10);
    if (G.settings?.subtitles !== false && G.ui?.subtitle) G.ui.subtitle(s.dj, text, sec);
    else if (G.settings?.subtitles !== false) G.ui?.notify?.(text, { title: s.name, seconds: sec });
    this.voiceUntil = this.t + sec;
    this.next = this.t + (s.id === 'trafik' ? 28 : 41) + i % 7;
  }

  update(dt) {
    this.t += dt;
    const v = G.player?.vehicle;
    if (v && this.inside !== v) this.enter(v);
    if (!v && this.inside) this.exit(this.inside);
    if (this.car?.gone && !this.inside) {
      this.car = null;
      this.select(-1, null, false);
    }
    if (this.inside && G.input?.hit?.('radio')) this.cycle();
    // The mouse wheel turns the knob both ways, one station at a time however the wheel stutters.
    else if (this.inside && G.input?.turn && G.mode === 'play' && !G.paused && G.player.free && this.t > (this.knob ?? 0)) {
      this.knob = this.t + 0.28;
      this.cycle(Math.sign(G.input.turn));
    }
    if (this.car && valid(this.car.radioStation) !== this.index) this.select(this.car.radioStation, this.car, false);
    const done = G.state?.done ?? [];
    if (!this.sawState) {
      this.done = new Set(done);
      this.sawState = true;
    } else {
      for (const id of done) if (!this.done.has(id)) this.news.push(id);
      if (this.news.length > 6) this.news.splice(0, this.news.length - 6);
      this.done = new Set(done);
    }
    const car = this.car;
    let volume = this.index >= 0 ? 0.62 : 0;
    let pan = 0, cutoff = 7800, dist = 0;
    if (car && this.inside && this.index >= 0) {
      if (car.bike) {
        volume = 0.58;
        cutoff = 9000;
      } else if (this.a.inCabin()) {
        // Inside closed car cabin (driver's seat view 2): full, clear interior stereo.
        volume = 0.72;
        cutoff = 15000;
      } else {
        // The camera floats behind the car, the ears stay at the wheel: only a breath of glass between.
        volume = 0.64;
        cutoff = 10500;
      }
    } else if (car && !this.inside) {
      const pos = car.pos;
      const angle = car.heading ?? 0;
      const doorAt = pos && { x: pos.x + Math.cos(angle) * (car.spec?.width ?? 1.7) * 0.5, y: (pos.y ?? 0) + 0.6, z: pos.z - Math.sin(angle) * 0.85 };
      const s = this.a.spatial(doorAt);
      const open = Math.max(car.doors?.fl?.a ?? 0, car.doors?.fr?.a ?? 0) > 0.25 || (this.door && this.t - this.exitAt < 1.2);
      pan = s.pan;
      dist = s.d;
      cutoff = Math.min(s.cut, open ? 6000 : 1100);
      volume *= s.gain * (open ? 0.62 : 0.2) * (1 - clamp((dist - 16) / 36, 0, 1));
    }
    if (G.mode === 'title') volume = 0;
    this.volume = volume;
    const t = this.a.ctx.currentTime;
    this.loc.gain.setTargetAtTime(volume, t, 0.14);
    this.cut.frequency.setTargetAtTime(cutoff, t, 0.11);
    this.pan.pan.setTargetAtTime(pan, t, 0.13);
    this.program.gain.setTargetAtTime(this.t < this.voiceUntil ? 0.7 : 1, t, 0.11);
    if (volume > 0.12 && !this.tape.is(this.index) && dist <= 9 && this.t >= this.next && !this.a.ducking && RADIO[this.index]) this.talk(RADIO[this.index]);
    this.tape.update(this.tape.is(this.index) && volume > 0.01 && !G.paused && !document.hidden);
    this.music.tick();
  }

  dispose() {
    this.music.station(null);
    this.tape.stop();
  }
}
