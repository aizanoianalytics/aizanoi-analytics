/**
 * Street and park trees. Each kind is grown once from a seed: trunk and boughs with bark, leaf clusters on cards;
 * what sheds its leaves shows sprays of twigs instead from November to March.
 * Far trees are pictures of the same models, taken when the game starts.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded, lerp, clamp } from '../core/g.js';
import { U, patch } from '../gfx/shading.js';
import { card } from '../gfx/textures.js';
import { Mesher } from '../gfx/mesher.js';
import { outerHeight } from './outskirts.js';

/** crown: [height, radius, thickness] of leaf balls as shares of the tree; bare = clear trunk; cards per tree and their size. */
const KIND = {
  linden: { h: 8.5, bare: 0.26, r: 0.33, trunk: 0.15, cards: 330, size: 1.12, bark: 'bark_linden', shape: 'egg', tint: 0x6b5d4c },
  plane: { h: 13, bare: 0.24, r: 0.4, trunk: 0.24, cards: 430, size: 1.6, bark: 'bark_plane', shape: 'round', tint: 0xb3ab95, twig: 0x6e604e },
  pine: { h: 10.5, bare: 0.3, r: 0.32, trunk: 0.17, cards: 290, size: 1.25, bark: 'bark_pine', shape: 'cone', tint: 0x6a5140, evergreen: true },
  cypress: { h: 9.5, bare: 0.05, r: 0.105, trunk: 0.13, cards: 260, size: 0.92, bark: 'bark_linden', shape: 'flame', tint: 0x5a4a3c, evergreen: true },
  olive: { h: 4.6, bare: 0.27, r: 0.46, trunk: 0.15, cards: 220, size: 0.86, bark: 'bark_linden', shape: 'round', tint: 0x7a7264, evergreen: true },
  oleander: { h: 2.5, bare: 0.05, r: 0.5, trunk: 0.05, cards: 110, size: 0.74, bark: 'bark_linden', shape: 'bush', tint: 0x6d6250, evergreen: true },
  mulberry: { h: 6.4, bare: 0.32, r: 0.45, trunk: 0.17, cards: 300, size: 1.12, bark: 'bark_linden', shape: 'round', tint: 0x6d5e4b },
};
const VARIANTS = 2;
/** Leaf colour and how many leaves hang (shared by near and far trees); distance where models give way to pictures. */
/** uClear: the player as the camera sees them, and how wide the view to them is kept open through the leaves (0 = not at all). */
export const LEAF = { uClear: U.uClear, uLeaf: { value: new THREE.Vector4(1, 1, 1, 1) }, uSwap: { value: 80 } };

/** Yearly course: [day of year, r, g, b, amount]. */
const YEAR = [
  [0, 0.9, 0.7, 0.4, 0], [74, 1.1, 1.25, 0.7, 0], [84, 1.15, 1.28, 0.7, 0.16], [100, 1.2, 1.28, 0.75, 0.55], [125, 1.1, 1.14, 0.85, 1], [190, 1, 1, 1, 1], [255, 1.05, 0.97, 0.85, 1],
  [290, 1.5, 1.02, 0.5, 0.95], [315, 1.75, 0.95, 0.38, 0.6], [335, 1.6, 0.8, 0.35, 0.12], [350, 0.9, 0.7, 0.4, 0], [366, 0.9, 0.7, 0.4, 0],
];
export function season(date) {
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 864e5;
  const i = YEAR.findIndex((y) => y[0] > day);
  const [a, b] = [YEAR[i - 1], YEAR[i]];
  const t = (day - a[0]) / (b[0] - a[0]);
  LEAF.uLeaf.value.set(...[1, 2, 3, 4].map((k) => lerp(a[k], b[k], t)));
}

export async function buildTrees(world) {
  const names = world.meta.species;
  TWIG.uTwig.value = twigs();
  const shots = [];
  for (const [si, name] of names.entries()) {
    const kind = KIND[name];
    const leaves = await card(`leaf_${name}`);
    const bark = await card(`${kind.bark}_a`, { repeat: true });
    const mats = { leaf: leafMaterial(leaves, kind.evergreen), wood: woodMaterial(bark), shade: kind.evergreen ? undefined : shadeMaterial() };
    for (let v = 0; v < VARIANTS; v++) {
      const { wood, crown } = grow(kind, si * 31 + v * 7 + 5);
      shots.push({ name, v, kind, wood, crown, leaves, bark, mats });
    }
  }
  const atlas = photograph(shots);
  shots.forEach((s, i) => {
    const near = { near: 0, far: 150, cast: true, fixed: true, limit: () => LEAF.uSwap.value + 50 };
    G.field.define(`tree_${s.name}_${s.v}`, [
      { ...near, geometry: s.wood, material: s.mats.wood },
      { ...near, geometry: s.crown, material: s.mats.leaf, depth: s.mats.shade, thin: Math.round(s.crown.userData.leafy / 6 * 0.45) * 6 },
      { near: 25, far: 900, geometry: picture(s, i, shots.length), material: atlas[s.kind.evergreen ? 1 : 0], cast: false, receive: false },
    ]);
  });
  const r = seeded(11);
  for (const [x, z, sp, size] of world.trees) {
    if (world.facades.hides(x, z, 5.5, 1)) continue; // shopkeepers see to that
    const name = names[sp];
    const y = world.terrain(x, z) - 0.05;
    const w = size * (0.9 + r() * 0.2);
    const k = 0.84 + r() * 0.3;
    G.field.add(`tree_${name}_${r() < 0.5 ? 0 : 1}`, x, y, z, r() * 6.28, w, size, w, [k * (0.94 + r() * 0.12), k, k * 0.95]);
    if (name !== 'oleander') world.solid.addPost(x, z, KIND[name].trunk * size * 1.15, y - 1, y + 3, 'tree');
    else world.solid.addPost(x, z, 0.45 * size, y - 1, y + 1.3, 'bush');
  }
  // Beyond the edge of the map: seen, never touched.
  const wild = names.filter((n) => !['oleander', 'palm'].includes(n));
  const outer = outerHeight(world);
  for (const [x, z] of world.beyond.trees) {
    const patchy = Math.sin(x * 0.013) + Math.sin(z * 0.017 + 2) + r() * 1.6; // like stands with like
    const name = wild[Math.floor(((patchy + 2) / 5.6) * wild.length) % wild.length];
    const size = 0.55 + r() * 0.5;
    const k = 0.8 + r() * 0.3;
    G.field.add(`tree_${name}_${r() < 0.5 ? 0 : 1}`, x, outer(x, z) - 0.1, z, r() * 6.28, size, size, size, [k * (0.94 + r() * 0.12), k, k * 0.95]);
  }
}

export function tuneTrees() {
  const q = { lowest: 32, low: 45, medium: 62, high: 80, ultra: 115 }[G.settings.quality] ?? 80;
  LEAF.uSwap.value = q;
}

/* ---------- growing ---------- */

function grow(kind, seed) {
  const r = seeded(seed);
  const wood = new Mesher();
  const crown = new Mesher();
  const { h, bare, shape } = kind;
  const R = kind.r * h;
  const lean = [(r() - 0.5) * 0.05 * h, (r() - 0.5) * 0.05 * h];
  const axis = (t) => [lean[0] * t * t, h * t, lean[1] * t * t];
  const c = new THREE.Color(kind.tint);
  wood.color = [c.r, c.g, c.b].map((v) => v * 2.4);
  const top = shape === 'round' ? 0.72 : shape === 'bush' ? 0.3 : 0.92;
  bough(wood, axis(0), axis(bare), kind.trunk, kind.trunk * 0.8, 7);
  bough(wood, axis(bare), axis((bare + top) / 2), kind.trunk * 0.8, kind.trunk * 0.45, 6);
  bough(wood, axis((bare + top) / 2), axis(top), kind.trunk * 0.45, kind.trunk * 0.12, 5);
  /** Crown radius at height share t (0 = lowest leaves, 1 = tip). */
  const outline = (t) =>
    shape === 'cone' ? (1 - t) ** 0.8 * (0.35 + 0.65 * Math.min(1, t * 6))
    : shape === 'flame' ? Math.sin(Math.PI * Math.min(1, 0.14 + t * 0.86)) ** 0.7
    : shape === 'egg' ? Math.sin(Math.PI * (0.13 + 0.87 * t) ** 0.8) ** 0.75
    : Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  const y0 = h * (bare - (shape === 'round' ? 0.03 : 0));
  // Leaf balls: boughs lead to them, cards sit on their shells.
  const balls = [];
  const n = { cone: 16, flame: 12, egg: 13, round: 13, bush: 6 }[shape];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.4 + r() * 0.4) / n;
    const a = i * 2.4 + r() * 0.8;
    const rad = outline(t) * R;
    const out = shape === 'flame' ? 0.35 : t > 0.9 ? 0.2 : 0.62 + r() * 0.12;
    const o = axis(bare + (1 - bare) * t);
    const b = {
      x: o[0] + Math.sin(a) * rad * out, y: y0 + (h - y0) * t, z: o[2] + Math.cos(a) * rad * out,
      r: Math.max(0.3, rad * (shape === 'cone' ? 0.5 : shape === 'flame' ? 0.8 : 0.56) + R * 0.08),
    };
    b.y = Math.min(b.y, h - b.r * 0.6);
    balls.push(b);
    if (shape !== 'flame' && shape !== 'bush') {
      const s = axis(clamp(bare + (1 - bare) * t - 0.13, bare * 0.95, top));
      const mid = [lerp(s[0], b.x, 0.55), lerp(s[1], b.y, 0.4), lerp(s[2], b.z, 0.55)];
      const w = kind.trunk * lerp(0.42, 0.14, t);
      bough(wood, s, mid, w, w * 0.65, 4);
      bough(wood, mid, [b.x, b.y, b.z], w * 0.65, w * 0.2, 4);
    } else if (shape === 'bush') bough(wood, axis(0), [b.x, b.y, b.z], kind.trunk * 0.6, kind.trunk * 0.25, 4);
  }
  const area = balls.reduce((s, b) => s + b.r * b.r, 0);
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const b of balls)
    for (let k = Math.max(3, Math.round((kind.cards * b.r * b.r) / area)); k > 0; k--) {
      v.set(r() * 2 - 1, r() * 2 - 0.85, r() * 2 - 1).normalize();
      const d = b.r * (0.35 + 0.65 * Math.sqrt(r()));
      const p = [b.x + v.x * d, b.y + v.y * d * 0.85, b.z + v.z * d];
      const s = (kind.size / 2) * (0.75 + r() * 0.5);
      q.setFromEuler(e.set(r() * 6.28, r() * 6.28, r() * 6.28));
      // Shell cards lie more or less on the ball, so the crown reads as a surface and not as noise.
      m.lookAt(v, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
      const lay = new THREE.Quaternion().setFromRotationMatrix(m);
      q.slerp(lay, 0.45);
      const corner = (x, y) => v.clone().set(x * s, y * s, 0).applyQuaternion(q);
      const cs = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      const inner = clamp(Math.hypot(p[0], (p[1] - (y0 + h) / 2) * 0.8, p[2]) / R, 0, 1);
      const high = clamp((p[1] - y0) / (h - y0), 0, 1);
      const ao = (0.42 + 0.58 * inner) * (0.62 + 0.38 * high);
      crown.color = [ao * (0.93 + r() * 0.14), ao * (0.95 + r() * 0.1), ao * (0.9 + r() * 0.1)];
      const o = crown.count;
      const phase = r();
      cs.forEach((c1, i) => {
        // Normals point away from the middle of the tree: soft, tree-like light instead of flickering cards.
        const nx = p[0] + c1.x * 0.6;
        const ny = (p[1] + c1.y * 0.6 - lerp(y0, h, 0.38)) * 0.9;
        const nz = p[2] + c1.z * 0.6;
        const L = Math.hypot(nx, ny, nz) || 1;
        crown.vert(p[0] + c1.x, p[1] + c1.y, p[2] + c1.z, nx / L, ny / L, nz / L, i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0);
      });
      (crown.phase ??= []).push(phase, phase, phase, phase);
      crown.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  const leafy = crown.i.length;
  crown.i = scatter(crown.i, 6);
  if (!kind.evergreen) balls.forEach((b, i) => spray(crown, b, axis(0.5), seeded(seed * 100 + i), new THREE.Color(kind.twig ?? kind.tint)));
  const cg = crown.build();
  cg.userData.leafy = leafy;
  cg.setAttribute('phase', new THREE.Float32BufferAttribute(crown.phase, 1));
  return { wood: wood.build(), crown: cg };
}

/** The same quads in another order, so that the first half of them is a thinner crown and not half a tree. */
export function scatter(index, size) {
  const n = index.length / size;
  let step = Math.max(1, Math.floor(n * 0.618));
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  while (gcd(step, n) > 1) step++;
  const out = new Array(index.length);
  for (let k = 0; k < n; k++) for (let v = 0; v < size; v++) out[k * size + v] = index[((k * step) % n) * size + v];
  return out;
}

/** Cards with twigs around the end of a bough, all pointing outwards and a little up; their phase is 2 and more. */
function spray(crown, b, middle, r, tint) {
  const out = new THREE.Vector3();
  const flat = new THREE.Vector3();
  const [ox, , oz] = middle;
  for (let k = 0; k < 9; k++) {
    out.set(r() * 2 - 1, r() * 1.6 - 0.5, r() * 2 - 1).normalize();
    out.add(flat.set(b.x - ox, 0, b.z - oz).normalize().multiplyScalar(0.55));
    out.y += 0.3;
    out.normalize();
    flat.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).cross(out).normalize();
    const L = b.r * (1.15 + r() * 0.5);
    const w = L * 0.42;
    // It leaves the bough somewhere along its last stretch.
    const back = r() * 0.27;
    const from = [lerp(b.x, ox, back), b.y - b.r * back * 0.8, lerp(b.z, oz, back)];
    const shade = 0.5 + r() * 0.35;
    crown.color = [tint.r, tint.g, tint.b].map((v) => v * shade);
    const o = crown.count;
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]])
      crown.vert(from[0] + flat.x * w * x + out.x * L * y, from[1] + flat.y * w * x + out.y * L * y, from[2] + flat.z * w * x + out.z * L * y,
        out.x * 0.7, out.y * 0.7 + 0.4, out.z * 0.7, (x + 1) / 2, y);
    const phase = 2 + r();
    crown.phase.push(phase, phase, phase, phase);
    crown.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
}

/** A spray of bare twigs, white on nothing: the card brings the colour. */
function twigs() {
  const S = 256;
  const canvas = Object.assign(document.createElement('canvas'), { width: S, height: S });
  const g = canvas.getContext('2d');
  const r = seeded(77);
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  const steps = 5;
  const branch = (x, y, a, L, w) => {
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 0.24 - a * 0.04;
      const [nx, ny] = [x + (Math.sin(a) * L) / steps, y - (Math.cos(a) * L) / steps];
      g.lineWidth = w * (1 - (0.55 * i) / steps);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      [x, y] = [nx, ny];
      if (w < 1.5) continue;
      for (const side of [-1, 1])
        if (r() < 0.78) branch(x, y, a + side * (0.5 + r() * 0.45), L * (0.34 + r() * 0.2) * (1 - i * 0.09), w * 0.56);
    }
  };
  branch(S / 2, S - 1, 0, S * 0.86, 5.5);
  const t = new THREE.CanvasTexture(canvas);
  t.anisotropy = 4;
  return t;
}

function bough(m, a, b, r0, r1, seg) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.m = new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1));
  m.tube(0, 0, 0, r0, r1, L, seg, false);
  m.m = null;
}

/* ---------- materials ---------- */

const VERT = 'uniform float uSwap; uniform vec4 uLeaf; attribute float phase; varying float vPhase; varying float vSwap;';
/** Set once the canvas is painted. */
const TWIG = { uTwig: { value: null } };
/** Leaves that have fallen and twigs among full leaves are not drawn at all, nor do they throw a shadow. */
const FALL = 'if (phase < 1.5 ? phase > uLeaf.w : uLeaf.w > .9) transformed *= 0.;';
const GRAIN = 'fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))))';
/** Twigs are soon finer than a pixel: from there on they cover their share of the pixels, and the sky stays visible between them. */
const SPRAY = `if (vPhase > 1.5) {
  float level = max(0., log2(length(fwidth(vMapUv)) * 256.));
  float fine = texture2D(uTwig, vMapUv).a * (1.1 + .1 * level);
  diffuseColor = vec4(vec3(1.15), step(mix(.42, .12 + .8 * ${GRAIN}, smoothstep(.6, 2., level)), fine));
}`;
/** Metres over which a tree changes from model to picture, grain by grain. */
const BLEND = 7;
/** Models vanish beyond uSwap, pictures inside it: decided per tree, not per tile. */
const swap = (near) => `
vSwap = ${near ? 1 : 0}.;
#ifdef USE_INSTANCING
  float treeD = distance(cameraPosition.xz, instanceMatrix[3].xz);
  vSwap = smoothstep(uSwap + ${BLEND}., uSwap - ${BLEND}., treeD);
  if (${near ? 'treeD > uSwap + 7.' : 'treeD <= uSwap - 7.'}) transformed *= 0.;
#endif`;
const sway = (power) => `
#ifdef USE_INSTANCING
  float gust = uSky.w * (1.1 + uLamp.w * 1.6) + instanceMatrix[3].x * .13 + instanceMatrix[3].z * .11;
  transformed.xz += vec2(sin(gust), cos(gust * .83)) * (position.y * position.y * .0011) * (.4 + uLamp.w * 4.) ;
  ${power ? 'transformed += normal * sin(gust * 3.1 + phase * 40.) * (.015 + .07 * uLamp.w);' : ''}
#endif`;
const UNI = 'uniform vec4 uSky; uniform vec4 uLamp;';

/** The painted leaves are greener than any real crown. */
const TONE = 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))), diffuseColor.rgb, .77) * vec3(1.03, .97, .98);';

const SHED = 'uniform vec4 uLeaf; uniform vec4 uClear; uniform sampler2D uTwig; varying float vPhase; varying float vSwap;';

/** Leaves and boughs right before the lens thin out instead of filling the picture. */
const CLEAR = `
float grain = ${GRAIN};
if (grain >= vSwap && vSwap < 1.) discard;
if (length(vViewPosition) < 1. + 1.6 * grain) discard;
if (uClear.w > 0.) {
  float along = dot(-vViewPosition, uClear.xyz) / dot(uClear.xyz, uClear.xyz);
  if (along > 0. && along < 1. && grain < .9 && length(-vViewPosition - uClear.xyz * along) < uClear.w * (.45 + .55 * along) * (.75 + .5 * grain)) discard;
}
`;

function leafMaterial(map, evergreen) {
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.72 });
  mat.defines.LEAFY = '';
  return patch(mat, {
    key: `leaf${evergreen ? 1 : 0}`,
    uniforms: { ...LEAF, ...TWIG },
    vertex: UNI + VERT,
    fragment: SHED,
    vs: { begin_vertex: `vPhase = phase;${sway(1)}${swap(true)}\n${evergreen ? '' : FALL}` },
    fs: {
      // A card seen from its edge would be a streak in the sky.
      map_fragment: `${evergreen ? '' : SPRAY}
vec3 card = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
diffuseColor.a *= smoothstep(.1, .34, abs(dot(card, normalize(vViewPosition))));
${CLEAR}
${evergreen ? 'diffuseColor.rgb *= 1.8;' : 'if (vPhase < 1.5) diffuseColor.rgb *= uLeaf.rgb;'} ${TONE}`,
      // Card normals follow the crown, whichever side is seen.
      '-normal_fragment_begin': 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;',
      lights_fragment_end: `
{ // light shining through the leaves
  // Leaves take light from every side: less glare on the sunny half, less night on the other.
  reflectedLight.directDiffuse *= .8; reflectedLight.indirectDiffuse *= vec3(1.24, 1.24, 1.08);
  float through = pow(saturate(dot(-geometryViewDir, normalize((viewMatrix * vec4(uSunDir.xyz, 0.)).xyz))), 3.);
  #if NUM_DIR_LIGHTS > 0
  reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(1.08, 1.08, .6) * (.04 + .24 * through) * vColor.g * RECIPROCAL_PI;
  #endif
}`,
    },
  });
}

/** What the shadow map draws of a crown that sheds its leaves. */
function shadeMaterial() {
  return patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), {
    key: 'leafshade',
    uniforms: { ...LEAF, ...TWIG },
    vertex: 'uniform vec4 uLeaf; attribute float phase; varying float vPhase;',
    fragment: 'uniform sampler2D uTwig; varying float vPhase;',
    vs: { begin_vertex: `vPhase = phase; ${FALL}` },
    fs: { map_fragment: SPRAY },
  });
}

function woodMaterial(map) {
  return patch(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95 }), {
    key: 'bark',
    uniforms: LEAF,
    vertex: `${UNI}uniform float uSwap; varying float vSwap;`,
    fragment: 'uniform vec4 uClear; varying float vSwap;',
    vs: { begin_vertex: sway(0) + swap(true) },
    fs: { map_fragment: CLEAR },
  });
}

/* ---------- pictures for the distance ---------- */

const CELL = [256, 320];
const COLS = 7;
const frame = (s) => {
  const w = Math.max(s.kind.r * s.kind.h * 2.35, 1.6);
  const h = s.kind.h * 1.08;
  return { w, h };
};

function photograph(shots) {
  const rows = Math.ceil(shots.length / COLS);
  // The upper half holds the same trees without leaves.
  const target = new THREE.WebGLRenderTarget(CELL[0] * COLS, CELL[1] * rows * 2, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4,
  });
  const { renderer } = G;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera();
  const old = renderer.getClearColor(new THREE.Color());
  const oldA = renderer.getClearAlpha();
  const shadow = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  const take = (s, i, bare) => {
    const { w, h } = frame(s);
    scene.clear();
    const flat = (map, alphaTest) => new THREE.MeshBasicMaterial({ map, alphaTest, side: THREE.DoubleSide, vertexColors: true, toneMapped: false, fog: false });
    const [a, b] = [flat(s.bark, 0), bare ? flat(TWIG.uTwig.value, 0.2) : flat(s.leaves, 0.42)];
    const { leafy } = s.crown.userData;
    s.crown.setDrawRange(bare ? leafy : 0, bare ? Infinity : leafy);
    scene.add(new THREE.Mesh(s.wood, a), new THREE.Mesh(s.crown, b));
    Object.assign(cam, { left: -w / 2, right: w / 2, bottom: 0, top: h, near: 0.1, far: 60 });
    cam.position.set(0, 0, 30);
    cam.updateProjectionMatrix();
    target.viewport.set((i % COLS) * CELL[0], (Math.floor(i / COLS) + (bare ? rows : 0)) * CELL[1], ...CELL);
    target.scissor.copy(target.viewport);
    target.scissorTest = true;
    renderer.setRenderTarget(target);
    renderer.autoClear = false;
    renderer.render(scene, cam);
    s.crown.setDrawRange(0, Infinity);
    a.dispose();
    b.dispose();
  };
  shots.forEach((s, i) => {
    take(s, i, false);
    if (!s.kind.evergreen) take(s, i, true);
  });
  target.scissorTest = false;
  target.viewport.set(0, 0, target.width, target.height);
  renderer.setRenderTarget(null);
  renderer.autoClear = true;
  renderer.setClearColor(old, oldA);
  renderer.shadowMap.autoUpdate = shadow;
  // The finished picture is a texture of its own by now. What it was smoothed on, over 100 MB, is never drawn on again.
  const [gl, held] = [renderer.getContext(), renderer.properties.get(target)];
  for (const b of [held.__webglColorRenderbuffer, held.__webglDepthRenderbuffer, held.__webglDepthbuffer].flat()) if (gl.isRenderbuffer(b)) gl.deleteRenderbuffer(b);
  target.texture.anisotropy = 4;
  const picture = () => {
    const mat = new THREE.MeshStandardMaterial({ map: target.texture, alphaTest: 0.3, roughness: 0.9, side: THREE.DoubleSide });
    mat.defines.LEAFY = '';
    return mat;
  };
  return [0, 1].map((evergreen) =>
    patch(picture(), {
      key: `treepic${evergreen}`,
      uniforms: LEAF,
      vertex: `${UNI}uniform float uSwap; varying vec2 vQ; varying float vSwap;`,
      fragment: 'uniform vec4 uLeaf; varying vec2 vQ; varying float vSwap;',
      vs: {
        '-beginnormal_vertex': 'vec3 objectNormal = vec3(0., 0., 1.);',
        // Turn towards the eye around the trunk; the instance matrix brings place and size only.
        begin_vertex: `vQ = position.xy;
#ifdef USE_INSTANCING
  vec2 look = normalize(cameraPosition.xz - instanceMatrix[3].xz);
  vec2 ax = normalize(instanceMatrix[0].xz);
  vec2 side = vec2(look.y, -look.x) * position.x;
  // The instance is turned by its own heading; undo that.
  transformed = vec3(dot(side, ax), position.y, dot(side, vec2(-ax.y, ax.x)));
  ${swap(false)}
#endif`,
      },
      fs: {
        map_fragment: `
if (vSwap > 0. && ${GRAIN} < vSwap) discard;
diffuseColor.rgb /= max(diffuseColor.a, .02);
diffuseColor.a = smoothstep(.12, .5, diffuseColor.a);
${evergreen ? '' : `{ float leafy = smoothstep(.0, .06, diffuseColor.g - diffuseColor.r * .92);
  vec4 bare = texture2D(map, vMapUv + vec2(0., .5));
  if (uLeaf.w < .02 || (leafy > .5 && bcHash(floor(vMapUv * vec2(900., 640.))) > uLeaf.w)) diffuseColor = vec4(bare.rgb / max(bare.a, .02), step(.1 + .75 * ${GRAIN}, bare.a));
  else diffuseColor.rgb *= mix(vec3(1.), uLeaf.rgb, leafy); }`}
${TONE}`,
        '-normal_fragment_begin': `
vec3 toEye = normalize(vec3(cameraPosition.x - vWPos.x, 0., cameraPosition.z - vWPos.z)); vec3 sideW = vec3(toEye.z, 0., -toEye.x);
vec3 round_ = normalize(sideW * vQ.x * 1.3 + vec3(0., vQ.y * .9, 0.) + toEye * .75);
vec3 normal = normalize((viewMatrix * vec4(round_, 0.)).xyz); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;`,
        // The picture gets no shadow, not even its own: on average a crown keeps this much of the light.
        lights_fragment_end: 'reflectedLight.directDiffuse *= mix(.38, .74, smoothstep(1., 8., vQ.y));',
      },
    }),
  );
}

/** Upright card around the trunk; x and y of the normal picture run from -1 to 1. */
function picture(s, i) {
  const { w, h } = frame(s);
  const g = new THREE.BufferGeometry();
  const x = i % COLS;
  const y = Math.floor(i / COLS);
  const rows = Math.ceil((Object.keys(KIND).length * VARIANTS) / COLS) * 2;
  const pad = 0.006;
  const [u0, u1, v0, v1] = [(x + pad) / COLS, (x + 1 - pad) / COLS, (y + 0.004) / rows, (y + 1 - pad) / rows];
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, w / 2, h, 0, -w / 2, h, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return g;
}
