/** Who is on a zebra, who waits for it, and which cars come towards it: asked by drivers and by those on foot alike. */
import { G, hash } from '../core/g.js';
import { canStop, mayCross } from './flow.js';

const WALK = 1.45;
let of = null;
/** The marked crossings of a road, where they lie along it. */
export function zebrasOf(road) {
  const list = G.nav?.cross;
  if (!list) return [];
  if (of?.from !== list) {
    of = { from: list, map: new Map() };
    for (const c of list) (of.map.get(c.road) ?? of.map.set(c.road, []).get(c.road)).push(c);
  }
  return of.map.get(road) ?? [];
}

/** People on and at the crossing `c`, looked up at most eight times a second. b: metres right of the middle of the road. */
export function peopleAt(c) {
  if (G.time - (c.looked ?? -9) < 0.12) return c.people;
  c.looked = G.time;
  const out = (c.people ??= []);
  out.length = 0;
  const wide = c.road.width / 2;
  const one = (p) => {
    if (p.vehicle || p.gone || p.health <= 0) return;
    const dx = p.pos.x - c.x;
    const dz = p.pos.z - c.z;
    if (dx * dx + dz * dz > (wide + 3.5) ** 2 || Math.abs(dx * c.tx + dz * c.tz) > 2.9) return;
    const b = dz * c.tx - dx * c.tz;
    const over = Math.cos(p.heading) * c.tx - Math.sin(p.heading) * c.tz;
    const vb = over * (p.speed ?? 0);
    if (Math.abs(b) < wide + 0.15) out.push({ b, vb, waits: false, p });
    else if (Math.abs(b) < wide + 2.3 && (p.crosses === c || (p === G.player && over * b < 0 && Math.abs(over) > 0.6))) out.push({ b, vb, waits: true, p });
  };
  if (G.player && !G.transit?.ride) one(G.player);
  const all = G.peds?.everybody?.();
  if (all) for (let i = all.from(c.x - wide - 4); i < all.on.length && all.x[i] < c.x + wide + 4; i++) one(all.on[i]);
  return out;
}

const cars = [];
/** May `ped`, at the kerb since `waited` seconds, set out over `c`? `c`: { x, z, tx, tz, road }, a zebra or any bit of road. */
export function dare(c, waited = 0, speed = WALK) {
  const wide = c.road.width / 2;
  cars.length = 0;
  for (const v of G.vehicles.list) {
    if (Math.abs(v.speed) < 1 || v.gone) continue;
    const dx = v.pos.x - c.x;
    const dz = v.pos.z - c.z;
    if (dx * dx + dz * dz > 60 * 60 || Math.abs(dz * c.tx - dx * c.tz) > wide + 1.5) continue;
    const a = dx * c.tx + dz * c.tz;
    const va = v.vx * c.tx + v.vz * c.tz;
    const gap = Math.abs(a) - v.length / 2 - 1.6;
    if (a * va > 0 && gap > -1) continue;
    cars.push({ time: gap <= 0 ? 0 : gap / Math.max(0.5, Math.abs(va)), stops: v.pilot?.gives === c && canStop(Math.abs(v.speed), gap, 4) });
  }
  return mayCross(cars, (wide * 2 + 0.8) / speed, waited);
}

/** The first bit of carriageway between two points of somebody's way, off the zebras; null if there is none. */
export function kerbOn(p, q) {
  const w = G.world;
  const d = Math.hypot(q.x - p.x, q.z - p.z);
  for (let s = 0.4; s < Math.min(d, 26); s += 0.8) {
    const x = p.x + ((q.x - p.x) * s) / d;
    const z = p.z + ((q.z - p.z) * s) / d;
    if (w.surface(x, z) !== 0) continue;
    const n = w.nearestRoad(x, z);
    if (!n || n.d > n.road.width / 2 + 0.5 || n.road.cls === 'service') return null;
    return { x: n.x, z: n.z, tx: n.tx, tz: n.tz, road: n.road, off: s };
  }
  return null;
}
/** Some thank the driver who stopped with a raised hand. */
export const thanks = (ped) => hash(ped.uid * 91 + 5) < 0.55;
