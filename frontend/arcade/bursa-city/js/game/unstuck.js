/** Caught between two walls or lying on the roof: back to the pavement, or with the car to the lane, a few steps away. */
import { G } from '../core/g.js';

export const mayFree = () => {
  const p = G.player;
  return G.mode === 'play' && p?.health > 0 && !G.police?.level && !G.police?.booking && !G.transit?.ride && !p.boarding && p.pos.y < 300 && !G.shops?.active;
};

export function free() {
  if (!mayFree()) return false;
  const p = G.player;
  const v = p.vehicle;
  if (v?.driver === p) {
    const n = G.world.nearestRoad(v.pos.x, v.pos.z);
    if (!n || n.d > 80) return false;
    const h = Math.atan2(n.tx, n.tz);
    const back = Math.cos(h - v.heading) < 0 && !n.road.oneway ? h + Math.PI : h;
    G.vehicles.clear(n.x, n.z, 5, v.id, back);
    v.pos.set(n.x, G.world.carHeight(n.x, n.z, n.road), n.z);
    Object.assign(v, { heading: back, vx: 0, vz: 0, w: 0, vy: 0 });
    v.settle?.();
  } else {
    if (v) return false;
    // Not where he stands already: a few steps to the side of whatever holds him.
    const { x, y, z } = p.pos;
    const to = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [9, 9], [-9, -9]]
      .map(([dx, dz]) => G.nav?.pavement(x + dx, z + dz, 60)).find((q) => q && Math.hypot(q.x - x, q.z - z) > 1.2);
    if (!to) return false;
    p.teleport(to.x, to.z, p.heading, Math.abs(to.y - y) < 30 ? to.y : undefined);
  }
  G.cam.snap();
  return true;
}
