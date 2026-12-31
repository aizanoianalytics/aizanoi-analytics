/** The glowing rings on the ground that say: here. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { safe } from '../core/comfort.js';

const tone = (color) => (G.settings?.markers === 'safe' ? safe(color) : color);

const wall = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);
const ring = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
const live = new Set();

function material(color, fade) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(tone(color)) }, pulse: { value: 1 } },
    // Where the wall is seen from the edge it would end in a hard upright line; right before the lens it is a veil.
    vertexShader: `varying float h; varying vec3 n; varying vec3 eye;
      void main() { h = position.y; n = normalize(mat3(modelViewMatrix) * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); eye = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 color; uniform float pulse; varying float h; varying vec3 n; varying vec3 eye;
      void main() { gl_FragColor = vec4(color * 1.6, ${fade ? 'pow(max(0.0, 1.0 - h), 1.6) * 0.65 * min(1.0, 1.35 * pow(dot(normalize(n), normalize(eye)), 2.0)) * smoothstep(0.4, 3.0, length(eye))' : '0.95'} * pulse); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
}

export function marker({ x, z, y, r = 1.5, color = '#e9b44c' }) {
  const group = new THREE.Group();
  const mats = [material(color, true), material(color, false)];
  group.add(new THREE.Mesh(wall, mats[0]), new THREE.Mesh(ring, mats[1]));
  group.children[1].position.y = 0.05;
  G.scene.add(group);
  const m = {
    group,
    mats,
    set(o) {
      if (o.x !== undefined) ({ x, z } = o);
      y = o.y ?? (o.x !== undefined ? undefined : y);
      r = o.r ?? r;
      if (o.color) for (const k of mats) k.uniforms.color.value.set(tone(o.color));
      group.position.set(x, y ?? G.world.height(x, z, 1e9), z);
      group.scale.set(r, 1, r);
      group.children[0].scale.y = 1.3;
    },
    remove() {
      if (!live.delete(m)) return;
      G.scene.remove(group);
      for (const k of mats) k.dispose();
    },
  };
  m.set({ x, z, y, r });
  live.add(m);
  return m;
}

const arrow = new THREE.ConeGeometry(0.42, 0.75, 4).rotateX(Math.PI).translate(0, 0.375, 0).toNonIndexed();
arrow.computeVertexNormals();
const pointers = new Set();

/** An arrow over the roof of a car or the head of a person: this one, not its neighbour. */
export function pointer(e, color = '#e9b44c', size = 1) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(tone(color)) } },
    vertexShader: 'varying vec3 n; void main() { n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; varying vec3 n; void main() { gl_FragColor = vec4(color * (n.y > .5 ? 1.5 : .75 + .45 * n.x), .92); }',
    transparent: true, depthWrite: false, depthTest: false,
  });
  const mesh = new THREE.Mesh(arrow, mat);
  mesh.renderOrder = 50;
  mesh.visible = false;
  G.scene.add(mesh);
  const m = {
    e, mesh, size,
    remove() {
      if (!pointers.delete(m)) return;
      G.scene.remove(mesh);
      mat.dispose();
    },
  };
  pointers.add(m);
  return m;
}

function updatePointers() {
  for (const { e, mesh, size } of pointers) {
    const p = (e.vehicle ?? e).pos;
    const d = p.distanceTo(G.camera.position);
    mesh.visible = d < 90 && G.mode === 'play' && !e.gone && (!G.player?.vehicle || G.player.vehicle !== (e.vehicle ?? e));
    if (!mesh.visible) continue;
    const k = Math.max(0.65, d * 0.055); // never smaller than a thumbnail on the screen
    mesh.position.set(p.x, p.y + ((e.vehicle ?? e).height ?? 1.8) + 0.35 + 0.12 * Math.sin(G.time * 3.5), p.z);
    mesh.scale.setScalar(k * size);
    mesh.rotation.y = G.time * 1.4;
  }
}

export function updateMarkers() {
  updatePointers();
  const pulse = 0.8 + 0.2 * Math.sin(G.time * 3);
  for (const m of live) {
    const d = m.group.position.distanceTo(G.camera.position);
    m.group.visible = d < 220 && G.mode === 'play';
    // Tall from afar, a low rim when somebody stands in it.
    m.group.children[0].scale.y = Math.min(m.group.scale.x > 4 ? 14 : 6, 0.9 + d * (m.group.scale.x > 4 ? 0.11 : 0.05));
    for (const k of m.mats) k.uniforms.pulse.value = pulse;
  }
}
