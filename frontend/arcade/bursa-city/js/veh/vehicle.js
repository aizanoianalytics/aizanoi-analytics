/**
 * One vehicle: how it drives, what it hits, what breaks. The tyres work on a flat plane (forward, sideways, turning)
 * with a shared grip budget per axle; height, tilt and jumps come from the ground under the four wheels.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, TAU, clamp, damp, lerp, wrap, rnd } from '../core/g.js';
import { hidden } from '../gfx/seen.js';
import { inSight } from '../gfx/sight.js';
import { SURF } from '../world/data.js';
import { Look } from './models.js';
import { Pilot } from './pilot.js';
import { LIVERY, signs } from './signs.js';
import { toPaint } from './specs.js';
import { KNOCK, THIN, brush, drive, kindOf, steady, temper } from './arcade.js';
import { BURN, CARS, OWN, OWN_HIT, SCRAPE, taken } from '../game/tough.js';
import { SMOKE, TORN, smoking, tear, turnBack, wheelie } from '../game/stuntrules.js';
import { fitDoors } from '../game/transit/view.js';

const GRAV = 9.81;
/** share of the top speed where each gear ends */
const GEARS = [0.17, 0.31, 0.48, 0.67, 0.86, 1.02];
/** impact speed (m/s) at which street furniture gives way, and how much speed it takes */
const BREAK = { bin: [2, 0.6], bench: [3, 0.8], phone: [5, 1.6], postbox: [4, 1], sign: [99, 0], roadsign: [2, 0.4], lamp: [9, 4], signal: [8, 3], transformer: [11, 5], bush: [0, 0.5], cone: [0, 0.1], table: [2, 0.4], light: [8, 3] };
/** Middle of the left grip of a handlebar and the way it points outwards. */
const GRIPS = {
  motor: { at: [0.385, 1.185, 0.17], out: [1, -0.05, -0.13] },
  scooter: { at: [0.3, 1.106, 0.289], out: [1, 0, 0] },
  bicycle: { at: [0.228, 0.983, 0.155], out: [0.3, -0.3, -0.9] },
};
const TANK = { scooter: 8, motor: 12, truck: 300, bus: 250, minibus: 80, van: 70, tractor: 90, bicycle: 1 };
const WHEEL = { has: (n) => n.charCodeAt(0) === 119 && n.startsWith('wheel') };
const m4 = new THREE.Matrix4();
const rot = new THREE.Matrix4();
const body = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const hang = new THREE.Vector3();
const eul = new THREE.Euler();
const rimBody = new THREE.Matrix4();
let nextId = 1;

export class Vehicle {
  // As in char/person.js: one shape for all, whatever comes later.
  police = undefined; taxi = undefined; parked = undefined; keep = undefined; authorized = undefined; spinning = undefined; upright = undefined; lawEmpty = undefined;
  pilot = undefined; ambient = undefined; mission = undefined; burning = undefined; crew = undefined; crewed = undefined; up = undefined; first = undefined; hs = undefined;
  eye = 0; sighted = true; lit = false; lean = 0; accel = 0; side = 0; airTime = 0; trick = 0; righting = 0; shift = undefined; circ = undefined; gathered = undefined; clear = undefined;
  backing = false; crashWait = undefined; barNow = undefined; px = NaN; pz = NaN; ph = NaN;

  constructor(spec, { x, z, y, heading = 0, color, plate, locked = false, livery = 0, board = 14, taxi = false, police = false } = {}) {
    this.uid = nextId++;
    this.id = spec.id;
    this.spec = spec;
    this.name = spec.name;
    const { width, length, height, wheelbase, wheelRadius, mass, seats } = spec;
    Object.assign(this, { width, length, height, mass, seats, L: wheelbase, wr: wheelRadius });
    this.bike = /scooter|motor|bicycle/.test(spec.class);
    this.look = new Look(spec.id);
    const at = this.look.model.at;
    this.za = (at.wheel_fl ?? at.wheel_f).z;
    this.zb = (at.wheel_rl ?? at.wheel_r).z;
    this.track = this.bike ? 0 : (at.wheel_fl?.x ?? 0.7);
    this.wheels = [];
    for (const n of this.look.model.names)
      if (n.startsWith('wheel')) this.wheels.push({ name: n, slot: this.look.model.names.indexOf(n), at: at[n], front: /_f/.test(n), spin: rnd(0, TAU), y: 0 });
    this.inertia = (mass * (length * length + width * width)) / 12;
    this.rear = /shaheen|kestrel|bavyer|w123|truck|bus|van|tractor/.test(spec.id + spec.class) || this.bike;

    this.pos = new THREE.Vector3(x, y ?? G.world.carHeight(x, z), z);
    this.heading = heading;
    this.vx = this.vz = this.w = this.vy = 0;
    this.speed = 0;
    this.slip = 0;
    this.onGround = true;
    this.surface = 0;
    this.groundPitch = this.groundRoll = 0;
    /** springs: heave, pitch, roll and their speeds */
    this.sp = { h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 };
    this.steer = 0;
    /** what the driver does: steer −1 left … 1 right */
    this.control = { throttle: 0, brake: 0, steer: 0, hand: false };

    this.health = 100;
    this.dents = 0;
    this.broken = 0;
    this.burn = 0;
    this.locked = locked;
    this.driver = null;
    this.riders = [];
    this.engine = { on: false, rpm: 0, load: 0, gear: 1, type: spec.engine };
    this.siren = false;
    this.lights = false;
    this.horn = 0;
    this.radioStation = 0;
    this.blink = 0;
    this.doors = { fl: { a: 0, to: 0 }, fr: { a: 0, to: 0 }, bonnet: { a: 0, to: 0 }, boot: { a: 0, to: 0 } };
    this.upgrades = { engine: 0, brakes: 0, tyres: 0, lpg: false };
    this.fuelType = /diesel|heavy|tractor/.test(spec.engine) ? 'diesel' : 'petrol';
    this.fuelCapacity = TANK[spec.class] ?? 50;
    this.fuelLitres = this.fuelCapacity * rnd(0.35, 0.95);
    this.arrived = false;
    this.asleep = false;
    this.gone = false;
    this.near = [];
    this.posts = [];
    /** Seconds the driver and the tyres have not been asked about, and until when they are asked in every frame. */
    this.owed = 0;
    this.lively = 0;

    this.livery = livery || (spec.id === 'ambulans' ? LIVERY.ambulance : 0);
    this.board = board;
    this.setColor(color);
    if (taxi) this.asTaxi();
    if (police) this.asPolice();
    this.dirt = rnd(0.05, taxi || police ? 0.2 : 0.5);
    if (plate || !(taxi || police)) this.plate = plate ?? signs().text[signs().random()];
    G.scene.add(this.look.group);
    this.settle();
    this.draw(0);
  }

  asTaxi() {
    this.taxi = true;
    this.livery = LIVERY.taxi;
    this.setColor('taxi');
    this.look.show('taxisign', true);
    this.plate = signs().text[signs().taxi()];
  }
  asPolice() {
    this.police = true;
    this.livery = LIVERY.police;
    this.setColor('#eef0f2');
    this.look.show('lightbar', true);
    this.plate = signs().text[signs().police()];
  }
  get plate() {
    return this.plateText;
  }
  set plate(text) {
    this.plateText = String(text);
    this.plateCell = signs().claim(this.plateText, this);
  }
  setColor(c) {
    this.paint = toPaint(c, this.id);
    const h = (v) => Math.round(clamp(v, 0, 1) ** (1 / 2.2) * 255).toString(16).padStart(2, '0');
    this.color = `#${this.paint.map(h).join('')}`;
    this.dirt = Math.min(this.dirt ?? 0.1, 0.1);
  }
  setUpgrades(u) {
    Object.assign(this.upgrades, u);
  }
  get fuel() {
    return this.fuelLitres / this.fuelCapacity;
  }
  set fuel(v) {
    this.fuelLitres = clamp(v, 0, 1) * this.fuelCapacity;
  }
  get locked() {
    return this.isLocked;
  }
  set locked(v) {
    this.isLocked = !!v;
  }
  lock(v = true) {
    this.isLocked = !!v;
  }
  get wrecked() {
    return this.health <= 0;
  }
  /** Point in the car's own frame (x left, z forward) in the world. */
  point(x, y, z, out = new THREE.Vector3()) {
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const gy = Math.sin(this.groundPitch) * z + Math.sin(this.groundRoll) * x;
    return out.set(this.pos.x + c * x + s * z, this.pos.y + y + gy, this.pos.z - s * x + c * z);
  }
  /** The other way round: [left, forward] of a world point. */
  local(x, z) {
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    return [dx * c - dz * s, dx * s + dz * c];
  }
  door(name, open) {
    const d = this.doors[name];
    if (d) d.to = open ? 1 : 0;
    if (open && this.id === 'citybus') fitDoors(this.look, this.id);
  }
  honk(seconds = 0.4) {
    this.horn = Math.max(this.horn, seconds);
    G.emit('horn', { vehicle: this });
  }

  // ---- driving by itself ------------------------------------------------------------------------------------------
  drive(order = {}) {
    this.arrived = false;
    this.engine.on = !this.wrecked;
    this.asleep = false;
    if (this.pilot) this.pilot.order(order);
    else this.pilot = new Pilot(this, order);
    return this;
  }
  stop() {
    this.pilot = null;
    Object.assign(this.control, { throttle: 0, brake: 1, steer: 0, hand: true });
  }

  // ---- one frame --------------------------------------------------------------------------------------------------
  /**
   * May it go on for this frame the way it goes? Far off, or behind the camera, the driver and the tyres of a traffic car
   * have their say in every second or third frame, for the time since; it moves on in all of them. Never more than a
   * twentieth of a second at once: on a slow machine that is every frame again.
   */
  rolls(dt) {
    const d = this.eye ?? 0;
    if (d < 26 || !this.ambient || !this.pilot || !this.onGround || this.siren || this.burning || this.health <= 0 || this.up?.a ||
      G.time < this.lively || this.pilot.reverse || this.driver === G.player) return false;
    // Only with a free road before it, or standing at a red light: where cars feel their way past each other every frame counts.
    const { why, hold, approach } = this.pilot;
    const still = this.vx * this.vx + this.vz * this.vz < 0.01;
    if (still ? why !== 'signal' : why || hold || approach) return false;
    const after = d > 70 || !this.sighted ? 3 : 2;
    return (G.frame + this.uid) % after !== 0 && this.owed + dt * 2 < 0.0505;
  }
  /** On for one frame with the speeds of the last one. */
  roll(dt) {
    this.owed += dt;
    if (this.asleep || (!this.vx && !this.vz)) return this.draw(dt, true);
    this.heading = wrap(this.heading + this.w * dt);
    this.pos.x += this.vx * dt;
    this.pos.z += this.vz * dt;
    this.pos.y += this.speed * Math.sin(this.groundPitch) * dt;
    this.px = this.pos.x;
    this.pz = this.pos.z;
    this.ph = this.heading;
    this.draw(dt, true);
  }

  update(frame) {
    const moved = this.pos.x !== this.px || this.pos.z !== this.pz || this.heading !== this.ph;
    if (!moved && this.rolls(frame)) return this.roll(frame);
    // The way on is that of this frame, all else makes up for those before it.
    const dt = frame + this.owed;
    this.owed = 0;
    if (moved) {
      // Somebody moved the car from outside.
      if (this.px === this.px) this.settle();
      this.asleep = false;
    }
    if (this.pilot && !this.wrecked) this.pilot.update(dt);
    const c = this.control;
    const mine = !!this.driver && this.driver === G.player;
    if (this.wrecked || (!mine && !this.pilot)) {
      c.throttle = 0;
      c.steer = 0;
      const rolls = this.coast > G.time && !this.wrecked;
      c.brake = this.wrecked ? 0.5 : rolls ? 0 : 0.35;
      c.hand = !rolls;
    }
    if (c.throttle || Math.abs(this.speed) > 0.05 || this.driver || this.pilot) this.asleep = false;
    if (!this.asleep) {
      const eye = G.camera.position;
      const far = Math.hypot(eye.x - this.pos.x, eye.z - this.pos.z);
      this.gather(dt);
      this.clear ??= { x: this.pos.x, z: this.pos.z };
      const n = mine ? Math.max(1, Math.ceil(dt * 120)) : far < 60 ? 2 : 1;
      for (let i = 0; i < n; i++) this.step(dt / n, i === n - 1, frame / n, dt);
      this.keepOut();
      this.ground(dt, frame);
      if (this.bike && this.id !== 'bicycle') this.rear_(dt);
      this.motor(dt);
      if (!this.driver && !this.pilot && Math.hypot(this.vx, this.vz) < 0.06 && this.onGround && Math.abs(this.sp.pv) + Math.abs(this.sp.hv) < 0.02) {
        this.vx = this.vz = this.w = 0;
        this.asleep = true;
      }
    }
    this.fire(dt);
    this.horn = Math.max(0, this.horn - dt);
    this.crashWait = Math.max(0, (this.crashWait ?? 0) - dt);
    this.px = this.pos.x;
    this.pz = this.pos.z;
    this.ph = this.heading;
    this.draw(frame);
  }

  /** Up on one wheel: leaning back with the throttle open, or on the front brake. Too far, and the rider lies in the road. */
  rear_(dt) {
    const s = (this.up ??= { a: 0, v: 0 });
    const lean = this.mine && this.onGround ? this.control.lean ?? 0 : 0;
    if (!lean && !s.a) return;
    const c = this.control;
    if (!wheelie(s, { pull: lean > 0 && !c.brake ? Math.max(c.throttle, 0.35) * lean : 0, dive: lean > 0 && c.brake > 0.3 ? 1 : 0, speed: this.speed }, dt)) return;
    s.a = s.v = 0;
    this.driver?.eject?.({ x: this.vx * 0.7, y: 2, z: this.vz * 0.7 }, 5);
    G.emit('looped', { vehicle: this });
  }

  settle() {
    this.pos.y = G.world.height(this.pos.x, this.pos.z, this.pos.y + 1.5);
    this.groundPitch = this.groundRoll = 0;
    this.first = true;
    for (let i = 0; i < 8; i++) this.ground(0.05);
    this.vy = 0;
    this.first = false;
  }

  /** Obstacles that can be reached this frame, and some more: they hold until the car is a metre further on. */
  gather(dt) {
    const go = Math.hypot(this.vx, this.vz) * dt;
    const { x, y, z } = this.pos;
    const { solid } = G.world;
    const at = (this.gathered ??= { x: 1e9, y: 0, z: 0, room: 0, count: -1 });
    if (at.count === solid.count && Math.abs(at.y - y) < 0.12 && Math.hypot(at.x - x, at.z - z) + go < at.room) return;
    const room = go + (this.speed > 3 ? 1.5 : 0.7);
    Object.assign(at, { x, y, z, room, count: solid.count });
    solid.reach(x, z, this.length / 2 + 1.5 + room, y + 0.32, y + this.height * 0.9, this.near, this.posts);
  }

  /** Grip of the ground under the car. */
  mu() {
    const wet = G.sky?.wet ?? 0;
    const snow = G.sky?.snow ?? 0;
    const soft = this.surface === SURF.lawn || this.surface === SURF.yard || this.surface === SURF.pitch || this.surface >= SURF.crop;
    let mu = 1.2 * this.spec.grip * (1 + 0.08 * (this.upgrades.tyres || 0));
    if (soft) mu *= this.spec.class === 'suv' || this.spec.class === 'tractor' ? 0.85 : 0.68;
    mu *= 1 - 0.27 * wet;
    return mu * (1 - 0.52 * snow);
  }

  /** Whether the player's own hands are on the wheel. */
  get mine() {
    return !!this.driver && this.driver === G.player && !this.pilot;
  }

  /** Standing on the pedals of a bicycle: as long as the breath lasts. */
  legs_() {
    const p = this.driver;
    const push = (this.control.lean ?? 0) > 0 && this.control.throttle > 0 && p?.stamina > 0.05;
    if (p) p.stamina = clamp(p.stamina + (push ? -0.05 : 0.05) * G.dt * 0.5, 0, 1);
    this.temper.fade = this.fade0 ??= this.temper.fade;
    if (push) this.temper.fade *= 1.3;
    return push ? 1.9 : 1.15;
  }
  /** A hop on two wheels, over a kerb say. */
  hop() {
    if (!this.onGround || Math.abs(this.speed) < 0.5) return false;
    this.vy = 3.3;
    this.pos.y += 0.02;
    this.onGround = false;
    this.airTime = 0;
    return true;
  }

  /** The player's car on the ground: arcade rules, see arcade.js. */
  handle(dt, u, lat) {
    const { spec, upgrades: up } = this;
    this.temper ??= temper({ power: spec.power, mass: this.mass, top: spec.top, L: this.L, kind: kindOf(spec) });
    const flat = Math.min(4, this.punctured?.size ?? 0);
    const soft = this.surface === SURF.lawn || this.surface === SURF.yard || this.surface >= SURF.crop;
    const rough = /suv|tractor/.test(spec.class);
    const s = (this.arc ??= {});
    Object.assign(s, { u, lat, w: this.w, steer: this.steer });
    drive(s, this.control, this.temper, {
      mu: this.mu() * (1 - 0.1 * flat),
      slope: this.groundPitch,
      drag: (soft ? (rough ? 0.035 : 0.12) : 0) + 0.05 * flat,
      live: this.engine.on && (this.fuelLitres > 0 || this.spec.engine === 'none'),
      // The pull lets up for a moment while the gear changes.
      power: (spec.class === 'bicycle' ? this.legs_() : 1) * (1 + 0.1 * (up.engine || 0)) * (this.health < 35 ? 0.55 + this.health / 80 : 1) * (this.shift > 0.1 && this.speed > 4 ? 0.7 : 1) * (1 + 0.22 * (this.draft ?? 0)),
      brakes: 1 + 0.06 * (up.brakes || 0),
    }, dt);
    this.steer = s.steer;
    this.w = s.w;
    this.backing = s.backing;
    this.slip = damp(this.slip, s.slide, 14, dt);
    return s;
  }

  /** `on`: how long it moves; `whole`: the time of all steps together. Both differ from `dt` after frames of rolling on. */
  step(dt, last, on = dt, whole = G.dt) {
    const s = Math.sin(this.heading);
    const k = Math.cos(this.heading);
    let u = this.vx * s + this.vz * k;
    let lat = this.vx * k - this.vz * s;
    if (this.mine && this.onGround) ({ u, lat } = this.handle(dt, u, lat));
    else ({ u, lat } = this.tyres(dt, u, lat));
    // Lands the way it took off.
    if (this.mine && !this.onGround) this.w *= Math.exp(-2.5 * dt);
    this.vx = s * u + k * lat;
    this.vz = k * u - s * lat;
    this.heading = wrap(this.heading + this.w * on);
    this.pos.x += this.vx * on;
    this.pos.z += this.vz * on;
    if (last) {
      this.accel = damp(this.accel ?? 0, (u - this.speed) / Math.max(whole, 1e-3), 12, whole);
      this.side = u * this.w;
      this.speed = u;
    }
    this.collide();
  }

  /** Everybody else's car, and any car in the air: pedals, drag and the tyres of both axles. */
  tyres(dt, u, lat) {
    const { spec, mass, control: c } = this;
    const flat = this.punctured?.size ?? 0;
    const top = spec.top * (1 + 0.06 * (this.upgrades.engine || 0)) * (1 - 0.12 * Math.min(flat, 4));
    const power = spec.power * (1 + 0.18 * (this.upgrades.engine || 0)) * (this.health < 35 ? 0.45 + this.health / 80 : 1);
    const a = this.za;
    const b = -this.zb;
    const mu = this.mu();
    const grip = this.onGround ? mu * mass * GRAV : 0;

    // Pedals: braking to a stand and then holding the pedal reverses.
    let gas = this.engine.on && this.fuelLitres > 0 ? c.throttle : 0;
    let brake = c.brake;
    let back = false;
    if (!this.pilot || this.pilot.reverse) {
      if (c.brake > 0.05 && u < 0.6 && !c.throttle && this.engine.on && !(c.hand && this.driver !== G.player)) {
        back = true;
        gas = c.brake;
        brake = 0;
      } else if (c.throttle > 0.05 && u < -0.6) {
        brake = c.throttle;
        gas = 0;
      }
    }
    this.backing = back;
    // Nobody lets the car roll away downhill at a standstill.
    if (!gas && !brake && !this.pilot && this.driver && Math.abs(u) < 0.5) brake = 0.3;

    // Steering angle limited by what the tyres can turn at this speed, with a little more to provoke a slide.
    const lock = this.bike ? 0.62 : spec.class === 'bus' ? 0.75 : 0.6;
    const most = Math.min(lock, Math.atan((this.L * mu * GRAV * 1.12) / Math.max(u * u, 1)) + 0.035);
    let want = this.pilot && this.pilot.angle !== null ? clamp(this.pilot.angle, -lock, lock) : -c.steer * most;
    if (!this.pilot && u > 6 && !this.bike) {
      // Counter-steer help: the front wheels lean towards where the car is going.
      const drift = Math.atan2(lat, u);
      if (Math.abs(drift) > 0.1) want = clamp(want + drift * 0.55, -lock, lock);
    }
    const rate = (Math.abs(want) < Math.abs(this.steer) ? 5.5 : 3.4) * (this.pilot ? 1.4 : 1);
    this.steer += clamp(want - this.steer, -rate * dt, rate * dt);

    // Long forces
    const peak = Math.min(mass * GRAV * mu * (this.rear ? 0.62 : 0.56), (power / (top * 0.17)) * 1.05);
    const drag = power / top ** 3;
    let push = 0;
    if (gas && !back) push = u < top * 1.03 ? Math.min(peak, power / Math.max(Math.abs(u), 1)) * gas : 0;
    if (back) push = u > -Math.min(top * 0.28, 9) ? -peak * 0.62 * gas : 0;
    let fx = 0;
    if (this.onGround) {
      fx += push;
      const slow = brake * mu * mass * GRAV * (0.86 + 0.05 * (this.upgrades.brakes || 0)) + (c.hand ? 0.24 * mu * mass * GRAV : 0);
      const soft = this.surface === SURF.lawn || this.surface === SURF.yard || this.surface >= SURF.crop ? 0.05 : 0.012;
      const roll = mass * GRAV * (soft + 0.02 * flat) + (gas ? 0 : mass * (spec.engine === 'none' ? 0.1 : 0.55) * clamp(Math.abs(u) / 6, 0, 1));
      fx -= clamp(((slow + roll) * dt) / mass, 0, Math.abs(u)) * Math.sign(u) * (mass / dt);
      if (Math.abs(u) > 0.3 || push || !(c.hand || brake)) fx -= Math.sin(this.groundPitch) * mass * GRAV;
    }
    fx -= drag * u * Math.abs(u);
    u += (fx / mass) * dt;

    // Side forces per axle, sharing the grip with drive and brakes.
    if (this.onGround) {
      const shift = clamp((fx / mass / GRAV) * 0.22, -0.2, 0.2);
      const Nf = clamp(b / (a + b) - shift, 0.2, 0.8);
      const used = Math.abs(push) / Math.max(grip, 1);
      const axle = (z, share, angle, locked, driven) => {
        const sn = Math.sin(angle);
        const cs = Math.cos(angle);
        const vn = -u * sn + (lat + this.w * z) * cs;
        const eff = 1 / (1 / mass + (z * z) / this.inertia);
        let cap = grip * share * dt;
        const along = driven ? used / share : brake * 0.7;
        cap *= Math.sqrt(Math.max(0.12, 1 - Math.min(along, 1) ** 2));
        if (locked) cap *= 0.38;
        let j = -vn * eff * Math.min(1, 26 * dt);
        const over = Math.abs(j) / Math.max(cap, 1e-6);
        // A sliding tyre holds less than a rolling one.
        if (over > 1) j = Math.sign(j) * cap * (over > 2.2 ? 0.86 : 1);
        u += (-sn * j) / mass;
        lat += (cs * j) / mass;
        this.w += (z * cs * j) / this.inertia;
        // How fast the tyre is dragged sideways, m/s
        return over > 1 ? Math.abs(vn) * (1 - 1 / over) : 0;
      };
      const of = axle(a, Nf, this.steer, false, !this.rear);
      const or = axle(-b, 1 - Nf, 0, c.hand && Math.abs(u) > 1, this.rear);
      const spin = Math.abs(push) > grip * 0.5 * 0.98 && Math.abs(u) < 7 ? 0.4 : 0;
      const slide = clamp((Math.max(of, or) - 1.1) * 0.42, 0, 1) * clamp(Math.hypot(u, lat) / 4, 0, 1);
      const locking = (brake > 0.92 || (c.hand && this.driver)) && Math.abs(u) > 5 ? 0.45 : 0;
      this.slip = damp(this.slip, Math.max(slide, spin, locking), 14, dt);
      // Keep a drift from turning into an endless spin.
      this.w -= this.w * Math.min(1, dt * (Math.abs(u) < 1.5 ? 6 : 0.55));
    } else this.slip = damp(this.slip, 0, 10, dt);
    return { u, lat };
  }

  /** However hard a lorry shoves: the middle of a car never gets to the other side of a wall. */
  keepOut() {
    const { x, z } = this.pos;
    const from = this.clear;
    if (from && (x - from.x) ** 2 + (z - from.z) ** 2 < 16) {
      const [dx, dz] = [x - from.x, z - from.z];
      for (const g of this.near) {
        const a = (from.x - g.ax) * g.tz - (from.z - g.az) * g.tx;
        const b = (x - g.ax) * g.tz - (z - g.az) * g.tx;
        if (a * b >= 0) continue;
        const k = a / (a - b);
        const t = (from.x + dx * k - g.ax) * g.tx + (from.z + dz * k - g.az) * g.tz;
        if (t < 0 || t > g.L) continue;
        this.pos.x = from.x;
        this.pos.z = from.z;
        this.vx *= -0.2;
        this.vz *= -0.2;
        return;
      }
    }
    this.clear = { x, z };
  }

  /** Bumps into walls and posts; the car is a row of circles. */
  collide() {
    if (!this.near.length && !this.posts.length) return;
    const r = this.width / 2;
    const n = Math.max(2, Math.ceil(this.length / this.width) + 1);
    const span = this.length / 2 - r;
    for (let i = 0; i < n; i++) {
      const o = lerp(-span, span, i / (n - 1));
      const s = Math.sin(this.heading);
      const c = Math.cos(this.heading);
      let x = this.pos.x + s * o;
      let z = this.pos.z + c * o;
      for (const g of this.near) {
        const t = clamp((x - g.ax) * g.tx + (z - g.az) * g.tz, 0, g.L);
        const dx = x - g.ax - g.tx * t;
        const dz = z - g.az - g.tz * t;
        const d = Math.hypot(dx, dz);
        if (d >= r || d < 1e-5) continue;
        const nx = dx / d;
        const nz = dz / d;
        this.pos.x += nx * (r - d);
        this.pos.z += nz * (r - d);
        x += nx * (r - d);
        z += nz * (r - d);
        this.impulse(x - nx * r, z - nz * r, nx, nz, 0, 0, Infinity);
      }
      for (const p of this.posts) {
        if (p.gone) continue;
        const dx = x - p.x;
        const dz = z - p.z;
        const d = Math.hypot(dx, dz) || 1e-4;
        if (d >= r + p.r) continue;
        const nx = dx / d;
        const nz = dz / d;
        const vn = -((this.vx + this.w * c * o) * nx + (this.vz - this.w * s * o) * nz);
        const loose = this.mine && KNOCK[p.ref];
        const soft = (this.mine && THIN[p.ref]) || BREAK[p.ref] || (loose && [loose[1], loose[2]]);
        if (soft && p.handle !== undefined && vn > soft[0] * Math.sqrt(1200 / Math.max(this.mass, 150)) && (p.handle || p.ref === 'bush')) {
          this.smash(p, vn, soft[1]);
          continue;
        }
        if (p.ref === 'bush') continue;
        this.pos.x += nx * (r + p.r - d);
        this.pos.z += nz * (r + p.r - d);
        x += nx * (r + p.r - d);
        z += nz * (r + p.r - d);
        this.impulse(p.x + nx * p.r, p.z + nz * p.r, nx, nz, 0, 0, Infinity);
      }
    }
  }

  smash(p, vn, cost) {
    if (p.ref === 'bush') {
      const k = 1 - Math.min(0.03, 0.4 / this.mass);
      this.vx *= k;
      this.vz *= k;
      return;
    }
    p.gone = true;
    G.vehicles?.fell(p);
    const v = Math.hypot(this.vx, this.vz) || 1;
    const k = Math.max(0.2, 1 - (cost * Math.min(1.5, 1200 / this.mass)) / v);
    this.vx *= k;
    this.vz *= k;
    this.hit(cost * 0.8, p.x, p.z);
    G.emit('smash', { ref: p.ref, at: { x: p.x, y: this.pos.y, z: p.z }, vx: this.vx, vz: this.vz, vehicle: this, handle: p.handle });
  }

  /**
   * Contact at cx,cz with normal n pointing at this car. ovx/ovz is the speed of the other side at that point, `om`
   * its effective mass. Returns the impulse.
   */
  impulse(cx, cz, nx, nz, ovx, ovz, om) {
    const rx = cx - this.pos.x;
    const rz = cz - this.pos.z;
    if (om === Infinity && this.mine) {
      if (this.preFrame !== G.frame) {
        this.preFrame = G.frame;
        this.pre = [this.vx, this.vz];
      }
      const lost = brush(this, nx, nz, rx, rz);
      // Working its way along a wall it scrapes, it does not crash again and again.
      const again = (this.arc?.pinned ?? 9) < 0.5;
      if (this.arc) this.arc.pinned = 0;
      if (lost > (again ? 2.5 : 0)) this.hit(lost, cx, cz);
      return lost * this.mass;
    }
    const vx = this.vx + this.w * rz - ovx;
    const vz = this.vz - this.w * rx - ovz;
    const vn = vx * nx + vz * nz;
    if (vn >= 0) return 0;
    const lever = rz * nx - rx * nz;
    const inv = 1 / this.mass + (lever * lever) / this.inertia + (om === Infinity ? 0 : 1 / om);
    const j = (-(1 + (vn < -3 ? 0.16 : 0)) * vn) / inv;
    const tx = -nz;
    const tz = nx;
    const vt = vx * tx + vz * tz;
    const lt = rz * tx - rx * tz;
    const jt = clamp(-vt / (1 / this.mass + (lt * lt) / this.inertia), -0.28 * j, 0.28 * j);
    this.kick(nx * j + tx * jt, nz * j + tz * jt, rx, rz);
    this.hit(j / this.mass, cx, cz);
    return j;
  }
  kick(jx, jz, rx, rz) {
    if (this.preFrame !== G.frame) {
      this.preFrame = G.frame;
      this.pre = [this.vx, this.vz];
    }
    this.vx += jx / this.mass;
    this.vz += jz / this.mass;
    const turn = (rz * jx - rx * jz) / this.inertia;
    this.w = this.mine ? steady(this.w, turn) : clamp(this.w + turn, -7, 7);
    this.asleep = false;
    this.lively = G.time + 0.6;
  }

  /** dv: speed lost in m/s at the world point x,z. */
  hit(dv, x, z, by = null) {
    if (dv < 0.9) return;
    const power = clamp((dv - 0.6) / 13, 0, 1);
    const [lx, lz] = this.local(x, z);
    if (dv > 1.6) {
      const tough = (this.mass > 3000 ? 0.35 : this.bike ? 1.4 : 1) * (this.mine ? OWN_HIT : 1);
      // One's own car shrugs off scrapes: a quarter of an hour of careless driving must not end in flames.
      this.damage(Math.max(0, dv - (this.mine ? SCRAPE : 1.4)) * 3.1 * tough, by);
      this.dent(lx, clamp(0.35 + power * 0.35, 0.3, 0.9), lz, clamp(dv / 13, 0.12, 1));
      if (dv > 4) {
        const bit = lz > 0 ? (lx > 0 ? 1 : 2) : lx > 0 ? 4 : 8;
        if (Math.abs(lz) > this.length * 0.32) this.broken |= bit;
      }
      if (!this.bike) this.broken = tear(this.broken, dv, lz / (this.length / 2), this.health);
      if (dv > 5 && lz > this.length * 0.3 && !this.bike) this.doors.bonnet.to = Math.max(this.doors.bonnet.to, rnd(0.1, 0.45));
      if (dv > 5 && lz < -this.length * 0.3 && !this.bike) this.doors.boot.to = Math.max(this.doors.boot.to, rnd(0.2, 0.8));
    }
    this.hurtInside(dv, by);
    if (!this.crashWait || power > (this.lastPower ?? 0) + 0.15) {
      this.crashWait = 0.18;
      this.lastPower = power;
      G.emit('crash', { vehicle: this, power, at: { x, y: this.pos.y + 0.5, z }, dv });
    }
    this.sp.pv += clamp(lz, -1, 1) * -power * 1.2;
    this.sp.rv += clamp(lx, -1, 1) * power * 1.6;
  }

  /** Whoever sits inside feels it: a rider is thrown off, somebody in a car is bruised. */
  hurtInside(dv, by) {
    if (dv < (this.bike ? (this.mine ? 5 : 3.4) : this.mine ? 9 : 7)) return;
    const [px, pz] = this.pre ?? [this.vx, this.vz];
    const out = { x: px * 0.8, y: 1.6 + dv * 0.12, z: pz * 0.8 };
    for (const p of [this.driver, ...this.riders]) {
      if (!p?.hurt || !(this.bike || p === G.player)) continue;
      const harm = this.bike ? (dv - 3) * (this.mine ? 2 : 2.6) : Math.min(35, (dv - 8) * 1.8);
      if (p === G.player) {
        if (this.bike) p.eject(out, harm, by);
        else p.hurt(harm, by);
      } else this.dropRider(p, out, harm, by);
    }
  }

  /** Somebody else's rider goes over the bars; the bike is left lying and the rider is no longer traffic. */
  dropRider(p, out, harm, by) {
    p.ragdoll?.(out, { power: harm });
    p.hurt(harm, by);
    this.stop();
    const a = this.ambient;
    // Somebody a mission has put on the bike stays the mission's.
    if (!a) return;
    this.parked = true;
    if (a.driver === p) a.driver = null;
    G.traffic?.release(this);
    if (p.gone || p.health <= 0) return;
    G.peds.join?.(p);
    p.wait?.(3).then(() => !p.gone && p.health > 0 && p.flee?.(by ?? this.pos));
  }

  dent(x, y, z, power) {
    const a = this.look.a;
    let slot = 0;
    let best = 1e9;
    for (let i = 0; i < 4; i++) {
      const o = 16 + i * 4;
      const d = a[o + 3] <= 0 ? 0.5 : Math.hypot(a[o] - x, a[o + 2] - z) < 0.7 ? 0 : 1 + a[o + 3];
      if (d < best) [best, slot] = [d, i];
    }
    const o = 16 + slot * 4;
    const w = this.width / 2;
    a[o] = clamp(x, -w, w);
    a[o + 1] = y;
    a[o + 2] = clamp(z, -this.length / 2, this.length / 2);
    a[o + 3] = Math.min(1, Math.max(a[o + 3], 0) * 0.7 + power);
    this.dents = Math.min(1, this.dents + power * 0.3);
  }

  damage(n, by = null) {
    if (this.wrecked) return;
    n = taken(n, this.driver === G.player ? CARS * OWN : CARS);
    if (this.proof) n *= 0.35;
    // The car a job depends on forgives more than one's own.
    if (this.mission && this.driver === G.player) n *= 0.5;
    this.health = Math.max(this.health - n, this.burning ? 0 : 1);
    if (by) this.hurtBy = by;
    if (this.health <= 14 && !this.burning && this.spec.engine !== 'none') this.burning = rnd(...BURN);
    if (this.health <= 1 && this.spec.engine === 'none') this.health = 0;
  }
  repair() {
    this.health = 100;
    this.burning = 0;
    this.burn = 0;
    this.cook = 0;
    this.punctured?.clear();
    this.glassBroken = false;
    this.broken = 0;
    this.dents = 0;
    this.look.a.fill(0, 16, 32);
    for (const d of Object.values(this.doors)) d.to = 0;
  }

  fire(dt) {
    if (this.burning) {
      this.burning -= dt;
      this.health = Math.min(this.health, 14);
      if (this.driver === G.player && (this.cook = (this.cook ?? 0) + dt) > 0.5) {
        this.cook = 0;
        this.driver.hurt(2.2, this);
      }
      G.fx?.fire?.(this.point(0, this.height * 0.55, this.za), 0.9, dt);
      if (this.burning <= 0) this.explode();
    } else if (this.health < 58 && this.engine.on && !this.wrecked && this.spec.engine !== 'none') {
      G.fx?.smoke?.(this.point(0, this.height * 0.6, this.za), SMOKE[smoking(this.health)], dt);
    }
    if (this.wrecked && this.burn > 0.55) {
      this.burn = Math.max(0.55, this.burn - dt * 0.02);
      if (this.burn > 0.7) G.fx?.fire?.(this.point(0, 0.8, 0), (this.burn - 0.6) * 2.4, dt);
      else G.fx?.smoke?.(this.point(0, 0.9, 0), 0.5, dt);
    }
  }

  explode(by = this.hurtBy) {
    if (this.exploded) return;
    this.exploded = true;
    this.burning = 0;
    this.health = 0;
    this.burn = 1;
    this.broken |= 255;
    this.engine.on = false;
    this.siren = this.lights = false;
    this.pilot = null;
    this.vy = 4.5;
    this.onGround = false;
    this.w += rnd(-1.5, 1.5);
    for (const [k, v] of [['fl', 1], ['fr', 0.8], ['bonnet', 1.1], ['boot', 1]]) this.doors[k].to = v;
    for (const [x, z] of [[0.6, 1.6], [-0.7, 0.4], [0.7, -0.9], [-0.4, -1.8]]) this.dent(x, 0.7, z, 0.8);
    const at = { x: this.pos.x, y: this.pos.y + 0.8, z: this.pos.z };
    G.emit('explosion', { at, vehicle: this, by, radius: 8 });
  }

  /** Height and tilt from the ground under the wheels; flight when it falls away. */
  ground(dt, on = dt) {
    const w = G.world;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const { x, z, y } = this.pos;
    const t = this.track;
    const high = (lx, lz) => w.height(x + c * lx + s * lz, z - s * lx + c * lz, y);
    let hf;
    let hr;
    let hl = 0;
    let hR = 0;
    const H = (this.hs ??= [0, 0, 0, 0]);
    if (this.bike) {
      H[0] = H[1] = hf = high(0, this.za);
      H[2] = H[3] = hr = high(0, this.zb);
    } else {
      H[0] = high(t, this.za);
      H[1] = high(-t, this.za);
      H[2] = high(t, this.zb);
      H[3] = high(-t, this.zb);
      hf = (H[0] + H[1]) / 2;
      hr = (H[2] + H[3]) / 2;
      hl = (H[0] + H[2]) / 2;
      hR = (H[1] + H[3]) / 2;
    }
    this.surface = w.surface(x, z);
    const pitch = Math.atan2(hf - hr, this.L);
    const roll = this.bike ? 0 : Math.atan2(hl - hR, 2 * t);
    const target = hr + ((hf - hr) * -this.zb) / (this.za - this.zb);
    const climb = this.speed * Math.sin(this.groundPitch);
    const free = y + (this.vy - GRAV * on) * on;
    if (this.first) {
      this.pos.y = target;
      this.groundPitch = pitch;
      this.groundRoll = roll;
      return;
    }
    if (this.onGround && free > target + 0.05 && this.vy > -1 && Math.abs(this.speed) > 7) this.onGround = false;
    if (!this.onGround) {
      this.vy -= GRAV * dt;
      this.pos.y = free;
      this.airTime = (this.airTime ?? 0) + dt;
      this.tumble(dt);
      if (this.pos.y <= target) {
        this.touchdown(pitch, roll);
        // How hard it comes down is a matter of the ground, not of how the car lies in the air.
        const rising = this.speed * Math.sin(pitch);
        const slam = Math.max(0, rising - this.vy);
        this.pos.y = target;
        this.onGround = true;
        this.sp.hv -= Math.min(slam * 0.35, 2.4);
        if (slam > 5.5) {
          this.damage((slam - 5) * 4);
          G.emit('crash', { vehicle: this, power: clamp(slam / 16, 0, 1), at: { x, y, z }, landing: true });
        }
        this.vy = rising;
      }
      return;
    }
    this.airTime = 0;
    this.trick = damp(this.trick ?? 0, 0, 7, dt);
    const before = this.pos.y;
    this.pos.y = damp(this.pos.y + climb * on, target, 26, dt);
    // Never sink more than a tyre can swallow.
    if (this.pos.y < target - 0.16) this.pos.y = target - 0.16;
    const jolt = this.pos.y - before - climb * on;
    this.sp.hv -= clamp(jolt * 2.2, -0.4, 0.4);
    // A car that came down on its side or roof takes a moment to roll back onto its wheels.
    this.righting = Math.max(0, (this.righting ?? 0) - dt);
    const back = this.righting ? 3.2 : 18;
    this.groundPitch = damp(this.groundPitch, pitch, back, dt);
    this.groundRoll = damp(this.groundRoll, roll, back, dt);
    this.vy = this.speed * Math.sin(this.groundPitch);
  }

  /**
   * In the air: the nose follows the way the car flies. Whoever holds the handbrake throws the car about, gas and brake
   * turn it over its nose, the wheel rolls it; let go, and it comes round to its wheels again.
   */
  tumble(dt) {
    const c = this.control;
    const s = (this.spinning ??= { p: 0, r: 0 });
    const free = this.mine && c.hand && this.airTime > 0.12 && this.spec.class !== 'bus' && this.mass < 3000;
    if (free) {
      this.trick = damp(this.trick ?? 0, 1, 10, dt);
      const quick = this.bike ? 1.15 : 1;
      s.p = damp(s.p, (c.brake - c.throttle) * 6.4 * quick, 7, dt);
      s.r = damp(s.r, c.steer * 6.6 * quick, 7, dt);
    } else {
      // Towards the nearer way round, the more in a hurry the further off.
      const want = clamp(Math.atan2(this.vy, Math.max(8, Math.abs(this.speed))) * 0.5, -0.5, 0.5);
      const dp = turnBack(want - this.groundPitch);
      const dr = turnBack(-this.groundRoll);
      const hurry = this.trick > 0.05 ? 7 : 0.6;
      s.p = Math.abs(dp) < 0.3 && hurry < 1 ? clamp(dp / dt, -0.6, 0.6) : clamp(dp * 5, -hurry, hurry);
      s.r = clamp(dr * 5, -hurry, hurry);
      if (!this.trick) s.r = 0;
    }
    this.groundPitch += s.p * dt;
    this.groundRoll += s.r * dt;
  }
  /** Back on the ground, on whatever side: `pitch` and `roll` are how the ground lies. */
  touchdown(pitch, roll) {
    this.groundPitch = pitch + turnBack(this.groundPitch - pitch);
    this.groundRoll = roll + turnBack(this.groundRoll - roll);
    const off = Math.max(Math.abs(this.groundPitch - pitch), Math.abs(this.groundRoll - roll));
    this.upright = off < 1.15;
    if (this.spinning) this.spinning.p = this.spinning.r = 0;
    if (off > 0.35) this.w += clamp(this.groundRoll - roll, -1, 1) * 0.6;
    if (this.upright) return;
    this.righting = 1.1;
    this.vx *= 0.55;
    this.vz *= 0.55;
    this.damage(9);
    G.emit('crash', { vehicle: this, power: 0.55, at: { x: this.pos.x, y: this.pos.y, z: this.pos.z }, landing: true, dv: 6 });
    if (this.bike) this.driver?.eject?.({ x: this.vx, y: 1.5, z: this.vz }, 8);
  }

  /** Engine revs, gears, fuel. */
  motor(dt) {
    const e = this.engine;
    const v = Math.abs(this.speed);
    const top = this.spec.top;
    if (!e.on || this.spec.engine === 'none') {
      e.rpm = damp(e.rpm, 0, 5, dt);
      e.load = 0;
      return;
    }
    const gas = this.backing ? this.control.brake : this.control.throttle;
    // Off the gas at high revs: what is left in the hot pipe goes off by itself.
    if (this.mine) {
      if (gas > 0.7) this.hotPipe = 0.5;
      else if (this.hotPipe > 0) {
        this.hotPipe -= dt;
        if (gas < 0.1 && e.rpm > 0.62) {
          this.pops = 1 + Math.floor(Math.random() * 2.6);
          this.hotPipe = 0;
        }
      }
    }
    e.load = damp(e.load, gas, 10, dt);
    if (this.pops > 0) G.fx?.backfire?.(this, dt);
    this.shift = Math.max(0, (this.shift ?? 0) - dt);
    if (this.backing || (this.speed < -0.5 && !(this.arc?.burn > 0.1))) e.gear = -1;
    else {
      if (e.gear < 1) e.gear = 1;
      const n = e.gear;
      if (!this.shift) {
        if (n < 6 && v > GEARS[n - 1] * top * (0.62 + 0.36 * gas)) {
          e.gear++;
          this.shift = 0.32;
        } else if (n > 1 && v < GEARS[n - 2] * top * (0.42 + 0.3 * gas)) {
          e.gear--;
          this.shift = 0.2;
        }
      }
    }
    const reach = (e.gear < 1 ? 0.2 : GEARS[e.gear - 1]) * top;
    let rpm = 0.13 + 0.87 * clamp(v / reach, 0, 1.05);
    if (v < 3 && gas) rpm = Math.max(rpm, 0.2 + 0.35 * gas * (this.slip > 0.2 ? 1.6 : 1));
    if ((!this.onGround && gas) || (this.arc?.burn > 0.1 && this.mine)) rpm = 0.95;
    // Wheels that slide under power let the engine run up.
    if (this.slip > 0.35 && gas && e.gear > 0) rpm += 0.14 * gas;
    if (this.shift && this.speed > 0) rpm *= 0.8;
    e.rpm = damp(e.rpm, clamp(rpm, 0, 1), 9, dt);
    // Nobody is left standing for want of petrol: the last twentieth is a reserve that never quite runs out.
    const reserve = this.fuelCapacity * 0.04;
    if (this.fuelLitres > reserve) {
      this.fuelLitres -= dt * (0.0006 + (this.spec.power / 1e5) * 0.011 * e.load);
      if (this.fuelLitres <= reserve && this.driver === G.player && G.player) G.ui?.notify?.('Running on the reserve. A station when it suits you.', { title: this.name });
    }
  }

  // ---- drawing ----------------------------------------------------------------------------------------------------
  /** `on`: nothing but the way has changed since the last frame. */
  draw(dt, on = false) {
    const { look, sp } = this;
    const eye = G.camera.position;
    const { x, y, z } = this.pos;
    const d = Math.hypot(eye.x - x, eye.y - y, eye.z - z);
    // In the picture, or soon: the camera of this frame may have turned a little further.
    this.sighted = d < 26 || inSight(x, y + 1, z, this.length / 2 + 1 + d * 0.05);
    this.eye = d;
    const { group } = look;
    if (!on) group.visible = d < 420 && !(d > 45 && hidden(x, z, this.length / 2 + 0.4, y + this.height + 0.5));
    if (!group.visible) {
      this.sighted = false;
      sp.h = sp.p = sp.r = sp.hv = sp.pv = sp.rv = 0;
      return;
    }
    const near = look.level(d);
    look.moving = Math.abs(this.speed) > 1.5;
    const L = this.lights || (this.lights === false && this.driver && (G.sky?.night ?? 0) > 0.35);
    this.lit = !!L;
    // Of a car behind the camera only the shadow can be seen.
    if (dt && !near && !on) sp.h = sp.p = sp.r = sp.hv = sp.pv = sp.rv = 0;
    if (dt && (!this.sighted || (on && !near))) {
      if (!on) sp.h = sp.p = sp.r = sp.hv = sp.pv = sp.rv = 0;
      this.frame(group.matrix);
      group.matrixWorldNeedsUpdate = true;
      return;
    }
    // Springs
    if (dt && near && !this.asleep) {
      const soft = this.mass > 3000 ? 0.6 : 1;
      const kp = 95 * soft;
      const n = Math.max(1, Math.ceil(dt / 0.012));
      const h = dt / n;
      const long = clamp(this.accel ?? 0, -11, 9) * (this.bike ? 0.4 : 1);
      const side = clamp(this.side ?? 0, -11, 11) * (this.temper?.sway ?? 1);
      for (let i = 0; i < n; i++) {
        sp.hv += (-150 * sp.h - 13 * sp.hv) * h;
        sp.h += sp.hv * h;
        sp.pv += (-kp * sp.p - 11 * sp.pv + long * 0.62 * soft) * h;
        sp.p += sp.pv * h;
        sp.rv += (-kp * sp.r - 11 * sp.rv + side * 0.75 * soft) * h;
        sp.r += sp.rv * h;
      }
      sp.h = clamp(sp.h, -0.11, 0.09);
      sp.p = clamp(sp.p, -0.09, 0.09);
      sp.r = clamp(sp.r, -0.11, 0.11);
    }
    // A two-wheeler leans into the turn instead.
    const lean = this.bike ? Math.atan(clamp(this.side ?? 0, -6.5, 6.5) / GRAV) : 0;
    this.lean = this.bike ? damp(this.lean ?? 0, this.driver ? lean : 0.12, 8, dt || 1) : 0;
    this.frame(group.matrix);
    group.matrixWorldNeedsUpdate = true;

    // Paint and lamps
    const blink = this.blink && (G.time * 1.5) % 1 < 0.5;
    const stop = (this.control.brake > 0.05 && !this.backing && (this.driver || this.pilot)) ? 1 : 0;
    const { paint } = this;
    look.data(0, 0, paint[0], paint[1], paint[2], this.dirt);
    look.data(0, 1, 0.032, 0.033, 0.035, clamp((100 - this.health) / 500, 0, 0.2));
    look.data(0, 2, L ? 1 : 0, stop, blink && this.blink <= 0 ? 1 : 0, blink && (this.blink > 0 || this.blink === -2) ? 1 : 0);
    look.data(0, 3, this.backing ? 1 : 0, this.doors.fl.a > 0.1 ? 0.08 + 0.27 * (G.sky?.night ?? 0) : 0, this.siren ? G.time + this.uid : 0, this.taxi && !this.riders.length ? 1 : 0);
    if (this.burn) look.data(0, 1, 0.02, 0.02, 0.02, this.burn);
    look.data(2, 0, this.plateCell, this.livery, this.board, this.broken);
    look.data(2, 1, G.cam?.within && G.player?.vehicle === this && !this.bike ? 1 : 0, look.model.apron ? 0 : this.length / 2, 0, 0);

    if (look.leaves && this.id === 'citybus') {
      const door = this.doors.fr;
      door.a = damp(door.a, door.to, 5, dt);
      look.leaves.hand(door.a);
    }
    if (!near) {
      for (let i = 0; i < 4; i++) look.a[3 * 16 + i * 5] = 1;
      body.identity();
      this.bodyMatrix(body);
      body.toArray(look.a, 3 * 16);
      return;
    }
    this.bodyMatrix(body);
    const m = look.model;
    const { names } = m;
    for (let i = 0; i < names.length; i++) {
      const n = names[i];
      if (WHEEL.has(n)) continue;
      if ((n === 'taxisign' && !this.taxi) || (n === 'lightbar' && !this.police)) continue;
      const p = m.at[n];
      if (n === 'steer') {
        // Steering wheel or handlebar turns around its own axis.
        const q = this.bike ? this.steer : this.steer * 9;
        this.turn(m4, p, rot.makeRotationAxis(m.steerAxis, this.bike ? -q * Math.sign(m.steerAxis.y || 1) * -1 : q));
        m4.premultiply(body);
      } else if (n === 'door_fl' || n === 'door_fr') {
        const door = this.doors[n.slice(5)];
        door.a = damp(door.a, door.to, 7, dt);
        this.turn(m4, p, rot.makeRotationY((n === 'door_fl' ? -1 : 1) * door.a * 1.1)).premultiply(body);
      } else if (n === 'bonnet' || n === 'boot') {
        const door = this.doors[n];
        door.a = damp(door.a, door.to, 6, dt);
        this.turn(m4, p, rot.makeRotationX((n === 'bonnet' ? -1 : 1) * door.a * 1.1)).premultiply(body);
      } else if ((n === 'bumper_f' && this.broken & TORN.front) || (n === 'bumper_r' && this.broken & TORN.rear)) {
        // One bracket has gone: it hangs and knocks about on the other.
        const k = n === 'bumper_f' ? 1 : -1;
        const shake = this.asleep ? 0 : Math.sin(G.time * 23 + this.uid) * Math.min(0.03, Math.abs(this.speed) * 0.0025);
        hang.set(-0.62 * k, 0.45, (this.length / 2 - 0.2) * k);
        this.turn(m4, hang, rot.makeRotationZ((-0.17 + shake) * k)).premultiply(body);
      } else {
        look.put(i, body);
        continue;
      }
      look.put(i, m4);
    }
    const spin = (this.speed * dt) / this.wr;
    const locked = this.control.hand && Math.abs(this.speed) > 1;
    const race = this.slip > 0.25 && this.control.throttle && Math.abs(this.speed) < 7 ? dt * 25 : 0;
    const sp1 = Math.sin(this.groundPitch), sr1 = Math.sin(this.groundRoll);
    const settle = dt ? 1 - Math.exp(-25 * dt) : 1;
    const burn = this.arc?.burn > 0.1 && this.mine;
    for (const q of this.wheels) {
      if (!(locked && !q.front) && !(burn && q.front === this.rear)) q.spin = (q.spin + spin + race) % TAU;
      let up = 0;
      if (this.hs && this.onGround) {
        const plane = y + sp1 * q.at.z + sr1 * q.at.x;
        const k = q.at.z > 0 ? (q.at.x >= 0 ? 0 : 1) : q.at.x >= 0 ? 2 : 3;
        up = clamp(this.hs[k] - plane, -0.07, 0.1);
      } else if (!this.onGround) up = -0.06;
      q.y += (up - q.y) * settle;
      eul.set(q.spin, q.front ? this.steer : 0, 0, 'YXZ');
      this.turn(m4, q.at, rot.makeRotationFromEuler(eul));
      m4.elements[13] += q.y;
      look.put(q.slot, m4);
    }
  }
  /** The two grips of the handlebar as they stand now: right, left. */
  bar() {
    const grip = GRIPS[this.spec.class];
    if (!grip) return null;
    const { at, names, steerAxis } = this.look.model;
    const o = (this.barNow ??= { grips: [-1, 1].map((k) => ({ k, at: new THREE.Vector3(), out: new THREE.Vector3() })) });
    this.bodyMatrix(rimBody);
    const turns = names.includes('steer');
    if (turns) rot.makeRotationAxis(steerAxis, this.steer * Math.sign(steerAxis.y || 1));
    for (const g of o.grips) {
      g.at.set(grip.at[0] * g.k, grip.at[1], grip.at[2]);
      g.out.set(grip.out[0] * g.k, grip.out[1], grip.out[2]).normalize();
      if (turns) {
        g.at.sub(at.steer).applyMatrix4(rot).add(at.steer);
        g.out.applyMatrix4(rot);
      }
      g.at.applyMatrix4(rimBody);
      g.out.transformDirection(rimBody);
    }
    return o;
  }

  /** The steering wheel or handlebar as it stands now, in the frame of the vehicle; null where there is none to hold. */
  rim() {
    const m = this.look.model;
    if (this.bike) return this.bar();
    if (!m.rim) return null;
    const o = (this.rimNow ??= { at: new THREE.Vector3(), axis: new THREE.Vector3(), R: m.rim.R, turn: 0 });
    this.bodyMatrix(rimBody);
    o.at.copy(m.at.steer).applyMatrix4(rimBody);
    o.axis.copy(m.rim.axis).transformDirection(rimBody);
    o.turn = this.steer * 9;
    return o;
  }
  /** Where it stands and how it leans. */
  frame(out) {
    // Positive pitch lifts the nose, positive roll lifts the left side.
    const up = this.up?.a ?? 0;
    eul.set(-this.groundPitch - up, this.heading, this.groundRoll - (this.lean ?? 0), 'YXZ');
    out.makeRotationFromEuler(eul).setPosition(this.pos);
    const e = out.elements;
    if (up) {
      // About the wheel that stays on the road.
      const z = up > 0 ? this.zb : this.za;
      e[13] -= z * (e[9] - Math.sin(this.groundPitch));
      e[12] += z * Math.sin(this.heading) * (1 - Math.cos(up));
      e[14] += z * Math.cos(this.heading) * (1 - Math.cos(up));
    }
    if (this.trick > 0.01) {
      // Thrown about in the air it turns round its middle, not round the road.
      const h = this.height * 0.42 * this.trick;
      e[12] -= e[4] * h;
      e[13] += h - e[5] * h;
      e[14] -= e[6] * h;
    }
    return out;
  }
  bodyMatrix(out) {
    const { sp } = this;
    eul.set(-sp.p, 0, sp.r, 'YXZ');
    out.makeRotationFromEuler(eul);
    // Tilt about a point near the axles.
    v3.set(0, 0.3, 0).applyMatrix4(out);
    out.setPosition(-v3.x, sp.h - v3.y + 0.3, -v3.z);
    return out;
  }
  /** Rotation about a pivot: out = T(p) · R · T(−p). */
  turn(out, p, r) {
    out.copy(r);
    v3.copy(p).applyMatrix4(r);
    return out.setPosition(p.x - v3.x, p.y - v3.y, p.z - v3.z);
  }

  remove() {
    if (this.gone) return;
    this.gone = true;
    this.pilot = null;
    this.look.dispose();
    G.vehicles?.drop(this);
  }
}
