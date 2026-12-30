/** Ataevler centre: Cadde Ataevler (2026), Ataevler Kapalı Pazar Alanı, and the older culture centre. */
import * as THREE from '../../vendor/three.module.min.js';
import { clamp, seeded } from '../../core/g.js';
import { propMaterial } from '../../gfx/props.js';
import {
  Kit, use, rod, bar, quadOut, triOut, dome, addFloor, stripFloor,
  pointInPoly, triangulate, insideBuilding, solidBlocked,
} from './kit.js';
import { buildStall } from '../stall.js';

const CADDE_POLY = [-59.2, -52.3, 22.7, -29.2, 6.5, 26.6, -78.8, -7.3];
const MARKET_POLY = [-78.8, -7.3, 6.5, 26.6, -0.4, 41.2, -84.6, 4.7];
const CULTURE_POLY = [-95.0, 11.7, -115.2, 57.3, -23.9, 97.7, -17.8, 83.8, -9.9, 76.4, -8.5, 69.4, -1.3, 53.1];

const ROAD_SURFS = new Set([0, 2, 4, 10]);

const SIGN_DEFS = {
  cadde: { text: 'CADDE ATAEVLER', sub: 'YAŞAM & ALIŞVERİŞ MERKEZİ', bg: '#25292d', fg: '#f6f1e4', accent: '#c99768' },
  pazar: { text: 'ATAEVLER KAPALI PAZAR ALANI', sub: 'NİLÜFER BELEDİYESİ', bg: '#184b7a', fg: '#ffffff', accent: '#5fa4cf' },
  muhtar: { text: 'ATAEVLER MUHTARLIĞI', sub: 'MAHALLE MUHTARLIĞI', bg: '#f2efe6', fg: '#1d3b5c', accent: '#b83228' },
  sahne: { text: 'Uğur Mumcu Sahnesi', sub: 'NİLÜFER SANAT', bg: '#2b2220', fg: '#f7efe3', accent: '#c85a3a' },
  kutup: { text: 'Akkılıç Kütüphanesi', sub: 'NİLÜFER KÜTÜPHANELERİ', bg: '#194f56', fg: '#f4f7f5', accent: '#62b3b8' },
  cafe: { text: 'ÇINAR KAFE', sub: 'KAHVE · PASTA', bg: '#322923', fg: '#f2e4cc', accent: '#c48f55' },
  kitap: { text: 'LALE KİTABEVİ', sub: 'KİTAP · KIRTASİYE', bg: '#203b32', fg: '#f0efe7', accent: '#9bc4a2' },
  moda: { text: 'PASİFİK MODA', sub: 'GİYİM · AKSESUAR', bg: '#2c2930', fg: '#f4edf2', accent: '#d2a295' },
  eczane: { text: 'ECZANE', sub: 'ATAEVLER MEYDAN', bg: '#f6f6f4', fg: '#c41e1e', accent: '#c41e1e' },
};

function makeCentreSignMat() {
  const keys = Object.keys(SIGN_DEFS);
  const cols = 3;
  const rows = Math.ceil(keys.length / cols);
  const cw = 512;
  const ch = 128;
  const c = document.createElement('canvas');
  c.width = cols * cw;
  c.height = rows * ch;
  const ctx = c.getContext('2d');
  if (ctx) {
    keys.forEach((k, i) => {
      const s = SIGN_DEFS[k];
      const ox = (i % cols) * cw;
      const oy = Math.floor(i / cols) * ch;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, cw, ch);
      ctx.clip();
      ctx.translate(ox, oy);
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = s.accent;
      ctx.fillRect(0, ch - 10, cw, 10);
      ctx.strokeStyle = s.fg;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, cw - 16, ch - 22);
      ctx.globalAlpha = 1;
      ctx.fillStyle = s.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 42px Arial, sans-serif';
      ctx.fillText(s.text, cw / 2, ch * 0.42, cw - 36);
      if (s.sub) {
        ctx.font = 'bold 20px Arial, sans-serif';
        ctx.globalAlpha = 0.85;
        ctx.fillText(s.sub, cw / 2, ch * 0.74, cw - 44);
      }
      ctx.restore();
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = propMaterial({
    key: 'centre-signs',
    map: tex,
    fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor.rgb = vColor;' },
  });
  const index = Object.fromEntries(keys.map((k, i) => [k, i]));
  const uv = (key) => {
    const i = index[key] ?? 0;
    return [((i % cols) + 0.005) / cols, 1 - (Math.floor(i / cols) + 0.99) / rows, 0.99 / cols, 0.98 / rows];
  };
  return { mat, uv };
}

/** Local right-handed 2D frame: +u roughly east, +v roughly south, origin at polygon centroid. */
function makeFrame(poly) {
  const n = poly.length / 2;
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    cx += poly[i * 2];
    cz += poly[i * 2 + 1];
  }
  cx /= n;
  cz /= n;
  let ux = 1, uz = 0, best = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = poly[j * 2] - poly[i * 2];
    const dz = poly[j * 2 + 1] - poly[i * 2 + 1];
    const L = dx * dx + dz * dz;
    if (L > best) {
      best = L;
      ux = dx / Math.sqrt(L);
      uz = dz / Math.sqrt(L);
    }
  }
  if (ux < 0) { ux = -ux; uz = -uz; }
  let vx = -uz, vz = ux;
  if (vz < 0) { vx = -vx; vz = -vz; }
  const toWorld = (u, v) => [cx + ux * u + vx * v, cz + uz * u + vz * v];
  const toLocal = (x, z) => [(x - cx) * ux + (z - cz) * uz, (x - cx) * vx + (z - cz) * vz];
  // Mesher.at(x,y,z,ry): local +x -> (cos ry, -sin ry), local +z -> (sin ry, cos ry).
  const ry = Math.atan2(vx, vz);
  const box = (m, u, y, v, su, sy, sv, skip = '') => {
    const [wx, wz] = toWorld(u, v);
    m.at(wx, y, wz, ry, () => m.box(0, 0, 0, su, sy, sv, skip));
  };
  const wallSeg = (world, u0, v0, u1, v1, y0, y1, ref) => {
    const a = toWorld(u0, v0);
    const b = toWorld(u1, v1);
    world.solid.addSeg(a[0], a[1], b[0], b[1], y0, y1, ref);
  };
  const floorRect = (world, u0, v0, u1, v1, y) => {
    const cs = [toWorld(u0, v0), toWorld(u1, v0), toWorld(u1, v1), toWorld(u0, v1)];
    const x0 = Math.min(...cs.map((p) => p[0])) - 0.1;
    const x1 = Math.max(...cs.map((p) => p[0])) + 0.1;
    const z0 = Math.min(...cs.map((p) => p[1])) - 0.1;
    const z1 = Math.max(...cs.map((p) => p[1])) + 0.1;
    const uMin = Math.min(u0, u1), uMax = Math.max(u0, u1);
    const vMin = Math.min(v0, v1), vMax = Math.max(v0, v1);
    return addFloor(world, x0, z0, x1, z1, (x, z) => {
      const [u, v] = toLocal(x, z);
      return u >= uMin - 0.05 && u <= uMax + 0.05 && v >= vMin - 0.05 && v <= vMax + 0.05 ? y : null;
    });
  };
  const signQuad = (mk, u, y, v, w, h, dirU, dirV, uv, glow = 0.55) => {
    const [cx0, cz0] = toWorld(u, v);
    const nx = ux * dirU + vx * dirV;
    const nz = uz * dirU + vz * dirV;
    const L = Math.hypot(nx, nz) || 1;
    const N = [nx / L, nz / L];
    // Tangent along the sign width so front faces +N.
    const tx = -N[1], tz = N[0];
    const a = [cx0 - tx * (w / 2), y - h / 2, cz0 - tz * (w / 2)];
    const b = [cx0 + tx * (w / 2), y - h / 2, cz0 + tz * (w / 2)];
    const c = [cx0 + tx * (w / 2), y + h / 2, cz0 + tz * (w / 2)];
    const d = [cx0 - tx * (w / 2), y + h / 2, cz0 - tz * (w / 2)];
    mk.data = [0, 0.42, 0, glow];
    mk.color = [1, 1, 1];
    const [u0, v0, du, dv] = uv;
    // Check cross(b-a, d-a) dot N so front UV is never mirrored.
    const bx = b[0] - a[0], bz = b[2] - a[2];
    const cr = -bz * N[0] + bx * N[1];
    if (cr >= 0) mk.quad(a, b, c, d, du, dv, u0, v0);
    else mk.quad(b, a, d, c, du, dv, u0, v0);
  };
  return { cx, cz, ux, uz, vx, vz, ry, toWorld, toLocal, box, wallSeg, floorRect, signQuad };
}

function groundLift(world, x, z) {
  return world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);
}

function safeSurface(world, x, z, r = 0.8) {
  for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const sf = world.surface(x + dx, z + dz);
    if (ROAD_SURFS.has(sf)) return false;
  }
  return true;
}

function extrudePoly(m, poly, y0, y1, capTop = true, capBot = false) {
  const n = poly.length / 2;
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += poly[i * 2]; cz += poly[i * 2 + 1]; }
  cx /= n; cz /= n;
  if (capTop || capBot) {
    const tris = triangulate(poly, n);
    for (let i = 0; i < tris.length; i += 3) {
      const ia = tris[i] * 2, ib = tris[i + 1] * 2, ic = tris[i + 2] * 2;
      if (capTop) triOut(m, [poly[ia], y1, poly[ia + 1]], [poly[ib], y1, poly[ib + 1]], [poly[ic], y1, poly[ic + 1]], 0, 1, 0);
      if (capBot) triOut(m, [poly[ia], y0, poly[ia + 1]], [poly[ib], y0, poly[ib + 1]], [poly[ic], y0, poly[ic + 1]], 0, -1, 0);
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[j * 2], bz = poly[j * 2 + 1];
    let nx = bz - az, nz = ax - bx;
    const L = Math.hypot(nx, nz) || 1;
    nx /= L; nz /= L;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    quadOut(m, [ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], nx, 0, nz);
  }
}

/* ---------- Part 1: Cadde Ataevler ---------- */

function litWindow(m, rng, litProb = 0.6) {
  if (rng() < litProb) {
    // Dark warm-tinted glass in daylight; multiplies * 7.0 at night for golden interior glow.
    m.data = [0, 0.14, 0.12, 0.12 + rng() * 0.34];
    m.color = [0.22, 0.18, 0.12];
  } else {
    use(m, 'glass', 0x243744, 0.9);
  }
}

function drawShopRow(m, f, u0, u1, vFace, vDir, yBase, floorH, bays, rng, glowChance = 0.72) {
  const len = u1 - u0;
  const bayW = len / bays;
  const depth = 0.28;
  const winH = floorH - 0.72;
  for (let i = 0; i < bays; i++) {
    const ua = u0 + i * bayW;
    const um = ua + bayW / 2;
    // Cream pier at bay edge.
    use(m, 'plain', 0xece3d2, 0.96);
    f.box(m, ua, yBase + floorH / 2, vFace, 0.44, floorH, 0.48);
    // Dark reflective glass in daytime that glows warm golden at night.
    litWindow(m, rng, glowChance);
    f.box(m, um, yBase + 0.38 + winH / 2, vFace + vDir * 0.02, bayW - 0.5, winH - 0.08, 0.08);
    // Dark bronze mullion bar & transom.
    use(m, 'iron', 0x2e3236, 0.85);
    f.box(m, um, yBase + 0.38 + winH * 0.78, vFace + vDir * 0.08, bayW - 0.46, 0.09, 0.12);
    f.box(m, um, yBase + 0.38 + winH / 2, vFace + vDir * 0.08, 0.08, winH - 0.08, 0.12);
    // Concrete plinth & lintel.
    use(m, 'plain', 0xbdb7aa, 0.94);
    f.box(m, um, yBase + 0.18, vFace + vDir * (depth * 0.2), bayW - 0.4, 0.36, 0.36);
    use(m, 'plain', 0xe5dcc8, 0.96);
    f.box(m, um, yBase + floorH - 0.17, vFace + vDir * (depth * 0.25), bayW, 0.34, 0.48);
  }
  use(m, 'plain', 0xece3d2, 0.96);
  f.box(m, u1, yBase + floorH / 2, vFace, 0.44, floorH, 0.48);
}

function drawShopCol(m, f, uFace, uDir, v0, v1, yBase, floorH, bays, rng, glowChance = 0.72) {
  const len = v1 - v0;
  const bayW = len / bays;
  const winH = floorH - 0.72;
  for (let i = 0; i < bays; i++) {
    const va = v0 + i * bayW;
    const vm = va + bayW / 2;
    use(m, 'plain', 0xece3d2, 0.96);
    f.box(m, uFace, yBase + floorH / 2, va, 0.48, floorH, 0.44);
    litWindow(m, rng, glowChance);
    f.box(m, uFace + uDir * 0.02, yBase + 0.38 + winH / 2, vm, 0.08, winH - 0.08, bayW - 0.5);
    use(m, 'iron', 0x2e3236, 0.85);
    f.box(m, uFace + uDir * 0.08, yBase + 0.38 + winH * 0.78, vm, 0.12, 0.09, bayW - 0.46);
    f.box(m, uFace + uDir * 0.08, yBase + 0.38 + winH / 2, vm, 0.12, winH - 0.08, 0.08);
    use(m, 'plain', 0xbdb7aa, 0.94);
    f.box(m, uFace + uDir * 0.06, yBase + 0.18, vm, 0.36, 0.36, bayW - 0.4);
    use(m, 'plain', 0xe5dcc8, 0.96);
    f.box(m, uFace + uDir * 0.07, yBase + floorH - 0.17, vm, 0.48, 0.34, bayW);
  }
  use(m, 'plain', 0xece3d2, 0.96);
  f.box(m, uFace, yBase + floorH / 2, v1, 0.48, floorH, 0.44);
}

/** Walkable escalator or staircase between two local (u, v, y) points. */
function buildEscalator(m, world, f, u0, v0, y0, u1, v1, y1, width, isEscalator) {
  const a = f.toWorld(u0, v0);
  const b = f.toWorld(u1, v1);
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = Math.hypot(dx, dz);
  const steps = Math.max(8, Math.round((y1 - y0) / 0.24));
  const heading = Math.atan2(dx, dz);
  const ux = dx / L, uz = dz / L;
  const nx = -uz, nz = ux;
  // Underlying structural beam / stringer.
  use(m, isEscalator ? 'steel' : 'plain', isEscalator ? 0x6f767b : 0xbcb7aa, 0.92);
  bar(m, [a[0], y0 - 0.18, a[1]], [b[0], y1 - 0.18, b[1]], width + 0.16, 0.34);
  // Individual treads.
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const sx = a[0] + dx * t, sz = a[1] + dz * t;
    const sy = y0 + (y1 - y0) * ((i + 1) / steps);
    use(m, isEscalator ? 'steel' : 'plain', isEscalator ? (i % 2 ? 0x454a4f : 0x52585e) : 0xd0c9bc, 0.92);
    m.at(sx, sy - 0.11, sz, heading, () => m.box(0, 0, 0, width - 0.1, 0.22, (L / steps) + 0.04));
  }
  // Yellow comb plates at top and bottom of escalators.
  if (isEscalator) {
    use(m, 'plain', 0xe2b724, 0.92);
    m.at(a[0], y0 + 0.02, a[1], heading, () => m.box(0, 0, 0.15, width - 0.08, 0.04, 0.4));
    m.at(b[0], y1 + 0.02, b[1], heading, () => m.box(0, 0, -0.15, width - 0.08, 0.04, 0.4));
  }
  // Glass balustrades & handrails on both sides.
  for (const s of [-1, 1]) {
    const ox = nx * s * (width / 2 + 0.05), oz = nz * s * (width / 2 + 0.05);
    use(m, 'glass', 0x668494, 0.88);
    const p0 = [a[0] + ox, y0 + 0.05, a[1] + oz];
    const p1 = [b[0] + ox, y1 + 0.05, b[1] + oz];
    const p2 = [b[0] + ox, y1 + 0.96, b[1] + oz];
    const p3 = [a[0] + ox, y0 + 0.96, a[1] + oz];
    quadOut(m, p0, p1, p2, p3, nx * s, 0, nz * s);
    quadOut(m, p3, p2, p1, p0, -nx * s, 0, -nz * s);
    use(m, 'iron', isEscalator ? 0x1e2124 : 0x868c90, 0.85);
    bar(m, [a[0] + ox, y0 + 0.98, a[1] + oz], [b[0] + ox, y1 + 0.98, b[1] + oz], 0.09, 0.08);
    // Warm under-rail LED strip on escalators.
    if (isEscalator) {
      use(m, 'lamp', 0xffe9bc);
      m.data = [0, 0.4, 0, 0.8];
      m.color = [1, 0.92, 0.74];
      bar(m, [a[0] + ox * 0.9, y0 + 0.25, a[1] + oz * 0.9], [b[0] + ox * 0.9, y1 + 0.25, b[1] + oz * 0.9], 0.04, 0.04);
    }
    world.solid.addSeg(a[0] + ox, a[1] + oz, b[0] + ox, b[1] + oz, y0 - 0.2, y1 + 1.1, 'escalator-rail');
  }
  // Smooth walkable ramp extending 0.5m into top and bottom landings.
  stripFloor(world, a[0] - ux * 0.5, a[1] - uz * 0.5, b[0] + ux * 0.5, b[1] + uz * 0.5, y0, y1, width);
}

/** Glass railing along a horizontal gallery/terrace edge, plus solid barrier. */
function glassRail(m, world, f, u0, v0, u1, v1, y, ref = 'gallery-rail') {
  const a = f.toWorld(u0, v0);
  const b = f.toWorld(u1, v1);
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = Math.hypot(dx, dz);
  if (L < 0.2) return;
  const nx = -dz / L, nz = dx / L;
  use(m, 'glass', 0x628090, 0.88);
  quadOut(m, [a[0], y + 0.08, a[1]], [b[0], y + 0.08, b[1]], [b[0], y + 1.02, b[1]], [a[0], y + 1.02, a[1]], nx, 0, nz);
  quadOut(m, [a[0], y + 1.02, a[1]], [b[0], y + 1.02, b[1]], [b[0], y + 0.08, b[1]], [a[0], y + 0.08, a[1]], -nx, 0, -nz);
  use(m, 'steel', 0x7b8287, 0.88);
  bar(m, [a[0], y + 1.04, a[1]], [b[0], y + 1.04, b[1]], 0.08, 0.07);
  bar(m, [a[0], y + 0.08, a[1]], [b[0], y + 0.08, b[1]], 0.1, 0.12);
  const posts = Math.max(2, Math.round(L / 3.2));
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const px = a[0] + dx * t, pz = a[1] + dz * t;
    m.box(px, y + 0.55, pz, 0.07, 1.02, 0.07);
  }
  world.solid.addSeg(a[0], a[1], b[0], b[1], y, y + 1.2, ref);
}

/** Round skylight dome with cream concrete ring curb and radial glazing ribs. */
function roundSkylight(m, f, u, v, yRoof, r = 3.4) {
  const [x, z] = f.toWorld(u, v);
  use(m, 'plain', 0xe8e2d5, 0.96);
  m.tube(x, yRoof - 0.1, z, r + 0.45, r + 0.42, 0.72, 20, true);
  use(m, 'steel', 0x454c52, 0.85);
  m.tube(x, yRoof + 0.62, z, r + 0.15, r + 0.1, 0.16, 20, false);
  // Softly glowing glass dome.
  use(m, 'lamp', 0x9ec8dc);
  m.data = [0, 0.16, 0.15, 0.45];
  m.color = [0.68, 0.82, 0.9];
  dome(m, x, yRoof + 0.72, z, r, 1.45, 18, 5, 0.05);
  // Radial ribs over the dome.
  use(m, 'iron', 0x3b4248, 0.85);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rx = Math.sin(a), rz = Math.cos(a);
    bar(m, [x + rx * r, yRoof + 0.75, z + rz * r], [x + rx * (r * 0.55), yRoof + 1.88, z + rz * (r * 0.55)], 0.09, 0.09);
    bar(m, [x + rx * (r * 0.55), yRoof + 1.88, z + rz * (r * 0.55)], [x, yRoof + 2.2, z], 0.08, 0.08);
  }
}

/** Slanted triangular sculptural light well at the terrace ends (as seen on the aerial). */
function slantedLightWell(m, world, f, u, v, yBase, dirU, dirV) {
  const [x, z] = f.toWorld(u, v);
  const ang = Math.atan2(f.ux * dirU + f.vx * dirV, f.uz * dirU + f.vz * dirV);
  m.at(x, yBase, z, ang, () => {
    // Dark concrete/steel base curb.
    use(m, 'plain', 0x4b5055, 0.9);
    m.box(0, 0.35, 0, 7.6, 0.7, 5.2);
    // Triangular slanted glazed prism rising 3.4m on one side, sloping down to 0.7m on the other.
    const a0 = [-3.6, 0.7, -2.4], b0 = [3.6, 0.7, -2.4], c0 = [3.6, 0.7, 2.4], d0 = [-3.6, 0.7, 2.4];
    const e1 = [-3.6, 3.6, -2.4], f1 = [3.6, 3.6, -2.4];
    // Glowing skylight slope face.
    use(m, 'lamp', 0x8db8ce);
    m.data = [0, 0.14, 0.15, 0.45];
    m.color = [0.62, 0.78, 0.88];
    quadOut(m, d0, c0, f1, e1, 0, 0.85, 0.52);
    // Back vertical dark-clad face and triangular side cheeks.
    use(m, 'steel', 0x3b4147, 0.85);
    quadOut(m, a0, b0, f1, e1, 0, 0, -1);
    triOut(m, a0, d0, e1, -1, 0, 0);
    triOut(m, b0, c0, f1, 1, 0, 0);
    // Exterior dark steel ribs along the sloped glazing.
    use(m, 'iron', 0x2c3034, 0.85);
    for (let i = 0; i <= 4; i++) {
      const lx = -3.6 + (7.2 * i) / 4;
      bar(m, [lx, 0.72, 2.42], [lx, 3.62, -2.42], 0.12, 0.14);
    }
    bar(m, [-3.65, 3.62, -2.4], [3.65, 3.62, -2.4], 0.16, 0.16);
  });
  world.solid.addPost(x, z, 3.2, yBase, yBase + 3.6, 'lightwell');
}

function buildCadde(world, signMats, parent, rng) {
  const k = new Kit('centre_cadde');
  const m = k.plain();
  const f = makeFrame(CADDE_POLY);

  // Sample terrain over footprint so foundation never floats and ground deck clears terrain.
  let minT = 1e9, maxT = -1e9;
  for (let i = 0; i < CADDE_POLY.length; i += 2) {
    const t = world.terrain(CADDE_POLY[i], CADDE_POLY[i + 1]);
    minT = Math.min(minT, t);
    maxT = Math.max(maxT, t);
  }
  const y0 = Math.round((maxT + 0.18) * 100) / 100; // ~28.85m ground courtyard & L1 shops
  const y1 = y0 + 3.9;  // ~32.75m L2 gallery
  const y2 = y1 + 3.7;  // ~36.45m L3 pink-tiled terrace
  const y3 = y2 + 3.85; // ~40.30m L-volume roofs

  // Full-footprint concrete & stone podium down below lowest terrain.
  use(m, 'plain', 0xc9c2b4, 0.95);
  extrudePoly(m, CADDE_POLY, minT - 1.6, y0, true, false);
  // Walkable podium floor across the entire footprint.
  const bnds = {
    x0: Math.min(...CADDE_POLY.filter((_, i) => i % 2 === 0)),
    x1: Math.max(...CADDE_POLY.filter((_, i) => i % 2 === 0)),
    z0: Math.min(...CADDE_POLY.filter((_, i) => i % 2 === 1)),
    z1: Math.max(...CADDE_POLY.filter((_, i) => i % 2 === 1)),
  };
  addFloor(world, bnds.x0 - 0.5, bnds.z0 - 0.5, bnds.x1 + 0.5, bnds.z1 + 0.5, (x, z) => (
    pointInPoly(CADDE_POLY, x, z, CADDE_POLY.length / 2) ? y0 : null
  ));

  // Darker open central courtyard floor (u: -19..+19, v: -9.5..+11.5).
  use(m, 'plain', 0x3f454b, 0.92);
  f.box(m, 0, y0 + 0.03, 1.0, 38.4, 0.06, 21.4, '-y');
  // Subtle light stone paving bands across the dark courtyard.
  use(m, 'plain', 0x7a7e82, 0.9);
  for (let u = -16; u <= 16; u += 8) f.box(m, u, y0 + 0.065, 1.0, 0.45, 0.02, 20.8, '-y');
  for (const v of [-5, 1, 7]) f.box(m, 0, y0 + 0.065, v, 37.8, 0.02, 0.45, '-y');

  // Courtyard planters, wooden slatted benches, and slender multi-crown courtyard trees.
  for (const [pu, pv] of [[-9.5, 1.0], [9.5, 1.0], [0, -4.5], [0, 6.5]]) {
    use(m, 'plain', 0xd9d2c4, 0.94);
    f.box(m, pu, y0 + 0.34, pv, 4.4, 0.68, 2.3);
    use(m, 'plain', 0x4b4236, 0.92);
    f.box(m, pu, y0 + 0.66, pv, 3.9, 0.14, 1.8);
    // Low clipped ornamental hedge blocks + slender courtyard olive tree.
    use(m, 'plain', 0x456b38, 0.92);
    f.box(m, pu - 1.25, y0 + 0.86, pv, 1.15, 0.36, 1.1);
    f.box(m, pu + 1.25, y0 + 0.86, pv, 1.15, 0.36, 1.1);
    const [tx, tz] = f.toWorld(pu, pv);
    use(m, 'plain', 0x6b5138, 0.92);
    m.tube(tx, y0 + 0.68, tz, 0.11, 0.07, 1.75, 6, false);
    rod(m, [tx, y0 + 1.9, tz], [tx + 0.45, y0 + 2.55, tz + 0.25], 0.055, 0.035, 5);
    rod(m, [tx, y0 + 2.0, tz], [tx - 0.42, y0 + 2.65, tz - 0.28], 0.055, 0.035, 5);
    use(m, 'plain', 0x4f7840, 0.92);
    m.sphere(tx, y0 + 2.85, tz, 0.72, 7, 4, 0.72);
    use(m, 'plain', 0x5c8549, 0.92);
    m.sphere(tx + 0.5, y0 + 2.6, tz + 0.28, 0.56, 6, 4, 0.72);
    use(m, 'plain', 0x3e6632, 0.92);
    m.sphere(tx - 0.48, y0 + 2.68, tz - 0.3, 0.54, 6, 4, 0.72);
    // Warm slatted timber benches along both long edges of the planter.
    use(m, 'plain', 0x8e643c, 0.9);
    for (const bs of [-1, 1]) {
      f.box(m, pu, y0 + 0.48, pv + bs * 1.28, 3.0, 0.09, 0.42);
      use(m, 'iron', 0x363b40, 0.85);
      f.box(m, pu - 1.1, y0 + 0.24, pv + bs * 1.28, 0.08, 0.46, 0.34);
      f.box(m, pu + 1.1, y0 + 0.24, pv + bs * 1.28, 0.08, 0.46, 0.34);
      use(m, 'plain', 0x8e643c, 0.9);
    }
    world.solid.addPost(tx, tz, 1.45, y0, y0 + 1.4, 'planter');
  }
  // West downhill street-level plinth articulation (recessed glazed base bays along Nene Hatun Caddesi).
  for (let v = -19.5; v <= 21.5; v += 5.2) {
    if (v > -4.8 && v < 6.8) continue; // Keep west entry stairs clear
    const [wx, wz] = f.toWorld(-43.9, v);
    const g = world.terrain(wx, wz);
    if (y0 - g < 1.8) continue;
    use(m, 'plain', 0xb6afa0, 0.94);
    f.box(m, -43.95, (g + y0) / 2, v - 2.3, 0.55, y0 - g + 0.4, 0.55);
    litWindow(m, rng, 0.55);
    f.box(m, -43.9, (g + y0) / 2, v, 0.16, Math.min(2.1, y0 - g - 0.5), 4.1);
    use(m, 'iron', 0x2f3337, 0.85);
    f.box(m, -43.98, y0 - 0.28, v, 0.24, 0.14, 4.3);
  }
  // Courtyard architectural lighting bollards.
  for (const [lu, lv] of [[-15, -6], [15, -6], [-15, 8], [15, 8], [-4.5, 1], [4.5, 1]]) {
    const [lx, lz] = f.toWorld(lu, lv);
    use(m, 'iron', 0x2f3438, 0.85);
    m.tube(lx, y0, lz, 0.09, 0.075, 3.6, 6, false);
    use(m, 'lamp', 0xffe8b4);
    m.data = [0, 0.35, 0, 1];
    m.color = [1, 0.93, 0.76];
    m.sphere(lx, y0 + 3.75, lz, 0.24, 8, 5);
    world.solid.addPost(lx, lz, 0.15, y0, y0 + 3.6, 'courtyard-lamp');
  }

  // Main building body extents: u in [-40.5, +40.5], v in [-21.5, +23.5].
  // Four ground-floor wings leaving wide open walkable portals on all 4 sides:
  // North portal u in [-5.5, 5.5], South portal u in [-6.0, 6.0], West portal v in [-3.5, 5.5], East portal v in [-3.5, 5.5].
  const solidWing = (u0, u1, v0, v1, ya, yb, wallCol = 0xe9e1d0, withSolid = true) => {
    const su = u1 - u0, sv = v1 - v0;
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    use(m, 'plain', wallCol, 0.96);
    f.box(m, um, (ya + yb) / 2, vm, su, yb - ya, sv);
    if (withSolid) {
      f.wallSeg(world, u0, v0, u1, v0, ya, yb, 'cadde-wall');
      f.wallSeg(world, u1, v0, u1, v1, ya, yb, 'cadde-wall');
      f.wallSeg(world, u1, v1, u0, v1, ya, yb, 'cadde-wall');
      f.wallSeg(world, u0, v1, u0, v0, ya, yb, 'cadde-wall');
    }
  };

  // Level 1 (Ground) shop blocks (stop cleanly at y1 - 0.22 below the L2 slab so tops never z-fight).
  // NW quadrant (north bar + west bar)
  solidWing(-40.5, -5.5, -21.5, -13.0, y0, y1 - 0.22);
  solidWing(-40.5, -22.5, -13.0, -3.5, y0, y1 - 0.22);
  // NE quadrant
  solidWing(5.5, 40.5, -21.5, -13.0, y0, y1 - 0.22);
  solidWing(22.5, 40.5, -13.0, -3.5, y0, y1 - 0.22);
  // SW quadrant
  solidWing(-40.5, -22.5, 5.5, 15.0, y0, y1 - 0.22);
  solidWing(-40.5, -6.0, 15.0, 23.5, y0, y1 - 0.22);
  // SE quadrant
  solidWing(22.5, 40.5, 5.5, 15.0, y0, y1 - 0.22);
  solidWing(6.0, 40.5, 15.0, 23.5, y0, y1 - 0.22);

  // Level 1 shopfronts facing courtyard and outer streets.
  drawShopRow(m, f, -22.2, -5.8, -12.9, 1, y0, y1 - y0, 4, rng);
  drawShopRow(m, f, 5.8, 22.2, -12.9, 1, y0, y1 - y0, 4, rng);
  drawShopRow(m, f, -22.2, -6.2, 14.9, -1, y0, y1 - y0, 4, rng);
  drawShopRow(m, f, 6.2, 22.2, 14.9, -1, y0, y1 - y0, 4, rng);
  drawShopCol(m, f, -22.4, 1, -12.8, -3.8, y0, y1 - y0, 2, rng);
  drawShopCol(m, f, -22.4, 1, 5.8, 14.8, y0, y1 - y0, 2, rng);
  drawShopCol(m, f, 22.4, -1, -12.8, -3.8, y0, y1 - y0, 2, rng);
  drawShopCol(m, f, 22.4, -1, 5.8, 14.8, y0, y1 - y0, 2, rng);
  // Outer street shopfronts (Level 1).
  drawShopRow(m, f, -40.2, -5.8, -21.55, -1, y0, y1 - y0, 8, rng);
  drawShopRow(m, f, 5.8, 40.2, -21.55, -1, y0, y1 - y0, 8, rng);
  drawShopRow(m, f, -40.2, -6.2, 23.55, 1, y0, y1 - y0, 8, rng);
  drawShopRow(m, f, 6.2, 40.2, 23.55, 1, y0, y1 - y0, 8, rng);
  drawShopCol(m, f, -40.55, -1, -21.2, -3.8, y0, y1 - y0, 4, rng);
  drawShopCol(m, f, -40.55, -1, 5.8, 23.2, y0, y1 - y0, 4, rng);
  drawShopCol(m, f, 40.55, 1, -21.2, -3.8, y0, y1 - y0, 4, rng);
  drawShopCol(m, f, 40.55, 1, 5.8, 23.2, y0, y1 - y0, 4, rng);

  // Level 2 (y1) gallery deck wrapping the entire courtyard (non-overlapping N/S and W/E slabs -> zero z-fighting).
  use(m, 'plain', 0xdcd5c7, 0.95);
  f.box(m, 0, y1 - 0.18, -15.5, 81.4, 0.36, 12.0);   // North slab: v in [-21.5, -9.5]
  f.box(m, 0, y1 - 0.18, 17.5, 81.4, 0.36, 12.0);    // South slab: v in [11.5, 23.5]
  f.box(m, -29.85, y1 - 0.18, 1.0, 21.7, 0.36, 20.98); // West slab: v in [-9.49, 11.49]
  f.box(m, 29.85, y1 - 0.18, 1.0, 21.7, 0.36, 20.98);  // East slab: v in [-9.49, 11.49]
  // Concrete architectural fascia band around Level 2 outer perimeter.
  use(m, 'plain', 0xbfb8aa, 0.94);
  f.box(m, 0, y1 - 0.12, -21.65, 81.8, 0.48, 0.25);
  f.box(m, 0, y1 - 0.12, 23.65, 81.8, 0.48, 0.25);
  f.box(m, -40.65, y1 - 0.12, 1.0, 0.25, 0.48, 45.4);
  f.box(m, 40.65, y1 - 0.12, 1.0, 0.25, 0.48, 45.4);
  // Walkable Level 2 gallery strips around the courtyard.
  f.floorRect(world, -23.0, -13.2, 23.0, -9.3, y1);
  f.floorRect(world, -23.0, 11.3, 23.0, 15.2, y1);
  f.floorRect(world, -23.0, -9.5, -18.8, 11.5, y1);
  f.floorRect(world, 18.8, -9.5, 23.0, 11.5, y1);

  // Level 2 shop blocks behind the 3.6m open courtyard gallery (stop at y2 - 0.22 below the pink terrace slab -> zero z-fighting).
  solidWing(-40.5, 40.5, -21.5, -13.2, y1, y2 - 0.22);
  solidWing(-40.5, 40.5, 15.2, 23.5, y1, y2 - 0.22);
  solidWing(-40.5, -22.8, -13.2, 15.2, y1, y2 - 0.22);
  solidWing(22.8, 40.5, -13.2, 15.2, y1, y2 - 0.22);

  // Level 2 shopfronts facing the open gallery and outer streets.
  drawShopRow(m, f, -22.6, 22.6, -13.1, 1, y1, y2 - y1, 10, rng, 0.65);
  drawShopRow(m, f, -22.6, 22.6, 15.1, -1, y1, y2 - y1, 10, rng, 0.65);
  drawShopCol(m, f, -22.7, 1, -12.8, 14.8, y1, y2 - y1, 6, rng, 0.65);
  drawShopCol(m, f, 22.7, -1, -12.8, 14.8, y1, y2 - y1, 6, rng, 0.65);
  drawShopRow(m, f, -40.2, 40.2, -21.55, -1, y1, y2 - y1, 16, rng, 0.6);
  drawShopRow(m, f, -40.2, 40.2, 23.55, 1, y1, y2 - y1, 16, rng, 0.6);
  drawShopCol(m, f, -40.55, -1, -21.2, 23.2, y1, y2 - y1, 9, rng, 0.6);
  drawShopCol(m, f, 40.55, 1, -21.2, 23.2, y1, y2 - y1, 9, rng, 0.6);

  // Gallery columns & recessed warm downlights under L2 & L3 gallery soffits.
  for (const [cu, cv] of [
    [-19.2, -9.7], [-10, -9.7], [0, -9.7], [10, -9.7], [19.2, -9.7],
    [-19.2, 11.7], [-10, 11.7], [0, 11.7], [10, 11.7], [19.2, 11.7],
    [-19.2, 1.0], [19.2, 1.0],
  ]) {
    const [cx0, cz0] = f.toWorld(cu, cv);
    use(m, 'plain', 0xdcd5c7, 0.95);
    m.box(cx0, (y0 + y2) / 2, cz0, 0.56, y2 - y0, 0.56);
    world.solid.addPost(cx0, cz0, 0.34, y0, y2, 'cadde-col');
  }
  use(m, 'lamp', 0xffecc0);
  m.data = [0, 0.4, 0, 0.9];
  m.color = [1, 0.93, 0.78];
  for (let u = -18; u <= 18; u += 6) {
    for (const v of [-11.2, 13.2]) {
      f.box(m, u, y1 - 0.38, v, 1.2, 0.06, 0.24);
      f.box(m, u, y2 - 0.38, v, 1.2, 0.06, 0.24);
    }
  }
  for (let v = -6; v <= 8; v += 7) {
    for (const u of [-20.8, 20.8]) {
      f.box(m, u, y1 - 0.38, v, 0.24, 0.06, 1.2);
      f.box(m, u, y2 - 0.38, v, 0.24, 0.06, 1.2);
    }
  }

  // Level 2 gallery glass railings (leaving gaps at escalator/stair landings!).
  // North gallery inner edge (v = -9.5): gap at u in [-13.0, -9.0] (bottom/top of L1->L2 escalator)
  glassRail(m, world, f, -19.0, -9.5, -13.0, -9.5, y1);
  glassRail(m, world, f, -9.0, -9.5, 19.0, -9.5, y1);
  // South gallery inner edge (v = 11.5): gap at u in [9.0, 13.0]
  glassRail(m, world, f, -19.0, 11.5, 9.0, 11.5, y1);
  glassRail(m, world, f, 13.0, 11.5, 19.0, 11.5, y1);
  // West & East gallery inner edges
  glassRail(m, world, f, -19.0, -9.5, -19.0, 11.5, y1);
  glassRail(m, world, f, 19.0, -9.5, 19.0, 11.5, y1);

  // Level 3 (y2): PINK-TILED TERRACE (cream structural soffit below + non-overlapping pink tile top above -> zero z-fighting!).
  // Leave clean open stairwell cutouts on the north (u: 1.4..8.8, v: -12.2..-9.4) and south (u: -8.8..-1.4, v: 11.4..14.2).
  const terracePart = (um, vm, su, sv) => {
    use(m, 'plain', 0xe2dbd0, 0.95); // Clean cream soffit seen from L2 gallery below
    f.box(m, um, y2 - 0.21, vm, su, 0.24, sv, '+y');
    use(m, 'plain', 0xdca592, 0.94); // Warm pink-terracotta tiled deck on top
    f.box(m, um, y2 - 0.045, vm, su, 0.09, sv, '-y');
  };
  // North terrace: v in [-21.5, -9.5], split around stairwell opening u in [1.4, 8.8], v in [-12.2, -9.5].
  terracePart(0, -16.85, 81.4, 9.3);
  terracePart(-19.65, -10.85, 42.1, 2.7);
  terracePart(24.75, -10.85, 31.9, 2.7);
  // South terrace: v in [11.5, 23.5], split around stairwell opening u in [-8.8, -1.4], v in [11.5, 14.2].
  terracePart(0, 18.85, 81.4, 9.3);
  terracePart(-24.75, 12.85, 31.9, 2.7);
  terracePart(19.65, 12.85, 42.1, 2.7);
  // West & east terrace decks strictly between north and south slabs (v in [-9.48, 11.48]).
  terracePart(-29.85, 1.0, 21.7, 20.96);
  terracePart(29.85, 1.0, 21.7, 20.96);
  // Crisp cream tile joint bands cleanly raised 0.025m above terrace deck (zero z-fighting).
  use(m, 'plain', 0xece0d6, 0.94);
  for (let u = -37; u <= -22; u += 5) f.box(m, u, y2 + 0.025, 11.5, 0.2, 0.03, 15.0, '-y');
  for (let u = 22; u <= 37; u += 5) f.box(m, u, y2 + 0.025, -10.0, 0.2, 0.03, 15.0, '-y');
  // Terrace cafe planters, umbrella parasols, and tables on the sunlit pink terrace decks.
  for (const [tu, tv] of [[-26, 17.5], [-36, 6.5], [26, -16.5], [36, -5.5]]) {
    use(m, 'plain', 0xe3dbd0, 0.94);
    f.box(m, tu, y2 + 0.32, tv, 2.4, 0.64, 1.2);
    use(m, 'plain', 0x4c743c, 0.92);
    f.box(m, tu, y2 + 0.72, tv, 2.1, 0.3, 0.92);
  }
  for (const [cu, cv] of [[-25, 7.5], [-25, 12.5], [25, -6.5], [25, -11.5]]) {
    const [tx, tz] = f.toWorld(cu, cv);
    use(m, 'iron', 0x353a3e, 0.85);
    m.tube(tx, y2, tz, 0.04, 0.04, 0.75, 6, false);
    use(m, 'plain', 0x8d633b, 0.9);
    m.tube(tx, y2 + 0.75, tz, 0.52, 0.52, 0.06, 10, true);
    use(m, 'steel', 0x5c6266, 0.85);
    m.tube(tx, y2 + 0.81, tz, 0.03, 0.03, 1.65, 6, false);
    use(m, 'plain', 0xf0e9dc, 0.94);
    m.tube(tx, y2 + 2.15, tz, 1.25, 0.08, 0.42, 8, true);
  }
  // Concrete terrace edge cornice.
  use(m, 'plain', 0xe5ded0, 0.96);
  f.box(m, 0, y2 + 0.12, -21.55, 81.6, 0.65, 0.34);
  f.box(m, 0, y2 + 0.12, 23.55, 81.6, 0.65, 0.34);
  f.box(m, -40.55, y2 + 0.12, 1.0, 0.34, 0.65, 45.4);
  f.box(m, 40.55, y2 + 0.12, 1.0, 0.34, 0.65, 45.4);
  // Walkable pink-tiled terrace floor slabs (matching stairwell cutouts cleanly).
  f.floorRect(world, -40.2, -21.2, 40.2, -12.1, y2);
  f.floorRect(world, -40.2, -12.2, 1.4, -9.3, y2);
  f.floorRect(world, 8.6, -12.2, 40.2, -9.3, y2);
  f.floorRect(world, -40.2, 14.1, 40.2, 23.2, y2);
  f.floorRect(world, -40.2, 11.3, -8.6, 14.2, y2);
  f.floorRect(world, -1.4, 11.3, 40.2, 14.2, y2);
  f.floorRect(world, -40.2, -9.5, -18.8, 11.5, y2);
  f.floorRect(world, 18.8, -9.5, 40.2, 11.5, y2);

  // Level 3 inner courtyard railings (continuous along the courtyard edge; stairs come up behind them into the terrace).
  glassRail(m, world, f, -19.0, -9.5, 19.0, -9.5, y2, 'terrace-rail');
  glassRail(m, world, f, -19.0, 11.5, 19.0, 11.5, y2, 'terrace-rail');
  glassRail(m, world, f, -19.0, -9.5, -19.0, 11.5, y2, 'terrace-rail');
  glassRail(m, world, f, 19.0, -9.5, 19.0, 11.5, y2, 'terrace-rail');
  // Outer terrace parapet collision so player doesn't fall off roof.
  f.wallSeg(world, -40.4, -21.4, 40.4, -21.4, y2, y2 + 1.2, 'terrace-parapet');
  f.wallSeg(world, -40.4, 23.4, 40.4, 23.4, y2, y2 + 1.2, 'terrace-parapet');
  f.wallSeg(world, -40.4, -21.4, -40.4, 23.4, y2, y2 + 1.2, 'terrace-parapet');
  f.wallSeg(world, 40.4, -21.4, 40.4, 23.4, y2, y2 + 1.2, 'terrace-parapet');

  // TWO OPPOSING L-SHAPED VOLUMES with GREEN-GREY FLAT ROOFS (y2 -> y3).
  const lVolume = (rects) => {
    for (const [u0, u1, v0, v1] of rects) {
      solidWing(u0, u1, v0, v1, y2, y3, 0xede6d8, true);
      // Green-grey membrane flat roof recessed inside white parapet rim.
      use(m, 'plain', 0x6f7c6d, 0.94);
      f.box(m, (u0 + u1) / 2, y3 + 0.08, (v0 + v1) / 2, u1 - u0 - 0.65, 0.16, v1 - v0 - 0.65, '-y');
      // Crisp white/cream parapet rim.
      use(m, 'plain', 0xf0ece0, 0.96);
      f.box(m, (u0 + u1) / 2, y3 + 0.34, v0 + 0.2, u1 - u0, 0.68, 0.4);
      f.box(m, (u0 + u1) / 2, y3 + 0.34, v1 - 0.2, u1 - u0, 0.68, 0.4);
      f.box(m, u0 + 0.2, y3 + 0.34, (v0 + v1) / 2, 0.4, 0.68, v1 - v0);
      f.box(m, u1 - 0.2, y3 + 0.34, (v0 + v1) / 2, 0.4, 0.68, v1 - v0);
    }
  };
  // NW L-shaped volume (north arm + west arm; leaves wide 3.2m pink promenade along courtyard)
  lVolume([[-34.5, 14.5, -20.2, -12.7], [-34.5, -22.2, -12.7, 3.8]]);
  drawShopRow(m, f, -33.8, 13.8, -12.65, 1, y2, y3 - y2, 9, rng, 0.7);
  drawShopCol(m, f, -22.15, 1, -12.2, 3.2, y2, y3 - y2, 3, rng, 0.7);
  // Glazed terrace-facing end walls on NW L-volume (so terrace views aren't blank walls).
  drawShopRow(m, f, -33.8, -22.8, 3.85, 1, y2, y3 - y2, 3, rng, 0.75);
  drawShopCol(m, f, 14.55, 1, -19.6, -13.2, y2, y3 - y2, 2, rng, 0.75);
  // SE L-shaped volume (south arm + east arm)
  lVolume([[-14.5, 34.5, 14.7, 22.2], [22.2, 34.5, -1.8, 14.7]]);
  drawShopRow(m, f, -13.8, 33.8, 14.65, -1, y2, y3 - y2, 9, rng, 0.7);
  drawShopCol(m, f, 22.15, -1, -1.2, 14.2, y2, y3 - y2, 3, rng, 0.7);
  // Glazed terrace-facing end walls on SE L-volume.
  drawShopRow(m, f, 22.8, 33.8, -1.85, -1, y2, y3 - y2, 3, rng, 0.75);
  drawShopCol(m, f, -14.55, -1, 15.2, 21.6, y2, y3 - y2, 2, rng, 0.75);

  // Two ROUND SKYLIGHTS embedded in the opposing L-shaped roofs.
  roundSkylight(m, f, -15.2, -16.4, y3, 3.3);
  roundSkylight(m, f, 15.2, 18.4, y3, 3.3);

  // Two SLANTED LIGHT WELLS at the terrace ends (SW and NE).
  slantedLightWell(m, world, f, -31.8, 13.0, y2, 1, -0.5);
  slantedLightWell(m, world, f, 31.8, -11.0, y2, -1, 0.5);

  // WALKABLE ESCALATORS & STAIRS!
  // L1 courtyard (y0) -> L2 gallery (y1): two dramatic courtyard escalators.
  buildEscalator(m, world, f, -18.0, -7.8, y0, -11.0, -9.8, y1, 2.3, true);
  buildEscalator(m, world, f, 18.0, 9.8, y0, 11.0, 11.8, y1, 2.3, true);
  // L2 gallery (y1) -> L3 pink terrace (y2): open architectural stairs rising smoothly into the north & south terrace!
  buildEscalator(m, world, f, 1.5, -10.8, y1, 8.7, -10.8, y2, 2.0, false);
  buildEscalator(m, world, f, -1.5, 12.8, y1, -8.7, 12.8, y2, 2.0, false);

  // STREET-TO-COURTYARD ENTRY STAIRS & RAMPS on all 4 sides!
  const entryRamp = (uOut, vOut, uIn, vIn, w) => {
    const pOut = f.toWorld(uOut, vOut);
    const pIn = f.toWorld(uIn, vIn);
    if (!safeSurface(world, pOut[0], pOut[1], 0.4)) return;
    const gOut = groundLift(world, pOut[0], pOut[1]);
    if (y0 - gOut > 0.25) {
      const steps = Math.max(2, Math.round((y0 - gOut) / 0.22));
      const dx = pIn[0] - pOut[0], dz = pIn[1] - pOut[1];
      const L = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz);
      use(m, 'plain', 0xc9c2b4, 0.94);
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        const h = gOut + (y0 - gOut) * ((i + 1) / steps);
        m.at(pOut[0] + dx * t, (gOut + h) / 2, pOut[1] + dz * t, ang, () => m.box(0, 0, 0, w, h - gOut + 0.2, L / steps + 0.05));
      }
      stripFloor(world, pOut[0], pOut[1], pIn[0], pIn[1], gOut, y0, w);
    } else {
      stripFloor(world, pOut[0], pOut[1], pIn[0], pIn[1], gOut, y0, w);
    }
  };
  // South entry (connects directly to Covered Market paved floor!)
  entryRamp(0, 27.6, 0, 23.4, 9.5);
  // North entry (toward Ali Rıza Bey Caddesi)
  entryRamp(0, -26.5, 0, -21.4, 9.0);
  // West entry (grand steps up from Nene Hatun Caddesi)
  entryRamp(-45.2, 1.0, -40.4, 1.0, 8.2);
  // East entry (nearly flush with eastern plaza)
  entryRamp(44.2, 1.0, 40.4, 1.0, 8.2);

  // SIGNS: "CADDE ATAEVLER" (mounted high on roof/parapet and portals so visible above street trees).
  const mk = k.map();
  k.plain();
  use(m, 'plain', 0x25292d, 0.85);
  f.box(m, -40.82, y2 + 0.9, 1.0, 0.32, 2.3, 14.0);   // West main street upper parapet sign
  f.box(m, -34.72, y3 + 0.1, -6.5, 0.32, 2.2, 13.6); // High NW L-volume west rooftop fascia (visible above trees!)
  f.box(m, 0, y2 + 0.9, -21.82, 14.0, 2.3, 0.32);    // North street upper fascia
  f.box(m, 0, y1 + 0.45, 23.82, 12.4, 2.0, 0.3);     // South (market-facing) fascia
  f.box(m, 40.82, y2 + 0.9, 1.0, 0.32, 2.3, 12.8);   // East plaza upper fascia

  f.signQuad(mk, -41.0, y2 + 0.9, 1.0, 13.4, 2.05, -1, 0, signMats.uv('cadde'), 0.82);
  f.signQuad(mk, -34.9, y3 + 0.1, -6.5, 13.0, 1.95, -1, 0, signMats.uv('cadde'), 0.85);
  f.signQuad(mk, 0, y2 + 0.9, -22.0, 13.4, 2.05, 0, -1, signMats.uv('cadde'), 0.82);
  f.signQuad(mk, 0, y1 + 0.45, 23.98, 11.8, 1.8, 0, 1, signMats.uv('cadde'), 0.82);
  f.signQuad(mk, 41.0, y2 + 0.9, 1.0, 12.2, 2.0, 1, 0, signMats.uv('cadde'), 0.82);

  // Invented local shop signs mounted prominently on the courtyard gallery fascia & outer arcade.
  f.signQuad(mk, -13.5, y1 - 0.12, -9.45, 5.0, 0.82, 0, 1, signMats.uv('cafe'), 0.7);
  f.signQuad(mk, 13.5, y1 - 0.12, -9.45, 5.0, 0.82, 0, 1, signMats.uv('kitap'), 0.7);
  f.signQuad(mk, -13.5, y1 - 0.12, 11.45, 5.0, 0.82, 0, -1, signMats.uv('moda'), 0.7);
  f.signQuad(mk, 13.5, y1 - 0.12, 11.45, 5.0, 0.82, 0, -1, signMats.uv('eczane'), 0.7);
  f.signQuad(mk, -28.0, y1 - 0.25, -21.75, 4.8, 0.78, 0, -1, signMats.uv('eczane'), 0.7);
  f.signQuad(mk, 26.0, y1 - 0.25, -21.75, 4.8, 0.78, 0, -1, signMats.uv('cafe'), 0.7);

  const customMats = { ...signMats.baseMats, lmMap: signMats.mat };
  k.flush(parent, customMats, { range: 1300 });
  return { x: f.cx, z: f.cz, y0, y1, y2, y3, frame: f };
}

/* ---------- Part 2: Covered Market (Ataevler Kapalı Pazar Alanı) ---------- */

function buildCoveredMarket(world, signMats, parent, rng) {
  const k = new Kit('centre_market');
  const m = k.plain();
  const f = makeFrame(MARKET_POLY);

  const uMin = -44.2, uMax = 44.8;
  const vNorth = -6.7, vSouth = 6.2;
  const spansU = 36;
  const spansV = 6;
  const roofH = (u, v) => {
    const [wx, wz] = f.toWorld(u, v);
    const g = world.terrain(wx, wz);
    const t = (v - vNorth) / (vSouth - vNorth);
    const arch = 0.85 * Math.sin(t * Math.PI);
    const wave = 0.32 * Math.sin(((u - uMin) / (uMax - uMin)) * Math.PI * 2 - 0.4);
    return g + 5.8 + arch + wave * t;
  };
  // Smooth white roof with ONE sweeping curved blue-grey wave split analytically along waveV(u).
  const waveClamped = (u) => {
    const s = (u - uMin) / (uMax - uMin);
    const d = (s - 0.47) / 0.23;
    const bell = Math.exp(-(d * d));
    const endFade = clamp((s - 0.08) / 0.08, 0, 1) * clamp((0.89 - s) / 0.08, 0, 1);
    return clamp(vSouth - 8.6 * bell * endFade, vNorth + 1.4, vSouth);
  };
  const roofStrip = (ua, ub, va0, va1, vb0, vb1, topCol, topK, botCol) => {
    const p00 = f.toWorld(ua, va0), p10 = f.toWorld(ub, vb0), p11 = f.toWorld(ub, vb1), p01 = f.toWorld(ua, va1);
    const h00 = roofH(ua, va0), h10 = roofH(ub, vb0), h11 = roofH(ub, vb1), h01 = roofH(ua, va1);
    use(m, 'steel', topCol, topK);
    quadOut(m, [p00[0], h00 + 0.14, p00[1]], [p10[0], h10 + 0.14, p10[1]], [p11[0], h11 + 0.14, p11[1]], [p01[0], h01 + 0.14, p01[1]], 0, 1, 0);
    use(m, 'plain', botCol, 0.92);
    quadOut(m, [p00[0], h00, p00[1]], [p10[0], h10, p10[1]], [p11[0], h11, p11[1]], [p01[0], h01, p01[1]], 0, -1, 0);
  };
  for (let i = 0; i < spansU; i++) {
    const ua = uMin + ((uMax - uMin) * i) / spansU;
    const ub = uMin + ((uMax - uMin) * (i + 1)) / spansU;
    const wA = waveClamped(ua), wB = waveClamped(ub);
    // Split white portion into 3 smooth arched strips from vNorth -> wave curve.
    for (let s = 0; s < 3; s++) {
      const f0 = s / 3, f1 = (s + 1) / 3;
      roofStrip(ua, ub, vNorth + (wA - vNorth) * f0, vNorth + (wA - vNorth) * f1, vNorth + (wB - vNorth) * f0, vNorth + (wB - vNorth) * f1, 0xf2f4f6, 0.96, 0xdde1e3);
    }
    // Split blue-grey wave portion into 2 smooth arched strips from wave curve -> vSouth.
    if (wA < vSouth - 0.08 || wB < vSouth - 0.08) {
      for (let s = 0; s < 2; s++) {
        const f0 = s / 2, f1 = (s + 1) / 2;
        roofStrip(ua, ub, wA + (vSouth - wA) * f0, wA + (vSouth - wA) * f1, wB + (vSouth - wB) * f0, wB + (vSouth - wB) * f1, 0x557082, 0.88, 0xc0cbd1);
      }
      // Crisp slender metallic trim rib tracing the curved wave boundary.
      const qA = f.toWorld(ua, wA), qB = f.toWorld(ub, wB);
      use(m, 'steel', 0x3b5363, 0.85);
      bar(m, [qA[0], roofH(ua, wA) + 0.18, qA[1]], [qB[0], roofH(ub, wB) + 0.18, qB[1]], 0.14, 0.12);
    }
  }
  // Roof edge fascias along north & south eaves (all > 5.0m above terrain, clear of road lanes).
  for (let i = 0; i < spansU; i++) {
    const ua = uMin + ((uMax - uMin) * i) / spansU;
    const ub = uMin + ((uMax - uMin) * (i + 1)) / spansU;
    for (const [ve, sgn] of [[vNorth, -1], [vSouth, 1]]) {
      const a = f.toWorld(ua, ve), b = f.toWorld(ub, ve);
      const ha = roofH(ua, ve), hb = roofH(ub, ve);
      use(m, 'steel', sgn > 0 ? 0x456275 : 0xdbe0e4, 0.9);
      bar(m, [a[0], ha + 0.04, a[1]], [b[0], hb + 0.04, b[1]], 0.18, 0.34);
    }
  }

  // Steel columns, trusses, longitudinal purlins, and glowing strip lights!
  const trussCount = 11;
  for (let i = 0; i <= trussCount; i++) {
    const u = uMin + ((uMax - uMin) * i) / trussCount;
    const pN = f.toWorld(u, vNorth + 0.45);
    const pS = f.toWorld(u, vSouth - 0.45);
    const hN = roofH(u, vNorth + 0.45);
    const hS = roofH(u, vSouth - 0.45);
    const hMid = roofH(u, (vNorth + vSouth) / 2);
    const pMid = f.toWorld(u, (vNorth + vSouth) / 2);
    // Open steel roof truss (top & bottom chords + diagonal web bars, all >= 4.75m above terrain).
    use(m, 'steel', 0x5c6870, 0.88);
    bar(m, [pN[0], hN - 0.08, pN[1]], [pMid[0], hMid - 0.08, pMid[1]], 0.12, 0.14);
    bar(m, [pMid[0], hMid - 0.08, pMid[1]], [pS[0], hS - 0.08, pS[1]], 0.12, 0.14);
    bar(m, [pN[0], hN - 0.56, pN[1]], [pS[0], hS - 0.56, pS[1]], 0.11, 0.12);
    for (let q = 0; q < 6; q++) {
      const va = vNorth + 0.45 + ((vSouth - vNorth - 0.9) * q) / 6;
      const vb = vNorth + 0.45 + ((vSouth - vNorth - 0.9) * (q + 1)) / 6;
      const qa = f.toWorld(u, va), qb = f.toWorld(u, vb);
      const tHa = roofH(u, va) - 0.08, tHb = roofH(u, vb) - 0.08;
      const bHa = hN - 0.56 + (hS - hN) * (q / 6);
      const bHb = hN - 0.56 + (hS - hN) * ((q + 1) / 6);
      bar(m, [qa[0], bHa, qa[1]], [qa[0], tHa, qa[1]], 0.07, 0.07);
      bar(m, q % 2 ? [qa[0], tHa, qa[1]] : [qa[0], bHa, qa[1]], q % 2 ? [qb[0], bHb, qb[1]] : [qb[0], tHb, qb[1]], 0.06, 0.06);
    }
    // Steel columns ONLY where ground is off road/service/building (south edge cantilevers over service lane).
    for (const vCol of [vNorth + 0.55, 1.35]) {
      const [cx, cz] = f.toWorld(u, vCol);
      if (!safeSurface(world, cx, cz, 0.55) || insideBuilding(world, cx, cz)) continue;
      const g = world.terrain(cx, cz);
      const topY = hN - 0.52 + (hS - hN) * ((vCol - vNorth) / (vSouth - vNorth));
      use(m, 'steel', 0x56626a, 0.88);
      m.tube(cx, g - 0.3, cz, 0.15, 0.13, topY - g + 0.3, 8, false);
      use(m, 'plain', 0x9aa0a4, 0.92);
      m.box(cx, g + 0.18, cz, 0.54, 0.44, 0.54);
      world.solid.addPost(cx, cz, 0.24, g - 0.5, topY, 'market-col');
    }
  }
  // Longitudinal steel purlins & continuous LED strip lights under the roof!
  for (const vLine of [-4.2, -0.5, 3.2]) {
    for (let i = 0; i < trussCount; i++) {
      const ua = uMin + ((uMax - uMin) * i) / trussCount;
      const ub = uMin + ((uMax - uMin) * (i + 1)) / trussCount;
      const a = f.toWorld(ua, vLine), b = f.toWorld(ub, vLine);
      const ha = roofH(ua, vLine) - 0.32, hb = roofH(ub, vLine) - 0.32;
      use(m, 'steel', 0x67727a, 0.85);
      bar(m, [a[0], ha, a[1]], [b[0], hb, b[1]], 0.08, 0.1);
      // Glowing LED strip luminaire centered in each bay.
      const um = (ua + ub) / 2;
      const la = f.toWorld(um - 1.9, vLine), lb = f.toWorld(um + 1.9, vLine);
      const hlA = roofH(um - 1.9, vLine) - 0.52, hlB = roofH(um + 1.9, vLine) - 0.52;
      use(m, 'lamp', 0xfff5dc);
      m.data = [0, 0.35, 0, 1];
      m.color = [1, 0.96, 0.84];
      bar(m, [la[0], hlA, la[1]], [lb[0], hlB, lb[1]], 0.18, 0.09);
    }
  }

  // Small MUHTARLIK office tucked at the west end of the paved market hall (off the service lane).
  const muhU = -40.2, muhV = -3.1;
  const [mx, mz] = f.toWorld(muhU, muhV);
  const my = groundLift(world, mx, mz);
  const mw = 5.2, md = 3.6, mh = 2.95;
  if (safeSurface(world, mx, mz, 2.2)) {
    m.at(mx, my, mz, f.ry, () => {
      use(m, 'plain', 0xbbb6aa, 0.94);
      m.box(0, 0.09, 0, mw + 0.3, 0.18, md + 0.3);
      use(m, 'plain', 0xf0ece0, 0.96);
      m.box(0, mh / 2, -md / 2, mw, mh, 0.18);
      m.box(-mw / 2, mh / 2, 0, 0.18, mh, md);
      m.box(mw / 2, mh / 2, 0, 0.18, mh, md);
      m.box(-1.55, mh / 2, md / 2, 2.1, mh, 0.18);
      m.box(1.75, mh / 2, md / 2, 1.7, mh, 0.18);
      m.box(0.2, mh - 0.4, md / 2, 1.4, 0.8, 0.18);
      // Dark tinted glass windows (front + street-facing west wall, sitting cleanly outside the 0.18m wall face).
      m.data = [0, 0.14, 0.12, 0.85];
      m.color = [0.22, 0.19, 0.13];
      m.box(-1.55, 1.45, md / 2 + 0.1, 1.54, 1.24, 0.06);
      m.box(0.2, 1.05, md / 2 + 0.09, 1.15, 2.05, 0.06);
      m.box(-mw / 2 - 0.1, 1.48, 0, 0.06, 1.26, 2.1);
      use(m, 'iron', 0x2c3238, 0.85);
      m.box(-mw / 2 - 0.12, 1.48, 0, 0.08, 1.32, 0.08);
      m.box(-mw / 2 - 0.12, 2.12, 0, 0.08, 0.08, 2.18);
      m.box(-mw / 2 - 0.12, 0.84, 0, 0.08, 0.08, 2.18);
      m.box(0.2, 2.1, md / 2 + 0.11, 1.24, 0.08, 0.08);
      // Stone base skirting & roof overhang with blue municipal fascia band.
      use(m, 'plain', 0x9ea2a6, 0.92);
      m.box(0, 0.36, 0, mw + 0.12, 0.38, md + 0.12);
      use(m, 'steel', 0x1d4772, 0.88);
      m.box(0, mh + 0.14, 0.15, mw + 0.7, 0.28, md + 0.9);
    });
    const loc = (du, dv) => f.toWorld(muhU + du, muhV + dv);
    const pA = loc(-mw / 2, -md / 2), pB = loc(mw / 2, -md / 2), pC = loc(mw / 2, md / 2), pD = loc(-mw / 2, md / 2);
    world.solid.addSeg(pA[0], pA[1], pB[0], pB[1], my - 0.5, my + mh, 'muhtarlik');
    world.solid.addSeg(pA[0], pA[1], pD[0], pD[1], my - 0.5, my + mh, 'muhtarlik');
    world.solid.addSeg(pB[0], pB[1], pC[0], pC[1], my - 0.5, my + mh, 'muhtarlik');
    world.solid.addSeg(pD[0], pD[1], loc(-0.4, md / 2)[0], loc(-0.4, md / 2)[1], my - 0.5, my + mh, 'muhtarlik');
    world.solid.addSeg(loc(0.85, md / 2)[0], loc(0.85, md / 2)[1], pC[0], pC[1], my - 0.5, my + mh, 'muhtarlik');
  }

  // Rows of market stalls along the paved north-central market hall!
  const stallColors = [0x1f5fa8, 0xe27a1e, 0xb83428, 0x2a7a4b, 0x26658c];
  const stallHeadingNorth = f.ry;
  const stallHeadingSouth = f.ry + Math.PI;
  let stalls = 0;
  const rowDefs = [
    { v: -4.7, heading: stallHeadingNorth },
    { v: -0.7, heading: stallHeadingSouth },
  ];
  for (let r = 0; r < rowDefs.length; r++) {
    const rd = rowDefs[r];
    for (let u = -34.5; u <= 41.5; u += 3.6) {
      // Leave wide central cross-aisle aligned with Cadde Ataevler's south entrance portal (u in [-5.5, 5.5]).
      if (Math.abs(u) < 5.6) continue;
      const [sx, sz] = f.toWorld(u, rd.v);
      if (!safeSurface(world, sx, sz, 1.25) || insideBuilding(world, sx, sz)) continue;
      if (solidBlocked(world, sx, sz, world.terrain(sx, sz), 1.0)) continue;
      const color = stallColors[(Math.floor((u + 40) / 3.6) + r * 2) % stallColors.length];
      buildStall(k, world, sx, sz, rd.heading, color, rng, { roofed: true });
      stalls++;
    }
  }

  // Signs: "ATAEVLER KAPALI PAZAR ALANI" (west, east, and south fascia) + "ATAEVLER MUHTARLIĞI".
  const mk = k.map();
  k.plain();
  const hWest = roofH(uMin, -0.5);
  const hEast = roofH(uMax, -0.5);
  const hMidS = roofH(0, vSouth);
  use(m, 'steel', 0x184b7a, 0.88);
  f.box(m, uMin - 0.14, hWest - 0.18, -0.5, 0.24, 1.38, 10.6);
  f.box(m, uMax + 0.14, hEast - 0.18, -0.5, 0.24, 1.38, 10.6);
  f.box(m, 0, hMidS - 0.12, vSouth + 0.14, 12.2, 1.38, 0.24);

  f.signQuad(mk, uMin - 0.28, hWest - 0.18, -0.5, 10.2, 1.22, -1, 0, signMats.uv('pazar'), 0.78);
  f.signQuad(mk, uMax + 0.28, hEast - 0.18, -0.5, 10.2, 1.22, 1, 0, signMats.uv('pazar'), 0.78);
  f.signQuad(mk, 0, hMidS - 0.12, vSouth + 0.28, 11.8, 1.22, 0, 1, signMats.uv('pazar'), 0.78);
  f.signQuad(mk, muhU, my + mh + 0.14, muhV + md / 2 + 0.62, 4.4, 0.68, 0, 1, signMats.uv('muhtar'), 0.65);

  const customMats = { ...signMats.baseMats, lmMap: signMats.mat };
  k.flush(parent, customMats, { range: 1300 });
  return { x: f.cx, z: f.cz, stalls, muhtarlik: { x: mx, z: mz } };
}

/* ---------- Part 3: Older Culture Centre (Uğur Mumcu Sahnesi & Akkılıç Kütüphanesi) ---------- */

function drawWindowBand(m, f, u0, u1, vFace, vDir, yBase, levels, floorH, bays, rng, litProb = 0.45) {
  const bayW = (u1 - u0) / bays;
  for (let lv = 0; lv < levels; lv++) {
    const yc = yBase + lv * floorH + floorH * 0.56;
    const wh = floorH * 0.48;
    // Horizontal concrete stringcourse between storeys.
    use(m, 'plain', 0xd3cbbd, 0.94);
    f.box(m, (u0 + u1) / 2, yBase + lv * floorH + 0.1, vFace + vDir * 0.08, u1 - u0 + 0.2, 0.24, 0.28);
    for (let i = 0; i < bays; i++) {
      const um = u0 + (i + 0.5) * bayW;
      // Vertical concrete pilaster between bays.
      if (lv === 0) {
        use(m, 'plain', 0xdcd5c6, 0.95);
        f.box(m, u0 + i * bayW, yBase + (levels * floorH) / 2, vFace + vDir * 0.05, 0.26, levels * floorH, 0.22);
      }
      // Dark bronze window frame + realistic dark glass (glows warm golden at night).
      use(m, 'iron', 0x32373c, 0.85);
      f.box(m, um, yc, vFace + vDir * 0.03, bayW * 0.74, wh + 0.12, 0.08);
      litWindow(m, rng, litProb);
      f.box(m, um, yc, vFace + vDir * 0.06, bayW * 0.68, wh, 0.06);
      use(m, 'iron', 0x32373c, 0.85);
      f.box(m, um, yc, vFace + vDir * 0.1, 0.07, wh, 0.06);
    }
  }
}

function drawWindowBandSide(m, f, uFace, uDir, v0, v1, yBase, levels, floorH, bays, rng, litProb = 0.45) {
  const bayW = (v1 - v0) / bays;
  for (let lv = 0; lv < levels; lv++) {
    const yc = yBase + lv * floorH + floorH * 0.56;
    const wh = floorH * 0.48;
    use(m, 'plain', 0xd3cbbd, 0.94);
    f.box(m, uFace + uDir * 0.08, yBase + lv * floorH + 0.1, (v0 + v1) / 2, 0.28, 0.24, v1 - v0 + 0.2);
    for (let i = 0; i < bays; i++) {
      const vm = v0 + (i + 0.5) * bayW;
      if (lv === 0) {
        use(m, 'plain', 0xdcd5c6, 0.95);
        f.box(m, uFace + uDir * 0.05, yBase + (levels * floorH) / 2, v0 + i * bayW, 0.22, levels * floorH, 0.26);
      }
      use(m, 'iron', 0x32373c, 0.85);
      f.box(m, uFace + uDir * 0.03, yc, vm, 0.08, wh + 0.12, bayW * 0.74);
      litWindow(m, rng, litProb);
      f.box(m, uFace + uDir * 0.06, yc, vm, 0.06, wh, bayW * 0.68);
    }
  }
}

/** Barrel vault roof spanning u in [u0, u1], running along v in [v0, v1], springing from ySpring with rise hRise. */
function barrelVault(m, f, u0, u1, v0, v1, ySpring, hRise, color, ribColor, segs = 12, ribStep = 5.5) {
  const halfU = (u1 - u0) / 2;
  const um = (u0 + u1) / 2;
  const pt = (u, v, dy = 0) => {
    const t = clamp((u - um) / halfU, -1, 1);
    const y = ySpring + hRise * Math.sqrt(Math.max(0, 1 - t * t)) + dy;
    const [wx, wz] = f.toWorld(u, v);
    return [wx, y, wz];
  };
  const nV = Math.max(2, Math.round((v1 - v0) / ribStep));
  for (let j = 0; j < nV; j++) {
    const va = v0 + ((v1 - v0) * j) / nV;
    const vb = v0 + ((v1 - v0) * (j + 1)) / nV;
    for (let i = 0; i < segs; i++) {
      const ta = -1 + (2 * i) / segs;
      const tb = -1 + (2 * (i + 1)) / segs;
      const ua = um + ta * halfU, ub = um + tb * halfU;
      const tm = (ta + tb) / 2;
      const nx = f.ux * tm * 0.8, nz = f.uz * tm * 0.8;
      use(m, 'steel', color, j % 2 ? 0.94 : 0.9);
      quadOut(m, pt(ua, va), pt(ub, va), pt(ub, vb), pt(ua, vb), nx, 1, nz);
    }
  }
  // Curved structural arch ribs across the vault.
  use(m, 'steel', ribColor, 0.85);
  for (let j = 0; j <= nV; j++) {
    const v = v0 + ((v1 - v0) * j) / nV;
    for (let i = 0; i < segs; i++) {
      const ua = um + (-1 + (2 * i) / segs) * halfU;
      const ub = um + (-1 + (2 * (i + 1)) / segs) * halfU;
      bar(m, pt(ua, v, 0.08), pt(ub, v, 0.08), 0.16, 0.18);
    }
  }
  // Semicircular end gable walls (south & north tympanums, glazed/lit center).
  for (const [ve, vDir] of [[v0, -1], [v1, 1]]) {
    const baseC = [...f.toWorld(um, ve)];
    const center = [baseC[0], ySpring, baseC[1]];
    for (let i = 0; i < segs; i++) {
      const ua = um + (-1 + (2 * i) / segs) * halfU;
      const ub = um + (-1 + (2 * (i + 1)) / segs) * halfU;
      const glazed = i >= 2 && i < segs - 2;
      if (glazed) {
        m.data = [0, 0.15, 0.12, 0.78];
        m.color = [0.24, 0.23, 0.19];
      } else {
        use(m, 'plain', 0xdcd6c8, 0.94);
      }
      triOut(m, center, pt(ua, ve), pt(ub, ve), f.vx * vDir, 0, f.vz * vDir);
    }
  }
}

/** Pitched standing-seam metal roof spanning u in [u0, u1], ridge along v in [v0, v1]. */
function pitchedMetalRoof(m, f, u0, u1, v0, v1, yEave, hRidge, color, seamColor, dormers = false) {
  const um = (u0 + u1) / 2;
  const p = (u, v, y) => { const [wx, wz] = f.toWorld(u, v); return [wx, y, wz]; };
  // West & east slopes.
  use(m, 'steel', color, 0.9);
  quadOut(m, p(u0, v0, yEave), p(um, v0, yEave + hRidge), p(um, v1, yEave + hRidge), p(u0, v1, yEave), -f.ux * 0.4, 1, -f.uz * 0.4);
  quadOut(m, p(um, v0, yEave + hRidge), p(u1, v0, yEave), p(u1, v1, yEave), p(um, v1, yEave + hRidge), f.ux * 0.4, 1, f.uz * 0.4);
  // Standing seam ribs.
  use(m, 'steel', seamColor, 0.85);
  const ribs = Math.max(4, Math.round((v1 - v0) / 3.2));
  for (let i = 0; i <= ribs; i++) {
    const v = v0 + ((v1 - v0) * i) / ribs;
    bar(m, p(u0, v, yEave + 0.06), p(um, v, yEave + hRidge + 0.06), 0.1, 0.1);
    bar(m, p(um, v, yEave + hRidge + 0.06), p(u1, v, yEave + 0.06), 0.1, 0.1);
  }
  bar(m, p(um, v0, yEave + hRidge + 0.1), p(um, v1, yEave + hRidge + 0.1), 0.24, 0.2);
  // Gable end triangles.
  use(m, 'plain', 0xddd4c4, 0.95);
  for (const [ve, vDir] of [[v0, -1], [v1, 1]]) {
    triOut(m, p(u0, ve, yEave), p(u1, ve, yEave), p(um, ve, yEave + hRidge), f.vx * vDir, 0, f.vz * vDir);
  }
  // Small skylight dormers along the ridge (matching the west roof on aerial).
  if (dormers) {
    for (let v = v0 + 6; v <= v1 - 6; v += 7.5) {
      use(m, 'plain', 0xe5dfd2, 0.94);
      f.box(m, um + 2.4, yEave + hRidge * 0.72, v, 2.2, 1.0, 2.6);
      use(m, 'glass', 0x355060, 0.9);
      f.box(m, um + 3.52, yEave + hRidge * 0.72, v, 0.1, 0.65, 2.0);
    }
  }
}

function buildCultureCentre(world, signMats, parent, rng) {
  const k = new Kit('centre_culture');
  const m = k.plain();
  const f = makeFrame(CULTURE_POLY);

  let minT = 1e9, maxT = -1e9;
  for (let i = 0; i < CULTURE_POLY.length; i += 2) {
    const t = world.terrain(CULTURE_POLY[i], CULTURE_POLY[i + 1]);
    minT = Math.min(minT, t);
    maxT = Math.max(maxT, t);
  }
  const y0 = Math.round((maxT + 0.12) * 100) / 100; // ~28.5m ground datum
  const floorH = 3.55;
  const levels = 4;
  const yTop = y0 + levels * floorH; // ~42.7m eaves height

  // Slight inset (~0.55m) on west edge so nothing ever overhangs Nene Hatun Caddesi asphalt.
  const uW = -71.8;
  // Base foundation plinth down below lowest terrain.
  use(m, 'plain', 0xbab3a5, 0.95);
  f.box(m, (uW + 27.0) / 2, (minT - 1.5 + y0) / 2, -0.3, 27.0 - uW, y0 - (minT - 1.5), 48.8);

  // 1. WEST WING (u: -71.8..-24.0, v: -24.4..+23.8): 4 levels, warm cream/beige plaster + red-brown metal roofs.
  use(m, 'plain', 0xe2d8c5, 0.96);
  f.box(m, -47.9, (y0 + yTop) / 2, -0.3, 47.8, yTop - y0, 48.2);
  drawWindowBand(m, f, -70.6, -25.2, 23.85, 1, y0, levels, floorH, 11, rng, 0.42);
  drawWindowBand(m, f, -70.6, -25.2, -24.45, -1, y0, levels, floorH, 11, rng, 0.35);
  drawWindowBandSide(m, f, -71.85, -1, -23.4, 22.8, y0, levels, floorH, 10, rng, 0.4);
  // Two parallel red-brown standing-seam metal roofs (far-west gabled + inner-west wider hall).
  pitchedMetalRoof(m, f, -72.0, -53.2, -24.6, 24.0, yTop, 3.2, 0x8d4733, 0x6b3222, true);
  pitchedMetalRoof(m, f, -53.2, -24.0, -24.6, 24.0, yTop, 2.7, 0x7b3d2d, 0x5c2b1e, false);

  // 2. CENTRAL-EAST THEATRE WING — UĞUR MUMCU SAHNESİ (u: -24.0..+6.5, v: -24.4..+23.8):
  // 4-level theatre body + iconic LARGE WHITE BARREL VAULT!
  use(m, 'plain', 0xeae5da, 0.96);
  f.box(m, -8.75, (y0 + yTop - 0.8) / 2, -0.3, 30.5, yTop - 0.8 - y0, 48.2);
  // Double-height glazed theatre foyer on south side (v = +23.8): dark glossy glass by day, warm gold at night.
  m.data = [0, 0.12, 0.14, 0.85];
  m.color = [0.2, 0.18, 0.14];
  f.box(m, -8.75, y0 + 3.4, 23.92, 22.4, 6.4, 0.08);
  use(m, 'iron', 0x2a2f34, 0.85);
  for (let u = -19.5; u <= 2.5; u += 3.6) f.box(m, u, y0 + 3.4, 24.0, 0.14, 6.4, 0.16);
  f.box(m, -8.75, y0 + 3.2, 24.0, 22.6, 0.12, 0.16);
  // Paved stone entrance apron in front of Uğur Mumcu Sahnesi & Akkılıç Kütüphanesi (off roads).
  for (let u = -22; u <= 24; u += 4.5) {
    const [ax, az] = f.toWorld(u, 25.8);
    if (!safeSurface(world, ax, az, 1.5)) continue;
    const ag = groundLift(world, ax, az);
    use(m, 'plain', 0xc8c2b6, 0.95);
    m.at(ax, ag + 0.05, az, f.ry, () => m.box(0, 0, 0, 4.4, 0.14, 3.6));
  }
  // Upper 2 levels above foyer.
  drawWindowBand(m, f, -22.5, 5.0, 23.85, 1, y0 + floorH * 2, 2, floorH, 7, rng, 0.55);
  drawWindowBand(m, f, -22.5, 5.0, -24.45, -1, y0, levels, floorH, 7, rng, 0.35);
  // Cantilevered theatre entrance canopy over south foyer.
  use(m, 'steel', 0x3a4046, 0.88);
  f.box(m, -8.75, y0 + 6.9, 25.3, 21.0, 0.38, 3.0);
  use(m, 'lamp', 0xfff0cc);
  m.data = [0, 0.4, 0, 0.9];
  m.color = [1, 0.94, 0.78];
  for (let u = -16; u <= -1; u += 5) f.box(m, u, y0 + 6.68, 25.4, 2.2, 0.06, 0.28);
  // Iconic LARGE WHITE BARREL VAULT!
  barrelVault(m, f, -24.2, 6.6, -24.6, 24.0, yTop - 0.8, 5.6, 0xf0f2f4, 0xc9d0d5, 14, 5.5);

  // 3. EAST WING — AKKILIÇ KÜTÜPHANESİ (u: +6.5..+29.4, stepped SE footprint):
  // Teal and white barrel vaults and curved sheds, 4 levels of civic library curtain wall!
  // North-east 4-level block (u: 6.5..29.2, v: -24.4..-7.0) with TEAL barrel vault!
  use(m, 'plain', 0xe5e0d4, 0.96);
  f.box(m, 17.85, (y0 + yTop - 1.2) / 2, -15.7, 22.7, yTop - 1.2 - y0, 17.4);
  drawWindowBand(m, f, 7.6, 28.2, -24.45, -1, y0, levels, floorH, 6, rng, 0.5);
  drawWindowBandSide(m, f, 29.25, 1, -23.6, -7.8, y0, levels, floorH, 4, rng, 0.55);
  barrelVault(m, f, 6.6, 29.2, -24.5, -7.0, yTop - 1.2, 3.3, 0x3b7b82, 0x2a5b61, 10, 4.4);

  // Mid-east library reading wing (u: 6.5..29.0, v: -7.0..+9.0) with white & teal twin sheds!
  use(m, 'plain', 0xeae5d9, 0.96);
  f.box(m, 17.75, (y0 + yTop - 2.2) / 2, 1.0, 22.5, yTop - 2.2 - y0, 16.0);
  // Tall glazed library curtain wall on the east face with vertical concrete sun-breakers.
  m.data = [0, 0.12, 0.14, 0.84];
  m.color = [0.18, 0.22, 0.2];
  f.box(m, 29.06, y0 + 5.8, 1.0, 0.08, 10.8, 14.0);
  use(m, 'plain', 0xdcd6c8, 0.94);
  for (let v = -5.5; v <= 7.5; v += 2.6) f.box(m, 29.3, y0 + 5.8, v, 0.42, 11.0, 0.18);
  // Twin curved sheds (one white, one teal) crowning the library block.
  barrelVault(m, f, 6.8, 18.0, -7.0, 9.0, yTop - 2.2, 2.4, 0xeef1f2, 0xc3cbcf, 8, 4.0);
  barrelVault(m, f, 18.0, 29.0, -7.0, 9.0, yTop - 2.2, 2.4, 0x45858c, 0x2d5e64, 8, 4.0);

  // South-east library entrance pavilion & terrace pergola (u: 6.5..26.5, v: +9.0..+23.8).
  use(m, 'plain', 0xe6e0d2, 0.96);
  f.box(m, 16.5, (y0 + y0 + floorH * 3) / 2, 16.4, 20.0, floorH * 3, 14.8);
  drawWindowBand(m, f, 7.6, 25.4, 23.85, 1, y0, 3, floorH, 5, rng, 0.6);
  drawWindowBandSide(m, f, 26.55, 1, 9.8, 22.8, y0, 3, floorH, 4, rng, 0.6);
  // Teal metal shed roof over the SE pavilion + slatted café pergola along the south-east terrace.
  barrelVault(m, f, 6.8, 26.4, 9.0, 23.8, y0 + floorH * 3, 2.2, 0x3b7880, 0x28555b, 10, 3.8);
  use(m, 'steel', 0x3a4044, 0.85);
  f.box(m, 16.5, y0 + 3.65, 25.0, 18.0, 0.22, 2.4);
  for (let u = 8.5; u <= 24.5; u += 3.2) {
    const [px, pz] = f.toWorld(u, 26.0);
    if (!safeSurface(world, px, pz, 0.4)) continue;
    const pg = world.terrain(px, pz);
    m.box(px, (pg + y0 + 3.6) / 2, pz, 0.18, y0 + 3.6 - pg, 0.18);
  }

  // SIGNS: "Uğur Mumcu Sahnesi" and "Akkılıç Kütüphanesi".
  const mk = k.map();
  k.plain();
  use(m, 'plain', 0x2b2220, 0.88);
  f.box(m, -8.75, y0 + 7.65, 26.82, 11.4, 1.5, 0.24);
  f.box(m, -72.02, y0 + 8.5, 4.0, 0.24, 1.5, 11.4);
  use(m, 'plain', 0x194f56, 0.88);
  f.box(m, 16.5, y0 + 4.35, 26.22, 10.6, 1.4, 0.24);
  f.box(m, 29.45, y0 + 8.2, 1.0, 0.24, 1.4, 10.6);

  f.signQuad(mk, -8.75, y0 + 7.65, 26.96, 11.0, 1.32, 0, 1, signMats.uv('sahne'), 0.8);
  f.signQuad(mk, -72.16, y0 + 8.5, 4.0, 11.0, 1.32, -1, 0, signMats.uv('sahne'), 0.78);
  f.signQuad(mk, 16.5, y0 + 4.35, 26.36, 10.2, 1.24, 0, 1, signMats.uv('kutup'), 0.8);
  f.signQuad(mk, 29.6, y0 + 8.2, 1.0, 10.2, 1.24, 1, 0, signMats.uv('kutup'), 0.78);

  // Solid perimeter walls along the culture centre polygon (building-like ref enables solid.outside() ejection,
  // plus an inset inner ring prevents low-FPS sprint tunneling into the hollow shell).
  const n = CULTURE_POLY.length / 2;
  const solidRef = { id: 'culture-centre', pts: Float32Array.from(CULTURE_POLY), n, top: yTop };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = CULTURE_POLY[i * 2], az = CULTURE_POLY[i * 2 + 1];
    const bx = CULTURE_POLY[j * 2], bz = CULTURE_POLY[j * 2 + 1];
    world.solid.addSeg(ax, az, bx, bz, minT - 1, yTop, solidRef);
    const L = Math.hypot(bx - ax, bz - az) || 1;
    let nx = -(bz - az) / L, nz = (bx - ax) / L;
    if (((ax + bx) / 2 - f.cx) * nx + ((az + bz) / 2 - f.cz) * nz > 0) { nx = -nx; nz = -nz; }
    world.solid.addSeg(ax + nx * 0.65, az + nz * 0.65, bx + nx * 0.65, bz + nz * 0.65, minT - 1, yTop, solidRef);
  }

  const customMats = { ...signMats.baseMats, lmMap: signMats.mat };
  k.flush(parent, customMats, { range: 1300 });
  return { x: f.cx, z: f.cz, y0, yTop };
}

/** Find the plain world building blocks replaced by the centre landmark (for reporting / testing). */
export function findReplacedCentreBlocks(world) {
  const targets = [
    { key: 'cadde', x: -27.2, z: -15.5, r: 20 },
    { key: 'culture', x: -38.8, z: 64.2, r: 22 },
  ];
  const found = [];
  for (const t of targets) {
    let best = null, bd = t.r * t.r;
    for (const b of world.buildings ?? []) {
      const d = (b.x - t.x) ** 2 + (b.z - t.z) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    if (best) found.push({ key: t.key, id: best.id, name: best.name, x: +best.x.toFixed(1), z: +best.z.toFixed(1), levels: best.levels });
  }
  return found;
}

export function buildCentre(world, mats, parent, rng = seeded(2026)) {
  const signs = makeCentreSignMat();
  const signMats = { ...signs, baseMats: mats };
  const cadde = buildCadde(world, signMats, parent, rng);
  const market = buildCoveredMarket(world, signMats, parent, rng);
  const culture = buildCultureCentre(world, signMats, parent, rng);
  world.centre = {
    cadde: { x: cadde.x, z: cadde.z, y0: cadde.y0, y1: cadde.y1, y2: cadde.y2, y3: cadde.y3 },
    market,
    culture,
    replacedBlocks: findReplacedCentreBlocks(world),
  };
  return world.centre;
}
