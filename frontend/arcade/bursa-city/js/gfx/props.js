/** One material for street furniture, balconies, cars and everything else built from simple shapes. */
import * as THREE from '../vendor/three.module.min.js';
import { patch } from './shading.js';

/** `extra` per vertex: paint mask (takes the instance colour), roughness, metalness, glow at night. */
export const M = {
  plain: [0, 0.8, 0, 0],
  paint: [1, 0.85, 0, 0],
  gloss: [1, 0.3, 0.1, 0],
  steel: [0, 0.38, 0.85, 0],
  iron: [0, 0.6, 0.3, 0],
  glass: [0, 0.08, 0.1, 0],
  lamp: [0, 0.4, 0, 1],
  warm: [0, 0.5, 0, 0.25],
};

/** Posts, signs and boxes right before the lens, or between it and the player, thin out instead of filling the picture. */
export const FADE = /* glsl */ `
if (uClear.w > 0.) {
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float far = length(vViewPosition), along = dot(-vViewPosition, uClear.xyz) / dot(uClear.xyz, uClear.xyz);
  float open = smoothstep(1.7, .7, far);
  if (along > 0. && along < .82) open = max(open, smoothstep(.62, .3, length(-vViewPosition - uClear.xyz * along)) * smoothstep(.82, .7, along));
  if (grain < open * .93) discard;
}`;

export function propMaterial({ key = 'prop', solid = false, map = null, cut = 0, side = THREE.FrontSide, fs = {}, vs = {}, uniforms, fragment = '', vertex = '', ...rest } = {}) {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, map, alphaTest: cut, side, roughness: 1, metalness: 1, ...rest }), {
    key: `prop-${key}`,
    uniforms,
    vertex: `attribute vec4 extra; varying vec4 vExtra;\n${vertex}`,
    fragment: `varying vec4 vExtra;${solid ? '' : ' uniform vec4 uClear;'}\n${fragment}`,
    vs: {
      '-color_vertex': /* glsl */ `
vColor = vec3(1.);
#ifdef USE_COLOR
  vColor = color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor *= mix(vec3(1.), instanceColor, extra.x);
#endif
vExtra = extra;`,
      ...vs,
    },
    fs: {
      ...(!solid && { '-map_fragment': `${FADE}\n#include <map_fragment>` }),
      '-roughnessmap_fragment': 'float roughnessFactor = vExtra.y;',
      '-metalnessmap_fragment': 'float metalnessFactor = vExtra.z;',
      emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * vExtra.w * uLamp.x * 7.;',
      ...fs,
    },
  });
}
