/** Last look round before the city opens: of two things that ended up inside each other, the lesser one goes. */
import { G } from '../core/g.js';

const BALCONY = /^balcony_/;
const TREE = /^tree_/;
/** [what goes, what it gives way to], in this order; what is gone no longer stands in the way. */
const RULES = [
  [/^scenery_aircon_unit$/, /^balcony_|^scenery_(aircon_unit|awning_(fabric|plain|tone))$/],
  [/^scenery_satellite_dish$/, /^(balcony_(closed|cam)|stairhouse)$|^scenery_satellite_dish$/],
  [/^scenery_awning_(fabric|plain|tone)$/, /^balcony_(closed|cam)$/],
  [/^laundry$/, /^scenery_satellite_dish$/],
  [/^scenery_(chimney_brick|chimney_pipe|solar_water_heater)$/, /^stairhouse$/],
  [/^(pv|ac)$/, /^(stairhouse|pv|ac)$/],
  [/^antenna$/, /^scenery_(chimney_brick|chimney_pipe|solar_water_heater|satellite_dish)$/],
  [/^(sign_box|sign_e|lamp_side|clutter_dish_pole)$/, BALCONY],
  [TREE, /^scenery_(bus_shelter|rubbish_container)$/],
  [/^clutter_(simit_cart|simit_kiosk|news)$/, /^scenery_bus_shelter$/],
  [/^scenery_rubbish_container$/, /^lamp_/],
  [/^(stop|phone)$/, /^(scenery_bus_shelter|transformer)$/],
  [/^(postbox|phone)$/, /^stop$/],
  [/^scenery_hedge_/, /^scenery_(rubbish_container|bus_shelter|bollard_)|^clutter_bicycle$|^lamp_/],
  [/^scenery_cafe_table_set$/, /^(teatable|clutter_table|clutter_stool|crates|scenery_cafe_table_set)$/],
  [/^clutter_(gas|water)$/, /^(crates|icebox|scenery_cafe_table_set)$/],
  [/^clutter_(table|stool)$/, /^crates$/],
  [/^scenery_plastic_chair$/, /^(clutter_table|clutter_stool|crates|icebox|teatable)$/],
  [/^scenery_trash_can$/, /^(teatable|crates|clutter_table|scenery_cafe_table_set)$/],
  [/^scenery_bollard_/, /^(teatable|clutter_table|clutter_stool|scenery_cafe_table_set)$/],
  [/^board$/, /^(teatable|crates|clutter_\w+)$|^scenery_(trash_can|cafe_table_set|plastic_chair)$/],
  [/^clutter_sandbox$/, /^scenery_playground_/],
  [/^scenery_(cat|dog)_/, /^(teatable|clutter_\w+)$|^scenery_(hedge_\w+|cafe_table_set)$/],
];
const SLIM = /^tree|^lamp|^clutter_dish_pole$/;
/** What a street cannot do without, even beside some stairs. */
const FIXED = /^(lamp|stop|signal|pole)/;
const DEEP = 0.12;
const S = 5;
/** One bit of memory per cell of the grid, folded: most cells hold nothing, and that is quicker known than looked up. */
const MASK = (1 << 20) - 1;
const spot = (i, j) => (i * 4099 + j) & MASK;
const filled = new Uint8Array(MASK + 1);

/** Every standing instance of a kind as an oriented box, or only those on some of its tiles. */
function boxes(kind, tiles = kind.tiles.values()) {
  const g = kind.lods[0].geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const slim = SLIM.test(kind.name);
  const [x0, x1, z0, z1] = slim ? [-0.15, 0.15, -0.15, 0.15] : [min.x, max.x, min.z, max.z];
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const out = [];
  for (const t of tiles)
    for (let i = 0; i < t.n; i++) {
      const m = t.m;
      const o = i * 16;
      if (!m[o + 5]) continue;
      const sx = Math.hypot(m[o], m[o + 2]);
      const sz = Math.hypot(m[o + 8], m[o + 10]);
      const hx = ((x1 - x0) / 2) * sx;
      const hz = ((z1 - z0) / 2) * sz;
      out.push({
        t, i, hx, hz, ux: m[o] / sx, uz: m[o + 2] / sx, r: Math.hypot(hx, hz),
        x: m[o + 12] + m[o] * cx + m[o + 8] * cz, z: m[o + 14] + m[o + 2] * cx + m[o + 10] * cz,
        y0: m[o + 13] + min.y * m[o + 5], y1: m[o + 13] + max.y * m[o + 5],
      });
    }
  return out;
}

const reach = (q, ux, uz) => q.hx * Math.abs(q.ux * ux + q.uz * uz) + q.hz * Math.abs(q.ux * uz - q.uz * ux);
function clash(a, b) {
  const [dx, dz] = [a.x - b.x, a.z - b.z];
  if (dx * dx + dz * dz > (a.r + b.r) ** 2 || Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) < 0.15) return false;
  for (const [ux, uz] of [[a.ux, a.uz], [-a.uz, a.ux], [b.ux, b.uz], [-b.uz, b.ux]])
    if (reach(a, ux, uz) + reach(b, ux, uz) - Math.abs(dx * ux + dz * uz) < DEEP) return false;
  return true;
}

export function tidy(world, field = G.field) {
  const kinds = [...field.kinds.values()];
  const cache = new Map();
  const of = (k) => cache.get(k) ?? cache.set(k, boxes(k)).get(k);
  const gone = new Map();
  let count = 0;
  const drop = (a, tree) => {
    a.gone = true;
    count++;
    field.hide(a);
    if (!gone.has(a.t)) gone.set(a.t, new Set());
    gone.get(a.t).add(a.i);
    if (tree) world.solid.near(a.x, a.z, 0.5, null, (p) => {
      if (p.ref === 'tree' && Math.hypot(p.x - a.x, p.z - a.z) < 0.3) p.gone = true;
    });
  };
  // Nothing grows or stands in the stairs of a footbridge. A tile is 60 m wide, and the largest thing on it reaches a good way over its edge.
  const asked = new Map();
  const beside = (key, t) => asked.get(key) ?? asked.set(key, world.flights.some((f) => Math.hypot(t.x - f.x, t.z - f.z) < f.reach + f.half + 80)).get(key);
  for (const k of world.flights?.length ? kinds : []) {
    if (FIXED.test(k.name)) continue;
    const close = [...k.tiles].filter(([key, t]) => beside(key, t)).map((e) => e[1]);
    if (!close.length) continue;
    for (const a of boxes(k, close))
      for (const f of world.flights) {
        const [px, pz] = [a.x - f.x, a.z - f.z];
        const s = px * f.dx + pz * f.dz;
        if (s < 0 || s > f.reach + 1 || Math.abs(px * f.dz - pz * f.dx) > f.half + Math.min(a.r, 0.6) || a.y0 > f.y) continue;
        drop(a, TREE.test(k.name));
        break;
      }
  }
  for (const [out, stay] of RULES) {
    // The ones that may go lie in the grid; whatever stays is walked past them.
    const grid = new Map();
    filled.fill(0);
    let wide = 0;
    const trees = out === TREE;
    for (const k of kinds)
      if (out.test(k.name))
        for (const a of of(k)) {
          if (a.gone) continue;
          const i = Math.floor(a.x / S), j = Math.floor(a.z / S), key = i * 1e5 + j;
          filled[spot(i, j)] = 1;
          const list = grid.get(key);
          if (list) list.push(a);
          else grid.set(key, [a]);
          wide = Math.max(wide, a.r);
        }
    if (!grid.size) continue;
    for (const k of kinds)
      if (stay.test(k.name))
        for (const b of of(k)) {
          if (b.gone) continue;
          const R = b.r + wide;
          const i1 = Math.floor((b.x + R) / S), j1 = Math.floor((b.z + R) / S);
          for (let i = Math.floor((b.x - R) / S); i <= i1; i++)
            for (let j = Math.floor((b.z - R) / S); j <= j1; j++) {
              if (!filled[spot(i, j)]) continue;
              for (const a of grid.get(i * 1e5 + j) ?? []) {
                if (a === b || a.gone || !clash(a, b)) continue;
                drop(a, trees);
              }
            }
        }
  }
  // What is gone can no longer be run into.
  for (const p of world.solid.posts) if (p.handle && gone.get(p.handle.t)?.has(p.handle.i)) p.gone = true;
  return count;
}
