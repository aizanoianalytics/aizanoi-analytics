/**
 * The glass of tea on the dashboard, rules only: how it sways when the car brakes, turns or jumps, and when it runs over.
 * That a load which swings shows how somebody drives is an idea of barev-yerevan (VazgenBadalyan, MIT); own sums.
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Below this it is no more than a sip that is missing. */
export const FULL = 0.97;
/** Our cars pull and brake harder than real ones, and a key knows no half: the foot down may not spill, a full stop may. */
const THICK = 15;
export const glass = () => ({ level: 1, x: 0, vx: 0, z: 0, vz: 0, lost: 0 });
/** From which slant (radians) on it runs over: a full one early, half a glass hardly ever. */
export const brim = (level) => 0.44 + (1 - level) * 0.75;

/**
 * One step. `side`, `ahead`: how hard the car pulls to the side and speeds up (m/s²), `jolt`: a kerb or a landing (m/s).
 * The tea stands crooked against the pull, late and with some swing. Returns what was spilt in this step.
 */
export function sway(g, { side = 0, ahead = 0, jolt = 0 }, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.02));
  const h = dt / n;
  let spilt = 0;
  for (let i = 0; i < n; i++) {
    for (const [p, v, pull] of [['x', 'vx', side], ['z', 'vz', ahead]]) {
      const to = Math.atan(clamp(pull, -14, 14) / THICK);
      g[v] += ((to - g[p]) * 48 - g[v] * 8) * h;
      g[p] += g[v] * h;
    }
    const over = Math.hypot(g.x, g.z) + Math.min(0.5, Math.abs(jolt) * 0.09) - brim(g.level);
    if (over > 0 && g.level > 0) {
      const lost = Math.min(g.level, over * 1.5 * h);
      g.level -= lost;
      spilt += lost;
    }
  }
  g.lost = spilt > 0 ? Math.min(1, g.lost + spilt * 12) : Math.max(0, g.lost - dt * 1.5);
  return spilt;
}
/** What the tea says about the drive, for the tip: 1 full, 0.4 an empty glass; and on top for not a drop. */
export const teaShare = (level) => 0.4 + 0.6 * clamp(level, 0, 1);
export const teaBonus = (level, fare) => (level >= FULL ? Math.round((fare * 0.2) / 5) * 5 : 0);
