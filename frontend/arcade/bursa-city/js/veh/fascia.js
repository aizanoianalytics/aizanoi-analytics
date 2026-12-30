/** Dashboards for cars whose model has only a plain box there: pad, vents, radio, heater knobs, glovebox, gear lever. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { RADIO } from '../data/radio.js';
import { CABIN } from './models.js';

const W = 512;
const H = 128;
const PAD = [0.024, 0.0235, 0.024];
const FACE = [0.034, 0.033, 0.033];
const DEEP = [0.008, 0.008, 0.009];
const KEY = [0.02, 0.02, 0.022];
const MARK = [0.5, 0.5, 0.48];
const SILVER = [0.15, 0.152, 0.158];

/**
 * In car space: x left, y up, z ahead.
 * dial: where the instruments stand if not on the face.
 * w half the width; z, y: rear face and upper edge of the model's own box; front: where the pad meets the windscreen [z, y]; end: lower edge.
 * stack: [middle x, rear face z, upper edge, lower edge, half width]; vents: [x, y, z]; glove: [x from, x to, y from, y to, z]; lever: [x, z, floor, top].
 */
const SALOON = { w: 0.72, z: 0.76, y: 0.9, front: [1.12, 0.93], end: 0.54, stack: [0, 0.715, 0.86, 0.5, 0.125], glove: [-0.6, -0.19, 0.6, 0.735, 0.74], vents: [[0.62, 0.81, 0.75], [-0.6, 0.81, 0.75]], lever: [0, 0.5, 0.27, 0.6] };
const FASCIAS = {
  civik: { ...SALOON, front: [1.14, 0.95] },
  kestrel: { ...SALOON, trim: [0.05, 0.05, 0.052] },
  bavyer: { ...SALOON, w: 0.76, z: 0.72, front: [1.1, 0.95], stack: [0, 0.675, 0.86, 0.5, 0.125], glove: [-0.62, -0.19, 0.6, 0.735, 0.7], vents: [[0.64, 0.81, 0.71], [-0.62, 0.81, 0.71]], lever: [0, 0.46, 0.27, 0.6] },
  dobla: { ...SALOON, w: 0.74, y: 1.06, end: 0.76, front: [1.2, 1.085], stack: [0, 0.61, 1.055, 0.73, 0.125], glove: [-0.64, -0.19, 0.8, 0.91, 0.74], vents: [[0.63, 0.98, 0.75], [-0.62, 0.98, 0.75]], lever: null },
  ambulans: { w: 1.02, z: 2.12, y: 1.5, front: [2.5, 1.46], end: 0.92, stack: [0, 2.06, 1.42, 0.95, 0.15], glove: [-0.92, -0.3, 1.08, 1.28, 2.1], vents: [[0.9, 1.38, 2.11], [-0.88, 1.38, 2.11]], lever: [0.16, 1.98, 0.9, 1.2] },
  citybus: { w: 1.2, z: 4.37, dial: 4.31, y: 1.33, front: [4.55, 1.28], end: 1.1, stack: [0.12, 4.2, 1.31, 0.87, 0.15], glove: [-1.1, -0.4, 0.86, 1.08, 4.24], vents: [[1.02, 1.23, 4.36], [-0.3, 1.23, 4.36], [-0.85, 1.23, 4.36]] },
  kamyon: { tone: 4, turn: 0.41, stack: [0.2, 3.415, 1.8, 1.585, 0.115], glove: [-0.95, -0.46, 1.6, 1.76, 3.5], vents: [[-0.56, 1.85, 3.55], [-0.86, 1.85, 3.55]] },
  minibus: { tone: 2, stack: [0, 1.345, 1.505, 1.275, 0.115], glove: [-0.56, -0.16, 1.05, 1.22, 1.1], vents: [[-0.24, 1.43, 1.405], [-0.62, 1.42, 1.44]] },
  transa: { screen: [0, 1.505, 1.318, 0.1] },
};

class Mould {
  constructor() {
    this.pos = [];
    this.col = [];
    this.uv = [];
    this.idx = [];
    this.turn = [0, 0];
  }

  point(p, colour, u = 2, v = 0) {
    this.pos.push(p[0], p[1], p[2] + (p[0] - this.turn[0]) * this.turn[1]);
    this.col.push(...colour);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  /** Corners counter-clockwise as the driver sees them; uv only for the screen. */
  quad(a, b, c, d, colour, uv) {
    const [i, j, k, l] = [a, b, c, d].map((p, n) => this.point(p, colour, ...(uv?.[n] ?? [])));
    this.idx.push(i, j, k, i, k, l);
  }

  /** A box without its far side, its edge towards the driver cut off by `cut`. */
  box(x0, x1, y0, y1, z0, z1, colour, cut = 0) {
    const [a0, a1, b0, b1, m] = [x0 + cut, x1 - cut, y0 + cut, y1 - cut, z0 + cut];
    // Left is +x: seen from the seat it lies on the left.
    this.quad([a1, b0, z0], [a0, b0, z0], [a0, b1, z0], [a1, b1, z0], colour);
    const near = [[a1, b0, z0], [a0, b0, z0], [a0, b1, z0], [a1, b1, z0]];
    const edge = [[x1, y0, m], [x0, y0, m], [x0, y1, m], [x1, y1, m]];
    const far = edge.map(([x, y]) => [x, y, z1]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (cut) this.quad(edge[i], edge[j], near[j], near[i], colour);
      this.quad(far[i], far[j], edge[j], edge[i], colour);
    }
  }

  /** A round knob looking at the driver, with a mark on it. */
  knob(x, y, z, r, deep, turn = 0) {
    const N = 18;
    const ring = (q, d, colour) => Array.from({ length: N }, (_, i) => {
      const a = (i / N) * 2 * Math.PI;
      return this.point([x - Math.sin(a) * q, y + Math.cos(a) * q, z - d], colour);
    });
    const rings = [ring(r * 1.25, 0, SILVER), ring(r * 1.25, 0.003, SILVER), ring(r, 0.003, KEY), ring(r * 0.9, deep, KEY), ring(r * 0.8, deep, KEY)];
    for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 4]])
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        this.idx.push(rings[p][i], rings[q][i], rings[q][j], rings[p][i], rings[q][j], rings[p][j]);
      }
    const mid = this.point([x, y, z - deep], KEY);
    for (let i = 0; i < N; i++) this.idx.push(mid, rings[4][(i + 1) % N], rings[4][i]);
    const at = (q, side) => [x - Math.sin(turn) * q - Math.cos(turn) * side, y + Math.cos(turn) * q - Math.sin(turn) * side, z - deep - 0.0008];
    this.quad(at(r * 0.25, -0.0012), at(r * 0.25, 0.0012), at(r * 0.75, 0.0012), at(r * 0.75, -0.0012), MARK);
  }

  vent(x, y, z, w = 0.058, h = 0.03) {
    this.box(x - w, x + w, y - h, y + h, z - 0.012, z + 0.01, KEY, 0.004);
    this.box(x - w + 0.007, x + w - 0.007, y - h + 0.007, y + h - 0.007, z - 0.0124, z, DEEP);
    for (let i = -1.5; i < 2; i++) {
      const at = y + i * (h - 0.007) * 0.5;
      this.quad([x + w - 0.007, at - 0.002, z - 0.0175], [x - w + 0.007, at - 0.002, z - 0.0175], [x - w + 0.007, at + 0.003, z - 0.0126], [x + w - 0.007, at + 0.003, z - 0.0126], FACE);
    }
    this.box(x - 0.004, x + 0.004, y - 0.009, y + 0.009, z - 0.021, z - 0.012, SILVER, 0.001);
  }

  /** The lit face of the radio, `h` high. */
  screen(x, y, z, h) {
    const w = h * 2;
    this.box(x - w - 0.007, x + w + 0.007, y - h / 2 - 0.007, y + h / 2 + 0.007, z - 0.004, z + 0.02, KEY, 0.003);
    this.quad([x + w, y - h / 2, z - 0.0046], [x - w, y - h / 2, z - 0.0046], [x - w, y + h / 2, z - 0.0046], [x + w, y + h / 2, z - 0.0046], [1, 1, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  /** Upper pad from the windscreen to a rounded lip above the instruments. */
  pad({ w, z, y, front }) {
    const line = [[z, y - 0.045], [z - 0.024, y - 0.034], [z - 0.034, y - 0.022], [z - 0.036, y - 0.006], [z - 0.028, y + 0.01], [z - 0.008, y + 0.021], [z + 0.03, y + 0.028], front];
    const N = 14;
    const rows = line.map(([a, b]) => Array.from({ length: N + 1 }, (_, i) => {
      const u = (i / N) * 2 - 1;
      // It falls away a little towards the doors.
      return this.point([-u * w, b - 0.02 * u ** 4, a + 0.03 * u ** 4], PAD);
    }));
    for (let r = 0; r + 1 < rows.length; r++)
      for (let i = 0; i < N; i++) this.idx.push(rows[r][i], rows[r][i + 1], rows[r + 1][i + 1], rows[r][i], rows[r + 1][i + 1], rows[r + 1][i]);
  }

  stack([x, z, top, end, w], deep) {
    this.box(x - w, x + w, end, top, z, z + deep, FACE, 0.012);
    const h = w * 0.36;
    // The screen on top, where the right arm does not hide it.
    let y = top - 0.022 - h / 2;
    this.screen(x, y, z, h);
    y -= h / 2 + 0.042;
    this.vent(x + w * 0.47, y, z, w * 0.4, 0.024);
    this.vent(x - w * 0.47, y, z, w * 0.4, 0.024);
    y -= 0.042;
    for (let i = 0; i < 6; i++) {
      const at = x + (2.5 - i) * w * 0.28;
      this.box(at - w * 0.115, at + w * 0.115, y - 0.007, y + 0.007, z - 0.005, z, i === 5 ? [0.3, 0.012, 0.01] : KEY, 0.0015);
      this.box(at - 0.004, at + 0.004, y - 0.001, y + 0.001, z - 0.0055, z, MARK);
    }
    y -= 0.042;
    [-0.9, 0.3, 1.1].forEach((turn, i) => this.knob(x + (1 - i) * w * 0.56, y, z, 0.017, 0.016, turn));
    y -= 0.034;
    if (y - end > 0.05) this.box(x - w * 0.8, x + w * 0.8, end + 0.02, y, z - 0.0008, z, DEEP);
  }

  glove([x0, x1, y0, y1, z]) {
    this.box(x0, x1, y0, y1, z, z + 0.05, FACE, 0.008);
    const m = (x0 + x1) / 2;
    this.box(m - 0.05, m + 0.05, y1 - 0.032, y1 - 0.014, z - 0.004, z, KEY, 0.003);
  }

  lever([x, z, floor, top]) {
    this.box(x - 0.07, x + 0.07, floor, top - 0.13, z - 0.2, z + 0.32, FACE, 0.012);
    this.box(x - 0.035, x + 0.035, top - 0.13, top - 0.09, z - 0.035, z + 0.035, DEEP, 0.018);
    this.box(x - 0.006, x + 0.006, top - 0.1, top - 0.03, z - 0.006, z + 0.006, SILVER);
    this.box(x - 0.021, x + 0.021, top - 0.04, top + 0.012, z - 0.021, z + 0.021, KEY, 0.01);
  }

  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

function build(f) {
  const m = new Mould();
  if (f.w) {
    m.pad(f);
    m.box(-f.w, f.w, f.end, f.y - 0.03, f.z - 0.004, f.z + 0.03, FACE);
    const y = f.glove[3] + 0.02;
    m.box(-f.w + 0.02, f.stack[0] - f.stack[4], y - 0.006, y + 0.006, f.z - 0.012, f.z, f.trim ?? SILVER, 0.003);
  }
  // A dashboard that curves round the driver turns its middle towards the seat.
  if (f.turn) m.turn = [f.stack[0], f.turn];
  if (f.stack) m.stack(f.stack, f.w ? f.z - f.stack[1] + 0.02 : 0.07);
  m.turn = [0, 0];
  if (f.glove) m.glove(f.glove);
  for (const at of f.vents ?? []) m.vent(...at);
  if (f.lever) m.lever(f.lever);
  if (f.screen) m.screen(...f.screen);
  return m.done();
}

export class Fascia {
  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    this.c = canvas.getContext('2d');
    this.map = new THREE.CanvasTexture(canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.glow = { value: 0 };
    /** How bright the plastic is. */
    this.tone = { value: 1 };
    this.material = patch(new THREE.MeshStandardMaterial({ map: this.map, vertexColors: true, roughness: 0.72, metalness: 0 }), {
      key: 'fascia',
      uniforms: { uCabin: CABIN, uGlow: this.glow, uTone: this.tone },
      fragment: 'uniform float uCabin, uGlow, uTone;',
      fs: {
        '-map_fragment': 'if (vMapUv.x < 1.5) diffuseColor *= texture2D(map, vMapUv);',
        emissivemap_fragment: 'totalEmissiveRadiance = diffuseColor.rgb * (vMapUv.x < 1.5 ? uGlow : 0.) + (vMapUv.x < 1.5 ? vec3(0.) : (diffuseColor.rgb * uTone + .02) * uCabin * (.5 + .5 * abs(normalize(vNormal).y)));',
      },
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.made = {};
    this.state = '';
  }

  /** How far ahead the instruments may lie, undefined for cars with a dashboard of their own. */
  static face(id) {
    const f = FASCIAS[id];
    return f?.w ? f.dial ?? f.z : undefined;
  }

  use(v) {
    this.mesh.removeFromParent();
    if (!v || !FASCIAS[v.id]) return;
    this.mesh.geometry = this.made[v.id] ??= build(FASCIAS[v.id]);
    this.tone.value = FASCIAS[v.id].tone ?? 1;
    v.look.group.add(this.mesh);
  }

  update(v, body, day) {
    if (!this.mesh.parent) return;
    this.mesh.matrix.copy(body);
    this.mesh.matrixWorldNeedsUpdate = true;
    this.glow.value = 0.2 + 0.35 * day;
    const station = RADIO[v.radioStation];
    const minutes = Math.floor(G.sky.hour * 60);
    const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const state = `${station?.id} ${clock}`;
    if (state === this.state) return;
    this.state = state;
    this.draw(station, clock);
  }

  draw(station, clock) {
    const { c } = this;
    c.fillStyle = '#07131c';
    c.fillRect(0, 0, W, H);
    c.textBaseline = 'middle';
    c.fillStyle = '#8fd0ee';
    c.textAlign = 'left';
    c.font = '700 54px Arial';
    c.fillText(station ? station.freq : 'OFF', 18, 42);
    c.textAlign = 'right';
    c.font = '34px Arial';
    c.fillText(clock, W - 18, 40);
    c.textAlign = 'left';
    c.fillStyle = '#d5e9f3';
    c.fillText(station ? station.name : 'Radio off', 18, 98, W - 36);
    c.fillStyle = '#2c5468';
    c.fillRect(18, 70, W - 36, 2);
    this.map.needsUpdate = true;
  }
}
