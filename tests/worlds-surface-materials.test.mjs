/* What makes the stone of the 3D world look like stone: metric texture layout,
 * library materials on the kit models, and monuments that do not glow. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../frontend/worlds/shared/vendor/three.module.js';
import { batchStatic, metricUVs } from '../frontend/worlds/shared/engine/batch.js';
import { getMaterial } from '../frontend/worlds/shared/assets/materials.js';
import { Environment } from '../frontend/worlds/shared/engine/environment.js';

const uvSpan = (geometry, axis) => {
  const uv = geometry.attributes.uv;
  const values = Array.from({ length: uv.count }, (_, i) => (axis ? uv.getY(i) : uv.getX(i)));
  return Math.max(...values) - Math.min(...values);
};

test('a texture tile covers the same metres on a step and on a 50 m wall', () => {
  const wall = metricUVs(new THREE.BoxGeometry(50, 10, 1), 5);
  const step = metricUVs(new THREE.BoxGeometry(5, 0.5, 1), 5);
  assert.ok(Math.abs(uvSpan(wall, 0) - 10) < 1e-6, `${uvSpan(wall, 0)} tiles along the wall`);
  assert.ok(Math.abs(uvSpan(step, 0) - 1) < 1e-6);
  assert.equal(wall.attributes.position.count, wall.attributes.uv.count);
  assert.equal(wall.attributes.normal.count, wall.attributes.uv.count);
  assert.ok(Math.max(...wall.index.array) < wall.attributes.position.count);
});

test('metric layout keeps every triangle where it was', () => {
  const corners = (g) => Array.from(g.index.array, (i) => [0, 1, 2].map((k) => g.attributes.position.array[i * 3 + k].toFixed(4)).join());
  const source = new THREE.CylinderGeometry(2, 2, 6, 12);
  const before = corners(source);
  assert.deepEqual(corners(metricUVs(source, 3)), before);
});

test('batching lays out only materials that ask for it, single meshes included', () => {
  const build = (tile) => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    material.userData.tile = tile;
    root.add(new THREE.Mesh(new THREE.BoxGeometry(20, 4, 4), material));
    batchStatic(root);
    return uvSpan(root.children[0].geometry, 0);
  };
  assert.equal(build(undefined), 1);
  assert.equal(build(4), 5);
});

test('every textured library material names its tile, and no metal is left without light', () => {
  const source = readFileSync(new URL('../frontend/worlds/shared/assets/materials.js', import.meta.url), 'utf8');
  for (const name of ['marble', 'limestone', 'travertine', 'romanBrick', 'roofTile', 'road', 'wood', 'plaster', 'plasterAged']) {
    assert.match(source, new RegExp(`\\b${name}: [\\d.]+`), name);
  }
  // The scene has no reflection map: a full metal would be black.
  for (const name of ['bronze', 'goldLeaf', 'verdigrisBronze']) assert.ok(getMaterial(name).metalness <= 0.4, name);
});

test('monuments get a faint lift, not the full emission every material starts with', () => {
  const main = readFileSync(new URL('../frontend/worlds/aizanoi-225/js/main.js', import.meta.url), 'utf8');
  const lift = Number(main.match(/MONUMENT_LIFT = ([\d.]+)/)[1]);
  assert.ok(lift > 0 && lift < 0.1);
  assert.match(main, /material\.emissiveIntensity = MONUMENT_LIFT;/);
});

test('the light never comes from below the ground, and the dome is darker than the horizon at dusk', () => {
  const env = new Environment(new THREE.Scene(), null, { mood: 'aizanoi' });
  const { uSkyTop: top, uSkyHorizon: horizon, uDaylight: day } = env.skyUniforms;
  for (let t = 0; t < 1; t += 0.02) {
    env.setTimeOfDay(t);
    assert.ok(env.sunLight.position.y >= 5, `light at ${env.sunLight.position.y} m at ${t.toFixed(2)}`);
  }
  env.setTimeOfDay(0.5);
  assert.equal(day.value, 1);
  env.jumpToDusk();
  assert.ok(top.value.r < horizon.value.r);
  env.jumpToNight();
  assert.ok(day.value < 0.45, 'dark enough for stars');
});
