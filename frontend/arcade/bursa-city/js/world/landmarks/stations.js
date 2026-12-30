/** BursaRay stations: island platforms between two running lines, their canopies, ways out and ticket halls. */
import { clamp } from '../../core/g.js';
import { Kit, use, face, rod, bar, quadOut, stripFloor, findSpot, freeWalk, insideBuilding, solidBlocked } from './kit.js';
import { at, nearest } from './tracks.js';
import { onLineMap } from './boards.js';
import { STAIR, WELL, overpass } from './overpass.js';

export const STATIONS = [
  { id: 'station_ata', name: 'Ataevler / 23 Nisan', x: -816, z: 882.9, label: 'st_ata', lines: [0, 1], over: true },
  { id: 'station_kuc', name: 'Küçük Sanayi', x: -1583, z: 943, label: 'st_kuc', lines: [0, 1] },
  { id: 'station_bes', name: 'Beşevler / Barış', x: 564.9, z: 832.4, label: 'st_bes', lines: [0, 1] },
  { id: 'station_fsm', name: 'Fatih Sultan Mehmet', x: 1359.7, z: 999.1, label: 'st_fsm', lines: [0, 1] },
  { id: 'station_nil', name: 'Nilüfer', x: 2434.1, z: 959.9, label: 'st_nil', lines: [0, 1] },
  { id: 'station_bag', name: 'Bağlarbaşı', x: 2297.4, z: -964.4, label: 'st_bag', lines: [2, 3] },
  { id: 'station_ihs', name: 'İhsaniye', x: 2924.6, z: -287.4, label: 'st_ihs', lines: [2, 3] },
  { id: 'station_kar', name: 'Karaman', x: 3492.3, z: 437.5, label: 'st_kar', lines: [2, 3] },
];

const TOWARD = ['to_kestel', 'to_uni', 'to_araba', 'to_emek'];
const HALF = 60;
const WHOLE = [0, 0, 1, 1];
const RAMP = 8.2;
const TEAL = 0x1f8a86;
/** Where the stairs of a hall over the tracks come down, the platform is clear of everything else. */
const clear = (st, o) => !st.over || Math.abs(o) < WELL - 1 || Math.abs(o) > WELL + STAIR + 2;
const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);
const LAMP = (m) => {
  use(m, 'lamp', 0xfff2cf);
  m.data = [0, 0.4, 0, 1];
  m.color = [1, 0.92, 0.76];
};

/** Straight axis through the middle of both lines, with the free width on either side. */
function layout(world, st) {
  const [east, west] = st.lines.map((i) => world.tracks[i]);
  const s = nearest(east, st.x, st.z).s;
  const mids = [];
  for (let o = -HALF; o <= HALF; o += 15) {
    const p = at(east, s + o), q = at(west, nearest(west, p.x, p.z).s);
    mids.push([(p.x + q.x) / 2, (p.z + q.z) / 2]);
  }
  const a = mids[0], b = mids[mids.length - 1];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const hx = (b[0] - a[0]) / L, hz = (b[1] - a[1]) / L;
  const cx = mids.reduce((t, p) => t + p[0], 0) / mids.length, cz = mids.reduce((t, p) => t + p[1], 0) / mids.length;
  const nx = hz, nz = -hx;
  const e = at(east, nearest(east, cx, cz).s);
  const turn = Math.sign(hz * nx - hx * nz);
  const eastSide = Math.sign((e.x - cx) * nx + (e.z - cz) * nz) || 1;
  const along = (o, lat = 0) => [cx + hx * o + nx * lat, cz + hz * o + nz * lat];
  const y = (o) => world.terrain(...along(o)) + 1.25;
  const gap = (o, side) => nearest(side === eastSide ? east : west, ...along(o)).d;
  const half = (o, side) => clamp(gap(o, side) - 1.42, 2.7, 4.4);
  return { east, west, turn, hx, hz, nx, nz, cx, cz, eastSide, along, y, gap, half, heading: Math.atan2(hx, hz) };
}

export function buildStations(world, mats, parent) {
  world.stations = [];
  world.walks = [];
  for (const st of STATIONS) {
    const k = new Kit(st.id);
    const f = layout(world, st);
    deck(world, k, f);
    canopy(world, k, f, st);
    furniture(world, k, mats, f, st);
    if (st.over) {
      for (const end of [-1, 1]) for (const s of [-1, 1]) fence(world, k, f, end, s, 0);
      world.hall = overpass(world, k, mats, f, st);
    }
    const stairs = st.over ? [] : [-1, 1].flatMap((end) => wayOut(world, k, mats, f, end));
    if (!st.over) hall(world, k, mats, f, stairs);
    corridorFence(world, k, f);
    stationTotem(world, k, mats, f, stairs, st);
    k.flush(parent, mats, { range: 520 });
    const side = (s, i) => {
      const [x, z] = f.along(0, s * 2);
      return { x, z, heading: f.heading, y: f.y(0), length: HALF * 2, toward: world.tracks[st.lines[i]].toward };
    };
    world.stations.push({
      id: st.id, name: st.name, x: f.cx, z: f.cz, heading: f.heading,
      platforms: [side(f.eastSide, 0), side(-f.eastSide, 1)],
      stops: st.lines.map((track) => ({ track, s: nearest(world.tracks[track], f.cx, f.cz).s })),
      stairs, accesses: stairs.length, along: f.along, half: f.half,
    });
  }
}

function deck(world, k, f) {
  const m = k.plain();
  const { nx, nz, hx, hz } = f;
  for (let o = -HALF; o < HALF; o += 8) {
    const p = Math.min(HALF, o + 8);
    const v = (q, lat, y) => {
      const [x, z] = f.along(q, lat);
      return [x, y, z];
    };
    const ya = f.y(o), yb = f.y(p);
    const w = [-1, 1].map((s) => [s, f.half(o, s), f.half(p, s)]);
    const [[, la, lb], [, ra, rb]] = w;
    // Across the platform: grey slabs, the red ribbed strip for blind passengers, the cream line, the edge.
    const band = (n, s, a, b, out, inn) => {
      const at = (q, lat, y) => n.vert(...v(q, s * lat, y), 0, 1, 0, q / 2.4, (s * lat) / 2.4);
      const q = [at(o, a - out, ya), at(p, b - out, yb), at(p, inn === null ? 0 : b - inn, yb), at(o, inn === null ? 0 : a - inn, ya)];
      n.i.push(...(s * f.turn < 0 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]));
    };
    for (const [s, a, b] of w) {
      const n = k.slab();
      use(n, 'plain', 0x8f8e8a, 0.96);
      n.data = [0, 0.4, 0, 0];
      band(n, s, a, b, 0.92, null);
      band(n, s, a, b, 0, 0.46);
      k.plain();
      use(m, 'plain', 0x9d5a50, 0.95);
      band(m, s, a, b, 0.62, 0.92);
      use(m, 'plain', 0xd9c48c, 0.95);
      band(m, s, a, b, 0.46, 0.62);
    }
    const mid = (Math.min(ra, rb) - Math.min(la, lb)) / 2, wide = Math.min(ra, rb) + Math.min(la, lb);
    stripFloor(world, ...f.along(o, mid), ...f.along(p, mid), ya, yb, wide);
    for (const [s, a, b] of w) {
      use(m, 'plain', 0x8d8a82, 0.95);
      const pa = v(o, s * a, ya), pb = v(p, s * b, yb);
      quadOut(m, [pa[0], ya - 1.7, pa[2]], [pb[0], yb - 1.7, pb[2]], pb, pa, nx * s, 0, nz * s);
      world.solid.addSeg(pa[0], pa[2], pb[0], pb[2], Math.min(ya, yb) - 1.7, Math.max(ya, yb) - 0.05, 'station-deck');
    }
  }
  for (const end of [-1, 1]) {
    const o = end * HALF, y = f.y(o);
    const l = f.along(o, f.half(o, 1)), r = f.along(o, -f.half(o, -1));
    use(m, 'plain', 0x8d8a82, 0.95);
    quadOut(m, [r[0], y - 1.7, r[1]], [l[0], y - 1.7, l[1]], [l[0], y, l[1]], [r[0], y, r[1]], hx * end, 0, hz * end);
    world.solid.addSeg(r[0], r[1], l[0], l[1], y - 1.7, y - 0.05, 'station-deck');
  }
}

/** Shallow barrel roof of ribbed sheet on white frames, teal beams over the columns and a rail of lamps above either edge. */
function canopy(world, k, f, st) {
  const m = k.plain();
  const W = 3, SEG = 6, LEN = 36;
  const roofY = (o) => f.y(o) + 3.9;
  const v = (o, i, up = 0) => {
    const t = (i / SEG) * 2 - 1;
    const [x, z] = f.along(o, t * W);
    return [x, roofY(o) + 0.75 * (1 - t * t) + up, z];
  };
  const { nx, nz } = f;
  // Ribs run across the platform; `up` is 1 for the skin and -1 for the ceiling.
  const sheet = (n, a, b, i, lift, up) => {
    const at = (o, j) => {
      const t = (j / SEG) * 2 - 1, l = Math.hypot(1, 0.5 * t);
      return n.vert(...v(o, j, lift), (nx * 0.5 * t * up) / l, up / l, (nz * 0.5 * t * up) / l, o, j / SEG);
    };
    const q = [at(a, i), at(b, i), at(b, i + 1), at(a, i + 1)];
    n.i.push(...(up * f.turn > 0 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]));
  };
  const beam = (o, lat, y) => {
    const [x, z] = f.along(o, lat);
    return [x, roofY(o) + y, z];
  };
  const open = (o) => clear(st, o) && !(st.over && Math.abs(o) < WELL) && !insideBuilding(world, ...f.along(o));
  const n = k.sheet();
  for (let o = -LEN; o < LEN; o += 1.2) {
    if (!open(o)) continue;
    for (let i = 0; i < SEG; i++) {
      use(n, 'steel', 0xb2b7b8, 0.75);
      sheet(n, o, o + 1.2, i, 0.06, 1);
      use(n, 'plain', 0xd2d1ca, 0.95);
      sheet(n, o, o + 1.2, i, 0, -1);
    }
  }
  k.plain();
  for (let o = -LEN; o < LEN; o += 6) {
    if (!open(o + 3)) continue;
    use(m, 'steel', 0xd3d6d4, 0.9);
    for (const s of [0, SEG]) bar(m, v(o, s, -0.03), v(o + 6, s, -0.03), 0.1, 0.24);
    use(m, 'steel', TEAL, 0.9);
    for (const s of [-1, 1]) bar(m, beam(o, s * 1.9, 0.26), beam(o + 6, s * 1.9, 0.26), 0.2, 0.26);
  }
  for (const o of [-LEN, LEN]) {
    use(m, 'steel', 0xd3d6d4, 0.9);
    if (open(o)) for (let i = 0; i < SEG; i++) bar(m, v(o, i, -0.05), v(o, i + 1, -0.05), 0.1, 0.3);
  }
  for (let o = -LEN + 3; o < LEN; o += 6) {
    if (!open(o)) continue;
    use(m, 'steel', 0xe2e6e8, 0.85);
    for (let i = 0; i < SEG; i++) bar(m, v(o, i, -0.07), v(o, i + 1, -0.07), 0.1, 0.14);
    for (const s of [-1, 1]) {
      const [x, z] = f.along(o, s * 1.9);
      const y = f.y(o);
      // Real BursaRay crisp white tubular steel columns with white canopy knee-braces.
      use(m, 'steel', 0xe4e8ea, 0.86);
      m.tube(x, y, z, 0.105, 0.09, 4.25, 8, false);
      const [bx, bz] = f.along(o, s * 1.1);
      bar(m, [x, y + 3.55, z], [bx, roofY(o) + 0.35, bz], 0.06, 0.06);
      use(m, 'plain', 0x6f7576, 0.9);
      m.box(x, y + 0.08, z, 0.36, 0.16, 0.36, '-y');
      world.solid.addPost(x, z, 0.14, y - 0.5, y + 4.2, 'canopy');
      if (o + 6 >= LEN || !open(o + 6)) continue;
      // Thin tie rods cross under the sheet from frame to frame.
      use(m, 'steel', 0x8b9396, 0.9);
      rod(m, beam(o, s * 1.95, 0.36), beam(o + 6, s * 2.92, 0), 0.012, 0.012, 3);
      rod(m, beam(o, s * 2.92, 0), beam(o + 6, s * 1.95, 0.36), 0.012, 0.012, 3);
    }
  }
  // A rail of tubes over either edge, end to end with a hand's breadth between them.
  for (let o = -LEN + 0.9; o < LEN - 0.8; o += 1.7) {
    if (!open(o - 0.8) || !open(o + 0.8)) continue;
    for (const s of [-1, 1]) {
      const [lx, , lz] = beam(o, s * 2.4, 0);
      use(m, 'steel', 0xb9bfc0, 0.9);
      m.at(lx, roofY(o) + 0.1, lz, f.heading, () => m.box(0, 0, 0, 0.13, 0.07, 1.7, ''));
      LAMP(m);
      m.at(lx, roofY(o) + 0.035, lz, f.heading, () => m.box(0, 0, 0, 0.11, 0.06, 1.48, '+y'));
    }
  }
  // Unbroken BursaRay central fluorescent tube lighting spine down the underside of the canopy ridge.
  for (let o = -LEN + 2; o <= LEN - 2; o += 3.2) {
    if (!open(o)) continue;
    m.data = [0, 0.25, 0, 1];
    m.color = [1, 0.98, 0.94];
    const [lx, lz] = f.along(o, 0);
    m.at(lx, roofY(o) + 0.66, lz, f.heading, () => m.box(0, 0, 0, 0.16, 0.08, 2.5, '+y'));
  }
}

function furniture(world, k, mats, f, st) {
  const m = k.plain();
  const { heading } = f;
  const spot = (o, lat) => {
    const [x, z] = f.along(o, lat);
    return !clear(st, o) || insideBuilding(world, x, z) ? null : { x, z, y: f.y(o) };
  };
  for (const o of [-47, -26, -14, 14, 26, 47])
    for (const s of [-1, 1]) {
      const p = spot(o, s * 0.3);
      if (!p) continue;
      const turn = heading + (s * Math.PI) / 2;
      use(m, 'steel', 0xb4babc, 0.85);
      m.at(p.x, p.y, p.z, turn, () => {
        for (const z of [0.08, 0.24, 0.4]) m.box(0, 0.45, z, 1.8, 0.03, 0.12);
        for (const y of [0.64, 0.8]) m.box(0, y, 0.01, 1.8, 0.11, 0.03);
        use(m, 'iron', 0x3a4042);
        for (const x of [-0.7, 0.7]) m.box(x, 0.22, 0.24, 0.06, 0.44, 0.36, '-y');
      });
      world.solid.addPost(p.x, p.z, 0.4, p.y - 0.5, p.y + 0.5, 'bench');
      (world.seats ??= []).push({ x: p.x + Math.sin(turn) * 0.12, y: p.y + 0.04, z: p.z + Math.cos(turn) * 0.12, heading: turn });
    }
  for (const o of [-54, -42, 42, 54]) {
    const p = spot(o, 0);
    if (!p) continue;
    use(m, 'steel', 0x8b9396, 0.9);
    m.tube(p.x, p.y, p.z, 0.08, 0.055, 5, 8, false);
    m.at(p.x, p.y + 5, p.z, heading, () => {
      m.box(0, 0, 0, 2.2, 0.07, 0.09);
      LAMP(m);
      for (const s of [-1, 1]) m.box(s * 1.05, -0.05, 0, 0.62, 0.05, 0.24, '+y');
    });
    world.solid.addPost(p.x, p.z, 0.14, p.y - 0.5, p.y + 5, 'lamp');
  }
  for (const o of [-20, 20]) {
    const p = spot(o, 0);
    if (!p) continue;
    // Double-faced clock and departure display under the roof.
    m.at(p.x, p.y + 3.22, p.z, heading, () => {
      use(m, 'plain', 0x24292b, 0.8);
      m.box(0, 0, 0, 2.1, 0.7, 0.16);
      use(m, 'steel', 0x8b9396, 0.9);
      for (const x of [-0.6, 0.6]) m.box(x, 0.72, 0, 0.04, 0.8, 0.04);
    });
    const n = k.departures();
    n.at(p.x, p.y, p.z, heading, () => face(n, 2.02, 0.63, 3.22, 0.083, WHOLE, true));
    k.plain();
  }
  for (const [o, lat] of [[-36, 0.9], [36, -0.9], [-8, 0], [8, 0]]) {
    const p = spot(o, lat);
    if (!p) continue;
    use(m, 'steel', 0x767d7f, 0.9);
    m.tube(p.x, p.y, p.z, 0.2, 0.22, 0.85, 10, false);
    use(m, 'plain', 0x25292a, 0.9);
    m.tube(p.x, p.y + 0.85, p.z, 0.23, 0.2, 0.07, 10);
    world.solid.addPost(p.x, p.z, 0.24, p.y - 0.5, p.y + 0.9, 'bin');
  }
  const board = (o, lat, key, w, h, y, turn = Math.PI / 2, hang = false) => {
    const p = spot(o, lat);
    if (!p) return;
    const u = heading + turn, ax = Math.cos(u), az = -Math.sin(u);
    use(m, 'steel', 0xc9cfd1, 0.9);
    for (const s of [-0.4, 0.4]) {
      const px = p.x + ax * w * s, pz = p.z + az * w * s;
      if (hang) {
        // Real BursaRay hanging board: suspended by twin stainless rods from the canopy frame, clear of floor.
        m.tube(px, p.y + y + h / 2, pz, 0.032, 0.032, 1.15, 6, false);
      } else {
        m.tube(px, p.y, pz, 0.04, 0.04, y + h / 2, 6, false);
        world.solid.addPost(px, pz, 0.06, p.y - 0.5, p.y + y, 'sign');
      }
    }
    use(m, 'plain', 0x263240, 0.9);
    m.at(p.x, p.y + y, p.z, u, () => m.box(0, 0, 0, w + 0.08, h + 0.08, 0.08));
    const n = k.map();
    n.at(p.x, p.y, p.z, u, () => face(n, w, h, y, 0.05, mats.uv(key), true));
    k.plain();
  };
  for (const o of [-50, 50]) board(o, 0, st.label, 2.8, 0.72, 2.35, Math.PI / 2, false);
  for (const o of [-31, 0, 31]) board(o, 0, st.label, 3.0, 0.8, 2.95, Math.PI / 2, true);
  // Yellow BursaRay "↓ Çıkış" exit guidance signs hanging under canopy toward platform ends.
  for (const o of [-28, 28]) board(o, 0, 'cikis', 1.75, 0.42, 3.05, 0, true);
  // Platform windscreens & backlit BursaRay route-map vitrines along the central spine (between benches).
  for (const o of [-20, 20]) {
    const p = spot(o, 0);
    if (!p) continue;
    m.at(p.x, p.y, p.z, heading, () => {
      use(m, 'steel', 0xc6ccce, 0.85);
      for (const z of [-1.25, 0, 1.25]) m.box(0, 1.15, z, 0.08, 2.3, 0.08);
      m.box(0, 2.28, 0, 0.08, 0.07, 2.58);
      m.box(0, 0.22, 0, 0.08, 0.07, 2.58);
      use(m, 'glass', 0x6f8b96, 0.92);
      m.box(0, 1.25, -0.62, 0.03, 1.98, 1.16);
      // Backlit city route / information vitrine panel on the other bay.
      use(m, 'plain', 0x222a30, 0.88);
      m.box(0, 1.25, 0.62, 0.14, 1.88, 1.12);
    });
    const [mx, mz] = [p.x + f.hx * 0.62, p.z + f.hz * 0.62];
    const n = k.lines();
    n.at(mx, p.y, mz, heading + Math.PI / 2, () => face(n, 0.98, 1.72, 1.25, 0.073, WHOLE, true));
    k.plain();
    // The red dot: you are here.
    const [u, v] = onLineMap(st.name);
    use(m, 'plain', 0xc3372c, 1);
    for (const s of [0, Math.PI])
      m.at(mx, p.y + 1.25 + v * 1.72, mz, heading + Math.PI / 2 + s, () => m.box(u * 0.98, 0, 0.074, 0.026, 0.026, 0.004));
    world.solid.addPost(p.x, p.z, 0.25, p.y - 0.5, p.y + 2.3, 'screen');
  }
  // Yellow boards above each edge name the terminus of that side.
  for (const o of st.over ? [-27, 27] : [-9, 9])
    for (const s of [-1, 1]) {
      const key = TOWARD[st.lines[s === f.eastSide ? 0 : 1]];
      const p = spot(o, s * 1.15);
      if (!p) continue;
      m.at(p.x, p.y + 3.1, p.z, heading, () => {
        use(m, 'plain', 0x3b4244, 0.9);
        m.box(0, 0, 0, 1.76, 0.48, 0.06);
        use(m, 'steel', 0x8b9396, 0.9);
        m.box(0, 0.75, 0, 0.04, 1, 0.04);
      });
      const n = k.map();
      n.at(p.x, p.y, p.z, heading, () => face(n, 1.7, 0.42, 3.1, 0.04, mats.uv(key), true));
      k.plain();
    }
}

/** Railing across one half of a platform end, from the ramp (or the middle) to the edge. */
function fence(world, k, f, end, s, from) {
  const m = k.plain();
  const y = f.y(end * HALF);
  const v = (lat) => {
    const [x, z] = f.along(end * HALF, lat);
    return [x, y + 1, z];
  };
  use(m, 'steel', TEAL, 0.9);
  const g = v(s * from), h = v(s * (f.half(end * HALF, s) - 0.05));
  for (const drop of [0, 0.42, 0.84]) bar(m, [g[0], g[1] - drop, g[2]], [h[0], h[1] - drop, h[2]], 0.05);
  rod(m, [h[0], y, h[2]], h, 0.035, 0.035, 5);
  world.solid.addSeg(g[0], g[2], h[0], h[2], y - 1, y + 1, 'station-fence');
}

/** Ramp at a platform end and a boarded crossing over both lines. Returns where it meets the ground outside. */
function wayOut(world, k, mats, f, end) {
  const m = k.plain();
  const top = f.y(end * HALF), foot = end * (HALF + RAMP);
  const [ax, az] = f.along(end * HALF), [bx, bz] = f.along(foot);
  const low = world.terrain(bx, bz) + 0.3;
  const v = (o, lat, y) => {
    const [x, z] = f.along(o, lat);
    return [x, y, z];
  };
  const R = 1.3;
  use(m, 'plain', 0xa19e95, 0.96);
  quadOut(m, v(end * HALF, -R, top), v(foot, -R, low), v(foot, R, low), v(end * HALF, R, top), 0, 1, 0);
  stripFloor(world, ax, az, bx, bz, top - 0.01, low, R * 2);
  for (const s of [-1, 1]) {
    use(m, 'plain', 0x8d8a82, 0.95);
    quadOut(m, v(end * HALF, s * R, top - 1.7), v(foot, s * R, low - 0.5), v(foot, s * R, low), v(end * HALF, s * R, top), f.nx * s, 0, f.nz * s);
    use(m, 'steel', TEAL, 0.9);
    const p = v(end * HALF, s * (R + 0.05), top + 1), q = v(foot, s * (R + 0.05), low + 1);
    for (const drop of [0, 0.42]) bar(m, [p[0], p[1] - drop, p[2]], [q[0], q[1] - drop, q[2]], 0.05);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const x = p[0] + (q[0] - p[0]) * t, z = p[2] + (q[2] - p[2]) * t, y = p[1] + (q[1] - p[1]) * t;
      rod(m, [x, y - 1.1, z], [x, y, z], 0.03, 0.03, 5);
    }
    world.solid.addSeg(p[0], p[2], q[0], q[2], low - 1, top + 1, 'station-fence');
    fence(world, k, f, end, s, R + 0.05);
  }
  const line = foot + end * 1.4;
  const out = [];
  for (const s of [-1, 1]) {
    const d = f.gap(line, s);
    const land = [2.4, 3.2, 4, 5, 6, 7.5, 9].map((far) => ({ far, p: f.along(line, s * (d + far)) }))
      .find(({ p: [x, z] }) => ![2, 10].includes(world.surface(x, z)) && !insideBuilding(world, x, z) &&
        !solidBlocked(world, x, z, GROUND(world, x, z), 0.4));
    if (!land) continue;
    const reach = d + land.far;
    // Boards level with the rail heads, with the flangeways left open.
    for (const [from, to] of [[0, d - 0.8], [d - 0.64, d + 0.64], [d + 0.8, reach]]) {
      const y0 = world.terrain(...f.along(line, s * from)) + 0.3, y1 = world.terrain(...f.along(line, s * to)) + (to === reach ? 0.12 : 0.3);
      use(m, 'plain', to === reach ? 0x9d9a91 : 0x54504a, 0.95);
      const c = (lat, y, e) => v(line + e * 1.4, s * lat, y);
      quadOut(m, c(from, y0, -1), c(to, y1, -1), c(to, y1, 1), c(from, y0, 1), 0, 1, 0);
      for (const e of [-1, 1]) quadOut(m, c(from, y0 - 0.4, e), c(to, y1 - 0.4, e), c(to, y1, e), c(from, y0, e), f.hx * e, 0, f.hz * e);
    }
    const [x, z] = land.p;
    stripFloor(world, ...f.along(line, 0), x, z, world.terrain(...f.along(line)) + 0.3, world.terrain(x, z) + 0.12, 2.8);
    const [px, pz] = f.along(line + end * 1.7, s * (d + 2));
    const y = GROUND(world, px, pz);
    use(m, 'steel', 0x8b9396, 0.9);
    m.tube(px, y, pz, 0.045, 0.045, 2.6, 6, false);
    world.solid.addPost(px, pz, 0.07, y - 0.5, y + 2.6, 'sign');
    const n = k.map();
    n.at(px, y, pz, Math.atan2(f.nx * s, f.nz * s), () => face(n, 1.3, 0.33, 2.35, 0.05, mats.uv('tren'), true));
    k.plain();
    out.push({ x, z });
    world.walks.push([v(0, s * 2, f.y(0)), v(end * (HALF - 1), s * 2, top), v(end * HALF, 0, top), v(foot, 0, low), v(line, 0, low), [x, GROUND(world, x, z), z]]);
  }
  return out;
}

function hall(world, k, mats, f, stairs) {
  const ok = (x, z) => {
    if (!freeWalk(world, x, z, 4.4)) return false;
    for (const s of [0, 1]) if (nearest(s ? f.east : f.west, x, z).d < 6.5) return false;
    for (let q = 0; q < 12; q++) {
      const a = (q / 12) * Math.PI * 2;
      for (const r of [2.4, 4.4]) if ([0, 2, 4, 10].includes(world.surface(x + Math.sin(a) * r, z + Math.cos(a) * r))) return false;
    }
    return true;
  };
  let best = null;
  for (const p of stairs) {
    const q = findSpot(world, p.x, p.z, 34, ok, 2.2);
    const d = q && Math.hypot(q.x - p.x, q.z - p.z);
    if (q && (!best || d < best.d)) best = { ...q, d, p };
  }
  if (best) buildTicketHall(k, world, mats, best.x, best.z, Math.atan2(best.p.x - best.x, best.p.z - best.z));
}

function buildTicketHall(k, world, mats, x, z, heading) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const m = k.plain();
  const y = GROUND(world, x, z);
  const w = 5.2, d = 3.1, h = 2.75;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const loc = (lx, lz) => [x + cos * lx + sin * lz, z - sin * lx + cos * lz];
  // floor slab and roof
  use(m, 'plain', 0xa8a59c, 0.96);
  m.at(x, y, z, heading, () => {
    m.box(0, 0.06, 0, w + 0.5, 0.14, d + 0.5);
    use(m, 'plain', 0xc9c6bc, 0.95);
    m.box(0, h + 0.16, 0, w + 0.9, 0.2, d + 0.9);
    use(m, 'iron', 0x3c4042, 0.85);
    m.box(0, h + 0.3, 0, w + 0.6, 0.1, d + 0.6);
    // walls: back, sides, front with doorway gap
    use(m, 'plain', 0xd8d4c8, 0.95);
    m.box(0, h / 2, -d / 2, w, h, 0.18);
    m.box(-w / 2, h / 2, 0, 0.18, h, d);
    m.box(w / 2, h / 2, 0, 0.18, h, d);
    for (const s of [-1, 1]) {
      const segW = w / 2 - 0.75;
      m.box(s * (0.75 + segW / 2), h / 2, d / 2, segW, h, 0.18);
    }
    use(m, 'glass', 0x6f8e98, 0.95);
    for (const s of [-1, 1]) m.box(s * (w / 2 - 1.1), 1.45, d / 2 - 0.01, 1.4, 1.5, 0.04);
    use(m, 'lamp', 0xfff1cc);
    m.data = [0, 0.4, 0, 1];
    m.color = [1, 0.92, 0.74];
    m.box(0, h - 0.15, 0, 0.6, 0.08, 0.24, '+y');
  });
  // Collision walls (front split by door opening).
  const pA = loc(-w / 2, -d / 2), pB = loc(w / 2, -d / 2);
  const pC = loc(w / 2, d / 2), pD = loc(-w / 2, d / 2);
  const seg = (a, b) => world.solid.addSeg(a[0], a[1], b[0], b[1], y - 1, y + h, 'ticket-hall');
  seg(pA, pB);
  seg(pA, pD);
  seg(pB, pC);
  seg(pD, loc(-0.72, d / 2));
  seg(loc(0.72, d / 2), pC);
  // Sign, turnstiles and card machines outside the door.
  const sign = k.map();
  sign.at(x, y, z, heading, () => face(sign, 2.6, 0.55, h + 0.05, d / 2 + 0.12, mats.uv('bilet'), false));
  k.plain();
  const front = loc(0, d / 2 + 0.65);
  const fh = heading;
  use(m, 'steel', 0x8c9294, 0.9);
  for (const off of [-0.7, 0, 0.7]) {
    const p = loc(off, d / 2 + 0.75);
    m.box(p[0], GROUND(world, p[0], p[1]) + 0.95, p[1], 0.16, 1.9, 0.3);
    use(m, 'plain', 0x3c4042, 0.85);
    m.at(p[0], GROUND(world, p[0], p[1]) + 1.1, p[1], fh, () => m.box(0, 0, 0.08, 0.28, 0.4, 0.1));
    use(m, 'steel', 0x8c9294, 0.9);
    world.solid.addPost(p[0], p[1], 0.18, y - 0.5, y + 1.9, 'turnstile');
  }
  for (const off of [-w / 2 + 0.9, w / 2 - 0.9]) {
    const p = loc(off, d / 2 + 0.35);
    const gy = GROUND(world, p[0], p[1]);
    use(m, 'plain', 0x2e3234, 0.8);
    m.at(p[0], gy, p[1], fh, () => {
      m.box(0, 0.55, 0, 0.22, 1.1, 0.34);
      use(m, 'lamp', 0x67d7ff);
      m.data = [0, 0.2, 0, 0.6];
      m.color = [0.45, 0.85, 1];
      m.box(0, 1.02, 0.18, 0.16, 0.2, 0.02);
    });
    use(m, 'steel', 0x8c9294, 0.9);
    world.solid.addPost(p[0], p[1], 0.22, gy - 0.5, gy + 1.15, 'card');
  }
  // Small green railing either side of the hall.
  for (const side of [-1, 1]) {
    const a = loc(side * (w / 2 + 0.3), d / 2 + 0.1), b = loc(side * (w / 2 + 2.1), d / 2 + 0.1);
    use(m, 'iron', 0x2f694b, 0.9);
    bar(m, [a[0], y + 1.0, a[1]], [b[0], y + 1.0, b[1]], 0.05, 0.05);
    for (const t of [0, 0.5, 1]) {
      const qx = a[0] + (b[0] - a[0]) * t, qz = a[1] + (b[1] - a[1]) * t;
      rod(m, [qx, y - 0.2, qz], [qx, y + 1.02, qz], 0.035, 0.035, 4);
    }
    world.solid.addSeg(a[0], a[1], b[0], b[1], y - 1, y + 1.05, 'station-fence');
  }
}

/** Concrete dwarf retaining wall and welded-wire fence along both outer track edges of every BursaRay station. */
function corridorFence(world, k, f) {
  const m = k.plain();
  const clearPt = (x, z) => {
    for (const [ox, oz] of [[0, 0], [0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]]) {
      const sf = world.surface(x + ox, z + oz);
      if ([0, 2, 10].includes(sf) || insideBuilding(world, x + ox, z + oz)) return false;
    }
    return true;
  };
  for (const s of [-1, 1]) {
    const segs = [];
    // A panel that finds no room is halved until only the part in the way is left out.
    const lay = (o, len) => {
      // Try outer rail verge offsets down to 1.48m (train half-width is 1.32m) for continuous protection along İzmir Yolu.
      for (const extra of [2.15, 1.9, 1.72, 1.56, 1.48]) {
        const p0 = f.along(o, s * (f.gap(o, s) + extra));
        const p1 = f.along(o + len, s * (f.gap(o + len, s) + extra));
        const pm = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
        if (clearPt(p0[0], p0[1]) && clearPt(p1[0], p1[1]) && clearPt(pm[0], pm[1])) {
          segs.push({ o, len, p0, p1, extra });
          return;
        }
      }
      if (len > 2) for (const q of [o, o + len / 2]) lay(q, len / 2);
      else {
        // Where the road runs right beside the track the wall stands on its very edge.
        const [p0, p1] = [o, o + len].map((q) => f.along(q, s * (f.gap(q, s) + 1.41)));
        if ([p0, p1].every(([x, z]) => {
          const near = world.nearestRoad(x, z);
          return !insideBuilding(world, x, z) && !(near && near.d < near.road.width / 2 - 1.15);
        })) segs.push({ o, len, p0, p1, extra: 1.41 });
      }
    };
    for (let o = -56; o < 56; o += 8) lay(o, 8);
    // Neighbours meet: at each joint the wall keeps to the smaller of the two distances from the track.
    for (let i = 1; i < segs.length; i++) {
      const [a, b] = [segs[i - 1], segs[i]];
      if (a.o + a.len === b.o && a.extra !== b.extra) a.p1 = b.p0 = f.along(b.o, s * (f.gap(b.o, s) + Math.min(a.extra, b.extra)));
    }
    // Emit only runs of 6 m and more so no lonely fence stub appears.
    for (let i = 0; i < segs.length; i++) {
      let [a, b] = [i, i];
      while (a > 0 && segs[a - 1].o + segs[a - 1].len === segs[a].o) a--;
      while (b + 1 < segs.length && segs[b].o + segs[b].len === segs[b + 1].o) b++;
      if (segs[b].o + segs[b].len - segs[a].o < 6) continue;
      const { p0, p1 } = segs[i];
      const y0 = world.terrain(p0[0], p0[1]);
      const y1 = world.terrain(p1[0], p1[1]);
      const wallH = 0.82;
      const meshH = 1.42;
      const nx = f.nx * s, nz = f.nz * s;
      // Low concrete trackside retaining wall (two faces + top cap).
      use(m, 'plain', 0x9b9890, 0.96);
      quadOut(m, [p0[0] + nx * 0.1, y0 - 0.3, p0[1] + nz * 0.1], [p1[0] + nx * 0.1, y1 - 0.3, p1[1] + nz * 0.1],
        [p1[0] + nx * 0.1, y1 + wallH, p1[1] + nz * 0.1], [p0[0] + nx * 0.1, y0 + wallH, p0[1] + nz * 0.1], nx, 0, nz);
      quadOut(m, [p1[0] - nx * 0.1, y1 - 0.3, p1[1] - nz * 0.1], [p0[0] - nx * 0.1, y0 - 0.3, p0[1] - nz * 0.1],
        [p0[0] - nx * 0.1, y0 + wallH, p0[1] - nz * 0.1], [p1[0] - nx * 0.1, y1 + wallH, p1[1] - nz * 0.1], -nx, 0, -nz);
      use(m, 'plain', 0xb4b0a6, 0.95);
      quadOut(m, [p0[0] - nx * 0.1, y0 + wallH, p0[1] - nz * 0.1], [p1[0] - nx * 0.1, y1 + wallH, p1[1] - nz * 0.1],
        [p1[0] + nx * 0.1, y1 + wallH, p1[1] + nz * 0.1], [p0[0] + nx * 0.1, y0 + wallH, p0[1] + nz * 0.1], 0, 1, 0);
      // Grey-green steel posts and welded wire panels above the wall.
      use(m, 'steel', 0x394943, 0.9);
      const posts = Math.max(1, Math.round(segs[i].len / 2.6));
      for (let q = 0; q < posts; q++) {
        const t = q / posts;
        m.box(p0[0] + (p1[0] - p0[0]) * t, y0 + (y1 - y0) * t + wallH + meshH / 2, p0[1] + (p1[1] - p0[1]) * t, 0.06, meshH, 0.06);
      }
      const net = k.wire();
      net.data = [0, 0.7, 0, 0];
      net.color = [0.041, 0.068, 0.056];
      // Seen from both sides, so its winding does not matter; the wires' upright does.
      net.quad([p0[0], y0 + wallH, p0[1]], [p1[0], y1 + wallH, p1[1]],
        [p1[0], y1 + wallH + meshH, p1[1]], [p0[0], y0 + wallH + meshH, p0[1]], segs[i].len, meshH);
      k.plain();
      world.solid.addSeg(p0[0], p0[1], p1[0], p1[1], Math.min(y0, y1) - 0.5, Math.max(y0, y1) + wallH + meshH, 'station-fence');
    }
  }
}

/** Iconic BursaRay teal-and-white rotated 3D diamond "M" station totem pylon beside the entrance. */
function stationTotem(world, k, mats, f, stairs, st) {
  const m = k.plain();
  const seed = stairs[0] ?? (() => { const [x, z] = f.along(0, 16); return { x, z }; })();
  const spot = findSpot(world, seed.x, seed.z, 26, (x, z) => {
    if (!freeWalk(world, x, z, 1.4)) return false;
    for (const [ox, oz] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) {
      if ([0, 2, 4, 10].includes(world.surface(x + ox, z + oz)) || insideBuilding(world, x + ox, z + oz)) return false;
    }
    return !solidBlocked(world, x, z, GROUND(world, x, z), 0.9);
  }, 1.5);
  if (!spot) return;
  const y = GROUND(world, spot.x, spot.z);
  const ry = f.heading;
  m.at(spot.x, y, spot.z, ry, () => {
    use(m, 'plain', 0xa6a39a, 0.95);
    m.box(0, 0.2, 0, 0.9, 0.4, 0.9);
    use(m, 'steel', 0xbac1c4, 0.85);
    m.tube(0, 0.35, 0, 0.14, 0.11, 5.4, 8, false);
    // Rotated BursaRay teal diamond cube emblem at top of totem.
    use(m, 'plain', TEAL, 0.86);
    m.box(0, 6.25, 0, 1.5, 1.5, 0.48);
    m.data = [0, 0.3, 0, 0.9];
    m.color = [0.22, 0.92, 0.85];
    m.box(0, 7.06, 0, 1.58, 0.1, 0.52);
  });
  const n = k.map();
  n.at(spot.x, y, spot.z, ry, () => face(n, 1.32, 1.32, 6.25, 0.27, mats.uv('bursaray_m'), true));
  k.plain();
  world.solid.addPost(spot.x, spot.z, 0.32, y - 0.5, y + 6.5, 'sign');
}
