/** Where in the streets round the player something can happen without appearing before his eyes. */
import { G, clamp, rnd, wrap } from '../../core/g.js';
import { SURF } from '../../world/data.js';
import { RANK, lanePoint } from '../../veh/lanes.js';

const FIRM = new Set([SURF.walk, SURF.paved, SURF.apron, SURF.concrete]);
const SOFT = new Set([...FIRM, SURF.lawn, SURF.pitch, SURF.yard]);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** From here on nobody on foot notices that somebody is there who was not. */
const FAR = 80;
const hidden = (p, y) => !G.peds.sees({ x: p.x, y: y ?? p.y, z: p.z });

/** Level ground of the wanted kind all round, with nothing standing on it. */
export function open(x, z, r, soft = false) {
  const w = G.world;
  const ok = soft ? SOFT : FIRM;
  const y = w.height(x, z);
  if (!ok.has(w.surface(x, z)) || G.nav.blocked(x, z, y, r)) return false;
  for (let k = 0; k < 10; k++) {
    const a = k * 0.6283;
    const q = [x + Math.sin(a) * r, z + Math.cos(a) * r];
    if (!ok.has(w.surface(...q)) || Math.abs(w.height(...q) - y) > 0.35) return false;
  }
  for (const v of G.vehicles.list) if (flat(v.pos, { x, z }) < r + v.length / 2) return false;
  let free = true;
  G.vehicles.around(x, z, r + 2.5, (o) => { if (flat(o, { x, z }) < r + o.hl) free = false; });
  return free;
}

/** From the point towards the street. */
export function facing(x, z) {
  const n = G.world.nearestRoad(x, z);
  return n ? Math.atan2(n.x - x, n.z - z) : 0;
}

/** An open spot of `r` metres on foot, rather ahead of the player than behind him. */
export function spot(ctx, { r = 1.2, min = 26, max = 58, soft = false, tries = 26, shops = 6 } = {}) {
  const { x, z } = ctx.eye;
  for (let i = 0; i < tries; i++) {
    const a = ctx.way + (Math.random() < 0.75 ? rnd(-1.1, 1.1) : rnd(-Math.PI, Math.PI));
    const d = rnd(min, max);
    const p = G.nav.pavement(x + Math.sin(a) * d, z + Math.cos(a) * d, soft ? 6 : 12);
    if (!p || G.nav.verge(p.x, p.z) || flat(p, ctx.eye) < min - 4 || Math.abs(p.y - ctx.eye.y) > 9) continue;
    // A pavement is narrow: a little to and fro finds the widest place.
    for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 2], [-2, -2], [2, -2], [-2, 2]]) {
      const q = { x: p.x + ox * 0.6, z: p.z + oz * 0.6 };
      if (!open(q.x, q.z, r, soft)) continue;
      if (shops && G.places && Object.values(G.places).some((s) => flat(s, q) < shops)) break;
      // Not in a doorway either.
      if (shops && (G.world.shops ?? []).some((s) => !s.shut && Math.abs(s.x - q.x) < 3 && Math.abs(s.z - q.z) < 3 && flat(s, q) < r + 1.4)) continue;
      q.y = G.world.height(q.x, q.z);
      if (!hidden(q)) break;
      q.heading = facing(q.x, q.z);
      return q;
    }
  }
  return null;
}

/** Room for a car at the kerb, and the pavement beside it. `heading` is the way of the traffic there. */
export function kerb(ctx, { id = 'lineo', min = 40, max = 110, rank = 4, side = 1.35, ahead = false, head = 2.5 } = {}) {
  const spec = G.vehicles.spec(id);
  const t = G.traffic;
  if (!spec || !t?.sites) return null;
  const { x, z } = ctx.eye;
  // At the wheel one sees a straight street to its end: far down it nobody notices what comes to stand at the kerb.
  if (ctx.riding) max = Math.max(max, 200);
  const list = [];
  for (let i = Math.floor((x - max) / 80); i <= Math.floor((x + max) / 80); i++) for (let j = Math.floor((z - max) / 80); j <= Math.floor((z + max) / 80); j++) {
    for (const p of t.sites.get(i * 1024 + j) ?? []) {
      const d = flat(p, ctx.eye);
      if (d < min || d > max || (RANK[p.road.cls] ?? 0) > rank || p.road.width < 6) continue;
      const turn = Math.abs(wrap(Math.atan2(p.x - x, p.z - z) - ctx.way));
      // A driver has to come along it, on his own side of the road.
      if (ahead && (turn > 0.9 || Math.abs(wrap(Math.atan2(p.tx, p.tz) - ctx.way)) > 1)) continue;
      list.push([turn + rnd(0, 1.6), p]);
    }
  }
  list.sort((a, b) => a[0] - b[0]);
  let looks = 0;
  for (const [, p] of list) {
    if (looks > 16) return null;
    const [cx, cz, tx, tz] = lanePoint(p.road, p.dir, p.d, p.road.width / 2 - spec.width / 2 - 0.2);
    const y = G.world.carHeight(cx, cz, p.road);
    const q = { x: cx, z: cz, y, tx, tz, heading: Math.atan2(tx, tz), road: p.road, dir: p.dir, d: p.d, lane: p.lane };
    const off = p.road.width / 2 + side;
    const [wx, wz] = lanePoint(p.road, p.dir, p.d, off);
    if (!FIRM.has(G.world.surface(wx, wz)) || G.nav.blocked(wx, wz, G.world.height(wx, wz), 0.4)) continue;
    if (!hidden(q) && flat(q, ctx.eye) < 125) continue;
    looks++;
    if (!t.space(q, spec, q.heading, head, y)) continue;
    q.walk = { x: wx, z: wz, y: G.world.height(wx, wz), heading: Math.atan2(cx - wx, cz - wz) };
    return q;
  }
  return null;
}

/** The front of a shop of one of these kinds, with a pavement before it. */
export function shop(ctx, types, { min = 18, max = 115 } = {}) {
  let best = null, least = Infinity;
  for (const s of G.world.shops ?? []) {
    if (s.shut || !types.includes(s.type)) continue;
    const d = flat(s, ctx.eye);
    if (d < min || d > max) continue;
    const x = s.x + Math.sin(s.heading) * 1.5, z = s.z + Math.cos(s.heading) * 1.5;
    const y = G.world.height(x, z);
    if (!FIRM.has(G.world.surface(x, z)) || G.nav.blocked(x, z, y, 0.35) || (d < FAR && !hidden({ x, y, z }))) continue;
    if (d < least) [best, least] = [{ x, z, y, heading: s.heading, shop: s }, d];
  }
  return best;
}

/** A table of a tea house out of sight, with two chairs. */
export function table(ctx, { min = 14, max = 115 } = {}) {
  const near = (G.world.tables ?? []).filter((t) => { const d = flat(t, ctx.eye); return d > min && d < max && (d > FAR || hidden(t)); });
  for (const t of near) {
    const seats = G.peds.seats().filter((s) => s.table && flat(s, t) < 0.8);
    if (seats.length !== 2) continue;
    // Whoever sits there already has gone home: nobody saw him.
    for (const s of seats) if (s.taken) {
      s.taken.remove();
      s.taken = null;
    }
    return { x: t.x, z: t.z, y: t.y, heading: t.heading, seats };
  }
  return null;
}

/** Where the way of the player leads: his car's, his feet's, or his view's. */
export function way() {
  const p = G.player;
  const v = p.vehicle;
  if (v) return v.heading + (v.speed < -1 ? Math.PI : 0);
  return p.speed > 0.8 ? p.heading : G.cam?.yaw ?? p.heading;
}
/** A place on pavement about `d` metres from p, away from `from` if given. */
export function off(p, d, from = null) {
  for (let i = 0; i < 9; i++) {
    const a = from ? Math.atan2(p.x - from.x, p.z - from.z) + rnd(-0.35, 0.35) * (i + 1) : rnd(-Math.PI, Math.PI);
    const q = G.nav.pavement(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, clamp(d * 0.5, 6, 20));
    if (q && !G.nav.verge(q.x, q.z)) return q;
  }
  return null;
}
