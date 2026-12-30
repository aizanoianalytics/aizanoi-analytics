/** Playgrounds in the parks, plus Yılmaz Akkılıç Parkı's terrace, amphitheatre, fountain and pergola. */
import { seeded, clamp } from '../../core/g.js';
import {
  Kit, M, use, face, rod, bar, quadOut, triOut, frameOf, polyArea, findSpot, freeWalk,
  insideBuilding, solidBlocked, pointInPoly, polyBounds,
} from './kit.js';
import { inCity } from '../bounds.js';

const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);

function localToWorld(cx, cz, heading, lx, lz) {
  const c = Math.cos(heading), s = Math.sin(heading);
  return [cx + c * lx + s * lz, cz - s * lx + c * lz];
}

function padFree(world, x, z, heading, hw, hd, occ, strict) {
  if (!inCity(x, z, 8)) return false;
  for (const o of occ) if (Math.hypot(x - o.x, z - o.z) < o.r + Math.max(hw, hd)) return false;
  const allowed = strict ? [6, 9, 5] : [6, 9, 5, 1, 3, 7, 8];
  for (const fx of [-1, -0.5, 0, 0.5, 1])
    for (const fz of [-1, -0.5, 0, 0.5, 1]) {
      const p = localToWorld(x, z, heading, fx * hw, fz * hd);
      const sf = world.surface(p[0], p[1]);
      if (!allowed.includes(sf) || insideBuilding(world, p[0], p[1])) return false;
      if (solidBlocked(world, p[0], p[1], GROUND(world, p[0], p[1]), 0.5)) return false;
    }
  return true;
}

function findPad(world, cx, cz, rad, hw, hd, occ, heading = 0) {
  for (const strict of [true, false]) {
    for (let h = 0; h < 4; h++) {
      const hd0 = heading + (h * Math.PI) / 4;
      const p = findSpot(world, cx, cz, rad, (x, z) => padFree(world, x, z, hd0, hw, hd, occ, strict), 2.4);
      if (p) return { ...p, heading: hd0 };
    }
  }
  return null;
}

function rubberPad(k, world, cx, cz, heading, w, d) {
  const m = k.plain();
  const cols = [0x3a7bb0, 0x2e6da0, 0xb24632, 0x3d8456, 0xd0a520];
  const nx = 4, nz = 3;
  const tw = w / nx, td = d / nz;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const lx0 = -w / 2 + i * tw, lx1 = lx0 + tw;
      const lz0 = -d / 2 + j * td, lz1 = lz0 + td;
      const P = (lx, lz) => {
        const p = localToWorld(cx, cz, heading, lx, lz);
        return [p[0], world.terrain(p[0], p[1]) + 0.055, p[1]];
      };
      use(m, 'plain', cols[(i * 2 + j + (i === j ? 1 : 0)) % cols.length], 0.92);
      const a = P(lx0, lz0), b = P(lx1, lz0), c = P(lx1, lz1), d0 = P(lx0, lz1);
      quadOut(m, a, b, c, d0, 0, 1, 0);
    }
  return { w, d };
}

function swings(k, world, cx, cz, heading, ox, oz) {
  const m = k.plain();
  const p = localToWorld(cx, cz, heading, ox, oz);
  const gy = world.terrain(p[0], p[1]);
  m.at(p[0], gy, p[1], heading, () => {
    use(m, 'steel', 0x25548a, 0.85);
    for (const x of [-1.9, 1.9]) {
      for (const s of [-1, 1]) rod(m, [x, -0.3, s * 0.85], [x, 2.35, 0], 0.055, 0.055, 6);
      m.box(x, 2.32, 0, 0.18, 0.18, 0.18);
    }
    rod(m, [-1.9, 2.35, 0], [1.9, 2.35, 0], 0.07, 0.07, 6);
    for (const sx of [-0.75, 0.65]) {
      use(m, 'iron', 0x4c4f50, 0.85);
      for (const z of [-0.2, 0.2]) rod(m, [sx + z, 2.32, 0], [sx + z, 0.62, 0.05], 0.022, 0.022, 4);
      use(m, 'plain', 0xe0b526, 0.85);
      m.box(sx, 0.6, 0.05, 0.52, 0.06, 0.24);
    }
  });
  for (const lx of [-1.9, 1.9])
    for (const lz of [-0.85, 0.85]) {
      const q = localToWorld(p[0], p[1], heading, lx, lz);
      world.solid.addPost(q[0], q[1], 0.14, gy - 1, gy + 2.3, 'swing');
    }
}

function slide(k, world, cx, cz, heading, ox, oz) {
  const m = k.plain();
  const p = localToWorld(cx, cz, heading, ox, oz);
  const gy = world.terrain(p[0], p[1]);
  m.at(p[0], gy, p[1], heading, () => {
    use(m, 'steel', 0x2e6da8, 0.85);
    for (const x of [-0.7, 0.7])
      for (const z of [-0.7, 0.7]) rod(m, [x, -0.3, z], [x, 1.7, z], 0.055, 0.05, 5);
    use(m, 'plain', 0xd5b12c, 0.85);
    m.box(0, 1.55, 0, 1.6, 0.1, 1.6);
    use(m, 'plain', 0xbf3527, 0.85);
    m.box(0, 1.52, 0.85, 1.6, 0.5, 0.08);
    m.box(-0.8, 1.52, 0, 0.08, 0.5, 1.6);
    // ladder rungs at the back
    use(m, 'steel', 0x7e8588, 0.85);
    for (const s of [-0.35, 0.35]) rod(m, [s, -0.1, -0.82], [s, 1.72, -0.82], 0.04, 0.04, 4);
    for (let i = 0; i < 4; i++) m.box(0, 0.28 + i * 0.38, -0.82, 0.8, 0.04, 0.05);
    // chute towards +x
    use(m, 'plain', 0xe0b526, 0.85);
    bar(m, [0.75, 1.5, 0], [3.1, 0.35, 0], 0.62, 0.08);
    for (const z of [-0.33, 0.33]) bar(m, [0.75, 1.58, z], [3.1, 0.44, z], 0.05, 0.16);
    use(m, 'plain', 0xb03a25, 0.85);
    bar(m, [3.1, 0.28, 0], [3.55, 0.1, 0], 0.64, 0.08);
  });
  for (const lx of [-0.7, 0.7])
    for (const lz of [-0.7, 0.7]) {
      const q = localToWorld(p[0], p[1], heading, lx, lz);
      world.solid.addPost(q[0], q[1], 0.14, gy - 1, gy + 1.8, 'slide');
    }
}

function seesaw(k, world, cx, cz, heading, ox, oz) {
  const m = k.plain();
  const p = localToWorld(cx, cz, heading, ox, oz);
  const gy = world.terrain(p[0], p[1]);
  m.at(p[0], gy, p[1], heading, () => {
    use(m, 'steel', 0x2c5b8e, 0.85);
    rod(m, [0, -0.3, -0.28], [0, 0.62, 0], 0.06, 0.06, 5);
    rod(m, [0, -0.3, 0.28], [0, 0.62, 0], 0.06, 0.06, 5);
    m.box(0, 0.62, 0, 0.3, 0.1, 0.4);
    use(m, 'plain', 0xd6ad26, 0.85);
    bar(m, [-1.7, 0.82, 0], [1.7, 0.42, 0], 0.24, 0.08);
    use(m, 'plain', 0xb53c2b, 0.85);
    for (const s of [-1, 1]) {
      const x = s * 1.35, y = s > 0 ? 0.5 : 0.82;
      m.box(x, y + 0.26, 0, 0.32, 0.06, 0.18);
      for (const z of [-0.12, 0.12]) rod(m, [x, y + 0.08, z], [x, y + 0.38, z], 0.025, 0.025, 4);
    }
  });
  world.solid.addPost(p[0], p[1], 0.25, gy - 1, gy + 0.7, 'seesaw');
}

function gymMachine(k, world, cx, cz, heading, ox, oz, kind) {
  const m = k.plain();
  const p = localToWorld(cx, cz, heading, ox, oz);
  const gy = world.terrain(p[0], p[1]);
  const Y = 0xe1b920, B = 0x215d9e;
  m.at(p[0], gy, p[1], heading, () => {
    use(m, 'steel', B, 0.85);
    m.tube(0, -0.25, 0, 0.09, 0.08, 2.15, 7, false);
    m.box(0, 0.05, 0, 0.55, 0.12, 0.55);
    if (kind === 0) {
      // air walker
      use(m, 'steel', Y, 0.85);
      rod(m, [0, 1.9, 0], [0, 1.9, 0.62], 0.055, 0.055, 5);
      rod(m, [0, 1.9, 0], [0, 1.9, -0.62], 0.055, 0.055, 5);
      for (const s of [-1, 1]) {
        rod(m, [0, 1.88, s * 0.55], [0.28, 0.65, s * 0.72], 0.045, 0.045, 4);
        m.box(0.34, 0.56, s * 0.72, 0.5, 0.09, 0.28);
        rod(m, [-0.1, 1.15, s * 0.42], [-0.1, 1.45, s * 0.42], 0.035, 0.035, 4);
      }
    } else if (kind === 1) {
      // exercise bike
      use(m, 'plain', 0x25282a, 0.85);
      m.tube(0, 0.32, 0, 0.28, 0.28, 0.12, 10, true);
      use(m, 'steel', Y, 0.85);
      rod(m, [-0.15, 0.45, 0], [-0.15, 1.35, 0], 0.045, 0.045, 4);
      rod(m, [-0.15, 1.35, 0], [0.22, 1.5, 0], 0.04, 0.04, 4);
      m.box(-0.28, 1.05, 0, 0.36, 0.08, 0.26);
      for (const s of [-0.18, 0.18]) m.box(0.25, 0.35 + s * 0.2, s * 0.2, 0.08, 0.06, 0.24);
    } else {
      // chest press
      use(m, 'plain', 0xe4e1d4, 0.85);
      m.box(0, 1.05, 0.05, 0.42, 0.08, 0.4);
      use(m, 'steel', Y, 0.85);
      for (const s of [-1, 1]) {
        rod(m, [s * 0.28, 0.55, 0.38], [s * 0.3, 1.85, 0.25], 0.05, 0.05, 4);
        rod(m, [s * 0.3, 1.5, 0.25], [s * 0.62, 1.25, 0.45], 0.045, 0.045, 4);
        m.box(s * 0.62, 1.25, 0.45, 0.18, 0.22, 0.1);
      }
    }
  });
  world.solid.addPost(p[0], p[1], 0.3, gy - 1, gy + 2.0, 'gym');
}

function cafeKiosk(k, world, mats, x, z, heading) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  const w = 4.4, d = 2.7, h = 2.65;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const loc = (lx, lz) => [x + cos * lx + sin * lz, z - sin * lx + cos * lz];
  m.at(x, y, z, heading, () => {
    use(m, 'plain', 0xc9bfa8, 0.95);
    m.box(0, 0.08, 0, w + 0.4, 0.16, d + 0.4);
    m.box(0, h / 2, -d / 2, w, h, 0.16);
    m.box(-w / 2, h / 2, 0, 0.16, h, d);
    m.box(w / 2, h / 2, 0, 0.16, h, d);
    m.box(0, 1.05, d / 2, w, 1.0, 0.16);
    m.box(0, 0.1, d / 2, w, 0.2, 0.18);
    use(m, 'glass', 0x6d8a94, 0.95);
    m.box(0, 1.95, d / 2, w - 0.5, 0.78, 0.05);
    use(m, 'plain', 0x7b4c2c, 0.9);
    m.box(0, h + 0.12, 0, w + 0.9, 0.22, d + 0.9);
    use(m, 'plain', 0x3f6b4b, 0.9);
    m.box(0, h + 0.26, 0, w + 0.95, 0.08, d + 0.95);
    use(m, 'lamp', 0xfff0c8);
    m.data = [0, 0.4, 0, 0.7];
    m.color = [1, 0.92, 0.74];
    m.box(0, h - 0.1, 0.2, 1.4, 0.07, 0.22, '+y');
  });
  const sign = k.map();
  sign.at(x, y, z, heading, () => face(sign, 2.7, 0.55, h - 0.06, d / 2 + 0.1, mats.uv('market'), false));
  k.plain();
  const pA = loc(-w / 2, -d / 2), pB = loc(w / 2, -d / 2);
  const pC = loc(w / 2, d / 2), pD = loc(-w / 2, d / 2);
  const seg = (a, b) => world.solid.addSeg(a[0], a[1], b[0], b[1], y - 1, y + h, 'cafe');
  seg(pA, pB); seg(pA, pD); seg(pB, pC); seg(pD, pC);
  // Four tables with chairs and parasols in front.
  for (let i = 0; i < 4; i++) {
    const q = localToWorld(x, z, heading, -3.6 + i * 2.4, d / 2 + 2.3);
    const gy = GROUND(world, q[0], q[1]);
    m.at(q[0], gy, q[1], heading + i * 0.3, () => {
      use(m, 'plain', 0x6d4a2d, 0.9);
      m.box(0, 0.72, 0, 0.72, 0.05, 0.72);
      m.box(0, 0.36, 0, 0.08, 0.7, 0.08);
      use(m, 'plain', 0x7d5737, 0.9);
      for (const [sx, sz] of [[0.65, 0], [-0.65, 0], [0, 0.65], [0, -0.65]]) {
        m.box(sx, 0.44, sz, 0.36, 0.04, 0.36);
        m.box(sx + (sx ? 0.15 * Math.sign(sx) : 0), 0.7, sz + (sz ? 0.15 * Math.sign(sz) : 0), sx ? 0.04 : 0.36, 0.34, sz ? 0.04 : 0.36);
      }
      use(m, 'steel', 0xa0a5a5, 0.85);
      m.tube(0, 0.74, 0, 0.03, 0.03, 2.1, 5, false);
      use(m, 'plain', 0xe9e1c8, 0.9);
      for (let q2 = 0; q2 < 8; q2++) {
        const a = (q2 / 8) * Math.PI * 2, b = ((q2 + 1) / 8) * Math.PI * 2;
        const p0 = [Math.sin(a) * 1.35, 2.05, Math.cos(a) * 1.35];
        const p1 = [Math.sin(b) * 1.35, 2.05, Math.cos(b) * 1.35];
        triOut(m, p0, p1, [0, 2.55, 0], 0, 1, 0);
      }
    });
    world.solid.addPost(q[0], q[1], 0.5, gy - 1, gy + 0.75, 'table');
  }
}

function amphitheatre(k, world, x, z, heading) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  m.at(x, y, z, heading, () => {
    const tiers = 4;
    const seg = 10;
    for (let t = 0; t < tiers; t++) {
      const r0 = 2.0 + t * 1.25, r1 = r0 + 1.25;
      const top = 0.16 + t * 0.36;
      use(m, 'plain', 0xb8b3a7, 0.95);
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI - Math.PI / 2;
        const a1 = ((i + 1) / seg) * Math.PI - Math.PI / 2;
        const p = (r, a, yy) => [Math.sin(a) * r, yy, Math.cos(a) * r];
        const a0i = p(r0, a0, top), a1i = p(r0, a1, top), a1o = p(r1, a1, top), a0o = p(r1, a0, top);
        quadOut(m, a0i, a1i, a1o, a0o, 0, 1, 0);
        quadOut(m, p(r0, a0, top - 0.36), p(r0, a1, top - 0.36), a1i, a0i, -Math.sin((a0 + a1) / 2), 0, -Math.cos((a0 + a1) / 2));
        quadOut(m, a1o, a0o, p(r1, a0, top - 0.36), p(r1, a1, top - 0.36), Math.sin((a0 + a1) / 2), 0, Math.cos((a0 + a1) / 2));
      }
    }
    use(m, 'plain', 0x9e998e, 0.95);
    m.tube(0, 0.02, 0, 1.7, 1.7, 0.32, 16, false);
    use(m, 'gloss', 0x3c7a90, 0.9);
    m.tube(0, 0.34, 0, 1.55, 1.55, 0.02, 16, true);
  });
}

function fountain(k, world, x, z) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  use(m, 'plain', 0xc7c0b0, 0.95);
  m.tube(x, y - 0.35, z, 2.35, 2.3, 0.82, 12, false);
  m.tube(x, y + 0.45, z, 2.45, 2.45, 0.14, 12, false);
  use(m, 'gloss', 0x3c7e98, 0.9);
  const o = m.count;
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    m.vert(x + Math.sin(a) * 2.05, y + 0.58, z + Math.cos(a) * 2.05, 0, 1, 0, 0.5 + Math.sin(a) / 2, 0.5 + Math.cos(a) / 2);
  }
  for (let i = 0; i < 12; i++) triOut(m,
    [x + Math.sin((i / 12) * Math.PI * 2) * 2.05, y + 0.58, z + Math.cos((i / 12) * Math.PI * 2) * 2.05],
    [x + Math.sin(((i + 1) / 12) * Math.PI * 2) * 2.05, y + 0.58, z + Math.cos(((i + 1) / 12) * Math.PI * 2) * 2.05],
    [x, y + 0.58, z], 0, 1, 0);
  use(m, 'plain', 0xc7c0b0, 0.95);
  m.tube(x, y + 0.55, z, 0.35, 0.28, 1.0, 10, false);
  use(m, 'gloss', 0xa8d6e6, 0.7);
  m.tube(x, y + 1.55, z, 0.55, 0.08, 0.1, 10, true);
  rod(m, [x, y + 1.6, z], [x, y + 2.4, z], 0.045, 0.02, 5);
  for (let q = 0; q < 12; q++) {
    const a = ((q + 1) / 12) * Math.PI * 2;
    const b = (q / 12) * Math.PI * 2;
    world.solid.addSeg(
      x + Math.sin(b) * 2.4, z + Math.cos(b) * 2.4,
      x + Math.sin(a) * 2.4, z + Math.cos(a) * 2.4, y - 1, y + 0.7, 'fountain');
  }
}

function pergola(k, world, x, z, heading) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  const w = 5.6, d = 3.6, h = 2.55;
  m.at(x, y, z, heading, () => {
    use(m, 'plain', 0x8a5b35, 0.9);
    const posts = [[-w / 2, -d / 2], [0, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [0, d / 2], [w / 2, d / 2]];
    for (const [px, pz] of posts) {
      m.box(px, h / 2 - 0.15, pz, 0.16, h + 0.3, 0.16);
      m.box(px, 0.08, pz, 0.34, 0.16, 0.34);
    }
    use(m, 'plain', 0x966237, 0.9);
    for (const pz of [-d / 2, d / 2]) m.box(0, h + 0.05, pz, w + 0.5, 0.18, 0.14);
    for (let i = 0; i <= 8; i++) {
      const px = -w / 2 - 0.15 + ((w + 0.3) * i) / 8;
      m.box(px, h + 0.22, 0, 0.08, 0.12, d + 0.55);
    }
    use(m, 'plain', 0x4e7a43, 0.85);
    for (let i = 0; i < 8; i++) {
      const px = -w / 2 + (w * (i + 0.5)) / 8;
      m.box(px, h + 0.32 + (i % 2) * 0.05, (i % 2 ? 1 : -1) * d * 0.18, 0.32, 0.1, 0.55);
    }
  });
  for (const [lx, lz] of [[-w / 2, -d / 2], [0, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [0, d / 2], [w / 2, d / 2]]) {
    const q = localToWorld(x, z, heading, lx, lz);
    world.solid.addPost(q[0], q[1], 0.16, y - 1, y + h, 'pergola');
  }
}

function parkCandidates(world) {
  const areas = (world.areas ?? []).filter((a) => a[0] === 'park');
  if (areas.length) {
    return areas.map((a) => {
      const flat = a[3];
      let cx = 0, cz = 0;
      const n = (flat.length - 2) / 2;
      for (let i = 0; i < flat.length - 2; i += 2) { cx += flat[i]; cz += flat[i + 1]; }
      return { cx: cx / n, cz: cz / n, area: polyArea(flat), name: a[1] || 'park', poly: flat };
    }).sort((a, b) => b.area - a.area).slice(0, 7);
  }
  const out = [];
  for (const p of world.pois ?? []) {
    if (!/leisure=park/.test(p[1])) continue;
    out.push({ cx: p[2], cz: p[3], name: p[0] || 'park', rad: /Yılmaz/i.test(p[0] || '') ? 62 : 40, area: 0 });
  }
  for (const a of world.areas ?? []) {
    if (a[0] !== 'playground') continue;
    const flat = a[3];
    let cx = 0, cz = 0;
    const n = (flat.length - 2) / 2;
    for (let i = 0; i < flat.length - 2; i += 2) { cx += flat[i]; cz += flat[i + 1]; }
    const poly = new Float32Array(flat.slice(0, flat.length - 2));
    out.push({ cx: cx / n, cz: cz / n, area: polyArea(poly) * 10, name: 'park', rad: 28, poly });
  }
  // Keep the main park first, then the largest free sites.
  for (const c of out) {
    let size = c.area;
    if (!size) {
      for (let dx = -c.rad; dx <= c.rad; dx += 10)
        for (let dz = -c.rad; dz <= c.rad; dz += 10) {
          const sf = world.surface(c.cx + dx, c.cz + dz);
          if ([6, 9, 5].includes(sf)) size += 100;
        }
    }
    c.area = size;
  }
  const main = out.find((c) => /Yılmaz/i.test(c.name));
  const rest = out.filter((c) => c !== main).sort((a, b) => b.area - a.area);
  return [...(main ? [main] : []), ...rest].slice(0, 7);
}

function buildPlayground(k, world, mats, cx, cz, heading, main, occ) {
  rubberPad(k, world, cx, cz, heading, 13, 9);
  const atLocal = (ox, oz) => localToWorld(cx, cz, heading, ox, oz);
  const p1 = atLocal(-2.2, -1.6), p2 = atLocal(2.4, -1.4), p3 = atLocal(0, 2.6);
  swings(k, world, cx, cz, heading, -2.2, -1.6);
  slide(k, world, cx, cz, heading, 2.5, -1.3);
  seesaw(k, world, cx, cz, heading, -0.3, 2.9);
  const gym = atLocal(4.6, 2.4);
  const gx = gym[0], gz = gym[1];
  // Gym machines just off the pad edge.
  const gy = world.terrain(gx, gz);
  const base = localToWorld(cx, cz, heading, 3.2, 3.1);
  gymMachine(k, world, cx, cz, heading, 4.4, 2.7, 0);
  gymMachine(k, world, cx, cz, heading, 5.4, 1.8, 1);
  gymMachine(k, world, cx, cz, heading, 4.6, 0.8, 2);
  occ.push({ x: cx, z: cz, r: 9 });
  if (main) {
    const spots = [];
    const want = (rad, hw, hd) => {
      const p = findPad(world, cx, cz, rad, hw, hd, occ, heading);
      if (p) occ.push({ x: p.x, z: p.z, r: Math.max(hw, hd) + 1 });
      return p;
    };
    const cafe = want(58, 7.2, 6.2);
    if (cafe) cafeKiosk(k, world, mats, cafe.x, cafe.z, cafe.heading);
    const amph = want(56, 8.5, 8.5);
    if (amph) amphitheatre(k, world, amph.x, amph.z, amph.heading);
    const fnt = want(56, 3.2, 3.2);
    if (fnt) fountain(k, world, fnt.x, fnt.z);
    const perg = want(56, 4.2, 3.2);
    if (perg) pergola(k, world, perg.x, perg.z, perg.heading);
    for (const s of [cafe, amph, fnt, perg]) if (s) spots.push(s);
    return spots;
  }
  return [];
}

export function buildPlaygrounds(world, mats, parent, rng) {
  const cands = parkCandidates(world);
  world.playgrounds = [];
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    const main = i === 0 && /[Yy]ılmaz/.test(c.name);
    const occ = [];
    // Place the main pad on free lawn near the park centre.
    let pad = findPad(world, c.cx, c.cz, c.rad || 42, 7.6, 5.6, occ, 0);
    if (!pad) pad = findPad(world, c.cx, c.cz, (c.rad || 42) + 20, 6.8, 5.0, occ, 0);
    if (!pad) continue;
    const k = new Kit(`playground_${i}`);
    const info = buildPlayground(k, world, mats, pad.x, pad.z, pad.heading, main, occ);
    k.flush(parent, mats, { range: 320 });
    world.playgrounds.push({ park: c.name, x: pad.x, z: pad.z, special: info });
  }
}
