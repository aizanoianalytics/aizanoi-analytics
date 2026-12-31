/** One happening while it lasts: its people, things and cars, what it waits for, and how all of it goes back to the street. */
import { G, clamp, dist2, pick, rnd } from '../../core/g.js';
import { address } from '../../data/street-lines.js';
import { Animal } from './animals.js';
import { poses } from './poses.js';
import { Prop } from './props.js';
import { tune } from './street-music.js';

const WAIT = Symbol('wait');
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export class Over extends Error {}

/** Nobody can do a child any harm: blows go past, cars push it aside, and it runs off. */
export function shield(ped) {
  ped.kid = true;
  Object.defineProperty(ped, 'health', { get: () => 100, set() {} });
  ped.hurt = ped.ragdoll = ped.dead = () => {};
}

export class Scene {
  constructor(kind, place, street) {
    this.kind = kind;
    this.place = place;
    this.street = street;
    this.at = { x: place.x, y: place.y ?? G.world.height(place.x, place.z), z: place.z };
    this.age = 0;
    /** He came close, or had to do with it. */
    this.met = false;
    this.peds = [];
    this.props = [];
    this.cars = [];
    this.animals = [];
    this.tunes = [];
    this.arrows = new Set();
    this.ticks = new Set();
    this.waits = new Set();
    this.over = false;
  }
  get pending() {
    return WAIT;
  }
  /** How far the player is from it (or from somebody). */
  far(p = this.at) {
    return flat(p.pos ?? p, G.player.pos);
  }

  // ---- who and what -----------------------------------------------------------------------------------------------
  ped(model, p, { name, scale, held, clip, kid = false, still = true, ...rest } = {}) {
    const ped = G.peds.spawn(model, {
      x: p.x, z: p.z, y: p.y ?? G.world.height(p.x, p.z, this.at.y + 1), heading: p.heading ?? rnd(-3, 3), variant: Math.floor(Math.random() * 3), name: name ?? '',
      scale: scale ?? (kid ? rnd(0.74, 0.8) : rnd(0.96, 1.04)), tone: rnd(0.88, 1.06), ...rest,
    });
    ped.who = model;
    ped.scene = this;
    if (held) ped.body.held = { kind: held, hand: 'right' };
    if (clip) ped.play(clip, { loop: true });
    if (kid) shield(ped);
    if (still) ped.life = null;
    this.peds.push(ped);
    return ped;
  }
  /** Lets go of one of them before the end. */
  release(ped) {
    const i = this.peds.indexOf(ped);
    if (i >= 0) this.peds.splice(i, 1);
    if (ped.gone) return;
    ped.scene = null;
    if (ped.vehicle) return;
    if (ped.seated) G.peds.rise(ped);
    if (!ped.fear && ped.state === 'foot') {
      ped.body.overlay(null);
      ped.body.held = null;
      if (ped.body.loop) ped.play('idle', { loop: true });
    }
    G.peds.join(ped);
  }
  prop(kind, p, heading = p.heading ?? 0) {
    const o = new Prop(kind, p.x, p.y ?? G.world.height(p.x, p.z, this.at.y + 1), p.z, heading);
    this.props.push(o);
    return o;
  }
  worn(kind, ped, at, turn, bone) {
    const o = this.prop(kind, ped.pos).wear(ped, at, turn, bone);
    o.follow();
    return o;
  }
  /** Nobody walks through it. */
  solid(p, r) {
    this.tick(() => {
      for (const q of [G.player, ...G.peds.crowd]) {
        const x = q.pos.x - p.x, z = q.pos.z - p.z;
        const d = Math.hypot(x, z);
        if (d >= r || d < 0.01 || q.vehicle || q.state !== 'foot') continue;
        q.pos.x = p.x + (x / d) * r;
        q.pos.z = p.z + (z / d) * r;
      }
    });
  }
  drop(o) {
    const i = this.props.indexOf(o);
    if (i >= 0) this.props.splice(i, 1);
    o.remove();
  }
  car(id, p, opts = {}) {
    const v = G.vehicles.spawn(id, { x: p.x, z: p.z, y: p.y, heading: p.heading, locked: true, ...opts });
    v.keep = true;
    this.cars.push(v);
    return v;
  }
  animal(sort, p) {
    const a = new Animal(sort, p.x, p.z, p.heading);
    this.animals.push(a);
    return a;
  }
  tune(name, at, volume) {
    const t = tune(name, at, volume);
    this.tunes.push(t);
    return t;
  }
  arrow(e, color = '#e9b44c') {
    const a = G.pointer(e, color, 0.8);
    this.arrows.add(a);
    return { remove: () => { this.arrows.delete(a); a.remove(); } };
  }
  poses() {
    poses();
  }

  // ---- time -------------------------------------------------------------------------------------------------------
  tick(fn) {
    this.ticks.add(fn);
    return () => this.ticks.delete(fn);
  }
  /** Until `poll` gives something else than `s.pending`. */
  until(poll) {
    if (this.over) return Promise.reject(new Over());
    return new Promise((yes, no) => this.waits.add({ poll, yes, no }));
  }
  wait(seconds) {
    const end = G.time + seconds;
    return this.until(() => (G.time >= end ? true : WAIT));
  }
  /** Until he is within r metres; false after `seconds`. */
  near(r, seconds = 90, who = this.at) {
    const end = G.time + seconds;
    return this.until(() => (this.far(who) < r ? (this.met = true) : G.time > end ? false : WAIT));
  }
  /** Goes there, though never for longer than the way can take. */
  async walk(ped, to, o = {}) {
    const p = to.pos ?? to;
    const end = G.time + flat(ped.pos, p) / (o.speed ?? (o.run ? 3.6 : 1)) + 5;
    let done = false;
    void ped.walkTo(p.x, p.z, { y: p.y, ...o }).then((ok) => (done = ok ? 1 : 2));
    return this.until(() => (done ? done === 1 : G.time > end || ped.gone || ped.health <= 0 ? false : WAIT));
  }
  update(dt) {
    this.age += dt;
    for (const fn of [...this.ticks]) fn(dt);
    for (const w of [...this.waits]) {
      let v;
      try {
        v = w.poll(dt);
      } catch (e) {
        this.waits.delete(w);
        w.no(e);
        continue;
      }
      if (v === WAIT) continue;
      this.waits.delete(w);
      w.yes(v);
    }
    for (const a of this.animals) if (!a.led) a.update(dt);
    for (const p of this.props) p.follow();
    for (const t of this.tunes) t.tick();
  }

  // ---- talk and choices ---------------------------------------------------------------------------------------------
  say(ped, line, seconds) {
    if (!ped || ped.gone || ped.health <= 0) return;
    const text = Array.isArray(line) ? pick(line) : line;
    ped.say(this.kind.among ? text : address(text, G.player.id === 'defne'), seconds);
    ped.nextWord = G.time + 6;
  }
  /** Says it, and waits as long as it takes. */
  async talk(ped, line) {
    const text = Array.isArray(line) ? pick(line) : line;
    this.say(ped, text);
    await this.wait(clamp(text.length * 0.058, 1.5, 4.8));
  }
  /**
   * Offers something with the key of interaction to a player close to `to`; true in the frame he presses it. Has to be
   * asked for in every frame, and goes away by itself.
   */
  ask(text, to = this.at, r = 2.3, riding = false) {
    const p = G.player;
    if (!p.free || G.shops?.active || (riding ? !p.vehicle : p.vehicle || p.state !== 'foot') || p.boarding) return false;
    if (this.far(to) > r) return false;
    this.met = true;
    this.street.offer(text);
    if (!G.input.hit('interact')) return false;
    G.input.eat('interact');
    return true;
  }
  pay(amount, why) {
    if (!G.econ.add(amount, why)) return;
    G.audio?.ui?.('cash');
  }
  cost(amount, why) {
    if (G.econ.spend(amount, why)) return true;
    G.ui?.help?.(`You need ${amount} TL for that.`, 3);
    return false;
  }
  /** The quarter remembers who helps. */
  kind_() {
    this.street.helped(this.kind.id);
  }
  /** Turns the player to somebody for a gesture, if he stands still. */
  gesture(clip, to, o = {}) {
    const p = G.player;
    if (to) p.heading = Math.atan2((to.pos ?? to).x - p.pos.x, (to.pos ?? to).z - p.pos.z);
    void p.play(clip, { loop: false, ...o });
  }
  face(ped, to, dt, rate = 5) {
    const q = to.pos ?? to;
    if (!ped.speed) ped.face(q.x, q.z, dt, rate);
  }

  /** Passers-by who stop in a ring and look on; some hold the phone up. They go on by themselves. */
  audience(at, n = 4, { r = 4, seconds = 14, range = 32, film = 0.4, clip = null } = {}) {
    let got = 0;
    const list = G.peds.crowd.filter((p) => !p.seated && !p.vehicle && !p.fear && p.health > 0 && p.state === 'foot' && (p.watching ?? 0) < G.time && (!p.order || p.order.kind === 'walk') &&
      !G.combat.fights.has(p) && Math.abs(p.pos.y - at.y) < 1.6 && dist2(p.pos.x, p.pos.z, at.x, at.z) < range * range)
      .sort((a, b) => flat(a.pos, at) - flat(b.pos, at)).slice(0, n);
    for (const p of list) {
      const a = Math.atan2(p.pos.x - at.x, p.pos.z - at.z) + rnd(-0.3, 0.3);
      const d = r + (got % 3) * 0.55;
      const to = { x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d };
      if (G.nav.blocked(to.x, to.z, at.y, 0.3) || G.world.surface(to.x, to.z) === 0) continue;
      got++;
      const stay = seconds * rnd(0.7, 1.2);
      p.watching = G.time + stay + 8;
      p.pause = 0;
      const scene = this;
      void p.walkTo(to.x, to.z, { y: at.y }).then((ok) => {
        if (!ok || p.gone || p.fear || p.order || scene.over) return;
        p.pause = G.time + stay;
        p.heading = Math.atan2(at.x - p.pos.x, at.z - p.pos.z);
        p.lookAt({ x: at.x, y: at.y, z: at.z });
        p.watchUntil = p.pause;
        if (Math.random() < film) {
          p.body.held = { kind: 'phone', hand: 'right', lit: true };
          p.body.overlay('phone');
        } else if (clip) p.body.overlay(clip);
      });
    }
    return got;
  }

  // ---- the end ----------------------------------------------------------------------------------------------------
  /** Something bad happened: who is in it runs, unless the happening itself deals with it. */
  scare(by) {
    if (this.over) return;
    this.fled = by?.pos ?? by ?? this.at;
    this.close();
  }
  close() {
    if (this.over) return;
    this.over = true;
    for (const w of [...this.waits]) w.no(new Over());
    this.waits.clear();
    this.ticks.clear();
    for (const a of this.arrows) a.remove();
    for (const t of this.tunes) t.stop(this.fled ? 0.15 : 1.2);
    for (const p of [...this.peds]) {
      this.release(p);
      if (this.fled && !p.gone && !p.vehicle && p.health > 0) p.flee(this.fled);
    }
    for (const v of this.cars) this.street.letGo(v);
    // Worn things go with the scene, the others when nobody looks.
    for (const o of this.props) if (o.on) o.remove();
    else this.street.leave(o);
    for (const a of this.animals) this.street.leave(a);
    this.onEnd?.();
  }
}
