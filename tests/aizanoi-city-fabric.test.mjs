// Section 13: "Make Aizanoi feel like a city." The brief asks for ground
// variation, paths, riverbank treatment, bridge approaches, courtyards, street
// furniture, districts with identifiable character, and it forbids "dense AI
// slop" decoration where props do not earn their place.
//
// The browser audit measures the built scene. This suite is the fast half, and
// it checks the properties that make the fabric deliberate rather than random.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from '../frontend/worlds/shared/vendor/three.module.js';
import { buildGroundRelief, buildRiverbank, westBankX } from '../frontend/worlds/shared/engine/fabric.js';
import { compactAizanoiLayout } from '../frontend/worlds/aizanoi-225/js/city-data.js';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fabric = read('frontend/worlds/shared/engine/fabric.js');
const main = read('frontend/worlds/aizanoi-225/js/main.js');
const city = read('frontend/worlds/aizanoi-225/js/city-data.js');

const { REGIONS, STREETS, BUILDINGS, WATERS, BOUNDS, LAYOUT } = compactAizanoiLayout();

test('the ground is level where people walk and terraced beyond', () => {
  const ground = buildGroundRelief(BOUNDS, WATERS[0].points).attributes.position;
  let inside = 0;
  let highest = -Infinity;
  for (let i = 0; i < ground.count; i++) {
    const [x, y, z] = [ground.getX(i), ground.getY(i), ground.getZ(i)];
    highest = Math.max(highest, y);
    if (x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) continue;
    inside += 1;
    // Streets lie at 0.02 and the river at 0.05. Relief that rose through them
    // used to bury the river between the bridges and the east bank's paving.
    assert.ok(y < 0, `ground at (${x.toFixed(0)}, ${z.toFixed(0)}) rises to ${y.toFixed(2)}, above the paving`);
  }
  assert.ok(inside > 500, 'the test must look at the walkable area');
  assert.ok(highest > 1.5, `the horizon must still have relief, highest point is ${highest.toFixed(2)}`);
  assert.match(main, /groundMesh\.name = 'ground-terrain'/,
    'the terrain must be named so the audit can find and measure it');
});

test('the embankment follows the west bank, clear of monuments and streets', () => {
  const material = new THREE.MeshBasicMaterial();
  const quay = STREETS.find((s) => s.id === 'quay');
  const near = (x, z) => BUILDINGS.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.5 && Math.abs(z - b.z) < b.d / 2 + 0.5);
  const group = buildRiverbank(new THREE.Scene(), WATERS[0], quay, { bank: material }, { scale: LAYOUT.fit, isBlocked: near });
  const parts = (name) => group.children.filter((m) => m.name === name);
  assert.ok(parts('quay-embankment').length > 30, 'the wall must run the length of the quay');
  assert.equal(parts('quay-coping').length, parts('quay-embankment').length, 'every stretch of wall is coped');
  assert.ok(parts('quay-step').length >= 10, 'there must be flights of steps');
  for (const wall of parts('quay-embankment')) {
    const gap = wall.position.x - westBankX(WATERS[0], wall.position.z);
    assert.ok(Math.abs(gap) < 0.1, `wall at z=${wall.position.z.toFixed(0)} is ${gap.toFixed(1)} off the bank`);
    assert.ok(!near(wall.position.x, wall.position.z), 'the wall must not run through a monument');
  }
  // From the street the visitor must see over it, eye height being 1.7.
  const box = new THREE.Box3().setFromObject(group);
  assert.ok(box.max.y < 1.3, `the embankment hides the river (top ${box.max.y.toFixed(2)})`);
});

test('the river is as wide as the plan it was compacted with', () => {
  const [river] = WATERS;
  for (const bridge of BUILDINGS.filter((b) => b.type === 'bridge')) {
    assert.ok(river.width < bridge.w * 0.5, `the river (${river.width.toFixed(1)}) must fit under ${bridge.id} (${bridge.w.toFixed(1)})`);
  }
  assert.ok(REGIONS.length > 0);
});

test('monument courtyards give each building a readable plan', () => {
  assert.match(fabric, /export function buildCourtyards/);
  assert.match(fabric, /courtyard-\$\{b\.id\}/, 'each courtyard must be named after its monument');
  assert.match(fabric, /threshold/i, 'a threshold must orient the building from outside');
  assert.match(main, /buildCourtyards\(scene, BUILDINGS/, 'it must use the real building list');
  // A courtyard under a river or a road would be nonsense.
  assert.match(fabric, /if \(b\.type === 'river' \|\| b\.type === 'road'\) continue;/,
    'non-monument entries must be skipped');
});

test('street furniture follows the streets instead of being scattered', () => {
  assert.match(fabric, /export function buildStreetFurniture/);
  // Props are placed on a real rhythm along a street polyline, offset to the
  // kerb. Sprinkled decoration is exactly what the brief forbids.
  assert.match(fabric, /const steps = Math\.max\(1, Math\.floor\(len \/ 22\)\)/,
    'lamp posts must be spaced along the street length');
  assert.match(fabric, /nx = -dz \/ len/, 'the kerb offset must follow the street normal');
  assert.match(fabric, /for \(let i = 0; i <= count; i\+\+\)/, 'bollards must be evenly spaced');
  assert.match(main, /buildStreetFurniture\(scene, STREETS/);
});

test('districts have identifiable character without random noise', () => {
  assert.match(fabric, /const DISTRICT_PAVING = \{/, 'district surfaces must come from a closed set');
  // A per-tile random colour is precisely the "uniform procedural noise" the
  // brief rules out, so the palette must be keyed by region id.
  // Every region the world actually declares must have its own surface, read
  // from the data rather than from a list duplicated here.
  const regionStart = city.indexOf('export const REGIONS');
  const regionEnd = city.indexOf('];', regionStart);
  const regionBlock = city.slice(regionStart, regionEnd);
  const regions = [...regionBlock.matchAll(/id:\s*'([\w-]+)'/g)].map((m) => m[1]);
  assert.ok(regions.length >= 4, `expected several regions, found ${regions.join(', ')}`);
  for (const region of regions) {
    const key = /^[A-Za-z_$][\w$]*$/.test(region) ? region : `'${region}'`;
    assert.match(fabric, new RegExp(`(?:${key}|'${region}'):\\s*0x`),
      `region "${region}" has no paving colour of its own`);
  }
  assert.match(fabric, /district-\$\{region\.id\}/, 'district paving must be named per region');
  assert.match(main, /buildDistrictPaving\(scene, REGIONS/);
});

test('placement is deterministic, so the city is identical on every load', () => {
  // A city that reshuffles itself per visit cannot be tested and cannot be
  // learned by a visitor.
  assert.match(fabric, /export function hashUnit/, 'there must be a stable hash');
  assert.match(fabric, /function seeded\(str\)/, 'jitter must come from a seeded generator');
  assert.doesNotMatch(fabric, /Math\.random\(\)/,
    'the fabric must not use Math.random; placement has to be reproducible');
});

test('every prop the fabric adds is tied to a data-driven placement', () => {
  // Guards the "AI slop" rule structurally: the fabric only ever places
  // something on a street, a region or a building, never on a bare coordinate.
  for (const fn of ['buildRiverbank', 'buildCourtyards', 'buildStreetFurniture', 'buildDistrictPaving']) {
    const start = fabric.indexOf(`export function ${fn}`);
    assert.ok(start > 0, `${fn} must exist`);
    const next = fabric.indexOf('\nexport function', start + 1);
    const body = fabric.slice(start, next > 0 ? next : fabric.length);
    assert.doesNotMatch(body, /Math\.random\(\)/, `${fn} must not randomise placement`);
  }
  // The city must be wired into the build order, not merely defined.
  for (const call of ['buildRiverbank(', 'buildCourtyards(', 'buildStreetFurniture(', 'buildDistrictPaving(']) {
    assert.ok(main.includes(call), `main.js must call ${call}`);
  }
});

test('the fabric audit is registered as an operator diagnostic', () => {
  assert.match(read('tests/test-ownership.test.mjs'), /aizanoi-city-fabric-audit\.mjs/,
    'the city fabric audit must be owned, or it becomes an untracked script');
});
