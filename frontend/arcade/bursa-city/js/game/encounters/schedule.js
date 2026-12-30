/**
 * When something happens in the street, and what: pure rules, so tests can read them without a city around them.
 *
 * `draw` (what happened last counts for nothing, what came before it for little) follows drawEncounter in src/rivercalls.js
 * of emerald-bayou, Copyright (c) 2026 Dwayne Charrington, MIT. Licence text: js/vendor/ported.LICENSE.
 */

/** Seconds of roaming until the first one, and from the end of one to the next. */
export const FIRST = [16, 30];
export const REST = [32, 70];
/** Nothing suitable here: look again after this many seconds. */
export const RETRY = 5;
/** Seconds until the same kind may come again. */
export const AGAIN = 420;
/** How much of its weight a kind has left, by how many others came since. */
export const STALE = [0, 0.2, 0.45, 0.75];
export const MEMORY = STALE.length;

const between = (h, [a, b]) => (a <= b ? h >= a && h < b : h >= a || h < b);

/** Does a kind go with the hour, the weather, the day and the way one gets about? */
export function fits(kind, { hour = 12, wet = 0, riding = false, bike = false, weekend = false } = {}) {
  if (kind.hours && !between(hour, kind.hours)) return false;
  if (kind.dry !== false && wet > 0.25) return false;
  if (kind.weekend && !weekend) return false;
  if (kind.on === 'foot') return !riding;
  if (kind.on === 'car') return riding && !bike;
  return true;
}

/** One kind out of a weighted table; the freshest of `recent` (its last) stays out unless it is the only one. */
export function draw(weights, recent = [], random = Math.random) {
  const list = Object.entries(weights).filter(([, w]) => Number.isFinite(w) && w > 0);
  if (!list.length) return null;
  const weighted = list.map(([id, w]) => {
    const since = recent.lastIndexOf(id);
    const age = since < 0 ? Infinity : recent.length - 1 - since;
    return [id, w * (list.length === 1 ? 1 : STALE[age] ?? 1)];
  });
  let r = random() * weighted.reduce((sum, [, w]) => sum + w, 0);
  for (const [id, w] of weighted) if (w > 0 && (r -= w) <= 0) return id;
  return weighted.filter(([, w]) => w > 0).at(-1)?.[0] ?? null;
}

export class Planner {
  constructor(kinds, random = Math.random) {
    this.kinds = kinds;
    this.random = random;
    this.recent = [];
    this.last = new Map();
    this.now = 0;
    this.reset();
  }
  span([a, b]) {
    return a + this.random() * (b - a);
  }
  reset() {
    this.left = this.span(FIRST);
    this.open = null;
  }
  /**
   * One frame. `busy`: a mission, a job, stars, a menu: the clock stands. Whoever stands about waits longer than one who
   * roams. True when it is time for the next one.
   */
  tick(dt, { busy = false, moving = true } = {}) {
    this.now += dt;
    if (busy || this.open) return false;
    this.left -= dt * (moving ? 1 : 0.35);
    return this.left <= 0;
  }
  /** What could come now, but `not` these. */
  pick(ctx, not = []) {
    const weights = {};
    for (const k of this.kinds) {
      if (not.includes(k.id) || !fits(k, ctx) || this.now - (this.last.get(k.id) ?? -Infinity) < (k.again ?? AGAIN)) continue;
      weights[k.id] = (k.weight ?? 1) * (k.lure?.(ctx) ?? 1);
    }
    return draw(weights, this.recent, this.random);
  }
  /** No place for any: again in a moment. */
  miss() {
    this.left = RETRY;
  }
  begin(id) {
    this.open = id;
    this.last.set(id, this.now);
    this.recent.push(id);
    if (this.recent.length > MEMORY) this.recent.shift();
  }
  /** `seen` false: nobody came by, so the next one need not wait as long. */
  end(seen = true) {
    if (!this.open) return;
    this.open = null;
    this.left = this.span(REST) * (seen ? 1 : 0.4);
  }
}
