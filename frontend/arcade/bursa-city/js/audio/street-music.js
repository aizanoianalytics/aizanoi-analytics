import { G, clamp } from '../core/g.js';
import { behind, fall } from './room.js';

// Whose little radio plays what: [place, station by day, station after nine].
const SPOTS = [
  ['teahouse', 'kestane', 'gece'], ['cali_tea', 'dag', 'kestane'], ['yaylacik_tea', 'dag', 'dag'], ['hurriyet_tea', 'kestane', 'kestane'],
  ['ihsaniye_kebab', 'dag', 'kestane'], ['garage', 'kaset', null], ['cali_garage', 'rock', null], ['karaman_garage', 'kaset', null], ['konak_garage', 'rock', null],
  ['phoneshop', 'pop', 'pop'], ['bakery', 'pop', null], ['ucevler_bakery', 'trafik', null], ['old_market', 'pop', null], ['ihsaniye_barber', 'carsi', null],
];
const CARS = ['kaset', 'kestane', 'rock', 'pop', 'dag'];
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Which car of the street drives with its windows down and the music up: always the same ones. */
export function boombox(v) {
  const n = Math.abs(Math.round((v.mass ?? 1200) + (v.serial ?? v.uid ?? 0) * 37 + String(v.plate ?? v.id).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)));
  return n % 7 === 0 ? CARS[n % CARS.length] : null;
}

/** One loudspeaker for the whole street: the radio of the tea house one passes, or of the car that rolls by. */
export class StreetMusic {
  constructor(audio) {
    this.a = audio;
    const ctx = audio.ctx;
    this.gain = audio.node(0);
    this.low = ctx.createBiquadFilter();
    this.low.type = 'lowpass';
    this.high = ctx.createBiquadFilter();
    this.high.type = 'highpass';
    this.pan = ctx.createStereoPanner();
    this.gain.connect(this.high).connect(this.low).connect(this.pan).connect(audio.duck.radio);
    this.pan.connect(audio.live);
    this.source = null;
    this.at = 0;
    this.music = null;
  }

  pick(p, hour) {
    const s = this.source;
    if (s?.car && !s.car.gone && s.car.driver && flat(s.car.pos, p) < 52) return s;
    let best = null, near = s && !s.car ? 44 : 36;
    if (hour >= 8 && hour < 23) for (const [key, day, late] of SPOTS) {
      const at = G.places?.[key], station = hour < 21 ? day : late;
      if (!at || !station) continue;
      const d = flat(at, p);
      if (d < near) { near = d; best = s?.key === key ? s : { key, at, station }; }
    }
    if (best) return best;
    for (const v of G.vehicles?.list ?? []) {
      if (!v.driver || v.driver === G.player || v.siren || v.bike || !v.engine?.on || flat(v.pos, p) > 34 || !['car', 'van', undefined].includes(v.spec?.class)) continue;
      const station = boombox(v);
      if (station) return { car: v, at: v.pos, station };
    }
    return null;
  }

  update(dt) {
    this.at += dt;
    const p = G.player?.pos, t = this.a.ctx.currentTime, own = this.a.radio;
    if (this.at > 0.4) {
      this.at = 0;
      // One's own radio wins, and so does the score of a mission.
      const quiet = !p || G.mode !== 'play' || G.covered || G.transit?.ride?.inside || (own.inside && own.index >= 0) || own.volume > 0.05 || this.a.nextTheme;
      const s = quiet ? null : this.pick(p, G.sky?.hour ?? 12);
      if (s !== this.source) {
        this.source = s;
        this.gone = t;
        if (s) {
          this.music ??= this.a.makeMusic(this.gain);
          this.music.station(null);
          this.music.station(s.station);
          this.low.frequency.setTargetAtTime(s.car ? 620 : 3400, t, 0.02);
          this.high.frequency.setTargetAtTime(s.car ? 40 : 320, t, 0.02);
        } else this.gain.gain.setTargetAtTime(0, t, 0.35);
      }
      if (s) this.wall = this.a.space.shut({ x: s.at.x, y: (s.at.y ?? p.y) + 1.5, z: s.at.z });
    }
    const s = this.source;
    if (s && p) {
      const at = s.car ? s.car.pos : s.at, where = this.a.spatial({ x: at.x, y: p.y, z: at.z }), b = behind(this.wall ?? 0, s.car ? 620 : 3400), cabin = this.a.inCabin() ? 0.4 : 1;
      this.gain.gain.setTargetAtTime((s.car ? 0.62 : 0.4) * fall(where.d) * b.gain * cabin * clamp((52 - where.d) / 12, 0, 1), t, 0.12);
      this.low.frequency.setTargetAtTime(b.cut, t, 0.15);
      this.pan.pan.setTargetAtTime(where.pan, t, 0.08);
      this.music.tick();
    } else if (this.music && t - this.gone > 2.2) {
      if (this.music.now.title) this.music.station(null);
      this.music.tick();
    }
  }
}
