import * as THREE from '../../vendor/three.module.min.js';
import { G } from '../../core/g.js';
import { CAR, DWELL, GAP, PEAK, carPose, departures, doorAmount, follow, platformPoint, railLine, railPoint, runAt } from './railway.js';
import { nearest } from '../../world/landmarks/tracks.js';
import { drawRail, railDoors, railLook } from './train.js';
import { dist } from './roads.js';

const eye = new THREE.Vector3();
const axis = new THREE.Vector3();
export const NEAR = 260;

export function unseen(p, radius) {
  const cam = G.camera;
  if (!cam) return true;
  eye.set(p.x, (p.y ?? cam.position.y) + 1, p.z).sub(cam.position);
  const d = eye.length();
  if (d <= radius + 8) return false;
  const vertical = THREE.MathUtils.degToRad(cam.fov / 2);
  const horizontal = Math.atan(Math.tan(vertical) * cam.aspect);
  const diagonal = Math.atan(Math.hypot(Math.tan(vertical), Math.tan(horizontal)));
  return cam.getWorldDirection(axis).dot(eye.multiplyScalar(1 / d)) < Math.cos(diagonal + Math.asin(radius / d));
}

export function gatePosts(world, station) {
  const near = (ref) => world.solid.posts.filter((p) => p.ref === ref && dist(p, station) < 110).sort((a, b) => dist(a, station) - dist(b, station));
  return { machine: near('card'), gate: near('turnstile') };
}

function collides(pose, pos, widen, extend) {
  const x = pos.x - pose.x, z = pos.z - pose.z;
  const sn = Math.sin(pose.heading), cs = Math.cos(pose.heading);
  const along = x * sn + z * cs;
  return along > -CAR / 2 - widen && along < CAR / 2 + extend + widen &&
    Math.abs(x * cs - z * sn) < 1.27 + widen && Math.abs(pos.y - pose.y - along * Math.tan(pose.pitch)) < 1.95;
}

export class RailFleet {
  constructor(world) {
    this.world = world;
    this.lines = world.tracks.map((t, i) => railLine(t, world.stations, i));
    for (const line of this.lines.slice(2)) {
      const { own } = line.track, s = line.index === 2 ? own[1] : own[0];
      const p = railPoint(line.track, s), lead = this.lines[line.index - 2];
      follow(line, s, lead, nearest(lead.track, p.x, p.z).s);
    }
    this.gates = new Map(world.stations.map((s) => [s.id, gatePosts(world, s)]));
    this.live = new Map();
    this.cache = [];
    this.contacts = new WeakMap();
  }

  clear() {
    for (const r of this.live.values()) this.drop(r);
    this.live.clear();
    this.contacts = new WeakMap();
  }

  drop(r) {
    r.views.forEach((v) => v?.dispose());
    r.views = [];
  }

  update(now, focus, ride, dt) {
    const day = Math.floor(now / 1440);
    if (day !== this.day) {
      this.day = day;
      this.cache = this.lines.flatMap((line) => [...departures(line, day - 1), ...departures(line, day)]);
    }
    if (ride && !this.cache.some((r) => r.start === ride.start && r.line === ride.line)) this.cache.push(ride);
    const active = new Set();
    // A run lasts hours of game time. In the dead of night the trains nobody watches are in the depot.
    const minute = ((now % 1440) + 1440) % 1440;
    const shut = minute >= 100 && minute < 320;
    for (const trip of this.cache) {
      const age = now - trip.start;
      if (age < 0 || age >= trip.line.duration) continue;
      const state = runAt(trip.line, age);
      if (!state) continue;
      const { track, index } = trip.line;
      const key = `${index}:${trip.start}`;
      const mine = ride?.start === trip.start && ride.line === trip.line;
      const p = carPose(this.world, track, state.s - (trip.count - 1) * GAP / 2);
      const d = dist(p, focus);
      let train = this.live.get(key);
      if (shut && !mine && (!train || unseen(p, 32))) continue;
      if (!train && (mine || d <= NEAR)) {
        train = { ...trip, views: [], cars: [] };
        this.live.set(key, train);
      }
      if (!train || !mine && d > 330 && unseen(p, 32)) continue;
      active.add(key);
      const previous = train.state;
      train.state = state;
      train.open = doorAmount(state.dwell);
      train.cars = Array.from({ length: trip.count }, (_, i) => carPose(this.world, track, state.s - i * GAP));
      for (const [i, car] of train.cars.entries()) {
        const station = state.stop?.station;
        const side = station ? -platformPoint(car, station).side * Math.sign(Math.cos(car.heading - station.heading)) : 0;
        if (!train.views[i] && (mine || dist(car, focus) <= NEAR)) train.views[i] = railLook(G.scene, trip.model, index, {
          first: i === 0, last: i === trip.count - 1, seed: Math.abs(Math.round(trip.start)) * 3 + i,
        });
        const view = train.views[i];
        if (view) drawRail(view, this.world, track, state.s - i * GAP, train.open, side, mine || dist(car, G.camera?.position ?? focus) < 190, mine && ride.index === i);
        if (state.v > 1.4 && dist(car, focus) < 110) this.contactsAt(train, car, mine, dt);
      }
      this.sound(train, previous, p, d, mine);
    }
    for (const [key, r] of this.live) {
      if (active.has(key)) continue;
      this.drop(r);
      this.live.delete(key);
    }
  }

  /** Doors and chime at their moment of the stop, and the wheels for as long as they roll. */
  sound(train, previous, p, d, mine) {
    const { state } = train;
    if (!G.audio?.play || !previous) return;
    const passed = (t) => state.stop && (previous.stop ? previous.dwell : 0) < t && state.dwell >= t;
    if (passed(0.35) || passed(DWELL - 1.2)) G.audio.play('metro_doors', { at: p, volume: 0.65 });
    if (passed(DWELL - 2.8)) G.audio.play('metro_chime', { at: p, volume: 0.4 });
    const speed = state.v / PEAK;
    const volume = (mine ? 0.3 : 0.58) * Math.min(1, 0.25 + speed);
    if (train.roll?.active) train.roll.set({ at: p, volume: state.v > 0.4 ? volume : 0 });
    // The recording is 4.6 s long; the next one comes in while the last fades.
    if (state.v < 2 || d > 160 || G.time < (train.rolls ?? 0)) return;
    const rate = 0.75 + 0.35 * speed;
    train.rolls = G.time + 3.5 / rate;
    train.roll = G.audio.play('metro_pass', { at: p, volume, rate, priority: 1.5 });
  }

  contactsAt(train, car, ridden, dt) {
    const { v } = train.state;
    const tx = Math.sin(car.heading), tz = Math.cos(car.heading);
    const extend = Math.min(v * dt, 2);
    const blocked = (o) => this.contacts.get(o) > G.time;
    const cars = G.vehicles;
    const hitCar = (o) => {
      if (o.spec?.class === 'rail' || blocked(o) || !collides(car, o.pos ?? o, Math.min(2.2, o.width ? o.width / 2 : o.hw ?? 0.85), extend)) return;
      const vehicle = o.pos ? o : cars?.wake?.(o);
      if (!vehicle) return;
      this.contacts.set(vehicle, G.time + 0.6);
      const p = vehicle.pos;
      const ds = (p.x - car.x) * tz - (p.z - car.z) * tx;
      const sign = Math.sign(ds) || 1;
      const nx = tx * 0.72 + tz * 0.694 * sign, nz = tz * 0.72 - tx * 0.694 * sign;
      const force = vehicle.impulse?.(p.x - nx * 0.8, p.z - nz * 0.8, nx, nz, v * tx, v * tz, Infinity);
      if (!force) vehicle.hit?.(Math.max(1, v * 0.53), p.x, p.z);
    };
    cars?.around?.(car.x, car.z, 18, hitCar);
    for (const v of cars?.list ?? []) if (dist(v.pos, car) < 20) hitCar(v);
    const hitPed = (p, player) => {
      if (!p?.pos || p.vehicle || p.health <= 0 || blocked(p) || !collides(car, p.pos, 0.2, extend)) return;
      this.contacts.set(p, G.time + 1.2);
      if (p.hurt) p.hurt(Math.min(100, 18 + v * 5));
      else if (!player) p.ragdoll?.();
    };
    if (!ridden) hitPed(G.player, true);
    for (const p of G.peds?.list ?? []) hitPed(p, false);
    for (const p of G.peds?.crowd ?? []) hitPed(p, false);
  }

  boarding(train, pos, reach = 3.9) {
    if (train.open < 0.83 || !train.state.stop) return null;
    const station = train.state.stop.station;
    let best = null;
    train.cars.forEach((car, index) => {
      const axis = station.platforms[0].heading;
      const sign = Math.cos(car.heading - axis) > 0 ? 1 : -1;
      for (const z of railDoors(train.model)) {
        const point = platformPoint(car, station, sign * z, this.world);
        const d = dist(point, pos);
        if (d < reach && Math.abs(pos.y - point.y) < 0.9 && (!best || d < best.d)) best = { station, index, point, d };
      }
    });
    return best;
  }

  platform(pos, now) {
    const station = this.world.stations.find((s) => {
      const a = s.platforms[0], b = s.platforms[1];
      const x = pos.x - (a.x + b.x) / 2, z = pos.z - (a.z + b.z) / 2;
      const sn = Math.sin(a.heading), cs = Math.cos(a.heading);
      return Math.abs(x * sn + z * cs) < 57 && Math.abs(x * cs - z * sn) < 4.4 &&
        Math.abs(pos.y - this.world.height(pos.x, pos.z, pos.y)) < 0.6 && Math.abs(pos.y - a.y) < 2.7;
    });
    if (!station) return null;
    const minute = ((now % 1440) + 1440) % 1440;
    if (minute >= 30 && minute < 360) return { station, closed: true, text: 'BursaRay is closed. Service resumes at 06:00.' };
    const time = (when) => {
      const t = Math.round(when) % 1440;
      return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    };
    const lines = this.lines.filter((line) => line.stops.some((s) => s.station === station)).map((line) => {
      const stop = line.stops.find((s) => s.station === station);
      const trip = this.cache.find((t) => t.line === line && t.start + stop.arrival + 16.8 >= now);
      const arrival = trip ? trip.start + stop.arrival : null;
      return `${line.track.toward}: ${arrival === null ? 'service ended' : arrival <= now ? 'boarding' : time(arrival)}`;
    });
    return { station, text: lines.join(' · ') };
  }
}
