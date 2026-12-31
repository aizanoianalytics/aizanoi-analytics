/**
 * The driver nobody plays. Builds a smooth path along the lanes, keeps to it, watches lights, priority, cars and people
 * ahead, goes round what blocks the street, and backs out when stuck.
 */
import { G, clamp, damp, rnd } from '../core/g.js';
import { signalLeft, signalState } from '../world/dressing.js';
import { LIMIT, RANK, curbOffset, lanePoint, lanes, onward, roadsAt, setback } from './lanes.js';
import { inCity } from '../world/bounds.js';
import { TEMPER, canStop, passRoom, roomBehind, stopWithin, temperOf, wantsLane, waysCross, yields } from './flow.js';
import { peopleAt, zebrasOf } from './zebras.js';

/** corner grip used (m/s²), limit factor, braking planned with, obeys rules */
const STYLE = {
  calm: { corner: 1.75, limit: 1, brake: 2.3, law: true, gap: 2.6 },
  brisk: { corner: 3.2, limit: 1.2, brake: 3.2, law: true, gap: 2 },
  fast: { corner: 4.6, limit: 1.9, brake: 5, law: false, gap: 1.6 },
  chase: { corner: 6, limit: 2.6, brake: 6.5, law: false, gap: 0 },
};
const AHEAD = 85;
/** Even two of the same temper do not drive in step: -1 ... 1 from the number of the car. */
const own = (uid, k) => { const v = Math.sin(uid * 12.9898 + k * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
const junctions = new WeakMap();
/** Six numbers for every bit of the way ahead, see `watch`. */
const WAY = new Float64Array(6 * 160);
const NONE = [];
/** What `watch` knows of its own car and the nearest thing on its way: one for all, numbers that are changed in place leave no garbage. */
const EYE = { x: 0.1, y: 0.1, z: 0.1, fx: 0.1, fz: 0.1, s: 0.1, reach: 0.1, half: 0.1, wide: 0.1, squeeze: 0.1, x0: 0.1, x1: 0.1, z0: 0.1, z1: 0.1, gap: 0.1, their: 0.1, lat: 0.1, held: 0.1, ahead: 0, hold: null };
function see(ox, oz, half, long, heading, vx, vz, who) {
  const e = EYE;
  const dx = ox - e.x;
  const dz = oz - e.z;
  const far = e.reach + long;
  if (dx * dx + dz * dz > far * far) return;
  // Nowhere near the way.
  const off = long + e.wide + 1.9;
  if (ox < e.x0 - off || ox > e.x1 + off || oz < e.z0 - off || oz > e.z1 + off) return;
  const person = !!who.pos && !who.spec;
  // Whoever stands beside the body, at a bus door say, is already being passed.
  if (person && Math.abs(dx * e.fx + dz * e.fz) < e.half && Math.abs(dx * e.fz - dz * e.fx) > e.wide + 0.1) return;
  const sh = Math.sin(heading) * Math.max(0, long - half);
  const ch = Math.cos(heading) * Math.max(0, long - half);
  const wide = half + e.wide + (person ? 0.55 : 0.08) - e.squeeze;
  const ends = long > half ? 1 : 0;
  for (let i = 0; i < e.ahead; i += 6) {
    const px = WAY[i], pz = WAY[i + 1], tx = WAY[i + 2], tz = WAY[i + 3], len = WAY[i + 4], s = WAY[i + 5];
    for (let k = -ends; k <= ends; k++) {
      const ex = ox + sh * k - px;
      const ez = oz + ch * k - pz;
      const fwd = ex * tx + ez * tz;
      if (fwd < -1.2 || fwd > len + 1.2) continue;
      const lat = ex * tz - ez * tx;
      if (Math.abs(lat) > wide) continue;
      const g = s + fwd - e.s - e.half - half;
      if (s + fwd < e.s - Math.min(half, 0.85)) continue;
      if (g < e.gap) {
        e.gap = g;
        e.hold = who;
        e.their = vx * tx + vz * tz;
        // Positive: it stands left of my line.
        e.lat = lat;
        e.held = half;
      }
    }
    if (e.hold === who) break;
  }
}
const parkedOne = (o) => {
  if (Math.abs(o.y - EYE.y) < 1.8) see(o.x, o.z, o.hw, o.hl, o.h, 0, 0, o);
};
const walker = (p) => {
  if (p.vehicle || p.gone || Math.abs(p.pos.y - EYE.y) > 2.5) return;
  see(p.pos.x, p.pos.z, 0.35, 0.35, 0, 0, 0, p);
};
/** The street honks as a whole, not every car for itself: the next horn of the traffic at the earliest then. */
let quiet = 0;

const across = (a, b) => Math.cos(a.heading - b.heading) < 0.6;
/** Two traffic cars of which one is getting out of a knot do not touch. */
export const passes = (a, b) =>
  !!a.ambient && !!b.ambient && (a.pilot?.ghost > G.time || b.pilot?.ghost > G.time) && across(a, b) ||
  // Colleagues in a knot, or before their own road block, let each other through (game/police.js).
  !!a.police && !!b.police && (a.slip > G.time || b.slip > G.time);

export class Pilot {
  // As in char/person.js: one shape for all, whatever comes later.
  lat = 0; holdHalf = 0; pass = null; behind = 0; sat = undefined; thinks = undefined; wallShift = null; between = 0; hold = null; gives = null; lastGap = 0;
  settled = 0; green = 0; late = 0; courtesy = 0; spaced = 0; towed = 0; back = 0; backAngle = 0; replan = false; lead = 0; approach = null; planned = 0; leg = null; next = null; s = 0; goalPath = null;

  constructor(car, order) {
    this.car = car;
    this.angle = 0;
    this.reverse = false;
    this.honked = G.time + rnd(0, 0.1);
    this.shift = this.wantShift = 0;
    this.stuck = 0;
    this.blocked = 0;
    this.why = '';
    this.v = 0;
    this.temper();
    this.order(order);
  }

  /** What sort of driver sits there; `kind` of the traffic he belongs to. */
  temper(kind = this.car.ambient?.kind ?? '') {
    const { uid } = this.car;
    this.mind = TEMPER[temperOf(uid, kind)];
    // The learner finds first gear, stalls, and finds it again.
    if (kind === 'driving') this.mind = { ...this.mind, late: 3.4, changes: 9 };
    this.near = this.mind.near * (1 + 0.1 * own(uid, 1));
    this.foot = this.mind.foot * (1 + 0.08 * own(uid, 2));
    this.pace = this.mind.pace * (1 + 0.04 * own(uid, 3));
    // For good or for today: some never let anybody over.
    this.giving = (own(uid, 4) + 1) / 2 < this.mind.gives;
  }

  order({ to = null, speed = null, style = 'calm', target = null, roam = false, lane = null, start = null, park = null, fromCurb = false } = {}) {
    this.to = to?.pos ?? to;
    this.max = speed;
    this.style = STYLE[style] ?? STYLE.calm;
    this.target = target;
    this.roam = roam || (!to && !target);
    this.lane = lane ?? this.lane ?? rnd(0, 1);
    this.start = start;
    this.park = park;
    this.fromCurb = fromCurb;
    this.reverse = false;
    this.wait = this.stuck = this.blocked = this.ghost = this.asked = 0;
    this.pauseUntil = 0;
    this.done = false;
    if (this.roam && !start && !fromCurb && !this.car.speed) this.alignStart();
    this.plan();
  }

  alignStart() {
    const { car } = this;
    const w = G.world;
    const n = w.nearestRoad(car.pos.x, car.pos.z);
    if (!n || n.d > n.road.width / 2 + 1 || !inCity(car.pos.x, car.pos.z, 25)) return;
    const { road } = n;
    const dir = road.oneway || n.tx * Math.sin(car.heading) + n.tz * Math.cos(car.heading) > 0 ? 1 : -1;
    const list = lanes(road, dir);
    const off = list[Math.min(list.length - 1, Math.floor(this.lane * list.length))];
    const mid = dir > 0 ? n.s : road.length - n.s;
    for (const delta of [0, 8, -8, 17, -17, 27, -27, 38, -38]) {
      const d = clamp(mid + delta, 2, road.length - 2);
      const [x, z, tx, tz] = lanePoint(road, dir, d, off);
      const y = w.height(x, z, car.pos.y + 1);
      const clear = (ox, oz, oy, half, long) => Math.abs(oy - y) > 2 ||
        Math.abs((ox - x) * tz - (oz - z) * tx) > car.width / 2 + half + 0.22 ||
        Math.abs((ox - x) * tx + (oz - z) * tz) > car.length / 2 + long + 3;
      if (G.vehicles.list.some((o) => o !== car && !clear(o.pos.x, o.pos.z, o.pos.y, o.width / 2, o.length / 2))) continue;
      let open = true;
      G.vehicles.around?.(x, z, 12, (o) => { if (!clear(o.x, o.z, o.y, o.hw, o.hl)) open = false; });
      if (!open) continue;
      car.pos.set(x, y, z);
      car.heading = Math.atan2(tx, tz);
      car.settle?.();
      this.start = { road, s: dir > 0 ? d : road.length - d, dir, tx, tz };
      return;
    }
  }

  // ---- the path ---------------------------------------------------------------------------------------------------
  /** New path from where the car stands. */
  plan() {
    const { car } = this;
    const w = G.world;
    this.pts = [];
    this.stops = [];
    this.zebras = [];
    this.legs = [];
    this.gives = null;
    this.at = 0;
    this.len = 0;
    this.end = null;
    this.free = false;
    this.wantShift = this.shift = 0;
    this.goalPath = this.target?.vehicle ?? this.target;
    const goal = this.target ? this.goalPath.pos ?? this.goalPath : this.park ?? this.to;
    this.planned = G.time;
    if (goal) {
      this.goalX = goal.x;
      this.goalZ = goal.z;
      const from = w.nearestRoad(car.pos.x, car.pos.z);
      const dest = this.park ?? w.nearestRoad(goal.x, goal.z);
      const dir = from && Math.sign(Math.sin(car.heading) * from.tx + Math.cos(car.heading) * from.tz);
      const same = from && from.road === dest?.road && dir && (dir > 0 || !from.road.oneway) &&
        (dest.s - from.s) * dir >= -0.3 && (!this.park || this.park.dir === dir);
      let legs = same ? [{ road: from.road, dir, start: from.s, end: dest.s }] :
        w.route(car.pos.x, car.pos.z, goal.x, goal.z, { heading: car.heading, oneway: true });
      if (this.park && legs?.at(-1).dir !== this.park.dir) legs = null;
      if (!legs) return void (this.free = true);
      legs.forEach((l, i) => this.addLeg(l, i === legs.length - 1, legs[i + 1]));
      if (this.pts.length < 2) this.free = true;
      return;
    }
    const n = this.start ?? w.nearestRoad(car.pos.x, car.pos.z);
    this.start = null;
    if (!n) return void (this.free = true);
    const ahead = Math.sin(car.heading) * n.tx + Math.cos(car.heading) * n.tz;
    const dir = n.dir ?? (n.road.oneway || ahead >= 0 ? 1 : -1);
    this.leg = { road: n.road, dir, start: n.s };
    this.next = this.choose(this.leg);
    this.addLeg(this.leg, !this.next, this.next);
    this.extend();
  }

  /** A way out of the junction for someone who just drives around. */
  choose(leg) {
    const w = G.world;
    const node = leg.dir > 0 ? leg.road.b : leg.road.a;
    const [, , tx, tz] = lanePoint(leg.road, leg.dir, leg.road.length - 0.5, 0);
    let best = null;
    let sum = 0;
    const options = onward(w, leg.road, node);
    for (const o of options) {
      const [, , ox, oz] = lanePoint(o.road, o.dir, 0.5, 0);
      const turn = tx * ox + tz * oz;
      let p = (0.12 + Math.max(0, turn + 0.4) ** 2) * (1 + RANK[o.road.cls] ** 1.4);
      if (o.road.cls === 'service') p *= options.some((q) => q.road.cls !== 'service') ? 0 : 0.12;
      if (turn < -0.6) p *= 0.05;
      sum += p;
      if (Math.random() * sum < p) best = o;
    }
    if (best) return { road: best.road, dir: best.dir };
    if (!leg.road.oneway) return { road: leg.road, dir: -leg.dir };
    return null;
  }
  extend() {
    while (this.roam && this.next && this.len - (this.pts[this.at]?.s ?? 0) < 170) {
      this.leg = this.next;
      this.next = this.choose(this.leg);
      this.addLeg(this.leg, !this.next, this.next);
    }
    if (this.at > 60) {
      this.pts.splice(0, 50);
      this.at -= 50;
      const { s } = this.pts[0];
      this.stops = this.stops.filter((q) => q.s > s);
      this.zebras = this.zebras.filter((q) => q.s > s);
      this.legs = this.legs.filter((q) => q.to > s);
    }
  }

  push(x, z, tx, tz, v) {
    const p = this.pts[this.pts.length - 1];
    if (p) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 0.35) return;
      this.len += d;
    }
    this.pts.push({ x, z, tx, tz, v, s: this.len, turn: -1, road: undefined, count: -1, room: NONE });
  }

  addLeg({ road, dir, start, end }, last, next) {
    const w = G.world;
    const L = road.length;
    const from = dir > 0 ? road.a : road.b;
    const node = dir > 0 ? road.b : road.a;
    let d0 = start === undefined ? setback(w, road, from) : dir > 0 ? start : L - start;
    let d1 = end === undefined ? L - setback(w, road, node) : dir > 0 ? end : L - end;
    const list = lanes(road, dir);
    let k = Math.min(list.length - 1, Math.floor(this.lane * list.length));
    let turns = false;
    if (next && list.length > 1) {
      // Get into the right lane before the turn.
      const [, , ax, az] = lanePoint(road, dir, L - 0.5, 0);
      const [, , bx, bz] = lanePoint(next.road, next.dir, 0.5, 0);
      const side = ax * bz - az * bx;
      if (side > 0.5) k = 0;
      else if (side < -0.5) k = list.length - 1;
      turns = Math.abs(side) > 0.5;
    }
    const off = list[k];
    const v = LIMIT[road.cls] ?? 8;
    if (start !== undefined) d0 = Math.min(d0 + (this.lead || (this.fromCurb ? 13 : 6)), Math.max(d1, d0 + 0.5));
    if (d1 < d0) d1 = d0;
    const pullIn = last && this.park ? curbOffset(road, dir) : null;
    const first = lanePoint(road, dir, d0, off);
    const st = this.stops.at(-1);
    this.join(first, Math.min(v, 9));
    if (st && st.exit === undefined) {
      st.exit = this.len + Math.hypot(first[0] - this.pts.at(-1).x, first[1] - this.pts.at(-1).z);
      st.way = this.pts.slice(this.pts.indexOf(st.last)).map((p) => [p.x, p.z]);
      st.way.push([first[0], first[1]]);
      st.last = null;
    }
    const leg = { road, dir, last, next, k, turns, from: this.len, to: 0 };
    const n = Math.max(1, Math.ceil((d1 - d0) / 4));
    for (let i = 0; i <= n; i++) {
      const d = d0 + (d1 - d0) * i / n;
      const curb = pullIn === null ? 0 : clamp(1 - (d1 - d) / 9, 0, 1);
      const p = lanePoint(road, dir, d, off + ((pullIn ?? off) - off) * curb * curb * (3 - 2 * curb));
      this.push(p[0], p[1], p[2], p[3], curb > 0 ? Math.min(v, 3.5) : v);
      this.pts.at(-1).road = road;
    }
    leg.to = this.len;
    this.legs.push(leg);
    for (const c of zebrasOf(road)) {
      // One close to the junction lies on the bend already: near enough.
      const d = dir > 0 ? c.s : L - c.s;
      if (start !== undefined && d < d0) continue;
      this.zebras.push({ s: d < d0 ? leg.from - (d0 - d) : leg.to - (d1 - d), c, dir, off });
    }
    if (last) this.end = this.len;
    else if (next) {
      if (roadsAt(w, node).length > 2 || next.road === road || next.road.round || road.round) {
        const kind = w.signalAt?.has(`${road.id}:${node}`) ? 'signal' : 'yield';
        const rank = road.round ? 9 : RANK[road.cls] ?? 0;
        this.stops.push({ s: this.len, kind, road, dir, node, rank, last: this.pts.at(-1) });
      }
    }
  }

  /** Curve from the end of the path so far into the next lane. */
  join(p, v) {
    const { car } = this;
    const q = this.pts[this.pts.length - 1];
    const a = q ? [q.x, q.z, q.tx, q.tz] : [car.pos.x, car.pos.z, Math.sin(car.heading), Math.cos(car.heading)];
    if (!q) this.push(a[0], a[1], a[2], a[3], v);
    const d = Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d < 1) return;
    const dot = a[2] * p[2] + a[3] * p[3];
    const back = dot < -0.7;
    if (q && this.style.law && dot < 0.85) v = Math.min(v, 2.5 + 4 * Math.max(0, dot));
    const h = back ? Math.max(d, 7.4) * 1.1 : d * 0.42;
    const n = Math.max(back ? 8 : 2, Math.ceil(d / 1.7));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const u = 1 - t;
      const c0 = u * u * u;
      const c1 = 3 * u * u * t;
      const c2 = 3 * u * t * t;
      const c3 = t * t * t;
      const x = c0 * a[0] + c1 * (a[0] + a[2] * h) + c2 * (p[0] - p[2] * h) + c3 * p[0];
      const z = c0 * a[1] + c1 * (a[1] + a[3] * h) + c2 * (p[1] - p[3] * h) + c3 * p[1];
      const l = this.pts[this.pts.length - 1];
      const dl = Math.hypot(x - l.x, z - l.z) || 1;
      this.push(x, z, (x - l.x) / dl, (z - l.z) / dl, v);
    }
  }

  // ---- every frame ------------------------------------------------------------------------------------------------
  update(dt) {
    const { car } = this;
    const c = car.control;
    const u = car.speed;
    c.hand = false;
    if (this.pauseUntil > G.time) {
      this.pedal(0, dt);
      this.angle = 0;
      return;
    }
    if (this.done) {
      c.throttle = 0;
      c.brake = 1;
      this.angle = 0;
      if (Math.abs(u) < 0.2) c.hand = true;
      return;
    }
    if (this.reverse) {
      this.back -= dt;
      c.throttle = 0;
      c.brake = u < -2.15 ? 0 : 0.42;
      this.angle = this.backAngle;
      if (this.back <= 0 || this.rearBlocked(1.5)) {
        this.reverse = false;
        this.stuck = 0;
        c.brake = 0.65;
        if (this.replan) {
          this.replan = false;
          this.plan();
        }
      }
      return;
    }
    if (this.target || this.free) {
      if (this.direct(dt)) return;
    }
    // Progress along the path
    const { pts } = this;
    const { x, z } = car.pos;
    let best = Infinity;
    this.s = 0;
    const at = this.at;
    for (let i = Math.max(0, at - 1); i < Math.min(at + 6, pts.length - 1); i++) {
      const p = pts[i], q = pts[i + 1];
      const f = clamp(((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / (q.s - p.s) ** 2, 0, 1);
      const d = (x - p.x - f * (q.x - p.x)) ** 2 + (z - p.z - f * (q.z - p.z)) ** 2;
      if (d > best + 0.2) break;
      if (d > best) continue;
      best = d;
      this.at = i;
      this.s = p.s + f * (q.s - p.s);
    }
    const p = pts[this.at];
    if (!p) return;
    if (best > 100 && G.time - this.planned > 2) return this.plan();

    if ((this.wait -= dt) <= 0) {
      this.wait += 0.1;
      if (this.roam) this.extend();
      this.think();
    }
    this.shift = damp(this.shift, this.wallShift ?? this.wantShift, this.wallShift == null ? 1.3 : 2.8, dt);

    // Aim at a point ahead
    const look = 2.7 + car.L * 0.27 + Math.max(0, u) * 0.39;
    let i = this.at;
    while (i < pts.length - 1 && pts[i].s < this.s + look) i++;
    const q = pts[i];
    let gx = q.x - q.tz * this.shift;
    let gz = q.z + q.tx * this.shift;
    if (i > this.at && this.s + look < q.s) {
      const p = pts[i - 1];
      const f = (q.s - this.s - look) / (q.s - p.s);
      gx += (p.x - q.x) * f;
      gz += (p.z - q.z) * f;
    } else if (this.s + look > q.s) {
      gx += q.tx * (this.s + look - q.s);
      gz += q.tz * (this.s + look - q.s);
    }
    this.aim(gx, gz);
    let v = this.v;
    const sharp = Math.abs(this.angle);
    if (sharp > 0.25) v = Math.min(v, Math.max(3.2, Math.sqrt((this.style.corner * car.L * 1.2) / Math.tan(sharp))));
    const safe = this.sweep(u);
    this.pedal(Math.min(v, safe), dt);
    if (safe < u) {
      c.throttle = 0;
      c.brake = Math.max(c.brake, clamp((u - safe) * 0.36, 0.06, 1));
    }

    if (this.end !== null && this.s > this.end - (this.park ? 0.85 : 1.65) && Math.abs(u) < 1.2) {
      if (this.target) return this.plan();
      if (this.roam) {
        const n = G.world.nearestRoad(x, z);
        if (n && !n.road.oneway) {
          const dir = Math.sin(car.heading) * n.tx + Math.cos(car.heading) * n.tz > 0 ? -1 : 1;
          this.start = { ...n, dir };
          this.plan();
          return;
        }
      }
      this.done = true;
      car.arrived = true;
      G.emit('arrived', { vehicle: car });
    }
    this.unstick(dt, v);
  }

  aim(gx, gz) {
    const { car } = this;
    // From the rear axle
    const bx = car.pos.x + Math.sin(car.heading) * car.zb;
    const bz = car.pos.z + Math.cos(car.heading) * car.zb;
    const s = Math.sin(car.heading);
    const c = Math.cos(car.heading);
    const dx = gx - bx;
    const dz = gz - bz;
    const left = dx * c - dz * s;
    const front = dx * s + dz * c;
    const d2 = dx * dx + dz * dz;
    this.angle = front > 0 || Math.abs(left) > 8 ? Math.atan((2 * car.L * left) / Math.max(d2, 4)) : Math.sign(left || 1) * 0.6;
  }
  sweep(speed) {
    const { car } = this;
    if (speed < 1.15 || (!car.near?.length && !car.posts?.length)) return Infinity;
    const curve = Math.tan(clamp(this.angle, -0.6, 0.6)) / car.L;
    const side = car.width / 2 + 0.16;
    const reach = car.length / 2 + 1.25 + speed * 0.34;
    for (let d = car.length * 0.36; d < reach; d += 0.65) {
      const a = car.heading + curve * d * 0.43;
      const x = car.pos.x + Math.sin(a) * d, z = car.pos.z + Math.cos(a) * d;
      for (const o of car.near) {
        const t = clamp((x - o.ax) * o.tx + (z - o.az) * o.tz, 0, o.L);
        if ((x - o.ax - o.tx * t) ** 2 + (z - o.az - o.tz * t) ** 2 < side * side) return 0.95;
      }
      for (const o of car.posts) {
        if (o.gone || o.ref === 'bush') continue;
        if ((x - o.x) ** 2 + (z - o.z) ** 2 < (side + o.r) ** 2) return 0.95;
      }
    }
    return Infinity;
  }

  pedal(v, dt) {
    const c = this.car.control;
    const e = v - this.car.speed;
    if (v < 0.15 && this.car.speed < 0.8) {
      c.throttle = 0;
      c.brake = 0.6;
      return;
    }
    const a = clamp(e * (this.hold || this.why ? 2 : 1.15), -9, 4);
    c.throttle = damp(c.throttle, e > 0 ? clamp(a / 2.6 + this.car.speed / 60, 0, 1) : 0, 8, dt);
    c.brake = e < -0.4 ? clamp(-a / 8, 0.05, 1) : 0;
  }

  /** Straight at the target when it is close and in the open. */
  direct(dt) {
    const { car, target } = this;
    const t = target?.vehicle?.pos ?? target?.pos ?? target ?? this.to;
    if (!t) {
      car.control.throttle = 0;
      car.control.brake = 1;
      return true;
    }
    const dx = t.x - car.pos.x;
    const dz = t.z - car.pos.z;
    const d = Math.hypot(dx, dz);
    if (!this.free) {
      if (Math.hypot(t.x - this.goalX, t.z - this.goalZ) > 28 && G.time - this.planned > 1.2) this.plan();
      this.look = (this.look ?? 0) - dt;
      if (this.look <= 0) {
        this.look = 0.25;
        const aligned = (dx * Math.sin(car.heading) + dz * Math.cos(car.heading)) > d * 0.72;
        this.open = aligned && d < 27 && G.world.solid.ray(car.pos.x, car.pos.y + 0.8, car.pos.z, dx / (d || 1), dz / (d || 1), d) >= d - 1;
      }
      if (!this.open) return false;
    }
    const ride = target?.vehicle ?? target;
    const vx = ride?.vx ?? 0;
    const vz = ride?.vz ?? 0;
    const lead = clamp(d / Math.max(8, car.speed), 0, 1.2);
    this.aim(t.x + vx * lead, t.z + vz * lead);
    const their = Math.hypot(vx, vz);
    const stopAt = target?.vehicle === null || (target && !ride?.id) ? 7 : 0;
    const gap = stopAt || (car.length + (ride?.length ?? 4)) / 2 + 2 + their * 0.46;
    let v = target ? Math.max(0, their + clamp((d - gap) * 1.2, -their, 12)) : clamp(d - 2, 0, 9);
    if (stopAt) v = Math.min(v, Math.sqrt(4.1 * Math.max(0, d - stopAt - 0.6)));
    if (Math.abs(this.angle) > 0.35) v = Math.min(v, 7);
    if (this.max) v = Math.min(v, this.max);
    // A police car that plays its part in a chase (game/tactics.js) is told how fast.
    if (target?.station) v = Math.abs(this.angle) > 0.35 ? Math.min(this.max, Math.max(7, their * 0.7)) : this.max;
    this.v = v;
    this.pedal(v, dt);
    if (stopAt && car.speed > v) {
      const a = Math.max(0, (car.speed ** 2 - v ** 2) / (2 * Math.max(1.2, d - stopAt)));
      car.control.brake = Math.max(car.control.brake, clamp(a / 6.5, 0, 1));
    }
    if (!target && d < 3.5) {
      this.done = true;
      car.arrived = true;
      G.emit('arrived', { vehicle: car });
    }
    this.unstick(dt, v);
    return true;
  }

  /** Speed for the road ahead and everything on it. */
  think() {
    const { car, pts, style } = this;
    const wet = 1 - 0.22 * (G.sky?.wet ?? 0) - 0.36 * (G.sky?.snow ?? 0);
    const brake = style.brake * wet;
    const cap = this.max ?? Infinity;
    let v = Infinity;
    // Reckoned in squares: one root at the end does for all of them.
    const law = style.law ? this.pace : 1;
    const most = this.max && !style.law ? cap : 0;
    const damped = style.limit * law * (0.73 + 0.27 * wet);
    const round = style.corner * wet;
    const { s } = this;
    for (let i = this.at; i < pts.length - 1 && pts[i].s < s + AHEAD; i++) {
      const p = pts[i];
      const n = pts[i + 1];
      if (p.turn < 0) p.turn = Math.atan2(Math.abs(p.tx * n.tz - p.tz * n.tx), p.tx * n.tx + p.tz * n.tz) / Math.max(n.s - p.s, 0.5);
      const limit = most || p.v * damped;
      const own = Math.min(limit * limit, round / Math.max(p.turn, 1e-4)) + 2 * brake * Math.max(0, p.s - s);
      if (own < v) v = own;
    }
    v = Math.min(Math.sqrt(v), cap);
    this.why = '';
    if (this.end !== null && !this.target) v = Math.min(v, Math.sqrt(2 * brake * 0.65 * Math.max(0, this.end - this.s - 0.18)));

    this.approach = null;
    if (style.law || car.siren)
      for (const st of this.stops) {
        const d = st.s - this.s - car.length / 2 - 0.6;
        if (this.s > (st.exit ?? st.s) + car.length / 2 + 0.7 || d > 60) continue;
        this.approach ??= st;
        let halt = false;
        if (style.law && !car.siren && st.kind === 'signal') {
          const now = signalState(st.road.id, st.node);
          halt = now === 'red' || now === 'ready' || (now === 'amber' && d > (car.speed * car.speed) / (this.mind.patience < 3 ? 11 : 8));
          // Two lights so close that no car fits between them count as one: no waiting in the middle.
          const past = this.approach !== st && this.approach.kind === 'signal';
          if (past && st.s - (this.approach.exit ?? this.approach.s) < car.length + 4) halt = false;
          const next = this.approach === st && !halt && d > 0 && this.twin(st);
          if (next?.kind === 'signal' && !(G.time - st.since > 40) &&
            signalLeft(next.road.id, next.node) < (next.s - this.s) / Math.max(5, car.speed) + (car.speed < 2 ? 1.5 : 0)) {
            halt = true;
            if (d < 9) st.since ??= G.time;
          }
          if (d < -1.5 || st.entered) halt = false;
          if (halt && d < 9 && car.speed < 0.6) st.red = true;
          if (now === 'green' && st.red) {
            st.red = false;
            this.green = G.time + 0.9 + rnd(0, 0.6);
            this.late = G.time + this.mind.late * rnd(0.6, 1.3);
          }
        }
        if (!halt && d < 9 && style.law && !car.siren && this.fullBehind(st, d)) halt = true;
        if (d < 14 && !halt) {
          // Into two junctions with no room between them only when both are free.
          const next = d > 0 && !st.entered && this.twin(st);
          halt = !this.clearJunction(st, d) || (next && !this.clearJunction(next, d));
          if (halt && next) this.letGo(st);
        }
        // Asleep at the light for a moment.
        if (!halt && d < 6 && this.late > G.time && car.speed < 0.6) halt = true;
        // Towards a corner without a light one lifts the foot in good time.
        if (st.kind === 'yield' && d > 0 && !car.siren) v = Math.min(v, Math.sqrt(1.6 * brake * d) + (this.mind.patience < 7 ? 5 : 3.6));
        if (halt) {
          v = Math.min(v, Math.sqrt(2 * brake * Math.max(0, d - 0.35)));
          if (d < 14) this.why = st.kind;
        }
        // On a boulevard the next light may hang right behind this junction.
        if (halt || d > -1.5) break;
      }
    if (style.law && !car.siren) v = this.zebra(v, brake);
    // Between two rows of cars one feels one's way.
    if (this.between && Math.abs(this.shift) > 0.6) v = Math.min(v, this.between);
    else if (Math.abs(this.shift) < 0.4) this.between = 0;
    this.v = this.watch(this.walls(v, brake), brake);
    // Shoved from behind he rolls on a little, red light or not, as far as there is room and nobody walks there.
    if (this.pushed > G.time && !this.gives && (!this.hold || this.lastGap > 1.6)) this.v = Math.max(this.v, 2.3);
    if (this.roam && style.law && (this.thinks = (this.thinks ?? car.uid) + 1) % 9 === 0) this.changeLane();
    if (this.green && G.time >= this.green) {
      if (this.hold?.pilot && car.speed < 0.6 && this.hold.speed < 0.6 && this.mind.patience < 12) this.complain();
      this.green = 0;
    }
  }

  walls(v, brake) {
    const { car, pts } = this;
    const reach = Math.min(24, Math.max(9, car.speed * 1.15 + 5));
    const r = car.width / 2 + 0.24;
    const top = car.pos.y + car.height * 0.9, low = car.pos.y + 0.32;
    const solid = G.world.solid;
    let x, z, hit;
    const wall = (o) => {
      if (hit || o.y0 > top || o.y1 < low) return;
      const t = clamp((x - o.ax) * o.tx + (z - o.az) * o.tz, 0, o.L);
      hit = (x - o.ax - o.tx * t) ** 2 + (z - o.az - o.tz * t) ** 2 < r * r;
    };
    const post = (o) => {
      if (!hit && o.ref !== 'bush' && o.y0 < top && o.y1 > low) hit = (x - o.x) ** 2 + (z - o.z) ** 2 < (r + o.r) ** 2;
    };
    const test = (shift) => {
      for (let i = this.at; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        if (p.s > this.s + reach) break;
        const len = q.s - p.s, n = Math.max(1, Math.ceil(len / 1.7));
        for (let j = 0; j < n; j++) {
          const d = p.s + j * len / n - this.s;
          if (d < car.length * 0.24) continue;
          const off = this.shift + (shift - this.shift) * clamp(d / 5, 0, 1);
          // How much room there is does not change from one look to the next.
          if (p.count !== solid.count || p.room.length !== n) {
            p.count = solid.count;
            p.room = new Array(n).fill(-1);
          }
          if (p.room[j] < 0) p.room[j] = solid.room(p.x + (q.x - p.x) * j / n, p.z + (q.z - p.z) * j / n, 3.4, low - 2.5, top + 2.5);
          if (p.room[j] > r + Math.abs(off) + 0.02) continue;
          x = p.x + (q.x - p.x) * j / n - p.tz * off;
          z = p.z + (q.z - p.z) * j / n + p.tx * off;
          hit = false;
          solid.near(x, z, r + 0.6, wall, post);
          if (hit) return d;
        }
      }
      return Infinity;
    };
    const gap = test(this.wantShift);
    this.wallShift = null;
    if (!Number.isFinite(gap)) return v;
    for (const off of [-0.75, 0.75, -1.45, 1.25, -2.2, 2.05]) {
      const want = this.wantShift + off;
      if (Math.abs(want) > 2.4 || Number.isFinite(test(want))) continue;
      this.wallShift = want;
      return Math.min(v, Math.sqrt(11 + 2 * brake * Math.max(0, gap - 5)));
    }
    this.why ||= 'obstacle';
    return Math.min(v, Math.sqrt(0.48 + 2 * brake * Math.max(0, gap - car.length / 2 - 2.1)));
  }

  /** No room behind the junction: he waits before it, or nobody gets through any more. */
  fullBehind(st, d) {
    const o = this.hold;
    if (d < -0.8 || !o?.spec || !o.pilot || o.speed > 1.4 || st.entered || this.blocked > 14 || !this.lastGap) return false;
    // Where its tail is, counted from the far edge of the junction.
    const rear = this.s + this.car.length / 2 + this.lastGap - (st.exit ?? st.s);
    return rear > -((st.exit ?? st.s) - st.s) && !roomBehind(rear, this.car.length);
  }

  /** The next junction, if this car can not wait between it and `st`. */
  twin(st) {
    const next = this.stops[this.stops.indexOf(st) + 1];
    return next && next.s - (st.exit ?? st.s) < this.car.length + 4 ? next : null;
  }
  letGo(st) {
    const locks = junctions.get(G.world)?.get(st.node);
    const i = locks ? locks.findIndex((lock) => lock.p === this && lock.st === st) : -1;
    if (i >= 0) locks.splice(i, 1);
  }

  /** Somebody with priority about to reach the junction, whose way crosses this one. */
  clearJunction(st, d) {
    if (this.ghost > G.time) return true;
    const w = G.world;
    let claims = junctions.get(w);
    if (!claims) junctions.set(w, (claims = new Map()));
    const locks = claims.get(st.node);
    let mine = null;
    if (locks)
      for (let i = locks.length - 1; i >= 0; i--) {
        const lock = locks[i];
        const { p } = lock;
        if (p.car.pilot !== p || p.car.gone || p.car.wrecked || !p.stops.includes(lock.st) ||
          p.s > (lock.st.exit ?? lock.st.s) + p.car.length / 2 + 0.7 ||
          (lock.until < G.time && !(p.s + p.car.length / 2 > lock.st.s + 0.5 && lock.until + 12 > G.time))) {
          locks.splice(i, 1);
          if (p === this) st.entered = false;
        } else if (p === this && lock.st === st) mine = lock;
      }
    if (mine) {
      if (d < -0.2) st.entered = true;
      if (this.car.speed > 1) mine.until = G.time + 4;
      return true;
    }
    const meets = (q) => q.road !== st.road && (!q.way || !st.way || waysCross(st.way, q.way));
    st.waited ??= G.time;
    // Each in the other's way: after a while the one who came first moves, then anybody.
    const long = G.time - st.waited - 7;
    if (locks?.some((lock) => lock.p !== this && meets(lock.st) &&
      !(lock.p.car.speed < 0.3 && lock.p.why !== 'zebra' && long > (this.car.uid < lock.p.car.uid ? 0 : 6)))) return false;
    for (const o of G.vehicles.list) {
      const p = o.pilot, q = p?.approach;
      if (!q || o === this.car || q.node !== st.node || q.road === st.road || o.wrecked) continue;
      const gap = q.s - p.s - o.length / 2 - 0.6;
      if (gap > 6 + Math.max(o.speed, 0) * 1.6 || gap < -o.length - 3 || p.why === 'signal' || p.hold || p.gives) continue;
      if (!meets(q)) continue;
      if ((q.entered && !(o.speed < 0.3 && long > (this.car.uid < o.uid ? 0 : 6))) || o.siren || (!this.car.siren && G.time - st.waited < 3.2 &&
        (q.rank > st.rank || (q.rank === st.rank && o.uid < this.car.uid && gap < d + 4)))) return false;
    }
    if (d < Math.max(6, Math.max(0, this.car.speed) * 0.85) && (!this.hold || this.hold.speed > 2)) {
      const lock = { p: this, st, until: G.time + 4 };
      if (locks) locks.push(lock);
      else claims.set(st.node, [lock]);
    }
    return true;
  }

  /** People on a zebra go first; whoever still waits at the kerb depends on who is driving. */
  zebra(v, brake) {
    const { car } = this;
    const u = Math.max(0, car.speed);
    this.gives = null;
    for (const z of this.zebras) {
      const d = z.s - this.s - car.length / 2 - 2.7;
      if (z.s + 2 < this.s) continue;
      if (d > 8 + u * u / (2 * brake)) break;
      const people = peopleAt(z.c);
      const lane = (z.off + this.shift) * z.dir;
      // On it already: on, unless somebody is right before the bonnet, which `watch` sees.
      if (d < -1.2) continue;
      const over = people.length > 0 && yields(lane, car.width / 2, people, this.giving || (z.since && G.time - z.since > 0));
      // Nor does one stop on it when the queue ahead leaves no room.
      const full = this.hold?.spec && this.hold.speed < 1 && this.lastGap > 0 && this.lastGap + this.s + car.length / 2 < z.s + 2.4 + car.length && this.lastGap + this.s + car.length / 2 > z.s;
      if (!over && !full) {
        z.since = 0;
        continue;
      }
      if (!canStop(u, d + 0.6)) continue;
      if (over) {
        this.gives = z.c;
        z.since ||= G.time;
        // Nobody waits for ever for one who does not come.
        if (G.time - z.since > 14 && people.every((p) => p.waits || Math.abs(p.vb) < 0.1)) continue;
      }
      if (d < 7) this.why ||= 'zebra';
      v = Math.min(v, d < 0.35 ? 0 : stopWithin(d - 0.3, brake));
    }
    return v;
  }

  /** Two or more lanes a side: past the slow one, if the next lane is really quicker and nobody there has to brake for it. */
  changeLane() {
    const { car } = this;
    if (this.hold?.police || G.time < (this.settled ?? 0) || Math.abs(this.shift) > 0.4 || car.speed < 1.5 || car.length > 9 || this.end !== null || Math.abs(this.angle) > 0.1) return;
    const leg = this.legs.find((l) => l.to > this.s);
    if (!leg || leg.from > this.s || leg.turns || leg.last || leg.to - this.s < 28 + car.speed * 2.2) return;
    const list = lanes(leg.road, leg.dir);
    if (list.length < 2) return;
    const want = Math.min(LIMIT[leg.road.cls] * this.pace, this.max ?? 99);
    const s = Math.sin(car.heading), c = Math.cos(car.heading);
    for (const k of [leg.k + 1, leg.k - 1]) {
      if (k < 0 || k >= list.length) continue;
      const side = list[leg.k] - list[k]; // positive: to the left
      const [here, there, back] = [{ gap: 1e3, v: want }, { gap: 1e3, v: want }, { gap: 1e3, v: 0 }];
      let free = true;
      for (const o of G.vehicles.list) {
        if (o === car || Math.abs(o.pos.y - car.pos.y) > 3) continue;
        const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z;
        const f = dx * s + dz * c;
        if (f > 75 || f < -55) continue;
        const l = dx * c - dz * s;
        const gap = Math.abs(f) - (o.length + car.length) / 2;
        const his = Math.max(0, o.vx * s + o.vz * c);
        if (Math.abs(l - side) < 1.7) {
          if (gap < 1.5) free = false;
          else if (f > 0 && gap < there.gap) Object.assign(there, { gap, v: his });
          else if (f < 0 && gap < back.gap) Object.assign(back, { gap, v: his, v0: his + 1.5 });
        } else if (f > 0 && Math.abs(l) < 1.7 && gap < here.gap) Object.assign(here, { gap, v: his });
      }
      // The kerb lane is home, once nobody is there to be passed.
      const bias = k < leg.k ? 0.25 : -0.1;
      if (!free || !wantsLane({ v: car.speed, v0: want }, here, there, back, { polite: this.mind.polite, changes: this.mind.changes, bias })) continue;
      return this.toLane(leg, k, side);
    }
  }
  toLane(leg, k, side) {
    const { car } = this;
    const n = G.world.nearestRoad(car.pos.x, car.pos.z, (r) => r === leg.road);
    if (!n) return;
    const rest = this.legs.slice(this.legs.indexOf(leg) + 1);
    const list = lanes(leg.road, leg.dir);
    this.lane = (k + 0.5) / list.length;
    Object.assign(this, { pts: [], stops: [], zebras: [], legs: [], at: 0, len: 0, end: null, gives: null, s: 0 });
    const before = this.fromCurb;
    this.lead = 9 + car.speed * 1.7;
    this.addLeg({ road: leg.road, dir: leg.dir, start: n.s }, false, leg.next);
    this.lead = 0;
    this.fromCurb = before;
    rest.forEach((l) => this.addLeg({ road: l.road, dir: l.dir }, l.last, l.next));
    this.settled = G.time + rnd(5, 9);
    if (car.ambient) {
      car.ambient.blink = true;
      car.ambient.blinkTill = G.time + 2.4;
      // The hasty ones find that a signal gives away what one is up to.
      if (this.mind.patience > 3) car.blink = side > 0 ? -1 : 1;
    }
  }

  /** Cars and people on the path. Also decides whether to swing round something that will not move. */
  watch(v, brake) {
    const { car, pts, style } = this;
    const u = Math.max(0, car.speed);
    const reach = Math.max(20, car.length + 6 + u * 1.7 + u * u / 10);
    // In a deadlock everyone folds the mirrors and creeps by.
    const squeeze = Math.min(0.45, Math.max(0, this.blocked - 12) * 0.03);
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    // The stretch ahead, worked out once for all who may stand on it: start, direction, length, distance along the way.
    let ahead = 0;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = this.at; i < pts.length - 1 && pts[i].s < this.s + reach; i++) {
      const p = pts[i];
      const n = pts[i + 1];
      const len = n.s - p.s;
      const tx = (n.x - p.x) / len, tz = (n.z - p.z) / len;
      const px = p.x - tz * this.shift, pz = p.z + tx * this.shift;
      const ex = px + tx * len, ez = pz + tz * len;
      if (px < x0) x0 = px;
      if (ex < x0) x0 = ex;
      if (px > x1) x1 = px;
      if (ex > x1) x1 = ex;
      if (pz < z0) z0 = pz;
      if (ez < z0) z0 = ez;
      if (pz > z1) z1 = pz;
      if (ez > z1) z1 = ez;
      if (ahead + 6 > WAY.length) break;
      WAY[ahead] = px;
      WAY[ahead + 1] = pz;
      WAY[ahead + 2] = tx;
      WAY[ahead + 3] = tz;
      WAY[ahead + 4] = len;
      WAY[ahead + 5] = p.s;
      ahead += 6;
    }
    const e = EYE;
    e.x = car.pos.x;
    e.y = car.pos.y;
    e.z = car.pos.z;
    e.fx = fx;
    e.fz = fz;
    e.s = this.s;
    e.reach = reach;
    e.half = car.length / 2;
    e.wide = car.width / 2;
    e.squeeze = squeeze;
    e.ahead = ahead;
    e.x0 = x0;
    e.x1 = x1;
    e.z0 = z0;
    e.z1 = z1;
    e.gap = 1e9;
    e.their = 0;
    e.hold = null;
    const chase = this.target?.ride ?? this.target?.vehicle ?? this.target;
    const sin = Math.sin(car.heading), cos = Math.cos(car.heading);
    // The last way out of a knot of traffic cars: one of them passes the others that stand across or against it.
    const knot = this.hold;
    if (car.ambient && this.blocked > 30 && knot?.ambient && across(car, knot)) this.ghost = G.time + 8;
    let emergency = null;
    let evasive = 0;
    const cars = G.vehicles.ranked();
    // The row is that of the last frame: a metre and a half more.
    for (let i = cars.from(car.pos.x - reach - 9.5); i < cars.on.length && cars.x[i] < car.pos.x + reach + 9.5; i++) {
      const o = cars.on[i];
      if (o === car || o === chase || Math.abs(o.pos.y - car.pos.y) > 3) continue;
      const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z;
      if (dx * dx + dz * dz > (reach + 8) ** 2) continue;
      if (passes(car, o)) {
        const r = (car.length + o.length) / 2 + 0.3;
        if (this.ghost > G.time && dx * dx + dz * dz < r * r) this.ghost = Math.max(this.ghost, G.time + 2);
        continue;
      }
      const forward = dx * sin + dz * cos, left = dx * cos - dz * sin;
      const align = Math.sin(o.heading) * sin + Math.cos(o.heading) * cos;
      // One that stands ahead with its lights on is an obstacle like any other.
      if (o.siren && forward < (o.speed > 1 ? 16 : 0) && forward > -45 && Math.abs(left) < 5 && Math.abs(align) > 0.7) emergency = o;
      see(o.pos.x, o.pos.z, o.width / 2, o.length / 2, o.heading, o.vx, o.vz, o);
      if (o === G.player?.vehicle && o.speed > 6) {
        const vx = o.vx - car.vx, vz = o.vz - car.vz;
        const t = clamp(-(dx * vx + dz * vz) / (vx * vx + vz * vz || 1), 0, 1.05);
        if (t > 0 && (dx + vx * t) ** 2 + (dz + vz * t) ** 2 < 9 && (align < 0.6 || o.speed > u + 7)) {
          evasive = left >= 0 ? 0.85 : -0.65;
          if (G.time > (this.honked ?? 0)) this.complain();
          if (forward > 0) v = Math.min(v, Math.max(0, u - 4));
        }
      }
    }
    G.vehicles.around?.(car.pos.x, car.pos.z, Math.min(reach, 42), parkedOne);
    if (style !== STYLE.chase) {
      // Whoever rides along in this very car is not in its way.
      if (G.player && !G.player.vehicle && !car.riders.includes(G.player)) walker(G.player);
      const people = G.peds?.ranked();
      if (people) for (let i = people.from(car.pos.x - reach - 1.4); i < people.on.length && people.x[i] < car.pos.x + reach + 1.4; i++) walker(people.on[i]);
    }
    const { hold, gap, their } = e;
    if (hold) {
      this.lat = e.lat;
      this.holdHalf = e.held;
    }
    // Hemmed in, one no longer pulls over: getting out of there is what helps the siren.
    if (this.blocked > 10) emergency = null;
    if (emergency && !car.siren) {
      this.wantShift = 0.95;
      this.why = 'siren';
      v = Math.min(v, 1.5);
    } else if (evasive) this.wantShift = evasive;
    this.hold = hold;
    this.lastGap = hold ? gap : 0;
    // A parked car that stays in the way (a street or a corner too narrow): it is honked at, and its owner comes out to drive it away.
    const left = hold?.spec && (hold.parked || hold.bike) && !hold.pilot && !hold.driver && !hold.mission && !hold.stolen && !hold.wrecked;
    if (((hold?.hw && !hold.spec) || left) && Math.abs(car.speed) < 0.5) {
      if (this.sat?.rec !== hold || G.time - this.sat.last > 8) this.sat = { rec: hold, t: G.time };
      this.sat.last = G.time;
      if (G.time - this.sat.t > 18 && G.time > (this.towed ?? 0)) {
        this.towed = G.time + 30;
        this.complain();
        G.traffic?.moveOut?.(hold);
      }
    }
    if (!hold) {
      this.blocked = Math.max(0, this.blocked - 0.3);
      // Honked at from behind: to the side, a little slower, until he has gone by.
      if (this.courtesy > G.time && !emergency && !evasive) {
        this.wantShift = 0.85;
        return Math.min(v, 7);
      }
      if (!emergency && !evasive && Math.abs(this.wantShift) > 0.05 && !this.beside()) this.wantShift = 0;
      return v;
    }
    // Somebody who stands in the street and does not budge is driven round like a parked car.
    const still = Math.abs(hold.speed ?? 0) < 0.6 && (hold.spec || hold.hw || (this.blocked > 2.5 && !this.gives));
    const back = Math.max(0, their);
    // Behind a bus at its stop one leaves the room to swing out.
    const off = hold.spec && !hold.pilot && hold.length > 6 && style.law ? 1.6 : 0;
    const space = Math.max(0, gap - off - Math.max(0.95, style.gap * 0.72) - Math.max(0, -their) * 0.35);
    const safe = Math.sqrt(back * back + 2 * brake * space);
    const desired = Math.max(0.5, v);
    // How far apart and how briskly differs from driver to driver (after highway-traffic-simulator, MIT, own words).
    const [near, foot] = style.law ? [this.near, this.foot] : [1, 1];
    const headway = off + Math.max(1, style.gap * 0.68) * near + Math.max(0, u * 0.85 * near + u * (u - back) / (2 * Math.sqrt(2.1 * brake)));
    const idm = 2.1 * foot * (1 - Math.min(2, u / desired) ** 4 - (headway / Math.max(gap, 0.25)) ** 2);
    // No harder on the brake than the distance asks for: whoever comes round a corner behind a queue rolls up to it.
    const asked = (u * u - back * back) / (2 * Math.max(0.4, space));
    const out = Math.min(v, safe, Math.max(0, u + clamp(idm, -Math.max(1.6, asked * 1.25), 2.1) * 0.75));
    if (out < 1) {
      this.blocked += 0.09;
      if (!this.why) this.why = 'blocked';
      if (this.blocked > (hold.makeWay ? 3 : this.mind.patience) && G.time > (this.honked ?? 0) && !this.reasoned(hold)) {
        if (hold.spec || hold.makeWay?.(car)) this.complain();
      }
    }
    const waiting = this.reasoned(hold);
    if (this.blocked > (car.uid < hold.uid ? 7 : 13) && !this.reverse && this.waitsForItself()) this.makeSpace();
    // Whoever is hemmed in from the front asks the one behind for room, and so on to the end of the queue.
    else if (this.asked > G.time && !this.reverse && Math.abs(car.speed) < 0.5) this.makeSpace();
    else if (this.blocked > 10 && gap < 1.6 && still && !waiting && hold === G.player?.vehicle && G.time > (this.spaced ?? 0)) {
      this.spaced = G.time + 9;
      this.makeSpace();
    }
    const secondRow = hold.blink === -2 && this.blocked > 0.85;
    if ((still && !waiting && (!hold.pilot || secondRow || this.blocked > 5)) || (their < -0.5 && gap < 22)) {
      this.swing(hold, their);
      // Out on the other half and somebody comes: both take the foot off, and there is room for one of them.
      if (their < -0.5 && this.shift < -0.7 && style.law) return Math.min(out, gap < 9 ? 0.6 : 3.5);
    }
    // On two wheels one goes past the queue to the front.
    else if (still && waiting && car.bike && hold.spec && !hold.bike && gap < 9 && this.approach?.s - this.s > 4) this.filter(hold);
    else if (style.law && their > 0.4 && v > their + 2.2 && gap < 16 + their) this.overtake(hold, v, their, gap);
    else this.behind = 0;
    return out;
  }

  /** Does it stand there for a reason one can see from behind? */
  reasoned(o) {
    for (let i = 0; i < 6 && o?.pilot; i++, o = o.pilot.hold) if (/signal|yield|zebra|siren/.test(o.pilot.why)) return true;
    return false;
  }

  /** The hand on the horn, or the lights where somebody else has just honked. */
  complain() {
    const { car } = this;
    this.honked = G.time + rnd(6, 14);
    if (this.mute) return;
    if (!car.ambient || G.time > quiet) {
      if (car.ambient) quiet = G.time + rnd(3, 9);
      car.honk(rnd(0.14, 0.32));
    }
    if (car.ambient) {
      car.ambient.flashWasOn = car.lights;
      car.lights = car.lights ? 0 : true;
      car.ambient.flash = G.time + 0.22;
    }
  }

  /** Everybody ahead waits for the next one, and the last one waits for this car. */
  waitsForItself() {
    let o = this.hold;
    for (let i = 0; i < 5 && o; i++, o = o.pilot?.hold) if (o.pilot?.hold === this.car) return true;
    return false;
  }

  /** Back a little, or have the one behind do it first. */
  makeSpace() {
    const { car } = this;
    if (!this.rearBlocked(2.4)) {
      this.asked = 0;
      return this.backUp(true);
    }
    for (const o of G.vehicles.list) {
      if (o === car || !o.pilot || o.pilot.hold !== car) continue;
      o.pilot.asked = G.time + 3;
    }
  }

  /** Room to pass: keep left of a standing car, right of an oncoming one. */
  swing(o, their) {
    // After a long wait one squeezes through.
    const tight = this.blocked > 9;
    const road = this.pts[this.at]?.road;
    // Having made room on the right it now faces a car at the kerb: back to the line.
    if (this.wantShift > 0 && this.lat < 0 && Math.abs(their) < 0.5 && !o.spec) return void (this.wantShift = 0);
    const need = this.holdHalf + this.car.width / 2 + (tight ? 0.12 : 0.35);
    // Where it stands, counted to the right of the path.
    const its = this.shift - (this.lat ?? 0);
    if (their < -0.5) return void ((road || this.blocked > 8) && (this.wantShift = clamp(its + need, 0, 0.9)));
    // Within a junction one keeps to the line, unless nothing moves there any more.
    if (road?.round || (!road && this.blocked < 8) || (this.approach?.s - this.s < 10 && this.blocked < 5)) return;
    const { car } = this;
    const s = Math.sin(car.heading);
    const c = Math.cos(car.heading);
    const sides = [its - need - (tight ? 0.1 : 0.27), its + need + (tight ? 0.1 : 0.27)];
    // One that stands nose to nose is passed on the right, back in the proper lane.
    if (Math.sin(o.heading ?? car.heading) * s + Math.cos(o.heading ?? car.heading) * c < -0.5) sides.reverse();
    const patient = this.blocked < 15;
    for (const want of sides) {
      if (want < (tight ? -4.4 : -3.5) || want > 2.1 || (want > Math.max(0, this.shift) && this.blocked < 4)) continue;
      const shift = want - this.shift;
      const blocked = G.vehicles.list.some((q) => {
        if (q === car || q === o || Math.abs(q.pos.y - car.pos.y) > 2) return false;
        const dx = q.pos.x - car.pos.x, dz = q.pos.z - car.pos.z;
        const f = dx * s + dz * c, l = dx * c - dz * s;
        // After a while only what is close by, or coming, still counts.
        const near = (car.length + q.length) / 2;
        const back = q.speed > 2 ? 8 : near - 0.8;
        const ahead = patient ? 48 : q.speed > 1 ? 34 : near + (o.length ?? 4) + 5;
        return f > -back && f < ahead && Math.abs(l + shift) < (car.width + q.width) / 2 + 0.5;
      });
      if (blocked) continue;
      this.pass = o;
      this.wantShift = want;
      return;
    }
  }
  /** Between the lanes to the front of the queue. */
  filter(o) {
    const need = this.holdHalf + this.car.width / 2 + 0.42;
    const its = this.shift - (this.lat ?? 0);
    const want = its - need;
    if (want < -2.9 || this.oncoming(26, want)) return;
    this.pass = o;
    this.wantShift = want;
    this.between = 5;
    this.why = '';
  }
  /** Anybody coming the other way within `free` metres where the car would be with this shift? */
  oncoming(free, shift) {
    const { car } = this;
    const s = Math.sin(car.heading), c = Math.cos(car.heading);
    const side = shift - this.shift;
    return G.vehicles.list.some((q) => {
      if (q === car || q === this.pass || Math.abs(q.pos.y - car.pos.y) > 3) return false;
      const dx = q.pos.x - car.pos.x, dz = q.pos.z - car.pos.z;
      const f = dx * s + dz * c;
      if (f < -8 || f > free) return false;
      const along = q.vx * s + q.vz * c;
      const l = dx * c - dz * s;
      return Math.abs(l + side) < (car.width + q.width) / 2 + 0.9 && (along < -0.5 || q !== this.hold);
    });
  }
  /** Something slow ahead, a tractor or a bicycle, and the other half of the road free for long enough: past it. */
  overtake(o, v, their, gap) {
    const { car } = this;
    this.behind = (this.behind ?? 0) + 0.1;
    const road = this.pts[this.at]?.road;
    if (this.behind < 1.6 + this.mind.near * 1.5 || !road || road.round || road.link || road.bridge || car.length > 9 || o.police || o.siren || Math.abs(this.angle) > 0.08) return;
    if (their > (o.bike ? 7 : 0.62 * v)) return;
    const { own: mine, free } = passRoom(Math.max(car.speed, their + 2.5), their, o.length + car.length + Math.max(0, gap));
    if ((this.approach && this.approach.s - this.s < mine + 14) || this.zebras.some((z) => z.s > this.s && z.s - this.s < mine + 4)) return;
    const its = this.shift - (this.lat ?? 0);
    const want = its - (this.holdHalf + car.width / 2 + (o.bike ? 0.75 : 0.4));
    const leg = this.legs.find((l) => l.to > this.s);
    const off = leg && lanes(leg.road, leg.dir)[leg.k];
    // Off the road on the far side, or no way to see what comes.
    if (off === undefined || want > -0.4 || off + want - car.width / 2 < -road.width / 2 + 0.35 || this.oncoming(road.oneway ? mine : free, want)) return;
    this.pass = o;
    this.wantShift = want;
    if (car.ambient && this.mind.patience > 3) {
      car.ambient.blink = true;
      car.ambient.blinkTill = G.time + 2;
      car.blink = -1;
    }
  }
  beside() {
    const { car } = this;
    if (this.pass && !this.pass.gone) {
      const o = this.pass.pos ?? this.pass;
      const [l, f] = car.local(o.x, o.z);
      if (Math.abs(l) < 6 && f > -(car.length + (this.pass.length ?? this.pass.hl * 2)) / 2 - 3 && f < 22) return true;
    }
    this.pass = null;
    for (const o of G.vehicles.list) {
      if (o === car) continue;
      const [l, f] = car.local(o.pos.x, o.pos.z);
      if (Math.abs(l) < 4 && f > -car.length / 2 - o.length / 2 - 1 && f < car.length / 2 + o.length / 2 + 3) return true;
    }
    return false;
  }

  unstick(dt, v) {
    const { car } = this;
    const trying = (!this.hold || (this.why === 'obstacle' && !this.hold.spec && this.hold.hw)) && (!this.why || this.why === 'obstacle') && (v > 0.22 || this.why === 'obstacle');
    if (trying && Math.abs(car.speed) < 0.29) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 1.7) {
      this.backUp(true);
    }
  }

  rearBlocked(extra) {
    const { car } = this;
    const { x, y, z } = car.pos;
    const s = Math.sin(car.heading), c = Math.cos(car.heading);
    const blocks = (p, w, n) => {
      const dx = p.x - x, dz = p.z - z;
      if (Math.abs(p.y - y) > 2 || dx * dx + dz * dz > 169) return false;
      const f = dx * s + dz * c;
      return f < 0 && f > -(car.length + n) / 2 - extra && Math.abs(dx * c - dz * s) < (car.width + w) / 2 + 0.3;
    };
    for (const o of G.vehicles.list) if (o !== car && blocks(o.pos, o.width, o.length)) return true;
    let parked = false;
    G.vehicles.around?.(x, z, car.length + 4, (r) => {
      const a = Math.abs(Math.sin(r.h - car.heading)), b = Math.abs(Math.cos(r.h - car.heading));
      if (blocks({ x: r.x, y: r.y ?? y, z: r.z }, 2 * (r.hl * a + r.hw * b), 2 * (r.hl * b + r.hw * a))) parked = true;
    });
    if (parked) return true;
    if (G.player?.pos && !G.player.vehicle && !car.riders.includes(G.player) && blocks(G.player.pos, 0.75, 0.75)) return true;
    for (const p of G.peds?.crowd ?? []) if (p?.pos && !p.vehicle && blocks(p.pos, 0.75, 0.75)) return true;
    return false;
  }

  backUp(replan) {
    if (this.rearBlocked(2.4)) return;
    // Stuck at the same spot again: a longer run back each time, up to a car length or so.
    const { x, z } = this.car.pos;
    const again = this.jam && G.time - this.jam.time < 25 && Math.hypot(x - this.jam.x, z - this.jam.z) < 7;
    this.jam = { x, z, time: G.time, n: again ? this.jam.n + 1 : 0 };
    this.reverse = true;
    this.back = 1.25 + Math.min(3, this.jam.n) * 0.9;
    this.backAngle = -Math.sign(this.angle || 1) * 0.48;
    this.replan = replan;
    this.stuck = 0;
  }
}
