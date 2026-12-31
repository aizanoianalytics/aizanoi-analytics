import { G, clamp } from '../../core/g.js';
import { SURF, along } from '../../world/data.js';
import { lanePoint, lanes } from '../../veh/lanes.js';
import { Pilot } from '../../veh/pilot.js';
import { inCity } from '../../world/bounds.js';

export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const mainRoad = (r) => ['primary', 'secondary', 'tertiary'].includes(r.cls) && !r.link && !r.bridge && !r.tunnel && !r.round;
const walk = new Set([SURF.walk, SURF.paved, SURF.lawn, SURF.apron, SURF.concrete, SURF.yard]);
export const stopCentre = ({ road, s }) => { const [x, z] = along(road, s); return { x, z }; };

export function laneAt({ road, s, side }) {
  const [x, z, tx, tz] = lanePoint(road, side, side > 0 ? s : road.length - s, lanes(road, side)[0]);
  return { x, z, heading: Math.atan2(tx, tz), tx, tz };
}

export function curb(world, car, front = 0) {
  const n = world.nearestRoad(car.pos.x, car.pos.z);
  if (!n) return null;
  const side = Math.sin(car.heading) * n.tx + Math.cos(car.heading) * n.tz >= 0 ? 1 : -1;
  for (const dir of [side, -side]) for (const dt of [0, -2, 2, -5, 5, -9, 9]) {
    const s = clamp(n.s + (front + dt) * side, 0, n.road.length);
    const [x, z, tx, tz] = along(n.road, s);
    for (const off of [0.8, 1.6, 2.4, 3.4]) {
      const width = (n.road.width / 2 + off) * dir;
      const p = { x: x - tz * width, z: z + tx * width, heading: car.heading };
      const y = world.height(p.x, p.z, car.pos.y + 1.2);
      if (!walk.has(world.surface(p.x, p.z)) || Math.abs(y - car.pos.y) > 1.4) continue;
      const q = { ...p };
      if (world.solid.push(q, 0.5, y) || world.buildings.some((b) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1)) continue;
      return p;
    }
  }
  return null;
}

// Force the final curb direction by routing to the upstream endpoint of the stop's lane.
export function stopLegs(world, from, stop, heading, large = false) {
  const n = world.nearestRoad(from.x, from.z);
  if (!n) return null;
  const { road, side: dir, s: end } = stop;
  const face = Math.sin(heading) * n.tx + Math.cos(heading) * n.tz;
  // On a one-way road there is no other way on, even for a bus still askew after a sharp bend.
  if (n.road === road && dir * (end - n.s) > 3 && (dir * face > 0.4 || road.oneway)) return [{ road, dir, start: n.s, end }];
  // On a divided road the closest centre line can belong to a slip lane, not the occupied lane.
  let local = null, bd = 2.2;
  for (let i = 1; i < road.pts.length; i++) {
    const a = road.pts[i - 1], b = road.pts[i], length = b.s - a.s;
    if (length < 0.01) continue;
    const tx = (b.x - a.x) / length, tz = (b.z - a.z) / length;
    const s = a.s + clamp((from.x - a.x) * tx + (from.z - a.z) * tz, 0, length);
    if (dir * (end - s) <= 3 || dir * (Math.sin(heading) * tx + Math.cos(heading) * tz) < 0.76) continue;
    const p = laneAt({ road, s, side: dir });
    const d = dist(p, from);
    if (d < bd) [local, bd] = [s, d];
  }
  if (local !== null) return [{ road, dir, start: local, end }];
  const next = dir > 0 ? road.a : road.b;
  const facing = n.road.oneway || face >= 0 ? 1 : -1;
  const node = facing > 0 ? n.road.b : n.road.a;
  const minWidth = large ? 5.4 : 3.2;
  const c = stopCentre(stop);
  const queue = [], costs = new Map();
  const push = (node, leg, prev, cost) => {
    const key = `${node}:${leg.road.id}`;
    if (cost >= (costs.get(key) ?? Infinity)) return;
    costs.set(key, cost);
    const rank = cost + 0.74 * Math.hypot(world.nodes[node * 2] - c.x, world.nodes[node * 2 + 1] - c.z);
    const item = { node, leg, prev, cost, key, rank };
    let lo = 0, hi = queue.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (queue[mid].rank > rank) lo = mid + 1; else hi = mid; }
    queue.splice(lo, 0, item);
  };
  push(node, { road: n.road, dir: facing, start: n.s }, null, 0);
  while (queue.length) {
    const item = queue.pop();
    if (costs.get(item.key) !== item.cost) continue;
    const [, , tx, tz] = lanePoint(item.leg.road, item.leg.dir, item.leg.road.length - 1, 0);
    const [, , ex, ez] = lanePoint(road, dir, 1, 0);
    if (item.node === next && item.leg.road !== road && !(large && tx * ex + tz * ez < -0.88)) {
      const legs = [{ road, dir, end }];
      for (let p = item; p; p = p.prev) legs.push(p.leg);
      return legs.reverse();
    }
    const r = item.leg.road;
    for (const e of world.out[item.node]) {
      if (e.road === r || e.road.width < minWidth || large && e.road.cls === 'service') continue;
      const x = world.nodes[e.to * 2], z = world.nodes[e.to * 2 + 1];
      if (!inCity(x, z, -12)) continue;
      const [, , dx, dz] = lanePoint(e.road, e.dir, 1, 0);
      const dot = tx * dx + tz * dz;
      if (dot < -0.88) continue;
      const slow = e.road.cls === 'service' ? 1.8 : large && e.road.width < 7 ? 2 : mainRoad(e.road) || e.road.cls === 'trunk' ? 1 : 1.22;
      const turn = (1 - dot) ** 2 * (large ? 26 : 16);
      push(e.to, { road: e.road, dir: e.dir }, item, item.cost + e.road.length * slow + turn);
    }
  }
  const goal = stopCentre(stop);
  const legs = world.route(from.x, from.z, goal.x, goal.z, { heading });
  // A bus cannot double back on itself at the end of a street: such a stop is out of its reach.
  const hairpin = (leg, i) => {
    if (!i) return false;
    const [, , tx, tz] = lanePoint(legs[i - 1].road, legs[i - 1].dir, legs[i - 1].road.length - 1, 0);
    const [, , dx, dz] = lanePoint(leg.road, leg.dir, 1, 0);
    return tx * dx + tz * dz < -0.88;
  };
  if (legs?.at(-1)?.road === road && legs.at(-1).dir === dir && !(large && legs.some(hairpin))) return legs;
  return null;
}

export class StopPilot extends Pilot {
  order(order = {}) {
    this.stop = order.stop ?? null;
    super.order(order);
  }

  plan() {
    if (!this.stop) return super.plan();
    const legs = stopLegs(G.world, this.car.pos, this.stop, this.car.heading, this.car.spec?.class === 'bus');
    if (!legs) return super.plan();
    this.pts = [];
    this.stops = [];
    this.zebras = [];
    this.legs = [];
    this.at = this.len = this.s = 0;
    this.end = null;
    this.free = false;
    this.planned = G.time;
    legs.forEach((leg, i) => this.addLeg(leg, i === legs.length - 1, legs[i + 1]));
  }
}

const targets = [
  ['station_bes', 'market', 'station_ata', 'park', 'school', 'nilüfer'],
  ['fsm', 'mall', 'hill', 'defne_office'],
];

export function busLines(world, places) {
  const used = new Set();
  return targets.map((ids, index) => {
    const stops = [];
    const available = world.stops.filter((s) => !used.has(s.id) && (!index || s.x > 160));
    for (const id of ids) {
      const east = world.stations.find((st) => st.id === 'station_bes');
      const p = id === 'nilüfer' && east ? { x: east.x + 460, z: east.z - 66 } : places[id];
      if (!p) continue;
      const pool = available.filter((s) => !stops.includes(s) && stops.every((q) => q.road !== s.road && dist(q, s) > 110));
      pool.sort((a, b) => dist(a, p) - dist(b, p));
      const prev = stops.at(-1);
      const can = (a, b) => stopLegs(world, laneAt(a), b, laneAt(a).heading, true);
      const stop = pool.find((s) => !prev || can(prev, s) && can(s, stops[0]));
      if (stop) stops.push(stop);
    }
    for (const stop of stops) used.add(stop.id);
    return { name: index ? 'B9' : 'B8', destination: index ? 'Kültür Mahallesi – FSM' : 'Nilüfer İstasyonu – Beşevler İstasyonu', color: index ? '#f1eee1' : '#e4ebdf', stops };
  });
}
