/**
 * Real time on slow machines, rules only. A frame that took long is played in two steps, so that a car needs the same
 * seconds from one corner to the next at 60, 15 and 10 pictures a second. When the processor itself is what is slow, two
 * steps would only make it slower: then the city runs a little late, as before.
 *
 * After the frame loop of neon-coast (src/04-main.js), Copyright (c) 2026 juw12, MIT, and the one of vice-harbor-2,
 * Copyright (c) 2026 bijiunta573, MIT. Licence texts: js/vendor/ported.LICENSE.
 */
/** The longest step the rules of the city are made for, seconds, and what one of two may take for the sake of fewer of them. */
export const STEP = 0.05;
const LONG = 0.056;
/** A picture that took longer than this is a pause (a tab in the background, a file that came late), not a slow machine. */
const PAUSE = 0.5;
/** Milliseconds one step may cost the processor for two of them to be worth it. */
export const COST = 20;

/** How a frame of `ms` milliseconds is played, when a step takes the processor `cost` ms: [steps, seconds in all]. */
export function steps(ms, cost = 0) {
  const real = Math.max(ms / 1000, 0.001); // never 0: speeds are measured by dividing by it
  if (real <= LONG || real > PAUSE || cost > COST) return [1, Math.min(real, STEP)];
  return [2, Math.min(real, 2 * STEP)];
}

/** What a step costs, smoothed: it falls quickly and rises slowly, so that one hiccup does not halve the time. */
export const cost = (before, ms) => before + (ms - before) * (ms > before ? 0.12 : 0.3);
