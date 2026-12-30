// One stork, its flock and the day. Pure state and arithmetic: no DOM, no clock,
// so tests and the title screen can fly it with an autopilot.
import { clamp, damp, smooth, rng } from './noise.js';
import { World } from './world.js';
import { createTerrain } from './terrain.js';
import { tally as tallyPerks } from './perks.js';

const G = 9.8;
export const SPEED = Object.freeze({ slow: 18, cruise: 26, dive: 47 });
const CALL_COOLDOWN = 9;
// Breath regained per second in still air. Low on purpose: flapping rescues, warm air carries.
const BREATH = 1.4;
const CENTRING = 0.16;

/** Energy lost per second to the air, as metres of height. */
export function sinkRate(v, bank) {
  const load = 1 / Math.max(0.5, Math.cos(bank));
  const d = v - 20;
  return (2.15 + d * d * 0.0088) * load ** 1.4;
}

export class Flight {
  constructor(leg, { flock = leg.flock, perks = [], seed = 1, taken = [], extra = 0, ease = false } = {}) {
    this.leg = leg;
    this.terrain = createTerrain(leg, leg.seed);
    this.world = new World(leg, this.terrain);
    this.tally = tallyPerks(perks);
    this.random = rng(seed * 7919 + leg.seed);
    this.world.tiles.forEach((t) => {
      t.old = taken.includes(t.id);
    });
    const [x, s, up] = leg.start;
    this.x = x;
    this.z = -s;
    this.y = this.terrain.floor(x, -s) + up;
    this.vx = 0;
    this.vy = 0;
    this.vz = -SPEED.cruise;
    this.yaw = 0;
    this.bank = 0;
    this.pitch = 0;
    this.v = SPEED.cruise;
    this.dv = 0;
    this.flap = 0;
    this.stamina = 100;
    this.maxStamina = 100 * this.tally.stamina;
    this.stamina = this.maxStamina;
    this.flock = flock;
    this.best = flock;
    this.met = 0;
    this.lost = 0;
    this.strain = 0;
    this.peel = 0;
    this.time = 0;
    // The relaxed journey: a longer day and fewer left behind.
    this.ease = ease;
    this.daylight = (leg.daylight + this.tally.daylight + extra) * (ease ? 1.3 : 1);
    this.day = leg.dawn;
    this.call = 0;
    this.pulse = 0;
    this.mode = 'fly';
    this.modeT = 0;
    this.landings = 0;
    this.distance = 0;
    this.peak = this.y;
    this.air = { w: 0, core: 0, agl: 80, ground: 0 };
    this.ribbon = { k: 0 };
    this.lift = 0;
    this.climbing = 0;
    this.gate = 0;
    this.events = [];
    this.turned = 0;
  }

  emit(type, data) {
    this.events.push({ type, ...data });
  }
  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** 0 at first light, 1 when the sun touches the horizon. */
  get dayT() {
    return clamp(this.leg.dawn + (this.time / this.daylight) * (1 - this.leg.dawn), 0, 1);
  }
  get progress() {
    return this.leg.endless ? 0 : clamp(-this.z / this.world.length, 0, 1);
  }
  get sunPower() {
    const d = this.dayT;
    return 0.72 + 0.28 * smooth(0.08, 0.4, d) - 0.3 * smooth(0.72, 1, d);
  }

  step(dt, input) {
    const n = Math.max(1, Math.ceil(dt / (1 / 60) - 0.01));
    for (let i = 0; i < n; i++) this.#tick(dt / n, input);
  }

  #tick(dt, input) {
    this.modeT += dt;
    if (this.mode === 'arrived' || this.mode === 'night') {
      this.#cruise(dt);
      return;
    }
    this.time += this.leg.zen ? 0 : dt;
    if (this.leg.zen) this.time = (this.time + dt * 0.8) % (this.daylight * 0.98);
    this.call = Math.max(0, this.call - dt);
    this.pulse = Math.max(0, this.pulse - dt);
    this.world.ensure(-this.z);
    this.world.drift((this.clock = (this.clock || 0) + dt));
    if (this.mode === 'ground') this.#grounded(dt);
    else this.#fly(dt, input);
    this.#company(dt, input);
    this.#hazards(dt);
    this.#collect(dt);
    this.distance = Math.max(this.distance, -this.z);
    this.peak = Math.max(this.peak, this.y);
    // The road ends at sunset, or when nobody is left to follow.
    this.scattered = !this.leg.zen && this.flock <= 0;
    if (this.mode === 'fly' && !this.leg.zen && (this.scattered || this.time >= this.daylight)) {
      this.mode = 'night';
      this.modeT = 0;
      this.emit('night');
    }
    const g = this.world.goal;
    if (g && this.mode === 'fly' && Math.hypot(this.x - g.x, this.z - g.z) < g.r) {
      this.mode = 'arrived';
      this.modeT = 0;
      this.emit('arrived');
    }
  }

  #fly(dt, input) {
    const ix = clamp(input.x || 0, -1, 1),
      iy = clamp(input.y || 0, -1, 1);
    const tally = this.tally;
    this.bank = damp(this.bank, ix * 0.92, Math.abs(ix) > Math.abs(this.bank / 0.92) ? 3.6 : 4.4, dt);
    const rate = ((G * Math.tan(this.bank)) / Math.max(15, this.v)) * 1.35;
    this.yaw += rate * dt;
    this.turned = damp(this.turned, rate, 1, dt);

    const target =
      iy >= 0
        ? SPEED.cruise + (SPEED.slow - SPEED.cruise) * iy
        : SPEED.cruise + (SPEED.dive * tally.dive - SPEED.cruise) * -iy;
    const wanted = clamp((target - this.v) * 1.25, -9.5, 8);
    this.dv = damp(this.dv, wanted, 6, dt);
    this.v += this.dv * dt;

    const strong = input.flap && this.stamina > 0 && !this.winded;
    this.flap = damp(this.flap, strong ? 1 : 0, 7, dt);
    if (strong) {
      this.stamina = Math.max(0, this.stamina - 17 * dt);
      if (this.stamina === 0) {
        this.winded = true;
        this.emit('winded');
      }
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + (this.lift > 1 ? 13 : BREATH) * dt);
      if (this.stamina > this.maxStamina * 0.22) this.winded = false;
    }

    this.world.air(this.x, this.y, this.z, this.sunPower, tally, this.air);
    this.world.ribbonAt(this.x, this.y, this.z, this.ribbon);
    const w = this.air.w;
    this.lift = damp(this.lift, w, 5, dt);
    const zoom = (-(this.dv * this.v) / G) * 0.92;
    let climb = w - sinkRate(this.v, this.bank) * tally.sink + zoom + this.flap * 7.6 + (this.beam || 0);

    let gx = Math.sin(this.yaw) * this.v,
      gz = -Math.cos(this.yaw) * this.v;
    const rb = this.ribbon;
    if (rb.k > 0) {
      const push = 17 * tally.wind * rb.k;
      gx += rb.dx * push;
      gz += rb.dz * push;
      climb += rb.dy * push + 2.6 * rb.k + clamp(rb.cy - this.y, -6, 6) * 0.22 * rb.k;
      gx += (rb.cx - this.x) * 0.25 * rb.k;
      rb.ribbon.glow = 1;
      if (!this.inRibbon) {
        this.inRibbon = true;
        this.emit('ribbon');
      }
    } else this.inRibbon = false;

    // A turning bird settles into the middle of the lift, as a real one would feel its way there.
    const t = this.air.thermal;
    if (t && this.air.core > 0.08 && Math.abs(this.bank) > 0.25) {
      gx += (this.air.cx - this.x) * CENTRING;
      gz += (this.air.cz - this.z) * CENTRING;
    }

    gx += this.world.wind.x * 0.3;
    gz += this.world.wind.z * 0.3;
    // Beyond the painted road the wind leans back toward it.
    const side = Math.abs(this.x) - 1150;
    if (side > 0) gx -= Math.sign(this.x) * Math.min(30, side * 0.09);
    if (this.z > 420) gz -= Math.min(24, (this.z - 420) * 0.08);
    this.vx = gx;
    this.vz = gz;
    this.vy = damp(this.vy, climb, 7, dt);
    this.x += gx * dt;
    this.z += gz * dt;
    this.y += this.vy * dt;
    this.climbing = damp(this.climbing, this.vy, 2.5, dt);
    this.pitch = damp(this.pitch, Math.atan2(zoom + this.flap * 4 - 1, this.v), 5, dt);

    const ceiling = this.leg.thermals.top + 190;
    if (this.y > ceiling) {
      this.vy = Math.min(this.vy, (ceiling - this.y) * 0.5);
    }
    const floor = this.terrain.floor(this.x, this.z);
    // A cushion of air just over the ground forgives a low pass.
    const agl = this.y - floor;
    if (agl < 9 && this.vy < 0 && this.v > 21) this.vy *= Math.exp(-dt * 5 * (1 - agl / 9));
    if (agl < 1.6) this.#land(floor);
  }

  #land(floor) {
    const wet = this.terrain.height(this.x, this.z) < 0.2;
    this.y = floor + 1.6;
    this.mode = 'ground';
    this.modeT = 0;
    this.landings++;
    // The open sky has no nests to rest at, so a landing there costs more.
    const hard = this.leg.endless && !this.leg.zen ? 2.6 : 1;
    const share = (wet ? 0.24 : 0.13) * hard * this.tally.landing * (this.ease ? 0.5 : 1);
    const n = Math.min(this.flock, Math.max(this.flock > 0 ? 1 : 0, Math.round(this.flock * share)));
    this.flock -= n;
    this.lost += n;
    this.wet = wet;
    this.dv = 0;
    this.strain = 0;
    this.emit('landed', { lost: n, wet });
  }

  #grounded(dt) {
    const rest = this.wet ? 0.5 : 1.7;
    if (this.modeT < rest) {
      this.v = damp(this.v, 4, 4, dt);
      this.flap = this.wet ? 1 : damp(this.flap, 0, 4, dt);
      this.bank = damp(this.bank, 0, 5, dt);
      this.pitch = damp(this.pitch, 0, 5, dt);
      this.vy = 0;
      this.y = this.terrain.floor(this.x, this.z) + 1.6;
    } else {
      this.flap = damp(this.flap, 1, 6, dt);
      this.v = damp(this.v, 24, 1.5, dt);
      this.vy = damp(this.vy, 21, 2.4, dt);
      this.pitch = damp(this.pitch, 0.5, 3, dt);
      this.y = Math.max(this.y + this.vy * dt, this.terrain.floor(this.x, this.z) + 2);
      if (this.modeT > rest + 3.6) {
        this.mode = 'fly';
        this.modeT = 0;
        this.stamina = Math.max(this.stamina, this.maxStamina * 0.5);
        this.winded = false;
        this.emit('aloft');
      }
    }
    this.vx = Math.sin(this.yaw) * this.v;
    this.vz = -Math.cos(this.yaw) * this.v;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.climbing = damp(this.climbing, this.vy, 2.5, dt);
    this.world.air(this.x, this.y, this.z, this.sunPower, this.tally, this.air);
  }

  /** After the leg: a slow, wide descending turn around the goal. */
  #cruise(dt) {
    const g = this.world.goal;
    this.flap = damp(this.flap, 0, 3, dt);
    this.v = damp(this.v, 21, 1, dt);
    let want = this.yaw;
    if (this.mode === 'arrived' && g) {
      const dx = this.x - g.x,
        dz = this.z - g.z,
        d = Math.hypot(dx, dz) || 1,
        turn = clamp((d - 105) / 60, -0.9, 0.9);
      const tx = -dz / d - (dx / d) * turn,
        tz = dx / d - (dz / d) * turn;
      want = Math.atan2(tx, -tz);
    }
    let diff = want - this.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.bank = damp(this.bank, clamp(diff * 1.6, -0.75, 0.75), 2.5, dt);
    this.yaw += ((G * Math.tan(this.bank)) / 21) * 1.35 * dt;
    const floor = this.terrain.floor(this.x, this.z) + (this.mode === 'arrived' ? 46 : 26);
    this.vy = damp(this.vy, clamp((floor - this.y) * 0.35, -9, 9), 1.6, dt);
    this.pitch = damp(this.pitch, 0, 3, dt);
    this.vx = Math.sin(this.yaw) * this.v;
    this.vz = -Math.cos(this.yaw) * this.v;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    this.climbing = damp(this.climbing, this.vy, 2.5, dt);
  }

  #company(dt, input) {
    // The call: gathers the flock, lights up lift, invites others, startles eagles.
    if (input.call && this.call <= 0 && this.mode === 'fly') {
      this.call = CALL_COOLDOWN * this.tally.call;
      this.callMax = this.call;
      this.pulse = 3.2;
      this.strain = Math.max(0, this.strain - 0.55);
      const sight = 1500 * this.tally.sight;
      let found = 0;
      for (const t of this.world.thermals) {
        if (Math.hypot(t.x - this.x, t.z - this.z) < sight && t.z < this.z + 200) {
          t.known = 10;
          found++;
        }
      }
      let scared = 0;
      for (const e of this.world.eagles) {
        if (
          e.state === 'chase' &&
          Math.hypot(e.x - this.x, e.y - this.y, e.z - this.z) < 105 / Math.min(1, this.tally.call * 1.3)
        ) {
          e.state = 'flee';
          e.t = 0;
          scared++;
          this.emit('scared');
        }
      }
      this.emit('call', { found, scared });
    }
    for (const t of this.world.thermals) {
      t.known = Math.max(0, t.known - dt);
      const g = t.guests;
      if (!g || g.joined) continue;
      const d = Math.hypot(t.x - this.x, t.z - this.z),
        gy = t.ground + (t.top - t.ground) * g.up;
      const near = d < t.r * 1.5 && Math.abs(this.y - gy) < 85;
      // They follow a bird that turns with them, not one that hurries past.
      const together = near && Math.abs(this.turned) > 0.12;
      g.warm = clamp(g.warm + (together ? dt / 1.8 : -dt * 0.2), 0, 1);
      if (near && this.pulse > 3) g.warm = 1;
      if (g.warm >= 1) {
        g.joined = true;
        const n = Math.round(g.n * this.tally.guests);
        this.flock += n;
        this.met += n;
        this.best = Math.max(this.best, this.flock);
        this.emit('joined', { n, x: t.x, y: gy, z: t.z });
      }
    }
    // A flock pushed too hard comes apart one bird at a time.
    const fast = smooth(38, 47, this.v);
    let gain = fast * 0.24;
    const kind = this.air.storm?.kind;
    if (kind && kind !== 'rain') gain += (kind === 'dust' ? 0.17 : 0.2) * this.tally.weather;
    if (this.inRibbon) gain = 0;
    gain *= this.tally.strain;
    this.strain = clamp(this.strain + (gain > 0.01 ? gain : -0.13) * dt, 0, 1);
    if (this.strain >= 1 && this.flock > 0) {
      this.peel += dt;
      if (this.peel > 1) {
        this.peel = 0;
        this.flock--;
        this.lost++;
        this.emit('strayed', { n: 1 });
      }
    } else this.peel = 0.4;
  }

  #hazards(dt) {
    for (const s of this.world.storms) {
      s.x += s.vx * dt;
      if (s.kind !== 'storm') continue;
      s.next -= dt;
      s.flash = Math.max(0, s.flash - dt * 3.5);
      if (s.next <= 0) {
        s.next = 3 + this.random() * 6;
        s.flash = 1;
        const d = Math.hypot(s.x - this.x, s.z - this.z);
        if (d < 1500) this.emit('thunder', { d });
      }
    }
    if (this.air.storm && !this.inStorm && this.mode === 'fly') {
      this.inStorm = true;
      this.emit('storm', { kind: this.air.storm.kind });
    }
    if (!this.air.storm) this.inStorm = false;
    for (const e of this.world.eagles) this.#eagle(e, dt);
    for (const b of this.world.balloons) {
      b.cool = Math.max(0, b.cool - dt);
      const dx = this.x - b.x,
        dy = this.y - b.y,
        dz = this.z - b.z,
        d = Math.hypot(dx, dy * 0.9, dz);
      if (d > 18 || this.mode !== 'fly') continue;
      // Silk is soft: the bird slides off it, startled.
      this.x += (dx / (d || 1)) * (18 - d);
      this.y += Math.max(0, dy / (d || 1)) * (18 - d);
      this.z += (dz / (d || 1)) * (18 - d);
      if (b.cool > 0) continue;
      b.cool = 6;
      const n = this.flock > 3 ? 1 : 0;
      this.flock -= n;
      this.lost += n;
      this.v = Math.max(18, this.v * 0.8);
      this.emit('bump', { n });
    }
    for (const w of this.world.swarms) {
      if (w.eaten >= 1) continue;
      if (Math.hypot(w.x - this.x, w.y - this.y, w.z - this.z) > w.r + 8 || this.mode !== 'fly') continue;
      w.eaten = 1;
      // Storks are the farmer's friends: a good meal and word gets round.
      const n = Math.round(3 * this.tally.feast);
      this.stamina = this.maxStamina;
      this.winded = false;
      this.strain = 0;
      this.flock += n;
      this.met += n;
      this.best = Math.max(this.best, this.flock);
      this.emit('feast', { n, x: w.x, y: w.y, z: w.z });
    }
  }

  #eagle(e, dt) {
    e.t += dt;
    e.cool = Math.max(0, e.cool - dt);
    const dx = this.x - e.x,
      dy = this.y - e.y,
      dz = this.z - e.z,
      d = Math.hypot(dx, dy, dz);
    let tx, ty, tz, speed;
    if (e.state === 'circle') {
      tx = e.hx + Math.cos(e.t * 0.35) * 90;
      tz = e.hz + Math.sin(e.t * 0.35) * 90;
      ty = e.hy + Math.sin(e.t * 0.2) * 15;
      speed = 24;
      if (d < 430 && this.mode === 'fly' && this.flock > 0 && e.cool <= 0) {
        e.state = 'chase';
        e.t = 0;
        this.emit('eagle');
      }
    } else if (e.state === 'chase') {
      tx = this.x + this.vx * 0.25;
      ty = this.y + (d > 120 ? 45 : 1);
      tz = this.z + this.vz * 0.25;
      speed = Math.min(44, 33 + e.t * 0.9);
      if (d < 9) {
        const n = Math.min(this.flock, 1 + Math.round(this.flock * 0.05));
        this.flock -= n;
        this.lost += n;
        this.strain = Math.min(0.95, this.strain + 0.5);
        this.emit('struck', { n });
        e.state = 'flee';
        e.t = 0;
      } else if (e.t > 17 || this.mode !== 'fly') {
        e.state = 'flee';
        e.t = 0;
        this.emit('outflown');
      }
    } else {
      tx = e.x - dx * 3 + 30;
      ty = e.y + 60;
      tz = e.z - dz * 3;
      speed = 32;
      if (e.t > 9) {
        e.state = 'circle';
        e.hx = e.x;
        e.hy = e.y;
        e.hz = e.z;
        e.cool = 40;
        e.t = 0;
      }
    }
    const ax = tx - e.x,
      ay = ty - e.y,
      az = tz - e.z,
      l = Math.hypot(ax, ay, az) || 1;
    const k = 1 - Math.exp(-dt * 2.6);
    e.vx = (e.vx || 0) + ((ax / l) * speed - (e.vx || 0)) * k;
    e.vy = (e.vy || 0) + ((ay / l) * speed - (e.vy || 0)) * k;
    e.vz = (e.vz || 0) + ((az / l) * speed - (e.vz || 0)) * k;
    e.x += e.vx * dt;
    e.y = Math.max(e.y + e.vy * dt, this.terrain.floor(e.x, e.z) + 12);
    e.z += e.vz * dt;
    const yaw = Math.atan2(e.vx, -e.vz);
    let turn = yaw - e.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    e.bank = damp(e.bank, clamp((turn / Math.max(dt, 0.001)) * 0.6, -0.9, 0.9), 4, dt);
    e.yaw = yaw;
    e.dist = d;
  }

  #collect(dt) {
    for (const t of this.world.tiles) {
      if (t.taken) {
        t.gone = Math.min(1, (t.gone || 0) + dt * 1.4);
        continue;
      }
      if (Math.abs(t.z - this.z) < 26 && Math.hypot(t.x - this.x, t.y - this.y, t.z - this.z) < 24) {
        t.taken = true;
        this.emit('tile', { id: t.id, fresh: !t.old });
      }
    }
  }

  /** One to three feathers: arriving, with company, before the light turns gold. */
  grade(startFlock) {
    if (this.mode !== 'arrived') return 0;
    let n = 1;
    if (this.flock >= startFlock + (this.leg.id === 'uluabat' ? 4 : 5)) n++;
    if (this.dayT < 0.9 && this.landings === 0) n++;
    return n;
  }
}
