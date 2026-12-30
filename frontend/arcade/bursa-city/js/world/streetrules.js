/**
 * Rules for how a street of Nilüfer is put together, without anything drawn: jutting floors, medians, lane arrows and
 * road signs. Nothing is imported here, so that `node --test` can read them.
 *
 * The bays that jut and those that stay back follow istanbul-two-sides (src/world/buildings.ts), where to put which
 * sign follows istanbul-3d (src/dunya/isaretler.js); both MIT, see js/vendor/ported.LICENSE.
 */

/* ---------- floors that step out over the pavement (çıkma) ---------- */

/** Share of houses with one, by the way they are built. */
const JUTTING = { apart: 0.75, coop: 0.4, newapart: 0.5 };
/** Metres out: under a tiled roof no further than its eaves reach. */
export function jutDepth({ style, levels, roof }, luck, size) {
  if (!(luck < (JUTTING[style] ?? 0)) || levels < 3) return 0;
  return roof ? 0.5 : [0.8, 1, 1.2][Math.floor(size * 3)];
}

/** Runs of bays [[from, to, metres out], ...]: rooms step out, balconies and stairs stay back between them. Null when none does. */
export function jutRuns(cols, depth) {
  const out = [];
  cols.forEach((c, k) => {
    const d = 'WLTN'.includes(c) ? depth : 0;
    const last = out.at(-1);
    if (last && last[2] === d) last[1] = k + 1;
    else out.push([k, k + 1, d]);
  });
  return out.some((q) => q[2]) ? out : null;
}
/** How far out the wall stands in bay k (may be a fraction). */
export const jutAt = (runs, k) => runs?.find(([a, b]) => k >= a && k < b)?.[2] ?? 0;

/* ---------- planted strip between two carriageways (refüj) ---------- */

/** Half its width for the clear distance between both edges of the asphalt; 0 where no kerb fits. */
export const medianHalf = (gap) => (gap < 1.2 || gap > 14 ? 0 : Math.min(3.2, gap / 2 - 0.3));
/** What grows on it: trees need room for their trunk, a narrow one gets oleanders. */
export const medianPlant = (half, k) => (half < 0.55 ? null : half < 1.1 ? 'oleander' : k % 4 === 3 ? 'oleander' : k % 8 < 4 ? 'linden' : 'plane');
/** Stretches of consecutive true samples, at least `least` long: [[first, last], ...]. */
export function stretches(ok, least) {
  const out = [];
  let from = -1;
  for (let i = 0; i <= ok.length; i++) {
    if (ok[i] && from < 0) from = i;
    if (!ok[i] && from >= 0) {
      if (i - from >= least) out.push([from, i - 1]);
      from = -1;
    }
  }
  return out;
}

/* ---------- paint ---------- */

/** -1 left, 0 ahead, 1 right, null for turning back; x points right of (tx, tz) at (-tz, tx). */
export function turnOf(tx, tz, ox, oz) {
  const ahead = tx * ox + tz * oz;
  const right = -tz * ox + tx * oz;
  if (ahead < -0.8) return null;
  return Math.abs(right) < 0.5 ? 0 : right > 0 ? 1 : -1;
}
/** One arrow for each lane, from the left: turns are taken from the outer lanes, the others go ahead where there is a way ahead. */
export function laneArrows(lanes, turns) {
  const can = [...new Set(turns.filter((t) => t !== null))].sort((a, b) => a - b);
  if (!can.length || (can.length === 1 && can[0] === 0)) return [];
  const mid = can.includes(0) ? 0 : can.at(-1);
  const out = Array(lanes).fill(mid);
  if (lanes > 1) out[0] = can[0];
  if (lanes > 1 && !(lanes === 2 && can.length === 3)) out[lanes - 1] = can.at(-1);
  return out;
}

/* ---------- signs ---------- */

const RANK = { trunk: 5, primary: 4, secondary: 3, tertiary: 2, residential: 1, unclassified: 1, living_street: 1 };
/** Who has to wait where a street of class `mine` ends on one of class `other`. */
export function waits(mine, other) {
  const [a, b] = [RANK[mine], RANK[other]];
  if (!a || !b || b <= a || b === 5) return null;
  return b - a > 1 ? 'dur' : 'yolver';
}
const WEIGHT = { primary: 4, secondary: 3, tertiary: 2 };
/** Crossings of this weight get traffic lights (see crossings() in dressing.js): classes of their arms. */
export const signalled = (arms) => {
  const main = arms.filter((c) => c in WEIGHT);
  return main.length > 2 && main.reduce((s, c) => s + WEIGHT[c], 0) >= 7;
};
/** Does a street of class `mine` get a stop line where it meets the others? */
export const stops = (mine, others) => signalled([mine, ...others]) || others.some((o) => waits(mine, o));
export const speedSign = (cls) => (cls === 'primary' ? 'h50' : cls === 'residential' || cls === 'living_street' ? 'h30' : null);
