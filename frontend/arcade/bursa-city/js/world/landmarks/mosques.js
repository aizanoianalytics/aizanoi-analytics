/** Mosques: lead domes, drums, porticoes, minarets, courtyards and şadırvans. */
import { seeded, clamp } from '../../core/g.js';
import {
  Kit, M, use, face, rod, bar, quadOut, triOut, dome, roofSlab, inscribed, wallDistance,
  pointInPoly, findSpot, freeWalk, insideBuilding, solidBlocked,
} from './kit.js';
import { inCity } from '../bounds.js';

const LEAD = 0x707a80;
const STONE = 0xd8cfbc;
const BRASS = 0xd6ae4a;
const GREEN = 0x2fb45c;
const WHITE = 0xf4f0dc;

function drumWindows(m, x, y, z, R, dh, count = 8) {
  const inR = R * Math.cos(Math.PI / count);
  for (let k = 0; k < count; k++) {
    const a = ((k + 0.5) / count) * Math.PI * 2;
    const nx = Math.sin(a), nz = Math.cos(a);
    const tx = Math.cos(a), tz = -Math.sin(a);
    const px = x + nx * (inR + 0.04), pz = z + nz * (inR + 0.04);
    const w = Math.min(0.95, Math.max(0.48, (2 * Math.PI * inR) / count * 0.34));
    const h = dh * 0.5;
    const y0 = y + dh * 0.2, y1 = y0 + h;
    use(m, 'glass', 0x1d2830);
    const a0 = [px - tx * w / 2, y0, pz - tz * w / 2];
    const b0 = [px + tx * w / 2, y0, pz + tz * w / 2];
    const b1 = [px + tx * w / 2, y1, pz + tz * w / 2];
    const a1 = [px - tx * w / 2, y1, pz - tz * w / 2];
    quadOut(m, a0, b0, b1, a1, nx, 0, nz);
    const ap = [px, y1 + w * 0.55, pz];
    triOut(m, a1, b1, ap, nx, 0, nz);
    use(m, 'plain', STONE, 0.96);
    const o = 0.07;
    quadOut(m,
      [px - tx * (w / 2 + o) - nx * o, y0 - o, pz - tz * (w / 2 + o) - nz * o],
      [px + tx * (w / 2 + o) - nx * o, y0 - o, pz + tz * (w / 2 + o) - nz * o],
      [px + tx * (w / 2 + o) - nx * o, y1 + o, pz + tz * (w / 2 + o) - nz * o],
      [px - tx * (w / 2 + o) - nx * o, y1 + o, pz - tz * (w / 2 + o) - nz * o], nx, 0, nz);
  }
}

function alem(m, x, y, z, h = 2.6) {
  use(m, 'gloss', BRASS);
  rod(m, [x, y, z], [x, y + h, z], 0.075, 0.04, 6);
  m.sphere(x, y + h * 0.32, z, 0.2, 8, 5);
  m.sphere(x, y + h * 0.58, z, 0.14, 8, 5);
  m.sphere(x, y + h * 0.76, z, 0.1, 8, 4);
  // Crescent as two short curved bars.
  for (const s of [-1, 1])
    bar(m, [x + s * 0.16, y + h * 0.92, z], [x + s * 0.11, y + h * 1.03, z], 0.05, 0.05);
  bar(m, [x - 0.14, y + h * 0.94, z], [x + 0.14, y + h * 0.94, z], 0.05, 0.05);
}

function leadCone(m, x, y, z, R, h) {
  use(m, 'steel', LEAD, 0.95);
  m.tube(x, y, z, R, 0.12, h, 14, false);
  m.sphere(x, y + h + 0.08, z, 0.15, 8, 4);
}

function minaret(k, world, x, z, height, rings, groundY) {
  const m = k.plain();
  const baseH = clamp(height * 0.12, 3.4, 6.2);
  const baseR = clamp(2.6 - height * 0.018, 1.65, 2.2);
  use(m, 'plain', STONE, 0.98);
  const foot = groundY - 0.6;
  m.tube(x, foot, z, baseR * 1.12, baseR * 1.02, baseH + 0.6, 8, false);
  m.tube(x, groundY + baseH * 0.72, z, baseR * 1.1, baseR * 1.1, 0.32, 8, false);
  m.tube(x, groundY + baseH, z, baseR, baseR * 0.92, 0.28, 8, false);
  const shaftBase = groundY + baseH + 0.28;
  const coneH = clamp(height * 0.14, 3.2, 7.5);
  const shaftTop = groundY + height - coneH;
  use(m, 'plain', 0xe7dfcd, 0.97);
  m.tube(x, shaftBase, z, 0.95, 0.72, shaftTop - shaftBase, 12, false);
  // Balcony rings: stepped corbel, floor, railing and night lamps.
  const span = rings.length;
  rings.forEach((f, i) => {
    const y = shaftBase + (shaftTop - shaftBase) * f;
    const rShaft = 0.95 + (0.72 - 0.95) * ((y - shaftBase) / (shaftTop - shaftBase));
    use(m, 'plain', STONE, 0.95);
    for (let s = 0; s < 3; s++) {
      const r0 = rShaft * 0.75 + (1.12 + s * 0.27) * (s === 0 ? 0.78 : 1);
      const r1 = rShaft * 0.75 + (1.34 + s * 0.27) * (s === 0 ? 0.78 : 1);
      m.tube(x, y - 0.95 + s * 0.3, z, r0, r1, 0.32, 12, false);
    }
    const by = y + 0.02;
    use(m, 'plain', 0xcac1ae, 0.96);
    m.tube(x, by - 0.16, z, 2.02, 2.02, 0.18, 14, true);
    use(m, 'iron', 0x4c4e4c);
    const n = 14;
    for (let q = 0; q < n; q++) {
      const a = (q / n) * Math.PI * 2;
      const px = x + Math.sin(a) * 1.93, pz = z + Math.cos(a) * 1.93;
      m.box(px, by + 0.46, pz, 0.075, 0.92, 0.075, '-y');
      const a2 = ((q + 1) / n) * Math.PI * 2;
      bar(m, [px, by + 0.9, pz], [x + Math.sin(a2) * 1.93, by + 0.9, z + Math.cos(a2) * 1.93], 0.07, 0.07);
      bar(m, [px, by + 0.18, pz], [x + Math.sin(a2) * 1.93, by + 0.18, z + Math.cos(a2) * 1.93], 0.05, 0.05);
    }
    for (let q = 0; q < 12; q++) {
      const a = (q / 12) * Math.PI * 2 + 0.2;
      const px = x + Math.sin(a) * 1.98, pz = z + Math.cos(a) * 1.98;
      use(m, 'lamp', q % 2 ? GREEN : WHITE);
      m.data = [0, 0.45, 0, 1];
      m.color = q % 2 ? [0.2, 0.95, 0.36] : [1, 0.96, 0.8];
      m.box(px, by + 0.96, pz, 0.16, 0.16, 0.16);
    }
  });
  use(m, 'plain', 0xe7dfcd, 0.97);
  m.tube(x, shaftTop - 0.6, z, 0.86, 0.82, 0.6, 10, false);
  leadCone(m, x, shaftTop, z, 0.86, coneH);
  alem(m, x, groundY + height, z, clamp(height * 0.07, 1.8, 3.4));
  // Collision: octagonal foot of the base.
  const r = baseR * 1.05;
  let px = x, pz = z + r;
  for (let i = 0; i < 8; i++) {
    const a = ((i + 1) / 8) * Math.PI * 2;
    const qx = x + Math.sin(a) * r, qz = z + Math.cos(a) * r;
    world.solid.addSeg(px, pz, qx, qz, groundY - 1, groundY + baseH, 'minaret');
    px = qx;
    pz = qz;
  }
}

function cornerCandidates(b, front) {
  const out = [];
  const frontSet = new Set();
  if (front) {
    frontSet.add(front.i);
    frontSet.add((front.i + 1) % b.n);
  }
  for (let i = 0; i < b.n; i++) {
    const vx = b.pts[i * 2], vz = b.pts[i * 2 + 1];
    const ip = (i + b.n - 1) % b.n, inx = (i + 1) % b.n;
    const dirTo = (j) => {
      const dx = b.pts[j * 2] - vx, dz = b.pts[j * 2 + 1] - vz;
      const L = Math.hypot(dx, dz) || 1;
      return [dx / L, dz / L];
    };
    const [ax, az] = dirTo(ip), [bx, bz] = dirTo(inx);
    // Outward normals of both edges, chosen away from the centroid.
    let n1x = -az, n1z = ax, n2x = -bz, n2z = bx;
    if ((vx - b.x) * n1x + (vz - b.z) * n1z < 0) { n1x = -n1x; n1z = -n1z; }
    if ((vx - b.x) * n2x + (vz - b.z) * n2z < 0) { n2x = -n2x; n2z = -n2z; }
    let ox = n1x + n2x, oz = n1z + n2z;
    const L = Math.hypot(ox, oz) || 1;
    ox /= L; oz /= L;
    out.push({ x: vx, z: vz, ox, oz, front: frontSet.has(i), i });
  }
  out.sort((a, b) => (b.front ? 1 : 0) - (a.front ? 1 : 0));
  return out;
}

function minaretOk(world, b, x, z, r = 2.55) {
  if (!inCity(x, z, 6)) return false;
  for (let q = 0; q < 24; q++) {
    const a = (q / 24) * Math.PI * 2;
    for (const rr of [0, r]) {
      const px = x + Math.sin(a) * rr, pz = z + Math.cos(a) * rr;
      const sf = world.surface(px, pz);
      if ([0, 2, 4, 10].includes(sf)) return false;
      if (insideBuilding(world, px, pz)) return false;
    }
  }
  if (pointInPoly(b.pts, x, z, b.n) || wallDistance(b, x, z) < 2.1) return false;
  const y = world.terrain(x, z);
  if (solidBlocked(world, x, z, y, 1.6)) return false;
  return true;
}

function placeMinaret(world, b, corner, off, height) {
  const x = corner.x + corner.ox * off, z = corner.z + corner.oz * off;
  if (!minaretOk(world, b, x, z)) return null;
  return { x, z, y: world.terrain(x, z), height };
}

function frontEdge(world, b) {
  let best = null;
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const ax = b.pts[i * 2], az = b.pts[i * 2 + 1];
    const bx = b.pts[j * 2], bz = b.pts[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 7) continue;
    let nx = -(bz - az) / L, nz = (bx - ax) / L;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if ((mx - b.x) * nx + (mz - b.z) * nz < 0) { nx = -nx; nz = -nz; }
    const w = clamp(L * 0.56, 5.5, 11);
    const tx = (bx - ax) / L, tz = (bz - az) / L;
    let ok = true;
    for (const [s, d] of [[0, 1.5], [0, 3.5], [0, 4.8], [-0.5, 4.8], [0.5, 4.8], [-1.12, 4.8], [1.12, 4.8], [-1.12, 2.9], [1.12, 2.9], [-1.12, 1.4], [1.12, 1.4],
      [-1, 4.3], [1, 4.3], [-1, 3.6], [1, 3.6], [-1, 2.2], [1, 2.2], [-1, 0.6], [1, 0.6]]) {
      const px = mx + tx * (w / 2) * s + nx * d;
      const pz = mz + tz * (w / 2) * s + nz * d;
      const sf = world.surface(px, pz);
      if ([0, 2, 4, 10].includes(sf) || insideBuilding(world, px, pz, b)) { ok = false; break; }
    }
    if (!ok) continue;
    const road = world.nearestRoad(mx + nx * 6, mz + nz * 6);
    const score = (road ? road.d : 80) - L * 0.2;
    if (!best || score < best.score) best = { i, ax, az, bx, bz, L, mx, mz, nx, nz, tx, tz, w, depth: 4.2, score };
  }
  return best;
}

function portico(k, world, b, e, baseY) {
  const m = k.plain();
  const { mx, mz, nx, nz, tx, tz, w, depth } = e;
  const ry = Math.atan2(nx, nz);
  const py = baseY;
  m.at(mx, py, mz, ry, () => {
    use(m, 'plain', 0xd9d2c2, 0.97);
    m.box(0, -0.12, depth / 2, w, 0.28, depth, '-y');
    use(m, 'plain', 0xb9b1a0, 0.96);
    m.box(0, 0.02, depth / 2 - 0.05, w - 0.3, 0.06, depth - 0.3, '-y');
    const h = 4.9;
    const cols = Math.max(3, Math.round(w / 2.8) + 1);
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + 0.42 + ((w - 0.84) * c) / (cols - 1);
      use(m, 'plain', 0xe4dccb, 0.98);
      m.box(x, 0.12, depth - 0.42, 0.62, 0.24, 0.62);
      m.tube(x, 0.24, depth - 0.42, 0.27, 0.23, h - 0.62, 10, false);
      m.box(x, h - 0.28, depth - 0.42, 0.62, 0.22, 0.62);
      world.solid.addPost(mx + tx * x + nx * (depth - 0.42), mz + tz * x + nz * (depth - 0.42), 0.42, py - 0.5, py + h, 'portico');
    }
    use(m, 'plain', 0xcfc7b6, 0.96);
    m.box(0, h + 0.12, depth / 2, w + 0.5, 0.38, depth + 0.5);
    use(m, 'steel', LEAD, 0.95);
    m.box(0, h + 0.36, depth / 2, w + 0.7, 0.16, depth + 0.7);
    const nDom = w > 8.5 ? 3 : 3;
    for (let c = 0; c < nDom; c++) {
      const x = nDom === 1 ? 0 : -w * 0.32 + (w * 0.64 * c) / (nDom - 1);
      const r = clamp(w / 7.4, 1.05, 1.45);
      use(m, 'plain', 0xd7d0c1, 0.96);
      m.tube(x, h + 0.44, depth / 2, r * 0.92, r * 0.92, 0.36, 8, false);
      dome(m, x, h + 0.8, depth / 2, r, r * 0.82, 12, 4, 0.25);
      use(m, 'gloss', BRASS);
      rod(m, [x, h + 0.8 + r * 0.82, depth / 2], [x, h + 0.8 + r * 0.82 + 0.9, depth / 2], 0.045, 0.02, 5);
    }
  });
}

function sadirvan(k, world, x, z) {
  const m = k.plain();
  const y = world.terrain(x, z);
  use(m, 'plain', 0xc9c1af, 0.96);
  m.tube(x, y - 0.4, z, 2.35, 2.25, 0.95, 8, false);
  m.tube(x, y + 0.55, z, 2.45, 2.45, 0.16, 8, false);
  buildBasinWater(m, x, y + 0.71, z, 2.05);
  use(m, 'plain', 0xd8d1c0, 0.95);
  m.tube(x, y + 0.55, z, 2.45, 2.12, 0.08, 8, false);
  // Taps around the rim.
  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2;
    const px = x + Math.sin(a) * 2.02, pz = z + Math.cos(a) * 2.02;
    use(m, 'gloss', BRASS);
    rod(m, [px, y + 0.95, pz], [px - Math.sin(a) * 0.28, y + 0.88, pz - Math.cos(a) * 0.28], 0.035, 0.028, 5);
    m.box(px, y + 1.06, pz, 0.09, 0.16, 0.09);
  }
  use(m, 'plain', 0xd3cbbb, 0.96);
  const cols = 8;
  for (let q = 0; q < cols; q++) {
    const a = (q / cols) * Math.PI * 2;
    const px = x + Math.sin(a) * 1.72, pz = z + Math.cos(a) * 1.72;
    m.tube(px, y + 0.62, pz, 0.09, 0.085, 2.55, 6, false);
    world.solid.addPost(px, pz, 0.16, y - 0.5, y + 3.2, 'sadirvan');
  }
  use(m, 'plain', 0xb8ae9a, 0.96);
  m.tube(x, y + 3.14, z, 2.15, 2.15, 0.22, 8, false);
  use(m, 'steel', 0x4e7c72, 0.95);
  m.tube(x, y + 3.36, z, 2.35, 0.1, 1.35, 8, false);
  alem(m, x, y + 4.7, z, 1.1);
  const r = 2.45;
  let px = x, pz = z + r;
  for (let i = 0; i < 8; i++) {
    const a = ((i + 1) / 8) * Math.PI * 2;
    const qx = x + Math.sin(a) * r, qz = z + Math.cos(a) * r;
    world.solid.addSeg(px, pz, qx, qz, y - 1, y + 0.72, 'sadirvan');
    px = qx;
    pz = qz;
  }
}

function buildBasinWater(m, x, y, z, r) {
  use(m, 'gloss', 0x3f7f96, 0.9);
  const p = (a) => [x + Math.sin(a) * r, y, z + Math.cos(a) * r];
  for (let i = 0; i < 8; i++) triOut(m, p((i / 8) * Math.PI * 2), p(((i + 1) / 8) * Math.PI * 2), [x, y, z], 0, 1, 0);
}

export function buildMosques(world, mats, parent, rng) {
  world.mosques = [];
  const mosques = world.buildings.filter((b) => b.style === 'mosque');
  for (const b of mosques) {
    const edebali = /edebali/i.test(b.name || '');
    const yaylacik = Math.hypot(b.x + 4796, b.z - 5280) < 30;
    const name = b.name || (yaylacik ? 'Yaylacık Camii' : 'Ataevler Cami');
    const k = new Kit(`mosque_${b.id}`);
    const m = k.plain();
    const ic = inscribed(b);
    const cx = edebali ? b.x : ic.x;
    const cz = edebali ? b.z : ic.z;
    const domeR = edebali ? Math.min(19, Math.max(ic.r - 0.6, 16)) : clamp(ic.r * 0.7, 3.6, 13);
    const roofY = b.top + 0.03;
    use(m, 'plain', 0xc9c0ad, 0.9);
    roofSlab(m, b, roofY, 0.22);
    // Octagonal drum with arched windows.
    const drumR = domeR + (edebali ? 1.35 : 0.95);
    const drumH = clamp(domeR * 0.22, 1.3, 3.4);
    const drumY = roofY + 0.12;
    use(m, 'plain', 0xe2dac8, 0.97);
    m.tube(cx, drumY, cz, drumR, drumR * 0.97, drumH, 8, false);
    use(m, 'plain', 0xd3cab6, 0.96);
    m.tube(cx, drumY + drumH - 0.1, cz, drumR * 1.03, drumR * 1.03, 0.26, 8, false);
    drumWindows(m, cx, drumY, cz, drumR, drumH, 8);
    const domeY = drumY + drumH + 0.16;
    use(m, 'steel', yaylacik ? 0x4c6e58 : LEAD, 0.96);
    m.tube(cx, domeY - 0.12, cz, domeR + 0.18, domeR + 0.18, 0.28, 20, false);
    dome(m, cx, domeY, cz, domeR, domeR * (edebali ? 0.72 : 0.82), 20, 6, 0.28);
    alem(m, cx, domeY + domeR * (edebali ? 0.72 : 0.82) - 0.05, cz, edebali ? 3.6 : clamp(domeR * 0.34, 1.5, 2.8));
    if (edebali) {
      // Four half-domes around the great dome and small corner domes.
      for (let q = 0; q < 4; q++) {
        const a = (q / 4) * Math.PI * 2 + Math.PI / 4;
        const dx = Math.sin(a) * (domeR * 0.8), dz = Math.cos(a) * (domeR * 0.8);
        const r = Math.min(domeR * 0.32, ic.r * 0.35);
        use(m, 'plain', 0xd7cfbd, 0.96);
        m.tube(cx + dx, roofY + 0.12, cz + dz, r + 0.45, r + 0.45, 0.75, 12, false);
        use(m, 'steel', LEAD, 0.96);
        dome(m, cx + dx, roofY + 0.85, cz + dz, r, r * 0.78, 14, 4, 0.22);
      }
      for (let q = 0; q < 4; q++) {
        const a = (q / 4) * Math.PI * 2;
        const dx = Math.sin(a) * Math.min(ic.r * 0.78, 16), dz = Math.cos(a) * Math.min(ic.r * 0.78, 16);
        const r = 3.1;
        use(m, 'plain', 0xd7cfbd, 0.96);
        m.tube(cx + dx, roofY + 0.12, cz + dz, r + 0.3, r + 0.3, 0.55, 12, false);
        use(m, 'steel', LEAD, 0.96);
        dome(m, cx + dx, roofY + 0.65, cz + dz, r, r * 0.84, 14, 4, 0.2);
        alem(m, cx + dx, roofY + 0.65 + r * 0.84, cz + dz, 0.8);
      }
    }
    const front = frontEdge(world, b);
    if (front) {
      const c1y = world.terrain(front.mx + front.nx * 3.5, front.mz + front.nz * 3.5);
      const baseY = Math.max(c1y, b.base) + 0.14;
      portico(k, world, b, front, baseY);
    }
    // Minarets at footprint corners.
    const want = edebali ? 2 : 1;
    const h = edebali ? 50 : clamp(23 + ic.r * 0.62, 24, 32);
    const corners = cornerCandidates(b, front);
    const placed = [];
    for (const c of corners) {
      if (placed.length >= want) break;
      let hit = null;
      for (const off of [3.0, 3.6, 4.4, 5.4, 6.5, 8, 10, 12]) {
        hit = placeMinaret(world, b, c, off, h);
        if (hit) break;
      }
      if (!hit) continue;
      if (placed.some((p) => Math.hypot(p.x - hit.x, p.z - hit.z) < 8)) continue;
      placed.push(hit);
    }
    // If the corners are hemmed in by roads, look a little further out.
    for (let tries = 0; placed.length < want && tries < 26; tries++) {
      const a = (tries / 26) * Math.PI * 2 * 3;
      const rr = ic.r + 3.5 + tries * 0.65;
      const x = b.x + Math.sin(a) * rr, z = b.z + Math.cos(a) * rr;
      if (!minaretOk(world, b, x, z)) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 8)) continue;
      placed.push({ x, z, y: world.terrain(x, z), height: h });
    }
    for (const hit of placed) minaret(k, world, hit.x, hit.z, hit.height, edebali ? [0.68, 0.86] : [0.72], hit.y);
    // Şadırvan in the courtyard on free ground near the front or the side.
    const courtPred = (x, z) => {
      if (!freeWalk(world, x, z, 3.4)) return false;
      const s = world.surface(x, z);
      if (![1, 3, 5, 6, 7, 8, 9].includes(s)) return false;
      for (let q = 0; q < 24; q++) {
        const a = (q / 24) * Math.PI * 2;
        const px = x + Math.sin(a) * 3.2, pz = z + Math.cos(a) * 3.2;
        if ([0, 2, 4, 10].includes(world.surface(px, pz)) || insideBuilding(world, px, pz)) return false;
      }
      return true;
    };
    let court = null;
    if (front) {
      const fx = front.mx + front.nx * 10, fz = front.mz + front.nz * 10;
      court = findSpot(world, fx, fz, 22, courtPred, 2);
    }
    if (!court) court = findSpot(world, b.x, b.z, Math.min(ic.r + 22, 42), courtPred, 2.5);
    if (court) sadirvan(k, world, court.x, court.z);
    else court = { x: b.x, z: b.z };
    k.flush(parent, mats, { range: 560 });
    const min = placed[0] ?? { x: b.x, z: b.z, height: h };
    world.mosques.push({
      name, x: b.x, z: b.z, minaret: { x: min.x, z: min.z, h }, court: { x: court.x, z: court.z },
      minarets: placed.map((p) => ({ x: p.x, z: p.z, h: p.height })),
    });
  }
}
