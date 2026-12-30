/** Where on a road one drives and where cars stand: lanes, kerbside parking, speed limits. */
import { clamp, hash } from '../core/g.js';
import { along } from '../world/data.js';
import { inCity } from '../world/bounds.js';

/** m/s; Turkish town traffic of the time took the 50 sign as a suggestion */
export const LIMIT = { trunk: 22, primary: 16, secondary: 13.5, tertiary: 11.5, residential: 8.5, unclassified: 8.5, living_street: 5, service: 5 };
export const RANK = { trunk: 6, primary: 5, secondary: 4, tertiary: 3, residential: 2, unclassified: 2, living_street: 1, service: 0 };

/** Which kerbs are parked up: right (1), left (−1), both (2) or none (0), seen along the road's own direction. */
export function parking(road) {
  if (road.parking !== undefined) return road.parking;
  let p = 0;
  if (road.round || road.link || road.bridge || road.tunnel || road.cls === 'trunk') p = 0;
  else if (road.cls === 'primary') p = 0;
  else if (road.width >= 9) p = 2;
  else if (/residential|unclassified|living_street|tertiary|secondary/.test(road.cls)) p = hash(road.name ? road.name.length * 31 + Math.round(road.width * 7) + road.name.charCodeAt(0) * 7 + road.name.charCodeAt(1) : road.id) < 0.5 ? 1 : -1;
  return (road.parking = p);
}

/** Free strip of the road as distances to the right of the centre line, along the road's own direction. */
export function band(road) {
  if (road.band) return road.band;
  const h = road.width / 2;
  const p = parking(road);
  const inner = h - 1.95;
  // The highway's lanes keep off the edge, where the railway's wall stands in places.
  const edge = road.cls === 'trunk' && road.width >= 11 ? 0.7 : 0.25;
  return (road.band = { lo: p === 2 || p === -1 ? -inner : -h + edge, hi: p === 2 || p === 1 ? inner : h - edge });
}

/** Lane centres for a travel direction, measured to the right of the centre line as the driver sees it; kerb lane first. */
export function lanes(road, dir) {
  const key = dir > 0 ? 'lanesF' : 'lanesB';
  if (road[key]) return road[key];
  const b = band(road);
  let [lo, hi] = dir > 0 ? [b.lo, b.hi] : [-b.hi, -b.lo];
  if (!road.oneway) lo = (lo + hi) / 2;
  const n = Math.max(1, Math.floor((hi - lo) / 3.2));
  const w = (hi - lo) / n;
  return (road[key] = Array.from({ length: n }, (_, i) => hi - w * (i + 0.5)));
}

/** Point `d` metres into a leg, `off` to the right: [x, z, tx, tz] with t the way of travel. */
export function lanePoint(road, dir, d, off) {
  const s = dir > 0 ? d : road.length - d;
  const a = along(road, clamp(s - 1.5, 0, road.length));
  const b = along(road, clamp(s + 1.5, 0, road.length));
  const [x, z] = along(road, s);
  let tx = (a[2] + b[2]) * dir;
  let tz = (a[3] + b[3]) * dir;
  const l = Math.hypot(tx, tz) || 1;
  tx /= l;
  tz /= l;
  return [x - tz * off, z + tx * off, tx, tz];
}

/** How far before a junction the straight part ends. */
export function setback(world, road, node) {
  const at = world.around ?? (world.around = arounds(world));
  let w = 0;
  let n = 0;
  for (const r of at[node]) {
    n++;
    if (r !== road) w = Math.max(w, r.width);
  }
  const want = n < 3 ? 1.2 : w / 2 + 2.6;
  return Math.min(want, road.length * 0.36);
}
/** All roads touching each node. */
function arounds(world) {
  const at = world.out.map(() => []);
  for (const r of world.roads) {
    at[r.a].push(r);
    if (r.b !== r.a) at[r.b].push(r);
  }
  return at;
}
export const roadsAt = (world, node) => (world.around ?? (world.around = arounds(world)))[node];

export function curbOffset(road, dir) {
  const p = parking(road);
  return p === 2 || p === dir ? road.width / 2 - 0.98 : null;
}

/** One-way roads that lead nowhere but out of the city, seen from every junction before them. */
function outbound(world) {
  const lost = new Set();
  let n;
  do {
    n = lost.size;
    for (const r of world.roads) if (r.oneway && !lost.has(r) && !onward(world, r, r.b, lost).length) lost.add(r);
  } while (lost.size > n);
  return lost;
}
export const outwards = (world) => world.outwards ?? (world.outwards = outbound(world));

/** The ways on from a node for someone who comes along `road` and stays in the city. */
export function onward(world, road, node, lost = outwards(world)) {
  const all = world.out[node];
  return all.filter((o) => {
    const next = world.out[o.to];
    if (o.road === road || !next.length || lost.has(o.road) || o.road.shut) return false;
    if (!o.road.oneway && next.length === 1 && all.length > 1) return false;
    return inCity(world.nodes[o.to * 2], world.nodes[o.to * 2 + 1], -5);
  });
}

/** Sample spawn sites by road length, not by the number of graph edges. */
export function trafficSites(world) {
  const sites = [];
  for (const road of world.roads) {
    if (road.shut || road.round || road.link || road.bridge || road.tunnel || road.length < 30 || outwards(world).has(road)) continue;
    const lo = setback(world, road, road.a) + 10;
    const hi = road.length - setback(world, road, road.b) - 10;
    const n = Math.ceil((hi - lo) / 17);
    for (let i = 0; i < n; i++) {
      const s = lo + (hi - lo) * (i + 0.5) / n;
      for (const dir of road.oneway ? [1] : [1, -1]) {
        const d = dir > 0 ? s : road.length - s;
        const list = lanes(road, dir);
        for (let k = 0; k < list.length; k++) {
          const [x, z, tx, tz] = lanePoint(road, dir, d, list[k]);
          if (!inCity(x, z, 25)) continue;
          sites.push({ x, z, tx, tz, road, dir, s, d, lane: (k + 0.5) / list.length });
        }
      }
    }
  }
  return sites;
}
