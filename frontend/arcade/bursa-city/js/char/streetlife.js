/**
 * What the passers-by have to do in the street: they come out of a house and go into another, to the shops, the metro, the
 * school, the mosque; look into windows, walk two and three together, greet each other, take cover from the rain, keep away
 * from a gun, and remember for a while who was kind or rude to them. The rules are in purpose.js and steer.js.
 */
import { isMatch } from '../game/matchrules.js';
import { G, clamp, damp, dampAngle, dist2, hash, pick, rnd, wrap } from '../core/g.js';
import { shield } from '../game/encounters/scene.js';
import { REASONS, company, reason, regard } from './purpose.js';
import { abreast, avoid, keepUp } from './steer.js';

const CELL = 40;
const key = (x, z) => Math.floor((x + 8000) / CELL) * 4096 + Math.floor((z + 8000) / CELL);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const way = { x: 0, z: 0, scale: 1 };

/** Where things are, by sort and by cell. */
class Places {
  constructor(w) {
    this.map = new Map();
    const add = (k, p) => {
      const list = this.map.get(k) ?? this.map.set(k, new Map()).get(k);
      const c = key(p.x, p.z);
      (list.get(c) ?? list.set(c, []).get(c)).push(p);
    };
    for (const d of w.doors ?? []) add('door', { k: 'door', x: d.x, z: d.z, y: d.y, heading: d.heading });
    for (const s of w.shops ?? []) {
      if (s.shut) continue;
      const [fx, fz] = [Math.sin(s.heading), Math.cos(s.heading)];
      const side = s.door ?? 0;
      // The window beside the door.
      const pane = side > 0 ? side - s.w * 0.36 : side + s.w * 0.36;
      add('shop', { k: 'shop', x: s.x + fz * side, z: s.z - fx * side, y: s.y, heading: s.heading, pane: { x: s.x + fz * pane, z: s.z - fx * pane } });
    }
    for (const s of w.stations ?? []) add('station', { k: 'station', x: s.x, z: s.z });
    for (const m of w.mosques ?? []) add('mosque', { k: 'mosque', x: m.court.x, z: m.court.z });
    for (const [id, k] of [['market', 'market'], ['old_market', 'market'], ['covered_market', 'market'], ['school', 'school'], ['bursa_stadium', 'stadium']]) {
      const p = G.places?.[id];
      if (p) add(k, { k, x: p.x, z: p.z });
    }
  }
  /** One of a sort between `lo` and `hi` metres away, any of them with the same chance; `ok` may turn them down. */
  one(k, x, z, lo, hi, ok = null) {
    const map = this.map.get(k);
    if (!map) return null;
    let best = null;
    let n = 0;
    for (let i = Math.floor((x - hi + 8000) / CELL); i <= Math.floor((x + hi + 8000) / CELL); i++)
      for (let j = Math.floor((z - hi + 8000) / CELL); j <= Math.floor((z + hi + 8000) / CELL); j++)
        for (const p of map.get(i * 4096 + j) ?? []) {
          const d = dist2(p.x, p.z, x, z);
          if (d < lo * lo || d > hi * hi || (ok && !ok(p))) continue;
          if (Math.random() * ++n < 1) best = p;
        }
    return best;
  }
}

/** Can one step out of this door and stand before it? Asked once. */
export function open(p) {
  if (p.open !== undefined) return p.open;
  const w = G.world;
  const [fx, fz] = [Math.sin(p.heading), Math.cos(p.heading)];
  const x = p.x + fx * 1.35;
  const z = p.z + fz * 1.35;
  const y = w.height(x, z, p.y + 0.8);
  const s = w.surface(x, z);
  p.out = { x, z, y };
  return (p.open = s !== 0 && s !== 10 && Math.abs(y - p.y) < 0.9 && !G.nav.blocked(x, z, y, 0.3) && w.solid.ray(p.x + fx * 0.25, y + 0.9, p.z + fz * 0.25, fx, fz, 1.2) >= 1.15);
}

export class StreetLife {
  constructor(peds) {
    this.peds = peds;
    this.minds = new WeakMap();
    this.off = [
      G.on('pedHit', ({ ped, by }) => by === G.player && this.feel(ped, -3, 16)),
      G.on('bumped', ({ ped }) => this.feel(ped, -1)),
      G.on('helped', () => this.feel(null, 2, 18)),
      G.on('tipped', ({ ped }) => this.feel(ped, 2)),
    ];
  }
  get places() {
    return (this.where ??= new Places(G.world));
  }

  /** What sort of day it is. */
  day() {
    const { sky } = G;
    if (this.today && G.time - this.today.at < 5) return this.today;
    const weekday = sky.date?.getUTCDay?.() ?? 2;
    return (this.today = { at: G.time, hour: sky.hour, weekday, weekend: weekday === 0 || weekday === 6, month: sky.date?.getUTCMonth?.() ?? 3, match: !!sky.date && isMatch(sky.date) });
  }

  // ---- reasons ----------------------------------------------------------------------------------------------------
  /** A newcomer of the crowd gets something to do, and maybe somebody to do it with. */
  begin(ped, alone = false) {
    const { x, z } = ped.pos;
    const why = reason(ped.who, this.day(), (k, far) => !!this.places.one(k, x, z, 0, far));
    this.give(ped, why);
    const r = REASONS[why];
    if (alone || Math.random() > r.with || this.peds.crowd.length >= this.peds.target + 4) return;
    const other = company(ped.who, why);
    this.mate(ped, other.model, other.kid, 0);
    if (Math.random() < (other.kid ? 0.35 : 0.14)) {
      const third = company(ped.who, why);
      this.mate(ped, third.model, third.kid, 1);
    }
  }
  give(ped, why) {
    const r = REASONS[why];
    ped.trip = { why, tries: 0, place: null, legs: 0 };
    ped.step = r.pace * (ped.texts ? 0.8 : 1);
    if (why === 'jog') ped.texts = false;
  }
  mate(lead, model, kid, slot) {
    const a = abreast(slot, false);
    const s = Math.sin(lead.heading);
    const c = Math.cos(lead.heading);
    const x = lead.pos.x - c * a[0] - s * a[1];
    const z = lead.pos.z + s * a[0] - c * a[1];
    if (G.nav.blocked(x, z, lead.pos.y, 0.3) || G.world.surface(x, z) === 0) return null;
    // Not the twin of somebody who stands right there.
    if (this.peds.crowd.some((q) => q.who === model && dist2(q.pos.x, q.pos.z, x, z) < 150)) {
      const rest = [...this.peds.crowd];
      model = ['m_young', 'f_young', 'm_adult2', 'f_adult', 'm_hoodie', 'f_young2', 'm_young2', 'f_scarf2', 'm_adult', 'f_scarf'].find((k) => (k[0] === model[0] || !kid) && !rest.some((q) => q.who === k && dist2(q.pos.x, q.pos.z, x, z) < 150)) ?? model;
    }
    const p = this.peds.person(x, z, lead.pos.y, { heading: lead.heading, ...(kid ? { scale: rnd(0.68, 0.8) } : {}) }, model);
    p.texts = false;
    if (kid) {
      shield(p);
      p.pace = lead.pace;
    }
    lead.texts = false;
    (lead.mates ??= []).push(p);
    p.trip = null;
    this.along(p, lead, slot);
    return p;
  }
  along(p, lead, slot) {
    p.lead = lead;
    p.life = () => {
      if (!this.leads(lead)) return void this.leftAlone(p);
      p.set_({ kind: 'beside', with: lead, slot, back: 0.1, side: 0, look: 0 });
    };
  }
  leads(lead) {
    return !lead.gone && lead.health > 0 && !lead.vehicle && !lead.fear && lead.state !== 'ragdoll' && lead.ambient;
  }
  leftAlone(p) {
    p.lead = null;
    if (p.order?.kind === 'beside') p.set_(null);
    this.give(p, 'home');
    this.peds.stroll(p);
  }

  /** One frame of walking beside somebody. */
  beside(p, o, dt) {
    const lead = o.with;
    if (!this.leads(lead) || p.fear) return this.leftAlone(p);
    const s = Math.sin(lead.heading);
    const c = Math.cos(lead.heading);
    if ((o.look -= dt) <= 0) {
      o.look = 0.3;
      const [r, b] = abreast(o.slot, false);
      const x = lead.pos.x - c * r - s * b;
      const z = lead.pos.z + s * r - c * b;
      const w = G.world;
      o.narrow = G.nav.blocked(x, z, lead.pos.y, 0.34) || (w.surface(x, z) === 0 && w.surface(lead.pos.x, lead.pos.z) !== 0);
    }
    const [right, back] = abreast(o.slot, o.narrow);
    o.side = damp(o.side, right, 2.2, dt);
    o.back = damp(o.back, back, 2.2, dt);
    const dx = lead.pos.x - c * o.side - s * o.back - p.pos.x;
    const dz = lead.pos.z + s * o.side - c * o.back - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 4.5 || (o.lost && d > 1.8)) {
      // Lost him round a corner: the ordinary way, at a trot.
      o.lost = true;
      o.to = { x: lead.pos.x - s * 1.1, z: lead.pos.z - c * 1.1, y: lead.pos.y };
      o.next ??= G.time + 1;
      o.stop = 1;
      if (p.go(o, dt, d > 9 ? 2.9 : 1.9)) o.way = null;
      return;
    }
    o.lost = false;
    o.way = null;
    if (lead.speed < 0.12) {
      p.want = 0;
      if (d > 0.45) {
        p.heading = dampAngle(p.heading, Math.atan2(dx, dz), 5, dt);
        p.want = clamp(d, 0.4, 1);
      } else if (lead.chat) p.face(lead.pos.x, lead.pos.z, dt, 4);
      else p.heading = dampAngle(p.heading, lead.heading, 3, dt);
      return;
    }
    const k = keepUp(dx * s + dz * c, dz * s - dx * c, lead.speed);
    let h = lead.heading + k.turn;
    if (p.near?.length > 1) {
      const me = (p.walks ??= { x: 0, z: 0, side: 0, until: 0 });
      me.x = p.pos.x;
      me.z = p.pos.z;
      avoid(me, Math.sin(h), Math.cos(h), k.speed, p.near, G.time, way, lead);
      h = Math.atan2(way.x, way.z);
    }
    p.heading = dampAngle(p.heading, h, 7, dt);
    p.want = k.speed;
    // Now and then a word on the way.
    if (G.time > (p.chatAt ?? 0)) {
      p.chatAt = G.time + rnd(5, 14);
      p.lookAt(lead);
      p.watchUntil = G.time + rnd(1.2, 2.6);
      if (Math.random() < 0.6) {
        lead.lookAt(p);
        lead.watchUntil = p.watchUntil;
      }
    }
  }

  /** The next piece of the way for one who has nothing to do. True if there is something. */
  next(ped) {
    const t = ped.trip;
    if (!t || ped.lead) return false;
    const { x, y, z } = ped.pos;
    if (this.cover(ped, t)) return true;
    if (t.place) {
      const goal = t.goal;
      if (dist2(x, z, goal.x, goal.z) < 5) return this.arrive(ped, t);
      if (++t.tries > 2) {
        t.place = null;
        t.why = 'stroll';
        return false;
      }
      return this.walk(ped, goal);
    }
    const r = REASONS[t.why];
    if (!r.to || t.legs++ > 3 || G.nav.deck(ped.pos)) return false;
    // Not the house next door: one wants to be seen walking.
    const place = this.places.one(r.to, x, z, r.to === 'door' || r.to === 'shop' ? 24 : 0, r.far, (p) => (p.k !== 'door' && p.k !== 'shop') || open(p));
    if (!place) return void (t.why = 'stroll') ?? false;
    const goal = this.goal(place);
    if (!goal || !G.nav.wayTo({ x, y, z }, goal)) return false;
    t.place = place;
    t.goal = goal;
    t.tries = 0;
    return this.walk(ped, goal);
  }
  walk(ped, goal) {
    ped.idler = false;
    void ped.walkTo(goal.x, goal.z, { y: goal.y, speed: 1.35 * ped.pace * (ped.step ?? 1) });
    return true;
  }
  goal(place) {
    if (place.out) return place.out;
    // Spread over the square before it, not all on one stone.
    for (let i = 0; i < 5; i++) {
      const p = G.nav.pavement(place.x + rnd(-11, 11), place.z + rnd(-11, 11), 14);
      if (p && !G.nav.verge(p.x, p.z)) return p;
    }
    return null;
  }

  arrive(ped, t) {
    const { place } = t;
    t.place = null;
    const day = this.day();
    if (place.k === 'door') {
      this.indoors(ped, place);
      return true;
    }
    if (place.k === 'shop') {
      const open_ = day.hour > 8.5 && day.hour < 21;
      if (open_ && Math.random() < 0.4) {
        this.indoors(ped, place);
        return true;
      }
      // At the window.
      const p = place.pane;
      const [fx, fz] = [Math.sin(place.heading), Math.cos(place.heading)];
      const at = { x: p.x + fx * 1.05, z: p.z + fz * 1.05 };
      const looks = () => {
        if (ped.gone || ped.fear || ped.order) return;
        ped.pause = G.time + rnd(5, 15);
        ped.glass = { x: p.x, y: ped.pos.y, z: p.z };
        ped.doing = 'window';
      };
      if (!G.nav.blocked(at.x, at.z, ped.pos.y, 0.3) && ped.free(at)) void ped.walkTo(at.x, at.z, { stop: 0.25 }).then(looks);
      else looks();
      t.legs = 0;
      if (Math.random() < 0.3) t.why = 'home';
      return true;
    }
    // Before a mosque, a school or a station one stands for a while, and is gone when nobody looks.
    ped.pause = G.time + rnd(9, 30);
    ped.idler = place.k !== 'market';
    if (ped.mates?.some((m) => !m.gone)) this.talk(ped, ped.mates.find((m) => !m.gone));
    else void ped.play(pick(['idle_fold', 'idle']), { loop: true });
    if (place.k === 'market' && Math.random() < 0.7) t.legs = 0;
    else t.why = day.hour > 14 ? 'home' : 'stroll';
    return true;
  }

  /** Two who stand and talk, one of them out of the crowd that goes by. */
  talk(a, b) {
    a.chat = b.chat = true;
    a.lookAt(b);
    b.lookAt(a);
    void a.body.play('talk', { loop: true, fade: 0.4 });
    void b.body.play('listen', { loop: true, fade: 0.4 });
  }

  // ---- in and out of the houses -----------------------------------------------------------------------------------
  /** Through a door, without the wall pushing back. `inside`: metres behind the door to begin at, or to end. */
  through(ped, place, out, then) {
    const [fx, fz] = [Math.sin(place.heading), Math.cos(place.heading)];
    const dir = out ? 1 : -1;
    let at = (ped.pos.x - place.x) * fx + (ped.pos.z - place.z) * fz;
    const goal = out ? 1.35 : -0.55;
    let side = (ped.pos.x - place.x) * fz - (ped.pos.z - place.z) * fx;
    const turn = out ? place.heading : place.heading + Math.PI;
    ped.seated = { stands: true, heading: place.heading, ahead: 0, door: true };
    ped.life = (dt) => {
      ped.heading = dampAngle(ped.heading, turn, 7, dt);
      if (Math.abs(wrap(turn - ped.heading)) > 0.7) return;
      ped.want = 1.05;
      at += dir * Math.min(1.05, ped.speed + 0.1) * dt;
      side = damp(side, 0, 5, dt);
      ped.pos.x = place.x + fx * at + fz * side;
      ped.pos.z = place.z + fz * at - fx * side;
      ped.pos.y = damp(ped.pos.y, G.world.height(place.x + fx * Math.max(at, 0.2), place.z + fz * Math.max(at, 0.2), ped.pos.y + 0.6), 14, dt);
      if ((goal - at) * dir > 0) return;
      ped.seated = null;
      then();
    };
  }
  indoors(ped, place) {
    const mates = ped.mates?.filter((m) => !m.gone && m.lead === ped) ?? [];
    ped.pause = 0;
    this.through(ped, place, false, () => ped.remove());
    mates.forEach((m, i) => {
      m.lead = null;
      m.life = null;
      m.set_(null);
      void m.wait(0.7 + i * 0.8).then(() => {
        if (m.gone) return;
        if (m.fear || m.state !== 'foot') return this.leftAlone(m);
        void m.walkTo(place.out.x, place.out.z, { stop: 0.4 }).then((ok) => {
          if (m.gone) return;
          if (ok && !m.fear) this.through(m, place, false, () => m.remove());
          else this.leftAlone(m);
        });
        m.life = () => this.leftAlone(m);
      });
    });
  }
  /** Somebody comes out of a house or a shop near the player: nobody has to appear out of nothing. */
  emerge(x, z, lo, hi) {
    const { hour } = this.day();
    const place = this.places.one(Math.random() < 0.3 && hour > 9 && hour < 21 ? 'shop' : 'door', x, z, lo, hi, open);
    if (!place || (place.used ?? -99) > G.time - 25 || this.peds.throng(place.out)) return null;
    place.used = G.time;
    const [fx, fz] = [Math.sin(place.heading), Math.cos(place.heading)];
    const ped = this.peds.person(place.x - fx * 0.5, place.z - fz * 0.5, place.out.y, { heading: place.heading });
    this.through(ped, place, true, () => {
      this.begin(ped, true);
      if (ped.trip.why === 'home') this.give(ped, 'stroll');
      this.peds.stroll(ped);
    });
    return ped;
  }

  // ---- weather ----------------------------------------------------------------------------------------------------
  /** Without an umbrella: under the next doorway until it is over, or home at a run. */
  cover(ped, t) {
    const { rain } = G.sky.now;
    if (t.dry && G.time < t.dry && rain > 0.08) {
      ped.pause = G.time + 2;
      ped.doing = 'shelter';
      return true;
    }
    if (rain < 0.2 || ped.body.brolly) return false;
    if (t.wet) return false;
    t.wet = true;
    ped.step = 1.95;
    const { x, z } = ped.pos;
    const place = hash(ped.uid * 3) < 0.6 && this.places.one(Math.random() < 0.6 ? 'shop' : 'door', x, z, 0, 45, (p) => open(p) && !(p.full > G.time));
    if (!place) return false;
    place.full = G.time + 60;
    const s = hash(ped.uid) < 0.5 ? 0.7 : -0.7;
    const [fx, fz] = [Math.sin(place.heading), Math.cos(place.heading)];
    void ped.walkTo(place.x + fx * 0.75 + fz * s, place.z + fz * 0.75 - fx * s, { speed: 2.7, stop: 0.3 }).then((ok) => {
      if (!ok || ped.gone || ped.fear) return;
      t.dry = G.time + rnd(50, 120);
      ped.pause = G.time + 2;
      ped.glass = { x: place.x + fx * 9, y: ped.pos.y, z: place.z + fz * 9 };
      ped.doing = 'shelter';
      ped.step = 1.2;
    });
    return true;
  }

  // ---- one another, and the player ----------------------------------------------------------------------------------
  feel(ped, score, around = 0) {
    const one = (p, k) => {
      const m = this.minds.get(p);
      const now = regard(m, G.time);
      this.minds.set(p, { score: clamp(now + k, -4, 4), at: G.time });
    };
    if (ped && !ped.gone) one(ped, score);
    if (!around || !G.player) return;
    for (const p of this.peds.crowd) if (p !== ped && dist2(p.pos.x, p.pos.z, G.player.pos.x, G.player.pos.z) < around * around) one(p, score * 0.7);
  }
  /** Does he remember the player: below 0 as a brute, above 0 as a good soul. */
  opinion(ped) {
    return regard(this.minds.get(ped), G.time);
  }

  /** How much there is to look at in the one who comes by: 0.3 of the people turn their heads for an ordinary walker. */
  interest(me) {
    let k = 0.3;
    if (me.speed > 4.4) k += 0.35;
    if (me.health < 40) k += 0.45;
    if (this.armed(me)) k += 0.5;
    if (!me.onGround || me.over) k += 0.4;
    return k;
  }
  armed() {
    return G.combat?.armed ?? (!!G.combat && !/^(fists|phone|camera)$/.test(G.combat.weapon));
  }

  /** Twice a second: greetings, and a wide berth round somebody with a gun in his hand. */
  tick() {
    const me = G.player;
    const wet = G.sky.now.rain > 0.25;
    const gun = me && !me.vehicle && me.health > 0 && G.mode === 'play' && !G.encounters?.close && this.armed(me);
    for (const p of this.peds.crowd) {
      if (p.gone || p.seated || p.fear || p.vehicle || p.state !== 'foot' || p.health <= 0 || p.scene) continue;
      // Caught by the rain in the middle of the way.
      if (wet && p.trip && !p.trip.wet && !p.lead && !p.body.brolly && p.order?.kind === 'walk' && !p.kerb && Math.random() < 0.12 && G.world.surface(p.pos.x, p.pos.z) !== 0) {
        this.cover(p, p.trip);
        continue;
      }
      if (!p.near?.length) continue;
      if (gun && !p.lawOfficer && G.time > (p.wary ?? 0) && !G.combat.fights.has(p) && p.order?.kind !== 'yield') {
        const d = flat(p.pos, me.pos);
        const sees = Math.cos(Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z) - p.heading) > 0.1;
        if (d < 10 && (sees || d < 3) && Math.abs(p.pos.y - me.pos.y) < 3) {
          p.wary = G.time + rnd(9, 16);
          this.backAway(p, me);
          continue;
        }
      }
      if (p.greets > G.time || p.speed < 0.6 || p.body.over || p.trip?.why === 'jog') continue;
      for (const o of p.near) {
        if (o === me || o.gone || o.seated || o.vehicle || o.state !== 'foot' || o.greets > G.time || o === p.lead || o.lead === p || o.lead && o.lead === p.lead || o.speed < 0.3 || o.body.over) continue;
        const dx = o.pos.x - p.pos.x;
        const dz = o.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1 || d > 3.6 || (dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d < 0.6 || (dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) / d > -0.6) continue;
        p.greets = o.greets = G.time + rnd(12, 30);
        if (Math.random() > 0.2) break;
        this.meet(p, o);
        break;
      }
    }
  }
  /** Neighbours: a nod, a hand on the heart, or a chat in the middle of the pavement. */
  meet(p, o) {
    p.lookAt(o);
    o.lookAt(p);
    p.watchUntil = o.watchUntil = G.time + 2.2;
    const chat = Math.random() < 0.3 && !p.lead && !o.lead && !p.mates && !o.mates && G.world.surface(p.pos.x, p.pos.z) !== 0 && G.world.surface(o.pos.x, o.pos.z) !== 0;
    void p.play(Math.random() < 0.5 ? 'wave' : 'yes', { loop: false, full: false });
    void p.wait(0.35).then(() => !o.gone && o.state === 'foot' && o.play('yes', { loop: false, full: false }));
    if (!chat) return;
    const until = G.time + rnd(9, 26);
    void p.wait(1.1).then(() => {
      if (p.gone || o.gone || p.fear || o.fear || p.order?.kind !== 'walk' || o.order?.kind !== 'walk' || flat(p.pos, o.pos) > 2.6) return;
      for (const q of [p, o]) {
        q.set_(null);
        q.pause = until;
        q.glass = (q === p ? o : p).pos;
      }
      this.talk(p, o);
      p.doing = o.doing = 'talk';
    });
  }
  backAway(p, me) {
    p.lookAt(me);
    p.watchUntil = G.time + 1.6;
    const u = hash(p.uid * 57);
    if (u < 0.25) return void p.bark('scared', 6);
    const a = Math.atan2(p.pos.x - me.pos.x, p.pos.z - me.pos.z);
    const to = G.nav.pavement(p.pos.x + Math.sin(a) * 17, p.pos.z + Math.cos(a) * 17, 12);
    if (!to) return;
    if (u < 0.5) p.bark('weapon', 6);
    p.pause = 0;
    p.lead = null;
    void p.walkTo(to.x, to.z, { y: to.y, speed: u > 0.8 ? 3.4 : 2.1 });
  }
}
