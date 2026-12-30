/** Free-standing canopies; the filling stations are in fuel.js. */
import { Kit, use, rod, quadOut, triOut, roofSlab, triangulate, pointInPoly, insideBuilding } from './kit.js';

const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);

function polyUnder(m, b, y) {
  const tris = triangulate(b.pts, b.n);
  for (let i = 0; i < tris.length; i += 3) {
    const a = [b.pts[tris[i] * 2], y, b.pts[tris[i] * 2 + 1]];
    const c = [b.pts[tris[i + 1] * 2], y, b.pts[tris[i + 1] * 2 + 1]];
    const d = [b.pts[tris[i + 2] * 2], y, b.pts[tris[i + 2] * 2 + 1]];
    triOut(m, a, c, d, 0, -1, 0);
  }
}

function colOk(world, x, z) {
  for (const [ox, oz] of [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) {
    const sf = world.surface(x + ox, z + oz);
    if ([0, 2, 4, 10].includes(sf) || insideBuilding(world, x + ox, z + oz)) return false;
  }
  return true;
}

function flatCanopy(k, world, b, color = 0xc4c9cc) {
  const m = k.plain();
  let maxT = -1e9;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const x = b.x0 + ((b.x1 - b.x0) * i) / 4, z = b.z0 + ((b.z1 - b.z0) * j) / 4;
      if (!pointInPoly(b.pts, x, z, b.n)) continue;
      maxT = Math.max(maxT, world.terrain(x, z));
    }
  const n = b.n;
  const ox = b.x, oz = b.z;
  const cols = [];
  for (let i = 0; i < n; i++) {
    const px = b.pts[i * 2], pz = b.pts[i * 2 + 1];
    const dx = ox - px, dz = oz - pz;
    const L = Math.hypot(dx, dz) || 1;
    for (const tTry of [0.9 / L, 1.5 / L, 2.3 / L, 0.45, 0.65]) {
      const t = Math.min(0.75, tTry);
      const x = px + dx * t, z = pz + dz * t;
      if (!colOk(world, x, z)) continue;
      if (cols.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 1.1)) continue;
      cols.push([x, z]);
      break;
    }
  }
  // If fewer than 2 corner columns fit off roads/buildings, place central spine columns along the longest axis.
  if (cols.length < 2) {
    let bx = 1, bz = 0, bestL = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const dx = b.pts[j * 2] - b.pts[i * 2], dz = b.pts[j * 2 + 1] - b.pts[i * 2 + 1];
      const L = Math.hypot(dx, dz);
      if (L > bestL) { bestL = L; bx = dx / L; bz = dz / L; }
    }
    const span = Math.min(bestL * 0.28, 3.2);
    for (const s of [-span, span, 0]) {
      if (cols.length >= 2) break;
      const x = ox + bx * s, z = oz + bz * s;
      if (colOk(world, x, z) && !cols.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 0.9)) cols.push([x, z]);
    }
  }
  if (cols.length === 0) return;
  const span = Math.max(b.x1 - b.x0, b.z1 - b.z0);
  const y = Math.max(b.top, maxT + (span < 9 ? 3.25 : 5.05));
  use(m, 'steel', color, 0.9);
  roofSlab(m, b, y + 0.02, 0.24);
  polyUnder(m, b, y - 0.22);
  // Dark steel fascia rim around perimeter so the canopy reads cleanly against the sky.
  use(m, 'steel', 0x45545c, 0.88);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = b.pts[i * 2], az = b.pts[i * 2 + 1], bx = b.pts[j * 2], bz = b.pts[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az) || 1;
    let nx = -(bz - az) / L, nz = (bx - ax) / L;
    if (((ax + bx) / 2 - ox) * nx + ((az + bz) / 2 - oz) * nz < 0) { nx = -nx; nz = -nz; }
    quadOut(m, [ax + nx * 0.03, y - 0.24, az + nz * 0.03], [bx + nx * 0.03, y - 0.24, bz + nz * 0.03],
      [bx + nx * 0.03, y + 0.06, bz + nz * 0.03], [ax + nx * 0.03, y + 0.06, az + nz * 0.03], nx, 0, nz);
  }
  for (const [x, z] of cols) {
    const g = world.terrain(x, z);
    use(m, 'steel', 0x626b70, 0.86);
    m.tube(x, g - 0.45, z, 0.14, 0.12, y - g + 0.35, 8, false);
    use(m, 'plain', 0x9aa0a4, 0.92);
    m.box(x, g + 0.14, z, 0.48, 0.36, 0.48);
    // Angled brace up to roof center
    const dx = ox - x, dz = oz - z, d = Math.hypot(dx, dz);
    if (d > 0.6) {
      use(m, 'steel', 0x626b70, 0.86);
      const t = Math.min(1.1 / d, 0.55);
      rod(m, [x, y - 0.95, z], [x + dx * t, y - 0.24, z + dz * t], 0.055, 0.055, 4);
    }
    world.solid.addPost(x, z, 0.18, g - 1, y, 'canopy');
  }
  // Cross beam and a strip light under the roof.
  const a = [b.pts[0], y - 0.28, b.pts[1]];
  const c = [b.pts[n * 2 - 4] + (b.pts[n * 2 - 2] - b.pts[n * 2 - 4]) / 2, y - 0.28, b.pts[n * 2 - 3] + (b.pts[n * 2 - 1] - b.pts[n * 2 - 3]) / 2];
  use(m, 'steel', 0x8f9699, 0.85);
  rod(m, a, c, 0.07, 0.07, 4);
  m.at(b.x, y - 0.3, b.z, 0, () => {
    use(m, 'lamp', 0xfff0c8);
    m.data = [0, 0.4, 0, 1];
    m.color = [1, 0.93, 0.76];
    m.box(0, -0.04, 0, 1.4, 0.08, 0.28);
  });
}

function canopyAt(k, world, cx, cz, heading, w, d, yRoof) {
  const m = k.plain();
  const poly = new Float32Array(8);
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  pts.forEach(([lx, lz], i) => {
    poly[i * 2] = cx + cos * lx + sin * lz;
    poly[i * 2 + 1] = cz - sin * lx + cos * lz;
  });
  const b = { pts: poly, n: 4, x: cx, z: cz, top: yRoof };
  flatCanopy(k, world, b, 0xd0d4d6);
  // Lit red/white fascia around the flat roof.
  use(m, 'lamp', 0xc81e1e);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[j * 2], bz = poly[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const nx = (bz - az) / L, nz = -(bx - ax) / L;
    const midx = (ax + bx) / 2, midz = (az + bz) / 2;
    // Outward normal of the canopy rectangle.
    let sx = nx, sz = nz;
    if ((midx - cx) * sx + (midz - cz) * sz < 0) { sx = -sx; sz = -sz; }
    const ox = sx * 0.16, oz = sz * 0.16;
    use(m, 'plain', 0xc41d1d, 0.75);
    m.data = [0, 0.45, 0, 0.45];
    m.color = [0.95, 0.12, 0.1];
    const a0 = [ax + ox, yRoof - 0.1, az + oz];
    const b0 = [bx + ox, yRoof - 0.1, bz + oz];
    const b1 = [bx + ox, yRoof + 0.62, bz + oz];
    const a1 = [ax + ox, yRoof + 0.62, az + oz];
    quadOut(m, a0, b0, b1, a1, sx, 0, sz);
    quadOut(m, a1, b1, b0, a0, -sx, 0, -sz);
    use(m, 'lamp', 0xfff1c2);
    m.data = [0, 0.4, 0, 0.9];
    m.color = [1, 0.94, 0.78];
    m.box((ax + bx) / 2 + sx * 0.18, yRoof + 0.26, (az + bz) / 2 + sz * 0.18, Math.min(L * 0.55, 4.2), 0.12, 0.12);
  }
  return { poly, b };
}

export function buildCanopies(world, mats, parent) {
  // The fuel stations have their own module.
  for (const b of world.buildings.filter((q) => q.style === 'canopy' && Math.hypot(q.x - 947.9, q.z - 1055.8) > 14)) {
    const k = new Kit(`canopy_${b.id}`);
    flatCanopy(k, world, b);
    k.flush(parent, mats, { range: 400 });
  }
}
