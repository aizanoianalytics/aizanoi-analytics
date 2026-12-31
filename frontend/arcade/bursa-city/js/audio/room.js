/**
 * What the surroundings do to a sound, as plain rules without nodes: how closed a place is, how late and how loud
 * the houses answer, and how much a wall takes away. No imports, so that tests can run them.
 */
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const FAR = 60;
/** The eight directions in which the ear feels for walls. */
export const RAYS = Array.from({ length: 8 }, (_, i) => [Math.sin(i * Math.PI / 4), Math.cos(i * Math.PI / 4)]);

/**
 * walls: metres to the wall in each of the eight directions (FAR: none) · roof: metres to a slab overhead, 0 for open sky
 * indoors: in a stairwell, a shop or a carriage
 * → closed 0..1, hall 0..1 (long, dull tail), street 0..1 (short, hard answers), slap: seconds until the houses answer
 */
export function roomOf(walls, { roof = 0, indoors = false, station = false } = {}) {
  let near = 0, sum = 0;
  for (const d of walls) { near += clamp(1 - d / FAR, 0, 1); if (d < FAR) sum += d; }
  const hits = walls.filter((d) => d < FAR).length;
  const closed = near / walls.length;
  const mean = hits ? sum / hits : FAR;
  // Two walls that face each other throw the sound back and forth: a street answers, a single wall hardly does.
  let pairs = 0;
  for (let i = 0; i < 4; i++) if (walls[i] < 45 && walls[i + 4] < 45) pairs++;
  const street = indoors || roof ? 0.2 : clamp(closed * 0.75 + pairs * 0.14, 0, 1) * (hits > 1 ? 1 : 0.4);
  const hall = indoors ? 0.55 : roof ? clamp(1.15 - (roof - 2.5) / 9, 0.45, 1) : station ? 0.3 : 0;
  return { closed, hall, street, slap: clamp((2 * mean) / 343, 0.03, 0.34) };
}

/** What gets through when a wall stands between: loudness and the highest tone. The bass goes round corners. */
export const behind = (b, cut) => ({ gain: 1 - 0.5 * b, cut: b > 0.01 ? Math.min(cut, 21000 * (1 - b) ** 3 + 780) : cut });

/** Loudness by distance: full at arm's length, half at about ten metres, silent only far away. */
export const fall = (d) => 1 / (1 + (d / 10) ** 1.65);

/** How far music steps back while somebody talks: a story deserves silence, a passer-by only a little room. */
export function stepBack({ story = false, distance = 0 } = {}) {
  if (story) return 0.18;
  if (distance > 22) return 1;
  return distance < 9 ? 0.5 : 0.7;
}

/** An answer of the walls as samples: single echoes first, then a tail that loses its brightness. */
export function answer(sr, seconds, { early = [], tail = 0.4, dull = 0.4, start = 0.01 }, side = 0) {
  const n = Math.floor(sr * seconds), out = new Float32Array(n);
  let s = 77 + side * 131, lp = 0, lp2 = 0;
  const first = Math.floor(start * sr);
  for (let i = first; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    const x = i / n, w = s / 2147483648;
    lp += (w - lp) * (0.75 - dull * 0.6 - 0.35 * x * dull);
    lp2 += (lp - lp2) * (0.8 - 0.45 * dull);
    out[i] = lp2 * (1 - x) ** 3 * tail * Math.min(1, (i - first) / (0.01 * sr));
  }
  for (const [t, g] of early) {
    const at = Math.floor((t + side * 0.0017) * sr);
    // a wall is no mirror: every echo is a small smear, not a click
    for (let k = 0; k < 48; k++) if (at + k < n) out[at + k] += g * Math.sin(Math.PI * (k + 1) / 49) ** 2 * (side ? 0.9 : 1) * 0.16;
  }
  return out;
}
