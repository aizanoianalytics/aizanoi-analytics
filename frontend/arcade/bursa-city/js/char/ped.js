/** People who are not the player: orders from missions and police, and lives of their own. */
import { G, clamp, damp, dampAngle, hash, pick, rnd, wrap } from '../core/g.js';
import { BARKS } from '../data/barks.js';
import { Person, doorPoint } from './person.js';
import { dare, kerbOn, thanks } from '../veh/zebras.js';
import { avoid } from './steer.js';

const way = { x: 0, z: 0, scale: 1 };

const WALK = 1.35;
const RUN = 4.3;
/** What one can do without watching every step. */
const CALM = { walk: true, beside: true };
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Ped extends Person {
  constructor(model, options) {
    super(model, options);
    this.pace = rnd(0.88, 1.12);
    this.order = null;
    this.think = Math.random();
    this.fear = 0;
    this.nextWord = 0;
    this.want = 0;
  }

  // ---- orders -----------------------------------------------------------------------------------------------------
  /** Replaces the present order; whoever waited for it learns that it was not finished. */
  set_(order) {
    const old = this.order;
    this.order = order;
    old?.done?.(false);
    return order;
  }

  /** `straight` metres: from that near the pavement does not matter, if nothing stands between. */
  walkTo(x, z, { run = false, y, stop = 0.45, speed, straight = 7 } = {}) {
    if (this.gone || this.health <= 0) return Promise.resolve(false);
    if (typeof x === 'object') ({ x, z, y } = x);
    if (this.body.loop) this.body.play('idle', { loop: true });
    // Fighters and followers ask again every moment; the way stays if the goal hardly moved.
    const o = this.order;
    if (o?.kind === 'walk' && flat(o.to, { x, z }) < 0.6) {
      o.speed = speed ?? (run ? RUN : WALK * this.pace);
      return o.promise;
    }
    let done;
    const promise = new Promise((r) => (done = r));
    this.set_({ kind: 'walk', to: { x, z, y }, speed: speed ?? (run ? RUN : WALK * this.pace), stop, straight, done, promise, way: null, still: 0 });
    return promise;
  }

  follow(target) {
    this.set_(target ? { kind: 'follow', target, way: null } : null);
  }

  /** One who fell far behind comes round the corner again, out of the player's sight. */
  catchUp(target) {
    const cam = G.camera.position;
    const look = G.camera.getWorldDirection(this.ahead ??= cam.clone());
    if (this.vehicle || this.state !== 'foot' || flat(this.pos, cam) < 35) return;
    const back = Math.atan2(-look.x, -look.z);
    for (const [turn, r] of [[0, 18], [0.7, 18], [-0.7, 18], [0.3, 26], [-0.3, 26]]) {
      const x = cam.x + Math.sin(back + turn) * r;
      const z = cam.z + Math.cos(back + turn) * r;
      const p = G.nav?.pavement(x, z, 14);
      if (!p || flat(p, target.pos) > 40 || (p.x - cam.x) * look.x + (p.z - cam.z) * look.z > -4) continue;
      this.pos.set(p.x, G.world.height(p.x, p.z, target.pos.y + 1), p.z);
      if (this.order) this.order.way = null;
      return;
    }
  }

  flee(from, seconds = rnd(9, 15)) {
    if (this.health <= 0) return;
    G.combat?.fights?.delete(this);
    const at = from?.pos ?? from ?? this.pos;
    if (this.seated) G.peds.rise(this, true);
    if (this.body.loop) this.body.play('idle', { loop: true });
    if (this.order?.kind === 'flee') {
      this.order.until = G.time + seconds;
      return;
    }
    this.set_({ kind: 'flee', from: { x: at.x, z: at.z }, until: G.time + seconds, way: null });
    if (Math.random() < 0.35) this.bark('scared');
  }

  /** Down on the spot with the arms over the head; every further bang makes it longer. */
  duck(from) {
    const until = G.time + rnd(4.5, 8);
    if (this.order?.kind === 'duck') return void (this.order.until = until);
    this.set_({ kind: 'duck', from: { x: from.x, z: from.z }, until, done: () => this.body.loop === 'cower' && this.play('idle', { loop: true, fade: 0.3 }) });
    if (Math.random() < 0.3) this.bark('scared');
  }
  /** The telephone comes up first. */
  film(at, seconds = rnd(8, 14)) {
    if (this.body.held || this.body.over) return;
    this.lookAt({ x: at.x, y: at.y, z: at.z, pos: at });
    this.set_({ kind: 'film', at, until: G.time + seconds, done: () => {
      if (this.body.held?.kind === 'phone') this.body.held = null;
      if (this.body.over === 'phone') this.body.overlay(null);
    } });
    this.body.held = { kind: 'phone', hand: 'right', lit: true };
    this.body.overlay('phone');
  }
  /** To somebody who lies there, and down beside him. */
  help(who) {
    this.texts = false;
    if (this.body.held?.kind === 'phone') this.body.held = null;
    this.body.overlay(null);
    this.set_({ kind: 'help', who, to: who.pos, until: G.time + rnd(16, 26), stop: 0.8, straight: 7, done: () => this.body.loop === 'kneel' && this.play('idle', { loop: true, fade: 0.5 }) });
  }

  /** Whoever stands about in the path of a car takes a few steps to the side when the driver sounds the horn. */
  makeWay(car) {
    if (!this.ambient || this.order || this.fear || this.seated || this.vehicle || this.health <= 0) return false;
    const [left] = car.local(this.pos.x, this.pos.z);
    const s = Math.sin(car.heading);
    const c = Math.cos(car.heading);
    for (const side of left < 0 ? [-1, 1] : [1, -1]) {
      const d = side * (car.width / 2 + 1.5) - left;
      const to = { x: this.pos.x + c * d, z: this.pos.z - s * d };
      if (Math.abs(d) > 4 || !this.free(to)) continue;
      this.talks = undefined;
      this.walkTo(to.x, to.z, { y: this.pos.y, stop: 0.25 });
      return true;
    }
    return false;
  }

  attack(target, options) {
    this.set_({ kind: 'fight', target, until: Infinity });
    G.combat?.fight(this, target, options);
  }

  lookAt(target) {
    this.watch = target ?? null;
    this.watchUntil = G.time + 12;
  }

  sit(seat) {
    if (seat?.x !== undefined) {
      this.pos.set(seat.x, seat.y ?? this.pos.y, seat.z);
      if (seat.heading !== undefined) this.heading = seat.heading;
      this.seated = seat;
    }
    this.set_(null);
    return this.play('sit', { loop: true });
  }

  say(text, seconds) {
    if (!text || this.health <= 0) return;
    this.talking = G.time + (seconds ?? clamp(text.length * 0.055, 1.6, 5));
    G.emit('talk', { who: this, text });
    const ear = G.camera.position;
    if (flat(this.pos, ear) < 22 && Math.abs(this.pos.y - ear.y) < 15) G.ui?.subtitle?.(this.name || 'Passer-by', text, seconds ?? clamp(text.length * 0.06, 1.8, 5));
  }

  /** A line of a kind, not too often. */
  bark(kind, wait = 6) {
    if (G.time < this.nextWord || !BARKS[kind] || G.mode !== 'play' || G.ui?.speaking) return false;
    this.nextWord = G.time + wait;
    this.say(pick(BARKS[kind]));
    return true;
  }

  async enter(vehicle, seat = 0) {
    if (this.gone || !vehicle || vehicle.gone || this.health <= 0) return false;
    if (this.vehicle === vehicle && this.seat === seat) return true;
    if (this.vehicle) this.detach();
    const door = doorPoint(vehicle, seat);
    const d = flat(door, this.pos);
    // Traffic is born with its drivers, and nobody watches from afar.
    if (flat(this.pos, vehicle.pos) < 0.8 || flat(this.pos, G.camera.position) > 90) {
      this.set_(null);
      this.attach(vehicle, seat);
      return true;
    }
    if (d > 0.7) {
      let late = false;
      const clock = this.wait(d / WALK + 6).then(() => (late = true));
      await Promise.race([this.walkTo(door.x, door.z, { run: d > 9, stop: 0.35 }), clock]);
      if (this.gone || vehicle.gone || this.health <= 0 || this.state !== 'foot') return false;
      if (late || flat(doorPoint(vehicle, seat), this.pos) > 1.6) {
        this.set_(null);
        this.attach(vehicle, seat);
        return true;
      }
    }
    this.set_(null);
    this.speed = 0;
    return this.climbIn(vehicle, seat);
  }

  leave() {
    if (!this.vehicle) return Promise.resolve(false);
    return this.climbOut();
  }

  dead(by) {
    this.set_(null);
    if (!this.doll) this.ragdoll();
    G.emit('pedDown', { ped: this, by });
  }

  remove() {
    if (this.gone) return;
    this.set_(null);
    this.dispose();
    G.peds.drop(this);
  }

  // ---- moving -----------------------------------------------------------------------------------------------------
  /** Steers along the way of the order. Returns true at the end. */
  go(o, dt, speed) {
    const p = this.pos;
    if (!o.way || (o.next !== undefined && G.time > o.next)) {
      o.next = undefined;
      const direct = flat(p, o.to) < (o.straight ?? 7) && !(Math.abs((o.to.y ?? p.y) - p.y) > 1.5) && this.free(o.to);
      o.way = direct ? [o.to] : G.nav?.path(p, o.to) ?? [o.to];
      o.i = 0;
      if (o.way.length > 1 && flat(o.way[0], p) < 0.7) o.i = 1;
      o.still = 0;
    }
    let q = o.way[o.i];
    let d = flat(q, p);
    const last = o.i === o.way.length - 1;
    if (d < (last ? o.stop ?? 0.45 : 0.55)) {
      if (last) {
        this.want = 0;
        return true;
      }
      q = o.way[++o.i];
      d = flat(q, p);
      if (!this.fear) this.atKerb(o, o.way[o.i - 1], q);
    }
    if (o.kerb && !this.fear) {
      if (!this.looksOut(o, q)) return false;
    } else if (o.haste && G.time > o.haste) o.haste = 0;
    if (o.haste) speed = Math.max(speed, this.speed > 2 ? 3 : 1.9);
    let dx = (q.x - p.x) / (d || 1);
    let dz = (q.z - p.z) / (d || 1);
    let pace = 1;
    // Along a wall there is one way only.
    if (this.touch || this.bumped) this.tight = G.time + 0.8;
    if (this.near?.length && !(G.time < this.tight)) {
      const me = (this.walks ??= { x: 0, z: 0, side: 0, until: 0 });
      me.x = p.x;
      me.z = p.z;
      avoid(me, dx, dz, speed, this.near, G.time, way);
      ({ x: dx, z: dz, scale: pace } = way);
    }
    const want = Math.atan2(dx, dz);
    const turn = Math.abs(wrap(want - this.heading));
    // One turns in an arc, not on the heel.
    if (speed > 2.5) this.heading = dampAngle(this.heading, want, 9, dt);
    else this.heading += clamp(wrap(want - this.heading) * 6, -3.3, 3.3) * dt;
    this.want = speed * pace * (turn > 1.2 ? 0.25 : 1) * (last && d < 1.2 ? clamp(d / 1.2, 0.45, 1) : 1);
    // Nobody strolls over the edge of a platform.
    if (this.ambient && !this.boards && p.y - G.world.terrain(p.x, p.z) > 0.7 && G.world.height(p.x + Math.sin(this.heading) * 0.45, p.z + Math.cos(this.heading) * 0.45, p.y + 0.6) < p.y - 0.65) this.want = this.speed = 0;
    // Stuck behind something: look for another way.
    if (this.real < speed * 0.25) o.still += dt;
    else o.still = Math.max(0, o.still - dt);
    if (this.bumped && o.still > 0.3 && G.time > (o.round ?? 0)) {
      const way = this.around(this.bumped, o.way.slice(o.i));
      if (way) {
        o.way = way;
        o.i = 0;
        o.still = 0;
        o.round = G.time + 1.5;
        return false;
      }
    }
    if (o.still > 1.4) {
      o.still = 0;
      o.tries = (o.tries ?? 0) + 1;
      if (o.tries > 3) {
        const n = o.way[o.i];
        if (o.tries < 7 && flat(p, G.camera.position) > 35) this.pos.set(n.x, G.world.height(n.x, n.z, n.y ?? p.y + 1), n.z);
        else if (o.tries > (this.ambient ? 4 : 7)) {
          // A goal behind a wall the map does not know about: not again for a while.
          if (o.tries > 6) this.idler = true;
          this.avoid = { x: o.to.x, z: o.to.z, until: G.time + 90 };
          return true;
        }
      } else o.way = null;
      this.heading += rnd(-1.2, 1.2);
    }
    return false;
  }

  /** Between two points of the way there may lie a zebra, with or without a light, or simply the street. */
  atKerb(o, from, q) {
    const { nav } = G;
    // Whoever is on the carriageway already gets off it.
    if (!nav || G.world.surface(this.pos.x, this.pos.z) === 0) return void (o.kerb = null);
    if (flat(this.pos, G.camera.position) > 110) return void (o.kerb = q.cross && nav?.crossing(q) === 'wait' ? { since: G.time, light: true, next: G.time + 1 } : null);
    if (q.cross) {
      if (nav.crossing(q)) return void (o.kerb = nav.crossing(q) === 'wait' ? { since: G.time, light: true, next: G.time + 1 } : null);
      // The first of the two points is the near kerb.
      if (!from?.cross) return;
      let best = null;
      let bd = 14 * 14;
      for (const c of nav.cross) {
        const d = (c.x - this.pos.x) ** 2 + (c.z - this.pos.z) ** 2;
        if (d < bd) [best, bd] = [c, d];
      }
      if (best) o.kerb = { since: G.time, c: best, next: G.time + rnd(0.15, 0.6) };
      return;
    }
    const c = !this.boards && (q.y ?? this.pos.y) - this.pos.y < 0.7 && kerbOn(this.pos, q);
    if (c) o.kerb = { since: G.time, c, next: G.time + rnd(0.2, 0.7), off: c.off };
  }

  /** Stands at the kerb, looks both ways, and goes when it is safe. True: goes on. */
  looksOut(o, q) {
    const k = o.kerb;
    // Up to the kerb first.
    if (k.off > 0.9 && !k.there) {
      if (k.c && Math.abs((this.pos.x - k.c.x) * -k.c.tz + (this.pos.z - k.c.z) * k.c.tx) > k.c.road.width / 2 + 0.95) return true;
      k.there = true;
      k.since = G.time;
    }
    this.crosses = k.c ?? null;
    if (G.time < k.next) {
      this.want = 0;
      return false;
    }
    if (k.light) {
      k.next = G.time + 0.6;
      // No car far and wide: half of them do not wait for the little green man.
      const bold = !this.lead && hash(this.uid * 41) < 0.5 && G.time - k.since > 3.5;
      if (G.nav?.crossing(q) === 'wait' && !(bold && this.clearRoad(q))) {
        this.want = 0;
        return false;
      }
    } else if (!dare(k.c, G.time - k.since, 1.5 * this.pace)) {
      k.next = G.time + 0.25;
      this.want = 0;
      // Left, right, left again.
      const side = Math.sin((G.time - k.since) * 1.7 + this.uid) > 0 ? 1 : -1;
      this.watch = { x: this.pos.x + k.c.tx * 9 * side, y: this.pos.y, z: this.pos.z + k.c.tz * 9 * side };
      this.watchUntil = G.time + 0.6;
      return false;
    }
    if (k.c && G.time - k.since > 1.2 && thanks(this) && !this.body.over && G.vehicles.list.some((v) => v.pilot?.gives === k.c)) void this.play('wave', { loop: false, full: false });
    o.kerb = null;
    this.crosses = null;
    // Across the open street one does not dawdle.
    o.haste = G.time + (k.c ? k.c.road.width / 1.7 : 4);
    return true;
  }

  clearRoad(q) {
    const c = kerbOn(this.pos, q);
    return !c || dare(c, 0, 1.3);
  }

  /** The way with the shorter turn round a car that stands in it, or null if it does not. */
  around(car, rest) {
    const { x, z } = car.pos ?? car;
    const h = car.heading ?? car.h;
    const hw = car.width / 2 || car.hw;
    const hl = car.length / 2 || car.hl;
    if (!(hw && hl)) return null;
    const s = Math.sin(h);
    const c = Math.cos(h);
    const local = (p) => [(p.x - x) * c - (p.z - z) * s, (p.x - x) * s + (p.z - z) * c];
    const cuts = (a, b) => {
      let t0 = 0;
      let t1 = 1;
      for (const [i, half] of [[0, hw + 0.1], [1, hl + 0.1]]) {
        const d = b[i] - a[i];
        if (Math.abs(d) < 1e-6) {
          if (Math.abs(a[i]) >= half) return false;
          continue;
        }
        const u = (-half - a[i]) / d;
        const v = (half - a[i]) / d;
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
      }
      return t0 < t1;
    };
    const from = local(this.pos);
    // Points of the way that lie under the car are left out.
    const n = rest.findIndex((p, i) => {
      const [a, b] = local(p);
      return i === rest.length - 1 || Math.abs(a) > hw + 0.3 || Math.abs(b) > hl + 0.3;
    });
    const goal = local(rest[n]);
    if (!cuts(from, goal)) return null;
    const w = hw + 0.6;
    const l = hl + 0.6;
    const corners = [[w, l], [w, -l], [-w, -l], [-w, l]];
    let best = null;
    for (let i = 0; i < 4; i++) for (const turn of [1, 3]) {
      if (cuts(from, corners[i])) continue;
      const way = [corners[i]];
      while (way.length < 3 && cuts(way.at(-1), goal)) way.push(corners[(i + turn * way.length) % 4]);
      const all = [from, ...way, goal];
      const points = way.map(([a, b]) => ({ x: x + a * c + b * s, z: z - a * s + b * c }));
      let cost = this.free(points[0]) ? 0 : 9;
      for (let k = 1; k < all.length; k++) cost += Math.hypot(all[k][0] - all[k - 1][0], all[k][1] - all[k - 1][1]);
      if (!best || cost < best.cost) best = { cost, points };
    }
    return best && [...best.points, ...rest.slice(n)];
  }

  /** Nobody stands in anybody else: whoever waits at the same kerb makes room. */
  spread(dt) {
    let x = 0;
    let z = 0;
    for (const o of this.near) {
      if (o.gone || o.seated || o.vehicle || o.isPlayer) continue;
      const dx = this.pos.x - o.pos.x;
      const dz = this.pos.z - o.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.56) continue;
      x += d > 1e-3 ? dx / d : Math.sin(this.uid);
      z += d > 1e-3 ? dz / d : Math.cos(this.uid);
    }
    if (!x && !z) return;
    const d = Math.hypot(x, z);
    const to = { x: this.pos.x + (x / d) * 0.4, z: this.pos.z + (z / d) * 0.4 };
    // Off the kerb into the traffic is no room.
    if (d < 0.1 || (G.world.surface(to.x, to.z) === 0 && G.world.surface(this.pos.x, this.pos.z) !== 0)) return;
    this.move((x / d) * 0.32, (z / d) * 0.32, dt);
  }

  free(to) {
    const d = flat(to, this.pos);
    if (d < 0.3) return true;
    const dx = (to.x - this.pos.x) / d;
    const dz = (to.z - this.pos.z) / d;
    return G.world.solid.ray(this.pos.x, this.pos.y + 0.6, this.pos.z, dx, dz, d) >= d - 0.05;
  }

  act(dt) {
    const o = this.order;
    this.want = 0;
    if (this.state !== 'foot' || this.health <= 0) return;
    // Startled by a car, or on the way out of its path.
    if (this.leap || G.time < (this.held ?? 0)) return;
    switch (o?.kind) {
      case 'walk':
        if (this.go(o, dt, o.speed)) {
          this.order = null;
          o.done(true);
        }
        break;
      case 'follow': {
        const t = o.target;
        const d = flat(t.pos, this.pos);
        if (t.vehicle && t.vehicle !== this.vehicle && d < 9 && !o.boarding) {
          const free = this.freeSeat(t.vehicle);
          if (free) {
            o.boarding = true;
            // Others who follow take another seat meanwhile.
            const taken = t.vehicle.claims ??= new Map();
            taken.set(free, this);
            this.enter(t.vehicle, free).then(() => {
              if (taken.get(free) === this) taken.delete(free);
              this.set_({ kind: 'follow', target: t });
            });
          }
          break;
        }
        if (d > 2.4) {
          o.to = { x: t.pos.x, z: t.pos.z, y: t.pos.y };
          o.stop = 1.7;
          o.next ??= G.time + 0.8;
          if (d > 45 && !t.vehicle && G.time > (o.later ?? 0)) {
            o.later = G.time + 1;
            this.catchUp(t);
          }
          this.go(o, dt, d > 6 ? RUN * 1.15 : clamp(d * 0.7, WALK, 3));
        } else {
          o.way = null;
          this.face(t.pos.x, t.pos.z, dt, 4);
        }
        break;
      }
      case 'flee': {
        this.fear = 1;
        if (!o.way) {
          const away = Math.atan2(this.pos.x - o.from.x, this.pos.z - o.from.z) + rnd(-0.6, 0.6);
          const x = this.pos.x + Math.sin(away) * 26;
          const z = this.pos.z + Math.cos(away) * 26;
          const { nav } = G;
          o.to = nav?.deck(this.pos) ? nav.errand(this.pos.x, this.pos.z, Math.random, this.pos.y) ?? nav.wander(this.pos.x, this.pos.z, away, Math.random, this.pos.y) : nav?.pavement(x, z, 24) ?? { x, z };
        }
        if (this.go(o, dt, RUN * 1.2 * this.pace)) o.way = null;
        if (G.time > o.until) {
          this.fear = 0;
          this.order = null;
        }
        break;
      }
      case 'duck':
        // Down where he stands, until it has been quiet for a while; then away.
        this.fear = 1;
        if (this.body.loop !== 'cower') void this.play('cower', { loop: true, fade: 0.18 });
        if (G.time > o.until) this.flee(o.from, rnd(5, 9));
        break;
      case 'film':
        this.face(o.at.x, o.at.z, dt, 5);
        if (G.time > o.until) this.set_(null);
        break;
      case 'help':
        if (o.who.gone || o.who.vehicle || G.time > o.until) this.set_(null);
        else if (!o.there) {
          o.to = o.who.pos;
          if (this.go(o, dt, RUN * 0.8) || flat(this.pos, o.to) < 0.95) o.there = G.time;
        } else {
          this.face(o.who.pos.x, o.who.pos.z, dt, 7);
          if (this.body.loop !== 'kneel') void this.play('kneel', { loop: true, fade: 0.3 });
        }
        break;
      case 'beside':
        G.peds.street.beside(this, o, dt);
        break;
      case 'yield':
        // Hands up in front of a gun until it has been gone for a while.
        this.face(o.target.pos.x, o.target.pos.z, dt, 7);
        if (G.time > o.until) this.flee(o.target, rnd(6, 10));
        break;
      case 'fight':
        if (!o.target || o.target.health <= 0 || o.target.gone) this.order = null;
        // Once the blow is on its way its direction stands.
        else if (!o.held) this.face(o.target.pos.x, o.target.pos.z, dt, 9);
        break;
      default:
        this.life?.(dt);
    }
  }

  claimed(v, seat) {
    const p = v.claims?.get(seat);
    return !!p && p !== this && !p.gone && p.health > 0;
  }

  freeSeat(v) {
    for (let s = 1; s < v.seats; s++) if (!v.riders.some((r) => r.seat === s) && !this.claimed(v, s)) return s;
    return 0;
  }

  /**
   * How many frames one step of thinking serves. Whoever is far off thinks, steers and feels the walls in every second or
   * third frame, for the time since; the way he goes he goes in all of them. Whom nobody sees stands still in between.
   */
  calm() {
    const { body } = this;
    const d = body.distance;
    if (!(d > 12) || this.beware === G.frame || !this.ambient || this.state !== 'foot' || !this.onGround || this.vehicle || this.busy || this.leap || this.fear || this.health <= 0 ||
      this.over || G.time < (this.held ?? 0) || (this.order && !CALM[this.order.kind])) return 1;
    // On the carriageway and at the kerb one keeps one's eyes open, and so does whoever goes along.
    const way = this.lead?.order ?? this.order;
    if (way?.kerb || way?.haste) return 1;
    return !body.shown ? 6 : d > 40 ? 3 : d > 18 ? 2 : 1;
  }

  update(frame) {
    const after = this.calm();
    if (after > 1 && (G.frame + this.uid) % after) {
      // Never more than a twentieth of a second at once, a tenth out of sight: on a slow machine that is every frame again.
      if (after === 6) {
        if (this.owed + frame * 2 < 0.101 && !this.body.appears(this.pos)) {
          this.owed += frame;
          this.behind += frame;
          return;
        }
      } else if (this.owed + frame * 2 < 0.0505) {
        this.owed += frame;
        if (this.speed && !this.seated) {
          const v = this.speed * frame;
          this.pos.x += Math.sin(this.heading) * v;
          this.pos.z += Math.cos(this.heading) * v;
        }
        return this.draw(frame);
      }
    }
    const dt = frame + this.owed;
    // The part of it he has not walked yet, either.
    frame += this.behind;
    this.owed = this.behind = 0;
    this.tick(dt);
    if (this.gone) return;
    if (this.vehicle) {
      // Somebody who follows gets out with the one followed.
      const o = this.order;
      if (o?.kind === 'follow' && !o.target.vehicle && Math.abs(this.vehicle.speed) < 1) this.leave();
      return this.draw(frame);
    }
    this.act(dt);
    if (this.gone) return;
    const { body } = this;
    body.stance = this.order?.kind === 'fight' && !body.held ? 'guard' : null;
    if (this.state === 'foot') {
      const far = flat(this.pos, G.camera.position) > 70;
      // Far away nobody minds the walls: whoever strayed behind one is put back in the street before it shows.
      if (this.ambient && !this.seated && this.pos.y < 300 && (G.frame + this.uid) % (far ? 40 : 90) === 0) {
        const out = G.world.built(this.pos.x, this.pos.z) && G.world.solid.outside(this.pos.x, this.pos.z, this.pos.y + 0.3);
        if (out) {
          this.pos.set(out.x, G.world.height(out.x, out.z, this.pos.y + 0.6), out.z);
          if (this.order) this.order.way = null;
        }
      }
      this.speed = damp(this.speed, this.want, this.want > this.speed ? 5 : 9, dt);
      if (this.speed < 0.03) this.speed = 0;
      if (!this.seated && (this.speed || !this.onGround || (G.frame + this.uid) % 20 === 0))
        this.real = this.move(Math.sin(this.heading) * this.speed, Math.cos(this.heading) * this.speed, frame, far, dt);
      else this.real = 0;
      // Against a wall or a car the feet do not go on walking on the spot.
      if (this.speed > 0.4 && this.real < this.speed * 0.55 && !this.seated) this.speed = damp(this.speed, this.real + 0.2, 12, dt);
      if (!this.speed && !far && this.near?.length && !this.seated && this.order?.kind !== 'fight') this.spread(dt);
      // The steps of whoever passes close by, never at the cost of another sound.
      if (this.speed && !G.player?.vehicle && flat(this.pos, G.camera.position) < 13) this.steps(dt, 0.4, 0.5);
      // A glance at whoever comes close.
      const me = G.player;
      if (this.ambient && !this.watch && !this.fear && me && !me.vehicle && (G.frame + this.uid) % 50 === 0 && Math.random() < G.peds.street.interest(me) && flat(this.pos, me.pos) < 6.5 && Math.abs(wrap(Math.atan2(me.pos.x - this.pos.x, me.pos.z - this.pos.z) - this.heading)) < 1.2) {
        this.watch = me;
        this.watchUntil = G.time + rnd(0.9, 2.4);
      }
      const w = this.watch;
      if (w && G.time < this.watchUntil) {
        this.body.look = w;
        const at = w.pos ?? w;
        if (!this.speed && !this.seated && !this.body.loop && Math.abs(wrap(Math.atan2(at.x - this.pos.x, at.z - this.pos.z) - this.heading)) > 0.9) this.face(at.x, at.z, dt, 5);
      } else this.watch = this.body.look = null;
      const talk = G.time < (this.talking ?? 0) && !this.body.loop && !this.speed;
      if (talk && !this.body.over) this.body.overlay('talk');
      else if (!talk && this.body.over === 'talk') this.body.overlay(null);
    }
    this.draw(frame);
  }
}
