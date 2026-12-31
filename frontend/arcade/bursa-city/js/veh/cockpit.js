/** What the driver sees from inside: light in the cabin, an instrument panel behind the wheel, the mirrors. Only the car one sits in. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { LENS } from '../char/rig.js';
import { Mirrors } from '../gfx/mirror.js';
import { CABIN, K, LINING } from './models.js';
import { Fascia } from './fascia.js';
import { Wipers } from './wipers.js';
import { eyeOf } from './specs.js';

const W = 768;
const H = 300;
const WIDE = 0.265;
const HIGH = (WIDE * H) / W;
/** Middle and radius of the two large dials and the small one between them; scales sweep from -SWEEP to SWEEP off the top. */
const REV = [196, 160, 122];
const KMH = [572, 160, 122];
const TANK = [384, 74, 46];
const SWEEP = 2.2;

const OLD = { face: '#0b0b0a', mark: '#e9e4d2', dim: '#8d8672', needle: [1, 0.24, 0.02], font: '600 21px "Arial Narrow", Arial', lcd: '#0b0b0a', ink: '#d9d2b8' };
const NEW = { face: '#0c0f13', mark: '#f3f6f8', dim: '#7f8c99', needle: [1, 0.05, 0.03], font: '600 21px Arial', lcd: '#101a22', ink: '#cfe6f5', ring: '#3c4854' };
/** Look of the dials, end of the speedometer, screen instead of needles. */
const STYLES = {
  shaheen: [OLD, 180], kestrel: [OLD, 180], taurus: [OLD, 180], w123: [OLD, 200], tractor: [OLD, 50], transa: [OLD, 160], fyesta: [NEW, 200],
  citybus: [NEW, 120], kamyon: [NEW, 140], minibus: [NEW, 160], ambulans: [NEW, 180], dobla: [NEW, 200], bavyer: [NEW, 260], merzes: [NEW, 240],
};

/** Where the recess of the model's own dashboard lies: metres to the left and up from the middle of the upper half of the wheel. */
const RECESS = { shaheen: [0.02, 0.065], suv: [0.075, 0.095], merzes: [0.04, 0.095], duster: [0.02, 0.085], transa: [0.09, 0.355], ambulans: [0, -0.04], dobla: [0, -0.035], civik: [0, -0.02] };

function dial(c, [x, y, r], s, { to, step, minor, red = Infinity }) {
  if (s.ring) {
    c.strokeStyle = s.ring;
    c.lineWidth = 4;
    c.beginPath();
    c.arc(x, y, r + 6, 0, 7);
    c.stroke();
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let v = 0; v <= to + 1e-6; v += minor) {
    const a = -SWEEP + (v / to) * 2 * SWEEP;
    const big = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    const sn = Math.sin(a);
    const cs = -Math.cos(a);
    const tick = big ? 17 : 10;
    c.strokeStyle = v >= red ? '#e0301c' : big ? s.mark : s.dim;
    c.lineWidth = big ? 5 : 2.5;
    c.beginPath();
    c.moveTo(x + sn * r, y + cs * r);
    c.lineTo(x + sn * (r - tick), y + cs * (r - tick));
    c.stroke();
    if (!big) continue;
    c.fillStyle = v >= red ? '#e0301c' : s.mark;
    c.fillText(v, x + sn * (r - 35), y + cs * (r - 34));
  }
}

function arrow(c, s) {
  c.beginPath();
  c.moveTo(13 * s, 0);
  c.lineTo(0, -11);
  c.lineTo(0, -5);
  c.lineTo(-11 * s, -5);
  c.lineTo(-11 * s, 5);
  c.lineTo(0, 5);
  c.lineTo(0, 11);
  c.fill();
}

/** The warning lamps: colour and picture, drawn about 0,0 some 26 across. */
const LAMPS = {
  left: ['#28d850', (c) => arrow(c, -1)],
  right: ['#28d850', (c) => arrow(c, 1)],
  lights: ['#28d850', (c) => {
    c.beginPath();
    c.arc(2, 0, 9, -1.57, 1.57);
    c.closePath();
    c.fill();
    for (let i = -1; i < 2; i++) c.fillRect(-13, i * 7 - 1.5, 11, 3);
  }],
  fuel: ['#ffa018', (c) => {
    c.fillRect(-9, -11, 13, 3);
    c.fillRect(-9, -2, 13, 13);
    c.fillRect(-9, -11, 3, 12);
    c.fillRect(1, -11, 3, 12);
    c.fillRect(6, -7, 3, 14);
  }],
  engine: ['#ffa018', (c) => {
    c.fillRect(-9, -6, 17, 14);
    c.fillRect(-4, -11, 9, 3);
    c.fillRect(-13, -3, 3, 9);
    c.fillRect(9, -2, 4, 8);
  }],
  brake: ['#ff2a1c', (c) => {
    c.lineWidth = 3;
    for (const [r, a, b] of [[8, 0, 7], [13, 2.4, 3.9], [13, -0.75, 0.75]]) {
      c.beginPath();
      c.arc(0, 0, r, a, b);
      c.stroke();
    }
    c.fillRect(-1.5, -5, 3, 6);
    c.fillRect(-1.5, 2.5, 3, 3);
  }],
  door: ['#ff2a1c', (c) => {
    c.fillRect(-6, -11, 12, 22);
    c.fillRect(-14, -2, 7, 3);
    c.fillRect(7, -2, 7, 3);
  }],
};

const Y = new THREE.Vector3(0, 1, 0);
const vec = (d) => `vec3(${d.map((n) => n.toFixed(1)).join(', ')})`;

export class Cockpit {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.c = this.canvas.getContext('2d', { willReadFrequently: true });
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    /** revs, speed, fuel, warmth: 0-1 each */
    this.values = new THREE.Vector4();
    this.u = { uDial: { value: this.values }, uNeedle: { value: new THREE.Color() }, uGlow: { value: 0 }, uDigital: { value: 0 } };
    this.material = patch(new THREE.MeshStandardMaterial({ map: this.map, roughness: 0.5, metalness: 0, side: THREE.DoubleSide }), {
      key: 'cockpit',
      uniforms: this.u,
      fragment: /* glsl */ `
uniform vec4 uDial; uniform vec3 uNeedle; uniform float uGlow, uDigital;
float needle(vec2 p, vec3 dial, float v, float len, float w, float e){
  float a = ${SWEEP.toFixed(2)} * (2. * v - 1.); vec2 d = p - dial.xy, u = vec2(sin(a), -cos(a));
  float t = dot(d, u), s = abs(dot(d, vec2(-u.y, u.x)));
  return (1. - smoothstep(w - e, w + e, s + max(0., t) * w / len * .6)) * smoothstep(-dial.z * .16 - e, -dial.z * .16 + e, t) * (1. - smoothstep(len - e, len + e, t));
}`,
      fs: {
        map_fragment: /* glsl */ `
vec2 dp = vec2(vMapUv.x, 1. - vMapUv.y) * vec2(${W}., ${H}.);
float dpx = max(fwidth(dp.x), .7);
if (vMapUv.x > 1.5) diffuseColor.rgb = vec3(.012);
else {
  vec2 q = abs(dp - vec2(${W / 2}., ${H / 2}.)) - vec2(${W / 2 - 40}., ${H / 2 - 40}.);
  if (length(max(q, 0.)) > 40.) discard;
  if (uDigital < .5) {
    float n = max(needle(dp, ${vec(REV)}, uDial.x, 100., 4., dpx), needle(dp, ${vec(KMH)}, uDial.y, 100., 4., dpx));
    n = max(n, needle(dp, ${vec(TANK)}, uDial.z * .47, 36., 3., dpx));
    n = max(n, needle(dp, ${vec(TANK)}, 1. - uDial.w * .47, 36., 3., dpx));
    diffuseColor.rgb = mix(diffuseColor.rgb, uNeedle, n);
    float hub = min(min(length(dp - ${vec(REV)}.xy), length(dp - ${vec(KMH)}.xy)), length(dp - ${vec(TANK)}.xy) + 8.);
    diffuseColor.rgb = mix(vec3(.02), diffuseColor.rgb, smoothstep(14., 16., hub));
  }
}`,
        emissivemap_fragment: 'totalEmissiveRadiance = diffuseColor.rgb * uGlow;',
      },
    });
    this.mesh = new THREE.Mesh(panel(), this.material);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.places = {};
    this.mirrors = new Mirrors();
    this.fascia = new Fascia();
    this.wipers = new Wipers();
    this.body = new THREE.Matrix4();
    this.state = '';
  }

  /** Every material of the driver's seat, for the shaders to be built beforehand. */
  wares() {
    const lit = { receiveShadow: true };
    return [[this.material, lit], [this.fascia.material, lit], [this.mirrors.glass], [this.mirrors.shell], [this.wipers.mesh.material]];
  }

  /** After the camera of this frame. */
  update(dt) {
    const v = G.player?.vehicle;
    const inside = !!v && !v.aircraft && G.cam.view === 2 && !G.cam.still && !G.lookMode && G.mode !== 'title';
    LENS.value = inside ? (v.bike ? 0.5 : 0.27) : 0;
    G.cam.within = inside;
    const on = inside && !v.bike;
    const day = 1 - (G.sky?.night ?? 0);
    CABIN.value = on ? 0.07 + 0.54 * day : 0;
    if (on) LINING.value.set(v.width / 2 - 0.04, v.height * 0.5);
    this.mirrors.use(on ? v : null);
    if (!on) {
      this.mirrors.aim();
      if (this.v) {
        this.mesh.removeFromParent();
        this.shell.removeFromParent();
        this.fascia.use(null);
        this.wipers.use(null);
      }
      this.v = null;
      return;
    }
    if (this.v !== v) {
      this.v = v;
      this.state = '';
      this.place = this.places[v.id] ??= this.find(v);
      v.look.group.add(this.mesh);
      this.fascia.use(v);
      const [above, ahead] = eyeOf(v);
      const seat = G.player.place;
      this.wipers.use(v, new THREE.Vector3(seat.x, seat.y + above, seat.z + ahead));
      this.shell?.removeFromParent();
      this.shell = shell(v.look);
      v.look.group.add(this.shell);
      [this.style, this.top, this.digital = false] = STYLES[v.id] ?? [NEW, 220];
      this.u.uNeedle.value.setRGB(...this.style.needle);
      this.u.uDigital.value = this.digital ? 1 : 0;
      this.values.set(0, 0, 0, 0);
    }
    this.mesh.matrix.multiplyMatrices(v.bodyMatrix(this.body), this.place);
    this.fascia.update(v, this.body, day);
    this.wipers.update(v, this.body, dt);
    LINER[0].color.setScalar(0.006 + 0.012 * day);
    this.mesh.matrixWorldNeedsUpdate = true;
    this.mirrors.aim(this.body);
    const live = v.driver && v.health > 0 && v.fuel > 0;
    const o = this.values;
    o.x = damp(o.x, live ? 0.11 + 0.8 * clamp(v.engine?.rpm ?? 0, 0, 1) : 0, 12, dt);
    o.y = damp(o.y, clamp((Math.abs(v.speed) * 3.6) / this.top, 0, 1.02), 14, dt);
    o.z = damp(o.z, clamp(v.fuel, 0, 1), 3, dt);
    o.w = damp(o.w, live ? 0.5 + clamp((45 - v.health) / 90, 0, 0.45) : 0.02, 0.5, dt);
    this.u.uGlow.value = 0.34 * day + (v.lit || this.digital ? 0.16 : 0.02);
    this.draw(v);
  }

  draw(v) {
    const flash = v.blink && (G.time * 1.5) % 1 < 0.5;
    const on = {
      left: flash && v.blink < 0,
      right: flash && (v.blink > 0 || v.blink === -2),
      lights: v.lit,
      fuel: v.fuel < 0.12,
      engine: v.health < 45,
      brake: !!v.control.hand,
      door: v.doors.fl.a > 0.1 || v.doors.fr.a > 0.1,
    };
    const gear = v.engine?.gear ?? 0;
    const speed = Math.round(Math.abs(v.speed) * 3.6);
    const minutes = Math.floor(G.sky.hour * 60);
    const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const state = [v.id, gear, Object.keys(LAMPS).filter((k) => on[k]), clock, this.digital && speed].join();
    if (state === this.state) return;
    this.state = state;
    const { c, style: s } = this;
    if (v.id !== this.painted) {
      this.painted = v.id;
      this.face();
      this.plain = c.getImageData(0, 0, W, H);
    } else c.putImageData(this.plain, 0, 0);
    const letter = gear < 0 ? 'R' : gear || 'N';
    const text = (t, x, y, font, colour = s.ink) => {
      c.font = font;
      c.fillStyle = colour;
      c.fillText(t, x, y);
    };
    if (this.digital) {
      text(speed, 384, 112, '700 150px Arial');
      text('km/h', 384, 204, '26px Arial', s.dim);
      c.fillStyle = '#35d07a';
      c.fillRect(70, 100, 130 * v.fuel, 16);
      c.strokeStyle = s.dim;
      c.lineWidth = 3;
      c.strokeRect(68, 98, 134, 20);
      text(`${Math.round(v.fuel * 100)} %`, 135, 148, '30px Arial');
      text(gear < 0 ? 'R' : 'D', 640, 90, '700 64px Arial');
      text(clock, 640, 148, '30px Arial');
    } else {
      c.fillStyle = s.lcd;
      c.fillRect(330, 146, 108, 66);
      text(letter, 384, 166, '700 34px Arial');
      text(clock, 384, 197, '20px Arial');
    }
    Object.keys(LAMPS).forEach((k, i) => {
      const side = k === 'left' ? 330 : k === 'right' ? 438 : 0;
      c.save();
      c.translate(side || 304 + (i - 2) * 40, side ? 236 : 270);
      c.fillStyle = c.strokeStyle = on[k] ? LAMPS[k][0] : '#191c1f';
      LAMPS[k][1](c);
      c.restore();
    });
    this.map.needsUpdate = true;
  }

  /** What never changes on the panel. */
  face() {
    const { c, style: s, top } = this;
    c.fillStyle = s.face;
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (this.digital) return;
    // Diesels turn slowly.
    const slow = top < 170 && s === NEW;
    const step = top > 200 ? 40 : top < 60 ? 10 : 20;
    c.font = s.font;
    dial(c, REV, s, { to: slow ? 4 : 8, step: 1, minor: 0.5, red: slow ? 3 : 6.5 });
    dial(c, KMH, s, { to: top, step, minor: step / 2 });
    c.font = '15px Arial';
    c.fillStyle = s.dim;
    c.fillText('x1000', REV[0], REV[1] + 48);
    c.fillText('km/h', KMH[0], KMH[1] + 48);
    // Fuel on the left half of the small dial, warmth on the right.
    const [x, y, r] = TANK;
    for (const [a, colour] of [[-2.2, '#e0301c'], [-1.15, s.dim], [-0.13, s.mark], [0.13, '#e0301c'], [1.15, s.dim], [2.2, s.mark]]) {
      c.strokeStyle = colour;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x + Math.sin(a) * r, y - Math.cos(a) * r);
      c.lineTo(x + Math.sin(a) * (r - 10), y - Math.cos(a) * (r - 10));
      c.stroke();
    }
    c.fillStyle = s.mark;
    c.fillText('E', x - 50, y + 42);
    c.fillText('C', x + 50, y + 42);
  }

  /** Where the panel goes: seen through the upper half of the wheel, against whatever the model has there. */
  find(v) {
    const m = v.look.model;
    const seat = G.player.place;
    const [above, ahead] = eyeOf(v);
    const eye = new THREE.Vector3(seat.x, seat.y + above, seat.z + ahead);
    const hub = m.at.steer ?? new THREE.Vector3(seat.x, seat.y + 0.36, seat.z + 0.55);
    const axis = m.rim?.axis ?? new THREE.Vector3(0, 0.4, -0.9).normalize();
    const R = m.rim?.R ?? 0.18;
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
    const goal = hub.clone().addScaledVector(up, R * 0.5);
    const [aside, higher] = RECESS[v.id] ?? [0, 0];
    goal.x += aside;
    goal.y += higher;
    const dir = goal.clone().sub(eye).normalize();
    const wheel = goal.distanceTo(eye);
    const right = new THREE.Vector3().crossVectors(dir, Y).normalize();
    const top = new THREE.Vector3().crossVectors(right, dir).normalize();
    // Only the triangles about the line of sight count.
    const { position, extra, skinIndex } = m.geometry.attributes;
    const own = m.part('steer');
    const idx = m.geometry.index.array;
    const near = [];
    const box = new THREE.Box3();
    const ball = goal.clone().addScaledVector(dir, 0.2);
    for (let i = 0; i < idx.length; i += 3) {
      const k = idx[i];
      if (skinIndex.array[k * 4] === own || (extra.array[k * 4 + 3] & 63) === K.glass) continue;
      const t = [k, idx[i + 1], idx[i + 2]].map((n) => new THREE.Vector3().fromArray(position.array, n * 3));
      if (box.setFromPoints(t).distanceToPoint(ball) < 0.4) near.push(t);
    }
    const ray = new THREE.Ray(eye.clone());
    const hit = new THREE.Vector3();
    const face = Fascia.face(v.id);
    let far = face ? (face - eye.z) / dir.z : wheel + 0.3;
    for (const sx of [-0.45, -0.22, 0, 0.22, 0.45])
      for (const sy of [-0.42, -0.2, 0, 0.2, 0.42]) {
        ray.direction.copy(goal).addScaledVector(dir, 0.12).addScaledVector(right, sx * WIDE).addScaledVector(top, sy * HIGH).sub(eye).normalize();
        for (const [p, q, r] of near) {
          if (!ray.intersectTriangle(p, q, r, false, hit)) continue;
          const t = hit.sub(eye).dot(dir);
          if (t > wheel + 0.02) far = Math.min(far, t);
        }
      }
    const out = new THREE.Matrix4().makeBasis(right, top, dir.clone().negate());
    return out.setPosition(eye.addScaledVector(dir, Math.max(wheel + 0.05, far - 0.012)));
  }
}

/** Panels are modelled from outside only: their inner faces, plain and dark, keep the road out of sight below the scuttle. */
const LINER = [new THREE.MeshBasicMaterial({ side: THREE.BackSide }), new THREE.MeshBasicMaterial({ visible: false })];

export function shell(look) {
  const s = new THREE.SkinnedMesh(look.model.geometry, LINER);
  s.bindMode = THREE.DetachedBindMode;
  s.bind(look.parts, new THREE.Matrix4());
  s.boundingSphere = look.model.geometry.boundingSphere;
  s.matrixAutoUpdate = false;
  return s;
}

/** The face, and a hood round its upper edge (marked by u = 2). */
function panel() {
  const [x, y, z] = [WIDE / 2, HIGH / 2, 0.045];
  const pos = [-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  const idx = [0, 1, 2, 0, 2, 3];
  const edge = [[-x, -y * 0.6], [-x, y * 0.72], [-x * 0.9, y * 1.03], [x * 0.9, y * 1.03], [x, y * 0.72], [x, -y * 0.6]];
  edge.forEach(([a, b], i) => {
    pos.push(a, b, -0.004, a, b, i === 0 || i === 5 ? 0.006 : z);
    uv.push(2, 0, 2, 0);
    const o = 4 + i * 2;
    if (i) idx.push(o - 2, o - 1, o, o, o - 1, o + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
