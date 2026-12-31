/**
 * How the car under the player's hands behaves: rules only, no scene, so they can be tried out in node. Everybody
 * else in the streets keeps the tyre model in vehicle.js.
 *
 * The steering curve, the grip and turning limits, the pedals and the way a wall lets go again follow
 * `src/oyuncu/araba.js` of istanbul-3d, Copyright (c) 2026 İstanbul 3D katkıcıları, MIT. Licence text:
 * js/vendor/ported.LICENSE. The slide that lives on under power, and lets go softly instead of snapping, follows
 * `src/physics/vehicle.js` of pursuit-3d, Copyright (c) 2026 MTechno, MIT (same file). Steering as far as the car
 * slides is an idea of Sketchbook. What makes one car differ from the next is this game's own.
 */
const GRAV = 9.81;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
/** The same as THREE.MathUtils.damp. */
const damp = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));

/** Rolling and air: a share of the speed and a little that is always there, m/s². */
const DRAG = [0.055, 0.28];
export const LOCK = 0.62;

/**
 * What each kind does with the wheel. lock: farthest turn; calm: speed (m/s) at which half of it is left; turnIn: how
 * quickly it answers; hold: grip; stop: brakes, m/s²; back: reversing pull; sway: how much the body rolls; tail: the
 * handbrake turn, see TAIL; lean: how far the tail comes round under full power alone.
 */
const KINDS = {
  hatchback: { calm: 14, turnIn: 8.5, sway: 0.9 },
  saloon: {},
  old: { turnIn: 5.8, hold: 0.93, stop: 11.5, sway: 1.35, lean: 0.16 },
  estate: { calm: 12, turnIn: 6.2, hold: 0.95, sway: 1.15 },
  sport: { calm: 15, turnIn: 9, hold: 1.12, stop: 15, sway: 0.65, lean: 0.2 },
  suv: { calm: 12, turnIn: 6.2, hold: 0.93, sway: 1.2 },
  van: { calm: 11, turnIn: 5.4, hold: 0.86, stop: 11.5, sway: 1.25, tail: 'long' },
  minibus: { calm: 11, turnIn: 5, hold: 0.82, stop: 11, sway: 1.25, tail: 'long' },
  heavy: { lock: 0.6, calm: 10, turnIn: 4, settle: 6, hold: 0.62, stop: 8.5, back: 2.6, tail: 'heavy' },
  scooter: { lock: 0.5, calm: 11, turnIn: 9, hold: 0.76, stop: 10.5, tail: 'bike' },
  motor: { lock: 0.5, calm: 13, turnIn: 8, hold: 0.86, stop: 11.5, tail: 'bike' },
};
const PLAIN = { lock: LOCK, calm: 13, turnIn: 7, settle: 9, hold: 1, stop: 13.5, back: 4.6, sway: 1, tail: 'car', lean: 0 };
/** Handbrake: side grip left, turning allowed (times the grip), how fast it comes round, drag (m/s²), least lock. */
const TAIL = {
  car: { side: 0.3, most: 3.2, round: 7, drag: 3.5, lock: 0.42 },
  long: { side: 0.34, most: 2.4, round: 5, drag: 4.2, lock: 0.34 },
  heavy: { side: 0.36, most: 1.48, round: 3.2, drag: 6.5, lock: 0 },
  bike: { side: 0.42, most: 1.9, round: 5, drag: 5, lock: 0.3 },
};

/** Which of the kinds a data sheet belongs to: the old saloons with a carburettor are a kind of their own. */
export function kindOf({ class: cls, engine, id }) {
  if (/bus|truck|tractor/.test(cls) && cls !== 'minibus') return 'heavy';
  if (cls === 'saloon' && (engine === 'carb' || id === 'w123')) return 'old';
  if (cls === 'bicycle') return 'scooter';
  return KINDS[cls] ? cls : 'saloon';
}

/** The temper of a car, from what its data sheet says. */
export function temper({ power, mass, top, L, kind = 'saloon' }) {
  const pull = 6.6 * clamp((power / mass / 68) ** 0.8, 0.22, 1.45);
  // The engine fades towards a speed picked so that the car really ends at its top speed.
  const rest = clamp((DRAG[0] * top + DRAG[1]) / pull, 0, 0.9);
  const own = { ...PLAIN, ...KINDS[kind] };
  return { ...own, tail: TAIL[own.tail], kind, pull, top, L, fade: top / (1 - rest) ** (1 / 1.6) };
}

/** Gas and brake at once below this speed (m/s) spin the wheels on the spot; let go of the brake after `warm` seconds, and it leaps off for `leap`. */
export const BURN = { speed: 5, turn: 2.5, creep: 1.1, warm: 0.7, leap: 0.55 };
/**
 * The burnout: the front holds, the driven wheels spin, and with the wheel turned the tail goes round the nose. True while
 * it goes on. `s.burn` 0 … 1, `s.hot` seconds. That both pedals together do this is an idea of heatwave; own code.
 */
export function burning(s, c, t, { mu = 1.2, live = true } = {}, dt) {
  const on = live && c.throttle > 0.5 && c.brake > 0.3 && !c.hand && Math.abs(s.u) < BURN.speed && s.u > -1 && t.tail !== TAIL.heavy;
  if (!on) {
    if (s.burn > 0.5 && s.hot > BURN.warm && c.throttle > 0.5) s.leap = BURN.leap;
    s.burn = s.hot = 0;
    return false;
  }
  s.burn = damp(s.burn ?? 0, 1, 7, dt);
  s.hot = (s.hot ?? 0) + dt;
  const wheel = clamp(c.steer, -1, 1);
  const wet = clamp(mu / 1.2, 0.4, 1);
  s.steer = damp(s.steer, -wheel * t.lock, t.turnIn, dt);
  s.u = damp(s.u, BURN.creep * Math.abs(wheel) * (2 - wet), 4, dt);
  s.w = damp(s.w, -wheel * BURN.turn * s.burn, 4, dt);
  // Round the front axle, not round the middle.
  s.lat = damp(s.lat, -s.w * t.L * 0.5, 8, dt);
  s.backing = false;
  s.rest = 0.36;
  s.loose = s.hard = 0;
  s.pinned = (s.pinned ?? 9) + dt;
  s.slide = 0.35 + 0.5 * s.burn;
  return true;
}

/** Air left for the one who drives close behind another at speed: 0 … 1, by the gap (m) between them, how far to the side he is, and his speed (m/s). */
export const wake = (gap, side, speed) => (speed < 12 || gap < 0.5 ? 0 : clamp((17 - gap) / 11, 0, 1) * clamp((1.9 - Math.abs(side)) / 0.9, 0, 1) * clamp((speed - 12) / 6, 0, 1));

/** Farthest the front wheels go at this speed (m/s). */
export const steerLimit = (t, v) => t.lock / (1 + (Math.abs(v) / t.calm) ** 1.35);

/**
 * One step on the ground. `s` is what the car does: u forwards, lat to the left, w turning to the left, steer; it also
 * keeps loose (0 … 1, how far the tail has let go), rest, hard and pinned (seconds since a wall was touched), and shove,
 * the turn somebody at the rear wheel has given it (rad/s, to the left): it dies away, and at once for who steers against it.
 * `c` the pedals and wheel (steer −1 left … 1 right). `road`: mu of the ground (1.2 is dry asphalt under ordinary
 * tyres), slope in radians, drag extra m/s² per m/s, live false with the engine off, power and brakes as factors.
 */
export function drive(s, c, t, road, dt) {
  if (burning(s, c, t, road, dt)) return 0;
  const V = Math.abs(s.u);
  const { mu = 1.2, slope = 0, drag = 0, live = true, brakes = 1 } = road;
  // Off the hot tyres with the foot still down: a short leap.
  s.leap = c.throttle > 0.5 ? Math.max(0, (s.leap ?? 0) - dt) : 0;
  const power = (road.power ?? 1) * (s.leap ? 1.3 : 1);
  const { tail } = t;
  const wheel = clamp(c.steer, -1, 1);
  s.loose ??= 0;
  s.rest ??= 0;
  s.hard ??= 0;
  s.pinned ??= 9;

  // The front wheels may always point as far as the car slides, and cross the middle faster than they leave it.
  const slip = V > 4 ? Math.atan2(s.lat, V) : 0;
  let want = -wheel * steerLimit(t, s.u);
  if (wheel && want * slip > 0) want = Math.sign(want) * Math.min(t.lock, Math.max(Math.abs(want), Math.abs(slip)));
  if (c.hand && wheel && s.u > 4 && Math.abs(want) < tail.lock) want = -wheel * tail.lock;
  s.steer = damp(s.steer, want, !wheel ? 11 : want * s.steer < 0 ? t.turnIn * 1.8 : t.turnIn, dt);

  const gas = live ? c.throttle : 0;
  // Somebody who brakes to a stop wants to stand; only holding on goes backwards.
  s.rest = s.u > 2 ? 0.36 : Math.max(0, s.rest - (c.brake > 0.05 ? dt : dt * 3));
  s.backing = live && c.brake > 0.05 && !c.throttle && s.u < 0.8 && s.rest <= 0;
  // Tyres on wet leaves or grass can neither pull nor stop as they do on asphalt.
  const bite = clamp(mu / 1.1, 0.25, 1.1);
  let a = 0;
  if (gas && s.u > -0.8) a += Math.min(gas * t.pull * power, 11 * bite) * Math.max(0, 1 - (V / t.fade) ** 1.6) * (c.hand ? 0.35 : 1);
  else if (c.throttle && s.u <= -0.8) a += t.stop * bite * c.throttle;
  if (s.backing) a -= t.back * c.brake * Math.max(0, 1 - V / 9);
  else if (c.brake) a -= Math.sign(s.u) * Math.min(t.stop * brakes * bite * c.brake, V / dt);
  if (c.hand) a -= Math.sign(s.u) * Math.min(tail.drag * (wheel ? 1 : 2) * bite, V / dt);
  a -= s.u * (DRAG[0] + drag) + Math.sign(s.u) * Math.min(DRAG[1], V / dt);
  if (!c.throttle && !c.brake) a -= s.u * 0.12;
  // Nobody lets the car roll away at a standstill.
  if (V > 0.4 || gas) a -= GRAV * Math.sin(slope) * 0.85;
  s.u += a * dt;
  if (V < 0.25 && !gas && !s.backing) s.u = 0;

  const grip = 11.5 * (mu / 1.2) * t.hold;
  const ask = (s.u * Math.tan(s.steer)) / t.L;
  // How far the tail has let go: at once by the handbrake, a little by power in the cars that like to, and it comes
  // back slowly under gas, quickly without. Steering against it helps.
  const swing = t.lean * gas * (V > 9 && Math.abs(ask) * V > grip * 1.05 ? clamp((V - 9) / 6, 0, 1) : 0);
  const back = (gas ? (t.lean ? 2 : 3.2) : 4.2) * (wheel && want * slip > 0 ? 1.5 : 1);
  s.loose = c.hand && s.u > 3 ? Math.min(1, s.loose + 9 * dt) : s.loose < swing ? Math.min(swing, s.loose + 0.9 * dt) : Math.max(swing, s.loose - back * dt);
  if (s.shove) {
    s.loose = Math.max(s.loose, Math.min(0.8, Math.abs(s.shove)));
    s.shove *= Math.exp(-(wheel && want * s.shove < 0 ? 6 : 2.3) * dt);
    if (Math.abs(s.shove) < 0.05 || V < 5) s.shove = 0;
  }
  // Letting go of the handbrake catches the car for whoever drives; the tail-happy ones are caught later.
  const hold = lerp(1 + (t.lean ? -0.1 : 0.3) * Math.min(1, Math.abs(s.lat) / 7), tail.side, s.loose);
  const caught = clamp(s.lat, -grip * hold * dt, grip * hold * dt);
  s.lat -= caught;
  // With the foot down a slide ends in the new direction rather than in a standstill. Never more than it took away.
  if (gas && !c.hand && s.u > 0) s.u += Math.min(0.45, (0.9 * Math.abs(s.lat)) / Math.max(1, V)) * Math.abs(caught);
  // What the front wheels ask for, but no more than the road lets the car turn.
  const most = (grip * lerp(1, tail.most, c.hand ? 1 : s.loose * 0.35)) / Math.max(3, V);
  let turn = clamp(ask, -most, most);
  // Nose against a wall with the foot down: it works its way round instead of standing there for good.
  s.pinned += dt;
  if (s.pinned < 0.2 && wheel && V < 2.5 && (gas || s.backing)) turn = -wheel * (s.backing ? -1 : 1) * 0.9;
  s.w = damp(s.w, turn + (s.shove || 0), c.hand ? tail.round : t.settle, dt);

  s.hard = c.brake > 0.92 && !s.backing && V > 9 ? s.hard + dt : 0;
  const limit = V > 9 ? clamp((Math.abs(ask) * V) / grip - 1.25, 0, 1) * 0.3 : 0;
  s.slide = Math.max(clamp((Math.abs(s.lat) - 0.9) / 5, 0, 1), limit, c.hand && V > 5 ? 0.45 : 0, s.hard > 0.25 ? 0.3 : 0);
  return a;
}

/**
 * Against a wall or a post, n pointing at the car, r from its middle to the touch: the way into the wall is taken
 * out, the way along it stays. Returns the speed lost into the wall.
 */
export function brush(s, nx, nz, rx, rz) {
  const vn = s.vx * nx + s.vz * nz;
  if (vn >= 0) return 0;
  const along = 1 - Math.min(0.22, -vn * 0.016);
  s.vx = (s.vx - nx * vn) * along - nx * vn * 0.22;
  s.vz = (s.vz - nz * vn) * along - nz * vn * 0.22;
  // The nose is turned away a little, never thrown round.
  s.w = clamp(s.w + (rz * nx - rx * nz) * -vn * 0.05, -2.2, 2.2);
  return -vn;
}

/**
 * What a hit from another car does to the one the player drives: it is pushed, but hardly turned, so that nobody is
 * thrown round by a stranger. dw is the turning the hit would give; returns the one it gives.
 */
export const steady = (w, dw) => (Math.abs(w + dw) <= Math.abs(w) ? w + dw : w + clamp(dw * 0.25, -0.45, 0.45));

/** Thin posts give way to a car: from which speed (m/s, for 1200 kg) and how much speed they take. Others stand. */
export const THIN = { lamp: [6, 1.7], signal: [5, 1.3], phone: [4, 1.3], postbox: [3.5, 1], bin: [1.5, 0.3], bench: [2.5, 0.7] };
/**
 * What stands on pavements and gives way to the player's car, and to his foot: how it is called in the city, what it looks
 * like when it flies (gfx/fx.js), the speed at which it goes and what that costs.
 */
export const KNOCK = {
  scenery_trash_can: ['can', 1.5, 0.2], scenery_rubbish_container: ['bin', 3.5, 1.1], scenery_plastic_chair: ['chair', 0.8, 0.08], scenery_cafe_table_set: ['table', 1.5, 0.3],
  scenery_park_bench: ['bench', 2.5, 0.6], scenery_picnic_table: ['table', 3.5, 0.9], scenery_bollard_metal: ['bollard', 5, 0.7],
  clutter_stool: ['chair', 0.6, 0.05], clutter_table: ['table', 1, 0.15], clutter_bowl: ['cone', 0.4, 0.02], clutter_water: ['can', 1.2, 0.2], clutter_gas: ['can', 1.8, 0.3],
  clutter_recycle: ['can', 2, 0.35], clutter_laundry_rack: ['barrier', 1, 0.1], clutter_bicycle: ['barrier', 1.4, 0.2], clutter_news: ['can', 1.8, 0.3], clutter_simit_cart: ['table', 2.5, 0.5],
};
