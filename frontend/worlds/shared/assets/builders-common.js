/**
 * builders-common.js — Reusable Classical Column Builder
 * Shared Asset Engine · Aizanoi Analytics unified worlds runtime
 */

import * as THREE from '../vendor/three.module.js';
import { getMaterial, applyColumnFluting } from './materials.js';

/**
 * Displaces a cylinder shaft's vertices into true flutes (radial ripple).
 * Geometry-level fluting renders identically on every GPU — bump maps were
 * invisible at SwiftShader/mobile precision. flutes=20 Doric, 24 Ionic/Corinthian.
 * @param {THREE.CylinderGeometry} geo - shaft geometry (mutated in place)
 * @param {number} flutes
 */
function fluteShaftGeometry(geo, flutes) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.sqrt(x * x + z * z);
    if (r < 1e-4) continue;
    const theta = Math.atan2(z, x);
    // Flute profile: semicircular valleys meeting in sharp arrises (the real
    // Doric section). Power curve steepens the valley walls so raking light
    // reads the grooves even in flat/software-lit renderers.
    const phase = (theta * flutes) % (Math.PI * 2);
    const valley = Math.pow(Math.abs(Math.sin(phase / 2)), 1.4);
    const ripple = 1 - 0.09 * valley;
    pos.setX(i, x * ripple);
    pos.setZ(i, z * ripple);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Creates an Ionic column (moulded torus base, slender fluted shaft, volute scroll capital).
 */
export function createIonicColumn(height, radius, material = 'marble') {
  const group = new THREE.Group();
  const mat = getMaterial(material);

  // Base
  const baseGeo = new THREE.CylinderGeometry(radius * 1.3, radius * 1.4, height * 0.05, 24);
  const base = new THREE.Mesh(baseGeo, mat);
  base.position.y = height * 0.025;
  group.add(base);

  // Shaft
  const shaftGeo = new THREE.CylinderGeometry(radius * 0.85, radius, height * 0.88, 56, 3);
  fluteShaftGeometry(shaftGeo, 24);
  const shaft = new THREE.Mesh(shaftGeo, mat);
  applyColumnFluting(shaft, { flutes: 24 });
  shaft.position.y = height * 0.05 + height * 0.44;
  shaft.castShadow = true;
  group.add(shaft);

  // Volute capital — abacus slab + paired scroll tori (the Ionic read at distance)
  const capGeo = new THREE.BoxGeometry(radius * 2.6, height * 0.07, radius * 1.8);
  const cap = new THREE.Mesh(capGeo, mat);
  cap.position.y = height * 0.965;
  group.add(cap);

  // Paired volute scrolls on the facade faces
  const voluteGeo = new THREE.TorusGeometry(radius * 0.32, radius * 0.13, 6, 12);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const volute = new THREE.Mesh(voluteGeo, mat);
      volute.position.set(sx * radius * 0.95, height * 0.90, sz * radius * 0.55);
      group.add(volute);
    }
  }

  return group;
}
