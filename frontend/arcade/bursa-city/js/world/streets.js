/**
 * What makes a street of Nilüfer out of a road: planted medians between the two carriageways of an avenue, Turkish
 * road signs, the yellow ribbed strip for blind people, bus-stop marks, rubber humps, and cables in the old villages.
 *
 * Runs after everything else has found its place and only takes ground that is still free.
 * The sagging cables and the way thin ones are drawn follow pedal-istanbul (src/cables.mjs, src/wires.ts), where to put
 * which sign follows istanbul-3d (src/dunya/isaretler.js); both MIT, see js/vendor/ported.LICENSE.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, hash, seeded } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { LAYER } from '../gfx/textures.js';
import { Mesher } from '../gfx/mesher.js';
import { propMaterial, M } from '../gfx/props.js';
import { SURF, along } from './data.js';
import { inCity } from './bounds.js';
import { KERB, layered } from './ground.js';
import { ADS, atlas, face, signMaterial, solid } from './dressing.js';
import { medianHalf, medianPlant, speedSign, stretches, waits } from './streetrules.js';

const T = 240;
const AVENUES = new Set(['primary', 'secondary', 'tertiary']);
/** The old hearts of Çalı and Yaylacık, x, z, reach: cables across the lanes, and no strip for the blind yet. */
const OLD = [[-3400, 5800, 230], [-4840, 5250, 200]];
const PAVED = new Set([SURF.walk, SURF.paved]);
const plainRoad = (r) => !r.bridge && !r.tunnel && !r.round && !r.link;

export function buildStreets(world) {
  const group = new THREE.Group();
  group.name = 'streets';
  const signs = new Signs(world);
  medians(world, group, signs);
  roadSigns(world, signs);
  signs.build();
  yellow(world, group);
  humps(world);
  lightBoxes(world);
  cables(world, group);
  return group;
}

/** Streams `draw(list)` for things kept per tile of 240 m. */
class Parts {
  constructor() {
    this.map = new Map();
  }
  at(x, z) {
    const k = `${Math.floor(x / T)},${Math.floor(z / T)}`;
    return this.map.get(k) ?? this.map.set(k, []).get(k);
  }
  stream(range, draw) {
    for (const [k, list] of this.map) {
      const [i, j] = k.split(',').map(Number);
      G.stream.add(i * T, j * T, (i + 1) * T, (j + 1) * T, range, () => draw(list));
    }
  }
}
function still(group, geometry, material, cast = false) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  return mesh;
}

/** Is there room for something `r` wide? What was put up before keeps its place. */
function roomy(world, x, z, r) {
  if (world.stoopAt?.(x, z, r + 0.2)) return false;
  let ok = true;
  world.solid.near(x, z, r + 1, (s) => {
    const t = Math.max(0, Math.min(s.L, (x - s.ax) * s.tx + (z - s.az) * s.tz));
    if (Math.hypot(x - s.ax - t * s.tx, z - s.az - t * s.tz) < r) ok = false;
  }, (p) => {
    if (Math.hypot(x - p.x, z - p.z) < r + p.r) ok = false;
  });
  return ok;
}

/** Streets that meet at a node, yards and car parks left out. */
const arms = (world, n) => [...world.out[n].map((e) => e.road), ...world.incoming(n)].filter((r) => r.cls !== 'service');

/* ---------- medians ---------- */

const STEP = 2;

/** The free strips of asphalt between the two one-way halves of an avenue: lists of [x, z, half width, tx, tz]. */
export function planMedians(world) {
  const pairs = new Map();
  for (const r of world.roads)
    if (r.oneway && r.name && plainRoad(r) && AVENUES.has(r.cls)) (pairs.get(r.name) ?? pairs.set(r.name, []).get(r.name)).push(r);
  const out = [];
  for (const [name, list] of pairs)
    for (const road of list) {
      const row = [];
      for (let s = 0; s <= road.length; s += STEP) {
        const [x, z, tx, tz] = along(road, s);
        // Looks to the left, where the traffic comes the other way.
        const other = world.nearestRoad(x + tz * (road.width / 2 + 3), z - tx * (road.width / 2 + 3), (q) => q !== road && q.oneway && q.name === name && AVENUES.has(q.cls));
        let point = null;
        if (other && other.tx * tx + other.tz * tz < -0.9 && road.id < other.road.id && plainRoad(other.road)) {
          const apart = (other.x - x) * tz - (other.z - z) * tx;
          const gap = apart - (road.width + other.road.width) / 2;
          const half = medianHalf(gap);
          const off = road.width / 2 + gap / 2;
          const p = [x + tz * off, z - tx * off, half, tx, tz, road, other.road];
          if (half && free(world, p, road, other, s)) point = p;
        }
        row.push(point);
      }
      for (const [a, b] of stretches(row.map(Boolean), 5)) out.push(row.slice(a, b + 1));
    }
  return out;
}

function free(world, [x, z, half, tx, tz], road, other, s) {
  if (!inCity(x, z, 6)) return false;
  for (const k of [-0.8, 0, 0.8]) if (world.surface(x - tz * half * k, z + tx * half * k) !== SURF.asphalt) return false;
  // Open where streets meet, where people cross and where another way runs through.
  for (const [r, at] of [[road, s], [other.road, other.s]])
    for (const [n, d] of [[r.a, at], [r.b, r.length - at]]) {
      const all = arms(world, n);
      const cross = all.filter((q) => q.name !== r.name || !q.oneway);
      if (cross.length && d < 7 + Math.max(...cross.map((q) => q.width / 2))) return false;
    }
  if (world.zebras.some((c) => Math.abs(c.x - x) < 14 && Math.hypot(c.x - x, c.z - z) < Math.max(4.5, c.w / 2 + half + 1.5) && Math.abs((c.x - x) * tx + (c.z - z) * tz) < 3.4)) return false;
  const third = world.nearestRoad(x, z, (q) => q.name !== road.name || !q.oneway);
  return !third || third.d > third.road.width / 2 + half + 1.5;
}

function medians(world, group, signs) {
  const list = (world.medians = planMedians(world));
  const parts = new Parts();
  const names = world.meta.species;
  for (const row of list) {
    // Rounded ends.
    row[0][2] = row.at(-1)[2] = Math.min(0.35, row[0][2]);
    for (let i = 1; i < row.length; i++) parts.at(row[i][0], row[i][1]).push([row[i - 1], row[i], i === 1, i === row.length - 1]);
    let k = Math.floor(hash(Math.round(row[0][0]) * 31 + Math.round(row[0][1])) * 8);
    for (let i = 4; i < row.length - 4; i += 5) {
      const [x, z, half] = row[i];
      const kind = medianPlant(half, k++);
      if (!kind || !names.includes(kind) || !roomy(world, x, z, kind === 'oleander' ? 0.8 : 2.2) || world.nearestRoad(x, z, (r) => r.bridge)?.d < 9) continue;
      const v = hash(Math.round(x * 5) * 13 + Math.round(z * 5));
      const size = kind === 'oleander' ? 0.5 + v * 0.2 : kind === 'plane' ? 0.52 + v * 0.14 : 0.62 + v * 0.2;
      const y = world.terrain(x, z) + 0.04;
      const tone = 0.86 + v * 0.24;
      G.field.add(`tree_${kind}_${v < 0.5 ? 0 : 1}`, x, y, z, v * 40, size, size, size, [tone, tone, tone * 0.95]);
      world.solid.addPost(x, z, kind === 'oleander' ? 0.4 * size : 0.13, y - 1, y + (kind === 'oleander' ? 1.2 : 3), kind === 'oleander' ? 'bush' : 'tree');
    }
    // Whoever comes towards an end is told on which side to pass.
    for (const [p, q, d] of [[row[0], row[1], 1], [row.at(-1), row.at(-2), -1]]) signs.add('sag', p[0] * 0.4 + q[0] * 0.6, p[1] * 0.4 + q[1] * 0.6, p[3] * d, p[4] * d, 1.5, true);
  }
  // One stands on it a step higher, and tyres notice the grass.
  for (const row of list)
    for (let i = 1; i < row.length; i++)
      for (let t = 0; t < 1; t += 0.25) {
        const [x, z, h] = [0, 1, 2].map((q) => row[i - 1][q] + (row[i][q] - row[i - 1][q]) * t);
        const [tx, tz] = [row[i][3], row[i][4]];
        for (let o = -h; o <= h; o += 0.45) {
          const [cx, cz] = [Math.floor(x - tz * o), Math.floor(z + tx * o)];
          // Only squares whose middle lies on it, or grass would sprout from the lanes; long blades need a broad one.
          if (Math.abs((cz + 0.5 - z) * tx - (cx + 0.5 - x) * tz) > h) continue;
          const at = (cz - world.z0) * world.sw + cx - world.x0;
          if (world.surf[at] === SURF.asphalt) world.surf[at] = h > 1.4 ? SURF.lawn : SURF.pitch;
        }
      }
  const mat = G.mats.ground;
  parts.stream(420, (cells) => {
    const m = new Mesher();
    const lay = [];
    const as = (layer) => {
      while (lay.length < m.count) lay.push(layer);
    };
    for (const [a, b, first, last] of cells) {
      const at = ([x, z, , tx, tz], o, h) => [x - tz * o, world.terrain(x - tz * o, z + tx * o) + h, z + tx * o];
      const W = 0.16;
      for (const s of [-1, 1]) {
        const [p, q] = s < 0 ? [a, b] : [b, a];
        m.quad(at(q, s * q[2], -0.05), at(p, s * p[2], -0.05), at(p, s * p[2], KERB), at(q, s * q[2], KERB));
        m.quad(at(q, s * q[2], KERB), at(p, s * p[2], KERB), at(p, s * (p[2] - W), KERB), at(q, s * (q[2] - W), KERB));
      }
      if (first) m.quad(at(a, -a[2], -0.05), at(a, a[2], -0.05), at(a, a[2], KERB), at(a, -a[2], KERB));
      if (last) m.quad(at(b, b[2], -0.05), at(b, -b[2], -0.05), at(b, -b[2], KERB), at(b, b[2], KERB));
      as(LAYER.apron);
      m.quad(at(a, -a[2] + W, KERB - 0.03), at(a, a[2] - W, KERB - 0.03), at(b, b[2] - W, KERB - 0.03), at(b, -b[2] + W, KERB - 0.03));
      as(LAYER.grass);
    }
    return [still(group, layered(m, lay), mat)];
  });
}

/* ---------- road signs ---------- */

const KINDS = ['dur', 'yolver', 'girilmez', 'h30', 'h50', 'park', 'yaya', 'sag', 'okul', 'gobek'];
const LOW = new Set(['sag']);

/** The picture is chosen by the number an instance carries in place of a colour. */
const pictures = (cols, rows) => ({
  uv_vertex: `
#ifdef USE_INSTANCING_COLOR
if (uv.x >= 0.) { float pic_ = floor(instanceColor.x * 100. + .5); vMapUv += vec2(mod(pic_, ${cols}.) / ${cols}., -floor(pic_ / ${cols}.) / ${rows}.); }
#endif`,
});

function drawSign(x, kind, back) {
  const [RED, WHITE, BLUE, INK] = back ? Array(4).fill('#8d9194') : ['#c1121f', '#f7f7f4', '#1557a5', '#141414'];
  const disc = (r, c) => ((x.fillStyle = c), x.beginPath(), x.arc(0, 0, r, 0, 7), x.fill());
  const poly = (n, r, a, c, dy = 0) => {
    x.fillStyle = c;
    x.beginPath();
    for (let i = 0; i < n; i++) x.lineTo(r * Math.cos(a + (i * 2 * Math.PI) / n), dy + r * Math.sin(a + (i * 2 * Math.PI) / n));
    x.fill();
  };
  const word = (t, px, c, dy = 3) => {
    if (back) return;
    x.fillStyle = c;
    x.font = `bold ${px}px Arial, sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(t, 0, dy);
  };
  /** A walker, `dx` to the side. */
  const walker = (dx, k, c) => {
    if (back) return;
    x.save();
    x.translate(dx, 0);
    x.scale(k, k);
    x.strokeStyle = x.fillStyle = c;
    x.lineWidth = 6;
    x.lineCap = 'round';
    x.beginPath();
    x.arc(1, -21, 6, 0, 7);
    x.fill();
    x.beginPath();
    for (const p of [[[1, -11], [0, 10], [-10, 30]], [[0, 10], [11, 29]], [[-13, 4], [1, -7], [13, 5]]]) p.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q)));
    x.stroke();
    x.restore();
  };
  if (kind === 'dur') poly(8, 63, Math.PI / 8, WHITE), poly(8, 58, Math.PI / 8, RED), word('DUR', 43, WHITE);
  if (kind === 'yolver') poly(3, 71, Math.PI / 2, RED, -13), poly(3, 43, Math.PI / 2, WHITE, -13);
  if (kind === 'girilmez') disc(62, RED), (x.fillStyle = WHITE), x.fillRect(-42, -11, 84, 22);
  if (kind === 'h30' || kind === 'h50') disc(62, RED), disc(47, WHITE), word(kind.slice(1), 58, INK, 5);
  if (kind === 'park') {
    disc(62, RED), disc(48, BLUE);
    x.strokeStyle = RED;
    x.lineWidth = 12;
    x.beginPath();
    x.moveTo(-36, -36);
    x.lineTo(36, 36);
    x.stroke();
  }
  if (kind === 'yaya') (x.fillStyle = WHITE), x.fillRect(-62, -62, 124, 124), (x.fillStyle = BLUE), x.fillRect(-57, -57, 114, 114), poly(3, 58, -Math.PI / 2, WHITE, 14), walker(0, 0.82, INK);
  if (kind === 'okul') poly(3, 71, -Math.PI / 2, RED, 13), poly(3, 48, -Math.PI / 2, WHITE, 13), walker(-8, 0.62, INK), walker(11, 0.5, INK);
  if (kind === 'sag' || kind === 'gobek') {
    disc(62, WHITE), disc(58, BLUE);
    const arrow = () => (x.fillRect(-7, -22, 14, 50), x.beginPath(), x.moveTo(0, -44), x.lineTo(24, -14), x.lineTo(-24, -14), x.fill());
    if (kind === 'sag') (x.fillStyle = WHITE), x.rotate(Math.PI * 0.75), arrow();
    else if (!back)
      for (let i = 0; i < 3; i++) {
        x.save();
        x.rotate((i * 2 * Math.PI) / 3);
        x.strokeStyle = x.fillStyle = WHITE;
        x.lineWidth = 9;
        x.beginPath();
        x.arc(0, 0, 33, 2.2, 3.7);
        x.stroke();
        x.translate(33 * Math.cos(2.1), 33 * Math.sin(2.1));
        x.rotate(2.1);
        x.beginPath();
        x.moveTo(-13, -2), x.lineTo(13, -2), x.lineTo(0, -20 * -1), x.fill();
        x.restore();
      }
  }
}

class Signs {
  constructor(world) {
    this.world = world;
    this.list = [];
    this.grid = new Map();
  }
  near(x, z, r) {
    const [i, j] = [Math.floor(x / 16), Math.floor(z / 16)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (this.grid.get(`${a},${b}`)?.some((p) => Math.hypot(p.x - x, p.z - z) < r)) return true;
    return false;
  }
  /** A sign for whoever drives along (tx, tz). */
  add(kind, x, z, tx, tz, gap = 7, median = false) {
    const { world } = this;
    if (!inCity(x, z, 4) || this.near(x, z, gap)) return false;
    if (!median && (![...PAVED, SURF.lawn, SURF.yard].includes(world.surface(x, z)) || !roomy(world, x, z, 0.35) || world.facades.hides(x, z, 4, 0.2) || this.inTheWay(x, z))) return false;
    const y = median ? world.terrain(x, z) + KERB - 0.03 : world.height(x, z);
    if (y - world.terrain(x, z) > 0.6) return false; // a footbridge or a hall above
    const sign = { kind, x, y, z, heading: Math.atan2(-tx, -tz) };
    this.list.push(sign);
    const k = `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
    (this.grid.get(k) ?? this.grid.set(k, []).get(k)).push(sign);
    return true;
  }
  /** Doors, the counters of shops and whoever waits for a bus want room. */
  inTheWay(x, z) {
    const { world } = this;
    if (!this.doors) {
      this.doors = new Map();
      for (const d of [...world.doors, ...world.shops.filter((s) => !s.shut)]) {
        const p = [d.x + Math.sin(d.heading) * 1.2, d.z + Math.cos(d.heading) * 1.2];
        const k = `${Math.floor(p[0] / 4)},${Math.floor(p[1] / 4)}`;
        (this.doors.get(k) ?? this.doors.set(k, []).get(k)).push(p);
      }
    }
    if (world.stops.some((s) => Math.hypot(s.x - x, s.z - z) < 2.4)) return true;
    const [i, j] = [Math.floor(x / 4), Math.floor(z / 4)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (this.doors.get(`${a},${b}`)?.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.5)) return true;
    return false;
  }
  /** Two kinds of post for all pictures. */
  build() {
    const N = KINDS.length;
    const [COLS, ROWS] = [5, Math.ceil((N * 2) / 5)];
    const pic = atlas(COLS, 128, 128, N * 2, (x, i) => {
      x.clearRect(0, 0, 128, 128);
      x.translate(64, 64);
      drawSign(x, KINDS[i % N], i >= N);
    });
    const material = signMaterial('road', pic.map, {
      cut: 0.5,
      vs: pictures(COLS, ROWS),
    });
    for (const [name, mid, size] of [['street_sign', 2.45, 0.68], ['street_sign_low', 0.95, 0.5]]) {
      const m = new Mesher({ extra: true });
      solid(m, () => {
        m.data = M.steel;
        m.color = [0.42, 0.43, 0.44];
        m.tube(0, -0.2, 0, 0.03, 0.03, mid + 0.42, 5);
      });
      m.data = [0, 0.35, 0.1, 0.03];
      face(m, size, size, mid, 0.036, pic.uv(0), false);
      const [u, v, du, dv] = pic.uv(N);
      const [h, lo, hi] = [size / 2, mid - size / 2, mid + size / 2];
      m.quad([h, lo, 0.034], [-h, lo, 0.034], [-h, hi, 0.034], [h, hi, 0.034], -du, dv, u + du, v);
      G.field.define(name, [{ geometry: m.build(), material, far: 150, cast: false }]);
    }
    for (const s of this.list) {
      const low = LOW.has(s.kind);
      const handle = G.field.add(low ? 'street_sign_low' : 'street_sign', s.x, s.y, s.z, s.heading, 1, 1, 1, [KINDS.indexOf(s.kind) / 100, 0, 0]);
      s.post = this.world.solid.addPost(s.x, s.z, 0.05, s.y - 1, s.y + (low ? 1.2 : 2.8), 'roadsign', handle);
    }
    this.world.roadSigns = this.list;
  }
}

function roadSigns(world, signs) {
  /** Right of whoever drives in direction `dir`, `s` metres along; a little further off where the first place is taken. */
  const put = (kind, road, s, dir, gap = 7, side = 1) => {
    for (const more of [0, -1.5, 1.5, -3])
      for (const off of [0.5, 0.9]) {
        const at = s + more * dir;
        if (at < 1 || at > road.length - 1) continue;
        const [x, z, tx, tz] = along(road, at);
        const d = (road.width / 2 + off) * dir * side;
        if (signs.add(kind, x - tz * d, z + tx * d, tx * dir, tz * dir, gap)) return true;
      }
    return false;
  };
  const lights = (r, n) => world.signalAt?.get(`${r.id}:${n}`);
  for (const c of world.zebras) {
    if (c.road.bridge || c.road.tunnel) continue;
    put('yaya', c.road, c.s - 2.6, 1, 5);
    if (!c.road.oneway) put('yaya', c.road, c.s + 2.6, -1, 5);
  }
  const schools = world.buildings.filter((b) => b.style === 'school');
  for (const r of world.roads) {
    if (!plainRoad(r) || r.cls === 'service' || r.length < 18 || !inCity(...along(r, r.length / 2), 5)) continue;
    const ends = r.oneway ? [[r.b, 1]] : [[r.b, 1], [r.a, -1]];
    for (const [n, dir] of ends) {
      const s = dir > 0 ? r.length : 0;
      const all = arms(world, n).filter((q) => q !== r);
      if (all.some((q) => q.round)) put('yolver', r, s - 9 * dir, dir) || put('gobek', r, s - 16 * dir, dir);
      else if (!lights(r, n)) {
        const major = all.filter((q) => waits(r.cls, q.cls)).sort((a, b) => b.width - a.width)[0];
        if (major) put(waits(r.cls, major.cls), r, s - (major.width / 2 + 2.6) * dir, dir);
      }
    }
    // Nobody drives in against a one-way street.
    if (r.oneway && arms(world, r.b).some((q) => q !== r && (q.name !== r.name || !q.oneway))) put('girilmez', r, r.length - 8, -1, 5);
    const speed = speedSign(r.cls);
    const start = arms(world, r.a).length > 2;
    if (speed && start && r.length > (speed === 'h50' ? 90 : 120) && hash(r.id * 7 + 1) < (speed === 'h50' ? 0.8 : 0.35)) put(speed, r, 22, 1);
    if (AVENUES.has(r.cls) && r.length > 60 && hash(r.id * 7 + 2) < 0.3) put('park', r, r.length * 0.55, 1);
    if (r.cls !== 'trunk' && r.length > 50) {
      const [x, z] = along(r, r.length / 2);
      if (schools.some((b) => Math.hypot(b.x - x, b.z - z) < 90)) put('okul', r, 12, 1, 30);
    }
  }
}

/* ---------- yellow: ribbed strips for blind people, marks of the bus stops ---------- */

function yellow(world, group) {
  const parts = new Parts();
  for (const r of world.roads) {
    if (!r.name || !AVENUES.has(r.cls) || !plainRoad(r) || r.length < 14 || OLD.some(([x, z, reach]) => Math.hypot(r.pts[0].x - x, r.pts[0].z - z) < reach)) continue;
    for (const side of [1, -1]) for (let s = 0; s < r.length; s += 24) {
      const [x, z] = along(r, Math.min(r.length, s + 12));
      parts.at(x, z).push([r, side, s, Math.min(r.length, s + 24)]);
    }
  }
  for (const c of world.zebras) if (!c.road.bridge && !c.road.tunnel) for (const side of [1, -1]) parts.at(c.x, c.z).push(['pad', c, side]);
  // Trees in a pavement stand in an iron grate; along the boulevard runs a blue way for bicycles.
  for (const t of world.trees) if (PAVED.has(world.surface(t[0], t[1])) && inCity(t[0], t[1], 4)) parts.at(t[0], t[1]).push(['pit', t[0], t[1], t[3]]);
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), {
    key: 'tactile',
    vertex: 'varying vec2 vWhat;',
    vs: { begin_vertex: 'vWhat = uv;' },
    fragment: `varying vec2 vWhat; float bcTile(vec2 p){ vec2 q = abs(fract(p) - .5); return max(q.x, q.y); }
float bcSeg(vec2 p, vec2 a, vec2 b){ p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
/** A bicycle, a metre and a half long. */
float bcBike(vec2 p){
  float d = min(abs(length(p - vec2(-.42, 0.)) - .27), abs(length(p - vec2(.42, 0.)) - .27)); vec2 s = vec2(-.12, .42), c = vec2(-.05, 0.), h = vec2(.27, .45);
  return min(d, min(min(min(bcSeg(p, vec2(-.42, 0.), s), bcSeg(p, vec2(-.42, 0.), c)), min(bcSeg(p, s, c), bcSeg(p, s, h))), min(bcSeg(p, c, h), min(bcSeg(p, h, vec2(.42, 0.)), bcSeg(p, vec2(-.2, .47), vec2(-.02, .47))))));
}`,
    fs: {
      map_fragment: `if (vWhat.x < -5.) { // earth under a grate; -10 is its middle
  vec2 g = vec2(vWhat.x + 10., vWhat.y); float r = length(g), m = max(abs(g.x), abs(g.y)), px = fwidth(g.x) + fwidth(g.y);
  float ray = abs(fract(atan(g.y, g.x) * 20. / 6.2832) - .5) * r * .5, ring = min(min(abs(r - .22), abs(r - .36)), abs(m - .47));
  float iron = max(1. - smoothstep(.018, .018 + px, ring), (1. - smoothstep(.02, .02 + px, abs(ray - r * .125))) * step(.22, r));
  iron = mix(.55, iron, smoothstep(.06, .015, px)) * step(.2, r);
  diffuseColor.rgb = mix(vec3(.075, .055, .038) * (.7 + .6 * bcNoise(vWPos.xz * 14.)), vec3(.1, .085, .075), iron);
} else if (vWhat.x < -.5) { // -3 .. -1.4 across, metres along
  vec2 b = vec2(vWhat.x + 2.2, vWhat.y); float px = fwidth(b.x) + fwidth(b.y);
  float mark = bcBike(vec2(mod(b.y, 24.) - 12., b.x + .12));
  float white = max(1. - smoothstep(.035, .035 + px, mark), step(abs(abs(b.x) - .7), .045));
  float worn = smoothstep(.2, .55, bcNoise(vWPos.xz * 1.1) * .65 + bcNoise(vWPos.xz * 11.) * .35);
  diffuseColor.rgb = mix(vec3(.17, .165, .16), mix(vec3(.04, .105, .215), vec3(.62), white), .55 + .45 * worn) * mix(.85, 1.1, bcNoise(vWPos.xz * .8));
} else {
diffuseColor.rgb = vec3(.604, .332, .025);
float fine = smoothstep(26., 8., vFogDepth);
float stud = smoothstep(.36, .26, length(fract(vWPos.xz / .07) - .5)), joint = smoothstep(.47, .49, bcTile(vWPos.xz / .4));
diffuseColor.rgb *= mix(1., mix(.72, 1.12, stud) * mix(1., .6, joint), fine) * mix(.7, 1.06, bcNoise(vWPos.xz * 1.7)) * mix(.86, 1.04, bcNoise(vWPos.xz * 9.)); }`,
    },
  });
  parts.stream(190, (list) => {
    const m = new Mesher();
    const at = ([x, z, tx, tz], d) => [x - tz * d, z + tx * d];
    const up = ([x, z], h = 0.012) => [x, world.height(x, z, world.terrain(x, z) + 0.5) + h, z];
    /** A strip a..b metres off the axis; `side` keeps its face up. */
    const strip = (p, q, side, a, b) => {
      const c = [at(p, a * side), at(q, a * side), at(q, b * side), at(p, b * side)].map((v) => up(v));
      m.quad(...(side > 0 ? c.reverse() : c));
    };
    for (const item of list) {
      if (item[0] === 'pit') {
        const [, x, z, size] = item;
        const near = world.nearestRoad(x, z), a = near ? Math.atan2(near.tx, near.tz) : 0;
        const [c, s, h] = [Math.cos(a), Math.sin(a), 0.5 + 0.08 * Math.min(1, size)];
        const p = (u, v) => up([x + u * h * c + v * h * s, z - u * h * s + v * h * c], 0.016);
        const o = m.count;
        m.quad(p(-1, 1), p(1, 1), p(1, -1), p(-1, -1));
        [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]].forEach(([u, v], i) => ((m.t[(o + i) * 2] = u - 10), (m.t[(o + i) * 2 + 1] = v)));
        continue;
      }
      if (item[0] === 'pad') {
        const [, c, side] = item;
        for (let s = -1.5; s < 1.5; s += 1) {
          const [p, q] = [along(c.road, c.s + s), along(c.road, c.s + s + 1)];
          const half = c.road.width / 2;
          if (PAVED.has(world.surface(...at(p, (half + 0.6) * side))) && PAVED.has(world.surface(...at(q, (half + 0.6) * side)))) strip(p, q, side, half + 0.18, half + 0.78);
        }
        continue;
      }
      const [r, side, from, to] = item;
      const mid = r.width / 2 + 1.05;
      const good = (p) => PAVED.has(world.surface(...at(p, mid * side))) && PAVED.has(world.surface(...at(p, (mid + 0.9) * side))) && roomy(world, ...at(p, mid * side), 0.18);
      // Laid a metre at a time and left out where a tree or a lamp stands, then drawn in stretches of three.
      const ways = [[good, mid - 0.18, mid + 0.18]];
      if (r.name === 'Fatih Sultan Mehmet Bulvarı') {
        const lane = mid + 1.35;
        ways.push([(p) => [-0.8, 0, 0.8].every((o) => PAVED.has(world.surface(...at(p, (lane + o) * side)))) && roomy(world, ...at(p, lane * side), 0.72), lane - 0.8, lane + 0.8]);
      }
      for (const [ok, a, b] of ways) {
        const n = Math.max(1, Math.round(to - from));
        const place = (i) => along(r, from + ((to - from) * i) / n);
        for (let i = 0; i < n; i++) {
          if (!ok(place(i))) continue;
          let j = i;
          while (j < n && j < i + 3 && ok(place(j + 1))) j++;
          if (j === i) continue;
          const o = m.count;
          strip(place(i), place(j), side, a, b);
          if (ok !== good) { // told to the shader: how far across, how far along
            const [s0, s1] = [i, j].map((k) => from + ((to - from) * k) / n);
            const c = [[-3, s0], [-3, s1], [-1.4, s1], [-1.4, s0]];
            (side > 0 ? c.reverse() : c).forEach((v, k) => ([m.t[(o + k) * 2], m.t[(o + k) * 2 + 1]] = v));
          }
          i = j - 1;
        }
      }
    }
    return m.empty ? [] : [still(group, m.build(), mat)];
  });
}

/* ---------- lit advertising boxes on the pavements of the avenues and before the stations ---------- */

function lightBoxes(world) {
  const pic = atlas(4, 256, 384, ADS.length, (x, i, w, h) => {
    const a = ADS[i];
    const g = x.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, a.back[0]);
    g.addColorStop(1, a.back[1]);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.globalAlpha = 0.18;
    x.fillStyle = '#fff';
    for (let k = 0; k < 4; k++) x.beginPath(), x.arc(w * (0.2 + 0.25 * k), h * (0.74 + 0.1 * Math.sin(k * 2 + i)), 52 + 16 * (k % 3), 0, 7), x.fill();
    x.globalAlpha = 1;
    x.fillStyle = a.ink;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    a.big.split(' ').forEach((t, k) => {
      x.font = '900 54px "Arial Black", Arial, sans-serif';
      x.fillText(t, w / 2, 74 + k * 62, w - 28);
    });
    x.font = 'bold 21px Arial, sans-serif';
    a.small.split(/ · |, /).forEach((t, k) => x.fillText(t, w / 2, h - 78 + k * 28, w - 24));
  });
  const m = new Mesher({ extra: true });
  solid(m, () => {
    m.data = M.steel;
    m.color = [0.2, 0.21, 0.22];
    m.box(0, 0.32, 0, 0.5, 0.64, 0.14, '-y').box(0, 1.5, 0, 1.3, 1.86, 0.18);
  });
  m.data = [0, 0.3, 0, 0.35];
  face(m, 1.18, 1.74, 1.5, 0.094, pic.uv(0));
  G.field.define('street_lightbox', [{ geometry: m.build(), material: signMaterial('lightbox', pic.map, { vs: pictures(4, Math.ceil(ADS.length / 4)) }), far: 170, cast: false }]);
  const list = (world.lightBoxes = []);
  const put = (x, z, heading) => {
    const [ax, az] = [Math.cos(heading) * 0.6, -Math.sin(heading) * 0.6];
    if (list.some((q) => Math.hypot(q[0] - x, q[1] - z) < 120)) return false;
    if (![-1.6, 0, 1.6].every((k) => PAVED.has(world.surface(x + ax * k, z + az * k)) && !world.facades.hides(x + ax * k, z + az * k, 9, 0.8)) || !roomy(world, x, z, 1.5)) return false;
    if (world.doors.some((d) => Math.hypot(d.x - x, d.z - z) < 4)) return false;
    const y = world.height(x, z);
    if (y - world.terrain(x, z) > 0.6) return false;
    G.field.add('street_lightbox', x, y, z, heading, 1, 1, 1, [(list.length % ADS.length) / 100, 0, 0]);
    world.solid.addSeg(x - ax, z - az, x + ax, z + az, y - 1, y + 2.5, 'billboard');
    return list.push([x, z]);
  };
  for (const st of world.stations ?? [])
    for (let k = 0, n = 0; k < 40 && n < 2; k++) {
      const [a, r] = [k * 2.4, 14 + k];
      const [x, z] = [st.x + Math.sin(a) * r, st.z + Math.cos(a) * r];
      const road = world.nearestRoad(x, z, (q) => q.cls !== 'service');
      if (road && road.d > road.road.width / 2 + 1.4 && put(x, z, Math.atan2(road.tx, road.tz))) n++;
    }
  for (const r of world.roads) {
    if (!['primary', 'secondary'].includes(r.cls) || !plainRoad(r) || r.length < 70) continue;
    for (const share of [0.3, 0.45, 0.6, 0.75]) {
      const [x, z, tx, tz] = along(r, r.length * share);
      const d = r.width / 2 + 2.2;
      if (put(x - tz * d, z + tx * d, Math.atan2(tx, tz))) break;
    }
  }
}

/* ---------- humps of rubber on the quiet streets ---------- */

function humps(world) {
  const m = new Mesher({ extra: true });
  for (let i = -3; i <= 3; i++) {
    m.data = [0, 0.85, 0, 0];
    m.tint(i % 2 ? 0xe0ac1c : 0x1d1e1f);
    const [a, b] = [i - 0.5, i + 0.5];
    const p = [[-0.2, 0], [-0.1, 0.045], [0.1, 0.045], [0.2, 0]];
    for (let k = 1; k < p.length; k++) m.quad([a, p[k - 1][1], -p[k - 1][0]], [b, p[k - 1][1], -p[k - 1][0]], [b, p[k][1], -p[k][0]], [a, p[k][1], -p[k][0]]);
  }
  G.field.define('street_hump', [{ geometry: m.build(), material: propMaterial({ key: 'hump', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), far: 120, cast: false }]);
  for (const r of world.roads) {
    if (r.cls !== 'residential' || !plainRoad(r) || r.length < 95 || hash(r.id * 5 + 3) > 0.3) continue;
    const [x, z, tx, tz] = along(r, r.length * 0.5);
    if (!inCity(x, z, 10) || world.surface(x, z) !== SURF.asphalt) continue;
    const [a, b] = [world.terrain(x + tz * 3, z - tx * 3), world.terrain(x - tz * 3, z + tx * 3)];
    G.field.add('street_hump', x, world.terrain(x, z) + 0.004, z, Math.atan2(tx, tz), (r.width - 0.5) / 7, 1, 1, null, 0, Math.abs(a - b) < 0.6 ? Math.atan2(a - b, 6) : 0);
  }
}

/* ---------- cables from house to house, only in the old hearts of Çalı and Yaylacık ---------- */

export function planCables(world) {
  const out = [];
  for (const [n, [cx, cz, reach]] of OLD.entries()) {
    const rand = seeded(5512 + n);
    for (const r of world.roads) {
      if (r.width > 9.5 || r.bridge || r.tunnel || Math.hypot(r.pts[0].x - cx, r.pts[0].z - cz) > reach) continue;
      for (let s = 5 + rand() * 6; s < r.length - 3; s += 8 + rand() * 11) {
        const [x, z, tx, tz] = along(r, s);
        const lean = (rand() - 0.5) * 0.9;
        const [dx, dz] = [-tz * Math.cos(lean) + tx * Math.sin(lean), tx * Math.cos(lean) + tz * Math.sin(lean)];
        const y = world.terrain(x, z);
        const ends = [1, -1].map((k) => {
          const d = world.solid.ray(x, y + 3.2, z, dx * k, dz * k, 13);
          const b = d < 13 && world.solid.hitSeg?.ref;
          return b?.pts ? [x + dx * k * (d - 0.03), Math.min(b.top - 0.4, y + 5.6 + rand() * 1.6), z + dz * k * (d - 0.03)] : null;
        });
        if (!ends[0] || !ends[1]) continue;
        const L = Math.hypot(ends[0][0] - ends[1][0], ends[0][2] - ends[1][2]);
        const sag = L * (0.018 + rand() * 0.03);
        if (Math.min(ends[0][1], ends[1][1]) - sag < y + 4.7) continue;
        for (let k = 0, c = 1 + Math.floor(rand() * 3); k < c; k++) out.push({ a: ends[0].map((v, i) => (i === 1 ? v - k * 0.16 : v)), b: ends[1].map((v, i) => (i === 1 ? v - k * 0.2 : v)), sag: sag * (1 + k * 0.2), r: [0.012, 0.01, 0.016][k] });
      }
    }
  }
  return out;
}

function cables(world, group) {
  const list = (world.cables = planCables(world));
  if (!list.length) return;
  const [pos, way, side, idx] = [[], [], [], []];
  const N = 10;
  for (const { a, b, sag, r } of list) {
    const o = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u];
      for (const k of [-1, 1]) pos.push(...p), way.push(b[0] - a[0], b[1] - a[1] - 4 * sag * (1 - 2 * u), b[2] - a[2]), side.push(k * r);
      if (i < N) idx.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('way', new THREE.Float32BufferAttribute(way, 3));
  g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(idx);
  // Thinner than a pixel it is drawn a pixel wide and paler, so it never breaks up into dots.
  const mat = patch(new THREE.MeshBasicMaterial({ color: 0x15161a, transparent: true, depthWrite: false, side: THREE.DoubleSide }), {
    key: 'cables',
    uniforms: { viewH: { value: 900 } },
    vertex: 'attribute vec3 way; attribute float side; uniform float viewH; varying float vThin;',
    fragment: 'varying float vThin;',
    vs: {
      '-project_vertex': `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
vec3 across = normalize(cross(mvPosition.xyz, (modelViewMatrix * vec4(way, 0.)).xyz) + vec3(0., 1e-6, 0.));
float real = abs(side), wide = max(real, -mvPosition.z * 1.3 / (projectionMatrix[1][1] * viewH)); vThin = real / max(wide, 1e-6);
mvPosition.xyz += across * sign(side) * wide; gl_Position = projectionMatrix * mvPosition;`,
    },
    fs: { map_fragment: 'diffuseColor.a *= clamp(vThin * 1.4, 0., 1.);' },
  });
  const mesh = still(group, g, mat);
  mesh.receiveShadow = false;
  mesh.userData.range = 260;
  G.ranged.push(mesh);
}
