/**
 * Vehicle models. All parts of a car are merged into one mesh; doors, wheels and lids move as "bones" of it, and three
 * more bone slots carry the paint, lamps, dents and plate of the single car. So a car costs one draw call plus glass.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { unglb } from '../gfx/unglb.js';
import { still } from '../gfx/release.js';
import { signs, liveryCell, plateCell, boardCell, parkedPlateGlsl } from './signs.js';

export const DATA_SLOTS = 3;
/** kinds of surface with a life of their own */
export const K = { none: 0, head: 1, tail: 2, left: 3, right: 4, reverse: 5, display: 6, interior: 7, plate: 8, siren: 9, livery: 10, glass: 11, sign: 12 };
const WHEEL = 128;
/** Surfaces with a picture of their own (material names ending in @) take it from skins.webp. */
const SKIN = 64;
const EXTRA = new Set(['taxisign', 'lightbar', 'roofbox', 'spoiler', 'roofsign', 'box']);
const HIDDEN = new Set(['taxisign', 'lightbar']);

const dir = new URL('../../data/models/veh/', import.meta.url);

/** Reads a plain GLB (no compression, no textures) into nodes with positions in car space. */
function readGlb(buf) {
  const dv = new DataView(buf);
  const n = dv.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  const bin = 28 + n;
  const T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array };
  const W = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => {
    if (i === undefined) return null;
    const a = j.accessors[i];
    const v = j.bufferViews[a.bufferView];
    return new T[a.componentType](buf, bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * W[a.type]);
  };
  const out = [];
  const walk = (i, parent) => {
    const d = j.nodes[i];
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(d.translation ?? [0, 0, 0])),
      new THREE.Quaternion(...(d.rotation ?? [0, 0, 0, 1])),
      new THREE.Vector3(...(d.scale ?? [1, 1, 1])),
    );
    if (parent) m.premultiply(parent);
    const prims = (d.mesh === undefined ? [] : j.meshes[d.mesh].primitives).map((p) => {
      const mat = j.materials[p.material];
      return {
        material: mat.name.replace(/\.\d+$/, '').replace('@', ''), skin: mat.name.endsWith('@'), pbr: mat.pbrMetallicRoughness ?? {},
        pos: acc(p.attributes.POSITION), nor: acc(p.attributes.NORMAL), uv: acc(p.attributes.TEXCOORD_0), ao: acc(p.attributes.COLOR_0),
        idx: acc(p.indices),
      };
    });
    out.push({ name: d.name.replace(/\.\d+$/, ''), m, prims });
    for (const k of d.children ?? []) walk(k, m);
  };
  for (const r of j.scenes[0].nodes) walk(r, null);
  return out;
}

/** The right front door was exported as a copy of the left one; turn it over. */
function mirror(node) {
  node.m = new THREE.Matrix4().makeTranslation(-node.m.elements[12], node.m.elements[13], node.m.elements[14]);
  node.prims = node.prims.map((p) => {
    const q = { ...p, pos: p.pos.slice(), nor: p.nor.slice(), idx: p.idx.slice(), uv: p.uv?.slice() };
    for (let i = 0; i < q.pos.length; i += 3) {
      q.pos[i] *= -1;
      q.nor[i] *= -1;
    }
    for (let i = 0; i < q.idx.length; i += 3) [q.idx[i], q.idx[i + 1]] = [q.idx[i + 1], q.idx[i]];
    if (q.uv) for (let i = 0; i < q.uv.length; i += 2) q.uv[i] = 1 - q.uv[i];
    return q;
  });
}

const v = new THREE.Vector3();
const nm = new THREE.Matrix3();

/** Whether the rear plate is screwed to the boot lid and goes up with it. */
function lidPlate(nodes) {
  const boot = nodes.find((n) => n.name === 'boot'), body = nodes.find((n) => n.name === 'body');
  if (!boot || !body) return false;
  const low = (n, only) => {
    let y = Infinity;
    for (const p of n.prims) if (!only || p.material === only)
      for (let i = 0; i < p.pos.length; i += 3) if (v.fromArray(p.pos, i).applyMatrix4(n.m).z < 0) y = Math.min(y, v.y);
    return y;
  };
  const plate = low(body, 'plate');
  return plate < Infinity && plate > low(boot) - 0.05;
}

/** Merges nodes; opaque triangles first, glass second. */
function merge(nodes, partOf) {
  let count = 0;
  let opaque = 0;
  let glass = 0;
  for (const n of nodes)
    for (const p of n.prims) {
      count += p.pos.length / 3;
      if (p.material === 'glass') glass += p.idx.length;
      else opaque += p.idx.length;
    }
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const tone = new Uint8Array(count * 4);
  const extra = new Uint8Array(count * 4);
  const skin = new Uint8Array(count * 4);
  const weight = new Uint8Array(count * 4);
  const idx = new (count > 65535 ? Uint32Array : Uint16Array)(opaque + glass);
  let o = 0;
  let a = 0;
  let b = opaque;
  const lid = lidPlate(nodes) ? partOf('boot') : -1;
  for (const n of nodes) {
    nm.getNormalMatrix(n.m);
    const part = partOf(n.name);
    const wheel = n.name.startsWith('wheel') ? WHEEL : 0;
    for (const p of n.prims) {
      const c = p.pbr.baseColorFactor ?? [1, 1, 1, 1];
      const mask = p.material === 'paint' || p.material === 'livery' ? 1 : p.material === 'paint2' ? 0.5 : 0;
      const cnt = p.pos.length / 3;
      for (let i = 0; i < cnt; i++) {
        const k = o + i;
        v.fromArray(p.pos, i * 3).applyMatrix4(n.m).toArray(pos, k * 3);
        const x = v.x;
        const z = v.z;
        v.fromArray(p.nor, i * 3).applyMatrix3(nm).normalize().toArray(nor, k * 3);
        let kind = K[p.material] ?? 0;
        if (p.material === 'headlight') kind = K.head;
        else if (p.material === 'taillight') kind = K.tail;
        else if (p.material === 'indicator') kind = x > 0 ? K.left : K.right;
        if (n.name === 'lightbar' && p.material !== 'dark' && p.material !== 'chrome' && p.material !== 'trim') kind = K.siren;
        if (n.name === 'taxisign' && p.material === 'plate') kind = K.sign;
        if (p.uv && (kind === K.plate || kind === K.display || kind === K.livery)) {
          uv[k * 2] = p.uv[i * 2];
          uv[k * 2 + 1] = p.uv[i * 2 + 1];
        } else if (p.skin && p.uv) {
          uv[k * 2] = p.uv[i * 2];
          uv[k * 2 + 1] = p.uv[i * 2 + 1];
        } else if (kind === K.plate || kind === K.livery) kind = K.none;
        else {
          uv[k * 2] = x;
          uv[k * 2 + 1] = z;
        }
        const ao = p.ao ? p.ao[i * 4] / 65535 : 1;
        for (let q = 0; q < 3; q++) tone[k * 4 + q] = Math.round(Math.sqrt(mask ? 1 : c[q]) * 255);
        tone[k * 4 + 3] = Math.round(ao * 255);
        extra[k * 4] = mask * 255;
        extra[k * 4 + 1] = (p.pbr.roughnessFactor ?? 1) * 255;
        extra[k * 4 + 2] = (p.pbr.metallicFactor ?? 1) * 255;
        extra[k * 4 + 3] = kind + wheel + (p.skin ? SKIN : 0);
        skin[k * 4] = lid >= 0 && p.material === 'plate' && n.name === 'body' && z < 0 ? lid : part;
        weight[k * 4] = 255;
      }
      const isGlass = p.material === 'glass';
      for (let i = 0; i < p.idx.length; i++) idx[(isGlass ? b : a) + i] = p.idx[i] + o;
      if (isGlass) b += p.idx.length;
      else a += p.idx.length;
      o += cnt;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('tone', new THREE.BufferAttribute(tone, 4, true));
  g.setAttribute('extra', new THREE.BufferAttribute(extra, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.addGroup(0, opaque, 0);
  if (glass) g.addGroup(opaque, glass, 1);
  g.computeBoundingSphere();
  g.boundingSphere.radius *= 1.15;
  return g;
}

const glsl = (cell, i) => {
  const [x, y, w, h] = cell(0);
  const [x1] = cell(1);
  const cols = 2048 / w;
  return `vec4(mod(${i}, ${cols}.) * ${x1 - x}. + 2., ${y}. + floor(${i} / ${cols}.) * ${h}. + 2., ${w - 4}., ${h - 4}.)`;
};

let skinMap = null;
function skins() {
  if (skinMap) return skinMap;
  // The tests build cars without a page.
  const page = typeof document !== 'undefined' && document.createElementNS;
  skinMap = page ? new THREE.TextureLoader().load(new URL('skins.webp', dir).href) : new THREE.Texture();
  skinMap.colorSpace = THREE.SRGBColorSpace;
  skinMap.flipY = false;
  skinMap.anisotropy = 4;
  still.set(skinMap, { opaque: true });
  return skinMap;
}

/** glass: the see-through half. The same code runs for live cars (skinned) and parked ones (instanced). */
/** Light inside the car one looks out of: the shade maps know nothing of its windows. */
export const CABIN = { value: 0 };
/** Half its width and the height of its sills: painted posts in between wear a dark lining when seen from the seat. */
export const LINING = { value: new THREE.Vector2(0, 9) };

function carMaterial(glass) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, transparent: glass, depthWrite: !glass, envMapIntensity: 1 });
  return patch(m, {
    key: glass ? 'car-glass' : 'car',
    uniforms: { uSigns: { value: signs().texture }, uSkins: { value: skins() }, uCabin: CABIN, uLining: LINING },
    vertex: /* glsl */ `
attribute vec4 extra; attribute vec4 tone;
varying vec4 vExtra; varying vec4 vTone; varying vec3 vAtlas; varying vec4 vLook; varying vec3 vCar; flat varying int vKind;
flat varying vec2 vHurt;
#ifdef USE_SKINNING
  mat4 carA, carB, carC;
#endif
float carHash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`,
    fragment: /* glsl */ `
uniform sampler2D uSigns, uSkins; uniform float uCabin; uniform vec2 uLining;
varying vec4 vExtra; varying vec4 vTone; varying vec3 vAtlas; varying vec4 vLook; varying vec3 vCar; flat varying int vKind;
flat varying vec2 vHurt;
// Starred glass: jagged spokes from the blow, joined by broken rings (after the crack drawn in src/car/damage/crack.ts
// of coastline, MIT, js/vendor/ported.LICENSE; here worked out in the shader).
float bcStar(vec2 p) {
  float r = length(p), a = atan(p.y, p.x), w = max(fwidth(r) * 1.3, .0035);
  float k = floor((a + 3.1416) / .4833), n = bcHash(vec2(k, floor(r * 9.)));
  float at = (k + .5 + (n - .5) * .5) * .4833 - 3.1416;
  float spoke = 1. - smoothstep(.0, w, abs(a - at) * r), reach = .22 + .5 * bcHash(vec2(k, 7.));
  float ring = 0.;
  for (int i = 1; i < 4; i++) ring = max(ring, (1. - smoothstep(0., w, abs(r - float(i * i) * .052 * (.85 + .3 * bcHash(vec2(k, float(i))))))) * step(.35, bcHash(vec2(k, float(i) + 3.))));
  return max(spoke * step(r, reach), ring * step(r, reach)) + .8 * (1. - smoothstep(.0, .045, r));
}`,
    vs: {
      color_vertex: /* glsl */ `
int kindRaw = int(extra.w * 255. + .5);
int kind = kindRaw & 63;
bool isWheel = kindRaw > 127;
vec3 paint = vec3(.8), paint2 = vec3(.35); vec2 soil = vec2(.12, 0.);
vec4 lampA = vec4(0.), lampB = vec4(0., 0., 0., 1.), ids = vec4(0.);
#ifdef USE_SKINNING
  carA = getBoneMatrix(0.); carB = getBoneMatrix(1.); carC = getBoneMatrix(2.);
  paint = carA[0].rgb; paint2 = carA[1].rgb; soil = vec2(carA[0].w, carA[1].w); lampA = carA[2]; lampB = carA[3]; ids = carC[0];
#endif
#ifdef USE_INSTANCING
  #ifdef USE_INSTANCING_COLOR
    paint = instanceColor;
  #endif
  { vec2 q = instanceMatrix[3].xz; ids.x = ${parkedPlateGlsl}; soil.x = .1 + .5 * fract(dot(q, vec2(3.17, 1.73))); }
#endif
vKind = kind; vExtra = extra; vCar = position; vHurt = vec2(0.);
vTone = vec4(tone.rgb * tone.rgb, tone.a);
if (extra.x > .75) vTone.rgb = paint; else if (extra.x > .25) vTone.rgb = paint2;
vAtlas = vec3(0.);
vec4 cell = vec4(0.);
if (kind == ${K.plate}) cell = ${glsl(plateCell, 'ids.x')};
else if (kind == ${K.livery} && ids.y > .5) cell = ${glsl(liveryCell, 'ids.y')};
else if (kind == ${K.display}) cell = ${glsl(boardCell, 'ids.z')};
if (cell.z > 0.) vAtlas = vec3((cell.xy + vec2(uv.x, 1. - uv.y) * cell.zw) / 2048., 1.);
else if ((kindRaw & 64) != 0) vAtlas = vec3(uv, extra.x > .75 ? 3. : 2.);
// glow, its colour index, soil, burnt
float glow = 0.;
if (kind == ${K.head}) glow = lampA.x * (position.x > 0. ? carBroken(ids.w, 1.) : carBroken(ids.w, 2.)) * 9.;
else if (kind == ${K.tail}) glow = (lampA.x > 0. ? .5 : 0.) + lampA.y * 5.;
else if (kind == ${K.left}) glow = lampA.z * 5.;
else if (kind == ${K.right}) glow = lampA.w * 5.;
else if (kind == ${K.reverse}) glow = lampB.x * 3.;
else if (kind == ${K.interior}) glow = lampB.y * .35;
else if (kind == ${K.siren}) glow = lampB.z > 0. ? 14. * step(.5, fract(lampB.z * 2.6 + (position.x > 0. ? 0. : .5))) * step(.35, fract(lampB.z * 10.4)) : 0.;
else if (kind == ${K.display}) glow = 1.6;
else if (kind == ${K.sign}) glow = lampB.w > .5 ? 1.2 : .1;
else if (kind == ${K.plate}) glow = lampA.x * .12;
#ifdef USE_SKINNING
  if (carC[1].x > .5 && (kind == ${K.head} || (kind == ${K.left} || kind == ${K.right}) && position.z > 1.)) glow = -1.;
#endif
vLook = vec4(glow, isWheel ? .4 : 0., soil.x, soil.y);`,
      begin_vertex: /* glsl */ `
#ifdef USE_SKINNING
  // A torn bumper hangs down on one side and sticks out; the cars whose bumper is a part of its own tilt that (vehicle.js).
  if (carC[1].y > .5 && !isWheel) {
    float end = position.z > 0. ? 1. - carBroken(ids.w, 16.) : 1. - carBroken(ids.w, 32.);
    float low = smoothstep(carC[1].y - .34, carC[1].y - .2, abs(position.z)) * smoothstep(.62, .5, position.y);
    float tip = clamp((position.x * (position.z > 0. ? 1. : -1.) + .75) / 1.5, 0., 1.);
    transformed.y -= end * low * tip * min(.2, max(0., position.y - .07));
    transformed.z += end * low * tip * .07 * sign(position.z);
  }
  vHurt = vec2(carBroken(ids.w, 64.) < .5 ? 1. : 0., carBroken(ids.w, 128.) < .5 ? 1. : 0.);
#endif
#ifdef USE_SKINNING
  if (!isWheel) for (int i = 0; i < 4; i++) {
    vec4 d = carB[i];
    if (d.w <= 0.) continue;
    float k = d.w * (1. - smoothstep(.1, 1.05, distance(position * vec3(1., 1.25, 1.), d.xyz * vec3(1., 1.25, 1.))));
    vec3 cell3 = floor(position * 7.);
    transformed -= normalize(d.xyz * vec3(1., .12, 1.) + 1e-4) * k * (.26 + .12 * (carHash(cell3) - .5));
    transformed.y += (carHash(cell3 + 3.) - .6) * k * .1;
  }
#endif`,
      beginnormal_vertex: /* glsl */ `
#ifdef USE_SKINNING
  if (!isWheel) for (int i = 0; i < 4; i++) {
    vec4 d = carB[i];
    if (d.w <= 0.) continue;
    float k = d.w * (1. - smoothstep(.1, 1.05, distance(position, d.xyz)));
    vec3 c3 = floor(position * 5.);
    objectNormal = normalize(objectNormal + (vec3(carHash(c3), carHash(c3 + 1.), carHash(c3 + 2.)) - .5) * k * 1.5);
  }
#endif`,
    },
    fs: {
      '-color_fragment': /* glsl */ `
if (vLook.x < -.5) discard; // one's own headlamps, from the seat
diffuseColor.rgb = vTone.rgb;
vec3 boardGlow = vec3(0.);
if (vAtlas.z > 1.5) diffuseColor.rgb *= texture2D(uSkins, vAtlas.xy).rgb * (vAtlas.z > 2.5 ? 1.92 : 1.);
else if (vAtlas.z > .5) {
  vec4 t = texture2D(uSigns, vAtlas.xy);
  if (vKind == ${K.livery}) diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb / max(t.a, .01), t.a);
  else { diffuseColor.rgb = t.rgb; if (vKind == ${K.display}) boardGlow = t.rgb * 1.8; }
}
if (vKind == ${K.head} && vAtlas.z < 1.5) { // an unlit lamp: round reflectors in a dark housing behind the glass
  float cup = length(fract(vec2(abs(vCar.x) * 7.5, vCar.y * 8.) + vec2(.2, .1)) - .5);
  diffuseColor.rgb = mix(vec3(.05), vec3(.62, .64, .66), smoothstep(.47, .38, cup) * (.45 + .55 * smoothstep(.12, .34, cup))) + .5 * smoothstep(.1, .05, cup);
}
if (uCabin > 0. && vExtra.x > .25 && vCar.y > uLining.y && abs(vCar.x) < uLining.x && length(vViewPosition) < 1.35) diffuseColor.rgb = vec3(.035, .034, .036);
float soilN = bcNoise(vCar.zy * 6. + vCar.x) * .5 + bcNoise(vCar.zy * 23.) * .5;
float soilK = clamp(vLook.z * (smoothstep(1.15, .15, vCar.y) * .9 + .1) * (.4 + .85 * soilN), 0., .85);
if (vLook.y > 0.) soilK = min(soilK, .45);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19, .155, .115), soilK);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.014, .012, .011) + .03 * soilN, clamp(vLook.w, 0., 1.) * (.7 + .3 * soilN));`,
      '-roughnessmap_fragment': 'float roughnessFactor = clamp(vExtra.y + soilK * .7 + vLook.w * .6, .04, 1.);',
      '-metalnessmap_fragment': 'float metalnessFactor = vExtra.z * (1. - soilK) * (1. - vLook.w);',
      emissivemap_fragment: /* glsl */ `
vec3 glowC = vTone.rgb;
if (vKind == ${K.head}) glowC = vec3(1., .93, .78);
else if (vKind == ${K.tail}) glowC = vec3(1., .03, .02);
else if (vKind == ${K.left} || vKind == ${K.right}) glowC = vec3(1., .42, .03);
else if (vKind == ${K.siren}) glowC = vCar.x > 0. ? vec3(1., .02, .02) : vec3(.03, .12, 1.);
else if (vKind == ${K.sign}) glowC = vec3(1., .8, .3);
else if (vKind == ${K.plate} || vKind == ${K.interior}) glowC = diffuseColor.rgb;
if (uCabin > 0.) totalEmissiveRadiance += (diffuseColor.rgb * .9 + .018) * uCabin * (1. - smoothstep(.95, 1.6, length(vViewPosition))) * (.55 + .45 * abs(normalize(vNormal).y));
totalEmissiveRadiance += vKind == ${K.display} ? boardGlow : glowC * vLook.x * (1. - clamp(vLook.w, 0., 1.));`,
      lights_physical_fragment: 'bcAO = mix(.25, 1., vTone.a);',
      lights_fragment_end: COAT,
      ...(glass && {
        normal_fragment_maps: /* glsl */ `
float bcCrack = 0.;
if (vHurt.x + vHurt.y > 0.) {
  // Seen from ahead or behind the pane lies in x and y, from the side in z and y.
  bool side = abs(vCar.x) > .62 && vCar.z < .75;
  vec2 q = side ? vec2(vCar.z, vCar.y) : vec2(vCar.x, vCar.y * 1.35);
  float k = side ? 0. : vCar.z > 0. ? vHurt.x * bcStar(q - vec2(.28, 1.62)) : 0.;
  if (vHurt.y > 0.) { k = max(k, bcStar(q - vec2(-.31, 1.5))); k = max(k, bcStar(fract(q * .9) - .5) * .8); }
  k = clamp(k, 0., 1.);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .92), k);
  bcCrack = k;
}
{ float f = pow(1. - abs(dot(normal, normalize(vViewPosition))), 4.);
  diffuseColor.a = max(mix(.52, .94, f), bcCrack * .9);
  // Clear for whoever sits behind it.
  if (uCabin > 0.) diffuseColor.a *= mix(mix(.12, .8, bcCrack), 1., smoothstep(2.2, 3.2, length(vViewPosition)));
  if (vLook.w > .45) { if (vLook.w > .8 || bcHash(floor(vCar.zy * 9.) + floor(vCar.x * 9.)) < vLook.w) discard; } }`,
      }),
    },
  });
}

/**
 * The clear lacquer over the paint and the panes mirror what stands around: the sky, a line of houses under it, by night the
 * lamps of the street. Base coat below, sharp coat above, brighter towards the edge, as in the "Automotive Paint" shader by
 * ChefC after Ben Cloward (CC0, godotshaders.com); the houses and lamps are our own.
 */
const COAT = /* glsl */ `
#ifndef NO_COAT
{
  float coat = vKind == ${K.glass} ? .55 : vKind == ${K.head} || vKind == ${K.tail} ? .8 : vExtra.x > .25 ? 1. : 0.;
  coat *= (1. - soilK * .9) * (1. - clamp(vLook.w, 0., 1.)) * smoothstep(90., 60., vFogDepth);
  if (uCabin > 0.) coat *= smoothstep(1.4, 2.6, length(vViewPosition));
  if (coat > .01) {
    vec3 n = geometryNormal, eyeDir = geometryViewDir;
    float nv = saturate(dot(n, eyeDir)), F = .045 + .955 * pow(1. - nv, 5.);
    vec3 r = reflect(-eyeDir, n) * mat3(viewMatrix);
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    vec3 sky = getIBLRadiance(eyeDir, n, .06);
    #elif NUM_HEMI_LIGHTS > 0
    vec3 sky = hemisphereLights[0].skyColor * .4;
    #else
    vec3 sky = vec3(0.);
    #endif
    // Roofs of unequal height all round; they lie in the lower part of the mirror and slide along as the car drives by.
    float az = atan(r.x, r.z) * 3.2 + dot(vWPos.xz, vec2(.045, .038)), roof = .13 + .2 * bcHash(vec2(floor(az * 2.), 3.)) + .02;
    float house = smoothstep(roof + .035, roof, r.y) * smoothstep(-.03, .01, r.y);
    float pane = step(.55, fract(az * 9.)) * step(.5, fract(r.y * 26.));
    #if NUM_HEMI_LIGHTS > 0
    vec3 wall = hemisphereLights[0].skyColor * (.16 - .07 * pane) + smoothstep(.45, .9, bcNoise(vec2(az * 5., r.y * 16.))) * vec3(1., .66, .32) * uSky.x * .16;
    #else
    vec3 wall = sky * .4;
    #endif
    vec3 seen = mix(sky, wall, house * .85);
    if (uLamp.x > .02 && r.y > .03) {
      vec2 at = (vWPos.xz + r.xz * min(max(7.2 - (vWPos.y - bcGround(vWPos.xz)), 0.) / r.y, 70.) - uRect.xy) * uRect.zw;
      vec3 q = texture2D(uLampMap, at).rgb; float h = texture2D(uHeadMap, at).r;
      seen += q * (h * h * h * 7. + .25 * q) * uLamp.x;
    }
    reflectedLight.indirectSpecular += seen * F * coat * bcAO;
    #if NUM_DIR_LIGHTS > 0
    float nh = saturate(dot(n, normalize(eyeDir + directLight.direction)));
    reflectedLight.directSpecular += directLight.color * coat * (F + .02) * (pow(nh, 1800.) * 26. + pow(nh, 260.) * 1.2);
    // Flakes in the base coat glitter close by.
    if (vKind != ${K.glass} && length(vViewPosition) < 7.) {
      float flake = step(.965, bcHash(floor(vCar.zy * 420. + vCar.x * 170.)));
      reflectedLight.directSpecular += directLight.color * vTone.rgb * flake * pow(nh, 18.) * .9 * smoothstep(7., 3., length(vViewPosition));
    }
    #endif
  }
}
#endif`;

/** `carBroken(mask, bit)` is 0 for a broken lamp. */
const helper = 'float carBroken(float m, float b){ return mod(floor(m / b), 2.) > .5 ? 0. : 1.; }\n';

/** Metres up to which the full and the middle model are drawn. */
export const NEAR = 24, MID = 100;

export const Models = {
  list: {},
  /** Height of the floor in front of the driver's seat, measured in the model once; undefined where there is none. */
  floor(m) {
    if ('floorY' in m) return m.floorY;
    m.floorY = undefined;
    const seat = m.at?.seat ?? m.at?.seat_fl ?? m.at?.seat_fr;
    if (!seat || !m.geometry?.index) return undefined;
    const x = seat.x + 0.03, z = seat.z + 0.62;
    const { index, attributes: { position: p, skinIndex } } = m.geometry;
    const body = DATA_SLOTS + m.names.indexOf('body');
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      if (skinIndex.getX(a) !== body) continue;
      const ax = p.getX(a) - p.getX(c), az = p.getZ(a) - p.getZ(c), bx = p.getX(b) - p.getX(c), bz = p.getZ(b) - p.getZ(c);
      const d = ax * bz - bx * az;
      if (!d) continue;
      const qx = x - p.getX(c), qz = z - p.getZ(c), u = (qx * bz - bx * qz) / d, v = (ax * qz - qx * az) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = u * p.getY(a) + v * p.getY(b) + (1 - u - v) * p.getY(c);
      if (y < seat.y - 0.17 && !(y < m.floorY)) m.floorY = y;
    }
    return m.floorY;
  },
  /** Sends for the files. Called while the city is still being built, so that nobody waits for them afterwards. */
  fetch() {
    return (this.files ??= fetch(new URL('index.json', dir))
      .then((r) => r.json())
      .then((index) => Object.entries(index).map(([id, about]) => {
        const file = fetch(new URL(`${id}.glb`, dir)).then(async (r) => {
          if (!r.ok) throw new Error(`${id}: ${r.status}`);
          return unglb(await r.arrayBuffer());
        });
        file.catch(() => {}); // whoever awaits it below hears of it
        return [id, about, file];
      })));
  },
  async load(progress = () => {}) {
    const files = await this.fetch();
    const ids = files.map(([id]) => id);
    let done = 0;
    await Promise.all(
      files.map(async ([id, about, file]) => {
        this.list[id] = build(id, about, readGlb(await file));
        progress(++done / ids.length);
      }),
    );
    this.files = null;
    const make = () => {
      const pair = [carMaterial(false), carMaterial(true)];
      for (const m of pair) {
        const old = m.onBeforeCompile;
        m.onBeforeCompile = (s) => {
          old(s);
          s.vertexShader = s.vertexShader.replace('attribute vec4 extra; attribute vec4 tone;', `attribute vec4 extra; attribute vec4 tone;\n${helper}`);
        };
      }
      return pair;
    };
    this.live = make();
    this.still = make();
    // Far cars have few panes; drawn solid they need one call only.
    this.liveFar = this.live[0];
    for (const id of ids) {
      const m = this.list[id];
      if (m.index.length > 20) continue;
      G.field.define(`car_${id}`, [
        { geometry: m.parked, material: this.still, near: 0, far: m.mid ? NEAR : 62, cast: true, fixed: true },
        ...(m.mid ? [{ geometry: m.mid, material: this.still[0], near: NEAR, far: MID, cast: true, fixed: true }] : []),
        { geometry: m.far, material: this.still[0], near: m.mid ? MID : 62, far: 330, cast: false },
      ], true);
    }
  },
};

/** Radius of the steering wheel and its axis towards the driver. */
function rimOf(steer) {
  let R = 0;
  for (const p of steer.prims) for (let i = 0; i < p.pos.length; i += 3) R = Math.max(R, Math.hypot(p.pos[i], p.pos[i + 1]));
  const axis = new THREE.Vector3(0, 0, 1).transformDirection(steer.m);
  if (axis.z > 0) axis.negate();
  return { R: R - 0.012, axis };
}

function build(id, index, nodes) {
  const at = {};
  for (const n of nodes) {
    if (n.name === 'door_fr' && n.m.elements[12] > 0) mirror(n);
    at[n.name] = new THREE.Vector3().setFromMatrixPosition(n.m);
  }
  const near = nodes.filter((n) => n.prims.length && n.name !== 'far' && n.name !== 'mid');
  const names = near.map((n) => n.name);
  const part = (name) => DATA_SLOTS + Math.max(0, names.indexOf(name));
  const steer = nodes.find((n) => n.name === 'steer');
  const farNode = nodes.filter((n) => n.name === 'far');
  const geometry = merge(near, part);
  const far = merge(farNode, () => DATA_SLOTS);
  // One call for the far model: its glass is part of the solid group.
  far.clearGroups();
  const midNode = nodes.filter((n) => n.name === 'mid');
  const mid = midNode.length ? merge(midNode, () => DATA_SLOTS) : null;
  mid?.clearGroups();
  return {
    id, index, at, names, part, geometry, mid, far,
    parked: merge(near.filter((n) => !HIDDEN.has(n.name)), () => 0),
    steerAxis: steer ? new THREE.Vector3(0, 0, 1).transformDirection(steer.m) : null,
    rim: steer?.prims.length ? rimOf(steer) : null,
    has: (n) => names.includes(n),
    apron: names.includes('bumper_f'),
    optional: names.filter((n) => EXTRA.has(n)),
    slots: DATA_SLOTS + names.length,
  };
}

const spareBone = new THREE.Bone();
/** Bone texture without a bone tree: the vehicle writes the matrices itself. */
class Parts extends THREE.Skeleton {
  constructor(n) {
    super(Array.from({ length: n }, () => spareBone), Array.from({ length: n }, () => new THREE.Matrix4()));
    for (let i = 0; i < n; i++) new THREE.Matrix4().toArray(this.boneMatrices, i * 16);
  }
  update() {
    if (!this.fresh) return;
    this.fresh = false;
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}
const one = new THREE.Matrix4();

/** The visible side of one vehicle. */
export class Look {
  constructor(id) {
    const m = (this.model = Models.list[id]);
    this.parts = new Parts(m.slots);
    this.a.fill(0, 0, DATA_SLOTS * 16);
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    const mesh = (g, mat, cast) => {
      const s = new THREE.SkinnedMesh(g, mat);
      s.bindMode = THREE.DetachedBindMode;
      s.bind(this.parts, one);
      s.boundingSphere = g.boundingSphere;
      s.matrixAutoUpdate = false;
      s.castShadow = cast;
      s.receiveShadow = true;
      // The coarse shadow map stands still for seconds: whoever drives would leave his shadow behind on the road.
      s.onBeforeShadow = (r, o, c, light, geo) => this.moving && light === G.sky.far.shadow.camera && geo.setDrawRange(0, 0);
      s.onAfterShadow = (r, o, c, light, geo) => geo.setDrawRange(0, Infinity);
      this.group.add(s);
      return s;
    };
    this.near = mesh(m.geometry, Models.live, true);
    this.far = mesh(m.far, Models.liveFar, true);
    this.far.visible = false;
    this.mid = m.mid && mesh(m.mid, Models.liveFar, true);
    if (this.mid) this.mid.visible = false;
    for (const n of HIDDEN) this.show(n, false);
  }
  /** The matrices. Never keep a reference: three swaps the array for a larger one at the first draw. */
  get a() {
    // Whoever asks for them writes in them: only then they go to the graphics card again.
    this.parts.fresh = true;
    return this.parts.boneMatrices;
  }
  /** The same to read only. */
  get seen() {
    return this.parts.boneMatrices;
  }
  /** Picks the model for a distance; true while the full one is drawn. */
  level(d) {
    const near = d < (this.mid ? NEAR + 6 : 75), mid = !near && !!this.mid && d < MID;
    this.near.visible = near;
    if (this.mid) this.mid.visible = mid;
    this.far.visible = !near && !mid;
    return near;
  }
  /** Column c (0–3) of data slot s. */
  data(s, c, x, y, z, w) {
    const o = s * 16 + c * 4, { a } = this;
    a[o] = x;
    a[o + 1] = y;
    a[o + 2] = z;
    a[o + 3] = w;
  }
  set(name, matrix) {
    const i = this.model.names.indexOf(name);
    if (i >= 0) matrix.toArray(this.a, (DATA_SLOTS + i) * 16);
  }
  /** The same by the number of the part. */
  put(i, matrix) {
    matrix.toArray(this.a, (DATA_SLOTS + i) * 16);
  }
  show(name, yes) {
    const i = this.model.names.indexOf(name);
    if (i < 0) return;
    this.a.fill(0, (DATA_SLOTS + i) * 16, (DATA_SLOTS + i) * 16 + 16);
    for (let k = 0; k < 4; k++) this.a[(DATA_SLOTS + i) * 16 + k * 5] = yes || k === 3 ? 1 : 0;
  }
  dispose() {
    this.group.removeFromParent();
    this.parts.dispose();
  }
}
