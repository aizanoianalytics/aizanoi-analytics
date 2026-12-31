import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../frontend/arcade/bursa-city/js/vendor/three.module.min.js';
import { Row } from '../frontend/arcade/bursa-city/js/core/row.js';
import { onlyMoved, still } from '../frontend/arcade/bursa-city/js/gfx/moved.js';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test('the row finds the same neighbours as asking everybody', () => {
  const row = new Row();
  const all = Array.from({ length: 150 }, () => ({ pos: { x: rnd() * 400 - 200, z: 0 } }));
  for (let round = 0; round < 40; round++) {
    for (const o of all) o.pos.x += rnd() * 6 - 3;
    if (round % 7 === 3) all.splice(Math.floor(rnd() * all.length), 1);
    if (round % 5 === 2) all.push({ pos: { x: rnd() * 400 - 200, z: 0 } });
    row.stale = true;
    if (round % 7 === 3 || round % 5 === 2) row.other = true;
    if (round % 11 === 5) {
      // One goes and one comes in the same frame: the number is the same, the row must be told.
      all[3] = { pos: { x: 12, z: 0 } };
      row.other = true;
    }
    row.sort(all);
    for (let k = 0; k < 10; k++) {
      const x = rnd() * 420 - 210, r = rnd() * 30;
      const near = new Set(all.filter((o) => Math.abs(o.pos.x - x) <= r));
      const found = new Set();
      for (let i = row.from(x - r); i < row.on.length && row.x[i] <= x + r; i++) found.add(row.on[i]);
      assert.deepEqual(found, near);
    }
  }
});

test('matrices worked out only for what moved are those three works out for all', () => {
  const scene = onlyMoved(new THREE.Scene());
  const things = [scene];
  const add = (to) => {
    const o = rnd() < 0.2 ? new THREE.PerspectiveCamera() : new THREE.Object3D();
    if (rnd() < 0.25) o.matrixAutoUpdate = false;
    to.add(o);
    things.push(o);
    return o;
  };
  for (let i = 0; i < 120; i++) add(things[Math.floor(rnd() * things.length)]);
  const want = (o, up) => {
    const m = o.matrixAutoUpdate ? new THREE.Matrix4().compose(o.position, o.quaternion, o.scale) : o.matrix;
    const w = up ? new THREE.Matrix4().multiplyMatrices(up, m) : m.clone();
    o.matrixWorld.elements.forEach((v, i) => assert.ok(Math.abs(v - w.elements[i]) < 1e-9 * (1 + Math.abs(v)), `${o.type} ${v} ${w.elements[i]}`));
    for (const c of o.children) want(c, w);
  };
  for (let round = 0; round < 60; round++) {
    for (let k = 0; k < 6; k++) {
      const o = things[Math.floor(rnd() * things.length)];
      if (o === scene) continue;
      if (o.matrixAutoUpdate) {
        o.position.set(rnd(), rnd(), rnd());
        if (rnd() < 0.5) o.rotation.y = rnd() * 6;
        if (rnd() < 0.2) o.scale.setScalar(1 + rnd());
      } else o.matrix.makeRotationY(rnd()).setPosition(rnd(), rnd(), rnd());
    }
    if (round % 4 === 1) add(things[Math.floor(rnd() * things.length)]);
    if (round % 6 === 2) {
      const o = things.splice(1 + Math.floor(rnd() * (things.length - 1)), 1)[0];
      const gone = new Set();
      o.traverse((q) => gone.add(q));
      o.removeFromParent();
      for (let i = things.length - 1; i > 0; i--) if (gone.has(things[i])) things.splice(i, 1);
    }
    scene.updateMatrixWorld();
    want(scene, null);
  }
});

test('a group that stands still for good is left alone with all that is in it', () => {
  const scene = onlyMoved(new THREE.Scene());
  const group = new THREE.Group();
  const child = new THREE.Object3D();
  scene.add(group.add(child));
  child.position.x = 2;
  scene.updateMatrixWorld();
  assert.equal(child.matrixWorld.elements[12], 2);
  group.updateMatrixWorld = still;
  child.position.x = 5;
  scene.updateMatrixWorld();
  assert.equal(child.matrixWorld.elements[12], 2);
});
