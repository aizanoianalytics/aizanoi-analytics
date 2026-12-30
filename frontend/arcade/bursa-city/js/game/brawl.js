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
/** After this many blows in a row without a pause the other one gets his hands up again and strikes back: time to guard. */
export const STEADY = { after: 4, seconds: 1 };

/** The player's three blows: damage, seconds until the fist arrives, seconds until the next may start, and the part of the clip that is shown. */
export const BLOWS = [
  { clip: 'jab', power: 9, wait: 0.115, rest: 0.28, from: 0.08, rate: 1.15 },
  { clip: 'cross', power: 12, wait: 0.12, rest: 0.31, from: 0.1, rate: 1.2 },
  { clip: 'hook', power: 17, wait: 0.19, rest: 0.46, from: 0.14, rate: 1 },
];
/** Seconds into each clip at which the hand is furthest out. */
export const CONTACT = { jab: 0.19, cross: 0.24, hook: 0.27, bat_a: 0.27, bat_heavy: 0.4 };
/** A fist that hits nothing takes this much longer to come back. */
export const MISS = 0.08;

/** A guard raised this shortly before the blow throws the other one off balance; `rest`: no second try sooner than that. */
export const PARRY = { time: 0.24, rest: 0.4, stun: 1.35 };
/** What a blow is worth against somebody off balance after a parry. */
export const COUNTER = 1.5;
export const parried = (now, raised, before) => now - raised <= PARRY.time && raised - before >= PARRY.rest;

/** After a blow no other one reaches the player for so long; bullets and cars still do. */
export const UNHURT = 0.32;
/** Seconds between the start of two attacks, whoever makes them. */
export const GAP = 0.5;
/** Half the angle in front of the camera (radians) from which a blow may start. */
export const VIEW = 1.1;

/** Now and then an opponent sees the blow coming: chance to raise the guard or to step back, and for how long the guard stays. */
export const WARY = { guard: 0.2, back: 0.05, delay: [0.03, 0.09], seconds: [0.4, 0.6] };
export const wary = (r) => (r < WARY.guard ? 'guard' : r < WARY.guard + WARY.back ? 'back' : null);
/** What the guard of an opponent lets through. A hook and anything held in the hand go through it. */
export const SOAK = 0.25;
export const breaks = (index, weapon) => index === 2 || weapon !== 'fists';

/**
 * Who may attack now: those already at it keep their turn, then the nearest. Nobody begins from outside the picture unless
 * nobody is in it. `list` holds {id, d, busy, able, seen}.
 */
export function turns(list, most = ATTACKERS) {
  let able = list.filter((f) => f.able);
  if (able.some((f) => f.seen)) able = able.filter((f) => f.seen || f.busy);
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
