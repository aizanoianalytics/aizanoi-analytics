/**
 * City-wide shading. three's shared shader chunks are replaced once, before any material compiles, so every
 * lit material in the game (including models loaded later) gets the same haze, street-lamp light, rain, snow and
 * two-step sun shadow without knowing about it.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { still } from './release.js';

const { ShaderChunk } = THREE;
const v4 = (...a) => ({ value: new THREE.Vector4(...a) });

/** Shared by reference with every compiled program. */
export const U = {
  uFogA: v4(0.7, 0.8, 0.9, 0.0006), // haze colour, density
  uFogB: v4(1, 0.9, 0.7, 0.012), // colour towards the sun, fall-off with height
  uSunDir: v4(0, 1, 0, 1), // direction to the light, strength of the glow
  uSky: v4(0, 0, 0, 0), // night 0..1, wetness 0..1, snow 0..1, seconds
  uLamp: v4(1, 0, 0, 0), // lamp power, interior light power, lightning, wind
  uArea: v4(-1600, -1720, 3200, 3440), // terrain rectangle for uHeightMap
  uRect: v4(-1200, -1320, 1 / 2400, 1 / 2640), // corner and inverse size of the city, for uLampMap
  /** The one the camera follows as it sees them, and how wide the view to them stays open (0 = not at all). */
  uClear: v4(0, 0, 0, 0),
  uMood: v4(0.4, 0, 0, 0), // share of lit windows, rain falling now 0..1, gold of a low sun 0..1
  uLampMap: { value: null },
  uHeadMap: { value: null },
  uHeightMap: { value: null },
};

const pars = /* glsl */ `
uniform vec4 uFogA; uniform vec4 uFogB; uniform vec4 uSunDir; uniform vec4 uSky; uniform vec4 uLamp; uniform vec4 uMood; uniform vec4 uArea; uniform vec4 uRect;
uniform sampler2D uLampMap; uniform sampler2D uHeadMap; uniform sampler2D uHeightMap;
varying vec3 vWPos;
float bcGround(vec2 p){ return texture2D(uHeightMap, (p - uArea.xy + 5.) / (uArea.zw + 10.)).r; }
vec3 bcHaze(vec3 color, vec3 pos){
  vec3 ray = pos - cameraPosition; float d = length(ray); ray /= max(d, .001);
  float h = uFogB.w, dy = ray.y * d * h;
  float amount = uFogA.w * d * exp(-max(cameraPosition.y, 0.) * h) * (abs(dy) > .001 ? (1. - exp(-dy)) / dy : 1.);
  float f = 1. - exp(-amount);
  float s = pow(max(dot(ray, uSunDir.xyz), 0.), 6.) * uSunDir.w;
  return mix(color, mix(uFogA.rgb, uFogB.rgb, s), f);
}
float bcHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bcNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(bcHash(i), bcHash(i+vec2(1,0)), f.x), mix(bcHash(i+vec2(0,1)), bcHash(i+vec2(1,1)), f.x), f.y); }
`;

/** Rings of raindrops on standing water: two grids of cells, a drop at a new place in each cell every second or so. */
const rings = /* glsl */ `
vec2 bcRings(vec2 p, float t){
  vec2 s = vec2(0.);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 2.3 : 3.7) + float(k) * 17.3, c = floor(q);
    float h = bcHash(c), a = t * (.85 + .4 * h) + h * 9., n = floor(a); a -= n;
    vec2 o = q - c - .5 - (vec2(bcHash(c + n * 1.7 + 3.1), bcHash(c + n * 2.3 + 8.7)) - .5) * .5;
    float d = length(o), w = d - a * .4;
    s += o / max(d, .02) * sin(w * 62.) * exp(-w * w * 700.) * (1. - a) * (1. - a) * smoothstep(.5, .4, d);
  }
  return s;
}
`;
ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vWPos;
#endif`;
ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z; vWPos = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
#endif`;
ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  varying float vFogDepth;
  ${pars}
  ${rings}
#endif`;
ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  #ifndef NO_HAZE
  gl_FragColor.rgb = bcHaze(gl_FragColor.rgb, vWPos);
  #endif
#endif`;

// Rain darkens and polishes, snow covers what faces up.
ShaderChunk.lights_physical_fragment = '#ifndef WETSHINE\n#define WETSHINE .32\n#endif\n' + ShaderChunk.lights_physical_fragment.replace(
  'PhysicalMaterial material;',
  /* glsl */ `
float bcAO = 1.;
#ifdef USE_FOG
  vec3 bcN = normalize(normal * mat3(viewMatrix));
  #ifndef NO_WEATHER
  if (uSky.y + uSky.z > 0.) { // dry and without snow: nothing to work out
    float up = smoothstep(.2, .85, bcN.y);
    float wet = uSky.y * (.35 + .65 * up);
    #ifdef PUDDLES
      float pud = smoothstep(.52, .66, bcNoise(vWPos.xz * .22) * .7 + bcNoise(vWPos.xz * .9) * .3) * smoothstep(.35, 1., uSky.y);
      wet = min(wet + pud * .5, 1.);
      normal = normalize(mix(normal, nonPerturbedNormal, max(pud, uSky.y * up * .45)));
      if (uMood.y > .04 && vFogDepth < 26.) {
        vec2 ring = bcRings(vWPos.xz, uSky.w) * uMood.y * up * (.16 + .5 * pud) * smoothstep(26., 12., vFogDepth);
        normal = normalize(normal + mat3(viewMatrix) * vec3(ring.x, 0., ring.y));
      }
    #else
      float pud = 0.;
    #endif
    diffuseColor.rgb *= mix(1., .58, wet);
    roughnessFactor = mix(roughnessFactor, mix(WETSHINE, .04, pud), wet * mix(.65, 1., up));
    float sn = uSky.z * up * smoothstep(.15, .55, uSky.z * 1.1 + bcNoise(vWPos.xz * 1.7) * .45 - .25);
    #ifdef PUDDLES
      sn *= SNOWMASK;
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .89, .93), sn);
    roughnessFactor = mix(roughnessFactor, .82, sn); metalnessFactor *= 1. - sn;
  }
  #endif
#endif
PhysicalMaterial material;`,
);

// Two sun shadow maps belong to one light: [0] sharp near the player, [1] coarse for the quarter around.
const loop = ShaderChunk.lights_fragment_begin;
const from = loop.indexOf('#if ( NUM_DIR_LIGHTS > 0 )');
const to = loop.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
ShaderChunk.lights_fragment_begin =
  loop.slice(0, from) +
  /* glsl */ `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
{
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  if (receiveShadow && max(directLight.color.r, directLight.color.b) > 1e-4
  #ifdef NO_BACKLIGHT
    && dot(geometryNormal, directLight.direction) > 0.
  #endif
  ) {
    float bcS = 1.;
    vec3 c0 = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w, c1 = vDirectionalShadowCoord[1].xyz / vDirectionalShadowCoord[1].w;
    vec2 e0 = abs(c0.xy - .5) * 2., e1 = abs(c1.xy - .5) * 2.;
    float in0 = 1. - smoothstep(.86, .98, max(e0.x, e0.y)), in1 = 1. - smoothstep(.9, 1., max(e1.x, e1.y));
    if (in0 > 0.) bcS = bcShadow(directionalShadowMap[0], c0, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius / directionalLightShadows[0].shadowMapSize.x);
    if (in0 < 1. && in1 > 0.) bcS = mix(mix(1., bcShadow(directionalShadowMap[1], c1, directionalLightShadows[1].shadowBias, 1.1 / directionalLightShadows[1].shadowMapSize.x), in1), bcS, in0);
    directLight.color *= bcS;
  }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#endif
#ifdef USE_FOG
#ifndef NO_LAMPS
if (uLamp.x > 0.) { // by day the lamps are out
  float bcH = vWPos.y - bcGround(vWPos.xz);
  vec3 lamp = texture2D(uLampMap, (vWPos.xz - uRect.xy) * uRect.zw).rgb;
  lamp *= lamp * 2.5 * uLamp.x * smoothstep(9.5, 2.5, bcH);
  #ifdef LAMP_TINT
  lamp *= LAMP_TINT;
  #endif
  #ifdef LEAFY
  lamp *= vec3(.34, .4, .36); // leaves drink the light instead of turning cream
  #endif
  vec3 wn = normalize(geometryNormal * mat3(viewMatrix));
  reflectedLight.directDiffuse += lamp * material.diffuseColor * (.42 + .58 * max(wn.y, 0.));
  // Between the lamps the glow of the town under the clouds is left: enough to see the road, most of all a wet one.
  float bcDim = uLamp.x * uSky.x / (1. + 14. * dot(lamp, vec3(1.)));
  reflectedLight.indirectDiffuse += material.diffuseColor * vec3(.115, .12, .145) * bcDim * (.35 + .65 * max(wn.y, 0.)) * (1. + 1.5 * uSky.y);
  float gl = pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.) * (1. - material.roughness);
  reflectedLight.indirectSpecular += vec3(.05, .046, .05) * bcDim * uSky.y * gl * max(wn.y, 0.);
  float bcUp = smoothstep(.6, .95, wn.y);
  reflectedLight.directSpecular += lamp * gl * mix(.5, .05, bcUp);
  // A wet road shows the lamps themselves: the light found where the mirrored ray reaches their height, drawn out along it.
  if (uSky.y * bcUp > .02) {
    vec3 bcR = reflect(normalize(vWPos - cameraPosition), wn);
    vec2 bcD = normalize(bcR.xz + 1e-4) * uRect.zw;
    float bcT = min(7.5 * length(bcR.xz) / max(bcR.y, .05), 90.);
    vec3 bcL = vec3(0.);
    for (int i = 0; i < 7; i++) {
      vec2 at = (vWPos.xz - uRect.xy) * uRect.zw + bcD * bcT * (.5 + .16 * float(i));
      vec3 q = texture2D(uLampMap, at).rgb;
      bcL += q * q * texture2D(uHeadMap, at).r;
    }
    float bcF = .04 + .96 * pow(1. - saturate(dot(wn, -normalize(vWPos - cameraPosition))), 5.);
    float bcGrass = smoothstep(0., .015, material.diffuseColor.g - material.diffuseColor.r); // blades scatter it
    reflectedLight.directSpecular += bcL * bcF * uSky.y * bcUp * uLamp.x * (1. - material.roughness) * (1. - .85 * bcGrass) * smoothstep(3., .5, bcH) * 1.9;
  }
}
#endif
#endif
` +
  loop.slice(to);

ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(
  /float getShadow\(/,
  /* glsl */ `
float bcShadow(sampler2D map, vec3 c, float bias, float radius){
  if (c.z > 1.) return 1.;
  c.z += bias;
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec2 r = vec2(cos(a), sin(a)) * radius; vec2 q = vec2(-r.y, r.x);
  float s = texture2DCompare(map, c.xy + r * .35, c.z) + texture2DCompare(map, c.xy - r * .95, c.z)
          + texture2DCompare(map, c.xy + q * .7, c.z) + texture2DCompare(map, c.xy - q * 1.25, c.z)
          + texture2DCompare(map, c.xy + (r + q) * .85, c.z) + texture2DCompare(map, c.xy - (r - q) * .6, c.z);
  return s / 6.;
}
float getShadow(`,
);
// Ambient occlusion set by a material patch also dims reflections of the sky.
ShaderChunk.lights_fragment_end += `
reflectedLight.indirectDiffuse *= bcAO; reflectedLight.indirectSpecular *= bcAO * bcAO;
`;
// Lambert and Phong share lights_fragment_begin but not the block above.
for (const k of ['meshlambert', 'meshphong', 'meshtoon'])
  THREE.ShaderLib[k.replace('mesh', '')].fragmentShader = THREE.ShaderLib[k.replace('mesh', '')].fragmentShader.replace(
    'void main() {',
    'float bcAO = 1.;\nvoid main() {',
  );

/** Connects a program with the shared uniforms; material patches call this first. */
export function connect(shader) {
  for (const k in U) shader.uniforms[k] = U[k];
}
THREE.Material.prototype.onBeforeCompile = connect;

/**
 * Adds GLSL to a standard material. `parts` maps a chunk name (e.g. 'color_fragment') to code placed after it, or
 * '-name' to code that replaces it; `vertex`/`fragment` hold declarations.
 */
export function patch(material, { key, uniforms = {}, vertex = '', fragment = '', vs = {}, fs = {} }) {
  material.onBeforeCompile = (shader) => {
    connect(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = apply(shader.vertexShader, vs, vertex);
    shader.fragmentShader = apply(shader.fragmentShader, fs, fragment);
  };
  // Two patches of the same text are one program, whatever they are called: each costs the driver a good part of a second.
  const text = [vertex, fragment, ...Object.entries(vs).flat(), ...Object.entries(fs).flat()].join('\u0001');
  if (!known.has(text)) known.set(text, key);
  const name = known.get(text);
  material.customProgramCacheKey = () => name;
  material.userData.uniforms = uniforms;
  return material;
}
/** Text of a patch and the first name it had. */
const known = new Map();
function apply(src, parts, head) {
  for (const name in parts) {
    const cut = name[0] === '-';
    const inc = `#include <${cut ? name.slice(1) : name}>`;
    if (!src.includes(inc)) throw new Error(`no ${inc}`);
    src = src.replace(inc, cut ? parts[name] : `${inc}\n${parts[name]}`);
  }
  // Declarations go after the shared ones, right before main.
  return head ? src.replace('void main() {', `${head}\nvoid main() {`) : src;
}

/** Puts an image made of square tiles (`cols` per row) into an array texture, optionally at reduced size. `pack`: it may be
 *  squeezed; not where four things that have nothing to do with each other share a point, or where a shader divides by the
 *  coarse levels: there the rounding shows as coloured blotches. */
export async function arrayTexture(url, size, { srgb = false, cols = 1, count, pack = false } = {}) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const img = await createImageBitmap(await r.blob(), plain);
  const s = img.width / cols;
  const n = count ?? Math.round(img.height / s) * cols;
  const bytes = size * size * 4;
  const data = new Uint8Array(bytes * n);
  // A 2D canvas would premultiply and lose colour where alpha is 0, so a throw-away WebGL context reads the tiles.
  // Safari draws only in 2D on a canvas outside the page before version 17: an ordinary one does the same.
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2') ?? document.createElement('canvas').getContext('webgl2');
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  for (let l = 0; l < n; l++) {
    const part = await createImageBitmap(img, (l % cols) * s, Math.floor(l / cols) * s, s, s, {
      ...plain,
      resizeWidth: size,
      resizeHeight: size,
      resizeQuality: 'medium',
      imageOrientation: 'flipY',
    });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, part);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, data.subarray(l * bytes, (l + 1) * bytes));
    part.close();
  }
  img.close();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const t = new THREE.DataArrayTexture(data, size, size, n);
  t.format = THREE.RGBAFormat;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = /low/.test(G.settings?.quality) ? 2 : 8;
  t.onUpdate = () => (t.source.data.data = null);
  if (pack) still.set(t, pack === true ? {} : pack);
  t.needsUpdate = true;
  return t;
}

const loader = new THREE.TextureLoader();
/** Plain texture; `srgb` for colours. */
export async function texture(url, { srgb = true, repeat = false } = {}) {
  const t = await loader.loadAsync(url);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  still.set(t, {});
  t.anisotropy = /low/.test(G.settings?.quality) ? 2 : 8;
  return t;
}
