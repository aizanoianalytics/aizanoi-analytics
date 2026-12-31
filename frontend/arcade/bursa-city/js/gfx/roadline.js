/** Arrows on the road along the way to the marked place, for whoever sits at the wheel. One draw call. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { ahead, left } from '../game/guide.js';

const COUNT = 13;
const STEP = 9; // metres from one arrow to the next
const NEAR = 9; // none under the bonnet

const chevron = () => {
  const g = new THREE.BufferGeometry();
  // Long along the road, as painted arrows are: seen from the driver's height they look right.
  const [w, a, t] = [0.9, 1.5, 1.15]; // half the width, how far the wings hang back, thickness
  const v = [[0, 0.5], [w, 0.5 - a], [w, 0.5 - a - t], [0, 0.5 - t], [-w, 0.5 - a - t], [-w, 0.5 - a]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap(([x, z]) => [x, 0, z]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  return g;
};

let mesh = null;
let next = 0;
const at = new THREE.Matrix4();

function build() {
  const material = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color('#4da3ee') }, night: { value: 0 } },
    vertexShader: `varying float far;
      void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); far = -p.z; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 color; uniform float night; varying float far;
      void main() { gl_FragColor = vec4(color * mix(2.4, 1.0, night), .8 * smoothstep(5.0, 12.0, far) * (1.0 - smoothstep(75.0, 125.0, far))); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  mesh = new THREE.InstancedMesh(chevron(), material, COUNT);
  mesh.frustumCulled = false;
  mesh.count = 0;
  G.scene.add(mesh);
}

/** Before the game begins, so that its shader is there when the first route is. */
export const readyRoadline = () => void (mesh ?? build());

export function updateRoadline() {
  const v = G.player?.vehicle;
  const way = v && v.driver === G.player && G.mode === 'play' && G.settings.roadline ? G.map?.line : null;
  if (!way || way.at.d2 > 25 ** 2) {
    if (mesh) mesh.visible = false;
    return;
  }
  if (!mesh) build();
  mesh.visible = true;
  if (G.time < next && G.time > next - 1) return;
  next = G.time + 0.15;
  mesh.material.uniforms.night.value = G.sky.night;
  const { world } = G;
  // Counted from the far end, so that they lie still while the car goes over them.
  const rest = left(way.line, way.at);
  let y = v.pos.y;
  let n = 0;
  for (let s = NEAR + ((rest - NEAR) % STEP + STEP) % STEP; n < COUNT && s < rest; s += STEP) {
    const p = ahead(way.line, way.at, s);
    const road = world.nearestRoad(p.x, p.z);
    // On the half of the road one drives on.
    const side = !road || road.road.oneway || road.d > road.road.width ? 0 : Math.min(3, road.road.width / 4);
    const x = p.x - Math.cos(p.h) * side;
    const z = p.z + Math.sin(p.h) * side;
    y = world.height(x, z, y + 1.4);
    at.makeRotationY(p.h).setPosition(x, y + 0.07, z);
    mesh.setMatrixAt(n++, at);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
}
