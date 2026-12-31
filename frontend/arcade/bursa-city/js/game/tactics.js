/**
 * How the police share the work in a serious chase: one on the tail, one that comes up beside, one that gets in front, those
 * that come towards the player or out of a side street. Numbers and choices only, so tests can read them without a road.
 *
 * The parts, their distances (tail 10 m with a nudge every 9 s, beside at 2.8 m, ahead at 14 m with a stab of the brakes
 * every 7 s, a turn on the spot 1.2 s before meeting) and their speeds against the player's are adapted from
 * src/sim/tactics.ts of Tengs-Fan/gta7, Copyright (c) 2026 GTA 7: Grand Turbo Anarchy contributors, MIT; licence text in
 * js/vendor/ported.LICENSE. That a car that has touched the player leaves him alone for a while is an idea of juw12/neon-coast.
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Below so many stars nobody has a part: one car behind, as ever. */
export const PARTS_FROM = 3;
/** From here on somebody leans on the rear wheel. */
export const TURN_FROM = 4;
/** After a touch the police keep their distance for so long, by stars (s). */
export const RAM_REST = [0, 0, 0, 10, 7.5, 5];
/** Somebody whose car burns is left alone for so long (s). */
export const TRUCE = 6;
/** Seconds beside him before the car beside does something, how long it leans in, and how long it goes on past him. */
export const BESIDE = 1.2;
export const LEAN = 1.4;
export const PASS = 4;
/** The lead stamps on the brakes for the last of these seconds. */
export const LEAD = { every: 7.5, for: 1 };
export const NUDGE = { every: 9, for: 1.2 };
/** The turn a push at the rear wheel gives a car (rad/s, veh/arcade.js): half a quarter turn for who sleeps, little for who steers against it. */
export const PUSH = 2.1;

/**
 * Which part each unit plays. units: [{ along, side, facing, d, role, uid }] seen from the player's car: metres ahead of
 * him, metres to his left, the cosine between the two ways they go. Returns a list of parts in the same order; null where
 * the ordinary pursuit has to bring the car near first.
 */
export function share(units, level) {
  const out = units.map(() => null);
  if (level < PARTS_FROM) return out;
  const order = units.map((_, i) => i).sort((a, b) => units[a].d - units[b].d);
  // Never two in front, or it is a box nobody gets out of.
  let leads = 1;
  let flanks = 1;
  let tail = false;
  for (const i of order) {
    const u = units[i];
    if (u.d > 75) continue;
    if (u.facing < -0.35) out[i] = 'oncoming';
    else if (u.along > 12 && Math.abs(u.side) > 7 && Math.abs(u.facing) < 0.6) out[i] = 'side';
    else if (u.along > (u.role === 'lead' ? 1 : 6) && u.facing > 0.35 && leads) {
      out[i] = 'lead';
      leads--;
    } else if (u.facing > 0.35 && !tail && u.role !== 'flank' && units.length > 1 && !(flanks && Math.abs(u.along) < 5 && Math.abs(u.side) > 1.6)) {
      out[i] = 'tail';
      tail = true;
    } else if (u.facing > 0.35 && flanks && (level > PARTS_FROM || units.length > 1)) {
      out[i] = 'flank';
      flanks--;
    } else if (u.facing > 0.35) out[i] = 'tail';
  }
  return out;
}

/**
 * Where a unit wants to be and how fast. `u` as above; `me`: { speed, length }; `s`: what it remembers ({ since, beside,
 * lean, pass, hand }), changed here; `rest`: true while the police keep their distance.
 * { ahead, side: metres from the middle of the player's car, speed, lean }.
 */
export function station(part, u, me, s, { now, dt, level, rest, room = true }) {
  const { speed } = me;
  if (s.part !== part) Object.assign(s, { part, since: now, beside: 0, lean: 0 });
  switch (part) {
    case 'lead': {
      const stamp = !rest && !s.crowd && (now - s.since) % LEAD.every > LEAD.every - LEAD.for && u.along < 25;
      const speedTo = stamp ? speed - (level > PARTS_FROM ? 9 : 6) : u.along < 45 ? speed + clamp((14 - u.along) * 0.6, -6, 5) : speed * 0.4;
      return { ahead: u.along + 13, side: u.along < 9 ? u.side : 0, speed: Math.max(4, speedTo) };
    }
    case 'side': {
      // Out of the side street as he gets there, never into his door.
      const eta = u.along / Math.max(speed, 1) - 1;
      return { ahead: u.along + 9, side: 0, speed: clamp((Math.abs(u.side) - 5) / Math.max(0.4, eta), 2, 18) };
    }
    case 'oncoming':
      return { ahead: 0, side: u.side >= 0 ? 3.6 : -3.6, speed: u.d < 80 ? 11 : 20 };
    case 'flank': {
      if (!s.hand || u.d > 16) s.hand = u.side >= 0 ? 1 : -1;
      // The point he steers for lies well before his own nose, or he would brake for it; how far along he is, the foot decides.
      if (s.lean > now) return { ahead: u.along + 8, side: s.hand * 0.3, speed: speed + clamp((-me.length * 0.42 - u.along) * 1.6, -4, 6), lean: true };
      const passes = s.pass > now || !room;
      s.beside = Math.abs(u.along) < 4 && Math.abs(u.side) < 4.6 ? s.beside + dt : 0;
      if (s.beside > BESIDE) {
        s.beside = 0;
        if (level >= TURN_FROM && !rest && !(s.pass > now) && speed > 9 && (s.turns = (s.turns ?? 0) + 1) % 2) s.lean = now + LEAN;
        s.pass = now + LEAN + PASS;
      }
      return { ahead: Math.max(u.along + 9, passes ? 17 : 1.5), side: 2.9 * s.hand, speed: speed + (passes ? 7 : clamp(3 + (1.5 - u.along) * 1.1, -4, 10)) };
    }
    default: {
      const nudge = !rest && (now - s.since) % NUDGE.every > NUDGE.every - NUDGE.for;
      const gap = nudge ? me.length + 0.4 : rest ? 15 : 10;
      return { ahead: Math.max(-gap, u.along + 8), side: 0, speed: speed + clamp((-u.along - gap) * 0.7, -5, 9), nudge };
    }
  }
}

/** Is it time to swing round on the handbrake for one who comes towards him or goes the wrong way? */
export function turnsRound(u, own, me) {
  if (u.facing > -0.35 || own < 4.5) return false;
  if (u.along <= 0) return u.d < 55;
  return u.d < 40 && u.along / Math.max(1, me.speed - own * u.facing) < 1.1;
}
