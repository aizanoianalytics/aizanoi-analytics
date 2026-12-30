/**
 * The way to a marked place, as words and points: how far it is, which turn comes next, where the arrows on the road lie.
 * Pure functions on the line of the route ({x, z} points), so tests can read them without a city.
 */

const { hypot, atan2, sin, cos, abs, max, min } = Math;
const wrap = (a) => atan2(sin(a), cos(a));

/** Seen from this near, a marked place counts as reached. */
export const ARRIVED = { foot: 7, ride: 16 };
export const arrived = (d, riding) => d < (riding ? ARRIVED.ride : ARRIVED.foot);

/** Metres left along the line from `at` ({x, z, index}: the nearest point on it). */
export function left(line, at) {
  let sum = 0;
  let from = at;
  for (let i = at.index + 1; i < line.length; i++) {
    sum += hypot(line[i].x - from.x, line[i].z - from.z);
    from = line[i];
  }
  return sum;
}

/** The point `s` metres further along the line and the way it runs there; the end of the line when it is shorter. */
export function ahead(line, at, s) {
  let from = at;
  let h = 0;
  for (let i = at.index + 1; i < line.length; i++) {
    const to = line[i];
    const d = hypot(to.x - from.x, to.z - from.z);
    if (d > 0.01) h = atan2(to.x - from.x, to.z - from.z);
    if (d >= s) return { x: from.x + sin(h) * s, z: from.z + cos(h) * s, h, end: false };
    s -= d;
    from = to;
  }
  return { x: from.x, z: from.z, h, end: true };
}

const LOOK = 11; // metres before and after a corner over which its bend is measured
const BEND = 0.62; // radians: less than that is a bend in the same street
/**
 * The next thing to do: { d, turn } with turn 'left' | 'right' | 'back' | 'arrive', looked for `reach` metres ahead, or
 * 'straight' when nothing comes up to there. `heading` is where the car points: a line that starts behind it is a U-turn.
 */
export function nextTurn(line, at, { heading = null, reach = 320 } = {}) {
  const rest = left(line, at);
  const first = ahead(line, at, min(8, rest));
  if (heading !== null && rest > 25 && abs(wrap(first.h - heading)) > 2.3) return { d: 0, turn: 'back' };
  // Measured every few metres: a corner of a drawn street is seldom a single point.
  for (let s = 0; s < min(reach, rest - LOOK); s += 4) {
    const a = ahead(line, at, max(0, s - 1)).h;
    const b = ahead(line, at, s + LOOK).h;
    const bend = wrap(b - a);
    if (abs(bend) < BEND) continue;
    // From where it begins to bend to the middle of the corner.
    let s1 = s;
    while (s1 < s + LOOK && abs(wrap(ahead(line, at, s1 + 0.5).h - a)) < abs(bend) / 2) s1 += 1;
    return { d: s1, turn: abs(bend) > 2.6 ? 'back' : bend > 0 ? 'left' : 'right' };
  }
  return rest <= reach ? { d: rest, turn: 'arrive' } : { d: rest, turn: 'straight' };
}

/** "40 m", "350 m", "1.2 km": as a sign would say it. */
export function metres(d) {
  if (d < 1000) return `${d < 60 ? max(5, 5 * Math.round(d / 5)) : 10 * Math.round(d / 10)} m`;
  return `${(d / 1000).toFixed(1)} km`;
}

/** Where a tap on the map lands: on the nearest of `spots` ({x, y} on the screen) within `reach` pixels, or on the bare ground. */
export function snap(spots, x, y, reach = 14) {
  let best = null;
  let least = reach;
  for (const q of spots) {
    const d = hypot(q.x - x, q.y - y);
    if (d < least) [best, least] = [q, d];
  }
  return best;
}

/** "Interact: Bakery", "Interact  Pick up", "Press Interact to hand it back.": what the key does here, or nothing. */
export const deed = (message) => {
  const m = /^(?:Interact(?::|\s{2,})\s*|Press Interact to )(.+?)\.?$/.exec(message ?? '');
  return m ? m[1][0].toUpperCase() + m[1].slice(1) : '';
};
