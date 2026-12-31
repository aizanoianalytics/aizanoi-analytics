/** The end of the land: a word of warning, then the picture fades and the player is on the way back in. */
import { G } from '../core/g.js';
import { edgeOf, inCity } from '../world/bounds.js';

const trail = [];
let turning = false;
let next = 0;
let warned = -99;
let was = null;

export function updateLimits() {
  const p = G.player;
  if (turning || p.health <= 0 || G.transit.ride || G.cam.still) return;
  const { x, z } = p.vehicle?.pos ?? p.pos;
  if (!inCity(x, z, -14)) return void turnBack(p);
  if (G.time < next) return;
  next = G.time + 0.4;
  // Set down elsewhere, by a loaded game or a mission: the way that led there does not lead back.
  if (was && Math.hypot(was.x - x, was.z - z) > 60) trail.length = 0;
  was = { x, z };
  const edge = edgeOf(x, z, 80);
  if (edge < (p.vehicle ? 60 : 25) && G.time - warned > 40 && outward(p, x, z)) {
    warned = G.time;
    G.ui.help('The road goes on, your business does not. Turn around before the edge of the map.', 5);
  }
  const last = trail[trail.length - 1];
  if (edge >= 45 && (!last || Math.hypot(last.x - x, last.z - z) > 8)) {
    trail.push({ x, z });
    if (trail.length > 12) trail.shift();
  }
}

/** Is the player going towards the edge? */
const outward = (p, x, z) => {
  const h = p.vehicle?.heading ?? p.heading;
  return !inCity(x + Math.sin(h) * 70, z + Math.cos(h) * 70);
};

async function turnBack(p) {
  turning = true;
  p.control(false);
  await G.ui.fade(true, 0.35);
  const v = p.vehicle;
  const from = v?.pos ?? p.pos;
  // Not from before a teleport or a loaded game: only what lies near.
  const near = trail.filter((q) => Math.hypot(q.x - from.x, q.z - from.z) < 400);
  let to = near[Math.max(0, near.length - 2)];
  if (!to) {
    const n = G.world.nearestRoad(from.x, from.z, null);
    to = n && inCity(n.x, n.z, 5) ? n : G.places.kerem_home;
  }
  const heading = Math.atan2(to.x - from.x, to.z - from.z);
  if (v) {
    G.vehicles.clear(to.x, to.z, 5, v.id, heading);
    v.pos.set(to.x, v.aircraft ? v.pos.y : G.world.carHeight(to.x, to.z), to.z);
    Object.assign(v, { heading, vx: 0, vz: 0, w: 0 });
  } else p.teleport(to.x, to.z, heading);
  trail.length = 0;
  was = null;
  G.cam.snap();
  G.ui.help('Back towards town.', 3);
  p.control(true);
  await G.ui.fade(false, 0.5);
  turning = false;
}
