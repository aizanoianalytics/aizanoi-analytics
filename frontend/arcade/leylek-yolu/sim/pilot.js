// An honest autopilot: it sees what a player sees and uses the same controls.
// It flies behind the title screen and proves in tests that every leg can be done.
import { clamp } from './noise.js';

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Pilot {
  constructor({ skill = 1, tour = false } = {}) {
    this.skill = skill;
    this.tour = tour;
    this.target = null;
    this.input = { x: 0, y: 0, flap: false, call: false };
    this.done = new Set();
    this.hand = { x: 0, y: 0 };
    this.clock = 0;
  }

  /** Below full skill the hands are slow, uneven and forget the call. */
  steer(f) {
    const inp = this.#plan(f);
    if (this.skill >= 1) return inp;
    this.clock += 1 / 60;
    const k = 0.03 + this.skill * 0.05,
      h = this.hand,
      shake = (1 - this.skill) * 0.5;
    h.x += (inp.x + Math.sin(this.clock * 1.3) * shake + Math.sin(this.clock * 0.37) * shake * 0.7 - h.x) * k;
    h.y += (inp.y + Math.sin(this.clock * 0.9 + 2) * shake * 0.6 - h.y) * k;
    inp.x = clamp(h.x, -1, 1);
    inp.y = clamp(h.y, -1, 1);
    return inp;
  }

  #plan(f) {
    const inp = this.input,
      w = f.world;
    inp.flap = false;
    inp.call = false;
    inp.x = 0;
    inp.y = 0;
    if (f.mode !== 'fly') return inp;
    const agl = f.air.agl,
      goal = w.goal;
    const ahead = goal ? Math.hypot(goal.x - f.x, goal.z - f.z) : Infinity;
    const clear = this.#ridge(f);
    const need = goal ? this.#needed(f, goal.x, goal.z) : Infinity;
    const t = this.target;
    if (t) {
      const spent =
        f.y > t.top - 62 ||
        (goal && f.y > need + 45) ||
        t.z > f.z + 420 ||
        (f.y - t.ground > 60 && this.wait > 14) ||
        this.#stuck(f);
      if (spent) {
        this.done.add(t.id);
        this.target = null;
      }
    }
    if (!this.target && !(goal && f.y > need + 25)) this.target = this.#choose(f);
    if (this.target) this.#circle(f, this.target);
    else {
      this.#toward(f, goal ? goal.x : Math.sin(f.z / 900) * 160, goal ? goal.z : f.z - 600);
      inp.y = agl > 150 && this.skill > 0.6 ? -0.18 : 0;
    }
    if (agl < 42 || clear < 24) {
      inp.y = 0.55;
      if (f.stamina > 20 || f.flap > 0.3) inp.flap = agl < 34 || clear < 14;
    }
    if (f.call <= 0 && this.skill > 0.4) {
      const threat = w.eagles.some((e) => e.state === 'chase' && e.dist < 85);
      const hunted = w.eagles.some((e) => e.state === 'chase');
      if (threat || (!hunted && (f.strain > 0.6 || (!this.target && agl < 160)))) inp.call = true;
    }
    if (ahead < 260) inp.y = -0.3;
    return inp;
  }

  /** Forty seconds on one spiral and no higher: somewhere else, then. */
  #stuck(f) {
    const q = this.tried;
    if (f.y > q.y + 25 || f.time < q.at) this.tried = { y: f.y, at: f.time };
    return f.time > q.at + 40;
  }

  #needed(f, x, z) {
    const d = Math.hypot(x - f.x, z - f.z);
    let top = 0;
    for (let i = 1; i <= 8; i++)
      top = Math.max(
        top,
        f.terrain.floor(f.x + ((x - f.x) * i) / 8, f.z + ((z - f.z) * i) / 8) - (d * (1 - i / 8)) / 10.5,
      );
    return Math.max(f.terrain.floor(x, z) + d / 9.2 + 30, top + 40);
  }

  #ridge(f) {
    let least = 999;
    for (const d of [60, 120, 190])
      least = Math.min(least, f.y - d * 0.09 - f.terrain.floor(f.x + (f.vx / f.v) * d, f.z + (f.vz / f.v) * d));
    return least;
  }

  #choose(f) {
    let best = null,
      score = -1e9;
    for (const t of f.world.thermals) {
      if (t.devil || t.small || this.done.has(t.id)) continue;
      const dx = t.x - f.x,
        dz = t.z - f.z,
        d = Math.hypot(dx, dz);
      if (d > 1500 || dz > 160) continue;
      const arrive = f.y - d / 9.5 - t.ground;
      if (arrive < 14) continue;
      let v =
        t.w * 22 -
        Math.abs(dx) * 0.35 -
        d * 0.22 +
        (t.guests && !t.guests.joined ? 60 : 0) +
        Math.min(120, arrive) * 0.4;
      for (const s of f.world.storms) if (Math.hypot(s.x - t.x, s.z - t.z) < s.r * 1.4) v -= 400;
      if (v > score) {
        score = v;
        best = t;
      }
    }
    this.wait = 0;
    this.tried = { y: f.y, at: f.time };
    return best;
  }

  #toward(f, x, z) {
    let gx = x - f.x,
      gz = z - f.z;
    const l = Math.hypot(gx, gz) || 1;
    gx /= l;
    gz /= l;
    for (const s of f.world.storms) {
      const dx = f.x - s.x,
        dz = f.z - s.z,
        d = Math.hypot(dx, dz);
      if (d < s.r * 2.2 && dz > -s.r) gx += Math.sign(dx || 1) * (2.2 - d / s.r) * 1.2;
    }
    this.input.x = clamp(angle(Math.atan2(gx, -gz) - f.yaw) * 1.5, -1, 1);
  }

  #circle(f, t) {
    const lean = (f.y - t.ground) * 0.05;
    const cx = t.x + f.world.wind.x * lean,
      cz = t.z + f.world.wind.z * lean;
    const dx = f.x - cx,
      dz = f.z - cz,
      d = Math.hypot(dx, dz) || 1,
      orbit = t.r * 0.5;
    if (d > t.r * 1.9) {
      this.#toward(f, cx, cz);
      this.input.y = 0;
      return;
    }
    this.wait = f.climbing > 1 ? 0 : this.wait + 1 / 60;
    const side = (this.side =
      d > t.r * 1.2 || !this.side ? (Math.sin(f.yaw) * dz + Math.cos(f.yaw) * dx > 0 ? -1 : 1) : this.side);
    const pull = clamp((d - orbit) / orbit, -0.8, 1.4);
    const tx = (side > 0 ? -dz : dz) / d - (dx / d) * pull,
      tz = (side > 0 ? dx : -dx) / d - (dz / d) * pull;
    const err = angle(Math.atan2(tx, -tz) - f.yaw);
    this.input.x = clamp(err * 1.8 + side * 0.62, -1, 1);
    this.input.y = 0.45;
  }
}
