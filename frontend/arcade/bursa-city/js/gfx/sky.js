/** Sun, moon, sky, clouds, haze, rain, snow and the sky reflection every shiny thing shows. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, lerp, smooth, damp, rnd, pickWeighted } from '../core/g.js';
import { U } from './shading.js';
import { golden, litShare } from './daylight.js';

const LAT = (40.22 * Math.PI) / 180;
const C = (hex) => new THREE.Color(hex);

/** Sky colours by sun height (sine of the elevation): zenith, horizon, sun, ambient. Linear light. */
const KEYS = [
  { h: -0.32, z: [0.0035, 0.006, 0.016], o: [0.012, 0.016, 0.03], s: [0.19, 0.24, 0.4], a: [0.08, 0.092, 0.14] },
  { h: -0.12, z: [0.014, 0.026, 0.075], o: [0.1, 0.075, 0.09], s: [0.15, 0.17, 0.27], a: [0.085, 0.096, 0.16] },
  { h: -0.02, z: [0.05, 0.1, 0.25], o: [0.62, 0.3, 0.17], s: [0.9, 0.32, 0.12], a: [0.2, 0.2, 0.29] },
  { h: 0.08, z: [0.09, 0.2, 0.45], o: [0.85, 0.55, 0.34], s: [2.6, 1.35, 0.62], a: [0.32, 0.34, 0.44] },
  { h: 0.25, z: [0.11, 0.27, 0.62], o: [0.62, 0.68, 0.74], s: [3.5, 2.75, 1.9], a: [0.46, 0.53, 0.66] },
  { h: 0.6, z: [0.1, 0.28, 0.7], o: [0.52, 0.68, 0.86], s: [3.9, 3.45, 2.85], a: [0.54, 0.64, 0.8] },
  { h: 1, z: [0.09, 0.27, 0.7], o: [0.5, 0.67, 0.88], s: [4.1, 3.75, 3.2], a: [0.57, 0.67, 0.84] },
];

/** cloud cover, rain, snow, haze density, wind, warmth of the haze */
export const WEATHER = {
  clear: { cloud: 0.12, rain: 0, snow: 0, fog: 0.00042, wind: 0.15, dust: 0 },
  fair: { cloud: 0.42, rain: 0, snow: 0, fog: 0.00055, wind: 0.25, dust: 0 },
  overcast: { cloud: 0.94, rain: 0, snow: 0, fog: 0.0011, wind: 0.3, dust: 0 },
  drizzle: { cloud: 0.97, rain: 0.3, snow: 0, fog: 0.0019, wind: 0.25, dust: 0 },
  rain: { cloud: 1, rain: 0.75, snow: 0, fog: 0.0026, wind: 0.5, dust: 0 },
  storm: { cloud: 1, rain: 1, snow: 0, fog: 0.0032, wind: 0.95, dust: 0 },
  fog: { cloud: 0.75, rain: 0, snow: 0, fog: 0.014, wind: 0.05, dust: 0 },
  snow: { cloud: 1, rain: 0, snow: 0.8, fog: 0.0042, wind: 0.3, dust: 0 },
  /** The warm, strong south-westerly that comes over Uludağ. */
  lodos: { cloud: 0.55, rain: 0, snow: 0, fog: 0.0008, wind: 1, dust: 0.5 },
};
/** Chance of each weather by month, after the climate of Bursa. */
const CLIMATE = [
  { overcast: 5, drizzle: 3, rain: 3, snow: 3, fog: 2, fair: 3, clear: 2, lodos: 2 },
  { overcast: 5, drizzle: 3, rain: 3, snow: 2, fog: 1, fair: 4, clear: 2, lodos: 2 },
  { overcast: 4, drizzle: 3, rain: 3, fog: 1, fair: 5, clear: 3, lodos: 2 },
  { overcast: 3, drizzle: 2, rain: 3, storm: 1, fair: 7, clear: 4, lodos: 1 },
  { overcast: 2, rain: 2, storm: 1, fair: 8, clear: 7 },
  { overcast: 1, storm: 1, fair: 7, clear: 11 },
  { fair: 5, clear: 16 },
  { fair: 5, clear: 15, storm: 0.4 },
  { overcast: 1, rain: 1, fair: 7, clear: 9 },
  { overcast: 3, drizzle: 2, rain: 3, fog: 1, fair: 6, clear: 5, lodos: 2 },
  { overcast: 4, drizzle: 3, rain: 3, fog: 2, fair: 4, clear: 3, lodos: 3 },
  { overcast: 5, drizzle: 3, rain: 4, snow: 1.5, fog: 2, fair: 3, clear: 2, lodos: 3 },
];

/** What pale streets throw back up. */
const BOUNCE = new THREE.Color(0.62, 0.56, 0.48);
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();
const turn = new THREE.Matrix4(), back = new THREE.Matrix4();
const spot = new THREE.Vector3(), ahead = new THREE.Vector3();

/** Puts a light with its shadow map over the place looked at, `dist` metres away and `lead` metres before the camera. */
function place(l, dir, p, dist, lead) {
  const texel = (l.userData.size * 2) / l.shadow.mapSize.x;
  // Snap to whole texels in light space, otherwise edges crawl while walking.
  turn.lookAt(dir, ORIGIN, UP);
  back.copy(turn).invert();
  G.camera.getWorldDirection(ahead);
  spot.set(p.x + ahead.x * lead, p.y, p.z + ahead.z * lead).applyMatrix4(back);
  spot.x = Math.round(spot.x / texel) * texel;
  spot.y = Math.round(spot.y / texel) * texel;
  spot.applyMatrix4(turn);
  l.target.position.copy(spot);
  l.position.copy(spot).addScaledVector(dir, dist);
  l.target.updateMatrixWorld();
  l.updateMatrixWorld();
}

export class Sky {
  constructor() {
    this.sunColor = { value: new THREE.Color(1, 1, 1) };
    this.ambColor = { value: new THREE.Color(0.4, 0.5, 0.6) };
    this.snowLine = { value: 1900 };
    /** in-game clock: hours 0..24, calendar date, minutes of game time per second */
    this.hour = 17.2;
    this.date = new Date(Date.UTC(2024, 4, 11));
    this.speed = 1;
    this.weather = 'fair';
    this.now = { ...WEATHER.fair };
    this.wet = 0;
    this.snow = 0;
    this.next = 6;
    this.flash = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.lightDir = new THREE.Vector3(0, 1, 0);
    this.envAge = 1e9;
    this.build();
  }

  build() {
    const s = G.scene;
    s.fog = new THREE.Fog(0xffffff, 1, 5000);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.far = new THREE.DirectionalLight(0xffffff, 0);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8378, 0.35);
    for (const l of [this.sun, this.far]) {
      l.castShadow = true;
      s.add(l, l.target);
    }
    this.setShadows();
    s.add(this.hemi);
    this.uniforms = {
      ...U,
      zen: { value: C(0) }, hor: { value: C(0) }, sun: this.sunColor, amb: this.ambColor,
      disc: { value: new THREE.Vector3() }, moon: { value: new THREE.Vector3() }, cover: { value: 0.3 }, move: { value: new THREE.Vector2() },
      stars: { value: 0 }, phase: { value: 0.3 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vR; void main(){ vR = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: SKY,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), this.material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 5; // the last of the solid things (ORDER in world/stream.js): only where nothing else is
    s.add(this.dome);
    this.envScene = new THREE.Scene();
    const d2 = new THREE.Mesh(this.dome.geometry, this.material);
    d2.frustumCulled = false;
    this.envScene.add(d2);
    // The lower half of what a car reflects is street, not sky.
    this.envFloor = new THREE.Mesh(new THREE.CircleGeometry(50, 24).rotateX(-Math.PI / 2).translate(0, -1.4, 0), new THREE.MeshBasicMaterial({ fog: false }));
    this.envScene.add(this.envFloor);
    this.pmrem = new THREE.PMREMGenerator(G.renderer);
    this.fall = new Precipitation(s);
  }

  setShadows() {
    const q = G.settings.quality;
    const on = G.settings.shadows !== false && q !== 'lowest';
    const near = { low: 1024, medium: 2048, high: 2048, ultra: 4096 }[q] ?? 1024;
    const set = (l, size, map, depth) => {
      const c = l.shadow.camera;
      c.left = c.bottom = -size;
      c.right = c.top = size;
      c.near = 1;
      c.far = depth;
      c.updateProjectionMatrix();
      if (l.shadow.map && l.shadow.mapSize.x !== map) {
        l.shadow.map.dispose();
        l.shadow.map = null;
      }
      l.shadow.mapSize.set(map, map);
      l.shadow.radius = 1.9;
      l.castShadow = on;
      l.userData.size = size;
    };
    set(this.sun, q === 'low' ? 34 : 42, near, 420);
    set(this.far, q === 'ultra' ? 330 : 230, q === 'low' ? 1024 : 2048, 700);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.far.shadow.bias = -0.0016;
    this.far.shadow.normalBias = 0.35;
    this.far.shadow.autoUpdate = false;
    this.far.shadow.needsUpdate = true;
  }

  get month() {
    return this.date.getUTCMonth();
  }
  get night() {
    return U.uSky.value.x;
  }
  get isRaining() {
    return this.now.rain > 0.15;
  }
  /** "Sat 11 May 2024" */
  dateText() {
    return this.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(',', '');
  }
  setTime(hour, date) {
    this.hour = ((hour % 24) + 24) % 24;
    if (date) this.date = new Date(date);
    this.envAge = 1e9;
    this.farAge = 1e9;
  }
  setWeather(name, instant = false) {
    this.weather = name;
    this.next = rnd(3, 9);
    if (instant) {
      this.now = { ...WEATHER[name] };
      this.wet = this.now.rain > 0 ? 1 : 0;
      this.snow = this.now.snow > 0 ? 1 : 0;
      this.envAge = 1e9;
    }
    G.emit('weather', name);
  }
  /** Lets game hours pass at once (sleeping, travelling, mission skips). */
  pass(hours) {
    this.hour += hours;
    this.next -= hours;
    this.wet = Math.max(0, this.wet - hours * 0.3);
    this.snow = Math.max(0, this.snow - hours * 0.12);
    this.roll();
    this.envAge = this.farAge = 1e9;
  }
  roll() {
    while (this.hour >= 24) {
      this.hour -= 24;
      this.date = new Date(+this.date + 864e5);
      G.emit('day', this.date);
    }
  }

  update(dt) {
    if (!this.frozen) this.hour += (dt * this.speed) / 60;
    this.roll();
    if (!this.locked && (this.next -= dt / 60) < 0) {
      let w = pickWeighted(CLIMATE[this.month]);
      if (w === 'snow' && this.hour > 11 && this.hour < 16) w = 'overcast';
      this.setWeather(w);
    }
    const w = WEATHER[this.weather];
    const now = this.now;
    for (const k in now) now[k] = damp(now[k], w[k], k === 'fog' ? 0.06 : 0.045, dt);
    this.wet = clamp(this.wet + dt * (now.rain > 0.08 ? now.rain * 0.03 : -0.006 * (1 - now.cloud * 0.6)), 0, 1);
    this.snow = clamp(this.snow + dt * (now.snow > 0.1 ? now.snow * 0.012 : -0.0025), 0, 1);
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.weather === 'storm' && Math.random() < dt * 0.09) {
      this.flash = 1;
      G.emit('thunder', { delay: rnd(0.4, 4) });
    }
    this.light(dt);
    this.shadows();
    this.fall.update(dt, now);
    this.reflect(dt);
  }

  light() {
    const day = (Date.UTC(2013, this.month, this.date.getUTCDate()) - Date.UTC(2013, 0, 1)) / 864e5;
    // Summer time runs from April to October, and Bursa lies 1° west of the zone meridian.
    const dst = this.month > 2 && this.month < 10 ? 1 : 0;
    const angle = ((this.hour - 12 - dst - 0.07) / 24) * Math.PI * 2;
    const dec = -0.4092 * Math.cos((2 * Math.PI * (day + 10)) / 365);
    const sinH = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(angle);
    const east = -Math.cos(dec) * Math.sin(angle);
    const north = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(angle);
    const sun = this.sunDir.set(east, sinH, -north).normalize();
    // The moon keeps about opposite the sun, a little lower, so nights have a direction too.
    const u = this.uniforms;
    u.disc.value.copy(sun);
    u.moon.value.set(-sun.x * 0.85 + 0.2, Math.max(0.35, -sun.y * 0.8 + 0.15), -sun.z * 0.7 + 0.25).normalize();
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h < sinH) i++;
    const [a, b] = [KEYS[i], KEYS[i + 1]];
    const t = clamp((sinH - a.h) / (b.h - a.h), 0, 1);
    const mixTo = (c, k) => c.setRGB(lerp(a[k][0], b[k][0], t), lerp(a[k][1], b[k][1], t), lerp(a[k][2], b[k][2], t));
    const now = this.now;
    const grey = smooth(0.55, 1, now.cloud);
    mixTo(u.zen.value, 'z');
    mixTo(u.hor.value, 'o');
    mixTo(this.sunColor.value, 's');
    mixTo(this.ambColor.value, 'a');
    const lum = (c) => c.r * 0.25 + c.g * 0.6 + c.b * 0.15;
    const dull = (c, k, m) => {
      const l = lum(c) * m;
      c.setRGB(lerp(c.r, l * 0.97, k), lerp(c.g, l, k), lerp(c.b, l * 1.05, k));
    };
    dull(u.zen.value, grey * 0.94, lerp(1, 1.35 - now.rain * 0.7, grey));
    dull(u.hor.value, grey * 0.9, 0.82 - now.rain * 0.25);
    dull(this.ambColor.value, grey * 0.7, 1.02 - now.rain * 0.2);
    if (now.dust > 0.05) u.hor.value.lerp(new THREE.Color(0.85, 0.7, 0.5).multiplyScalar(lum(u.hor.value) * 1.2), now.dust * 0.6);
    const gold = (this.gold = golden(sinH, angle > 0, now.cloud));
    if (gold > 0.001) {
      const { value: h } = u.hor, { value: s } = this.sunColor;
      s.setRGB(s.r * lerp(1, 1.1, gold), s.g * lerp(1, 0.86, gold), s.b * lerp(1, 0.56, gold));
      const l = lum(h);
      h.setRGB(lerp(h.r, l * 1.32, gold * 0.75), lerp(h.g, l * 0.97, gold * 0.75), lerp(h.b, l * 0.66, gold * 0.75));
      this.ambColor.value.b *= lerp(1, 0.9, gold);
    }
    const cut = 1 - grey * 0.93;
    this.sunColor.value.multiplyScalar(cut);
    const night = smooth(0.06, -0.09, sinH);
    const dark = Math.max(night, smooth(0.35, 0.02, sinH + (now.rain ? -0.1 : 0)) * grey * 0.6);
    const useMoon = sinH < -0.035;
    this.lightDir.copy(useMoon ? u.moon.value : sun);
    this.lightDir.y = Math.max(this.lightDir.y, 0.09);
    this.lightDir.normalize();
    const fade = useMoon ? smooth(-0.035, -0.12, sinH) : smooth(-0.035, 0.03, sinH);
    this.sun.color.copy(this.sunColor.value);
    this.sun.intensity = fade * (1 + this.flash * 6) * (useMoon ? 0.58 : 1);
    u.stars.value = smooth(-0.05, -0.25, sinH) * (1 - now.cloud);
    u.cover.value = now.cloud;
    const wind = 0.002 + now.wind * 0.012;
    u.move.value.x += G.dt * wind;
    u.move.value.y -= G.dt * wind * 0.4;
    // Light thrown back by pale walls takes the blue out of the shade.
    const amb = this.ambColor.value;
    amb.b *= lerp(0.86, 1, night);
    this.hemi.color.copy(amb);
    this.hemi.groundColor.copy(this.ambColor.value).multiply(BOUNCE).addScalar(night * 0.02);
    this.hemi.intensity = lerp(2.3, 2.9, night) + this.flash * 3;
    U.uSunDir.value.set(this.lightDir.x, this.lightDir.y, this.lightDir.z, (useMoon ? 0.15 : 1) * (1 - grey * 0.8));
    const f = u.hor.value;
    U.uFogA.value.set(f.r * 0.93, f.g * 0.95, f.b, now.fog * (1 + 0.8 * smooth(0.25, -0.02, sinH)));
    const s = this.sunColor.value;
    U.uFogB.value.set(f.r + s.r * 0.22, f.g + s.g * 0.2, f.b + s.b * 0.16, now.fog > 0.008 ? 0.03 : 0.0075);
    U.uMood.value.set(litShare(this.hour), now.rain, gold, 0);
    U.uSky.value.set(night, this.wet, this.snow, G.time);
    U.uLamp.value.set(smooth(0.03, -0.05, sinH - grey * 0.05), dark, this.flash, now.wind);
    this.lampsOn = U.uLamp.value.x > 0.4;
    this.snowLine.value = [1000, 1050, 1350, 1700, 1980, 2420, 3000, 3000, 3000, 2350, 1750, 1250][this.month];
  }

  shadows() {
    const p = G.focus ?? G.camera.position;
    place(this.sun, this.lightDir, p, 200, this.sun.userData.size * 0.55);
    // On modest machines the sharp map is drawn every other frame: nobody sees a shadow come a sixtieth late.
    const every = ['low', 'medium'].includes(G.settings.quality);
    this.sun.shadow.autoUpdate = !every;
    if (every && G.frame % 2 === 0) this.sun.shadow.needsUpdate = true;
    this.farAge = (this.farAge ?? 1e9) + G.dt;
    const q = this.farPos;
    // The sun goes a quarter of a degree a second: two and a half seconds shift the shadow of a house by a hand or two.
    if (!q || this.farAge > 2.5 || (q.x - p.x) ** 2 + (q.z - p.z) ** 2 > 900) {
      place(this.far, this.lightDir, p, 350, 60);
      this.far.shadow.needsUpdate = true;
      this.farAge = 0;
      this.farPos = { x: p.x, z: p.z };
    }
  }

  reflect(dt) {
    this.envAge += dt;
    if (G.settings.quality === 'lowest') {
      // The last one would stand still while the day goes on.
      if (!this.env || !G.post.lowered) return;
      this.env.dispose();
      this.env = G.scene.environment = null;
      this.envAge = 1e9;
      return;
    }
    if (this.envAge < 9) return;
    this.envAge = 0;
    this.envFloor.material.color.copy(this.ambColor.value).multiplyScalar(0.3).add(C(0).copy(this.sunColor.value).multiplyScalar(0.05));
    const old = this.env;
    this.env = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100, { size: 128 });
    G.scene.environment = this.env.texture;
    G.scene.environmentIntensity = 0.55;
    old?.dispose();
  }
}

const SKY = /* glsl */ `
uniform vec3 zen, hor, sun, amb, disc, moon; uniform vec4 uFogA, uFogB, uSunDir, uSky, uLamp; uniform float cover, stars; uniform vec2 move; varying vec3 vR;
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * nz(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
/** Heaped like cauliflower: noise folded at its middle. */
float heap(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * (1. - abs(2. * nz(p) - 1.)); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .52; } return s; }
void main(){
  vec3 r = normalize(vR); float y = max(r.y, 0.);
  vec3 c = mix(hor, zen, 1. - pow(1. - y, 3.4));
  float d = max(dot(r, disc), 0.);
  float low = smoothstep(.3, -.05, disc.y);
  c += sun * (pow(d, 8.) * .035 * (1. + low * 2.) + pow(d, 90.) * .12) * step(-.12, disc.y);
  // clouds lie on a slightly curved layer
  vec2 q = r.xz / (y + .11) * .85 + move;
  float n = fbm(q * 1.35), m = heap(q * 2.6 + 11.), body = n * .74 + m * .34 - .05;
  float th = mix(.72, .2, cover), soft = mix(.1, .24, smoothstep(.6, .95, cover)); float cl = smoothstep(th, th + soft, body) * smoothstep(.0, .14, r.y);
  // Lit where it thins out towards the sun, grey underneath where it is thick.
  float lit = clamp((fbm((q + disc.xz * .1) * 1.35) - n) * -2.4 + .5 + (m - .62) * 1.1, 0., 1.);
  float thick = smoothstep(th + .05, th + .34, body);
  vec3 cc = amb * mix(1.28, .6, thick * (.55 + .45 * cover)) + sun * mix(.36, .09, thick) * lit * (1. + 3. * pow(d, 14.)) * smoothstep(-.1, .06, disc.y);
  cc += sun * (1. - smoothstep(th, th + soft * 1.6, body)) * pow(d, 9.) * .5 * step(-.05, disc.y); // its edge burns against the light
  cc += hor * .18; cc *= mix(1., .85, cover * thick);
  // At night only the town lights the clouds, from below.
  cc = mix(cc, cc * .3 + vec3(.9, .56, .3) * .03 * (.5 + .5 * exp(-y * 2.5)), uSky.x);
  // Few and faint over a lit town: round points, most of them hardly to be seen.
  vec2 sp = r.xz / (y + .35) * 170., si = floor(sp); float sh = h1(si);
  float sr = length(sp - si - .3 - .4 * vec2(h1(si + 7.), h1(si + 19.)));
  c += stars * step(.991, sh) * smoothstep(.24, .02, sr) * vec3(.85, .92, 1.) * mix(.05, .5, pow(h1(si + 3.), 5.)) * smoothstep(.1, .5, y);
  float mo = dot(r, moon); if (disc.y < .02) {
    float md = smoothstep(.99955, .99975, mo); vec3 mt = normalize(cross(moon, vec3(0., 1., 0.)));
    c += (md * vec3(1.1, 1.08, .98) * (.65 + .35 * nz(r.xy * 160.)) + pow(max(mo, 0.), 400.) * .06) * smoothstep(.02, -.1, disc.y) * (1. - smoothstep(.55, .85, cover));
  }
  c = mix(c, cc, cl * .94);
  c += sun * smoothstep(.99982, .9999, dot(r, disc)) * 9. * (1. - cl) * step(-.02, disc.y);
  // haze band, the same colour distant buildings fade to
  float g = pow(d, 6.) * uSunDir.w; vec3 hz = mix(uFogA.rgb, uFogB.rgb, g);
  c = mix(c, hz, exp(-y * mix(16., 2.2, smoothstep(.0006, .012, uFogA.w))) * mix(.75, 1., smoothstep(.0006, .008, uFogA.w)));
  c += vec3(.9, .5, .2) * .035 * uSky.x * exp(-y * 7.); // glow of the city
  c += uLamp.z * vec3(.5, .55, .7) * (.4 + cl);
  gl_FragColor = vec4(c, 1.);
}`;

/** Rain streaks and snow flakes in a box that travels with the camera; all motion happens on the GPU. */
class Precipitation {
  constructor(scene) {
    const n = 5200;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, Math.random), 4));
    this.u = { ...U, amount: { value: 0 }, snow: { value: 0 }, wind: { value: new THREE.Vector2() }, amb: G.sky?.ambColor ?? { value: C(0x888888) }, roof: { value: 1e3 }, cab: { value: 0 } };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
attribute vec4 seed; uniform vec4 uSky, uLamp; uniform float snow, cab; uniform vec2 wind; varying vec2 vU; varying float vA;
void main(){
  vec3 box = snow > .5 ? vec3(26., 13., 26.) : vec3(24., 16., 24.);
  float speed = snow > .5 ? 1.1 + seed.w * .7 : 13. + seed.w * 5.;
  vec3 w = seed.xyz * box; w.y -= uSky.w * speed; w.xz += wind * uSky.w * (snow > .5 ? .8 : 1.);
  if (snow > .5) w.xz += vec2(sin(uSky.w * 1.3 + seed.w * 40.), cos(uSky.w * 1.1 + seed.x * 40.)) * .35;
  vec3 p = mod(w - cameraPosition, box) - box * .5 + cameraPosition;
  vec3 dir = snow > .5 ? vec3(0., 1., 0.) : normalize(vec3(-wind.x, speed, -wind.y));
  vec3 toCam = normalize(cameraPosition - p); vec3 side = normalize(cross(dir, toCam));
  float d = distance(cameraPosition, p); vA = smoothstep(.6 + cab, 2.2 + cab * .5, d) * smoothstep(12.5, 8., d); vU = position.xy;
  p += side * position.x * (snow > .5 ? .014 + seed.y * .012 : .0045 + d * .0007) + dir * (position.y - .5) * (snow > .5 ? .035 : .55 + seed.y * .3);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
        fragmentShader: /* glsl */ `
uniform vec4 uFogA, uLamp, uSky; uniform float snow; varying vec2 vU; varying float vA;
void main(){
  float a = snow > .5 ? smoothstep(1., .2, length(vec2(vU.x, vU.y * 2. - 1.))) * .9 : (1. - abs(vU.x)) * smoothstep(0., .3, vU.y) * smoothstep(1., .6, vU.y) * .28;
  gl_FragColor = vec4(uFogA.rgb * (snow > .5 ? 1.5 : 1.25) + vec3(.25, .18, .09) * uLamp.x * .5 + .02, a * vA);
}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
    this.max = n;
    scene.add(this.mesh);
  }
  update(dt, now) {
    const a = Math.max(now.rain, now.snow);
    // `G.covered` is set while the camera is under a roof.
    this.mesh.visible = a > 0.04 && !G.covered;
    if (!this.mesh.visible) return;
    this.u.snow.value = now.snow > now.rain ? 1 : 0;
    // Nothing falls inside the car one sits in.
    this.u.cab.value = G.cam?.within && !G.player.vehicle?.bike ? 1 : 0;
    this.u.wind.value.set(now.wind * 4.5, -now.wind * 2);
    this.mesh.geometry.instanceCount = Math.floor(this.max * a * (G.settings.quality === 'low' ? 0.45 : 1));
  }
}
