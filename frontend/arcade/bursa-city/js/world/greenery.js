import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';
import { patch, texture } from '../gfx/shading.js';
import { Mesher } from '../gfx/mesher.js';
import { M, propMaterial } from '../gfx/props.js';
import { card, LAYER } from '../gfx/textures.js';
import { SURF } from './data.js';
import { inCity, PARTS } from './bounds.js';
import { hedgeKind } from './furniture.js';

const TILE = 4;
const SIZE = 35;
const PER_CELL = 4;
const MAX_GRASS = 34000;
const MAX_FLOWERS = 7000;
const RANGE = { lowest: 18, low: 26, medium: 36, high: 46, ultra: 62 };
const RANK_EDGE = [1, 0.78, 0.56, 0.38];
const TAU = Math.PI * 2;
const open = (s) => s === SURF.yard || s === SURF.lawn;
const wrap = (n) => ((n % SIZE) + SIZE) % SIZE;
let cover;

/** Seven curved, tapered blades fanning from a tuft root; uv.y is height 0..1, uv.x is blade brightness. */
function blades() {
  const p = [];
  const n = [];
  const uv = [];
  const index = [];
  const count = 12;
  for (let j = 0; j < count; j++) {
    const a = j * 2.399963 + 0.25;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r0 = 0.03 + (j % 5) * 0.05;
    const lean = 0.14 + ((j * 37) % 10) * 0.022;
    const w = 0.013 + (j % 3) * 0.004;
    const h = 0.72 + ((j * 53) % 10) * 0.036;
    const shade = 0.86 + ((j * 29) % 10) * 0.032;
    const ox = ca * r0;
    const oz = sa * r0;
    const mx = ox + ca * lean * 0.42;
    const mz = oz + sa * lean * 0.42;
    const tx = ox + ca * lean;
    const tz = oz + sa * lean;
    const nx = ca * 0.24;
    const nz = sa * 0.24;
    const ny = 0.97;
    const i = p.length / 3;
    if (j > 5) {
      // Every other blade is a plain sliver: twice the grass for the same triangles.
      p.push(ox - sa * w, 0, oz + ca * w, ox + sa * w, 0, oz - ca * w, tx, h * 0.86, tz);
      for (let k = 0; k < 3; k++) n.push(nx, ny, nz);
      uv.push(shade, 0, shade, 0, shade, 0.86);
      index.push(i, i + 1, i + 2);
      continue;
    }
    p.push(
      ox - sa * w, 0, oz + ca * w,
      ox + sa * w, 0, oz - ca * w,
      mx - sa * w * 0.62, h * 0.54, mz + ca * w * 0.62,
      mx + sa * w * 0.62, h * 0.54, mz - ca * w * 0.62,
      tx, h, tz,
    );
    for (let k = 0; k < 5; k++) n.push(nx, ny, nz);
    uv.push(shade, 0, shade, 0, shade, 0.54, shade, 0.54, shade, 1);
    index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3, i + 2, i + 3, i + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Crossed two-card wildflower cluster so blooms have volume from above and every angle. */
function flowerGeo() {
  const p = [];
  const n = [];
  const uv = [];
  const index = [];
  const w = 0.26;
  // Two cards of unequal size, so that the heads never stand in a ring.
  for (const [ang, size, side] of [[0, 1, 0], [Math.PI * 0.41, 0.72, 0.09]]) {
    const c = Math.cos(ang) * size;
    const s = Math.sin(ang) * size;
    const o = p.length / 3;
    for (let row = 0; row <= 2; row++) {
      const y = row * 0.5;
      p.push(side - c * w, y * size, -s * w, side + c * w, y * size, s * w);
      n.push(0, 1, 0, 0, 1, 0);
      uv.push(0, y, 1, y);
    }
    index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

function meadowMesh(card, uniforms) {
  const flower = !!card;
  const g = new THREE.InstancedBufferGeometry().copy(flower ? flowerGeo() : blades());
  const roots = new THREE.InstancedBufferAttribute(new Float32Array((flower ? MAX_FLOWERS : MAX_GRASS) * 4), 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('root', roots);
  g.instanceCount = 0;
  const material = patch(new THREE.MeshStandardMaterial({ map: card, alphaTest: flower ? 0.38 : 0, side: THREE.DoubleSide, roughness: 0.9 }), {
    key: flower ? 'green-wildflowers-v2' : 'green-blades-v2',
    uniforms,
    vertex: `attribute vec4 root;
      uniform vec4 uSky, uLamp; uniform vec3 uMeadow;
      precision highp sampler2DArray;
      uniform sampler2DArray uSod; uniform vec4 uSodLayer;
      varying vec3 vSod; varying float vTip; varying float vBlade;
      float gHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float gNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(gHash(i), gHash(i+vec2(1,0)), f.x), mix(gHash(i+vec2(0,1)), gHash(i+vec2(1,1)), f.x), f.y); }`,
    fragment: `varying vec3 vSod; varying float vTip; varying float vBlade;
      #define NO_WEATHER
      #define NO_LAMPS`,
    vs: {
      '-beginnormal_vertex': 'vec3 objectNormal = normal;',
      begin_vertex: `
      float packed = abs(root.w);
      bool lawn = root.w < 0.;
      float rank = floor(packed * .125);
      bool rim = mod(floor(packed), 2.) > .5;
      bool mown = mod(floor(packed * .25), 2.) > .5;
      float k = fract(packed);
      vec2 delta = root.xz - cameraPosition.xz;
      float d = sqrt(dot(delta, delta) + pow(max(0., abs(root.y - cameraPosition.y) - 5.), 2.));
      float edge = uMeadow.x * (rank < .5 ? 1. : rank < 1.5 ? .78 : rank < 2.5 ? .56 : .38);
      float fade = 1. - smoothstep(edge * .72, edge, d);
      ${flower ? 'fade *= uMeadow.z;' : ''}
      vec4 mvRoot = viewMatrix * vec4(root.xyz, 1.);
      vTip = uv.y;
      vBlade = ${flower ? '1.' : 'uv.x'};
      if (fade < .005 || mvRoot.z > 2.8) {
        transformed = root.xyz;
        vSod = vec3(0.);
      } else {
        float a = k * 6.283185;
        mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
        transformed.xz = rot * position.xz;
        float patchN = gNoise(root.xz * .13) * .65 + gNoise(root.xz * .37) * .35;
        float dry = lawn ? .14 * uMeadow.y : uMeadow.y;
        float snow = uSky.z;
        float h = ${flower
          ? 'mix(.34, .68, k) * mix(.85, 1.15, patchN)'
          : 'lawn || mown ? mix(.07, .16, k) * mix(.8, 1.15, patchN) : mix(.25, .60, k) * mix(.74, 1.22, patchN)'};
        if (rim) h *= .76;
        float distGrow = 1. + smoothstep(8., uMeadow.x, d) * .32;
        transformed.y *= h * fade * (1. - .62 * snow);
        transformed.xz *= fade * (lawn ? .88 : 1.12) * distGrow * (rim ? .8 : 1.);
        float wave = uSky.w * (1.5 + uLamp.w * 2.2) + dot(root.xz, vec2(.19, .14));
        float flutter = sin(wave * 2.3 + k * 19.) * .25;
        vec2 sway = vec2(sin(wave) + flutter, cos(wave * .83) - flutter * .7);
        transformed.xz += sway * (vTip * vTip * h * fade * (.06 + uLamp.w * .28));
        transformed += root.xyz;
        vec4 tile = lawn ? uSodLayer.xxzz : uSodLayer.yyww;
        vec3 sod = textureLod(uSod, vec3(root.x, -root.z, 0.) * tile.z + vec3(0., 0., tile.x), 5.).rgb;
        float big = gNoise(root.xz * .06) * .6 + gNoise(root.xz * .23) * .4;
        float grey = dot(sod, vec3(.3, .6, .1));
        sod = mix(vec3(grey) * vec3(1.02, 1.06, .78), sod, .55) * 1.45;
        sod *= mix(vec3(1.), mix(vec3(.82, 1., .7), vec3(1.12, 1.08, .78), big), .8);
        sod *= mix(.8, 1.12, big);
        vec3 green = sod * (lawn ? vec3(.95, 1.13, .82) : vec3(.90, 1.16, .74));
        vec3 straw = sod * vec3(1.56, 1.22, .62) + vec3(.014, .009, .002);
        vSod = mix(green, straw, dry * mix(.62, 1., k)) * mix(.86, 1.16, k);
      }`,
      ...(flower ? { uv_vertex: 'vMapUv.x = (vMapUv.x + floor(fract(abs(root.w)) * 2.999)) / 3.;' } : {}),
    },
    fs: {
      map_fragment: `
      ${flower
        ? 'vec3 fHue = vSod / max(dot(vSod, vec3(.3, .6, .1)), .05); diffuseColor.rgb *= mix(mix(vec3(1.), fHue, .45) * mix(.65, 1.05, vTip), vec3(1.04), smoothstep(.46, .74, vTip));'
        : 'diffuseColor.rgb *= vSod * vBlade * mix(.54, 1.24, vTip);'}
      diffuseColor.rgb *= mix(1., .64, uSky.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.84, .88, .92), uSky.z * mix(.42, .84, vTip));`,
      '-roughnessmap_fragment': 'float roughnessFactor = mix(.92, .38, uSky.y * .7);',
      '-normal_fragment_begin': 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;',
      lights_physical_fragment: 'bcAO = texture2D(uLampMap, (vWPos.xz - uRect.xy) * uRect.zw).a;',
      lights_fragment_end: `
      {
        float through = pow(saturate(dot(-geometryViewDir, normalize((viewMatrix * vec4(uSunDir.xyz, 0.)).xyz))), 3.);
        #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(1.12, 1.1, .55) * (.03 + .22 * through) * vTip * RECIPROCAL_PI;
        #endif
        vec3 lamp = texture2D(uLampMap, (vWPos.xz - uRect.xy) * uRect.zw).rgb;
        reflectedLight.directDiffuse += lamp * lamp * vec3(1.15, 1.32, 1.2) * uLamp.x * diffuseColor.rgb * mix(.6, 1., vTip);
      }`,
    },
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = flower ? 'meadow wildflowers' : 'meadow grass';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}

function seasonState(date) {
  if (!date) return { dry: 0, bloom: 1 };
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  const day = m * 30.4375 + d;
  // April..June wildflowers; July..September dry Anatolian meadow grass.
  const bloom = m >= 3 && m <= 5 ? (m === 3 && d < 6 ? d / 6 : m === 5 && d > 24 ? (31 - d) / 7 : 1) : 0;
  let dry = 0;
  if (m >= 6 && m <= 8) dry = 1;
  else if (m === 5 && d > 18) dry = (d - 18) / 13;
  else if (m === 9) dry = Math.max(0.32, 1 - d / 26);
  else if (m >= 10 || m <= 1) dry = 0.34;
  else if (m === 2) dry = Math.max(0, 0.34 * (1 - d / 28));
  return { dry, bloom, key: Math.round(day / 4) };
}

/** Whether a wall stands within r metres. */
function byWall(world, x, z, r) {
  // Asked half a million times: written out, and done with the first one found.
  const { cells } = world.solid;
  const i1 = Math.floor((x + r + 8000) / 10), j0 = Math.floor((z - r + 8000) / 10), j1 = Math.floor((z + r + 8000) / 10);
  for (let i = Math.floor((x - r + 8000) / 10); i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const segs = cells.get(i * 4096 + j)?.segs;
      if (segs) for (let k = 0; k < segs.length; k++) {
        const s = segs[k];
        if (!s.ref?.pts) continue;
        const dx = x - s.ax, dz = z - s.az;
        const t = Math.max(0, Math.min(s.L, dx * s.tx + dz * s.tz));
        if ((dx - t * s.tx) ** 2 + (dz - t * s.tz) ** 2 < r * r) return true;
      }
    }
  return false;
}

function fillTile(world, tx, tz) {
  const rand = seeded(Math.imul(tx, 73856093) ^ Math.imul(tz, 19349663) ^ 12345);
  const grass = [];
  const flowers = [];
  for (let j = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++) {
      const x0 = tx * TILE + i;
      const z0 = tz * TILE + j;
      if (!inCity(x0 + 0.5, z0 + 0.5)) continue;
      const s = world.surface(x0 + 0.5, z0 + 0.5);
      if (world.stoopAt(x0 + 0.5, z0 + 0.5, 0.5)) continue;
      if (!open(s)) continue;
      const lawn = s === SURF.lawn;
      const yard = !lawn && byWall(world, x0 + 0.5, z0 + 0.5, 17);
      const rim =
        !open(world.surface(x0 - 0.5, z0 + 0.5)) ||
        !open(world.surface(x0 + 1.5, z0 + 0.5)) ||
        !open(world.surface(x0 + 0.5, z0 - 0.5)) ||
        !open(world.surface(x0 + 0.5, z0 + 1.5));
      const pad = rim ? 0.22 : 0.08;
      const span = 0.5 - pad;
      for (let n = 0; n < PER_CELL; n++) {
        const cx = (n & 1) * 0.5;
        const cz = (n >> 1) * 0.5;
        const x = x0 + pad * 0.5 + cx + rand() * span;
        const z = z0 + pad * 0.5 + cz + rand() * span;
        const k = 0.01 + rand() * 0.98;
        const y = world.terrain(x, z) + world.meta.lift[s] - 0.02;
        // Pack rank (0..3) in bits 3..4, rim flag in bit 0, mown yard in bit 2, fractional k in 0..1, sign = lawn.
        const packed = (n * 8 + (yard ? 4 : 0) + (rim ? 1 : 0) + k) * (lawn ? -1 : 1);
        grass.push(x, y, z, packed);
        if (!lawn && n === 0) {
          const patch = Math.sin(x0 * 0.14 + Math.cos(z0 * 0.13) * 1.4) * Math.cos(z0 * 0.11 - x0 * 0.07);
          const chance = 0.09 + 0.42 * Math.max(0, patch) ** 2;
          if (rand() < (yard ? chance * 0.12 : chance)) flowers.push(x, y + 0.01, z, (rim ? 1 : 0) + k);
        }
      }
    }
  }
  return { tx, tz, grass, flowers };
}

/** Metres round the feet where grass grows wherever one looks, and how far one may turn before it is asked again. */
const ROUND = 9, TURNED = Math.cos(0.19);

function refill(c, x, z, range, bloom) {
  const { fx, fz, wide } = c;
  const r = Math.ceil(range / TILE) + 1;
  const [grass, flowers] = c.meshes.map((m) => m.geometry.attributes.root);
  let ng = 0;
  let nf = 0;
  for (let j = z - r; j <= z + r; j++) {
    for (let i = x - r; i <= x + r; i++) {
      const d = Math.hypot(i - x, j - z) * TILE - TILE * 1.5;
      if (d >= range) continue;
      // Beside the picture and behind the back: a tile counts from its near corner.
      if (d > ROUND && (i - x) * fx + (j - z) * fz < Math.hypot(i - x, j - z) * wide - 1) continue;
      const slot = wrap(j) * SIZE + wrap(i);
      let cell = c.tiles[slot];
      if (cell?.tx !== i || cell.tz !== j) c.tiles[slot] = cell = fillTile(c.world, i, j);
      for (let n = 0; n < cell.grass.length; n += 4) {
        const rank = Math.floor(Math.abs(cell.grass[n + 3]) * 0.125);
        if (d >= range * RANK_EDGE[rank]) continue;
        if (ng < grass.count) grass.setXYZW(ng++, cell.grass[n], cell.grass[n + 1], cell.grass[n + 2], cell.grass[n + 3]);
      }
      if (bloom > 0) {
        const room = flowers.count - nf;
        const take = Math.min(room, cell.flowers.length / 4);
        if (take) {
          for (let q = 0; q < take * 4; q++) flowers.array[nf * 4 + q] = cell.flowers[q];
          nf += take;
        }
      }
    }
  }
  for (const [a, n, m] of [[grass, ng, c.meshes[0]], [flowers, nf, c.meshes[1]]]) {
    m.geometry.instanceCount = n;
    m.visible = n > 0;
    a.clearUpdateRanges();
    if (n) {
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = true;
    }
  }
}

export function updateGreenery() {
  if (!cover || !G.camera) return;
  const p = G.camera.position;
  const x = Math.floor(p.x / TILE);
  const z = Math.floor(p.z / TILE);
  const range = RANGE[G.settings?.quality] ?? RANGE.high;
  const s = seasonState(G.sky?.date);
  cover.uniforms.uMeadow.value.set(range, s.dry, s.bloom);
  const bloomOn = s.bloom > 0.01;
  // Half the width of the picture and as much again as one may turn; whoever looks up or down steeply sees all round.
  const { elements: e } = G.camera.matrixWorld;
  const l = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / l, fz = -e[10] / l;
  // In steps of six degrees, for the view opens a little with the speed of a car.
  const half = Math.ceil((Math.atan(Math.tan((G.camera.fov * Math.PI) / 360) * G.camera.aspect) + 0.22) * 10) / 10;
  const wide = l < 0.8 || half > 1.5 ? -2 : Math.cos(half);
  const same = cover.wide === wide && (wide < -1 || cover.fx * fx + cover.fz * fz > TURNED);
  if (same && cover.x === x && cover.z === z && cover.range === range && cover.bloomOn === bloomOn) return;
  Object.assign(cover, { x, z, range, bloomOn, fx, fz, wide });
  refill(cover, x, z, range, s.bloom);
}

export async function buildGreenery(world) {
  const group = new THREE.Group();
  group.name = 'greenery';
  const card = await texture(new URL('../../data/tex/g_flowers.png', import.meta.url).href);
  const { lawn, yard } = { lawn: LAYER.grass, yard: LAYER.yard };
  const uniforms = {
    uMeadow: { value: new THREE.Vector3() },
    uSod: { value: G.tex.groundA },
    uSodLayer: { value: new THREE.Vector4(lawn, yard, 1 / G.tex.metres[lawn], 1 / G.tex.metres[yard]) },
  };
  const meshes = [meadowMesh(null, uniforms), meadowMesh(card, uniforms)];
  group.add(...meshes);
  cover = { world, uniforms, meshes, tiles: new Array(SIZE ** 2) };
  group.userData.hedges = await plant(world);
  updateGreenery();
  return group;
}

function bushMesh(count, radius, height, cardSize, seed, blooms = false) {
  const r = seeded(seed);
  const m = new Mesher();
  const v = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const mat = new THREE.Matrix4();
  const upV = new THREE.Vector3(0, 1, 0);
  const zero = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + r() * 0.5;
    const rad = Math.sqrt((i + 0.5) / count) * radius;
    const y = 0.12 + (1 - (rad / radius) * 0.65) * height * (0.32 + 0.68 * r());
    const px = Math.sin(a) * rad;
    const pz = Math.cos(a) * rad;
    v.set(px, (y - height * 0.25) * 1.15, pz).normalize();
    const s = cardSize * (0.72 + r() * 0.52);
    q.setFromEuler(e.set(r() * TAU, r() * TAU, r() * TAU));
    mat.lookAt(v, zero, upV);
    q.slerp(new THREE.Quaternion().setFromRotationMatrix(mat), 0.5);
    const corner = (x, cy) => new THREE.Vector3(x * s, cy * s, 0).applyQuaternion(q);
    const cs = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const ao = (0.48 + 0.52 * (rad / radius)) * (0.62 + 0.38 * Math.min(1, y / height));
    const tint = blooms && i % 6 === 0 ? [1.2, 0.72, 0.85] : [0.92 + r() * 0.14, 0.96 + r() * 0.12, 0.88 + r() * 0.1];
    m.color = [ao * tint[0], ao * tint[1], ao * tint[2]];
    const o = m.count;
    cs.forEach((c1, idx) => {
      const nx = px + c1.x * 0.5;
      const ny = Math.max(0.15, y + c1.y * 0.5);
      const nz = pz + c1.z * 0.5;
      const L = Math.hypot(nx, ny, nz) || 1;
      m.vert(px + c1.x, Math.max(0.02, y + c1.y), pz + c1.z, nx / L, ny / L, nz / L, idx === 1 || idx === 2 ? 1 : 0, idx > 1 ? 1 : 0);
    });
    m.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return m.build();
}

function bushMaterial(key, map) {
  return patch(new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82 }), {
    key,
    fs: {
      map_fragment: 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))), diffuseColor.rgb, .78) * vec3(1.06, 1.02, .96);',
      '-normal_fragment_begin': 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;',
    },
  });
}

async function plant(world) {
  const field = G.field;
  const rand = seeded(3926);
  const mat = propMaterial({ key: 'green-prop' });
  const [scrubLeaf, ornLeaf] = await Promise.all([card('leaf_olive'), card('leaf_oleander')]);
  const scrubMat = scrubLeaf ? bushMaterial('green-scrub-leaf', scrubLeaf) : mat;
  const ornMat = ornLeaf ? bushMaterial('green-orn-leaf', ornLeaf) : mat;
  const soil = (x, z) => world.surface(x, z) === SURF.yard;
  const green = (x, z) => open(world.surface(x, z));
  const yAt = (x, z) => world.terrain(x, z) + (world.meta.lift[world.surface(x, z)] ?? 0);
  const kind = (name, far, draw, material = mat, cast = false) => {
    const m = new Mesher({ extra: true });
    draw(m);
    field.define(`green_${name}`, [{ geometry: m.build(), material, far, cast }]);
  };
  const add = (name, x, z, size = 1, wide = size, a = rand() * TAU, color = null) =>
    field.add(`green_${name}`, x, yAt(x, z) - 0.02, z, a, wide, size, wide, color);

  const leaf = (m, x, y, z, a, w, h, lean) => {
    const s = Math.sin(a);
    const c = Math.cos(a);
    const l = [x - c * w, y + h * 0.48, z + s * w];
    const r = [x + c * w, y + h * 0.48, z - s * w];
    const tip = [x + s * lean, y + h, z + c * lean];
    const b = [x, y, z];
    const mid = [x + s * lean * 0.27, y + h * 0.53, z + c * lean * 0.27];
    m.quad(b, r, tip, mid).quad(b, mid, tip, l).quad(mid, tip, r, b).quad(l, tip, mid, b);
  };

  // Photographic Mediterranean maquis / scrub bush using alpha-tested leaf clusters.
  field.define('green_scrub', [{ geometry: bushMesh(46, 0.92, 0.95, 0.38, 701), material: scrubMat, far: 215, cast: true }]);

  // Trimmed apartment garden hedge section (privet / laurel).
  field.define('green_hedge', hedgeKind(2.8, 0.92, 0.68, 190));

  // Ornamental flowering garden shrub (oleander / garden bush with alpha-tested leaf cards).
  field.define('green_ornament', [{ geometry: bushMesh(40, 0.78, 1.05, 0.36, 709, true), material: ornMat, far: 175, cast: true }]);

  // Ditch reeds with plumed seed heads & arching strap leaves.
  kind('reed', 135, (m) => {
    m.data = M.plain;
    for (let i = 0; i < 15; i++) {
      const a = i * 2.39996;
      const h = 0.85 + rand() * 0.95;
      const rad = 0.08 + rand() * 0.32;
      const x = Math.sin(a) * rad;
      const z = Math.cos(a) * rad;
      m.tint(0x6c7548).tube(x, 0, z, 0.013, 0.007, h, 4, false);
      m.tint(i % 3 === 0 ? 0x6b4b32 : 0xa19168).tube(x, h - 0.16, z, 0.025, 0.011, 0.24, 5);
      for (let j = 0; j < 3; j++) {
        m.tint([0x5c6d39, 0x73804a, 0x84874c][j]);
        leaf(m, x, h * (0.16 + j * 0.2), z, a + j * 2.1, 0.028, 0.28 + rand() * 0.34, 0.36);
      }
    }
  });

  // Dry summer fennel / wild weed stalks.
  kind('stalk', 95, (m) => {
    m.data = M.plain;
    for (let i = 0; i < 8; i++) {
      const x = (rand() - 0.5) * 0.58;
      const z = (rand() - 0.5) * 0.58;
      const h = 0.38 + rand() * 0.46;
      m.tint(0xa29560).tube(x, 0, z, 0.008, 0.004, h, 4, false);
      m.tint(i % 2 ? 0x89744d : 0xb8a572).sphere(x, h, z, 0.036, 5, 3, 0.7);
    }
  });

  // Scattered limestone stones / empty-plot cobbles.
  kind('stone', 105, (m) => {
    m.data = M.plain;
    for (let i = 0; i < 5; i++) {
      const a = i * 2.39;
      m.tint([0x8c8270, 0xa49d8f, 0x777569, 0x938d83, 0x807a6d][i]).sphere(
        Math.sin(a) * i * 0.18, 0.02, Math.cos(a) * i * 0.16, 0.09 + rand() * 0.16, 6, 4, 0.36 + rand() * 0.38,
      );
    }
  });

  // Neighbour vegetable garden (bostan) with raised soil beds, staked tomatoes, peppers, cabbages & blue water barrel.
  kind('beds', 195, (m) => {
    m.data = M.plain;
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.72;
      m.tint(0x5c4734).box(x, 0.06, 0, 1.18, 0.14, 5.8, '-y');
      for (const e of [-1, 1]) {
        m.tint(0x886f50).box(x + e * 0.59, 0.11, 0, 0.07, 0.23, 5.9, '-y');
        m.box(x, 0.11, e * 2.92, 1.18, 0.23, 0.06, '-y');
      }
      for (let j = -4; j <= 4; j++) {
        for (const e of [-1, 1]) {
          const z = j * 0.6 + rand() * 0.16;
          const px = x + e * (0.21 + rand() * 0.08);
          if (i === -1) {
            m.tint(0xa08862).tube(px + 0.09, 0.12, z, 0.012, 0.008, 0.92, 5);
            m.tint(0x4b6830).tube(px, 0.12, z, 0.013, 0.008, 0.68, 5);
            m.tint(0xb83524).sphere(px + 0.07, 0.48, z, 0.04, 6, 4);
            m.tint(0xc4482a).sphere(px - 0.05, 0.36, z + 0.04, 0.032, 5, 4);
          } else if (i === 0) {
            m.tint(0x486e34).tube(px, 0.12, z, 0.011, 0.007, 0.44, 5);
            m.tint(0x7c9c38).sphere(px + 0.05, 0.34, z, 0.025, 5, 4, 1.6);
          }
          for (let k = 0; k < 5; k++) {
            m.tint([0x476531, 0x677e40, 0x728a45, 0x5a7432, 0x3e582b][k]);
            leaf(m, px, i === -1 ? 0.32 + rand() * 0.28 : 0.14, z, k * 1.26 + rand(), 0.09, 0.16 + rand() * 0.2, 0.19);
          }
        }
      }
    }
    // Weathered blue plastic irrigation drum + wooden fence posts at one end.
    m.data = M.gloss;
    m.tint(0x2a6696).tube(2.85, 0, -2.5, 0.28, 0.28, 0.86, 10);
    m.data = M.plain;
    m.tint(0x1b3c58).tube(2.85, 0.84, -2.5, 0.285, 0.285, 0.05, 10);
    m.tint(0x7e6648);
    for (const z of [-2.8, 0, 2.8]) m.box(-2.85, 0.48, z, 0.08, 0.98, 0.08, '-y');
    m.box(-2.85, 0.72, 0, 0.04, 0.05, 5.7);
  }, mat, true);

  // Tomatoes on strings, four metres of a greenhouse row.
  const vine = seeded(4711);
  kind('tomatoes', 75, (m) => {
    m.data = M.plain;
    for (let j = 0; j < 9; j++) {
      const z = -1.78 + j * 0.445;
      const x = (j % 2 ? 0.17 : -0.17) + (vine() - 0.5) * 0.06;
      const tall = 1.35 + vine() * 0.35;
      m.tint(0xd8d4c6).tube(x, 0.1, z, 0.004, 0.004, 1.95, 3, false);
      m.tint(0x587337).tube(x, 0.1, z, 0.013, 0.007, tall, 4, false);
      for (let k = 0; k < 11; k++) {
        const y = 0.22 + (k / 11) * tall;
        m.tint([0x3f5c2a, 0x4d6c33, 0x5c7b3b, 0x6b8845][Math.min(3, Math.floor(k / 3))]);
        leaf(m, x, y, z, k * 2.4 + vine(), 0.085, 0.05 + vine() * 0.12, 0.3 + vine() * 0.1);
      }
      for (let k = 0; k < 5; k++) {
        const a = k * 1.9 + vine();
        m.tint(k < 3 ? 0xb93222 : k < 4 ? 0xc9702c : 0x7f9a42);
        m.sphere(x + Math.sin(a) * 0.07, 0.36 + k * 0.17, z + Math.cos(a) * 0.07, 0.036, 6, 4);
      }
    }
  }, mat, true);
  for (const g of world.village?.greenhouses ?? [])
    for (const row of [-1, 0, 1])
      for (let t = -1.5; t < 2; t++) {
        const [u, w] = [(row * 0.55 * g.wide) / 2, t * 4.1];
        const [s, c] = [Math.sin(g.heading), Math.cos(g.heading)];
        field.add('green_tomatoes', g.x + u * c + w * s, g.y, g.z - u * s + w * c, g.heading + (vine() < 0.5 ? Math.PI : 0), 1, 0.92 + vine() * 0.16, 1);
      }

  const clear = (x, z, r) => {
    if (world.stoopAt(x, z, r)) return false;
    let ok = true;
    world.solid.near(x, z, r + 1, (s) => {
      const t = THREE.MathUtils.clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
      if (Math.hypot(x - s.ax - t * s.tx, z - s.az - t * s.tz) < r) ok = false;
    }, (p) => {
      if (Math.hypot(x - p.x, z - p.z) < r + p.r) ok = false;
    });
    return ok;
  };

  const nearBuilding = (x, z, r = 24) => byWall(world, x, z, r);

  const parks = (world.pois ?? []).filter((p) => /leisure=park/i.test(p[1])).map((p) => [p[2], p[3]]);
  /** Half a million spots ask what is near them: a coarse grid answers most of them at once. */
  const nearAny = (list, r) => {
    const grid = new Map();
    const key = (x, z) => Math.floor(x / 200) * 1000 + Math.floor(z / 200);
    for (const p of list)
      for (const k of new Set([[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => key(p[0] + a, p[1] + b)))) {
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(p);
      }
    return (x, z) => grid.get(key(x, z))?.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < r * r) ?? false;
  };
  const inPark = nearAny(parks, 95);

  const tree = (x, z, name, h, tint = null) => {
    const k = `tree_${name}_${rand() < 0.5 ? 0 : 1}`;
    if (!field.has(k)) return;
    const y = yAt(x, z) - 0.08;
    const shade = 0.86 + rand() * 0.24;
    const col = tint ?? [shade * (0.95 + rand() * 0.1), shade, shade * 0.96];
    field.add(k, x, y, z, rand() * TAU, h * (0.88 + rand() * 0.22), h, h * (0.88 + rand() * 0.22), col);
    if (name === 'oleander') world.solid.addPost(x, z, 0.42 * h, y - 0.2, y + 1.4 * h, 'bush');
    else world.solid.addPost(x, z, 0.17 * h, y - 0.2, y + 3 * h, 'tree');
  };

  const treeRoom = (x, z, r) => {
    let free = true;
    world.solid.near(x, z, r, null, (p) => {
      if ((p.ref === 'tree' || p.ref === 'bush') && Math.hypot(x - p.x, z - p.z) < r) free = false;
    });
    return free;
  };

  const greenFootprint = (x, z, d) =>
    green(x + d, z) && green(x - d, z) && green(x, z + d) && green(x, z - d);

  // 1. Neighbour vegetable gardens on quiet empty Nilüfer plots.
  const gardens = [];
  for (const box of PARTS) for (let z0 = box[1] + 25; z0 < box[3] - 25; z0 += 42) {
    for (let x0 = box[0] + 25; x0 < box[2] - 25; x0 += 42) {
      const x = x0 + (rand() - 0.5) * 22;
      const z = z0 + (rand() - 0.5) * 22;
      if (!soil(x, z) || !clear(x, z, 4.2) || !treeRoom(x, z, 4.5)) continue;
      const road = world.nearestRoad(x, z);
      if (!road || road.d > 48 || road.d < road.road.width / 2 + 6 || road.road.cls === 'trunk') continue;
      if (rand() > 0.18 || gardens.some(([a, b]) => Math.hypot(x - a, z - b) < 110)) continue;
      const y = world.terrain(x, z);
      if (![-4, 0, 4].every((a) => [-4, 0, 4].every((b) => soil(x + a, z + b) && Math.abs(world.terrain(x + a, z + b) - y) < 0.4))) continue;
      gardens.push([x, z]);
      add('beds', x, z, 1, 1, Math.atan2(road.tx, road.tz));
      world.solid.addPost(x, z, 2.8, y - 0.5, y + 0.9, 'garden');
      if (soil(x + 5.2, z + 1.2) && clear(x + 5.2, z + 1.2, 2.2)) tree(x + 5.2, z + 1.2, rand() < 0.55 ? 'olive' : 'mulberry', 0.85);
    }
  }

  // 2. Dense mature groves & hedges in parks and between apartment blocks (real Ataevler aerial density).
  const inGarden = nearAny(gardens, 6);
  const rows = [];
  const PLUM = [0.68, 0.20, 0.34];
  for (const box of PARTS) for (let z0 = box[1] + 5; z0 < box[3] - 5; z0 += 7.5) {
    for (let x0 = box[0] + 5; x0 < box[2] - 5; x0 += 7.5) {
      const x = x0 + (rand() - 0.5) * 5.6;
      const z = z0 + (rand() - 0.5) * 5.6;
      if (!green(x, z) || inGarden(x, z) || !clear(x, z, 1.5)) continue;
      const yard = soil(x, z);
      const park = inPark(x, z);
      const estate = !park && nearBuilding(x, z, 26);

      // Dense park groves & green apartment block courtyards.
      if ((!yard || estate || park) && clear(x, z, 2.6) && greenFootprint(x, z, 1.8)) {
        const spacing = park ? 5.6 : estate ? 6.2 : 8.2;
        if (treeRoom(x, z, spacing) && rand() < (park ? 0.68 : estate ? 0.52 : 0.36)) {
          const r = rand();
          if (r < 0.22) tree(x, z, 'mulberry', 0.66 + rand() * 0.28, PLUM);
          else if (r < 0.46) tree(x, z, 'pine', 0.72 + rand() * 0.36);
          else if (r < 0.68) tree(x, z, 'plane', 0.68 + rand() * 0.34);
          else if (r < 0.84) tree(x, z, 'cypress', 0.74 + rand() * 0.38);
          else tree(x, z, 'linden', 0.72 + rand() * 0.3);
          continue;
        }
        // Trimmed hedges & flowering oleanders / ornamentals between blocks and around parks.
        if ((estate || park) && treeRoom(x, z, 2.6) && rand() < (estate ? 0.34 : 0.26)) {
          const r = rand();
          if (r < 0.36 && greenFootprint(x, z, 2.0)) {
            const road = world.nearestRoad(x, z);
            const heading = road ? Math.atan2(road.tx, road.tz) : rand() * TAU;
            const s = 0.85 + rand() * 0.3;
            // The middle of a carriageway pair is where the city clips its long ones.
            const median = road && road.road.oneway && road.d < 16 && /primary|secondary/.test(road.road.cls);
            rows.push([x, z, s, heading, median ? 7 : 3]);
          } else if (r < 0.68) {
            tree(x, z, 'oleander', 0.75 + rand() * 0.45);
          } else {
            add('ornament', x, z, 0.75 + rand() * 0.45, 0.85 + rand() * 0.35, rand() * TAU, [0.92 + rand() * 0.16, 0.94 + rand() * 0.12, 0.9 + rand() * 0.14]);
          }
          continue;
        }
      }

      // Open plots, verges, ditches, scrub, stalks, stones & stray olive/fruit trees.
      if (!yard) {
        if (rand() < 0.22 && greenFootprint(x, z, 0.9)) add('scrub', x, z, 0.55 + rand() * 0.55);
        continue;
      }

      const y = world.terrain(x, z);
      const avgN =
        (world.terrain(x + 8, z) + world.terrain(x - 8, z) + world.terrain(x, z + 8) + world.terrain(x, z - 8)) * 0.25;
      const road = world.nearestRoad(x, z);
      const ditch = avgN - y > 0.04 || (road && ['trunk', 'primary', 'secondary'].includes(road.road.cls) && road.d > road.road.width / 2 + 2.2 && road.d < road.road.width / 2 + 7.5);
      const roll = rand();

      if (ditch && roll < 0.34) {
        add('reed', x, z, 0.85 + rand() * 0.45);
        if (soil(x + 1.1, z + 0.6) && clear(x + 1.1, z + 0.6, 0.9)) add('reed', x + 1.1, z + 0.6, 0.72 + rand() * 0.38);
      } else if (roll < 0.22 && greenFootprint(x, z, 1.0)) {
        const s = 0.65 + rand() * 0.75;
        add('scrub', x, z, s);
        if (soil(x + 1.9, z + 0.5) && clear(x + 1.9, z + 0.5, 1.2)) add('scrub', x + 1.9, z + 0.5, s * 0.85, s * 1.15);
      } else if (roll < 0.38) {
        add('stalk', x, z, 0.7 + rand() * 0.9);
      } else if (roll < 0.49) {
        add('stone', x, z, 0.65 + rand() * 0.95);
      } else if (roll > 0.955 && clear(x, z, 2.8) && treeRoom(x, z, 11)) {
        if (!road || road.road.cls !== 'trunk') tree(x, z, rand() < 0.65 ? 'olive' : 'mulberry', 0.72 + rand() * 0.42);
      }
    }
  }

  /** Hedges grow last, once everything else stands: a row runs on along its street until something is in the way. */
  return () => {
    const free = (x, z, tx, tz, half) =>
      [-1, 0, 1].every((k) => greenFootprint(x + tx * half * k, z + tz * half * k, 0.7) && clear(x + tx * half * k, z + tz * half * k, 0.75));
    /** Another row within three metres. */
    const taken = (x, z) => {
      let near = false;
      world.solid.near(x, z, 4, (q) => {
        const t = THREE.MathUtils.clamp((x - q.ax) * q.tx + (z - q.az) * q.tz, 0, q.L);
        if (/hedge/.test(q.ref) && Math.hypot(x - q.ax - t * q.tx, z - q.az - t * q.tz) < 3) near = true;
      });
      return near;
    };
    for (const [x0, z0, s, heading, most] of rows) {
      const [tx, tz] = [Math.sin(heading), Math.cos(heading)];
      const L = 2.8 * s;
      const row = [];
      for (const dir of [1, -1])
        for (let k = dir > 0 ? 0 : 1; row.length < most; k++) {
          const [x, z] = [x0 + tx * L * k * dir, z0 + tz * L * k * dir];
          if (!free(x, z, tx, tz, L / 2) || taken(x, z)) break;
          row[dir > 0 ? 'push' : 'unshift']([x, z]);
        }
      if (!row.length) continue;
      const ys = row.map(([x, z]) => {
        add('hedge', x, z, s, s, heading + Math.PI / 2);
        return yAt(x, z);
      });
      const [[ax, az], [bx, bz]] = [row[0], row[row.length - 1]];
      for (const side of [-0.3, 0.3]) {
        const [ox, oz] = [tz * side * s, -tx * side * s];
        world.solid.addSeg(ax - (tx * L) / 2 + ox, az - (tz * L) / 2 + oz, bx + (tx * L) / 2 + ox, bz + (tz * L) / 2 + oz, Math.min(...ys) - 0.5, Math.max(...ys) + 0.92 * s, 'hedge');
      }
    }
  };
}
