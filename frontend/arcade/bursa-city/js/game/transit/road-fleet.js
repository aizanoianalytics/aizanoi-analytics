import { G, clamp, damp } from '../../core/g.js';
import { inCity } from '../../world/bounds.js';
import { LIVERY } from '../../veh/signs.js';
import { busLines, curb, dist, laneAt, mainRoad, stopCentre, StopPilot } from './roads.js';
import { NEAR, unseen } from './fleet.js';
import { busBoard, fitDoors } from './view.js';

const caps = { taxi: 2, minibus: 2 };
const travel = { taxi: 11.5, minibus: 10, citybus: 10.8 };
const covered = (v) => v.pos && v.health > 0 && !v.gone;

function clear(p, reach, parked = true) {
  if (G.vehicles.nearest?.(p.x, p.z, reach)) return false;
  let ok = true;
  if (parked) G.vehicles.around?.(p.x, p.z, reach, (o) => { if (dist(p, o) < reach) ok = false; });
  return ok;
}

/** Taxi ranks: the place each one belongs to and its name on the map. */
const RANKS = [
  ['station_ata', 'Ataevler Taxi Rank'], ['taxi_nilufer', 'Cumhuriyet Square Taxi Rank'], ['taxi_stadyum', 'Stadyum Taxi Rank'],
  ['station_kuc', 'Küçük Sanayi Taxi Rank'], ['cali_square', 'Çalı Taxi Rank'], ['yaylacik_square', 'Yaylacık Taxi Rank'],
];

export class RoadFleet {
  constructor(world, places) {
    this.world = world;
    this.lines = busLines(world, places);
    this.live = [];
    this.scan = 0;
    this.serial = 0;
    this.plates = 0;
    this.ranks = RANKS.flatMap(([id, label]) => {
      const at = places[id];
      if (!at) return [];
      const stops = world.stops.filter((s) => s.road.cls !== 'trunk' && dist(s, at) < 330).sort((a, b) => dist(a, at) - dist(b, at));
      const stop = stops.find((s) => !this.lines.some((l) => l.stops.includes(s))) ?? stops[0];
      return stop ? [{ ...stop, x: stop.x + stop.tx * 5, z: stop.z + stop.tz * 5, id, label, stop }] : [];
    });
    this.rank = this.ranks[0] ?? null;
  }

  clear() {
    for (const rec of this.live) this.drop(rec);
    this.live = [];
    this.scan = 0;
  }

  drop(r) {
    r.ped?.remove?.();
    const signs = G.signs, cell = r.car.plateCell;
    if (signs?.users.get(cell) === r.car) {
      signs.users.delete(cell);
      signs.text[cell] = null;
      signs.free.push(cell);
    }
    r.car.remove();
  }

  /** Somebody else has the wheel now: an ordinary car from here on. */
  release(r) {
    if (r.ped && r.ped.vehicle === r.car) r.ped.remove();
    r.ped = null;
    r.phase = 'roam';
    r.car.keep = false;
    r.car.pilot = null;
    this.changeDoors(r, false);
    r.doors?.set(0);
  }

  newCar(kind, p, opts) {
    if (!clear(p, kind === 'citybus' ? 10 : 5, kind !== 'citybus')) return null;
    // Lines share stops: a second bus does not start where another one stands or is heading.
    if (kind === 'citybus' && this.live.some((r) => r.kind === kind && (dist(r.car.pos, p) < 60 || r.goal && dist(r.goal, p) < 30))) return null;
    // Nobody parks in a bus bay for good.
    if (kind === 'citybus') G.vehicles.clear?.(p.x, p.z, 10);
    const plate = kind === 'taxi' ? G.signs?.text[G.signs.taxi()] : kind === 'minibus' ? `16 M ${3200 + this.plates++ % 900}` : `16 BUR ${120 + (this.plates++ * 37) % 860}`;
    const car = G.vehicles.spawn(kind, { ...p, plate, ...opts, locked: true });
    car.keep = true;
    car.engine.on = true;
    // A driver flag keeps the engine and lights alive during a kerbside dwell.
    const proxy = car.driver = { name: kind === 'taxi' ? 'Taxi driver' : kind === 'minibus' ? 'Minibus driver' : 'Bus driver' };
    const rec = { kind, car, proxy, phase: 'roam', age: 0, wait: 0, open: 0, opening: false, doors: fitDoors(car.look, kind) };
    this.live.push(rec);
    return rec;
  }

  drive(rec, order, phase = 'drive') {
    const { car } = rec;
    rec.phase = phase;
    rec.age = 0;
    rec.goal = order.stop;
    this.changeDoors(rec, false);
    const next = { lane: 0, style: 'calm', speed: travel[rec.kind], ...order };
    car.arrived = false;
    car.engine.on = true;
    car.asleep = false;
    car.pilot = new StopPilot(car, next);
  }

  changeDoors(rec, open) {
    if (rec.opening === open) return;
    rec.opening = open;
    if (rec.kind === 'taxi') rec.car.door?.('fr', open);
    G.audio?.play?.(rec.kind === 'taxi' ? open ? 'door_open' : 'door_close' : 'bus_doors', { at: rec.car.pos, volume: 0.58 });
  }

  waitAt(rec, seconds, opens = true) {
    rec.car.stop();
    rec.phase = 'wait';
    rec.wait = seconds;
    rec.age = 0;
    this.changeDoors(rec, opens);
  }

  nextBus(rec) {
    rec.i = (rec.i + 1) % rec.line.stops.length;
    const stop = rec.line.stops[rec.i];
    this.drive(rec, { stop, to: stopCentre(stop) });
  }

  spawnBus(line, index, focus) {
    if (line.stops.length < 2) return;
    const picks = line.stops.map((stop, i) => ({ stop, i, d: dist(stop, focus) })).sort((a, b) => a.d - b.d);
    for (const { stop, i, d } of picks) {
      if (d > NEAR - 12) return;
      const rec = this.newCar('citybus', laneAt(stop), { color: line.color, board: 14 });
      if (!rec) continue;
      busBoard(rec.car.look, index ? 'B9  ÖZLÜCE' : 'B8  BEŞEVLER');
      Object.assign(rec, { line, i });
      this.waitAt(rec, 7 + index * 2);
      return;
    }
  }

  spawnRoam(kind, focus) {
    const n = this.world.nearestRoad(focus.x, focus.z, mainRoad);
    if (!n || n.d > 40) return null;
    const a = this.serial++;
    const side = n.road.oneway ? 1 : a % 2 ? -1 : 1;
    for (const offset of [-95, -65, 90, 65, -35, 35, -140, 140, -190]) {
      const s = clamp(n.s + offset * (a % 2 ? -1 : 1), 9, n.road.length - 9);
      const p = laneAt({ road: n.road, s, side });
      const d = dist(p, focus);
      if (d < 19 || d > NEAR || !inCity(p.x, p.z, 8)) continue;
      // Not out of thin air before the player's eyes: it comes round the corner, or a little later.
      if (G.traffic?.origin && d < 210 && G.traffic.seen(G.camera.position, { x: p.x, y: this.world.height(p.x, p.z), z: p.z })) continue;
      const rec = this.newCar(kind, p, kind === 'minibus' ? { color: '#f1f0e7', livery: LIVERY.minibus, board: a % 2 ? 2 : 9 } : { board: 12 });
      if (!rec) continue;
      this.drive(rec, { roam: true }, 'roam');
      return rec;
    }
    return null;
  }

  call(pos, kind, atRank = false) {
    const n = atRank ? this.ranks.reduce((a, b) => (dist(b, pos) < dist(a, pos) ? b : a), this.rank)?.stop : this.world.nearestRoad(pos.x, pos.z, mainRoad);
    if (!n) return null;
    const side = n.side ?? (n.road.oneway || (pos.x - n.x) * -n.tz + (pos.z - n.z) * n.tx > 0 ? 1 : -1);
    const stop = { road: n.road, s: clamp(n.s - (kind === 'minibus' ? 1.2 : 0) * side, 7, n.road.length - 7), side };
    const goal = laneAt(stop);
    let rec = this.live.filter((r) => r.kind === kind && r.phase === 'roam' && covered(r.car) && dist(r.car.pos, goal) < 240)
      .sort((a, b) => dist(a.car.pos, goal) - dist(b.car.pos, goal)).find((r) => {
        const dx = goal.x - r.car.pos.x, dz = goal.z - r.car.pos.z;
        return dx * goal.tx + dz * goal.tz > 15 && Math.abs(dx * goal.tz - dz * goal.tx) < 7 && Math.cos(goal.heading - r.car.heading) > 0.7;
      });
    if (!rec && this.live.filter((r) => r.kind === kind).length < caps[kind] + 1) {
      for (const d of [52, 34, 19, 78]) {
        const s = stop.s - side * d;
        if (s < 3 || s > n.road.length - 3) continue;
        const p = laneAt({ ...stop, s });
        if (dist(p, pos) > NEAR || dist(p, pos) < 14) continue;
        rec = this.newCar(kind, p, kind === 'minibus' ? { color: '#f1f0e7', livery: LIVERY.minibus, board: 2 } : { board: 12 });
        if (rec) break;
      }
    }
    if (!rec) rec = this.live.filter((r) => r.kind === kind && r.phase === 'roam' && covered(r.car) && dist(r.car.pos, goal) < 200)
      .sort((a, b) => dist(a.car.pos, goal) - dist(b.car.pos, goal))[0];
    if (!rec) return null;
    rec.pickup = stop;
    this.drive(rec, { stop, to: stopCentre(stop) }, 'pickup');
    return rec;
  }

  roadDoor(rec) {
    const { car, kind } = rec;
    const z = kind === 'citybus' ? 3.8 : kind === 'minibus' ? 0.28 : -0.69;
    return car.point(-car.width / 2 - 0.25, 0, z);
  }

  roadExit(rec) {
    if (rec.kind === 'citybus' && rec.phase === 'wait') {
      const stop = rec.line.stops[rec.i];
      if (dist(stop, rec.car.pos) < 15) return stop;
    }
    return curb(this.world, rec.car, rec.kind === 'minibus' ? 0.9 : -0.69);
  }

  seatDriver(r) {
    if (!G.peds?.spawn || r.driverTried || Math.abs(r.car.speed) > 0.4) return;
    const { car } = r;
    r.driverTried = true;
    const p = car.point(car.width / 2 + 0.48, 0, car.length * 0.29);
    const ped = G.peds.spawn(r.kind === 'taxi' ? 'm_adult2' : 'm_adult', { x: p.x, z: p.z, heading: car.heading, name: r.proxy.name });
    if (!ped?.enter) { ped?.remove?.(); return; }
    r.ped = ped;
    r.seatUntil = G.time + 3;
    car.driver = null;
    const finish = (seated) => {
      if (r.ped !== ped || car.gone || car.driver === G.player) return;
      if (!seated) { r.ped = null; ped.remove?.(); }
      car.driver = seated ? ped : r.proxy;
      r.seatUntil = 0;
    };
    Promise.resolve().then(() => ped.enter(car, 0)).then((value) => finish(value !== false), () => finish(false));
  }

  placeStop(to, car) {
    const n = this.world.nearestRoad(to.x, to.z, (r) => !r.link && !r.tunnel && !r.bridge && !r.round && r.cls !== 'trunk' && r.length > 13);
    if (!n) return null;
    const side = n.road.oneway || (to.x - n.x) * -n.tz + (to.z - n.z) * n.tx > 0 ? 1 : -1;
    const s = clamp(n.s, 6, n.road.length - 6);
    const stop = { road: n.road, s, side };
    const p = stopCentre(stop);
    return this.world.route(car.pos.x, car.pos.z, p.x, p.z, { heading: car.heading }) ? stop : null;
  }

  update(dt, focus, ride) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const r = this.live[i], { car, kind } = r;
      const mine = ride?.rec === r;
      if (car.driver && car.driver === G.player) {
        this.release(r);
        this.live.splice(i, 1);
        continue;
      }
      const d = dist(car.pos, focus);
      if (!mine && (!covered(car) || d > 320 && (car.look?.group.visible === false || unseen(car.pos, car.length)))) {
        this.drop(r);
        this.live.splice(i, 1);
        continue;
      }
      if (!covered(car)) continue;
      r.age += dt;
      r.open = damp(r.open, r.opening ? 1 : 0, 7, dt);
      r.doors?.set(r.open);
      if (r.phase === 'wait') {
        if (d < 52 && r.wait > 3.5) this.seatDriver(r);
        if (r.seatUntil > G.time) continue;
        if (r.seatUntil) {
          r.ped?.remove?.();
          r.ped = null;
          r.car.driver = r.proxy;
          r.seatUntil = 0;
        }
        if ((r.wait -= dt) > 0 || mine && kind === 'taxi') continue;
        if (kind === 'citybus') this.nextBus(r);
        else this.drive(r, { roam: true }, 'roam');
        continue;
      }
      if (r.phase === 'pull-over') {
        if (Math.abs(car.speed) < 0.35) this.waitAt(r, 8);
        continue;
      }
      if (r.phase === 'roam') {
        if (car.arrived) this.drive(r, { roam: true }, 'roam');
        continue;
      }
      if (car.arrived && Math.abs(car.speed) < 0.55) {
        const stop = r.goal;
        if (stop && dist(car.pos, laneAt(stop)) > 6) {
          if (!r.retry || r.retry < G.time) {
            r.retry = G.time + 12;
            this.drive(r, { stop, to: stopCentre(stop) }, r.phase);
          }
        } else this.waitAt(r, kind === 'citybus' ? 9 : 15);
      } else if (r.phase === 'pickup' && r.age > 38) {
        this.drive(r, { roam: true }, 'roam');
      }
    }
    if ((this.scan -= dt) > 0 || !G.vehicles?.spawn) return;
    this.scan = 4;
    const h = G.sky?.hour ?? 12;
    if (h >= 6.5) this.lines.forEach((line, i) => {
      if (!this.live.some((r) => r.line === line)) this.spawnBus(line, i, focus);
    });
    for (const kind of ['minibus', 'taxi']) {
      if (kind === 'minibus' && h < 6) continue;
      if (this.live.filter((r) => r.kind === kind && dist(r.car.pos, focus) < 190).length < caps[kind] && this.live.filter((r) => r.kind === kind).length < caps[kind] + 1) this.spawnRoam(kind, focus);
    }
  }
}

export function taxiRoute(car, stop) {
  const from = G.world.nearestRoad(car.pos.x, car.pos.z);
  if (from?.road === stop.road && Math.abs(from.s - stop.s) < 9) return { to: stopCentre(stop), metres: Math.abs(from.s - stop.s) };
  const tile = stopCentre(stop);
  const pilot = new StopPilot(car, { to: tile, stop, lane: 0, speed: travel.taxi });
  return pilot.free || !pilot.len ? null : { to: tile, stop, metres: pilot.len };
}
