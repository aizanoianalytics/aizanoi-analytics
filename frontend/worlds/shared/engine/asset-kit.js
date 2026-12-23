/**
 * asset-kit.js — Shared runtime loader for Blender-authored GLB asset kits.
 *
 * Architecture decision (2026-09-16, explicit): an interactive world may ship
 * low-poly studio-authored `.glb` kits under its own `assets/` folder,
 * loaded here through the single vendored Three.js r174 + GLTFLoader stack.
 * No CDN, no second Three copy, no external model dependency: every GLB is
 * authored in-repo (Blender headless scripts) and served as a static file
 * under `/worlds/`, so the service worker runtime-cache contract is unchanged.
 *
 * Usage (world-local main.js):
 *   const kitBase = new URL('./assets/', import.meta.url);
 *   const kit = await loadAssetKit(kitBase, [{ id: 'insula-a', file: 'insula-a.glb' }], onProgress);
 *   const g = kit.place('insula-a', { x, z, yaw, scale });
 *   scene.add(g);
 */

import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

/**
 * Load every kit piece. The pieces are independent, so they are fetched together
 * rather than one round trip after another, and a piece that fails gets one more
 * try. A piece that still fails is reported and left out; only a kit with
 * nothing in it is fatal.
 *
 * `material(name)` may return the library's material for a kit material of that
 * name. The kits carry flat colours only; the library adds the texture, and one
 * material for all pieces is also fewer draw calls once they are batched.
 */
export async function loadAssetKit(baseUrl, entries, onProgress, { material } = {}) {
  const loader = new GLTFLoader();
  const cache = new Map();
  const failures = [];
  const corrected = new Set();
  let done = 0;

  await Promise.all(entries.map(async (entry) => {
    const url = new URL(entry.file, baseUrl).toString();
    try {
      const gltf = await loader.loadAsync(url).catch(() => loader.loadAsync(url));
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const shared = o.material && material?.(o.material.name);
        if (shared) { o.material = shared; return; }
        // The kit palettes were written into the files as display (sRGB) values,
        // while glTF defines them as linear: read as they stand, brick turns pink
        // and every pale stone burns out to the same white.
        if (o.material?.color && !corrected.has(o.material)) {
          corrected.add(o.material);
          o.material.color.convertSRGBToLinear();
        }
      });
      cache.set(entry.id, gltf.scene);
    } catch (error) {
      failures.push(entry.id);
      console.warn(`asset-kit: ${entry.id} could not be loaded:`, error);
    }
    done += 1;
    onProgress?.(done / entries.length, entry.id);
  }));
  if (!cache.size) throw new Error('The 3D models could not be downloaded.');

  function clone(id) {
    const src = cache.get(id);
    if (!src) throw new Error(`asset-kit: unknown asset '${id}'`);
    return src.clone(true);
  }

  function place(id, { x = 0, y = 0, z = 0, yaw = 0, scale = 1 } = {}) {
    const group = new THREE.Group();
    group.userData.assetId = id;
    const model = clone(id);
    group.add(model);
    group.position.set(x, y, z);
    if (yaw) group.rotation.y = yaw;
    if (scale !== 1) group.scale.setScalar(scale);
    return group;
  }

  return {
    failures,
    ids: [...cache.keys()],
    has: (id) => cache.has(id),
    clone,
    place,
  };
}
