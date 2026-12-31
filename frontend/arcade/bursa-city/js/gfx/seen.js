/** Asks the horizon (horizon.js) for the camera of the game, and leaves out of the main picture what the houses hide. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { Horizon } from './horizon.js';

let horizon = null;
/** Only for the main picture: mirrors, shadow maps and photographs have eyes of their own. */
let asked = false;
const ball = new THREE.Sphere();
/** Scaffolding, halls on pillars and houses drawn by hand can be looked through. */
const OPEN = new Set(['canopy', 'construction', 'mosque']);

export function buildHorizon(world) {
  horizon = new Horizon(world.buildings.filter((b) => !b.own && !OPEN.has(b.style)));
  const { intersectsObject } = THREE.Frustum.prototype;
  THREE.Frustum.prototype.intersectsObject = function (o) {
    if (!intersectsObject.call(this, o)) return false;
    if (!asked) return true;
    // The frustum has just worked out where the thing is; here it is wanted once more.
    const bounds = o.boundingSphere ?? o.geometry.boundingSphere;
    if (!bounds) return true;
    ball.copy(bounds).applyMatrix4(o.matrixWorld);
    const { x, y, z } = ball.center;
    return !horizon.hides(x, z, ball.radius, y + ball.radius);
  };
  const { scene } = G;
  scene.onBeforeRender = (r, s, camera) => void (asked = camera === G.camera && horizon.ready && fresh(camera.position));
  scene.onAfterRender = () => void (asked = false);
}

const fresh = (p) => Math.hypot(p.x - horizon.x, p.y - horizon.y, p.z - horizon.z) <= horizon.slack;

/** Looks round from the camera; good for as long as it stays within `slack` metres. */
export function survey(camera, slack) {
  if (!horizon) return;
  const { x, y, z } = camera.position;
  // Under the street the houses stand above one, not in between.
  if (y < G.world.terrain(x, z) - 0.3) horizon.ready = false;
  else horizon.look(x, y, z, slack);
}
export const hidden = (x, z, r, top) => !!horizon?.ready && horizon.hides(x, z, r, top);
/** The shadow maps are drawn in the middle of the main picture. */
export const unhide = () => void (asked = false);
