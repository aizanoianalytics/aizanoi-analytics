/** Loads the surface library. Anything missing is replaced by plain noise so the city can always be drawn. */
import { loadAsset } from '../core/asset.js';
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';
import { arrayTexture, texture } from './shading.js';

const dir = new URL('../../data/tex/', import.meta.url);
export const GROUND = [
  ['asphalt', 4, 88, 88, 90], ['asphalt_old', 2.5, 98, 96, 94], ['walk', 2.5, 150, 142, 136], ['paved', 1.8, 160, 158, 152],
  ['ballast', 1.9, 120, 112, 104], ['turf', 2, 70, 110, 60], ['grass', 2, 96, 116, 62], ['concrete', 4, 150, 148, 142],
  ['apron', 2, 165, 160, 150], ['yard', 2.5, 122, 116, 84], ['rooftile', 2.6, 160, 88, 62], ['roofflat', 3, 140, 140, 138],
  ['marble', 2, 205, 202, 196], ['plaster_detail', 2, 128, 128, 128],
];
export const LAYER = Object.fromEntries(GROUND.map((g, i) => [g[0], i]));

export async function loadTextures(progress = () => {}) {
  const size = /low/.test(G.settings.quality) ? 256 : 512;
  const T = (G.tex = { metres: GROUND.map((g) => g[1]) });
  const index = await loadAsset(new URL('index.json', dir), 'json').catch(() => null);
  const cols = { facade: index?.facadeCols ?? 1, ground: index?.groundCols ?? 1 };
  let n = 0;
  const load = async (name, opts, make) => {
    const t = index
      ? await arrayTexture(new URL(`${name}.webp`, dir), size, opts).catch((e) => (console.warn(e), make()))
      : make();
    progress(++n / 4);
    return t;
  };
  [T.facadeA, T.facadeB, T.groundA, T.groundB] = await Promise.all([
    load('facade_a', { srgb: true, cols: cols.facade, count: 32, pack: true }, () => plainFacade(0)),
    load('facade_b', { cols: cols.facade, count: 32, pack: { split: true } }, () => plainFacade(1)),
    load('ground_a', { srgb: true, cols: cols.ground, count: 14 }, () => plainGround(0)),
    load('ground_b', { cols: cols.ground, count: 14, pack: { split: true } }, () => plainGround(1)),
  ]);
  T.has = !!index;
}

const cache = new Map();
/** A single picture from data/tex by name, or null when it does not exist. */
export function card(name, opts) {
  if (!cache.has(name)) cache.set(name, texture(new URL(`${name}.webp`, dir).href, opts).catch(() => null));
  return cache.get(name);
}

function array(size, n, srgb, fn) {
  const data = new Uint8Array(size * size * 4 * n);
  for (let l = 0; l < n; l++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) data.set(fn(l, x / size, y / size), ((l * size + y) * size + x) * 4);
  const t = new THREE.DataArrayTexture(data, size, size, n);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
function plainGround(kind) {
  const r = seeded(7);
  return array(64, 14, !kind, (l) => {
    if (kind) return [128, 128, 215, 255];
    const k = 0.92 + r() * 0.16;
    return [GROUND[l][2] * k, GROUND[l][3] * k, GROUND[l][4] * k, 128];
  });
}
function plainFacade(kind) {
  const solid = new Set([0, 16, 17, 21, 22, 24]);
  return array(64, 32, !kind, (l, u, v) => {
    const pane = !solid.has(l) && u > 0.28 && u < 0.72 && v > 0.33 && v < 0.8;
    const frame = !solid.has(l) && u > 0.25 && u < 0.75 && v > 0.3 && v < 0.83;
    if (kind) return [128, 128, pane ? 20 : 220, pane ? 255 : 0];
    return pane ? [40, 48, 56, 0] : frame ? [225, 225, 225, 0] : [200, 200, 200, 255];
  });
}
