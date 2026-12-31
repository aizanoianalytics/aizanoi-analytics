/** What the eye finds beyond the playable land: roads that run on, plain houses and trees. Nobody ever gets there. */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { LAYER } from '../gfx/textures.js';
import { along } from './data.js';
import { inCity } from './bounds.js';
import { ORDER } from './stream.js';

const REACH = 600;
const T = 480;
const WALLS = [0xd8d0bd, 0xcfc6b4, 0xe0dacb, 0xc9b79a, 0xd6c3a5, 0xbfc3bd, 0xd9cfc6, 0xc6aa90, 0xe3dfd6, 0xb9b6ae];
const TILES = [0x8a4b35, 0x9a5439, 0x7d4433, 0x94583f];
const LIDS = [0x77736b, 0x85817a, 0x6b6862];

/** The land out there is drawn in 20 m triangles; the survey is finer, so things stand on the triangles. */
export function outerHeight(world) {
  const S = 20;
  const y = (i, j) => world.terrain(world.x0 + i * S, world.z0 + j * S);
  return (x, z) => {
    let u = (x - world.x0) / S;
    let v = (z - world.z0) / S;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    u -= i;
    v -= j;
    const [b, c] = [y(i + 1, j), y(i, j + 1)];
    if (u + v <= 1) {
      const a = y(i, j);
      return a + (b - a) * u + (c - a) * v;
    }
    const d = y(i + 1, j + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}

/** Outside, yet near enough to be seen. */
export const inOutskirts = (world, x, z) =>
  !inCity(x, z) && inCity(x, z, -REACH) &&
  x > world.x0 - world.pad + 15 && x < world.x1 + world.pad - 15 && z > world.z0 - world.pad + 15 && z < world.z1 + world.pad - 15;

class Tiles {
  constructor() {
    this.parts = new Map();
  }
  at(x, z) {
    const k = Math.floor(x / T) * 1000 + Math.floor(z / T);
    if (!this.parts.has(k)) this.parts.set(k, { p: [], c: [], w: [], i: [] });
    return this.parts.get(k);
  }
}

function show(group, geometry, mat, cast = false) {
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = cast;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = ORDER[mat.userData.order] ?? 0;
  mesh.userData.range = 1500;
  (G.ranged ??= []).push(mesh);
  group.add(mesh);
}

export function buildOutskirts(world, group, ground) {
  const h = outerHeight(world);
  roads(world, group, ground, h);
  houses(world, group, h);
}

function roads(world, group, mat, h) {
  const tiles = new Tiles();
  const step = 8;
  for (const road of world.roads) {
    if (road.tunnel) continue;
    const n = Math.max(1, Math.ceil(road.length / step));
    const w = road.width / 2 + 0.3;
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const [x, z, tx, tz] = along(road, (road.length * k) / n);
      const side = [-1, 1].map((s) => {
        const [px, pz] = [x - tz * w * s, z + tx * w * s];
        // Under the skin of the city the end of the strip hides.
        return [px, inCity(px, pz) ? world.terrain(px, pz) - 0.25 : h(px, pz) + 0.13, pz];
      });
      const now = { x, z, out: inOutskirts(world, x, z), side };
      if (prev && (prev.out || now.out)) {
        const t = tiles.at((prev.x + x) / 2, (prev.z + z) / 2);
        const o = t.p.length / 3;
        t.p.push(...prev.side[0], ...prev.side[1], ...side[0], ...side[1]);
        t.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
      prev = now;
    }
  }
  for (const t of tiles.parts.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3));
    g.setAttribute('layer', new THREE.BufferAttribute(new Uint8Array(t.p.length / 3).fill(LAYER.asphalt), 1));
    g.setIndex(t.i);
    g.computeVertexNormals();
    show(group, g, mat);
  }
}

function houses(world, group, h) {
  const tiles = new Tiles();
  const r = seeded(77);
  const c = new THREE.Color();
  const tone = (list) => {
    c.setHex(list[Math.floor(r() * list.length)]);
    const k = 0.8 + r() * 0.25;
    return [c.r * k, c.g * k, c.b * k];
  };
  for (const [high, pitched, ...xz] of world.beyond.buildings) {
    const n = xz.length / 2;
    let [cx, cz, y0, y1] = [0, 0, 1e9, -1e9];
    for (let i = 0; i < n; i++) {
      const y = h(xz[i * 2], xz[i * 2 + 1]);
      cx += xz[i * 2] / n;
      cz += xz[i * 2 + 1] / n;
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const t = tiles.at(cx, cz);
    const top = (y0 + y1) / 2 + high;
    const low = y0 - 1.5;
    const wall = tone(WALLS);
    const lid = tone(pitched ? TILES : LIDS);
    const seed = 1 + Math.floor(r() * 900);
    const put = (x, y, z, col, u, v, kind) => (t.p.push(x, y, z), t.c.push(...col), t.w.push(u, v, kind), t.p.length / 3 - 1);
    const ridge = put(cx, top + (pitched ? Math.min(2.4, Math.sqrt(areaOf(xz)) * 0.16) : 0), cz, lid, 0, 0, 0);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, az, bx, bz] = [xz[i * 2], xz[i * 2 + 1], xz[j * 2], xz[j * 2 + 1]];
      const L = Math.hypot(bx - ax, bz - az);
      const bays = Math.floor(L / 2.9);
      const kind = bays ? seed + i * 7 : -1; // a narrow wall has no windows
      const o = put(ax, low, az, wall, 0, low - top, kind);
      put(bx, low, bz, wall, bays || 1, low - top, kind);
      put(bx, top, bz, wall, bays || 1, 0, kind);
      put(ax, top, az, wall, 0, 0, kind);
      t.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
      const q = put(ax, top, az, lid, 0, 0, 0);
      put(bx, top, bz, lid, 0, 0, 0);
      t.i.push(q, q + 1, ridge);
    }
  }
  const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, side: THREE.DoubleSide }), {
    key: 'outerhouses',
    vertex: 'attribute vec3 win; varying vec2 vWin; flat varying float vKind;',
    vs: { begin_vertex: 'vWin = win.xy; vKind = win.z;' },
    fragment: 'varying vec2 vWin; flat varying float vKind; float outerLit;',
    fs: {
      color_fragment: /* glsl */ `
outerLit = 0.;
if (vKind != 0.) {
  // Counted down from the eaves: storeys of 2.95 m, one window to a bay with frame and sometimes a blind.
  float up = -vWin.y / 2.95; vec2 cell = vec2(floor(vWin.x), floor(up)), f = vec2(fract(vWin.x), 1. - fract(up));
  diffuseColor.rgb *= mix(.9, 1.06, bcNoise(vWPos.xz * .4 + vWPos.y * .5));
  if (vKind > 0.) {
    float id = bcHash(cell + vKind), wide = id > .55 ? .34 : .24; vec2 px = fwidth(vec2(vWin.x, up)) + 1e-4;
    vec2 q = abs(f - vec2(.5, .56)) * vec2(1., 1.25);
    vec2 a = 1. - smoothstep(vec2(wide) - px, vec2(wide) + px, q), b = 1. - smoothstep(vec2(wide - .035) - px, vec2(wide - .035) + px, q);
    float frame = a.x * a.y, glass = b.x * b.y * smoothstep(0., .03, abs(f.x - .5)), blur = smoothstep(.25, .9, max(px.x, px.y));
    float blind = step(.62, bcHash(cell + vKind + 31.)) * step(.56, f.y);
    vec3 pane = mix(vec3(.045, .055, .065), vec3(.55, .53, .48), blind);
    diffuseColor.rgb = mix(mix(mix(diffuseColor.rgb, vec3(.72), frame), pane, glass), diffuseColor.rgb * .72, blur);
    outerLit = glass * (1. - blind * .6) * step(bcHash(cell * 1.7 + vKind + 5.), uMood.x * .85) * uLamp.y;
  }
}`,
      emissivemap_fragment: 'totalEmissiveRadiance += outerLit * vec3(1., .66, .34) * .55;',
    },
  });
  for (const t of tiles.parts.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(t.c, 3));
    g.setAttribute('win', new THREE.Float32BufferAttribute(t.w, 3));
    g.setIndex(t.i);
    g.computeVertexNormals();
    show(group, g, mat, true);
  }
}

function areaOf(xz) {
  let a = 0;
  for (let i = 0; i < xz.length; i += 2) {
    const j = (i + 2) % xz.length;
    a += xz[i] * xz[j + 1] - xz[j] * xz[i + 1];
  }
  return Math.abs(a / 2);
}
