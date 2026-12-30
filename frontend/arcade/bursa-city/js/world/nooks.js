/** Builds the corners of data/nooks.js: roofs with stairs up the wall, a tower, a bench with a view, a painted wall. */
import { G, hash } from '../core/g.js';
import { NOOKS } from '../data/nooks.js';
import { M } from '../gfx/props.js';
import { SURF } from './data.js';
import { inCity } from './bounds.js';
import { wallDistance } from './dressing.js';
import { ROOF, WARE, YARD, beam, escape } from './lifekit.js';
import { LANDING, LANE, RUN, flights } from './liferules.js';

const GREEN = new Set([SURF.lawn, SURF.yard, SURF.paved]);
const ROUGH = new Set([SURF.lawn, SURF.yard, SURF.soil, SURF.crop, SURF.track, SURF.paved]);
const STAND = new Set([SURF.walk, SURF.paved, SURF.lawn, SURF.yard, SURF.concrete, SURF.apron]);
const W = LANE * 2;
const use = (m, preset, hex, k) => ((m.data = M[preset]), m.tint(hex, k));

export function planNooks(life) {
  const { world } = life;
  world.nooks = [];
  for (const n of NOOKS) {
    const p = BUILD[n.kind](life, n);
    if (p) world.nooks.push({ ...n, r: 3.5, ...p });
    else if (G.debug) console.warn(`no room for the nook ${n.id}`);
  }
}

/** A frame along a wall: t metres along it, o metres out. */
const frame = (x, z, nx, nz) => ({ x, z, nx, nz, heading: Math.atan2(nx, nz), at: (t, o) => [x + nz * t + nx * o, z - nx * t + nz * o] });

/** Something to stand on, t0..t1 by o0..o1 in a frame, its height h(t, o). Hidden from whoever asks for the ground. */
function deck(world, f, t0, t1, o0, o1, h) {
  const c = [f.at(t0, o0), f.at(t1, o0), f.at(t0, o1), f.at(t1, o1)];
  const [xs, zs] = [c.map((p) => p[0]), c.map((p) => p[1])];
  world.floors.push({
    x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), indoors: true,
    at(x, z) {
      const [dx, dz] = [x - f.x, z - f.z];
      const [t, o] = [dx * f.nz - dz * f.nx, dx * f.nx + dz * f.nz];
      return t < t0 || t > t1 || o < o0 || o > o1 ? null : typeof h === 'number' ? h : h(t, o);
    },
  });
}
const wall = (world, f, t0, o0, t1, o1, y0, y1) => world.solid.addSeg(...f.at(t0, o0), ...f.at(t1, o1), y0, y1, 'life');

/** Stairs from y0 to y1 in a frame: what one sees, walks on and holds on to. */
function stairs(life, f, y0, y1, hex, name) {
  const { world } = life;
  const list = flights(y1 - y0);
  life.put(true, f.x, y0, f.z, f.heading, (m) => escape(m, list, 0, hex), name);
  list.forEach(([a, b, lane, dir], i) => {
    const [o0, o1] = [lane * LANE, lane * LANE + LANE];
    deck(world, f, 0, RUN, o0, o1, (t) => y0 + a + ((b - a) * (dir > 0 ? t : RUN - t)) / RUN);
    deck(world, f, ...(dir > 0 ? [RUN, RUN + LANDING] : [-LANDING, 0]), i === list.length - 1 ? -0.35 : 0, W, y0 + b);
  });
  const top = y1 + 1.1;
  wall(world, f, 0, LANE, RUN, LANE, y0 - 1, top);
  wall(world, f, -LANDING, W, RUN + LANDING, W, y0 - 1, top);
  wall(world, f, RUN + LANDING, 0, RUN + LANDING, W, y0 - 1, top);
  // One goes in here, below the second landing.
  const low = list.length > 1 ? y0 + list[1][1] - 0.4 : top;
  wall(world, f, -LANDING, 0, -LANDING, W, low, top);
  if (low > y0 + 1) wall(world, f, -LANDING, LANE, -LANDING, W, y0 - 1, top);
  for (const t of [-LANDING, 0, RUN / 2, RUN, RUN + LANDING]) for (const o of [0.4, 1.6]) life.ground.add(...f.at(t, o), 0.7);
  return { list, end: list.at(-1)[3] > 0 ? RUN + LANDING / 2 : -LANDING / 2 };
}

/** The nearest flat roof with a bare stretch of wall that stairs fit on. */
function findWall(life, [cx, cz], reach = 420) {
  const { world } = life;
  const list = world.buildings
    .filter((b) => !b.own && !b.roof && !b.claimed && b.levels > 2 && b.levels < 8 && ['apart', 'newapart', 'coop', 'commercial'].includes(b.style) && Math.hypot(b.x - cx, b.z - cz) < reach && inCity(b.x, b.z, 30))
    .sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
  const long = RUN + LANDING * 2;
  for (const b of list) {
    if (wallDistance(b, b.x, b.z) < 4) continue;
    const juts = new Set(world.facades.walls.filter((w) => w.b === b && w.runs).map((w) => `${w.ax},${w.az}`));
    const balconies = world.facades.balconies.filter((p) => p.b === b);
    for (let i = 0; i < b.n; i++) {
      const j = (i + 1) % b.n;
      const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < long + 0.6 || juts.has(`${ax},${az}`) || b.shops & (1 << i)) continue;
      const [nx, nz] = [-(bz - az) / L, (bx - ax) / L];
      for (let s = LANDING + 0.3; s + RUN + LANDING + 0.3 <= L; s += 1.1) {
        // Along the wall is (nz, -nx) in a frame, which runs from b to a.
        const f = frame(bx - ((bx - ax) / L) * s, bz - ((bz - az) / L) * s, nx, nz);
        const base = world.terrain(...f.at(0, 0.6));
        let ok = true;
        for (let t = -LANDING - 1.2; ok && t <= RUN + LANDING; t += 0.8)
          for (const o of [0.7, 1.5, 2.3]) {
            const p = f.at(t, o);
            const k = world.surface(...p);
            if ((!STAND.has(k) && !(k === SURF.building && o < 1)) || Math.abs(world.terrain(...p) - base) > 0.7 || life.fronts.hits(...p, 0.3) || life.cars.hits(...p, -1) || world.stoopAt?.(...p, 0.4)) ok = false;
          }
        if (!ok) continue;
        if (balconies.some((p) => {
          const [dx, dz] = [p.x - f.x, p.z - f.z];
          const [t, o] = [dx * nz - dz * nx, dx * nx + dz * nz];
          return Math.abs(o) < 1.6 && t > -LANDING - p.w / 2 - 0.2 && t < RUN + LANDING + p.w / 2 + 0.2;
        })) continue;
        const clear = (r) => (q) => {
          if (q.ref === b) return;
          for (let t = -LANDING - 0.8; t <= RUN + LANDING; t += 0.5) for (const o of [0.5, 1.4, 2]) {
            const [x, z] = f.at(t, o);
            if (q.L) {
              const u = Math.max(0, Math.min(q.L, (x - q.ax) * q.tx + (z - q.az) * q.tz));
              if (Math.hypot(x - q.ax - u * q.tx, z - q.az - u * q.tz) < r) ok = false;
            } else if (Math.hypot(x - q.x, z - q.z) < q.r + r) ok = false;
          }
        };
        world.solid.near(...f.at(RUN / 2, 1), 6, clear(0.45), clear(0.35));
        if (ok) return { b, f, base };
      }
    }
  }
  return null;
}

const ROOMS = {
  loft(life, at) {
    at(0, 0, 2, (m, r) => {
      use(m, 'plain', 0x7a8f86).box(0, 0.25, 0, 3, 0.5, 1.8).box(0, 1.1, -0.85, 3, 1.2, 0.1).box(-1.45, 1.1, 0, 0.1, 1.2, 1.8).box(1.45, 1.1, 0, 0.1, 1.2, 1.8);
      use(m, 'plain', 0x8c4a36).quad([-1.6, 1.72, 0.95], [1.6, 1.72, 0.95], [1.6, 2.1, -1], [-1.6, 2.1, -1]).quad([1.6, 1.71, 0.95], [-1.6, 1.71, 0.95], [-1.6, 2.09, -1], [1.6, 2.09, -1]);
      use(m, 'steel', 0xb9bdba);
      for (let i = 0; i <= 14; i++) m.box(-1.4 + i * 0.2, 1.1, 0.88, 0.012, 1.2, 0.012);
      for (const y of [0.8, 1.1, 1.4]) m.box(0, y, 0.88, 2.9, 0.012, 0.012);
      use(m, 'plain', 0x6a4f35).box(0, 0.95, -0.5, 2.8, 0.05, 0.3).box(0, 1.35, -0.6, 2.8, 0.05, 0.25);
      for (let i = 0; i < 9; i++) {
        const [x, y, z] = [-1.2 + (i % 5) * 0.58 + r(i) * 0.2, i < 5 ? 0.98 : 1.38, i < 5 ? -0.5 : -0.6];
        use(m, 'plain', [0xe9e6df, 0x7d8288, 0x9a6a4a, 0x3a3d42][Math.floor(r(i + 9) * 4)]).sphere(x, y + 0.09, z, 0.09, 7, 5).sphere(x + 0.08, y + 0.19, z, 0.045, 6, 4);
        m.box(x - 0.12, y + 0.08, z, 0.12, 0.03, 0.06);
      }
    }, [[-1, 0, 1], [0, 0, 1], [1, 0, 1]], 2);
    at(3, 1.5, 1.2, ROOF.corner, [[0.5, 0.3, 0.7]], 0.9);
  },
  boulevard(life, at) {
    at(0, 0, 1.4, ROOF.corner, [[0.5, 0.3, 0.7]], 0.9);
    at(-2.5, 0.5, 0.6, WARE.tins, [[0, 0.2, 0.4]], 0.6);
    lights(life, at);
  },
  cinema(life, at) {
    at(0, -1.5, 1.6, (m, r, sign) => {
      use(m, 'plain', 0x6a4f35);
      for (const x of [-1.7, 1.7]) m.box(x, 1.4, 0, 0.09, 2.8, 0.09);
      use(m, 'plain', 0xf2efe6).data = [0, 0.8, 0, 0.12];
      m.box(0, 1.75, 0, 3.4, 1.9, 0.02);
      sign('kosk', 1.8, 0.34, 0.5, 0.06, 0.1);
    }, [[-1.7, 0, 0.15], [0, 0, 0.12], [1.7, 0, 0.15]], 2.8);
    for (const [s, d] of [[-0.9, 1.9], [0.6, 2]]) at(s, d, 0.9, (m, r) => m.at(0, 0, 0, Math.PI, () => ROOF.corner(m, r)), [[-0.5, -0.2, 0.7]], 0.9);
  },
  garden(life, at) {
    for (let i = 0; i < 6; i++)
      at(-2 + (i % 3) * 1.9, (i > 2 ? 1.8 : 0), 0.7, (m, r) => {
        for (const x of [-0.45, 0, 0.45]) {
          use(m, 'gloss', [0xb7a03c, 0x6f8a44, 0xa8332a][Math.floor(r(x * 9 + 6) * 3)]).data = [0, 0.45, 0.4, 0];
          m.box(x, 0.17, 0, 0.26, 0.34, 0.26, '-y');
          use(m, 'plain', 0x8a6a45).box(x, 0.8, 0, 0.02, 1, 0.02);
          for (let k = 0; k < 4; k++) use(m, 'plain', 0x47733a, 0.8 + r(k) * 0.4).sphere(x + Math.sin(k * 2.2) * 0.08, 0.5 + k * 0.2, Math.cos(k * 2.2) * 0.08, 0.13, 6, 4);
          for (let k = 0; k < 4; k++) use(m, 'plain', k ? 0xc4301e : 0x7f9a3a).sphere(x + Math.sin(k * 1.7 + 1) * 0.16, 0.48 + k * 0.17, Math.cos(k * 1.7 + 1) * 0.16, 0.04, 6, 4);
        }
      }, [[0, 0, 0.55]], 1.2);
    at(3.6, 0, 0.8, ROOF.corner, [[0.5, 0.3, 0.7]], 0.9);
  },
};
/** A string of bulbs over the chairs. */
function lights(life, at) {
  at(0, -1.2, 0.3, (m) => {
    use(m, 'plain', 0x4f3b29);
    for (const x of [-2, 2.6]) m.box(x, 1.2, 0, 0.07, 2.4, 0.07);
    for (let i = 0; i < 10; i++) {
      const p = (t) => [-2 + 4.6 * t, 2.35 - 1.4 * t * (1 - t), 0];
      use(m, 'plain', 0x222222);
      beam(m, p(i / 10), p((i + 1) / 10), 0.012);
      m.data = [0, 0.4, 0, 1];
      m.tint(0xffd9a0).sphere(...p((i + 0.5) / 10), 0.045, 6, 4);
    }
  }, [[-2, 0, 0.08], [2.6, 0, 0.08]], 2.4);
}

const BUILD = {
  roof(life, n) {
    const { world } = life;
    const found = findWall(life, n.at);
    if (!found) return null;
    const { b, f, base } = found;
    b.claimed = true;
    const y0 = base + 0.02;
    const { end, list } = stairs(life, f, y0, b.top + 0.86, 0x4a5a58, 'escape');
    // Cooling units, dishes and cables of the neighbours make way.
    for (const name of ['scenery_aircon_unit', 'scenery_satellite_dish', 'clutter_meter', 'clutter_poster_5', 'clutter_poster_10', 'clutter_poster_14']) {
      for (const t of G.field.kinds.get(name)?.tiles.values() ?? []) for (let i = 0; i < t.n; i++) {
        const [dx, dz] = [t.m[i * 16 + 12] - f.x, t.m[i * 16 + 14] - f.z];
        if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
        const [s, o] = [dx * f.nz - dz * f.nx, dx * f.nx + dz * f.nz];
        if (s > -LANDING - 0.6 && s < RUN + LANDING + 0.6 && o > -0.3 && o < W + 0.4 && t.m[i * 16 + 13] < b.top) G.field.hide({ t, i });
      }
    }
    // The roof itself, a step inside its parapet, and the parapet that holds one back everywhere else.
    world.floors.push({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, indoors: true, at: (x, z) => (inside(b, x, z) ? b.top + 0.03 : null) });
    deck(world, f, end - 0.55, end + 0.55, -1, 0, b.top + 0.45);
    life.put(false, ...tuple(f.at(end, -0.6), b.top), f.heading, (m) => use(m, 'plain', 0x9a948a).box(0, 0.22, 0, 1.1, 0.45, 0.8, '-y'));
    for (let i = 0; i < b.n; i++) {
      const j = (i + 1) % b.n;
      const p = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
      const own = (q) => (q[0] - f.x) * f.nz - (q[1] - f.z) * f.nx;
      const off = (q) => Math.abs((q[0] - f.x) * f.nx + (q[1] - f.z) * f.nz);
      const [y, y1] = [b.top - 0.4, b.top + 0.86];
      const [u, v] = [[p[0], p[1]], [p[2], p[3]]];
      if (off(u) < 0.05 && off(v) < 0.05) {
        const [lo, hi] = [Math.min(own(u), own(v)), Math.max(own(u), own(v))];
        wall(world, f, lo, 0, end - 0.5, 0, y, y1 + 0.3);
        wall(world, f, end + 0.5, 0, hi, 0, y, y1 + 0.3);
      } else world.solid.addSeg(...p, y, y1 + 0.3, 'life');
    }
    // Where there is room between tanks, chimneys and stair head, as near the middle as can be.
    let best = null;
    for (let x = b.x0; x < b.x1; x += 0.8) for (let z = b.z0; z < b.z1; z += 0.8) {
      if (!inside(b, x, z)) continue;
      const d = Math.min(wallDistance(b, x, z), 5) - (life.up.hits(x, z, 1.8) ? 3 : 0) - Math.hypot(x - f.x, z - f.z) * 0.02;
      if (!best || d > best[2]) best = [x, z, d];
    }
    const heading = f.heading;
    const [sx, sz, fx, fz] = [Math.cos(heading), -Math.sin(heading), Math.sin(heading), Math.cos(heading)];
    ROOMS[n.id](life, (s, d, r, draw, posts, high) => {
      const [x, z] = [best[0] + sx * s + fx * d, best[1] + sz * s + fz * d];
      if (!inside(b, x, z) || wallDistance(b, x, z) < r * 0.6) return;
      life.put(false, x, b.top + 0.03, z, heading, draw);
      life.up.add(x, z, r);
      for (const [a, c, q] of posts) world.solid.addPost(x + sx * a + fx * c, z + sz * a + fz * c, q, b.top - 0.2, b.top + high, 'life');
    });
    life.put(true, ...tuple(f.at(-LANDING - 0.02, 0.5), y0 + 2.2), f.heading - Math.PI / 2, (m, r, sign) => sign('keep', 0.9, 0.18, 0, 0.02));
    life.up.add(...f.at(end, -0.9), 1);
    const [ex, ez] = f.at(-LANDING - 1, 0.5);
    return { x: best[0], z: best[1], y: b.top + 0.03, r: 5, foot: [ex, ez], building: b.id, climb: { f, flights: list.length, end } };
  },

  tower(life, n) {
    const { world } = life;
    const p = life.spot(...n.at, 70, 4.6, ROUGH, { step: 0.7 });
    if (!p) return null;
    const f = frame(p[0] - 1.5, p[1], 0, 1);
    const [y0, H] = [world.terrain(p[0], p[1]) + 0.02, 7.6];
    const { end: last, list } = stairs(life, f, y0, y0 + H, 0x6e5237, 'tower');
    const end = last > RUN / 2 ? 1 : -1;
    const [t0, t1, deep] = [-LANDING, RUN + LANDING, 3];
    deck(world, f, t0, t1, -deep, 0, y0 + H);
    wall(world, f, 0, 0, RUN, 0, y0 - 1, y0 + H - 0.4);
    for (const w of [[t0, -deep, t1, -deep], [t0, -deep, t0, 0], [t1, -deep, t1, 0], end > 0 ? [t0, 0, RUN, 0] : [0, 0, t1, 0]]) wall(world, f, ...w, y0 + H - 0.3, y0 + H + 1.05);
    for (const t of [t0, RUN / 2, t1]) world.solid.addPost(...f.at(t, -deep), 0.14, y0 - 1, y0 + H, 'life');
    life.put(true, f.x, y0, f.z, f.heading, (m) => {
      use(m, 'plain', 0x7a5a3a).box(RUN / 2, H - 0.05, -deep / 2, t1 - t0, 0.1, deep);
      use(m, 'plain', 0x6a4c30);
      for (const t of [t0, RUN / 2, t1]) for (const o of [-deep, -0.05]) m.box(t, H / 2 + (o < -1 ? 1.4 : 0.5), o, 0.16, H + (o < -1 ? 2.8 : 1), 0.16);
      for (const h of [0.5, 1]) m.box(RUN / 2, H + h, -deep, t1 - t0, 0.07, 0.07).box(t0, H + h, -deep / 2, 0.07, 0.07, deep).box(t1, H + h, -deep / 2, 0.07, 0.07, deep);
      for (const h of [0.5, 1]) m.box(end > 0 ? (t0 + RUN) / 2 : t1 / 2, H + h, 0, end > 0 ? RUN - t0 : t1, 0.07, 0.07);
      for (const [a, b] of [[t0, RUN / 2], [RUN / 2, t1]]) beam(m, [a, 0.2, -deep], [b, H - 0.3, -deep], 0.09), beam(m, [b, 0.2, -deep], [a, H - 0.3, -deep], 0.09);
      for (const t of [t0, t1]) m.box(t, H + 1.7, -0.05, 0.16, 2.2, 0.16);
      const [e, y] = [0.5, H + 2.75];
      const c = [[t0 - e, y, -deep - e], [t1 + e, y, -deep - e], [t1 + e, y, e], [t0 - e, y, e]], top = [RUN / 2, H + 4, -deep / 2];
      use(m, 'plain', 0x8a4a34);
      for (let i = 0; i < 4; i++) m.tri(c[(i + 1) % 4], c[i], top).tri(c[i], c[(i + 1) % 4], top);
      use(m, 'plain', 0x8a6844).box(RUN / 2, H + 0.45, -deep + 0.35, 3, 0.05, 0.36).box(RUN / 2 - 1.2, H + 0.22, -deep + 0.35, 0.06, 0.44, 0.3).box(RUN / 2 + 1.2, H + 0.22, -deep + 0.35, 0.06, 0.44, 0.3);
    }, 'tower');
    life.ground.add(p[0], p[1], 5);
    const [x, z] = f.at(RUN / 2, -1.5);
    return { x, z, y: y0 + H, r: 3.5, foot: f.at(-LANDING - 1, 0.5), climb: { f, flights: list.length, end: last } };
  },

  view(life, n) {
    const { world } = life;
    // Where the ground falls away most, with the fewest trees and no house before one's eyes.
    const [cx, cz] = n.at;
    const trees = world.trees.filter((t) => Math.hypot(t[0] - cx, t[1] - cz) < 720);
    const list = [];
    for (let x = cx - 420; x <= cx + 420; x += 11) for (let z = cz - 420; z <= cz + 420; z += 11) {
      if (!inCity(x, z, 14) || !ROUGH.has(world.surface(x, z)) || (world.nearestRoad(x, z)?.d ?? 99) > 70) continue;
      const y = world.terrain(x, z);
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8, [fx, fz] = [Math.sin(a), Math.cos(a)];
        const drop = y - world.terrain(x + fx * 110, z + fz * 110);
        if (drop < 6 || y < world.terrain(x + fx * 20, z + fz * 20) || [-0.45, -0.2, 0, 0.2, 0.45].some((q) => [12, 24, 36, 50, 65, 80, 95].some((d) => world.surface(x + Math.sin(a + q) * d, z + Math.cos(a + q) * d) === SURF.building))) continue;
        list.push([drop, x, z, a]);
      }
    }
    for (const q of list) {
      const [, x, z, a] = q;
      for (const t of trees) {
        const [dx, dz] = [t[0] - x, t[1] - z];
        const d = dx * Math.sin(a) + dz * Math.cos(a);
        if (d > 2 && d < 110 && Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < 3 + d * 0.4) q[0] -= 24 / (6 + d);
      }
    }
    list.sort((a, b) => b[0] - a[0]);
    const best = list.find(([, x, z]) => life.free(x, z, 1.8, ROUGH, { step: 0.6 }));
    if (!best) return null;
    const p = [best[1], best[2]], look = best[3];
    life.put(false, p[0], world.height(...p), p[1], look, (m) => {
      use(m, 'plain', 0xa9a396).box(0, 0.04, 0.2, 3.4, 0.1, 2.6, '-y');
      use(m, 'plain', 0x8a5f3c);
      for (const z of [-0.5, -0.35, -0.2]) m.box(-0.5, 0.5, z, 1.8, 0.05, 0.13);
      for (const y of [0.72, 0.9]) m.box(-0.5, y, -0.62, 1.8, 0.12, 0.04);
      use(m, 'iron', 0x2c3a34);
      for (const x of [-1.2, 0.2]) m.box(x, 0.26, -0.36, 0.06, 0.46, 0.4).box(x, 0.7, -0.6, 0.06, 0.6, 0.05);
      // The telescope on its post.
      use(m, 'iron', 0x3a6a78).tube(1.1, 0, 0.6, 0.12, 0.07, 1.2, 8);
      m.box(1.1, 1.3, 0.6, 0.22, 0.2, 0.2);
      m.at(1.1, 1.42, 0.6, 0, () => m.box(0, 0.06, 0.05, 0.16, 0.16, 0.6));
      use(m, 'glass', 0x20303a).box(1.1, 1.48, 0.955, 0.12, 0.12, 0.01);
    }, 'viewpoint');
    life.bare(...p, 1.7);
    life.hold(...p, 1.7, 1, [[-1, -0.4, 0.35], [-0.4, -0.4, 0.35], [0.1, -0.4, 0.35], [1.1, 0.6, 0.18]], look);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4, look };
  },

  cats(life, n) {
    const { world } = life;
    const p = life.spot(...n.at, 45, 2.6, GREEN, { step: 0.4 });
    if (!p) return null;
    const cats = [];
    for (let i = 0; i < 7; i++) {
      const a = -1.6 + i * 0.53;
      const [x, z] = [p[0] + Math.sin(a) * 2.3, p[1] + Math.cos(a) * 2.3];
      life.put(false, x, world.height(x, z), z, a + Math.PI, YARD.cathouse, 'cathouse');
      world.solid.addPost(x, z, 0.36, world.terrain(x, z) - 1, world.terrain(x, z) + 0.8, 'life');
      if (i % 2) cats.push([x + Math.sin(a) * -0.9, z + Math.cos(a) * -0.9, a * 3]);
    }
    const [rx, rz] = [p[0] + Math.sin(-0.01) * 2.3, p[1] + Math.cos(-0.01) * 2.3];
    for (const [i, [x, z, a]] of [...cats, [p[0] - 0.7, p[1] - 0.5, 2], [rx, rz, 1]].entries())
      G.field.add('scenery_cat_tabby', x, world.height(x, z) + (i > 3 ? 0.74 : 0), z, a, 0.95, 0.95, 0.95, [[1, 0.8, 0.55], [0.4, 0.38, 0.36], [0.9, 0.85, 0.78], [0.62, 0.56, 0.5], [1, 0.72, 0.4]][i % 5]);
    life.ground.add(...p, 3);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4.5 };
  },

  wishes(life, n) {
    const { world } = life;
    const p = life.spot(...n.at, 60, 1.4, ROUGH, { step: 0.7 });
    if (!p) return null;
    life.put(true, p[0], world.terrain(...p), p[1], 0, (m, r) => {
      use(m, 'plain', 0x5d4a38).tube(0, -0.2, 0, 0.24, 0.15, 1.7, 9, false);
      const twig = (a, up, len, thick) => {
        const from = [Math.sin(a) * 0.05, 1.3 + r(a * 7) * 0.2, Math.cos(a) * 0.05];
        const to = [Math.sin(a) * len, 1.4 + up, Math.cos(a) * len];
        use(m, 'plain', 0x5d4a38);
        beam(m, from, to, thick);
        for (let k = 0; k < 9; k++) {
          const t = 0.3 + k * 0.08;
          const q = from.map((v, i) => v + (to[i] - v) * t);
          const L = 0.22 + r(k + a * 3) * 0.3;
          use(m, 'plain', [0xc92a2f, 0xf1ece0, 0x2f6fb0, 0xe0b22f, 0x3f8a4f, 0xc55a9a][Math.floor(r(k * 3 + a * 5) * 6)]).box(q[0], q[1] - L / 2, q[2], 0.05, L, 0.012);
        }
        for (let k = 0; k < 7; k++) {
          const t = 0.62 + k * 0.07, j = (q) => (r(k * 5 + q + a * 11) - 0.5) * 0.34;
          use(m, 'plain', 0x6d7f4a, 0.55 + r(k + a * 17) * 0.6).sphere(from[0] + (to[0] - from[0]) * t + j(1), from[1] + (to[1] - from[1]) * t + 0.1 + j(2) * 0.5, from[2] + (to[2] - from[2]) * t + j(3), 0.13 + r(k + a * 23) * 0.12, 5, 3, 0.6);
        }
      };
      for (let k = 0; k < 11; k++) twig(k * 0.571, 0.9 + r(k) * 1.4, 1.2 + r(k + 20) * 1, 0.05 + r(k + 40) * 0.05);
      use(m, 'plain', 0x9d9789);
      for (let k = 0; k < 9; k++) m.sphere(Math.sin(k * 0.7) * 0.95, 0.05, Math.cos(k * 0.7) * 0.95, 0.2, 6, 4, 0.6);
    }, 'wishes');
    life.hold(...p, 1.2, 1.6, [[0, 0, 0.3]]);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4 };
  },

  fountain(life, n) {
    const { world } = life;
    const p = life.spot(...n.at, 90, 1.7, STAND, { step: 0.4, clear: 2.2 });
    if (!p) return null;
    const road = world.nearestRoad(...p);
    const a = road ? Math.atan2(road.x - p[0], road.z - p[1]) : 0;
    life.put(true, p[0], world.height(...p), p[1], a, (m) => {
      use(m, 'plain', 0xb3a78c).box(0, 1.2, -0.35, 2.5, 2.5, 0.5, '-y').box(-1.05, 1.2, 0, 0.35, 2.5, 0.5, '-y').box(1.05, 1.2, 0, 0.35, 2.5, 0.5, '-y');
      m.tint(0xa4977c).box(0, 2.52, -0.15, 2.9, 0.16, 1).box(0, 2.66, -0.15, 2.6, 0.12, 0.8);
      // A pointed arch out of wedges, light and dark.
      const pt = (k, R) => {
        const u = k / 10;
        const s = u < 0.5 ? 1 : -1, q = (u < 0.5 ? u : 1 - u) * 2;
        return [s * (Math.cos(q * 1.2) * R * 1.35 - R * 0.35) * -1, 1.25 + Math.sin(q * 1.2) * R * 1.05];
      };
      for (let k = 0; k < 10; k++) {
        const [i, j, u, v] = [pt(k, 0.72), pt(k + 1, 0.72), pt(k, 0.92), pt(k + 1, 0.92)];
        use(m, 'plain', k % 2 ? 0x9a5a44 : 0xd5cab0);
        const c = [[i[0], i[1], 0.1], [j[0], j[1], 0.1], [v[0], v[1], 0.1], [u[0], u[1], 0.1]];
        m.quad(...c).quad(...[...c].reverse());
      }
      use(m, 'plain', 0xe2dccb).box(0, 1.62, -0.08, 0.8, 0.34, 0.05);
      use(m, 'plain', 0x4d463a);
      for (let i = 0; i < 3; i++) m.box(0, 1.71 - i * 0.09, -0.05, 0.62 - i * 0.08, 0.025, 0.01);
      use(m, 'steel', 0xb08a3c).tube(0, 0.95, -0.05, 0.05, 0.05, 0.06, 7).box(0, 0.98, 0.05, 0.04, 0.04, 0.22);
      use(m, 'plain', 0x9d9178).box(0, 0.28, 0.35, 1.7, 0.56, 0.16, '-y').box(-0.78, 0.28, 0.1, 0.14, 0.56, 0.6, '-y').box(0.78, 0.28, 0.1, 0.14, 0.56, 0.6, '-y').box(0, 0.12, 0.1, 1.5, 0.08, 0.5);
      for (let i = 0; i < 12; i++) use(m, 'plain', [0x8a6a35, 0x6f5a2a, 0xa07a3a][i % 3]).box(Math.sin(i * 2.1) * 0.6, 0.17 + (i % 3) * 0.01, 0.1 + Math.cos(i * 1.7) * 0.16, 0.13, 0.008, 0.09);
    }, 'fountain');
    life.hold(...p, 1.4, 2.6, [[-0.9, -0.2, 0.45], [0, -0.2, 0.5], [0.9, -0.2, 0.45], [-0.5, 0.25, 0.25], [0.5, 0.25, 0.25]], a);
    return { x: p[0] + Math.sin(a), z: p[1] + Math.cos(a), y: world.height(...p), r: 4, look: a + Math.PI };
  },

  wreck(life, n) {
    const { world } = life;
    const p = life.spot(...n.at, 70, 2.6, ROUGH, { step: 0.7 });
    if (!p) return null;
    const a = 0.7;
    // Cars come later than the city: game/discover.js sets it on these bricks.
    world.wreck = { x: p[0], z: p[1], y: world.terrain(...p), heading: a };
    life.put(false, p[0], world.terrain(...p), p[1], a, (m, r) => {
      use(m, 'plain', 0xa8583a);
      for (const [x, z] of [[-0.7, 1.2], [0.7, 1.2], [-0.7, -1.25]]) m.box(x, 0.1, z, 0.3, 0.24, 0.24);
      for (let i = 0; i < 26; i++) { // thistles
        const [u, d] = [r(i) * 6.28, 0.95 + r(i + 30) * 0.8];
        const [x, z, h] = [Math.sin(u) * d * 0.95, Math.cos(u) * d * 1.9, 0.5 + r(i + 60) * 0.8];
        use(m, 'plain', 0x7f8a4a, 0.7 + r(i + 90) * 0.5);
        beam(m, [x, 0, z], [x + (r(i + 5) - 0.5) * 0.25, h, z], 0.02);
        m.sphere(x + (r(i + 5) - 0.5) * 0.25, h, z, 0.05, 5, 3).tint(0x9a5a9a).sphere(x + (r(i + 5) - 0.5) * 0.25, h + 0.05, z, 0.04, 5, 3);
        use(m, 'plain', 0x6f7d3f);
        for (const s of [-1, 1]) m.tri([x, h * 0.3, z], [x + s * 0.18, h * 0.45, z + 0.06], [x, h * 0.4, z]).tri([x, h * 0.4, z], [x + s * 0.18, h * 0.45, z + 0.06], [x, h * 0.3, z]);
      }
    }, 'wreck');
    life.hold(...p, 2.4, 1.4, [[0, -1.4, 0.8], [0, 0, 0.8], [0, 1.4, 0.8]], a);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4.5 };
  },

  mural(life, n) {
    const { world } = life;
    const ends = (x, z, a) => [-3.4, 0, 3.4].every((q) => life.free(x + Math.cos(a) * q, z - Math.sin(a) * q, 1, GREEN, { step: 0.45 }));
    let turn = 0;
    const p = life.spot(...n.at, 160, 1.2, GREEN, { step: 0.4 }, (x, z) => {
      const road = world.nearestRoad(x, z, (r) => r.cls !== 'service');
      if (!road || road.d > 26) return false;
      turn = Math.atan2(road.x - x, road.z - z);
      return ends(x, z, turn);
    });
    if (!p) return null;
    const y = Math.min(...[-4, 0, 4].map((q) => world.terrain(p[0] + Math.cos(turn) * q, p[1] - Math.sin(turn) * q)));
    life.put(true, p[0], y, p[1], turn, (m, r, sign) => {
      use(m, 'plain', 0xa9a396).box(0, 1.8, -0.12, 8.6, 4.4, 0.24, '-y').tint(0x8f897c).box(0, 4.03, -0.12, 8.8, 0.1, 0.4);
      for (const x of [-4.1, 4.1]) m.box(x, 1.9, -0.12, 0.4, 4.5, 0.4, '-y');
      sign('mural', 7.7, 3.27, 2.2, 0.01, 0);
    }, 'mural');
    const [sx, sz] = [Math.cos(turn), -Math.sin(turn)];
    world.solid.addSeg(p[0] - sx * 4.3, p[1] - sz * 4.3, p[0] + sx * 4.3, p[1] + sz * 4.3, y - 1, y + 4, 'life');
    for (const q of [-3.4, 0, 3.4]) life.ground.add(p[0] + sx * q, p[1] + sz * q, 1.2);
    const [x, z] = [p[0] + Math.sin(turn) * 3, p[1] + Math.cos(turn) * 3];
    return { x, z, y: world.height(x, z), r: 6, look: turn - 0.6 };
  },

  library(life, n) {
    const { world } = life;
    const p = life.spot(...n.at, 45, 2, GREEN, { step: 0.4 });
    if (!p) return null;
    const a = hash(77) * 6;
    const at = (s, d) => [p[0] + Math.cos(a) * s + Math.sin(a) * d, p[1] - Math.sin(a) * s + Math.cos(a) * d];
    for (const s of [-0.9, 0, 0.9]) life.put(false, ...tuple(at(s, -0.8), world.height(...p)), a, YARD.books, 'books');
    life.put(false, ...tuple(at(0, 0.9), world.height(...p)), a, (m) => {
      use(m, 'plain', 0xb5452f).box(-0.7, 0.3, 0, 0.75, 0.3, 0.7).box(-0.7, 0.65, -0.3, 0.75, 0.6, 0.14).tint(0xe0b23f).box(0.7, 0.3, 0, 0.75, 0.3, 0.7).box(0.7, 0.65, -0.3, 0.75, 0.6, 0.14);
      use(m, 'plain', 0x7a5a3a).box(0, 0.25, 0.1, 0.4, 0.5, 0.4);
    });
    life.hold(...p, 1.8, 1.2, [[-0.9, -0.8, 0.4], [0, -0.8, 0.4], [0.9, -0.8, 0.4], [-0.7, 0.9, 0.4], [0.7, 0.9, 0.4]], a);
    return { x: p[0], z: p[1], y: world.height(...p), r: 4 };
  },
};
const tuple = ([x, z], y) => [x, y, z];
function inside(b, x, z) {
  let odd = false;
  for (let i = 0, j = b.n - 1; i < b.n; j = i++) {
    const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}
