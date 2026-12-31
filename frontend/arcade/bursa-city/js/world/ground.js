/** Ground tiles, kerbs, road paint, slabs over the underpass, the outskirts and the real mountains on the horizon. */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded, clamp, lerp } from '../core/g.js';
import { patch, U } from '../gfx/shading.js';
import { LAYER } from '../gfx/textures.js';
import { Mesher } from '../gfx/mesher.js';
import { gridIndex } from '../gfx/far.js';
import { releaseTexture } from '../gfx/release.js';
import { SURF, along } from './data.js';
import { Flags, ORDER } from './stream.js';
import { inCity } from './bounds.js';
import { buildOutskirts, inOutskirts, outerHeight } from './outskirts.js';
import { laneArrows, stops, turnOf } from './streetrules.js';

/** World surface index -> texture layer. */
const LAYERS = [
  LAYER.asphalt, LAYER.walk, LAYER.asphalt_old, LAYER.paved, LAYER.ballast,
  LAYER.turf, LAYER.grass, LAYER.concrete, LAYER.apron, LAYER.yard, LAYER.yard,
  // Fields and farm tracks are drawn from the picture of the yards; the shader tells them apart by these numbers.
  14, 15, 13,
];

/** Mean colour of each surface as seen from afar, the eleventh for what lies under buildings. */
const FAR_TONES = [
  [82, 82, 83], [126, 121, 113], [90, 90, 90], [132, 124, 114], [108, 102, 96], [70, 98, 56], [86, 98, 58],
  [126, 123, 116], [122, 118, 110], [104, 102, 72], [96, 90, 82],
  [110, 112, 60], [112, 88, 64], [128, 114, 90],
];

export function groundMaterial(opts = {}) {
  const T = G.tex;
  const scale = new Float32Array(16).fill(1);
  T.metres.forEach((m, i) => (scale[i] = 1 / m));
  scale[13] = scale[14] = scale[15] = scale[LAYER.yard];
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, userData: { order: 'ground' }, ...opts }), {
    key: 'ground',
    uniforms: { gA: { value: T.groundA }, gB: { value: T.groundB }, gScale: { value: scale } },
    vertex: 'attribute float layer; flat varying float vLayer;',
    fragment: /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray gA; uniform sampler2DArray gB; uniform float gScale[16]; flat varying float vLayer;
#define PUDDLES
#define WETSHINE (li < 3 ? .2 : .34)
#define LAMP_TINT (li == 5 || li == 6 || li == 9 ? vec3(.5, .57, .52) : vec3(1.))
#define SNOWMASK (vLayer < 1.5 ? .35 : 1.)`,
    vs: { begin_vertex: 'vLayer = layer;' },
    fs: {
      map_fragment: /* glsl */ `
int li = int(vLayer + .5), rural = li > 12 ? li : 0; if (li > 12) li = 9;
if (li == 5 && vWPos.x < -3100. && vWPos.z > 6100.) li = 6; // the wrestlers of Çalı meet on a meadow
vec3 gn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
vec2 flatw = abs(gn.y) > .35 ? vec2(vWPos.x, -vWPos.z) : vec2(dot(vWPos.xz, normalize(vec2(-gn.z, gn.x) + 1e-5)), vWPos.y); // kerb faces
vec2 guv = flatw * gScale[li];
float far = smoothstep(14., 80., vFogDepth);
float big = bcNoise(vWPos.xz * .06) * .6 + bcNoise(vWPos.xz * .23) * .4;
float lay = li == 1 ? 0. : float(li); // side streets: the same asphalt, bleached and patched
vec4 ga = texture(gA, vec3(guv, lay));
vec4 gb = texture(gB, vec3(guv, lay));
if (li != 2 && li != 3 && li != 8) {
  // A second, turned reading breaks up the repeat.
  vec2 g2 = mat2(.8, .6, -.6, .8) * guv * .37 + 7.3;
  float k = smoothstep(.35, .65, bcNoise(vWPos.xz * .31 + 9.)) * .75;
  ga = mix(ga, texture(gA, vec3(g2, lay)), k); gb = mix(gb, texture(gB, vec3(g2, lay)), k * .8);
}
// Blotches larger than a hand's width give the tile away: divide them out of soil and grass.
if (li == 5 || li == 6 || li == 9 || li == 0) {
  vec3 low = textureLod(gA, vec3(guv, lay), 5.).rgb;
  ga.rgb *= mix(vec3(1.), clamp(textureLod(gA, vec3(.5, .5, lay), 9.).rgb / max(low, .02), .4, 2.2), li == 0 ? .6 : .85);
}
// From afar only the mean colour and large blotches remain, or the pattern would show as a grid.
vec3 mean = textureLod(gA, vec3(.5, .5, lay), 9.).rgb;
if (li < 2) { ga.rgb *= vec3(2.05, 2.07, 2.1); mean *= vec3(2.05, 2.07, 2.1); } // the pictures show fresh tar; these streets are some years old
if (li == 2) { // every quarter was paved in another year: interlocking bricks, red and grey cobbles, square slabs, hexagons
  vec2 kerb_ = vWPos.xz + (vec2(bcNoise(vWPos.xz * .011), bcNoise(vWPos.zx * .011 + 40.)) - .5) * 190.;
  float quarter = bcHash(floor(kerb_ / 390.) + 11.);
  bool grand = abs(vWPos.x - (vWPos.z > -450. ? 1590. - .15 * min(vWPos.z, 600.) : 1455. - .44 * vWPos.z)) < 52. && vWPos.z < 960.; // the pavements of Fatih Sultan Mehmet Bulvarı are laid in red and grey stone
  int kind_ = grand ? 1 : quarter < .4 ? 0 : quarter < .58 ? 1 : quarter < .84 ? 2 : 3;
  if (kind_ > 0) {
    vec2 sz = kind_ == 1 ? vec2(.2, .1) : vec2(.4), q = vWPos.xz / sz, id, e; float pick_;
    if (kind_ == 3) { // hexagons
      vec2 h = vWPos.xz / .26, s_ = vec2(1., 1.7320508), a_ = mod(h, s_) - s_ * .5, b_ = mod(h - s_ * .5, s_) - s_ * .5, g_ = dot(a_, a_) < dot(b_, b_) ? a_ : b_;
      id = floor((h - g_) * 4. + .5); vec2 o_ = abs(g_); e = vec2(.5 - max(o_.x, dot(o_, vec2(.5, .8660254)))) * .26; sz = vec2(.26);
    } else {
      q.x += .5 * mod(floor(q.y), 2.); id = floor(q); vec2 f_ = fract(q); e = min(f_, 1. - f_) * sz;
    }
    pick_ = bcHash(id); float joint = smoothstep(.0015, .007, min(e.x, e.y)), wide = fwidth(vWPos.x) + fwidth(vWPos.z), sharp = smoothstep(.1, .015, wide);
    float grain = dot(ga.rgb, vec3(.333)) / max(dot(textureLod(gA, vec3(guv, lay), 6.).rgb, vec3(.333)), .02);
    float band = step(.72, fract(vWPos.x * .19 + vWPos.z * .19)); // a course of the other colour every few metres
    vec3 stone = kind_ == 1 ? mix(vec3(.3, .29, .275), vec3(.27, .135, .105), step(.62, mix(pick_, band, .45)))
      : kind_ == 2 ? mix(vec3(.36, .345, .32), vec3(.27, .26, .245), step(.8, pick_)) : mix(vec3(.31, .3, .28), vec3(.24, .22, .2), step(.7, pick_));
    stone *= mix(1., .82 + .36 * bcHash(id + 5.), sharp);
    ga.rgb = stone * mix(1., clamp(grain, .7, 1.3), .5) * mix(1., mix(.42, 1., joint), sharp);
    mean = stone; gb.rg = mix(gb.rg, vec2(.5), .75);
  }
}
if (li == 4) { ga.rgb *= vec3(1.75, 1.68, 1.55); mean *= vec3(1.75, 1.68, 1.55); } // pale limestone between the rails
ga.rgb = mix(ga.rgb, mean * mix(.86, 1.14, bcNoise(vWPos.xz * .5)), far * (li == 2 || li == 3 ? .5 : .92));
if (li < 2) {
  float worn = smoothstep(.35, .75, bcNoise(vWPos.xz * .045 + 31.) * .7 + bcNoise(vWPos.xz * .4) * .3);
  ga.rgb = mix(ga.rgb, ga.rgb * vec3(1.2, 1.19, 1.17) + .006, li == 1 ? .55 + .45 * worn : worn * .6);
  vec2 cell = floor(vWPos.xz / vec2(7., 5.)); vec2 f = vWPos.xz / vec2(7., 5.) - cell; float r = bcHash(cell);
  if (fract(r * 31.) >= (li == 1 ? .82 : .93)) { // trenches dug up and closed again
    vec2 q = abs(f - .5 - (vec2(r, fract(r * 7.)) - .5) * .4) * vec2(7., 5.) - vec2(.4 + r, .3 + fract(r * 9.) * .7) - bcNoise(vWPos.xz * 3.) * .12;
    ga.rgb = mix(ga.rgb, mean * .8, smoothstep(.05, -.02, max(q.x, q.y)) * .7);
  }
  float open_ = far < .95 ? smoothstep(.5, .66, bcNoise(vWPos.xz * .33 + 57.)) : 0.;
  if (open_ > 0.) { // cracks: jagged, of changing width, and never a closed ring
    vec2 cp = vWPos.xz * vec2(.62, .4) + bcNoise(vWPos.xz * 3.) * .3 + bcNoise(vWPos.zx * 13.) * .045;
    float c0 = bcNoise(cp) - .5; vec2 cg = vec2(bcNoise(cp + vec2(.04, 0.)) - .5 - c0, bcNoise(cp + vec2(0., .04)) - .5 - c0) / .04;
    float cw = abs(c0) / max(length(cg), .45) * 2.;
    ga.rgb *= mix(1., .5, smoothstep(.004 + .022 * open_, .002, cw) * open_ * (1. - far) * (.4 + .6 * worn));
  }
}
if (li == 5 || li == 6 || li == 9) {
  float l = dot(ga.rgb, vec3(.3, .6, .1));
  ga.rgb = mix(vec3(l) * vec3(1.02, 1.06, .78), ga.rgb, li == 5 ? .7 : .55) * 1.45;
  if (li != 5) ga.rgb *= mix(vec3(1.), mix(vec3(.82, 1., .7), vec3(1.12, 1.08, .78), big), .8);
  if (li != 5 && rural == 0) ga.rgb *= li == 9 ? vec3(.88, .99, .78) : vec3(.9, .94, .84);
}
if (rural == 13) ga.rgb = mix(vec3(dot(ga.rgb, vec3(.33))), ga.rgb, .5) * vec3(1.5, 1.32, 1.08); // a farm track
else if (rural > 0) { // the plots of tools/build_world.py: 36 x 120 m, one direction for each square of 480 m
  vec2 sq = floor(vWPos.xz / 480.); float a = mod(sq.x * 3. + sq.y * 5., 7.) * .42; vec2 cs = vec2(cos(a), sin(a));
  vec2 f = vec2(dot(vWPos.xz, cs), dot(vWPos.xz, vec2(-cs.y, cs.x))), plot = floor(f / vec2(72., 120.));
  float luck = bcHash(plot + sq * 7.1), close = 1. - smoothstep(30., 95., vFogDepth), thin = fwidth(f.x), rough = bcNoise(vWPos.xz * 1.7);
  // Rows finer than two pixels would only beat against the picture.
  if (rural == 15) {
    close *= 1. - smoothstep(.12, .27, thin);
    float w = sin(f.x * 6.2832 / .55 + rough); vec3 earth = mix(vec3(.21, .135, .08), vec3(.31, .215, .135), luck);
    ga.rgb = earth * (.75 + .3 * ga.g / max(mean.g, .05)) * (1. + .3 * w * close);
  } else {
    float row = luck < .5 ? .3 : .75, w = abs(fract(f.x / row) - .5) * 2.; // rows of a crop: young wheat, stubble, maize or greens
    close *= 1. - smoothstep(.22, .5, thin / row);
    vec3 leaf = luck < .32 ? vec3(.17, .25, .06) : luck < .62 ? vec3(.47, .37, .18) : luck < .82 ? vec3(.1, .17, .05) : vec3(.27, .29, .1);
    ga.rgb = mix(leaf, vec3(.27, .19, .12), smoothstep(.45, .8, w + (rough - .5) * .5) * .65 * close) * (.8 + .4 * rough);
  }
}
if (vFogDepth < 11. && li < 9) { // grit and pores, for whoever looks down at his own feet
  vec2 fine = guv * 5.3 + 3.7; float grit = texture(gA, vec3(fine, lay)).g / max(textureLod(gA, vec3(.5, .5, lay), 9.).g, .02);
  ga.rgb *= mix(1., clamp(grit, .55, 1.5), (li < 3 ? .42 : .26) * smoothstep(11., 3., vFogDepth));
}
ga.rgb *= mix(.8, 1.12, big);
float gao = texture2D(uLampMap, (vWPos.xz - uRect.xy) * uRect.zw).a;
diffuseColor.rgb *= ga.rgb;`,
      '-roughnessmap_fragment': 'float roughnessFactor = gb.b;',
      normal_fragment_maps: /* glsl */ `
{ vec2 nn = (gb.rg * 2. - 1.) * (1. - far * .8);
  vec3 wnn = normalize(vec3(nn.x, 1.6, -nn.y)); vec3 base = normalize(normal * mat3(viewMatrix));
  normal = normalize(mat3(viewMatrix) * normalize(base + vec3(wnn.x, 0., wnn.z))); }`,
      lights_physical_fragment: 'bcAO = gao * mix(1., gb.a, .7);',
    },
  });
}

export function buildGround(world) {
  const group = new THREE.Group();
  group.name = 'ground';
  const mat = groundMaterial();
  G.mats = { ...G.mats, ground: mat };
  tiles(world, group, mat);
  kerbs(world, group, mat);
  slabs(world, group, mat);
  outskirts(world, group, mat);
  buildOutskirts(world, group, groundMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  paint(world, group);
  return group;
}

function add(group, geometry, mat, { cast = false, range = 0 } = {}) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = cast;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = ORDER[mat.userData.order] ?? 0;
  group.add(mesh);
  // Small things are switched off beyond `range` metres (see world/index.js).
  if (range) {
    mesh.userData.range = range;
    (G.ranged ??= []).push(mesh);
  }
  return mesh;
}

function tiles(world, group, mat) {
  const { plots } = world;
  const { lift, tile } = world.meta;
  const v = new THREE.Vector3();
  const flags = new Flags(world, tile);
  const { nx } = plots.about;
  for (const [i, j] of plots.tiles()) {
    const [x, z] = [world.x0 + i * tile, world.z0 + j * tile];
    G.stream.add(x, z, x + tile, z + tile, 640, () => build(i, j), (on) => flags.set(j * nx + i, on), { ready: () => plots.ready(i, j) });
  }
  plain(world, group, flags);

  function build(i, j) {
      const { xz, sid, index } = plots.read(i, j);
      const n = sid.length;
      const ox = world.x0 + i * tile;
      const oz = world.z0 + j * tile;
      const pos = new Float32Array(n * 3);
      const nor = new Int8Array(n * 3);
      const lay = new Uint8Array(n);
      for (let q = 0; q < n; q++) {
        const x = ox + xz[q * 2] / 100;
        const z = oz + xz[q * 2 + 1] / 100;
        world.normal(x, z, v);
        pos.set([x, world.terrain(x, z) + lift[sid[q]], z], q * 3);
        nor.set([v.x * 127, v.y * 127, v.z * 127], q * 3);
        lay[q] = LAYERS[sid[q]];
      }
      const { p: sp, l: sl, i: si } = skirts(world, pos, sid, index);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(join(pos, sp), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(join(nor, sl.flatMap(() => [0, 127, 0])), 3, true));
      g.setAttribute('layer', new THREE.BufferAttribute(join(lay, sl), 1));
      g.setIndex(new THREE.BufferAttribute(join(index, si), 1));
      return [add(group, g, mat)];
  }
}

/** The ground beyond the detailed tiles: one picture of all surfaces, four metres to the texel. */
function plain(world, group, flags) {
  const Q = 4;
  const [w, h] = [Math.floor(world.sw / Q), Math.floor(world.sh / Q)];
  const lit = Float64Array.from({ length: 256 * 3 }, (_, i) => ((FAR_TONES[Math.floor(i / 3)] ?? FAR_TONES[9])[i % 3] / 255) ** 2.2);
  const surf = world.surf;
  const d = new Uint8Array(w * h * 4);
  // Most squares are one surface all through: their colour is known beforehand.
  const whole = new Uint32Array(256);
  const one = new Uint8Array(whole.buffer);
  for (let t = 0; t < 256; t++) one.set([0, 1, 2].map((k) => 255 * ((lit[t * 3 + k] * Q * Q) / (Q * Q)) ** (1 / 2.2)).concat(255), t * 4);
  const out = new Uint32Array(d.buffer);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const s = j * Q * world.sw + i * Q;
      const first = surf[s];
      let same = true;
      for (let b = 0, q = s; same && b < Q; b++, q += world.sw) same = surf[q] === first && surf[q + 1] === first && surf[q + 2] === first && surf[q + 3] === first;
      if (same) {
        out[j * w + i] = whole[first];
        continue;
      }
      let [r, g, l] = [0, 0, 0];
      for (let b = 0; b < Q; b++)
        for (let a = 0; a < Q; a++) {
          const t = surf[s + b * world.sw + a] * 3;
          r += lit[t];
          g += lit[t + 1];
          l += lit[t + 2];
        }
      const o = (j * w + i) * 4;
      d[o] = 255 * (r / (Q * Q)) ** (1 / 2.2);
      d[o + 1] = 255 * (g / (Q * Q)) ** (1 / 2.2);
      d[o + 2] = 255 * (l / (Q * Q)) ** (1 / 2.2);
      d[o + 3] = 255;
    }
  const map = releaseTexture(new THREE.DataTexture(d, w, h, THREE.RGBAFormat));
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  const mat = patch(new THREE.MeshStandardMaterial({ map, roughness: 0.95, userData: { order: 'far' } }), {
    key: 'plain',
    uniforms: { near: { value: flags.texture }, gA: { value: G.tex.groundA } },
    fragment: 'precision highp sampler2DArray; uniform sampler2D near; uniform sampler2DArray gA;',
    fs: {
      map_fragment: `if (texture2D(near, vMapUv).r > .5) discard;
diffuseColor.rgb *= mix(.86, 1.12, bcNoise(vWPos.xz * .06) * .6 + bcNoise(vWPos.xz * .23) * .4);
float close = 1. - smoothstep(25., 90., vFogDepth);
if (close > 0.) { // whoever stands at the edge of the land sees blades beyond it, not a smear
  vec2 guv = vWPos.xz * ${(1 / G.tex.metres[LAYER.yard]).toFixed(4)};
  vec3 blades = mix(texture(gA, vec3(guv, ${LAYER.yard}.)).rgb, texture(gA, vec3(mat2(.8, .6, -.6, .8) * guv * .37, ${LAYER.yard}.)).rgb, smoothstep(.35, .65, bcNoise(vWPos.xz * .31)) * .7);
  diffuseColor.rgb *= mix(vec3(1.), clamp(blades / max(textureLod(gA, vec3(.5, .5, ${LAYER.yard}.), 9.).rgb, .02), .3, 2.2), close);
}`,
    },
  });
  const [S, N] = [20, 54];
  const [nx, nz] = [(world.x1 - world.x0) / S, (world.z1 - world.z0) / S];
  const v = new THREE.Vector3();
  for (let j0 = 0; j0 < nz; j0 += N)
    for (let i0 = 0; i0 < nx; i0 += N) {
      const m = new Mesher();
      const [w, h] = [Math.min(N, nx - i0), Math.min(N, nz - j0)];
      const vert = (i, j, low = 0) => {
        const [x, z] = [world.x0 + i * S, world.z0 + j * S];
        world.normal(x, z, v);
        m.vert(x, world.terrain(x, z) + 0.05 - low, z, v.x, v.y, v.z, i / nx, j / nz);
      };
      for (let j = j0; j <= j0 + h; j++) for (let i = i0; i <= i0 + w; i++) vert(i, j);
      for (const j of [j0, j0 + h]) for (let i = i0; i <= i0 + w; i++) vert(i, j, 12);
      for (const i of [i0, i0 + w]) for (let j = j0; j <= j0 + h; j++) vert(i, j, 12);
      // Every square near by, every second and every third one further off: at 1500 m forty metres are not much more than a finger wide.
      const levels = [1, 2, 3].map((step) => {
        const start = m.i.length;
        gridIndex(w, h, step, m.i);
        return [start, m.i.length - start];
      });
      const box = [world.x0 + i0 * S, world.z0 + j0 * S, world.x0 + (i0 + w) * S, world.z0 + (j0 + h) * S];
      G.far.add(add(group, m.build(), mat), box, (d) => levels[d < 1300 ? 0 : d < 2600 ? 1 : 2], flags.covers(...box));
    }
}

const join = (a, b) => {
  const out = new a.constructor(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};

/** Small vertical faces where a surface ends above its neighbour; without them the sky shines through the step. */
function skirts(world, pos, sid, index) {
  const { lift, tile } = world.meta;
  const open = new Map();
  for (let i = 0; i < index.length; i += 3)
    for (let e = 0; e < 3; e++) {
      const a = index[i + e];
      const b = index[i + ((e + 1) % 3)];
      if (!open.delete(b * 65536 + a)) open.set(a * 65536 + b, 1);
    }
  const out = { p: [], l: [], i: [] };
  let n = sid.length;
  for (const k of open.keys()) {
    const a = Math.floor(k / 65536);
    const b = k % 65536;
    const [ax, ay, az, bx, by, bz] = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    // The lowest surface has no edge to hide, and tiles continue in their neighbour.
    const rim = (u, v, o) => Math.abs(u - v) < 0.02 && Math.abs((u - o) / tile - Math.round((u - o) / tile)) < 0.0002;
    if (lift[sid[a]] < 0.01 || rim(ax, bx, world.x0) || rim(az, bz, world.z0) || n > 65000) continue;
    out.p.push(ax, ay, az, ax, ay - 0.22, az, bx, by - 0.22, bz, bx, by, bz);
    const y = LAYERS[sid[a]];
    out.l.push(y, y, y, y);
    out.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
    n += 4;
  }
  return out;
}

export function layered(mesher, layer) {
  const g = mesher.build();
  const a = typeof layer === 'number' ? new Uint8Array(mesher.count).fill(layer) : Uint8Array.from(layer);
  g.setAttribute('layer', new THREE.BufferAttribute(a, 1));
  return g;
}

/** Top of the kerb stones over the carriageway. */
export const KERB = 0.19;

function kerbs(world, group, mat) {
  const dv = new DataView(world.kerbsBin);
  const count = dv.getUint32(0, true);
  let o = 4;
  const T = 240;
  const W = 0.15;
  /** tile -> stones as ax, az, bx, bz; they take shape near the camera */
  const parts = new Map();
  for (let c = 0; c < count; c++) {
    const n = dv.getUint32(o, true);
    o += 4;
    let a = null;
    for (let i = 0; i < n; i++, o += 8) {
      const b = [dv.getInt32(o, true) / 20, dv.getInt32(o + 4, true) / 20];
      const L = a ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
      if (L > 0.05) {
        const key = Math.floor(b[0] / T) * 1000 + Math.floor(b[1] / T);
        if (!parts.has(key)) parts.set(key, []);
        parts.get(key).push(...a, ...b);
      }
      a = b;
    }
  }
  for (const [key, list] of parts) {
    const i = Math.round(key / 1000);
    const [x, z] = [i * T, (key - i * 1000) * T];
    G.stream.add(x, z, x + T, z + T, 320, () => {
      const m = new Mesher();
      for (let k = 0; k < list.length; k += 4) {
        const a = [list[k], list[k + 1]];
        const b = [list[k + 2], list[k + 3]];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // The carriageway lies at (-tz, tx) from the line, the stone on the other side.
        const tx = ((b[0] - a[0]) / L) * W;
        const tz = ((b[1] - a[1]) / L) * W;
        const ha = world.terrain(...a);
        const hb = world.terrain(...b);
        const ta = [a[0], ha + KERB - 0.005, a[1]];
        const tb = [b[0], hb + KERB - 0.005, b[1]];
        m.quad([a[0], ha - 0.05, a[1]], [b[0], hb - 0.05, b[1]], tb, ta);
        m.quad(ta, tb, [b[0] + tz, hb + KERB, b[1] - tx], [a[0] + tz, ha + KERB, a[1] - tx]);
      }
      return [add(group, layered(m, LAYER.apron), mat)];
    });
  }
}

const spot = (s, t) => [lerp(s.a[0], s.b[0], t), lerp(s.a[1], s.b[1], t)];

/** Stretches of a slab's edge that carry a parapet: none where a slip road joins in the same level. */
function parapet(world, s, at) {
  const n = Math.max(1, Math.ceil(s.L));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const [x, , z] = at(t);
    const y = lerp(s.ya, s.yb, t);
    const other = world.nearestRoad(x, z, (r) => !r.tunnel);
    const joins = other && other.d < other.road.width / 2 + 0.3 && Math.abs(world.height(x, z, y + 0.5) - y) < 0.6;
    if (joins) continue;
    if (out.at(-1)?.[1] === i / n) out.at(-1)[1] = (i + 1) / n;
    else out.push([i / n, (i + 1) / n]);
  }
  return out;
}

function slabs(world, group, mat) {
  const m = new Mesher();
  const lay = [];
  const as = (layer) => {
    while (lay.length < m.count) lay.push(layer);
  };
  for (const s of world.strips) {
    const half = s.width / 2 + 1.1;
    const at = (p, y, k) => [p[0] - s.dz * half * k, y, p[1] + s.dx * half * k];
    const ya = s.ya + 0.02;
    const yb = s.yb + 0.02;
    m.quad(at(s.a, ya, 1), at(s.b, yb, 1), at(s.b, yb, -1), at(s.a, ya, -1));
    as(LAYER.asphalt);
    for (const k of [1, -1]) {
      // Side face, inner face and top of the parapet; mirrored on the other side.
      const face = (...q) => m.quad(...(k > 0 ? q : [q[1], q[0], q[3], q[2]]));
      const i = k * 0.93;
      for (const [t0, t1] of parapet(world, s, (t) => at(spot(s, t), 0, i))) {
        const [a, b] = [spot(s, t0), spot(s, t1)];
        const [ha, hb] = [lerp(ya, yb, t0), lerp(ya, yb, t1)];
        face(at(a, ha - 1, k), at(b, hb - 1, k), at(b, hb + 0.9, k), at(a, ha + 0.9, k));
        face(at(b, hb, i), at(a, ha, i), at(a, ha + 0.9, i), at(b, hb + 0.9, i));
        face(at(a, ha + 0.9, k), at(b, hb + 0.9, k), at(b, hb + 0.9, i), at(a, ha + 0.9, i));
        if (t0 > 0) face(at(a, ha + 0.9, k), at(a, ha + 0.9, i), at(a, ha, i), at(a, ha, k));
        if (t1 < 1) face(at(b, hb + 0.9, i), at(b, hb + 0.9, k), at(b, hb, k), at(b, hb, i));
        const p = at(a, 0, i);
        const q = at(b, 0, i);
        world.solid.addSeg(p[0], p[2], q[0], q[2], ha - 1, ha + 0.9);
      }
    }
    m.quad(at(s.a, ya - 1, -1), at(s.b, yb - 1, -1), at(s.b, yb - 1, 1), at(s.a, ya - 1, 1));
    as(LAYER.concrete);
  }
  if (!m.empty) add(group, layered(m, lay), mat, { cast: true });
}

/** Terrain between the playable rectangle and the mountains, and the mountains themselves. */
function outskirts(world, group, mat) {
  const { gx, gz, cell, pad } = world;
  const m = new Mesher();
  const px = (i) => world.x0 - pad + i * cell;
  const pz = (j) => world.z0 - pad + j * cell;
  const step = 2;
  const rim = pad / cell;
  const v = new THREE.Vector3();
  const ids = new Map();
  const vert = (i, j) => {
    const k = j * gx + i;
    if (!ids.has(k)) {
      world.normal(px(i), pz(j), v);
      ids.set(k, m.vert(px(i), world.H[k] + 0.05, pz(j), v.x, v.y, v.z));
    }
    return ids.get(k);
  };
  for (let j = 0; j < gz - 1; j += step)
    for (let i = 0; i < gx - 1; i += step) {
      if (i >= rim && i < gx - 1 - rim && j >= rim && j < gz - 1 - rim) continue;
      const [a, b, c, d] = [vert(i, j), vert(i + step, j), vert(i, j + step), vert(i + step, j + step)];
      m.i.push(a, c, b, b, c, d);
    }
  add(group, layered(m, LAYER.yard), mat);
  group.add((G.horizon = horizon(world)));
}

function horizon(world) {
  const dv = new DataView(world.horizonBin);
  const n = dv.getUint16(0, true);
  const rings = dv.getUint16(2, true);
  const h = new Int16Array(world.horizonBin.slice(4));
  // Rings around the middle of the map, from just inside the edge of the terrain out to 45 km (see tools/build_horizon.py).
  const [cx, cz] = [(world.x0 + world.x1) / 2, (world.z0 + world.z1) / 2];
  const [ex, ez] = [(world.x1 - world.x0) / 2 + world.pad - 20, (world.z1 - world.z0) / 2 + world.pad - 20];
  const radius = (k, t) => {
    const r = Math.min(ex / Math.max(Math.abs(Math.sin(t)), 1e-6), ez / Math.max(Math.abs(Math.cos(t)), 1e-6));
    return r * (45000 / r) ** (k / (rings - 1));
  };
  const pos = [];
  const dat = [];
  const idx = [];
  // Farthest ring first: the mesh is drawn without depth, so nearer hills must cover what lies behind them.
  for (let k = rings - 1; k >= 0; k--)
    for (let a = 0; a <= n; a++) {
      const i = a % n;
      const t = (i / n) * Math.PI * 2;
      const r = radius(k, t);
      const y = h[k * n + i] / 10;
      pos.push(cx + Math.sin(t) * r, y, cz - Math.cos(t) * r);
      const k0 = Math.max(k - 1, 0);
      const k1 = Math.min(k + 1, rings - 1);
      const around = (h[k * n + ((i + 1) % n)] - h[k * n + ((i + n - 1) % n)]) / 10 / ((4 * Math.PI * r) / n);
      const outward = (h[k1 * n + i] - h[k0 * n + i]) / 10 / (radius(k1, t) - radius(k0, t));
      dat.push(y + world.meta.sea, r, around, outward);
      if (k && a < n) {
        const o = (rings - 1 - k) * (n + 1) + a;
        idx.push(o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('dat', new THREE.Float32BufferAttribute(dat, 4));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, sun: G.sky.sunColor, amb: G.sky.ambColor, snowLine: G.sky.snowLine },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
attribute vec4 dat; varying vec4 vD; varying vec3 vP;
void main(){
  // A lens makes a mountain small that fills the south for whoever stands there: Uludağ gets half of it back.
  vec3 p = position; p.y += max(p.y - 260., 0.) * .55;
  vD = dat; vP = p - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  gl_Position.z = gl_Position.w * .9999996; // past the far plane, yet never clipped: behind everything but the sky
}`,
    fragmentShader: /* glsl */ `
uniform vec4 uFogA, uFogB, uSunDir, uSky, uMood; uniform vec3 sun, amb; uniform float snowLine; varying vec4 vD; varying vec3 vP;
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 dir = normalize(vP.xz), side = vec2(-dir.y, dir.x); vec2 real = vP.xz + cameraPosition.xz;
  vec3 n = normalize(vec3(-side.x * vD.z - dir.x * vD.w, .55, -side.y * vD.z - dir.y * vD.w));
  float k = nz(real * .004) * .5 + nz(real * .013) * .3 + nz(real * .04) * .2;
  vec3 field = mix(vec3(.16,.2,.08), vec3(.3,.27,.15), k), forest = mix(vec3(.035,.07,.04), vec3(.07,.11,.05), k), rock = vec3(.26,.25,.23);
  vec3 c = mix(field, forest, smoothstep(130., 420., vD.x + k * 160.));
  c = mix(c, rock, smoothstep(1800., 2150., vD.x + k * 200.));
  float town = step(.62, nz(real * .0011 + 4.)) * (1. - smoothstep(140., 260., vD.x));
  c = mix(c, vec3(.42,.36,.31) * (.6 + .6 * h1(floor(real * .03))), town * .6);
  float s = max(smoothstep(snowLine - 130., snowLine + 130., vD.x + (k - .5) * 420.), uSky.z * .9);
  c = mix(c, vec3(.82,.87,.94), s);
  // Gullies too fine for the survey, so that slopes read as slopes.
  float gully = nz(vec2(atan(real.x, real.y) * 260., vD.x * .004)) * .6 + nz(real * .0021) * .4;
  c *= mix(1., .55 + .9 * gully, smoothstep(300., 900., vD.x));
  vec3 col = c * (sun * max(dot(n, uSunDir.xyz), 0.) * mix(.34, .52, uMood.z) + amb);
  col += vec3(1., .62, .25) * step(.965, h1(floor(real * .012))) * step(vD.x, 330.) * uSky.x * .5;
  float f = 1. - exp(-uFogA.w * .27 * vD.y * exp(-max(vD.x - 90., 0.) * .0009));
  float g = pow(max(dot(normalize(vP), uSunDir.xyz), 0.), 6.) * uSunDir.w;
  // Clear air is blue long before it is white: the high ridge stands out against the sky behind it.
  float high = smoothstep(350., 1500., vD.x) * (1. - smoothstep(.0007, .0022, uFogA.w));
  vec3 air = mix(uFogA.rgb, uFogB.rgb, g); air = mix(air, air * vec3(.5, .62, .82), high * .85 * (1. - .6 * g));
  gl_FragColor = vec4(mix(col, air, clamp(f, 0., mix(.94, .72, high))), 1.);
}`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = ORDER.hills;
  return mesh;
}

/** The old hearts of Çalı and Yaylacık, x, z, radius: nobody ever painted lanes between their houses. */
const UNPAINTED = [[-3400, 5800, 190], [-4840, 5250, 170]];

/** White road paint: lane dashes, edge lines, arrows, zebra crossings, stop lines. */
function paint(world, group) {
  const T = 300;
  const parts = new Map();
  const rand = seeded(4);
  const part = (x, z) => {
    const k = Math.floor(x / T) * 1000 + Math.floor(z / T);
    if (!parts.has(k)) parts.set(k, new Mesher());
    return parts.get(k);
  };
  const inside = (x, z) => inCity(x, z) || inOutskirts(world, x, z);
  const outer = outerHeight(world);
  /** A painted patch between arc lengths s0..s1 at a side offset, w wide. */
  const line = (road, s0, s1, off, w) => {
    const [mx, mz] = along(road, (s0 + s1) / 2);
    if (w < 0.4 && UNPAINTED.some(([x, z, r]) => Math.hypot(mx - x, mz - z) < r)) return;
    const point = (x, z) => [x, !inCity(x, z) ? outer(x, z) + 0.15 : (road.bridge ? world.height(x, z) : world.terrain(x, z)) + 0.018, z];
    const n = Math.max(1, Math.ceil((s1 - s0) / 3));
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const [x, z, tx, tz] = along(road, s0 + ((s1 - s0) * i) / n);
      const l = point(x - tz * (off - w / 2), z + tx * (off - w / 2));
      const r = point(x - tz * (off + w / 2), z + tx * (off + w / 2));
      if (prev && inside(x, z)) part(x, z).quad(prev[1], r, l, prev[0]);
      prev = [l, r];
    }
  };
  const degree = new Map();
  for (const r of world.roads) for (const n of [r.a, r.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
  world.degree = degree;
  /** What meets at a junction beside `r`; yards and car parks do not interrupt a street. */
  const others = (r, n) => [...world.out[n], ...world.incoming(n).map((road) => ({ road, dir: 0 }))].filter((e) => e.road !== r && e.road.cls !== 'service');
  /** Arrow 5 m long whose tip lies at arc length s; `turn` as in streetrules.js. */
  const arrow = (road, tip, off, turn) => {
    const [x, z, tx, tz] = along(road, tip - 2.5);
    if (!inside(x, z) || road.bridge) return;
    const p = (u, v) => {
      const [X, Z] = [x + tx * v - tz * (off + u), z + tz * v + tx * (off + u)];
      return [X, world.terrain(X, Z) + 0.018, Z];
    };
    const m = part(x, z);
    m.quad(p(-0.075, -2.5), p(0.075, -2.5), p(0.075, turn ? 0.72 : 0.75), p(-0.075, turn ? 0.72 : 0.75));
    if (!turn) return void m.tri(p(-0.32, 0.7), p(0.32, 0.7), p(0, 2.5));
    const bar = [p(0, 0.45), p(turn * 0.5, 0.95), p(turn * 0.5, 1.25), p(0, 0.75)];
    const head = [p(turn * 0.5, 0.55), p(turn * 1.05, 1.1), p(turn * 0.5, 1.65)];
    if (turn < 0) bar.reverse(), head.reverse();
    m.quad(...bar);
    m.tri(...head);
  };
  for (const r of world.roads) {
    if (!['trunk', 'primary', 'secondary', 'tertiary'].includes(r.cls) || r.length < 12 || r.round) continue;
    const [from, to] = [others(r, r.a), others(r, r.b)];
    const meets = (list) => new Set(list.map((e) => e.road)).size > 1;
    const s0 = meets(from) ? 12 : 0;
    const s1 = r.length - (meets(to) ? 12 : 0);
    const half = r.width / 2;
    const lanes = r.oneway ? Math.max(1, Math.round(r.width / 3.6)) : 2;
    if (r.cls === 'trunk' && !r.link) for (const k of [-1, 1]) line(r, 0, r.length, k * (half - 0.25), 0.15);
    else if (r.cls === 'primary' && !r.link) for (const k of [-1, 1]) line(r, s0, s1, k * (half - 0.22), 0.12);
    for (let l = 1; l < lanes; l++) {
      const off = -half + (r.width * l) / lanes;
      const [on, gap] = r.cls === 'trunk' ? [6, 9] : [3, 3];
      // Nobody changes lanes on the last metres before a junction.
      const solid = meets(to) && r.cls !== 'trunk' && s1 - s0 > 40 ? s1 - 15 : s1;
      for (let s = s0; s + on < solid; s += on + gap) if (rand() > 0.05) line(r, s, s + on, off, 0.14);
      if (solid < s1) line(r, solid, s1 + 2, off, 0.14);
    }
    if (!meets(to) || r.length < 25 || r.cls === 'trunk') continue;
    if (stops(r.cls, to.map((e) => e.road.cls))) line(r, s1 + 3.4, s1 + 3.8, r.oneway ? 0 : r.width / 4, r.oneway ? r.width * 0.9 : r.width * 0.44);
    if (r.length < 55) continue;
    const [, , tx, tz] = along(r, r.length);
    const ways = to.filter((e) => e.dir).map((e) => {
      const [, , ox, oz] = along(e.road, e.dir > 0 ? Math.min(8, e.road.length) : Math.max(0, e.road.length - 8));
      return turnOf(tx, tz, ox * e.dir, oz * e.dir);
    });
    const own = r.oneway ? lanes : 1;
    laneArrows(own, ways).forEach((turn, i) => {
      const off = r.oneway ? -half + ((i + 0.5) * r.width) / lanes : r.width / 4;
      for (const back of [2, 26]) if (s1 - back > s0 + 8) arrow(r, s1 - back, off, turn);
    });
  }
  // Bays of the car parks: a line between any two places side by side, and one at either end of a row.
  const lots = new Map();
  const cell = (x, z) => Math.floor(x / 4) * 8192 + Math.floor(z / 4);
  const yard = world.parked.filter(([x, z]) => [SURF.service, SURF.asphalt].includes(world.surface(x, z)) && !(world.nearestRoad(x, z, (r) => r.cls !== 'service')?.d < 4));
  for (const p of yard) lots.get(cell(p[0], p[1]))?.push(p) ?? lots.set(cell(p[0], p[1]), [p]);
  for (const p of yard) {
    const [x, z, h] = p;
    const [sh, ch] = [Math.sin(h), Math.cos(h)];
    /** Metres to the next place on this side, none: 0. */
    const next = (side) => {
      for (let i = -1; i < 2; i++) for (let k = -1; k < 2; k++) for (const q of lots.get(cell(x, z) + i * 8192 + k) ?? []) {
        const [dx, dz] = [q[0] - x, q[1] - z];
        const across = (dx * ch - dz * sh) * side;
        if (across > 2 && across < 3.4 && Math.abs(dx * sh + dz * ch) < 0.7 && Math.abs(Math.sin(q[2] - h)) < 0.12) return across;
      }
      return 0;
    };
    const [left, right] = [next(1), next(-1)];
    if (!left && !right) continue;
    for (const [side, d, own] of [[1, left, true], [-1, right, !right]]) {
      if (!own) continue; // the neighbour paints it
      const off = (side * (d || left || right)) / 2;
      const at = (along, over) => {
        const X = x + sh * along + ch * (off + over), Z = z + ch * along - sh * (off + over);
        const ground = world.terrain(X, Z);
        return [X, world.height(X, Z, ground + 0.4) + 0.018, Z];
      };
      const m = part(x, z);
      for (const [from, to] of [[-2.4, 0], [0, 2.4]]) m.quad(at(from, -0.05), at(to, -0.05), at(to, 0.05), at(from, 0.05));
    }
  }
  world.zebras = [];
  for (const [cx, cz] of world.crossings) {
    const near = world.nearestRoad(cx, cz, (r) => r.cls !== 'service');
    if (!near || near.d > 6) continue;
    const { road } = near;
    const s = clamp(near.s, 2, road.length - 2);
    const n = Math.floor(road.width);
    for (let i = 0; i < n; i++) line(road, s - 1.6, s + 1.6, -road.width / 2 + (i + 0.5) * (road.width / n), 0.5);
    world.zebras.push({ x: near.x, z: near.z, road, s, tx: near.tx, tz: near.tz, w: road.width });
  }
  const mat = patch(
    new THREE.MeshStandardMaterial({
      color: 0xd6d6d0, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, alphaTest: 0.5,
    }),
    {
      key: 'paint',
      fs: {
        map_fragment: `float worn = bcNoise(vWPos.xz * 9.) * .55 + bcNoise(vWPos.xz * 1.3) * .5;
diffuseColor.a = smoothstep(.93, .72, worn); diffuseColor.rgb *= mix(1., .72, worn * .7);`,
      },
    },
  );
  for (const m of parts.values()) if (!m.empty) add(group, m.build(), mat, { range: 420 });
}
