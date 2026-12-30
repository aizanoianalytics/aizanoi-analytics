/** Open railway trenches, their portals and the tunnels between them. */
import { Kit, use, quadOut, pointInPoly, polyBounds } from './kit.js';
import { TUNNEL, at, nearest } from './tracks.js';

const HALF = 2.72;
const CLEAR = 6;

/** Depth of the railway bed where a trench is open, for everything that asks how high the ground is. */
function openPits(world, tracks) {
  const pits = world.trenches.map((ring) => ({ ring, ...polyBounds(ring) }));
  world.pit = (x, z) => {
    for (const p of pits) {
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1 || !pointInPoly(p.ring, x, z)) continue;
      p.near ??= tracks.flatMap((t) => t.pts.filter((q) => q.x > p.x0 - 9 && q.x < p.x1 + 9 && q.z > p.z0 - 9 && q.z < p.z1 + 9));
      return bedAt(world, p.near, x, z).d;
    }
    return 0;
  };
}

/** Height of the bed and its depth, taken from the closest track points on both sides. */
function bedAt(world, pts, x, z) {
  let a = null, b = null, da = 1e9, db = 1e9;
  for (const p of pts) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < da) { b = a; db = da; a = p; da = d; }
    else if (d < db) { b = p; db = d; }
  }
  if (!a) return { d: 0, y: world.terrain(x, z) };
  const t = b ? db / (da + db || 1) : 1;
  const d = a.d * t + (b ?? a).d * (1 - t);
  return { d, y: world.terrain(a.x, a.z) * t + world.terrain((b ?? a).x, (b ?? a).z) * (1 - t) - d, p: a };
}

export function buildTrenches(world, mats, parent) {
  if (!world.trenches?.length) return;
  const { tracks } = world;
  openPits(world, tracks);
  const pts = tracks.flatMap((t) => t.pts.map((p, i) => {
    const a = t.pts[Math.max(0, i - 1)], b = t.pts[Math.min(t.pts.length - 1, i + 1)];
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { ...p, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L };
  })).filter((p) => p.d > 0);
  world.trenches.forEach((ring, i) => {
    const k = new Kit(`trench_${i}`);
    walls(world, k, ring, pts);
    k.flush(parent, mats, { range: 420 });
  });
  tracks.forEach((track, ti) => {
    let start = null;
    for (const p of track.pts) {
      if (p.s < track.own[0] || p.s > track.own[1]) continue;
      if (p.d > 0) start ??= p.s;
      else if (start !== null) { bed(world, mats, parent, track, tracks, ti, start, p.s); start = null; }
    }
    if (start !== null) bed(world, mats, parent, track, tracks, ti, start, track.length);
  });
}

function walls(world, k, ring, pts) {
  const m = k.plain();
  const n = ring.length / 2;
  for (let e = 0; e < n; e++) {
    const f = (e + 1) % n;
    const ax = ring[e * 2], az = ring[e * 2 + 1], bx = ring[f * 2], bz = ring[f * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    let ox = (bz - az) / L, oz = -(bx - ax) / L;
    if (pointInPoly(ring, (ax + bx) / 2 + ox * 0.2, (az + bz) / 2 + oz * 0.2)) { ox = -ox; oz = -oz; }
    const mid = bedAt(world, pts, (ax + bx) / 2, (az + bz) / 2);
    const across = mid.p && Math.abs(((bx - ax) * mid.p.tx + (bz - az) * mid.p.tz) / L) < 0.5;
    if (across && mid.d < 1.5) continue;
    const portal = across && mid.d > 3;
    const steps = Math.max(1, Math.ceil(L / 5));
    const cut = Array.from({ length: steps + 1 }, (_, i) => {
      const x = ax + ((bx - ax) * i) / steps, z = az + ((bz - az) * i) / steps;
      const bed = bedAt(world, pts, x, z);
      const top = world.terrain(x, z);
      return { x, z, top, low: portal ? Math.min(bed.y + CLEAR, top - 0.4) : Math.min(bed.y - 0.4, top - 0.4) };
    });
    for (let i = 0; i < steps; i++) {
      const p = cut[i], q = cut[i + 1];
      // Where a mapped street clips the corner of the cutting, the street wins.
      const street = world.surface((p.x + q.x) / 2 + ox * 0.3, (p.z + q.z) / 2 + oz * 0.3) === 0;
      const v = (c, out, y) => [c.x + ox * out, y, c.z + oz * out];
      use(m, 'plain', 0xa3a099, 0.95);
      quadOut(m, v(p, 0, p.low), v(q, 0, q.low), v(q, 0, q.top + 0.45), v(p, 0, p.top + 0.45), -ox, 0, -oz);
      if (portal) quadOut(m, v(p, 0, p.low), v(q, 0, q.low), v(q, 1, q.low), v(p, 1, p.low), 0, -1, 0);
      quadOut(m, v(p, 0.35, p.top - 0.3), v(q, 0.35, q.top - 0.3), v(q, 0.35, q.top + 0.45), v(p, 0.35, p.top + 0.45), ox, 0, oz);
      use(m, 'plain', 0xbdbab1, 0.95);
      quadOut(m, v(p, -0.05, p.top + 0.45), v(q, -0.05, q.top + 0.45), v(q, 0.4, q.top + 0.45), v(p, 0.4, p.top + 0.45), 0, 1, 0);
      if (street) {
        // Keep the subterranean retaining wall solid inside the cutting without blocking the street above.
        world.solid.addSeg(p.x, p.z, q.x, q.z, Math.min(p.low, q.low) - 1, Math.min(p.top, q.top) - 0.15, 'trench');
        continue;
      }
      const net = k.wire();
      net.data = [0, 0.7, 0, 0];
      net.color = [0.041, 0.068, 0.056];
      const w = L / steps;
      net.quad(v(p, 0.17, p.top + 0.45), v(q, 0.17, q.top + 0.45), v(q, 0.17, q.top + 1.95), v(p, 0.17, p.top + 1.95), w, 1.5);
      k.plain();
      use(m, 'steel', 0x394943, 0.9);
      m.box(p.x + ox * 0.17, p.top + 1.2, p.z + oz * 0.17, 0.07, 1.55, 0.07, '-y');
      world.solid.addSeg(p.x, p.z, q.x, q.z, Math.min(p.low, q.low) - 1, Math.max(p.top, q.top) + 1.95, 'trench');
    }
  }
}

/** Ballast of the sunken track, and the box around it wherever there is a roof. */
function bed(world, mats, parent, track, tracks, ti, s0, s1) {
  const n = Math.max(1, Math.round((s1 - s0) / 6));
  const cut = Array.from({ length: n + 1 }, (_, i) => {
    const s = s0 + ((s1 - s0) * i) / n;
    const p = at(track, s);
    const top = world.terrain(p.x, p.z);
    const gap = (side) => tracks.some((t, j) => {
      if (j === ti) return false;
      const x = p.x - p.tz * side * HALF, z = p.z + p.tx * side * HALF;
      const q = nearest(t, x, z);
      return q.d < HALF - 0.05 && at(t, q.s).d > TUNNEL;
    });
    return { ...p, s, y: top - p.d + 0.03, roof: Math.min(top - p.d + CLEAR, top - 0.4), open: [gap(-1), gap(1)] };
  });
  for (let from = 0; from < n; from += 60) {
    const k = new Kit(`bed_${ti}_${Math.round(cut[from].s)}`);
    const m = k.plain();
    for (let i = from; i < Math.min(n, from + 60); i++) {
      const p = cut[i], q = cut[i + 1];
      const v = (c, side, y) => [c.x - c.tz * side * HALF, y, c.z + c.tx * side * HALF];
      use(m, 'plain', 0x7a756c, 1);
      quadOut(m, v(p, -1, p.y), v(q, -1, q.y), v(q, 1, q.y), v(p, 1, p.y), 0, 1, 0);
      if (Math.min(p.d, q.d) < TUNNEL - 0.05) continue;
      use(m, 'plain', 0x6f6d69, 0.95);
      quadOut(m, v(p, -1, p.roof), v(q, -1, q.roof), v(q, 1, q.roof), v(p, 1, p.roof), 0, -1, 0);
      [-1, 1].forEach((side, j) => {
        if (p.open[j] || q.open[j]) return;
        use(m, 'plain', 0x85827c, 0.95);
        quadOut(m, v(p, side, p.y - 0.1), v(q, side, q.y - 0.1), v(q, side, q.roof), v(p, side, p.roof), p.tz * side, 0, -p.tx * side);
        if (i % 2) return;
        use(m, 'lamp', 0xfff0cf);
        m.data = [0, 0.4, 0, 1];
        m.color = [1, 0.93, 0.78];
        m.at(...v(p, side * 0.97, p.y + 3.6), p.heading, () => m.box(0, 0, 0, 0.08, 0.14, 1.1));
      });
    }
    k.flush(parent, mats, { range: 420, cast: false });
  }
}
