/**
 * batch.js — Static geometry batching
 * Aizanoi Analytics unified worlds runtime
 *
 * The city is assembled from thousands of small meshes (every theatre step,
 * column part and stall post is its own mesh) and each one costs a draw call,
 * twice while it casts a shadow. On a phone the driver work of ~2,300 calls per
 * frame, not the 100k triangles behind them, is what melts the frame rate.
 * Nothing static ever moves, so after placement and collision are done the
 * meshes that share a material are merged into one buffer per map cell. Cells
 * keep frustum culling useful. A material with `userData.tile` (metres) also gets
 * its texture laid out in metres on the way.
 */

import * as THREE from '../vendor/three.module.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const KEPT = ['position', 'normal', 'uv'];

/** Copy of a mesh's geometry in the root's space, reduced to what a merge needs. */
function bake(mesh, matrix) {
  const source = mesh.geometry;
  const geometry = new THREE.BufferGeometry();
  const count = source.attributes.position.count;
  for (const name of KEPT) {
    const attribute = source.attributes[name];
    geometry.setAttribute(name, attribute
      ? attribute.clone()
      : new THREE.BufferAttribute(new Float32Array(count * (name === 'uv' ? 2 : 3)), name === 'uv' ? 2 : 3));
  }
  const index = source.index
    ? Array.from(source.index.array)
    : Array.from({ length: count }, (_, i) => i);
  geometry.setIndex(index);
  if (!source.attributes.normal) geometry.computeVertexNormals();
  geometry.applyMatrix4(matrix);
  return geometry;
}

/**
 * Lay a texture over a geometry in metres instead of once per face. The models
 * stretch one tile over every face, whether that face is a step or a 50 m wall,
 * so stone courses and paving turned into smears. Each triangle takes the plane
 * it faces most; a corner shared by two planes is split in two.
 *
 * @param {THREE.BufferGeometry} geometry indexed, already in its final place
 * @param {number} tile size of one texture tile in metres
 */
export function metricUVs(geometry, tile) {
  const position = geometry.attributes.position.array;
  const index = geometry.index.array;
  const count = position.length / 3;
  const slot = new Int32Array(count * 3).fill(-1);
  const origin = [];
  const uv = [];
  const remapped = new Array(index.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
    const axis = ny >= nx && ny >= nz ? 1 : nx >= nz ? 0 : 2;
    for (let k = 0; k < 3; k++) {
      const vertex = index[i + k];
      const key = vertex * 3 + axis;
      if (slot[key] < 0) {
        slot[key] = origin.length;
        origin.push(vertex);
        const x = position[vertex * 3], y = position[vertex * 3 + 1], z = position[vertex * 3 + 2];
        uv.push((axis === 0 ? z : x) / tile, (axis === 1 ? z : y) / tile);
      }
      remapped[i + k] = slot[key];
    }
  }
  for (const name of ['position', 'normal']) {
    const from = geometry.attributes[name].array;
    const to = new Float32Array(origin.length * 3);
    origin.forEach((vertex, i) => {
      to[i * 3] = from[vertex * 3]; to[i * 3 + 1] = from[vertex * 3 + 1]; to[i * 3 + 2] = from[vertex * 3 + 2];
    });
    geometry.setAttribute(name, new THREE.BufferAttribute(to, 3));
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(remapped);
  return geometry;
}

/**
 * Merge the static meshes below `root`, in place.
 * Skipped, with everything below them: instanced meshes, anything invisible and
 * any object marked `userData.dynamic` (the mill wheel, the birds).
 *
 * @param {THREE.Object3D} root
 * @param {{cell?: number}} [options] cell size in root units
 * @returns {{before: number, after: number}} mesh counts, for tests and audits
 */
export function batchStatic(root, { cell = 80 } = {}) {
  root.updateWorldMatrix(true, true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const matrix = new THREE.Matrix4();
  const groups = new Map();
  const geometries = new Set();

  const visit = (object) => {
    if (object.userData.dynamic || !object.visible) return;
    if (object.isMesh && !object.isInstancedMesh && !Array.isArray(object.material)) {
      matrix.multiplyMatrices(toRoot, object.matrixWorld);
      const cx = Math.floor(matrix.elements[12] / cell);
      const cz = Math.floor(matrix.elements[14] / cell);
      const key = `${object.material.uuid}|${object.castShadow}|${object.receiveShadow}|${cx}|${cz}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ object, matrix: matrix.clone() });
      return;
    }
    for (const child of [...object.children]) visit(child);
  };
  visit(root);

  let before = 0;
  let after = 0;
  for (const members of groups.values()) {
    before += members.length;
    after += 1;
    const { tile } = members[0].object.material.userData;
    if (members.length < 2 && !tile) continue;
    const baked = members.map(({ object, matrix: m }) => (tile ? metricUVs(bake(object, m), tile) : bake(object, m)));
    const merged = mergeGeometries(baked, false);
    for (const geometry of baked) geometry.dispose();
    const first = members[0].object;
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.name = first.name || first.parent?.name || root.name;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    for (const { object } of members) {
      geometries.add(object.geometry);
      object.removeFromParent();
    }
    root.add(mesh);
  }
  // Never uploaded, so this only drops bookkeeping; kit originals stay cached.
  for (const geometry of geometries) geometry.dispose();
  prune(root);
  return { before, after };
}

/** Drop the groups the merge emptied, or they are walked every frame for nothing. */
function prune(object) {
  for (const child of [...object.children]) {
    prune(child);
    if (child.type === 'Group' && !child.children.length && !child.userData.dynamic) child.removeFromParent();
  }
}
