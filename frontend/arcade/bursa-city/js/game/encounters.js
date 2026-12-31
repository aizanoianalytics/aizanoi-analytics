/**
 * Things that happen in the street by themselves while one roams: at most one near the player at a time, none during a
 * mission, a job or with stars, and everything goes back to the street when it is over or left behind.
 */
import { G } from '../core/g.js';
import { Notice } from './encounters/notice.js';
import { Planner } from './encounters/schedule.js';
import { Over, Scene } from './encounters/scene.js';
import { way } from './encounters/places.js';
import street from './encounters/street.js';
import play from './encounters/play.js';
import trade from './encounters/trade.js';
import road from './encounters/road.js';
import feast from './encounters/feast.js';
import legends from './encounters/legends.js';

export const KINDS = [...street, ...play, ...trade, ...road, ...feast, ...legends];
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Encounters {
  constructor() {
    this.plan = new Planner(KINDS);
    this.scene = null;
    /** Things left lying about, animals that wander off, the pet that follows him. */
    this.left = [];
    this.hint = '';
    this.notice = new Notice();
    const hear = (r) => ({ at, by }) => {
      const s = this.scene;
      if (s && at && flat(at, s.at) < r) s.scare(by ?? at);
    };
    this.off = [
      G.on('shot', hear(45)), G.on('explosion', hear(60)),
      G.on('pedHit', ({ ped, by }) => {
        const s = ped?.scene;
        if (!s || s.over || s.onHit?.(ped, by)) return;
        s.scare(by);
      }),
      ...['newGame', 'load', 'switchChar', 'death', 'arrested', 'missionStart'].map((type) => G.on(type, () => this.clear(type !== 'missionStart'))),
      G.on('jobStart', () => this.clear()),
    ];
  }

  get memory() {
    const f = (G.state.flags.street ??= {});
    f.helped ??= 0;
    f.met ??= {};
    return f;
  }
  helped(id) {
    this.memory.helped++;
    this.memory.last = id;
    G.emit('helped', { id });
  }

  /** He is in the middle of it: passers-by keep their remarks to themselves. */
  get close() {
    const s = this.scene;
    return !!s?.met && s.far(s.focus?.pos ?? s.focus ?? s.at) < 12;
  }

  busy() {
    return G.mode !== 'play' || !!G.incident || !!G.missions?.active || !!G.missions?.undecided || !!G.activities?.active || !!G.fares?.on || !!G.dares?.on || !!G.leisure?.sat || G.police.level > 0 || !!G.police.booking || !!G.transit?.ride ||
      G.player.health <= 0 || !!G.shops?.active || !!G.cam?.still || !!G.phone?.shown;
  }
  context() {
    const p = G.player;
    const v = p.vehicle;
    const day = G.sky.date?.getUTCDay?.() ?? 2;
    return {
      hour: G.sky.hour, wet: Math.max(G.sky.wet ?? 0, G.sky.isRaining ? 1 : 0, G.sky.snow ?? 0), riding: !!v, bike: !!v?.bike, weekend: day === 0 || day === 6,
      eye: v?.pos ?? p.pos, way: way(), speed: Math.abs(v?.speed ?? p.speed ?? 0), bustle: G.peds.bustle ?? 1,
    };
  }

  /** Tries a few kinds until one finds its place. `id` for tests. */
  next(id) {
    const ctx = this.context();
    const no = [];
    for (let i = 0; i < (id ? 6 : 3); i++) {
      const k = id ? KINDS.find((q) => q.id === id) : KINDS.find((q) => q.id === this.plan.pick(ctx, no));
      if (!k) break;
      const place = k.place(ctx);
      if (place) return this.begin(k, place, ctx);
      if (!id) no.push(k.id);
    }
    this.plan.miss();
    return null;
  }
  begin(kind, place, ctx) {
    const s = (this.scene = new Scene(kind, place, this));
    s.ctx = ctx;
    this.plan.begin(kind.id);
    void (async () => {
      try {
        await kind.run(s, place);
      } catch (e) {
        if (!(e instanceof Over)) console.error(`street: ${kind.id}`, e);
      }
      s.close();
      if (s.met) this.memory.met[kind.id] = (this.memory.met[kind.id] ?? 0) + 1;
      if (this.scene === s) {
        this.scene = null;
        this.plan.end(s.met);
      }
    })();
    return s;
  }
  clear(all = false) {
    this.scene?.close();
    if (!all) return;
    for (const o of this.left.splice(0)) o.remove();
    this.pet = null;
    this.plan.reset();
  }

  /** What the key of interaction would do now. */
  offer(text) {
    this.want = text;
  }

  /** A car of a happening goes on as part of the traffic, or stands there until it is out of sight. */
  letGo(v) {
    v.keep = false;
    if (v.gone || v === G.player.vehicle) return;
    if (v.driver && v.driver !== G.player && !v.wrecked) {
      const ped = v.driver;
      G.traffic.enrol(v, '');
      v.ambient.driver = v.ambient.seated = ped;
      v.drive({ roam: true, start: G.world.nearestRoad(v.pos.x, v.pos.z), fromCurb: true });
    } else v.parked = true;
  }
  /** Stays until nobody looks. */
  leave(o) {
    o.until = G.time + 90;
    this.left.push(o);
  }
  tidy(dt) {
    for (let i = this.left.length - 1; i >= 0; i--) {
      const o = this.left[i];
      if (o.led) continue;
      o.update?.(dt);
      const d = flat(o.pos, G.player.pos);
      if (d < 70 && (d < 14 || G.time < o.until) && (d < 25 || G.peds.sees(o.pos))) continue;
      o.remove();
      this.left.splice(i, 1);
    }
  }

  update(dt) {
    const busy = this.busy();
    this.want = '';
    const s = this.scene;
    if (s) {
      s.update(dt);
      // A shop or the phone is no reason to break up; a mission, stars or a ride on the train are.
      const gone = G.missions?.active || G.activities?.active || (G.police.level > 0 && !s.kind.stars) || G.transit?.ride || G.player.health <= 0;
      const d = s.far(s.focus ?? s.at);
      const rained = s.kind.dry !== false && G.sky.isRaining && (G.sky.wet ?? 0) > 0.4;
      if (gone || rained || d > (s.reach ?? (G.player.vehicle ? 190 : 95)) || s.age > (s.kind.lasts ?? 260)) s.close();
    }
    this.pet?.tick(dt);
    if (this.pet?.gone) this.pet = null;
    this.tidy(dt);
    this.notice.update(dt, busy);
    const p = G.player;
    if (!this.paused && this.plan.tick(dt, { busy, moving: p.vehicle ? Math.abs(p.vehicle.speed) > 2 : p.speed > 0.5 })) this.next();
    if (this.want !== this.hint || (this.want && G.time > (this.shown ?? 0))) {
      const text = this.want;
      this.shown = G.time + 0.5;
      if (text || this.hint) G.ui.prompt(text ? G.input.label('interact') : null, text, 'interact');
      this.hint = text;
    }
  }
}

export function installEncounters() {
  return (G.encounters = new Encounters());
}
