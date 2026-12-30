import { program, vao, draw, perspective, viewRotation, multiply } from './gl.js';
import * as S from './shaders.js';
import { Window, gridMesh } from './ground.js';
import { buildStork, buildPlants, buildMark, buildActor } from './meshes.js';
import { PATTERN } from '../sim/terrain.js';
import { rand2, clamp, mix, smooth, damp } from '../sim/noise.js';
import { paintTile } from '../ornament.js';

// The day, from first light to dusk. Colours are display values; squared on use.
const DAY = [
  { t: 0.0, top: 'a3b2dc', mid: 'f0c4ba', low: 'fbdfb0', sun: [0.86, 0.6, 0.42], amb: [0.3, 0.3, 0.4], dusk: 0.25 },
  { t: 0.22, top: '62aac3', mid: 'aed8d2', low: 'f6e9c8', sun: [0.86, 0.76, 0.6], amb: [0.29, 0.33, 0.39], dusk: 0 },
  { t: 0.55, top: '3f93b6', mid: '97cdcc', low: 'f3e9ca', sun: [0.9, 0.8, 0.64], amb: [0.28, 0.33, 0.39], dusk: 0 },
  {
    t: 0.76,
    top: '7897b0',
    mid: 'eec585',
    low: 'fbc267',
    sun: [0.98, 0.68, 0.38],
    amb: [0.29, 0.28, 0.36],
    dusk: 0.35,
  },
  {
    t: 0.91,
    top: '655a9a',
    mid: 'd97682',
    low: 'fb964e',
    sun: [0.98, 0.48, 0.26],
    amb: [0.29, 0.23, 0.36],
    dusk: 0.8,
  },
  { t: 1.0, top: '312f68', mid: '8a4f8c', low: 'e27a64', sun: [0.55, 0.28, 0.26], amb: [0.25, 0.22, 0.37], dusk: 1 },
].map((d) => ({ ...d, top: rgb(d.top), mid: rgb(d.mid), low: rgb(d.low) }));
// Every stop has its own evening: the colours of the sky just before the sun goes.
const EVENING = Object.fromEntries(
  Object.entries({
    uluabat: ['6a6ba8', 'e08a86', 'fba65a'],
    uludag: ['5b5a9c', 'b987b4', 'f7b487'],
    aizanoi: ['5f7ba0', 'e6a765', 'fcc04f'],
    frig: ['6b4a86', 'd3625f', 'f98a45'],
    tuzgolu: ['7a78b8', 'e79fb0', 'fbc7a0'],
    toros: ['473f86', '9a62a6', 'ef8f7c'],
    korfez: ['3f7299', '7fb0a6', 'f9b069'],
    nil: ['5d4a86', 'df7550', 'fdab3c'],
    savan: ['4f3f7a', 'c9504e', 'fb8f3a'],
    sina: ['54488c', 'c96a78', 'f9a26a'],
    kapadokya: ['6a72b0', 'e79aa4', 'fcc288'],
    kutahya: ['3f62a0', 'c98fb0', 'fbb878'],
    yuva: ['4a5a9c', 'e58a80', 'ffc061'],
  }).map(([id, sky]) => [id, sky.map(rgb)]),
);
function rgb(h) {
  return [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2);
}
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

const SPARK = ['ffd069', 'ff6a4a', '5fd6cf', 'ff9ac0', 'b8f08a', 'fff3cf'].map(rgb);
const PLANT_RANGE = 1000,
  CELL = 34;
const TINT = {
  green: [
    [0.42, 0.6, 0.42],
    [0.5, 0.66, 0.4],
    [0.36, 0.56, 0.48],
    [0.6, 0.68, 0.42],
  ],
  bloom: [
    [0.92, 0.62, 0.66],
    [0.95, 0.86, 0.84],
    [0.86, 0.6, 0.76],
  ],
  gold: [
    [0.9, 0.7, 0.34],
    [0.88, 0.56, 0.32],
  ],
  acacia: [
    [0.5, 0.58, 0.26],
    [0.58, 0.6, 0.3],
    [0.44, 0.52, 0.28],
  ],
  april: [
    [0.98, 0.72, 0.76],
    [1.0, 0.94, 0.92],
    [0.58, 0.74, 0.38],
    [0.5, 0.7, 0.36],
  ],
  dark: [
    [0.26, 0.44, 0.4],
    [0.3, 0.48, 0.36],
    [0.24, 0.4, 0.44],
  ],
};

export class Scene {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('webgl2');
    this.canvas = canvas;
    this.gl = gl;
    this.prog = {};
    for (const [name, src] of Object.entries({
      sky: S.SKY,
      terrain: S.TERRAIN,
      water: S.WATER,
      plants: S.PLANTS,
      solid: S.SOLID,
      birds: S.BIRDS,
      shadows: S.SHADOWS,
      puffs: S.PUFFS,
      lift: S.LIFT,
      specks: S.SPECKS,
      roads: S.ROADS,
      plates: S.PLATES,
      rain: S.RAIN,
      post: S.POST,
    }))
      this.prog[name] = program(gl, src.vs, src.fs, name);
    this.empty = gl.createVertexArray();
    const g0 = gridMesh(48, 0),
      g1 = gridMesh(48, 22);
    this.grid = vao(gl, [{ data: g0.verts, layout: [[0, 2]] }], g0.index);
    this.ring = vao(gl, [{ data: g1.verts, layout: [[0, 2]] }], g1.index);
    const bird = (fine, cap) => {
      const m = vao(gl, [
        {
          data: buildStork(fine),
          layout: [
            [0, 3],
            [1, 3],
            [2, 4],
          ],
        },
        {
          data: cap * 12,
          layout: [
            [4, 4, 1],
            [5, 4, 1],
            [6, 4, 1],
          ],
        },
      ]);
      m.inst = new Float32Array(cap * 12);
      m.cap = cap;
      return m;
    };
    this.fine = bird(true, 44);
    this.coarse = bird(false, 260);
    this.shade = bird(false, 200);
    this.plants = buildPlants().map((data) => {
      const m = vao(gl, [
        {
          data,
          layout: [
            [0, 3],
            [1, 3],
            [2, 4],
          ],
        },
        {
          data: 1600 * 8,
          layout: [
            [4, 4, 1],
            [5, 4, 1],
          ],
        },
      ]);
      m.inst = new Float32Array(1600 * 8);
      m.n = 0;
      return m;
    });
    const quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    this.puffs = vao(gl, [
      { data: quad, layout: [[0, 2]] },
      {
        data: 900 * 8,
        layout: [
          [4, 4, 1],
          [5, 4, 1],
        ],
      },
    ]);
    this.puffData = new Float32Array(900 * 8);
    this.plate = vao(gl, [{ data: quad, layout: [[0, 2]] }]);
    const strands = [];
    for (let s = 0; s < 5; s++)
      for (let i = 0; i < 44; i++) {
        const a = i / 44,
          b = (i + 1) / 44;
        strands.push(s, a, -1, s, b, -1, s, b, 1, s, a, -1, s, b, 1, s, a, 1);
      }
    this.lift = vao(gl, [
      { data: new Float32Array(strands), layout: [[0, 3]] },
      {
        data: 40 * 12,
        layout: [
          [4, 4, 1],
          [5, 4, 1],
          [6, 4, 1],
        ],
      },
    ]);
    this.liftData = new Float32Array(40 * 12);
    this.specks = vao(gl, [
      {
        data: 1500 * 8,
        layout: [
          [4, 4],
          [5, 4],
        ],
      },
    ]);
    this.speckData = new Float32Array(1500 * 8);
    const tube = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.2832,
        b = ((i + 1) / 20) * 6.2832,
        A = [Math.cos(a), Math.sin(a)],
        B = [Math.cos(b), Math.sin(b)];
      tube.push(A[0], 0, A[1], B[0], 0, B[1], B[0], 1, B[1], A[0], 0, A[1], B[0], 1, B[1], A[0], 1, A[1]);
    }
    this.tube = vao(gl, [{ data: new Float32Array(tube), layout: [[0, 3]] }]);
    this.tileTex = new Map();
    this.actors = new Map();
    this.night = 0;
    this.bow = 0;
    this.milk = 0;
    this.look = 0;
    this.roads = new Map();
    this.marks = [];
    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.vp = new Float32Array(16);
    this.inv = new Float32Array(16);
    this.cam = { x: 0, y: 100, z: 0, fx: 0, fy: 0, fz: -1, yaw: 0, roll: 0, back: 12, up: 3.4, fov: 1.05, look: 0 };
    this.time = 0;
    this.flash = 0;
    this.scale = 1;
    this.msaa = 4;
    this.detail = 1;
    this.calm = false;
    this.motes = [];
    this.stats = { calls: 0, tris: 0 };
  }

  /* ---------- targets ---------- */
  resize(cssW, cssH, dpr) {
    const w = Math.max(2, Math.round(cssW * dpr * this.scale)),
      h = Math.max(2, Math.round(cssH * dpr * this.scale));
    if (w === this.w && h === this.h && this.targetMsaa === this.msaa) return;
    const gl = this.gl;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.targetMsaa = this.msaa;
    for (const k of ['ms', 'fbo']) if (this[k]) gl.deleteFramebuffer(this[k]);
    for (const r of this.rbs || []) gl.deleteRenderbuffer(r);
    for (const t of [this.colorTex, this.depthTex]) if (t) gl.deleteTexture(t);
    this.rbs = [];
    const tex = (internal) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, p, internal === gl.DEPTH_COMPONENT24 ? gl.NEAREST : gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.hdr = this.hdr ?? !!gl.getExtension('EXT_color_buffer_float');
    const fmt = this.hdr ? gl.R11F_G11F_B10F : gl.RGBA8;
    this.colorTex = tex(fmt);
    this.depthTex = tex(gl.DEPTH_COMPONENT24);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    this.ms = null;
    if (this.msaa > 1) {
      const n = Math.min(this.msaa, gl.getParameter(gl.MAX_SAMPLES));
      this.ms = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms);
      for (const [f, at] of [
        [fmt, gl.COLOR_ATTACHMENT0],
        [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ]) {
        const r = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, r);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, f, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
        this.rbs.push(r);
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(this.ms);
        this.ms = null;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ---------- a leg ---------- */
  *load(flight) {
    const gl = this.gl;
    this.flight = flight;
    this.near?.dispose();
    this.far?.dispose();
    for (const m of this.marks) this.#free(m.mesh);
    this.marks = [];
    for (const r of this.roads.values()) this.#free(r);
    this.roads.clear();
    this.near = new Window(gl, flight.terrain, 7);
    this.far = new Window(gl, flight.terrain, 36);
    for (const p of this.near.fill(flight.x, flight.z)) yield p * 0.45;
    for (const p of this.far.fill(flight.x, flight.z)) yield 0.45 + p * 0.45;
    for (const m of flight.leg.marks) {
      let x = m.x,
        z = -m.s,
        y = 0;
      if (m.onRiver !== undefined) {
        const f = flight.leg.features.find((q) => q.type === 'river');
        x = f && m.onRiver === 0 ? f.x + Math.sin(m.s / f.wave + (f.phase || 0)) * f.sway : Math.sin(m.s / 700) * 190;
      } else if (m.kind !== 'boats') y = Math.max(m.sea ? 3 : 0.5, flight.terrain.height(x, z));
      const ground = (dx, dz) => flight.terrain.floor(x + dx, z + dz) - y;
      const built = buildMark(m, ground);
      this.marks.push({
        mesh: vao(gl, [
          {
            data: built.data,
            layout: [
              [0, 3],
              [1, 3],
              [2, 4],
            ],
          },
        ]),
        x,
        y,
        z,
        rot: m.kind === 'bridge' ? 0 : 0,
        spin: built.spin,
        kind: m.kind,
      });
      yield 0.94;
    }
    this.bow = this.milk = 0;
    this.plantKey = null;
    this.motes.length = 0;
    this.cam.set = false;
    this.#plants(flight.x, flight.z);
    yield 1;
  }
  #free(m) {
    const gl = this.gl;
    for (const b of m.buffers) gl.deleteBuffer(b);
    gl.deleteVertexArray(m.v);
  }

  #plants(cx, cz) {
    const gx = Math.floor(cx / CELL),
      gz = Math.floor(cz / CELL),
      key = `${gx >> 1},${gz >> 1}`;
    if (key === this.plantKey) return;
    this.plantKey = key;
    const R = Math.ceil((PLANT_RANGE * (this.detail > 0.5 ? 1 : 0.65)) / CELL),
      o = {},
      f = this.flight,
      seed = f.leg.seed;
    this.plantRange = R * CELL - CELL * 2;
    const clear = f.leg.features.filter((q) => q.type === 'pad');
    for (const p of this.plants) p.n = 0;
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        if (i * i + j * j > R * R) continue;
        const ix = gx + i,
          iz = gz + j,
          r = rand2(ix, iz, seed + 300);
        if (r > 0.95) continue;
        const r1 = rand2(ix, iz, seed + 301),
          r2 = rand2(ix, iz, seed + 302),
          r3 = rand2(ix, iz, seed + 303);
        const x = (ix + 0.1 + r1 * 0.8) * CELL,
          z = (iz + 0.1 + r2 * 0.8) * CELL;
        // Nothing grows through a roof.
        if (clear.some((q) => (q.x - x) ** 2 + (q.s + z) ** 2 < (q.r * 0.92) ** 2)) continue;
        f.terrain.sample(x, z, o);
        if (o.h < 3.4 || o.crease > 0.9) continue;
        const biome = f.terrain.biomeAt(z);
        let want = 0,
          kind = 1,
          tints = TINT.green,
          s = 1;
        if (o.p === PATTERN.forest) {
          want = 0.95;
          kind = r3 < 0.7 ? 2 : 1;
          tints = TINT.dark;
          s = 1.15;
        } else if (o.p === PATTERN.meadow) {
          want = 0.3;
          kind = r3 < 0.3 ? 0 : r3 < 0.85 ? 1 : 4;
          if (kind === 1 && r3 > 0.55) tints = biome === 'tuz' ? TINT.gold : TINT.bloom;
          if (kind === 0) tints = TINT.dark;
        } else if (o.p === PATTERN.field || o.p === PATTERN.fieldB) {
          want = biome === 'nil' ? 0.34 : 0.13;
          kind = biome === 'nil' ? 3 : r3 < 0.65 ? 4 : 1;
          if (kind === 4 && r3 < 0.2) tints = TINT.gold;
        } else if (o.p === PATTERN.rock) {
          want = biome === 'toros' || biome === 'dag' ? 0.22 : 0.02;
          kind = 2;
          tints = TINT.dark;
          s = 0.8;
        } else if (o.p === PATTERN.sand && biome === 'deniz') {
          want = 0.1;
          kind = 2;
        } else if (o.p === PATTERN.sand && biome === 'nil') {
          want = 0.3;
          kind = 3;
        }
        if (biome === 'savan' && (o.p === PATTERN.sand || o.p === PATTERN.meadow)) {
          want = 0.26;
          kind = r3 < 0.8 ? 5 : 1;
          tints = TINT.acacia;
          s = kind === 5 ? 2.1 : 0.7;
        } else if (biome === 'bahar' && o.p === PATTERN.meadow) {
          want = 0.4;
          kind = r3 < 0.16 ? 4 : 1;
          tints = TINT.april;
        } else if (biome === 'kapa' && o.p !== PATTERN.rock) {
          want = 0.2;
          kind = r3 < 0.3 ? 4 : 1;
          tints = kind === 1 ? TINT.april : TINT.green;
        }
        if (r > want) continue;
        const m = this.plants[kind];
        if (m.n >= 1600) continue;
        const q = m.n++ * 8,
          t = tints[Math.floor(r1 * 97) % tints.length];
        m.inst[q] = x;
        m.inst[q + 1] = o.h - 0.4;
        m.inst[q + 2] = z;
        m.inst[q + 3] = s * (1.05 + r2 * 0.75) * (kind === 1 && tints === TINT.bloom ? 0.8 : 1);
        m.inst[q + 4] = t[0];
        m.inst[q + 5] = t[1];
        m.inst[q + 6] = t[2];
        m.inst[q + 7] = r3;
      }
    const gl = this.gl;
    for (const m of this.plants)
      if (m.n) {
        gl.bindBuffer(gl.ARRAY_BUFFER, m.buffers[1]);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.inst, 0, m.n * 8);
      }
  }

  /* ---------- light ---------- */
  #light(t) {
    let i = 0;
    while (i < DAY.length - 2 && DAY[i + 1].t < t) i++;
    const a = DAY[i],
      b = DAY[i + 1],
      k = clamp((t - a.t) / (b.t - a.t), 0, 1);
    const az = mix(-1.25, 0.95, t),
      el = Math.sin(Math.PI * clamp(0.05 + t * 0.945, 0, 1)) * 0.95 + 0.02;
    this.sun = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
    this.sunCol = lerp3(a.sun, b.sun, k);
    this.amb = lerp3(a.amb, b.amb, k);
    const own = EVENING[this.flight?.leg.id];
    const sky = (stop, key, n) => (own && stop.t === 0.91 ? own[n] : stop[key]);
    this.skyTop = lerp3(sky(a, 'top', 0), sky(b, 'top', 0), k);
    this.skyMid = lerp3(sky(a, 'mid', 1), sky(b, 'mid', 1), k);
    this.skyLow = lerp3(sky(a, 'low', 2), sky(b, 'low', 2), k);
    this.dusk = mix(a.dusk, b.dusk, k);
    this.dark = Math.max(this.night, smooth(0.93, 1, t) * 0.8);
    if (this.night > 0) {
      const n = this.night,
        deep = (c, b) => lerp3(c, b, n);
      this.skyTop = deep(this.skyTop, [0.008, 0.016, 0.065]);
      this.skyMid = deep(this.skyMid, [0.035, 0.075, 0.2]);
      this.skyLow = deep(this.skyLow, [0.14, 0.17, 0.32]);
      this.sunCol = deep(this.sunCol, [0.3, 0.36, 0.56]);
      this.amb = deep(this.amb, [0.17, 0.21, 0.36]);
    }
    if (this.flash > 0) {
      const f = this.flash * 0.5;
      this.amb = this.amb.map((v) => v + f);
    }
  }

  /* ---------- camera ---------- */
  camera(dt, f, mode) {
    if (this.shot) return this.#posed(f);
    const c = this.cam,
      turning = clamp(Math.abs(f.turned) * 2, 0, 1),
      aspect = this.w / this.h,
      tall = aspect < 0.8;
    const fast = smooth(26, 50, Math.hypot(f.vx, f.vz));
    const orbit = mode === 'orbit';
    const back = orbit ? 34 : mix(tall ? 21 : 17.5, tall ? 40 : 37, turning) - fast * 2 + Math.min(7, f.flock * 0.07),
      up = orbit ? (this.skyward ? -9 : 9) : mix(4.6, 15, turning);
    const k = c.set ? 1 : 0;
    c.t = (c.t || 0) + dt;
    c.back = k ? damp(c.back, back, 0.9, dt) : back;
    c.up = k ? damp(c.up, up, 0.9, dt) : up;
    let yaw = f.yaw + (orbit ? 0.7 + c.t * 0.11 : 0);
    let d = yaw - c.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    c.yaw = k ? c.yaw + d * (1 - Math.exp(-(orbit ? 1.2 : 2.6 - turning * 0.9) * dt)) : yaw;
    const slope = clamp(f.vy / Math.max(12, f.v), -0.7, 0.7);
    c.slope = k ? damp(c.slope, slope, 2.2, dt) : slope;
    const sy = Math.sin(c.yaw),
      cy = Math.cos(c.yaw),
      pd = -c.slope * 0.55;
    const tx = f.x - sy * c.back * Math.cos(pd),
      tz = f.z + cy * c.back * Math.cos(pd),
      ty = f.y + c.up + Math.sin(pd) * c.back;
    c.x = tx;
    c.z = tz;
    c.y = k ? damp(c.y, ty, 9, dt) : ty;
    const floor =
      Math.max(f.terrain.floor(c.x, c.z), f.terrain.floor(c.x + 8, c.z), f.terrain.floor(c.x, c.z - 8)) + 4.5;
    if (c.y < floor) c.y = floor;
    const ahead = orbit ? 0 : mix(30, 6, turning),
      lx = f.x + sy * ahead - c.x,
      ly = f.y + (orbit ? (this.skyward ? (tall ? -3 : 4) : tall ? -9 : -2) : -1.5 + c.slope * ahead * 0.7) - c.y,
      lz = f.z - cy * ahead - c.z;
    c.fx = lx;
    c.fy = ly;
    c.fz = lz;
    const roll = this.calm || orbit ? 0 : -f.bank * 0.24;
    c.roll = k ? damp(c.roll, roll, 3, dt) : roll;
    const fov = (tall ? 1.12 : 0.84) + (this.calm ? 0 : fast * 0.16);
    c.fov = k ? damp(c.fov, fov, 2, dt) : fov;
    c.set = true;
  }

  /** The still camera: turned round the leader by hand. */
  #posed(f) {
    const c = this.cam,
      p = this.shot,
      a = f.yaw + p.yaw,
      flat = Math.cos(p.pitch) * p.dist;
    c.x = f.x - Math.sin(a) * flat;
    c.z = f.z + Math.cos(a) * flat;
    c.y = Math.max(f.y + Math.sin(p.pitch) * p.dist, f.terrain.floor(c.x, c.z) + 3);
    c.fx = f.x - c.x;
    c.fy = f.y - c.y + p.rise;
    c.fz = f.z - c.z;
    c.yaw = a;
    c.roll = 0;
    c.fov = this.w / this.h < 0.8 ? 1.12 : 0.84;
  }

  /* ---------- frame ---------- */
  #use(name) {
    const gl = this.gl,
      { p, u } = this.prog[name];
    gl.useProgram(p);
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, this.vp);
    if (u.uCam) gl.uniform3f(u.uCam, this.cam.x, this.cam.y, this.cam.z);
    if (u.uTime) gl.uniform1f(u.uTime, this.time % 3600);
    if (u.uSun) gl.uniform3fv(u.uSun, this.sun);
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, this.sunCol);
    if (u.uAmb) gl.uniform3fv(u.uAmb, this.amb);
    if (u.uSkyTop) gl.uniform3fv(u.uSkyTop, this.skyTop);
    if (u.uSkyMid) gl.uniform3fv(u.uSkyMid, this.skyMid);
    if (u.uSkyLow) gl.uniform3fv(u.uSkyLow, this.skyLow);
    if (u.uDusk) gl.uniform1f(u.uDusk, this.dusk);
    if (u.uShade) gl.uniform4fv(u.uShade, this.shades);
    if (u.uDetail) gl.uniform1f(u.uDetail, this.detail > 0.2 ? 1 : 0);
    if (u.uRight) {
      const v = this.view;
      gl.uniform3f(u.uRight, v[0], v[4], v[8]);
      gl.uniform3f(u.uUp, v[1], v[5], v[9]);
    }
    if (u.uH0) {
      gl.uniform1i(u.uH0, 0);
      gl.uniform1i(u.uH1, 1);
    }
    return u;
  }
  #draw(m, n = 0) {
    this.stats.calls++;
    this.stats.tris += (m.count / 3) * (n || 1);
    draw(this.gl, m, n);
  }

  render(dt, view, { mode = 'chase', ink = 1, goalAlpha = 1 } = {}) {
    const gl = this.gl,
      f = this.flight,
      c = this.cam;
    if (!f) return;
    this.time += dt;
    this.stats.calls = 0;
    this.stats.tris = 0;
    this.flash = Math.max(0, this.flash - dt * 4);
    this.camera(dt, f, mode);
    this.#light(f.dayT);
    this.near.update(c.x, c.z - 250);
    this.far.update(c.x, c.z - 1500);
    this.#plants(c.x, c.z - 180);
    const NEAR = 0.6,
      FAR = 14000;
    perspective(this.proj, c.fov, this.w / this.h, NEAR, FAR);
    viewRotation(this.view, c.fx, c.fy, c.fz, c.roll);
    multiply(this.vp, this.proj, this.view);
    this.#invert();
    this.#clouds(f);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms || this.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);

    this.#birds(f, view, dt);
    let u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.near.texH);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.far.texH);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.near.texC);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.far.texC);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.near.texN);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.far.texN);
    gl.activeTexture(gl.TEXTURE6);

    this.#use('birds');
    if (this.fine.n) this.#draw(this.fine, this.fine.n);
    if (this.coarse.n) this.#draw(this.coarse, this.coarse.n);
    u = this.#use('solid');
    for (const m of this.marks) {
      const d = Math.hypot(m.x - c.x, m.z - c.z);
      if (d > 4600) continue;
      const beyond = (m.x - c.x) * c.fx + (m.z - c.z) * c.fz;
      if (beyond < 0 && d > 420) continue;
      gl.uniform4f(u.uAt, m.x, m.y, m.z, m.rot);
      gl.uniform4f(u.uSpin, m.spin ? m.spin[0] : 0, 0, 0, m.spin ? this.time * m.spin[1] : 0);
      gl.uniform1f(u.uGlow, 0);
      this.#draw(m.mesh);
    }
    for (const b of f.world.balloons)
      this.#actor(u, `balloon:${b.look}`, b.x, b.y, b.z, b.phase + this.time * 0.03, 2600);
    for (const a of view.actors || []) this.#actor(u, a.kind, a.x, a.y, a.z, a.rot || 0, a.far || 1500, a.glow || 0);
    u = this.#use('plants');
    gl.uniform1f(u.uRange, this.plantRange);
    for (const m of this.plants) if (m.n) this.#draw(m, m.n);

    u = this.#use('terrain');
    gl.uniform1i(u.uC0, 2);
    gl.uniform1i(u.uC1, 3);
    gl.uniform1i(u.uN0, 4);
    gl.uniform1i(u.uN1, 5);
    const cells = [7, 14, 28, 56, 112, 224];
    let hx = 0,
      hz = 0,
      hr = 0;
    this.levels = [];
    for (let i = 0; i < cells.length; i++) {
      const s = cells[i],
        x = Math.round(c.x / (2 * s)) * 2 * s,
        z = Math.round(c.z / (2 * s)) * 2 * s,
        half = 48 * s;
      gl.uniform4f(u.uLevel, s, x, z, half);
      gl.uniform4f(u.uHole, hx, hz, hr, 0);
      this.#draw(i ? this.ring : this.grid);
      hx = x;
      hz = z;
      hr = half;
    }
    u = this.#use('water');
    gl.uniform1f(u.uMilk, this.milk);
    for (const s of [40, 280]) {
      gl.uniform4f(u.uLevel, s, Math.round(c.x / s) * s, Math.round(c.z / s) * s, 0);
      this.#draw(s === 40 ? this.grid : this.ring);
    }
    u = this.#use('puffs');
    if (this.puffN) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.puffs.buffers[1]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.puffData, 0, this.puffN * 8);
      this.#draw(this.puffs, this.puffN);
    }
    // Tiles.
    u = this.#use('plates');
    for (const t of f.world.tiles) {
      const gone = t.taken ? t.gone || 0 : 0;
      if (gone >= 1) continue;
      const d = Math.hypot(t.x - c.x, t.z - c.z);
      if (d > 1500) continue;
      gl.bindTexture(gl.TEXTURE_2D, this.#tile(view.tileBase + t.id));
      gl.uniform1i(u.uTex, 6);
      gl.uniform4f(u.uAt, t.x, t.y + Math.sin(this.time * 1.2 + t.id) * 1.4, t.z, 6.5 * (1 + gone * 1.4));
      gl.uniform4f(u.uTurn, this.time * (0.7 + gone * 7), 0, 0, 0);
      gl.uniform1f(u.uKind, 0);
      gl.uniform1f(u.uAlpha, t.old ? 0.6 : 1);
      if (gone < 0.7) this.#draw(this.plate);
    }
    // Sky last, only where nothing was painted.
    u = this.#use('sky');
    gl.uniformMatrix4fv(u.uInv, false, this.inv);
    gl.uniform1f(u.uNight, this.dark);
    gl.uniform1f(u.uBow, this.bow * (1 - this.dusk));
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.stats.calls++;

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.depthMask(false);
    this.#use('shadows');
    if (this.shade.n) this.#draw(this.shade, this.shade.n);
    this.#roads(f);
    this.#lift(f);
    u = this.#use('rain');
    for (const s of f.world.storms) {
      if (Math.hypot(s.x - c.x, s.z - c.z) > 3200) continue;
      const g = f.terrain.floor(s.x, s.z);
      gl.uniform4f(u.uAt, s.x, 0, s.z, s.r);
      gl.uniform2f(u.uSpan, g, s.base);
      gl.uniform1f(u.uFlash, this.calm ? 0 : s.flash);
      if (s.kind === 'dust') gl.uniform4f(u.uTint, 0.78, 0.46, 0.22, 1);
      else gl.uniform4f(u.uTint, 0.33, 0.37, 0.56, 0);
      this.#draw(this.tube);
    }
    const goal = f.world.goal;
    if (goal && goalAlpha > 0) {
      u = this.#use('plates');
      const d = Math.hypot(goal.x - c.x, goal.z - c.z),
        y = f.terrain.floor(goal.x, goal.z) + 150;
      gl.uniform4f(u.uAt, goal.x, y, goal.z, 46 + d * 0.012);
      gl.uniform4f(u.uTurn, 0, 1, 0, 0);
      gl.uniform1f(u.uKind, 1);
      gl.uniform1f(u.uAlpha, goalAlpha * smooth(60, 300, d) * 0.92);
      this.#draw(this.plate);
    }
    this.#specks(dt, f);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    if (this.ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo);
      gl.blitFramebuffer(
        0,
        0,
        this.w,
        this.h,
        0,
        0,
        this.w,
        this.h,
        gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT,
        gl.NEAREST,
      );
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    const { p, u: q } = this.prog.post;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.uniform1i(q.uColor, 0);
    gl.uniform1i(q.uDepth, 1);
    gl.uniform2f(q.uTexel, 1 / this.w, 1 / this.h);
    gl.uniform2f(q.uNF, NEAR, FAR);
    gl.uniform1f(q.uTime, this.time);
    gl.uniform1f(q.uInk, this.detail > 0.2 ? ink * Math.max(1, this.h / 900) : 0);
    gl.uniform1f(q.uVig, f.strain * 0.5);
    gl.uniform1f(q.uFlash, this.calm ? 0 : this.flash);
    gl.uniform1f(q.uGrain, 1);
    // Light shafts only where there is a sun to throw them and strength to draw them.
    const ray = this.project(
        c.x + this.sun[0] * 900,
        c.y + this.sun[1] * 900,
        c.z + this.sun[2] * 900,
        (this.rayAt ||= {}),
      ),
      out = Math.max(Math.abs(ray.x), Math.abs(ray.y));
    const power =
      ray.behind || this.msaa < 2 ? 0 : (1 - smooth(0.9, 1.5, out)) * (0.55 + this.dusk * 0.6) * (1 - this.night);
    gl.uniform4f(q.uRay, ray.x * 0.5 + 0.5, ray.y * 0.5 + 0.5, power, this.w / this.h);
    gl.uniform3f(q.uRayCol, this.sunCol[0] * 0.34, this.sunCol[1] * 0.3, this.sunCol[2] * 0.22);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.stats.calls++;
  }

  #actor(u, name, x, y, z, rot, far, glow = 0) {
    const gl = this.gl;
    if (Math.hypot(x - this.cam.x, z - this.cam.z) > far) return;
    let m = this.actors.get(name);
    if (!m) {
      m = vao(gl, [
        {
          data: buildActor(name),
          layout: [
            [0, 3],
            [1, 3],
            [2, 4],
          ],
        },
      ]);
      this.actors.set(name, m);
    }
    gl.uniform4f(u.uAt, x, y, z, rot);
    gl.uniform4f(u.uSpin, 0, 0, 0, 0);
    gl.uniform1f(u.uGlow, glow);
    this.#draw(m);
  }

  #invert() {
    // inverse of proj*rotation
    const p = this.proj,
      v = this.view,
      o = this.inv;
    const ix = 1 / p[0],
      iy = 1 / p[5];
    // direction = R^T * (x*ix, y*iy, -1); written as a matrix applied to (x, y, 1, 1)
    o[0] = v[0] * ix;
    o[1] = v[4] * ix;
    o[2] = v[8] * ix;
    o[3] = 0;
    o[4] = v[1] * iy;
    o[5] = v[5] * iy;
    o[6] = v[9] * iy;
    o[7] = 0;
    o[8] = -v[2];
    o[9] = -v[6];
    o[10] = -v[10];
    o[11] = 0;
    o[12] = 0;
    o[13] = 0;
    o[14] = 0;
    o[15] = 1;
  }

  #tile(index) {
    if (this.tileTex.has(index)) return this.tileTex.get(index);
    const gl = this.gl,
      cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    paintTile(cv.getContext('2d'), 256, index);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.tileTex.set(index, t);
    return t;
  }

  #birds(f, view, dt) {
    const c = this.cam,
      fine = this.fine,
      coarse = this.coarse,
      shade = this.shade;
    fine.n = coarse.n = shade.n = 0;
    const K = 2.3;
    const put = (m, b, scale, kind = 0) => {
      if (m.n >= m.cap) return;
      const q = m.n++ * 12,
        a = m.inst;
      a[q] = b.x;
      a[q + 1] = b.y;
      a[q + 2] = b.z;
      a[q + 3] = scale;
      a[q + 4] = b.yaw;
      a[q + 5] = b.pitch;
      a[q + 6] = b.bank;
      a[q + 7] = b.phase;
      a[q + 8] = b.flap;
      a[q + 9] = kind;
      a[q + 10] = b.tint || 0;
      a[q + 11] = b.tuck || 0;
    };
    const add = (b, scale, kind) => {
      const d = Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z);
      scale *= smooth(10, 21, d);
      if (scale <= 0.01) return;
      put(d < 44 && kind !== 1 && fine.n < fine.cap ? fine : coarse, b, scale, kind);
      if (d < 700) put(shade, b, scale, kind);
    };
    this.heroPhase = (this.heroPhase || 0) + dt * (5 + f.flap * 6.5);
    add(
      {
        x: f.x,
        y: f.y,
        z: f.z,
        yaw: f.yaw,
        pitch: f.pitch,
        bank: f.bank,
        phase: this.heroPhase,
        flap: f.flap,
        tint: 0,
        tuck: smooth(33, 47, f.v),
      },
      K,
      this.look,
    );
    const others = this.look === 2 ? 2 : 0;
    for (const b of view.birds) add(b, K * (0.92 + b.r * 0.12), others);
    for (const b of view.leaving) add(b, K * 0.95, others);
    if (view.ghost) add({ ...view.ghost, phase: this.time * 6, flap: 0.02 }, K, 3);
    for (const b of view.extras || []) add(b, K * (b.size || 1), b.kind);
    for (const t of f.world.thermals) {
      const g = t.guests;
      if (!g || g.joined || Math.hypot(t.x - c.x, t.z - c.z) > 2300) continue;
      const y0 = t.ground + (t.top - t.ground) * g.up;
      for (let i = 0; i < g.n; i++) {
        const a = t.spin * (this.time * 0.42 + i * 2.4 + g.phase),
          R = t.r * (0.42 + ((i * 7) % 5) * 0.06);
        add(
          {
            x: t.x + Math.cos(a) * R,
            y: y0 + ((i * 11) % 7) * 5 - 15,
            z: t.z + Math.sin(a) * R,
            yaw: a + (t.spin > 0 ? Math.PI : 0),
            pitch: 0.05,
            bank: t.spin * 0.5,
            phase: this.time * 6 + i,
            flap: 0.02,
            tint: g.warm * 0.5,
          },
          K,
          0,
        );
      }
    }
    for (const e of f.world.eagles)
      add(
        {
          x: e.x,
          y: e.y,
          z: e.z,
          yaw: e.yaw,
          pitch: 0,
          bank: e.bank || 0,
          phase: this.time * 7,
          flap: e.state === 'circle' ? 0.03 : 0.5,
          tint: 0,
        },
        3.0,
        1,
      );
    const gl = this.gl;
    for (const m of [fine, coarse, shade])
      if (m.n) {
        gl.bindBuffer(gl.ARRAY_BUFFER, m.buffers[1]);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.inst, 0, m.n * 12);
      }
  }

  #clouds(f) {
    const c = this.cam,
      list = [];
    this.shades ||= new Float32Array(48);
    this.shades.fill(0);
    let sh = 0;
    const add = (id, x, y, z, r, dark, fade = 1) => {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d > 6500) return;
      list.push({ id, x, y, z, r, dark, d, fade });
    };
    for (const t of f.world.thermals)
      if (t.cloud)
        add(
          t.id,
          t.x + f.world.wind.x * (t.top - t.ground) * 0.05,
          t.top + 34,
          t.z + f.world.wind.z * (t.top - t.ground) * 0.05,
          t.r * 0.86,
          0,
        );
    for (const s of f.world.storms)
      if (s.kind !== 'dust') add(s.id + 5000, s.x, s.base + 30, s.z, s.r * 1.12, s.kind === 'rain' ? 0.42 : 1);
    // Scenery clouds far out and high.
    const gx = Math.floor(c.x / 1500),
      gz = Math.floor(c.z / 1500);
    for (let j = -4; j <= 1; j++)
      for (let i = -3; i <= 3; i++) {
        const r = rand2(gx + i, gz + j, 71);
        if (r > 0.6) continue;
        const x = (gx + i + rand2(gx + i, gz + j, 72)) * 1500;
        if (Math.abs(x) < 750) continue;
        add(
          9000 + (((gx + i) * 31 + (gz + j) * 17) & 511),
          x,
          f.leg.thermals.top + 130 + r * 420,
          (gz + j + rand2(gx + i, gz + j, 73)) * 1500,
          110 + r * 170,
          0,
        );
      }
    list.sort((a, b) => a.d - b.d);
    let n = 0;
    const D = this.puffData;
    const drop = this.sun[1] > 0.12 ? 1 : 0;
    for (const k of list) {
      if (sh < 12 && k.id < 9000 && k.d < 1800) {
        const h = k.y - 20,
          s = Math.max(0.35, this.sun[1]);
        this.shades.set(
          [k.x - (this.sun[0] / s) * h * 0.55 * drop, k.z - (this.sun[2] / s) * h * 0.55 * drop, k.r * 1.15, 0],
          sh * 4,
        );
        sh++;
      }
      const far = k.d > 3000,
        count = far ? 7 : 13;
      if (n + count + 3 > 900) break;
      for (let i = 0; i < count; i++) {
        const a = rand2(k.id, i, 5),
          b = rand2(k.id, i, 6),
          e = rand2(k.id, i, 7),
          t = count > 1 ? i / (count - 1) : 0.5,
          mid = 1 - Math.abs(t * 2 - 1);
        const q = n++ * 8,
          rad = k.r * (0.3 + 0.32 * mid + a * 0.12);
        D[q] = k.x + (t * 2 - 1) * k.r * 1.12;
        D[q + 1] = k.y + mid * k.r * 0.42 * b + rad * 0.3 - 4;
        D[q + 2] = k.z + (e - 0.5) * k.r * 1.25;
        D[q + 3] = rad;
        D[q + 4] = a;
        D[q + 5] = k.dark;
        D[q + 6] = 1.12;
        D[q + 7] = k.fade;
      }
      for (let i = 0; i < 2; i++) {
        const q = n++ * 8,
          s = i ? 1 : -1,
          e = rand2(k.id, i, 9);
        D[q] = k.x + s * k.r * (1.35 + e * 0.3);
        D[q + 1] = k.y - 2 - e * 6;
        D[q + 2] = k.z + (e - 0.5) * k.r;
        D[q + 3] = k.r * 0.2;
        D[q + 4] = i ? 0.9 : 0.1;
        D[q + 5] = k.dark;
        D[q + 6] = 3.1;
        D[q + 7] = k.fade;
      }
    }
    this.puffN = n;
  }

  #lift(f) {
    const gl = this.gl,
      D = this.liftData,
      c = this.cam;
    let n = 0;
    const sight = f.tally.sight;
    const u = this.#use('lift');
    for (const t of f.world.thermals) {
      const d = Math.hypot(t.x - f.x, t.z - f.z);
      if (n >= 40 || d > 2600 || t.z > f.z + 400) continue;
      const near = 1 - smooth(420 * sight, 950 * sight, d),
        known = Math.min(1, t.known / 1.5),
        guide = t.guests && !t.guests.joined ? 0.1 : 0;
      const a =
        Math.max(t.devil ? near * 0.8 : near * 0.62, known * 0.95, d < 1900 * sight ? 0.1 + guide : 0) * f.sunPower;
      if (a < 0.03) continue;
      const q = n++ * 12;
      D[q] = t.x;
      D[q + 1] = t.ground;
      D[q + 2] = t.z;
      D[q + 3] = t.r;
      D[q + 4] = t.top;
      D[q + 5] = t.spin;
      D[q + 6] = t.phase;
      D[q + 7] = a;
      D[q + 8] = f.world.wind.x;
      D[q + 9] = f.world.wind.z;
      D[q + 10] = t.devil ? 1 : 0;
      D[q + 11] = 0;
    }
    if (!n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lift.buffers[1]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 12);
    this.#draw(this.lift, n);
  }

  #roads(f) {
    const gl = this.gl,
      u = this.#use('roads'),
      c = this.cam;
    for (const [id, m] of this.roads)
      if (!f.world.ribbons.includes(m.src)) {
        this.#free(m);
        this.roads.delete(id);
      }
    for (const r of f.world.ribbons) {
      const a = r.points[0],
        b = r.points[r.points.length - 1];
      if (b.z > c.z + 200 || a.z < c.z - 2600) continue;
      let m = this.roads.get(r.id);
      if (!m) {
        const out = [],
          P = r.points,
          dense = [];
        for (let i = 0; i + 1 < P.length; i++)
          for (let k = 0; k < 4; k++) {
            const t = k / 4;
            dense.push([mix(P[i].x, P[i + 1].x, t), mix(P[i].y, P[i + 1].y, t), mix(P[i].z, P[i + 1].z, t)]);
          }
        let len = 0;
        const T = dense.map((p, i) => {
          const q = dense[Math.min(dense.length - 1, i + 1)],
            o = dense[Math.max(0, i - 1)],
            d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]],
            l = Math.hypot(...d);
          const at = len;
          len += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
          return { p, t: d.map((v) => v / l), at };
        });
        for (let s = 0; s < 6; s++)
          for (let i = 0; i + 1 < T.length; i++) {
            const A = T[i],
              B = T[i + 1],
              V = (o, y) => out.push(...o.p, ...o.t, o.at, y, 3.4, (s / 6) * 6.2832);
            V(A, -1);
            V(B, -1);
            V(B, 1);
            V(A, -1);
            V(B, 1);
            V(A, 1);
          }
        m = vao(gl, [
          {
            data: new Float32Array(out),
            layout: [
              [0, 3],
              [1, 3],
              [2, 4],
            ],
          },
        ]);
        m.src = r;
        m.len = len;
        this.roads.set(r.id, m);
      }
      gl.uniform1f(u.uAlpha, 0.85);
      gl.uniform2f(u.uEnds, m.len, 0);
      this.#draw(m);
    }
  }

  #specks(dt, f) {
    const M = this.motes,
      c = this.cam,
      limit = this.calm ? 120 : 420;
    const t = f.air.thermal;
    if (t && dt > 0)
      for (let i = 0; i < 3 && M.length < limit; i++) {
        const a = Math.random() * 6.28,
          r = Math.sqrt(Math.random()) * t.r;
        M.push({
          x: t.x + Math.cos(a) * r,
          y: f.y - 40 + Math.random() * 60,
          z: t.z + Math.sin(a) * r,
          vx: -Math.sin(a) * t.spin * 7,
          vy: t.w * 0.9,
          vz: Math.cos(a) * t.spin * 7,
          life: 4,
          s: 0.5 + Math.random() * 0.5,
          c: 0,
        });
      }
    if (f.v > 34 && !this.calm && M.length < limit)
      for (let i = 0; i < 2; i++)
        M.push({
          x: f.x + f.vx * 1.4 + (Math.random() - 0.5) * 60,
          y: f.y + (Math.random() - 0.5) * 34,
          z: f.z + f.vz * 1.4 + (Math.random() - 0.5) * 60,
          vx: 0,
          vy: 0,
          vz: 0,
          life: 1.8,
          s: 0.34,
          c: 1,
        });
    let n = 0;
    const D = this.speckData;
    for (const w of f.world.swarms) {
      if (w.eaten >= 1 || Math.hypot(w.x - c.x, w.z - c.z) > 1500) continue;
      const m = this.calm ? 40 : 90;
      for (let i = 0; i < m; i++) {
        const a = i * 2.4 + this.time * (0.7 + (i % 5) * 0.13) + w.seed,
          e = Math.sin(i * 1.7 + this.time * 0.9) * 0.8,
          R = w.r * (0.35 + ((i * 37) % 100) / 150);
        const q = n++ * 8;
        D[q] = w.x + Math.cos(a) * R + Math.sin(this.time * 5 + i) * 1.5;
        D[q + 1] = w.y + e * w.r * 0.6;
        D[q + 2] = w.z + Math.sin(a) * R;
        D[q + 3] = 1.5;
        const g = i % 3 === 0;
        D[q + 4] = g ? 0.62 : 0.2;
        D[q + 5] = g ? 0.66 : 0.3;
        D[q + 6] = g ? 0.16 : 0.08;
        D[q + 7] = 0.95;
      }
    }
    for (let i = M.length - 1; i >= 0; i--) {
      const m = M[i];
      m.life -= dt;
      if (m.life <= 0) {
        M[i] = M[M.length - 1];
        M.pop();
        continue;
      }
      if (m.fall) {
        m.vy -= m.fall * dt;
        m.vx *= 1 - dt * 0.9;
        m.vz *= 1 - dt * 0.9;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
      if (n >= 1500) break;
      const q = n++ * 8,
        a = Math.min(1, m.life);
      D[q] = m.x;
      D[q + 1] = m.y;
      D[q + 2] = m.z;
      D[q + 3] = m.s;
      if (m.c === 1) {
        D[q + 4] = D[q + 5] = 1;
        D[q + 6] = 0.95;
      } else if (m.c >= 3) {
        const p = SPARK[(m.c - 3) % SPARK.length];
        D[q + 4] = p[0];
        D[q + 5] = p[1];
        D[q + 6] = p[2];
      } else if (m.c === 2) {
        D[q + 4] = 1;
        D[q + 5] = 0.45;
        D[q + 6] = 0.35;
      } else {
        D[q + 4] = 1;
        D[q + 5] = 0.83;
        D[q + 6] = 0.45;
      }
      D[q + 7] = a * 0.9;
    }
    if (!n) return;
    const gl = this.gl,
      u = this.#use('specks');
    gl.uniform1f(u.uPx, (this.h / Math.tan(c.fov / 2)) * 0.5);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.specks.buffers[0]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 8);
    gl.bindVertexArray(this.specks.v);
    gl.drawArrays(gl.POINTS, 0, n);
    this.stats.calls++;
  }

  burst(x, y, z, count, color = 0) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28,
        b = Math.random() * 2 - 1,
        r = 9 + Math.random() * 16;
      this.motes.push({
        x,
        y,
        z,
        vx: Math.cos(a) * r + (this.flight?.vx || 0) * 0.8,
        vy: b * r,
        vz: Math.sin(a) * r + (this.flight?.vz || 0) * 0.8,
        life: 0.8 + Math.random(),
        s: 0.7,
        c: color,
      });
    }
  }

  /** A shell of sparks that opens and falls, for a festive night. */
  firework(x, y, z, color) {
    if (this.motes.length > 700) return;
    for (let i = 0; i < 90; i++) {
      const u = Math.random() * 2 - 1,
        a = Math.random() * 6.28,
        k = Math.sqrt(1 - u * u) * (34 + (i % 3) * 5);
      this.motes.push({
        x,
        y,
        z,
        vx: Math.cos(a) * k,
        vy: u * 38 + 5,
        vz: Math.sin(a) * k,
        life: 1.7 + Math.random() * 0.9,
        s: 3.2,
        fall: 13,
        c: 3 + ((color + (i % 5 === 0 ? 1 : 0)) % SPARK.length),
      });
    }
  }

  /** Screen position of a world point, for HUD arrows. */
  project(x, y, z, out) {
    const m = this.vp,
      c = this.cam,
      rx = x - c.x,
      ry = y - c.y,
      rz = z - c.z;
    const w = m[3] * rx + m[7] * ry + m[11] * rz;
    out.x = (m[0] * rx + m[4] * ry + m[8] * rz) / Math.abs(w || 1);
    out.y = (m[1] * rx + m[5] * ry + m[9] * rz) / Math.abs(w || 1);
    out.behind = w <= 0;
    return out;
  }
  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
