import * as THREE from '../vendor/three.module.min.js';
import { G, clamp } from '../core/g.js';
import { LIMIT, RANK, curbOffset, lanePoint, lanes, trafficSites } from '../veh/lanes.js';
import { LIVERY } from '../veh/signs.js';
import { SURF } from '../world/data.js';
import { Manners } from './manners.js';

const QUALITY = { lowest: 0.36, low: 0.53, medium: 0.76, high: 1, ultra: 1.23 };
// Relative spawn weights, not sales shares; the older stock is still on the road (R5 §8–9).
const MIX = {
  lineo: 12, fluans: 9, fyesta: 10, hatch_new: 14,
  clio2: 6, w123: 1.2, estate: 4, duster: 8, suv: 10, civik: 5, bavyer: 2.5, merzes: 1.2,
  shaheen: 3, kestrel: 1.5, taurus: 1.5, dobla: 8, transa: 6, minibus: 4, kamyon: 2,
  scooter: 5, motor: 7, courier: 6, escooter: 2, bicycle: 0.6, tractor: 0.35,
};
const MIX_IDS = Object.keys(MIX);
const twoWheels = (id, spec) => id === 'courier' || id === 'escooter' || ['motor', 'scooter', 'bicycle'].includes(spec.class);
const WEIGHT = { trunk: 1.75, primary: 2.15, secondary: 1.5, tertiary: 1.24, residential: 0.72, unclassified: 0.68, living_street: 0.24, service: 0.12 };
const FALLBACK = { mosque: { x: -102, z: 287 }, market: { x: 130, z: 1281 }, industry: { x: -950, z: 1130 },
  school: { x: 104, z: 512 }, hospital: { x: 23, z: -60 }, west_fields: { x: -1100, z: 450 } };
const between = (v, a, b) => v >= a && v < b;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const place = (id) => G.places?.[id] ?? FALLBACK[id];
const near = (p, id, r) => dist2(p, place(id)) < r * r;
const cell = (x, z) => Math.floor(x / 80) * 1024 + Math.floor(z / 80);
const rand = (a, b) => a + Math.random() * (b - a);

export class Traffic {
  constructor() {
    this.density = 1;
    this.cars = new Set();
    this.sites = new Map();
    this.forward = new THREE.Vector3();
    this.wait = 0;
    this.parkCredit = 0;
    this.specialAt = {};
    this.manners = new Manners(this);
    for (const p of trafficSites(G.world)) {
      const k = cell(p.x, p.z);
      if (!this.sites.has(k)) this.sites.set(k, []);
      this.sites.get(k).push(p);
    }
    this.off = [G.on('crash', (e) => this.crash(e)), G.on('rammed', (e) => this.crash(e, true)),
      G.on('shot', ({ at }) => this.shot(at)), G.on('enterVehicle', ({ vehicle }) => {
        if (G.player && (G.player.vehicle === vehicle || vehicle?.driver === G.player)) this.release(vehicle);
      })];
  }

  clock(eye) {
    const hour = G.sky?.hour ?? 14;
    const date = G.sky?.date;
    const day = date?.getUTCDay() ?? 2;
    const weekend = day === 0 || day === 6;
    const month = (date?.getUTCMonth() ?? 3) + 1;
    const friday = day === 5 && between(hour, 11.75, 13.65);
    const market = day === 6 && between(hour, 8, 15.5);
    const morning = between(hour, 7.5, 9.5), evening = between(hour, 17, 19.5);
    const school = !weekend && (month <= 6 || month >= 9) && (between(hour, 7, 8.75) || between(hour, 14.25, 16.75));
    const normal = hour < 5.5 ? 0.21 : hour < 7 ? 0.53 : hour > 23 ? 0.31 : hour > 21 ? 0.56 : 1;
    // A boulevard carries more than the streets behind it.
    const main = normal < 1 ? null : G.world.nearestRoad(eye.x, eye.z, (r) => RANK[r.cls] >= 4 && !r.link);
    const busy = !main || main.d > 45 ? 1 : RANK[main.road.cls] > 4 ? 1.4 : 1.12;
    const local = (friday && near(eye, 'mosque', 245) ? 0.15 : 0) + (market && near(eye, 'market', 245) ? 0.21 : 0);
    return { hour, year: date?.getUTCFullYear() ?? 2024, friday, market, school, rush: morning || evening,
      wedding: weekend && between(month, 6, 10) && between(hour, 14.5, 21), rate: normal * busy * (morning || evening ? 1.16 : 1) + local };
  }

  update(dt) {
    const camera = G.camera;
    if (!camera || !G.vehicles) return;
    const now = G.time, eye = camera.position;
    for (const v of this.cars) {
      if (v.gone || v === G.player?.vehicle || (v.driver && v.driver !== v.ambient?.driver && v.driver !== v.ambient?.ped && v.driver !== v.ambient?.away)) {
        this.release(v);
        continue;
      }
      const a = v.ambient;
      if (a.flash && now >= a.flash) {
        a.flash = 0;
        v.lights = a.flashWasOn;
      }
      if (a.flags) {
        if (v.pilot?.target?.gone) this.resume(v);
        for (const [i, flag] of a.flags.entries()) flag.rotation.y = Math.sin(now * (6 + Math.abs(v.speed) * 0.3) + i) * 0.24;
        if (now < a.celebrate && now > a.hornAt && dist2(v.pos, eye) < 85 ** 2 && v.speed > 2) {
          v.honk(iHorn(v.uid));
          a.hornAt = now + rand(4, 9);
        }
      }
      if (a.incident && (Math.abs(v.speed) < 0.5 || a.incident.until < now)) this.reactOnFoot(v, a);
    }
    if (G.mode !== 'title') this.manners.update(dt);
    if ((this.wait -= dt) > 0) return;
    const first = this.origin === undefined;
    this.wait = first ? 0.18 : 0.34;
    this.origin = true;
    camera.getWorldDirection(this.forward);
    this.edge = Math.cos(Math.atan(Math.tan((camera.fov ?? 62) * Math.PI / 360) * (camera.aspect ?? 1.77)) + 0.18);
    const clock = this.clock(eye);
    // Who drives something big gets emptier streets: two buses don't fit past each other in most of them.
    const big = G.player?.vehicle?.length > 5.3 ? 0.6 : 1;
    const want = Math.round(34 * big * clamp(Number(this.density) || 0, 0, 1) * (QUALITY[G.settings?.quality] ?? 1) * clock.rate);
    let active = 0;
    let drivers = 0;
    for (const v of this.cars) if (v.ambient.driver) drivers++;
    for (const v of this.cars) {
      const a = v.ambient;
      const d = dist2(eye, v.pos);
      if (a.park && !v.wrecked && v.arrived && Math.abs(v.speed) < 0.5) {
        if (d > 45 ** 2 || !this.seen(eye, v.pos)) {
          this.release(v);
          G.vehicles.sleep(v);
          this.parkCredit--;
          continue;
        }
      }
      // Somebody the player races stays, however far ahead.
      if (a.racing && !v.wrecked) continue;
      // Its driver is in the baker's, or stands in the street and argues.
      if (a.task && d < 150 ** 2) {
        active++;
        continue;
      }
      const far = d > 255 ** 2 || (this.cars.size > want && d > 150 ** 2 && now - a.since > 12);
      const jam = !v.wrecked && !a.incident && v.pilot?.blocked > 20 && Math.abs(v.speed) < 0.5 && d > 17 ** 2;
      if (d > 440 ** 2 || ((far || jam) && !this.seen(eye, v.pos))) {
        this.release(v);
        v.remove();
        continue;
      }
      if (d < 245 ** 2 && !v.wrecked) active++;
      if (a.driver && !a.incident && !v.bike && d > 110 ** 2) {
        this.removeDriver(v, a);
        drivers--;
      } else if ((v.bike || (drivers < 14 && d < 72 ** 2)) && !a.driver && this.seatDriver(v, a)) drivers++;
      this.behavior(v, eye, now);
    }
    if (active >= want || this.cars.size >= want + 12) return;
    if (now > (this.nextPull ?? 0) && this.parkCredit < 5) {
      this.nextPull = now + rand(12, 27);
      if (this.pullOut(eye)) active++;
    }
    const candidates = this.local(eye, clock);
    if (this.cars.size + 3 <= want + 5 && clock.wedding && now > (this.specialAt.wedding ?? 0) && this.convoy(candidates)) active += 3;
    const quota = Math.min(first ? 8 : 3, want - active);
    let tries = 0;
    for (let i = 0; i < quota && candidates.length; i++) {
      let total = 0;
      let pick = 0;
      for (let j = 0; j < candidates.length; j++) {
        total += candidates[j].weight;
        if (Math.random() * total < candidates[j].weight) pick = j;
      }
      const p = candidates[pick];
      candidates[pick] = candidates.at(-1);
      candidates.pop();
      // Nobody comes into being before the player's eyes, however far down the street.
      if (dist2(eye, p) < 210 ** 2 && this.seen(eye, p)) {
        if (tries++ < 9) i--;
        continue;
      }
      this.spawnLocal(p, clock);
    }
  }

  seen(eye, p, wall = true) {
    const dx = p.x - eye.x, dz = p.z - eye.z;
    const d = Math.hypot(dx, dz);
    const f = this.forward;
    if (d > 5 && (dx * f.x + dz * f.z) < d * this.edge * Math.hypot(f.x, f.z)) return false;
    if (!wall || d < 6 || f.y < -0.6) return true;
    const y = (p.y ?? G.world.carHeight(p.x, p.z, p.road)) + 1.1;
    return G.world.solid.ray(eye.x, eye.y, eye.z, dx / d, dz / d, d, (y - eye.y) / d) > d - 2;
  }

  local(eye, clock) {
    const out = [];
    const focus = G.world.nearestRoad(eye.x, eye.z, (r) => RANK[r.cls] >= 3);
    for (let i = Math.floor((eye.x - 230) / 80); i <= Math.floor((eye.x + 230) / 80); i++) {
      for (let j = Math.floor((eye.z - 230) / 80); j <= Math.floor((eye.z + 230) / 80); j++) {
        for (const p of this.sites.get(i * 1024 + j) ?? []) {
          const d = dist2(eye, p);
          if (d < 60 ** 2 || d > 230 ** 2 || (G.player?.pos && dist2(G.player.pos, p) < 40 ** 2)) continue;
          // A distant arrival can be visible; closer arrivals need a corner or the back of the camera.
          if (d < 120 ** 2 && this.seen(eye, p)) continue;
          const rank = RANK[p.road.cls] ?? 0;
          let weight = (WEIGHT[p.road.cls] ?? 0.5) * (clock.rush && rank > 2 ? 1.32 : 1);
          if (focus?.d < 24 && focus.road.name && p.road.name === focus.road.name) weight *= 1.55;
          if (d < 145 ** 2) weight *= 1.55;
          if (clock.friday && near(p, 'mosque', 145)) weight *= 1.8;
          if (clock.market && near(p, 'market', 175)) weight *= 2.05;
          out.push({ ...p, weight });
        }
      }
    }
    return out;
  }

  spawnLocal(p, clock) {
    const { road } = p;
    const heavy = near(p, 'industry', 360);
    const fields = near(p, 'west_fields', 200) && RANK[road.cls] <= 3;
    const school = clock.school && near(p, 'school', 310);
    if (!this.cars.size) this.specialAt.ambulans ??= G.time + 8;
    if (G.time >= (this.specialAt.ambulans ?? 0) && near(p, 'hospital', 410) && RANK[road.cls] >= 3 && Math.random() < 0.4) {
      if (this.spawn(p, 'ambulans', 'ambulance')) this.specialAt.ambulans = G.time + rand(105, 170);
      return;
    }
    const courier = between(clock.hour, 11, 22) && (G.world.shops ?? []).some((s) => s.type === 'kebab' && dist2(p, s) < 125 ** 2);
    const riders = !!G.peds?.spawn;
    const skill = Math.random();
    let id = 'lineo', kind = '';
    let total = 0;
    for (const key of MIX_IDS) {
      const spec = G.vehicles.spec(key);
      if (!spec || !riders && twoWheels(key, spec)) continue;
      let weight = MIX[key];
      if (key === 'tractor') weight *= fields && between(clock.hour, 7, 19) ? 21 : 0;
      if (key === 'kamyon') weight *= heavy ? 5 : 0.34;
      if (key === 'transa' || key === 'dobla') weight *= heavy ? 1.8 : 1;
      if (key === 'scooter' || key === 'courier') weight *= courier ? 3 : 0.7;
      if (key === 'minibus') weight *= school ? 3 : RANK[road.cls] >= 3 ? 1.4 : 0.5;
      if (key === 'bicycle' && RANK[road.cls] >= 5) weight = 0;
      if (key === 'escooter' && (RANK[road.cls] > 2 || road.bridge || road.tunnel || G.sky?.isRaining)) weight = 0;
      total += weight;
      if (weight > 0 && Math.random() * total < weight) id = key;
    }
    if (id === 'minibus') kind = school && skill < 0.7 ? 'school' : 'minibus';
    else if (id === 'courier' || id === 'scooter' && courier) kind = 'courier';
    else if (id === 'transa' && heavy) kind = 'cargo';
    else if (skill < 0.035 && (id === 'lineo' || id === 'fyesta' || id === 'fluans') && RANK[road.cls] <= 4) kind = 'driving';
    this.spawn(p, id, kind);
  }

  spawn(p, id, kind = '', leader = null) {
    const spec = G.vehicles.spec(id);
    if (!spec || (p.road.width < 7 && spec.width > 2.25)) return null;
    const heading = Math.atan2(p.tx, p.tz);
    const y = G.world.carHeight(p.x, p.z, p.road);
    const speed = Math.min(spec.top * 0.78, LIMIT[p.road.cls] ?? 8);
    if (!this.space(p, spec, heading, 4 + speed * 0.75, y)) return null;
    const wet = 1 - 0.3 * (G.sky?.wet ?? 0) - 0.38 * (G.sky?.snow ?? 0);
    const cruise = Math.min(spec.top * 0.85, id === 'escooter' ? 25 / 3.6 : kind === 'driving' ? 8 : kind === 'courier' ? 13 : speed * rand(0.86, 1.03)) * wet;
    const opts = { x: p.x, z: p.z, y, heading, locked: true, livery: LIVERY[kind] ?? 0 };
    if (kind === 'school' || kind === 'driving') opts.color = 'white';
    if (kind === 'minibus' || kind === 'school') opts.board = kind === 'school' ? 6 : 2 + (p.road.id & 1);
    const v = G.vehicles.spawn(id, opts);
    this.enrol(v, kind);
    v.pilot?.temper(kind);
    v.siren = kind === 'ambulance';
    if (v.siren) v.look.show('lightbar', true);
    if (kind === 'courier') this.courierBox(v);
    const order = { roam: !leader, target: leader, lane: p.lane, start: p, style: v.siren ? 'brisk' : 'calm' };
    if (id === 'escooter' || kind === 'driving' || kind === 'courier' || kind === 'wedding') order.speed = cruise;
    v.drive(order);
    v.speed = (v.siren ? speed : cruise) * 0.86;
    v.vx = p.tx * v.speed;
    v.vz = p.tz * v.speed;
    v.lights = (G.sky?.night ?? 0) > 0.34 || (G.sky?.wet ?? 0) > 0.27;
    return v;
  }

  space(p, spec, heading, head, y = G.world.carHeight(p.x, p.z, p.road)) {
    const s = Math.sin(heading), c = Math.cos(heading);
    const clear = (o, width, length) => {
      const dx = o.x - p.x, dz = o.z - p.z;
      const f = dx * s + dz * c;
      return Math.abs(o.y - y) > 2 || Math.abs(dx * c - dz * s) > (width + spec.width) / 2 + 0.35 ||
        Math.abs(f) > (length + spec.length) / 2 + head;
    };
    for (const v of G.vehicles.list) if (!clear(v.pos, v.width, v.length)) return false;
    let open = true;
    G.vehicles.around(p.x, p.z, 20, (o) => { if (!clear(o, o.hw * 2, o.hl * 2)) open = false; });
    if (!open) return false;
    for (const k of [-0.44, 0, 0.44]) {
      const x = p.x + s * k * spec.length, z = p.z + c * k * spec.length;
      if (![SURF.asphalt, SURF.service, SURF.paved].includes(G.world.surface(x, z))) return false;
      G.world.solid.near(x, z, spec.width / 2 + 0.22, (o) => {
        if (o.y0 > y + spec.height || o.y1 < y + 0.35) return;
        const t = clamp((x - o.ax) * o.tx + (z - o.az) * o.tz, 0, o.L);
        if ((x - o.ax - o.tx * t) ** 2 + (z - o.az - o.tz * t) ** 2 < (spec.width / 2 + 0.22) ** 2) open = false;
      }, (o) => {
        if (o.y0 < y + spec.height && o.y1 > y + 0.2 && dist2({ x, z }, o) < (spec.width / 2 + o.r) ** 2) open = false;
      });
    }
    return open;
  }

  enrol(v, kind) {
    v.ambient = { kind, since: G.time, next: G.time + rand(15, 45) };
    this.cars.add(v);
  }

  pullOut(eye) {
    let pick = null, count = 0;
    G.vehicles.around(eye.x, eye.z, 165, (o) => {
      const d = dist2(eye, o);
      if (d < 62 ** 2 || d > 165 ** 2 || !Object.hasOwn(MIX, o.id) || o.id === 'escooter' || o.hl > 2.9) return;
      const spec = G.vehicles.spec(o.id);
      if (!spec || !G.peds?.spawn && twoWheels(o.id, spec)) return;
      const n = G.world.nearestRoad(o.x, o.z);
      if (!n || n.road.round || n.road.link || n.s < 18 || n.s > n.road.length - 18) return;
      const dir = (o.x - n.x) * -n.tz + (o.z - n.z) * n.tx > 0 ? 1 : -1;
      const d0 = dir > 0 ? n.s : n.road.length - n.s;
      if ((dir < 0 && n.road.oneway) || curbOffset(n.road, dir) === null || Math.abs(n.d - curbOffset(n.road, dir)) > 0.9) return;
      const [x, z, tx, tz] = lanePoint(n.road, dir, d0 + 5, lanes(n.road, dir)[0]);
      if (tx * Math.sin(o.h) + tz * Math.cos(o.h) < 0.94) return;
      if (Math.random() * ++count < 1) pick = { o, x, z, tx, tz, road: n.road, dir, s: n.s };
    });
    if (!pick || !this.space(pick, G.vehicles.spec(pick.o.id), Math.atan2(pick.tx, pick.tz), 15, pick.o.y)) return false;
    const v = G.vehicles.wake(pick.o);
    if (!v) return false;
    this.parkCredit++;
    v.parked = false;
    this.enrol(v, 'departing');
    v.ambient.blink = true;
    v.blink = -1;
    v.drive({ roam: true, start: pick, lane: 0, fromCurb: true });
    return true;
  }

  /** A parked car that blocks somebody for good: its owner comes back and drives off, or it is towed. */
  moveOut(o) {
    const spec = G.vehicles.spec(o.id);
    // One that has been touched already is a vehicle, not a record.
    const { x, z } = o.pos ?? o;
    const n = G.world.nearestRoad(x, z);
    if (!spec || !n || n.road.round || n.road.link || !Object.hasOwn(MIX, o.id) || o.id === 'escooter' || twoWheels(o.id, spec)) return o.pos ? o.remove() : G.vehicles.clear(x, z, 0.3);
    const dir = n.road.oneway || (x - n.x) * -n.tz + (z - n.z) * n.tx > 0 ? 1 : -1;
    const [, , tx, tz] = lanePoint(n.road, dir, dir > 0 ? n.s : n.road.length - n.s, 0);
    const v = G.vehicles.wake(o);
    if (!v) return;
    this.parkCredit++;
    v.parked = false;
    this.enrol(v, 'departing');
    v.ambient.blink = true;
    v.blink = -1;
    v.drive({ roam: true, start: { road: n.road, s: n.s, dir, tx, tz }, lane: 0, fromCurb: true });
  }

  behavior(v, eye, now) {
    const a = v.ambient, p = v.pilot;
    if (!p || v.wrecked || a.incident || a.task) return;
    if (!a.flash) v.lights = (G.sky?.night ?? 0) > 0.34 || (G.sky?.wet ?? 0) > 0.27;
    if (a.panicUntil && a.panicUntil < now) {
      a.panicUntil = 0;
      this.resume(v);
    }
    if (a.blink && !a.park && now > (p.pauseUntil ?? 0) && now > (a.blinkTill ?? 0) && (a.kind !== 'departing' || now - a.since > 3)) {
      a.blink = false;
      v.blink = 0;
    }
    if (a.park && (p.free || now - a.parkAt > 24)) {
      a.park = false;
      this.resume(v);
    }
    if (now < a.next || a.park || a.panicUntil || a.flags || v.siren) return;
    a.next = now + rand(12, 25);
    if (v.speed < 2 || p.hold || p.why || dist2(eye, v.pos) > 160 ** 2) return;
    const n = G.world.nearestRoad(v.pos.x, v.pos.z);
    if (!n || n.road.round || n.road.link || n.road.bridge || n.road.tunnel || n.d > n.road.width / 2) return;
    const { road } = n;
    if ((a.kind === 'minibus' || a.kind === 'school') && Math.abs(p.angle) < 0.12 && !road.oneway && RANK[road.cls] <= 4 && n.s > 19 && n.s < road.length - 19 && Math.random() < 0.7) {
      p.pauseUntil = now + rand(3.6, 6.2);
      a.blink = true;
      v.blink = -2;
      return;
    }
    if (this.parkCredit <= -2 || v.bike || v.length > 5.4 || RANK[road.cls] > 4 || Math.random() > 0.26) return;
    const dir = n.tx * Math.sin(v.heading) + n.tz * Math.cos(v.heading) >= 0 ? 1 : -1;
    const offset = curbOffset(road, dir);
    const s = n.s + dir * rand(20, 33);
    if (offset === null || v.width > 2.03 || s < 15 || s > road.length - 15) return;
    const [x, z, tx, tz] = lanePoint(road, dir, dir > 0 ? s : road.length - s, offset);
    if (!this.space({ x, z }, v.spec, Math.atan2(tx, tz), 1)) return;
    if ([...this.cars].some((q) => q.ambient.park?.road === road && Math.abs(q.ambient.park.s - s) < q.length + 2)) return;
    a.park = { x, z, road, dir, s };
    a.parkAt = now;
    a.blink = true;
    v.blink = 1;
    v.drive({ to: a.park, park: a.park, lane: 0, speed: 9 });
  }

  resume(v) {
    v.blink = 0;
    v.ambient.blink = false;
    const n = G.world.nearestRoad(v.pos.x, v.pos.z);
    v.drive({ roam: true, start: n, fromCurb: true, style: v.siren ? 'brisk' : 'calm' });
  }

  seatDriver(v, a) {
    if (!G.peds?.spawn || a.incident || !v.pilot || v.driver || v.wrecked || G.time < (a.retrySeat ?? 0)) return false;
    const models = v.bike ? ['m_young', 'm_hoodie', 'm_adult2'] : ['m_adult', 'f_adult', 'm_worker', 'm_old2', 'f_scarf', 'm_young2'];
    const names = v.bike ? ['Deniz', 'Emre', 'Can'] : ['Murat', 'Aylin', 'Hasan', 'Kemal', 'Zeynep', 'Tolga'];
    const i = v.uid % models.length;
    const ped = G.peds.spawn(models[i], { x: v.pos.x, z: v.pos.z, heading: v.heading, name: names[i] });
    if (!ped) return false;
    const pilot = v.pilot;
    a.driver = ped;
    const fail = () => {
      if (v.ambient !== a || a.driver !== ped) return;
      this.removeDriver(v, a);
      a.retrySeat = G.time + 15;
    };
    Promise.resolve().then(() => {
      if (v.ambient === a && a.driver === ped && !v.gone) return ped.enter(v, 0);
    }).then(() => {
      if (v.ambient !== a || a.driver !== ped || v.gone) return;
      if (v.driver !== ped) fail();
      else {
        a.seated = ped;
        if (!v.pilot && !a.incident) v.pilot = pilot;
      }
    }).catch(fail);
    return true;
  }

  removeDriver(v, a) {
    const ped = a.driver;
    a.driver = null;
    if (!ped) return;
    // Whoever has been pulled out of the car walks on from there.
    if (ped.vehicle !== v && a.seated === ped) return G.peds.join(ped);
    if (v.driver === ped) v.driver = null;
    ped.remove();
  }

  crash({ vehicle: v, power }, rammed = false) {
    const a = v?.ambient;
    const player = G.player;
    if (a?.task) return;
    if (a && this.cars.has(v) && v.pilot && !rammed && power > 0.11 && v.hurtBy?.ambient && this.manners.crashed(v, null, v.hurtBy)) return;
    if (!a || !this.cars.has(v) || !v.pilot || (!rammed && (power < 0.19 || !player?.vehicle || v.hurtBy !== player.vehicle))) return;
    if (a.incident || v.wrecked) return;
    if (G.mode === 'play' && this.manners.crashed(v, null, player)) return void v.honk(0.4);
    a.incident = { serious: rammed ? power > 3.4 : power > 0.26, until: G.time + rand(5, 8), by: player?.pos ?? v.pos };
    a.park = false;
    v.pilot.pauseUntil = a.incident.until;
    a.blink = true;
    v.blink = -2;
    v.honk(0.4);
  }

  shot(at) {
    if (!at) return;
    for (const v of this.cars) {
      const a = v.ambient;
      if (v.siren || v.wrecked || !v.pilot || dist2(v.pos, at) > 66 ** 2) continue;
      if (a.task) this.manners.end(a.task);
      if (v.speed < 1 && dist2(v.pos, at) < 23 ** 2 && !a.incident && G.peds?.spawn) {
        a.incident = { serious: true, panic: true, by: at, until: G.time + 8 };
        v.pilot.pauseUntil = a.incident.until;
        v.blink = -2;
        a.blink = true;
      } else if (!a.incident) {
        a.park = false;
        a.panicUntil = G.time + rand(9, 15);
        v.drive({ roam: true, style: 'brisk', start: G.world.nearestRoad(v.pos.x, v.pos.z) });
      }
    }
  }

  reactOnFoot(v, a) {
    const hit = a.incident;
    if (hit.serious && !hit.exited && !v.bike && Math.abs(v.speed) < 0.5 && G.peds?.spawn && dist2(v.pos, G.camera.position) < 65 ** 2) {
      hit.exited = true;
      const p = v.point(v.width / 2 + 0.45, 0, v.za * 0.25);
      const occupied = G.vehicles.list.some((o) => o !== v && Math.abs(o.pos.y - p.y) < 2 && dist2(o.pos, p) < 2.7 ** 2);
      if (!occupied && G.world.surface(p.x, p.z) !== SURF.building) {
        v.door('fl', true);
        a.ped = a.driver ?? G.peds.spawn('m_adult2', { x: p.x, z: p.z, heading: v.heading, name: 'Murat' });
        if (a.driver) {
          a.ped.leave();
          a.driver = null;
        }
        if (hit.panic) a.ped.flee(hit.by);
        else {
          a.ped.lookAt(G.player ?? hit.by);
          a.ped.say('Abi, were you watching the road?');
        }
        v.stop();
        v.engine.on = false;
      }
    }
    if (G.time < hit.until) return;
    v.door('fl', false);
    if (a.ped) {
      v.parked = true;
      const { ped } = a;
      delete a.ped;
      this.release(v);
      G.peds.join(ped);
    } else {
      a.incident = null;
      this.resume(v);
    }
  }

  convoy(sites) {
    const pool = sites.filter((p) => RANK[p.road.cls] >= 3 && p.road.length > 90);
    for (let i = 0; i < 6 && pool.length; i++) {
      const p = pool[Math.floor(Math.random() * pool.length)];
      const gap = 10 + (LIMIT[p.road.cls] ?? 8) * 0.75;
      const list = lanes(p.road, p.dir);
      const behind = [gap, gap * 2].map((m) => {
        const d = p.d - m;
        const [x, z, tx, tz] = lanePoint(p.road, p.dir, d, list[Math.floor(p.lane * list.length)]);
        return { ...p, x, z, tx, tz, d, s: p.dir > 0 ? d : p.road.length - d };
      });
      const eye = G.camera.position;
      if (behind[1].d < 22 || behind.some((q) => dist2(eye, q) < 60 ** 2 || (dist2(eye, q) < 120 ** 2 && this.seen(eye, q)))) continue;
      const lead = this.spawn(p, 'merzes', 'wedding');
      if (!lead) continue;
      const mid = this.spawn(behind[0], 'fluans', 'wedding', lead);
      const tail = mid && this.spawn(behind[1], 'shaheen', 'wedding', mid);
      if (!tail) {
        for (const v of [lead, mid]) if (v) { this.release(v); v.remove(); }
        continue;
      }
      for (const v of [lead, mid, tail]) this.flags(v);
      this.specialAt.wedding = G.time + rand(135, 210);
      return true;
    }
    this.specialAt.wedding = G.time + 8;
    return false;
  }

  courierBox(v) {
    const at = v.look?.model?.at?.box;
    if (!at) return;
    if (!this.courierMaterial) {
      const canvas = new OffscreenCanvas(160, 56);
      const c = canvas.getContext('2d');
      c.fillStyle = '#842420';
      c.fillRect(0, 0, 160, 56);
      c.strokeStyle = '#ffd58f';
      c.lineWidth = 3;
      c.strokeRect(4, 4, 152, 48);
      c.font = 'bold 23px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffe4ac';
      c.fillText('KÖZ KEBAP', 80, 29);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      this.courierMaterial = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
      this.courierGeometry = new THREE.PlaneGeometry(0.35, 0.123);
    }
    v.ambient.labels = [-1, 1].map((side) => {
      const part = new THREE.Mesh(this.courierGeometry, this.courierMaterial);
      part.position.set(at.x + side * 0.233, at.y - 0.015, at.z);
      part.rotation.y = side * Math.PI / 2;
      v.look.group.add(part);
      return part;
    });
  }

  /** Out of both windows: the flag of a wedding, or `club` the green and white of a won match. */
  flags(v, club = false) {
    const a = v.ambient;
    if (!this.flagMaterial) {
      const canvas = new OffscreenCanvas(120, 80);
      const g = canvas.getContext('2d');
      g.fillStyle = '#db1425';
      g.fillRect(0, 0, 120, 80);
      const disk = (x, y, r, color) => {
        g.fillStyle = color;
        g.beginPath();
        g.arc(x, y, r, 0, 2 * Math.PI);
        g.fill();
      };
      disk(45, 40, 20, '#fff');
      disk(50, 40, 16, '#db1425');
      g.fillStyle = '#fff';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = Math.PI + i * Math.PI / 5, r = i % 2 ? 4.2 : 10;
        g.lineTo(72 + Math.cos(angle) * r, 40 + Math.sin(angle) * r);
      }
      g.fill();
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      this.flagMaterial = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.93 });
      this.flagGeometry = new THREE.PlaneGeometry(0.38, 0.25);
      this.flagGeometry.rotateY(Math.PI / 2);
      this.flagGeometry.translate(0, 0.31, -0.19);
      this.poleMaterial = new THREE.MeshStandardMaterial({ color: 0x99948d, roughness: 0.6 });
      this.poleGeometry = new THREE.CylinderGeometry(0.009, 0.01, 0.45, 5);
      this.poleGeometry.translate(0, 0.225, 0);
    }
    if (club && !this.clubMaterial) {
      const canvas = new OffscreenCanvas(120, 80);
      const g = canvas.getContext('2d');
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#f3f4ee' : '#118a3c';
        g.fillRect(i * 20, 0, 20, 80);
      }
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      this.clubMaterial = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.93 });
    }
    a.celebrate = G.time + 60;
    a.hornAt = G.time + rand(1, 7);
    a.flags = [-1, 1].map((side) => {
      const flag = new THREE.Group();
      flag.position.set(side * v.width * 0.47, v.height * 0.69, -v.length * 0.15);
      flag.add(new THREE.Mesh(this.flagGeometry, club ? this.clubMaterial : this.flagMaterial), new THREE.Mesh(this.poleGeometry, this.poleMaterial));
      v.look.group.add(flag);
      return flag;
    });
  }

  dispose() {
    for (const off of this.off) off();
    for (const v of this.cars) {
      this.release(v);
      v.remove();
    }
    this.flagMaterial?.map.dispose();
    this.flagMaterial?.dispose();
    this.flagGeometry?.dispose();
    this.poleMaterial?.dispose();
    this.poleGeometry?.dispose();
    this.courierMaterial?.map.dispose();
    this.courierMaterial?.dispose();
    this.courierGeometry?.dispose();
  }

  release(v) {
    if (!this.cars.delete(v)) return;
    const a = v.ambient;
    for (const flag of a.flags ?? []) flag.removeFromParent();
    for (const label of a.labels ?? []) label.removeFromParent();
    if (a.task) this.manners.end(a.task, false);
    this.removeDriver(v, a);
    if (v === G.player?.vehicle || (G.player && v.driver === G.player)) v.pilot = null;
    if (a.ped && !a.ped.vehicle) G.peds.join(a.ped);
    if (a.blink) v.blink = 0;
    if (a.flash) v.lights = a.flashWasOn;
    v.ambient = undefined;
  }
}

const iHorn = (uid) => 0.15 + (uid % 3) * 0.08;
