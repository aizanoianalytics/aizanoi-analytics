/**
 * Flying without a lesson, rules only: the helicopter that hovers when it is left alone, the canopy that glides, the fall
 * before it opens. Everything is a plain function of numbers, so tests can fly without a city below.
 * Axes as in the whole game: heading 0 looks along +z, turning to the left is positive.
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);

/** m/s and m/s²; `high`: metres over the ground where it climbs no further. */
export const HELI = { fast: 44, back: 13, climb: 11, sink: 9, high: 190, pull: 11, turn: 1.75, slow: 1.05, tilt: 0.36, bank: 0.5 };
/** Seconds the rotor needs before it carries. */
export const SPOOL = 1.5;

/**
 * One step. `s`: vx, vy, vz, h (heading), w (turning), pitch, roll, spool, onGround, y. `c`: ahead −1 … 1, turn −1 left … 1
 * right, up −1 … 1. `floor`: the height of what lies below. `lift` 1 whole … 0 broken: a broken one comes down slowly turning.
 */
export function heliStep(s, c, floor, dt, lift = 1) {
  const live = s.spool >= 1;
  s.spool = clamp(s.spool + (dt / SPOOL) * (c.on === false ? -0.6 : 1), 0, 1.0001);
  const sn = Math.sin(s.h), cs = Math.cos(s.h);
  let u = s.vx * sn + s.vz * cs;
  let lat = s.vx * cs - s.vz * sn;
  const over = s.y - floor;
  if (s.onGround && !(live && c.up > 0.05)) {
    // Skids on the ground: it slides to a stop.
    u = damp(u, 0, 5, dt);
    lat = damp(lat, 0, 8, dt);
    s.w = damp(s.w, 0, 8, dt);
    s.vy = 0;
    s.pitch = damp(s.pitch, 0, 8, dt);
    s.roll = damp(s.roll, 0, 8, dt);
  } else {
    s.onGround = false;
    const go = c.ahead > 0 ? HELI.fast * c.ahead : HELI.back * c.ahead;
    // Away from the wish quickly, the last bit softly: it stops where one wants it to.
    const want = go * (0.25 + 0.75 * lift);
    const pull = HELI.pull * (Math.abs(want) < Math.abs(u) ? 1.25 : 1);
    const a = clamp((want - u) * 1.5, -pull, pull);
    u += a * dt;
    lat = damp(lat, 0, 1.7, dt);
    const share = clamp(Math.abs(u) / HELI.fast, 0, 1);
    const most = HELI.turn + (HELI.slow - HELI.turn) * share;
    const spin = lift < 0.2 ? 2.6 * (1 - lift) : 0;
    s.w = damp(s.w, -c.turn * most + spin, 4.2, dt);
    let rise = c.up > 0 ? HELI.climb * c.up : HELI.sink * c.up;
    // Under the ceiling the climb dies away; near the ground it comes down no faster than the skids stand.
    if (rise > 0) rise *= clamp((HELI.high - over) / 25, 0, 1);
    if (over > HELI.high + 6) rise = Math.min(rise, -2);
    if (rise < 0) rise = Math.max(rise, -(1.6 + over * 0.9));
    if (lift < 0.2) rise = -7;
    s.vy = damp(s.vy, rise, over < 14 && rise < 0 ? 6 : 2.6, dt);
    s.pitch = damp(s.pitch, clamp(-a / HELI.pull, -1, 1) * HELI.tilt * 0.6 - share * Math.sign(u) * HELI.tilt * 0.55, 3.2, dt);
    // Positive roll lifts the left side: into a bend to the left the left side goes down.
    s.roll = damp(s.roll, clamp(-s.w * (0.12 + share * 0.5), -HELI.bank, HELI.bank), 3.2, dt);
  }
  s.h += s.w * dt;
  const sn2 = Math.sin(s.h), cs2 = Math.cos(s.h);
  s.vx = sn2 * u + cs2 * lat;
  s.vz = cs2 * u - sn2 * lat;
  s.u = u;
  return s;
}
/** What a knock costs, of 100; a brush with a twig nothing. */
export const heliHarm = (dv) => (dv < 3 ? 0 : (dv - 2.4) * 5.5);

// ---- the fall and the canopy ----------------------------------------------------------------------------------------
/** The most a body falls (m/s), and how fast it may drift about on the way. */
export const FALL = { most: 46, spread: 34, drift: 13, dive: 20 };
/** It opens by itself at this height over what lies below, and can be opened from `least` on. */
export const AUTO = 38;
export const LEAST = 9;
/** ahead, held back, dived; sinking at each; turning; a motor on the back climbs. */
export const CANOPY = { trim: 9.5, brake: 4.2, dive: 14.5, sink: 2.7, soft: 1.5, steep: 5.6, turn: 1.35, climb: 3.6, high: 170, power: 11.5 };

/** Arms and legs out, W dives, the rest drifts. s: vx, vy, vz. dir: way of the wish in the world, push 0…1. */
export function fallStep(s, { dir = 0, push = 0, dive = 0 }, dt) {
  const most = FALL.spread + (FALL.most - FALL.spread) * dive;
  const fall = -s.vy;
  s.vy -= 13 * (1 - clamp(fall / most, 0, 1.6) ** 2) * dt;
  const to = push * (dive ? FALL.dive : FALL.drift);
  s.vx = damp(s.vx, Math.sin(dir) * to, 1.5, dt);
  s.vz = damp(s.vz, Math.cos(dir) * to, 1.5, dt);
  return s;
}

/**
 * Under the canopy. s: vx, vy, vz, h, w, swing (roll of the body under it), nose. c: turn −1 … 1, ahead −1 brakes … 1 dives,
 * gas 0 … 1 with a motor. `over`: height over the ground. Just before landing whoever brakes sets down like a feather.
 */
export function canopyStep(s, c, over, dt) {
  const slow = Math.max(0, -c.ahead), quick = Math.max(0, c.ahead);
  let ahead = CANOPY.trim + (CANOPY.brake - CANOPY.trim) * slow + (CANOPY.dive - CANOPY.trim) * quick;
  let sink = CANOPY.sink + (CANOPY.soft - CANOPY.sink) * slow + (CANOPY.steep - CANOPY.sink) * quick;
  const gas = c.gas ?? 0;
  if (gas) {
    const room = clamp((CANOPY.high - over) / 20, 0, 1);
    sink -= (CANOPY.climb + sink) * gas * room;
    ahead = Math.max(ahead, CANOPY.power * gas);
  }
  s.w = damp(s.w, -c.turn * CANOPY.turn * (1 - 0.25 * quick), 2.6, dt);
  // A tight turn costs height.
  sink += Math.abs(s.w) * 1.1;
  s.h += s.w * dt;
  s.u = damp(s.u ?? 0, ahead, 1.5, dt);
  s.vy = damp(s.vy, -sink, s.vy < -12 ? 5 : 2.4, dt);
  s.vx = Math.sin(s.h) * s.u;
  s.vz = Math.cos(s.h) * s.u;
  s.swing = damp(s.swing ?? 0, clamp(-s.w * 0.42, -0.6, 0.6), 3, dt);
  s.nose = damp(s.nose ?? 0, (quick - slow) * 0.16 + gas * 0.06, 3, dt);
  return s;
}
/** Harm of 100 on touching down at this many m/s downwards: a glide is free, a dive bruises. */
export const setDown = (fall) => (fall < 6.5 ? 0 : Math.min(60, (fall - 6) * 9));
