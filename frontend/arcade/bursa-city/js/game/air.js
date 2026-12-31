/**
 * The city from above: helicopters on their pads, paramotors on the hills, and a canopy for everybody who jumps off
 * something high. Rules in airrules.js, shapes in veh/heli.js.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, rnd, wrap } from '../core/g.js';
import { SURF } from '../world/data.js';
import { inCity } from '../world/bounds.js';
import { CanopyLook, HeliLook } from '../veh/heli.js';
import { AUTO, LEAST, canopyStep, fallStep, heliHarm, heliStep, setDown } from './airrules.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Where a machine stands: beside which place, and how it is painted. */
const PADS = [
  { id: 'hospital', at: [23, -60], name: 'Helicopter' }, { id: 'zirve', at: [2714, 1270], name: 'Helicopter' },
  { id: 'police', at: [2030, 370], name: 'Police helicopter', livery: 'police' }, { id: 'stadium', at: [4240, 1290], name: 'Helicopter' },
  { id: 'cali', at: [-3388, 5812], name: 'Helicopter' },
];
const MOTORS = [
  { id: 'hill', at: [621, 162] }, { id: 'park', at: [-109, 180] }, { id: 'konak', at: [2450, 1700] }, { id: 'mihrapli', at: [3630, 1330] }, { id: 'ridge', at: [-4040, 6130] },
];
const SPEC = { id: 'heli', name: 'Helicopter', class: 'aircraft', engine: 'none', power: 0, top: 44, grip: 1, price: 0 };
const OPEN = new Set([SURF.lawn, SURF.yard, SURF.paved, SURF.apron, SURF.concrete, SURF.pitch, SURF.crop, SURF.soil]);
const eul = new THREE.Euler();
const v3 = new THREE.Vector3();
const slide = new THREE.Matrix4();

/** The nearest open and level piece of ground with `room` metres all round, or null. */
function clearing([x0, z0], room, far = 170) {
  const w = G.world;
  for (let r = 0; r < far; r += 4) {
    const n = Math.max(1, Math.round((r * 6.28) / 5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r;
      if (!OPEN.has(w.surface(x, z)) || !inCity(x, z, 20)) continue;
      const y = w.terrain(x, z);
      let ok = true;
      for (let i = 0; ok && i < 12; i++) {
        const b = (i / 12) * Math.PI * 2;
        for (const d of [room * 0.55, room]) {
          const [px, pz] = [x + Math.sin(b) * d, z + Math.cos(b) * d];
          if ([SURF.building, SURF.rail].includes(w.surface(px, pz)) || (d < room && [SURF.asphalt, SURF.service].includes(w.surface(px, pz))) || Math.abs(w.terrain(px, pz) - y) > 0.12 * d) ok = false;
        }
      }
      if (!ok) continue;
      const q = { x, z };
      w.solid.push(q, room, y, 6, 0.3);
      if (flat(q, { x, z }) > 0.01) continue;
      G.vehicles.around(x, z, room + 2, (o) => { if (flat(o, { x, z }) < room + 1.5) ok = false; });
      if (ok) return { x, y: w.height(x, z, y + 1), z };
    }
  }
  return null;
}

/** Quacks like a vehicle for whoever sits in it: the camera, the seat, the speed on the screen. */
export class Heli {
  constructor(pad) {
    this.pad = pad;
    this.id = 'heli';
    this.aircraft = true;
    this.spec = SPEC;
    this.name = pad.name;
    this.look = new HeliLook(pad.livery);
    this.pos = new THREE.Vector3(pad.x, pad.y, pad.z);
    this.heading = pad.heading;
    Object.assign(this, { width: 1.9, length: 8.6, height: 2.7, mass: 1200, seats: 4, bike: false, wr: 0.3, wheels: [], riders: [], driver: null, control: { throttle: 0, brake: 0, steer: 0, hand: false } });
    this.engine = { on: false, rpm: 0, load: 0, gear: 1, type: 'none' };
    this.fuelLitres = this.fuelCapacity = 50;
    this.radioStation = null;
    this.stick = { ahead: 0, turn: 0, up: 0, on: false };
    this.s = { vx: 0, vy: 0, vz: 0, h: pad.heading, w: 0, pitch: 0, roll: 0, spool: 0, onGround: true, y: pad.y, u: 0 };
    this.health = 100;
    this.angle = 0;
    this.speed = this.vx = this.vz = this.w = this.slip = 0;
    this.groundPitch = this.groundRoll = 0;
    this.onGround = true;
    this.place(0);
  }
  get wrecked() {
    return this.health <= 0;
  }
  get over() {
    return this.pos.y - this.floor;
  }
  point(x, y, z, out = new THREE.Vector3()) {
    return out.set(x, y, z).applyMatrix4(this.look.group.matrix);
  }
  local(x, z) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const dx = x - this.pos.x, dz = z - this.pos.z;
    return [dx * c - dz * s, dx * s + dz * c];
  }
  frame(out) {
    return out.copy(this.look.group.matrix);
  }
  rim() { return null; }
  door() {}
  lock() {}
  honk() {}

  /** Stick and lever from whatever the player holds. */
  fly() {
    const i = G.input, c = this.stick;
    c.turn = i.axis('steer');
    if (i.device === 'touch') Object.assign(c, { ahead: -i.touch.y, up: i.touch.gas - i.touch.brake });
    else if (i.device === 'pad') Object.assign(c, { ahead: -(i.pad?.y ?? 0), up: (i.pad?.rt ?? 0) - (i.pad?.lt ?? 0) });
    else Object.assign(c, { ahead: (i.down('forward') ? 1 : 0) - (i.down('back') ? 1 : 0), up: (i.down('handbrake') ? 1 : 0) - (i.down('sprint') ? 1 : 0) });
  }
  knock(dv, soft = false) {
    const harm = heliHarm(dv) * (soft ? 0.6 : 1);
    if (dv > 2 && G.time > (this.clank ?? 0)) {
      this.clank = G.time + 0.25;
      G.audio?.play?.(dv > 9 ? 'crash_big' : 'crash_small', { at: this.pos });
      G.fx?.sparks?.(this.point(0, 1.5, 1.5), null, 8);
      if (this.driver === G.player) G.cam.shake(clamp(dv * 0.04, 0.1, 0.6), 0.3);
    }
    if (!harm) return;
    this.health = Math.max(0, this.health - harm);
    if (this.driver === G.player && dv > 7) G.player.hurt((dv - 6) * 2.2, null);
    if (this.health <= 0) this.lift = 0;
  }
  update(dt) {
    const s = this.s, w = G.world;
    // Moved from outside (the edge of the map): on from there.
    s.y = this.pos.y;
    if (this.sx !== undefined && Math.hypot(this.pos.x - this.sx, this.pos.z - this.sz) > 0.01) Object.assign(s, { h: this.heading, vx: 0, vz: 0, w: 0 });
    const driven = !!this.driver;
    const c = this.stick;
    c.on = driven && !this.wrecked;
    if (!driven) c.ahead = c.turn = c.up = 0;
    const lift = this.health > 30 ? 1 : this.health > 0 ? 0.55 + this.health / 70 : 0;
    const quiet = !driven && s.onGround && s.spool <= 0;
    if (!quiet) {
      const n = Math.max(1, Math.ceil(dt / 0.02));
      for (let i = 0; i < n; i++) {
        const h = dt / n;
        this.floor = w.height(this.pos.x, this.pos.z, this.pos.y + 0.6);
        s.y = this.pos.y;
        heliStep(s, c, this.floor, h, driven ? lift : 0);
        this.pos.x += s.vx * h;
        this.pos.z += s.vz * h;
        this.pos.y += s.vy * h;
        // Skids and cabin against walls and trunks; the blades keep a little more room.
        for (const [r, y, high, soft] of [[1.5, 0.2, 2.4, false], [3.4, 2.4, 0.7, true]]) {
          const { x, z } = this.pos;
          if (!w.solid.push(this.pos, r, this.pos.y + y, high, 0.2)) continue;
          const dx = this.pos.x - x, dz = this.pos.z - z;
          const d = Math.hypot(dx, dz);
          if (d < 1e-4) continue;
          const vn = (s.vx * dx + s.vz * dz) / d;
          if (vn >= 0) continue;
          s.vx -= (dx / d) * vn * 1.25;
          s.vz -= (dz / d) * vn * 1.25;
          this.knock(-vn, soft);
        }
        const g = w.height(this.pos.x, this.pos.z, this.pos.y + 0.8);
        if (this.pos.y <= g + 0.01) {
          const fall = -s.vy;
          if (!s.onGround && fall > 4) this.knock((fall - 2.5) * 1.2);
          if (!s.onGround && s.vy <= 0) {
            s.onGround = !(c.up > 0.05 && s.spool >= 1);
            if (fall > 0.6) G.audio?.play?.('land', { at: this.pos, volume: clamp(fall / 5, 0.3, 1) });
            if (this.wrecked) this.burst();
            else if (driven && fall < 4 && this.top > 15 && this.off && Math.hypot(this.pos.x - this.off[0], this.pos.z - this.off[1]) > 80) G.emit('landing', { kind: 'heli', heli: this });
            this.top = 0;
          }
          this.pos.y = g;
          if (s.vy < 0) s.vy = 0;
        } else if (s.onGround && this.pos.y > g + 0.5) {
          s.onGround = false;
          this.top = 0;
          this.off = [this.pos.x, this.pos.z];
        } else if (!s.onGround) this.top = Math.max(this.top ?? 0, this.pos.y - g);
      }
    }
    this.heading = s.h = wrap(s.h);
    Object.assign(this, { vx: s.vx, vz: s.vz, w: s.w, speed: s.u, onGround: s.onGround });
    this.accel = 0;
    this.groundPitch = 0;
    this.angle = (this.angle + dt * s.spool * 26) % (Math.PI * 200);
    [this.sx, this.sz] = [this.pos.x, this.pos.z];
    this.place(dt);
    this.noise(dt, quiet);
    if (quiet) return;
    if (this.health < 45 && this.health > 0) G.fx?.smoke?.(this.point(0.1, 2.2, -1), this.health < 25 ? 0.7 : 0.35, dt);
    if (this.wrecked && !this.done) G.fx?.fire?.(this.point(0, 2, -0.6), 0.8, dt);
    // The wind of the blades.
    const over = this.pos.y - (this.floor ?? this.pos.y);
    if (s.spool > 0.8 && over < 9 && G.frame % 5 === 0) {
      const a = rnd(0, 6.28), r = rnd(1.5, 5);
      G.fx?.dust?.(v3.set(this.pos.x + Math.sin(a) * r, this.floor + 0.1, this.pos.z + Math.cos(a) * r), w.surface(this.pos.x, this.pos.z), 0.5 * (1 - over / 10));
      if (over < 5 && G.frame % 40 === 0) G.peds.scare({ x: this.pos.x, y: this.floor, z: this.pos.z }, 9, this.driver ?? null);
    }
  }
  place() {
    const m = this.look.group.matrix;
    eul.set(-this.s.pitch, this.heading, this.s.roll, 'YXZ');
    m.makeRotationFromEuler(eul);
    // It leans about the hub, not about the skids.
    v3.set(0, 2, 0).applyMatrix4(m);
    m.setPosition(this.pos.x - v3.x, this.pos.y + 2 - v3.y, this.pos.z - v3.z);
    this.look.group.matrixWorldNeedsUpdate = true;
    this.look.turn(this.angle, this.s.spool);
    const eye = G.camera.position;
    this.look.group.visible = Math.hypot(eye.x - this.pos.x, eye.z - this.pos.z) < 900;
  }
  noise(dt, quiet) {
    if (quiet || this.s.spool < 0.05) {
      this.sound?.stop?.(0.6);
      this.sound = null;
      return;
    }
    if (!this.sound?.active) this.sound = G.audio?.play?.('helicopter', { at: this.pos, loop: true, volume: 0.01, priority: 4 });
    const { spool } = this.s;
    this.sound?.set?.({ volume: 0.55 * spool, rate: 0.55 + 0.42 * spool + 0.08 * Math.max(0, this.stick.up) + 0.05 * clamp(Math.abs(this.speed) / 40, 0, 1) });
  }
  /** What is left of it. */
  burst() {
    if (this.done) return;
    this.done = true;
    const by = this.flown ? G.player : null;
    const at = { x: this.pos.x, y: this.pos.y + 0.8, z: this.pos.z };
    const p = this.driver;
    if (p) {
      p.eject?.({ x: this.vx * 0.5, y: 3, z: this.vz * 0.5 }, 45, null);
      if (p.vehicle === this) p.detach();
    }
    this.look.group.visible = false;
    this.sound?.stop?.(0.1);
    G.emit('explosion', { at, by, radius: 9, aircraft: true });
  }
  remove() {
    this.gone = true;
    this.sound?.stop?.(0.2);
    this.look.dispose();
  }
}

export class Air {
  constructor() {
    this.helis = [];
    this.mode = null;
    this.said = '';
    this.cloths = [];
    this.stairs();
    this.pads = PADS.map((p, i) => {
      const q = clearing(p.at, 6.5);
      return q && { ...p, ...q, heading: i * 1.3, kind: 'heli' };
    }).filter(Boolean);
    this.stands = MOTORS.map((p) => {
      const q = clearing(p.at, 4.5);
      return q && { ...p, ...q, name: 'A paramotor', kind: 'motor' };
    }).filter(Boolean);
    for (const p of this.pads) G.map?.blip?.({ x: p.x, z: p.z, category: 'transport', label: p.name, color: '#9c3b7a' });
    for (const p of this.stands) G.map?.blip?.({ x: p.x, z: p.z, category: 'transport', label: 'Paramotor', color: '#9c3b7a' });
    for (const type of ['load', 'newGame', 'switchChar', 'arrested', 'death', 'missionStart']) G.on(type, () => this.reset(type));
  }
  /** The heads of the staircases on the flat roofs are walls, now that somebody walks about up there. */
  stairs() {
    const kind = G.field.kinds.get('stairhouse');
    const { solid } = G.world;
    if (!kind) return;
    for (const t of kind.tiles.values()) for (let i = 0; i < t.n; i++) {
      const o = i * 16, { m } = t;
      if (!m[o + 5]) continue;
      const at = (x, z) => [m[o + 12] + m[o] * x + m[o + 8] * z, m[o + 14] + m[o + 2] * x + m[o + 10] * z];
      const c = [at(-1.5, -2), at(1.5, -2), at(1.5, 2), at(-1.5, 2)];
      for (let k = 0; k < 4; k++) solid.addSeg(...c[k], ...c[(k + 1) % 4], m[o + 13], m[o + 13] + 2.6, 'stairhouse');
    }
  }
  get hint() {
    return !!this.prompting;
  }
  /** Flying, falling or gliding: what the camera follows instead of a car. */
  get rig() {
    return this.mode === 'canopy' ? this.body : null;
  }
  get flying() {
    return this.mode || (G.player?.vehicle?.aircraft ? 'heli' : null);
  }
  get idle() {
    return !G.missions.active && !G.activities.active && !G.transit.ride && !G.shops.active && G.player.free && !G.player.boarding && !G.dares?.on && !G.fares?.on && !G.duty?.on;
  }
  reset(type) {
    const p = G.player;
    this.pack(true);
    if (p?.state === 'fly') p.state = 'foot';
    if (type === 'load' || type === 'newGame') for (const h of this.helis.splice(0)) if (h.driver !== p) h.remove();
  }

  // ---- helicopters --------------------------------------------------------------------------------------------------
  machines(dt) {
    const p = G.player;
    if (G.frame % 30 === 3) {
      for (const pad of this.pads) {
        const mine = this.helis.find((h) => h.pad === pad);
        const d = flat(pad, p.pos);
        if (!mine && d < 420 && (d > 60 || !this.woke?.has(pad))) {
          if (pad.away && G.time < pad.away) continue;
          (this.woke ??= new Set()).add(pad);
          G.vehicles.clear(pad.x, pad.z, 6);
          this.helis.push(new Heli(pad));
        }
      }
    }
    for (let i = this.helis.length - 1; i >= 0; i--) {
      const h = this.helis[i];
      h.update(dt);
      const d = flat(h.pos, p.pos);
      const home = flat(h.pos, h.pad) < 1 && h.pad.id !== 'brought';
      if (h.driver === p) h.left = G.time;
      // Blown up, or left somewhere and forgotten: tomorrow another one stands on the pad.
      if (h.done || (home ? d > 520 : d > 330 && G.time - (h.left ?? 0) > 60)) {
        if (h.done) h.pad.away = G.time + 90;
        h.remove();
        this.helis.splice(i, 1);
      }
    }
  }
  near(p) {
    let best = null, least = 3.1;
    for (const h of this.helis) {
      if (h.wrecked || !h.onGround || Math.abs(h.pos.y - p.y) > 1.6) continue;
      const [x, z] = h.local(p.x, p.z);
      const d = Math.hypot(Math.max(0, Math.abs(x) - 0.9), Math.max(0, Math.abs(z - 0.4) - 1.8));
      if (d < least) [best, least] = [h, d];
    }
    return best;
  }
  async enter(h) {
    const p = G.player;
    if (this.busy) return;
    this.busy = true;
    try {
      p.heading = Math.atan2(h.pos.x - p.pos.x, h.pos.z - p.pos.z);
      p.crouching = false;
      void p.play('interact', { from: 0.12, to: 0.5, rate: 1.7 });
      G.audio?.play?.('door_open', { at: p.pos });
      await p.wait(0.35);
      if (h.gone || h.wrecked || h.driver || p.state !== 'foot' || p.health <= 0) return;
      p.body.held = p.holding = p.pose = null;
      p.body.overlay(null);
      p.attach(h, 0);
      h.engine.on = false;
      h.left = G.time;
      h.flown = true;
      if (G.cam.view === 2) G.cam.view = 0;
      G.audio?.play?.('door_close', { at: h.pos });
      G.emit('flight', { kind: 'heli', from: 'pad', heli: h });
      if (h.pad.livery === 'police' && !h.taken) {
        h.taken = true;
        G.police.report?.('theft', { at: h.pos });
      }
      this.teach('heli', () => {
        const k = (a) => G.input.label(a);
        return { touch: 'Gas climbs, Brake sinks, the stick flies and turns.', pad: 'RT climbs, LT sinks, the left stick flies and turns.' }[G.input.device]
          ?? `${k('jump')} up, ${k('sprint')} down, ${['forward', 'left', 'back', 'right'].map(k).join(' ')} fly and turn. ${k('enter')}: out, with a parachute.`;
      }, 11);
    } finally {
      this.busy = false;
    }
  }
  /** One set down beside the player (cheats.js). */
  bring() {
    const p = G.player;
    if (p.vehicle || this.mode) return void G.ui.help('Get out first.', 2);
    const q = clearing([p.pos.x, p.pos.z], 5.2, 80);
    if (!q) return void G.ui.help('No room for it here.', 3);
    G.vehicles.clear(q.x, q.z, 5);
    const pad = { id: 'brought', name: 'Helicopter', kind: 'heli', heading: p.heading, ...q };
    const h = new Heli(pad);
    h.left = G.time;
    this.helis.push(h);
    G.map.route(q.x, q.z, 'Helicopter');
  }
  lift() {
    const p = G.player;
    if (p.vehicle || this.mode || p.state !== 'foot') return void G.ui.help('Get out first.', 2);
    p.vel.set(Math.sin(p.heading) * 4, 5, Math.cos(p.heading) * 4);
    p.pos.y += 0.3;
    this.unfold(true);
    this.start = G.time + 5;
  }
  /** Out: a step down on the ground, a jump in the air. */
  leave(h) {
    const p = G.player;
    if (h.onGround && Math.hypot(h.vx, h.vz) < 2) {
      p.detach();
      const at = h.point(1.75, 0, 0.4);
      const side = G.world.solid.between(h.pos.x, h.pos.z, at.x, at.z, h.pos.y + 0.6) ? h.point(-1.75, 0, 0.4) : at;
      p.pos.set(side.x, G.world.height(side.x, side.z, h.pos.y + 0.8), side.z);
      p.onGround = true;
      p.vel.set(0, 0, 0);
      p.heading = h.heading + Math.PI / 2;
      G.audio?.play?.('door_open', { at: p.pos });
      G.cam.fresh = true;
      return;
    }
    p.detach();
    h.point(1.9, 0.6, 0.4, p.pos);
    p.vel.set(h.vx * 0.8 + Math.cos(h.heading) * 2.5, Math.min(0, h.s.vy), h.vz * 0.8 - Math.sin(h.heading) * 2.5);
    this.high = true;
    this.fall();
    G.emit('flight', { kind: 'jump', from: 'heli' });
  }

  // ---- the fall -----------------------------------------------------------------------------------------------------
  fall() {
    const p = G.player;
    p.state = 'fly';
    p.onGround = false;
    p.over = p.dashing = p.goal = null;
    p.crouching = false;
    p.speed = p.going = 0;
    p.body.held = p.holding = p.pose = null;
    p.body.overlay(null);
    p.body.lean = 0;
    p.body.play('fall', { loop: true, fade: 0.25 });
    this.mode = 'fall';
    this.told = 0;
    G.cam.fresh = false;
  }
  floor(p) {
    return G.world.height(p.pos.x, p.pos.z, p.pos.y + 0.6);
  }
  falling(dt) {
    const p = G.player, i = G.input;
    const free = p.enabled && !G.phone?.shown;
    const x = free ? i.axis('moveX') : 0, y = free ? -i.axis('moveY') : 0;
    const push = Math.min(1, Math.hypot(x, y));
    const dive = free && y > 0.5 && i.down('sprint') ? 1 : 0;
    const dir = G.cam.yaw + Math.atan2(-x, y);
    const s = { vx: p.vel.x, vy: p.vel.y, vz: p.vel.z };
    fallStep(s, { dir, push, dive }, dt);
    p.vel.set(s.vx, s.vy, s.vz);
    if (push > 0.1) p.heading = p.heading + wrap(dir - p.heading) * (1 - Math.exp(-4 * dt));
    this.go(p, dt);
    if (this.mode !== 'fall') return;
    const over = p.pos.y - this.floor(p);
    this.air(-s.vy / 46);
    if (over > AUTO + 6) this.high = true;
    if (over > LEAST && G.frame % 10 === 0) G.ui.help(`${i.label('jump')} opens the parachute.`, 0.4);
    if ((free && i.hit('jump') && over > 4.5) || (this.high && over < AUTO)) {
      i.eat('jump');
      this.unfold(false);
    }
  }
  /** Moves the body and sees to walls and ground. */
  go(p, dt) {
    const w = G.world;
    const n = Math.max(1, Math.ceil((p.vel.length() * dt) / 0.35));
    for (let k = 0; k < n; k++) {
      p.pos.x += (p.vel.x * dt) / n;
      p.pos.z += (p.vel.z * dt) / n;
      p.pos.y += (p.vel.y * dt) / n;
      const { x, z } = p.pos;
      if (w.solid.push(p.pos, 0.35, p.pos.y, 1.7, 0.4)) {
        const dx = p.pos.x - x, dz = p.pos.z - z;
        const d = Math.hypot(dx, dz) || 1;
        const vn = (p.vel.x * dx + p.vel.z * dz) / d;
        if (vn < 0) {
          p.vel.x -= (dx / d) * vn * 1.3;
          p.vel.z -= (dz / d) * vn * 1.3;
          this.bump?.(dx / d, dz / d, -vn);
        }
      }
      const g = w.height(p.pos.x, p.pos.z, p.pos.y + 0.7);
      if (p.pos.y <= g && p.vel.y <= 0) {
        p.pos.y = g;
        return this.touch(-p.vel.y);
      }
    }
  }
  touch(fall) {
    const p = G.player;
    const canopy = this.mode === 'canopy';
    const { x, z } = p.vel;
    this.pack(false);
    p.state = 'foot';
    p.onGround = true;
    p.vel.set(0, 0, 0);
    p.body.play('idle', { loop: true, fade: 0.15 });
    this.high = false;
    if (!canopy) return p.landed(fall);
    const harm = setDown(fall);
    p.going = Math.min(3.2, Math.hypot(x, z) * 0.5);
    p.speed = p.going;
    G.audio?.play?.('land', { at: p.pos, volume: 0.6 });
    if (harm) {
      p.hurt(harm, null);
      p.ragdoll({ x: x * 0.5, y: 0.5, z: z * 0.5 });
    } else if (Math.hypot(x, z) > 7) void p.play('roll', { full: true, rate: 1.5, fade: 0.1 });
    const house = G.world.roofs?.at(p.pos.x, p.pos.z);
    const roof = !!house && p.pos.y > house.b.top - 1;
    if (!harm && this.since && G.time - this.since > 6) G.emit('landing', { kind: this.motor ? 'motor' : 'chute', roof, metres: this.metres, seconds: G.time - this.since, motor: this.motor, at: { x: p.pos.x, y: p.pos.y, z: p.pos.z } });
    if (roof) this.teach('roof', () => 'From the edge of a roof you can jump and open the parachute again.', 6);
  }

  // ---- under the canopy ---------------------------------------------------------------------------------------------
  unfold(motor) {
    const p = G.player;
    this.pack(true);
    this.mode = 'canopy';
    this.motor = motor;
    this.since = G.time;
    this.metres = 0;
    p.state = 'fly';
    p.onGround = false;
    const speed = Math.hypot(p.vel.x, p.vel.z);
    if (speed > 3) p.heading = Math.atan2(p.vel.x, p.vel.z);
    this.s = { vx: p.vel.x, vy: p.vel.y, vz: p.vel.z, h: p.heading, w: 0, u: Math.min(14, speed), swing: 0, nose: 0 };
    this.cloth = new CanopyLook(motor ? ['#e0a92e', '#f2ead8', '#2c5f8a'] : ['#c8352c', '#f2ead8', '#20694a'], motor);
    this.open = 0;
    this.body = { pos: p.pos, heading: p.heading, vx: 0, vz: 0, speed: 0, w: 0, accel: 0, slip: 0, length: 8.2, width: 1, height: 2.6, groundPitch: 0 };
    p.body.held = p.holding = p.pose = null;
    p.body.play(motor ? 'sit' : 'fall', { loop: true, fade: 0.3 });
    p.body.overlay('hands_up');
    p.body.overTime = 1.2;
    p.body.reach = true;
    G.audio?.play?.('land', { at: p.pos, volume: 0.9, rate: 0.6 });
    G.cam.shake(0.2, 0.3);
    if (!motor) this.teach('canopy', () => `${this.names().turn} to steer, ${this.names().back} brakes, ${this.names().ahead} dives. ${G.input.label('enter')} cuts it off.`, 9);
  }
  names() {
    const { device } = G.input;
    const k = (a) => G.input.label(a);
    if (device === 'touch' || device === 'pad') return { turn: 'The stick', back: 'pulling it back', ahead: 'pushing it' };
    return { turn: `${k('left')} and ${k('right')}`, back: k('back'), ahead: k('forward') };
  }
  gliding(dt) {
    const p = G.player, i = G.input, { s } = this;
    const free = p.enabled && !G.phone?.shown;
    this.open = Math.min(1, this.open + dt * 1.9);
    const over = p.pos.y - this.floor(p);
    const gas = this.motor && (this.start > G.time || (free && (i.device === 'touch' ? i.touch.held.has('jump') : i.down('jump') || (i.device === 'pad' && i.pad?.rt > 0.3)))) ? 1 : 0;
    canopyStep(s, { turn: free ? i.axis('moveX') : 0, ahead: free ? -i.axis('moveY') : 0, gas }, over, dt);
    p.vel.set(s.vx, s.vy, s.vz);
    this.metres += Math.hypot(s.vx, s.vz) * dt;
    this.bump = (nx, nz, v) => {
      // Off the wall it swings round and glides on.
      const [x, z] = [Math.sin(s.h) + 2 * nx * Math.abs(Math.sin(s.h) * nx + Math.cos(s.h) * nz), Math.cos(s.h) + 2 * nz * Math.abs(Math.sin(s.h) * nx + Math.cos(s.h) * nz)];
      s.h = Math.atan2(x, z);
      s.u *= 0.45;
      if (v > 3) G.audio?.play?.('land', { at: p.pos, volume: 0.6 });
    };
    this.go(p, dt);
    this.bump = null;
    if (this.mode !== 'canopy') return;
    p.heading = s.h;
    p.body.lean = -s.swing * 0.7;
    Object.assign(this.body, { heading: s.h, vx: s.vx, vz: s.vz, speed: s.u, w: s.w * 0.6 });
    this.shape();
    this.air(this.motor ? 0.1 : 0.16, true);
    if (this.motor) {
      if (!this.hum?.active) this.hum = G.audio?.play?.('tractor_pull', { at: p.pos, loop: true, volume: 0.01, priority: 4 });
      this.hum?.set?.({ volume: gas ? 0.5 : 0.22, rate: gas ? 2.3 : 1.5 });
    }
    if (free && i.hit('enter')) {
      i.eat('enter');
      if (over > LEAST + 4) {
        this.drop();
        this.fall();
        this.high = over > AUTO + 6;
      }
    }
  }
  /** Where the cloth hangs. */
  shape() {
    const p = G.player, { s, cloth } = this;
    const m = cloth.group.matrix;
    const k = 0.25 + 0.75 * this.open * this.open * (3 - 2 * this.open);
    eul.set(s.nose + 0.03 * Math.sin(G.time * 1.7), s.h, s.swing + 0.025 * Math.sin(G.time * 1.1), 'YXZ');
    m.makeRotationFromEuler(eul).scale(v3.set(k, 0.55 + 0.45 * this.open, k));
    v3.set(0, 1.35, 0).applyMatrix4(m);
    m.setPosition(p.pos.x - v3.x, p.pos.y + 1.35 - v3.y, p.pos.z - v3.z);
    cloth.group.matrixWorldNeedsUpdate = true;
  }
  /** The canopy goes its own way down. */
  drop() {
    const { cloth } = this;
    this.cloth = null;
    if (!cloth) return;
    cloth.prop && (cloth.prop.visible = false);
    this.cloths.push({ cloth, m: cloth.group.matrix.clone(), t: 0, down: G.player.onGround });
  }
  pack(hard) {
    if (this.cloth && hard) this.cloth.dispose();
    else this.drop();
    this.cloth = null;
    if (hard) for (const c of this.cloths.splice(0)) c.cloth.dispose();
    this.hum?.stop?.(0.3);
    this.wind?.stop?.(0.3);
    this.hum = this.wind = this.body = null;
    if (this.mode && G.player) {
      G.player.body.overlay(null);
      G.player.body.lean = 0;
      G.player.body.reach = false;
    }
    this.mode = null;
    this.start = 0;
  }
  rags(dt) {
    for (let i = this.cloths.length - 1; i >= 0; i--) {
      const c = this.cloths[i];
      c.t += dt;
      const k = Math.min(1, c.t / 0.9);
      v3.set(1 - 0.3 * k, 1 - 0.965 * k * (2 - k), 1);
      c.cloth.group.matrix.copy(c.m).multiply(slide.makeTranslation(0, 0, -3.2 * k)).scale(v3);
      c.cloth.group.matrixWorldNeedsUpdate = true;
      if (c.t < 7) continue;
      c.cloth.dispose();
      this.cloths.splice(i, 1);
    }
  }
  air(power, low = false) {
    if (!this.wind?.active) this.wind = G.audio?.play?.('wind', { at: null, loop: true, volume: 0.01, cut: 700, priority: 3 });
    this.wind?.set?.({ volume: clamp(power, 0.05, 1) * 0.6, cut: low ? 420 : 520 + 500 * clamp(power, 0, 1), fade: 0.3 });
  }
  teach(id, text, seconds) {
    const flags = (G.state.flags ??= {});
    if (flags[`tip_air_${id}`]) return;
    flags[`tip_air_${id}`] = true;
    G.ui.help(text(), seconds);
  }

  // ---- every frame, before the player ---------------------------------------------------------------------------------
  offers() {
    const p = G.player;
    let what = null;
    const foot = p.state === 'foot' && !p.vehicle && p.onGround;
    if (foot && this.idle && !this.busy) {
      const h = this.near(p.pos);
      if (h) what = { h, key: 'enter', text: h.pad.livery === 'police' ? 'Take the police helicopter' : 'Fly the helicopter' };
      else {
        const s = this.stands.find((q) => flat(q, p.pos) < 2.6 && Math.abs(q.y - p.pos.y) < 2);
        if (s) what = { s, key: 'interact', text: 'Strap on the paramotor' };
      }
    }
    if (what && G.frame % 8 === 0) G.ui.prompt(G.input.label(what.key), what.text, what.key);
    if (!what && this.prompting) G.ui.prompt(null);
    this.prompting = !!what;
    if (!what || !G.input.hit(what.key)) return;
    G.input.eat(what.key);
    G.ui.prompt(null);
    this.prompting = false;
    if (what.h) void this.enter(what.h);
    else {
      this.strap(p.heading, what.s.id);
      this.teach('motor', () => `Hold ${G.input.device === 'pad' ? 'RT' : G.input.label('jump')} to climb. ${this.names().turn} to steer, ${this.names().ahead} dives, ${this.names().back} brakes.`, 9);
    }
  }
  /** Off the ground with the motor on the back. */
  strap(heading, from) {
    const p = G.player;
    p.heading = heading;
    p.vel.set(Math.sin(heading) * 4, 3.5, Math.cos(heading) * 4);
    p.pos.y += 0.3;
    this.unfold(true);
    this.start = G.time + 2.6;
    G.emit('flight', { kind: 'motor', from });
  }
  update(dt) {
    if (G.mode !== 'play') return;
    const p = G.player;
    this.machines(dt);
    this.rags(dt);
    this.marks();
    const h = p.vehicle;
    if (h?.aircraft) {
      if (p.free) {
        h.fly();
        if (G.input.hit('enter')) {
          G.input.eat('enter');
          this.leave(h);
        }
      } else h.stick.ahead = h.stick.turn = h.stick.up = 0;
      return;
    }
    if (this.mode && p.state !== 'fly') this.pack(false);
    if (this.mode === 'fall') return this.falling(dt);
    if (this.mode === 'canopy') return this.gliding(dt);
    this.offers();
    // Over the edge of something high: from here it is a parachute jump.
    if (p.state === 'foot' && !p.onGround && !p.vehicle && !p.over && !p.busy && p.vel.y < -4.5 && p.health > 0 && !G.transit.ride && p.pos.y - this.floor(p) > LEAST) this.fall();
  }
  marks() {
    if (G.frame % 20 !== 9) return;
    this.rings ??= new Map();
    for (const s of this.stands) {
      const d = flat(s, G.player.pos);
      const on = d < 120 && this.idle && !this.mode;
      if (on && !this.rings.has(s)) this.rings.set(s, G.marker({ x: s.x, z: s.z, r: 1.6, color: '#e07ab8' }));
      else if (!on && this.rings.has(s)) {
        this.rings.get(s).remove();
        this.rings.delete(s);
      }
    }
  }
}
export const installAir = () => (G.air = new Air());
