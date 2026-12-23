/**
 * fabric.js — the connective tissue that makes Aizanoi read as a city rather
 * than a scatter of monuments on a plane.
 *
 * Section 13 of the product brief asks for ground variation, paths, riverbank
 * treatment, bridge approaches, courtyards, street furniture and districts with
 * identifiable character -- and it is explicit that every prop must earn its
 * place by improving composition, navigation, scale readability or atmosphere,
 * with no "AI slop" decoration.
 *
 * Everything here is built from the world's own data (streets, quay, water
 * course, regions, buildings) and from one deterministic hash, so the city is
 * identical on every load and the tests can assert exact placement. Nothing is
 * random at runtime and nothing is placed "because it looks nice".
 */

import * as THREE from '../vendor/three.module.js';

/** Stable 0..1 hash of a string. Same input, same output, every load. */
export function hashUnit(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return ((h & 0x7fffffff) % 100000) / 100000;
}

/** Small deterministic PRNG seeded from a string, for repeatable jitter. */
function seeded(str) {
  let s = Math.floor(hashUnit(str) * 2 ** 31) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 2 ** 31;
  };
}

const GROUND_Y = 0.02;
// Just under the paving and the water, so nothing at y = 0 is coplanar with it.
const GROUND_LEVEL = -0.03;

/**
 * The ground. Inside the walkable bounds it is level: streets, courts, floors
 * and the collision system all stand at y = 0, and terrain that rose through
 * them buried the Penkalas between the two bridges, half the east bank's paving
 * and the visitor's feet. The valley's terraces rise beyond the bounds, where
 * they shape the horizon and can cover nothing.
 */
export function buildGroundRelief(bounds, waterPoints) {
  const width = bounds.maxX - bounds.minX + 220;
  const depth = bounds.maxZ - bounds.minZ + 220;
  const geo = new THREE.PlaneGeometry(width, depth, 72, 72);
  geo.rotateX(-Math.PI / 2);
  geo.translate((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);

  // Average river x, used as the fall-off axis toward the water.
  const riverX = waterPoints.reduce((sum, p) => sum + p.x, 0) / (waterPoints.length || 1);

  const pos = geo.attributes.position;
  // One grid step of margin: a triangle that starts to climb outside the bounds
  // must not reach back over the edge.
  const margin = Math.max(width, depth) / 72;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const outside = Math.max(bounds.minX - x, x - bounds.maxX, bounds.minZ - z, z - bounds.maxZ) - margin;
    const rise = Math.max(0, Math.min(1, outside / 70));
    // Terraces rise away from the river on both sides, with a low sine so the
    // skyline is not perfectly straight. The amplitudes are small on purpose.
    const terrace = Math.tanh((Math.abs(x - riverX) / 200) * 1.6) * 1.9;
    const undulation = (1 + Math.sin(x * 0.021) * Math.cos(z * 0.017)) * 2.2;
    pos.setY(i, GROUND_LEVEL + (terrace + undulation) * rise);
  }
  pos.needsUpdate = true;
  // One soil tile every 22 m, and broad drifts of greener and paler ground over
  // it: the eye finds the repeat of a bare tile from the first hill.
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv.setXY(i, x / 22, z / 22);
    const damp = Math.exp(-(((x - riverX) / 45) ** 2));
    const drift = 0.5 + 0.25 * Math.sin(x * 0.043 + 1.7 * Math.sin(z * 0.021)) + 0.25 * Math.cos(z * 0.051 - x * 0.017);
    const green = Math.min(1, damp * 0.4 + drift * 0.3);
    colors[i * 3] = 1 - green * 0.24;
    colors[i * 3 + 1] = 1 - green * 0.07;
    colors[i * 3 + 2] = 1 - green * 0.30;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** x of the river's west (city) bank at z, interpolated along its course. */
export function westBankX(river, z) {
  const pts = [...river.points].sort((p, q) => p.z - q.z);
  const at = Math.max(pts[0].z, Math.min(pts[pts.length - 1].z, z));
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    if (at <= q.z) return p.x + ((q.x - p.x) * (at - p.z)) / (q.z - p.z) - river.width / 2;
  }
  return pts[pts.length - 1].x - river.width / 2;
}

/**
 * Riverbank treatment. The quay street already exists as a polyline; this gives
 * the river beside it an actual embankment: a stone edge that follows the west
 * bank, with coping, and steps up to it from the street. It used to be one
 * straight line at a fixed offset from the river's average x, which, once the
 * plan was compacted, ran through the macellum and walled the river off.
 *
 * @param {object} river WATERS entry
 * @param {object} quay the quay street, whose extent the embankment shares
 * @param {{scale?: number, isBlocked?: (x:number,z:number)=>boolean}} layout
 */
export function buildRiverbank(scene, river, quay, materials, { scale = 1, isBlocked = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'riverbank';
  if (!quay?.points?.length || !river?.points?.length) return group;
  const bankMat = materials.bank || materials.road;
  const zs = quay.points.map((p) => p[1]);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);

  const segments = Math.max(1, Math.round((z1 - z0) / 6));
  for (let i = 0; i < segments; i++) {
    const za = z0 + ((z1 - z0) * i) / segments;
    const zb = z0 + ((z1 - z0) * (i + 1)) / segments;
    const xa = westBankX(river, za);
    const xb = westBankX(river, zb);
    const x = (xa + xb) / 2;
    const z = (za + zb) / 2;
    if (isBlocked(x, z)) continue;
    const len = Math.hypot(xb - xa, zb - za) + 0.05;
    const yaw = Math.atan2(xb - xa, zb - za);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.2 * scale, 2.45 * scale, len), bankMat);
    wall.name = 'quay-embankment';
    wall.position.set(x, 1.225 * scale, z);
    wall.rotation.y = yaw;
    wall.receiveShadow = true;
    group.add(wall);

    // Coping along the top edge: the course that makes a quay read as built
    // rather than extruded.
    const coping = new THREE.Mesh(new THREE.BoxGeometry(2.6 * scale, 0.35 * scale, len), bankMat);
    coping.name = 'quay-coping';
    coping.position.set(x, 2.45 * scale, z);
    coping.rotation.y = yaw;
    coping.castShadow = true;
    group.add(coping);
  }

  // Five flights from the quay street up to the coping, evenly spaced so they
  // read as a planned riverfront rather than decoration.
  const stepCount = 5;
  for (let s = 0; s < stepCount; s++) {
    const z = z0 + ((z1 - z0) * (s + 0.5)) / stepCount;
    const x = westBankX(river, z);
    if (isBlocked(x, z)) continue;
    for (let i = 0; i < 5; i++) {
      const h = (2.2 - i * 0.42) * scale;
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.5 * scale, h, 7.5 * scale), bankMat);
      step.name = 'quay-step';
      step.position.set(x - (1.85 + i * 1.5) * scale, h / 2, z);
      step.receiveShadow = true;
      group.add(step);
    }
  }

  scene.add(group);
  return group;
}

/**
 * Courtyard paving. Monument footprints get a paved apron with a raised
 * threshold, which is what lets a visitor read a building's plan from outside
 * and gives the eye a flat, legible surface against the varied ground.
 */
export function buildCourtyards(scene, buildings, materials) {
  const group = new THREE.Group();
  group.name = 'courtyard-paving';
  const courtMat = materials.courtyard || materials.road;

  for (const b of buildings) {
    if (b.type === 'river' || b.type === 'road') continue;
    const w = (b.w || 0) + 9;
    const d = (b.d || 0) + 9;
    if (w <= 0 || d <= 0) continue;
    const court = new THREE.Mesh(new THREE.PlaneGeometry(w, d), courtMat);
    court.geometry.rotateX(-Math.PI / 2);
    court.position.set(b.x, GROUND_Y + 0.01, b.z);
    if (b.rot) court.rotation.y = b.rot;
    court.receiveShadow = true;
    court.name = `courtyard-${b.id}`;
    group.add(court);

    // A threshold strip on the street-facing side: a small, deliberate detail
    // that gives each monument an orientation a visitor can read.
    const threshold = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.5, 1.6), courtMat);
    threshold.geometry.rotateX(-Math.PI / 2);
    const away = b.z > 0 ? -1 : 1;
    threshold.position.set(b.x, GROUND_Y + 0.02, b.z + away * (d / 2 + 0.4));
    threshold.receiveShadow = true;
    group.add(threshold);
  }

  scene.add(group);
  return group;
}

/**
 * Street furniture, placed on a real rhythm along the streets: bollards on
 * the quay edge, and lamp posts at the street corners. The spacing is fixed and
 * the jitter is deterministic, so the streets look laid out rather than
 * sprinkled. Nothing is placed off-road.
 */
export function buildStreetFurniture(scene, streets, river, materials, { isBlocked = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'furniture';
  const stoneMat = materials.furniture || materials.road;
  const lampMat = materials.lamp || materials.furniture || materials.road;

  // Lamp posts along the two main streets, at 22-unit intervals.
  for (const street of streets) {
    if (street.id === 'quay') continue;
    const pts = street.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const steps = Math.max(1, Math.floor(len / 22));
      // Offset to the kerb, alternating sides so the street has a rhythm.
      const nx = -dz / len;
      const nz = dx / len;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const side = s % 2 === 0 ? 1 : -1;
        const off = (street.width / 2 + 1.2) * side;
        const x = x0 + dx * t + nx * off;
        const z = z0 + dz * t + nz * off;
        if (isBlocked(x, z)) continue;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 5.2, 6), lampMat);
        post.position.set(x, 2.6, z);
        post.castShadow = true;
        post.name = `lamp-post-${street.id}-${s}`;
        group.add(post);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.8), lampMat);
        head.position.set(x, 5.4, z);
        head.castShadow = true;
        group.add(head);
      }
    }
  }

  // Bollards along the quay edge, facing the river.
  const quay = streets.find((s) => s.id === 'quay');
  if (quay && river) {
    const zs = quay.points.map((p) => p[1]);
    const z0 = Math.min(...zs);
    const z1 = Math.max(...zs);
    const count = 16;
    for (let i = 0; i <= count; i++) {
      const z = z0 + ((z1 - z0) * i) / count;
      const x = westBankX(river, z) - 1.1;
      if (isBlocked(x, z)) continue;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 1.3, 6), stoneMat);
      post.position.set(x, 0.65, z);
      post.castShadow = true;
      post.name = `quay-bollard-${i}`;
      group.add(post);
    }
  }

  scene.add(group);
  return group;
}

/**
 * District character. Each region gets a paving treatment and a marker that
 * identifies it from a distance, so the city is legible as districts rather
 * than as one continuous field. The palette is a small closed set -- the brief
 * forbids uniform procedural noise, and a random colour per tile is exactly
 * that.
 */
const DISTRICT_PAVING = {
  sanctuary: 0xd8cdb4,
  'west-quarter': 0xc9bda4,
  'east-quarter': 0xc4bba6,
  'bath-quarter': 0xcfc7ae,
  spectacle: 0xbfb49c,
  south: 0xd2c7ae
};

export function buildDistrictPaving(scene, regions, bounds, materials) {
  const group = new THREE.Group();
  group.name = 'district-paving';

  for (const region of regions) {
    const color = DISTRICT_PAVING[region.id] ?? 0xc9bda4;
    const mat = materials.district?.clone?.() || materials.road.clone();
    if (mat.color) mat.color.setHex(color);
    mat.transparent = true;
    mat.opacity = 0.34;

    const tile = new THREE.Mesh(new THREE.PlaneGeometry(region.w, region.d), mat);
    tile.geometry.rotateX(-Math.PI / 2);
    tile.position.set(region.x, GROUND_Y + 0.005, region.z);
    tile.receiveShadow = true;
    tile.name = `district-${region.id}`;
    group.add(tile);
  }

  scene.add(group);
  return group;
}
