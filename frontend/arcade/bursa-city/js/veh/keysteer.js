/**
 * The steering keys at speed, rules only. A key knows only all or nothing: in town it goes straight through, from about
 * 50 km/h on it gives a part of the wheel at once and the rest within half a second, so that a tap is a small correction.
 * Who catches a slide has the whole wheel at once. That the first part comes quickly and the rest slowly is an idea of
 * sureal (kutluhangok); own sums, tried with a simulated keyboard driver: up to a tenth nearer the line at 80 to 110 km/h
 * and a tenth to a sixth less jerk, no difference in town.
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const SOFT = { from: 13, full: 24, first: 0.4, rest: 0.5 };

/** `held`: what the last step gave, `key`: −1, 0, 1, `speed` m/s, `slip`: how far the car slides sideways (radians). */
export function keySteer(held, key, speed, slip, dt) {
  const h = smooth(SOFT.from, SOFT.full, speed) * (1 - smooth(0.06, 0.16, Math.abs(slip)));
  if (!key || h <= 0) return key;
  const before = held * key > 0 ? Math.abs(held) : 0;
  const first = 1 - (1 - SOFT.first) * h;
  const more = before >= first - 1e-9 ? ((1 - SOFT.first) * dt) / (SOFT.rest * Math.max(0.05, h)) : 0;
  return key * Math.min(1, Math.max(before, first) + more);
}
