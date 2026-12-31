/** What everybody on the street shares: a place, a body, health, falling over, getting into and out of vehicles. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, dampAngle, wrap } from '../core/g.js';
import { Models } from '../veh/models.js';
import { SURF } from '../world/data.js';
import { Body } from './body.js';
import { Boarding, EXIT_RATE, describe } from './boarding.js';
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
const M = new THREE.Matrix4();
const underfoot = (x, z, y) => G.world.height(x, z, y + 0.4);

/** Everything the way into a vehicle needs, or null where there is none (yet). */
function wayIn(v, seat, over) {
  const { model } = v.look;
  if (seat > 1 || (v.bike && seat) || (v.id === 'citybus' && seat) || !(model.at.seat ?? model.at.seat_fl)) return null;
  const rim = v.rim?.();
  let wheel = null;
  if (rim?.grips) wheel = { at: [0, rim.grips[0].at.y, rim.grips[0].at.z], r: Math.abs(rim.grips[0].at.x) };
  else if (rim) wheel = { at: rim.at.toArray(), axis: rim.axis.toArray(), r: rim.R };
  const info = describe(model, { width: v.width, floor: v.bike ? 0 : Models.floor(model), wheel, bus: v.id === 'citybus', bike: !!v.bike });
  const mirror = !info.bus && !info.bike && (over ? seat === 0 : seat === 1);
  const way = new Boarding(info, { mirror, drives: seat === 0 && !over });
  // Again with the ground as it lies there.
  const g = (x, z) => {
    v.point(x, 0, z, tmp);
    const y = G.world.height(tmp.x, tmp.z, v.pos.y + 0.6) - tmp.y;
    return Math.abs(y) < 0.5 ? y : 0;
  };
  const [x, , z] = way.stand;
  return new Boarding(info, { mirror, drives: seat === 0 && !over, g0: g(x, z), g1: g(x, z + 0.4) });
}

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
  // Everything that comes later is named here, in this order: objects of one shape are read several times as fast. Numbers begin
  // as numbers, or every change would leave garbage behind.
  isPlayer = false; ambient = false; who = undefined; kid = undefined; lead = undefined; mates = undefined; friend = undefined; lawOfficer = undefined;
  order = null; think = null; life = undefined; seated = undefined; near = undefined; walks = undefined; watch = null; watchUntil = 0;
  busy = undefined; leap = undefined; held = undefined; over = undefined; fear = 0; owed = 0; behind = 0; beware = -9; want = 0; real = 9;
  touch = null; bumped = null; tight = 0; trip = undefined; step = undefined; offRoad = undefined; idler = undefined; texts = undefined; talks = undefined;
  pause = undefined; doing = undefined; glass = undefined; talking = 0; chat = undefined; chatAt = 0; greets = 0; stride = 0.3; surface = undefined; timers = undefined;
  place = undefined; legs = 0; floor = undefined; across = 0; shift = 0; doll = undefined; invisible = undefined; scene = undefined; boards = undefined; wasFar = undefined; toFar = undefined;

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
    this.body.who = this;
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

  /** Walks with the wanted ground velocity; walls, cars and steps have their say. `whole`: seconds since the last call, if more than those to walk. */
  move(vx, vz, dt, cheap = false, whole = dt) {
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
      else p.y = Math.abs(h - p.y) < 0.02 ? h : damp(p.y, h, 22, whole);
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
    this.unride();
    if (this.state === 'enter' || this.state === 'leave') this.state = 'foot';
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
    const carried = !!this.busy?.ride;
    this.unride();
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
    // Put there out of nothing: no limb has to find its way.
    if (!carried) this.body.fade = 0;
    this.body.look = null;
    this.follow_();
  }

  /** Whatever way in or out was going on is over. */
  unride() {
    const { busy } = this;
    this.body.board = null;
    if (!busy) return;
    this.busy = null;
    busy.done?.(false);
    if (busy.ride && busy.door && !busy.in) busy.vehicle.door?.(busy.door, false);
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
    const ride = this.body.shown ? wayIn(v, seat, over) : null;
    this.busy = { vehicle: v, seat, t: 0, from, in: true, h: this.heading };
    if (ride) return this.ridden(v, seat, door, ride, over);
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
  /** By the handle, over the sill and down, the door shut behind. */
  async ridden(v, seat, door, ride, over) {
    this.busy.ride = ride;
    this.busy.rate = this.isPlayer ? 1.95 : 1.4;
    this.busy.door = door;
    this.body.overlay(null);
    this.enterFrame(v);
    const left = () => (ride.time - this.busy.t) / this.busy.rate;
    G.audio?.play?.(v.id === 'citybus' ? 'bus_doors' : v.bike ? 'land' : 'door_open', { at: this.pos, volume: v.bike ? 0.3 : 1 });
    const shut = Math.max(0.1, left() - 0.28);
    await this.wait(shut);
    if (this.gone || this.state !== 'enter' || v.gone) return this.giveUp(v, door);
    if (!v.bike) G.audio?.play?.(v.id === 'citybus' ? 'bus_doors' : 'door_close', { at: this.pos });
    await this.wait(0.24);
    if (this.gone || this.state !== 'enter' || v.gone) return this.giveUp(v, door);
    if (!v.bike) v.door(door, false);
    this.attach(v, seat);
    // In on the wrong side: across to the own seat.
    this.across = over ? 1 : 0;
    return true;
  }
  /** From here on the body is placed in the frame of the vehicle; it goes on from where it is. */
  enterFrame(v) {
    const b = this.body;
    b.end(false);
    M.copy(v.look.group.matrix);
    if (b.scale !== 1) M.multiply(new THREE.Matrix4().makeScale(b.scale, b.scale, b.scale));
    b.rebase(M.invert().multiply(b.matrix));
    b.cut(0.32);
  }
  leaveFrame() {
    const b = this.body;
    const k = b.scale;
    M.makeRotationY(this.heading);
    if (k !== 1) M.multiply(new THREE.Matrix4().makeScale(k, k, k));
    M.setPosition(this.pos);
    b.rebase(M.invert().multiply(b.matrix));
    b.board = null;
    b.cut(0.25);
  }
  /** One frame of getting in or out; true when it is over. */
  riding(dt) {
    const { busy } = this;
    const { ride, vehicle: v } = busy;
    busy.t = busy.in ? Math.min(ride.time, busy.t + dt * busy.rate) : Math.max(0, busy.t - dt * busy.rate);
    if (!v.bike && busy.door) {
      const d = v.doors[busy.door];
      if (d) d.a = d.to = ride.door(busy.t);
    }
    const o = ride.at(busy.t);
    const k = this.body.scale;
    if (k !== 1) {
      o.hip.divideScalar(k);
      for (const l of [...o.hand, ...o.foot]) l.p.divideScalar(k);
    }
    this.body.board = o;
    this.body.hidden = !!(this.isPlayer && G.cam?.within);
    this.body.update(dt, this.pos, this.heading, { matrix: v.look.group.matrix });
    return !busy.in && busy.t < 0.3;
  }

  giveUp(v, door) {
    this.body.board = null;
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
  climbOut(quick = false) {
    const v = this.vehicle;
    if (!v) return Promise.resolve(false);
    const { seat } = this;
    const fast = Math.hypot(v.vx, v.vz);
    const to = this.way(v, seat);
    const door = this.doorName(v, seat);
    const vx = v.vx;
    const vz = v.vz;
    const near = !quick && fast < 1.2;
    const ride = near && this.body.shown && !v.gone && Math.hypot(to.x - v.pos.x, to.z - v.pos.z) < 6 ? wayIn(v, seat, false) : null;
    if (ride && !v.wrecked) {
      const [x, , z] = ride.stand;
      v.point(x, 0, z, tmp);
      tmp.y = G.world.height(tmp.x, tmp.z, v.pos.y + 0.8);
      if (!blocked(tmp, v.pos)) return this.ridesOut(v, ride, door, tmp.clone());
    }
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
      // Whoever jumps on purpose rolls off some of it, and away from the car.
      const s = this.isPlayer ? 0.62 : 0.85, side = this.isPlayer ? 2.6 * (Math.sign(v.local(to.x, to.z)[0]) || 1) : 0;
      this.ragdoll({ x: vx * s + Math.cos(v.heading) * side, y: this.isPlayer ? 1.8 : 1, z: vz * s - Math.sin(v.heading) * side });
      this.hurt(this.isPlayer ? Math.min(26, (fast - 6) * 1.5) : (fast - 5) * 2.2, null);
    }
    this.wait(0.5).then(() => {
      if (!v.gone && !v.bike) v.door(door, false);
    });
    return this.wait(0.3).then(() => true);
  }

  /** The way in backwards, somewhat faster. */
  ridesOut(v, ride, door, to) {
    const { body } = this;
    // Still in the seat: its own matrix is the frame to go on from.
    const was = body.matrix.clone();
    this.detach();
    body.matrix.copy(was);
    this.pos.copy(to);
    this.onGround = true;
    this.vel.set(0, 0, 0);
    this.state = 'leave';
    this.busy = { vehicle: v, ride, door: v.bike ? null : door, in: false, t: Math.min(ride.time, ride.i.bus ? 3.3 : 2.5), rate: EXIT_RATE * (this.isPlayer ? 1.7 : 1.35) };
    this.heading = v.heading + (v.bike ? -1.4 : ride.mirror || ride.i.bus ? Math.PI / 2 : -Math.PI / 2);
    this.enterFrame(v);
    if (!v.bike) G.audio?.play?.(v.id === 'citybus' ? 'bus_doors' : 'door_open', { at: this.pos });
    const { busy } = this;
    return new Promise((done) => (busy.done = done));
  }
  /** On both feet beside it. */
  outside() {
    const { busy } = this;
    if (!busy || busy.in) return;
    this.leaveFrame();
    this.busy = null;
    if (this.state === 'leave') this.state = 'foot';
    if (busy.door) {
      busy.vehicle.door(busy.door, false);
      if (busy.vehicle.id !== 'citybus') G.audio?.play?.('door_close', { at: this.pos });
    }
    busy.done?.(true);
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
    // Half way through a door the pose belongs to the frame of the vehicle, which the matrix still has.
    if (!this.busy?.ride) this.body.matrix.makeRotationY(this.heading).setPosition(this.pos);
    this.unride();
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
      this.body.from(d.pose);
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
      const { y, z } = this.place;
      this.across = this.across > 0.01 ? damp(this.across, 0, 6, dt) : 0;
      // Half out of his own window to shoot.
      const lean = this.isPlayer ? (G.combat?.driveby?.w ?? 0) : 0;
      const x = this.place.x * (1 - 2 * this.across) + Math.sign(this.place.x) * lean * Math.max(0, v.width / 2 - 0.12 - Math.abs(this.place.x));
      const wheel = v.driver === this ? v.rim() : null;
      // The seat is moved up until the wheel is in reach.
      const up = (this.shift = wheel && !v.bike ? clamp(v.look.model.at.steer.z - z - 0.46, 0, 0.13) : 0);
      b.tilt = !wheel ? 0 : !v.bike ? 0.2 : v.spec.class === 'bicycle' ? 0.2 : 0;
      return b.update(dt, this.pos, this.heading, { matrix: v.look.group.matrix, x, y: y + lean * 0.05, z: z + up, wheel, floor: this.floor, legs: this.legs - up, eyes: this.isPlayer && G.cam?.within });
    }
    if (this.busy?.ride) {
      if (this.busy.vehicle.gone || !this.busy.vehicle.look) return this.busy.in ? undefined : this.outside();
      if (this.riding(dt)) this.outside();
      return;
    }
    b.board = null;
    b.airborne = !this.onGround || !!this.over;
    b.ground = this.isPlayer && G.transit?.ride ? null : underfoot;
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

  /** Gives way to a blow or a shot from `by`. */
  jolt(by, amount, part) {
    const at = by?.pos ?? by;
    if (at?.x === undefined || this.doll || this.vehicle) return;
    this.body.flinch(this.pos.x - at.x, this.pos.z - at.z, this.heading, clamp(0.35 + amount / 40, 0.35, 1.1), part === 'head');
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
    this.unride();
    this.gone = true;
    this.body.dispose();
    for (const t of this.timers ?? []) t.done();
    this.timers = null;
  }
}
