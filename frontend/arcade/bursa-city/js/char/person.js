/** What everybody on the street shares: a place, a body, health, falling over, getting into and out of vehicles. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, dampAngle, wrap } from '../core/g.js';
import { Models } from '../veh/models.js';
import { SURF } from '../world/data.js';
import { Body } from './body.js';
import { Clips } from './rig.js';
import { Ragdoll } from './ragdoll.js';
import { PEOPLE, taken } from '../game/tough.js';

const RADIUS = 0.28;
/** What a shoe sounds like on each surface. */
const STEPS = {
  [SURF.asphalt]: 'asphalt', [SURF.service]: 'asphalt', [SURF.apron]: 'asphalt', [SURF.walk]: 'paved', [SURF.paved]: 'paved',
  [SURF.concrete]: 'paved', [SURF.building]: 'tile', [SURF.lawn]: 'grass', [SURF.pitch]: 'grass', [SURF.yard]: 'grass', [SURF.rail]: 'gravel',
  [SURF.crop]: 'grass', [SURF.soil]: 'grass', [SURF.track]: 'gravel',
};
const tmp = new THREE.Vector3();

/** Seat points in the frame of the vehicle: 0 driver, 1 beside, 2 and 3 behind, then further rows. */
export function seatPoint(vehicle, seat, out = new THREE.Vector3()) {
  const at = vehicle.look.model.at;
  if (at.seat) return out.copy(at.seat).setZ(at.seat.z - (seat ? 0.42 : 0));
  const l = at.seat_fl ?? at.seat_fr;
  const r = at.seat_fr ?? new THREE.Vector3(-l.x, l.y, l.z);
  const row = Math.floor(seat / 2);
  out.copy(seat % 2 ? r : l);
  out.z -= row * 0.86;
  return out;
}

/** Where somebody stands to get in or out. */
export function doorPoint(vehicle, seat, out = new THREE.Vector3()) {
  // The driver of a bus uses the front door at the kerb like everybody else.
  if (vehicle.id === 'citybus' && seat < 2) return vehicle.point(-vehicle.width / 2 - 0.42, 0, 3.8, out);
  const p = seatPoint(vehicle, seat, tmp);
  const side = vehicle.bike ? 1 : Math.sign(p.x) || 1;
  return vehicle.point(side * (vehicle.width / 2 + 0.42), 0, vehicle.bike ? 0 : p.z + 0.1, out);
}

export const blocked = (p, from) => {
  const w = G.world;
  if (w.solid.between(from.x, from.z, p.x, p.z, p.y + 0.5)) return true;
  if (w.surface(p.x, p.z) === SURF.building) return true;
  const q = { x: p.x, z: p.z };
  w.solid.push(q, RADIUS, p.y);
  return Math.hypot(q.x - p.x, q.z - p.z) > 0.25;
};

let serial = 1;

export class Person {
  constructor(model, { x, z, y, heading = 0, variant = 0, name = '', scale, tone } = {}) {
    this.uid = serial++;
    this.model = model;
    this.name = name;
    this.pos = new THREE.Vector3(x, 0, z);
    this.pos.y = y ?? G.world.height(x, z);
    this.vel = new THREE.Vector3();
    this.heading = heading;
    this.speed = 0;
    this.health = 100;
    this.armor = 0;
    this.vehicle = null;
    this.seat = 0;
    this.state = 'foot';
    this.onGround = true;
    this.gone = false;
    this.body = new Body(model, { variant: typeof variant === 'number' ? variant : 0, scale, tone });
  }

  play(clip, options = {}) {
    if (this.state === 'ragdoll' && clip !== 'idle') return Promise.resolve(false);
    if (this.state === 'ragdoll') return Promise.resolve(true);
    return this.body.play(clip, options);
  }

  get clips() {
    return Clips;
  }

  /** A footfall for every step, on whatever lies there. */
  steps(dt, loud = 1, priority) {
    const v = Math.abs(this.speed);
    if (v < 0.4) return (this.stride = 0.3);
    this.stride = (this.stride ?? 0.3) + v * dt;
    if (this.stride < (v < 2 ? 0.72 : v < 4.5 ? 1.15 : 1.75)) return;
    this.stride = 0;
    this.surface = this.pos.y > 300 ? 'tile' : G.sky.snow > 0.4 ? 'snow' : STEPS[G.world.surface(this.pos.x, this.pos.z)] ?? 'asphalt';
    G.audio?.play?.(`step_${this.surface}`, { at: this.pos, volume: loud * (v < 2 ? 0.5 : v < 4.5 ? 0.75 : 1), priority });
  }

  /** Walks with the wanted ground velocity; walls, cars and steps have their say. */
  move(vx, vz, dt, cheap = false) {
    const w = G.world;
    const p = this.pos;
    const x = p.x;
    const z = p.z;
    // Never further at once than half one's own width, or a runner on a slow machine ends up behind the wall.
    const n = cheap ? 1 : Math.max(1, Math.ceil((Math.hypot(vx, vz) * dt) / (RADIUS * 0.6)));
    if (!cheap) this.touch = null;
    for (let i = 0; i < n; i++) {
      p.x += (vx * dt) / n;
      p.z += (vz * dt) / n;
      if (!cheap) this.touch = w.solid.push(p, RADIUS, p.y) ?? this.touch;
    }
    if (!cheap) {
      this.bumped = G.vehicles?.block(p, RADIUS, p.y) ?? null;
      // A car can push somebody into a wall; the wall wins.
      if (this.bumped) {
        w.solid.push(p, RADIUS, p.y);
        // Never through it, however hard the push.
        if (w.solid.between(x, z, p.x, p.z, p.y + 0.5)) {
          p.x = x;
          p.z = z;
        }
      }
    }
    const h = w.height(p.x, p.z, p.y + 0.6);
    if (h > p.y + 0.75 && this.onGround) {
      p.x = x;
      p.z = z;
    } else if (this.onGround) {
      if (h < p.y - 0.6) this.onGround = false;
      else p.y = Math.abs(h - p.y) < 0.02 ? h : damp(p.y, h, 22, dt);
    }
    if (!this.onGround) {
      this.vel.y -= 13 * dt;
      p.y += this.vel.y * dt;
      const g = w.height(p.x, p.z, Math.max(p.y, h) + 0.3);
      if (p.y <= g && this.vel.y <= 0) {
        p.y = g;
        this.onGround = true;
        const fall = -this.vel.y;
        this.vel.y = 0;
        this.landed?.(fall);
      }
    }
    return Math.hypot(p.x - x, p.z - z) / Math.max(dt, 1e-4);
  }

  teleport(x, z, heading = this.heading, y) {
    if (this.vehicle) this.detach();
    this.stand();
    this.pos.set(x, y ?? G.world.height(x, z), z);
    this.vel.set(0, 0, 0);
    this.heading = heading;
    this.speed = 0;
    this.onGround = true;
  }

  // ---- vehicles ---------------------------------------------------------------------------------------------------
  /** Sits down at once. */
  attach(vehicle, seat = 0) {
    this.stand();
    this.vehicle = vehicle;
    this.seat = seat;
    this.state = 'car';
    if (seat === 0) {
      vehicle.driver = this;
      vehicle.engine.on = !vehicle.wrecked;
      vehicle.asleep = false;
    } else if (!vehicle.riders.includes(this)) vehicle.riders.push(this);
    this.place = seatPoint(vehicle, seat);
    this.legs = seat > 1 ? 0.46 : 0.68;
    this.floor = vehicle.bike ? undefined : Models.floor(vehicle.look.model);
    const c = vehicle.spec.class;
    this.body.play(vehicle.bike ? (/bicycle/.test(c + vehicle.id) ? 'pedal' : 'ride_bike') : seat === 0 ? 'drive' : 'sit', { loop: true, fade: 0.25 });
    this.body.look = null;
    this.follow_();
  }

  detach() {
    const v = this.vehicle;
    if (!v) return;
    if (v.driver === this) v.driver = null;
    const i = v.riders.indexOf(this);
    if (i >= 0) v.riders.splice(i, 1);
    this.vehicle = null;
    this.state = 'foot';
    this.body.play('idle', { loop: true });
  }

  follow_() {
    const v = this.vehicle;
    this.heading = v.heading;
    v.point(this.place.x, 0, this.place.z, this.pos);
    this.speed = v.speed;
  }

  /** A free place next to the vehicle, first on the own side. */
  way(vehicle, seat) {
    const p = doorPoint(vehicle, seat);
    p.y = G.world.height(p.x, p.z, vehicle.pos.y + 0.8);
    if (!blocked(p, vehicle.pos)) return p;
    const s = seatPoint(vehicle, seat, tmp);
    const w = vehicle.width / 2 + 0.45;
    const l = vehicle.length / 2 + 0.5;
    for (const [x, z] of [[-Math.sign(s.x || 1) * w, s.z], [0, -l], [0, l], [w + 0.6, 0], [-w - 0.6, 0]]) {
      vehicle.point(x, 0, z, p);
      p.y = G.world.height(p.x, p.z, vehicle.pos.y + 0.8);
      if (!blocked(p, vehicle.pos)) return p;
    }
    return vehicle.point(0, vehicle.height, 0, p);
  }

  doorName(vehicle, seat) {
    return seat % 2 || vehicle.id === 'citybus' ? 'fr' : 'fl';
  }

  /** From the door into the seat; `over`: through the other door and across. */
  async climbIn(vehicle, seat, over = false) {
    const v = vehicle;
    const door = this.doorName(v, over ? seat ^ 1 : seat);
    const from = this.pos.clone();
    this.state = 'enter';
    this.busy = { vehicle: v, seat, t: 0, from, in: true, h: this.heading };
    if (!v.bike && seat < 2) v.door(door, true);
    G.audio?.play?.(v.id === 'citybus' ? 'bus_doors' : 'door_open', { at: this.pos });
    await this.wait(0.35);
    if (this.gone || this.state !== 'enter' || v.gone) return this.giveUp(v, door);
    this.busy.go = true;
    this.body.play('sit', { loop: true, fade: 0.45 });
    await this.wait(0.55);
    if (this.gone || this.state !== 'enter' || v.gone) return this.giveUp(v, door);
    this.busy = null;
    this.attach(v, seat);
    if (!v.bike && seat < 2) {
      v.door(door, false);
      G.audio?.play?.(v.id === 'citybus' ? 'bus_doors' : 'door_close', { at: this.pos });
    }
    return true;
  }
  giveUp(v, door) {
    v.door(door, false);
    // Placed elsewhere meanwhile, perhaps in another seat already: that stands.
    if (this.state === 'enter') {
      this.busy = null;
      this.state = 'foot';
    }
    if (!this.gone && this.state === 'foot') this.body.play('idle', { loop: true });
    return false;
  }

  /** Out of the seat; from a moving vehicle it hurts. */
  climbOut() {
    const v = this.vehicle;
    if (!v) return Promise.resolve(false);
    const { seat } = this;
    const fast = Math.hypot(v.vx, v.vz);
    const to = this.way(v, seat);
    const door = this.doorName(v, seat);
    const vx = v.vx;
    const vz = v.vz;
    this.detach();
    this.pos.copy(to);
    this.onGround = true;
    this.vel.set(0, 0, 0);
    this.heading = v.heading;
    if (!v.bike && seat < 2) {
      v.door(door, true);
      G.audio?.play?.(v.id === 'citybus' ? 'bus_doors' : 'door_open', { at: this.pos });
    }
    if (fast > 6) {
      this.ragdoll({ x: vx * 0.85, y: 1, z: vz * 0.85 });
      this.hurt((fast - 5) * 2.2, null);
    }
    this.wait(0.5).then(() => {
      if (!v.gone && !v.bike) v.door(door, false);
    });
    return this.wait(0.3).then(() => true);
  }

  /** Promise on the clock of the game. */
  wait(seconds) {
    return new Promise((done) => (this.timers ??= []).push({ left: seconds, done }));
  }

  hurt(amount, by) {
    if (this.health <= 0) return;
    this.health = Math.max(0, this.health - taken(amount, PEOPLE));
    if (this.health <= 0) this.dead?.(by);
  }

  // ---- falling over -----------------------------------------------------------------------------------------------
  ragdoll(velocity = { x: 0, y: 0, z: 0 }, options = {}) {
    if (this.gone) return;
    if (this.vehicle) this.detach();
    const v = new THREE.Vector3(velocity.x ?? 0, velocity.y ?? 0, velocity.z ?? 0);
    if (this.doll) {
      this.doll.push(v);
      this.down = 0;
      return;
    }
    const solved = this.body.now();
    this.body.end(false);
    this.body.matrix.makeRotationY(this.heading).setPosition(this.pos);
    this.doll = new Ragdoll(this.body.kind, solved, this.body.matrix, v, options);
    this.body.ragdoll = this.doll;
    this.body.main = true;
    this.state = 'ragdoll';
    this.down = 0;
    this.busy = this.over = this.dashing = null;
    if (this.seated) {
      this.seated = this.seated.taken = null;
      this.body.held = null;
      this.body.overlay(null);
    }
  }

  /** Ends a ragdoll without getting up. */
  stand() {
    if (!this.doll) return;
    this.doll = null;
    this.body.ragdoll = null;
    this.body.main = this.isPlayer ?? false;
    this.body.loop = null;
    this.state = 'foot';
  }

  fallen(dt) {
    const d = this.doll;
    d.update(dt);
    const e = d.root.elements;
    const hip = d.pose.h;
    // The feet of somebody lying are where the hips are.
    tmp.set(hip[0], hip[1], hip[2]).multiplyScalar(this.body.kind.hipY).add(new THREE.Vector3(...this.body.kind.at[1])).applyMatrix4(d.root);
    this.pos.x = tmp.x;
    this.pos.z = tmp.z;
    this.pos.y = Math.min(tmp.y, G.world.height(tmp.x, tmp.z, tmp.y + 0.5));
    this.speed = 0;
    if (!Number.isFinite(e[12] + this.pos.x)) return this.stand();
    this.down += dt;
    if (this.health <= 0) return;
    if ((d.resting && this.down > 1.3) || this.down > 6) {
      const up = d.up();
      this.stand();
      if (up?.heading !== undefined) this.heading = up.heading;
      const out = this.pos.y < 300 && G.world.solid.outside(this.pos.x, this.pos.z, this.pos.y + 0.3);
      if (out) Object.assign(this.pos, { x: out.x, z: out.z });
      this.pos.y = G.world.height(this.pos.x, this.pos.z, this.pos.y + 0.5);
      this.state = 'up';
      this.body.last.copy(d.pose);
      this.body.last.h.fill(0);
      this.body.play('get_up', { loop: false, fade: 0.3, full: true }).then(() => {
        if (this.state === 'up') this.state = 'foot';
      });
    }
  }

  // ---- one frame --------------------------------------------------------------------------------------------------
  tick(dt) {
    if (this.timers?.length) {
      for (const t of [...this.timers]) if ((t.left -= dt) <= 0) {
        this.timers.splice(this.timers.indexOf(t), 1);
        t.done();
      }
    }
    if (this.doll) this.fallen(dt);
    if (this.vehicle) {
      if (this.vehicle.gone) {
        const v = this.vehicle;
        this.detach();
        this.pos.copy(v.pos);
        this.pos.y = G.world.height(v.pos.x, v.pos.z, v.pos.y + 0.8);
      } else this.follow_();
    }
  }

  draw(dt) {
    const b = this.body;
    const v = this.vehicle;
    b.speed = this.state === 'foot' ? this.speed : 0;
    if (v) {
      if (b.loop === 'pedal') b.loopRate = clamp(v.speed / 3.2, 0, 2.2);
      b.lean = v.bike ? 0 : clamp(-(v.w ?? 0) * v.speed * 0.012, -0.12, 0.12);
      // The driver of a closed vehicle far away is not worth a call.
      if (!this.isPlayer && !v.bike && (v.eye ?? 0) > 45) return b.hidden || ((b.hidden = true), b.update(dt, this.pos, this.heading));
      b.hidden = false;
      const { x, y, z } = this.place;
      const wheel = v.driver === this ? v.rim() : null;
      // The seat is moved up until the wheel is in reach.
      const up = (this.shift = wheel && !v.bike ? clamp(v.look.model.at.steer.z - z - 0.46, 0, 0.13) : 0);
      b.tilt = !wheel ? 0 : !v.bike ? 0.1 : v.spec.class === 'bicycle' ? 0.2 : 0;
      return b.update(dt, this.pos, this.heading, { matrix: v.look.group.matrix, x, y, z: z + up, wheel, floor: this.floor, legs: this.legs - up, eyes: this.isPlayer && G.cam?.within });
    }
    if (this.busy?.go) {
      // Slides over the sill while sitting down.
      const { busy } = this;
      busy.t = Math.min(1, busy.t + dt / 0.55);
      const t = busy.t * busy.t * (3 - 2 * busy.t);
      const seat = seatPoint(busy.vehicle, busy.seat);
      const goal = busy.vehicle.point(seat.x, 0, seat.z, new THREE.Vector3());
      const at = busy.from.clone().lerp(goal, t);
      const lift = busy.vehicle.pos.y + seat.y;
      this.heading = dampAngle(this.heading, busy.vehicle.heading, 9, dt);
      const h = b.hipAt?.[1] ?? seat.y;
      at.y = busy.from.y * (1 - t) + (lift - h) * t;
      b.hidden = false;
      return b.update(dt, at, this.heading);
    }
    // Nobody stands in the lens.
    const eye = G.camera?.position;
    b.hidden = !!this.invisible || (this !== G.player && !!eye && Math.hypot(eye.x - this.pos.x, eye.z - this.pos.z) < 0.5 && Math.abs(eye.y - this.pos.y - 1) < 1.2);
    b.update(dt, this.pos, this.heading);
  }

  /** Turns towards a point; returns the remaining angle. */
  face(x, z, dt, rate = 8) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    this.heading = dampAngle(this.heading, want, rate, dt);
    return Math.abs(wrap(want - this.heading));
  }

  dispose() {
    if (this.gone) return;
    this.detach();
    this.gone = true;
    this.body.dispose();
    for (const t of this.timers ?? []) t.done();
    this.timers = null;
  }
}
