/** Bangers, numbers only: how far one flies, how it jumps, what it does to whoever stands beside it. */
export const FUSE = 2.1;
const G = 13;
/** From the look of the player and how long the button was held (seconds): the way it leaves the hand. */
export function throwOf(yaw, pitch, held) {
  const v = 7 + 12 * Math.min(1, Math.max(0, held) / 0.9);
  const up = Math.min(1.2, pitch + 0.42);
  return { x: Math.sin(yaw) * Math.cos(up) * v, y: Math.sin(up) * v, z: Math.cos(yaw) * Math.cos(up) * v };
}
export const arcOf = (o, v, t) => [o.x + v.x * t, o.y + v.y * t - (G * t * t) / 2, o.z + v.z * t];
/** Off a wall or the ground with the normal n; `keep` of the speed into it comes back. */
export function bounce(s, nx, ny, nz, keep) {
  const vn = s.vx * nx + s.vy * ny + s.vz * nz;
  if (vn >= 0) return s;
  s.vx -= nx * vn * (1 + keep);
  s.vy -= ny * vn * (1 + keep);
  s.vz -= nz * vn * (1 + keep);
  return s;
}
/** At this distance (m): harm of 100 and how hard it throws; null outside. */
export function burstOf(d) {
  if (d > 4.2) return null;
  const k = 1 - d / 4.2;
  return { harm: Math.round(10 + 34 * k), throws: k > 0.3 ? 2 + 4 * k : 0 };
}
