/** All vehicles: the live ones that drive and crash, and the thousands standing at the kerb until somebody needs one. */
import { G, clamp, seeded } from '../core/g.js';
import { ALIAS, SPECS, pickPaint } from './specs.js';
import { Models } from './models.js';
import { passes } from './pilot.js';
import { Vehicle } from './vehicle.js';
import { parkedPlate, signs } from './signs.js';
import { parking, roadsAt } from './lanes.js';
import { Row } from '../core/row.js';

const CELL = 24;
const key = (x, z) => Math.floor((x + 8000) / CELL) * 4096 + Math.floor((z + 8000) / CELL);

export class Vehicles {
  constructor() {
    this.list = [];
    this.row = new Row();
    this.pairs = [];
    this.cells = new Map();
    /** Lamps and other furniture run over, until somebody has put them up again. */
    this.felled = [];
    this.park();
    G.on('explosion', (e) => this.blast(e));
  }

  spec(id) {
    const s = SPECS[ALIAS[id] ?? id];
    if (!s || !Models.list[s.id]) return null;
    return (s.full ??= { ...s, ...Models.list[s.id].index });
  }

  spawn(id, opts = {}) {
    const spec = this.spec(id) ?? this.spec('lineo');
    const o = { ...opts };
    if (id === 'taxi') o.taxi = true;
    if (id === 'police') o.police = true;
    const v = new Vehicle(spec, o);
    this.list.push(v);
    this.row.stale = this.row.other = true;
    this.longest = Math.max(this.longest ?? 0, v.length + 0.2);
    return v;
  }
  /** The live ones from west to east, for whoever looks for those near a point: see core/row.js. */
  ranked() {
    return this.row.sort(this.list);
  }
  /** Where a vehicle can stand at p: there, or behind whatever stands there already, never inside it. */
  behind(id, p, h) {
    const [s, c] = [Math.sin(h), Math.cos(h)];
    const { length = 4.4, width = 1.8 } = this.spec(id) ?? {};
    const taken = (o) => {
      if (o.gone || Math.abs(o.pos.y - (p.y ?? o.pos.y)) > 3) return false;
      const [dx, dz] = [o.pos.x - p.x, o.pos.z - p.z];
      return Math.abs(dx * c - dz * s) < (width + o.width) / 2 && Math.abs(dx * s + dz * c) < (length + o.length) / 2 + 0.3;
    };
    for (let i = 0; i < 12 && this.list.some(taken); i++) p = { ...p, x: p.x - s * (length + 2), z: p.z - c * (length + 2) };
    return p;
  }

  drop(v) {
    const i = this.list.indexOf(v);
    if (i >= 0) this.list.splice(i, 1);
    this.row.stale = this.row.other = true;
  }

  nearest(x, z, max = 1e9, ok = null) {
    let best = null;
    let bd = max * max;
    for (const v of this.list) {
      const d = (v.pos.x - x) ** 2 + (v.pos.z - z) ** 2;
      if (d < bd && (!ok || ok(v))) [best, bd] = [v, d];
    }
    return best;
  }

  /** The vehicle a person at x,z could get into: distance to its side, not to its middle. Parked ones count, one's own or a mission's comes first. A mission's locked one is its own affair: somebody to follow, not to rob. */
  reach(x, z, y, max = 2.2) {
    let best = null;
    let bd = max;
    const test = (o, h, half, long) => {
      if (o.mission && o.locked) return;
      const s = Math.sin(h);
      const c = Math.cos(h);
      const dx = x - (o.pos?.x ?? o.x);
      const dz = z - (o.pos?.z ?? o.z);
      if (Math.abs((o.pos?.y ?? o.y) - y) > 1.6) return;
      const d = Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - half), Math.max(0, Math.abs(dx * s + dz * c) - long));
      const near = d - (o.mission ? 2.6 : o.owned || o.authorized ? 1.5 : 0);
      if (d < max && near < bd) [best, bd] = [o, near];
    };
    for (const v of this.list) if (!v.wrecked && v.spec.class !== 'rail') test(v, v.heading, v.width / 2, v.length / 2);
    this.around(x, z, 8, (r) => test(r, r.h, r.hw, r.hl));
    return best;
  }

  // ---- parked cars ------------------------------------------------------------------------------------------------
  park() {
    const w = G.world;
    const r = seeded(2013);
    const pool = Object.values(SPECS).filter((s) => s.parked && Models.list[s.id]);
    const sum = pool.reduce((a, s) => a + s.parked, 0);
    const pick = () => {
      let k = r() * sum;
      for (const s of pool) if ((k -= s.parked) <= 0) return s;
      return pool[0];
    };
    this.parkedCount = 0;
    const signals = (w.signals ?? []).map((s) => [s.x, s.z]);
    for (const [x, z, h0] of w.parked) {
      const n = w.nearestRoad(x, z);
      const u = r();
      let kerb = 0;
      if (n && n.d < n.road.width / 2 + 0.6) {
        if (n.d < n.road.width / 2 - 1.6) continue;
        const side = (x - n.x) * -n.tz + (z - n.z) * n.tx > 0 ? 1 : -1;
        const p = parking(n.road);
        if (!p || (p !== 2 && p !== side)) continue;
        if (u > (/tertiary|secondary/.test(n.road.cls) ? 0.72 : 0.8)) continue;
        // Corners stay clear, and so does the end of a dead end, where people turn round.
        const room = (node) => (roadsAt(w, node).length < 2 ? 20 : 9);
        if (n.s < room(n.road.a) || n.s > n.road.length - room(n.road.b)) continue;
        kerb = side;
      } else if (u > 0.55) continue;
      if (signals.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 500)) continue;
      let s = pick();
      // Lorries only stand at wide kerbs, away from the corners.
      const cramped = kerb && (n.road.width < 10 || n.s < 16 || n.s > n.road.length - 16);
      if (/truck|tractor/.test(s.class) && (r() < 0.8 || cramped)) s = SPECS.lineo;
      const { length, width, height } = this.spec(s.id);
      // On the right one parks in driving direction, mostly.
      const h = h0 + (r() < 0.12 ? Math.PI : 0) + (r() - 0.5) * 0.05;
      const rec = { id: s.id, x: x + (r() - 0.5) * 0.18, z: z + (r() - 0.5) * 0.18, h, hl: length / 2, hw: width / 2, top: height, color: pickPaint(s.id, r()) };
      // Wide ones stand with two wheels on the pavement and leave the lane free.
      const over = kerb * Math.max(0, width - 1.75);
      if (over) {
        rec.x -= n.tz * over;
        rec.z += n.tx * over;
      }
      let free = true;
      this.around(rec.x, rec.z, 8, (o) => {
        const d = Math.hypot(o.x - rec.x, o.z - rec.z);
        const along = Math.abs((o.x - rec.x) * Math.sin(h) + (o.z - rec.z) * Math.cos(h)) > d * 0.7;
        if (d < (along ? o.hl + rec.hl + 0.35 : o.hw + rec.hw + 0.3)) free = false;
      });
      // Lamps, signs, bollards and trees at the kerb keep their place, walls too.
      const [sh, ch] = [Math.sin(h), Math.cos(h)];
      const ground = w.terrain(rec.x, rec.z);
      w.solid.near(rec.x, rec.z, rec.hl + 1.5, (q) => {
        if (!free || q.y0 > ground + 1.2 || q.y1 < ground + 0.3) return;
        // The part of the wall between both sides, and between front and back of the car.
        let [from, to] = [0, q.L];
        const [dx, dz] = [q.ax - rec.x, q.az - rec.z];
        for (const [o, d, half] of [[dx * ch - dz * sh, q.tx * ch - q.tz * sh, rec.hw - 0.1], [dx * sh + dz * ch, q.tx * sh + q.tz * ch, rec.hl - 0.1]]) {
          if (Math.abs(d) < 1e-6) {
            if (Math.abs(o) > half) return;
            continue;
          }
          const [a, b] = [(-half - o) / d, (half - o) / d];
          from = Math.max(from, Math.min(a, b));
          to = Math.min(to, Math.max(a, b));
        }
        if (from < to) free = false;
      }, (p) => {
        const [dx, dz] = [p.x - rec.x, p.z - rec.z];
        if (Math.abs(dx * sh + dz * ch) < rec.hl + p.r && Math.abs(dx * ch - dz * sh) < rec.hw + p.r) free = false;
      });
      if (!free) continue;
      this.stand(rec);
    }
  }

  /** Puts a record at the kerb: field instance plus grid entry. */
  stand(rec) {
    const w = G.world;
    const s = Math.sin(rec.h);
    const c = Math.cos(rec.h);
    const top = (rec.y ?? w.terrain(rec.x, rec.z)) + 1.2;
    const a = rec.hl * 0.6;
    const b = rec.hw * 0.8;
    const f = w.height(rec.x + s * a, rec.z + c * a, top);
    const k = w.height(rec.x - s * a, rec.z - c * a, top);
    const l = w.height(rec.x + c * b, rec.z - s * b, top);
    const q = w.height(rec.x - c * b, rec.z + s * b, top);
    rec.y = Math.max((f + k) / 2, (l + q) / 2) - 0.01;
    const bike = /scooter|courier|motor|bicycle/.test(rec.id);
    rec.handle = G.field.add(`car_${rec.id}`, rec.x, rec.y, rec.z, rec.h, 1, 1, 1, rec.color, -Math.atan2(f - k, 2 * a), bike ? -0.13 : Math.atan2(l - q, 2 * b));
    const id = key(rec.x, rec.z);
    let list = this.cells.get(id);
    if (!list) this.cells.set(id, (list = []));
    list.push(rec);
    this.parkedCount++;
  }

  around(x, z, r, fn) {
    const i0 = Math.floor((x - r + 8000) / CELL);
    const i1 = Math.floor((x + r + 8000) / CELL);
    const j0 = Math.floor((z - r + 8000) / CELL);
    const j1 = Math.floor((z + r + 8000) / CELL);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const list = this.cells.get(i * 4096 + j);
        if (list) for (let k = list.length - 1; k >= 0; k--) fn(list[k]);
      }
  }

  /** A parked car becomes a real one. */
  wake(rec) {
    if (rec instanceof Vehicle) return rec;
    const list = this.cells.get(key(rec.x, rec.z));
    const i = list?.indexOf(rec) ?? -1;
    if (i < 0) return null;
    list.splice(i, 1);
    this.parkedCount--;
    G.field.hide(rec.handle);
    const v = this.spawn(rec.id, { x: rec.x, z: rec.z, y: rec.y, heading: rec.h, color: rec.color, plate: signs().text[parkedPlate(rec.x, rec.z)], locked: rec.locked ?? true });
    v.parked = true;
    // As dusty as it stood there (models.js).
    const dust = rec.x * 3.17 + rec.z * 1.73;
    v.dirt = 0.1 + 0.5 * (dust - Math.floor(dust));
    return v;
  }
  /** And back again when nobody cares any more. */
  sleep(v) {
    this.stand({ id: v.id, x: v.pos.x, z: v.pos.z, y: v.pos.y, h: v.heading, hl: v.length / 2, hw: v.width / 2, top: v.height, color: v.paint, locked: v.locked });
    v.remove();
  }

  /** Street furniture that gave way: gone until nobody has looked for a while. */
  fell(p) {
    const { t, i } = p.handle ?? {};
    if (!t) return;
    this.felled.push({ p, m: t.m.slice(i * 16, i * 16 + 16), time: G.time });
    G.field.hide(p.handle);
  }
  repair() {
    const eye = G.camera.position;
    for (let k = this.felled.length - 1; k >= 0; k--) {
      const { p, m, time } = this.felled[k];
      if (G.time - time < 90 || Math.hypot(p.x - eye.x, p.z - eye.z) < 260) continue;
      this.felled.splice(k, 1);
      const { t, i } = p.handle;
      for (let j = 0; j < 16; j++) t.m[i * 16 + j] = m[j];
      G.field.dirty = true;
      p.gone = false;
    }
  }

  /** Takes parked cars out of the way, e.g. for a mission; with `id` and `heading` also all that would touch that
   *  vehicle there or bar its doors. */
  clear(x, z, r, id, heading = 0) {
    const s = id && this.spec(id);
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    this.around(x, z, s ? r + s.length / 2 : r, (o) => {
      const dx = o.x - x;
      const dz = o.z - z;
      if (dx * dx + dz * dz > r * r) {
        if (!s) return;
        const c = Math.abs(Math.cos(o.h - heading));
        const n = Math.abs(Math.sin(o.h - heading));
        if (Math.abs(dx * cos - dz * sin) > s.width / 2 + 0.9 + o.hw * c + o.hl * n) return;
        if (Math.abs(dx * sin + dz * cos) > s.length / 2 + 0.8 + o.hl * c + o.hw * n) return;
      }
      const list = this.cells.get(key(o.x, o.z));
      list.splice(list.indexOf(o), 1);
      this.parkedCount--;
      G.field.hide(o.handle);
    });
  }

  // ---- every frame ------------------------------------------------------------------------------------------------
  update(dt) {
    const { list, pairs } = this;
    for (let i = list.length - 1; i >= 0; i--) list[i]?.update(dt);
    this.row.stale = true;
    // Who touches whom: along the row only as far as the two can reach.
    const { on, x } = this.ranked();
    pairs.length = 0;
    for (let i = 0; i < on.length; i++) {
      const a = on[i];
      for (let j = i + 1; j < on.length && x[j] - x[i] < this.longest; j++) {
        const b = on[j];
        if (a.asleep && b.asleep) continue;
        const dx = a.pos.x - b.pos.x;
        const dz = a.pos.z - b.pos.z;
        const r = (a.length + b.length) / 2 + 0.2;
        if (dx * dx + dz * dz < r * r && Math.abs(a.pos.y - b.pos.y) < 1.8) pairs.push(a, b);
      }
    }
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i];
      const b = pairs[i + 1];
      if (!a.gone && !b.gone && !passes(a, b)) this.bump(a, b);
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      // Those that only rolled on (vehicle.js) have their turn with the next proper step.
      if (!a.asleep && !a.owed && a.vx * a.vx + a.vz * a.vz > 0.0025 && a.spec.class !== 'rail') this.touchParked(a);
    }
    if (G.frame % 30 === 0) {
      this.tidy();
      this.repair();
    }
  }

  circles(v) {
    const r = v.width / 2;
    const n = Math.max(2, Math.ceil(v.length / v.width) + 1);
    const out = (v.circ ??= Array.from({ length: n }, () => [0, 0]));
    const s = Math.sin(v.heading);
    const c = Math.cos(v.heading);
    for (let i = 0; i < n; i++) {
      const o = (v.length / 2 - r) * ((2 * i) / (n - 1) - 1);
      out[i][0] = v.pos.x + s * o;
      out[i][1] = v.pos.z + c * o;
    }
    return out;
  }

  bump(a, b) {
    const ca = this.circles(a);
    const cb = this.circles(b);
    const rr = (a.width + b.width) / 2;
    let deep = 0;
    let hit = null;
    for (const p of ca)
      for (const q of cb) {
        const dx = p[0] - q[0];
        const dz = p[1] - q[1];
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 1e-3;
        if (rr - d > deep) {
          deep = rr - d;
          hit = [dx / d, dz / d, q[0] + (dx / d) * (b.width / 2), q[1] + (dz / d) * (b.width / 2)];
        }
      }
    if (!hit) return;
    const [nx, nz, cx, cz] = hit;
    const sum = a.mass + b.mass;
    const push = Math.min(deep, 0.35);
    const ka = (push * b.mass) / sum;
    const kb = (push * a.mass) / sum;
    a.pos.x += nx * ka;
    a.pos.z += nz * ka;
    b.pos.x -= nx * kb;
    b.pos.z -= nz * kb;
    for (const v of [a, b]) [v.px, v.pz] = [v.pos.x, v.pos.z];
    const ax = cx - a.pos.x;
    const az = cz - a.pos.z;
    const bx = cx - b.pos.x;
    const bz = cz - b.pos.z;
    const vx = a.vx + a.w * az - b.vx - b.w * bz;
    const vz = a.vz - a.w * ax - b.vz + b.w * bx;
    const vn = vx * nx + vz * nz;
    if (vn >= 0) return;
    const la = az * nx - ax * nz;
    const lb = bz * nx - bx * nz;
    const j = (-(vn < -3 ? 1.18 : 1) * vn) / (1 / a.mass + 1 / b.mass + (la * la) / a.inertia + (lb * lb) / b.inertia);
    const tx = -nz;
    const tz = nx;
    // Paint against paint slows the player's car less, so that brushing past somebody does not hang on to it.
    const rub = a.mine || b.mine ? 0.1 : 0.25;
    const jt = clamp((-(vx * tx + vz * tz) * a.mass * b.mass) / sum / 2, -rub * j, rub * j);
    const jx = nx * j + tx * jt;
    const jz = nz * j + tz * jt;
    a.kick(jx, jz, ax, az);
    b.kick(-jx, -jz, bx, bz);
    a.hit(j / a.mass, cx, cz, b);
    b.hit(j / b.mass, cx, cz, a);
    if (a.driver === G.player || b.driver === G.player) {
      const other = a.driver === G.player ? b : a;
      // Bumper against bumper, hardly a knock: game/carlife.js asks how long it goes on.
      other.shoved = G.time;
      if (j / other.mass > 1.2) G.emit('rammed', { vehicle: other, by: G.player, power: j / other.mass, speed: -vn });
    }
  }

  touchParked(a) {
    const eye = G.camera.position;
    if (Math.hypot(eye.x - a.pos.x, eye.z - a.pos.z) > 260) return;
    const ca = this.circles(a);
    const ra = a.width / 2;
    let hit = null;
    const long = a.length / 2 + 0.6;
    this.around(a.pos.x, a.pos.z, a.length / 2 + 3.2, (o) => {
      if (hit || Math.abs(o.y - a.pos.y) > 1.8) return;
      const away = long + o.hl + o.hw;
      if ((o.x - a.pos.x) ** 2 + (o.z - a.pos.z) ** 2 > away * away) return;
      const s = Math.sin(o.h);
      const c = Math.cos(o.h);
      for (const [x, z] of ca) {
        const dx = x - o.x;
        const dz = z - o.z;
        const l = Math.max(0, Math.abs(dx * c - dz * s) - o.hw);
        const f = Math.max(0, Math.abs(dx * s + dz * c) - o.hl);
        if (l * l + f * f < ra * ra) return void (hit = o);
      }
    });
    if (hit) {
      const v = this.wake(hit);
      if (v) this.bump(a, v);
    }
  }

  /**
   * Pushes a person out of cars. Returns the vehicle or parked record touched, or null.
   */
  block(pos, r, y) {
    let hit = null;
    const one = (ox, oz, oy, h, hw, hl, top, who) => {
      if (y > oy + top * 0.75 || y + 1.6 < oy) return;
      const s = Math.sin(h);
      const c = Math.cos(h);
      const dx = pos.x - ox;
      const dz = pos.z - oz;
      let l = dx * c - dz * s;
      let f = dx * s + dz * c;
      const ox2 = Math.abs(l) - hw;
      const of2 = Math.abs(f) - hl;
      if (ox2 >= r || of2 >= r) return;
      if (ox2 > 0 && of2 > 0) {
        const d = Math.hypot(ox2, of2);
        if (d >= r) return;
        l += (Math.sign(l) * ox2 * (r - d)) / d;
        f += (Math.sign(f) * of2 * (r - d)) / d;
      } else if (ox2 > of2) l = Math.sign(l || 1) * (hw + r);
      else f = Math.sign(f || 1) * (hl + r);
      pos.x = ox + l * c + f * s;
      pos.z = oz - l * s + f * c;
      hit = who;
    };
    const { on, x } = this.ranked();
    for (let i = this.row.from(pos.x - 9); i < on.length && x[i] < pos.x + 9; i++) {
      const v = on[i];
      if ((v.pos.x - pos.x) ** 2 + (v.pos.z - pos.z) ** 2 > (v.length / 2 + 1) ** 2) continue;
      one(v.pos.x, v.pos.z, v.pos.y, v.heading, v.width / 2 - 0.05, v.length / 2 - 0.05, v.height, v);
    }
    this.around(pos.x, pos.z, 5, (o) => one(o.x, o.z, o.y, o.h, o.hw - 0.05, o.hl - 0.05, o.top, o));
    return hit;
  }

  /** What a blast does to people: the nearer, the worse; whoever sits in the burning car is thrown out of it. */
  hurtPeople({ at, radius, vehicle, by }) {
    for (const p of [G.player, ...(G.peds?.list ?? [])]) {
      if (!p?.pos || p.gone || p.health <= 0 || (p.vehicle && p.vehicle !== vehicle && p !== G.player)) continue;
      const dx = p.pos.x - at.x;
      const dz = p.pos.z - at.z;
      const d = Math.hypot(dx, dz);
      const inside = p.vehicle === vehicle;
      if (d > radius || Math.abs(p.pos.y - at.y) > 6) continue;
      const k = 1 - d / radius;
      const harm = inside ? 60 : 105 * k * k + 12 * k;
      const out = { x: (dx / (d || 1)) * (3 + 6 * k), y: 3 + 4 * k, z: (dz / (d || 1)) * (3 + 6 * k) };
      if (inside && p.eject) p.eject(out, harm, by);
      else if (p.vehicle && !inside) p.hurt(harm * 0.5, by);
      else {
        p.ragdoll?.(out, { power: 8 * k });
        p.hurt(harm, by);
      }
    }
  }

  blast({ at, radius = 8, vehicle, by }) {
    this.hurtPeople({ at, radius, vehicle, by });
    this.around(at.x, at.z, radius * 0.7, (o) => {
      if (Math.hypot(o.x - at.x, o.z - at.z) < radius * 0.7) this.wake(o);
    });
    for (const v of [...this.list]) {
      if (v === vehicle) continue;
      const dx = v.pos.x - at.x;
      const dz = v.pos.z - at.z;
      const d = Math.hypot(dx, dz);
      if (d > radius) continue;
      const k = 1 - d / radius;
      const j = k * 7000 * Math.min(1, v.mass / 1000);
      v.kick((dx / (d || 1)) * j, (dz / (d || 1)) * j, 0.6, -0.4);
      v.vy = Math.max(v.vy, k * 3);
      v.onGround = false;
      v.hit(k * 9, at.x, at.z, by);
      v.damage(k * 75, by);
    }
  }

  tidy() {
    const eye = G.camera.position;
    for (const v of [...this.list]) {
      if (v.keep || v.driver === G.player || v === G.player?.vehicle || v.mission) continue;
      const d = Math.hypot(v.pos.x - eye.x, v.pos.z - eye.z);
      // One's own at home is put away as a whole and fetched again (game/carlife.js).
      if (v.home) {
        if (d > 190) v.remove();
        continue;
      }
      if (v.parked && v.asleep && !v.driver && !v.pilot && d > 95 && v.health > 96 && v.color) this.sleep(v);
      else if (d > 190 && !v.pilot && (v.wrecked || v.parked)) v.remove();
    }
  }
}
