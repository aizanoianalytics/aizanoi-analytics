/** Asks the horizon (horizon.js) for the camera of the game, and leaves out of the main picture what the houses hide. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { Horizon } from './horizon.js';
import { still } from './moved.js';

let horizon = null;
/** Only for the main picture: mirrors, shadow maps and photographs have eyes of their own. */
let asked = false;
const ball = new THREE.Sphere();
/** Scaffolding, halls on pillars and houses drawn by hand can be looked through. */
const OPEN = new Set(['canopy', 'construction', 'mosque']);

/**
 * Groups with thousands of tiles of which a few hundred are shown: while the picture is drawn they hold only those, and three
 * need not ask all the others in every pass whether they are to be seen. `showed()` says that some tile came or went.
 */
/** Such a tile lies where it lies: the ball round it is worked out once. */
function place(o) {
  if (!o.isMesh || !o.frustumCulled || o.children.length || o.parent?.updateMatrixWorld !== still) return null;
  if (o.boundingSphere === null) o.computeBoundingSphere();
  if (!o.boundingSphere && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  const { center, radius } = ball.copy(o.boundingSphere ?? o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
  return { x: center.x, y: center.y, z: center.z, r: radius };
}
const halls = [];
let shows = 0;
export const showed = () => void shows++;
export const hall = (group) => void halls.push({ group, all: null, few: null, n: -1, shows: -1, frame: -9 });
function thin() {
  for (const h of halls) {
    const { children } = h.group;
    // Whatever else may have switched something on is found out a moment later.
    if (h.shows !== shows || h.n !== children.length || G.frame - h.frame > 7 || G.frame < h.frame) {
      h.few = children.filter((o) => o.visible);
      for (const o of h.few) if (o.lies === undefined) o.lies = place(o);
      h.n = children.length;
      h.shows = shows;
      h.frame = G.frame;
    }
    h.all = children;
    h.group.children = h.few;
  }
}
function whole() {
  for (const h of halls) if (h.all) {
    h.group.children = h.all;
    h.all = null;
  }
}

export function buildHorizon(world) {
  horizon = new Horizon(world.buildings.filter((b) => !b.own && !OPEN.has(b.style)));
  const { intersectsObject } = THREE.Frustum.prototype;
  THREE.Frustum.prototype.intersectsObject = function (o) {
    const { lies } = o;
    if (lies) {
      const { planes } = this;
      for (let i = 0; i < 6; i++) {
        const { normal: n, constant } = planes[i];
        if (n.x * lies.x + n.y * lies.y + n.z * lies.z + constant < -lies.r) return false;
      }
      return !asked || !horizon.hides(lies.x, lies.z, lies.r, lies.y + lies.r);
    }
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
  scene.onBeforeRender = (r, s, camera) => {
    asked = camera === G.camera && horizon.ready && fresh(camera.position);
    whole();
    thin();
  };
  scene.onAfterRender = () => {
    asked = false;
    whole();
  };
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
