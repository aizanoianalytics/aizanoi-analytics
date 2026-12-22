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
 * keep frustum culling useful.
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
    if (members.length < 2) continue;
    const baked = members.map(({ object, matrix: m }) => bake(object, m));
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
