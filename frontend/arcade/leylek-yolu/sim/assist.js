// Easy flying. A thin layer between the hands and the bird that does what an
// experienced player's hands do without thinking: keep turning inside warm air,
// line up with the lift just ahead, beat the wings when the ground comes close.
// Every part of it yields at once to a firm hand.
import { clamp } from './noise.js';

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const REST = 0.16;

export class Assist {
  constructor() {
    this.out = { x: 0, y: 0, flap: false, call: false };
    this.hold = null;
    this.away = new Map();
    this.side = 1;
    this.push = 0;
    this.lost = 0;
    this.idle = 99;
  }

  get circling() {
    return !!this.hold;
  }

  #leave(f, seconds) {
    this.away.set(this.hold.id, f.time + seconds);
    this.hold = null;
    this.push = 0;
  }

  /** Height that carries the bird to the goal in an easy glide. */
  static enough(f) {
    const g = f.world.goal;
    return g ? f.terrain.floor(g.x, g.z) + Math.hypot(g.x - f.x, g.z - f.z) / 8.6 + 70 : Infinity;
  }

  steer(f, input, dt) {
    const o = this.out;
    o.x = input.x;
    o.y = input.y;
    o.flap = input.flap;
    o.call = input.call;
    if (f.mode !== 'fly') {
      this.hold = null;
      return o;
    }
    const idle = Math.abs(input.x) < REST;
    // It helps a hand, it does not replace one: nobody there, no help.
    this.idle = idle && Math.abs(input.y) < REST && !input.flap ? this.idle + dt : 0;
    const t = f.air.thermal;
    if (!this.hold && this.idle < 5 && t && !f.air.storm && (this.away.get(t.id) || 0) < f.time) {
      const room = Math.min(t.top - 60, Assist.enough(f)) - f.y;
      const wants = idle || Math.abs(input.x) > 0.2;
      if (f.air.core > 0.24 && room > 45 && input.y > -0.45 && wants && !input.flap) {
        this.hold = t;
        this.lost = 0;
        this.push = 0;
        const dx = f.x - f.air.cx,
          dz = f.z - f.air.cz;
        // Turn the way the hand already turns, otherwise toward the core.
        this.side = !idle ? Math.sign(input.x) : Math.sin(f.yaw) * dz + Math.cos(f.yaw) * dx > 0 ? -1 : 1;
      }
    }
    if (this.hold) this.#circle(f, input, dt, idle);
    else if (this.idle < 3.5 && Math.abs(input.x) < 0.5 && input.y > -0.6) this.#line(f, idle);
    if (this.idle < 6) this.#ground(f, input);
    return o;
  }

  /** Eyes on the ground: beats the wings over it, and leans toward the lower side of a slope ahead. */
  #ground(f, input) {
    const o = this.out,
      vx = f.vx / (f.v || 1),
      vz = f.vz / (f.v || 1);
    let clear = f.air.agl;
    for (const d of [50, 110, 180])
      clear = Math.min(clear, f.y - d * 0.07 - f.terrain.floor(f.x + vx * d, f.z + vz * d) + 10);
    if (clear > 44) return;
    if (!f.winded && f.climbing < 2.5 && (f.air.agl < 34 || clear < 26)) {
      o.flap = true;
      o.y = Math.max(o.y, 0.3);
    }
    if (this.hold || clear > 24 || Math.abs(input.x) > 0.6) return;
    const side = (k) => f.terrain.floor(f.x + vx * 120 - vz * 70 * k, f.z + vz * 120 + vx * 70 * k);
    o.x = clamp(o.x + (side(1) < side(-1) ? 0.5 : -0.5), -1, 1);
  }

  #circle(f, input, dt, idle) {
    const h = this.hold,
      o = this.out;
    const against = input.y < -0.5 || (!idle && Math.sign(input.x) !== this.side && Math.abs(input.x) > 0.45);
    this.push = against ? this.push + dt : 0;
    this.lost = f.air.core > 0.1 ? 0 : this.lost + dt;
    if (this.push > 0.28) return this.#leave(f, 7);
    if (this.lost > 4) return this.#leave(f, 3);
    if (f.y > h.top - 52) {
      f.emit('crown');
      return this.#leave(f, 60);
    }
    const lean = (f.y - h.ground) * 0.05,
      dx = f.x - h.x - f.world.wind.x * lean,
      dz = f.z - h.z - f.world.wind.z * lean,
      d = Math.hypot(dx, dz) || 1,
      orbit = Math.max(26, h.r * 0.45),
      pull = clamp((d - orbit) / orbit, -0.8, 1.4),
      s = this.side;
    const tx = (s > 0 ? -dz : dz) / d - (dx / d) * pull,
      tz = (s > 0 ? dx : -dx) / d - (dz / d) * pull;
    const x = clamp(angle(Math.atan2(tx, -tz) - f.yaw) * 1.8 + s * 0.62, -1, 1);
    // A hand that turns the same way may tighten the circle, never lose it.
    o.x = idle ? x : clamp(x + input.x * 0.2, -1, 1);
    if (Math.abs(input.y) < REST) o.y = 0.4;
  }

  /** Nudges the glide onto lift that is nearly ahead. */
  #line(f, idle) {
    let best = null,
      least = 520;
    if (f.y < Assist.enough(f))
      for (const t of f.world.thermals) {
        if ((this.away.get(t.id) || 0) > f.time || t.top - f.y < 90 || f.y < t.ground + 20) continue;
        const d = Math.hypot(t.x - f.x, t.z - f.z);
        if (d < least && Math.abs(angle(Math.atan2(t.x - f.x, -(t.z - f.z)) - f.yaw)) < 0.42) {
          best = t;
          least = d;
        }
      }
    if (!best) return;
    const e = angle(Math.atan2(best.x - f.x, -(best.z - f.z)) - f.yaw);
    this.out.x = clamp(this.out.x + clamp(e * 1.4, -0.42, 0.42) * (idle ? 1 : 0.5), -1, 1);
  }
}
