/** BursaRay and what crosses it: tracks, trenches, stations, the underpass cutting and the footbridges. */
import { Kit, use, rod, bar, quadOut, stripFloor, insideBuilding, solidBlocked } from './kit.js';
import { inCity } from '../bounds.js';
import { at, buildTracks, nearest, routeOf } from './tracks.js';
import { buildTrenches } from './trench.js';
import { buildStations } from './stations.js';

const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);

function dedupe(pts) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) out.push(p);
  }
  return out;
}

export function buildRail(world, mats, parent, rng) {
  buildTracks(world, mats, parent);
  buildTrenches(world, mats, parent);
  buildCutting(world, mats, parent);
  buildStations(world, mats, parent);
  buildFootbridges(world, mats, parent, rng);
}

function buildCutting(world, mats, parent) {
  const u = world.meta?.under;
  if (!u) return;
  const k = new Kit('underpass_cutting');
  const m = k.plain();
  const ax = u.axis[0], az = u.axis[1];
  const al = Math.hypot(ax, az) || 1;
  const ux = ax / al, uz = az / al;
  const px = -uz, pz = ux;
  const cx = u.at[0], cz = u.at[1];
  const low = world.terrain(cx, cz);
  let tMin = 0, tMax = 0;
  for (const dir of [-1, 1]) {
    let tEdge = 4;
    for (let t = 2; t < 55; t++) {
      if (world.terrain(cx + px * t * dir, cz + pz * t * dir) > low + 1.4) { tEdge = t; break; }
    }
    if (dir < 0) tMin = -tEdge; else tMax = tEdge;
  }
  const edges = [tMin - 0.3, tMax + 0.3];
  const tLo = u.depth ? -78 : -60;
  for (let i = 0; i < 2; i++) {
    const off = edges[i];
    const out = i === 0 ? -1 : 1;
    const ox = px * out, oz = pz * out;
    for (let s = -78; s < 78; s += 5) {
      const a0 = [cx + ux * s + px * off, cz + uz * s + pz * off];
      const a1 = [cx + ux * (s + 5) + px * off, cz + uz * (s + 5) + pz * off];
      const lowA = world.terrain(a0[0] - ox * 1.4, a0[1] - oz * 1.4);
      const lowB = world.terrain(a1[0] - ox * 1.4, a1[1] - oz * 1.4);
      const topA = Math.max(world.terrain(a0[0] + ox * 3.5, a0[1] + oz * 3.5), world.terrain(a0[0], a0[1]));
      const topB = Math.max(world.terrain(a1[0] + ox * 3.5, a1[1] + oz * 3.5), world.terrain(a1[0], a1[1]));
      if (topA - lowA < 0.8 || topB - lowB < 0.8) continue;
      let skip = false;
      for (const t of [0, 0.5, 1]) {
        const sx = a0[0] + (a1[0] - a0[0]) * t, sz = a0[1] + (a1[1] - a0[1]) * t;
        if (world.surface(sx, sz) === 0 || world.surface(sx, sz) === 10) { skip = true; break; }
      }
      if (skip) continue;
      const th = 0.45;
      const p0 = [a0[0] - ox * th, 0, a0[1] - oz * th];
      const p1 = [a1[0] - ox * th, 0, a1[1] - oz * th];
      const b0 = lowA - 0.25, b1 = lowB - 0.25;
      use(m, 'plain', 0x928f87, 0.95);
      quadOut(m, [a0[0] + ox * th, b0, a0[1] + oz * th], [a1[0] + ox * th, b1, a1[1] + oz * th], [a1[0] + ox * th, topB + 0.12, a1[1] + oz * th], [a0[0] + ox * th, topA + 0.12, a0[1] + oz * th], ox, 0, oz);
      quadOut(m, [a1[0] - ox * th, b1, a1[1] - oz * th], [a0[0] - ox * th, b0, a0[1] - oz * th], [a0[0] - ox * th, topA + 0.12, a0[1] - oz * th], [a1[0] - ox * th, topB + 0.12, a1[1] - oz * th], -ox, 0, -oz);
      quadOut(m, [a0[0] - ox * th, topA + 0.12, a0[1] - oz * th], [a0[0] + ox * th, b0 + (topA - b0) + 0.37, a0[1] + oz * th], [a1[0] + ox * th, topB + 0.12, a1[1] + oz * th], [a1[0] - ox * th, topB + 0.12, a1[1] - oz * th], 0, 1, 0);
      world.solid.addSeg(a0[0], a0[1], a1[0], a1[1], Math.min(lowA, lowB) - 1, Math.max(topA, topB) + 0.1, 'retaining');
      // The face towards the road, for whoever paints it (sights.js): both ends as x, z, foot, top.
      (world.retaining ??= []).push({ a: [p0[0], p0[2], lowA, topA], b: [p1[0], p1[2], lowB, topB], nx: -ox, nz: -oz, side: i, s });
    }
  }
  // Slab undersides, girders and parapet railings over the cutting.
  const extend = (a, b, by) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dx = ((b[0] - a[0]) / L) * by, dz = ((b[1] - a[1]) / L) * by;
    return [[a[0] - dx, a[1] - dz], [b[0] + dx, b[1] + dz]];
  };
  for (const [name, width, p] of world.decks ?? []) {
    const [a, b] = extend([p[0], p[1]], [p[2], p[3]], 26);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
    const nx = -tz, nz = tx;
    const ya = world.terrain(a[0], a[1]) + 0.02, yb = world.terrain(b[0], b[1]) + 0.02;
    const half = width / 2 + 1.1;
    const pt = (t, lat, y) => [a[0] + (b[0] - a[0]) * t + nx * lat, y, a[1] + (b[1] - a[1]) * t + nz * lat];
    const yAt = (t) => ya + (yb - ya) * t;
    let t0 = 1, t1 = 0;
    for (let q = 0; q <= 120; q++) {
      const t = q / 120;
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      if (world.terrain(x, z) < yAt(t) - 5.0) {
        t0 = Math.min(t0, t); t1 = Math.max(t1, t);
      }
    }
    if (t1 - t0 < 0.02) continue;
    const a0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
    const a1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
    const Lcut = (t1 - t0) * L;
    const pt2 = (f, lat, topY) => [a0[0] + (a1[0] - a0[0]) * f + nx * lat, topY, a0[1] + (a1[1] - a0[1]) * f + nz * lat];
    const y0 = yAt(t0), y1 = yAt(t1);
    use(m, 'plain', 0x8b8983, 0.95);
    quadOut(m, pt2(0, half, y0 - 0.12), pt2(1, half, y1 - 0.12), pt2(1, -half, y1 - 0.12), pt2(0, -half, y0 - 0.12), 0, -1, 0);
    for (const lat of [-width * 0.28, width * 0.28]) {
      bar(m, pt2(0, lat, y0 - 0.01), pt2(1, lat, y1 - 0.01), 0.5, 0.08);
    }
    for (const side of [-1, 1]) {
      const lat = side * (half - 0.12);
      use(m, 'iron', 0x2c4b3b, 0.9);
      const posts = Math.max(1, Math.floor(Lcut / 3));
      for (let q = 0; q <= posts; q++) {
        const f = q / posts;
        const x = a0[0] + (a1[0] - a0[0]) * f + nx * lat;
        const z = a0[1] + (a1[1] - a0[1]) * f + nz * lat;
        const y = y0 + (y1 - y0) * f + 0.9;
        if (q % 2 === 0) m.box(x, y + 0.55, z, 0.07, 1.1, 0.07, '-y');
      }
      for (const h of [0.45, 1.02]) {
        const q0 = pt2(0, lat, y0 + 0.9 + h), q1 = pt2(1, lat, y1 + 0.9 + h);
        bar(m, q0, q1, 0.06, 0.06);
      }
      world.solid.addSeg(a0[0] + nx * lat, a0[1] + nz * lat, a1[0] + nx * lat, a1[1] + nz * lat, Math.min(y0, y1) + 0.8, Math.max(y0, y1) + 2.0, 'parapet');
    }
  }
  k.flush(parent, mats, { range: 460 });
}

/** The part of a piece of bridge that lies outside the hall; nothing is left of one that is all within. */
function beyond(hall, a, b) {
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const [ia, ib] = [hall.inside(...a), hall.inside(...b)];
  if (ia === ib) return ia ? [a, a] : [a, b];
  let [out, inn] = ia ? [1, 0] : [0, 1];
  for (let i = 0; i < 12; i++) {
    const mid = (out + inn) / 2;
    if (hall.inside(...at(mid))) inn = mid;
    else out = mid;
  }
  return ia ? [at(out), b] : [a, at(out)];
}

/** The parts of a line across or along a deck that no flight of stairs opens onto, as pairs of shares of its length. */
function railed(a, b, mouths) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
  const open = (t) => mouths.some(({ x, z, dx, dz, reach, half }) => {
    const px = a[0] + (b[0] - a[0]) * t - x, pz = a[1] + (b[1] - a[1]) * t - z;
    const s = px * dx + pz * dz;
    return s > 0 && s < reach && Math.abs(px * dz - pz * dx) < half;
  });
  const out = [];
  let from = -1;
  for (let i = 0; i <= n; i++) {
    const shut = i < n && !open((i + 0.5) / n);
    if (shut && from < 0) from = i;
    if (!shut && from >= 0) {
      if (i - from > 1) out.push([from / n, i / n]);
      from = -1;
    }
  }
  return out;
}

/**
 * Makes the handrails of the stairs hold whoever leans on them. In steps, so that nobody is stopped by the height of the
 * upper end; after everything else has found its place, which must not change by it.
 */
export function holdStairs(world) {
  const PARTS = 8;
  for (const [a, b] of world.handrails ?? [])
    for (let i = 0; i < PARTS; i++) {
      const [p, q] = [i, i + 1].map((k) => a.map((v, n) => v + ((b[n] - v) * k) / PARTS));
      world.solid.addSeg(p[0], p[2], q[0], q[2], b[1] - 1.4, Math.max(p[1], q[1]), 'stair-rail');
    }
}

/** A length of green lattice railing from a to b, standing on a deck that is ya and yb high there. */
function railing(world, m, a, b, ya, yb) {
  use(m, 'iron', 0x2f7b4a, 0.85);
  bar(m, [a[0], ya + 1.12, a[1]], [b[0], yb + 1.12, b[1]], 0.06, 0.06);
  bar(m, [a[0], ya + 0.16, a[1]], [b[0], yb + 0.16, b[1]], 0.045, 0.045);
  rod(m, [a[0], ya, a[1]], [a[0], ya + 1.15, a[1]], 0.045, 0.04, 4);
  rod(m, [b[0], yb, b[1]], [b[0], yb + 1.15, b[1]], 0.045, 0.04, 4);
  bar(m, [a[0], ya + 0.2, a[1]], [b[0], yb + 1.1, b[1]], 0.035, 0.035);
  bar(m, [a[0], ya + 1.1, a[1]], [b[0], yb + 0.2, b[1]], 0.035, 0.035);
  world.solid.addSeg(a[0], a[1], b[0], b[1], Math.min(ya, yb) - 0.2, Math.max(ya, yb) + 1.15, 'bridge-rail');
}

/**
 * Room for a flight of stairs near an end of a deck: straight on if possible, else to a side. `loose` looks only at the
 * ground under the steps, not under the deck they start from.
 */
function flightAt(world, route, sEnd, off, w, deckY, closed, loose = false) {
  const ss = Math.max(0.6, Math.min(route.length - 0.6, sEnd + off));
  const p = at(route, ss);
  const yTop = deckY(p.x, p.z);
  const away = sEnd === 0 ? Math.atan2(p.tx, p.tz) + Math.PI : Math.atan2(p.tx, p.tz);
  for (let k = 0; k < 16; k++) {
    const angle = away + (k / 16) * Math.PI * 2;
    const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
    // The flight begins at the edge of the deck, wherever it leaves it.
    const along = Math.abs(dx * p.tx + dz * p.tz), across = Math.abs(dx * p.tz - dz * p.tx);
    const ahead = dx * p.tx + dz * p.tz > 0 ? route.length - ss : ss;
    const flat = Math.min(across > 0.05 ? w / 2 / across : 99, along > 0.05 ? (closed ? 99 : ahead) / along : 99);
    if (flat > 3) continue;
    for (const runFactor of [0.62, 0.52, 0.45]) {
      const run = Math.max(5.5, Math.max(0.2, yTop - GROUND(world, p.x + dx * 8, p.z + dz * 8)) / runFactor);
      const px = p.x + dx * (flat + run), pz = p.z + dz * (flat + run);
      if (!inCity(px, pz, 4) || solidBlocked(world, px, pz, GROUND(world, px, pz), 0.5)) continue;
      const from = loose ? flat : 0;
      let ok = true;
      for (let q = 0; ok && q <= 10; q++) {
        const d = from + ((flat + run - from) * q) / 10;
        for (let lat = -w / 2 - 0.4; ok && lat <= w / 2 + 0.4; lat += 0.3) {
          const sx = p.x + dx * d - dz * lat, sz = p.z + dz * d + dx * lat;
          ok = ![0, 2, 10].includes(world.surface(sx, sz)) && !insideBuilding(world, sx, sz);
        }
      }
      // Trees give way to stairs later on; a lamp or a sign stays where it is.
      for (let d = flat; ok && d <= flat + run + 1; d += w / 2)
        world.solid.near(p.x + dx * d, p.z + dz * d, w / 2, null, (o) => {
          if (o.ref !== 'tree' && Math.hypot(o.x - p.x - dx * d, o.z - p.z - dz * d) < w / 2 + 0.25) ok = false;
        });
      if (ok) return { p, dx, dz, flat, run, px, pz };
    }
  }
  return null;
}

/** Mapped decks may stop short of their stairs, above the road: such an end goes on until there is room for some. */
function reachOut(world, pts, w, deckY) {
  for (const end of [0, 1]) {
    const route = routeOf(pts);
    const sEnd = end ? route.length : 0;
    const inward = end ? [0, -3, -6, -10] : [0, 3, 6, 10];
    if (inward.some((off) => flightAt(world, route, sEnd, off, w, deckY, false))) continue;
    const [a, b] = end ? [pts[pts.length - 2], pts[pts.length - 1]] : [pts[1], pts[0]];
    const straight = Math.atan2(b[0] - a[0], b[1] - a[1]);
    // Straight on by choice, else with a bend.
    search: for (const bend of [0, 0.6, -0.6, 1.2, -1.2])
      for (let more = bend ? 3 : 0; more <= 24; more++) {
        const tip = [b[0] + Math.sin(straight + bend) * more, b[1] + Math.cos(straight + bend) * more];
        if (insideBuilding(world, ...tip)) break;
        const longer = more ? (end ? [...pts, tip] : [tip, ...pts]) : pts;
        const next = routeOf(longer);
        if (!flightAt(world, next, end ? next.length : 0, 0, w, deckY, false, true)) continue;
        pts = longer;
        break search;
      }
  }
  return pts;
}

/** The old stone bridge over the Nilüfer has a builder of its own. */
export const ABDAL = { x: 4566, z: 540 };

function buildFootbridges(world, mats, parent, rng) {
  world.footbridges = world.footbridges ?? [];
  (world.footbridgeInfo ??= []);
  world.flights = [];
  const { hall } = world;
  for (let fi = 0; fi < world.footbridges.length; fi++) {
    const [width, flat] = world.footbridges[fi];
    const raw = [];
    for (let i = 0; i < flat.length; i += 2) raw.push([flat[i], flat[i + 1]]);
    let pts = dedupe(raw);
    if (pts.length < 2) continue;
    if (Math.hypot(pts[0][0] - ABDAL.x, pts[0][1] - ABDAL.z) < 25) continue;
    let closed = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.6;
    let route = routeOf(pts);
    if (route.length < 4 || !pts.some(([x, z]) => inCity(x, z))) continue;
    // The walkways mapped within the hall over the tracks are part of the hall.
    if (hall && pts.every(([x, z]) => hall.inside(x, z, 6))) continue;
    const throughHall = hall && pts.some((p, i) => i && Array.from({ length: 12 }, (_, q) => q / 12)
      .some((t) => hall.inside(p[0] + (pts[i - 1][0] - p[0]) * t, p[1] + (pts[i - 1][1] - p[1]) * t)));
    // Bridges over a track at street level leave room for its overhead line.
    const rail = Array.from({ length: Math.ceil(route.length) }, (_, s) => at(route, s))
      .some((p) => world.tracks.some((t) => { const n = nearest(t, p.x, p.z); return n.d < 4 && at(t, n.s).d < 1; }));
    const k = new Kit(`footbridge_${fi}`);
    const m = k.plain();
    const w = width || 2.2;
    const deckY = throughHall ? () => hall.y : (x, z) => world.terrain(x, z) + (rail ? 7.4 : 5.6);
    if (!closed) {
      pts = reachOut(world, pts, w, deckY);
      route = routeOf(pts);
      world.footbridges[fi] = [width, pts.flat()];
    }
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const n = Math.max(1, Math.ceil(L / 3));
      for (let q = 0; q < n; q++) {
        const p0 = [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n];
        const p1 = [a[0] + ((b[0] - a[0]) * (q + 1)) / n, a[1] + ((b[1] - a[1]) * (q + 1)) / n];
        segs.push([p0, p1]);
      }
    }
    // Deck and box girders.
    const edges = [], mouths = [];
    for (const [from, to] of segs) {
      stripFloor(world, ...from, ...to, deckY(...from), deckY(...to), w - 0.08);
      // Within the station hall its own floor takes over, open to both sides.
      const [a, b] = throughHall ? beyond(hall, from, to) : [from, to];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
      const nx = -tz, nz = tx;
      const ya = deckY(a[0], a[1]), yb = deckY(b[0], b[1]);
      const h = w / 2;
      const pA = (t, lat, y) => [a[0] + (b[0] - a[0]) * t + nx * lat, y, a[1] + (b[1] - a[1]) * t + nz * lat];
      use(m, 'steel', 0x545a5d, 0.7);
      quadOut(m, pA(0, h, ya), pA(1, h, yb), pA(1, -h, yb), pA(0, -h, ya), 0, 1, 0);
      quadOut(m, pA(0, h, ya - 0.16), pA(1, h, yb - 0.16), pA(1, -h, yb - 0.16), pA(0, -h, ya - 0.16), 0, -1, 0);
      for (const s of [-1, 1]) {
        quadOut(m, pA(0, s * h, ya - 0.16), pA(1, s * h, yb - 0.16), pA(1, s * h, yb), pA(0, s * h, ya), 0, 0, s === 1 ? 1 : -1);
      }
      use(m, 'iron', 0x3b4346, 0.85);
      for (const s of [-1, 1]) {
        bar(m, pA(0, s * h * 0.55, ya - 0.48), pA(1, s * h * 0.55, yb - 0.48), 0.22, 0.32);
        const p = pA(0, s * (h - 0.08), 0), q = pA(1, s * (h - 0.08), 0);
        edges.push([[p[0], p[2]], [q[0], q[2]]]);
      }
    }
    // Stairs at ends (or at two points of a loop).
    const stairS = closed ? [0, route.length * 0.5] : [0, route.length];
    const built = [];
    for (const sEnd of stairS) {
      const basePoint = sEnd;
      const awayBase = (() => {
        const p0 = at(route, sEnd === 0 ? 0.5 : sEnd === route.length ? route.length - 0.5 : sEnd);
        const hd = Math.atan2(p0.tx, p0.tz);
        return sEnd === 0 ? hd + Math.PI : hd;
      })();
      const offsets = closed ? [0, -3, 3] : sEnd === 0 ? [0, 3, 6, 10] : [0, -3, -6, -10];
      let found = null;
      for (const off of offsets) if ((found = flightAt(world, route, sEnd, off, w, deckY, closed))) break;
      if (!found && !closed) found = flightAt(world, route, sEnd, 0, w, deckY, false, true);
      if (found) {
        const { p, dx, dz, flat, run, px, pz } = found;
        const yTop = deckY(p.x, p.z), perpS = [-dz, dx];
        const yBot = GROUND(world, px, pz);
        const steps = Math.max(8, Math.round((yTop - yBot) / 0.17));
        use(m, 'plain', 0xaaa69b, 0.95);
        const ex = p.x + dx * flat, ez = p.z + dz * flat;
        m.at(p.x + (dx * flat) / 2, yTop - 0.1, p.z + (dz * flat) / 2, Math.atan2(dx, dz), () => m.box(0, 0, 0, w, 0.18, flat + 0.05));
        for (let i = 0; i < steps; i++) {
          const t = (i + 0.5) / steps;
          const qx = ex + dx * (run * t), qz = ez + dz * (run * t);
          const top = yTop - (yTop - yBot) * ((i + 1) / steps);
          const base = Math.min(world.terrain(qx, qz) - 0.35, yBot - 0.3);
          m.at(qx, (top + base) / 2, qz, Math.atan2(dx, dz), () => m.box(0, 0, 0, w + 0.05, top - base, run / steps + 0.05));
        }
        stripFloor(world, p.x, p.z, ex, ez, yTop, yTop, w);
        stripFloor(world, ex, ez, px, pz, yTop - 0.01, yBot, w);
        mouths.push({ x: p.x, z: p.z, dx, dz, reach: flat + run, half: w / 2 - 0.02 });
        for (const side of [-1, 1]) {
          const ox = perpS[0] * side * (w / 2 + 0.02), oz = perpS[1] * side * (w / 2 + 0.02);
          use(m, 'iron', 0x2f7b4a, 0.85);
          const a0 = [ex + ox, yTop + 0.9, ez + oz], a1 = [px + ox, yBot + 0.9, pz + oz];
          bar(m, a0, a1, 0.05, 0.05);
          (world.handrails ??= []).push([a0, a1]);
          for (const t of [0, 0.5, 1]) {
            const qx = ex + (px - ex) * t + ox, qz = ez + (pz - ez) * t + oz;
            const yy = yTop + (yBot - yTop) * t;
            rod(m, [qx, yy, qz], [qx, yy + 0.92, qz], 0.035, 0.035, 4);
          }
        }
        built.push([[p.x, yTop, p.z], [ex, yTop, ez], [px, yBot, pz]]);
      }
      if (!found) {
        const p = at(route, basePoint === route.length ? route.length - 0.6 : 0.6);
        const yTop = deckY(p.x, p.z);
        const dx = Math.sin(awayBase), dz = Math.cos(awayBase);
        const run = 8;
        stripFloor(world, p.x, p.z, p.x + dx * run, p.z + dz * run, yTop, GROUND(world, p.x + dx * run, p.z + dz * run), w);
        mouths.push({ x: p.x, z: p.z, dx, dz, reach: run, half: w / 2 - 0.02 });
      }
    }
    // Railings along both edges and across the ends, but for where the stairs come up.
    if (!closed)
      for (const s of [0, route.length]) {
        const { x, z, tx, tz } = at(route, s);
        if (hall?.inside(x, z)) continue;
        edges.push([[x - tz * (w / 2 - 0.08), z + tx * (w / 2 - 0.08)], [x + tz * (w / 2 - 0.08), z - tx * (w / 2 - 0.08)]]);
      }
    for (const [a, b] of edges)
      for (const part of railed(a, b, mouths)) {
        const [p, q] = part.map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        railing(world, m, p, q, deckY(...p), deckY(...q));
      }
    world.flights.push(...mouths.map((f) => ({ ...f, y: deckY(f.x, f.z) })));
    k.flush(parent, mats, { range: 420 });
    // Every corner and a point now and then, ending short of the railing across the end.
    const line = segs.map(([a]) => a).concat([segs[segs.length - 1][1]]);
    const walk = line.filter((p, i, all) => {
      if (i % 4 === 0 || i === all.length - 1) return true;
      const [a, b] = [all[i - 1], all[i + 1]];
      return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 0.05;
    }).map(([x, z]) => [x, deckY(x, z), z]);
    if (!closed)
      for (const [i, s] of [[0, 0.8], [walk.length - 1, route.length - 0.8]]) {
        const { x, z } = at(route, s);
        if (!hall?.inside(x, z)) walk[i] = [x, deckY(x, z), z];
      }
    world.walks.push(walk);
    for (const [top, edge, ground] of built) {
      const near = walk.reduce((b, p) => (Math.hypot(p[0] - top[0], p[2] - top[2]) < Math.hypot(b[0] - top[0], b[2] - top[2]) ? p : b));
      world.walks.push([near, top, edge, ground]);
    }
    if (throughHall) hall.join(walk, built.map(([, , [x, , z]]) => ({ x, z })));
    world.footbridgeInfo.push({ index: fi, length: route.length, width: w, stairs: built.length, closed });
  }
}
