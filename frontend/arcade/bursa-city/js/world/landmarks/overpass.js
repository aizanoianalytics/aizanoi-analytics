/** Station hall on columns above the tracks, with a covered flight of stairs down to the platform on either side. */
import { use, face, bar, quadOut, stripFloor } from './kit.js';

/** Half the length of the hall along the platform, and the run of its stairs. */
export const WELL = 12;
export const STAIR = 11.4;
const SIDE = 9;
const DECK = 7.4;
const HIGH = 3.3;
const FLIGHT = 1.7;
const DOOR = 1.7;
const TEAL = 0x1f8a86;
const LAMP = (m) => {
  use(m, 'lamp', 0xfff2cf);
  m.data = [0, 0.4, 0, 1];
  m.color = [1, 0.92, 0.76];
};

export function overpass(world, k, mats, f, st) {
  const y = world.terrain(...f.along(0)) + DECK;
  const inside = (x, z, margin = 0) => {
    const dx = x - f.cx, dz = z - f.cz;
    return Math.abs(dx * f.hx + dz * f.hz) < WELL + margin && Math.abs(dx * f.nx + dz * f.nz) < SIDE + margin;
  };
  const gates = doors(world, f, inside);
  shell(world, k, f, y, gates);
  columns(world, k, f, y);
  for (const end of [-1, 1]) flight(world, k, f, y, end);
  fittings(world, k, mats, f, st, y);
  const up = (o, lat = 0) => {
    const [x, z] = f.along(o, lat);
    return [x, y, z];
  };
  return {
    y, inside,
    /** Ties the bridge that runs through the hall to the stairs and records where it reaches the street. */
    join(walk, landings) {
      const mid = walk.reduce((b, p) => (Math.hypot(p[0] - f.cx, p[2] - f.cz) < Math.hypot(b[0] - f.cx, b[2] - f.cz) ? p : b));
      for (const end of [-1, 1])
        for (const side of [-1, 1]) {
          const foot = end * (WELL + STAIR), low = (o, lat) => {
            const [x, z] = f.along(o, lat);
            return [x, f.y(o), z];
          };
          // Through the middle of the turnstiles at 7.4, not across their corner.
          world.walks.push([low(0, side * 2), low(end * (WELL - 2), side * 2.7), low(foot + end, side * 2.4), low(foot + end, 0), low(foot, 0), up(end * WELL), up(end * 9.2), up(end * 5.4), mid]);
        }
      const station = world.stations.find((s) => s.id === st.id);
      station.stairs = landings;
      station.accesses = landings.length;
    },
  };
}

/** Where the footbridges come in through the long sides, as positions along the hall. */
function doors(world, f, inside) {
  const out = { 1: null, [-1]: null };
  for (const [, flat] of world.footbridges ?? [])
    for (let i = 2; i < flat.length; i += 2) {
      const a = [flat[i - 2], flat[i - 1]], b = [flat[i], flat[i + 1]];
      for (let q = 0; q < 200; q++) {
        const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const p = at(q / 200), r = at((q + 1) / 200);
        if (inside(...p) === inside(...r)) continue;
        const lat = (p[0] - f.cx) * f.nx + (p[1] - f.cz) * f.nz;
        if (Math.abs(lat) > SIDE - 0.5) out[Math.sign(lat)] = (p[0] - f.cx) * f.hx + (p[1] - f.cz) * f.hz;
      }
    }
  return out;
}

function shell(world, k, f, y, gates) {
  const m = k.plain();
  const [cx, cz] = f.along(0);
  stripFloor(world, ...f.along(-WELL), ...f.along(WELL), y, y, SIDE * 2);
  m.at(cx, y, cz, f.heading, () => {
    use(m, 'plain', 0x9d9b95, 0.95);
    m.box(0, -0.19, 0, SIDE * 2, 0.38, WELL * 2, '+y');
    use(m, 'plain', 0xb9b5aa, 0.85);
    m.box(0, -0.02, 0, SIDE * 2, 0.04, WELL * 2, '-y');
    use(m, 'steel', 0x6d7477, 0.85);
    for (const z of [-9, -3, 3, 9]) m.box(0, -0.52, z, SIDE * 2, 0.28, 0.3);
    // Dark metal roof with the white ribs that cross over the middle, and white beams along the sides.
    use(m, 'steel', 0x4a5358, 0.8);
    m.box(0, HIGH + 0.16, 0, SIDE * 2 + 1.4, 0.22, WELL * 2 + 1.2);
    use(m, 'plain', 0xe6e7e4, 0.95);
    for (const s of [-1, 1]) m.box(s * (SIDE + 0.4), HIGH + 0.2, 0, 0.7, 0.6, WELL * 2 + 1.4);
    for (const s of [-1, 1]) m.box(0, HIGH + 0.2, s * (WELL + 0.4), SIDE * 2 + 1.4, 0.5, 0.4);
    m.box(0, HIGH + 0.42, 0, 1.5, 0.34, WELL * 2);
    m.box(0, HIGH + 0.42, 0, SIDE * 2, 0.34, 1.5);
    // Ribbed ceiling between the cross beams, with rails of lamps along the hall.
    use(m, 'steel', 0xe2e4e1, 0.9);
    for (let z = -WELL; z <= WELL + 0.01; z += WELL / 3) m.box(0, HIGH - 0.06, z, SIDE * 2, 0.2, 0.16);
    for (const x of [-5.6, 0, 5.6]) {
      use(m, 'steel', 0xb9bfc0, 0.9);
      m.box(x, HIGH - 0.2, 0, 0.16, 0.07, WELL * 2 - 0.6);
      LAMP(m);
      for (let z = -WELL + 1.2; z < WELL - 1; z += 1.7) m.box(x, HIGH - 0.26, z, 0.14, 0.06, 1.48, '+y');
    }
  });
  const n = k.sheet();
  n.at(cx, y, cz, f.heading, () => {
    use(n, 'plain', 0xd2d1ca, 0.95);
    n.quad([-SIDE, HIGH, WELL], [-SIDE, HIGH, -WELL], [SIDE, HIGH, -WELL], [SIDE, HIGH, WELL], WELL * 2, 1);
  });
  k.plain();
  // Walls: a panel up to the waist, posts and an open band under the roof.
  const wall = (a, b, gap, half) => {
    const [ax, az] = a, [bx, bz] = b;
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    const runs = gap === null ? [[0, L]] : [[0, gap - half], [gap + half, L]];
    for (const [s0, s1] of runs) {
      if (s1 - s0 < 0.2) continue;
      const p = (s, h) => [ax + ux * s, y + h, az + uz * s];
      use(m, 'plain', 0xdadbd7, 0.9);
      bar(m, p(s0, 0.52), p(s1, 0.52), 0.12, 1.04);
      use(m, 'steel', TEAL, 0.9);
      bar(m, p(s0, 1.1), p(s1, 1.1), 0.16, 0.1);
      use(m, 'steel', 0xc3c9ca, 0.9);
      bar(m, p(s0, 2.62), p(s1, 2.62), 0.07, 0.07);
      const n = Math.max(1, Math.round((s1 - s0) / 2));
      for (let i = 0; i <= n; i++) {
        const [x, , z] = p(s0 + ((s1 - s0) * i) / n, 0);
        m.box(x, y + HIGH / 2, z, 0.1, HIGH, 0.1, '-y');
      }
      world.solid.addSeg(...[p(s0, 0), p(s1, 0)].flatMap(([x, , z]) => [x, z]), y - 0.6, y + 2.6, 'hall');
    }
  };
  for (const s of [-1, 1]) {
    wall(f.along(-WELL, s * SIDE), f.along(WELL, s * SIDE), gates[s] === null ? null : gates[s] + WELL, DOOR);
    wall(f.along(s * WELL, -SIDE), f.along(s * WELL, SIDE), SIDE, FLIGHT);
  }
}

function columns(world, k, f, y) {
  const m = k.plain();
  const clearCol = (x, z, r) => {
    for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      if ([0, 2].includes(world.surface(x + ox, z + oz))) return false;
    }
    return true;
  };
  const post = (o, lat, r) => {
    const [x, z] = f.along(o, lat);
    if (!clearCol(x, z, r + 0.08)) return;
    const foot = world.terrain(x, z) - 0.4;
    use(m, 'plain', 0xb1aea6, 0.95);
    m.tube(x, foot, z, r, r, y - 0.6 - foot, 14, false);
    world.solid.addPost(x, z, r, foot, y - 0.6, 'column');
  };
  for (const o of [-9, -3, 3, 9]) {
    post(o, 0, 0.36);
    for (const s of [-1, 1]) {
      // As far out as the verge between track and carriageway allows, keeping column edge clear of asphalt.
      const lat = [SIDE - 0.4, 8, 7.5, 7.0, 6.5].find((l) => clearCol(...f.along(o, s * l), 0.42) && f.gap(o, s) + 1.9 < l);
      if (lat) post(o, s * lat, 0.34);
    }
  }
}

function flight(world, k, f, y, end) {
  const m = k.plain();
  const foot = end * (WELL + STAIR), low = f.y(foot);
  const steps = Math.round((y - low) / 0.165);
  const at = (t, lat, h) => {
    const [x, z] = f.along(end * (WELL + STAIR * t), lat);
    return [x, y + (low - y) * t + h, z];
  };
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps, [x, , z] = at(t, 0, 0);
    const top = y - ((y - low) * (i + 1)) / steps;
    use(m, 'plain', i % 2 ? 0xaeaaa0 : 0xa8a49a, 0.95);
    m.at(x, top - 0.16, z, f.heading, () => m.box(0, 0, 0, FLIGHT * 2, 0.32, STAIR / steps + 0.04));
  }
  stripFloor(world, ...f.along(end * WELL), ...f.along(foot), y, low, FLIGHT * 2);
  for (const s of [-1, 1]) {
    const lat = s * (FLIGHT + 0.06);
    use(m, 'plain', 0xdadbd7, 0.9);
    quadOut(m, at(0, lat, -0.45), at(1, lat, -0.45), at(1, lat, 1), at(0, lat, 1), f.nx * s, 0, f.nz * s);
    quadOut(m, at(0, lat, -0.45), at(1, lat, -0.45), at(1, lat, 1), at(0, lat, 1), -f.nx * s, 0, -f.nz * s);
    use(m, 'steel', TEAL, 0.9);
    bar(m, at(0, lat, 1.04), at(1, lat, 1.04), 0.09, 0.08);
    // Brushed stainless escalator side balustrade + black handrail & green entry lamp at platform foot.
    use(m, 'steel', 0xc9cfd1, 0.82);
    bar(m, at(0.06, s * (FLIGHT - 0.22), 0.88), at(0.96, s * (FLIGHT - 0.22), 0.88), 0.07, 0.14);
    use(m, 'iron', 0x1e2224, 0.9);
    bar(m, at(0.06, s * (FLIGHT - 0.22), 0.98), at(0.96, s * (FLIGHT - 0.22), 0.98), 0.06, 0.05);
    m.data = [0, 0.3, 0, 1];
    m.color = [0.22, 0.95, 0.44];
    const ef = at(0.98, s * (FLIGHT - 0.22), 0.52);
    m.box(ef[0], ef[1], ef[2], 0.1, 0.12, 0.1);
    use(m, 'steel', 0xc3c9ca, 0.9);
    for (const t of [0.02, 0.26, 0.5, 0.74, 0.98]) bar(m, at(t, lat, -0.3), at(t, lat, 2.7), 0.09, 0.09);
    const a = at(0, lat, 0), b = at(1, lat, 0);
    // Two heights, so that nobody bumps into the upper half from under the hall.
    const c = at(0.5, lat, 0);
    world.solid.addSeg(a[0], a[2], c[0], c[2], low - 0.5, y + 1.1, 'hall');
    world.solid.addSeg(c[0], c[2], b[0], b[2], low - 0.5, c[1] + 1.1, 'hall');
  }
  const a = at(0, -FLIGHT, 0), b = at(0, FLIGHT, 0);
  world.solid.addSeg(a[0], a[2], b[0], b[2], low - 0.5, y - 0.7, 'hall');
  // White sheet roof on the slope.
  for (const [h, n] of [[2.86, 1], [2.72, -1]]) {
    use(m, 'steel', n > 0 ? 0xe2e4e2 : 0xc6c9c7, 0.95);
    quadOut(m, at(-0.03, -FLIGHT - 0.4, h), at(1.06, -FLIGHT - 0.4, h), at(1.06, FLIGHT + 0.4, h), at(-0.03, FLIGHT + 0.4, h), 0, n, 0);
  }
  use(m, 'plain', 0xf0f1ee, 0.95);
  for (const s of [-1, 1]) bar(m, at(-0.03, s * (FLIGHT + 0.4), 2.79), at(1.06, s * (FLIGHT + 0.4), 2.79), 0.08, 0.24);
  LAMP(m);
  for (const t of [0.2, 0.5, 0.8]) bar(m, at(t - 0.05, 0, 2.66), at(t + 0.05, 0, 2.66), 0.2, 0.05);
}

/** Gate line, ticket machines, benches and the name on both long sides. */
function fittings(world, k, mats, f, st, y) {
  const m = k.plain();
  const [cx, cz] = f.along(0);
  // Tickets are sold and read at these posts, so their tags and heights are those of the street-level halls.
  const post = (o, lat, r, h, tag = 'gate') => world.solid.addPost(...f.along(o, lat), r, y - 0.5, y + h, tag);
  m.at(cx, y, cz, f.heading, () => {
    for (const s of [-1, 1]) {
      // Gates before each flight of stairs; the wide one stands open.
      for (const x of [-3.6, -2.7, -1.8, 1.8, 2.7, 3.6]) {
        use(m, 'steel', 0xb9bfc1, 0.9);
        m.box(x, 0.5, s * 7.4, 0.2, 1, 1.3);
        use(m, 'lamp', 0x5fe08a);
        m.data = [0, 0.4, 0, 0.8];
        m.color = [0.35, 0.95, 0.5];
        m.box(x, 1.02, s * 6.95, 0.12, 0.03, 0.12);
      }
      use(m, 'steel', TEAL, 0.9);
      for (const x of [-6.2, 6.2]) {
        m.box(x, 0.98, s * 7.4, 5, 0.06, 0.06);
        m.box(x, 0.5, s * 7.4, 5, 0.06, 0.06);
      }
    }
    for (const x of [-7, 7]) {
      use(m, 'steel', 0xb4babc, 0.85);
      m.box(x, 0.45, 0, 0.5, 0.06, 3);
      use(m, 'iron', 0x3a4042);
      for (const z of [-1.2, 1.2]) m.box(x, 0.22, z, 0.4, 0.44, 0.08);
    }
    for (const x of [-8.3, 8.3]) for (const z of [-4.6, 4.6]) {
      use(m, 'plain', 0x16509e, 0.9);
      m.box(x, 0.9, z, 0.7, 1.8, 0.9);
      use(m, 'lamp', 0x67d7ff);
      m.data = [0, 0.2, 0, 0.6];
      m.color = [0.45, 0.85, 1];
      m.box(x - Math.sign(x) * 0.36, 1.3, z, 0.03, 0.34, 0.5);
    }
  });
  for (const s of [-1, 1]) {
    for (const lat of [-3.6, -2.7, -1.8, 1.8, 2.7, 3.6]) post(s * 7.4, lat, 0.42, 1.9, 'turnstile');
    for (const e of [-1, 1]) world.solid.addSeg(...f.along(s * 7.4, e * 3.7), ...f.along(s * 7.4, e * 8.7), y - 0.5, y + 1, 'gate');
    post(s * 0.8, 7, 0.4, 0.5);
    post(s * 0.8, -7, 0.4, 0.5);
    for (const o of [-4.6, 4.6]) post(o, s * 8.3, 0.5, 1.15, 'card');
  }
  const n = k.map();
  const sign = (o, lat, turn, w, h, up, key, back) => {
    const [x, z] = f.along(o, lat);
    n.at(x, y, z, f.heading + turn, () => face(n, w, h, up, 0.05, mats.uv(key), back));
  };
  for (const s of [-1, 1]) {
    sign(-6, s * (SIDE + 0.72), (s * Math.PI) / 2, 5.6, 1.4, HIGH + 0.75, st.label, true);
    sign(s * 7.4, 0, s > 0 ? Math.PI : 0, 3, 0.75, 2.75, st.label, true);
    sign(s * 4.6, 7.9, -Math.PI / 2, 1.5, 0.38, 2.15, 'bilet', false);
    sign(s * 4.6, -7.9, Math.PI / 2, 1.5, 0.38, 2.15, 'bilet', false);
  }
  k.plain();
}
