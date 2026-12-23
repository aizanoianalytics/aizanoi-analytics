import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, compactAizanoiLayout } from '../frontend/worlds/aizanoi-225/js/city-data.js';

const compact = compactAizanoiLayout();
const byId = new Map(compact.BUILDINGS.map((b) => [b.id, b]));

/** Axis-aligned footprint of a building's booking. */
function bounds(building) {
  return {
    x0: building.x - building.w / 2,
    x1: building.x + building.w / 2,
    z0: building.z - building.d / 2,
    z1: building.z + building.d / 2,
  };
}

function overlap(a, b) {
  const ax = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const az = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return ax > 0 && az > 0 ? ax * az : 0;
}

test('compaction gives the kit a uniform factor the authored geometry can be fitted to', () => {
  for (const b of compact.BUILDINGS) {
    assert.equal(b.fitScale, Math.min(0.39, 0.88), `${b.id} carries the shared fit factor`);
  }
  // The height a monument is drawn at has to agree with the factor its geometry
  // is placed at, or framing maths aims at a point that does not exist.
  for (const raw of BUILDINGS) {
    const c = byId.get(raw.id);
    assert.ok(
      Math.abs(c.h - raw.h * c.fitScale) < 1e-9,
      `${raw.id} reports the height it actually renders at`,
    );
  }
});

test('a monument is exactly as wide and deep as it is drawn', () => {
  // w was scaled by the kit factor and d by the corridor factor, so every
  // footprint claimed 2.3 times the depth of the building standing on it.
  for (const raw of BUILDINGS) {
    const c = byId.get(raw.id);
    assert.ok(Math.abs(c.w - raw.w * c.fitScale) < 1e-9 && Math.abs(c.d - raw.d * c.fitScale) < 1e-9, raw.id);
  }
});

test('no two compacted monuments overlap in plan', () => {
  // The baths and the stadium used to be excused here because their inflated
  // footprints collided. They are neighbours, not one building: the bath stands
  // between the temple and the stadium.
  const clashes = [];
  for (let i = 0; i < compact.BUILDINGS.length; i++) {
    for (let j = i + 1; j < compact.BUILDINGS.length; j++) {
      const a = compact.BUILDINGS[i];
      const b = compact.BUILDINGS[j];
      if (overlap(bounds(a), bounds(b)) > 0) clashes.push([a.id, b.id].sort().join('|'));
    }
  }
  assert.deepEqual(clashes, [], 'monuments must not be booked into each other');
});

test('the compass is right: north on the map is north in the world', () => {
  // The scene has +y up and +x east, so north is -z (ui.updateCompass reads yaw
  // 0, looking down -z, as "N"). Sources: the theatre-stadium lies in the north
  // of the city with the baths between it and the temple; the macellum and the
  // bouleuterion lie south of the temple; the mosaic bath is in the north-east.
  const north = (id) => -byId.get(id).z;
  assert.ok(north('theatre') > north('stadium'), 'the theatre is north of the stadium');
  assert.ok(north('stadium') > north('greatbath') && north('greatbath') > north('temple'));
  assert.ok(north('macellum') < north('temple') && north('odeon') < north('temple'));
  assert.ok(north('mosaicbath') > north('temple') && byId.get('mosaicbath').x > byId.get('temple').x);
  const south = compact.REGIONS.find((r) => r.name.startsWith('Southern'));
  assert.ok(-south.z < north('temple'), 'the "Southern" district must be reached by walking south');
});

test('the theatre and the stadium read as one complex', () => {
  const theatre = bounds(byId.get('theatre'));
  const stadium = bounds(byId.get('stadium'));
  const gap = stadium.z0 - theatre.z1;
  assert.ok(gap >= 0 && gap < 8, `they share a stage building but stand ${gap.toFixed(0)} units apart`);
});

test('a prop keeps its place beside the monument it belongs to', () => {
  const temple = BUILDINGS.find((b) => b.id === 'temple');
  const placed = compact.LAYOUT.toWorld(temple.x, temple.z - 25);
  const c = byId.get('temple');
  assert.ok(Math.abs(placed.x - c.x) < 1e-9);
  assert.ok(Math.abs(placed.z - (c.z + 25 * c.fitScale)) < 1e-9, 'south of the temple by the temple\'s own scale');
  // Open ground follows the corridor factors.
  assert.deepEqual(compact.LAYOUT.toWorld(-200, -200), { x: -200 * 0.39, z: 200 * 0.88 });
});

test('focal monuments stay separated, which the layout has always promised', () => {
  const temple = byId.get('temple');
  const agora = byId.get('agora');
  assert.ok(
    Math.abs(temple.x - agora.x) > (temple.w + agora.w) / 2,
    'temple and agora keep their documented separation',
  );
});

test('compaction still shrinks the map and keeps the evidence record intact', () => {
  const raw = BUILDINGS;
  const span = (xs) => Math.max(...xs) - Math.min(...xs);
  const source = span(raw.map((b) => b.x));
  const shrunk = span(compact.BUILDINGS.map((b) => b.x));
  assert.ok(shrunk / source <= 0.82, 'the map still fits its play space');
  assert.deepEqual(compact.BUILDINGS.map((b) => b.id), raw.map((b) => b.id));
  assert.ok(compact.BUILDINGS.every((b) => b.evidence?.level), 'evidence survives compaction');
});
