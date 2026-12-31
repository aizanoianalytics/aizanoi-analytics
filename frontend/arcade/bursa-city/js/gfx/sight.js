/** Whether the camera of the game, or a mirror of the car, can have something in its picture: asked for every car and passer-by. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { rear } from './mirror.js';

const M = new THREE.Matrix4();
const ball = new THREE.Sphere();
const P = new Float64Array(24);
let at = -1;

function look() {
  at = G.frame;
  const { camera } = G;
  const e = M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
  for (let i = 0; i < 6; i++) {
    const row = i >> 1, k = i & 1 ? 1 : -1, o = i * 4;
    const x = e[3] + k * e[row], y = e[7] + k * e[4 + row], z = e[11] + k * e[8 + row], w = e[15] + k * e[12 + row];
    const l = Math.sqrt(x * x + y * y + z * z);
    P[o] = x / l;
    P[o + 1] = y / l;
    P[o + 2] = z / l;
    P[o + 3] = w / l;
  }
}

/** A ball of `r` metres round the point. While the game waits (photographs) the camera moves without the frames counting on. */
export function inSight(x, y, z, r) {
  if (at !== G.frame || G.paused) look();
  let i = 0;
  while (i < 24 && P[i] * x + P[i + 1] * y + P[i + 2] * z + P[i + 3] >= -r) i += 4;
  if (i === 24) return true;
  if (!rear.on) return false;
  ball.center.set(x, y, z);
  ball.radius = r;
  return rear.sees(ball);
}
