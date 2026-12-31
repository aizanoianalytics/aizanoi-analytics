/**
 * Steps and landings: a house on a slope keeps one floor level, so its doors and shops can lie well above the pavement.
 * Low ones get steps straight out, higher ones a railed landing along the wall with a flight at one end.
 */
import { G } from '../core/g.js';
import { M } from '../gfx/props.js';
import { Mesher } from '../gfx/mesher.js';
import { SURF } from './data.js';

const RISE = 0.17;
const TREAD = 0.29;
const DEEP = [1.35, 1.15, 0.95];
/** What must stay free in front of the steps. */
const PASS = 0.65;
const SKIRT = 3.6;
const HARD = new Set([SURF.asphalt, SURF.service, SURF.rail, SURF.pitch, SURF.track]);
const TONES = [[0.4, 0.38, 0.34], [0.48, 0.47, 0.45], [0.33, 0.32, 0.31], [0.45, 0.39, 0.31]];

/** Cells of 8 m with the things that may be in the way. */
class Grid {
  constructor() {
    this.cells = new Map();
  }
  add(item, x0, z0, x1 = x0, z1 = z0) {
    for (let i = Math.floor(x0 / 8); i <= Math.floor(x1 / 8); i++)
      for (let j = Math.floor(z0 / 8); j <= Math.floor(z1 / 8); j++) {
        const k = i * 65536 + j;
        const list = this.cells.get(k);
        if (list) list.push(item);
        else this.cells.set(k, [item]);
      }
  }
  some(x0, z0, x1, z1, fn) {
    for (let i = Math.floor(x0 / 8); i <= Math.floor(x1 / 8); i++)
      for (let j = Math.floor(z0 / 8); j <= Math.floor(z1 / 8); j++)
        for (const q of this.cells.get(i * 65536 + j) ?? []) if (fn(q)) return true;
    return false;
  }
}

const within = (b, x, z) => {
  let odd = false;
  for (let i = 0, j = b.n - 1; i < b.n; j = i++) {
    const [xi, zi, xj, zj] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
};

/** Openings side by side in one wall that share a landing. */
function runs(world, ground) {
  const walls = new Map();
  const put = (o) => {
    const [nx, nz] = [Math.sin(o.heading), Math.cos(o.heading)];
    // Along the wall: to the right when looking out of the house is minus x of its frame.
    const [tx, tz] = [nz, -nx];
    const s = o.x * tx + o.z * tz;
    const key = `${o.b.id}:${Math.round(o.heading * 50)}:${Math.round((o.x * nx + o.z * nz) * 4)}`;
    const g = [-0.35, 0, 0.35].map((k) => ground(o.x + tx * k * o.w + nx * 0.9, o.z + tz * k * o.w + nz * 0.9));
    const list = walls.get(key) ?? walls.set(key, []).get(key);
    list.push({ ...o, nx, nz, tx, tz, a: s - o.w / 2, e: s + o.w / 2, drop: o.y - Math.min(...g) });
  };
  for (const d of world.doors) put({ x: d.x, y: d.y, z: d.z, heading: d.heading, b: d.b, w: 1.7, door: true });
  for (const d of world.porches ?? []) put({ ...d, w: 2.8, door: true });
  for (const s of world.shops) put({ x: s.x, y: s.y, z: s.z, heading: s.heading, b: s.b, w: s.w, shop: s });
  const out = [];
  for (const list of walls.values()) {
    list.sort((p, q) => p.a - q.a);
    let run = null;
    for (const o of list) {
      if (o.drop < 0.2) {
        run = null;
        continue;
      }
      if (run && o.a - run.e < 1.4 && run.e - run.a < 22) {
        run.e = Math.max(run.e, o.e);
        run.drop = Math.max(run.drop, o.drop);
        run.list.push(o);
      } else out.push((run = { ...o, list: [o] }));
    }
  }
  for (const r of out) r.all = walls.get(`${r.b.id}:${Math.round(r.heading * 50)}:${Math.round((r.x * r.nx + r.z * r.nz) * 4)}`);
  return out;
}

/**
 * Where which steps go: `{x, z, y, heading, w, deep, steps: [[s, d, y, w, deep]…], rails: [[s0, d0, y0, s1, d1, y1]…], kind}`
 * with s along the wall from the middle of the landing and d away from it.
 */
export function planStoops(world) {
  const ground = (x, z) => world.height(x, z, world.terrain(x, z) + 0.3);
  const taken = new Grid();
  for (const [, p] of world.walls ?? [])
    for (let i = 2; i < p.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 0.5));
      for (let k = 0; k <= n; k++) {
        const [x, z] = [p[i - 2] + ((p[i] - p[i - 2]) * k) / n, p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / n];
        taken.add([x, z, 0.1], x, z);
      }
    }
  for (const [x, z] of world.lamps ?? []) taken.add([x, z, 0.25], x, z);
  for (const [x, z] of world.trees ?? []) taken.add([x, z, 0.3], x, z);
  const houses = new Grid();
  for (const b of world.buildings) {
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < b.n; i++) {
      [x0, x1] = [Math.min(x0, b.pts[i * 2]), Math.max(x1, b.pts[i * 2])];
      [z0, z1] = [Math.min(z0, b.pts[i * 2 + 1]), Math.max(z1, b.pts[i * 2 + 1])];
    }
    houses.add({ b, x0, z0, x1, z1 }, x0, z0, x1, z1);
  }
  const indoors = (x, z) => houses.some(x, z, x, z, (q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && within(q.b, x, z));
  const plan = [];
  for (const run of runs(world, ground)) {
    const { nx, nz, tx, tz, y } = run;
    const L = run.e - run.a;
    const mid = (run.a + run.e) / 2;
    const off = mid - (run.x * tx + run.z * tz);
    const [x, z] = [run.x + tx * off, run.z + tz * off];
    const at = (s, d) => [x + tx * s + nx * d, z + tz * s + nz * d];
    /** Is the strip s0..s1, d 0..deep free of roads, walls, trees, lamps and other steps, with a way past it? */
    const free = (s0, s1, deep) => {
      const step = (s1 - s0) / Math.max(1, Math.ceil((s1 - s0) / 0.6));
      for (let s = s0; s <= s1 + 0.01; s += step) {
        for (const d of [0.35, deep * 0.6, deep]) if (HARD.has(world.surface(...at(s, d)))) return false;
        if (indoors(...at(s, deep))) return false;
        // A single step may take the pavement's edge; anything deeper leaves room to walk by.
        if (deep < 0.5) continue;
        const past = at(s, deep + PASS);
        const k = world.surface(...past);
        if (k === SURF.asphalt || k === SURF.service || k === SURF.rail || indoors(...past)) return false;
      }
      const c = [at(s0, 0), at(s1, 0), at(s0, deep), at(s1, deep)];
      const [xs, zs] = [c.map((q) => q[0]), c.map((q) => q[1])];
      const [cs, cd] = [(s0 + s1) / 2, deep / 2];
      const [mx, mz] = at(cs, cd);
      return !taken.some(Math.min(...xs) - 1, Math.min(...zs) - 1, Math.max(...xs) + 1, Math.max(...zs) + 1, (q) => {
        const [dx, dz] = [q[0] - mx, q[1] - mz];
        return Math.abs(dx * tx + dz * tz) < (s1 - s0) / 2 + q[2] - 0.02 && Math.abs(dx * nx + dz * nz) < cd + q[2] - 0.02;
      });
    };
    const claim = (s0, s1, deep) => {
      for (let s = s0 + 0.2; s < s1; s += 0.4)
        for (let d = 0.2; d < deep; d += 0.4) {
          const [qx, qz] = at(s, d);
          taken.add([qx, qz, 0.2], qx, qz);
        }
    };
    const done = (more) => plan.push({ x, y, z, heading: run.heading, nx, nz, tx, tz, w: L, drop: run.drop, run, ...more });
    const lowest = (d, s, w) => Math.min(...[-0.45, -0.15, 0.15, 0.45].map((k) => ground(...at(s + k * w, d))));

    /** Steps straight out, w wide around s. */
    const front = (s, w, tops, more) => {
      for (const top of tops) {
        let n = 0;
        while (n < 8 && y - n * RISE > lowest(top + n * TREAD, s, w) + 0.2) n++;
        const deep = top + n * TREAD;
        if (!free(s - w / 2, s + w / 2, deep)) continue;
        const steps = [];
        for (let i = 0; i <= n; i++) steps.push([0, (i ? top + (i - 1) * TREAD : 0), y - i * RISE - 0.005, w, i ? TREAD : top]);
        claim(s - w / 2, s + w / 2, deep);
        done({ kind: 'front', deep, steps, rails: [], foot: null, ...more });
        return true;
      }
      return false;
    };
    let ok = run.drop < 1.1 && front(0, L, run.drop < 0.36 ? [0.5, 0.36] : [1, 0.7, 0.45, 0.3]);
    if (ok) continue;

    // A landing along the wall, down again at the end where the ground is higher.
    for (const deep of DEEP) {
      if (!free(-L / 2, L / 2, deep)) continue;
      const ends = [-1, 1].map((dir) => {
        for (let n = 0; n < 22; n++) {
          const s = L / 2 + (n + 0.5) * TREAD;
          if (y - (n + 1) * RISE <= ground(...at(dir * s, deep / 2)) + 0.06) return { dir, n };
        }
        return { dir, n: 99 };
      }).filter((q) => q.n < 22).sort((p, q) => p.n - q.n);
      const end = ends.find(({ dir, n }) => {
        const [s0, s1] = dir < 0 ? [-L / 2 - n * TREAD - 0.7, -L / 2] : [L / 2, L / 2 + n * TREAD + 0.7];
        if (n && !free(s0 + (dir < 0 ? 0.7 : 0), s1 - (dir > 0 ? 0.7 : 0), deep)) return false;
        const [fx, fz] = at(dir * (L / 2 + n * TREAD + 0.5), deep / 2);
        if (HARD.has(world.surface(fx, fz))) return false;
        // Never in front of another door or shop window of the same wall.
        return !run.all.some((o) => !run.list.includes(o) && o.a - mid < s1 && o.e - mid > s0);
      });
      if (!end) continue;
      const { dir, n } = end;
      const steps = [[0, 0, y - 0.005, L, deep]];
      for (let i = 1; i <= n; i++) steps.push([dir * (L / 2 + (i - 0.5) * TREAD), 0, y - i * RISE, TREAD, deep]);
      const rails = [];
      const [far, foot] = [dir * (L / 2), dir * (L / 2 + n * TREAD)];
      rails.push([-far, deep, y, far, deep, y]);
      if (y - ground(...at(-far - dir * 0.4, deep / 2)) > 0.4) rails.push([-far, 0.04, y, -far, deep, y]);
      if (n > 2) rails.push([far, deep, y, foot, deep, y - n * RISE]);
      claim(Math.min(-far, foot), Math.max(-far, foot), deep);
      done({ kind: 'side', dir, deep, steps, rails, foot: [foot + dir * 0.5, deep / 2] });
      ok = true;
      break;
    }
    if (ok) continue;
    // Something stands in the way: then each door has a few steps of its own.
    const left = run.list.filter((o) => {
      if (o.drop > 1.1 || (o.door && run.list.length === 1)) return true;
      const s = (o.a + o.e) / 2 + (o.shop?.door ?? 0) - mid;
      const list = [o];
      return ![Math.min(o.w, 2), Math.min(o.w, 1.4), 1.1].some((w) => {
        const [px, pz] = at(s, 0);
        return front(s, w, [0.5, 0.36, 0.24], { x: px, z: pz, w, drop: o.drop, run: { ...run, list } });
      });
    });
    if (left.length) done({ kind: 'none', deep: 0, steps: [], rails: [], foot: null, run: { ...run, list: left } });
  }
  return plan;
}

const use = (m, kind, hex) => {
  m.data = M[kind];
  return m.tint(hex);
};

function shapes(F) {
  const { plain } = G.mats;
  const kind = (name, far, draw, cast = true) => {
    const m = new Mesher({ extra: true });
    draw(m);
    F.define(name, [{ geometry: m.build(), material: plain, far, cast }]);
  };
  // One step or landing, a metre by a metre: slab with a nosing over its rendered body. Its top is y = 0, its back z = 0.
  kind('stoop_step', 130, (m) => {
    use(m, 'paint', 0xffffff).box(0, -0.0275, 0.5, 1, 0.055, 1, '-y-z');
    m.tint(0xc8c8c8).box(0, -0.055 - SKIRT / 2, 0.485, 0.985, SKIRT, 0.97, '-y+y-z');
  });
  // A metre of railing between its posts, along x.
  kind('stoop_rail', 90, (m) => {
    use(m, 'paint', 0xffffff);
    m.box(0, 0.94, 0, 1.03, 0.045, 0.045);
    m.box(0, 0.12, 0, 1, 0.025, 0.025);
    for (let i = 0; i < 8; i++) m.box(-0.4375 + i * 0.125, 0.53, 0, 0.014, 0.8, 0.014, '-y+y');
  });
  kind('stoop_bar', 90, (m) => {
    use(m, 'paint', 0xffffff);
    m.box(0, 0, 0, 1, 0.04, 0.04);
  });
  kind('stoop_post', 90, (m) => {
    use(m, 'paint', 0xffffff).box(0, 0.47, 0, 0.045, 0.96, 0.045, '-y');
  });
  // An entrance at street level where stairs find no room: the door, and glass above it up to the old one. Its foot is y = 0.
  kind('stoop_entry', 120, (m) => {
    use(m, 'plain', 0xb9b5ab);
    for (const s of [-1, 1]) m.box(s * 0.95, 1.1, 0.07, 0.2, 3.2, 0.2, '-y-z');
    m.box(0, 2.3, 0.07, 1.7, 0.16, 0.2, '-x+x-z');
    use(m, 'paint', 0xffffff);
    for (const s of [-0.81, 0, 0.81]) m.box(s, 1.1, 0.08, 0.08, 2.24, 0.08, '-y+y-z');
    m.box(0, 0.12, 0.08, 1.6, 0.24, 0.07, '-x+x-z');
    m.box(0, 1.02, 0.08, 1.6, 0.06, 0.08, '-x+x-z');
    use(m, 'glass', 0x2c373c).quad([-0.8, 0.2, 0.06], [0.8, 0.2, 0.06], [0.8, 2.22, 0.06], [-0.8, 2.22, 0.06]);
    use(m, 'steel', 0xc4c8ca).box(0.12, 1.15, 0.16, 0.03, 0.5, 0.03);
    use(m, 'plain', 0x9b978e).box(0, 2.46, 0.4, 2.3, 0.1, 0.82, '-z');
    m.box(0, -0.2, 0.22, 1.9, 0.44, 0.44, '-y-z');
  });
  // A metre of the glazed shaft above it.
  kind('stoop_shaft', 120, (m) => {
    use(m, 'plain', 0xb9b5ab);
    for (const s of [-1, 1]) m.box(s * 0.95, 0.5, 0.07, 0.2, 1, 0.2, '-y-z');
    use(m, 'paint', 0xffffff);
    for (const s of [-0.81, 0, 0.81]) m.box(s, 0.5, 0.08, 0.06, 1, 0.06, '-y+y-z');
    m.box(0, 0.03, 0.08, 1.6, 0.06, 0.06, '-x+x-z');
    use(m, 'glass', 0x44535a).quad([-0.8, 0, 0.055], [0.8, 0, 0.055], [0.8, 1, 0.055], [-0.8, 1, 0.055]);
  });
  // Under the roller shutters of a workshop, a metre wide: a ramp one deep and one high …
  kind('stoop_ramp', 160, (m) => {
    use(m, 'plain', 0x8f8c85).quad([-0.5, -1, 1], [0.5, -1, 1], [0.5, 0, 0], [-0.5, 0, 0]);
    m.tint(0x7a776f);
    m.tri([-0.5, -1, 0], [-0.5, -1, 1], [-0.5, 0, 0]);
    m.tri([0.5, -1, 1], [0.5, -1, 0], [0.5, 0, 0]);
  });
  // … or the edge of a loading dock with its rubber buffers.
  kind('stoop_dock', 160, (m) => {
    use(m, 'plain', 0x8f8c85).box(0, -0.1, 0.17, 1, 0.2, 0.34, '-z');
    for (let i = 0; i < 6; i++) m.tint(i % 2 ? 0x1c1c1c : 0xd8a514).box(-0.4167 + i / 6, -0.1, 0.345, 1 / 6, 0.14, 0.012, '-z');
    m.tint(0x17181a);
    for (const s of [-0.36, 0.36]) m.box(s, -0.42, 0.13, 0.09, 0.42, 0.26, '-z');
  });
}

const IRON = [[0.03, 0.03, 0.032], [0.05, 0.1, 0.07], [0.22, 0.22, 0.22], [0.16, 0.05, 0.03]];

export function buildStoops(world) {
  const F = G.field;
  shapes(F);
  const plan = world.facades?.steps ?? planStoops(world);
  gates(world, F);
  const spots = new Grid();
  /** Does a thing of radius r standing here touch any steps? */
  world.stoopAt = (x, z, r = 0) => spots.some(x - r, z - r, x + r, z + r, (f) => {
    const s = (x - f.x) * f.tx + (z - f.z) * f.tz;
    const d = (x - f.x) * f.nx + (z - f.z) * f.nz;
    return d < f.deep + r && d > -1 && s > f.s0 - r && s < f.s1 + r;
  });
  for (const d of world.doors) {
    if (!d.sunk) continue;
    const seed = (d.b.seed ?? d.b.id) | 0;
    F.add('stoop_entry', d.x, d.y + 0.02, d.z, d.heading, 1, 1, 1, IRON[Math.abs(seed >> 2) % IRON.length]);
  }
  // By the place of the door or shop they lead to.
  world.stoops = new Map();
  for (const p of plan) {
    const { x, y, z, heading, tx, tz, nx, nz } = p;
    const seed = (p.run.b.seed ?? p.run.b.id) | 0;
    const tone = TONES[Math.abs(seed) % TONES.length];
    const iron = IRON[Math.abs(seed >> 2) % IRON.length];
    const at = (s, d) => [x + tx * s + nx * d, z + tz * s + nz * d];
    for (const o of p.run.list) world.stoops.set(`${o.x},${o.z}`, p);
    if (p.kind === 'none') {
      for (const o of p.run.list) if (o.door) entry(world, F, o, iron);
      continue;
    }
    for (const [s, d, top, w, deep] of p.steps) {
      const [sx, sz] = at(s, d - 0.02);
      F.add('stoop_step', sx, top, sz, heading, w, 1, deep + 0.02, tone);
    }
    const [low, flat] = [p.steps.filter((q) => q[2] < y - 0.1), p.steps[0]];
    const box = p.steps.flatMap(([s, d, , w, deep]) => [at(s - w / 2, d), at(s + w / 2, d), at(s - w / 2, d + deep), at(s + w / 2, d + deep)]);
    const [xs, zs] = [box.map((q) => q[0]), box.map((q) => q[1])];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    spots.add({ x, z, tx, tz, nx, nz, deep: p.deep, s0: Math.min(...p.steps.map((q) => q[0] - q[3] / 2)), s1: Math.max(...p.steps.map((q) => q[0] + q[3] / 2)) }, x0, z0, x1, z1);
    (world.floors ??= []).push({
      x0, x1, z0, z1,
      at(qx, qz) {
        const s = (qx - x) * tx + (qz - z) * tz;
        const d = (qx - x) * nx + (qz - z) * nz;
        if (d < -0.05) return null;
        const on = ([a, b, , w, deep]) => Math.abs(s - a) <= w / 2 && d >= b - 0.05 && d <= b + deep;
        return on(flat) ? flat[2] : low.find(on)?.[2] ?? null;
      },
    });
    // The flanks of high steps.
    if (p.kind === 'front' && p.drop > 0.6)
      for (const s of [-p.w / 2, p.w / 2]) {
        const [[ax, az], [bx, bz]] = [at(s, 0.1), at(s, flat[4])];
        world.solid.addSeg(ax, az, bx, bz, y - SKIRT, y - 0.05, 'stoop');
      }
    for (const [s0, d0, y0, s1, d1, y1] of p.rails) {
      const long = Math.hypot(s1 - s0, d1 - d0);
      if (long < 0.2) continue;
      const inset = d0 === d1 ? 0.05 : 0;
      const [ax, az] = at(s0 - (d0 === d1 ? 0 : Math.sign(s0) * 0.05), d0 - inset);
      const [bx, bz] = at(s1 - (d0 === d1 ? 0 : Math.sign(s1) * 0.05), d1 - inset);
      const turn = Math.atan2(-(bz - az), bx - ax);
      const n = Math.max(1, Math.round(long / (y0 === y1 ? 1 : 1.2)));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const [px, pz, py] = [ax + (bx - ax) * t, az + (bz - az) * t, y0 + (y1 - y0) * t];
        F.add('stoop_post', px, py, pz, turn, 1, 1, 1, iron);
        if (i < n && y0 === y1) F.add('stoop_rail', ax + ((bx - ax) * (i + 0.5)) / n, y0, az + ((bz - az) * (i + 0.5)) / n, turn, long / n, 1, 1, iron);
      }
      if (y0 !== y1) {
        const [cx, cz, cy] = [(ax + bx) / 2, (az + bz) / 2, (y0 + y1) / 2];
        const slope = Math.hypot(long, y1 - y0);
        for (const up of [0.94, 0.5, 0.2]) F.add('stoop_bar', cx, cy + up, cz, turn, slope, 1, 1, iron, 0, Math.atan2(y1 - y0, long));
      }
      world.solid.addSeg(ax, az, bx, bz, Math.min(y0, y1) - SKIRT, Math.min(y0, y1) + 0.95, 'stoop');
    }
  }
}

/** The workshops' shutters: a ramp for the forklift, a dock where the floor is as high as a lorry's bed. */
function gates(world, F) {
  for (const g of world.gates) {
    if (g.drop < 0.2) continue;
    const [nx, nz] = [Math.sin(g.heading), Math.cos(g.heading)];
    const w = Math.min(g.w, 4.4) - 0.1;
    if (g.drop > 0.75) {
      F.add('stoop_dock', g.x, g.y, g.z, g.heading, w, 1, 1);
      continue;
    }
    // As flat as the pavement leaves room for.
    let [deep, drop] = [0, 0];
    for (const long of [5, 3.6, 2.6]) {
      deep = Math.min(3.2, Math.max(0.9, g.drop * long));
      const [x, z] = [g.x + nx * deep, g.z + nz * deep];
      drop = HARD.has(world.surface(x, z)) ? 0 : g.y - world.height(x, z, world.terrain(g.x, g.z) + 0.3) + 0.02;
      if (drop) break;
    }
    if (drop < 0.05 || drop > 1) continue;
    F.add('stoop_ramp', g.x, g.y, g.z, g.heading, w, drop, deep);
    const c = [-w / 2, w / 2].flatMap((s) => [0, deep].map((d) => [g.x + nz * s + nx * d, g.z - nx * s + nz * d]));
    const [xs, zs] = [c.map((q) => q[0]), c.map((q) => q[1])];
    (world.floors ??= []).push({
      x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs),
      at(x, z) {
        const [dx, dz] = [x - g.x, z - g.z];
        const d = dx * nx + dz * nz;
        return d < -0.05 || d > deep || Math.abs(dx * nz - dz * nx) > w / 2 ? null : g.y - (drop * d) / deep;
      },
    });
  }
}

/** No room for stairs: the entrance goes down to the street instead. */
function entry(world, F, o, iron) {
  const g = Math.min(...[-0.8, 0, 0.8].map((s) => {
    const [x, z] = [o.x + o.tx * s + o.nx * 0.5, o.z + o.tz * s + o.nz * 0.5];
    return world.height(x, z, world.terrain(x, z) + 0.3);
  })) + 0.02;
  F.add('stoop_entry', o.x, g, o.z, o.heading, 1, 1, 1, iron);
  F.add('stoop_shaft', o.x, g + 2.5, o.z, o.heading, 1, o.drop, 1, iron);
}
