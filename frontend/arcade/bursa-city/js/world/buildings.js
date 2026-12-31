/** Walls, roofs and shop signs of all buildings, merged into 240 m tiles that are built when they come into sight. */
import * as THREE from '../vendor/three.module.min.js';
import { G, hash } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { LAYER } from '../gfx/textures.js';
import { Mesher } from '../gfx/mesher.js';
import { releaseTexture } from '../gfx/release.js';
import { propMaterial, M } from '../gfx/props.js';
import { OWN, SHOPS, TRADES } from '../data/shops.js';
import { Facades, F } from './facades.js';
import { ROOM_BITS, STORE, WORKS } from './shoprooms.js';
import { CLAD } from './liferules.js';
import { Flags, ORDER } from './stream.js';
import { atLeast } from '../gfx/far.js';

const T = 240;
const CELLS = 2048;
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

export function buildBuildings(world) {
  const group = new THREE.Group();
  group.name = 'buildings';
  const facades = (world.facades = new Facades(world));
  const flags = new Flags(world, T);
  const tiles = Array.from({ length: flags.nx * flags.nz }, () => ({ walls: [], roofs: [] }));
  const tileOf = (b) => tiles[Math.floor((b.z - world.z0) / T) * flags.nx + Math.floor((b.x - world.x0) / T)];
  const wall = walls(facades, tileOf, world, group);
  const roof = roofs(world, tileOf, group);
  tiles.forEach((t, i) => {
    const [x, z] = [world.x0 + (i % flags.nx) * T, world.z0 + Math.floor(i / flags.nx) * T];
    if (t.walls.length || t.roofs.length)
      G.stream.add(x, z, x + T, z + T, 1000, function* () {
        const a = yield* wall(t.walls);
        yield;
        const b = yield* roof(t.roofs);
        // Both at once, or the house would stand open for a moment.
        return [...a, ...b];
      }, (on) => flags.set(i, on));
  });
  facades.settle = () => {
    for (const t of tiles) t.walls = compact(t.walls);
    facades.walls = facades.balconies = facades.late = facades.near = facades.steps = null;
  };
  plain(world, group, flags);
  signs(world, group);
  return group;
}

function add(group, geometry, material, { cast = true, range = 0 } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  if (!material.transparent) mesh.renderOrder = ORDER.walls;
  group.add(mesh);
  if (range) {
    mesh.userData.range = range;
    (G.ranged ??= []).push(mesh);
  }
  return mesh;
}

/* ---------- walls ---------- */

/** A list of numbers of one kind that grows as it is written: spreading into plain arrays took most of the time a tile cost. */
class Grow {
  constructor(type, room) {
    this.a = new type(room);
    this.n = 0;
  }
  /** Room for `k` more; answers where they begin. */
  more(k) {
    const at = this.n;
    this.n += k;
    if (this.n > this.a.length) {
      const old = this.a;
      this.a = new old.constructor(Math.max(this.n, old.length * 2));
      this.a.set(old);
    }
    return at;
  }
  cut() {
    return this.a.slice(0, this.n);
  }
}

class WallPart {
  constructor() {
    this.pos = new Grow(Float32Array, 6000);
    this.nor = new Grow(Int8Array, 6000);
    this.uv = new Grow(Float32Array, 4000);
    this.cell = new Grow(Float32Array, 8000);
    this.c1 = new Grow(Uint8Array, 8000);
    this.c2 = new Grow(Uint8Array, 8000);
    this.quads = 0;
  }
  quad(a, b, c, d, n, uv, cell, c1, c2) {
    this.quads++;
    const p = this.pos.more(12), P = this.pos.a, m = this.nor.more(12), N = this.nor.a, t = this.uv.more(8), U = this.uv.a;
    const o = this.cell.more(16), C = this.cell.a, q = this.c1.more(16), A = this.c1.a, B = (this.c2.more(16), this.c2.a);
    for (let k = 0; k < 3; k++) {
      P[p + k] = a[k];
      P[p + 3 + k] = b[k];
      P[p + 6 + k] = c[k];
      P[p + 9 + k] = d[k];
      const v = Math.round(n[k] * 127);
      N[m + k] = N[m + 3 + k] = N[m + 6 + k] = N[m + 9 + k] = v;
    }
    for (let k = 0; k < 8; k++) U[t + k] = uv[k];
    for (let k = 0; k < 16; k++) {
      C[o + k] = cell[k & 3];
      A[q + k] = c1[k & 3];
      B[q + k] = c2[k & 3];
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.cut(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.cut(), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.cut(), 2));
    g.setAttribute('cell', new THREE.BufferAttribute(this.cell.cut(), 4));
    g.setAttribute('paintA', new THREE.BufferAttribute(this.c1.cut(), 4, true));
    g.setAttribute('paintB', new THREE.BufferAttribute(this.c2.cut(), 4, true));
    g.setIndex(new THREE.BufferAttribute(fours(this.quads), 1));
    return g;
  }
}
/** Two triangles for every four corners. */
function fours(n) {
  const idx = new (n * 4 > 65535 ? Uint32Array : Uint16Array)(n * 6);
  for (let i = 0, o = 0, q = 0; i < n; i++, o += 4) {
    idx[q++] = o;
    idx[q++] = o + 1;
    idx[q++] = o + 2;
    idx[q++] = o;
    idx[q++] = o + 2;
    idx[q++] = o + 3;
  }
  return idx;
}

/** Sorts walls into tiles; the function returned builds one tile's list. */
function walls(facades, tileOf, world, group) {
  for (const w of facades.walls) tileOf(w.b).walls.push(w);
  for (const b of world.buildings) if (b.style !== 'canopy' && !b.own && !b.roof) tileOf(b).walls.push({ b, parapet: true });
  const mat = wallMaterial((facades.map = cellTexture(facades.cells)));
  G.mats = { ...G.mats, walls: mat };
  return function* (list) {
    const part = new WallPart();
    let n = 0;
    for (const w of list) {
      if (w.parapet) parapet(part, w.b);
      else wall(part, w);
      if (++n % 100 === 0) yield;
    }
    yield;
    if (list.length) return [add(group, part.build(), mat)];
    return [];
  };
}

const NUMBERS = ['ax', 'az', 'bx', 'bz', 'y0', 'y1', 'v0', 'v1', 'n', 'rows', 'start', 'bays', 'L', 'nx', 'nz', 'seed'];
/** The walls of a tile as plain numbers: over a hundred thousand objects weigh ten times that. Read like the list itself. */
function compact(list) {
  const data = new Float64Array(list.length * NUMBERS.length);
  list.forEach((w, i) => w.parapet || NUMBERS.forEach((k, j) => (data[i * NUMBERS.length + j] = w[k])));
  const houses = list.map((w) => w.b), low = Uint8Array.from(list, (w) => +!!w.parapet);
  const runs = list.some((w) => w.runs) ? list.map((w) => w.runs) : null;
  return {
    length: list.length,
    *[Symbol.iterator]() {
      for (let i = 0; i < low.length; i++) {
        const b = houses[i];
        if (low[i]) yield { b, parapet: true };
        else {
          const w = { b, c1: b.c1, c2: b.c2, runs: runs?.[i] };
          for (let j = 0; j < NUMBERS.length; j++) w[NUMBERS[j]] = data[i * NUMBERS.length + j];
          yield w;
        }
      }
    },
  };
}

function wall(part, w) {
    const { b } = w;
    const c1 = [...w.c1.map((v) => byte(v)), byte(w.seed / 256)];
    const c2 = [...w.c2.map((v) => byte(v)), byte(b.style === 'industrial' ? 0.5 : b.style === 'construction' ? 1 : CLAD[b.clad ?? 0])];
    if (w.runs && w.v0 >= 1) return stepped(part, w, c1, c2);
    part.quad(
      [w.ax, w.y0, w.az], [w.bx, w.y0, w.bz], [w.bx, w.y1, w.bz], [w.ax, w.y1, w.az], [w.nx, 0, w.nz],
      [0, w.v0, w.n, w.v0, w.n, w.v1, 0, w.v1], [w.start, w.bays, w.rows, w.L / w.n], c1, c2,
    );
}

const FLAT = [0, 1, 0, 1]; // no bays: plain render
/** Upper floors whose rooms step out: every run of bays with its cheeks, its underside and the edge of its roof (after istanbul-two-sides, MIT). */
function stepped(part, w, c1, c2) {
  const { ax, az, bx, bz, nx, nz, n, y0, v0, v1 } = w;
  const at = (k, z, y) => [ax + ((bx - ax) * k) / n + nx * z, y, az + ((bz - az) * k) / n + nz * z];
  const up = w.b.roof ? 0 : 0.85, top = w.y1 + up;
  const uv = (L, h) => [0, 0, L / 3.2, 0, L / 3.2, h / 3, 0, h / 3];
  const cell = [w.start, w.bays, w.rows, w.L / n];
  for (const [k0, k1, z] of w.runs) {
    part.quad(at(k0, z, y0), at(k1, z, y0), at(k1, z, w.y1), at(k0, z, w.y1), [nx, 0, nz], [k0, v0, k1, v0, k1, v1, k0, v1], cell, c1, c2);
    if (!z) continue;
    const L = ((k1 - k0) * w.L) / n, H = top - y0;
    part.quad(at(k0, 0, y0), at(k0, z, y0), at(k0, z, top), at(k0, 0, top), [-nz, 0, nx], uv(z, H), FLAT, c1, c1);
    part.quad(at(k1, z, y0), at(k1, 0, y0), at(k1, 0, top), at(k1, z, top), [nz, 0, -nx], uv(z, H), FLAT, c1, c1);
    part.quad(at(k0, 0, y0), at(k1, 0, y0), at(k1, z, y0), at(k0, z, y0), [0, -1, 0], uv(L, z), FLAT, c1, c1);
    if (up) part.quad(at(k0, z, w.y1), at(k1, z, w.y1), at(k1, z, top), at(k0, z, top), [nx, 0, nz], uv(L, up), FLAT, c1, c1);
    part.quad(at(k0, z, top), at(k1, z, top), at(k1, 0, top), at(k0, 0, top), [0, 1, 0], uv(L, z), FLAT, c1, c1);
  }
}

/** Low wall around a flat roof: outside, top and inside. */
function parapet(part, b) {
  const h = b.style === 'industrial' ? 0.5 : b.style === 'construction' ? 0 : 0.85;
  if (!h) return;
  const t = 0.2;
  const inner = inset(b.pts, b.n, t);
  const c1 = [...b.c1.map(byte), byte((b.seed % 251) / 256)];
  const y0 = b.top;
  const y1 = b.top + h;
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const n = [-(bz - az) / L, 0, (bx - ax) / L];
    const [ix, iz, jx, jz] = [inner[i * 2], inner[i * 2 + 1], inner[j * 2], inner[j * 2 + 1]];
    const uv = [0, 0, L / 3.2, 0, L / 3.2, h / 3, 0, h / 3];
    part.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], n, uv, FLAT, c1, c1);
    part.quad([ax, y1, az], [bx, y1, bz], [jx, y1, jz], [ix, y1, iz], [0, 1, 0], uv, FLAT, c1, c1);
    part.quad([jx, y0, jz], [ix, y0, iz], [ix, y1, iz], [jx, y1, jz], [-n[0], 0, -n[2]], uv, FLAT, c1, c1);
  }
}

/** Polygon moved inwards by t with mitred corners. */
export function inset(pts, n, t) {
  const out = new Float32Array(n * 2);
  const dir = (i) => {
    const j = (i + 1) % n;
    const x = pts[j * 2] - pts[i * 2];
    const z = pts[j * 2 + 1] - pts[i * 2 + 1];
    const L = Math.hypot(x, z) || 1;
    return [x / L, z / L];
  };
  for (let i = 0; i < n; i++) {
    const [ax, az] = dir((i + n - 1) % n);
    const [bx, bz] = dir(i);
    // Inward normals of both edges; their mitre is clamped at sharp corners.
    const mx = az + bz;
    const mz = -ax - bx;
    const k = t / Math.max(0.35, (mx * mx + mz * mz) / 2);
    out[i * 2] = pts[i * 2] + mx * k;
    out[i * 2 + 1] = pts[i * 2 + 1] + mz * k;
  }
  return out;
}

function cellTexture(cells) {
  const n = cells.length / 2;
  const h = Math.ceil(n / CELLS);
  const d = new Uint8Array(CELLS * h * 2);
  d.set(cells);
  const t = new THREE.DataTexture(d, CELLS, h, THREE.RGFormat);
  t.needsUpdate = true;
  return t;
}

function wallMaterial(cells) {
  const { facadeA, facadeB, groundB } = G.tex;
  // No light comes through a wall: whatever is turned away from the sun need not ask for its shadow.
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.defines.NO_BACKLIGHT = '';
  return patch(mat, {
    key: 'walls',
    uniforms: { wA: { value: facadeA }, wB: { value: facadeB }, wG: { value: groundB }, wCells: { value: cells } },
    vertex: `attribute vec4 cell, paintA, paintB; flat varying vec4 vCell; flat varying vec4 vPA; flat varying vec4 vPB; varying vec2 vF; flat varying vec3 vWN;`,
    vs: { begin_vertex: 'vCell = cell; vPA = paintA; vPB = paintB; vF = uv; vWN = normal;' },
    fragment: /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray wA, wB, wG; uniform sampler2D wCells;
flat varying vec4 vCell; flat varying vec4 vPA; flat varying vec4 vPB; varying vec2 vF; flat varying vec3 vWN;
float glossy;
vec3 toLin(vec3 c){ c = pow(c, vec3(2.2)); return max(mix(vec3(dot(c, vec3(.3, .6, .1))), c, .95), 0.); }
float glassMask; vec3 glassGlow;
/** What one sees through a pane: an empty box behind the wall with things along its walls. */
vec3 room(vec3 p, vec3 d, vec3 size, float h){
  vec3 inv = 1. / (abs(d) + 1e-4);
  vec3 far3 = vec3(d.x > 0. ? size.x - p.x : p.x, d.y > 0. ? size.y - p.y : p.y, size.z) * inv;
  float t = min(far3.x, min(far3.y, far3.z)); vec3 q = p + d * t; q.z = d.z * t;
  vec3 wall = mix(vec3(.62,.56,.46), vec3(.5,.55,.56), step(.5, h)); vec3 c;
  if (t == far3.y) {
    c = d.y > 0. ? vec3(.75) : vec3(.34,.3,.26);
  } else {
    float along = t == far3.x ? q.z : q.x + size.x * 3.; c = wall;
    // a wardrobe, a picture
    c = mix(c, vec3(.2,.12,.07), step(q.y, 2.) * step(.55, bcHash(vec2(floor(along / 1.1), h * 53.))));
  }
  return c * mix(1., .55, q.z / size.z);
}${STORE}`,
    fs: {
      map_fragment: /* glsl */ `
float bays = vCell.y, rows = vCell.z, bayW = vCell.w;
vec2 bay = vec2(clamp(floor(vF.x), 0., bays - 1.), floor(vF.y));
bool inside = bay.y >= 0. && bay.y < rows;
int mod_ = 0; float second = 0., trade = 0., within = 0., units = 1.;
if (inside) {
  int ci = int(vCell.x + bay.y * bays + bay.x + .5);
  vec2 cc = texelFetch(wCells, ivec2(ci & ${CELLS - 1}, ci >> 11), 0).rg * 255.;
  mod_ = int(cc.r + .5); int bits = int(cc.g + .5); second = float(bits & 1);
  ${ROOM_BITS}
}
bool shed = vPB.a > .4 && vPB.a < .6, raised = mod_ == ${F.open}; if (raised) mod_ = ${F.gate};
vec2 dx = dFdx(vF), dy = dFdy(vF);
vec2 fu = vF; if (bays < 1.5 && vF.x < 1. && bayW > 3.2) fu.x = vF.x * bayW / 3.2;
vec4 fa = textureGrad(wA, vec3(fu, float(mod_)), dx, dy), fb = textureGrad(wB, vec3(fu, float(mod_)), dx, dy);
// Windows and shop fronts lie behind the wall (idea of istanbul-3d, MIT): the picture is read where the line of sight meets the pane, the rest is reveal.
float jamb = 0.; bool front_ = mod_ == ${F.shopDoor} || mod_ == ${F.shopWindow} || mod_ == ${F.shopShut} || mod_ == ${F.tea} || mod_ == ${F.grocer};
if (inside && !shed && vFogDepth < 70. && fa.a < .5 && (front_ || (mod_ > 0 && mod_ < 6) || mod_ == ${F.wood} || mod_ == ${F.modern} || mod_ == ${F.sliding} || mod_ == ${F.old})) {
  vec3 eye = normalize(vWPos - cameraPosition); float into = max(-dot(eye, vWN), .15);
  float deep = (front_ ? .32 : .16) * smoothstep(70., 40., vFogDepth);
  vec2 hole = fu + vec2(dot(eye, vec3(vWN.z, 0., -vWN.x)) / (fu.x == vF.x ? bayW : 3.2), eye.y / (front_ ? 3.6 : 2.9)) * deep / into;
  vec4 behind = floor(hole) == floor(fu) ? textureGrad(wA, vec3(hole, float(mod_)), dx, dy) : vec4(vec3(.3), 1.);
  if (behind.a < .5) { fa = behind; fb = textureGrad(wB, vec3(hole, float(mod_)), dx, dy); }
  else { jamb = 1.; fa = vec4(behind.rgb, 1.); fb = vec4(.5, .5, .9, 0.); }
}
float bh = bcHash(vec2(vPA.a * 255. + bay.x * 1.31 + vCell.x * .017, bay.y * 3.7 + vPA.a * 91.));
vec3 tint = toLin(mix(vPA.rgb, vPB.rgb, second)) * 1.62;
if (shed && (mod_ == ${F.clad} || mod_ == ${F.strip})) { // sheet metal in the colour of the house
  fa.rgb = vec3(dot(fa.rgb, vec3(.333))) * 2.4; fa.a = 1.;
} else if (shed && mod_ == ${F.gate} && !raised) { // shutters: bare, or painted once
  vec2 g = fract(fu); float k = fract(bh * 17.3);
  if (abs(g.x - .5) < .44 && g.y < .87 && k > .35) fa.rgb = vec3(dot(fa.rgb, vec3(.333))) * 2.6 *
    (k < .6 ? toLin(vPB.rgb) * 1.5 : k < .72 ? vec3(.12, .25, .42) : k < .82 ? vec3(.42, .1, .06) : k < .9 ? vec3(.13, .3, .2) : vec3(.85, .84, .78));
}
float above = vWPos.y - bcGround(vWPos.xz);
float low = above > .7 ? 0. : smoothstep(.62, .55, above + (bcNoise(vWPos.xz * .4) - .5) * .06);
vec3 wall = fa.rgb * mix(vec3(1.), tint, fa.a) * mix(1., .5, jamb);
if (!shed && inside && vPB.a > .05 && vPB.a < .4 && second > .5 && fa.a > .5) { // composite sheets, wood-look boards, glass mosaic
  vec2 w = vec2(dot(vWPos.xz, vec2(vWN.z, -vWN.x)), vWPos.y), fw = fwidth(w) + 1e-4;
  if (vPB.a < .15) {
    vec2 g = w / vec2(1.6, .95), e = abs(fract(g) - .5) * vec2(1.6, .95), j = smoothstep(vec2(.8, .475) - .012 - fw, vec2(.8, .475) - .012 + fw, e);
    wall = mix(tint * .5, wall, .35) * mix(.92, 1.08, bcHash(floor(g))) * mix(1., .3, max(j.x, j.y) * smoothstep(.12, .02, fw.y)); fb = vec4(.5, .5, .45, fb.a);
  } else if (vPB.a < .25) {
    float row_ = floor(w.y / .15), plank = floor(w.x / 2.4 + bcHash(vec2(row_, 3.)));
    float grain = bcNoise(vec2(w.x * 1.6, w.y * 34.) + plank * 7.);
    wall = mix(vec3(.17, .085, .04), vec3(.34, .19, .095), bcHash(vec2(row_, plank)) * .6 + grain * .4 * smoothstep(.05, .01, fw.y)) * mix(1., .45, smoothstep(.055, .072, abs(fract(w.y / .15) - .5) * .15) * smoothstep(.06, .015, fw.y));
  } else {
    vec2 c = floor(w / .05); float n = mix(.5, bcHash(c), smoothstep(.04, .008, fw.y));
    wall *= mix(.72, 1.22, n) * mix(.9, 1.06, bcHash(floor(w / .6)));
    vec2 e = abs(fract(w / .05) - .5); wall = mix(wall, vec3(.42), step(.44, max(e.x, e.y)) * .5 * smoothstep(.012, .004, fw.y));
  }
}
if (!shed && inside && rows > 3.5 && vPB.a < .05 && second < .5 && fa.a > .5) { // what came with the insulation: strips through the windows, belts, steps under the eaves
  float motif = fract(dot(vPA.rgb, vec3(31.7, 57.3, 91.1)) + dot(vPB.rgb, vec3(17.9, 43.1, 7.7))), on_ = 0., fx = fract(vF.x), px_ = fwidth(vF.x) + 1e-4;
  if (motif < .16) on_ = mod_ > 0 && mod_ < 6 && vF.y > 1. ? smoothstep(.36 + px_, .36, abs(fx - .5)) : 0.;
  else if (motif < .27) on_ = step(1., bay.y) * step(fract(vF.y), .24) * step(.5, fract(bay.y * .5));
  else if (motif < .38) on_ = step(floor(vF.x * bayW / 1.4) + floor((rows - vF.y) * 2.), 5.);
  wall = mix(wall, fa.rgb * toLin(vPB.rgb) * 1.62, on_ * .92);
}
if (!shed && inside && vPB.a < .4 && vF.y > 1.) { // half of the houses have a moulding at every floor
  float line_ = fract(vF.y), px_ = fwidth(vF.y), band_ = 1. - smoothstep(.05, .05 + px_, line_);
  wall *= mix(1., mix(1.2, .72, step(line_, .012)), band_ * fa.a * step(.5, fract(vPA.a * 37.)) * smoothstep(.12, .03, px_));
}
if (bay.y < 0.) { // stone or cement foot of the wall
  wall = fa.rgb * vec3(.55, .54, .52) * (vPA.a > .5 ? 1. : .8);
  float foot = fract(vPA.a * 53.);
  if (!shed && foot < .72 && above < 9.) { // on a slope the foot is a storey high: rough ashlar, ceramic tiles or paint, seldom bare cement
    vec2 w = vec2(dot(vWPos.xz, vec2(vWN.z, -vWN.x)), vWPos.y), fw = fwidth(w) + 1e-4, sz = foot < .4 ? vec2(.52, .24) : vec2(.6, .3);
    if (foot < .6) {
      vec2 q = w / sz; q.x += foot < .4 ? bcHash(vec2(floor(q.y), 7.)) : 0.; vec2 e = min(fract(q), 1. - fract(q)) * sz; float id = bcHash(floor(q) + vPA.a);
      float near_ = smoothstep(.09, .012, max(fw.x, fw.y)), joint = smoothstep(.002, foot < .4 ? .016 : .006, min(e.x, e.y));
      vec3 st = foot < .4 ? mix(vec3(.3, .27, .225), vec3(.2, .195, .185), id) * (.75 + .5 * bcNoise(w * 9.)) : mix(tint, vec3(.17, .1, .075), .72) * (.88 + .24 * id);
      wall = st * mix(1., mix(foot < .4 ? .5 : .62, 1., joint), near_);
    } else wall = toLin(vPB.rgb) * .8 * (.85 + .3 * bcNoise(w * .7));
    fb = vec4(.5, .5, foot < .4 ? .9 : .5, 0.);
  }
} else wall = mix(wall, wall * vec3(.6, .58, .56), low * fa.a * step(vPB.a, .4));
// Rain marks, soot and old paint.
float along = dot(vWPos.xz, vec2(vWN.z, -vWN.x));
float streak = bcNoise(vec2(along * 2.6, vWPos.y * .16)) * .6 + bcNoise(vec2(along * 7., vWPos.y * .3)) * .4;
float patchy = bcNoise(vec2(along, vWPos.y) * .35 + vPA.a * 40.);
wall *= mix(1., mix(.8, 1.02, smoothstep(.08, .4, streak)), .22 * fa.a);
wall *= mix(.96, 1.03, patchy); wall *= mix(.72, 1., smoothstep(-.1, 1.3, above));
if (vPB.a > .9 && inside) { // a shell: one looks between the columns, through bare floors, out at the other side
  float open_ = mod_ == ${F.frame} || mod_ == ${F.brick} ? smoothstep(.034, .02, dot(fa.rgb, vec3(.333))) : 0.;
  if (open_ > .01) {
    vec3 ray = normalize(vWPos - cameraPosition), tng = vec3(vWN.z, 0., -vWN.x);
    vec3 d = vec3(dot(ray, tng), ray.y, max(-dot(ray, vWN), .02)), p = vec3((bay.x + fract(vF.x)) * bayW, fract(vF.y) * 3., 0.);
    float t = min((d.y > 0. ? 3. - p.y : p.y) / max(abs(d.y), 1e-3), 13. / d.z); vec3 q = p + d * t;
    float day = 1. - uSky.x * .93, col_ = 9.;
    vec3 in_ = q.y > 2.98 ? vec3(.17, .165, .155) : q.y < .02 ? vec3(.12, .112, .1) : vec3(.5, .53, .55) * step(abs(fract(q.x / 3.2) - .5), .42) * step(.3, q.y) + .06;
    in_ *= mix(1., .55 + .45 * smoothstep(6., 0., min(q.z, 13. - q.z)), step(q.z, 12.9));
    for (int k = 1; k < 4; k++) { // the columns behind
      float tz = float(k) * 3.4 / d.z; vec3 c = p + d * tz;
      if (tz < t && c.y > 0. && c.y < 3. && abs(fract(c.x / 3.2) - .5) > .44) { in_ = vec3(.2, .195, .185) / (.8 + .3 * float(k)); break; }
    }
    wall = mix(wall, in_ * day, open_);
  }
  float net_ = fract(vPA.a * 7.3), top_ = rows - 1. - floor(net_ * 9.);
  if (net_ < .6 && bay.y < top_ && bay.y > .5 && bcHash(vec2(floor((bay.x + vCell.x) / 3.), floor(bay.y / 2.))) < .72) { // nets that catch what falls
    vec2 w = vec2(dot(vWPos.xz, vec2(vWN.z, -vWN.x)), vWPos.y); float fold = bcNoise(vec2(w.x * 1.3, w.y * .22 + uSky.w * uLamp.w * .3)), px_ = fwidth(w.x) + fwidth(w.y);
    float holes = mix(.82, step(.3, max(abs(fract(w.x / .05) - .5), abs(fract(w.y / .05) - .5)) * 2.), smoothstep(.02, .006, px_));
    vec3 dye = net_ < .3 ? vec3(.05, .19, .1) : vec3(.06, .15, .29);
    wall = mix(wall, dye * (.6 + 1. * fold) * mix(1., 1.5, step(.965, fract(w.y / 3.))), holes * .86);
  }
}
glassMask = fb.a * step(.0, bay.y); glassGlow = vec3(0.); glossy = glassMask;
if (raised) { // the shutter is up in the daytime, a few stay late
  vec2 fr = vec2(fract(vF.x), fract(vF.y)); float H = 4.2, lampy, late = step(.93, fract(bh * 29.));
  float down = clamp(uLamp.y * 2.2 - bh, 0., 1.) * (1. - late), top = (.85 - .22 * step(.75, fract(bh * 7.))) * (1. - down);
  vec2 px = fwidth(vF) + 1e-4; float gap = smoothstep(.44, .44 - px.x, abs(fr.x - .5)) * smoothstep(top, top - px.y, fr.y);
  if (gap > .01) {
    vec3 ray = normalize(vWPos - cameraPosition), tng = vec3(vWN.z, 0., -vWN.x);
    vec3 dl = vec3(dot(ray, tng), ray.y, -dot(ray, vWN)); dl.z = max(dl.z, .02);
    float Y = fr.y * H;
    vec3 rm = workshop(vec3(1.1 + fr.x * bayW, Y, 0.), dl, vec3(bayW + 2.2, H, 7.), bh, trade, lampy);
    vec3 lit = rm * mix(.3, .7, uLamp.y) + lampy * .9, inner = rm * .34 * (1. - uLamp.y * .85);
    float side = abs(fr.x - .5) / .44, sag = .72 + .2 * side * side; // a chain keeps customers out
    if (abs(Y - sag) < .03) { lit = vec3(0.); inner = mix(vec3(.02), vec3(.7, .5, .03), step(.5, fract(fr.x * bayW / .3))); }
    if (Y > top * H - .09) { lit = vec3(0.); inner = vec3(.1); } // the shutter's lowest bar
    wall = mix(wall, inner, gap); glassGlow = lit * gap; glassMask = gap; glossy = 0.;
  }
} else if (glassMask > .02) {
  vec3 ray = normalize(vWPos - cameraPosition), tng = vec3(vWN.z, 0., -vWN.x);
  vec3 dl = vec3(dot(ray, tng), ray.y, -dot(ray, vWN)); dl.z = max(dl.z, .02);
  bool shop = mod_ == 26 || mod_ == 27 || mod_ == 29 || mod_ == 30 || mod_ == 20;
  vec2 fr = vec2(fract(vF.x), fract(vF.y)); float H = shop ? 3.6 : 2.8, lampy = 0.;
  // Shops are one room behind all their windows, flats one per bay.
  vec3 size = vec3(bayW, H, shop ? 4.5 : 3.2);
  if (trade > .5) bh = bcHash(vec2(vPA.a * 255. + (bay.x - within) * 1.31 + vCell.x * .017, vPA.a * 91.));
  vec3 rm = trade > .5 ? store(vec3((within + fr.x) * bayW, fr.y * H, 0.), dl, vec3(bayW * units, H, 4.8), trade, bh, lampy)
    : shop ? store(vec3(fr.x * bayW, fr.y * H, 0.), dl, size, bay.y < .5 && bh > .4 ? 6. : 5., bh, lampy) : room(vec3(fr.x * bayW, fr.y * H, 0.), dl, size, bh);
  float power = uLamp.y, on, tv = 0.; vec3 warm;
  if (shop) { on = bay.y < .5 ? 1. : step(bh, mix(1., .3, power)); warm = mix(vec3(1., .86, .62), vec3(.86, .95, 1.), step(.4, bh)); }
  else {
    on = step(bh, uMood.x * power + .015); float k = fract(bh * 13.7);
    warm = k < .55 ? vec3(1., .66, .34) : vec3(.9, .94, 1.); tv = step(.88, k);
  }
  vec3 inner = rm * (shop ? .22 : .1) * (1. - power * .85);
  vec3 lit = (rm * warm * (shop ? .85 : .62) + warm * lampy * 2.2) * on * (shop ? mix(.32, .74, power) : power);
  lit = mix(lit, rm * vec3(.25, .42, .9) * (.5 + .4 * bcNoise(vec2(uSky.w * 5., bh * 99.))) * on * power, tv);
  if (!shop) { // curtains
    float kind = fract(bh * 5.3), side = abs(fr.x - .5) * 2., folds = .82 + .18 * sin(fr.x * bayW * 46. + bh * 6.);
    float lace = kind < .6 ? .78 : kind < .75 ? 0. : .35;
    vec3 cloth = mix(vec3(.8, .78, .72), vec3(.62, .52, .4) * (.6 + fract(bh * 31.)), step(.32, side) * step(.3, fract(bh * 3.1)));
    float cover = max(lace * step(side, 2.), step(.3, side) * step(.3, fract(bh * 3.1)) * .97);
    if (kind > .9) { cover = 1.; cloth = vec3(.7, .68, .6) * (.75 + .25 * step(.2, fract(fr.y * 34.))); }
    inner = mix(inner, cloth * folds * .3 * (1. - power * .9), cover);
    lit = mix(lit, cloth * folds * warm * .5 * on * power, cover * .86);
  }
  // From afar a window is a point of light, not the average of its panes and curtains.
  if (!shop) lit *= 1. + 1.5 * smoothstep(50., 260., vFogDepth);
  wall = mix(wall, inner, glassMask); glassGlow = lit * glassMask;
}
diffuseColor.rgb = wall;`,
      '-roughnessmap_fragment': 'float roughnessFactor = mix(max(fb.b, .45), .06, glossy);',
      normal_fragment_maps: /* glsl */ `
{ vec2 nn = (fb.rg * 2. - 1.) * smoothstep(160., 40., vFogDepth);
  vec3 tn = vec3(vWN.z, 0., -vWN.x); vec3 wn = normalize(vWN + tn * nn.x * .9 + vec3(0., 1., 0.) * nn.y * .9);
  // No two panes hang quite straight; reflections break from window to window.
  wn = normalize(wn + (tn * (bh - .5) + vec3(0., fract(bh * 7.) - .5, 0.)) * .05 * glossy);
  if (abs(vWN.y) < .5) normal = normalize(mat3(viewMatrix) * wn); }`,
      emissivemap_fragment: 'totalEmissiveRadiance += glassGlow;',
      lights_physical_fragment: /* glsl */ `
material.specularColor = mix(material.specularColor, vec3(.13, .14, .15), glossy);
bcAO = mix(1., smoothstep(-.6, 2.4, above) * .35 + .65, 1. - glassMask);
bcAO *= 1. - .6 * uSky.x * smoothstep(2., 10., above) * (1. - glassMask); // above the lamps a wall is a dark thing with lit windows`,
    },
  });
}

/* ---------- roofs ---------- */

const TILE_TONES = ['#9c6a55', '#a87560', '#8f5f4e', '#b08570', '#84594b', '#a27460', '#96705f', '#8a7a6f'].map((h) => new THREE.Color(h));

/** Screed, bitumen felt, silver paint and the red of roofing paint. */
const FLAT_TONES = ['#a09d95', '#8f8c85', '#aaa69c', '#77756f', '#9b9184', '#b3b0a8', '#8d7468'].map((h) => new THREE.Color(h));

const roofTone = (b) => {
  const tone = b.roof ? TILE_TONES[Math.floor(hash(b.seed + 5) * TILE_TONES.length)] : FLAT_TONES[Math.floor(hash(b.seed + 5) * FLAT_TONES.length)];
  const age = 0.75 + hash(b.seed + 9) * 0.35;
  return [tone.r, tone.g, tone.b].map((v) => v * age);
};

function roofs(world, tileOf, group) {
  const dv = new DataView(world.roofsBin);
  let next = 4;
  for (const b of world.buildings) {
    if (b.style !== 'canopy' && !b.own && !(b.name && b.style === 'mosque')) tileOf(b).roofs.push([b, next]);
    next += 4 + dv.getUint16(next, true) * 6 + dv.getUint16(next + 2, true) * 2;
  }
  const mat = roofMaterial();
  G.mats.roofs = mat;
  return function* (list) {
    const p = { pos: new Grow(Float32Array, 6000), nor: new Grow(Int8Array, 6000), uv: new Grow(Float32Array, 4000), col: new Grow(Uint8Array, 6000), lay: new Grow(Uint8Array, 2000) };
    let n = 0;
    for (const [b, o] of list) {
      roof(p, b, dv, o);
      if (++n % 8 === 0) yield;
    }
    if (!p.lay.n) return [];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p.pos.cut(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.nor.cut(), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(p.uv.cut(), 2));
    g.setAttribute('color', new THREE.BufferAttribute(p.col.cut(), 3, true));
    g.setAttribute('layer', new THREE.BufferAttribute(p.lay.cut(), 1));
    return [add(group, g, mat)];
  };
}

function roof(p, b, dv, o) {
    const ni = dv.getUint16(o + 2, true);
    const vo = o + 4;
    const io = vo + dv.getUint16(o, true) * 6;
    const hip = b.roof;
    const col = roofTone(b).map(byte);
    const at = (i) => {
      const q = vo + dv.getUint16(io + i * 2, true) * 6;
      return [b.pts[0] + dv.getInt16(q, true) / 50, b.top + dv.getInt16(q + 4, true) / 100, b.pts[1] + dv.getInt16(q + 2, true) / 50];
    };
    const edges = new Map();
    for (let i = 0; i < ni; i += 3) {
      let [a, c, d] = [at(i), at(i + 1), at(i + 2)];
      let n = cross(a, c, d);
      if (n[1] < 0) {
        [c, d] = [d, c];
        n = n.map((v) => -v);
      }
      if (hip) n = calm(a, c, d, n);
      tri(p, a, c, d, n, hip ? LAYER.rooftile : LAYER.roofflat, col);
      if (hip)
        for (const [u, v] of [[a, c], [c, d], [d, a]]) {
          const ku = u.join();
          const kv = v.join();
          if (edges.has(`${kv}|${ku}`)) edges.delete(`${kv}|${ku}`);
          else edges.set(`${ku}|${kv}`, [u, v]);
        }
    }
    // Board and gutter along the open edge.
    const trim = hash(b.seed + 2) < 0.5 ? [225, 222, 214] : [120, 84, 60];
    for (const [u, v] of edges.values()) {
      if (Math.max(u[1], v[1]) > b.top + 0.6) continue;
      const L = Math.hypot(v[0] - u[0], v[2] - u[2]);
      if (L < 0.05) continue;
      const n = [-(v[2] - u[2]) / L, 0, (v[0] - u[0]) / L];
      const lo = (q) => [q[0], q[1] - 0.2, q[2]];
      tri(p, lo(u), lo(v), v, n, 99, trim);
      tri(p, lo(u), v, u, n, 99, trim);
    }
}

/** Every building once more as a bare box with a lid, for the tiles that are too far away or not built yet. In sheets of
 *  three by three tiles, the large houses first: from afar only those are drawn. */
function plain(world, group, flags) {
  const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide }), {
    key: 'plainwalls',
    uniforms: { near: { value: flags.texture } },
    vertex: 'attribute vec2 at; uniform sampler2D near;',
    vs: { project_vertex: 'if (texture2D(near, at).r > .5) gl_Position = vec4(0., 0., 2., 1.);' },
  });
  const S = T * 3;
  const sheets = new Map();
  for (const b of world.buildings) {
    if (b.style === 'canopy') continue;
    const [i, j] = [Math.floor((b.x - world.x0) / S), Math.floor((b.z - world.z0) / S)];
    const k = j * 1000 + i;
    if (!sheets.has(k)) sheets.set(k, { i, j, list: [] });
    sheets.get(k).list.push([Math.sqrt((b.top - b.base) * Math.max(b.x1 - b.x0, b.z1 - b.z0)), b]);
  }
  for (const { i: si, j: sj, list } of sheets.values()) {
    list.sort((a, b) => b[0] - a[0]);
    const pos = [];
    const col = [];
    const at = [];
    const idx = [];
    const ends = [];
    for (const [, b] of list) {
      const o = pos.length / 3;
      const wall = b.c1.map((v) => byte(lin(v) * 0.62));
      const lid = roofTone(b).map((v) => byte(v * (b.roof ? 0.7 : 0.5)));
      const put = (x, y, z, c) => (pos.push(x, y, z), col.push(...c), at.push((b.x - world.x0) / (flags.nx * T), (b.z - world.z0) / (flags.nz * T)));
      for (const [y, c] of [[b.base - 1, wall], [b.top, wall], [b.top, lid]]) for (let i = 0; i < b.n; i++) put(b.pts[i * 2], y, b.pts[i * 2 + 1], c);
      put(b.x, b.top + (b.roof ? Math.min(2.6, Math.hypot(b.x1 - b.x0, b.z1 - b.z0) * 0.12) : 0), b.z, lid);
      for (let i = 0; i < b.n; i++) {
        const j = (i + 1) % b.n;
        const n = b.n;
        idx.push(o + i, o + j, o + n + j, o + i, o + n + j, o + n + i, o + 2 * n + i, o + 2 * n + j, o + 3 * n);
      }
      ends.push(idx.length);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col), 3, true));
    g.setAttribute('at', new THREE.Float32BufferAttribute(at, 2));
    g.setIndex(idx);
    const mesh = add(group, g, mat, { cast: false });
    mesh.renderOrder = ORDER.far;
    const sizes = Float32Array.from(list, (l) => l[0]);
    const [x0, z0] = [world.x0 + si * S, world.z0 + sj * S];
    // Nothing smaller than about two points of a full screen.
    const level = (d) => {
      const n = d < 1200 ? sizes.length : atLeast(sizes, d / 470);
      return [0, n ? ends[n - 1] : 0];
    };
    G.far.add(mesh, [x0, z0, x0 + S, z0 + S], level, flags.covers(x0, z0, Math.min(x0 + S, world.x1), Math.min(z0 + S, world.z1)));
  }
}

function cross(a, b, c) {
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [u, v, w] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [y * w - z * v, z * u - x * w, x * v - y * u];
  const L = Math.hypot(...n) || 1;
  return n.map((q) => q / L);
}
/** Every jog of a wall leaves a narrow dent in the roof above it. No tiler builds those: slivers are lit nearly like a level roof. */
function calm(a, b, c, n) {
  const side = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(q[0] - p[0], q[2] - p[2]));
  const area = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]));
  const k = Math.min(1, Math.max(0, 1.9 - area / Math.max(...side)));
  if (!k) return n;
  const m = [n[0] * (1 - 0.8 * k), n[1], n[2] * (1 - 0.8 * k)], L = Math.hypot(...m);
  return m.map((v) => v / L);
}
function tri(p, a, b, c, n, layer, col) {
  const s = Math.hypot(n[0], n[2]);
  // u runs along the eaves, v up the slope.
  const [dx, dz] = s > 0.05 ? [n[0] / s, n[2] / s] : [1, 0];
  const at = p.lay.more(3);
  p.pos.more(9);
  p.nor.more(9);
  p.uv.more(6);
  p.col.more(9);
  for (let k = 0; k < 3; k++) {
    const q = k === 0 ? a : k === 1 ? b : c, o = (at + k) * 3;
    for (let e = 0; e < 3; e++) {
      p.pos.a[o + e] = q[e];
      p.nor.a[o + e] = Math.round(n[e] * 127);
      p.col.a[o + e] = col[e];
    }
    p.uv.a[(at + k) * 2] = q[0] * -dz + q[2] * dx;
    p.uv.a[(at + k) * 2 + 1] = -(q[0] * dx + q[2] * dz) / Math.max(n[1], 0.2);
    p.lay.a[at + k] = layer;
  }
}

function roofMaterial() {
  const { groundA, groundB, metres } = G.tex;
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), {
    key: 'roofs',
    uniforms: { gA: { value: groundA }, gB: { value: groundB } },
    vertex: 'attribute float layer; flat varying float vLayer; varying vec2 vR; flat varying vec3 vRN;',
    vs: { begin_vertex: 'vLayer = layer; vR = uv; vRN = normal;' },
    fragment: `precision highp sampler2DArray; uniform sampler2DArray gA, gB; flat varying float vLayer; varying vec2 vR; flat varying vec3 vRN;`,
    fs: {
      '-map_fragment': '',
      color_fragment: /* glsl */ `
bool under = !gl_FrontFacing, board = vLayer > 50., pan = vLayer < ${LAYER.rooftile}.5 && !under;
float rough = .9, near = 1.; vec2 tn = vec2(0.);
if (under) diffuseColor.rgb = vec3(.62, .6, .55) * .8;
else if (pan) {
  // Marseille tiles from a photograph, with rows and single tiles toned by hand.
  vec2 t = vR / ${metres[LAYER.rooftile]}; float px = length(fwidth(t * 11.)); near = smoothstep(1.6, .4, px);
  vec3 tq = vec3(t.x, -t.y, ${LAYER.rooftile}.), mean = textureLod(gA, tq, 9.).rgb;
  vec3 pic = texture(gA, tq).rgb / max(mix(mean, textureLod(gA, tq, 5.).rgb, .6), .02);
  float big = bcNoise(vWPos.xz * .5) * .6 + bcNoise(vWPos.xz * 2.1) * .4;
  diffuseColor.rgb *= mix(vec3(1.), pic, .35 + .6 * near) * mix(.74, 1.14, big);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .13, .09), smoothstep(.62, .9, big) * .4); // moss and soot
  tn = (texture(gB, tq).rg * 2. - 1.) * near;
} else if (!board) {
  // Divided by its own coarse levels: joints stay, the repeating blotches go.
  vec3 q = vec3(vWPos.xz / ${metres[LAYER.roofflat]}., ${LAYER.roofflat}.);
  vec3 mean = textureLod(gA, q, 9.).rgb, sharp = texture(gA, q).rgb * mean / max(textureLod(gA, q, 5.).rgb, .03);
  diffuseColor.rgb *= mix(mean, sharp, .12 + .16 * smoothstep(110., 15., vFogDepth)) * 4.2 * mix(.82, 1.1, bcNoise(vWPos.xz * .3));
  // Felt laid in strips, puddle rims, soot; the strips blur away with distance.
  float lane = vWPos.x * .93 + vWPos.z * .37, lapW = fwidth(lane) + .012;
  float lap = 1. - smoothstep(0., lapW, abs(fract(lane) - .5) - .5 + lapW);
  float stain = bcNoise(vWPos.xz * .17 + 31.) * .6 + bcNoise(vWPos.xz * .9 + 5.) * .4;
  diffuseColor.rgb *= mix(1.08, .74, smoothstep(.45, .85, stain)) * (1. - .28 * lap * smoothstep(.5, .05, lapW));
}`,
      '-roughnessmap_fragment': 'float roughnessFactor = rough;',
      normal_fragment_maps: /* glsl */ `
if (pan) { vec3 al = normalize(vec3(-vRN.z, 0., vRN.x) + 1e-4); vec3 up = cross(al, vRN); normal = normalize(normal + mat3(viewMatrix) * (al * tn.x - up * tn.y) * .8); }`,
      lights_physical_fragment: 'if (under) bcAO = .55;',
    },
  });
}

/* ---------- shop signs ---------- */

const COLS = 8;
const SIGN = [512, 64];
const OWN_INK = [['#7a1420', '#fff'], ['#123f2c', '#f7e7b0'], ['#f3ead2', '#5a2a12'], ['#173a6b', '#fff'], ['#2a2a2c', '#f2c14e'], ['#8a4b12', '#fff3dc'], ['#0f5a66', '#fff']].map(([sign, text]) => ({ sign, text }));

function signs(world, group) {
  const index = new Map();
  for (const s of world.shops) if (!index.has(s.sign)) index.set(s.sign, index.size);
  for (const id in OWN) index.set(`own:${id}`, index.size);
  const workshops = trades(world);
  world.facades.map.needsUpdate = true;
  for (const s of workshops) if (!index.has(s.sign)) index.set(s.sign, index.size);
  const rows = Math.ceil(index.size / COLS);
  const c = document.createElement('canvas');
  c.width = SIGN[0] * COLS;
  c.height = Math.max(1, rows) * SIGN[1];
  const x = c.getContext('2d');
  for (const [key, i] of index) {
    const [type, n] = key.split(':');
    const at = [(i % COLS) * SIGN[0], Math.floor(i / COLS) * SIGN[1]];
    if (type === 'own') {
      const k = Object.keys(OWN).indexOf(n);
      drawSign(x, ...at, OWN_INK[k % OWN_INK.length], ...OWN[n], k);
      continue;
    }
    if (type === 'trade') {
      drawSign(x, ...at, OWN_INK[(+n * 5) % OWN_INK.length], TRADES[n][0], TRADES[n][1], +n);
      continue;
    }
    const s = SHOPS[type];
    drawSign(x, ...at, s, s.names[+n], s.sub[+n % s.sub.length], +n);
  }
  const map = releaseTexture(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const box = propMaterial({ key: 'sign', map, fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor.rgb = vColor; diffuseColor.rgb *= .92;' } });
  const parts = new Map();
  const marks = new Map();
  const corner = (i) => [(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / rows];
  /** Gives a shop the sign of a place of the story, also once the signs hang. */
  world.resign = (s, id) => {
    if (!OWN[id]) return;
    const [m, first, u, v, band] = marks.get(s);
    const [u1, v1] = corner(index.get(`own:${id}`));
    const uv = built.get(m).getAttribute('uv');
    for (let q = first; q < first + 4; q++) uv.setXY(q, uv.getX(q) + u1 - u, uv.getY(q) + v1 - v);
    uv.needsUpdate = true;
    const col = built.get(m).getAttribute('color');
    for (let q = band; q < band + 4; q++) col.setXYZ(q, ...board(`own:${id}`));
    col.needsUpdate = true;
    [s.name, s.sub] = OWN[id];
    s.sign = `own:${id}`;
  };
  const painted = new THREE.Color();
  /** Colour of the board a name is printed on. */
  const board = (key) => {
    const [type, n] = key.split(':');
    const [s, i] = type === 'own' ? [OWN_INK[Object.keys(OWN).indexOf(n) % OWN_INK.length], Object.keys(OWN).indexOf(n)] : [SHOPS[type], +n];
    return painted.set(i % 4 === 3 ? s.text : s.sign).toArray();
  };
  for (const s of [...world.shops, ...workshops]) {
    const k = Math.floor((s.x - world.x0) / T) * 1000 + Math.floor((s.z - world.z0) / T);
    if (!parts.has(k)) parts.set(k, new Mesher({ extra: true }));
    const m = parts.get(k);
    const i = index.get(s.sign);
    const { w, h, y } = signBox(s);
    const [u, v] = corner(i);
    const start = m.count;
    m.at(s.x, y, s.z, s.heading, () => {
      // One band of boards over all shops of a front; the names keep their size.
      const [W, H] = s.gate ? [w, h] : [s.w - 0.03, BAND];
      const o = m.count;
      m.data = M.plain;
      m.color = s.gate ? [0.16, 0.16, 0.17] : board(s.sign);
      m.quad([-W / 2, -H / 2, 0.15], [W / 2, -H / 2, 0.15], [W / 2, H / 2, 0.15], [-W / 2, H / 2, 0.15]);
      m.data = M.iron;
      m.color = [0.16, 0.16, 0.17];
      m.box(0, 0, 0.075, W, H, 0.15, '+z-z');
      for (let q = o * 2; q < m.t.length; q += 2) m.t[q] = -1;
    });
    marks.set(s, [m, m.count, u, v, start]);
    m.at(s.x, y, s.z, s.heading, () => {
      m.color = [1, 1, 1];
      m.data = s.shut ? M.plain : [0, 0.45, 0, 0.16];
      const a = [w / 2, h / 2, 0.16];
      m.quad([-a[0], -a[1], a[2]], [a[0], -a[1], a[2]], [a[0], a[1], a[2]], [-a[0], a[1], a[2]], 1 / COLS - 0.002, 1 / rows - 0.0004, u + 0.001, v + 0.0002);
    });
  }
  const built = new Map();
  for (const m of parts.values())
    if (!m.empty) {
      built.set(m, m.build());
      built.get(m).userData.keep = true; // `resign` writes to it
      add(group, built.get(m), box, { cast: false, range: 260 });
      m.p = m.n = m.t = m.c = m.e = m.i = null; // only its name is needed from here on
    }
}

/** Boards over the shutters of small industrial buildings, no trade twice within sight of itself. */
function trades(world) {
  const list = (world.workshops = []);
  const { map, cells } = world.facades;
  const count = new Map();
  for (const g of world.gates) {
    const n = count.get(g.b) ?? 0;
    if (g.side < 1.5 || n > 3 || (n && !g.open) || hash(g.key + 5) > (g.open ? 0.85 : 0.4)) continue;
    let i = Math.floor(hash(g.key + 9) * TRADES.length);
    const near = new Set(list.filter((q) => Math.abs(q.x - g.x) < 150 && Math.abs(q.z - g.z) < 150).map((q) => q.i));
    for (let t = 0; t < TRADES.length && near.has(i); t++) i = (i + 1) % TRADES.length;
    count.set(g.b, n + 1);
    list.push({ x: g.x, y: g.y, z: g.z, heading: g.heading, i, sign: `trade:${i}`, name: TRADES[i][0], w: Math.min(4.6, g.side * 2), gate: g, shut: true });
    // Boards over neighbouring shutters share the wall.
    const last = list.at(-1);
    for (const q of list) {
      const d = Math.hypot(q.x - g.x, q.z - g.z);
      if (q !== last && q.gate.b === g.b && d < (q.w + last.w) / 2 + 0.1) q.w = last.w = Math.min(q.w, last.w, d - 0.1);
    }
    // Behind a raised shutter stands what the board promises.
    if (g.open) map.image.data[g.cell + 1] = cells[g.cell + 1] |= WORKS[TRADES[i][2]] << 1;
  }
  return list;
}

/** Height of the band of boards over the shops of a house. */
const BAND = 0.76;

/** Size of a shop's sign and the height of its middle. */
export function signBox(s) {
  if (s.gate) {
    const w = s.w - 0.16;
    return { h: w / 8.4, w, y: s.y + 3.92 };
  }
  const h = Math.min(0.74, (s.w - 0.25) / 8);
  return { h, w: Math.min(s.w - 0.16, h * 9.5), y: Math.min(s.top - 0.45, s.y + 3.12) };
}

function drawSign(x, ox, oy, s, name, sub, n) {
  const [w, h] = SIGN;
  x.save();
  x.beginPath();
  x.rect(ox, oy, w, h);
  x.clip();
  x.translate(ox, oy);
  const flip = n % 4 === 3;
  const back = flip ? s.text : s.sign;
  const ink = flip ? s.sign : s.text;
  x.fillStyle = back;
  x.fillRect(0, 0, w, h);
  // The printed vinyl of those years: a gloss gradient, a stripe, two typefaces, the phone number.
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,.22)');
  g.addColorStop(0.48, 'rgba(255,255,255,.04)');
  g.addColorStop(0.5, 'rgba(0,0,0,.06)');
  g.addColorStop(1, 'rgba(0,0,0,.2)');
  if (n % 3) {
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  x.fillStyle = ink;
  if (n % 3 === 1) x.fillRect(0, h - 5, w, 2.5);
  x.textBaseline = 'middle';
  const fonts = ['900 38px Arial', 'bold 40px "Trebuchet MS", sans-serif', 'italic bold 40px Georgia, serif', '900 38px "Arial Black", Arial', 'bold 40px "Comic Sans MS", cursive', 'bold 38px Verdana'];
  const text = n % 2 ? name.toLocaleUpperCase('tr') : name;
  x.font = fonts[n % fonts.length];
  const tw = Math.min(x.measureText(text).width, w * 0.74);
  const wide = tw < w * 0.55;
  if (wide) {
    x.textAlign = 'left';
    x.fillText(text, 14, h * 0.5, w * 0.6);
    x.textAlign = 'right';
    x.font = 'bold 14px Arial';
    x.fillText(sub, w - 12, h * 0.36, w * 0.4 - 20);
    // No subscriber's number starts with a nought, so nobody's telephone rings.
    x.fillText(`0224 0${40 + (n * 7) % 13} ${10 + ((n * 37) % 89)} ${10 + ((n * 53) % 89)}`, w - 12, h * 0.68);
  } else {
    x.textAlign = 'center';
    x.fillText(text, w / 2, h * 0.39, w - 24);
    x.font = 'bold 13px Arial';
    x.fillText(sub, w / 2, h * 0.79, w - 24);
  }
  x.restore();
}

export { F };
