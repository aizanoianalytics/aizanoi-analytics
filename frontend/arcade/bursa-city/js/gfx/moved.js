/**
 * Where everything stands, worked out only for what has moved. three goes through the whole tree in every picture and
 * multiplies matrices for things that stand where they stood; here the tree lies as a list, and a thing whose place, turn and
 * size are those of the last picture, and whose parent has not moved either, is passed over.
 */
import * as THREE from '../vendor/three.module.min.js';

const own = THREE.Object3D.prototype.updateMatrixWorld;
/** Those of the sixteen numbers of a matrix that cannot all stay when it changes. */
const TELL = [12, 13, 14, 0, 1, 2, 4, 5, 6, 10];
const skinned = THREE.SkinnedMesh.prototype.updateMatrixWorld;

export function onlyMoved(scene) {
  /** Parents before their children: the thing, the number of its parent, how many children it has, ten numbers
   *  that tell; whether it moved; and for what hardly ever does until when it is looked at in every picture (0: always). */
  let list = [], up = new Int32Array(0), has = up, at = new Float64Array(0), moved = new Uint8Array(0), calm = up;
  let all = true, tick = 0;

  const gather = () => {
    const next = [scene], parents = [-1];
    for (let i = 0; i < next.length; i++) {
      const o = next[i];
      // Cameras, lights and what never moves have a way of their own.
      if (o !== scene && !plain(o)) continue;
      for (const c of o.children) {
        next.push(c);
        parents.push(i);
      }
    }
    if (at.length < next.length * 10) at = new Float64Array(next.length * 13);
    up = Int32Array.from(parents);
    has = Int32Array.from(next, (o, i) => (i && !plain(o) ? -1 : o.children.length));
    moved = new Uint8Array(next.length);
    calm = new Int32Array(next.length);
    next.forEach((o, i) => {
      if (i && (o.userData.seldom || calm[parents[i]])) calm[i] = 1;
    });
    list = next;
    all = true;
  };
  const plain = (o) => o.updateMatrixWorld === own || (o.updateMatrixWorld === skinned && o.bindMode === THREE.DetachedBindMode);

  const pass = () => {
    tick++;
    for (let i = 0, k = 0; i < list.length; i++, k += 10) {
      if (calm[i] && calm[i] < tick && !all && !moved[up[i]] && ((i + tick) & 7)) {
        moved[i] = 0;
        continue;
      }
      const o = list[i];
      const p = up[i];
      if (p >= 0 && o.parent !== list[p]) return false;
      const { matrixWorld } = o;
      const force = all || (p >= 0 && moved[p] === 1);
      if (i && !plain(o)) {
        if (has[i] !== -1) return false;
        moved[i] = 0;
        if (o.updateMatrixWorld !== still) o.updateMatrixWorld(true);
        continue;
      }
      if (o.children.length !== has[i]) return false;
      // Not by three's own mark: every question for a place in the world leaves it behind on all above.
      let need = force;
      if (o.matrixAutoUpdate) {
        const { position: a, quaternion: q, scale: s } = o;
        if (at[k] !== a.x || at[k + 1] !== a.y || at[k + 2] !== a.z || at[k + 3] !== q._x || at[k + 4] !== q._y || at[k + 5] !== q._z || at[k + 6] !== q._w ||
          at[k + 7] !== s.x || at[k + 8] !== s.y || at[k + 9] !== s.z) {
          at[k] = a.x;
          at[k + 1] = a.y;
          at[k + 2] = a.z;
          at[k + 3] = q._x;
          at[k + 4] = q._y;
          at[k + 5] = q._z;
          at[k + 6] = q._w;
          at[k + 7] = s.x;
          at[k + 8] = s.y;
          at[k + 9] = s.z;
          o.updateMatrix();
          need = true;
        }
      } else {
        const e = o.matrix.elements;
        for (let j = 0; j < 10; j++) if (at[k + j] !== e[TELL[j]]) {
          for (; j < 10; j++) at[k + j] = e[TELL[j]];
          need = true;
        }
      }
      if (!need) {
        moved[i] = 0;
        continue;
      }
      if (o.matrixWorldAutoUpdate) {
        if (p < 0) matrixWorld.copy(o.matrix);
        else matrixWorld.multiplyMatrices(list[p].matrixWorld, o.matrix);
      }
      o.matrixWorldNeedsUpdate = false;
      moved[i] = 1;
      if (calm[i]) calm[i] = tick + 300;
    }
    all = false;
    return true;
  };

  scene.updateMatrixWorld = () => {
    // Somebody came or went: the list is written anew and all of it worked out once.
    if (!list.length) gather();
    for (let n = 0; n < 3 && !pass(); n++) gather();
  };
  return scene;
}
/** For what stands where its numbers say for good. */
export const still = () => {};

const sort = (o) => (o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : o.isSkinnedMesh ? 3 : 0);
/**
 * The order in which three paints solid things, but for one point: of those that share a material, single ones and instanced
 * ones are not mixed. At every change between the two three looks for the shader of the material again.
 */
export const inTurn = (a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.material.id - b.material.id || sort(a.object) - sort(b.object) || a.z - b.z || a.id - b.id;
