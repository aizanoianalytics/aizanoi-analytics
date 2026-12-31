/** Joy at the wheel: the jumps with their slow picture, narrow passes, slides, wheelies and what they pay. Rules in stuntrules.js. */
import { calm } from '../core/calm.js';
import { G, damp } from '../core/g.js';
import { installStyle } from '../ui/hud.js';
import { wake } from '../veh/arcade.js';
import { buildRamps } from '../world/ramps.js';
import { ALL, FIRST, Flight, JUMPS, LEAST_AIR, Streak, cleared, flightOf, jumpBook, narrow, note, prize, trickName } from './stuntrules.js';

const kmh = (v) => Math.round(v * 3.6);
/** Metres, seconds, degrees as they are read best. */
const say = { near: (n) => (n > 1 ? `Close ×${n}` : 'Close one'), drift: (m) => `Drift ${Math.round(m)} m`, fast: (s) => `Flat out ${s.toFixed(0)} s`, wheelie: (m) => `Wheelie ${Math.round(m)} m`, stoppie: (m) => `Stoppie ${Math.round(m)} m`, air: () => 'Airborne', smash: (n) => `Knocked over ×${n}`, burnout: (s) => `Burnout ${s.toFixed(0)} s`, draft: (s) => `Slipstream ${s.toFixed(0)} s` };
/** From how much on each is worth a word. */
const LEAST = { fast: 1, near: 0, air: 0, smash: 1, burnout: 1, draft: 1 };
/** Seconds of a burnout that count in one run, and things knocked over that count within a second. */
const ENOUGH = { burnout: 8, smash: 6 };

export class Stunts {
  constructor() {
    this.ramps = buildRamps(G.world);
    this.flight = new Flight();
    this.streak = new Streak();
    this.passing = new WeakMap();
    this.pace = 1;
    this.shot = null;
    this.touched = -9;
    this.build();
    G.on('crash', (e) => {
      const v = G.player?.vehicle;
      if (e.vehicle !== v || !v || e.landing) return;
      this.touched = G.time;
      this.streak.crash(e.dv ?? 0);
    });
    this.fallen = [];
    G.on('smash', ({ vehicle: v, ref }) => {
      if (v !== G.player?.vehicle || !v.mine || ref === 'bush' || Math.hypot(v.vx, v.vz) < 4.5) return;
      this.fallen = this.fallen.filter((t) => G.time - t < 1);
      if (this.fallen.length >= ENOUGH.smash) return;
      this.fallen.push(G.time);
      this.streak.add('smash');
    });
    for (const type of ['load', 'newGame', 'death', 'arrested', 'exitVehicle']) G.on(type, () => this.drop(type === 'exitVehicle'));
  }

  // ---- what is kept -------------------------------------------------------------------------------------------------
  get book() {
    const flags = (G.state.flags ??= {});
    if (this.from !== flags.stunts || !this.from) {
      const old = flags.stunts && typeof flags.stunts === 'object' ? flags.stunts : {};
      const best = {};
      for (const [k, v] of Object.entries(old.best ?? {})) if (Number.isFinite(v)) best[k] = v;
      this.from = flags.stunts = { jumps: jumpBook(old.jumps), best, all: !!old.all };
    }
    return this.from;
  }
  get found() {
    return Object.keys(this.book.jumps).length;
  }
  /** For the menu: every jump, found or not. */
  list() {
    const { jumps, best } = this.book;
    return { total: JUMPS.length, found: this.found, best, jumps: this.ramps.map((r) => ({ ...r, best: jumps[r.id] ?? null })) };
  }
  record(kind, value) {
    const { best } = this.book;
    if (!(value > (best[kind] ?? 0))) return false;
    best[kind] = Math.round(value * 10) / 10;
    return true;
  }
  get paying() {
    return !G.missions?.active && !G.activities?.active;
  }

  // ---- the counter --------------------------------------------------------------------------------------------------
  build() {
    installStyle('stunt');
    this.node = document.createElement('div');
    this.node.className = 'bc-stunt';
    this.node.setAttribute('aria-hidden', 'true');
    this.what = document.createElement('span');
    this.worth = document.createElement('b');
    this.node.append(this.what, this.worth);
    document.getElementById('ui').append(this.node);
    this.said = '';
    this.until = 0;
  }
  write(what, worth, mode = '') {
    const text = `${what}|${worth}|${mode}`;
    if (text === this.said) return;
    this.said = text;
    this.what.textContent = what;
    this.worth.textContent = worth;
    this.node.className = `bc-stunt${what ? ' is-on' : ''}${mode ? ` is-${mode}` : ''}`;
  }

  drop(kindly) {
    const { cash } = this.streak;
    this.streak.reset();
    this.flight.on = false;
    this.release();
    this.pace = 1;
    if (kindly && cash >= 5) this.pay(cash);
  }
  pay(cash) {
    if (!this.paying || !G.econ.add(cash, 'Stunt driving')) return;
    this.write('Clean', `+${cash} TL`, 'paid');
    this.until = G.time + 1.7;
    this.record('streak', cash);
  }

  // ---- time and picture ---------------------------------------------------------------------------------------------
  /** How fast time runs, 1 as ever. Asked once a frame with the time that would pass. */
  slow(dt) {
    const f = this.flight;
    const v = G.player?.vehicle;
    const deep = f.on && f.slow && v && !v.onGround && f.air > 0.12 && f.left(v) > 0.28;
    this.pace = damp(this.pace, deep ? 0.42 : 1, deep ? 7 : 9, dt);
    if (this.pace > 0.985) this.pace = 1;
    return this.pace;
  }
  /** Beside the way of the car, where there is a clear view of it. */
  film(v, ahead) {
    if (calm.matches || G.cam.view === 2 || G.cam.still || !this.paying) return;
    const w = G.world;
    const [s, c] = [v.vx / (Math.hypot(v.vx, v.vz) || 1), v.vz / (Math.hypot(v.vx, v.vz) || 1)];
    const mid = { x: v.pos.x + s * ahead * 0.62, z: v.pos.z + c * ahead * 0.62 };
    const y = v.pos.y + 0.6;
    let best = null;
    for (const e of [1, -1]) {
      for (const off of [11, 8, 14]) {
        const [x, z] = [mid.x + c * off * e, mid.z - s * off * e];
        const ground = w.height(x, z, y + 1);
        const eye = Math.max(ground + 0.9, w.terrain(x, z) + 0.9, v.pos.y - 1.2);
        if (eye > y + 5) continue;
        let clear = true;
        // No lamp post before the lens, nor on the way to the car.
        for (let k = 0; k <= 0.8 && clear; k += 0.1) {
          const [px, pz] = [x + (mid.x - x) * k, z + (mid.z - z) * k];
          w.solid.near(px, pz, 1, null, (q) => {
            if (q.y1 > eye + 0.3 && q.ref !== 'bush' && Math.hypot(q.x - px, q.z - pz) < q.r + 0.75) clear = false;
          });
        }
        for (const k of [0, 0.5, 1]) {
          const [tx, tz] = [v.pos.x + s * ahead * k, v.pos.z + c * ahead * k];
          const d = Math.hypot(tx - x, tz - z);
          if (w.solid.ray(x, eye, z, (tx - x) / d, (tz - z) / d, d, (y + 1.4 - eye) / d) < d - 0.5) clear = false;
        }
        if (clear && !best) best = [x, eye, z];
      }
    }
    if (!best) return;
    this.shot = G.cam.shot({ from: best, to: [best[0] + s * 1.5, best[1] + 0.25, best[2] + c * 1.5], look: v, fov: 38, fovTo: 31, seconds: 5, ease: 'linear' });
    this.view = G.cam.still;
  }
  release() {
    if (this.view && G.cam.still === this.view) G.cam.release();
    this.view = this.shot = null;
  }

  // ---- every frame --------------------------------------------------------------------------------------------------
  update(dt) {
    const p = G.player;
    const v = p?.vehicle;
    const live = G.mode === 'play' && v && v.driver === p && !v.aircraft && !v.wrecked && !G.transit?.ride;
    if (live) {
      this.fly(v, dt);
      this.pass(v, dt);
      this.slide(v, dt);
      this.spin(v, dt);
      this.tow(v, dt);
    } else if (this.flight.on || this.view) this.drop();
    this.hint(v);
    const cash = this.streak.tick(dt);
    if (cash >= 5) this.pay(cash);
    if (this.until > G.time) return;
    const s = this.streak;
    if (!live || !s.live || s.points < 6) return this.write('', '');
    const text = Object.entries(s.kinds).filter(([k, n]) => n >= (LEAST[k] ?? 6)).map(([k, n]) => say[k](n)).join(' · ');
    this.write(text, this.paying ? `${s.cash} TL${s.times > 1 ? `  ×${s.times.toFixed(s.times % 1 ? 2 : 0)}` : ''}` : s.times > 1 ? `×${s.times.toFixed(1)}` : '');
  }

  state(v) {
    return { x: v.pos.x, y: v.pos.y, z: v.pos.z, pitch: v.groundPitch, roll: v.groundRoll, yaw: v.heading, speed: Math.hypot(v.vx, v.vz) };
  }
  fly(v, dt) {
    const f = this.flight;
    if (this.car !== v) {
      f.on = false;
      this.car = v;
    }
    if (v.onGround) {
      if (f.on) this.landed(v, f.land({ x: v.pos.x, z: v.pos.z, upright: v.upright !== false }));
      if (this.view && G.time > this.linger) this.release();
      return;
    }
    if (!f.on) {
      const jump = this.ramps.find((r) => Math.hypot(r.lip.x - v.pos.x, r.lip.z - v.pos.z) < 5.5 && v.vx * Math.sin(r.h) + v.vz * Math.cos(r.h) > 4) ?? null;
      f.start({ ...this.state(v), jump });
      v.upright = true;
      const w = G.world;
      f.left = (car) => {
        const drop = Math.max(0, car.pos.y - w.height(car.pos.x + car.vx * 0.3, car.pos.z + car.vz * 0.3, car.pos.y));
        return (car.vy + Math.sqrt(Math.max(0, car.vy * car.vy + 19.62 * drop))) / 9.81;
      };
      const angle = Math.atan2(v.vy, f.speed);
      const { air, far } = flightOf(Math.hypot(f.speed, v.vy), angle, v.pos.y - w.terrain(v.pos.x + Math.sin(v.heading) * 6, v.pos.z + Math.cos(v.heading) * 6));
      f.slow = air > 0.95 && (!!jump || air > 1.25);
      this.linger = 0;
      if (jump && air > 1) this.film(v, far);
    }
    f.tick(dt, this.state(v));
  }
  landed(v, f) {
    this.linger = G.time + 0.35;
    if (f.air < LEAST_AIR) return;
    const { jump } = f;
    this.record('air', f.air);
    this.record('far', f.far);
    if (f.air > 0.75) G.input.rumble(0.7, 0.25);
    const figures = `${Math.round(f.far)} m · ${f.air.toFixed(1)} s${f.flips + f.rolls || f.spin >= 180 || !f.upright ? ` · ${f.upright ? trickName(f) : 'landed on the roof'}` : ''}`;
    if (!jump || !this.paying) {
      if (f.air > 0.8 && f.upright) {
        this.streak.add('air', f.air + (f.flips + f.rolls) * 2);
        if (f.flips + f.rolls) G.ui.banner(trickName(f), figures);
      }
      return;
    }
    if (!f.upright) return void G.ui.notify(`${figures}. No prize for that.`, { title: jump.name, seconds: 4 });
    if (!cleared(f)) return void G.ui.notify(`${figures}. Faster!`, { title: jump.name, seconds: 3 });
    const first = note(this.book.jumps, jump.id, f);
    const cash = prize(f) + (first ? FIRST : 0);
    G.econ.add(cash, 'Stunt jump');
    G.ui.banner(first ? `Jump found: ${jump.name}` : `${jump.name}: ${trickName(f)}`, `${figures} · +${cash} TL${first ? ` · ${this.found} of ${JUMPS.length}` : ''}`);
    G.audio?.ui?.(first ? 'win' : 'ok');
    G.emit('stunt', { jump, first, flight: f, found: this.found });
    if (this.found === JUMPS.length && !this.book.all) {
      this.book.all = true;
      G.econ.add(ALL, 'Every jump in the city');
      setTimeout(() => G.ui.notify(`Every jump in the city. ${ALL.toLocaleString('en-US')} TL.`, { title: 'Stunt jumps', seconds: 7 }), 5200);
    }
  }

  pass(v, dt) {
    if (!v.onGround) return;
    const speed = Math.hypot(v.vx, v.vz);
    const touched = G.time - this.touched < 0.3;
    for (const o of G.vehicles.list) {
      if (o === v || !(o.pilot || o.driver) || o.police || o.spec.class === 'rail') continue;
      const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
      if (dx * dx + dz * dz > 260 || Math.abs(o.pos.y - v.pos.y) > 1.6) {
        const m = this.passing.get(o);
        if (m) m.beside = false;
        continue;
      }
      let m = this.passing.get(o);
      if (!m) this.passing.set(o, (m = {}));
      m.off = Math.max(0, (m.off ?? 0) - dt);
      const [left, ahead] = v.local(o.pos.x, o.pos.z);
      const turn = Math.abs(Math.sin(o.heading - v.heading)), line = Math.abs(Math.cos(o.heading - v.heading));
      const gap = Math.abs(left) - (v.width + o.width * line + o.length * turn) / 2;
      const reach = (v.length + o.length * line + o.width * turn) / 2;
      if (narrow(m, { ahead: v.speed < 0 ? -ahead : ahead, gap, reach, speed, closing: Math.hypot(v.vx - o.vx, v.vz - o.vz), touched })) {
        this.streak.add('near');
        this.passes = (this.passes ?? 0) + 1;
        this.record('near', this.streak.kinds.near);
      }
    }
  }

  slide(v, dt) {
    const s = this.streak;
    if (!v.onGround) return;
    const speed = Math.hypot(v.vx, v.vz);
    const lat = Math.abs(v.vx * Math.cos(v.heading) - v.vz * Math.sin(v.heading));
    const one = v.up?.a ?? 0;
    if (!v.bike && speed > 6 && lat > 1.7 && v.slip > 0.15) {
      s.add('drift', speed * dt);
      this.record('drift', s.kinds.drift);
    }
    if (Math.abs(one) > 0.2 && speed > 3) {
      const kind = one > 0 ? 'wheelie' : 'stoppie';
      s.add(kind, speed * dt);
      this.record(kind, s.kinds[kind]);
    }
    const top = v.bike ? 21 : 31;
    if (speed > top && v.speed > 0) s.add('fast', dt);
    if (speed > 25 && v.speed > 0) this.record('speed', kmh(speed));
  }

  /** Smoke on the spot; whoever stands near turns his head. */
  spin(v, dt) {
    const burn = v.mine && v.onGround ? v.arc?.burn ?? 0 : 0;
    if (burn < 0.6) return void (this.spun = 0);
    const before = this.spun ?? 0;
    this.spun = before + dt;
    const s = this.streak;
    if (this.spun > 0.5 && (s.kinds.burnout ?? 0) < ENOUGH.burnout) s.add('burnout', dt);
    if (before < 1.2 && this.spun >= 1.2) G.peds.gather(v.pos);
  }
  /** The air behind another car: looked for a few times a second, felt as a pull. */
  tow(v, dt) {
    const speed = Math.hypot(v.vx, v.vz);
    if (G.frame % 6 === 0) {
      let best = 0;
      if (speed > 12 && v.mine && v.onGround) for (const o of G.vehicles.list) {
        if (o === v || Math.abs(o.pos.y - v.pos.y) > 2 || Math.hypot(o.vx, o.vz) < 9) continue;
        const [side, front] = v.local(o.pos.x, o.pos.z);
        if (front < 0 || front > 30 || Math.cos(o.heading - v.heading) < 0.9) continue;
        best = Math.max(best, wake(front - (v.length + o.length) / 2, side, speed));
      }
      this.pull = best;
    }
    v.draft = damp(v.draft ?? 0, this.pull ?? 0, this.pull > (v.draft ?? 0) ? 1.6 : 1.1, dt);
    if (v.draft < 0.01) v.draft = 0;
    if (this.pull > 0.4 && speed > 16) this.streak.add('draft', dt);
  }

  /** The first ramp somebody comes by is pointed out once. */
  hint(v) {
    if (G.frame % 30 || !v || G.state?.flags?.tip_ramp || !this.paying || G.police.level) return;
    const near = this.ramps.find((r) => Math.hypot(r.x - v.pos.x, r.z - v.pos.z) < 45);
    if (!near) return;
    G.state.flags.tip_ramp = true;
    G.ui.help(`A ramp: take it at speed. In the air, ${G.input.label('handbrake')} and the steering roll the car.`, 9);
  }
}
export const installStunts = () => (G.stunts = new Stunts());
