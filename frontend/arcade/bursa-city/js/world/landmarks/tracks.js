/** BursaRay running lines: routes, rails, sleepers and the overhead line. */
import { G, clamp } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import { inCity } from '../bounds.js';
import { Kit, use, rod, bar, quadOut, insideBuilding, pointInPoly } from './kit.js';

const SLEEP = 1.15;
const SECTION = 480;
/** Depth of the bed from which on the track runs in a tunnel. */
export const TUNNEL = 6.59;

/** Stations whose hall hangs over the tracks: no mast may stand there. */
const HALLS = [{ x: -816, z: 882.9, r: 15 }];

export function routeOf(pts) {
  const r = { pts: [], length: 0 };
  for (const p of pts) {
    const q = r.pts[r.pts.length - 1];
    const s = q ? q.s + Math.hypot(p[0] - q.x, p[1] - q.z) : 0;
    r.pts.push({ x: p[0], z: p[1], s, d: p[2] ?? 0 });
    r.length = s;
  }
  return r;
}

export function at(route, s) {
  const p = route.pts;
  s = clamp(s, 0, route.length);
  let lo = 0, hi = p.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (p[m].s <= s) lo = m;
    else hi = m;
  }
  const a = p[lo], b = p[hi];
  const L = b.s - a.s || 1;
  const t = clamp((s - a.s) / L, 0, 1);
  const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, d: a.d + (b.d - a.d) * t, tx, tz, heading: Math.atan2(tx, tz) };
}

/** Closest point of a route: its s and the distance to it. */
export function nearest(route, x, z) {
  let s = 0, bd = 1e18;
  const p = route.pts;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2;
    if (d < bd) { bd = d; s = a.s + (b.s - a.s) * t; }
  }
  return { s, d: Math.sqrt(bd) };
}

export const railTop = (world, p) => world.terrain(p.x, p.z) - (p.d ?? 0) + 0.3;

/** M2 through the city and M1, which joins it east of Nilüfer; every track runs in its direction of travel. */
function routes(world) {
  const lines = world.lines.map(({ pts }) => {
    const out = [];
    for (let i = 0; i < pts.length; i += 3) out.push([pts[i], pts[i + 1], pts[i + 2]]);
    return out;
  });
  const [east, west, m1East, m1West] = lines;
  const closest = (line, [x, z]) => line.reduce((b, p, i) => {
    const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
    return d < b.d ? { i, d } : b;
  }, { i: 0, d: 1e18 }).i;
  const joinE = closest(east, m1East[m1East.length - 1]);
  const joinW = closest(west, m1West[0]);
  const make = (pts, toward, route) => ({ ...routeOf(pts.filter((p) => inCity(p[0], p[1], 0.5))), toward, route });
  const tracks = [
    make(east, 'Kestel', 'M2'),
    make(west, 'Uludağ Üniversitesi', 'M2'),
    make([...m1East, ...east.slice(joinE + 1)], 'Arabayatağı', 'M1'),
    make([...west.slice(0, joinW), ...m1West], 'Geçit/Balat', 'M1'),
  ];
  const cutE = m1East[m1East.length - 1], cutW = m1West[0];
  tracks.forEach((t, i) => {
    // The part whose rails this track draws itself; the rest it shares with M2.
    t.own = [i === 3 ? nearest(t, ...cutW).s : 0, i === 2 ? nearest(t, ...cutE).s : t.length];
  });
  return tracks;
}

export function buildTracks(world, mats, parent) {
  const tracks = (world.tracks = routes(world));
  if (G.field && !G.field.has?.('lm_sleeper')) {
    const sm = new Mesher({ extra: true });
    use(sm, 'plain', 0x918c82, 0.95);
    sm.box(0, 0.06, 0, 2.6, 0.12, 0.26);
    G.field.define('lm_sleeper', [{ geometry: sm.build(), material: mats.lmPlain, far: 150, cast: false }]);
  }
  tracks.forEach((track, ti) => {
    const [from, to] = track.own;
    for (let s0 = from; s0 < to - 1; s0 += SECTION) {
      const s1 = Math.min(to, s0 + SECTION);
      const k = new Kit(`rails_${ti}_${Math.round(s0)}`);
      rails(world, k.plain(), track, s0, s1);
      k.flush(parent, mats, { range: 500, cast: false });
      const wires = new Kit(`overhead_${ti}_${Math.round(s0)}`);
      overhead(world, wires.plain(), track, tracks[ti ^ 1], s0, s1);
      wires.flush(parent, mats, { range: 520, cast: false });
    }
  });
  return tracks;
}

function rails(world, m, track, s0, s1) {
  const n = Math.max(1, Math.round((s1 - s0) / 6));
  const cut = Array.from({ length: n + 1 }, (_, i) => {
    const p = at(track, s0 + ((s1 - s0) * i) / n);
    return { ...p, y: railTop(world, p) };
  });
  // Normals averaged over neighbours keep the rail joints closed in bends.
  cut.forEach((p, i) => {
    const a = cut[Math.max(0, i - 1)], b = cut[Math.min(n, i + 1)];
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.nx = -(b.z - a.z) / L;
    p.nz = (b.x - a.x) / L;
  });
  for (let i = 0; i < n; i++) {
    const a = cut[i], b = cut[i + 1];
    for (const side of [-0.7175, 0.7175]) {
      const v = (p, lat, y) => [p.x + p.nx * (side + lat), p.y + y, p.z + p.nz * (side + lat)];
      use(m, 'steel', 0xa3a5a6, 0.95);
      quadOut(m, v(a, -0.036, 0), v(a, 0.036, 0), v(b, 0.036, 0), v(b, -0.036, 0), 0, 1, 0);
      use(m, 'plain', 0x5c4b40, 0.95); // rust below the polished head
      for (const e of [-0.036, 0.036])
        quadOut(m, v(a, e, -0.13), v(b, e, -0.13), v(b, e, 0), v(a, e, 0), a.nx * e, 0, a.nz * e);
    }
  }
  const count = Math.round((s1 - s0) / SLEEP);
  for (let i = 0; i < count; i++) {
    const p = at(track, s0 + (i + 0.5) * SLEEP);
    G.field?.add?.('lm_sleeper', p.x, railTop(world, p) - 0.24, p.z, p.heading);
  }
}

function overhead(world, m, track, other, s0, s1) {
  const holes = world.trenches ?? [];
  const free = (x, z) => !HALLS.some((h) => Math.hypot(h.x - x, h.z - z) < h.r) && ![0, 2, 10].includes(world.surface(x, z)) && !insideBuilding(world, x, z) &&
    !holes.some((r) => pointInPoly(r, x, z));
  const spot = (p) => {
    const nx = -p.tz, nz = p.tx;
    const q = at(other, nearest(other, p.x, p.z).s);
    const away = -Math.sign((q.x - p.x) * nx + (q.z - p.z) * nz) || 1;
    for (const side of [away, -away])
      for (const off of [2.7, 3.2, 3.8, 4.4, 5.2, 6.2]) {
        const x = p.x + nx * side * off, z = p.z + nz * side * off;
        if (nearest(other, x, z).d < 2.3) continue;
        if ([[0, 0], [0.65, 0], [-0.65, 0], [0, 0.65], [0, -0.65]].every(([dx, dz]) => free(x + dx, z + dz))) return { x, z };
      }
    return null;
  };
  for (let s = Math.ceil((s0 - 20) / 40) * 40 + 20; s < s1; s += 40) {
    const p = at(track, s);
    if (p.d > TUNNEL) continue;
    const foot = spot(p);
    if (!foot) continue;
    const ground = world.terrain(foot.x, foot.z), rail = railTop(world, p);
    const top = Math.max(rail + 7.9, ground + 1.5);
    use(m, 'plain', 0x9c9a92, 0.95);
    m.box(foot.x, ground + 0.1, foot.z, 0.9, 0.5, 0.9);
    use(m, 'steel', 0x7d8386, 0.95);
    m.tube(foot.x, ground - 0.45, foot.z, 0.13, 0.09, top - ground + 0.45, 6, false);
    const L = Math.hypot(foot.x - p.x, foot.z - p.z);
    const ax = p.x - ((foot.x - p.x) / L) * 0.35, az = p.z - ((foot.z - p.z) / L) * 0.35;
    bar(m, [foot.x, rail + 6, foot.z], [ax, rail + 6, az], 0.09, 0.11);
    rod(m, [foot.x, top - 0.35, foot.z], [ax, rail + 6.05, az], 0.035, 0.035, 4);
    rod(m, [ax, rail + 6, az], [p.x, rail + 5.45, p.z], 0.025, 0.025, 4);
    world.solid.addPost(foot.x, foot.z, 0.2, ground - 1, top, 'catenary');
  }
  const n = Math.max(1, Math.round((s1 - s0) / 8));
  let last = null;
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const p = at(track, s), rail = railTop(world, p);
    const span = (((s - 20) / 40) % 1 + 1) % 1;
    const lat = 0.18 * Math.cos(Math.PI * (s - 20) / 40);
    const x = p.x - p.tz * lat, z = p.z + p.tx * lat;
    // Under a roof the carrying wire comes down to the contact wire.
    const carry = p.d > 5.2 ? 0.12 : 1.2 - 2.8 * span * (1 - span);
    const now = { c: [x, rail + 5.45, z], m: [x, rail + 5.45 + carry, z] };
    if (last) {
      use(m, 'iron', 0x3d3c39, 0.95);
      rod(m, last.c, now.c, 0.018, 0.018, 3);
      rod(m, last.m, now.m, 0.018, 0.018, 3);
      use(m, 'steel', 0x5b5d5a, 0.9);
      if (i < n) rod(m, now.m, now.c, 0.01, 0.01, 3);
    }
    last = now;
  }
}
