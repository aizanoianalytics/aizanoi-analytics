/**
 * The rules of a street fight, apart from anything that moves: whose turn it is, how long a blow is announced, whether
 * it lands. Pure functions, so tests can read them without a city around them.
 */

/** Seconds an opponent draws back before the blow, by weapon. The player sees it coming. */
export const WINDUP = { fists: 0.62, bottle: 0.65, wrench: 0.7, bat: 0.85 };
/** The last part of it, in which the direction no longer changes: the time to step aside. */
export const COMMIT = 0.24;
/** What the blows of an opponent take from the player. */
export const HARM = { fists: [4, 5, 7], bottle: [9], wrench: [10], bat: [13] };
/** Seconds between two blows of the same opponent. */
export const PAUSE = [0.9, 1.6];
/** How many come at the player at once; the others wait their turn at a distance. */
export const ATTACKERS = 2;
export const RING = 3.1;
/** What a raised guard lets through. */
export const GUARD = 0.12;
/** Seconds somebody who was hit cannot answer: jab, cross, hook, and a blow with something in the hand. */
export const STAGGER = [0.5, 0.65, 1];
export const STAGGER_ARMED = 1.1;
/** After this many blows in a row without a pause the other one gets his hands up again. */
export const STEADY = { after: 6, seconds: 0.7 };

/** Who may attack now: those already at it keep their turn, then the nearest. `list` holds {id, d, busy, able}. */
export function turns(list, most = ATTACKERS) {
  const able = list.filter((f) => f.able);
  able.sort((a, b) => (b.busy ? 1 : 0) - (a.busy ? 1 : 0) || a.d - b.d);
  return new Set(able.slice(0, most).map((f) => f.id));
}

/** Does the blow land: near enough, and the one who strikes really looks at the other? */
export function lands(from, heading, to, range) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  return d < 0.3 || (Math.sin(heading) * dx + Math.cos(heading) * dz) / d > 0.72;
}
