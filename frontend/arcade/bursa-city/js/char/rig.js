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
import { B, BONES, PARENT, loadClips, open } from './clips.js';
import { smooth } from './smooth.js';

export { ALL, B, BONES, Clips, FINGERS, LIMBS, PARENT, Pose, solve } from './clips.js';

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
  poses.needsUpdate = true;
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

async function loadModel(id, index) {
  const get = async (f) => {
    const r = await fetch(new URL(f, dir));
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r;
  };
  const j = open(await (await get(`${id}.glb`)).arrayBuffer());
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
  // The two whose eyes one looks through have their own arms before them.
  if (id === 'kerem' || id === 'defne') smooth(geo.near, BONES.map((n) => (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n) ? 1 : 0)));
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
  for (const p of pictures) p.close();
  const map = releaseTexture(new THREE.CanvasTexture(canvas));
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const material = patch(new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }), {
    key: 'person',
    uniforms: { uPoses: { value: poses }, uLayers: { value: pictures.length }, uLens: LENS, uArm: { value: BONES.map((n) => (/^(lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n) ? 1 : 0)) } },
    vertex: `${HEAD}\nuniform float uLayers; uniform float uArm[${BONES.length}]; varying float vTone; varying float vArm;\nfloat arm(float j) { return uArm[int(j + .5)]; }`,
    fragment: 'varying float vTone; varying float vArm; uniform float uLens;',
    vs: {
      uv_vertex: 'vMapUv = vec2(uv.x, (clamp(uv.y, .002, .998) + look.y) / uLayers); vTone = look.z; vArm = dot(vec4(arm(joints.x), arm(joints.y), arm(joints.z), arm(joints.w)), weights);',
      beginnormal_vertex: 'mat4 poseM = poseSkin(); objectNormal = mat3(poseM) * objectNormal;',
      begin_vertex: 'transformed = (poseM * vec4(transformed, 1.)).xyz;',
    },
    fs: { map_fragment: 'if (vArm < .5 && dot(vViewPosition, vViewPosition) < uLens * uLens) discard; diffuseColor.rgb *= vTone;',
      // The street darkens legs and hems; without that a body looks pasted on.
      lights_physical_fragment: 'bcAO = mix(.58, 1., smoothstep(.05, 1.15, vWPos.y - bcGround(vWPos.xz)));',
      lights_fragment_end: /* glsl */ `
{ // Light from behind catches cloth and hair at the edge, skin lets some of it through.
  float edge = pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.);
  float skin = smoothstep(.06, .2, diffuseColor.r - diffuseColor.b) * smoothstep(.12, .3, diffuseColor.r);
  #if NUM_HEMI_LIGHTS > 0
  reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * (diffuseColor.rgb * .6 + .03) * edge * .3;
  #endif
  #if NUM_DIR_LIGHTS > 0
  float behind = saturate(-dot(geometryViewDir, directLight.direction)), side = saturate(dot(geometryNormal, directLight.direction) + .35);
  reflectedLight.directDiffuse += directLight.color * (diffuseColor.rgb * .5 + .02) * edge * side * (.12 + .5 * behind);
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1., .32, .18) * skin * side * .07;
  #endif
}`,
    },
  });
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
    // In the coarse shadow map a body is two dots wide.
    m.onBeforeShadow = (r, o, c, light) => {
      m.userData.count = m.count;
      if (light === G.sky.far.shadow.camera) m.count = 0;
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
  Bodies[id] = { id, index, at, hipY: at[B.pelvis][1], height: index.height, near: draw(geo.near), far: draw(geo.far), layers: pictures.length, grip };
}

/** Collects the bodies of this frame: call `begin`, `put` for each body, `end`. */
export const Crowd = {
  begin() {
    for (const id in Bodies) Bodies[id].near.count = Bodies[id].far.count = 0;
  },
  put(body, matrix, row, layer, tone, far) {
    const m = far ? body.far : body.near;
    if (m.count >= CAP) return;
    matrix.toArray(m.instanceMatrix.array, m.count * 16);
    const a = m.geometry.attributes.look.array;
    const o = m.count * 4;
    a[o] = row;
    a[o + 1] = layer;
    a[o + 2] = tone;
    m.count++;
  },
  end() {
    for (const id in Bodies)
      for (const m of [Bodies[id].near, Bodies[id].far]) {
        m.visible = m.count > 0;
        if (!m.count) continue;
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, m.count * 16);
        m.instanceMatrix.needsUpdate = true;
        const look = m.geometry.attributes.look;
        look.clearUpdateRanges();
        look.addUpdateRange(0, m.count * 4);
        look.needsUpdate = true;
      }
  },
};

const free = [];
export const takeRow = () => free.pop() ?? -1;
export const giveRow = (r) => r >= 0 && free.push(r);

export async function loadPeople(progress = () => {}) {
  const get = (f) => fetch(new URL(f, dir));
  const [index, ...files] = await Promise.all([
    get('index.json').then((r) => r.json()),
    ...['anims', 'anims_extra'].map(async (f) => {
      const [buf, about] = await Promise.all([get(`${f}.glb`).then((r) => r.arrayBuffer()), get(`${f}.json`).then((r) => r.json())]);
      return { buf, about };
    }),
  ]);
  loadClips(files);
  poses = new THREE.DataTexture(new Float32Array(BONES.length * 3 * ROWS * 4), BONES.length * 3, ROWS, THREE.RGBAFormat, THREE.FloatType);
  poses.needsUpdate = true;
  for (let i = ROWS - 1; i >= 0; i--) free.push(i);
  const ids = Object.keys(index);
  let done = 0;
  await Promise.all(ids.map((id) => loadModel(id, index[id]).then(() => progress(++done / ids.length))));
}
