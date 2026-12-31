/** Everything after the 3D picture: glow, exposure, film curve, colour, sharpening. Also keeps the frame rate up. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, lerp, damp } from '../core/g.js';
import { darkAdapted, exposureFor } from './daylight.js';
import { lampAt } from './maps.js';
import { Bodies } from '../char/rig.js';
import { Tempo } from './tempo.js';
import { squeeze } from './squeeze.js';
import { still } from './release.js';
import { shell as lining } from '../veh/cockpit.js';
import { propMaterial } from './props.js';
import { busBoard, fitDoors } from '../game/transit/view.js';
import { marker, pointer } from './marker.js';
import { readyRoadline } from './roadline.js';
import { Look, Models } from '../veh/models.js';
import { railLook } from '../game/transit/train.js';

const QUAD = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** samples, glow levels, resolution */
const LEVELS = { lowest: [0, 0, 0.7], low: [0, 4, 0.8], medium: [2, 5, 1], high: [4, 6, 1], ultra: [4, 6, 1.25] };

/** Everything that throws a shadow, dressed in the material three will draw it with in the shadow map. */
function shades(scene) {
  const side = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  const out = new THREE.Group();
  const seen = new Set();
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow) return;
    for (const mat of [o.material].flat()) {
      const own = o.customDepthMaterial;
      const id = [own?.uuid, !!mat.map, mat.alphaTest > 0, mat.side, mat.shadowSide, o.isInstancedMesh, !!o.instanceColor, o.isSkinnedMesh].join();
      if (seen.has(id)) continue;
      seen.add(id);
      const depth = own ?? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      depth.side = mat.shadowSide ?? side[mat.side];
      Object.assign(depth, { map: mat.map, alphaTest: mat.alphaTest });
      const m = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, depth, 1) : o.isSkinnedMesh ? new THREE.SkinnedMesh(o.geometry, depth) : new THREE.Mesh(o.geometry, depth);
      if (o.instanceColor) m.instanceColor = o.instanceColor;
      if (o.isSkinnedMesh) m.skeleton = o.skeleton;
      out.add(m);
    }
  });
  return out;
}

export class Post {
  constructor() {
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const vec2 = () => ({ value: new THREE.Vector2() });
    const shader = (uniforms, fragmentShader, extra = {}) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false, ...extra });
    this.down = shader({ t: { value: null }, px: vec2(), first: { value: 0 } }, DOWN);
    this.up = shader({ t: { value: null }, px: vec2() }, UP, { blending: THREE.AdditiveBlending, transparent: true });
    this.last = shader(
      {
        t: { value: null }, glow: { value: null }, px: vec2(), exposure: { value: 1 }, bloom: { value: 0.06 }, sharp: { value: 0.2 },
        grade: { value: new THREE.Vector4(1, 1, 0, 0) }, time: { value: 0 }, enlarge: { value: 0 }, split: { value: 0.5 }, tone: { value: new THREE.Vector3(1, 1, 1) },
      },
      LAST,
    );
    /** a filter of the photo mode: {sat, gamma, tone, split} */
    this.look = null;
    /** grey 0..1 (dying), hurt 0..1, blur 0..1 (dizzy) */
    this.fx = { grey: 0, hurt: 0, blur: 0 };
    this.tempo = new Tempo();
    this.resize();
  }

  resize() {
    const r = G.renderer;
    const q = G.settings.quality;
    const [samples, chain, base] = LEVELS[q] ?? LEVELS.medium;
    const w = innerWidth;
    const h = innerHeight;
    const out = Math.min(devicePixelRatio || 1, q === 'ultra' ? 2 : 1.5);
    r.setPixelRatio(1);
    r.setSize(Math.round(w * out), Math.round(h * out), false);
    // Tablets and 4K screens would otherwise ask for eight million pixels.
    const cap = Math.sqrt((q === 'ultra' ? 5.2e6 : 2.3e6) / (w * h * out * out));
    const k = Math.min(base * (G.settings.scale ?? 1) * this.tempo.auto, cap) * out;
    const sw = Math.max(320, Math.round(w * k));
    const sh = Math.max(180, Math.round(h * k));
    G.camera.aspect = w / h;
    G.camera.updateProjectionMatrix();
    if (this.main && this.main.width === sw && this.main.height === sh && this.main.samples === samples) return;
    this.main?.dispose();
    this.chain?.forEach((t) => t.dispose());
    const opts = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
    this.main = new THREE.WebGLRenderTarget(sw, sh, { ...opts, depthBuffer: true, samples });
    this.chain = [];
    for (let i = 0, a = sw >> 1, b = sh >> 1; i < chain && b > 4; i++, a >>= 1, b >>= 1)
      this.chain.push(new THREE.WebGLRenderTarget(a, b, opts));
  }

  /** Lets the graphics driver translate all shaders side by side instead of one after another in the first frame. */
  async warm() {
    const r = G.renderer;
    // The reflections of the sky are part of every material's shader: without them the wrong ones would be built.
    G.sky.update(0);
    // Trees, lamps and parked cars only enter the scene once the camera looks at them: one of each stands in here.
    const extras = new THREE.Group();
    const seen = new Set();
    for (const k of G.field?.kinds.values() ?? [])
      for (const l of k.lods) {
        const id = `${l.material.uuid} ${l.receive} ${Object.keys(l.geometry.attributes).sort()}`;
        if ((l.mesh && !l.cast) || seen.has(id)) continue;
        seen.add(id);
        const m = new THREE.InstancedMesh(l.geometry, l.material, 1);
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
        m.receiveShadow = l.receive;
        m.castShadow = l.cast;
        if (l.depth) m.customDepthMaterial = l.depth;
        extras.add(m);
      }
    // All pictures are handed over now, not one by one as they first come round a corner, and packed on the way.
    await squeeze(still);
    for (const id in Bodies) r.initTexture(Bodies[id].near.material.map);
    // The detailed houses and the first car on the road come later still.
    const speck = new THREE.PlaneGeometry(1, 1);
    for (const name of ['walls', 'roofs', 'plain', 'railing', 'fence', 'hedge', 'hedgetips']) if (G.mats?.[name]) extras.add(Object.assign(new THREE.Mesh(speck, G.mats[name]), { castShadow: true, receiveShadow: true }));
    const car = Object.keys(Models.list)[0];
    const look = car && new Look(car);
    if (look) extras.add(look.group, lining(look));
    // What first shows in the middle of a drive: the seat of the driver, markers, the line on the road.
    const speckOf = (material, more) => Object.assign(new THREE.Mesh(speck, material), more);
    for (const [m, more] of G.cockpit?.wares() ?? []) extras.add(speckOf(m, more));
    const signs = [marker({ x: 0, z: 0, y: 0 }), pointer({ pos: { x: 0, y: 0, z: 0 } })];
    readyRoadline();
    if (G.held && !G.held.meshes.size) G.held.grow('phone');
    // Couriers, flags and poles, doors of buses: plain materials, with a picture and without, in the shade and out of it.
    const any = [...still.keys()].find((t) => t.isCanvasTexture);
    for (const map of [null, any]) for (const side of [THREE.FrontSide, THREE.DoubleSide]) for (const receiveShadow of [false, true])
      if (map !== undefined) extras.add(speckOf(new THREE.MeshStandardMaterial({ map, side }), { receiveShadow }));
    // What people carry and drop, and the buses with their doors.
    const loose = propMaterial({ key: 'street', side: THREE.DoubleSide });
    extras.add(speckOf(loose, { receiveShadow: true, castShadow: true }));
    const many = new THREE.InstancedMesh(speck, loose, 1);
    many.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    extras.add(Object.assign(many, { receiveShadow: true }));
    const buses = ['citybus', 'minibus'].filter((id) => Models.list[id]).map((id) => {
      const bus = new Look(id);
      fitDoors(bus, id);
      busBoard(bus, '16');
      extras.add(bus.group);
      return bus;
    });
    const trains = ['metro_a', 'metro_b'].map((id) => railLook(extras, id, 0));
    G.scene.add(extras);
    r.setRenderTarget(this.main);
    r.compile(G.scene, G.camera);
    const { fog } = G.scene;
    G.scene.fog = null; // the shadow map knows none
    r.compile(shades(G.scene), G.camera, G.scene);
    G.scene.fog = fog;
    for (const [m, target] of [[this.down, this.chain[0]], [this.up, this.chain[0]], [this.last, null]]) {
      if (target === undefined) continue;
      this.quad.material = m;
      r.setRenderTarget(target);
      r.compile(this.scene, this.cam);
    }
    r.setRenderTarget(null);
    // three throws a program away with the last material that uses it, and builds it again for the next marker: these stay.
    for (const p of r.info.programs) p.usedTimes++;
    extras.removeFromParent();
    for (const t of [...trains, ...buses]) t.dispose();
    for (const m of signs) m.remove();
    await this.translated();
    this.lowered = G.settings.quality === 'lowest';
  }

  /** three waits for one program per material only; the next frame needs them all. */
  async translated() {
    const end = performance.now() + 20000;
    while (performance.now() < end && !G.renderer.info.programs.every((p) => p.isReady())) await new Promise((ok) => setTimeout(ok, 20));
  }

  /** The lowest quality knows no shadows and no reflections, so every shader is another one. They are built while the old
   *  picture runs on: the machine that needs them is the one that would stand still for seconds. */
  async lowest() {
    if (this.lowering) return this.lowering;
    const { renderer: r, scene, sky } = G;
    const { environment } = scene;
    const before = new Set(r.info.programs);
    const cast = sky.sun.castShadow;
    for (const l of [sky.sun, sky.far]) l.castShadow = false;
    scene.environment = null;
    r.setRenderTarget(this.main);
    r.compile(scene, G.camera);
    r.setRenderTarget(null);
    scene.environment = environment;
    for (const l of [sky.sun, sky.far]) l.castShadow = cast;
    for (const p of r.info.programs) if (!before.has(p)) p.usedTimes++;
    return (this.lowering = this.translated().then(() => void (this.lowered = true)));
  }

  pass(mat, target) {
    this.quad.material = mat;
    G.renderer.setRenderTarget(target);
    G.renderer.render(this.scene, this.cam);
  }

  render(dt) {
    const r = G.renderer;
    r.info.reset();
    r.setRenderTarget(this.main);
    r.render(G.scene, G.camera);
    this.drawn = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    r.autoClear = false;
    const { down, up, last, chain } = this;
    let src = this.main;
    chain.forEach((t, i) => {
      down.uniforms.t.value = src.texture;
      down.uniforms.px.value.set(1 / src.width, 1 / src.height);
      down.uniforms.first.value = i ? 0 : 1;
      this.pass(down, t);
      src = t;
    });
    for (let i = chain.length - 1; i > 0; i--) {
      up.uniforms.t.value = chain[i].texture;
      up.uniforms.px.value.set(1 / chain[i].width, 1 / chain[i].height);
      this.pass(up, chain[i - 1]);
    }
    const u = last.uniforms;
    const night = G.sky?.night ?? 0;
    const gold = G.sky?.gold ?? 0;
    let want = exposureFor(night, G.sky?.now.cloud ?? 0, gold) * (G.covered ? 1.35 : 1);
    if (night > 0.05) want *= this.adapt(night);
    this.exposure = damp(this.exposure ?? want, want, 1.2, dt || 0.016);
    u.t.value = this.main.texture;
    u.glow.value = chain[0]?.texture ?? null;
    u.bloom.value = chain.length ? lerp(0.035 + gold * 0.02, 0.09, night) : 0;
    u.px.value.set(1 / this.main.width, 1 / this.main.height);
    u.exposure.value = this.exposure;
    const small = this.main.width < r.domElement.width * 0.98;
    u.enlarge.value = small ? 1 : 0;
    u.sharp.value = small ? 0.3 : 0.16;
    u.time.value = G.time % 60;
    const { grey, hurt, blur } = this.fx;
    u.grade.value.set(lerp(1.08 + gold * 0.05, 1, night) * (1 - grey), lerp(1.05, 1.02, night), hurt, blur);
    // Warm highlights by day, more so under a low sun; cool shadows by night.
    u.tone.value.set(lerp(1.025, 0.97, night) + gold * 0.02, 1, lerp(0.955, 1.06, night) - gold * 0.05);
    u.split.value = lerp(0.5 + gold * 0.5, 0.8, night);
    // A filter of the photo mode goes on top.
    if (this.look) {
      const { sat, gamma, tone, split } = this.look;
      u.grade.value.x *= sat;
      u.grade.value.y *= gamma;
      u.tone.value.set(u.tone.value.x * tone[0], u.tone.value.y * tone[1], u.tone.value.z * tone[2]);
      u.split.value *= split;
    }
    this.pass(last, null);
    r.autoClear = true;
    G.cockpit?.mirrors.render();
  }

  /** The eye gets used to a road without lamps: looks at the ground here and some way ahead. */
  adapt(night) {
    const c = G.camera, e = c.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1;
    let lamp = 0;
    for (const d of [4, 14, 26]) lamp += lampAt(c.position.x - (e[8] / l) * d, c.position.z - (e[10] / l) * d) / 3;
    return darkAdapted(night, lamp, G.sky.wet);
  }

  /** Lowers the inner resolution, then the quality, when frames take too long, and raises the resolution when there is room. */
  watch(ms) {
    if (document.hidden) return;
    const { settings } = G;
    const next = this.tempo.step(ms, settings.quality, settings.picked);
    if (!next) return;
    if (next.quality !== settings.quality) {
      const change = () => {
        settings.quality = next.quality;
        G.emit('settings', settings);
      };
      if (next.quality !== 'lowest' || !settings.shadows) change();
      else void this.lowest().then(() => settings.picked || change());
    } else this.resize();
  }
}

const DOWN = /* glsl */ `
uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 vUv;
vec3 s(vec2 o){ return min(texture2D(t, vUv + o * px).rgb, vec3(24.)); }
void main(){
  vec3 a = s(vec2(-1.)), b = s(vec2(1., -1.)), c = s(vec2(-1., 1.)), d = s(vec2(1.)), e = s(vec2(0.));
  vec3 f = s(vec2(-2., 0.)), g = s(vec2(2., 0.)), h = s(vec2(0., -2.)), i = s(vec2(0., 2.));
  vec3 o;
  if (first > .5) { // weighted by brightness, otherwise single hot pixels flicker
    vec4 w = 1. / (1. + vec4(dot(a, vec3(.33)), dot(b, vec3(.33)), dot(c, vec3(.33)), dot(d, vec3(.33))));
    o = (a * w.x + b * w.y + c * w.z + d * w.w) / dot(w, vec4(1.));
  } else o = (a + b + c + d) * .15 + e * .2 + (f + g + h + i) * .05;
  gl_FragColor = vec4(o, 1.);
}`;
const UP = /* glsl */ `
uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
vec3 s(float x, float y){ return texture2D(t, vUv + vec2(x, y) * px).rgb; }
void main(){
  vec3 o = s(0., 0.) * 4. + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2. + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.);
  gl_FragColor = vec4(o / 16., 1.);
}`;
const LAST = /* glsl */ `
uniform sampler2D t, glow; uniform vec2 px; uniform float exposure, bloom, sharp, time, split, enlarge; uniform vec4 grade; uniform vec3 tone; varying vec2 vUv;
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec3 film(vec3 c){ // ACES fit by Hill
  c = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777) * c;
  c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * c, 0., 1.);
}
/** A smaller picture made larger along a Catmull-Rom curve, read with five filtered looks (Jimenez 2016): edges stay edges. */
vec3 larger(vec2 uv){
  vec2 p = uv / px, m = floor(p - .5) + .5, f = p - m;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w = w1 + w2, a = (m - 1.) * px, b = (m + w2 / w) * px, d = (m + 2.) * px;
  vec4 c = vec4(texture2D(t, vec2(b.x, a.y)).rgb, 1.) * (w.x * w0.y) + vec4(texture2D(t, vec2(a.x, b.y)).rgb, 1.) * (w0.x * w.y)
    + vec4(texture2D(t, b).rgb, 1.) * (w.x * w.y) + vec4(texture2D(t, vec2(d.x, b.y)).rgb, 1.) * (w3.x * w.y) + vec4(texture2D(t, vec2(b.x, d.y)).rgb, 1.) * (w.x * w3.y);
  return max(c.rgb / c.a, 0.);
}
void main(){
  vec2 uv = vUv, q = vUv - .5;
  uv += vec2(sin(vUv.y * 7. + time * 1.7), cos(vUv.x * 6. + time * 1.3)) * .006 * grade.w;
  vec3 c = texture2D(t, uv).rgb;
  vec3 e = texture2D(t, uv + vec2(px.x, 0.)).rgb, w = texture2D(t, uv - vec2(px.x, 0.)).rgb, u = texture2D(t, uv + vec2(0., px.y)).rgb, d_ = texture2D(t, uv - vec2(0., px.y)).rgb, n = e + w + u + d_;
  // Lamps are a hundred times brighter than what is round them: the curve must not swing past its neighbours there.
  if (enlarge > .5) c = clamp(larger(uv), min(c, min(min(e, w), min(u, d_))), max(c, max(max(e, w), max(u, d_))));
  vec3 s = c + (c - n * .25) * sharp; // sharpen, but only within the neighbourhood
  c = clamp(s, c * .7, c * 1.35 + .02);
  if (bloom > 0.) { vec3 g = texture2D(glow, uv).rgb; c = mix(c, g * .22, bloom) + g * bloom * .16; }
  c *= exposure * tone;
  float v = dot(q, q); c *= 1. - v * .42;
  c = film(c * 1.22);
  float l = lum(c);
  // Shade a little cooler, light a little warmer: the two pull apart and the picture gains depth.
  c *= mix(vec3(1.), mix(vec3(.95, 1., 1.07), vec3(1.025, 1., .96), smoothstep(.04, .55, l)), split);
  c = mix(vec3(l), c, grade.x); c = pow(max(c, 0.), vec3(grade.y));
  c = mix(c, vec3(l * .9, l * .12, l * .1), clamp(grade.z * smoothstep(.12, .5, v) * 1.6, 0., .85));
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy + time * 5.588, vec2(.06711056, .00583715)))) - .5;
  gl_FragColor = vec4(c + d / 255., 1.);
}`;
