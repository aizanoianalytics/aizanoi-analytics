/**
 * People: models, clips and drawing. Everybody of one model is drawn in one instanced call. The pose of each visible
 * body is one row of a float texture that the CPU writes and the vertex shader reads.
 *
 * Clips are stored as rotations against the rest pose in the axes of the model (x left, y up, z forward), so they fit
 * every body whatever the roll of its bones is, and "no rotation" is the rest pose.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { releaseTexture } from '../gfx/release.js';
import { unglb } from '../gfx/unglb.js';
import { B, BONES, PARENT, loadClips, open } from './clips.js';
import { smooth } from './smooth.js';
import { faceData } from './face.js';
import { mainColour } from './wardrobe.js';

export { ALL, B, BONES, Clips, FINGERS, LIMBS, PARENT, Pose, coarse, solve } from './clips.js';

const dir = new URL('../../data/models/people/', import.meta.url);
export const ROWS = 156;
const CAP = 48;

export const Bodies = {};

let poses = null;
/** Writes the skin matrices of a solved pose into a row of the pose texture. `headless`: for the one whose eyes the camera looks through. */
export function store(row, s, body, headless = false) {
  const a = poses.image.data;
  const { q, p } = s;
  let o = row * poses.image.width * 4;
  for (let b = 0; b < BONES.length; b++, o += 12) {
    if (p[b * 3] !== p[b * 3]) {
      // finger of a far body: the matrix of its parent
      const from = row * poses.image.width * 4 + PARENT[b] * 12;
      a.copyWithin(o, from, from + 12);
      continue;
    }
    const x = q[b * 4];
    const y = q[b * 4 + 1];
    const z = q[b * 4 + 2];
    const w = q[b * 4 + 3];
    const at = body.at[b];
    const m0 = 1 - 2 * (y * y + z * z);
    const m1 = 2 * (x * y - z * w);
    const m2 = 2 * (x * z + y * w);
    const m3 = 2 * (x * y + z * w);
    const m4 = 1 - 2 * (x * x + z * z);
    const m5 = 2 * (y * z - x * w);
    const m6 = 2 * (x * z - y * w);
    const m7 = 2 * (y * z + x * w);
    const m8 = 1 - 2 * (x * x + y * y);
    a[o] = m0;
    a[o + 1] = m1;
    a[o + 2] = m2;
    a[o + 3] = p[b * 3] - m0 * at[0] - m1 * at[1] - m2 * at[2];
    a[o + 4] = m3;
    a[o + 5] = m4;
    a[o + 6] = m5;
    a[o + 7] = p[b * 3 + 1] - m3 * at[0] - m4 * at[1] - m5 * at[2];
    a[o + 8] = m6;
    a[o + 9] = m7;
    a[o + 10] = m8;
    a[o + 11] = p[b * 3 + 2] - m6 * at[0] - m7 * at[1] - m8 * at[2];
  }
  if (headless) {
    for (const n of ['neck_01', 'head']) {
      const o = (row * poses.image.width + B[n] * 3) * 4;
      a.fill(0, o, o + 12);
      for (let i = 0; i < 3; i++) a[o + i * 4 + 3] = p[B.neck_01 * 3 + i] - (i === 1 ? 0.14 : 0);
    }
  }
}

/** Behind the bones each row holds two more points: colour of the upper clothes and how far the eyes are shut, of the lower ones and the mouth. */
const LIFE = () => BONES.length * 3;
export function dyed(row, top, legs) {
  const a = poses.image.data;
  const o = (row * poses.image.width + LIFE()) * 4;
  for (let i = 0; i < 3; i++) {
    a[o + i] = top[i];
    a[o + 4 + i] = legs[i];
  }
}
export function alive(row, blink, mouth) {
  const a = poses.image.data;
  const o = (row * poses.image.width + LIFE()) * 4;
  a[o + 3] = blink;
  a[o + 7] = mouth;
}

const HEAD = /* glsl */ `
attribute vec4 look; attribute vec4 joints; attribute vec4 weights;
uniform highp sampler2D uPoses;
mat4 poseBone(float j) {
  ivec2 p = ivec2(int(j + .5) * 3, int(look.x + .5));
  return transpose(mat4(texelFetch(uPoses, p, 0), texelFetch(uPoses, p + ivec2(1, 0), 0), texelFetch(uPoses, p + ivec2(2, 0), 0), vec4(0., 0., 0., 1.)));
}
mat4 poseSkin() {
  mat4 m = poseBone(joints.x) * weights.x;
  if (weights.y > 0.) m += poseBone(joints.y) * weights.y;
  if (weights.z > 0.) m += poseBone(joints.z) * weights.z;
  if (weights.w > 0.) m += poseBone(joints.w) * weights.w;
  return m;
}`;

/** Metres round the lens in which nobody is drawn but for the arms: from the driver's seat one's own head would fill the picture. */
export const LENS = { value: 0 };

const CLOTH = /* glsl */ `
/** Turns the main colour of the clothes into that of this person; folds, seams and prints stay. */
vec3 bcDye(vec3 c) {
  float own = 1. - smoothstep(.45, .8, vPart.y), s = c.r + c.g + c.b + .02;
  if (own <= 0.) return c;
  vec3 f = vec3(1.);
  for (int i = 0; i < 2; i++) {
    vec3 k = uKeys[vLayer * 2 + i]; float ks = k.r + k.g + k.b + .02;
    vec3 off = abs(c / s - k / ks);
    float near = (1. - smoothstep(.07, .16, off.r + off.g + off.b)) * (1. - smoothstep(1.1, 2.1, abs(log2(s / ks))));
    f = mix(f, i == 0 ? vTop.rgb : vLegs.rgb, near);
  }
  return min(c * mix(vec3(1.), f, own), vec3(.85));
}
/** Folds and seams painted in the picture catch the light like real ones. */
vec3 bcFolds(vec3 n, vec2 uv, vec3 pos, float bare) {
  vec2 ux = dFdx(uv), uy = dFdy(uv);
  float d = length(pos), k = smoothstep(12., 5., d) * (1. - .75 * bare);
  vec3 w = vec3(.3, .6, .1);
  float h = log2(dot(texture2D(map, uv, 1.).rgb, w) + .03);
  vec2 g = vec2(log2(dot(texture2D(map, uv + ux, 1.).rgb, w) + .03) - h, log2(dot(texture2D(map, uv + uy, 1.).rgb, w) + .03) - h);
  if (k <= 0.) return n;
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (g.x * r1 + g.y * r2) * .0036 * k;
  float l = length(grad), most = abs(det) * .8;
  if (l > most) grad *= most / l;
  return normalize(abs(det) * n - grad);
}`;
const LIGHT = /* glsl */ `
{ // Light from behind catches cloth and hair at the edge, skin lets some of it through.
  float edge = pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.);
  float hair = bcHead * (1. - smoothstep(.02, .3, bcSkin)) * (1. - smoothstep(.25, .5, diffuseColor.g));
  // Hair shines across its strands, twice: clear, and lower down in its own colour (after Kajiya and Kay, Scheuermann).
  vec3 T = normalize(vUpward - geometryNormal * dot(vUpward, geometryNormal) + 1e-4);
  float strand = (bcNoise(vMapUv * vec2(520., 24.)) - .5) * smoothstep(5., 1.5, length(vViewPosition));
  #if NUM_HEMI_LIGHTS > 0
  vec3 sky = hemisphereLights[0].skyColor;
  reflectedLight.indirectDiffuse += sky * (diffuseColor.rgb * .75 + .035) * edge * .45;
  #if NUM_DIR_LIGHTS > 0
  // Also in the shade the light comes from somewhere: the open side towards the sun is brighter than the other.
  { vec3 L = directionalLights[0].direction; vec3 U3 = mat3(viewMatrix) * vec3(0., 1., 0.);
    vec3 S = normalize(L - U3 * dot(L, U3) * .75);
    float a = .5 + .5 * dot(geometryNormal, S);
    reflectedLight.indirectDiffuse *= mix(.78, 1.42, a * a * (3. - 2. * a)); }
  #endif
  { float s1 = dot(normalize(T + geometryNormal * (strand * .35 - .08)), normalize(geometryViewDir + mat3(viewMatrix) * vec3(0., 1., 0.)));
    reflectedLight.indirectSpecular += sky * hair * pow(sqrt(max(0., 1. - s1 * s1)), 60.) * .022; }
  #endif
  #if NUM_DIR_LIGHTS > 0
  float behind = saturate(-dot(geometryViewDir, directLight.direction)), side = saturate(dot(geometryNormal, directLight.direction) + .35);
  reflectedLight.directDiffuse += directLight.color * (diffuseColor.rgb * .55 + .03) * edge * side * (.16 + .6 * behind);
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1., .32, .18) * bcSkin * side * .07;
  { vec3 H = normalize(geometryViewDir + directLight.direction);
    float t1 = dot(normalize(T + geometryNormal * (strand * .35 - .08)), H), t2 = dot(normalize(T + geometryNormal * (strand * .5 + .14)), H);
    float lit = saturate(dot(geometryNormal, directLight.direction) + .25) * hair;
    reflectedLight.directSpecular += directLight.color * lit * (pow(sqrt(max(0., 1. - t1 * t1)), 90.) * .025 + pow(sqrt(max(0., 1. - t2 * t2)), 24.) * diffuseColor.rgb * .35); }
  #endif
  #ifndef NO_LAMPS
  if (uLamp.x > .02) { // The nearest pool of lamplight shines on the side that is turned to it.
    vec2 q = (vWPos.xz - uRect.xy) * uRect.zw, e = uRect.zw * 4.;
    vec3 w = vec3(.4, .5, .1);
    vec2 g = vec2(dot(texture2D(uLampMap, q + vec2(e.x, 0.)).rgb - texture2D(uLampMap, q - vec2(e.x, 0.)).rgb, w), dot(texture2D(uLampMap, q + vec2(0., e.y)).rgb - texture2D(uLampMap, q - vec2(0., e.y)).rgb, w));
    vec3 at = texture2D(uLampMap, q).rgb;
    vec3 L = normalize(mat3(viewMatrix) * vec3(g.x * 5., .55, g.y * 5.));
    float f = saturate(dot(geometryNormal, L) * .8 + .2);
    vec3 lamp = (at * at * 2.2 + at * .12) * uLamp.x;
    reflectedLight.directDiffuse *= mix(1., mix(.5, 1.05, f), uLamp.x);
    reflectedLight.directDiffuse += lamp * material.diffuseColor * f * .5 + lamp * (diffuseColor.rgb * .5 + .03) * edge * saturate(dot(geometryNormal, L) + .4) * .45;
    reflectedLight.indirectDiffuse += sky * diffuseColor.rgb * uLamp.x * .1;
  }
  #endif
}`;

/** Main colours of the upper and the lower clothes in each picture of a body. */
function coloursOf(g, pictures) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const { uv, joints, weights } = g.attributes;
  const top = [];
  const legs = [];
  for (let i = 0; i < uv.count; i++) {
    let k = 0;
    for (let j = 1; j < 4; j++) if (weights.array[i * 4 + j] > weights.array[i * 4 + k]) k = j;
    const n = BONES[joints.array[i * 4 + k]];
    const list = /^(spine_0[23]|clavicle|upperarm)/.test(n) ? top : /^(thigh|calf)/.test(n) ? legs : null;
    list?.push((Math.min(size - 1, Math.floor(uv.array[i * 2 + 1] * size)) * size + Math.min(size - 1, Math.floor(uv.array[i * 2] * size))) * 4);
  }
  return pictures.map((p) => {
    c.drawImage(p, 0, 0, size, size);
    const { data } = c.getImageData(0, 0, size, size);
    const of = (list) => mainColour(Float32Array.from({ length: list.length * 3 }, (_, i) => (data[list[Math.floor(i / 3)] + (i % 3)] / 255) ** 2.2));
    return { top: of(top), legs: of(legs) };
  });
}

/** Files on their way: asked for while the city is being built, read when it is their turn. */
const ahead = new Map();
function get(f) {
  if (!ahead.has(f)) ahead.set(f, fetch(new URL(f, dir)).then((r) => {
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r;
  }));
  return ahead.get(f);
}
const CLIPS = ['anims', 'anims_extra'];
export async function fetchPeople() {
  const index = await (await get('index.json')).clone().json();
  for (const f of CLIPS.flatMap((c) => [`${c}.glb`, `${c}.json`])) get(f).catch(() => {});
  for (const [id, { variants }] of Object.entries(index)) for (const f of [`${id}.glb`, ...variants.map((_, i) => `${id}_v${i + 1}.webp`)]) get(f).catch(() => {});
}

async function loadModel(id, index) {
  const j = open(await unglb(await (await get(`${id}.glb`)).arrayBuffer()));
  const skin = j.skins[0].joints.map((i) => B[j.nodes[i].name]);
  const at = [];
  j.skins[0].joints.forEach((i, k) => (at[skin[k]] = j.world(i).p.toArray()));
  const geo = {};
  for (const d of j.nodes) {
    if (d.mesh === undefined) continue;
    const p = j.meshes[d.mesh].primitives[0];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(j.read(p.attributes.POSITION), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(j.read(p.attributes.NORMAL), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(j.read(p.attributes.TEXCOORD_0), 2));
    const joint = Uint8Array.from(j.read(p.attributes.JOINTS_0), (k) => skin[k]);
    g.setAttribute('joints', new THREE.BufferAttribute(joint, 4));
    g.setAttribute('weights', new THREE.BufferAttribute(j.read(p.attributes.WEIGHTS_0), 4));
    g.setIndex(new THREE.BufferAttribute(j.read(p.indices), 1));
    geo[d.name.replace(/\.\d+$/, '')] = g;
  }
  const { sex, height } = index;
  // The two whose eyes one looks through have their own arms before them.
  if (id === 'kerem' || id === 'defne') smooth(geo.near, BONES.map((n) => (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n) ? 1 : 0)));
  const { near } = geo;
  const face = faceData({ pos: near.attributes.position.array, nor: near.attributes.normal.array, uv: near.attributes.uv.array, idx: near.index.array }, height, sex === 'female');
  near.setAttribute('face', new THREE.BufferAttribute(face.out, 4));
  const blobs = await Promise.all([j.blob(0), ...index.variants.map((v, i) => get(`${id}_v${i + 1}.webp`).then((r) => r.blob()))]);
  let pictures = await Promise.all(blobs.map((b) => createImageBitmap(b)));
  let size = pictures[0].width;
  if (/low/.test(G.settings.quality)) {
    // On the small steps nobody is drawn larger than half of that; the browser shrinks them beside the main thread.
    size /= 2;
    const whole = pictures;
    pictures = await Promise.all(whole.map((p) => createImageBitmap(p, { resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' })));
    for (const p of whole) p.close();
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size * pictures.length;
  const c = canvas.getContext('2d');
  pictures.forEach((p, i) => c.drawImage(p, 0, i * size, size, size));
  const map = releaseTexture(new THREE.CanvasTexture(canvas), { opaque: true });
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const keys = coloursOf(near, pictures);
  for (const p of pictures) p.close();
  const scarf = /scarf/.test(id);
  const part = BONES.map((n) => new THREE.Vector3(
    /^(lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n) ? 1 : 0,
    /^(neck|head|hand|thumb|index|middle|ring|pinky)/.test(n) ? (scarf && /^(neck|head)/.test(n) ? 0.4 : 1) : 0,
    /^(spine_01|pelvis)/.test(n) ? 1 : /^spine_02/.test(n) ? 0.75 : /^(spine_03|thigh)/.test(n) ? 0.5 : /^calf/.test(n) ? 0.25 : 0,
  ));
  const material = patch(new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }), {
    key: `person${pictures.length}`,
    uniforms: { uPoses: { value: poses }, uLayers: { value: pictures.length }, uLens: LENS, uPart: { value: part }, uKeys: { value: keys.flatMap((k) => [k.top, k.legs]).map((k) => new THREE.Vector3(...(k ?? [9, 9, 9]))) }, uMid: { value: at[B.spine_01][2] } },
    vertex: `${HEAD}\nattribute vec4 face; uniform float uLayers, uMid; uniform vec3 uPart[${BONES.length}]; varying float vTone; varying vec3 vPart; varying vec4 vFace; flat varying vec4 vTop, vLegs; flat varying int vLayer; varying vec3 vUpward;`,
    fragment: `varying float vTone; varying vec3 vPart; varying vec4 vFace; flat varying vec4 vTop, vLegs; flat varying int vLayer; varying vec3 vUpward; uniform float uLens; uniform vec3 uKeys[${pictures.length * 2}];\n${CLOTH}`,
    vs: {
      uv_vertex: /* glsl */ `
vMapUv = vec2(uv.x, (clamp(uv.y, .002, .998) + look.y) / uLayers); vTone = look.z; vLayer = int(look.y + .5);
vPart = uPart[int(joints.x + .5)] * weights.x + uPart[int(joints.y + .5)] * weights.y + uPart[int(joints.z + .5)] * weights.z + uPart[int(joints.w + .5)] * weights.w;
{ ivec2 p = ivec2(${BONES.length * 3}, int(look.x + .5)); vTop = texelFetch(uPoses, p, 0); vLegs = texelFetch(uPoses, p + ivec2(1, 0), 0); }
vFace = vec4(face.xy, face.z, (face.w + look.y) / uLayers);`,
      beginnormal_vertex: 'mat4 poseM = poseSkin(); objectNormal = mat3(poseM) * objectNormal; vUpward = normalize(mat3(modelViewMatrix) * mat3(poseM) * vec3(0., 1., -.25));',
      begin_vertex: /* glsl */ `
// Stout or slender: the trunk and the legs widen about their own middle, the head and the arms stay.
transformed.xz = (transformed.xz - vec2(0., uMid)) * (1. + look.w * vPart.z * vec2(.11, .17)) + vec2(0., uMid);
transformed.yz += face.x * vLegs.w * vec2(-.0065, -.0025);
transformed = (poseM * vec4(transformed, 1.)).xyz;`,
    },
    fs: { map_fragment: /* glsl */ `
if (vPart.x < .5 && dot(vViewPosition, vViewPosition) < uLens * uLens) discard;
bool eye = vFace.y > .5;
if (eye) {
  float lid = 2. + mix(.62, -.9, vTop.w);
  if (vFace.y > lid) { diffuseColor.rgb = texture2D(map, vFace.zw).rgb * mix(.62, .95, smoothstep(lid, lid + .16, vFace.y)); eye = false; }
} else {
  diffuseColor.rgb = bcDye(diffuseColor.rgb);
  // Dark cloth keeps its folds in the shade.
  diffuseColor.rgb = mix(pow(diffuseColor.rgb, vec3(.9)), diffuseColor.rgb, max(vPart.y, .25));
}
diffuseColor.rgb *= vTone;
float bcSkin = smoothstep(.06, .2, diffuseColor.r - diffuseColor.b) * smoothstep(.12, .3, diffuseColor.r);
float bcHead = smoothstep(.75, .95, vPart.y) * smoothstep(.8, .2, vPart.x);`,
      roughnessmap_fragment: 'if (eye) roughnessFactor = .12; else if (vFace.y > .5) roughnessFactor = .9; else roughnessFactor = mix(roughnessFactor, .55, bcSkin * vPart.y);',
      normal_fragment_maps: 'if (vFace.y < .5) normal = bcFolds(normal, vMapUv, -vViewPosition, vPart.y);',
      // The street darkens legs and hems; without that a body looks pasted on.
      lights_physical_fragment: 'bcAO = mix(.62, 1., smoothstep(.05, 1.15, vWPos.y - bcGround(vWPos.xz)));',
      lights_fragment_end: LIGHT,
    },
  });
  // Wet cloth goes dark, not glossy.
  material.defines.WETSHINE = '.66';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => {
    s.uniforms.uPoses = { value: poses };
    s.vertexShader = s.vertexShader.replace('void main() {', `${HEAD}\nvoid main() {`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (poseSkin() * vec4(transformed, 1.)).xyz;');
  };
  depth.customProgramCacheKey = () => 'person-depth';
  const draw = (g) => {
    const look = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('look', look);
    const m = new THREE.InstancedMesh(g, material, CAP);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.customDepthMaterial = depth;
    m.castShadow = m.receiveShadow = true;
    // In the coarse shadow map a body is two dots wide. In the sharp one the plain body does for all but the nearest.
    m.onBeforeShadow = (r, o, c, light) => {
      m.userData.count = m.count;
      m.count = light === G.sky.far.shadow.camera ? 0 : m.userData.shades;
    };
    m.onAfterShadow = () => void (m.count = m.userData.count);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.count = 0;
    m.visible = false;
    G.scene.add(m);
    return m;
  };
  // The frame of a held thing: z along the fingers, y towards the thumb, x out of the right palm.
  const v = (n) => new THREE.Vector3(...at[B[n]]);
  const grip = ['r', 'l'].map((s) => {
    const z = v(`middle_01_${s}`).sub(v(`hand_${s}`)).normalize();
    const y = v(`index_01_${s}`).sub(v(`pinky_01_${s}`));
    y.addScaledVector(z, -y.dot(z)).normalize();
    const x = y.clone().cross(z);
    const o = v(`hand_${s}`).lerp(v(`middle_01_${s}`), 0.85).addScaledVector(x, s === 'r' ? 0.03 : -0.03);
    return new THREE.Matrix4().makeBasis(x, y, z).setPosition(o);
  });
  Bodies[id] = { id, index, at, hipY: at[B.pelvis][1], height: index.height, near: draw(geo.near), far: draw(geo.far), layers: pictures.length, grip, eyes: face.eyes, keys };
}

/** Collects the bodies of this frame: call `begin`, `put` for each body, `end`. */
const wanted = [];
let used = 0;
/** Nearer than this one's shadow shows the fingers. */
const FINE = 6.5;
export const Crowd = {
  begin() {
    used = 0;
  },
  /** `d`: how far off it is. */
  put(body, matrix, row, layer, tone, far, girth = 0, d = 0) {
    const w = (wanted[used++] ??= { m: new Float32Array(16), look: new Float32Array(4) });
    matrix.toArray(w.m);
    w.look[0] = row;
    w.look[1] = layer;
    w.look[2] = tone;
    w.look[3] = girth;
    w.body = body;
    // Who is drawn finely, and whose shadow is.
    w.kind = far ? 2 : d < FINE ? 0 : 1;
  },
  end() {
    for (const id in Bodies) {
      const { near, far } = Bodies[id];
      for (const m of [near, far]) m.count = m.userData.shades = 0;
      // The fine mesh: first those who throw their shadow with it. The plain one: first those it shows, then the others' shadows.
      fill(Bodies[id], near, 0, near.userData);
      fill(Bodies[id], near, 1);
      fill(Bodies[id], far, 2, far.userData);
      const shown = far.count;
      fill(Bodies[id], far, 1, far.userData);
      upload(near);
      upload(far);
      far.count = shown;
    }
    rows();
  },
};
function fill(body, m, kind, shades = null) {
  const { look } = m.geometry.attributes;
  for (let i = 0; i < used && m.count < CAP; i++) {
    const w = wanted[i];
    if (w.kind !== kind || w.body !== body) continue;
    m.instanceMatrix.array.set(w.m, m.count * 16);
    look.array.set(w.look, m.count * 4);
    m.count++;
  }
  if (shades) shades.shades = m.count;
}
function upload(m) {
  m.visible = m.count > 0;
  if (!m.count) return;
  const { look } = m.geometry.attributes;
  for (const [a, n] of [[m.instanceMatrix, 16], [look, 4]]) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, m.count * n);
    a.needsUpdate = true;
  }
}

/** Hands over only the rows of the pose picture that somebody stands in: all of it is half a megabyte. */
let handed = false;
function rows() {
  const { renderer } = G;
  const t = renderer?.properties.get(poses).__webglTexture;
  if (!t || !handed) {
    // The first time three makes the texture.
    poses.needsUpdate = true;
    handed = !!t;
    return;
  }
  let top = 0;
  for (let i = 0; i < used; i++) top = Math.max(top, wanted[i].look[0]);
  if (!used) return;
  const gl = renderer.getContext();
  const { width, data } = poses.image;
  renderer.state.bindTexture(gl.TEXTURE_2D, t);
  // Whatever the last picture was unpacked with does not suit rows of numbers.
  for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 4]]) gl.pixelStorei(k, v);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, top + 1, gl.RGBA, gl.FLOAT, data);
}

const free = [];
export function takeRow() {
  const r = free.pop() ?? -1;
  if (r >= 0) {
    dyed(r, WHITE, WHITE);
    alive(r, 0, 0);
  }
  return r;
}
const WHITE = [1, 1, 1];
export const giveRow = (r) => r >= 0 && free.push(r);

export async function loadPeople(progress = () => {}) {
  const [index, ...files] = await Promise.all([
    get('index.json').then((r) => r.json()),
    ...CLIPS.map(async (f) => {
      const [buf, about] = await Promise.all([get(`${f}.glb`).then((r) => r.arrayBuffer()).then(unglb), get(`${f}.json`).then((r) => r.json())]);
      return { buf, about };
    }),
  ]);
  loadClips(files);
  poses = new THREE.DataTexture(new Float32Array((BONES.length * 3 + 2) * ROWS * 4), BONES.length * 3 + 2, ROWS, THREE.RGBAFormat, THREE.FloatType);
  poses.needsUpdate = true;
  for (let i = ROWS - 1; i >= 0; i--) free.push(i);
  const ids = Object.keys(index);
  let done = 0;
  await Promise.all(ids.map((id) => loadModel(id, index[id]).then(() => progress(++done / ids.length))));
  ahead.clear();
}
