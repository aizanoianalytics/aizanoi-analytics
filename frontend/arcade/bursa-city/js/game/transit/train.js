/**
 * The green BursaRay trains: the boxy B80 of the first years and the raked GreenCity. A unit is two halves back to back
 * on a shared bogie, each following the track by itself. Windows, doors, lights and gaskets are drawn on the shell in
 * the shader from measures in metres, so they stay sharp from the platform and cost no triangles.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { seeded } from '../../core/g.js';
import { propMaterial } from '../../gfx/props.js';
import { patch } from '../../gfx/shading.js';
import { Mesher } from '../../gfx/mesher.js';
import { Riders, board as fill } from '../../char/riders.js';
import { bar, rod } from '../../world/landmarks/kit.js';
import { railPoint } from './railway.js';

const FLOOR = 0.98;
const DOORS = [3.55, 9.2];
const DOOR_W = 1.35;
const DOOR_TOP = 2.95;
const PIVOT = 9.3;
const START = 0.35;
const WIRE = 5.45;
const LIME = 0x9fd046;

/** Shell rows from skirt to roof: height, half-width, reach of the nose. */
const STYLES = {
  metro_a: {
    n: 8, bow: 1.85, wall: 10.2,
    rows: [[0.45, 1.28, 13], [0.98, 1.325, 13.2], [1.5, 1.325, 13.25], [2, 1.325, 13.2], [2.9, 1.25, 13.06], [3.08, 1.2, 13], [3.22, 1.08, 12.88], [3.3, 0.88, 12.68], [3.33, 0.5, 12.3]],
    numbers: ['003', '010', '017', '024', '031', '042'],
  },
  metro_b: {
    n: 5, bow: 1.7, wall: 10.85,
    rows: [[0.4, 1.25, 12.95], [0.9, 1.325, 13.25], [1.4, 1.325, 13.2], [2, 1.325, 13], [2.9, 1.25, 12.66], [3.12, 1.17, 12.52], [3.3, 1.02, 12.3], [3.42, 0.8, 11.95], [3.46, 0.45, 11.5]],
    numbers: ['402', '409', '415', '421', '430', '438'],
  },
};
const BOARDS = ['2 KESTEL', '2 ÜNİVERSİTE', '1 ARABAYATAĞI', '1 EMEK'];
const COATS = [0x2b2f38, 0x6d2f2c, 0x31465e, 0x8a8478, 0x1d1e20, 0x566048, 0x9a6b3f, 0xb9b4aa, 0x70405c, 0x3b5f63];
const HAIR = 0x17120f;

const kit = new Map();
const once = (key, make) => {
  if (!kit.has(key)) kit.set(key, make());
  return kit.get(key);
};

function rowAt(style, y) {
  const { rows } = style;
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] < y) i++;
  const [a, b] = [rows[i], rows[i + 1]];
  const t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  return { w: a[1] + (b[1] - a[1]) * t, nose: a[2] + (b[2] - a[2]) * t, rake: Math.atan2(a[2] - b[2], b[0] - a[0]) };
}

/** One smooth skin: along the right side, round the nose and back along the left, row upon row, closed on top. */
function shell(style) {
  const bend = [0, 12, 24, 32, 37, 41, 45, 49, 54, 62, 74, 90];
  const turn = [...bend, ...bend.slice(0, -1).reverse().map((d) => 180 - d)];
  const straight = [START, 4, 8];
  const cols = straight.length * 2 + turn.length;
  const p = [], index = [];
  for (const [y, w, nose] of style.rows) {
    const line = straight.map((z) => [w, z]);
    for (const d of turn) {
      const c = Math.cos((d * Math.PI) / 180), s = Math.sin((d * Math.PI) / 180);
      const r = (Math.abs(c) ** style.n + s ** style.n) ** (-1 / style.n);
      line.push([w * c * r, nose - style.bow + style.bow * s * r]);
    }
    for (const z of [...straight].reverse()) line.push([-w, z]);
    for (const [x, z] of line) p.push(x, y, z);
  }
  const rows = style.rows.length;
  for (let j = 0; j < rows - 1; j++)
    for (let k = 0; k < cols - 1; k++) {
      const a = j * cols + k, b = a + cols;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const top = (rows - 1) * cols;
  for (let k = 0; k < cols / 2 - 1; k++) {
    const l = cols - 1 - k;
    index.push(top + k, top + l, top + k + 1, top + k + 1, top + l, top + l - 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const BODY = /* glsl */ `
varying vec3 vCar, vSkin;
uniform vec3 uPaint; uniform float uLit;
float tRough, tMetal; vec3 tGlow;
float rbox(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float ink(float d) { float w = fwidth(d) + 1e-4; return 1. - smoothstep(-w, w, d); }
/** Distances in metres, negative inside: x glass, y door opening, z black paint and rubber, w fine seams. */
vec4 plan(vec3 p, float side, float front) {
  vec4 d = vec4(9.);
  vec2 s = p.zy;
  if (side > .5) {
    d.y = min(rbox(s, vec2(${DOORS[0]}, 1.965), vec2(.675, .985), .03), rbox(s, vec2(${DOORS[1]}, 1.965), vec2(.675, .985), .03));
#ifdef RAKED
    float w = abs(s.x - 6.4) < 2.1 ? abs(mod(s.x - 4.3, 1.4) - .7) - .67 : abs(s.x - 1.6) - 1.2;
    d.x = max(w, abs(s.y - 2.2) - .62);
    d.x = min(d.x, rbox(s, vec2(10.3, 2.2), vec2(.36, .62), .03));
    d.x = min(d.x, rbox(s, vec2(11.72, 2.2), vec2(.56, .6), .16));
    d.z = min(rbox(s, vec2(5.7, 2.2), vec2(5.33, .73), .05), rbox(s, vec2(11.7, 2.2), vec2(.72, .73), .2));
    float leg = 12.1 + (1.7 - s.y) * .2;
    d.z = min(d.z, max(abs(s.x - leg) - .17, max(s.y - 1.75, .3 - s.y)));
    d.w = min(abs(s.x - 2.62), abs(s.x - 8.2));
#else
    float w = abs(s.x - 6.375) < 2.06 ? abs(mod(s.x - 4.3125, 1.375) - .6875) - .6 : abs(s.x - 1.55) - .98;
    d.x = max(w, abs(s.y - 2.24) - .5);
    d.x = min(d.x, rbox(s, vec2(10.62, 2.1), vec2(.2, .68), .16));
    d.x = min(d.x, rbox(s, vec2(12.02, 2.2), vec2(.52, .62), .14));
    d.z = d.x - .045;
    d.w = min(abs(rbox(s, vec2(10.62, 1.92), vec2(.33, 1.), .1)), min(abs(s.x - 2.62), abs(s.x - 8.2)));
#endif
    d.z = min(d.z, abs(d.y) - .022);
  } else if (front > .5) {
#ifdef RAKED
    d.x = rbox(p.xy, vec2(0., 2.36), vec2(1.02, .74), .16);
    d.z = d.x - .075;
    d.w = abs(p.y - .98);
#else
    d.x = rbox(p.xy, vec2(0., 2.28), vec2(.98, .74), .13);
    d.z = d.x - .07;
#endif
  }
  return d;
}`;

const HULL = /* glsl */ `
{
  vec3 n = normalize(vSkin);
  float side = step(.6, abs(n.x)), front = step(.35, n.z) * (1. - side);
  vec4 d = plan(vCar, side, front);
#ifndef FAR
  if (min(d.x, d.y) < 0.) discard;
#endif
  if (vCar.z > 12. && abs(vCar.x) < MOUTH && vCar.y < .84) discard;
  diffuseColor.rgb = uPaint * mix(.93, 1.04, bcNoise(vCar.zy * vec2(.7, 2.)));
  diffuseColor.rgb *= mix(.62, 1., smoothstep(.35, 1.05, vCar.y));   // road dust and brake dust low down
  diffuseColor.rgb *= mix(1., .8, smoothstep(3.15, 3.4, vCar.y));
  diffuseColor.rgb *= 1. - .6 * ink(d.w - .006);
  tRough = .3; tMetal = 0.; tGlow = vec3(0.);
  float dark = ink(d.z);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .013, .014), dark);
  tRough = mix(tRough, .22, dark);
#ifdef FAR
  float pane = ink(d.x);
  if (d.y < 0.) {
    vec2 q = vec2(abs(abs(abs(vCar.z - ${DOORS[0]}) < 1. ? vCar.z - ${DOORS[0]} : vCar.z - ${DOORS[1]}) - .335), vCar.y);
    pane = ink(max(q.x - .24, abs(q.y - 2.) - .82));
    #ifdef RAKED
    diffuseColor.rgb = vec3(.02);
    #endif
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .036, .038), pane);
  tRough = mix(tRough, .1, pane);
  tGlow = pane * side * vec3(1., .93, .78) * uLamp.x * .35;
#endif
  if (front > .5) {
    vec2 q = vec2(abs(vCar.x), vCar.y);
#ifdef RAKED
    float lamp = min(length(q - vec2(1.1, 1.3)), min(length(q - vec2(1.1, 1.15)), length(q - vec2(1.09, 1.01))));
    float rim = ink(lamp - .062), glass = ink(lamp - .05);
    float lit = uLit > 0. ? step(q.y, 1.22) : step(1.22, q.y);
#else
    float rim = ink(rbox(q, vec2(.9, 1.11), vec2(.27, .125), .11));
    float lamp = min(length(q - vec2(.77, 1.11)), length(q - vec2(1.03, 1.11)));
    float glass = ink(lamp - .088), lit = uLit > 0. ? step(q.x, .9) : step(.9, q.x);
    float bumper = ink(abs(vCar.y - .9) - .055);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33, .34, .35), bumper);
#endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .25, .26), rim);
    diffuseColor.rgb = mix(diffuseColor.rgb, uLit < 0. || lit < .5 ? vec3(.3, .05, .04) : vec3(.62), glass);
    tRough = mix(tRough, .12, glass);
    float heart = glass * (.35 + .65 * smoothstep(.09, 0., lamp)) * lit;
    tGlow += heart * (uLit > 0. ? vec3(1., .9, .72) * 5. : uLit < 0. ? vec3(1., .045, .02) * 3. : vec3(0.));
  }
}`;

const LINING = /* glsl */ `
{
  vec3 n = normalize(vSkin);
  float side = step(.6, abs(n.x)), front = step(.35, n.z) * (1. - side);
  vec4 d = plan(vCar, side, front);
  if (min(d.x, d.y) < 0. || vCar.y < ${FLOOR}) discard;
  float cab = step(WALL, vCar.z);
  diffuseColor.rgb = mix(vec3(.56, .57, .55), vec3(.075, .08, .085), max(cab, ink(d.x - .035)));
  diffuseColor.rgb *= mix(1., .72, step(vCar.y, 1.45));
  tRough = .6; tMetal = 0.;
  tGlow = diffuseColor.rgb * (1. - cab) * (.12 + uLamp.x * .3);
}`;

const PANE = /* glsl */ `
{
  vec3 n = normalize(vSkin);
  float side = step(.6, abs(n.x)), front = step(.35, n.z) * (1. - side);
  vec4 d = plan(vCar, side, front);
  if (d.x > .004 || d.y < 0.) discard;
  diffuseColor = vec4(.02, .026, .027, front > .5 ? .5 : .64);
#ifndef RAKED
  // The upper quarter of the old windows tilts open.
  if (side > .5 && vCar.z < 8.5) diffuseColor = mix(diffuseColor, vec4(.02, .02, .02, 1.), ink(abs(vCar.y - 2.5) - .014));
#endif
  // One long wiper, parked.
  if (front > .5) {
    vec2 a = vec2(.72, 1.62), b = vec2(-.35, 1.66), q = vCar.xy - a, e = b - a;
    float w = length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)) - .014;
    diffuseColor = mix(diffuseColor, vec4(.01, .01, .01, 1.), ink(w));
  }
  tRough = .06; tMetal = 0.; tGlow = vec3(0.);
}`;

function skin(style, part, lit = 0) {
  return once(`${style}:${part}:${lit}`, () => {
    const raked = style === 'metro_b';
    const lining = part === 'lining', pane = part === 'pane';
    const defs = `${raked ? '#define RAKED\n' : ''}${part === 'far' ? '#define FAR\n' : ''}#define MOUTH ${raked ? '.92' : '1.16'}\n#define WALL ${STYLES[style].wall.toFixed(2)}\n`;
    return patch(new THREE.MeshStandardMaterial({ side: lining ? THREE.BackSide : THREE.FrontSide, transparent: pane, depthWrite: !pane, metalness: 1 }), {
      key: `train-${style}-${part}`,
      uniforms: { uPaint: { value: new THREE.Color(LIME) }, uLit: { value: lit } },
      vertex: 'varying vec3 vCar, vSkin;',
      vs: { begin_vertex: `vCar = position; vSkin = normal;${lining ? ' transformed -= normal * .03;' : ''}` },
      fragment: defs + BODY,
      fs: {
        color_fragment: lining ? LINING : pane ? PANE : HULL,
        '-roughnessmap_fragment': 'float roughnessFactor = tRough;',
        '-metalnessmap_fragment': 'float metalnessFactor = tMetal;',
        emissivemap_fragment: 'totalEmissiveRadiance += tGlow;',
        ...(pane && { lights_fragment_end: 'diffuseColor.a = mix(diffuseColor.a, .96, pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.));' }),
      },
    });
  });
}

const solid = () => once('solid', () => propMaterial({
  key: 'train', fs: { emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * vExtra.w * (.4 + uLamp.x);' },
}));
const doorPane = () => once('doorpane', () => propMaterial({
  key: 'trainpane', transparent: true, depthWrite: false, opacity: 0.5,
  fs: { lights_fragment_end: 'diffuseColor.a = mix(diffuseColor.a, .96, pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.));' },
}));

const MATT = [0, 0.8, 0, 0];
const IRON = [0, 0.6, 0.35, 0];
const STEEL = [0, 0.34, 0.85, 0];
const INSIDE = [0, 0.6, 0, 0.3];
const set = (m, data, hex, k) => ((m.data = data), m.tint(hex, k));

function seat(m, x, z, back) {
  m.at(x, FLOOR, z, back ? Math.PI : 0, () => {
    set(m, INSIDE, 0x8d9398).box(0, 0.22, -0.02, 0.1, 0.4, 0.3);
    set(m, INSIDE, 0x4a5f45).box(0, 0.45, 0, 0.41, 0.07, 0.42);
    m.box(0, 0.8, -0.23, 0.41, 0.66, 0.05);
    set(m, INSIDE, 0x767c80).box(0, 0.8, -0.265, 0.42, 0.68, 0.025);
  });
}

/** Where people sit in one half: x, z, facing back. */
function seats(style) {
  const out = [];
  const rows = [[0.95, 0], [1.75, 0], [2.4, 1], [4.75, 0], [5.6, 0], [6.35, 1], [7.1, 0], [7.95, 1]];
  if (style.wall > 10.5) rows.push([10.35, 0]);
  for (const [z, back] of rows) for (const x of [-1.06, -0.64, 0.64, 1.06]) out.push([x, z, back]);
  return out;
}

/** Everything that is neither skin nor glass: floor, seats, poles, cab, underframe, bogies, roof boxes, coupler, bellows. */
function guts(id) {
  const style = STYLES[id];
  const raked = id === 'metro_b';
  const m = new Mesher({ extra: true });
  set(m, INSIDE, 0x4c5254).box(0, FLOOR - 0.04, 6.4, 2.52, 0.08, 12.9, '-y');
  set(m, INSIDE, 0xd9dad4).box(0, 3.02, (style.wall + 0) / 2, 2.1, 0.05, style.wall, '+y');
  for (const x of [-0.55, 0.55]) set(m, [0, 0.5, 0, 6], 0xfff4dc).box(x, 2.985, style.wall / 2, 0.16, 0.03, style.wall - 0.8, '+y');
  for (const [x, z, back] of seats(style)) seat(m, x, z, back);
  const yellow = raked ? 0xe3b81d : 0xd9b030;
  for (const x of [-0.42, 0.42]) {
    for (const z of [2.78, 4.32, 8.42, 9.97]) set(m, INSIDE, yellow).tube(x, FLOOR, z, 0.017, 0.017, 2, 6, false);
    rod(m, [x, 2.76, 0.4], [x, 2.76, style.wall - 0.1], 0.016, 0.016, 6);
    for (let z = 1; z < style.wall - 0.4; z += 0.55) set(m, INSIDE, 0x33383a).box(x, 2.66, z, 0.03, 0.19, 0.08);
  }
  // Cab wall with its door, desk, seat.
  set(m, INSIDE, 0x6f7473).box(-0.82, 2, style.wall, 0.86, 2.04, 0.05).box(0.82, 2, style.wall, 0.86, 2.04, 0.05);
  set(m, INSIDE, 0x5b6060).box(0, 2, style.wall + 0.01, 0.78, 2.04, 0.04);
  set(m, MATT, 0x25292b).box(0, 1.24, style.rows[2][2] - 0.75, 2.1, 0.5, 0.7).box(0, 1.55, style.rows[2][2] - 0.95, 1.5, 0.12, 0.22);
  m.box(0, 1.35, 11.75, 0.46, 0.1, 0.44).box(0, 1.72, 11.52, 0.46, 0.68, 0.08);
  // Underframe.
  set(m, IRON, 0x202325).box(0, 0.86, 6.4, 2.4, 0.1, 12.4, '+y');
  for (const [z, l, w] of [[3.1, 2.2, 2.2], [6, 2.6, 2.3]]) m.box(0, 0.62, z, w, 0.42, l);
  const axle = (z) => {
    set(m, STEEL, 0x8a8d8e);
    for (const x of [-0.72, 0.72]) {
      rod(m, [x - 0.065, 0.37, z], [x + 0.065, 0.37, z], 0.37, 0.37, 18, true);
      set(m, IRON, 0x2b2622);
      rod(m, [x - 0.07, 0.37, z], [x + 0.07, 0.37, z], 0.29, 0.29, 14, true);
      set(m, STEEL, 0x8a8d8e);
    }
    rod(m, [-0.7, 0.37, z], [0.7, 0.37, z], 0.07, 0.07, 6);
  };
  for (const z of [0.95, PIVOT - 0.95, PIVOT + 0.95]) axle(z);
  set(m, IRON, 0x37322d);
  for (const x of [-0.95, 0.95]) {
    m.box(x, 0.5, PIVOT, 0.14, 0.2, 2.5).box(x, 0.5, 0.6, 0.14, 0.2, 1.3);
    m.tube(x, 0.5, PIVOT, 0.11, 0.11, 0.36, 8).box(x, 0.4, PIVOT - 0.95, 0.2, 0.26, 0.26).box(x, 0.4, PIVOT + 0.95, 0.2, 0.26, 0.26);
  }
  m.box(0, 0.48, PIVOT, 1.7, 0.18, 0.5).box(0, 0.32, PIVOT, 0.5, 0.08, 1);
  // Automatic coupler, with the electric head under it.
  set(m, IRON, 0x3b3e40).box(0, 0.6, 12.75, 0.24, 0.2, 0.9);
  set(m, [0, 0.45, 0.7, 0], 0x9b9d9c).box(0, 0.61, 13.3, 0.42, 0.34, 0.34);
  rod(m, [-0.08, 0.62, 13.4], [-0.08, 0.62, 13.6], 0.15, 0.13, 14, true);
  set(m, IRON, 0x141516);
  rod(m, [-0.08, 0.62, 13.59], [-0.08, 0.62, 13.605], 0.09, 0.09, 12, true);
  set(m, [0, 0.45, 0.7, 0], 0x86898a);
  rod(m, [0.14, 0.62, 13.4], [0.14, 0.62, 13.58], 0.055, 0.03, 10, true);
  m.box(0, 0.38, 13.32, 0.34, 0.12, 0.26);
  if (raked) set(m, MATT, 0x16181a).box(0, 0.86, 13.24, 1.9, 0.09, 0.16).box(0, 0.76, 13.18, 1.7, 0.05, 0.1);
  // Mirrors.
  set(m, [0, 0.35, 0, 0], 0x141617);
  for (const s of [-1, 1]) {
    const z = raked ? 12.25 : 12.78;
    bar(m, [s * 1.24, 2.72, z], [s * 1.43, 2.66, z + 0.1], 0.03);
    m.box(s * 1.45, 2.42, z + 0.12, 0.13, 0.42, 0.09);
  }
  // Roof.
  const roof = style.rows.at(-1)[0];
  const unit = (z0, z1, w, h) => {
    set(m, MATT, 0x1d2022).box(0, roof + h / 2, (z0 + z1) / 2, w, h, z1 - z0, '-y');
    set(m, IRON, 0x34383a);
    for (let z = z0 + 0.12; z < z1 - 0.05; z += 0.16) m.box(0, roof + h + 0.008, z, w - 0.25, 0.018, 0.05, '-y');
    for (const s of [-1, 1]) for (let y = roof + 0.1; y < roof + h - 0.04; y += 0.09) m.box(s * (w / 2 + 0.004), y, (z0 + z1) / 2, 0.018, 0.035, z1 - z0 - 0.2);
  };
  if (raked) {
    unit(1.1, 4.1, 1.6, 0.3);
    unit(8, 10.6, 1.6, 0.27);
  } else {
    unit(1.4, 3.7, 1.7, 0.34);
    unit(8.6, 11.3, 1.9, 0.42);
    set(m, MATT, 0x4c5052).box(0, roof + 0.05, 7.6, 1.1, 0.1, 1.2, '-y');
  }
  bellows(m, style);
  return m.build();
}

/** Half of the rubber concertina; both halves meet over the shared bogie. */
function bellows(m, style) {
  const rows = style.rows.filter(([y]) => y > 0.7);
  const ring = (k) => {
    const right = [[0.9, 1.22], ...rows.map(([y, w]) => [y, w - 0.05])].map(([y, w]) => [w - k, y - (y > 3.1 ? k : 0)]);
    return [...right, ...right.map(([x, y]) => [-x, y]).reverse()];
  };
  const n = 6;
  let old = null;
  for (let i = 0; i <= n; i++) {
    const z = START + 0.05 - (i / n) * (START + 0.09);
    const now = ring(i % 2 ? 0.075 : 0.01).map(([x, y]) => [x, y, z]);
    if (old) for (let j = 0; j < now.length - 1; j++) {
      const q = [old[j], old[j + 1], now[j + 1], now[j]];
      set(m, MATT, i % 2 ? 0x2c2f31 : 0x212426).quad(...q);
      set(m, [0, 0.8, 0, 0.15], 0x4a4e50).quad(...q.reverse());
    }
    old = now;
  }
}

function pantograph(style) {
  const m = new Mesher({ extra: true });
  const y = style.rows.at(-1)[0];
  const z = 5.6;
  set(m, IRON, 0x2a2d2f);
  for (const x of [-0.5, 0.5]) for (const dz of [-0.55, 0.55]) {
    set(m, [0, 0.35, 0, 0], 0x6b2f22).tube(x, y - 0.02, z + dz, 0.05, 0.04, 0.2, 8);
  }
  set(m, IRON, 0x8d2f27);
  for (const x of [-0.5, 0.5]) bar(m, [x, y + 0.2, z - 0.62], [x, y + 0.2, z + 0.62], 0.05);
  for (const dz of [-0.55, 0.55]) bar(m, [-0.5, y + 0.2, z + dz], [0.5, y + 0.2, z + dz], 0.05);
  const knee = [y + (WIRE - y) * 0.52, z + 1.02];
  set(m, IRON, 0x54585a);
  rod(m, [0, y + 0.22, z - 0.5], [0, ...knee], 0.045, 0.035, 8);
  rod(m, [0.09, y + 0.22, z - 0.3], [0.06, knee[0] - 0.1, knee[1]], 0.014, 0.014, 5);
  for (const x of [-0.36, 0.36]) rod(m, [Math.sign(x) * 0.05, ...knee], [x, WIRE - 0.09, z - 0.05], 0.024, 0.018, 6);
  set(m, IRON, 0x2b2d2e);
  for (const dz of [-0.17, 0.13]) {
    m.box(0, WIRE - 0.035, z - 0.05 + dz, 1.06, 0.035, 0.05);
    for (const s of [-1, 1]) {
      rod(m, [s * 0.52, WIRE - 0.035, z - 0.05 + dz], [s * 0.72, WIRE - 0.09, z - 0.05 + dz], 0.016, 0.014, 5);
      rod(m, [s * 0.72, WIRE - 0.09, z - 0.05 + dz], [s * 0.82, WIRE - 0.23, z - 0.05 + dz], 0.014, 0.012, 5);
    }
  }
  for (const x of [-0.36, 0.36]) m.box(x, WIRE - 0.08, z - 0.07, 0.04, 0.04, 0.34);
  return m.build();
}

/** A door leaf on the right-hand side, bent to the wall: x 0 is the skin, z 0 its middle, `end` +1 for the front leaf. */
function leaf(style, glass) {
  const m = new Mesher({ extra: true });
  const w = DOOR_W / 2 - 0.006, x = -0.02, t = 0.036;
  const raked = style === STYLES.metro_b;
  const [bottom, top] = [FLOOR + 0.01, DOOR_TOP - 0.01];
  const [g0, g1] = raked ? [1.16, 2.84] : [1.3, 2.8];
  const edge = raked ? 0.055 : 0.1;
  // Cut at the height where the wall starts to lean in.
  const tall = (y0, y1, z, sz, sx = t) => {
    for (const [a, b] of [[y0, Math.min(y1, 2)], [Math.max(y0, 2), y1]]) if (b > a) m.box(x, (a + b) / 2, z, sx, b - a, sz);
  };
  if (glass) {
    m.data = [0, 0.06, 0, 0];
    m.color = [0.02, 0.026, 0.027];
    tall(g0, g1, 0, w - edge * 2, 0.012);
  } else {
    m.data = [0, 0.3, 0, 0];
    m.tint(raked ? 0x15181a : LIME);
    tall(bottom, top, w / 2 - edge / 2, edge);
    tall(bottom, top, -w / 2 + edge / 2, edge);
    tall(bottom, g0, 0, w - edge * 2);
    tall(g1, top, 0, w - edge * 2);
    set(m, MATT, 0x0d0e0f);
    for (const s of [-1, 1]) tall(g0 - 0.02, g1 + 0.02, s * (w / 2 - edge - 0.008), 0.02, 0.042);
    for (const s of [-1, 1]) tall(bottom, top, s * (w / 2 + 0.002), 0.012, 0.03);
  }
  for (let i = 0; i < m.p.length; i += 3) m.p[i] += rowAt(style, m.p[i + 1]).w;
  return m.build();
}

/** Somebody sitting: y 0 is the seat, looking along +z. */
function sitter() {
  const m = new Mesher({ extra: true });
  const cloth = [1, 0.9, 0, 0], skinTone = [0, 0.7, 0, 0];
  set(m, cloth, 0xffffff).tube(0, 0.02, -0.06, 0.165, 0.185, 0.46, 9).sphere(0, 0.47, -0.06, 0.2, 9, 5, 0.5);
  for (const s of [-1, 1]) {
    rod(m, [s * 0.2, 0.47, -0.05], [s * 0.23, 0.2, 0.04], 0.055, 0.045, 6);
    rod(m, [s * 0.23, 0.2, 0.04], [s * 0.08, 0.13, 0.26], 0.045, 0.038, 6);
  }
  set(m, MATT, 0x24272e);
  for (const s of [-1, 1]) {
    rod(m, [s * 0.09, 0.08, -0.05], [s * 0.1, 0.09, 0.4], 0.08, 0.065, 7);
    rod(m, [s * 0.1, 0.1, 0.4], [s * 0.1, -0.4, 0.38], 0.06, 0.045, 7);
    m.box(s * 0.1, -0.42, 0.44, 0.09, 0.07, 0.24);
  }
  set(m, skinTone, 0xc49272).tube(0, 0.5, -0.05, 0.05, 0.05, 0.12, 7).sphere(0, 0.71, -0.02, 0.1, 10, 7, 1.22);
  set(m, MATT, HAIR).sphere(0, 0.75, -0.045, 0.108, 10, 6, 1.05);
  return m.build();
}

function canvasMap(key, w, h, draw) {
  return once(key, () => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    draw(g);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  });
}

const boardMaterial = (text) => once(`board:${text}`, () => {
  const map = canvasMap(`map:${text}`, 512, 80, (g) => {
    g.fillStyle = '#0a0b0a';
    g.fillRect(0, 0, 512, 80);
    g.fillStyle = '#ff9a3c';
    g.font = 'bold 60px monospace';
    g.fillText(text, 256, 43, 470);
    g.fillStyle = 'rgba(8,8,6,.55)';
    for (let i = 0; i < 80; i += 4) g.fillRect(0, i, 512, 1);
    for (let i = 0; i < 512; i += 4) g.fillRect(i, 0, 1, 80);
  });
  return new THREE.MeshBasicMaterial({ map, color: new THREE.Color(2.4, 2.4, 2.4) });
});

const ownerMaterial = (number) => once(`owner:${number}`, () => {
  const map = canvasMap(`name:${number}`, 512, 160, (g) => {
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = '#16290f';
    g.font = '700 34px system-ui, sans-serif';
    g.letterSpacing = '4px';
    g.fillText('BÜYÜKŞEHİR BELEDİYESİ', 256, 36, 500);
    g.fillStyle = '#17211a';
    g.letterSpacing = '0px';
    g.font = 'bold 62px system-ui, sans-serif';
    g.fillText(number, 256, 116);
  });
  return new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
});

const plane = new THREE.PlaneGeometry(1, 1);

function still(geometry, material, { cast = false } = {}) {
  const o = new THREE.Mesh(geometry, material);
  o.matrixAutoUpdate = false;
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
}

/** A flat sign on (or behind) the nose, leaning with it. */
function sign(style, material, y, w, h, out) {
  const o = still(plane, material);
  const { nose, rake } = rowAt(style, y);
  o.position.set(0, y, nose + out);
  o.rotation.x = -rake;
  o.scale.set(w, h, 1);
  o.updateMatrix();
  return o;
}

const turn = new THREE.Matrix4(), slide = new THREE.Matrix4(), tint = new THREE.Color();

function half(id, lit, wired, board, number, seed) {
  const style = STYLES[id];
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  const near = new THREE.Group();
  near.matrixAutoUpdate = false;
  const hull = once(`shell:${id}`, () => shell(style));
  const far = still(hull, skin(id, 'far', lit), { cast: true });
  near.add(
    still(hull, skin(id, 'hull', lit), { cast: true }),
    still(hull, skin(id, 'lining')),
    still(once(`guts:${id}`, () => guts(id)), solid(), { cast: true }),
  );
  if (wired) near.add(still(once(`panto:${id}`, () => pantograph(style)), solid()));
  if (typeof document !== 'undefined') {
    near.add(sign(style, boardMaterial(board), id === 'metro_a' ? 2.86 : 2.92, 1.5, 0.24, -0.07));
    near.add(sign(style, ownerMaterial(number), 1.21, 1.24, 0.39, 0.006));
  }
  const doors = [false, true].map((glass) => {
    const o = new THREE.InstancedMesh(once(`leaf:${id}:${glass}`, () => leaf(style, glass)), glass ? doorPane() : solid(), DOORS.length * 4);
    o.matrixAutoUpdate = false;
    o.receiveShadow = true;
    o.frustumCulled = false;
    if (glass) o.renderOrder = 1;
    near.add(o);
    return o;
  });
  // A good third of the seats taken, a few people standing by the doors; the driver at the front.
  const places = seats(style).map(([x, z, back]) => [x, FLOOR + 0.48, z, back ? Math.PI : 0]);
  for (const z of DOORS) for (const x of [-0.72, 0.1, 0.78]) places.push([x, FLOOR, z + x * 0.4, x < 0 ? -1.2 : 1.4, true]);
  const crew = fill(places, seed, 0.4);
  const taken = crew.filter((q) => !q.stands);
  const people = new THREE.InstancedMesh(once('sitter', sitter), solid(), taken.length + (lit > 0 ? 1 : 0));
  people.matrixAutoUpdate = false;
  people.frustumCulled = false;
  taken.forEach(({ x, y, z, h }, i) => {
    people.setMatrixAt(i, turn.makeRotationY(h).setPosition(x, y, z));
    people.setColorAt(i, tint.setHex(COATS[(i * 5 + seed) % COATS.length]));
  });
  if (lit > 0) {
    people.setMatrixAt(taken.length, turn.makeRotationY(0).setPosition(0, 1.4, 11.75));
    people.setColorAt(taken.length, tint.setHex(0x2c3f58));
  }
  near.add(people);
  if (lit > 0) crew.push({ x: 0, y: 1.4, z: 11.75, h: 0, id: 'm_adult', layer: Math.abs(seed) % 3, tone: 0.95 });
  const riders = Riders.add({ matrix: group.matrix, people: crew, shown: () => near.visible && !!group.parent });
  const pane = still(hull, skin(id, 'pane'));
  pane.renderOrder = 1;
  near.add(pane);
  group.add(near, far);
  return { group, near, far, doors, people, riders };
}

function setDoors(part, amount, side) {
  let i = 0;
  for (const z of DOORS) for (const s of [-1, 1]) for (const end of [-1, 1]) {
    const a = s === side ? amount : 0;
    const out = Math.min(1, a * 6) * 0.07;
    slide.makeRotationY(s > 0 ? 0 : Math.PI).setPosition(s * out, 0, z + end * (DOOR_W / 4 + a * (DOOR_W / 2 - 0.02)));
    for (const o of part.doors) o.setMatrixAt(i, slide);
    i++;
  }
  for (const o of part.doors) o.instanceMatrix.needsUpdate = true;
}

export const railDoors = () => [DOORS[1], DOORS[0], -DOORS[0], -DOORS[1]];

/** The frame of one half: from the joint at `s` to its own bogie, `dir` 1 for the leading half. */
export function halfPose(world, track, s, dir = 1) {
  const a = railPoint(track, s), b = railPoint(track, s + dir * PIVOT);
  const ya = world.terrain(a.x, a.z) - a.d + 0.3, yb = world.terrain(b.x, b.z) - b.d + 0.3;
  return {
    x: a.x, y: ya, z: a.z,
    heading: Math.atan2(b.x - a.x, b.z - a.z),
    pitch: Math.atan2(yb - ya, Math.hypot(b.x - a.x, b.z - a.z)),
  };
}

/** `first`/`last`: whether the unit leads or ends the train; only the outer cabs carry lamps. */
export function railLook(scene, id, line, { first = true, last = true, seed = 1 } = {}) {
  const style = STYLES[id];
  if (!scene || !style) return null;
  const number = style.numbers[Math.abs(seed) % style.numbers.length];
  const board = BOARDS[line] ?? BOARDS[0];
  const parts = [
    half(id, first ? 1 : 0, true, board, number, seed * 7 + 3),
    half(id, last ? -1 : 0, false, board, number, seed * 7 + 5),
  ];
  for (const part of parts) {
    setDoors(part, 0, 1);
    scene.add(part.group);
  }
  return {
    parts,
    dispose() {
      for (const part of parts) {
        part.group.removeFromParent();
        part.people.dispose();
        Riders.remove(part.riders);
        for (const o of part.doors) o.dispose();
      }
    },
  };
}

const angles = new THREE.Euler(0, 0, 0, 'YXZ');
const OWN = [0.64, 4.75];

/** Puts a unit whose middle is at `s` on the rails. `aboard`: the player rides in it, so nobody else has that seat. */
export function drawRail(view, world, track, s, opening, side, near, aboard) {
  const key = `${opening.toFixed(3)}:${side}`;
  view.parts.forEach((part, i) => {
    const dir = i ? -1 : 1;
    const p = halfPose(world, track, s, dir);
    part.group.matrix.makeRotationFromEuler(angles.set(-p.pitch, p.heading, 0, 'YXZ')).setPosition(p.x, p.y, p.z);
    part.group.matrixWorldNeedsUpdate = true;
    part.near.visible = near;
    part.far.visible = !near;
    // Real people near by, simple figures behind the tinted glass further off.
    part.riders.taken = aboard && !i ? OWN : null;
    part.people.visible = !aboard && !part.riders.seen;
    if (near && part.key !== key) {
      part.key = key;
      setDoors(part, opening, side * dir);
    }
  });
}
