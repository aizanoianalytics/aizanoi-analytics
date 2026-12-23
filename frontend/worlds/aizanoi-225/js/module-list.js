/**
 * Every script and model the scene needs, relative to this file.
 *
 * bootstrap.js fetches the list in parallel before it imports main.js. Two
 * reasons, both about visitors:
 *  - imports are discovered file by file, so on a phone network the browser
 *    waited for four round trips before it even asked for three.js;
 *  - `/worlds/shared/` may be served from a browser cache for days while main.js
 *    is always fresh. After a release the two would not fit together and the
 *    world failed to start until the cache expired.
 *
 * tests/worlds-runtime-delivery.test.mjs checks the list against the real graph.
 */
export const MODULES = [
  './main.js',
  './builders.js',
  './city-data.js',
  '../../shared/assets/builders-common.js',
  '../../shared/assets/materials.js',
  '../../shared/assets/props.js',
  '../../shared/engine/asset-kit.js',
  '../../shared/engine/audio.js',
  '../../shared/engine/batch.js',
  '../../shared/engine/collision.js',
  '../../shared/engine/controls.js',
  '../../shared/engine/environment.js',
  '../../shared/engine/fabric.js',
  '../../shared/engine/framing.js',
  '../../shared/engine/gl-recovery.js',
  '../../shared/engine/intro.js',
  '../../shared/engine/loading-safety.js',
  '../../shared/engine/loop.js',
  '../../shared/engine/particles.js',
  '../../shared/engine/quality.js',
  '../../shared/engine/tour.js',
  '../../shared/engine/ui.js',
  '../../shared/engine/vegetation.js',
  '../../shared/engine/water.js',
  '../../shared/vendor/BufferGeometryUtils.js',
  '../../shared/vendor/GLTFLoader.js',
  '../../shared/vendor/three.core.js',
  '../../shared/vendor/three.module.js',
];
