// Where each bird is drawn. Followers trace the leader's own path a moment
// later, so a turning leader pulls the flock into a spiral without any search.
import { clamp, damp } from '../sim/noise.js';

export const MAX_BIRDS = 150;
const HISTORY = 900,
  RATE = 1 / 30;
const wave = (n) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

export class FlockView {
  constructor(flight) {
    this.reset(flight);
  }

  reset(f) {
    this.path = new Float32Array(HISTORY * 5);
    this.head = 0;
    this.clock = 0;
    this.birds = [];
    this.leaving = [];
    for (let i = 0; i < HISTORY; i++) this.#log(f, -(HISTORY - 1 - i) * RATE * f.v);
    for (let i = 0; i < Math.min(f.flock, MAX_BIRDS); i++) this.#add(i, f);
    this.phase = 0;
    this.loose = 0;
  }

  #log(f, back = 0) {
    this.head = (this.head + 1) % HISTORY;
    const p = this.path,
      k = this.head * 5;
    p[k] = f.x + Math.sin(f.yaw) * back;
    p[k + 1] = f.y;
    p[k + 2] = f.z - Math.cos(f.yaw) * back;
    p[k + 3] = f.yaw;
    p[k + 4] = f.bank;
  }

  #slot(i) {
    // Chevrons of eleven, each new one stepped back, up and to a side.
    const g = Math.floor(i / 11),
      j = i % 11,
      arm = j % 2 ? 1 : -1,
      row = Math.floor(j / 2) + 1;
    const gs = g === 0 ? 0 : (g % 2 ? 1 : -1) * Math.ceil(g / 2);
    return {
      side: arm * row * 4.6 + gs * 27,
      back: row * 2.3 + Math.abs(gs) * 7 + (g > 6 ? 24 : 0),
      up: ((g * 5) % 4) * 3.2 - (g ? 2 : 0),
    };
  }

  #add(i, f, from) {
    const s = this.#slot(i),
      r = wave(i + 1),
      side = s.side;
    const b = {
      ...s,
      r,
      r2: wave(i + 40.5),
      x: f.x + Math.cos(f.yaw) * side - Math.sin(f.yaw) * s.back,
      y: f.y + s.up,
      z: f.z + Math.sin(f.yaw) * side + Math.cos(f.yaw) * s.back,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: f.yaw,
      bank: 0,
      pitch: 0,
      flap: 0,
      phase: r * 6.28,
      tint: 0,
      late: 0,
    };
    if (from) {
      const a = r * 6.28,
        d = 25 + b.r2 * 30;
      b.x = from.x + Math.cos(a) * d;
      b.y = from.y + (b.r2 - 0.5) * 24;
      b.z = from.z + Math.sin(a) * d;
      b.tint = 0.8;
      b.late = 1;
    }
    this.birds.push(b);
  }

  sync(f, events) {
    for (const e of events) {
      if (e.type === 'joined')
        for (let i = 0; i < e.n && this.birds.length < MAX_BIRDS; i++) this.#add(this.birds.length, f, e);
    }
    const want = Math.min(f.flock, MAX_BIRDS);
    while (this.birds.length > want) {
      const b = this.birds.pop();
      b.gone = 0;
      this.leaving.push(b);
    }
    while (this.birds.length < want) this.#add(this.birds.length, f, { x: f.x, y: f.y + 60, z: f.z + 150 });
  }

  update(dt, f) {
    this.clock += dt;
    while (this.clock >= RATE) {
      this.clock -= RATE;
      this.#log(f);
    }
    this.loose = damp(this.loose, clamp(Math.abs(f.turned) * 2.4, 0, 1), 0.9, dt);
    this.phase += dt * (6 + f.flap * 9);
    const p = this.path,
      loose = this.loose,
      v = Math.max(14, Math.hypot(f.vx, f.vz)),
      open = 1 + f.strain * 1.6;
    for (const b of this.birds) {
      const lag = Math.min(HISTORY - 3, ((b.back * (0.8 + loose * (0.2 + b.r * 1.5))) / v - this.clock) / RATE);
      const i = Math.max(0, Math.floor(lag)),
        t = lag - i,
        k0 = ((this.head - i + HISTORY) % HISTORY) * 5,
        k1 = ((this.head - i - 1 + HISTORY) % HISTORY) * 5;
      const x = p[k0] + (p[k1] - p[k0]) * t,
        y = p[k0 + 1] + (p[k1 + 1] - p[k0 + 1]) * t,
        z = p[k0 + 2] + (p[k1 + 2] - p[k0 + 2]) * t,
        yaw = p[k0 + 3],
        bank = p[k0 + 4];
      const T = f.time * 0.7 + b.r * 50,
        sway = Math.sin(T) * 1.3 + Math.sin(T * 1.7 + 2) * 0.7;
      const side = (b.side * (1 - loose * 0.35) + sway) * open,
        up = b.up + Math.sin(T * 1.2 + 1) * 0.8 + loose * (b.r2 - 0.35) * 34 - side * Math.sin(bank) * 0.55;
      const tx = x + Math.cos(yaw) * side,
        tz = z + Math.sin(yaw) * side,
        ty = y + up;
      const rate = b.late > 0 ? 0.9 : 3.2 - b.r;
      b.late = Math.max(0, b.late - dt / 5);
      b.tint = Math.max(0, b.tint - dt / 3.5);
      const ox = b.x,
        oy = b.y,
        oz = b.z,
        e = 1 - Math.exp(-rate * dt);
      // Follow the slot's motion, then close the gap: no lag in steady flight.
      const mvx = b.tx === undefined ? 0 : tx - b.tx,
        mvy = b.tx === undefined ? 0 : ty - b.ty,
        mvz = b.tx === undefined ? 0 : tz - b.tz;
      b.tx = tx;
      b.ty = ty;
      b.tz = tz;
      const jump = Math.hypot(mvx, mvz) > 12 ? 0 : 1;
      b.x += mvx * jump;
      b.y += mvy * jump;
      b.z += mvz * jump;
      let ex = (tx - b.x) * e,
        ey = (ty - b.y) * e,
        ez = (tz - b.z) * e;
      const cap = 34 * dt,
        l = Math.hypot(ex, ey, ez);
      if (l > cap) {
        ex *= cap / l;
        ey *= cap / l;
        ez *= cap / l;
      }
      b.x += ex;
      b.y += ey;
      b.z += ez;
      this.#pose(b, ox, oy, oz, dt, f.flap > 0.25 || b.y < ty - 4 || Math.sin(T * 0.8) > 0.93);
    }
    for (const b of this.leaving) {
      b.gone += dt;
      const ox = b.x,
        oy = b.y,
        oz = b.z,
        a = b.yaw + (b.r > 0.5 ? 0.35 : -0.35) * dt * 2;
      b.x += Math.sin(a) * 19 * dt;
      b.z -= Math.cos(a) * 19 * dt;
      b.y -= 5 * dt;
      this.#pose(b, ox, oy, oz, dt, b.gone < 1.5);
    }
    if (this.leaving.length) this.leaving = this.leaving.filter((b) => b.gone < 7);
  }

  #pose(b, ox, oy, oz, dt, beat) {
    if (dt <= 0) return;
    const vx = (b.x - ox) / dt,
      vy = (b.y - oy) / dt,
      vz = (b.z - oz) / dt,
      sp = Math.hypot(vx, vz);
    if (sp > 3) {
      let turn = Math.atan2(vx, -vz) - b.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const dy = turn * (1 - Math.exp(-7 * dt));
      b.yaw += dy;
      b.bank = damp(b.bank, clamp((dy / dt) * 1.25, -0.95, 0.95), 4, dt);
      b.pitch = damp(b.pitch, clamp(Math.atan2(vy, sp) * 0.6, -0.5, 0.5), 4, dt);
    }
    b.flap = damp(b.flap, beat ? 0.85 : 0.02, 4, dt);
    b.phase += dt * (9 + b.r * 2);
  }
}
