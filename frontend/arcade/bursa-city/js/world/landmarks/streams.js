/** The streams of the western plain: dug beds, stone-lined village drainage canals, bank stones and road culvert headwalls. */
import { Kit, use, quadOut, insideBuilding } from './kit.js';
import { inCity } from '../bounds.js';

const ROAD_OR_BLDG = (world, x, z, r = 0) => {
  const hit = (px, pz) => {
    if (!inCity(px, pz, 1)) return true;
    const s = world.surface(px, pz);
    if (s === 0 || s === 2 || s === 4 || s === 10) return true;
    return !!insideBuilding(world, px, pz);
  };
  if (hit(x, z)) return true;
  if (r > 0) {
    for (let q = 0; q < 4; q++) {
      const a = (q * Math.PI) / 2;
      if (hit(x + Math.cos(a) * r, z + Math.sin(a) * r)) return true;
    }
  }
  return false;
};

/** Concrete culvert headwall and dark pipe mouth where a stream passes under a road. */
function culvertHeadwall(m, world, x, z, tx, tz, nx, nz, wide) {
  const hw = Math.min(Math.max(wide * 0.55, 1.2), 2.8);
  const cy = world.terrain(x, z);
  const ry = Math.atan2(tx, tz);
  // Ensure the headwall stays strictly off the asphalt and buildings.
  for (const lx of [-hw, 0, hw]) {
    const px = x + nx * lx, pz = z + nz * lx;
    if (ROAD_OR_BLDG(world, px, pz, 0.55)) return;
  }
  m.at(x, cy, z, ry, () => {
    use(m, 'plain', 0x9c968b, 0.94);
    m.box(0, -0.1, 0, hw * 2 + 0.5, 1.25, 0.34);
    use(m, 'plain', 0xb6b0a4, 0.95);
    m.box(0, 0.58, 0, hw * 2 + 0.66, 0.14, 0.44);
    // Dark recessed pipe opening facing the open channel
    use(m, 'plain', 0x222524);
    m.box(0, -0.18, 0.175, Math.min(hw * 1.1, 1.8), 0.72, 0.04);
    // Low painted concrete marker posts at both ends of the headwall
    for (const s of [-1, 1]) {
      use(m, 'plain', 0xdcdad2);
      m.box(s * (hw + 0.12), 0.85, 0, 0.18, 0.48, 0.18);
      use(m, 'plain', 0x2c2f30);
      m.box(s * (hw + 0.12), 1.02, 0, 0.19, 0.12, 0.19);
    }
  });
}

export function buildStreams(world, mats, group, rng) {
  for (const [name, wide, flat] of world.waters ?? []) {
    const n = flat.length / 3;
    if (n < 2) continue;
    const at = (i) => [flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]];
    const side = Array.from({ length: n }, (_, i) => {
      const [a, b] = [at(Math.max(0, i - 1)), at(Math.min(n - 1, i + 1))];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
    });
    const edge = (i, s, scale = 0.62) => {
      const [x, z, y] = at(i);
      const h = wide * (scale + 0.12 * Math.sin(i * 1.7 + s));
      return [x + side[i][0] * h * s, y, z + side[i][1] * h * s];
    };

    // Classify every sample: 'open' (dug bed), 'canal' (undug off-road village channel) or 'culvert' (road/building).
    const kind = new Array(n);
    for (let i = 0; i < n; i++) {
      const [x, z, y] = at(i);
      if (ROAD_OR_BLDG(world, x, z, 0.7)) { kind[i] = 'culvert'; continue; }
      const ty = world.terrain(x, z);
      if (ty <= y + 0.2) kind[i] = 'open';
      else if (!ROAD_OR_BLDG(world, x, z, Math.min(wide * 0.28, 1.0) + 0.45)) kind[i] = 'canal';
      else kind[i] = 'culvert';
    }

    for (let from = 0; from < n - 1; from += 36) {
      const k = new Kit(name || 'stream');
      const m = k.plain();
      for (let i = from; i < Math.min(n - 1, from + 36); i++) {
        const ki = kind[i], kj = kind[i + 1];
        const [x, z] = at(i);
        const [nx, nz, tx, tz] = side[i];

        // Place culvert headwalls at transitions into or out of a road crossing.
        if (ki !== 'culvert' && kj === 'culvert') {
          culvertHeadwall(m, world, x, z, -tx, -tz, -nx, -nz, wide);
        } else if (ki === 'culvert' && kj !== 'culvert') {
          const [x1, z1] = at(i + 1);
          culvertHeadwall(m, world, x1, z1, tx, tz, nx, nz, wide);
        }

        if (ki === 'open' && kj !== 'culvert') {
          const a = edge(i, 1), b = edge(i + 1, 1), c = edge(i + 1, -1), d = edge(i, -1);
          // Skip water vertices that reach into asphalt
          if (ROAD_OR_BLDG(world, a[0], a[2], 0.3) || ROAD_OR_BLDG(world, d[0], d[2], 0.3)) continue;
          use(m, 'gloss', 0x3b585c, 0.85 + 0.15 * Math.sin(i * 0.9));
          quadOut(m, a, b, c, d, 0, 1, 0);
          for (let s = 0; s < 2; s++) {
            if (rng() < 0.38) continue;
            const e = edge(i, s ? 1 : -1);
            const sx = e[0] + (rng() - 0.5) * 1.4, sz = e[2] + (rng() - 0.5) * 1.4;
            if (ROAD_OR_BLDG(world, sx, sz, 0.75)) continue;
            const r = 0.16 + rng() * 0.36;
            use(m, 'plain', 0x8b8678, 0.72 + rng() * 0.42);
            m.at(sx, world.terrain(sx, sz) + r * 0.18, sz, rng() * 6.28, () => m.box(0, 0, 0, r * 1.65, r * 0.95, r * 1.15));
          }
        } else if (ki === 'canal' && kj === 'canal') {
          // Straightened village concrete/stone canal sitting neatly on the terrain beside lanes & fields
          const ch = Math.min(wide * 0.28, 1.05);
          const [x0, z0] = at(i), [x1, z1] = at(i + 1);
          const [nx0, nz0] = side[i], [nx1, nz1] = side[i + 1];
          const p0L = [x0 + nx0 * ch, z0 + nz0 * ch], p0R = [x0 - nx0 * ch, z0 - nz0 * ch];
          const p1L = [x1 + nx1 * ch, z1 + nz1 * ch], p1R = [x1 - nx1 * ch, z1 - nz1 * ch];
          if ([p0L, p0R, p1L, p1R].some(([px, pz]) => ROAD_OR_BLDG(world, px, pz, 0.4))) continue;
          const y0 = Math.min(world.terrain(x0, z0), world.terrain(p0L[0], p0L[1]), world.terrain(p0R[0], p0R[1]));
          const y1 = Math.min(world.terrain(x1, z1), world.terrain(p1L[0], p1L[1]), world.terrain(p1R[0], p1R[1]));
          const y0Top = Math.max(world.terrain(x0, z0), world.terrain(p0L[0], p0L[1]), world.terrain(p0R[0], p0R[1])) + 0.24;
          const y1Top = Math.max(world.terrain(x1, z1), world.terrain(p1L[0], p1L[1]), world.terrain(p1R[0], p1R[1])) + 0.24;
          const y0W = y0Top - 0.12, y1W = y1Top - 0.12;
          use(m, 'gloss', 0x3b585c, 0.88 + 0.1 * Math.sin(i * 0.8));
          quadOut(m, [p0L[0], y0W, p0L[1]], [p1L[0], y1W, p1L[1]], [p1R[0], y1W, p1R[1]], [p0R[0], y0W, p0R[1]], 0, 1, 0);
          // Stone/concrete canal curbs on both sides, buried -0.55 m into slope so never floating
          const cw = 0.22;
          for (const [sgn, q0, q1] of [[1, p0L, p1L], [-1, p0R, p1R]]) {
            const ox0 = q0[0] + nx0 * cw * sgn, oz0 = q0[1] + nz0 * cw * sgn;
            const ox1 = q1[0] + nx1 * cw * sgn, oz1 = q1[1] + nz1 * cw * sgn;
            const bot0 = y0 - 0.55, bot1 = y1 - 0.55;
            use(m, 'plain', 0xa29c90, 0.94);
            quadOut(m, [q0[0], y0Top, q0[1]], [ox0, y0Top, oz0], [ox1, y1Top, oz1], [q1[0], y1Top, q1[1]], 0, 1, 0);
            quadOut(m, [ox0, bot0, oz0], [ox1, bot1, oz1], [ox1, y1Top, oz1], [ox0, y0Top, oz0], nx0 * sgn, 0, nz0 * sgn);
            use(m, 'plain', 0x7e796f, 0.94);
            quadOut(m, [q0[0], bot0, q0[1]], [q1[0], bot1, q1[1]], [q1[0], y1Top, q1[1]], [q0[0], y0Top, q0[1]], -nx0 * sgn, 0, -nz0 * sgn);
          }
        }
      }
      k.flush(group, mats, { range: 420, cast: false });
    }
  }
}
