/** High-voltage power line: lattice pylons and sagging conductors. */
import { seeded, clamp } from '../../core/g.js';
import { Kit, use, rod, bar, insideBuilding } from './kit.js';
import { inCity } from '../bounds.js';

function pylon(m, world, x, z) {
  const g = world.terrain(x, z);
  const H = 32;
  const levels = 3;
  const leg = (y) => 2.15 - (1.5 * y) / H;
  const corners = (y) => {
    const w = leg(y);
    return [[x - w, g + y, z - w], [x + w, g + y, z - w], [x + w, g + y, z + w], [x - w, g + y, z + w]];
  };
  use(m, 'steel', 0x73797c, 0.95);
  for (let p = 0; p < levels; p++) {
    const y0 = (H * p) / levels, y1 = (H * (p + 1)) / levels;
    const c0 = corners(y0), c1 = corners(y1);
    for (let q = 0; q < 4; q++) {
      const r = (q + 1) % 4;
      bar(m, c0[q], c1[q], 0.17, 0.17);
      bar(m, c1[q], c1[r], 0.1, 0.1);
      if (p > 0) {
        if ((p + q) % 2) bar(m, c0[q], c1[r], 0.075, 0.075);
        else bar(m, c0[r], c1[q], 0.075, 0.075);
      }
    }
  }
  const top = g + H;
  const cap = corners(H);
  for (let q = 0; q < 4; q++) bar(m, cap[q], cap[(q + 1) % 4], 0.12, 0.12);
  // Cross arms, each with two hanging insulators.
  use(m, 'steel', 0x7b8184, 0.95);
  for (const [ay, reach] of [[21.5, 4.6], [25.4, 4.2], [29.1, 3.4]]) {
    const y = g + ay;
    const w = leg(ay);
    for (const side of [-1, 1]) {
      const a = [x + side * w * 0.9, y, z];
      const b = [x + side * reach, y + 0.35, z];
      bar(m, a, b, 0.14, 0.14);
      rod(m, [x + side * reach, y + 0.32, z], [x + side * reach, y - 1.25, z], 0.06, 0.06, 4);
      use(m, 'plain', 0x8c8a82, 0.85);
      m.tube(x + side * reach, y - 0.75, z, 0.26, 0.26, 0.16, 4, false);
      use(m, 'steel', 0x7b8184, 0.95);
    }
  }
  world.solid.addPost(x, z, 1.4, g - 1, top, 'pylon');
}

function pylonSpot(world, x, z) {
  const clear = (px, pz) => {
    if (!inCity(px, pz, 4)) return false;
    for (const dx of [-2.45, -1.2, 0, 1.2, 2.45])
      for (const dz of [-2.45, -1.2, 0, 1.2, 2.45]) {
        const qx = px + dx, qz = pz + dz;
        if ([0, 2, 10].includes(world.surface(qx, qz)) || insideBuilding(world, qx, qz)) return false;
      }
    return true;
  };
  if (clear(x, z)) return [x, z];
  for (let r = 0.8; r <= 14; r += 0.8) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (clear(px, pz)) return [px, pz];
    }
  }
  return [x, z];
}

export function buildPower(world, mats, parent) {
  const towers = world.towers ?? [];
  const k = new Kit('power_line');
  const m = k.plain();
  for (const [tx, tz] of towers) {
    if (!inCity(tx, tz, -40)) continue;
    const [x, z] = pylonSpot(world, tx, tz);
    pylon(m, world, x, z);
  }
  // Conductors: each wire polyline is cut to the playable neighbourhood and sagged between points.
  for (const w of world.wires ?? []) {
    const pts = [];
    for (let i = 0; i < w.length; i += 2) pts.push([w[i], w[i + 1]]);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (!inCity(a[0], a[1], -220)) continue;
      if (!inCity(b[0], b[1], -220)) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 2 || L > 650) continue;
      const ya = world.terrain(a[0], a[1]) + 31.2;
      const yb = world.terrain(b[0], b[1]) + 31.2;
      const sag = Math.min(4.5, L * 0.032);
      const steps = L > 75 ? 4 : 3;
      let prev = null;
      use(m, 'iron', 0x41423f, 0.95);
      for (let q = 0; q <= steps; q++) {
        const t = q / steps;
        const s = 4 * t * (1 - t);
        const p = [a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t - sag * s, a[1] + (b[1] - a[1]) * t];
        if (prev) rod(m, prev, p, 0.035, 0.035, 3);
        prev = p;
      }
    }
  }
  k.flush(parent, mats, { range: 680, cast: false });
  world.power = { towers: towers.length, wires: (world.wires ?? []).length };
}
