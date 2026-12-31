/** Keeps the car of the player along the street while the wheel is let go. The sums are in core/comfort.js. */
import { G } from '../core/g.js';
import { helpOf, steering } from '../core/comfort.js';

const ask = { steer: 0, speed: 0, heading: 0, way: 0, off: 0, width: 6 };
const drawn = (r) => !r.link || r.width > 5;
export function helped(steer, v) {
  const kind = helpOf(G.settings, G.input.device);
  if (kind === 'off' || v.speed < 4 || !v.onGround || v.control.hand || Math.abs(steer) > 0.55 || G.race?.race || G.activities?.active?.id === 'race') return steer;
  const n = G.world.nearestRoad(v.pos.x, v.pos.z, drawn);
  if (!n || n.d > n.road.width / 2 + 1) return steer;
  ask.steer = steer;
  ask.speed = v.speed;
  ask.heading = v.heading;
  ask.way = Math.atan2(n.tx, n.tz);
  ask.width = n.road.width;
  // To the right of the middle by a quarter of the street; a one-way street has no wrong side.
  const side = (v.pos.x - n.x) * -Math.cos(v.heading) + (v.pos.z - n.z) * Math.sin(v.heading);
  ask.off = n.road.oneway ? 0 : side - n.road.width / 4;
  return steering(ask, kind);
}
