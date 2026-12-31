/** Everybody in the streets: spawning, the crowd around the camera, reactions, and being hit by cars. */
import { nerve } from './temper.js';
import { G, clamp, dampAngle, dist2, hash, pick, pickWeighted, rnd } from '../core/g.js';
import { Crowd, fetchPeople, loadPeople } from './rig.js';
import { Nav } from './nav.js';
import { Chatter } from './chatter.js';
import { Held } from './held.js';
import { Ped } from './ped.js';
import { doorPoint } from './person.js';
import { Riders, busRiders } from './riders.js';
import { alight, lookOut, waitingPlaces } from './waiters.js';
import { dressUp, rainy } from './worn.js';
import { LEAP, startle } from '../game/feel.js';
import { Distant, TURN } from './distant.js';
import { StreetLife } from './streetlife.js';
import { Row } from '../core/row.js';

const OUT = 135;
/** So many wait for a train or bus even if the street is full already. */
const EXTRA = 8;
const SELLERS = ['m_shop', 'm_shop', 'm_old2', 'm_adult', 'm_adult2', 'm_young2', 'f_scarf', 'f_adult'];
const COUNT = { lowest: 14, low: 22, medium: 34, high: 56, ultra: 76 };
/** how busy the pavements are, per hour */
const HOURS = [0.12, 0.07, 0.05, 0.04, 0.05, 0.1, 0.25, 0.55, 0.8, 0.75, 0.8, 0.9, 1, 1, 0.95, 0.95, 1, 1, 1, 0.95, 0.85, 0.65, 0.42, 0.24];
const WHO = {
  m_young: 9, m_young2: 9, m_hoodie: 8, m_adult: 9, m_adult2: 9, m_worker: 4, m_suit: 4, m_old: 6, m_old2: 6,
  f_young: 9, f_young2: 9, f_adult: 10, f_scarf: 8, f_scarf2: 7, f_old: 7, f_suit: 5,
};
const OLD = /old/;
const MEN = ['Murat', 'Hakan', 'Emre', 'Ozan', 'Serkan', 'Yusuf', 'Ahmet', 'Cem', 'Volkan', 'Halil'];
const WOMEN = ['Elif', 'Ayşe', 'Merve', 'Zeynep', 'Hatice', 'Derya', 'Seda', 'Gül', 'Esra', 'Nurten'];

export class Peds {
  constructor() {
    this.list = [];
    this.crowd = [];
    /** Everybody, and the passers-by alone, from west to east. */
    this.row = new Row();
    this.crowdRow = new Row();
    this.clock = 0;
    this.hitWait = new WeakMap();
    this.chatter = new Chatter();
    this.street = new StreetLife(this);
    this.distant = new Distant(this);
    G.nav = new Nav(G.world);
    G.held = new Held();
    const scare = (r) => ({ at, by }) => this.scare(at, r, by, true);
    this.off = [
      G.on('shot', scare(48)),
      G.on('explosion', scare(70)),
      G.on('pedHit', ({ ped, by, power, part, vehicle }) => {
        if (!vehicle) ped?.jolt?.(by, power ?? 10, part);
        this.witness(ped, by);
      }),
      G.on('vehicleTheft', ({ vehicle }) => this.theft(vehicle)),
      G.on('crash', ({ at, power }) => power > 0.2 && this.gather(at)),
      G.on('horn', ({ vehicle }) => vehicle?.driver === G.player && this.honked(vehicle)),
    ];
  }
  static fetch() {
    return fetchPeople();
  }
  static load(progress) {
    return loadPeople(progress);
  }

  spawn(model, options = {}) {
    const ped = new Ped(typeof model === 'string' ? model : 'm_adult', options);
    this.list.push(ped);
    this.row.stale = this.row.other = true;
    return ped;
  }
  /** The same with those of the missions and the police. */
  everybody() {
    return this.row.sort(this.list);
  }
  /** The passers-by from west to east, for whoever looks for those near a point: see core/row.js. */
  ranked() {
    return this.crowdRow.sort(this.crowd);
  }
  drop(ped) {
    for (const r of [this.row, this.crowdRow]) r.stale = r.other = true;
    for (const l of [this.list, this.crowd]) {
      const i = l.indexOf(ped);
      if (i >= 0) l.splice(i, 1);
    }
  }
  nearest(x, z, max = 20, ok) {
    let best = null;
    let bd = max * max;
    for (const p of this.list) {
      const d = dist2(p.pos.x, p.pos.z, x, z);
      if (d < bd && !p.gone && (!ok || ok(p))) [best, bd] = [p, d];
    }
    return best;
  }

  // ---- the crowd --------------------------------------------------------------------------------------------------
  get target() {
    const s = G.sky;
    const h = s.hour;
    const a = HOURS[Math.floor(h) % 24];
    const b = HOURS[(Math.floor(h) + 1) % 24];
    const bad = 1 - 0.55 * clamp(s.wet ?? 0, 0, 1) - (s.weather === 'storm' ? 0.25 : 0);
    return Math.round((COUNT[G.settings.quality] ?? 34) * (a + (b - a) * (h % 1)) * clamp(bad, 0.15, 1) * (this.bustle ?? 1) * (G.match?.fans(G.camera.position) ? 1.5 : 1) * (G.crowdScale ?? 1));
  }

  /** The most the settings allow, at the busiest hour of the busiest place. */
  get most() {
    return (COUNT[G.settings.quality] ?? 34) * (G.crowdScale ?? 1);
  }

  /** Somebody who does not look like the people already standing around here. */
  someone(x, z) {
    let model = pickWeighted(WHO);
    // The bodies are few: the same one never stands next to itself, and hardly within the same glance.
    let [best, far] = [model, 0];
    for (let i = 0; i < 9; i++) {
      let d = 2500;
      for (const p of this.crowd) if (p.who === model) d = Math.min(d, dist2(p.pos.x, p.pos.z, x, z));
      if (d > far) [best, far] = [model, d];
      if (d > 900) break;
      model = pickWeighted(WHO);
    }
    return best;
  }

  person(x, z, y, extra = {}, model = this.someone(x, z)) {
    const ped = this.spawn(model, {
      x, z, y, heading: rnd(-Math.PI, Math.PI), variant: Math.floor(Math.random() * 3),
      scale: rnd(0.95, 1.06), tone: rnd(0.84, 1.08), name: pick(model[0] === 'f' ? WOMEN : MEN), ...extra,
    });
    if (OLD.test(model)) ped.pace *= 0.72;
    else ped.texts = Math.random() < 0.09;
    dressUp(ped);
    ped.ambient = true;
    ped.who = model;
    this.crowd.push(ped);
    this.crowdRow.stale = this.crowdRow.other = true;
    return ped;
  }

  /** Somebody who had a part of their own goes on as one of the passers-by. */
  join(ped) {
    if (!ped || ped.gone) return;
    ped.ambient = true;
    if (!this.crowd.includes(ped)) this.crowd.push(ped);
    this.crowdRow.stale = this.crowdRow.other = true;
    if (!ped.seated) this.stroll(ped);
  }

  /** Do so many stand or walk around the point already that one more would make a throng? */
  throng(p, self) {
    let n = 0;
    for (const o of this.crowd) if (o !== self && !o.seated && dist2(o.pos.x, o.pos.z, p.x, p.z) < 36 && Math.abs(o.pos.y - (p.y ?? o.pos.y)) < 2) n++;
    return n > 3;
  }

  /** What a stroller does while no order is there. */
  stroll(ped) {
    const trail = [];
    let stays = 0;
    ped.life = (dt) => {
      if (ped.pause) {
        if (G.time < ped.pause) {
          if (ped.glass) ped.face(ped.glass.x, ped.glass.z, dt, 4);
          return;
        }
        ped.pause = 0;
        ped.glass = ped.doing = null;
        if (ped.chat) for (const p of [ped, ...(ped.mates ?? [])]) {
          p.chat = false;
          if (p !== ped && !p.gone) p.body.play('idle', { loop: true });
        }
        ped.body.overlay(null);
        ped.body.held = null;
        ped.body.play('idle', { loop: true });
      }
      // On the carriageway with nothing to do: to the nearest pavement first of all.
      if (!ped.offRoad && !G.nav.deck(ped.pos) && G.world.surface(ped.pos.x, ped.pos.z) === 0) {
        ped.offRoad = true;
        const p = G.nav.pavement(ped.pos.x, ped.pos.z, 14);
        if (p) return void ped.walkTo(p.x, p.z, { y: p.y });
      } else ped.offRoad = false;
      // Nobody stops to look at the phone in the middle of the carriageway.
      if (Math.random() < (ped.trip?.place ? 0.04 : 0.1) && ped.trip?.why !== 'jog' && G.sky.now.rain < 0.2 && G.world.surface(ped.pos.x, ped.pos.z) !== 0) {
        ped.pause = G.time + rnd(4, 14);
        const what = pick(['phone', 'idle_fold', 'phone', null]);
        if (what === 'phone') {
          ped.body.held = { kind: 'phone', hand: 'right', lit: true };
          ped.body.overlay('phone');
        } else if (what) ped.play(what, { loop: true });
        return;
      }
      if (this.street.next(ped)) return;
      // Whoever comes by the same spot again has seen it all: off to somewhere else.
      const { x, y, z } = ped.pos;
      const deck = G.nav.deck(ped.pos);
      const again = trail.some((q) => dist2(q.x, q.z, x, z) < 6);
      trail.push({ x, z });
      if (trail.length > 5) trail.shift();
      let p = again || deck ? G.nav.errand(x, z, Math.random, y) : null;
      if (p && !this.throng(p, ped)) {
        trail.length = stays = 0;
        ped.idler = false;
        return void ped.walkTo(p.x, p.z, { y: p.y });
      }
      // A scrap of pavement that leads nowhere: no pacing up and down there, and gone as soon as nobody looks.
      if (again && ++stays > 3) {
        ped.idler = stays > 5;
        ped.pause = G.time + rnd(9, 22);
        return void ped.play(pick(['idle_fold', 'idle']), { loop: true });
      }
      p = G.nav.wander(x, z, ped.heading, Math.random, y);
      const bad = ped.avoid;
      // Did not get there at all: stands for a while, and is gone as soon as nobody looks.
      if (bad && bad !== ped.gaveUp) {
        ped.gaveUp = bad;
        ped.idler = true;
        ped.pause = G.time + rnd(9, 22);
        return void ped.play(pick(['idle_fold', 'idle']), { loop: true });
      }
      for (let i = 0; i < 4 && p && !deck && bad && G.time < bad.until && Math.hypot(p.x - bad.x, p.z - bad.z) < 4; i++) p = G.nav.wander(ped.pos.x, ped.pos.z, ped.heading + rnd(-2.2, 2.2), Math.random);
      // Where many are already one goes the other way, if there is one.
      for (let i = 0; i < 3 && p && !deck && this.throng(p, ped); i++) p = G.nav.wander(ped.pos.x, ped.pos.z, ped.heading + rnd(1.6, 4.7), Math.random) ?? p;
      if (!p) return void (ped.pause = G.time + 3);
      ped.walkTo(p.x, p.z, { y: p.y, speed: ped.texts ? 1.05 : 1.35 * ped.pace * (ped.step ?? 1) });
      if (ped.texts) {
        // With the eyes on the phone.
        ped.body.gait = 'walk_text';
        ped.body.held = { kind: 'phone', hand: 'right', lit: true };
      }
    };
  }

  /** Two or three who stand and talk. */
  group(p) {
    const n = Math.random() < 0.3 ? 3 : 2;
    const list = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      const q = { x: p.x + Math.sin(a) * 0.6, z: p.z + Math.cos(a) * 0.6 };
      G.world.solid.push(q, 0.3, p.y);
      if (G.world.solid.between(p.x, p.z, q.x, q.z, p.y + 0.5)) continue;
      const ped = this.person(q.x, q.z, p.y, { heading: a + Math.PI });
      list.push(ped);
    }
    if (list.length < 2) return void list.forEach((ped) => this.stroll(ped));
    let turn = 0;
    const until = G.time + rnd(40, 120);
    list.forEach((ped, i) => {
      ped.life = () => {
        if (G.time > until || list.some((o) => o.gone || o.fear)) {
          ped.talks = undefined;
          ped.body.play('idle', { loop: true });
          return this.stroll(ped);
        }
        const talks = Math.floor(G.time / 4 + turn) % list.length === i;
        if (talks !== ped.talks) {
          const heard = ped.talks !== undefined;
          ped.talks = talks;
          ped.body.play(talks ? pick(['talk', 'talk2']) : i % 2 && Math.random() < 0.4 ? 'idle_fold' : 'listen', { loop: true, fade: 0.5 });
          if (heard && !talks && Math.random() < 0.35) ped.wait(rnd(0.6, 2)).then(() => ped.body.loop === 'listen' && ped.play('yes', { loop: false, full: false }));
          ped.lookAt(list[(i + 1) % list.length]);
        }
      };
    });
    turn = Math.random() * 9;
  }

  sitter(seat, clip) {
    const ped = this.person(seat.x, seat.z, seat.y, { heading: seat.heading }, clip === 'tavla' ? pick(['m_old', 'm_old2', 'm_adult']) : seat.hours ? pick(SELLERS) : undefined);
    ped.seated = seat;
    seat.taken = ped;
    ped.pos.y = seat.y;
    ped.play(clip === 'phone' ? 'idle' : clip, { loop: true });
    if (clip === 'phone') {
      ped.body.held = { kind: 'phone', hand: 'right', lit: true };
      ped.body.overlay('phone');
    }
    if (clip === 'tea') ped.body.held = { kind: 'tea', hand: 'right' };
    const patience = 0.3 + Math.random() * 0.5; // nobody sits in the rain for long
    ped.life = () => {
      if (!ped.seated) return this.stroll(ped); // knocked off it
      if (ped.fear || (!seat.roofed && !seat.stands && G.sky.wet > patience)) this.rise(ped);
      else if (seat.station || seat.stop) lookOut(ped);
    };
    return ped;
  }
  /** A seat on a wall is left forwards, by `ahead` metres; whoever takes fright is off it at once. */
  rise(ped, fright) {
    if (!ped.seated) return;
    const { stands, ahead = 0, heading } = ped.seated;
    ped.seated.taken = null;
    ped.seated = null;
    ped.body.held = null;
    ped.body.overlay(null);
    if (!stands) ped.play('stand_up', { loop: false });
    const step = (d) => {
      ped.pos.x += Math.sin(heading) * d;
      ped.pos.z += Math.cos(heading) * d;
    };
    if (fright || !ahead) {
      step(ahead);
      return this.stroll(ped);
    }
    // Until the feet are clear of the wall it must not push them back.
    const edge = (ped.seated = { stands: true, heading, ahead });
    ped.life = (dt) => {
      const d = Math.min(edge.ahead, dt * 0.75);
      step(d);
      edge.ahead -= d;
      if (edge.ahead > 1e-3) return;
      ped.seated = null;
      this.stroll(ped);
    };
  }

  seats() {
    if (this.places) return this.places;
    const w = G.world;
    const list = [];
    for (const t of w.tables ?? [])
      for (const s of [-1, 1]) {
        const h = t.heading + (s * Math.PI) / 2;
        list.push({ x: t.x - Math.sin(h) * 0.62, z: t.z - Math.cos(h) * 0.62, y: t.y, heading: h, table: true, clip: () => pick(['tea', 'tea', 'sit_talk', 'tavla', 'sit']), share: 0.6 });
      }
    // Whoever sells at a market table is there for as long as the light lasts.
    for (const t of w.counters ?? []) list.push({ ...t, stands: true, hours: [7, 19.5], clip: () => pick(['idle', 'talk', 'idle_fold']), share: 3 });
    list.push(...waitingPlaces(w));
    return (this.places = list);
  }

  fill(first) {
    if (!first) this.tendTo();
    const car = G.mode === 'title' ? null : G.player?.vehicle;
    const eye = car?.pos ?? G.focus ?? G.camera.position;
    // Somewhere else all at once (a teleport, a new scene): the street there is already busy.
    if (this.at && dist2(eye.x, eye.z, this.at.x, this.at.z) > 60 ** 2) first = true;
    this.at = { x: eye.x, z: eye.z };
    if (!this.felt || dist2(eye.x, eye.z, this.felt.x, this.felt.z) > 400) {
      this.felt = this.at;
      this.bustle = G.nav.bustle(eye.x, eye.z);
    }
    // On foot the crowd keeps close, from a car one sees further.
    const slow = !car || car.speed < 6;
    const lo = first ? 6 : slow ? 16 : 42;
    this.near = slow;
    const far = slow && this.distant.target > 0;
    for (const p of [...this.crowd]) {
      const d = Math.hypot(p.pos.x - eye.x, p.pos.z - eye.z);
      if (p.lead && !p.lead.gone && d < OUT && p.health > 0) continue;
      if (d > OUT || (slow && d > 88 && !p.body.shown) || (p.health <= 0 && d > 60) || (p.idler && p.ambient && d > lo && !this.sees(p.pos)) || (this.crowd.length > this.target + EXTRA && d > 60 && !p.body.shown)) {
        if (p.seated) p.seated.taken = null;
        p.remove();
      } else if (far && d > TURN + 14 && !p.seated && !p.lead && p.speed > 0.5 && p.order?.kind === 'walk' && !p.scene && !p.boards && p.state === 'foot' && this.distant.take(p)) p.remove();
    }
    let need = this.target - this.crowd.length;
    if (need <= -EXTRA || G.noCrowd) return;
    need = first ? need : Math.min(need, 3);
    const wet = (G.sky.wet ?? 0) > 0.3;
    if (G.sky.hour > 6 && G.sky.hour < 23.5) {
      const open = this.seats().filter((s) => !s.taken && Math.abs(s.x - eye.x) < 95 && Math.abs(s.z - eye.z) < 95 && (!wet || s.roofed) && (s.when ? s.when() : G.sky.hour > 7) && (!s.hours || (G.sky.hour > s.hours[0] && G.sky.hour < s.hours[1])) && Math.hypot(s.x - eye.x, s.z - eye.z) > lo && (need > 0 ? (first && s.when) || Math.random() < s.share * 0.3 : s.when));
      // The nearest first, so that the tables one walks past have their seller.
      open.sort((a, b) => dist2(a.x, a.z, eye.x, eye.z) - dist2(b.x, b.z, eye.x, eye.z));
      for (const s of open.slice(0, first ? 16 : 2)) if (need-- > (s.when ? -EXTRA : 0) && (first || !this.sees(s))) this.sitter(s, s.clip());
    }
    const spots = need > 0 ? G.nav.spawns(eye.x, eye.z, lo, far ? TURN - 4 : slow ? 78 : 112, need, Math.random) : [];
    for (const p of spots) {
      if (!first && Math.random() < 0.35 && G.sky.hour > 6 && G.sky.hour < 23.5 && this.street.emerge(eye.x, eye.z, 14, 70)) continue;
      if (G.match?.inside(p)) continue;
      if ((!first && this.sees(p)) || this.throng(p) || G.nav.pocket(p.x, p.z)) {
        if (!first && G.sky.hour > 6 && G.sky.hour < 23.5) this.street.emerge(eye.x, eye.z, 14, 80);
        continue;
      }
      if (Math.random() < 0.13 && G.world.surface(p.x, p.z) !== 0) this.group(p);
      else {
        const ped = this.person(p.x, p.z, p.y);
        this.street.begin(ped);
        this.stroll(ped);
      }
    }
  }
  /** Is the point in view, so that nobody may appear there? */
  sees(p) {
    const c = G.camera;
    const dx = p.x - c.position.x;
    const dz = p.z - c.position.z;
    const d = Math.hypot(dx, dz);
    const e = c.matrixWorld.elements;
    if ((dx * -e[8] + dz * -e[10]) / d < 0.45) return false;
    return G.world.solid.ray(c.position.x, c.position.y, c.position.z, dx / d, dz / d, d) >= d - 0.3;
  }

  // ---- reactions --------------------------------------------------------------------------------------------------
  /** `bang`: a shot or worse, to which everybody has an answer of his own. */
  scare(at, r, by, bang = false) {
    if (!at) return;
    for (const p of this.list) {
      if (p === by || p.vehicle || p.health <= 0 || p.lawOfficer || p.order?.kind === 'fight') continue;
      if (!p.ambient || dist2(p.pos.x, p.pos.z, at.x, at.z) > r * r) continue;
      const act = bang && !p.seated && !p.kid && p.state === 'foot' && !this.street.led?.(p) ? nerve(p.uid, p.who, { metres: Math.hypot(p.pos.x - at.x, p.pos.z - at.z) }) : 'run';
      // Who runs already goes on running; who is down stays down.
      if (p.order?.kind === 'duck' || (act === 'cower' && p.order?.kind !== 'flee')) p.duck(at);
      else if (act === 'film' && !p.fear && p.order?.kind !== 'flee') p.film(at.pos ?? at);
      else {
        if (p.seated) this.rise(p, true);
        p.flee(at);
      }
    }
  }
  /** Somebody lies there and the one who did it has gone some way: one of those who care kneels down beside him. */
  tendTo() {
    for (const q of this.crowd) {
      if (q.gone || q.tended || q.vehicle || !(q.health <= 0 || q.state === 'ragdoll')) continue;
      q.fell ??= G.time;
      if (G.time - q.fell < 4 || G.combat.fights.has(q) || (dist2(q.pos.x, q.pos.z, G.player.pos.x, G.player.pos.z) < 100 && this.street.armed(G.player))) continue;
      const near = this.crowd.filter((p) => p !== q && !p.gone && !p.fear && !p.seated && !p.kid && !p.lead && !p.scene && !p.vehicle && p.state === 'foot' && p.health > 0 && (!p.order || p.order.kind === 'walk') &&
        Math.abs(p.pos.y - q.pos.y) < 1.5 && dist2(p.pos.x, p.pos.z, q.pos.x, q.pos.z) < 24 * 24 && nerve(p.uid, p.who, { gun: false, hurt: true }) === 'help');
      if (!near.length) continue;
      q.tended = true;
      near.sort((a, b) => dist2(a.pos.x, a.pos.z, q.pos.x, q.pos.z) - dist2(b.pos.x, b.pos.z, q.pos.x, q.pos.z))[0].help(q);
      return;
    }
  }
  witness(victim, by) {
    if (!victim?.pos) return;
    // From two who box one steps back; from anything worse one runs.
    const boxing = by === G.player && G.combat?.weapon === 'fists' && G.combat.fights.get(victim)?.target === by;
    const run = boxing ? 4 : 15;
    for (const p of this.crowd) {
      if (p === victim || p === by || p.health <= 0 || Math.abs(p.pos.y - victim.pos.y) > 4) continue;
      const d = dist2(p.pos.x, p.pos.z, victim.pos.x, victim.pos.z);
      if (d < run ** 2) {
        if (p.seated) this.rise(p, true);
        p.flee(victim.pos, boxing ? rnd(2, 3) : undefined);
      } else if (d < 30 ** 2) p.lookAt(victim);
    }
  }
  /** Whoever sees a car taken stares at the thief; the nearest back away. */
  theft(vehicle) {
    if (!vehicle?.pos || !G.player) return;
    let fled = 0;
    for (const p of this.crowd) {
      if (p.health <= 0 || p.vehicle || p.order?.kind === 'flee' || G.combat?.fights.has(p) || p.lawOfficer || Math.abs(p.pos.y - vehicle.pos.y) > 4) continue;
      const d = dist2(p.pos.x, p.pos.z, vehicle.pos.x, vehicle.pos.z);
      if (d > 24 ** 2) continue;
      if (p.seated) this.rise(p, true);
      if (d < 9 ** 2 && fled < 3 && Math.random() < 0.6) {
        fled++;
        p.flee(G.player.pos, rnd(4, 8));
      } else {
        p.lookAt(G.player);
        if (!fled && d < 14 ** 2) p.bark('scared', 5);
      }
    }
  }
  gather(at) {
    if (!at) return;
    let n = 0;
    for (const p of this.crowd) {
      if (p.seated || p.order?.kind === 'flee' || G.combat?.fights.has(p) || n > 5) continue;
      const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z);
      if (d > 26 || d < 5) continue;
      n++;
      p.set_(null);
      p.pause = G.time + rnd(6, 12);
      p.lookAt({ x: at.x, y: at.y, z: at.z });
      if (Math.random() < 0.5) {
        p.body.held = { kind: 'phone', hand: 'right', lit: true };
        p.body.overlay('phone');
      }
    }
  }
  /** Up to four come nearer and watch a fight that goes on, most of them with the phone out. */
  watchers(at) {
    let n = 0;
    for (const p of this.crowd) if ((p.watching ?? 0) > G.time) n++;
    for (const p of this.crowd) {
      if (n >= 4) return;
      if ((p.watching ?? 0) > G.time || p.seated || p.vehicle || p.fear || p.health <= 0 || p.state !== 'foot' || OLD.test(p.who ?? '')) continue;
      if (p.order && p.order.kind !== 'walk' || G.combat?.fights.has(p) || Math.abs(p.pos.y - at.y) > 1.5) continue;
      const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z);
      if (d < 5 || d > 28) continue;
      n++;
      const here = { x: at.x, y: at.y, z: at.z };
      const stay = rnd(9, 16);
      p.watching = G.time + stay + 6;
      p.pause = 0;
      const stop = () => {
        if (p.gone || p.fear || p.health <= 0 || p.order) return;
        p.pause = G.time + stay;
        p.lookAt(here);
        if (hash(p.uid) < 0.65) {
          p.body.held = { kind: 'phone', hand: 'right', lit: true };
          p.body.overlay('phone');
        }
      };
      const r = 6 + hash(p.uid * 7) * 3;
      if (d <= r + 0.5) {
        p.set_(null);
        stop();
      } else {
        const a = Math.atan2(p.pos.x - at.x, p.pos.z - at.z);
        void p.walkTo(at.x + Math.sin(a) * r, at.z + Math.cos(a) * r, { y: p.pos.y, run: d > 14 }).then(stop);
      }
    }
  }

  /** A gun points at somebody: hands up after a moment, and away once it is gone. */
  underGun(p, seconds) {
    if (!p.ambient || p.seated || p.vehicle || p.friend || p.lawOfficer || p.fear || p.state !== 'foot' || p.health <= 0 || G.combat?.fights.has(p)) return;
    if (p.order?.kind === 'yield') return void (p.order.until = G.time + 2);
    p.pointed = G.time - (p.pointedAt ?? -9) < 0.5 ? (p.pointed ?? 0) + seconds : seconds;
    p.pointedAt = G.time;
    if (p.pointed < 0.3) return;
    p.pause = 0;
    p.body.held = null;
    p.body.overlay(null);
    p.set_({ kind: 'yield', target: G.player, until: G.time + 2 });
    p.play('hands_up', { loop: false });
    p.bark('scared', 5);
  }

  /** The player's car comes fast: a moment to notice, then a leap to the side; a few freeze. */
  startled(p, v, side, gap, speed) {
    if (p.leap || p.order?.kind === 'yield') return;
    if (!(G.time - (p.saw ?? -9) < 2)) {
      p.saw = G.time;
      p.jumps = G.time + startle(hash(p.uid * 13));
      p.held = Math.min(p.jumps, G.time + 1.2);
      p.lookAt(v);
    }
    if (G.time < p.jumps || gap / speed < 0.1) return;
    const s = Math.sign(side || 1);
    p.saw = -9;
    p.leap = { x: Math.cos(v.heading) * s, z: -Math.sin(v.heading) * s, left: LEAP.seconds, from: { x: v.pos.x, z: v.pos.z } };
    p.body.held = null;
    p.body.overlay(null);
    p.set_(null);
    p.play('roll', { loop: false, rate: 1.7, to: 0.86, fade: 0.08 });
    p.bark('near_miss', 8);
  }
  leaps(dt) {
    for (const p of this.crowd) {
      const l = p.leap;
      if (!l) continue;
      if (p.state !== 'foot' || p.health <= 0) {
        p.leap = null;
        continue;
      }
      const speed = (LEAP.speed * Math.max(0, l.left)) / LEAP.seconds;
      l.left -= dt;
      p.want = p.speed = 0;
      p.heading = dampAngle(p.heading, Math.atan2(l.x, l.z), 14, dt);
      if (speed > 0) p.move(l.x * speed, l.z * speed, dt);
      if (l.left < -0.35) {
        p.leap = null;
        // Some run; some have a word to say after him first.
        if (hash(p.uid * 23) < 0.4 && !p.kid) {
          p.pause = G.time + 2.6;
          p.glass = l.from;
          p.lookAt(G.player);
          void p.play('insult', { loop: false, full: false });
          G.emit('bumped', { ped: p });
        } else p.flee(l.from, rnd(3, 6));
      }
    }
  }

  honked(v) {
    const p = this.nearest(v.pos.x + Math.sin(v.heading) * 5, v.pos.z + Math.cos(v.heading) * 5, 6, (q) => q.ambient && !q.seated);
    if (p && Math.random() < 0.5) p.bark('horn', 10);
  }

  /** Cars against people. */
  cars(dt) {
    const me = G.player && !G.player.vehicle && !G.transit?.ride ? G.player : null;
    const row = this.row.sort(this.list);
    for (const v of G.vehicles.list) {
      const speed = Math.hypot(v.vx, v.vz);
      if (speed < 1.2 || (v.eye ?? 0) > 130) continue;
      const mine = v.driver === G.player && speed > 7;
      const r = v.length / 2 + 1 + (mine ? Math.max(LEAP.ahead, speed * 1.1) : speed * 1.1);
      // The player first, then those who stand no further east or west than the car can reach.
      for (let i = me ? -1 : row.from(v.pos.x - r); i < row.on.length; i++) {
        const p = i < 0 ? me : row.on[i];
        if (i < 0) i = row.from(v.pos.x - r) - 1;
        else if (row.x[i] > v.pos.x + r) break;
        if (p.vehicle || p.gone || p.state === 'enter' || Math.abs(p.pos.y - v.pos.y) > 1.6) continue;
        // Its own driver takes the seat a moment after the car is there.
        if (v.ambient?.driver === p) continue;
        if (dist2(p.pos.x, p.pos.z, v.pos.x, v.pos.z) > r * r) continue;
        // Beside a car that rolls every frame counts, seen or not (`calm` in ped.js).
        p.beware = G.frame;
        const [l, f] = v.local(p.pos.x, p.pos.z);
        const w = v.width / 2 + 0.22;
        const nose = v.length / 2 + 0.25;
        if (Math.abs(l) < w && Math.abs(f) < nose) {
          if ((this.hitWait.get(p) ?? 0) > G.time) continue;
          this.hitWait.set(p, G.time + (speed > 3.5 ? 0.6 : 0.25));
          this.struck(p, v, speed, l);
        } else if (mine && p.ambient && !p.seated && p.state === 'foot' && p.health > 0 && f * Math.sign(v.speed || 1) > 0 && Math.abs(f) < LEAP.ahead + v.length / 2 && Math.abs(l) < w + 0.7) {
          this.startled(p, v, l, Math.abs(f) - nose, speed);
        } else if (p.ambient && !p.seated && p.state === 'foot' && speed > 4 && f * Math.sign(v.speed || 1) > 0 && Math.abs(l) < w + 0.5) {
          // Jump aside.
          const s = Math.sign(l || 1);
          p.vel.x = p.vel.z = 0;
          p.pos.x += Math.cos(v.heading) * s * dt * 3.4;
          p.pos.z -= Math.sin(v.heading) * s * dt * 3.4;
          G.world.solid.push(p.pos, 0.28, p.pos.y);
          if (v.driver === G.player && !p.dodged) {
            p.dodged = true;
            p.bark('near_miss', 8);
            p.wait?.(3).then(() => (p.dodged = false));
          }
        }
      }
    }
  }
  struck(p, v, speed, side) {
    const by = v.driver ?? null;
    if (p.kid) {
      // Children are out of the way before anything happens.
      p.pos.x += Math.cos(v.heading) * Math.sign(side || 1) * 0.45;
      p.pos.z -= Math.sin(v.heading) * Math.sign(side || 1) * 0.45;
      G.world.solid.push(p.pos, 0.28, p.pos.y);
      return void (p.order?.kind === 'flee' || p.flee(v.pos, 4));
    }
    // Traffic only shoves the people a mission depends on aside; the player can still run them over.
    const helpless = p === G.player && by !== G.player && (G.activities?.run?.choosing || (G.mode && G.mode !== 'play'));
    if (speed < 3.2 || helpless || (by && by !== G.player && p !== G.player && !p.ambient)) {
      p.pos.x += Math.cos(v.heading) * Math.sign(side || 1) * 0.12;
      p.pos.z -= Math.sin(v.heading) * Math.sign(side || 1) * 0.12;
      if (p !== G.player && by === G.player && p.bark('bumped_by_car') && !p.seated) p.play('insult', { loop: false, full: false });
      return;
    }
    const power = (speed - 2.5) * (v.bike ? 2.2 : 4.6);
    p.ragdoll({ x: v.vx * 0.85 + Math.cos(v.heading) * side, y: Math.min(5, 0.8 + speed * 0.16), z: v.vz * 0.85 - Math.sin(v.heading) * side }, { power: speed });
    if (p.seated) {
      p.seated.taken = null;
      p.seated = null;
    }
    G.audio?.play?.('body_hit', { at: p.pos, volume: clamp(speed / 14, 0.3, 1) });
    if (p === G.player) {
      p.hurt(power * 0.7, by);
      return;
    }
    p.hurt(power, by);
    G.emit('pedHit', { ped: p, by: by ?? v, power, part: 'torso', vehicle: v });
    if (by === G.player) {
      const k = 1 - clamp(75 / v.mass, 0, 0.12);
      v.vx *= k;
      v.vz *= k;
    }
  }

  // ---- one frame --------------------------------------------------------------------------------------------------
  update(dt) {
    this.clock -= dt;
    if (this.clock <= 0) {
      const first = this.fresh !== false;
      this.fresh = false;
      this.clock = 0.5;
      this.fill(first);
      rainy(this.crowd, G.sky.now.rain);
      this.street.tick();
      alight(this);
      // Neighbours for keeping apart.
      const c = G.camera.position;
      this.row.stale = true;
      const { on, x } = this.row.sort(this.list);
      for (const p of this.list) {
        if (p.vehicle || dist2(p.pos.x, p.pos.z, c.x, c.z) > 60 ** 2) {
          p.near = null;
          continue;
        }
        const near = (p.near ??= []);
        near.length = 0;
        for (let i = this.row.from(p.pos.x - 4.5); i < on.length && x[i] < p.pos.x + 4.5; i++) {
          const o = on[i];
          if (o !== p && !o.vehicle && dist2(o.pos.x, o.pos.z, p.pos.x, p.pos.z) < 20 && Math.abs(o.pos.y - p.pos.y) < 2) near.push(o);
        }
        if (G.player && !G.player.vehicle && dist2(G.player.pos.x, G.player.pos.z, p.pos.x, p.pos.z) < 20) near.push(G.player);
      }
    }
    this.row.stale = this.crowdRow.stale = true;
    this.cars(dt);
    this.leaps(dt);
    this.chatter.update(dt);
    Crowd.begin();
    G.held.begin();
    G.player?.draw(dt);
    // Somebody may come or go on the way: those of the beginning of the frame.
    const now = this.now ??= [];
    now.length = 0;
    for (const p of this.list) now.push(p);
    for (const p of now) if (!p.gone) p.update(dt);
    if (!G.noCrowd) this.distant.update(dt);
    busRiders();
    Riders.draw();
    G.held.end();
    Crowd.end();
  }

  /** Everybody as they stand, drawn for a camera that flies while the game waits; `dt` moves the player's own pose. */
  still(dt = 0) {
    Crowd.begin();
    G.held.begin();
    G.player?.draw(dt);
    for (const p of this.list) if (!p.gone) p.draw(0);
    busRiders();
    Riders.draw();
    G.held.end();
    Crowd.end();
  }

  /** After a jump to another part of the city. */
  reset() {
    for (const p of [...this.crowd]) {
      if (p.seated) p.seated.taken = null;
      p.remove();
    }
    this.distant.clear();
    this.fresh = true;
    this.clock = 0;
  }
}

export { doorPoint };
