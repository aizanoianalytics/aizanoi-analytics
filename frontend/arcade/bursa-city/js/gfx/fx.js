import * as THREE from '../vendor/three.module.min.js';
import { KNOCK } from '../veh/arcade.js';
import { G, clamp, rnd, TAU } from '../core/g.js';
import { SURF } from '../world/data.js';
import { U } from './shading.js';
import { roam } from './roaming.js';

const CAP = 1536;
const SOLIDS = 512;
const MARKS = 3072;
const BIRDS = 160;
const BINS = 32;
// Alpha kinds < 4, additive kinds >= 4.
const SMOKE = 0, DUST = 1, MIST = 2, DROP = 3;
const FIRE = 4, GLOW = 5, SPARK = 6, FLASH = 7, TRACE = 8;

const SOOT = [0.065, 0.06, 0.056];
const GREY = [0.42, 0.40, 0.38];
const TYRE = [0.64, 0.65, 0.67];
const SOIL = [0.39, 0.27, 0.16];
const GRAVEL = [0.48, 0.44, 0.37];
const GRASS = [0.34, 0.36, 0.17];
const WATER = [0.68, 0.78, 0.84];
const BLOOD = [0.24, 0.012, 0.01];
const STEAM = [0.74, 0.78, 0.82];
const ORANGE = [2.8, 0.62, 0.08];
const GOLD = [3.6, 1.65, 0.28];
const WHITE = [4.0, 2.85, 1.35];
const STEEL = [0.37, 0.43, 0.46];
const LEAVES = [[0.48, 0.12, 0.02], [0.68, 0.32, 0.04], [0.34, 0.21, 0.04], [0.24, 0.32, 0.05]];
const PAPER = [0.74, 0.73, 0.68];
const BUTTERFLY_COLS = [[0.92, 0.88, 0.72], [0.95, 0.76, 0.16], [0.88, 0.46, 0.12]];

const emitCount = (dt, rate) => Math.floor(Math.max(0, dt) * rate + Math.random());
const terrain = (s) => s === SURF.lawn || s === SURF.yard || s === SURF.pitch || s >= SURF.crop || s === 'soil' || s === 'dirt' || s === 'grass' || s === 'gravel';
const wetness = () => G.sky?.wet ?? 0;
const softGround = (s) => s === SURF.lawn || s === 'grass' ? GRASS : s === 'gravel' || s === SURF.pitch ? GRAVEL : SOIL;

function attr(g, name, n, size, instanced = false) {
  const A = instanced ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
  const a = new A(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute(name, a);
  return a;
}

function upload(a, n, offset = 0) {
  if (!n) return;
  a.clearUpdateRanges();
  a.addUpdateRange(offset * a.itemSize, n * a.itemSize);
  a.needsUpdate = true;
}

function shader(geo, name, order, vertexShader, fragmentShader, extra = {}) {
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uFogA: U.uFogA,
      uFogB: U.uFogB,
      uSunDir: U.uSunDir,
      uSky: U.uSky,
      uLamp: U.uLamp,
      uArea: U.uArea,
      uRect: U.uRect,
      uLampMap: U.uLampMap,
      uHeightMap: U.uHeightMap,
    },
    ...extra,
  });
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.renderOrder = order;
  m.frustumCulled = false;
  m.visible = false;
  G.scene.add(m);
  return m;
}

function sprites(add) {
  const quad = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry().copy(quad);
  quad.dispose();
  g.instanceCount = 0;
  return {
    at: attr(g, 'loc', CAP, 4, true),
    shape: attr(g, 'shape', CAP, 4, true),
    color: attr(g, 'tint', CAP, 4, true),
    aux: attr(g, 'aux', CAP, 4, true),
    mesh: shader(g, add ? 'fx: light and sparks' : 'fx: smoke and spray', add ? 10 : 8, SPRITE_V, SPRITE_F, {
      defines: add ? { ADD: 1 } : {},
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
    n: 0,
  };
}

function buildBirdGeometry() {
  // Compact winged silhouette: body + tail + two flapping wings tagged via vertex attribute `wing`.
  const pos = [
    // Body diamond (top/bottom)
    0, 0.04, 0.34,  -0.11, 0, -0.02,  0.11, 0, -0.02,
    0, 0.04, 0.34,   0.11, 0, -0.02,  0, -0.05, -0.02,
    0, 0.04, 0.34,   0, -0.05, -0.02, -0.11, 0, -0.02,
    0, 0.02, -0.44,  0.11, 0, -0.02, -0.11, 0, -0.02,
    0, 0.02, -0.44,  0, -0.05, -0.02, 0.11, 0, -0.02,
    0, 0.02, -0.44, -0.11, 0, -0.02,  0, -0.05, -0.02,
    // Tail fan
    -0.16, 0.01, -0.46,  0.16, 0.01, -0.46,  0, 0.01, -0.14,
    // Left wing (inner + tip)
    -0.08, 0.02, 0.12,  -0.54, 0.03, 0.04,  -0.08, 0.02, -0.14,
    -0.54, 0.03, 0.04,  -1.0, 0.01, -0.12,  -0.08, 0.02, -0.14,
    // Right wing (inner + tip)
    0.08, 0.02, 0.12,   0.08, 0.02, -0.14,  0.54, 0.03, 0.04,
    0.54, 0.03, 0.04,   0.08, 0.02, -0.14,  1.0, 0.01, -0.12,
  ];
  const count = pos.length / 3;
  const wing = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3];
    wing[i] = Math.abs(x) > 0.2 ? Math.sign(x) * Math.min(1, Math.abs(x)) : 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('wing', new THREE.BufferAttribute(wing, 1));
  g.computeVertexNormals();
  return g;
}

function state() {
  return {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    age: 0, life: 0, ground: 0, size: 0, end: 0,
    angle: 0, spin: 0, kind: 0, alpha: 0, stretch: 1,
    drag: 0, gravity: 0, seed: 0, color: GREY,
    tx: 0, ty: 0, tz: 0,
  };
}

export class Fx {
  constructor() {
    this.clock = 0;
    this.cost = 0;
    this.alpha = sprites(false);
    this.add = sprites(true);
    this.particles = Array.from({ length: CAP }, state);
    this.particle = 0;
    this.bins = new Int16Array(BINS);
    this.next = new Int16Array(CAP);

    const g = new THREE.BufferGeometry();
    this.markPos = attr(g, 'position', MARKS * 6, 3);
    this.markUv = attr(g, 'uv', MARKS * 6, 2);
    this.markTime = attr(g, 'timing', MARKS * 6, 4);
    this.markClock = { value: 0 };
    this.marks = shader(g, 'fx: road marks', 3, MARK_V, MARK_F, {
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    this.marks.material.uniforms.clock = this.markClock;
    this.mark = 0;
    this.markCount = 0;
    this.markEnd = 0;
    this.markDirtyMin = MARKS;
    this.markDirtyMax = -1;

    const box = new THREE.BoxGeometry();
    this.solids = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.14 }), SOLIDS);
    this.solids.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SOLIDS * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.solids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.solids.receiveShadow = true;
    this.solids.frustumCulled = false;
    this.solids.count = 0;
    this.solids.name = 'fx: debris and props';
    G.scene.add(this.solids);

    const birdBase = buildBirdGeometry();
    const birdGeo = new THREE.InstancedBufferGeometry().copy(birdBase);
    birdBase.dispose();
    birdGeo.instanceCount = 0;
    this.birdPos = attr(birdGeo, 'bPos', BIRDS, 4, true); // x, y, z, scale
    this.birdDir = attr(birdGeo, 'bDir', BIRDS, 4, true); // heading, pitch, flapAmp, flapPhase
    this.birdCol = attr(birdGeo, 'bCol', BIRDS, 3, true);
    this.birds = shader(birdGeo, 'fx: birds and butterflies', 7, BIRD_V, BIRD_F, {
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    this.birdCount = 0;

    this.bits = Array.from({ length: 256 }, () => ({
      ...state(),
      sx: 0, sy: 0, sz: 0, ax: 0, ay: 0, az: 0, wx: 0, wy: 0, wz: 0,
      rest: false, floor: 0, parts: null, lamp: false, hydrant: false,
      wait: 0, halfRest: 0.05, lieFlat: false,
    }));
    this.bit = 0;
    this.propBit = 224;
    this.solidCount = 0;

    this.at = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.view = new THREE.Vector3();
    this.matrix = new THREE.Matrix4();
    this.root = new THREE.Matrix4();
    this.rot = new THREE.Euler();
    this.q = new THREE.Quaternion();
    this.pos = new THREE.Vector3();
    this.size = new THREE.Vector3();
    this.color = new THREE.Color();
    this.tracks = new WeakMap();
    this.flocks = [];
    this.butterflies = [];
    this.windClock = 0;

    G.on('crash', (e) => this.crash(e));
    G.on('smash', (e) => this.smash(e));
    G.on('explosion', ({ at, size, radius }) => this.explosion(at, size ?? clamp((radius ?? 8) / 8, 0.35, 3)));
    G.on('shot', ({ at, by, weapon, dir }) => {
      // Combat supplies its own directional flash and shell for weapon-tagged shots.
      if (!weapon && at) {
        const h = by?.heading ?? 0;
        this.muzzle(at, dir ?? this.dir.set(Math.sin(h), 0, Math.cos(h)));
      }
    });
  }

  near(at, range = 160) {
    const p = G.camera?.position;
    return !p || (at.x - p.x) ** 2 + (at.z - p.z) ** 2 + ((at.y ?? p.y) - p.y) ** 2 < range * range;
  }

  particleAt(at, kind, color, life, size, end, alpha, vx, vy, vz, drag = 0, gravity = 0, stretch = 1, ground = -1e4) {
    const p = this.particles[this.particle];
    this.particle = (this.particle + 1) % CAP;
    p.x = at.x;
    p.y = at.y ?? G.world.height(p.x, at.z);
    p.z = at.z;
    p.kind = kind;
    p.age = 0;
    p.life = life;
    this.alive = Math.max(this.alive ?? 0, this.clock + life);
    p.size = size;
    p.end = end;
    p.alpha = alpha;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.drag = drag;
    p.gravity = gravity;
    p.stretch = stretch;
    p.ground = ground;
    p.color = color;
    p.angle = rnd(-Math.PI, Math.PI);
    p.spin = rnd(-0.9, 0.9);
    p.seed = Math.random() * 83;
    return p;
  }

  smoke(at, strength = 0.5, dt = 1 / 60) {
    if (!this.near(at) || strength <= 0) return;
    this.plume(at, strength, dt);
  }

  plume(at, strength, dt) {
    const ground = G.world.height(at.x, at.z, at.y);
    const wind = G.sky?.weather === 'lodos' ? 1.6 : 0.32;
    for (let i = emitCount(dt, 10 + strength * 17); i > 0; i--) {
      const dark = strength > 0.52 && Math.random() < strength * 0.9;
      const p = this.particleAt(
        at, SMOKE, dark ? SOOT : GREY,
        rnd(2.6, 5.2), rnd(0.24, 0.44), rnd(0.95, 1.85) * (0.7 + strength * 0.85),
        0.42 + strength * 0.28,
        rnd(-0.34, 0.34) + wind, rnd(0.75, 1.75), rnd(-0.34, 0.34) - wind * 0.45,
        0.11, 0.14, rnd(1.02, 1.32), ground,
      );
      p.x += rnd(-0.24, 0.24);
      p.z += rnd(-0.24, 0.24);
    }
  }

  fire(at, size = 1, dt = 1 / 60) {
    if (size <= 0 || !this.near(at, 200)) return;
    const ground = G.world.height(at.x, at.z, at.y);
    const rain = G.sky?.isRaining ? 0.82 : 1;
    for (let i = emitCount(dt, (28 + size * 18) * rain); i > 0; i--) {
      const inner = Math.random() < 0.34;
      const p = this.particleAt(
        at, FIRE, inner ? GOLD : ORANGE,
        rnd(0.32, 0.72), size * rnd(0.22, 0.42), size * rnd(0.34, 0.76),
        rnd(0.45, 0.78),
        rnd(-0.32, 0.32) * size, rnd(1.4, 3.1) * Math.sqrt(size), rnd(-0.32, 0.32) * size,
        0.55, 0.45, rnd(1.4, 2.2), ground,
      );
      p.x += rnd(-0.45, 0.45) * size;
      p.z += rnd(-0.45, 0.45) * size;
      p.angle *= 0.08;
      p.spin *= 0.35;
    }
    if (Math.random() < dt * 22) {
      this.particleAt(at, GLOW, ORANGE, 0.16, size * 1.35, size * 1.7, 0.16, 0, 0.35, 0, 0, 0, 0.85, ground);
    }
    if (Math.random() < dt * (7 + size * 8)) this.embers(at, size, 1, 1);
    this.at.set(at.x, (at.y ?? ground) + size * 0.75, at.z);
    this.plume(this.at, clamp(0.62 + size * 0.3, 0, 1), dt * 0.78);
  }

  embers(at, size, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, TAU);
      const v = rnd(0.35, 2.5) * size * speed;
      this.particleAt(
        at, SPARK, i % 3 ? ORANGE : GOLD,
        rnd(0.48, 1.35), rnd(0.02, 0.044) * Math.sqrt(size), 0.01, rnd(0.55, 0.92),
        Math.sin(a) * v, rnd(1.4, 5.1) * size * speed, Math.cos(a) * v,
        1.2, -1.6, rnd(1.6, 3.4),
      );
    }
  }

  sparks(at, dir, n = 10) {
    if (!this.near(at)) return;
    const x = dir?.x ?? 0;
    const y = dir?.y ?? 0;
    const z = dir?.z ?? 0;
    const ground = G.world.height(at.x, at.z, at.y);
    for (let i = 0; i < Math.min(72, n); i++) {
      const v = rnd(2.0, 8.6);
      this.particleAt(
        at, SPARK, i % 4 ? GOLD : WHITE,
        rnd(0.18, 0.68), rnd(0.022, 0.04), 0.008, 0.92,
        x * v + rnd(-4.2, 4.2), y * v + rnd(1.2, 6.2), z * v + rnd(-4.2, 4.2),
        0.95, -13.5, rnd(2.5, 5.5), ground,
      );
    }
  }

  dust(at, surfaceName, power = 1) {
    if (!this.near(at) || power <= 0) return;
    const w = wetness();
    if (surfaceName === 'water' || (w > 0.5 && !terrain(surfaceName))) return this.splash(at, power);
    const color = terrain(surfaceName) ? softGround(surfaceName) : GRAVEL;
    const floor = G.world.height(at.x, at.z, at.y);
    this.at.set(at.x, Math.max(at.y ?? floor, floor + 0.05), at.z);
    const n = Math.ceil(clamp(power, 0.15, 3) * 5);
    for (let i = 0; i < n; i++) {
      this.particleAt(
        this.at, DUST, color,
        rnd(0.55, 1.8), rnd(0.14, 0.28) * Math.sqrt(power), rnd(0.45, 0.95) * Math.sqrt(power),
        0.54 * (1 - w * 0.7),
        rnd(-1.7, 1.7), rnd(0.28, 1.28), rnd(-1.7, 1.7),
        1.35, -0.16, 0.95, floor,
      );
    }
    if (color === GRASS || color === GRAVEL) {
      for (let i = 0; i < n * 0.5; i++) {
        this.fragment(color === GRASS ? 'grass' : 'gravel', this.at, rnd(-2.2, 2.2), rnd(0.9, 2.5), rnd(-2.2, 2.2));
      }
    }
    if (w > 0.25) this.splash(at, power * w * 0.55);
  }

  splash(at, power = 1) {
    if (!this.near(at) || power <= 0) return;
    const ground = G.world.height(at.x, at.z, at.y);
    const k = Math.sqrt(clamp(power, 0.1, 4));
    this.at.set(at.x, Math.max(at.y ?? ground, ground + 0.04), at.z);
    for (let i = Math.ceil(k * 10); i > 0; i--) {
      const a = rnd(0, TAU);
      const v = rnd(0.6, 3.8) * k;
      const drop = i % 3 !== 0;
      this.particleAt(
        this.at, drop ? DROP : MIST, WATER,
        drop ? rnd(0.2, 0.58) : rnd(0.35, 0.75),
        (drop ? rnd(0.015, 0.032) : rnd(0.14, 0.3)) * k,
        (drop ? 0.014 : 0.52) * k,
        drop ? 0.78 : 0.34,
        Math.sin(a) * v, rnd(0.9, 3.9) * k, Math.cos(a) * v,
        1.1, drop ? -12 : -2.4, drop ? 3.8 : 0.9, ground,
      );
    }
  }

  puff(at) {
    if (!this.near(at)) return;
    const h = G.world.height(at.x, at.z, at.y);
    for (let i = 0; i < 3; i++) {
      this.particleAt(at, SMOKE, GREY, rnd(0.4, 0.92), 0.14, rnd(0.28, 0.48), 0.38, rnd(-0.3, 0.3), rnd(0.26, 0.82), rnd(-0.3, 0.3), 0.9, 0.1, 1, h);
    }
  }

  // Only with "Show blood" on in the options: a few dark drops, no more
  blood(at, dir) {
    const h = G.world.height(at.x, at.z, at.y);
    for (let i = 0; i < 7; i++) {
      const v = rnd(0.4, 1.8);
      this.particleAt(
        at, DROP, BLOOD, rnd(0.25, 0.55), rnd(0.012, 0.026), 0.01, 0.85,
        (dir?.x ?? 0) * v + rnd(-0.7, 0.7), rnd(0.2, 1.4), (dir?.z ?? 0) * v + rnd(-0.7, 0.7), 1.1, -11, 3, h,
      );
    }
  }

  muzzle(at, dir) {
    if (!this.near(at, 230)) return;
    const p = this.particleAt(at, FLASH, WHITE, 0.07, 0.42, 0.24, 1.2, (dir?.x ?? 0) * 3.2, (dir?.y ?? 0) * 3.2, (dir?.z ?? 0) * 3.2, 0, 0, 1.2);
    p.angle = 0;
    this.particleAt(at, GLOW, ORANGE, 0.1, 0.78, 0.95, 0.48, 0, 0, 0);
    this.puff(at);
  }

  /** A little flame at the exhaust of the sporty ones as the throttle shuts: `v.pops` of them, one after the other. */
  backfire(v, dt) {
    if (!/^(shaheen|bavyer|civik|motor)$/.test(v.id)) return void (v.pops = 0);
    if ((v.popIn = (v.popIn ?? 0.06) - dt) > 0) return;
    v.pops--;
    v.popIn = rnd(0.07, 0.16);
    const at = v.look.model.at.exhaust;
    v.point(at?.x ?? -v.width * 0.3, at?.y ?? 0.24, (at?.z ?? -v.length * 0.49) - 0.08, this.at);
    const s = -Math.sin(v.heading) * 2, c = -Math.cos(v.heading) * 2;
    this.particleAt(this.at, FLASH, ORANGE, 0.07, 0.17, 0.09, 1, v.vx + s, 0.1, v.vz + c);
    this.particleAt(this.at, GLOW, ORANGE, 0.09, 0.36, 0.44, 0.36, v.vx + s, 0.1, v.vz + c);
  }

  /** The flash of a speed camera: white, for a blink. */
  flashlight(at) {
    this.particleAt(at, FLASH, WHITE, 0.12, 0.9, 1.5, 1.2, 0, 0, 0);
    this.particleAt(at, GLOW, WHITE, 0.24, 2.2, 3.4, 0.7, 0, 0, 0);
  }

  tracer(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.1 || (!this.near(from, 260) && !this.near(to, 260))) return;
    const span = Math.min(d, 36) / d;
    const p = this.particleAt(from, TRACE, GOLD, rnd(0.06, 0.1), 0.022, 0.008, 0.92, 0, 0, 0);
    p.x += dx * 0.02;
    p.y += dy * 0.02;
    p.z += dz * 0.02;
    p.tx = p.x + dx * span;
    p.ty = p.y + dy * span;
    p.tz = p.z + dz * span;
  }

  impact(at, normal, surfaceName) {
    if (!this.near(at)) return;
    if (typeof normal === 'string' || typeof normal === 'number') {
      const s = normal;
      const ray = surfaceName;
      normal = ray && typeof ray === 'object' ? this.dir.set(-ray.x, -ray.y, -ray.z) : null;
      surfaceName = s;
    }
    if (surfaceName === 'glass') this.glass(at, normal);
    else if (surfaceName === 'water') this.splash(at, 0.48);
    else if (
      surfaceName === 'metal' || surfaceName === 'car' || surfaceName === 'body' ||
      surfaceName === 'engine' || surfaceName === 'tank' || surfaceName === 'rail' || surfaceName === SURF.rail
    ) this.sparks(at, normal, 10);
    else if (surfaceName === 'tyre' || surfaceName === 'ped' || surfaceName === 'person' || surfaceName === 'head' || surfaceName === 'torso' || surfaceName === 'legs') {
      this.puff(at);
      if (surfaceName !== 'tyre' && G.settings.blood) this.blood(at, normal);
    }
    else {
      this.dust(at, surfaceName === 'wall' ? 'gravel' : surfaceName, 0.5);
      if (surfaceName === 'wall') this.sparks(at, normal, 3);
    }
  }

  explosion(at, size = 1) {
    if (!this.near(at, 350) || size <= 0) return;
    const floor = G.world.height(at.x, at.z, at.y);
    const power = Math.sqrt(size);
    this.particleAt(at, FLASH, WHITE, 0.30, 1.55 * size, 3.2 * size, 1.15, 0, 1.5, 0, 0, 0, 1, floor);
    this.particleAt(at, GLOW, ORANGE, 0.45, 2.5 * size, 4.4 * size, 0.28, 0, 1.2, 0, 0, 0, 0.85, floor);
    for (let i = 0; i < 32; i++) {
      const a = rnd(0, TAU);
      const v = rnd(1.0, 6.4) * power;
      const p = this.particleAt(
        at, FIRE, i % 3 ? ORANGE : GOLD,
        rnd(0.52, 1.48), rnd(0.5, 1.02) * size, rnd(0.75, 1.65) * size, rnd(0.48, 0.92),
        Math.sin(a) * v, rnd(0.4, 4.8) * power, Math.cos(a) * v,
        1.75, 0.38, rnd(1.0, 1.55), floor,
      );
      p.x += rnd(-0.75, 0.75) * size;
      p.z += rnd(-0.75, 0.75) * size;
    }
    for (let i = 0; i < 30; i++) {
      const a = rnd(0, TAU);
      const v = rnd(0.5, 5.0) * power;
      const p = this.particleAt(
        at, SMOKE, i % 5 ? SOOT : GREY,
        rnd(3.6, 8.6), rnd(0.58, 1.2) * size, rnd(1.6, 3.6) * size, rnd(0.58, 0.84),
        Math.sin(a) * v + 0.35, rnd(0.85, 4.1) * power, Math.cos(a) * v - 0.15,
        rnd(0.35, 0.8), 0.18, rnd(1.02, 1.45), floor,
      );
      p.age = -rnd(0.14, 0.85);
    }
    this.embers(at, size, 52, 2.4);
    for (let i = 0; i < 14; i++) {
      this.fragment('shrapnel', at, rnd(-6.5, 6.5) * power, rnd(2.2, 9.2) * power, rnd(-6.5, 6.5) * power);
    }
    this.at.set(at.x, floor + 0.12, at.z);
    this.dust(this.at, G.world.surface(at.x, at.z), 2.8 * size);
    this.scorch(at.x, floor, at.z, 3.1 * size);
  }

  glass(at, dir) {
    if (!this.near(at)) return;
    for (let i = 0; i < 16; i++) {
      this.fragment('glass', at, (dir?.x ?? 0) * 3 + rnd(-3.5, 3.5), (dir?.y ?? 0) * 2 + rnd(0.6, 3.5), (dir?.z ?? 0) * 3 + rnd(-3.5, 3.5));
    }
  }

  shell(at, dir) {
    const x = dir?.x ?? 0;
    const z = dir?.z ?? 1;
    this.debris('shell', at, this.dir.set(z * 2.4 - x * 0.8, rnd(1.25, 2.1), -x * 2.4 - z * 0.8));
  }

  debris(kind, at, vel) {
    if (this.near(at)) this.fragment(kind, at, vel?.x ?? rnd(-1, 1), vel?.y ?? rnd(0.8, 2), vel?.z ?? rnd(-1, 1));
  }

  fragment(kind, at, vx, vy, vz, heading = 0, paint = null) {
    const prop = FURNITURE[kind] ?? null;
    const info = FRAGMENTS[kind] ?? FRAGMENTS.shrapnel;
    let i = this.bit;
    // Keep knocked-over street furniture in a reserved ring so glass/leaf bursts never evict it.
    if (prop) {
      i = this.propBit;
      this.propBit = 224 + ((i + 1 - 224) % 32);
    } else {
      this.bit = (i + 1) % 224;
    }
    const p = this.bits[i];
    p.x = at.x;
    p.z = at.z;
    p.floor = G.world.height(p.x, p.z, at.y);
    p.y = at.y ?? p.floor;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = prop ? 64 : info[4] * rnd(0.75, 1.25);
    const k = prop ? 1 : rnd(0.65, 1.35);
    p.sx = info[0] * k;
    p.sy = info[1] * k;
    p.sz = info[2] * k;
    p.color = paint ?? (kind === 'leaf' ? LEAVES[Math.floor(Math.random() * LEAVES.length)] : info[3]);
    p.ax = prop ? 0.12 : rnd(-2, 2);
    p.ay = prop ? heading : rnd(-Math.PI, Math.PI);
    p.az = 0;
    const spin = prop ? 3.5 : 13;
    p.wx = rnd(-spin, spin);
    p.wy = rnd(-spin, spin);
    p.wz = rnd(-spin, spin);
    p.parts = prop ? prop.parts : null;
    p.halfRest = prop ? prop.rest : p.sy * 0.5;
    p.lieFlat = !!(prop && prop.tall);
    if (prop) {
      p.y = Math.max(p.floor, p.y) + prop.cy;
      p.wx = vx * Math.sin(heading) * 0.42 + vz * Math.cos(heading) * 0.42 + rnd(-0.8, 0.8);
      p.wz = -vx * Math.cos(heading) * 0.42 + vz * Math.sin(heading) * 0.42 + rnd(-0.8, 0.8);
    }
    p.rest = false;
    p.lamp = kind === 'lamp' || kind === 'light' || kind === 'signal' || kind === 'transformer';
    p.hydrant = kind === 'hydrant';
    p.wait = rnd(0.08, 0.28);
    p.seed = rnd(0, TAU);
    p.kind = kind;
    return p;
  }

  crash({ vehicle, power = 0.25, at, landing }) {
    if (!at || !this.near(at) || power < 0.13) return;
    const x = vehicle?.vx ?? 0;
    const z = vehicle?.vz ?? 0;
    const v = Math.hypot(x, z) || 1;
    this.dir.set(x / v, 0.3, z / v);
    const s = G.world.surface(at.x, at.z);
    if (landing || terrain(s) || wetness() > 0.72) this.dust(at, s, 0.45 + power * 1.15);
    if (!landing || power > 0.65) this.sparks(at, this.dir, Math.ceil(power * 20));
    if (power > 0.7 && vehicle?.broken) this.glass(at, this.dir);
  }

  smash({ ref, at, vx = 0, vz = 0, handle }) {
    if (!at || !this.near(at, 190)) return;
    const kind = FURNITURE[ref] ? ref : KNOCK[ref]?.[0] ?? 'post';
    const m = handle?.t?.m;
    const idx = (handle?.i ?? 0) * 16;
    const heading = m && (m[idx] || m[idx + 2]) ? Math.atan2(-m[idx + 2], m[idx]) : Math.atan2(vx, vz);
    const power = clamp(Math.hypot(vx, vz) * 0.13, 0.8, 4.2);
    const p = this.fragment(kind, at, vx * 0.34 + rnd(-0.6, 0.6), 1.3 + power * 0.65, vz * 0.34 + rnd(-0.6, 0.6), heading);
    const shard = ref === 'bush' ? 'leaf' : kind === 'bench' || kind === 'table' ? 'wood' : 'shrapnel';
    const count = ref === 'bush' ? 14 : Math.floor(6 + power * 2);
    for (let i = 0; i < count; i++) {
      this.at.set(at.x + rnd(-0.3, 0.3), p.floor + rnd(0.25, 0.9), at.z + rnd(-0.3, 0.3));
      this.fragment(shard, this.at, vx * 0.22 + rnd(-2.2, 2.2), rnd(0.9, 2.8) + power * 0.8, vz * 0.22 + rnd(-2.2, 2.2));
    }
    if (p.lamp) this.sparks(this.at.set(p.x, p.floor + 2.4, p.z), this.dir.set(0, 0.2, 0), 28);
    if (ref === 'hydrant') this.splash(this.at.set(p.x, p.floor + 0.3, p.z), 3.0);
    else this.dust(at, G.world.surface(at.x, at.z), 0.55 + power * 0.15);
  }

  decal(x, z, xx, zz, ax, az, bx, bz, y, u0, u1, v0, v1, strength, type, life) {
    const world = G.world;
    const slot = this.mark;
    const i = slot * 6;
    this.mark = (slot + 1) % MARKS;
    this.markCount = Math.min(this.markCount + 1, MARKS);
    this.markDirtyMin = Math.min(this.markDirtyMin, slot);
    this.markDirtyMax = Math.max(this.markDirtyMax, slot);
    const end = this.clock + life;
    this.markEnd = Math.max(this.markEnd, end);
    const ay = world.height(x, z, y) + 0.018;
    const by = world.height(xx, zz, y) + 0.018;
    const cy = world.height(ax, az, y) + 0.018;
    const dy = world.height(bx, bz, y) + 0.018;
    this.markPos.setXYZ(i, x, ay, z);
    this.markPos.setXYZ(i + 1, ax, cy, az);
    this.markPos.setXYZ(i + 2, xx, by, zz);
    this.markPos.setXYZ(i + 3, xx, by, zz);
    this.markPos.setXYZ(i + 4, ax, cy, az);
    this.markPos.setXYZ(i + 5, bx, dy, bz);
    this.markUv.setXY(i, u0, v0);
    this.markUv.setXY(i + 1, u0, v1);
    this.markUv.setXY(i + 2, u1, v0);
    this.markUv.setXY(i + 3, u1, v0);
    this.markUv.setXY(i + 4, u0, v1);
    this.markUv.setXY(i + 5, u1, v1);
    const fadeWindow = type === 2 ? 60 : 22;
    for (let j = i; j < i + 6; j++) this.markTime.setXYZW(j, strength, end, type, fadeWindow);
  }

  scorch(x, y, z, radius) {
    const n = 4;
    const d = (radius * 2) / n;
    for (let j = 0; j < n; j++) {
      const z0 = z - radius + j * d;
      for (let i = 0; i < n; i++) {
        const x0 = x - radius + i * d;
        this.decal(x0, z0, x0 + d, z0, x0, z0 + d, x0 + d, z0 + d, y, i / n, (i + 1) / n, j / n, (j + 1) / n, 0.92, 2, 190);
      }
    }
  }

  wheels(dt, eye) {
    const list = G.vehicles?.list;
    if (!list) return;
    const wet = wetness();
    const month = G.sky?.date?.getUTCMonth?.() ?? 5;
    const cold = G.sky?.weather === 'snow' || month <= 2 || month >= 10;
    const world = G.world;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (v.exploded || v.spec.class === 'rail' || !v.wheels?.length) continue;
      const p = v.pos;
      const d2 = (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
      if (d2 > 14400) continue;
      const speed = Math.abs(v.speed);
      const slide = v.slip ?? 0;
      const spin = slide > 0.24 && (speed > 1.8 || (v.control?.throttle ?? 0) > 0.3);
      const move = speed > 2.5 && (wet > 0.25 || terrain(v.surface));
      const exhaust = cold && v.engine?.on && d2 < 4200 && v.spec.engine !== 'none';
      let t = this.tracks.get(v);
      if (!t) {
        if (!spin && !move && !exhaust) continue;
        t = { time: -1, wheel: Array.from({ length: v.wheels.length }, () => ({ x: 0, z: 0, ex: 0, ez: 0, side: 0 })) };
        this.tracks.set(v, t);
      }
      if (exhaust && Math.random() < dt * (2.5 + (v.engine.load || 0) * 10)) {
        const at = v.look.model.at.exhaust;
        v.point(at?.x ?? -v.width * 0.3, at?.y ?? 0.22, at?.z ?? -v.length * 0.49, this.at);
        const h = v.heading;
        this.particleAt(
          this.at, MIST, STEAM, rnd(0.5, 0.95), 0.085, rnd(0.24, 0.44), 0.34,
          -Math.sin(h) * 1.15, rnd(0.18, 0.42), -Math.cos(h) * 1.15, 1.05, 0.48, 0.85, p.y,
        );
      }
      if (!v.onGround || !(spin || move)) {
        t.time = -1;
        continue;
      }
      const fresh = this.clock - t.time > 0.18;
      t.time = this.clock;
      const s = Math.sin(v.heading);
      const c = Math.cos(v.heading);
      const halfW = v.bike ? 0.055 : clamp((v.spec.wheelWidth ?? 0.2) * 0.58, 0.09, 0.17);
      for (let j = 0; j < v.wheels.length; j++) {
        const wheel = v.wheels[j];
        const x = p.x + c * wheel.at.x + s * wheel.at.z;
        const z = p.z - s * wheel.at.x + c * wheel.at.z;
        const a = t.wheel[j];
        const dx = x - a.x;
        const dz = z - a.z;
        const dd = dx * dx + dz * dz;
        const surface = world.surface(x, z);
        const earth = terrain(surface);
        if (fresh || !spin || dd > 14 || !a.side) {
          a.x = x;
          a.z = z;
          a.side = spin ? 1 : 0;
          a.ex = c * halfW;
          a.ez = -s * halfW;
        } else if (dd > 0.12) {
          const dist = Math.sqrt(dd);
          const w = halfW / dist;
          let ex = dz * w;
          let ez = -dx * w;
          if (ex * a.ex + ez * a.ez < 0) {
            ex = -ex;
            ez = -ez;
          }
          const alpha = clamp(slide * 1.25, 0.28, 0.94) * (1 - wet * 0.38);
          this.decal(
            a.x + a.ex, a.z + a.ez, a.x - a.ex, a.z - a.ez,
            x + ex, z + ez, x - ex, z - ez,
            p.y, 0, 1, a.side, a.side + dist, alpha, earth ? 1 : 0, earth ? 38 : 96,
          );
          a.x = x;
          a.z = z;
          a.ex = ex;
          a.ez = ez;
          a.side = (a.side + dist) % 137 || 1;
        }
        const burn = v.arc?.burn > 0.1 && v.mine;
        if (burn ? !!wheel.front === v.rear : wheel.front && !v.bike && slide < 0.5) continue;
        const rate = wet > 0.25 ? Math.min(24, speed * 1.1) * wet : earth ? Math.min(18, speed * 0.95) : spin ? slide * (burn ? 40 : 24) : 0;
        if (Math.random() >= dt * rate) continue;
        const h = world.height(x, z, p.y);
        const rear = speed > 1 ? Math.sign(v.speed) : 1;
        this.at.set(x - s * 0.18 * rear, h + 0.1, z - c * 0.18 * rear);
        const vx = -s * rear * (0.55 + speed * 0.1) + rnd(-0.55, 0.55);
        const vz = -c * rear * (0.55 + speed * 0.1) + rnd(-0.55, 0.55);
        if (wet > 0.25) {
          this.particleAt(this.at, MIST, WATER, rnd(0.35, 0.8), 0.18, rnd(0.48, 0.9), 0.28 + wet * 0.14, vx * 1.7, rnd(0.6, 1.45), vz * 1.7, 0.8, -1.2, 0.78, h);
          if (speed > 6) this.particleAt(this.at, DROP, WATER, rnd(0.2, 0.38), 0.02, 0.014, 0.65, vx * 2.2, rnd(1.3, 2.5), vz * 2.2, 0.45, -11.5, 4.2, h);
        } else if (earth) {
          this.particleAt(this.at, DUST, softGround(surface), rnd(0.75, 1.6), 0.18, rnd(0.62, 1.05), 0.48, vx, rnd(0.5, 0.95), vz, 0.52, 0.04, 0.84, h);
          if (Math.random() < 0.28) this.fragment(surface === SURF.lawn ? 'grass' : 'gravel', this.at, vx * 1.5, rnd(0.7, 1.6), vz * 1.5);
        } else if (spin) {
          this.particleAt(this.at, SMOKE, TYRE, rnd(0.9, 1.9), 0.2, rnd(0.62, 1.15), 0.54 * (1 - wet * 0.6), vx, rnd(0.52, 1.18), vz, 0.64, 0.22, 0.9, h);
        }
      }
    }
  }

  update(dt) {
    if (dt <= 0) return;
    this.clock += dt;
    const t0 = performance.now();
    const eye = G.camera.position;
    this.view.setFromMatrixColumn(G.camera.matrixWorld, 2);
    this.alpha.n = this.add.n = 0;
    this.solidCount = 0;
    this.birdCount = 0;
    this.bins.fill(-1);

    this.wheels(dt, eye);
    this.stepParticles(dt, eye);
    this.stepBits(dt);
    this.wildlife(dt, eye);
    this.wind(dt, eye);

    this.marks.material.uniforms.clock.value = this.clock;
    const count = this.markCount;
    this.marks.visible = count > 0 && this.clock < this.markEnd;
    this.marks.geometry.setDrawRange(0, count * 6);
    if (this.markDirtyMax >= this.markDirtyMin) {
      const start = this.markDirtyMin * 6;
      const len = (this.markDirtyMax - this.markDirtyMin + 1) * 6;
      upload(this.markPos, len, start);
      upload(this.markUv, len, start);
      upload(this.markTime, len, start);
      this.markDirtyMin = MARKS;
      this.markDirtyMax = -1;
    }

    for (const layer of [this.alpha, this.add]) {
      layer.mesh.visible = layer.n > 0;
      layer.mesh.geometry.instanceCount = layer.n;
      if (layer.n) {
        upload(layer.at, layer.n);
        upload(layer.shape, layer.n);
        upload(layer.color, layer.n);
        upload(layer.aux, layer.n);
      }
    }

    this.solids.count = this.solidCount;
    this.solids.visible = this.solidCount > 0;
    if (this.solidCount) {
      upload(this.solids.instanceMatrix, this.solidCount);
      upload(this.solids.instanceColor, this.solidCount);
    }

    this.birds.visible = this.birdCount > 0;
    this.birds.geometry.instanceCount = this.birdCount;
    if (this.birdCount) {
      upload(this.birdPos, this.birdCount);
      upload(this.birdDir, this.birdCount);
      upload(this.birdCol, this.birdCount);
    }
    this.cost = performance.now() - t0;
  }

  writeSprite(layer, p, u) {
    const n = layer.n;
    if (n >= CAP) return;
    layer.n++;
    let sx, sy, sz, ax, ay, az, size, fade, stretch, spin;
    if (p.kind === TRACE) {
      sx = p.x;
      sy = p.y;
      sz = p.z;
      ax = p.tx;
      ay = p.ty;
      az = p.tz;
      size = p.size;
      fade = 1 - u;
      stretch = 0;
      spin = 0;
    } else {
      size = p.size + (p.end - p.size) * u;
      fade = p.alpha * (u < 0.12 ? u / 0.12 : 1 - (u - 0.12) / 0.88);
      stretch = p.stretch;
      spin = p.angle;
      sx = p.x;
      sy = p.y;
      sz = p.z;
      if (p.kind === SPARK || p.kind === DROP) {
        ax = p.vx;
        ay = p.vy;
        az = p.vz;
      } else {
        ax = ay = az = 0;
      }
    }
    const c = p.color;
    layer.at.setXYZW(n, sx, sy, sz, p.kind);
    layer.shape.setXYZW(n, size, stretch, spin, p.seed);
    layer.color.setXYZW(n, c[0], c[1], c[2], fade);
    layer.aux.setXYZW(n, ax, ay, az, u);
  }

  stepParticles(dt, eye) {
    const rain = G.sky?.isRaining ? 1.2 : 1;
    const wind = (G.sky?.weather === 'lodos' ? 2.6 : 0.2) * (G.sky?.now?.wind ?? 0.3);
    // All of them have burnt out: nothing to look through.
    if (this.clock > (this.alive ?? 0) + 1.2) return;
    const list = this.particles;
    const vx = this.view.x;
    const vy = this.view.y;
    const vz = this.view.z;

    for (let i = 0; i < CAP; i++) {
      const p = list[i];
      if (p.life <= 0) continue;
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age >= p.life) {
        p.life = 0;
        continue;
      }
      const drag = 1 / (1 + p.drag * dt * rain);
      p.vx = (p.vx - wind * dt) * drag;
      p.vy = (p.vy + p.gravity * dt) * drag;
      p.vz = (p.vz + wind * 0.4 * dt) * drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.angle += p.spin * dt;
      if (p.kind === SPARK || p.kind === DROP) {
        if (p.y < p.ground + 0.015) {
          p.y = p.ground + 0.015;
          p.vy *= -0.2;
          p.vx *= 0.45;
          p.vz *= 0.45;
        }
      } else if (p.kind !== TRACE && p.y < p.ground + 0.06) {
        p.y = p.ground + 0.06;
        p.vy = Math.max(p.vy, 0.03);
        p.vx *= 0.84;
        p.vz *= 0.84;
      }
      const dx = p.x - eye.x;
      const dy = p.y - eye.y;
      const dz = p.z - eye.z;
      if (dx * dx + dy * dy + dz * dz > 280 * 280) continue;
      if (p.kind >= FIRE) {
        this.writeSprite(this.add, p, p.age / p.life);
      } else {
        // Bucket alpha sprites by forward depth for cheap back-to-front sorting.
        const depth = -(dx * vx + dy * vy + dz * vz);
        if (depth < -6) continue;
        const bin = clamp(Math.floor((Math.max(0, depth) / 180) * (BINS - 1)), 0, BINS - 1);
        this.next[i] = this.bins[bin];
        this.bins[bin] = i;
      }
    }

    for (let b = BINS - 1; b >= 0; b--) {
      for (let i = this.bins[b]; i >= 0; i = this.next[i]) {
        const p = list[i];
        this.writeSprite(this.alpha, p, p.age / p.life);
      }
    }
  }

  stepBits(dt) {
    const lodos = G.sky?.weather === 'lodos';
    const wind = lodos ? 2.8 : 0.14;
    const rain = G.sky?.isRaining ? 1.25 : 1;
    const night = G.sky?.night ?? 0;
    for (let i = 0; i < this.bits.length; i++) {
      const p = this.bits[i];
      if (p.life <= 0) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.life = 0;
        continue;
      }
      const isLeaf = p.kind === 'leaf';
      if (isLeaf && p.rest && (i + G.frame) % 6 === 0) this.stir(p);
      if (!p.rest) {
        if (isLeaf) {
          const sway = Math.sin(this.clock * 3.1 + p.seed);
          p.vy = Math.max(-1.05, p.vy - 1.35 * dt);
          p.vx += (-wind * 0.75 + sway * 1.4 - p.vx * 1.2) * dt;
          p.vz += (wind * 0.35 + Math.cos(this.clock * 2.5 + p.seed) * 1.1 - p.vz * 1.2) * dt;
        } else {
          p.vy -= 9.81 * dt;
          p.vx = (p.vx - wind * dt) * (1 - 0.5 * dt * rain);
          p.vz = (p.vz + wind * 0.3 * dt) * (1 - 0.5 * dt * rain);
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.floor = G.world.height(p.x, p.z, p.y);
        const restY = p.floor + p.halfRest;
        if (p.y < restY) {
          p.y = restY;
          p.vy *= isLeaf ? 0 : -0.24;
          p.vx *= 0.6;
          p.vz *= 0.6;
          p.wx *= 0.52;
          p.wy *= 0.52;
          p.wz *= 0.52;
          if (isLeaf || Math.hypot(p.vx, p.vy, p.vz) < 0.32) {
            p.rest = true;
            p.vx = p.vy = p.vz = p.wx = p.wy = p.wz = 0;
            if (p.lieFlat) {
              // Tall knocked-over poles settle horizontally on the ground instead of standing upright.
              p.ax = Math.PI * 0.5;
              p.az = 0;
            } else {
              p.ax = isLeaf ? 0 : Math.round(p.ax / (Math.PI * 0.5)) * Math.PI * 0.5;
              p.az = isLeaf ? 0 : Math.round(p.az / (Math.PI * 0.5)) * Math.PI * 0.5;
            }
          }
        }
        p.ax += p.wx * dt;
        p.ay += p.wy * dt;
        p.az += p.wz * dt;
      }

      if (p.lamp && p.age < 4.5 && p.age > p.wait) {
        p.wait = p.age + rnd(0.12, 0.45);
        this.sparks(this.at.set(p.x, p.y + 0.15, p.z), this.dir.set(0, 0.3, 0), 5);
      }
      if (p.hydrant && p.age < 5 && p.age > p.wait) {
        p.wait = p.age + 0.08;
        this.splash(this.at.set(p.x, p.floor + 0.25, p.z), 0.75);
      }

      const fadeScale = p.life - p.age < 1.5 ? Math.max(0.01, (p.life - p.age) / 1.5) : 1;
      const parts = p.parts;
      if (parts) {
        this.rot.set(p.ax, p.ay, p.az, 'YXZ');
        this.q.setFromEuler(this.rot);
        this.root.makeRotationFromQuaternion(this.q).setPosition(p.x, p.y, p.z);
        for (let k = 0; k < parts.length; k++) {
          if (this.solidCount >= SOLIDS) break;
          const part = parts[k];
          this.pos.set(part[0] * fadeScale, part[1] * fadeScale, part[2] * fadeScale).applyMatrix4(this.root);
          this.size.set(part[3] * fadeScale, part[4] * fadeScale, part[5] * fadeScale);
          this.solids.setMatrixAt(this.solidCount, this.matrix.compose(this.pos, this.q, this.size));
          const rgb = part[6] ?? p.color;
          this.solids.setColorAt(this.solidCount, this.color.setRGB(rgb[0], rgb[1], rgb[2]));
          this.solidCount++;
        }
        if (p.lamp && night > 0.15 && p.age < 5 && this.add.n < CAP) {
          this.glow(p.x, p.y + 0.2, p.z, 0.65, [1.8, 1.35, 0.5], 0.22 * night);
        }
      } else {
        if (this.solidCount >= SOLIDS) continue;
        this.rot.set(p.ax, p.ay, p.az, 'YXZ');
        this.solids.setMatrixAt(
          this.solidCount,
          this.matrix.compose(
            this.pos.set(p.x, p.y, p.z),
            this.q.setFromEuler(this.rot),
            this.size.set(p.sx * fadeScale, p.sy * fadeScale, p.sz * fadeScale),
          ),
        );
        this.solids.setColorAt(this.solidCount, this.color.setRGB(p.color[0], p.color[1], p.color[2]));
        this.solidCount++;
      }
    }
  }

  /** A car that passes takes the leaves on the road with it for a few metres. */
  stir(p) {
    const list = G.vehicles?.list ?? [];
    for (let i = 0; i < list.length; i++) {
      const v = list[i], dx = p.x - v.pos.x, dz = p.z - v.pos.z;
      if (dx * dx + dz * dz > 9 || Math.abs(v.speed) < 5) continue;
      p.rest = false;
      p.vx = v.vx * 0.35 + dx * 0.8;
      p.vz = v.vz * 0.35 + dz * 0.8;
      p.vy = 0.7 + Math.min(2.2, Math.abs(v.speed) * 0.11);
      p.wx = p.vz * 2;
      p.wz = -p.vx * 2;
      p.life = Math.max(p.life, p.age + 4);
      return;
    }
  }

  glow(x, y, z, size, rgb, a) {
    const n = this.add.n++;
    this.add.at.setXYZW(n, x, y, z, GLOW);
    this.add.shape.setXYZW(n, size, 0.85, 0, 0);
    this.add.color.setXYZW(n, rgb[0], rgb[1], rgb[2], a);
    this.add.aux.setXYZW(n, 0, 0, 0, 0);
  }

  pushBird(x, y, z, scale, heading, pitch, flapAmp, flapPhase, rgb) {
    if (this.birdCount >= BIRDS) return;
    const i = this.birdCount++;
    this.birdPos.setXYZW(i, x, y, z, scale);
    this.birdDir.setXYZW(i, heading, pitch, flapAmp, flapPhase);
    this.birdCol.setXYZ(i, rgb[0], rgb[1], rgb[2]);
  }

  wildlife(dt, eye) {
    if (!this.flocks.length) this.placeFlocks();
    roam(this.flocks, eye);
    const rain = G.sky?.isRaining;
    const night = G.sky?.night ?? 0;
    const lodos = G.sky?.weather === 'lodos';
    const month = G.sky?.date?.getUTCMonth?.() ?? 5;
    const autumn = month >= 8 && month <= 10;
    const warm = month >= 3 && month <= 8;

    for (const f of this.flocks) {
      const dx = f.x - eye.x;
      const dz = f.z - eye.z;
      if (dx * dx + dz * dz > 420 * 420) continue;
      if (night > 0.65 && f.kind !== 'gull') continue;

      if (f.kind === 'pigeon') {
        const scared = this.approach(f.x, f.z, 12);
        if (f.perch && scared) {
          f.perch = false;
          f.rise = this.clock + 8;
        } else if (!f.perch && !scared && this.clock > f.rise) {
          f.perch = true;
        }
        const targetLift = f.perch ? 0 : 1;
        f.lift += (targetLift - f.lift) * Math.min(1, dt * (f.perch ? 0.65 : 2.2));
        if (f.lift > 0.04) f.heading += (0.55 + f.lift * 0.4) * dt * (lodos ? 1.5 : 1);
        for (let i = 0; i < f.birds.length; i++) {
          const b = f.birds[i];
          const a = f.heading + b.a;
          const r = b.r + f.lift * 7.5;
          const x = f.x + Math.sin(a) * r;
          const z = f.z + Math.cos(a) * r;
          const ground = f.lift < 0.15 ? b.y : G.world.height(x, z);
          const y = ground + 0.08 + f.lift * (8 + b.h + Math.sin(this.clock * 2.2 + b.seed) * 1.1);
          const peck = f.lift < 0.05 ? Math.max(0, Math.sin(this.clock * 3.4 + b.seed) - 0.55) * 0.65 : 0;
          const hdg = f.lift < 0.05 ? b.face + Math.sin(this.clock * 0.6 + b.seed) * 0.35 : a + Math.PI * 0.5;
          const flapAmp = f.lift > 0.05 ? 0.85 : 0;
          const flapPhase = this.clock * 14 + b.seed;
          this.pushBird(x, y, z, 0.24, hdg, peck ? -peck : f.lift * 0.12, flapAmp, flapPhase, b.col);
        }
      } else {
        const isSwift = f.kind === 'swift';
        f.heading += (isSwift ? 0.34 : 0.16) * dt * (lodos ? 1.5 : 1);
        const col = isSwift ? [0.11, 0.12, 0.15] : [0.84, 0.85, 0.82];
        const scale = isSwift ? 0.22 : 0.55;
        for (let i = 0; i < f.n; i++) {
          const a = f.heading + i * (isSwift ? 0.45 : 1.05);
          const r = f.r * (0.45 + (i % 5) * 0.14);
          const x = f.x + Math.sin(a) * r;
          const z = f.z + Math.cos(a) * r;
          const y = f.base + Math.sin(this.clock * (isSwift ? 2.4 : 0.9) + i * 1.7) * (isSwift ? 3.5 : 2.0);
          const glide = isSwift ? 0.65 : Math.max(0.08, Math.sin(this.clock * 0.7 + i) * 0.5 + 0.35);
          this.pushBird(x, y, z, scale, a + Math.PI * 0.5, 0, glide, this.clock * (isSwift ? 16 : 6.5) + i * 2.1, col);
        }
      }
    }

    if (warm && !rain && night < 0.2) {
      for (const b of this.butterflies) {
        const dx = b.x - eye.x;
        const dz = b.z - eye.z;
        if (dx * dx + dz * dz > 70 * 70) continue;
        const t = this.clock * b.spd + b.seed;
        const x = b.x + Math.sin(t) * 2.6 + Math.cos(t * 0.5) * 1.2;
        const z = b.z + Math.cos(t * 0.85) * 2.6;
        const y = b.y + 0.7 + Math.sin(t * 2.3) * 0.45;
        const hdg = Math.atan2(Math.cos(t) * 2.6 - Math.sin(t * 0.5) * 0.6, -Math.sin(t * 0.85) * 2.2);
        this.pushBird(x, y, z, 0.065, hdg, 0.15, 1.05, this.clock * 22 + b.seed, b.col);
      }
    }

    // Some leaf or receipt is always on its way along the kerb; in autumn it rains leaves.
    if (!rain && Math.random() < dt * (autumn ? 4.5 : 0.5 + (G.sky?.now.wind ?? 0) * 3)) {
      const a = rnd(0, TAU);
      const r = rnd(4, 52);
      const lx = eye.x + Math.sin(a) * r;
      const lz = eye.z + Math.cos(a) * r;
      this.at.set(lx, G.world.height(lx, lz, eye.y) + autumn ? rnd(4, 12) : rnd(0.4, 5), lz);
      const drift = 0.6 + (G.sky?.now.wind ?? 0) * 3;
      this.fragment('leaf', this.at, -drift * rnd(0.4, 1.4), rnd(-0.2, 0.2), drift * rnd(-0.3, 0.6), 0, !autumn && Math.random() < 0.3 ? PAPER : null);
    }
  }

  placeFlocks() {
    const spots = [
      G.places?.dome_square ? [G.places.dome_square.x, G.places.dome_square.z] : [-70, 300],
      G.places?.park ? [G.places.park.x, G.places.park.z] : [-109, 180],
      G.places?.mosque ? [G.places.mosque.x, G.places.mosque.z] : [-102, 287],
      G.places?.hill ? [G.places.hill.x, G.places.hill.z] : [621, 162],
      G.places?.old_market ? [G.places.old_market.x, G.places.old_market.z] : [582, 575],
      [-178, 426],
      [-22, 234],
    ];
    for (const [x, z] of spots) {
      const birds = [];
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TAU + rnd(-0.2, 0.2);
        const r = rnd(1.2, 7.2);
        const bx = x + Math.sin(a) * r;
        const bz = z + Math.cos(a) * r;
        const shade = rnd(0.24, 0.44);
        birds.push({
          a, r, h: rnd(-1.5, 3.2), seed: rnd(0, TAU), face: rnd(0, TAU),
          y: G.world.height(bx, bz),
          col: [shade, shade * 1.02, shade * 1.08],
        });
      }
      this.flocks.push({ kind: 'pigeon', x, z, perch: true, lift: 0, rise: 0, heading: rnd(0, TAU), birds });
    }
    this.flocks.push({ kind: 'gull', x: -70, z: 260, r: 54, n: 7, heading: 0.8, base: 42 });
    this.flocks.push({ kind: 'gull', x: 277, z: -928, r: 65, n: 6, heading: 2.1, base: 46 });
    this.flocks.push({ kind: 'gull', x: -580, z: 30, r: 60, n: 5, heading: 4.0, base: 44 });
    this.flocks.push({ kind: 'swift', x: -160, z: 310, r: 85, n: 15, heading: 0.4, base: 56 });
    this.flocks.push({ kind: 'swift', x: 510, z: 950, r: 80, n: 12, heading: 1.8, base: 58 });

    const parkSpots = [spots[1], spots[3], [-178, 426], [-1100, 450]];
    for (const [px, pz] of parkSpots) {
      for (let i = 0; i < 6; i++) {
        const bx = px + rnd(-16, 16);
        const bz = pz + rnd(-16, 16);
        this.butterflies.push({
          x: bx, z: bz, y: G.world.height(bx, bz),
          seed: rnd(0, TAU), spd: rnd(0.55, 1.1),
          col: BUTTERFLY_COLS[i % BUTTERFLY_COLS.length],
        });
      }
    }
  }

  approach(x, z, r) {
    const r2 = r * r;
    const p = G.player?.pos;
    if (p && (p.x - x) ** 2 + (p.z - z) ** 2 < r2) return true;
    const list = G.vehicles?.list;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const v = list[i];
        if ((v.pos.x - x) ** 2 + (v.pos.z - z) ** 2 < r2 && Math.hypot(v.vx, v.vz) > 1.4) return true;
      }
    }
    const cam = G.camera.position;
    return (cam.x - x) ** 2 + (cam.z - z) ** 2 < (r * 0.55) ** 2;
  }

  wind(dt, eye) {
    if (G.sky?.weather !== 'lodos') return;
    this.windClock += dt;
    if (this.windClock < 0.08) return;
    this.windClock = 0;
    const a = rnd(0, TAU);
    const r = rnd(3, 36);
    const wx = eye.x + Math.sin(a) * r;
    const wz = eye.z + Math.cos(a) * r;
    const ground = G.world.height(wx, wz, eye.y);
    this.at.set(wx, ground + rnd(0.15, 0.8), wz);
    const s = G.world.surface(wx, wz);
    if (terrain(s) || Math.random() < 0.65) {
      this.particleAt(
        this.at, DUST, terrain(s) ? softGround(s) : GRAVEL,
        rnd(1.1, 2.2), rnd(0.42, 0.85), rnd(1.4, 2.5), 0.34,
        rnd(-7.2, -3.6), rnd(0.2, 0.85), rnd(1.2, 2.8), 0.32, 0.02, 1.85, ground,
      );
    }
    if (Math.random() < 0.82) {
      this.at.y = ground + rnd(0.6, 3.8);
      this.fragment('leaf', this.at, rnd(-5.8, -2.2), rnd(0.3, 1.5), rnd(0.6, 2.2));
    }
  }
}

const IRON = [0.26, 0.28, 0.30];
const DARK = [0.12, 0.13, 0.14];
const WOOD = [0.36, 0.21, 0.10];
const GREEN = [0.16, 0.29, 0.10];
const ORANGE_CONE = [0.76, 0.20, 0.07];
const LAMP_HEAD = [0.88, 0.78, 0.52];
const BLUE_PHONE = [0.09, 0.32, 0.58];
const YELLOW_BOX = [0.78, 0.60, 0.06];
const RED_HYDRANT = [0.74, 0.09, 0.07];
const WHITE_BAND = [0.82, 0.82, 0.78];

const FRAGMENTS = {
  glass: [0.07, 0.006, 0.05, [0.74, 0.84, 0.88], 8],
  leaf: [0.11, 0.005, 0.06, LEAVES[0], 8],
  wood: [0.22, 0.04, 0.06, WOOD, 14],
  grass: [0.045, 0.014, 0.014, GRASS, 2.6],
  gravel: [0.032, 0.024, 0.024, GRAVEL, 3.4],
  shell: [0.016, 0.016, 0.04, [0.76, 0.58, 0.14], 4.5],
  shrapnel: [0.09, 0.035, 0.06, STEEL, 10],
};

// Street furniture rigid pieces: { cy, rest, tall, parts: [[ox, oy, oz, sx, sy, sz, color?], ...] }
const FURNITURE = {
  lamp: { cy: 2.8, rest: 0.12, tall: true, parts: [[0, 0, 0, 0.11, 5.6, 0.11, IRON], [0, 2.8, 0.55, 0.08, 0.08, 1.15, IRON], [0, 2.75, 1.15, 0.24, 0.12, 0.52, LAMP_HEAD]] },
  light: { cy: 2.8, rest: 0.12, tall: true, parts: [[0, 0, 0, 0.11, 5.6, 0.11, IRON], [0, 2.8, 0.5, 0.08, 0.08, 1.0, IRON], [0, 2.75, 1.05, 0.24, 0.12, 0.48, LAMP_HEAD]] },
  sign: { cy: 1.3, rest: 0.08, tall: true, parts: [[0, 0, 0, 0.07, 2.5, 0.07, IRON], [0, 1.1, 0, 0.52, 0.52, 0.05, BLUE_PHONE]] },
  signal: { cy: 1.7, rest: 0.14, tall: true, parts: [[0, 0, 0, 0.12, 3.4, 0.12, IRON], [0, 1.35, 0.14, 0.34, 0.92, 0.22, DARK]] },
  bin: { cy: 0.58, rest: 0.44, tall: false, parts: [[0, 0, 0, 1.15, 0.86, 0.86, [0.46, 0.48, 0.50]], [0, 0.48, 0, 1.2, 0.24, 0.9, [0.36, 0.38, 0.40]]] },
  can: { cy: 0.45, rest: 0.2, tall: true, parts: [[0, 0, 0, 0.38, 0.78, 0.38, [0.2, 0.34, 0.24]], [0, 0.42, 0, 0.42, 0.07, 0.42, DARK]] },
  chair: { cy: 0.42, rest: 0.2, tall: false, parts: [[0, 0, 0, 0.4, 0.05, 0.4, WHITE_BAND], [0, 0.24, -0.19, 0.4, 0.44, 0.04, WHITE_BAND], [-0.16, -0.21, 0, 0.04, 0.4, 0.34, WHITE_BAND], [0.16, -0.21, 0, 0.04, 0.4, 0.34, WHITE_BAND]] },
  bench: { cy: 0.45, rest: 0.24, tall: false, parts: [[0, 0, 0.1, 1.68, 0.06, 0.42, WOOD], [0, 0.28, -0.14, 1.68, 0.28, 0.05, WOOD], [-0.68, -0.2, 0, 0.06, 0.45, 0.44, DARK], [0.68, -0.2, 0, 0.06, 0.45, 0.44, DARK]] },
  bush: { cy: 0.36, rest: 0.28, tall: false, parts: [[0, 0, 0, 0.65, 0.55, 0.65, GREEN], [0.22, 0.15, 0.16, 0.45, 0.42, 0.45, [0.20, 0.33, 0.11]]] },
  cone: { cy: 0.3, rest: 0.18, tall: false, parts: [[0, -0.25, 0, 0.36, 0.05, 0.36, DARK], [0, 0.02, 0, 0.22, 0.48, 0.22, ORANGE_CONE], [0, 0.08, 0, 0.17, 0.12, 0.17, WHITE_BAND]] },
  hydrant: { cy: 0.36, rest: 0.18, tall: false, parts: [[0, 0, 0, 0.22, 0.68, 0.22, RED_HYDRANT], [0, 0.22, 0, 0.34, 0.14, 0.14, RED_HYDRANT]] },
  post: { cy: 0.55, rest: 0.07, tall: true, parts: [[0, 0, 0, 0.09, 1.05, 0.09, IRON]] },
  bollard: { cy: 0.4, rest: 0.07, tall: true, parts: [[0, 0, 0, 0.11, 0.78, 0.11, DARK]] },
  phone: { cy: 1.0, rest: 0.32, tall: true, parts: [[0, 0, -0.12, 0.14, 2.0, 0.12, IRON], [0, 0.55, 0.06, 0.92, 0.92, 0.56, BLUE_PHONE]] },
  postbox: { cy: 0.65, rest: 0.24, tall: true, parts: [[0, -0.28, 0, 0.09, 0.75, 0.09, IRON], [0, 0.36, 0, 0.46, 0.58, 0.36, YELLOW_BOX]] },
  table: { cy: 0.42, rest: 0.14, tall: false, parts: [[0, 0.28, 0, 0.76, 0.05, 0.76, WOOD], [0, -0.05, 0, 0.08, 0.68, 0.08, WOOD], [0, -0.36, 0, 0.46, 0.06, 0.46, WOOD]] },
  transformer: { cy: 0.75, rest: 0.34, tall: false, parts: [[0, 0, 0, 1.55, 1.45, 0.65, [0.44, 0.50, 0.42]], [0, 0.76, 0, 1.65, 0.07, 0.74, [0.34, 0.39, 0.33]]] },
  barrier: { cy: 0.45, rest: 0.14, tall: false, parts: [[0, 0.32, 0, 1.8, 0.26, 0.05, ORANGE_CONE], [-0.72, -0.05, 0, 0.06, 0.85, 0.06, IRON], [0.72, -0.05, 0, 0.06, 0.85, 0.06, IRON]] },
};

const HAZE = /* glsl */ `
uniform vec4 uFogA, uFogB, uSunDir, uSky, uLamp, uArea, uRect;
uniform sampler2D uLampMap, uHeightMap;
float hazeTrans(vec3 p) {
  float dy = (p.y - cameraPosition.y) * uFogB.w;
  float h = abs(dy) > .001 ? (1. - exp(-dy)) / dy : 1.;
  return exp(-length(p - cameraPosition) * uFogA.w * exp(-max(cameraPosition.y, 0.) * uFogB.w) * h);
}
vec3 hazeColor(vec3 p) {
  vec3 ray = normalize(p - cameraPosition);
  float s = pow(max(dot(ray, uSunDir.xyz), 0.), 6.) * uSunDir.w;
  return mix(uFogA.rgb, uFogB.rgb, s);
}
vec3 sceneLight(vec3 p, vec3 rgb) {
  float night = uSky.x;
  float wet = uSky.y;
  vec3 lamp = texture2D(uLampMap, (p.xz - uRect.xy) * uRect.zw).rgb;
  vec3 dayAmb = mix(vec3(.68, .70, .72), vec3(.42, .45, .49), wet * .65);
  vec3 amb = mix(dayAmb, vec3(.06, .075, .11), night);
  vec3 sun = mix(uFogB.rgb, vec3(1., .94, .82), .45) * max(uSunDir.y, 0.) * uSunDir.w * (1. - night) * .55;
  vec3 flash = vec3(.45, .52, .68) * uLamp.z;
  return rgb * (amb + sun + flash + lamp * lamp * 1.9 * uLamp.x);
}`;

const SPRITE_V = /* glsl */ `
attribute vec4 loc, shape, tint, aux;
varying vec2 q;
varying vec4 col;
varying vec3 vWPos;
varying vec3 vFogCol;
varying float vTrans;
varying float vKind;
varying float vSeed;
${HAZE}
void main() {
  vKind = loc.w;
  vSeed = shape.w;
  vec3 origin = loc.xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 fwd = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 wpos;
  if (vKind > 7.5) {
    // Tracer beam from origin to aux.xyz
    vec3 to = aux.xyz;
    vec3 d = to - origin;
    float len = max(length(d), .001);
    d /= len;
    vec3 side = cross(d, fwd);
    float sl = length(side);
    side = sl > .001 ? side / sl : right;
    wpos = mix(origin, to, position.y * .5 + .5) + side * position.x * shape.x;
  } else if (abs(vKind - 3.) < .5 || abs(vKind - 6.) < .5) {
    // Velocity-aligned streak for water drops (3) and sparks (6)
    vec3 vel = aux.xyz;
    float spd = length(vel);
    vec3 dir = spd > .15 ? vel / spd : up;
    vec3 side = cross(dir, fwd);
    float sl = length(side);
    side = sl > .001 ? side / sl : right;
    float len = shape.x * shape.y * clamp(spd * .22 + .5, .6, 3.2);
    wpos = origin + side * position.x * shape.x + dir * position.y * len;
  } else {
    float c = cos(shape.z), s = sin(shape.z);
    vec2 p = position.xy * shape.x;
    p.y *= shape.y;
    vec2 r = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    wpos = origin + right * r.x + up * r.y;
  }
  vWPos = wpos;
  vTrans = hazeTrans(origin);
  vFogCol = hazeColor(origin);
  vec3 lit = vKind < 3.5 ? sceneLight(origin, tint.rgb) : tint.rgb;
  col = vec4(lit, tint.a);
  q = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(wpos, 1.);
}`;

const SPRITE_F = /* glsl */ `
uniform vec4 uSky, uArea;
uniform sampler2D uHeightMap;
varying vec2 q;
varying vec4 col;
varying vec3 vWPos;
varying vec3 vFogCol;
varying float vTrans;
varying float vKind;
varying float vSeed;
float h2(vec2 p) {
  vec3 r = fract(vec3(p.xyx) * .1031);
  r += dot(r, r.yzx + 33.33);
  return fract((r.x + r.y) * r.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y);
}
float fbm2(vec2 p) {
  return vnoise(p) * .65 + vnoise(p * 2.15 + 7.3) * .35;
}
void main() {
  vec2 p = q;
  float r = dot(p, p);
  float a = col.a;
  vec3 rgb = col.rgb;
  if (vKind < .5) {
    // Billowing smoke puff
    float n = fbm2(p * 2.4 + vec2(vSeed, vSeed * .7 - uSky.w * .28));
    float body = (1. - smoothstep(.08, .96, r + (n - .5) * .68));
    rgb *= mix(.80, 1.20, n * .6 + (p.y * .5 + .5) * .4);
    a *= body * (.68 + .32 * n);
  } else if (vKind < 1.5) {
    // Organic dust cloud
    float n = fbm2(p * 2.9 + vec2(vSeed * 1.3, vSeed * .4));
    a *= (1. - smoothstep(.06, .96, r + (n - .5) * .62)) * (.66 + .34 * n);
  } else if (vKind < 2.5) {
    // Soft mist / spray / exhaust steam
    float n = vnoise(p * 2.5 + vec2(vSeed, -uSky.w * .45));
    a *= exp(-r * 2.8) * (1. - smoothstep(.42, 1., r)) * (.76 + .24 * n);
  } else if (vKind < 3.5) {
    // Water droplet streak
    a *= (1. - smoothstep(.0, .75, abs(p.x))) * (1. - smoothstep(.1, 1., abs(p.y)));
  } else if (vKind < 4.5) {
    // Layered flickering flame tongue with hot inner core
    float t = uSky.w * 4.8 + vSeed;
    vec2 fp = vec2(p.x + sin(p.y * 3.8 - t) * .14, p.y);
    float n = fbm2(fp * vec2(2.8, 2.4) + vec2(vSeed, -t * .9));
    float taper = mix(1., 2.5, smoothstep(-.3, .9, fp.y));
    float d = fp.x * fp.x * taper + (fp.y + .15) * (fp.y + .15) * .78;
    float shape = (1. - smoothstep(.06, .88, d + (n - .5) * .62));
    float core = exp(-d * 5.8) * smoothstep(.45, -.45, fp.y);
    rgb = mix(rgb, rgb * vec3(1.35, 1.95, 2.8), core * .62);
    // Keep fire crisp under higher night exposure
    rgb *= mix(1., .52, uSky.x);
    a *= shape * (.65 + .55 * n);
  } else if (vKind < 5.5) {
    // Heat / explosion / muzzle ambient glow
    rgb *= mix(1., .42, uSky.x);
    a *= exp(-r * 3.6) * (1. - smoothstep(.42, 1., r));
  } else if (vKind < 6.5) {
    // Hot velocity-aligned spark / ember
    float core = (1. - smoothstep(.0, .65, abs(p.x))) * (1. - smoothstep(.15, 1., abs(p.y)));
    a *= core;
  } else if (vKind < 7.5) {
    // Bright explosion / muzzle star flash
    vec2 ap = abs(p);
    float star = exp(-r * 8.5) + exp(-r * 2.2) * .32 + exp(-ap.x * 4.5 - ap.y * 18.) * .25 + exp(-ap.y * 4.5 - ap.x * 18.) * .25;
    rgb *= mix(1., .52, uSky.x);
    a *= star * (1. - smoothstep(.48, 1., r));
  } else {
    // Tracer streak
    a *= (1. - abs(p.x)) * (1. - abs(p.y) * .18);
  }
  // Cheap soft fade against terrain heightmap for smoke/dust/mist/fire/glow
  if (vKind < 2.5 || (vKind > 3.5 && vKind < 5.5)) {
    float gY = texture2D(uHeightMap, (vWPos.xz - uArea.xy + 5.) / (uArea.zw + 10.)).r;
    a *= smoothstep(-.18, .28, vWPos.y - gY);
  }
  #ifdef ADD
    a *= vTrans;
  #else
    rgb = mix(vFogCol, rgb, vTrans);
  #endif
  if (a < .004) discard;
  gl_FragColor = vec4(rgb, a);
}`;

const MARK_V = /* glsl */ `
attribute vec4 timing;
varying vec2 q;
varying vec4 col;
varying vec3 vWPos;
varying vec3 vFogCol;
varying float vTrans;
${HAZE}
void main() {
  q = uv;
  col = timing;
  vWPos = position;
  vTrans = hazeTrans(position);
  vFogCol = hazeColor(position);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}`;

const MARK_F = /* glsl */ `
uniform float clock;
varying vec2 q;
varying vec4 col;
varying vec3 vWPos;
varying vec3 vFogCol;
varying float vTrans;
${HAZE}
float h2(vec2 p) {
  vec3 r = fract(vec3(p.xyx) * .1031);
  r += dot(r, r.yzx + 33.33);
  return fract((r.x + r.y) * r.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y);
}
void main() {
  float age = 1. - clamp((col.y - clock) / col.w, 0., 1.);
  float a = col.x * (1. - age * age);
  vec3 rgb;
  if (col.z < .5) {
    // Rubber tyre skid with subtle tread ribs
    float edge = smoothstep(0., .16, q.x) * (1. - smoothstep(.84, 1., q.x));
    float ribs = .72 + .28 * cos(q.x * 25.13);
    float grit = .7 + .3 * vnoise(vec2(q.x * 10., q.y * 4.5));
    a *= edge * ribs * grit * .84;
    rgb = sceneLight(vWPos, vec3(.045, .045, .05));
  } else if (col.z < 1.5) {
    // Soil / grass rut
    float n = vnoise(vec2(q.x * 6., q.y * 3.));
    a *= .52 * (1. - abs(q.x * 2. - 1.)) * (.7 + .3 * n);
    rgb = sceneLight(vWPos, vec3(.22, .15, .08));
  } else {
    // Explosion scorch decal with noisy soot ring
    vec2 c = q * 2. - 1.;
    float r = length(c);
    float ang = atan(c.y, c.x);
    float n = vnoise(c * 4.2) * .65 + vnoise(vec2(ang * 3.5, r * 3.)) * .35;
    a *= (1. - smoothstep(.18, .98, r + (n - .5) * .32)) * .86;
    rgb = sceneLight(vWPos, mix(vec3(.025, .022, .02), vec3(.08, .07, .065), smoothstep(.2, .85, r)));
  }
  rgb = mix(vFogCol, rgb, vTrans);
  if (a < .01) discard;
  gl_FragColor = vec4(rgb, a);
}`;

const BIRD_V = /* glsl */ `
attribute float wing;
attribute vec4 bPos, bDir;
attribute vec3 bCol;
varying vec3 vCol;
varying vec3 vWPos;
varying vec3 vFogCol;
varying float vTrans;
${HAZE}
void main() {
  vec3 p = position;
  float w = abs(wing);
  if (w > .01) {
    // Tuck wings when perched on the ground; spread and flap in flight.
    float spread = smoothstep(.02, .22, bDir.z);
    p.x *= mix(.26, 1., spread);
    p.z -= (1. - spread) * w * .18;
    float a = sin(bDir.w) * bDir.z * w;
    float c = cos(a), s = sin(a) * sign(wing);
    p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  }
  p *= bPos.w;
  // Pitch then heading (0 = +z, positive pitch lifts nose)
  float cp = cos(bDir.y), sp = sin(bDir.y);
  p.yz = vec2(p.y * cp + p.z * sp, -p.y * sp + p.z * cp);
  float ch = cos(bDir.x), sh = sin(bDir.x);
  vec3 world = bPos.xyz + vec3(p.x * ch + p.z * sh, p.y, -p.x * sh + p.z * ch);
  vWPos = world;
  vTrans = hazeTrans(world);
  vFogCol = hazeColor(world);
  vCol = sceneLight(world, bCol * mix(.85, 1.15, position.y * 5. + .5));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
}`;

const BIRD_F = /* glsl */ `
varying vec3 vCol;
varying vec3 vFogCol;
varying float vTrans;
void main() {
  gl_FragColor = vec4(mix(vFogCol, vCol, vTrans), 1.);
}`;
