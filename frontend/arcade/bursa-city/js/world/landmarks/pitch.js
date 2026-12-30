/** Pitches: markings, goals, hoops, nets, cages and floodlights. */
import { seeded, clamp } from '../../core/g.js';
import {
  Kit, M, use, face, rod, bar, quadOut, triOut, frameOf, polyArea, polyCentroid, findSpot, freeWalk, insideBuilding,
} from './kit.js';

const LINE_C = 0xe6e5dc;
const CAGE_C = 0x355b45;

function clearOfRoad(world, x, z, r = 0.55) {
  if ([0, 2, 10].includes(world.surface(x, z)) || insideBuilding(world, x, z)) return false;
  if (r > 0)
    for (let q = 0; q < 8; q++) {
      const a = (q / 8) * Math.PI * 2;
      const qx = x + Math.sin(a) * r, qz = z + Math.cos(a) * r;
      if ([0, 2, 10].includes(world.surface(qx, qz)) || insideBuilding(world, qx, qz)) return false;
    }
  return true;
}

function groundY(world, x, z) {
  return world.terrain(x, z) + (world.meta?.lift?.[5] ?? 0.08);
}

function paintLine(k, world, ax, az, bx, bz, w = 0.12) {
  const m = k.plain();
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 0.05) return;
  const n = Math.max(1, Math.ceil(L / 2.4));
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const nx = -tz * (w / 2), nz = tx * (w / 2);
  use(m, 'plain', LINE_C, 0.95);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const p0x = ax + tx * L * t0, p0z = az + tz * L * t0;
    const p1x = ax + tx * L * t1, p1z = az + tz * L * t1;
    const mx = (p0x + p1x) / 2, mz = (p0z + p1z) / 2;
    if (!clearOfRoad(world, mx, mz) ||
      !clearOfRoad(world, p0x - nx, p0z - nz, 0) || !clearOfRoad(world, p0x + nx, p0z + nz, 0) ||
      !clearOfRoad(world, p1x - nx, p1z - nz, 0) || !clearOfRoad(world, p1x + nx, p1z + nz, 0)) continue;
    const a = [p0x - nx, groundY(world, p0x - nx, p0z - nz) + 0.015, p0z - nz];
    const b = [p0x + nx, groundY(world, p0x + nx, p0z + nz) + 0.015, p0z + nz];
    const c = [p1x + nx, groundY(world, p1x + nx, p1z + nz) + 0.015, p1z + nz];
    const d = [p1x - nx, groundY(world, p1x - nx, p1z - nz) + 0.015, p1z - nz];
    quadOut(m, a, b, c, d, 0, 1, 0);
  }
}

function paintCircle(k, world, fx, fy, r, seg = 24) {
  let px = fx(1, 0), pz = fy(1, 0);
  for (let i = 1; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const qx = fx(Math.cos(a), Math.sin(a)), qz = fy(Math.cos(a), Math.sin(a));
    paintLine(k, world, px, pz, qx, qz, 0.11);
    px = qx;
    pz = qz;
  }
}

function rectLines(k, world, P, u0, u1, v0, v1, w = 0.12) {
  const a = P(u0, v0), b = P(u1, v0), c = P(u1, v1), d = P(u0, v1);
  paintLine(k, world, a[0], a[1], b[0], b[1], w);
  paintLine(k, world, b[0], b[1], c[0], c[1], w);
  paintLine(k, world, c[0], c[1], d[0], d[1], w);
  paintLine(k, world, d[0], d[1], a[0], a[1], w);
}

function goal(m, world, x, z, heading, gw, gh, dir, k) {
  const y = world.terrain(x, z);
  const out = 1;
  const cs = Math.cos(heading), sn = Math.sin(heading);
  for (const [lx, lz] of [[0, 0], [gw / 2, 0], [-gw / 2, 0], [gw / 2, 1.5], [-gw / 2, 1.5], [0, 1.5]]) {
    if (!clearOfRoad(world, x + cs * lx + sn * lz, z - sn * lx + cs * lz)) return;
  }
  use(m, 'plain', 0xf2f1e9, 0.85);
  m.at(x, y, z, heading, () => {
    for (const s of [-1, 1]) {
      rod(m, [s * gw / 2, 0, 0], [s * gw / 2, gh, 0], 0.055, 0.055, 6);
      rod(m, [s * gw / 2, gh, 0], [s * gw / 2, gh * 0.78, out * 1.15], 0.04, 0.04, 4);
      rod(m, [s * gw / 2, 0, 0], [s * gw / 2, 0.08, out * 1.35], 0.04, 0.04, 4);
      rod(m, [s * gw / 2, gh * 0.78, out * 1.15], [s * gw / 2, 0.08, out * 1.35], 0.035, 0.035, 4);
    }
    rod(m, [-gw / 2, gh, 0], [gw / 2, gh, 0], 0.055, 0.055, 6);
    rod(m, [-gw / 2, gh * 0.78, out * 1.15], [gw / 2, gh * 0.78, out * 1.15], 0.035, 0.035, 4);
    rod(m, [-gw / 2, 0.08, out * 1.35], [gw / 2, 0.08, out * 1.35], 0.035, 0.035, 4);
    use(m, 'plain', 0xe4e3db, 0.9);
    const nx = 9;
    for (let i = 1; i < nx; i++) {
      const px = -gw / 2 + (gw * i) / nx;
      rod(m, [px, gh * 0.78, out * 1.15], [px, 0.08, out * 1.35], 0.014, 0.014, 3);
      const t = i / nx;
      const zt = out * (1.15 + 0.2 * t);
      rod(m, [px, gh * 0.56, out * 1.25], [px, 0.04, out * 1.35], 0.012, 0.012, 3);
    }
    for (const h of [0.35, 0.75]) {
      rod(m, [-gw / 2, gh * h, out * (1.15 + 0.4 * h)], [gw / 2, gh * h, out * (1.15 + 0.4 * h)], 0.014, 0.014, 3);
    }
    for (const s of [-1, 1]) {
      for (const t of [0.35, 0.7, 1]) {
        rod(m, [s * gw / 2, gh * 0.78 * t, out * 1.35 * t], [s * gw / 2, 0.05, out * 1.35], 0.014, 0.014, 3);
      }
    }
  });
  world.solid.addPost(x + Math.cos(heading) * 0, z - Math.sin(heading) * 0, 0.1, y - 0.5, y + gh, 'goal');
  return y;
}

function basketballHoop(m, world, x, z, heading, out, k) {
  const y = world.terrain(x, z);
  const cs = Math.cos(heading), sn = Math.sin(heading);
  for (const [lx, lz] of [[0, 0], [0, -0.6], [0, 0.8], [0.8, 0], [-0.8, 0]]) {
    if (!clearOfRoad(world, x + cs * lx + sn * lz, z - sn * lx + cs * lz)) return;
  }
  use(m, 'steel', 0x5c6467, 0.85);
  m.at(x, y, z, heading, () => {
    m.tube(0, 0, 0, 0.09, 0.075, 3.35, 6, false);
    m.box(0, 0.15, 0, 0.5, 0.3, 0.5);
    bar(m, [0, 3.25, 0], [0, 3.55, out * 0.55], 0.09, 0.09);
    use(m, 'plain', 0xf3f1e7, 0.85);
    m.box(0, 3.35, out * 0.58, 1.8, 1.05, 0.06);
    use(m, 'plain', 0xc22a1c, 0.85);
    m.at(0, 3.35, out * 0.62, 0, () => m.box(0, 0, 0, 0.58, 0.44, 0.02));
    // Rim: ring of short bars, orange, with a short net.
    m.at(0, 3.05, out * 0.58 + 0.25, 0, () => {
      const r = 0.23;
      const seg = 10;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
        bar(m, [Math.sin(a0) * r, 0, Math.cos(a0) * r], [Math.sin(a1) * r, 0, Math.cos(a1) * r], 0.035, 0.035);
      }
      use(m, 'plain', 0xe9e8e0, 0.9);
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        rod(m, [Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(a) * r * 0.55, -0.42, Math.cos(a) * r * 0.55], 0.015, 0.015, 3);
      }
    });
  });
  world.solid.addPost(x + Math.sin(heading) * (-out * 0.58), z + Math.cos(heading) * (-out * 0.58), 0.12, y - 0.5, y + 3.4, 'hoop');
}

function tennisNet(m, world, x, z, heading, width, k) {
  const y = world.terrain(x, z);
  const half = width / 2;
  const tx = Math.cos(heading), tz = -Math.sin(heading);
  for (let q = -2; q <= 2; q++) {
    if (!clearOfRoad(world, x + tx * half * (q / 2), z + tz * half * (q / 2))) return;
  }
  m.at(x, y, z, heading, () => {
    use(m, 'steel', 0x394a41, 0.85);
    for (const s of [-1, 1]) m.tube(s * half, 0, 0, 0.065, 0.055, 1.1, 6, true);
    use(m, 'plain', 0x2a2c2b, 0.9);
    rod(m, [-half, 1.06, 0], [half, 1.06, 0], 0.02, 0.02, 4);
    use(m, 'plain', 0xe4e3db, 0.9);
    for (let i = 1; i < 20; i++) {
      const px = -half + (width * i) / 20;
      rod(m, [px, 1.04, 0], [px, 0.06, 0], 0.011, 0.011, 3);
    }
    for (const h of [0.2, 0.45, 0.7]) rod(m, [-half, h, 0], [half, h, 0], 0.011, 0.011, 3);
  });
  world.solid.addSeg(x - tx * half, z - tz * half, x + tx * half, z + tz * half, y - 1, y + 1.05, 'tennis-net');
}

/** 4 m chain-link cage with one gate gap; of green wire. */
function cage(k, world, P, halfL, halfW, gateSide, gateCenter) {
  const m = k.plain();
  const mc = k.links();
  const u0 = -halfL + 0.35, u1 = halfL - 0.35, v0 = -halfW + 0.35, v1 = halfW - 0.35;
  const corners = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  use(m, 'steel', CAGE_C, 0.88);
  for (let side = 0; side < 4; side++) {
    const a = corners[side], b = corners[(side + 1) % 4];
    const pa = P(a[0], a[1]), pb = P(b[0], b[1]);
    const L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const n = Math.max(1, Math.round(L / 5));
    const tx = (pb[0] - pa[0]) / L, tz = (pb[1] - pa[1]) / L;
    const yA = world.terrain(pa[0], pa[1]);
    const yB = world.terrain(pb[0], pb[1]);
    const gate = side === gateSide;
    for (let q = 0; q < n; q++) {
      const t0 = q / n, t1 = (q + 1) / n;
      const midT = (t0 + t1) / 2;
      const midDist = (midT - 0.5) * L;
      if (gate && Math.abs(midDist - gateCenter) < 2.1) continue;
      const x0 = pa[0] + tx * L * t0, z0 = pa[1] + tz * L * t0;
      const x1 = pa[0] + tx * L * t1, z1 = pa[1] + tz * L * t1;
      const ymx = (x0 + x1) / 2, ymz = (z0 + z1) / 2;
      if (!clearOfRoad(world, x0, z0) || !clearOfRoad(world, x1, z1) || !clearOfRoad(world, ymx, ymz)) continue;
      const ya = world.terrain(x0, z0), yb = world.terrain(x1, z1);
      mc.data = [0, 0.7, 0, 0];
      mc.color = [0.05, 0.11, 0.07];
      const len = Math.hypot(x1 - x0, z1 - z0);
      mc.quad([x0, ya, z0], [x1, yb, z1], [x1, yb + 4, z1], [x0, ya + 4, z0], len, 4);
      k.plain();
      use(m, 'steel', CAGE_C, 0.88);
      const yn0 = world.terrain(x0, z0), yn1 = world.terrain(x1, z1);
      bar(m, [x0, yn0 + 4.02, z0], [x1, yn1 + 4.02, z1], 0.075, 0.075);
      bar(m, [x0, yn0 + 0.12, z0], [x1, yn1 + 0.12, z1], 0.065, 0.065);
      world.solid.addSeg(x0, z0, x1, z1, Math.min(ya, yb) - 1, Math.max(ya, yb) + 4, 'cage');
    }
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const midDist = (t - 0.5) * L;
      if (gate && Math.abs(midDist - gateCenter) < 2.05) continue;
      const x = pa[0] + tx * L * t, z = pa[1] + tz * L * t;
      if (!clearOfRoad(world, x, z)) continue;
      const gy = world.terrain(x, z) - 0.25;
      use(m, 'steel', CAGE_C, 0.88);
      bar(m, [x, gy, z], [x, gy + 4.5, z], 0.11, 0.11);
    }
  }
  k.plain();
}

function floodlight(m, world, x, z) {
  const y = world.terrain(x, z);
  use(m, 'steel', 0x7a8083, 0.9);
  m.tube(x, y - 0.5, z, 0.13, 0.085, 8.7, 6, false);
  m.box(x, y + 0.2, z, 0.55, 0.4, 0.55);
  use(m, 'plain', 0x50565a, 0.85);
  m.box(x, y + 8.25, z, 1.15, 0.42, 0.35);
  use(m, 'lamp', 0xf7f4e4);
  m.data = [0, 0.35, 0, 1];
  m.color = [1, 0.97, 0.88];
  for (const ox of [-0.33, 0.33]) m.box(x + ox, y + 8.02, z, 0.28, 0.26, 0.12);
  world.solid.addPost(x, z, 0.17, y - 0.5, y + 8.6, 'floodlight');
}

export function buildPitches(world, mats, parent, rng) {
  const list = (world.areas ?? []).filter((a) => a[0] === 'pitch');
  for (const area of list) {
    const sport = area[2] || 'soccer';
    const flat = area[3];
    const pts = [];
    for (let i = 0; i < flat.length - 2; i += 2) pts.push([flat[i], flat[i + 1]]);
    if (pts.length < 3) continue;
    const poly = new Float32Array(pts.flat());
    const fr = frameOf(poly);
    const halfL = Math.max(4, fr.halfL), halfW = Math.max(3, fr.halfW);
    const P = (u, v) => [fr.cx + fr.bx * u + fr.nx * v, fr.cz + fr.bz * u + fr.nz * v];
    const center = [fr.cx, fr.cz];
    const k = new Kit(`pitch_${area[0]}_${area[1] || area[2] || 'x'}_${Math.round(fr.cx)}_${Math.round(fr.cz)}`);
    const m = k.plain();
    const yC = world.terrain(fr.cx, fr.cz);

    if (sport === 'soccer') {
      const mL = halfL - 1.6, mW = halfW - 1.4;
      rectLines(k, world, P, -mL, mL, -mW, mW, 0.13);
      paintLine(k, world, ...P(0, -mW), ...P(0, mW), 0.12);
      paintCircle(k, world, (cu, sv) => P(cu * 3.0, sv * 3.0)[0], (cu, sv) => P(cu * 3.0, sv * 3.0)[1], 3, 20);
      for (const s of [-1, 1]) {
        rectLines(k, world, P, s * mL, s * (mL - 4.8), -Math.min(mW * 0.62, 8), Math.min(mW * 0.62, 8), 0.11);
      }
      // Goals at both short ends.
      for (const s of [-1, 1]) {
        const gx = fr.cx + fr.bx * (s * (mL - 0.5)) + fr.nx * 0, gz = fr.cz + fr.bz * (s * (mL - 0.5));
        const gh = 2.0, gw = Math.min(5.0, mW * 1.2);
        goal(m, world, gx, gz, fr.heading + (s < 0 ? Math.PI : 0), gw, gh, s < 0 ? 1 : -1, k);
      }
      // Cage and four floodlights.
      let bestSide = 0, bestScore = 99;
      for (let side = 0; side < 4; side++) {
        const q = side === 0 ? P(0, -halfW - 1.5) : side === 1 ? P(halfL + 1.5, 0) : side === 2 ? P(0, halfW + 1.5) : P(-halfL - 1.5, 0);
        const sf = world.surface(q[0], q[1]);
        const score = sf === 1 || sf === 3 ? 0 : sf === 6 || sf === 7 || sf === 8 || sf === 9 ? 1 : sf === 0 ? 4 : 2;
        if (score < bestScore) { bestScore = score; bestSide = side; }
      }
      cage(k, world, P, halfL, halfW, bestSide, 0);
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        let placed = false;
        for (const shrink of [0.9, 0.2, -0.7, -1.4]) {
          const q = P(su * (halfL + shrink), sv * (halfW + shrink));
          if (!clearOfRoad(world, q[0], q[1])) continue;
          floodlight(k.plain(), world, q[0], q[1]);
          placed = true;
          break;
        }
        if (!placed) continue;
      }
    } else if (sport === 'basketball') {
      const mL = Math.max(4, halfL - 1.2), mW = Math.max(3, halfW - 1.0);
      rectLines(k, world, P, -mL, mL, -mW, mW, 0.11);
      paintLine(k, world, ...P(0, -mW), ...P(0, mW), 0.11);
      paintCircle(k, world, (cu, sv) => P(cu * 1.8, sv * 1.8)[0], (cu, sv) => P(cu * 1.8, sv * 1.8)[1], 1.8, 16);
      for (const s of [-1, 1]) {
        rectLines(k, world, P, s * mL, s * (mL - 4.2), -Math.min(mW * 0.55, 2.6), Math.min(mW * 0.55, 2.6), 0.1);
        const hx = fr.cx + fr.bx * (s * (mL + 0.25));
        const hz = fr.cz + fr.bz * (s * (mL + 0.25));
        basketballHoop(m, world, hx, hz, fr.heading + (s < 0 ? Math.PI : 0), -1, k);
      }
    } else if (sport === 'tennis') {
      const mL = Math.max(4, halfL - 1.0), mW = Math.max(3, halfW - 1.0);
      const courts = Math.max(1, Math.min(4, Math.round((mL * 2) / 23.5)));
      if (courts === 1) {
        rectLines(k, world, P, -mL, mL, -mW, mW, 0.09);
        rectLines(k, world, P, -mL, mL, -mW + 1.4, mW - 1.4, 0.08);
        paintLine(k, world, ...P(0, -mW + 1.4), ...P(0, mW - 1.4), 0.07);
        paintLine(k, world, ...P(-mL * 0.45, -mW + 1.4), ...P(-mL * 0.45, mW - 1.4), 0.07);
        paintLine(k, world, ...P(mL * 0.45, -mW + 1.4), ...P(mL * 0.45, mW - 1.4), 0.07);
        paintLine(k, world, ...P(-mL * 0.45, 0), ...P(mL * 0.45, 0), 0.07);
      } else {
        rectLines(k, world, P, -mL, mL, -mW, mW, 0.09);
        const step = (mL * 2) / courts;
        for (let c = 0; c < courts; c++) {
          const cu = -mL + (c + 0.5) * step;
          rectLines(k, world, P, cu - step * 0.42, cu + step * 0.42, -mW + 1.5, mW - 1.5, 0.08);
          paintLine(k, world, ...P(cu - step * 0.42, 0), ...P(cu + step * 0.42, 0), 0.07);
        }
      }
      const netPositions = courts === 1 ? [0] : Array.from({ length: courts }, (_, i) => -mL + (i + 0.56) * ((mL * 2) / courts));
      for (const nu of netPositions) {
        const np = P(nu, 0);
        tennisNet(m, world, np[0], np[1], fr.heading + Math.PI / 2, Math.min(mW * 2 - 1.5, 11.8), k);
      }
      let bestSide = 0, bestScore = 99;
      for (let side = 0; side < 4; side++) {
        const q = side === 0 ? P(0, -halfW - 1.5) : side === 1 ? P(halfL + 1.5, 0) : side === 2 ? P(0, halfW + 1.5) : P(-halfL - 1.5, 0);
        const sf = world.surface(q[0], q[1]);
        const score = sf === 1 || sf === 3 ? 0 : sf === 6 || sf === 7 || sf === 8 || sf === 9 ? 1 : sf === 0 ? 4 : 2;
        if (score < bestScore) { bestScore = score; bestSide = side; }
      }
      cage(k, world, P, halfL, halfW, bestSide, 0);
    } else {
      const mL = Math.max(3, halfL - 1), mW = Math.max(2, halfW - 1);
      rectLines(k, world, P, -mL, mL, -mW, mW, 0.1);
    }
    k.flush(parent, mats, { range: 400 });
  }
}
