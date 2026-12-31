/**
 * Open-model street, facade, roof, park and yard scenery placed via the instanced LOD Field.
 * The 26 models come from one compact uncompressed GLB and one shared 2048x2048 PBR WebP atlas.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded, dist2, clamp } from '../core/g.js';
import { unglb } from '../gfx/unglb.js';
import { still } from '../gfx/release.js';
import { patch } from '../gfx/shading.js';
import { FADE } from '../gfx/props.js';
import { SURF, along } from './data.js';
import { inCity } from './bounds.js';
import { hedgeKind } from './furniture.js';
import { signBox } from './buildings.js';
import { glazed } from './dressing.js';
import { jutAt } from './streetrules.js';

const MODEL_DIR = new URL('../../data/models/city/', import.meta.url);
const TEX_DIR = new URL('../../data/tex/city/', import.meta.url);
const PI = Math.PI;
const TAU = PI * 2;

const AWNING_COLS = [
  [0.58, 0.08, 0.09],
  [0.08, 0.28, 0.16],
  [0.08, 0.16, 0.36],
  [0.62, 0.28, 0.08],
  [0.44, 0.12, 0.14],
  [0.14, 0.26, 0.30],
  [0.68, 0.50, 0.14],
];
/** Cloth and colour of an awning out of one number: cream stripes, one colour, or stripes of two shades. */
function awning(u) {
  const n = u * AWNING_COLS.length;
  const i = Math.floor(n);
  const kind = n - i < 0.4 ? 'awning_fabric' : n - i < 0.75 ? 'awning_plain' : 'awning_tone';
  return [kind, AWNING_COLS[i]];
}
const CHAIR_COLS = [
  [0.95, 0.94, 0.91],
  [0.92, 0.91, 0.86],
  [0.78, 0.85, 0.92],
  [0.78, 0.88, 0.80],
  [0.90, 0.78, 0.74],
];
const RUBBISH_COLS = [
  [0.84, 0.86, 0.85],
  [0.62, 0.80, 0.68],
  [0.74, 0.80, 0.88],
];
const CAT_COLS = [
  [1.0, 0.95, 0.88],
  [0.82, 0.76, 0.70],
  [0.62, 0.60, 0.58],
  [1.05, 0.92, 0.74],
  [0.45, 0.42, 0.40],
];
const DOG_COLS = [
  [1.0, 0.92, 0.78],
  [0.86, 0.72, 0.56],
  [0.64, 0.54, 0.44],
  [0.96, 0.92, 0.84],
];

/**
 * LOD definitions per model kind: [nearFar, farFar, castNear].
 * Small short-range props use a single LOD (farFar = 0) to stay well within the 40 extra draw-call budget.
 */
export const SCENERY_KINDS = {
  aircon_unit: [48, 125, false],
  satellite_dish: [45, 135, false],
  awning_fabric: [55, 160, false],
  awning_plain: [55, 160, false],
  awning_tone: [55, 160, false],
  awning_canopy: [115, 0, false],
  solar_water_heater: [70, 240, false],
  chimney_brick: [70, 260, false],
  chimney_pipe: [110, 0, false],
  rubbish_container: [55, 150, true],
  trash_can: [85, 0, false],
  park_bench: [55, 135, false],
  picnic_table: [55, 145, true],
  playground_slide: [65, 170, true],
  playground_swings: [65, 170, true],
  outdoor_gym_bars: [115, 0, false],
  street_lamp_park: [60, 175, false],
  bollard_metal: [85, 0, false],
  bollard_concrete: [85, 0, false],
  bus_shelter: [70, 220, true],
  cafe_table_set: [55, 125, false],
  plastic_chair: [85, 0, false],
  hedge_clipped: [60, 170, false],
  cat_tabby: [60, 0, false],
  dog_street: [68, 0, false],
  pigeon: [50, 0, false],
};

/* ---------- compact GLB + atlas loader (no WASM, no eval) ---------- */

const GLTF_TYPED = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};
const GLTF_WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** Parses our uncompressed glTF 2.0 binary GLB into a map of meshName -> THREE.BufferGeometry. */
export function parsePropsGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('scenery: invalid GLB header');
  const jsonLen = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binOff = 28 + jsonLen;

  const readAcc = (idx) => {
    const a = gltf.accessors[idx];
    const bv = gltf.bufferViews[a.bufferView];
    const T = GLTF_TYPED[a.componentType];
    const w = GLTF_WIDTH[a.type];
    const off = binOff + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return { arr: new T(buf, off, a.count * w), w, count: a.count, norm: !!a.normalized };
  };

  const out = {};
  for (const mesh of gltf.meshes ?? []) {
    const prim = mesh.primitives?.[0];
    if (!prim) continue;
    const g = new THREE.BufferGeometry();
    const pos = readAcc(prim.attributes.POSITION);
    const nor = readAcc(prim.attributes.NORMAL);
    const uv = readAcc(prim.attributes.TEXCOORD_0);
    const col = readAcc(prim.attributes.COLOR_0);
    const ext = readAcc(prim.attributes._EXTRA);
    // Convert VEC4 glTF COLOR_0 to VEC3 RGB so Three.js uses USE_COLOR (vec3 vColor).
    let rgb = col.arr;
    if (col.w === 4) {
      rgb = new Uint8Array(col.count * 3);
      for (let i = 0, j = 0; i < col.count; i++, j += 3) {
        const k = i * 4;
        rgb[j] = col.arr[k];
        rgb[j + 1] = col.arr[k + 1];
        rgb[j + 2] = col.arr[k + 2];
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos.arr, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor.arr, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv.arr, 2));
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3, col.norm));
    g.setAttribute('extra', new THREE.BufferAttribute(ext.arr, 2, ext.norm));
    if (prim.indices !== undefined) {
      const ind = readAcc(prim.indices);
      g.setIndex(new THREE.BufferAttribute(ind.arr, 1));
    }
    g.computeBoundingSphere();
    out[mesh.name] = g;
  }
  for (const lod of ['near', 'far']) {
    const g = out[`awning_fabric_${lod}`];
    if (!g) continue;
    out[`awning_plain_${lod}`] = dyed(g, 1);
    out[`awning_tone_${lod}`] = dyed(g, 0.62);
  }
  return out;
}

/** The awning with its cream stripes taking the colour too, `shade` as bright as the others. */
function dyed(from, shade) {
  const g = from.clone();
  const { color, extra } = g.attributes;
  for (let i = 0; i < extra.count; i++) {
    if (extra.getX(i) > 0.9) continue;
    extra.setX(i, 1);
    color.setXYZ(i, shade, shade, shade);
  }
  return g;
}

function makeAtlasTex(srgb) {
  const t = new THREE.Texture();
  t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = /low/.test(G.settings?.quality) ? 2 : 8;
  return t;
}

async function fillAtlasTex(tex, file) {
  const res = await fetch(new URL(file, TEX_DIR));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const blob = await res.blob();
  tex.image = await createImageBitmap(blob);
  tex.needsUpdate = true;
  still.set(tex, { opaque: true });
  return tex;
}

function createSceneryMaterial(colMap, norMap, armMap) {
  const mat = new THREE.MeshStandardMaterial({
    map: colMap,
    normalMap: norMap,
    roughnessMap: armMap,
    metalnessMap: armMap,
    roughness: 1,
    metalness: 1,
    vertexColors: true,
  });
  return patch(mat, {
    key: 'city-scenery-atlas-v1',
    vertex: 'attribute vec2 extra; varying vec2 vScenExtra;',
    fragment: 'varying vec2 vScenExtra; uniform vec4 uClear;',
    vs: {
      '-color_vertex': /* glsl */ `
vColor = vec3(1.);
#ifdef USE_COLOR
  vColor = color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor *= mix(vec3(1.), instanceColor, extra.x);
#endif
vScenExtra = extra;`,
    },
    fs: {
      '-map_fragment': `${FADE}\n#include <map_fragment>`,
      lights_physical_fragment: 'bcAO *= mix(.35, 1., texture2D(roughnessMap, vRoughnessMapUv).r);',
      emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * vScenExtra.y * uLamp.x * 5.5;',
    },
  });
}

/* ---------- spatial guards (roads, buildings, doors, overlap) ---------- */

const ROAD_SURFS = new Set([SURF.asphalt, SURF.service, SURF.rail]);
const WALK_SURFS = new Set([SURF.walk, SURF.paved, SURF.apron, SURF.concrete]);
const OPEN_SURFS = new Set([SURF.walk, SURF.paved, SURF.apron, SURF.concrete, SURF.lawn, SURF.yard]);
/** Old primitive solid refs replaced by scenery.js so placement works before the lead removes them. */
const REPLACED_REFS = new Set([
  'bin', 'bench', 'shelter', 'hedge',
  'clutter_iron', 'clutter_concrete', 'clutter_stool', 'clutter_table',
  'clutter_bowl',
]);

function pointInPoly(pts, n, x, z) {
  let odd = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2];
    const zi = pts[i * 2 + 1];
    const xj = pts[j * 2];
    const zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
}

function distSqToPoly(pts, n, x, z) {
  let best = 1e18;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[i * 2];
    const az = pts[i * 2 + 1];
    const dx = pts[j * 2] - ax;
    const dz = pts[j * 2 + 1] - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1) : 0;
    const ex = x - ax - dx * t;
    const ez = z - az - dz * t;
    const d2 = ex * ex + ez * ez;
    if (d2 < best) best = d2;
  }
  return best;
}

class SpatialGuard {
  constructor(world) {
    this.world = world;
    this.doorGrid = new Map();
    this.frontGrid = new Map();
    this.bldgGrid = new Map();
    this.placedGrid = new Map();
    this.tableGrid = new Map();
    this._sx = 0;
    this._sz = 0;
    this._spad = 0;
    this._spad2 = 0;
    this._sok = true;
    this._checkSeg = (s) => {
      if (!this._sok || REPLACED_REFS.has(s.ref)) return;
      const x = this._sx;
      const z = this._sz;
      const t = clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
      const ex = x - s.ax - t * s.tx;
      const ez = z - s.az - t * s.tz;
      if (ex * ex + ez * ez < this._spad2) this._sok = false;
    };
    this._checkPost = (p) => {
      if (!this._sok || REPLACED_REFS.has(p.ref)) return;
      const rr = this._spad + p.r;
      const dx = this._sx - p.x;
      const dz = this._sz - p.z;
      if (dx * dx + dz * dz < rr * rr) this._sok = false;
    };

    for (const d of world.doors ?? []) {
      const k = this.key(d.x, d.z, 12);
      let list = this.doorGrid.get(k);
      if (!list) this.doorGrid.set(k, (list = []));
      list.push(d.x, d.z);
      const fx = d.x + Math.sin(d.heading) * 0.9;
      const fz = d.z + Math.cos(d.heading) * 0.9;
      const fk = this.key(fx, fz, 12);
      let flist = this.frontGrid.get(fk);
      if (!flist) this.frontGrid.set(fk, (flist = []));
      flist.push(fx, fz);
    }
    // Customers stand 1.2 m in front of a shop.
    for (const s of world.shops ?? []) {
      if (s.shut) continue;
      const x = s.x + Math.sin(s.heading) * 1.2;
      const z = s.z + Math.cos(s.heading) * 1.2;
      const k = this.key(x, z, 12);
      let list = this.frontGrid.get(k);
      if (!list) this.frontGrid.set(k, (list = []));
      list.push(x, z);
    }
    for (const t of world.tables ?? []) {
      const k = this.key(t.x, t.z, 12);
      let list = this.tableGrid.get(k);
      if (!list) this.tableGrid.set(k, (list = []));
      list.push(t.x, t.z);
    }
    for (const b of world.buildings ?? []) {
      if (b.style === 'canopy' || !inCity(b.x, b.z, -20)) continue;
      const i0 = Math.floor((b.x0 - 3) / 30);
      const i1 = Math.floor((b.x1 + 3) / 30);
      const j0 = Math.floor((b.z0 - 3) / 30);
      const j1 = Math.floor((b.z1 + 3) / 30);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const k = i * 4096 + j;
          let list = this.bldgGrid.get(k);
          if (!list) this.bldgGrid.set(k, (list = []));
          list.push(b);
        }
      }
    }
  }

  key(x, z, cell) {
    return Math.floor((x + 8000) / cell) * 4096 + Math.floor((z + 8000) / cell);
  }

  nearDoor(x, z, minDist = 1.2, grid = this.doorGrid) {
    const r2 = minDist * minDist;
    const i0 = Math.floor((x + 8000 - minDist) / 12);
    const i1 = Math.floor((x + 8000 + minDist) / 12);
    const j0 = Math.floor((z + 8000 - minDist) / 12);
    const j1 = Math.floor((z + 8000 + minDist) / 12);
    for (let i = i0; i <= i1; i++) {
      const row = i * 4096;
      for (let j = j0; j <= j1; j++) {
        const list = grid.get(row + j);
        if (!list) continue;
        for (let q = 0; q < list.length; q += 2) {
          const dx = x - list[q];
          const dz = z - list[q + 1];
          if (dx * dx + dz * dz < r2) return true;
        }
      }
    }
    return false;
  }

  nearTable(x, z, minDist = 1.9) {
    if (!this.tableGrid.size) return false;
    const r2 = minDist * minDist;
    const i0 = Math.floor((x + 8000 - minDist) / 12);
    const i1 = Math.floor((x + 8000 + minDist) / 12);
    const j0 = Math.floor((z + 8000 - minDist) / 12);
    const j1 = Math.floor((z + 8000 + minDist) / 12);
    for (let i = i0; i <= i1; i++) {
      const row = i * 4096;
      for (let j = j0; j <= j1; j++) {
        const list = this.tableGrid.get(row + j);
        if (!list) continue;
        for (let q = 0; q < list.length; q += 2) {
          const dx = x - list[q];
          const dz = z - list[q + 1];
          if (dx * dx + dz * dz < r2) return true;
        }
      }
    }
    return false;
  }

  inBuilding(x, z, pad = 0.2) {
    if (this.world.surface(x, z) === SURF.building) return true;
    const list = this.bldgGrid.get(Math.floor(x / 30) * 4096 + Math.floor(z / 30));
    if (!list) return false;
    const pad2 = pad * pad;
    for (let k = 0; k < list.length; k++) {
      const b = list[k];
      if (x < b.x0 - pad || x > b.x1 + pad || z < b.z0 - pad || z > b.z1 + pad) continue;
      if (pointInPoly(b.pts, b.n, x, z)) return true;
      if (pad > 0 && distSqToPoly(b.pts, b.n, x, z) < pad2) return true;
    }
    return false;
  }

  onRoad(x, z) {
    return ROAD_SURFS.has(this.world.surface(x, z));
  }

  ringOffRoad(x, z, r) {
    const w = this.world;
    if (ROAD_SURFS.has(w.surface(x, z))) return false;
    const d = r * 0.70710678;
    for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r], [d, d], [-d, d], [d, -d], [-d, -d]]) {
      const s = w.surface(x + ox, z + oz);
      if (ROAD_SURFS.has(s) || s === SURF.building) return false;
    }
    return true;
  }

  /** Ensures a roadside pavement prop of radius r leaves a >= 0.64 m passable strip for a 0.3 m pedestrian. */
  leavesWalkway(x, z, r) {
    const w = this.world;
    const nr = w.nearestRoad(x, z, (rd) => !rd.bridge && !rd.tunnel && rd.cls !== 'service');
    if (!nr) return true;
    const hw = nr.road.width / 2;
    if (nr.d > hw + 5.5 + r) return true;
    const side = (x - nr.x) * -nr.tz + (z - nr.z) * nr.tx >= 0 ? 1 : -1;
    const nx = -nr.tz * side;
    const nz = nr.tx * side;
    let paveStart = -1;
    let paveEnd = -1;
    for (let d = hw + 0.3; d <= hw + 5.0; d += 0.25) {
      if (WALK_SURFS.has(w.surface(nr.x + nx * d, nr.z + nz * d))) {
        if (paveStart < 0) paveStart = d;
        paveEnd = d;
      } else if (paveStart >= 0) break;
    }
    if (paveStart < 0 || paveEnd - paveStart < 0.7) return true;
    if (nr.d > paveEnd + r + 0.35 || nr.d < paveStart - r - 0.35) return true;
    const minR = r + 0.36;
    const minR2 = minR * minR;
    for (let d = paveStart + 0.2; d <= paveEnd; d += 0.2) {
      const px = nr.x + nx * d;
      const pz = nr.z + nz * d;
      if ((px - x) ** 2 + (pz - z) ** 2 < minR2) continue;
      const y = w.height(px, pz);
      let blocked = false;
      w.solid?.near(px, pz, 1.2, (s) => {
        if (blocked || s.y1 < y + 0.45 || s.y0 > y + 1.7) return;
        const t = clamp((px - s.ax) * s.tx + (pz - s.az) * s.tz, 0, s.L);
        if (Math.hypot(px - s.ax - t * s.tx, pz - s.az - t * s.tz) < 0.34) blocked = true;
      }, (p) => {
        if (blocked || p.y1 < y + 0.45 || p.y0 > y + 1.7) return;
        if (Math.hypot(px - p.x, pz - p.z) < 0.34 + p.r) blocked = true;
      });
      if (!blocked) return true;
    }
    return false;
  }

  /** Checks footprint center and ring points against road, buildings, doors, solid obstacles and placed props. */
  groundClear(x, z, r, { allow = OPEN_SURFS, doorPad = 1.35, bldgPad = 0.25, solidPad = r, checkRing = true } = {}) {
    if (!inCity(x, z, 12)) return false;
    if (!allow.has(this.world.surface(x, z))) return false;
    if (this.nearDoor(x, z, doorPad)) return false;
    if (this.nearDoor(x, z, Math.max(r, 0.25) + 1.06, this.frontGrid)) return false;
    if (this.inBuilding(x, z, bldgPad)) return false;

    if (checkRing && r > 0.22) {
      const sampleR = Math.max(r * 0.85, 0.25);
      const d = sampleR * 0.70710678;
      const w = this.world;
      const s0 = w.surface(x + sampleR, z);
      const s1 = w.surface(x - sampleR, z);
      const s2 = w.surface(x, z + sampleR);
      const s3 = w.surface(x, z - sampleR);
      if (ROAD_SURFS.has(s0) || s0 === SURF.building || ROAD_SURFS.has(s1) || s1 === SURF.building || ROAD_SURFS.has(s2) || s2 === SURF.building || ROAD_SURFS.has(s3) || s3 === SURF.building) return false;
      const s4 = w.surface(x + d, z + d);
      const s5 = w.surface(x - d, z + d);
      const s6 = w.surface(x + d, z - d);
      const s7 = w.surface(x - d, z - d);
      if (ROAD_SURFS.has(s4) || s4 === SURF.building || ROAD_SURFS.has(s5) || s5 === SURF.building || ROAD_SURFS.has(s6) || s6 === SURF.building || ROAD_SURFS.has(s7) || s7 === SURF.building) return false;
    }

    if (solidPad > 0 && this.world.solid) {
      if (this.world.stoopAt?.(x, z, solidPad)) return false;
      this._sx = x;
      this._sz = z;
      this._spad = solidPad;
      this._spad2 = solidPad * solidPad;
      this._sok = true;
      this.world.solid.near(x, z, solidPad + 0.8, this._checkSeg, this._checkPost);
      if (!this._sok) return false;
    }

    return this.propClear(x, z, r);
  }

  propClear(x, z, r) {
    const pad = r + 3.6;
    const i0 = Math.floor((x + 8000 - pad) / 12);
    const i1 = Math.floor((x + 8000 + pad) / 12);
    const j0 = Math.floor((z + 8000 - pad) / 12);
    const j1 = Math.floor((z + 8000 + pad) / 12);
    for (let i = i0; i <= i1; i++) {
      const row = i * 4096;
      for (let j = j0; j <= j1; j++) {
        const list = this.placedGrid.get(row + j);
        if (!list) continue;
        for (let q = 0; q < list.length; q += 3) {
          const dx = x - list[q];
          const dz = z - list[q + 1];
          const rr = r + list[q + 2];
          if (dx * dx + dz * dz < rr * rr) return false;
        }
      }
    }
    return true;
  }

  markProp(x, z, r) {
    const k = this.key(x, z, 12);
    let list = this.placedGrid.get(k);
    if (!list) this.placedGrid.set(k, (list = []));
    list.push(x, z, r);
  }
}

/* ---------- placement helpers ---------- */

/** How far the wall beside a balcony steps out, to its right (side > 0) or left. */
const jutBeside = (p, side) => jutAt(p.runs, p.k + (side > 0 ? 1 : -1));

function besideRoad(world, road, s, d, side = 1) {
  const [x0, z0, tx, tz] = along(road, s);
  for (const more of [0, 0.65, 1.35]) {
    const x = x0 - tz * (d + more) * side;
    const z = z0 + tx * (d + more) * side;
    if (OPEN_SURFS.has(world.surface(x, z))) {
      return { x, z, y: world.height(x, z), heading: Math.atan2(tz * side, -tx * side), tx, tz };
    }
  }
  return null;
}

/** Fallback stop list matching dressing.js when buildScenery runs standalone (e.g. Node tests). */
function computeStops(world, rng) {
  const out = [];
  for (const road of world.roads ?? []) {
    if (!['primary', 'secondary', 'tertiary'].includes(road.cls) || road.round || road.link || road.bridge || road.tunnel || road.length < 60) continue;
    for (const side of road.oneway ? [1] : [1, -1]) {
      const s = road.length * (0.35 + 0.3 * rng());
      const [x, z] = along(road, s);
      if (!inCity(x, z, 50)) continue;
      if (out.some((q) => dist2(q.x, q.z, x, z) < (Math.abs(q.side - side) || q.road.name !== road.name ? 60 : 270) ** 2)) continue;
      const p = besideRoad(world, road, s, road.width / 2 + 1.5, side);
      if (p) out.push({ ...p, road, s, side });
    }
  }
  return out;
}

function buildingAxis(b) {
  let best = 0;
  let turn = 0;
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const dx = b.pts[j * 2] - b.pts[i * 2];
    const dz = b.pts[j * 2 + 1] - b.pts[i * 2 + 1];
    const L = Math.hypot(dx, dz);
    if (L > best) [best, turn] = [L, Math.atan2(dx, dz)];
  }
  return turn;
}

/**
 * Deterministic placement of all 28 scenery kinds across the city.
 * Returns { counts, items } where `items` logs every placed instance for verification tests.
 */
export function placeScenery(world, field, rng = seeded(2026), { record = false, guard: extGuard = null } = {}) {
  const guard = extGuard ?? new SpatialGuard(world);
  // Each part goes on with dice of its own, from where the common ones lay: a change in one leaves the others alone.
  const next = (skip) => (rng = seeded(2026, skip));
  const counts = Object.fromEntries(Object.keys(SCENERY_KINDS).map((k) => [k, 0]));
  const items = record ? [] : null;
  let total = 0;

  const emit = (kind, x, y, z, heading, sx = 1, sy = sx, sz = sx, color = null, zone = 'ground') => {
    const handle = field.add(`scenery_${kind}`, x, y, z, heading, sx, sy, sz, color);
    counts[kind]++;
    total++;
    if (items) items.push({ kind, x, y, z, heading, zone });
    return handle;
  };

  const emitGround = (kind, x, z, heading, { sx = 1, sy = sx, sz = sx, color = null, r = 0.5, postR = 0, postH = 1.5, markR = r } = {}) => {
    const y = world.height(x, z);
    const handle = emit(kind, x, y, z, heading, sx, sy, sz, color, 'ground');
    guard.markProp(x, z, markR);
    if (postR > 0 && world.solid) {
      world.solid.addPost(x, z, postR, y - 0.5, y + postH, `scenery_${kind}`, handle);
    }
    return { y, handle };
  };

  /* 1. Facades: air conditioners (~1/3 of flats), satellite dishes (mostly older blocks), awnings. */
  const OLD_STYLES = new Set(['coop', 'apart', 'house']);
  const RES_STYLES = new Set(['coop', 'apart', 'newapart', 'house']);
  const balconyBldgs = new Set();

  for (const p of world.facades?.balconies ?? []) {
    const { b, heading: a, y } = p;
    if (!inCity(p.x, p.z, 15)) continue;
    balconyBldgs.add(b.id);
    const older = OLD_STYLES.has(b.style);
    // Air conditioner outdoor unit beside ~15% of balcony bays (~2.68 balconies/flat -> about a third of flats).
    const doAc = RES_STYLES.has(b.style) && rng() < 0.15;
    const isOpen = !glazed(p);
    const dishChance = b.style === 'coop' ? 0.08 : b.style === 'house' ? 0.08 : b.style === 'apart' ? 0.05 : 0.005;
    const doDish = isOpen && rng() < dishChance;
    const doAwn = isOpen && older && rng() < 0.032;
    if (!doAc && !doDish && !doAwn) continue;

    const fx = Math.sin(a);
    const fz = Math.cos(a);
    if (doAc) {
      const side = (rng() < 0.5 ? -1 : 1) * (p.w * 0.5 + 0.56);
      const ax = p.x + fz * side + fx * 0.06;
      const az = p.z - fx * side + fz * 0.06;
      if (!guard.onRoad(ax, az) && pointInPoly(b.pts, b.n, ax + (fz * Math.sign(side)) * 0.45 - fx * 0.25, az - (fx * Math.sign(side)) * 0.45 - fz * 0.25) && world.surface(ax + fx * 0.5, az + fz * 0.5) !== SURF.building && !guard.nearDoor(ax, az, 1.15)) {
        const out = jutBeside(p, side);
        emit('aircon_unit', ax + fx * out, y + 1.42, az + fz * out, a, 1, 1, 1, null, 'facade');
      }
    }
    if (doDish) {
      const side = (rng() < 0.5 ? -1 : 1) * Math.max(0.25, p.w * 0.5 - 0.28);
      const dx = p.x + fz * side + fx * 1.08;
      const dz = p.z - fx * side + fz * 1.08;
      if (!guard.onRoad(dx, dz) && world.surface(dx, dz) !== SURF.building && !guard.nearDoor(dx, dz, 1.15)) {
        const turksat = 0.56 + (rng() - 0.5) * 0.18;
        emit('satellite_dish', dx, y + 0.92, dz, turksat, 0.95, 0.95, 0.95, null, 'facade');
      }
    }
    if (doAwn) {
      const tx = p.x + fx * 0.06;
      const tz = p.z + fz * 0.06;
      if (!guard.onRoad(tx, tz) && world.surface(tx + fx * 1.0, tz + fz * 1.0) !== SURF.building && !guard.nearDoor(tx, tz, 1.15)) {
        const [cloth, col] = awning(rng());
        const sx = clamp((p.w * 0.92) / 3.4, 0.55, 1.25);
        emit(cloth, tx, y + 2.05, tz, a, sx, 1, 1, col, 'facade');
      }
    }
  }

  // Air conditioners on residential/commercial walls without balconies (~1/3 of flats without balconies).
  next(988397);
  for (const w of world.facades?.walls ?? []) {
    const b = w.b;
    if (balconyBldgs.has(b.id)) continue;
    if (!RES_STYLES.has(b.style) && b.style !== 'commercial') continue;
    if (w.blind || w.L < 4.5 || b.levels < 2 || w.v1 <= 1.2 || !inCity(b.x, b.z, 15)) continue;
    const bays = Math.max(1, w.bays);
    const heading = Math.atan2(w.nx, w.nz);
    const step = Math.max(3, Math.round(bays / 2));
    for (let row = 1; row < b.levels; row++) {
      const y = b.floor + b.ground + b.storey * (row - 1) + 1.35;
      if (y < w.y0 + 0.5 || y > w.y1 - 0.8) continue;
      for (let k = 0; k < bays; k += step) {
        if (rng() >= 0.30) continue;
        const t = (k + 0.35 + rng() * 0.3) / bays;
        const out = 0.06 + jutAt(w.runs, t * bays);
        const ax = w.ax + (w.bx - w.ax) * t + w.nx * out;
        const az = w.az + (w.bz - w.az) * t + w.nz * out;
        if (guard.onRoad(ax, az) || world.surface(ax + w.nx * 0.6, az + w.nz * 0.6) === SURF.building || guard.nearDoor(ax, az, 1.15)) continue;
        emit('aircon_unit', ax, y, az, heading, 1, 1, 1, null, 'facade');
      }
    }
  }

  /* 2. Roofs: solar water heaters, brick chimneys, flue pipes & rooftop dishes on older blocks. */
  next(1008114);
  for (const b of world.buildings ?? []) {
    if (b.own || !inCity(b.x, b.z, 15)) continue;
    if (!['coop', 'apart', 'house', 'school'].includes(b.style)) continue;
    const older = OLD_STYLES.has(b.style);
    const area = (b.x1 - b.x0) * (b.z1 - b.z0) * 0.62;
    const turn = buildingAxis(b);
    const roofUsed = [];

    const roofSpot = (minWall, minGap) => {
      const minW2 = minWall * minWall;
      const minG2 = minGap * minGap;
      for (let tries = 0; tries < 14; tries++) {
        const x = b.x0 + (b.x1 - b.x0) * rng();
        const z = b.z0 + (b.z1 - b.z0) * rng();
        if (!pointInPoly(b.pts, b.n, x, z)) continue;
        const d2 = distSqToPoly(b.pts, b.n, x, z);
        if (d2 < minW2) continue;
        let close = false;
        for (let q = 0; q < roofUsed.length; q += 2) {
          const dx = x - roofUsed[q];
          const dz = z - roofUsed[q + 1];
          if (dx * dx + dz * dz < minG2) {
            close = true;
            break;
          }
        }
        if (close || guard.nearDoor(x, z, 1.1)) continue;
        const y = b.top + (b.roof ? 0.42 * (Math.sqrt(d2) + 0.55) : 0);
        // Skip roof spots hidden inside a taller overlapping building polygon.
        const overlap = guard.bldgGrid.get(Math.floor(x / 30) * 4096 + Math.floor(z / 30));
        if (overlap?.some((o) => o !== b && o.top > y + 0.4 && x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1 && pointInPoly(o.pts, o.n, x, z))) {
          continue;
        }
        roofUsed.push(x, z);
        return { x, y, z };
      }
      return null;
    };

    // Brick masonry chimneys on hip roofs and flat roofs.
    const chimCount = area > 260 ? 2 : 1;
    for (let i = 0; i < chimCount; i++) {
      const p = roofSpot(b.roof ? 1.5 : 1.1, 2.4);
      // Sunk past the lead flashing, toned to warm Bursa clay brick / weathered plaster.
      const clay = 0.78 + rng() * 0.2;
      if (p) emit('chimney_brick', p.x, p.y - (b.roof ? 0.62 : 0.3), p.z, turn, 1, 1, 1, [clay * 0.96, clay * 0.84, clay * 0.74], 'roof');
    }

    // Metal flue pipe on older residential roofs.
    if (older && rng() < 0.38) {
      const p = roofSpot(1.4, 1.8);
      if (p) emit('chimney_pipe', p.x, p.y - (b.roof ? 0.16 : 0.02), p.z, turn, 1, 1, 1, null, 'roof');
    }

    // Thermosiphon solar water heaters on hip roofs and flat roofs of older blocks.
    if (older && rng() < 0.58) {
      const nSolar = Math.min(2, 1 + Math.floor(rng() * Math.max(1, Math.ceil(area / 180))));
      for (let i = 0; i < nSolar; i++) {
        const p = roofSpot(b.roof ? 2.1 : 1.7, 2.5);
        if (p) {
          const south = (rng() - 0.5) * 0.2;
          emit('solar_water_heater', p.x, p.y - (b.roof ? 0.22 : 0.02), p.z, south, 1, 1, 1, null, 'roof');
        }
      }
    }

    // Rooftop satellite dishes on older blocks (facing SE toward Turksat).
    if (older) {
      const nDish = Math.floor(rng() * Math.min(3, b.levels));
      for (let i = 0; i < nDish; i++) {
        const p = roofSpot(1.0, 1.4);
        if (p) {
          const turksat = 0.58 + (rng() - 0.5) * 0.18;
          emit('satellite_dish', p.x, p.y - (b.roof ? 0.06 : 0), p.z, turksat, 1.05, 1.05, 1.05, null, 'roof');
        }
      }
    }
  }

  /* 3. Bus shelters at the stops the world already knows. */
  const stops = world.stops?.length ? world.stops : computeStops(world, seeded(2013));
  for (const st of stops) {
    if (st.shelter === false) continue;
    const fx = Math.sin(st.heading);
    const fz = Math.cos(st.heading);
    const sx = fz;
    const sz = -fx;
    let placed = false;
    for (const [df, ds] of [[0, 0], [-0.45, 0], [0, 1.2], [0, -1.2], [-0.7, 1.0], [-0.7, -1.0]]) {
      const x = st.x + fx * df + sx * ds;
      const z = st.z + fz * df + sz * ds;
      // Check shelter footprint (3.85m along kerb, 1.63m deep) stays completely off road, buildings, doors, trees & shop fronts.
      if (world.facades?.hides?.(x, z, 8.5, 1.8)) continue;
      if (!guard.groundClear(x, z, 0.95, { doorPad: 1.5, bldgPad: 0.4, solidPad: 1.05 })) continue;
      if (!guard.leavesWalkway(x, z, 0.85)) continue;
      const endsOk = [-1.75, 1.75].every((e) => {
        const ex = x + sx * e;
        const ez = z + sz * e;
        return !guard.onRoad(ex, ez) && !guard.inBuilding(ex, ez, 0.15) && !guard.nearDoor(ex, ez, 1.25) && !guard.nearDoor(ex, ez, 1.25, guard.frontGrid);
      });
      const frontOk = [-1.5, 0, 1.5].every((e) => !guard.onRoad(x + sx * e + fx * 0.72, z + sz * e + fz * 0.72));
      if (!endsOk || !frontOk) continue;
      const { y } = emitGround('bus_shelter', x, z, st.heading, { r: 1.8, markR: 2.0 });
      if (world.solid) {
        const bx = x - fx * 0.68;
        const bz = z - fz * 0.68;
        world.solid.addSeg(bx - sx * 1.9, bz - sz * 1.9, bx + sx * 1.9, bz + sz * 1.9, y - 0.5, y + 2.55, 'scenery_shelter');
        world.solid.addPost(x + sx * 1.82, z + sz * 1.82, 0.35, y - 0.5, y + 2.55, 'scenery_shelter');
        world.solid.addPost(x - sx * 1.82, z - sz * 1.82, 0.35, y - 0.5, y + 2.55, 'scenery_shelter');
      }
      placed = true;
      break;
    }
    if (!placed) continue;
  }

  /* 4. Rubbish containers in pairs at kerbs. */
  next(1513644);
  const binSpots = world.bins ?? [];
  for (let i = 0; i < binSpots.length; i++) {
    const [bx, bz, a] = binSpots[i];
    if (!inCity(bx, bz, 15)) continue;
    const tx = Math.cos(a);
    const tz = -Math.sin(a);
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    const pairCol = RUBBISH_COLS[Math.floor(rng() * RUBBISH_COLS.length)];
    // Try placing a neat pair centered around the kerb bin spot (or shifted slightly back from road).
    let placedPair = false;
    for (const back of [0, -0.45, -0.85]) {
      const p1x = bx + tx * -1.04 + fx * back;
      const p1z = bz + tz * -1.04 + fz * back;
      const p2x = bx + tx * 1.04 + fx * back;
      const p2z = bz + tz * 1.04 + fz * back;
      const ok1 = !world.facades?.hides?.(p1x, p1z, 5.5, 0.8) && guard.ringOffRoad(p1x, p1z, 0.82) && guard.groundClear(p1x, p1z, 0.72, { doorPad: 1.45, bldgPad: 0.35, solidPad: 0.45 }) && guard.leavesWalkway(p1x, p1z, 0.72);
      const ok2 = !world.facades?.hides?.(p2x, p2z, 5.5, 0.8) && guard.ringOffRoad(p2x, p2z, 0.82) && guard.groundClear(p2x, p2z, 0.72, { doorPad: 1.45, bldgPad: 0.35, solidPad: 0.45 }) && guard.leavesWalkway(p2x, p2z, 0.72);
      if (ok1 && ok2) {
        emitGround('rubbish_container', p1x, p1z, a, { color: pairCol, r: 0.85, postR: 0.72, postH: 1.35, markR: 0.92 });
        emitGround('rubbish_container', p2x, p2z, a, { color: pairCol, r: 0.85, postR: 0.72, postH: 1.35, markR: 0.92 });
        placedPair = true;
        break;
      }
    }
    if (!placedPair) {
      // Fallback: try shifting pair along kerb to one side.
      for (const dir of [1, -1]) {
        const p1x = bx + tx * (0.4 * dir);
        const p1z = bz + tz * (0.4 * dir);
        const p2x = bx + tx * (2.48 * dir);
        const p2z = bz + tz * (2.48 * dir);
        if (
          guard.ringOffRoad(p1x, p1z, 0.82) &&
          guard.ringOffRoad(p2x, p2z, 0.82) &&
          guard.groundClear(p1x, p1z, 0.72, { doorPad: 1.45, bldgPad: 0.35, solidPad: 0.45 }) &&
          guard.groundClear(p2x, p2z, 0.72, { doorPad: 1.45, bldgPad: 0.35, solidPad: 0.45 }) &&
          guard.leavesWalkway(p1x, p1z, 0.72) &&
          guard.leavesWalkway(p2x, p2z, 0.72)
        ) {
          emitGround('rubbish_container', p1x, p1z, a, { color: pairCol, r: 0.85, postR: 0.72, postH: 1.35, markR: 0.92 });
          emitGround('rubbish_container', p2x, p2z, a, { color: pairCol, r: 0.85, postR: 0.72, postH: 1.35, markR: 0.92 });
          break;
        }
      }
    }
  }

  /* 5. Shops: awnings, bollards, bins, café sets and plastic chairs. */
  next(1514828);
  const FOOD_SHOPS = new Set(['grocer', 'greengrocer', 'bakery', 'butcher', 'patisserie', 'cafe', 'tea', 'florist', 'kebab', 'pide']);
  const CAFE_SHOPS = new Set(['cafe', 'tea', 'patisserie', 'kebab', 'pide']);

  for (const s of world.shops ?? []) {
    if (s.shut || !inCity(s.x, s.z, 15)) continue;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const sx = fz;
    const sz = -fx;
    const on = (side, out) => [s.x + sx * side + fx * out, s.z + sz * side + fz * out];

    // Shopfront awnings (fabric scalloped or steel ribbed canopy).
    const awnChance = FOOD_SHOPS.has(s.type) ? 0.52 : 0.12;
    if (rng() < awnChance && s.top - s.y > 2.95) {
      const [ax, az] = on(0, 0.06);
      const frontClear = !guard.inBuilding(ax + fx * 1.2, az + fz * 1.2, 0) && !guard.onRoad(ax, az) && !guard.nearDoor(ax, az, 1.15);
      if (frontClear) {
        const sign = signBox(s);
        const under = sign.y - sign.h / 2 - 0.02;
        const useCanopy = s.w >= 4.2 && rng() < 0.38;
        if (useCanopy) {
          const scX = clamp((s.w * 0.9) / 3.8, 0.7, 1.3);
          if (under - s.y > 2.35) emit('awning_canopy', ax, under - 0.39, az, s.heading, scX, 1, 1, null, 'facade');
        } else {
          const [cloth, col] = awning(rng());
          const scX = clamp((s.w * 0.9) / 3.4, 0.65, 1.35);
          if (under - s.y > 2.55) emit(cloth, ax, under - 0.63, az, s.heading, scX, 0.85, 1, col, 'facade');
        }
      }
    }

    // Measure unobstructed pavement depth directly in front of the shop (starting past 1m rasterized wall pixel).
    let paveDepth = 0;
    for (let d = 1.1; d <= 5.6; d += 0.5) {
      if (!OPEN_SURFS.has(world.surface(s.x + fx * d, s.z + fz * d))) break;
      paveDepth = d;
    }

    // Café table sets and white plastic chairs before cafés and tea houses.
    if (CAFE_SHOPS.has(s.type) && paveDepth >= 2.6) {
      const isTea = s.type === 'tea';
      const setCount = Math.min(3, Math.max(1, Math.floor(s.w / 2.2)));
      for (let i = 0; i < setCount; i++) {
        let side = -s.w * 0.5 + (s.w * (i + 0.5)) / setCount;
        if (Math.abs(side) < 1.65) side = (side || (rng() < 0.5 ? -1 : 1)) < 0 ? -1.65 : 1.65;
        if (Math.abs(side) > s.w * 0.5 + 0.2) continue;
        const [cx, cz] = on(side, 1.45);
        if (guard.nearTable(cx, cz, 1.9)) continue;
        if (!guard.groundClear(cx, cz, 0.55, { allow: OPEN_SURFS, doorPad: 1.3, bldgPad: 0.35, solidPad: 0.48 })) continue;
        // Leave >= 1.1m walking corridor past the seating.
        const [walkX, walkZ] = on(side, 2.55);
        if (guard.onRoad(walkX, walkZ) || guard.inBuilding(walkX, walkZ, 0.05)) continue;

        if (!isTea || rng() < 0.38) {
          const yaw = s.heading + PI * 0.5 + (rng() - 0.5) * 0.25;
          if (guard.ringOffRoad(cx, cz, 0.62) && guard.leavesWalkway(cx, cz, 0.52)) {
            emitGround('cafe_table_set', cx, cz, yaw, { r: 0.7, postR: 0.52, postH: 0.8, markR: 0.82 });
          }
        } else {
          // Classic Turkish tea house plastic monobloc chair cluster.
          const chairCol = CHAIR_COLS[Math.floor(rng() * CHAIR_COLS.length)];
          const offsets = [[-0.44, -0.05, 0.45], [0.44, -0.02, -0.5], [0.02, 0.46, PI + (rng() - 0.5) * 0.3]];
          for (const [os, ofw, rot] of offsets) {
            const px = cx + sx * os + fx * ofw;
            const pz = cz + sz * os + fz * ofw;
            if (guard.ringOffRoad(px, pz, 0.32) && guard.groundClear(px, pz, 0.28, { allow: OPEN_SURFS, doorPad: 1.25, bldgPad: 0.25, solidPad: 0.26 }) && guard.leavesWalkway(px, pz, 0.22)) {
              emitGround('plastic_chair', px, pz, s.heading + rot, { color: chairCol, r: 0.28, postR: 0.22, postH: 0.85, markR: 0.32 });
            }
          }
        }
      }
    } else if (['bakery', 'barber', 'grocer', 'greengrocer', 'estate', 'tailor'].includes(s.type) && paveDepth >= 2.1 && rng() < 0.36) {
      // One or two plastic chairs outside a neighbourhood corner shop / barber.
      const side = (rng() < 0.5 ? -1 : 1) * Math.max(0.55, s.w * 0.36);
      const [px, pz] = on(side, 1.15);
      if (guard.groundClear(px, pz, 0.3, { allow: OPEN_SURFS, doorPad: 1.3, bldgPad: 0.28, solidPad: 0.28 })) {
        const chairCol = CHAIR_COLS[Math.floor(rng() * CHAIR_COLS.length)];
        const chairYaw = s.heading + (rng() - 0.5) * 0.5;
        if (guard.ringOffRoad(px, pz, 0.32) && guard.leavesWalkway(px, pz, 0.22)) {
          emitGround('plastic_chair', px, pz, chairYaw, { color: chairCol, r: 0.28, postR: 0.22, postH: 0.85, markR: 0.34 });
        }
      }
    }

    // Street trash can tucked neatly beside ~30% of open shops.
    if (rng() < 0.30 && paveDepth >= 1.6) {
      const side = (rng() < 0.5 ? -1 : 1) * (s.w * 0.44);
      const [bx, bz] = on(side, 1.12);
      if (guard.ringOffRoad(bx, bz, 0.38) && guard.groundClear(bx, bz, 0.34, { allow: OPEN_SURFS, doorPad: 1.35, bldgPad: 0.25, solidPad: 0.32 }) && guard.leavesWalkway(bx, bz, 0.28)) {
        emitGround('trash_can', bx, bz, s.heading, { r: 0.34, postR: 0.28, postH: 0.9, markR: 0.45 });
      }
    }

    // Metal or concrete bollards along the kerb edge before shops (only when pavement is wide enough).
    if (paveDepth >= 2.1 && rng() < 0.48) {
      const kerbD = paveDepth - 0.3;
      const kind = rng() < 0.58 ? 'bollard_metal' : 'bollard_concrete';
      const nBol = Math.min(3, Math.max(2, Math.floor(s.w / 1.9)));
      for (let i = 0; i < nBol; i++) {
        const side = -s.w * 0.42 + (nBol > 1 ? (s.w * 0.84 * i) / (nBol - 1) : 0);
        const [bx, bz] = on(side, kerbD);
        if (guard.onRoad(bx + fx * 0.25, bz + fz * 0.25) || !guard.ringOffRoad(bx, bz, 0.26)) continue;
        if (!guard.groundClear(bx, bz, 0.22, { allow: OPEN_SURFS, doorPad: 1.4, bldgPad: 0.35, solidPad: 0.3 })) continue;
        if (!guard.leavesWalkway(bx, bz, 0.14)) continue;
        emitGround(kind, bx, bz, s.heading, { r: 0.2, postR: 0.14, postH: 0.85, markR: 0.55 });
      }
    }
  }

  /* 6. Parks & Playgrounds: benches, picnic tables, slide, swings, outdoor gym, park lamps. */
  next(1539205);
  const parks = (world.pois ?? []).filter((p) => /leisure=park/i.test(p[1])).map((p) => ({ name: p[0], x: p[2], z: p[3] }));
  const isNearPark = (x, z, r = 68) => parks.some((pk) => dist2(x, z, pk.x, pk.z) < r * r);

  // 6a. Playgrounds from OSM areas (22 mapped playgrounds).
  const playgroundCenters = [];
  for (const area of (world.areas ?? []).filter((a) => a[0] === 'playground')) {
    const pts = area[3];
    if (!pts?.length) continue;
    let cx = 0;
    let cz = 0;
    const n = Math.floor(pts.length / 2);
    for (let i = 0; i < n; i++) {
      cx += pts[i * 2];
      cz += pts[i * 2 + 1];
    }
    cx /= n;
    cz /= n;
    if (!inCity(cx, cz, 15)) continue;
    playgroundCenters.push([cx, cz]);

    // Slide tower near playground center.
    let slidePos = null;
    for (let tries = 0; tries < 16; tries++) {
      const rad = tries === 0 ? 0 : 1.5 + rng() * 6.5;
      const ang = rng() * TAU;
      const x = cx + Math.cos(ang) * rad;
      const z = cz + Math.sin(ang) * rad;
      if (guard.groundClear(x, z, 2.0, { doorPad: 1.8, bldgPad: 1.2, solidPad: 1.6 })) {
        emitGround('playground_slide', x, z, rng() * TAU, { r: 2.0, postR: 1.45, postH: 3.4, markR: 2.4 });
        slidePos = [x, z];
        break;
      }
    }

    // Swing set + seesaw beside the slide.
    for (let tries = 0; tries < 22; tries++) {
      const ang = rng() * TAU;
      const rad = 5.5 + rng() * 7.5;
      const x = (slidePos ? slidePos[0] : cx) + Math.cos(ang) * rad;
      const z = (slidePos ? slidePos[1] : cz) + Math.sin(ang) * rad;
      if (!guard.groundClear(x, z, 2.8, { doorPad: 2.0, bldgPad: 1.5, solidPad: 2.2 })) continue;
      const yaw = rng() * TAU;
      const sx = Math.cos(yaw);
      const sz = -Math.sin(yaw);
      const endsOk = [-3.1, 3.1].every((e) => {
        const ex = x + sx * e;
        const ez = z + sz * e;
        const sf = world.surface(ex, ez);
        return (sf === SURF.lawn || sf === SURF.yard) && !guard.inBuilding(ex, ez, 0.5);
      });
      if (!endsOk) continue;
      const { y } = emitGround('playground_swings', x, z, yaw, { r: 3.0, markR: 3.3 });
      if (world.solid) {
        world.solid.addPost(x - sx * 1.9, z - sz * 1.9, 1.0, y - 0.5, y + 2.4, 'scenery_swings');
        world.solid.addPost(x + sx * 1.9, z + sz * 1.9, 1.0, y - 0.5, y + 2.4, 'scenery_swings');
      }
      break;
    }
  }

  // 6b. Park benches at mapped bench locations (prioritising parks and paved promenades).
  for (const [bx, bz, ba] of world.benches ?? []) {
    if (!inCity(bx, bz, 15)) continue;
    if (!guard.groundClear(bx, bz, 0.62, { doorPad: 1.4, bldgPad: 0.35, solidPad: 0.45 })) continue;
    const { y } = emitGround('park_bench', bx, bz, ba, { sx: 1.32, sy: 0.7, sz: 1.05, r: 0.65, postR: 0.55, postH: 0.9, markR: 0.9 });
    (world.seats ??= []).push({ x: bx - Math.sin(ba) * 0.1, y, z: bz - Math.cos(ba) * 0.1, heading: ba, gap: 0.35, open: true });
  }

  // 6c. Full park furnishing across all 45 Nilufer parks: picnic tables, benches, outdoor gym, park lamps, extra playgrounds.
  next(1539647);
  const PARK_SURFS = new Set([SURF.lawn, SURF.yard, SURF.paved, SURF.walk]);
  const LAWN_SURFS = new Set([SURF.lawn, SURF.yard]);
  for (const pk of parks) {
    if (!inCity(pk.x, pk.z, 20)) continue;

    // Extra playground slide + swings in larger parks without an OSM playground nearby (strictly on grass/lawn).
    const hasPlay = playgroundCenters.some(([qx, qz]) => dist2(pk.x, pk.z, qx, qz) < 55 * 55);
    if (!hasPlay && rng() < 0.55) {
      let sPos = null;
      for (let tries = 0; tries < 20; tries++) {
        const a = rng() * TAU;
        const rad = 4 + rng() * 24;
        const x = pk.x + Math.cos(a) * rad;
        const z = pk.z + Math.sin(a) * rad;
        if (guard.groundClear(x, z, 2.2, { allow: LAWN_SURFS, doorPad: 2.0, bldgPad: 1.5, solidPad: 1.8 })) {
          emitGround('playground_slide', x, z, rng() * TAU, { r: 2.0, postR: 1.45, postH: 3.4, markR: 2.6 });
          sPos = [x, z];
          playgroundCenters.push([x, z]);
          break;
        }
      }
      if (sPos) {
        for (let tries = 0; tries < 20; tries++) {
          const a = rng() * TAU;
          const rad = 6 + rng() * 7;
          const x = sPos[0] + Math.cos(a) * rad;
          const z = sPos[1] + Math.sin(a) * rad;
          if (!guard.groundClear(x, z, 3.0, { allow: LAWN_SURFS, doorPad: 2.0, bldgPad: 1.5, solidPad: 2.3 })) continue;
          const yaw = rng() * TAU;
          const sx = Math.cos(yaw);
          const sz = -Math.sin(yaw);
          if ([-3.1, 3.1].some((e) => !LAWN_SURFS.has(world.surface(x + sx * e, z + sz * e)) || guard.inBuilding(x + sx * e, z + sz * e, 0.5))) continue;
          const { y } = emitGround('playground_swings', x, z, yaw, { r: 3.0, markR: 3.3 });
          if (world.solid) {
            world.solid.addPost(x - sx * 1.9, z - sz * 1.9, 1.0, y - 0.5, y + 2.4, 'scenery_swings');
            world.solid.addPost(x + sx * 1.9, z + sz * 1.9, 1.0, y - 0.5, y + 2.4, 'scenery_swings');
          }
          break;
        }
      }
    }

    // Outdoor fitness / calisthenics bars (1-2 sets in ~75% of parks, on grass/lawn).
    if (rng() < 0.78) {
      const nGym = rng() < 0.35 ? 2 : 1;
      for (let g = 0; g < nGym; g++) {
        for (let tries = 0; tries < 20; tries++) {
          const a = rng() * TAU;
          const rad = 6 + rng() * 28;
          const x = pk.x + Math.cos(a) * rad;
          const z = pk.z + Math.sin(a) * rad;
          if (guard.groundClear(x, z, 2.1, { allow: LAWN_SURFS, doorPad: 1.8, bldgPad: 1.4, solidPad: 1.7 })) {
            emitGround('outdoor_gym_bars', x, z, rng() * TAU, { r: 2.0, postR: 1.3, postH: 2.35, markR: 2.6 });
            break;
          }
        }
      }
    }

    // Wooden picnic tables (2-5 per park on lawns, never blocking paved paths).
    const nPicnic = 2 + Math.floor(rng() * 4);
    for (let t = 0; t < nPicnic; t++) {
      for (let tries = 0; tries < 18; tries++) {
        const a = rng() * TAU;
        const rad = 5 + rng() * 34;
        const x = pk.x + Math.cos(a) * rad;
        const z = pk.z + Math.sin(a) * rad;
        if (guard.groundClear(x, z, 2.0, { allow: LAWN_SURFS, doorPad: 1.8, bldgPad: 1.2, solidPad: 1.5 })) {
          emitGround('picnic_table', x, z, rng() * TAU, { sx: 0.84, sy: 0.92, sz: 0.84, r: 1.8, postR: 1.15, postH: 0.8, markR: 2.5 });
          break;
        }
      }
    }

    // Extra park benches + park trash cans around seating zones.
    const nBench = 3 + Math.floor(rng() * 4);
    for (let b = 0; b < nBench; b++) {
      for (let tries = 0; tries < 14; tries++) {
        const a = rng() * TAU;
        const rad = 5 + rng() * 30;
        const x = pk.x + Math.cos(a) * rad;
        const z = pk.z + Math.sin(a) * rad;
        if (guard.groundClear(x, z, 0.9, { allow: PARK_SURFS, doorPad: 1.5, bldgPad: 0.8, solidPad: 0.7 })) {
          const yaw = Math.atan2(pk.x - x, pk.z - z) + (rng() - 0.5) * 0.5;
          const { y } = emitGround('park_bench', x, z, yaw, { sx: 1.32, sy: 0.7, sz: 1.05, r: 0.8, postR: 0.55, postH: 0.9, markR: 1.5 });
          (world.seats ??= []).push({ x: x - Math.sin(yaw) * 0.1, y, z: z - Math.cos(yaw) * 0.1, heading: yaw, gap: 0.35, open: true });
          // Small trash can beside ~35% of park benches.
          if (rng() < 0.35) {
            const tx = x + Math.cos(yaw) * 1.25;
            const tz = z - Math.sin(yaw) * 1.25;
            if (guard.groundClear(tx, tz, 0.36, { allow: PARK_SURFS, doorPad: 1.4, bldgPad: 0.4, solidPad: 0.35 })) {
              emitGround('trash_can', tx, tz, yaw, { r: 0.36, postR: 0.28, postH: 0.9, markR: 0.5 });
            }
          }
          break;
        }
      }
    }

    // Park walkway lantern posts (4-7 spaced along paths and lawns).
    const nLamps = 4 + Math.floor(rng() * 4);
    for (let l = 0; l < nLamps; l++) {
      const baseA = (l / nLamps) * TAU + rng() * 0.4;
      for (let tries = 0; tries < 10; tries++) {
        const a = baseA + (rng() - 0.5) * 0.5;
        const rad = 7 + rng() * 28;
        const x = pk.x + Math.cos(a) * rad;
        const z = pk.z + Math.sin(a) * rad;
        if (guard.groundClear(x, z, 0.65, { allow: PARK_SURFS, doorPad: 1.6, bldgPad: 0.9, solidPad: 0.65 })) {
          emitGround('street_lamp_park', x, z, rng() * TAU, { r: 0.5, postR: 0.2, postH: 3.8, markR: 3.5 });
          break;
        }
      }
    }
  }

  /* 7. Hedges at yard edges (OSM hedge lines + apartment garden boundaries). */
  next(1545126);
  const YARD_SURFS = new Set([SURF.lawn, SURF.yard, SURF.walk, SURF.paved]);
  for (const [kind, pts] of world.walls ?? []) {
    if (kind !== 3) continue;
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2];
      const az = pts[i - 1];
      const bx = pts[i];
      const bz = pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1.2) continue;
      const tx = (bx - ax) / L;
      const tz = (bz - az) / L;
      if (L >= 4.4) {
        const count = Math.max(1, Math.round(L / 6.0));
        const segLen = L / count;
        for (let k = 0; k < count; k++) {
          const mid = (k + 0.5) * segLen;
          const x = ax + tx * mid;
          const z = az + tz * mid;
          if (!inCity(x, z, 15)) continue;
          if (guard.onRoad(x, z) || guard.onRoad(x + tx * 2.4, z + tz * 2.4) || guard.onRoad(x - tx * 2.4, z - tz * 2.4)) continue;
          if (guard.nearDoor(x, z, 1.35) || !guard.propClear(x, z, 0.55) || guard.inBuilding(x, z, 0.2)) continue;
          rng();
          guard.markProp(x, z, 0.55); // grown by dressing.js, this only keeps the ground
        }
      } else {
        const count = Math.max(1, Math.round(L / 1.3));
        for (let k = 0; k < count; k++) {
          const mid = ((k + 0.5) * L) / count;
          const x = ax + tx * mid;
          const z = az + tz * mid;
          if (!inCity(x, z, 15)) continue;
          if (guard.onRoad(x, z) || guard.nearDoor(x, z, 1.35) || !guard.propClear(x, z, 0.5) || guard.inBuilding(x, z, 0.2)) continue;
          rng();
          guard.markProp(x, z, 0.55);
        }
      }
    }
  }

  // Extra trimmed garden hedges along residential site yard edges bordering pavements.
  next(1557076);
  for (const b of world.buildings ?? []) {
    if (!RES_STYLES.has(b.style) || !inCity(b.x, b.z, 20) || rng() > 0.34) continue;
    const i = Math.floor(rng() * b.n);
    const j = (i + 1) % b.n;
    const ax = b.pts[i * 2];
    const az = b.pts[i * 2 + 1];
    const bx = b.pts[j * 2];
    const bz = b.pts[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 6.5) continue;
    const tx = (bx - ax) / L;
    const tz = (bz - az) / L;
    const nx = -tz;
    const nz = tx;
    const mx = (ax + bx) * 0.5 + nx * 3.8;
    const mz = (az + bz) * 0.5 + nz * 3.8;
    const surf = world.surface(mx, mz);
    if (surf !== SURF.lawn && surf !== SURF.yard) continue;
    const heading = Math.atan2(tx, tz) - PI * 0.5;
    if (
      guard.groundClear(mx, mz, 0.9, { allow: YARD_SURFS, doorPad: 1.8, bldgPad: 1.0, solidPad: 0.85 }) &&
      !guard.onRoad(mx + tx * 2.8, mz + tz * 2.8) &&
      !guard.onRoad(mx - tx * 2.8, mz - tz * 2.8) &&
      !guard.inBuilding(mx + tx * 2.8, mz + tz * 2.8, 0.3) &&
      !guard.inBuilding(mx - tx * 2.8, mz - tz * 2.8, 0.3) &&
      !guard.nearDoor(mx + tx * 2.2, mz + tz * 2.2, 1.35, guard.frontGrid) &&
      !guard.nearDoor(mx - tx * 2.2, mz - tz * 2.2, 1.35, guard.frontGrid)
    ) {
      const { y } = emitGround('hedge_clipped', mx, mz, heading, { sx: 0.95, sy: 0.95, sz: 1, r: 0.8, markR: 1.8 });
      if (world.solid) {
        world.solid.addSeg(mx - tx * 2.8, mz - tz * 2.8, mx + tx * 2.8, mz + tz * 2.8, y - 0.5, y + 1.15, 'scenery_hedge');
      }
    }
  }

  /* 8. Street animals in small numbers: cats, dogs, pigeons. */
  next(1581438);
  // 8a. Turkish street cats (~80): near cafés, bakeries, grocers, park edges & apartment gardens.
  const catSpots = [];
  for (const s of world.shops ?? []) {
    if (s.shut || !['cafe', 'tea', 'bakery', 'grocer', 'butcher', 'greengrocer'].includes(s.type)) continue;
    if (catSpots.length >= 52 || rng() > 0.14) continue;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const side = (rng() < 0.5 ? -1 : 1) * (s.w * 0.42);
    const x = s.x + fz * side + fx * (1.2 + rng() * 0.9);
    const z = s.z - fx * side + fz * (1.2 + rng() * 0.9);
    if (catSpots.some((c) => dist2(c[0], c[1], x, z) < 32 * 32)) continue;
    if (!guard.groundClear(x, z, 0.58, { doorPad: 1.5, bldgPad: 0.35, solidPad: 0.35 })) continue;
    const col = CAT_COLS[Math.floor(rng() * CAT_COLS.length)];
    const sc = 0.95 + rng() * 0.18;
    emitGround('cat_tabby', x, z, rng() * TAU, { sx: sc, sy: sc, sz: sc, color: col, r: 0.25, markR: 0.6 });
    catSpots.push([x, z]);
  }
  for (const pk of parks) {
    if (catSpots.length >= 84 || rng() > 0.72) continue;
    for (let tries = 0; tries < 8; tries++) {
      const a = rng() * TAU;
      const rad = 6 + rng() * 24;
      const x = pk.x + Math.cos(a) * rad;
      const z = pk.z + Math.sin(a) * rad;
      if (catSpots.some((c) => dist2(c[0], c[1], x, z) < 28 * 28)) continue;
      if (!guard.groundClear(x, z, 0.35, { doorPad: 1.6, bldgPad: 0.5, solidPad: 0.35 })) continue;
      const col = CAT_COLS[Math.floor(rng() * CAT_COLS.length)];
      const sc = 0.95 + rng() * 0.18;
      emitGround('cat_tabby', x, z, rng() * TAU, { sx: sc, sy: sc, sz: sc, color: col, r: 0.25, markR: 0.6 });
      catSpots.push([x, z]);
      break;
    }
  }

  // 8b. Street dogs (~42): parks, mosque courtyards, quiet residential corners.
  next(1583864);
  const dogSpots = [];
  for (const pk of parks) {
    if (dogSpots.length >= 36 || rng() > 0.78) continue;
    for (let tries = 0; tries < 10; tries++) {
      const a = rng() * TAU;
      const rad = 7 + rng() * 26;
      const x = pk.x + Math.cos(a) * rad;
      const z = pk.z + Math.sin(a) * rad;
      if (dogSpots.some((d) => dist2(d[0], d[1], x, z) < 42 * 42)) continue;
      if (!guard.groundClear(x, z, 0.55, { doorPad: 1.8, bldgPad: 0.6, solidPad: 0.5 })) continue;
      const col = DOG_COLS[Math.floor(rng() * DOG_COLS.length)];
      const sc = 0.95 + rng() * 0.18;
      emitGround('dog_street', x, z, rng() * TAU, { sx: sc, sy: sc, sz: sc, color: col, r: 0.45, markR: 0.9 });
      dogSpots.push([x, z]);
      break;
    }
  }
  for (const poi of (world.pois ?? []).filter((p) => /place_of_worship|marketplace/i.test(p[1]))) {
    if (dogSpots.length >= 48 || rng() > 0.45) continue;
    for (let tries = 0; tries < 8; tries++) {
      const a = rng() * TAU;
      const rad = 8 + rng() * 18;
      const x = poi[2] + Math.cos(a) * rad;
      const z = poi[3] + Math.sin(a) * rad;
      if (dogSpots.some((d) => dist2(d[0], d[1], x, z) < 45 * 45)) continue;
      if (!guard.groundClear(x, z, 0.55, { doorPad: 1.8, bldgPad: 0.6, solidPad: 0.5 })) continue;
      const col = DOG_COLS[Math.floor(rng() * DOG_COLS.length)];
      emitGround('dog_street', x, z, rng() * TAU, { sx: 1, sy: 1, sz: 1, color: col, r: 0.45, markR: 0.9 });
      dogSpots.push([x, z]);
      break;
    }
  }

  for (const [kind, x, z, turn, sc, col] of world.animals ?? []) {
    if (guard.groundClear(x, z, 0.5, { doorPad: 1.5, bldgPad: 0.45, solidPad: 0.4 }))
      emitGround(kind, x, z, turn, { sx: sc, sy: sc, sz: sc, color: col, r: 0.4, markR: 0.8 });
  }

  // 8c. Rock pigeons (~24 small flocks of 2-4 birds): mosque courtyards, parks, paved squares.
  next(1584333);
  const pigeonHubs = [
    ...(world.pois ?? []).filter((p) => /place_of_worship|marketplace|leisure=park/i.test(p[1])).map((p) => [p[2], p[3]]),
  ];
  let flocks = 0;
  for (const [hx, hz] of pigeonHubs) {
    if (flocks >= 24 || !inCity(hx, hz, 20) || rng() > 0.42) continue;
    let center = null;
    for (let tries = 0; tries < 10; tries++) {
      const a = rng() * TAU;
      const rad = 5 + rng() * 20;
      const x = hx + Math.cos(a) * rad;
      const z = hz + Math.sin(a) * rad;
      if (guard.groundClear(x, z, 0.9, { doorPad: 1.8, bldgPad: 0.8, solidPad: 0.6 })) {
        center = [x, z];
        break;
      }
    }
    if (!center) continue;
    const flockSize = 2 + Math.floor(rng() * 3);
    for (let k = 0; k < flockSize; k++) {
      const a = rng() * TAU;
      const r = k === 0 ? 0 : 0.4 + rng() * 0.9;
      const x = center[0] + Math.cos(a) * r;
      const z = center[1] + Math.sin(a) * r;
      if (!guard.groundClear(x, z, 0.2, { doorPad: 1.5, bldgPad: 0.4, solidPad: 0.25, checkRing: false })) continue;
      const sc = 0.9 + rng() * 0.22;
      emitGround('pigeon', x, z, rng() * TAU, { sx: sc, sy: sc, sz: sc, r: 0.16, markR: 0.25 });
    }
    flocks++;
  }

  return { counts, items, total };
}

/**
 * Loads the packed city prop GLB and shared WebP PBR atlas, defines every kind in `field`,
 * and places them deterministically across Ataevler.
 */
export async function buildScenery(world, field = G.field, group = null, rng = seeded(2026)) {
  const outGroup = group ?? new THREE.Group();
  outGroup.name = 'scenery';

  const t0 = performance.now();
  const colMap = makeAtlasTex(true);
  const norMap = makeAtlasTex(false);
  const armMap = makeAtlasTex(false);
  const glbPromise = fetch(new URL('props.glb', MODEL_DIR)).then((r) => {
    if (!r.ok) throw new Error(`props.glb: ${r.status}`);
    return r.arrayBuffer().then(unglb);
  });
  // Decode WebP atlases off-thread via createImageBitmap while guard + placement run on CPU.
  const texPromise = Promise.all([
    fillAtlasTex(colMap, 'atlas_col.webp'),
    fillAtlasTex(norMap, 'atlas_nor.webp'),
    fillAtlasTex(armMap, 'atlas_arm.webp'),
  ]);
  const guard = new SpatialGuard(world);
  const tGuard = performance.now();
  const glbBuf = await glbPromise;
  const tGlb = performance.now();

  const geos = parsePropsGlb(glbBuf);
  const material = createSceneryMaterial(colMap, norMap, armMap);

  for (const [name, [nearFar, farFar, castNear]] of Object.entries(SCENERY_KINDS)) {
    const gNear = geos[`${name}_near`];
    const gFar = geos[`${name}_far`];
    if (!gNear) throw new Error(`scenery: missing mesh ${name}_near`);
    const lods = [{ geometry: gNear, material, near: 0, far: nearFar, cast: castNear, receive: true }];
    if (farFar > nearFar && gFar) {
      lods.push({ geometry: gFar, material, near: nearFar, far: farFar, cast: false, receive: true });
    }
    if (name === 'hedge_clipped' && G.mats?.hedgetips) field.define('scenery_hedge_clipped', hedgeKind(6, 1.12, 0.64, 180));
    else field.define(`scenery_${name}`, lods, nearFar <= 85);
  }
  const tParse = performance.now();

  const placed = placeScenery(world, field, rng, { record: false, guard });
  const tPlace = performance.now();
  await texPromise;
  const tEnd = performance.now();
  const loadMs = Math.round(tEnd - t0);
  world.scenery = {
    counts: placed.counts,
    total: placed.total,
    loadMs,
    timing: {
      guardMs: Math.round(tGuard - t0),
      glbWaitMs: Math.round(tGlb - tGuard),
      parseMs: Math.round(tParse - tGlb),
      placeMs: Math.round(tPlace - tParse),
      texWaitMs: Math.round(tEnd - tPlace),
    },
    material,
  };
  outGroup.userData.scenery = world.scenery;
  return outGroup;
}
