/**
 * The soft dark patch under cars and people. The sun's shadow maps leave it out under clouds, at night and in the shade
 * of a house, and there everything would seem to float. One draw call for all of them.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { Bodies } from '../char/rig.js';
import { contact } from './daylight.js';

const CAP = 260;
const REACH = 62;

export class Contact {
  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    const add = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.spot = add('spot', 4); // x, y, z, heading
    this.form = add('form', 4); // half width, half length, rise to the front, strength
    this.power = { value: 0.5 };
    const mat = new THREE.ShaderMaterial({
      uniforms: { power: this.power },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -5,
      vertexShader: /* glsl */ `
attribute vec4 spot, form; varying vec2 vQ; varying vec2 vHalf; varying float vA;
void main(){
  vHalf = form.xy; vec2 q = position.xz * (form.xy + .3); vQ = q;
  float s = sin(spot.w), c = cos(spot.w);
  vec3 p = vec3(spot.x + c * q.x + s * q.y, spot.y + .035 + form.z * q.y, spot.z - s * q.x + c * q.y);
  vA = form.w * smoothstep(${REACH}., ${REACH - 18}., distance(p, cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
      fragmentShader: /* glsl */ `
uniform float power; varying vec2 vQ; varying vec2 vHalf; varying float vA;
void main(){
  float r = min(vHalf.x, vHalf.y) * .55; vec2 d = abs(vQ) - vHalf + r;
  float edge = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; // metres to the rim, negative inside
  float a = smoothstep(.28, -.42 * min(1., vHalf.x), edge) * power * vA;
  if (a < .006) discard;
  gl_FragColor = vec4(0., 0., 0., a);
}`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'contact shadows';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    G.scene.add(this.mesh);
    this.slopes = new WeakMap();
    this.n = 0;
    this.parked = (o) => {
      if (o.pos || Math.hypot(o.x - this.x, o.z - this.z) > REACH) return;
      let k = this.slopes.get(o);
      if (k === undefined) {
        const [s, c] = [Math.sin(o.h) * o.hl, Math.cos(o.h) * o.hl];
        k = (G.world.height(o.x + s, o.z + c, o.y + 1) - G.world.height(o.x - s, o.z - c, o.y + 1)) / (2 * o.hl);
        this.slopes.set(o, Math.abs(k) < 0.3 ? k : 0);
        k = this.slopes.get(o);
      }
      this.put(o.x, o.y, o.z, o.h, o.hw, o.hl, k, 1);
    };
  }

  put(x, y, z, heading, hw, hl, slope, strength) {
    if (this.n >= CAP) return;
    this.spot.setXYZW(this.n, x, y, z, heading);
    this.form.setXYZW(this.n++, hw, hl, slope, strength);
  }

  update() {
    const eye = G.camera.position;
    [this.x, this.z, this.n] = [eye.x, eye.z, 0];
    this.power.value = contact(G.sky.now.cloud, G.sky.night) * (1 - G.sky.wet * 0.25);
    for (const v of G.vehicles.list) {
      const { pos } = v;
      if (Math.abs(pos.x - eye.x) > REACH || Math.abs(pos.z - eye.z) > REACH || !v.onGround) continue;
      this.put(pos.x, pos.y, pos.z, v.heading, v.width / 2, v.length / 2, Math.tan(v.groundPitch ?? 0), v.bike ? 0.7 : 1);
    }
    for (const id in Bodies) {
      const m = Bodies[id].near, a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const o = i * 16;
        if (Math.abs(a[o + 12] - eye.x) < 30 && Math.abs(a[o + 14] - eye.z) < 30) this.put(a[o + 12], a[o + 13], a[o + 14], 0, 0.24, 0.24, 0, 0.8);
      }
    }
    G.vehicles.around(eye.x, eye.z, REACH, this.parked);
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.spot, this.form]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
  }
}
