/** Building sites, the industrial-estate arch and the open Ataevler market. */
import { buildStall } from '../stall.js';
import { seeded, clamp } from '../../core/g.js';
import * as THREE from '../../vendor/three.module.min.js';
import {
  Kit, M, use, face, rod, bar, quadOut, triOut, frameOf, pointInPoly, polyBounds,
  findSpot, freeWalk, insideBuilding, solidBlocked,
} from './kit.js';
import { inCity } from '../bounds.js';

const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);

function freeSite(world, x, z, r, occ) {
  if (!freeWalk(world, x, z, r)) return false;
  const s = world.surface(x, z);
  if (![1, 3, 5, 6, 7, 8, 9].includes(s)) return false;
  for (let q = 0; q < 12; q++) {
    const a = (q / 12) * Math.PI * 2;
    for (const rr of [r * 0.6, r + 0.5]) {
      const qx = x + Math.sin(a) * rr, qz = z + Math.cos(a) * rr;
      if ([0, 2, 4, 10].includes(world.surface(qx, qz)) || insideBuilding(world, qx, qz)) return false;
    }
  }
  for (const o of occ) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
  return true;
}

function towerCrane(k, world, x, z, H, heading) {
  const m = k.plain();
  const g = world.terrain(x, z);
  const baseY = g + 0.55;
  use(m, 'plain', 0x9d9c95, 0.95);
  m.box(x, g + 0.2, z, 2.4, 0.9, 2.4);
  use(m, 'plain', 0xd7a51f, 0.85);
  const half = 0.62;
  const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
  const panels = Math.max(5, Math.round(H / 4.2));
  const py = (i) => baseY + (H * i) / panels;
  // Mast lattice.
  for (let p = 0; p < panels; p++) {
    const y0 = py(p), y1 = py(p + 1);
    for (let q = 0; q < 4; q++) {
      const [cx, cz] = corners[q];
      const [nx, nz] = corners[(q + 1) % 4];
      bar(m, [x + cx * 1.05, y0, z + cz * 1.05], [x + cx, y1, z + cz], 0.09, 0.09);
      if (p > 0) bar(m, [x + cx, y0, z + cz], [x + nx, y0, z + nz], 0.065, 0.065);
      if ((p + q) % 2) bar(m, [x + cx, y0, z + cz], [x + nx, y1, z + nz], 0.055, 0.055);
      else bar(m, [x + nx, y0, z + nz], [x + cx, y1, z + cz], 0.055, 0.055);
    }
  }
  const top = baseY + H;
  // Slewing unit, cab, jib and counter-jib.
  use(m, 'plain', 0xcfa01c, 0.85);
  m.box(x, top + 0.35, z, 1.7, 0.7, 1.7);
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const W = (lx, y, lz) => [x + cos * lx + sin * lz, y, z - sin * lx + cos * lz];
  const jibL = clamp(H * 0.78, 22, 36);
  const jibY = top + 1.45;
  // Triangular jib.
  const tip = W(0, jibY, jibL);
  const back = W(0, jibY, -jibL * 0.34);
  for (const s of [-1, 1]) {
    const a = W(s * 0.42, jibY, 0.6), b = W(s * 0.32, jibY, jibL);
    bar(m, a, b, 0.085, 0.085);
    bar(m, a, W(s * 0.32, jibY, -jibL * 0.34), 0.085, 0.085);
  }
  bar(m, W(0, jibY + 1.15, 0), tip, 0.075, 0.075);
  bar(m, W(0, jibY + 1.15, 0), back, 0.075, 0.075);
  for (let q = 0; q < Math.floor(jibL / 3.2); q++) {
    const t0 = q / Math.floor(jibL / 3.2), t1 = (q + 1) / Math.floor(jibL / 3.2);
    for (const s of [-1, 1]) {
      const z0 = jibL * t0, z1 = jibL * t1;
      bar(m, W(s * 0.4 * (1 - t0 * 0.25), jibY, z0), W(s * 0.4 * (1 - t1 * 0.25), jibY, z1), 0.055, 0.055);
      if (q % 2 === 0) bar(m, W(s * 0.4 * (1 - t0 * 0.25), jibY, z0), W(0, jibY + 1.15 * (1 - t1), z1), 0.045, 0.045);
      else bar(m, W(s * 0.4 * (1 - t1 * 0.25), jibY, z1), W(0, jibY + 1.15 * (1 - t0), z0), 0.045, 0.045);
    }
  }
  // Counterweight and operator cab.
  use(m, 'plain', 0x9e9b92, 0.9);
  const cw = W(0, jibY - 0.35, -jibL * 0.34 + 0.5);
  m.at(cw[0], cw[1], cw[2], heading, () => {
    m.box(0, 0, 0, 1.5, 1.15, 2.0);
  });
  use(m, 'plain', 0xe9e7dd, 0.85);
  const cab = W(1.25, baseY + H + 1.7, 0.5);
  m.at(cab[0], cab[1], cab[2], heading, () => {
    m.box(0, 0, 0, 1.1, 1.5, 1.5);
    use(m, 'glass', 0x3f6370, 0.9);
    m.box(0.44, 0.15, 0.42, 0.24, 1.0, 1.1);
  });
  // Trolley cable and hook.
  use(m, 'iron', 0x2f3233, 0.85);
  const trolley = W(0, jibY - 0.15, jibL * 0.62);
  const hx = trolley[0], hz = trolley[2];
  const hookY = Math.max(g + 7.5, top - 11);
  rod(m, [hx, jibY - 0.1, hz], [hx, hookY + 0.5, hz], 0.028, 0.028, 4);
  use(m, 'plain', 0xcfa01c, 0.85);
  m.box(hx, hookY + 0.35, hz, 0.5, 0.45, 0.34);
  use(m, 'iron', 0x333637, 0.85);
  m.box(hx, hookY - 0.12, hz, 0.14, 0.55, 0.12);
  world.solid.addPost(x, z, 1.25, g - 1, g + 4, 'crane');
  return { x, z, H, jibL };
}

function brickStacks(k, world, x, z, heading) {
  const m = k.plain();
  const gy = world.terrain(x, z);
  m.at(x, gy, z, heading, () => {
    use(m, 'plain', 0x9a7a4c, 0.9);
    m.box(0, 0.08, 0, 1.5, 0.16, 1.1);
    use(m, 'plain', 0xa94c35, 0.92);
    for (let l = 0; l < 4; l++) {
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {
          if ((l + i + j) % 7 === 0) continue;
          m.box(-0.5 + i * 0.5 + (l % 2) * 0.03, 0.2 + l * 0.16 + 0.07, -0.28 + j * 0.56, 0.46, 0.14, 0.5);
        }
      }
    }
  });
  world.solid.addPost(x, z, 0.75, gy - 1, gy + 0.9, 'bricks');
}

function sandHeap(k, world, x, z) {
  const m = k.plain();
  const gy = world.terrain(x, z);
  use(m, 'plain', 0xcbb47d, 0.95);
  m.tube(x, gy - 0.1, z, 2.1, 0.16, 1.35, 12, true);
  m.tube(x + 0.6, gy - 0.1, z + 0.4, 0.8, 0.1, 0.4, 8, true);
  world.solid.addPost(x, z, 1.8, gy - 1, gy + 1.1, 'sand');
}

function mixer(k, world, x, z, heading) {
  const m = k.plain();
  const gy = world.terrain(x, z);
  m.at(x, gy, z, heading, () => {
    use(m, 'steel', 0x6c7376, 0.85);
    bar(m, [-0.8, 0.55, -0.45], [0.8, 0.55, -0.45], 0.08, 0.08);
    bar(m, [-0.8, 0.55, 0.45], [0.8, 0.55, 0.45], 0.08, 0.08);
    for (const sx of [-0.8, 0.8]) for (const sz of [-0.45, 0.45]) rod(m, [sx, 0, sz], [sx, 0.55, sz], 0.05, 0.05, 4);
    for (const sx of [-0.8, 0.8]) m.tube(sx, 0.12, -0.1, 0.28, 0.28, 0.12, 10, true);
    use(m, 'plain', 0xd6d2c6, 0.85);
    m.box(0.25, 0.62, 0, 0.7, 0.5, 0.55);
    use(m, 'plain', 0xe1a125, 0.85);
    // Tilted drum made of two cones.
    const old = m.m;
    const mat = new THREE.Matrix4().makeRotationZ(-0.55).setPosition(0.05, 1.05, 0);
    m.m = old ? old.clone().multiply(mat) : mat;
    m.tube(0, 0, 0, 0.28, 0.5, 0.9, 12, true);
    m.tube(0, 0.9, 0, 0.5, 0.18, 0.42, 12, true);
    m.m = old;
    use(m, 'steel', 0x8b9092, 0.85);
    rod(m, [0.35, 0.65, 0.3], [0.75, 1.15, 0.2], 0.035, 0.035, 4);
    m.box(0.9, 0.95, 0.15, 0.25, 0.06, 0.6);
  });
  world.solid.addPost(x, z, 0.8, gy - 1, gy + 1.6, 'mixer');
}

function siteHut(k, world, x, z, heading) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  const w = 4.4, d = 2.5, h = 2.45;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const loc = (lx, lz) => [x + cos * lx + sin * lz, z - sin * lx + cos * lz];
  m.at(x, y, z, heading, () => {
    use(m, 'plain', 0xb7bcc0, 0.9);
    m.box(0, 0.08, 0, w + 0.2, 0.16, d + 0.2);
    use(m, 'plain', 0x5f84a6, 0.82);
    m.box(0, h / 2, -d / 2, w, h, 0.12);
    m.box(-w / 2, h / 2, 0, 0.12, h, d);
    m.box(w / 2, h / 2, 0, 0.12, h, d);
    m.box(-w / 2 + 1.7, h / 2, d / 2, w - 3.4, h, 0.12);
    m.box(w / 2 - 0.6, h / 2, d / 2, 1.0, h, 0.12);
    use(m, 'plain', 0x35393b, 0.85);
    m.box(0.15, 1.0, d / 2 + 0.02, 1.05, 1.95, 0.05);
    use(m, 'glass', 0x6f8ea0, 0.85);
    m.box(-1.25, 1.45, d / 2 + 0.01, 1.0, 0.85, 0.05);
    use(m, 'plain', 0xd0d4d5, 0.85);
    m.box(0, h + 0.12, 0, w + 0.5, 0.22, d + 0.5);
    use(m, 'plain', 0x3a3e40, 0.85);
    m.box(0, 0.04, d / 2 + 0.55, w * 0.75, 0.08, 1.0);
  });
  const pA = loc(-w / 2, -d / 2), pB = loc(w / 2, -d / 2), pC = loc(w / 2, d / 2), pD = loc(-w / 2, d / 2);
  const seg = (a, b) => world.solid.addSeg(a[0], a[1], b[0], b[1], y - 1, y + h, 'site-hut');
  seg(pA, pB); seg(pA, pD); seg(pB, pC);
  seg(pD, loc(-0.4, d / 2)); seg(loc(0.72, d / 2), pC);
}

function hoarding(k, world, b, rng) {
  const m = k.plain();
  const box = { x0: b.x0 - 9.5, x1: b.x1 + 9.5, z0: b.z0 - 9.5, z1: b.z1 + 9.5 };
  const sides = [
    { a: [box.x0, box.z0], b: [box.x1, box.z0], n: [0, -1] },
    { a: [box.x1, box.z0], b: [box.x1, box.z1], n: [1, 0] },
    { a: [box.x1, box.z1], b: [box.x0, box.z1], n: [0, 1] },
    { a: [box.x0, box.z1], b: [box.x0, box.z0], n: [-1, 0] },
  ];
  const bad = (x, z) => [0, 2, 4, 10].includes(world.surface(x, z)) || insideBuilding(world, x, z);
  // Pick a gate bay on the side nearest a road whose whole opening stays off the road.
  const road = world.nearestRoad(b.x, b.z);
  let gateSide = -1, gateT = 0.5, bestD = 1e18;
  for (let i = 0; i < 4; i++) {
    const s = sides[i];
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const dx = (s.b[0] - s.a[0]) / L, dz = (s.b[1] - s.a[1]) / L;
    for (let t = 0.16; t <= 0.84; t += 0.04) {
      const px = s.a[0] + (s.b[0] - s.a[0]) * t, pz = s.a[1] + (s.b[1] - s.a[1]) * t;
      let ok = true;
      for (const u of [-2.9, -1.5, 0, 1.5, 2.9]) {
        for (const v of [-0.55, 0, 0.55]) {
          const qx = px + dx * u + s.n[0] * v, qz = pz + dz * u + s.n[1] * v;
          if (bad(qx, qz)) { ok = false; break; }
        }
        if (!ok) break;
      }
      if (!ok) continue;
      const d = road ? (px - road.x) ** 2 + (pz - road.z) ** 2 : 1;
      if (d < bestD) { bestD = d; gateSide = i; gateT = t; }
    }
  }
  let gateMid = null, gateDir = null, gateN = null;
  if (gateSide >= 0) {
    const s = sides[gateSide];
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    gateMid = [s.a[0] + (s.b[0] - s.a[0]) * gateT, s.a[1] + (s.b[1] - s.a[1]) * gateT];
    gateDir = [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L];
    gateN = s.n;
  }
  let built = 0;
  for (let i = 0; i < 4; i++) {
    const s = sides[i];
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const n = Math.max(1, Math.round(L / 4));
    for (let q = 0; q < n; q++) {
      const t0 = q / n, t1 = (q + 1) / n;
      const ax = s.a[0] + (s.b[0] - s.a[0]) * t0, az = s.a[1] + (s.b[1] - s.a[1]) * t0;
      const bx = s.a[0] + (s.b[0] - s.a[0]) * t1, bz = s.a[1] + (s.b[1] - s.a[1]) * t1;
      const midx = (ax + bx) / 2, midz = (az + bz) / 2;
      if (i === gateSide && Math.hypot(midx - gateMid[0], midz - gateMid[1]) < 3.0) continue;
      let ok = true;
      for (let t = 0; t <= 1.001; t += 0.125) {
        const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        for (const off of [-0.32, 0, 0.32]) {
          if (bad(px + s.n[0] * off, pz + s.n[1] * off)) { ok = false; break; }
        }
        if (!ok) break;
      }
      if (!ok) continue;
      const ya = world.terrain(ax, az), yb = world.terrain(bx, bz);
      const h = 2.45;
      use(m, 'plain', 0x8d9aa0, 0.88);
      const nx = s.n[0], nz = s.n[1];
      quadOut(m, [ax, ya, az], [bx, yb, bz], [bx, yb + h, bz], [ax, ya + h, az], nx, 0, nz);
      quadOut(m, [bx, yb, bz], [ax, ya, az], [ax, ya + h, az], [bx, yb + h, bz], -nx, 0, -nz);
      for (let r = 0; r < 3; r++) {
        const fx = ax + (bx - ax) * ((r + 0.5) / 3), fz = az + (bz - az) * ((r + 0.5) / 3);
        bar(m, [fx, world.terrain(fx, fz) + 0.05, fz], [fx, world.terrain(fx, fz) + h + 0.05, fz], 0.045, 0.06);
      }
      world.solid.addSeg(ax, az, bx, bz, Math.min(ya, yb) - 1, Math.max(ya, yb) + h, 'hoarding');
      built++;
    }
  }
  if (gateMid) {
    const mid = gateMid, dx = gateDir[0], dz = gateDir[1], s = { n: gateN };
    for (const side of [-1, 1]) {
      const gx = mid[0] + dx * side * 2.6, gz = mid[1] + dz * side * 2.6;
      const gy = world.terrain(gx, gz);
      use(m, 'steel', 0x5f686b, 0.85);
      m.tube(gx, gy - 0.3, gz, 0.075, 0.07, 3.1, 5, false);
      m.box(gx, gy + 3.05, gz, 0.24, 0.22, 0.24);
      world.solid.addPost(gx, gz, 0.12, gy - 1, gy + 3.1, 'gate');
    }
    const gy = world.terrain(mid[0], mid[1]);
    use(m, 'steel', 0x5f686b, 0.85);
    bar(m, [mid[0] - dx * 2.7, gy + 3.02, mid[1] - dz * 2.7], [mid[0] + dx * 2.7, gy + 3.02, mid[1] + dz * 2.7], 0.13, 0.13);
    const hx = mid[0] - dx * 2.5, hz = mid[1] - dz * 2.5;
    const gx = hx + s.n[0] * 2.4, gz = hz + s.n[1] * 2.4;
    let leafOk = true;
    for (let t = 0; t <= 1.001; t += 0.25) {
      const lx = hx + (gx - hx) * t, lz = hz + (gz - hz) * t;
      for (const off of [-0.2, 0, 0.2]) {
        if (bad(lx + s.n[0] * off, lz + s.n[1] * off)) { leafOk = false; break; }
      }
      if (!leafOk) break;
    }
    if (leafOk) {
      use(m, 'plain', 0x9aa5aa, 0.88);
      quadOut(m, [hx, gy + 0.1, hz], [gx, gy + 0.1, gz], [gx, gy + 2.2, gz], [hx, gy + 2.2, hz], -dx, 0, -dz);
      quadOut(m, [gx, gy + 0.1, gz], [hx, gy + 0.1, hz], [hx, gy + 2.2, hz], [gx, gy + 2.2, gz], dx, 0, dz);
    }
  }
  return built;
}

function scaffold(k, world, b) {
  const m = k.plain();
  const faces = [];
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const ax = b.pts[i * 2], az = b.pts[i * 2 + 1];
    const bx = b.pts[j * 2], bz = b.pts[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 8) continue;
    let nx = -(bz - az) / L, nz = (bx - ax) / L;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if ((mx - b.x) * nx + (mz - b.z) * nz < 0) { nx = -nx; nz = -nz; }
    faces.push({ ax, az, bx, bz, L, nx, nz, score: L });
  }
  faces.sort((a, b2) => b2.score - a.score);
  let used = 0;
  for (const f of faces) {
    if (used >= 2) break;
    let ok = true;
    for (let t = 0; t <= 1.001; t += 0.05) {
      for (const off of [0.55, 0.95, 1.35]) {
        const px = f.ax + (f.bx - f.ax) * t + f.nx * off, pz = f.az + (f.bz - f.az) * t + f.nz * off;
        const sf = world.surface(px, pz);
        if ([0, 2, 4, 10].includes(sf) || insideBuilding(world, px, pz, b)) { ok = false; break; }
      }
      if (!ok) break;
    }
    if (!ok) continue;
    used++;
    const top = b.top + 1.1;
    const bays = Math.max(2, Math.round(f.L / 2.2));
    const h = top - Math.min(world.terrain(f.ax, f.az), world.terrain(f.bx, f.bz));
    const levels = Math.max(2, Math.floor(h / 2.1));
    use(m, 'steel', 0x8b9194, 0.85);
    for (let q = 0; q <= bays; q++) {
      const t = q / bays;
      const px = f.ax + (f.bx - f.ax) * t + f.nx * 0.85, pz = f.az + (f.bz - f.az) * t + f.nz * 0.85;
      const gy = world.terrain(px, pz);
      m.tube(px, gy - 0.3, pz, 0.045, 0.045, top - gy + 0.3, 4, false);
    }
    const A = [f.ax + f.nx * 0.85, f.az + f.nz * 0.85], B = [f.bx + f.nx * 0.85, f.bz + f.nz * 0.85];
    const ya = world.terrain(A[0], A[1]), yb = world.terrain(B[0], B[1]);
    for (let l = 0; l <= levels; l++) {
      const hf = l / levels;
      const yA = ya + (top - ya) * hf, yB = yb + (top - yb) * hf;
      bar(m, [A[0], yA, A[1]], [B[0], yB, B[1]], 0.055, 0.055);
      if (l > 0 && l % 2 === 0) {
        use(m, 'plain', 0x9a7a4e, 0.9);
        bar(m, [A[0], yA + 0.07, A[1]], [B[0], yB + 0.07, B[1]], 0.34, 0.055);
        use(m, 'steel', 0x8b9194, 0.85);
      }
    }
    for (let q = 0; q < bays; q += 2) {
      const t0 = q / bays, t1 = Math.min(1, (q + 1) / bays);
      const x0 = f.ax + (f.bx - f.ax) * t0 + f.nx * 0.85, z0 = f.az + (f.bz - f.az) * t0 + f.nz * 0.85;
      const x1 = f.ax + (f.bx - f.ax) * t1 + f.nx * 0.85, z1 = f.az + (f.bz - f.az) * t1 + f.nz * 0.85;
      const t = (q + 0.5) / bays;
      bar(m, [x0, world.terrain(x0, z0), z0], [x1, Math.min(top, world.terrain(x1, z1) + 5), z1], 0.04, 0.04);
    }
    world.solid.addSeg(A[0], A[1], B[0], B[1], Math.min(ya, yb) - 1, top, 'scaffold');
  }
}

function buildSite(world, mats, parent, site, idx, rng) {
  const [sx, sz] = site;
  let b = null;
  let bd = 1e9;
  for (const q of world.buildings) {
    if (q.style !== 'construction') continue;
    const d = (q.x - sx) ** 2 + (q.z - sz) ** 2;
    if (d < bd) { bd = d; b = q; }
  }
  if (!b) return;
  const k = new Kit(`site_${idx}`);
  const occ = [];
  const H = idx === 2 ? 45 : 31 + Math.round(rng() * 8);
  const craneSpot = findSpot(world, b.x, b.z, 30, (x, z) => freeSite(world, x, z, 2.2, occ) && Math.hypot(x - b.x, z - b.z) > 8, 2.2) ?? { x: b.x + 12, z: b.z + 8 };
  const road = world.nearestRoad(craneSpot.x, craneSpot.z);
  const heading = road ? Math.atan2(road.tx, road.tz) + 0.6 : rng() * 6;
  towerCrane(k, world, craneSpot.x, craneSpot.z, H, heading);
  occ.push({ x: craneSpot.x, z: craneSpot.z, r: 4 });
  const spot = (r, rad = 26) => {
    const p = findSpot(world, b.x, b.z, rad, (x, z) => freeSite(world, x, z, r, occ) && !(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1), 2);
    if (p) occ.push({ x: p.x, z: p.z, r: r + 1 });
    return p;
  };
  const hutS = spot(2.7);
  if (hutS) siteHut(k, world, hutS.x, hutS.z, heading + Math.PI);
  const mixS = spot(1.3);
  if (mixS) mixer(k, world, mixS.x, mixS.z, heading);
  const brick = spot(1.2);
  if (brick) brickStacks(k, world, brick.x, brick.z, heading);
  const brick2 = spot(1.2);
  if (brick2) brickStacks(k, world, brick2.x, brick2.z, heading + 1.5);
  const sand = spot(2.4);
  if (sand) sandHeap(k, world, sand.x, sand.z);
  hoarding(k, world, b, rng);
  scaffold(k, world, b);
  k.flush(parent, mats, { range: 430 });
  return { site, crane: { x: craneSpot.x, z: craneSpot.z, h: H }, building: b.id };
}

/* ---------- market and estate ---------- */

function buildMarket(world, mats, parent, rng) {
  let area = null, best = 1e9;
  for (const a of world.areas ?? []) {
    if (a[0] !== 'market') continue;
    const bx = polyBounds(a[3]);
    const d = Math.hypot((bx.x0 + bx.x1) / 2 - 582, (bx.z0 + bx.z1) / 2 - 575);
    if (d < best) { best = d; area = a; }
  }
  if (!area) return;
  const flat = area[3];
  const n = (flat.length - 2) / 2;
  const poly = [];
  for (let i = 0; i < flat.length - 2; i += 2) poly.push(flat[i], flat[i + 1]);
  const fr = frameOf(poly);
  const k = new Kit('ataevler_market');
  const P = (u, v) => [fr.cx + fr.bx * u + fr.nx * v, fr.cz + fr.bz * u + fr.nz * v];
  let count = 0;
  const rows = Math.max(2, Math.floor((fr.halfW * 2 - 5) / 4.4));
  for (let r = 0; r < rows; r++) {
    const v = -fr.halfW + 3.2 + r * 4.4;
    const color = r % 2 ? 0x1f5fa8 : 0xe27a1e;
    for (let u = -fr.halfL + 2.2; u <= fr.halfL - 2.2; u += 3.15) {
      const c = P(u, v);
      if (!pointInPoly(poly, c[0], c[1], n)) continue;
      let ok = true;
      for (const [du, dv] of [[-1.5, -1.0], [1.5, -1.0], [1.5, 1.0], [-1.5, 1.0]]) {
        const q = P(u + du, v + dv);
        if (!pointInPoly(poly, q[0], q[1], n)) { ok = false; break; }
        const sf = world.surface(q[0], q[1]);
        if ([0, 2, 4, 10].includes(sf) || insideBuilding(world, q[0], q[1])) { ok = false; break; }
      }
      if (!ok || solidBlocked(world, c[0], c[1], world.terrain(c[0], c[1]), 1.0)) continue;
      buildStall(k, world, c[0], c[1], fr.heading + Math.PI / 2, color, rng);
      count++;
    }
  }
  k.flush(parent, mats, { range: 340 });
  world.market = { stalls: count, x: fr.cx, z: fr.cz };
}

function findArchSpot(world, tx, tz) {
  const cands = [];
  for (const road of world.roads ?? []) {
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1], b = road.pts[i];
      const L = b.s - a.s;
      if (L < 4) continue;
      const n = Math.max(1, Math.ceil(L / 3));
      for (let q = 0; q <= n; q++) {
        const t = q / n;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        const d = Math.hypot(x - tx, z - tz);
        if (d > 95) continue;
        const tx0 = (b.x - a.x) / L, tz0 = (b.z - a.z) / L;
        const nx = -tz0, nz = tx0;
        const off = road.width / 2 + 1.05;
        let ok = true;
        for (const side of [-1, 1]) {
          const px = x + nx * side * off, pz = z + nz * side * off;
          if (!inCity(px, pz, 4)) { ok = false; break; }
          const sf = world.surface(px, pz);
          if (sf === 0 || sf === 4 || sf === 10 || insideBuilding(world, px, pz)) { ok = false; break; }
        }
        if (ok) cands.push({ x, z, tx: tx0, tz: tz0, width: road.width, d, road });
      }
    }
  }
  cands.sort((a, b) => a.d - b.d);
  return cands[0] ?? null;
}

function buildEstateArch(world, mats, parent) {
  const spot = findArchSpot(world, -900, 1130);
  if (!spot) return;
  const k = new Kit('kucuk_sanayi_arch');
  const m = k.plain();
  const { x, z, tx, tz, width } = spot;
  const nx = -tz, nz = tx;
  const off = width / 2 + 0.95;
  const col = [];
  for (const side of [-1, 1]) {
    const px = x + nx * side * off, pz = z + nz * side * off;
    const gy = world.terrain(px, pz);
    col.push({ x: px, z: pz, gy });
  }
  const gRoad = Math.max(...[-1, -0.5, 0, 0.5, 1].map((f) => world.terrain(x + nx * f * width * 0.5, z + nz * f * width * 0.5)));
  const clear = 5.35;
  const beamY = gRoad + clear;
  const topY = beamY + 2.05;
  for (const c of col) {
    use(m, 'plain', 0x8e9598, 0.9);
    m.tube(c.x, c.gy - 0.6, c.z, 0.44, 0.36, topY - c.gy + 0.6, 8, false);
    m.box(c.x, c.gy + 0.25, c.z, 1.25, 0.5, 1.25);
    use(m, 'plain', 0x234f86, 0.85);
    m.box(c.x, beamY - 0.2, c.z, 0.88, 0.42, 0.88);
    world.solid.addPost(c.x, c.z, 0.5, c.gy - 1, c.gy + 3, 'estate-arch');
  }
  const A = col[0], B = col[1];
  use(m, 'steel', 0x234f86, 0.85);
  bar(m, [A.x, topY - 0.45, A.z], [B.x, topY - 0.45, B.z], 0.26, 0.32);
  bar(m, [A.x, beamY + 0.15, A.z], [B.x, beamY + 0.15, B.z], 0.22, 0.28);
  for (let q = 0; q <= 8; q++) {
    const t = q / 8;
    const px = A.x + (B.x - A.x) * t, pz = A.z + (B.z - A.z) * t;
    const diag = q % 2 ? [A.x + (B.x - A.x) * Math.min(1, t + 0.09), topY - 0.45] : [topY - 0.45];
    if (q < 8) {
      const t2 = (q + 1) / 8;
      const qx = A.x + (B.x - A.x) * t2, qz = A.z + (B.z - A.z) * t2;
      bar(m, q % 2 ? [px, topY - 0.45, pz] : [px, beamY + 0.15, pz], q % 2 ? [qx, beamY + 0.15, qz] : [qx, topY - 0.45, qz], 0.075, 0.075);
    }
  }
  const heading = Math.atan2(tx, tz);
  const mk = k.map();
  mk.at(x, 0, z, heading, () => {
    mk.data = [0, 0.45, 0, 0.35];
    mk.color = [1, 1, 1];
    face(mk, width + 1.2, 1.42, (beamY + topY) / 2, 0, mats.uv('kucuk'), true);
  });
  k.plain();
  // Sign box behind the canvas face.
  use(m, 'plain', 0x1e4678, 0.85);
  m.at(x, 0, z, heading, () => {
    m.box(0, (beamY + topY) / 2, 0, width + 1.4, 1.55, 0.16);
  });
  k.flush(parent, mats, { range: 480 });
  world.estateArch = { x, z, heading, clearance: clear };
}

export function buildSites(world, mats, parent, rng) {
  const sites = [[-1077, -168], [-1150, 274], [-731, 403], [-953, -74], [-671, 289], [-856, -40]];
  world.buildingSites = [];
  for (let i = 0; i < sites.length; i++) {
    const info = buildSite(world, mats, parent, sites[i], i, rng);
    if (info) world.buildingSites.push(info);
  }
  buildMarket(world, mats, parent, rng);
  buildEstateArch(world, mats, parent);
}
