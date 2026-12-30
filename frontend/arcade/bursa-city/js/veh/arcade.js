/**
 * How the car under the player's hands behaves: rules only, no scene, so they can be tried out in node. Everybody
 * else in the streets keeps the tyre model in vehicle.js.
 *
 * The steering curve, the grip and turning limits, the pedals and the way a wall lets go again follow
 * `src/oyuncu/araba.js` of istanbul-3d, Copyright (c) 2026 İstanbul 3D katkıcıları, MIT. Licence text:
 * js/vendor/ported.LICENSE. What makes one car differ from the next is this game's own.
 */
const GRAV = 9.81;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** The same as THREE.MathUtils.damp. */
const damp = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));

/** Rolling and air: a share of the speed and a little that is always there, m/s². */
const DRAG = [0.055, 0.28];
export const LOCK = 0.62;

/** The temper of a car, from what its data sheet says. */
export function temper({ power, mass, top, L, bike = false, heavy = false, long = false }) {
  const pull = 8.6 * clamp((power / mass / 68) ** 0.8, 0.22, 1.3);
  // The engine fades towards a speed picked so that the car really ends at its top speed.
  const rest = clamp((DRAG[0] * top + DRAG[1]) / pull, 0, 0.9);
  return {
    pull, top, L,
    fade: top / (1 - rest) ** (1 / 1.6),
    stop: heavy ? 8.5 : bike ? 10.5 : 13.5,
    back: heavy ? 2.6 : 4.6,
    // A long or heavy one answers the wheel later and turns wider.
    lock: heavy ? 0.6 : bike ? 0.5 : LOCK,
    calm: heavy ? 10 : long ? 12 : 13,
    turnIn: heavy ? 4 : long ? 6 : 7,
    settle: heavy ? 6 : 9,
    hold: bike ? 0.78 : heavy ? 0.62 : 1,
  };
}

/** Farthest the front wheels go at this speed (m/s). */
export const steerLimit = (t, v) => t.lock / (1 + (Math.abs(v) / t.calm) ** 1.35);

/**
 * One step on the ground. `s` is what the car does: u forwards, lat to the left, w turning to the left, steer.
 * `c` the pedals and wheel (steer −1 left … 1 right). `road`: mu of the ground (1.2 is dry asphalt under ordinary
 * tyres), slope in radians, drag extra m/s² per m/s, live false with the engine off, power and brakes as factors.
 */
export function drive(s, c, t, road, dt) {
  const V = Math.abs(s.u);
  const { mu = 1.2, slope = 0, drag = 0, live = true, power = 1, brakes = 1 } = road;
  const wheel = clamp(c.steer, -1, 1);
  s.steer = damp(s.steer, -wheel * steerLimit(t, s.u), wheel ? t.turnIn : 11, dt);

  const gas = live ? c.throttle : 0;
  s.backing = live && c.brake > 0.05 && !c.throttle && s.u < 0.8;
  // Tyres on wet leaves or grass can neither pull nor stop as they do on asphalt.
  const bite = clamp(mu / 1.1, 0.25, 1.1);
  let a = 0;
  if (gas && s.u > -0.8) a += Math.min(gas * t.pull * power, 11 * bite) * Math.max(0, 1 - (V / t.fade) ** 1.6) * (c.hand ? 0.35 : 1);
  else if (c.throttle && s.u <= -0.8) a += t.stop * bite * c.throttle;
  if (s.backing) a -= t.back * c.brake * Math.max(0, 1 - V / 11);
  else if (c.brake) a -= Math.sign(s.u) * Math.min(t.stop * brakes * bite * c.brake, V / dt);
  if (c.hand) a -= Math.sign(s.u) * Math.min(6.5 * bite, V / dt);
  a -= s.u * (DRAG[0] + drag) + Math.sign(s.u) * Math.min(DRAG[1], V / dt);
  if (!c.throttle && !c.brake) a -= s.u * 0.12;
  // Nobody lets the car roll away at a standstill.
  if (V > 0.4 || gas) a -= GRAV * Math.sin(slope) * 0.85;
  s.u += a * dt;
  if (V < 0.25 && !gas && !s.backing) s.u = 0;

  const grip = 11.5 * (mu / 1.2) * t.hold;
  const side = grip * (c.hand ? 0.36 : 1 - 0.3 * Math.min(1, Math.abs(s.lat) / 7));
  s.lat -= clamp(s.lat, -side * dt, side * dt);
  // What the front wheels ask for, but no more than the road lets the car turn.
  const most = grip * (c.hand ? 1.48 : 1) / Math.max(3, V);
  s.w = damp(s.w, clamp((s.u * Math.tan(s.steer)) / t.L, -most, most), c.hand ? 3.2 : t.settle, dt);
  s.slide = clamp((Math.abs(s.lat) - 1.1) / 5, 0, 1);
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
