// Everything that lives in the air. Generated in slices along the route so the
// endless mode never runs out and nothing far away costs anything.
import { rng, hash2, rand2, clamp, smooth, vnoise } from './noise.js';

const SLICE = 900;

export class World {
  constructor(leg, terrain) {
    this.leg = leg;
    this.terrain = terrain;
    this.length = leg.endless ? Infinity : terrain.length;
    this.goal = leg.endless
      ? null
      : { x: leg.goal ? leg.goal[0] : 0, z: -(leg.goal ? leg.goal[1] : terrain.length), r: 190 };
    this.wind = { x: leg.wind[0], z: -leg.wind[1] };
    this.thermals = [];
    this.ribbons = [];
    this.storms = [];
    this.eagles = [];
    this.balloons = [];
    this.swarms = [];
    this.tiles = [];
    this.nextSlice = 0;
    this.nextId = 1;
    this.lastX = 0;
    leg.tiles.forEach(([x, s, up], i) => {
      const ground = terrain.floor(x, -s);
      this.tiles.push({ id: i, x, y: ground + up, z: -s, taken: false });
    });
    this.ensure(0);
  }

  ensure(s) {
    while (this.nextSlice * SLICE < Math.min(s + 3600, this.length)) this.#slice(this.nextSlice++);
    const behind = -(s - 1500);
    const keep = (e) => e.z < behind;
    if (this.thermals.length > 60) this.thermals = this.thermals.filter(keep);
    if (this.ribbons.length > 14) this.ribbons = this.ribbons.filter((r) => r.points[r.points.length - 1].z < behind);
    if (this.storms.length > 14) this.storms = this.storms.filter(keep);
    if (this.eagles.length > 14) this.eagles = this.eagles.filter(keep);
    if (this.balloons.length > 30) this.balloons = this.balloons.filter(keep);
    if (this.swarms.length > 14) this.swarms = this.swarms.filter(keep);
  }

  #slice(index) {
    const { leg, terrain } = this,
      t = leg.thermals;
    const r = rng(hash2(index, 77, leg.seed));
    const from = index * SLICE,
      to = Math.min(from + SLICE, this.length);
    // Rows of lift, never further apart than the leg promises.
    for (let row = Math.floor(from / t.gap) + 1; row * t.gap <= from + SLICE; row++) {
      const s0 = row * t.gap - t.gap * 0.42;
      if (s0 > this.length - 260) break;
      const count = 1 + (r() < 0.62 ? 1 : 0) + (r() < 0.25 ? 1 : 0);
      let placed = 0;
      for (let tries = 0; tries < 16 && placed < count; tries++) {
        const spread = t.wide * (tries > 9 ? 1.8 : 1);
        const x =
          placed === 0 && tries < 8
            ? clamp(this.lastX + (r() - 0.5) * spread * 1.5, -spread, spread)
            : (r() * 2 - 1) * spread;
        const s = s0 + (r() - 0.5) * t.gap * 0.42;
        const heat = terrain.heat(x, -s);
        if (heat < 0.5) continue;
        if (this.thermals.some((o) => Math.hypot(o.x - x, o.z + s) < t.radius * 3)) continue;
        const ground = terrain.floor(x, -s);
        this.#thermal(
          x,
          s,
          ground,
          t.radius * (0.86 + r() * 0.34),
          t.strength * (0.86 + r() * 0.26) * Math.min(1.12, heat),
          r,
          placed === 0,
        );
        if (placed === 0) this.lastX = x;
        placed++;
      }
    }
    // A leg names exactly how many of each it holds, spread evenly; the endless sky rolls dice.
    const count = (n = 0, key) => {
      if (leg.endless) return index > 0 && r() < n * 0.5 ? 1 : 0;
      let c = 0;
      for (let i = 0; i < n; i++)
        if (Math.floor(((0.14 + (0.72 * (i + rand2(i, key, leg.seed))) / n) * this.length) / SLICE) === index) c++;
      return c;
    };
    for (let i = count(leg.devils, 1); i > 0; i--) this.#devil(r, from, to);
    for (let i = count(leg.storms, 2); i > 0; i--) this.#storm(r, from, to);
    for (let i = count(leg.eagles, 3); i > 0; i--) this.#eagle(r, from, to);
    for (let i = count(leg.ribbons, 4); i > 0; i--) this.#ribbon(r, from, to);
    for (let i = count(leg.balloons, 5); i > 0; i--) this.#balloon(r, from, to);
    for (let i = count(leg.swarms, 6); i > 0; i--) this.#swarm(r, from, to);
  }

  #thermal(x, s, ground, radius, strength, r, main) {
    const top = Math.max(this.leg.thermals.top * (0.9 + r() * 0.2), ground + 220);
    const group = r() < this.leg.groups;
    this.thermals.push({
      id: this.nextId++,
      x,
      z: -s,
      r: radius,
      w: strength,
      ground,
      top,
      cloud: main || r() < 0.66,
      devil: false,
      spin: r() < 0.5 ? 1 : -1,
      phase: r() * 6.28,
      known: 0,
      guests: group
        ? {
            n: 2 + Math.floor(r() * 5) + (r() < 0.2 ? 4 : 0),
            warm: 0,
            joined: false,
            up: 0.3 + r() * 0.45,
            phase: r() * 6.28,
          }
        : null,
    });
  }

  #devil(r, from, to) {
    for (let k = 0; k < 8; k++) {
      const x = (r() * 2 - 1) * this.leg.thermals.wide,
        s = from + r() * (to - from);
      if (s > this.length - 300 || s < 300) continue;
      const biome = this.terrain.biomeAt(-s);
      if (biome !== 'tuz' && biome !== 'col' && biome !== 'ova') continue;
      const ground = this.terrain.floor(x, -s);
      this.thermals.push({
        id: this.nextId++,
        x,
        z: -s,
        r: 42,
        w: 17,
        ground,
        top: ground + 300,
        cloud: false,
        devil: true,
        spin: 1,
        phase: r() * 6.28,
        known: 0,
        guests: null,
      });
      return;
    }
  }

  #storm(r, from, to) {
    // Of a few spots, the one that drowns the least of the warm air already there.
    let x = 0,
      s = 0,
      room = -1;
    for (let k = 0; k < 6; k++) {
      const tryS = clamp(from + r() * (to - from), 700, this.length - 700),
        tryX = (r() * 2 - 1) * this.leg.thermals.wide * 1.1;
      const free = Math.min(400, ...this.thermals.map((t) => Math.hypot(t.x - tryX, t.z + tryS)));
      if (free > room) [x, s, room] = [tryX, tryS, free];
    }
    this.storms.push({
      id: this.nextId++,
      kind: this.leg.weather || 'storm',
      x,
      z: -s,
      r: 150 + r() * 60,
      base: this.leg.thermals.top * 0.95,
      flash: 0,
      next: 2 + r() * 5,
      vx: (r() - 0.5) * 6,
    });
  }

  #eagle(r, from, to) {
    const s = clamp(from + r() * (to - from), 600, this.length - 550);
    const x = (r() * 2 - 1) * 260,
      y = this.terrain.floor(x, -s) + 210;
    this.eagles.push({
      id: this.nextId++,
      x,
      y,
      z: -s,
      hx: x,
      hy: y,
      hz: -s,
      state: 'circle',
      t: r() * 6,
      yaw: 0,
      bank: 0,
      cool: 0,
    });
  }

  /** A hot-air balloon breathes up and down, and the air over its crown is warm. */
  #balloon(r, from, to) {
    const s = clamp(from + r() * (to - from), 420, this.length - 420),
      x = (r() * 2 - 1) * this.leg.thermals.wide * 0.95,
      base = this.terrain.floor(x, -s) + 90 + r() * 110;
    if (this.balloons.some((b) => Math.hypot(b.x - x, b.z + s) < 62)) return;
    const plume = {
      id: this.nextId++,
      x,
      z: -s,
      r: 46,
      w: 8.5,
      ground: base + 16,
      top: base + 170,
      cloud: false,
      devil: false,
      small: true,
      spin: 1,
      phase: r() * 6.28,
      known: 0,
      guests: null,
    };
    this.thermals.push(plume);
    this.balloons.push({
      id: this.nextId++,
      x,
      y: base,
      z: -s,
      base,
      swing: 12 + r() * 18,
      phase: r() * 6.28,
      look: Math.floor(r() * 5),
      cool: 0,
      plume,
    });
  }

  #swarm(r, from, to) {
    const s = clamp(from + r() * (to - from), 500, this.length - 500),
      x = (r() * 2 - 1) * this.leg.thermals.wide * 0.8;
    this.swarms.push({
      id: this.nextId++,
      x,
      y: this.terrain.floor(x, -s) + 90 + r() * 120,
      z: -s,
      r: 34,
      seed: r() * 100,
      eaten: 0,
    });
  }

  /** What moves by itself, whether or not anybody looks. */
  drift(time) {
    for (const b of this.balloons) {
      b.y = b.base + Math.sin(time * 0.11 + b.phase) * b.swing;
      b.plume.ground = b.y + 16;
      b.plume.top = b.y + 170;
    }
  }

  #ribbon(r, from, to) {
    const len = 520 + r() * 420,
      s0 = Math.min(from + r() * Math.max(1, to - from - 200), this.length - 300 - len);
    const x0 = (r() * 2 - 1) * this.leg.thermals.wide * 0.8,
      bend = (r() - 0.5) * 260,
      points = [];
    const lift = 95 + r() * 110;
    let y = 0;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24,
        s = s0 + len * t;
      const x = x0 + Math.sin(t * 3.4 + r() * 0.02) * bend;
      const want = this.terrain.floor(x, -s) + lift + Math.sin(t * 7) * 18;
      y = i === 0 ? want : y + (want - y) * 0.35;
      points.push({ x, y, z: -s });
    }
    this.ribbons.push({ id: this.nextId++, points, r: 26, glow: 0 });
  }

  /** Vertical air movement at a point, plus what caused it. */
  air(x, y, z, sun, tally, out) {
    out.w = 0;
    out.thermal = null;
    out.core = 0;
    out.storm = null;
    out.ridge = 0;
    for (const t of this.thermals) {
      const lean = (y - t.ground) * 0.05;
      const dx = x - t.x - this.wind.x * lean,
        dz = z - t.z - this.wind.z * lean;
      const d2 = dx * dx + dz * dz,
        far = t.r * 3.2;
      if (d2 > far * far) continue;
      const d = Math.sqrt(d2) / t.r;
      const agl = y - t.ground;
      const shape = smooth(-5, 34, agl) * (1 - smooth(t.top - 55, t.top + 12, y));
      const core = Math.exp(-d * d * 0.95);
      const ring = Math.exp(-((d - 2) * (d - 2)) * 2.4);
      out.w += (t.w * core * tally.lift - 1.3 * ring) * shape * sun;
      if (core > out.core && d < 1.7 && shape > 0.02) {
        out.core = core;
        out.cx = x - dx;
        out.cz = z - dz;
        out.thermal = t;
      }
    }
    // Slope wind: air pushed up the windward side, down the lee.
    const e = 24,
      h = this.terrain;
    const h0 = h.floor(x, z);
    const agl = y - h0;
    if (agl < 260) {
      const gx = (h.floor(x + e, z) - h0) / e,
        gz = (h.floor(x, z + e) - h0) / e;
      const push = this.wind.x * gx + this.wind.z * gz;
      const ridge = clamp(push * 2.1, -3.2, 8.5) * Math.exp(-Math.max(0, agl - 20) / 95);
      out.ridge = ridge * (ridge > 0 ? tally.wind : 1);
      out.w += out.ridge;
    }
    out.agl = agl;
    out.ground = h0;
    for (const s of this.storms) {
      const dx = x - s.x,
        dz = z - s.z,
        d = Math.sqrt(dx * dx + dz * dz) / s.r;
      if (d > 1.7 || y > s.base + 60) continue;
      if (d < 1) {
        // Dust is carried up by hot wind; a spring shower only cools the air.
        out.w += (s.kind === 'dust' ? 5.5 : s.kind === 'rain' ? -2.4 : -6.5) * (1 - d * d * 0.7);
        out.storm = s;
      } else out.w += 4.6 * Math.sin(((d - 1) / 0.7) * Math.PI);
    }
    out.w += vnoise(x / 60, z / 60, 991) * 0.35;
    return out;
  }

  /** Nearest ribbon influence: 0..1 and its direction. */
  ribbonAt(x, y, z, out) {
    out.k = 0;
    out.ribbon = null;
    for (const rb of this.ribbons) {
      const p = rb.points;
      if (z > p[0].z + 40 || z < p[p.length - 1].z - 40) continue;
      const f = clamp((p[0].z - z) / (p[0].z - p[p.length - 1].z), 0, 0.9999) * (p.length - 1),
        i = Math.floor(f),
        t = f - i;
      const a = p[i],
        b = p[i + 1];
      const rx = a.x + (b.x - a.x) * t,
        ry = a.y + (b.y - a.y) * t;
      const d = Math.hypot(x - rx, y - ry);
      const k = 1 - smooth(rb.r * 0.75, rb.r * 1.35, d);
      if (k > out.k) {
        const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        out.k = k;
        out.ribbon = rb;
        out.dx = (b.x - a.x) / l;
        out.dy = (b.y - a.y) / l;
        out.dz = (b.z - a.z) / l;
        out.cx = rx;
        out.cy = ry;
      }
    }
    return out;
  }
}
