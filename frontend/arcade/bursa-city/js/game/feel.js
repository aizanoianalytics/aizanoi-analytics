/**
 * How the hands feel, apart from anything that moves: presses that are kept, blows that stop the world for a moment, guns
 * that kick and calm down again, whom an aim is meant for. Nothing here knows the city, so tests can read it alone.
 *
 * `Recoil` is shortened from extensions/weapon-pose/recoil.js of GameSystems, Copyright (c) 2026 Kasper Olesen, MIT.
 * `Press`, the hip and aim spread and `pick` follow src/systems/weapons/{index,config,Aim}.ts of leonida, Copyright (c)
 * 2026 BridgeMind, MIT. Licence texts: js/vendor/ported.LICENSE.
 */

/** A press counts for a moment, so that fast clicks strike as soon as the hand is free. One press, never a queue. */
export class Press {
  constructor() {
    this.left = 0;
  }
  tick(dt, hit, keep = 0.3) {
    this.left = hit ? keep : Math.max(0, this.left - dt);
  }
  take() {
    const yes = this.left > 0;
    this.left = 0;
    return yes;
  }
}

/** Seconds the world holds its breath when a blow lands: jab, cross, hook; a blow with something in the hand; into a guard; a parry. */
export const STOP = { fists: [0.035, 0.045, 0.085], armed: 0.075, guard: 0.025, parry: 0.08 };
/** Blows in quick succession never stop it for longer than this. */
export const STOP_MOST = 0.12;

/** `scale(dt)` gives the part of a frame that passes; the rest of the frame is not lost when the stop ends within it. */
export class Hitstop {
  constructor() {
    this.left = this.spent = 0;
    this.calm = 9;
  }
  hit(seconds) {
    const more = Math.min(Math.max(seconds, this.left) - this.left, STOP_MOST - this.spent);
    if (more > 0) {
      this.left += more;
      this.spent += more;
    }
    this.calm = 0;
  }
  scale(dt) {
    if (this.left <= 0) {
      if ((this.calm += dt) > 0.12) this.spent = 0;
      return 1;
    }
    const held = Math.min(this.left, dt);
    this.left -= held;
    return (held * 0.05 + dt - held) / dt;
  }
}

const Z = 0.7;
const ZD = Math.sqrt(1 - Z * Z);
const PEAK = Math.exp((-Z / ZD) * Math.atan2(ZD, Z));
/** The view jumps up by `rise` radians a shot and comes back by itself; a little of it stays while the shots go on. */
export class Recoil {
  constructor() {
    this.x = this.v = this.sx = this.sv = this.drift = this.pitch = this.yaw = this.punch = 0;
    this.w = 4 / (Z * 0.24);
  }
  kick(rise, k = Math.random()) {
    const i = (rise * this.w) / PEAK;
    this.v += i;
    this.sv += i * 0.28 * (k * 2 - 1);
    this.drift = Math.min(0.05, this.drift + rise * 0.2);
    this.punch = Math.min(4, this.punch + rise * 55);
  }
  update(dt) {
    const { w } = this;
    for (let left = Math.min(dt, 0.25); left > 1e-9;) {
      const h = Math.min(1 / 240, left);
      left -= h;
      this.v += (-w * w * this.x - 2 * Z * w * this.v) * h;
      this.x += this.v * h;
      this.sv += (-w * w * this.sx - 2 * Z * w * this.sv) * h;
      this.sx += this.sv * h;
    }
    this.drift *= Math.exp(-dt / 0.35);
    this.punch *= Math.exp(-7 * dt);
    this.pitch = this.x + this.drift;
    this.yaw = this.sx;
  }
}

/** What every shot adds to the spread (radians), and how fast that calms down again (radians a second). */
export const BLOOM = 0.01;
export const CALM = 0.02;
/** Half the angle of the cone a shot may go to. The crosshair shows the same number. */
export function spreadOf(base, { aim, speed = 0, bloom = 0, crouch = false } = {}) {
  const wide = base * (aim ? 1 : 2.2) * (1 + Math.min(6.2, Math.abs(speed)) / 4) * (crouch ? 0.75 : 1) + bloom;
  return Math.min(Math.max(base, 0.05), wide);
}
/** Pixels from the middle of the picture for an angle; `fov` in degrees, `height` of the picture in pixels. */
export const pixels = (angle, fov, height) => (Math.tan(angle) / Math.tan((fov * Math.PI) / 360)) * (height / 2);

/** Pressing aim turns the view to somebody this near to the middle (radians, metres) within `turn` seconds, and follows him gently for `stay` seconds while the mouse rests. */
export const HELP = { angle: 0.17, range: 45, turn: 0.2, stay: 1.6, follow: 5 };
/** The one an aim is meant for. `list` holds {angle, d, foe}; people who mean no harm are never picked. */
export function pick(list, { angle = HELP.angle, range = HELP.range } = {}) {
  let best = null;
  let least = Infinity;
  for (const q of list) {
    if (!q.foe || q.angle > angle || q.d > range || q.d < 0.5) continue;
    const cost = q.angle * 30 + q.d * 0.3;
    if (cost < least) [best, least] = [q, cost];
  }
  return best;
}

/** What a full magazine takes from the pockets. `ammo` counts all rounds, those in the magazine too. */
export const filled = (size, ammo) => Math.min(size, Math.max(0, ammo || 0));
export const canReload = (size, ammo, loaded) => filled(size, ammo) > (loaded ?? 0);
/** Seconds after the last round until the hand goes to the next magazine by itself. */
export const DRY = 0.25;

/** The angle on the screen, clockwise from straight ahead, of somebody at (dx, dz) from the player; the view looks along (sin, cos) of `yaw`. */
export function side(dx, dz, yaw) {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  return Math.atan2(dz * s - dx * c, dx * s + dz * c);
}

/** How somebody in the path of a car takes it: seconds until the jump, or never for the few who freeze. `h` in 0…1 belongs to the person. */
export const LEAP = { seconds: 0.45, speed: 6.2, ahead: 16 };
export const startle = (h) => (h < 0.18 ? Infinity : 0.15 + ((h - 0.18) / 0.82) * 0.3);
