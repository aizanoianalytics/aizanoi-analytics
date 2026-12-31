/**
 * Cars as a plaything, rules only: the jumps and what a flight is worth, the counter of narrow escapes, slides and
 * wheelies, how a two-wheeler stands on its rear wheel, what a battered car shows, and the sprint from a red light.
 * Nothing here knows the city, so tests can read it alone.
 *
 * When a narrow pass counts, and the multiplier that grows and runs out, follow `advance` in src/drive.ts of
 * astra-highway, Copyright (c) 2026 Kelvinn212, MIT; the phases of a sprint against the car alongside follow
 * src/challenges/race.ts of coastline, Copyright (c) 2026 Neel Satyavolu, MIT. Licence texts: js/vendor/ported.LICENSE.
 * That most of a turn is enough on landing is an idea of combine-racers. Numbers, jumps and prizes are this game's own.
 */
const { PI } = Math;
const TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const turnBack = (a) => {
  a = (a + PI) % TAU;
  return (a < 0 ? a + TAU : a) - PI;
};

// ---- ramps ----------------------------------------------------------------------------------------------------------
/** length, height and half width (m); bend: how much steeper the lip is than the foot. */
export const RAMPS = {
  dirt: { length: 10, height: 2.0, half: 2.5, bend: 1.5 },
  site: { length: 8.6, height: 2.1, half: 2.1, bend: 1 },
  dock: { length: 9.2, height: 2, half: 2.3, bend: 1.15 },
};
/** Height over the ground line `t` of the way up, 0 at the foot, 1 at the lip. */
export const rise = (kind, t) => RAMPS[kind].height * clamp(t, 0, 1) ** RAMPS[kind].bend;
/** Angle of the lip against the ground line. */
export const lipAngle = (kind) => Math.atan((RAMPS[kind].height * RAMPS[kind].bend) / RAMPS[kind].length);
/** Metres and seconds a car flies that leaves a lip `drop` metres above the ground at `v` m/s. */
export function flightOf(v, angle, drop, g = 9.81) {
  const up = v * Math.sin(angle);
  const air = (up + Math.sqrt(up * up + 2 * g * Math.max(0, drop))) / g;
  return { air, far: v * Math.cos(angle) * air };
}

/** Where the ramps stand: foot of the ramp, the way it points, what it is made of. */
export const JUMPS = [
  { id: 'besevler_gate', name: 'Beşevler Gate', kind: 'dirt', x: -464, z: 881, h: 5.19 },
  { id: 'acemler_bend', name: 'Acemler Bend', kind: 'site', x: -602, z: 86, h: 2.98 },
  { id: 'ata_crossing', name: 'Ata Crossing', kind: 'site', x: -407, z: -130, h: 2.67 },
  { id: 'ahiska_mound', name: 'Ahıska Mound', kind: 'dirt', x: -569, z: 1424, h: 6.13 },
  { id: 'north_verge', name: 'North Verge', kind: 'dirt', x: -125, z: -391, h: 5.35 },
  { id: 'cali_meadow', name: 'Çalı Meadow', kind: 'dirt', x: -2677, z: 5978, h: 2.98 },
  { id: 'camlik_drop', name: 'Garden Drop', kind: 'dirt', x: 355, z: 773, h: 4.4 },
  { id: 'fuzuli_hill', name: 'Fuzuli Hill', kind: 'dirt', x: 256, z: 422, h: 4.63 },
  { id: 'nene_yard', name: 'Nene Hatun Yard', kind: 'site', x: 16, z: -115, h: 4.48 },
  { id: 'tanay_dock', name: 'Tanay Loading Ramp', kind: 'dock', x: -1016, z: 1046, h: 4.24 },
  { id: 'besevler_dock', name: 'Yard Number Eight', kind: 'dock', x: 841, z: 872, h: 4.4 },
  { id: 'fsm_leap', name: 'FSM Leap', kind: 'dirt', x: 1480, z: 1053, h: 1.1 },
  { id: 'sanayi_dock', name: 'Sanayi Dock', kind: 'dock', x: 3746, z: 720, h: 4.32 },
  { id: 'stadium_ramp', name: 'Stadium Ramp', kind: 'dock', x: 4326, z: 1221, h: 5.03 },
];

// ---- a flight -------------------------------------------------------------------------------------------------------
/** What counts as having flown at all. */
export const LEAST_AIR = 0.55;
export class Flight {
  constructor() {
    this.on = false;
  }
  start(o) {
    Object.assign(this, { on: true, air: 0, x: o.x, z: o.z, y: o.y, top: 0, pitch: o.pitch, roll: o.roll, yaw: o.yaw, dp: 0, dr: 0, dy: 0, speed: o.speed, jump: o.jump ?? null });
  }
  /** `o`: the car in the air, angles running on past half a turn. */
  tick(dt, o) {
    this.air += dt;
    this.top = Math.max(this.top, o.y - this.y);
    this.dp += turnBack(o.pitch - this.pitch);
    this.dr += turnBack(o.roll - this.roll);
    this.dy += turnBack(o.yaw - this.yaw);
    this.pitch = o.pitch;
    this.roll = o.roll;
    this.yaw = o.yaw;
  }
  land({ x, z, upright = true }) {
    this.on = false;
    // Whoever comes down with most of a turn behind him is given the whole.
    const turns = (a) => Math.floor((Math.abs(a) + (100 * PI) / 180) / TAU);
    return {
      air: this.air, far: Math.hypot(x - this.x, z - this.z), top: this.top, jump: this.jump, upright,
      flips: turns(this.dp), rolls: turns(this.dr), spin: Math.round(Math.abs(this.dy) / (PI / 2)) * 90, back: this.dp > 0,
    };
  }
}
const NAMES = ['', '', 'Double ', 'Triple '];
export function trickName({ flips, rolls, spin, back, air }) {
  const out = [];
  if (rolls) out.push(`${NAMES[Math.min(3, rolls)]}barrel roll`);
  if (flips) out.push(`${NAMES[Math.min(3, flips)]}${back ? 'backflip' : 'front flip'}`);
  if (spin >= 180) out.push(`${spin}° spin`);
  const text = out.join(' + ') || (air > 1.9 ? 'Huge air' : air > 1.1 ? 'Big air' : 'Air');
  return text[0].toUpperCase() + text.slice(1);
}
/** Whole lira for a flight; somebody who lands on the roof gets the applause only. */
export function prize({ air, far, flips, rolls, spin, upright }) {
  if (!upright || air < LEAST_AIR) return 0;
  return Math.min(900, Math.round((air * 25 + far * 1.5 + (flips + rolls) * 120 + Math.floor(spin / 180) * 40) / 5) * 5);
}
/** For the first time over one of the ramps, far enough to count; and for all of them. */
export const FIRST = 400;
export const ALL = 15000;
export const cleared = (f) => f.upright && f.air >= 0.85 && f.far >= 12;

/** What is remembered of the jumps: {id: [far, air, turns]}; anything else in an old save is left out. */
export function jumpBook(saved) {
  const out = {};
  if (!saved || typeof saved !== 'object') return out;
  for (const { id } of JUMPS) {
    const row = saved[id];
    if (Array.isArray(row) && row.length === 3 && row.every((v) => Number.isFinite(v) && v >= 0)) out[id] = row;
  }
  return out;
}
export function note(book, id, f) {
  const old = book[id];
  const now = [Math.round(f.far * 10) / 10, Math.round(f.air * 100) / 100, f.flips + f.rolls];
  book[id] = old ? old.map((v, i) => Math.max(v, now[i])) : now;
  return !old;
}

// ---- the quiet counter ----------------------------------------------------------------------------------------------
/** Seconds a run goes on after the last thing that counted, and what one unit of each is worth in points (a point is a lira). */
export const KEEP = 4;
export const WORTH = { near: 12, drift: 0.55, fast: 4, wheelie: 0.9, stoppie: 1.2, air: 30, smash: 3, burnout: 1, draft: 2 };
/** What keeps a run alive without raising what it is multiplied by: nobody shall live by knocking lamps over. */
const PLAIN = new Set(['smash', 'burnout', 'draft']);
export const MOST = 600;
/** Things done at the wheel in quick succession: they add up, a new kind of thing multiplies, a crash ends it all. */
export class Streak {
  constructor() {
    this.reset();
  }
  reset() {
    this.points = this.left = this.count = 0;
    this.kinds = {};
  }
  get live() {
    return this.left > 0;
  }
  get times() {
    const arts = Object.keys(this.kinds).filter((k) => !PLAIN.has(k)).length;
    return Math.min(5, 1 + 0.5 * Math.max(0, arts - 1) + 0.25 * Math.max(0, (this.kinds.near ?? 0) - 1));
  }
  get cash() {
    return Math.min(MOST, Math.floor(this.points * this.times));
  }
  add(kind, amount = 1) {
    this.kinds[kind] = (this.kinds[kind] ?? 0) + amount;
    this.points += amount * WORTH[kind];
    this.left = KEEP;
  }
  /** The cash to be paid out in the step in which it ends, otherwise 0. */
  tick(dt) {
    if (!this.live) return 0;
    this.left -= dt;
    if (this.left > 0) return 0;
    const { cash } = this;
    this.reset();
    return cash;
  }
  /** A bump costs the multiplier's half of it, a crash everything. */
  crash(dv) {
    if (dv > 5) this.reset();
    else if (dv > 2 && this.live) this.points *= 0.6;
  }
}

/** Metres between paint and paint below which a pass is a narrow one, the least speed and the least difference (m/s). */
export const NEAR = { gap: 1.1, speed: 11, closing: 5 };
/**
 * Passing one other car: called every step with how far it is ahead (from middle to middle), the free gap at the
 * side, both lengths together halved. True once, when it lies behind and was never touched.
 */
export function narrow(m, { ahead, gap, reach, speed, closing, touched }) {
  if (touched) m.off = 1.2;
  if (Math.abs(ahead) < reach) {
    if (!m.beside) m.least = Infinity;
    m.beside = true;
    m.least = Math.min(m.least, gap);
    m.fast = Math.max(m.fast ?? 0, speed >= NEAR.speed ? closing : 0);
    return false;
  }
  if (!m.beside) return false;
  const good = ahead < 0 && !(m.off > 0) && m.least > 0 && m.least < NEAR.gap && m.fast >= NEAR.closing;
  m.beside = false;
  m.fast = 0;
  return good;
}

// ---- on one wheel ---------------------------------------------------------------------------------------------------
/** Where a rider and his machine balance, and from where they go over (radians). */
export const BALANCE = 0.72;
export const OVER = 1.22;
/**
 * The angle of the front wheel over the road. pull: leaning back with the throttle open (0 … 1), dive: leaning on the
 * front brake. Short of the balance the wheel wants down, past it backwards. Returns true when they go over.
 */
export function wheelie(s, { pull = 0, dive = 0, speed = 0 }, dt) {
  s.a ??= 0;
  s.v ??= 0;
  if (s.a <= 0 && dive > 0 && speed > 5) {
    s.v += ((-0.42 - s.a) * 40 - s.v * 11) * dt;
  } else if (s.a > 0 || (pull > 0 && speed > 2.5)) {
    const lift = pull > 0 && speed > 1.5 ? 6.2 * pull : -4.2;
    s.v += (lift + (s.a - BALANCE) * 5.5 - s.v * 4.2) * dt;
  } else s.v += (-s.a * 60 - s.v * 14) * dt;
  const was = s.a;
  s.a += s.v * dt;
  if ((was > 0 && s.a <= 0) || (was < 0 && s.a >= 0)) s.a = s.v = 0;
  return s.a > OVER;
}

// ---- wear and tear --------------------------------------------------------------------------------------------------
/** Smoke from the bonnet: 0 none, then white wisps, grey, black. */
export const smoking = (health) => (health >= 58 ? 0 : health >= 36 ? 1 : health >= 20 ? 2 : 3);
export const SMOKE = [0, 0.14, 0.45, 0.95];
/** Bits beside the four lamps (1, 2, 4, 8): front and rear bumper hanging, windscreen starred, all glass crazed. */
export const TORN = { front: 16, rear: 32, screen: 64, glass: 128 };
/** What else goes in a hit of `dv` m/s at `along` (1 the nose, −1 the tail), given what is gone already. */
export function tear(mask, dv, along, health) {
  if (dv > 6.5 && along > 0.7) mask |= TORN.front;
  if (dv > 6.5 && along < -0.7) mask |= TORN.rear;
  if ((dv > 8 && along > 0.3) || health < 45) mask |= TORN.screen;
  if (health < 25) mask |= TORN.glass;
  return mask;
}

// ---- the sprint from a red light --------------------------------------------------------------------------------------
export const STAKES = [250, 500, 1000];
/** The stake somebody proposes who sees what the other one has in his pocket. */
export const stakeFor = (wallet) => (wallet >= 15000 ? 1000 : wallet >= 4000 ? 500 : wallet >= 250 ? 250 : 0);
/** Checkpoints about `step` metres apart on a way of [x, z] points, the last one at its end. */
export function gates(way, step = 170) {
  const out = [];
  let run = 0;
  for (let i = 1; i < way.length; i++) {
    run += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
    if (run < step && i < way.length - 1) continue;
    if (i === way.length - 1 && out.length && run < step * 0.4) out.pop();
    out.push({ x: way[i][0], z: way[i][1] });
    run = 0;
  }
  return out;
}
/** Speed of the rival (m/s): he drives his own race, a little harder behind and a little calmer when far ahead. `lead`: metres he is ahead. */
export const rivalPace = (base, lead) => base * clamp(1 - lead / 220, 0.72, 1.28);
/** One step of a race: null while it runs. `jumped`: moved before the start. */
export function verdict({ count, moved, me, him, last, crashed }) {
  if (count > 0) return moved > 6 ? 'jumped' : null;
  if (crashed) return 'lost';
  if (me >= last) return 'won';
  return him >= last ? 'lost' : null;
}

// ---- the police and a pot of paint -----------------------------------------------------------------------------------
/** A new colour and new plates, by the number of stars. */
export const SPRAY = [600, 750, 1000, 1500, 2200, 3000];
/** They must not be looking: a unit this near (m) that sees the car drive in is not fooled. */
export const WATCHED = 32;
/** Cars that wait at home: who drives how many away and finds them again. */
export const BAYS = 3;
export function keepCar(list, car) {
  const rest = (Array.isArray(list) ? list : []).filter((c) => c && c.plate !== car.plate);
  rest.push(car);
  return rest.slice(-BAYS);
}
/** Only what a car can be put together from again. */
export function yard(saved, known) {
  if (!Array.isArray(saved)) return [];
  return saved.filter((c) => c && typeof c.id === 'string' && known(c.id) && [c.x, c.z, c.heading].every(Number.isFinite)).slice(0, BAYS);
}
