/**
 * The life in the streets: wares before the shops, tall signs and office boards over them, water tanks on the roofs,
 * arbours, washing and cat houses between the blocks, tea gardens, school yards, and the corners one finds on foot.
 *
 * Runs after everything else has found its place and only takes ground that is still free, with dice of its own by place,
 * so nothing here moves anything there. All of it is planned at once and drawn into two meshes per tile of 120 m:
 * what is small and near, and what is seen from afar.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, hash } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { SURF, along } from './data.js';
import { inCity } from './bounds.js';
import { face, glazed, signMaterial, solid, wallDistance } from './dressing.js';
import { WARE, YARD, ROOF, blade, bunting, signSheet } from './lifekit.js';
import { BLADES, OFFICES, besideDoor, bladeShare, waresOf } from './liferules.js';
import { planNooks } from './nooks.js';

const T = 120;
const NEAR = 105, FAR = 300;
const FLOOR = new Set([SURF.walk, SURF.paved, SURF.apron, SURF.concrete]);
const GREEN = new Set([SURF.lawn, SURF.yard]);
const YARDS = new Set([SURF.lawn, SURF.yard, SURF.paved]);
const code = (x, z, k) => hash(Math.round(x * 7) * 8191 + Math.round(z * 7) * 131 + k);

/** What stands where, by cells of 8 m: things of the field that have no post of their own. */
class Taken {
  constructor(kinds) {
    this.map = new Map();
    for (const [name, r] of kinds) {
      const kind = G.field.kinds.get(name);
      if (!kind) continue;
      for (const t of kind.tiles.values()) for (let i = 0; i < t.n; i++) if (t.m[i * 16 + 5]) this.add(t.m[i * 16 + 12], t.m[i * 16 + 14], r);
    }
  }
  add(x, z, r) {
    const k = Math.floor(x / 8) * 4096 + Math.floor(z / 8);
    (this.map.get(k) ?? this.map.set(k, []).get(k)).push([x, z, r]);
  }
  hits(x, z, r) {
    const [i, j] = [Math.floor(x / 8), Math.floor(z / 8)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const p of this.map.get(a * 4096 + b) ?? []) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < (r + p[2]) ** 2) return true;
    return false;
  }
}

export class Life {
  constructor(world) {
    this.world = world;
    this.tiles = [new Map(), new Map()];
    /** for looking at them in ?debug */
    this.where = {};
    this.sheet = signSheet(THREE);
    this.solidThings = [];
    const small = ['teatable', 'crates', 'icebox', 'buckets', 'board', 'clutter_stool', 'clutter_table', 'clutter_gas', 'clutter_water', 'clutter_simit_cart', 'clutter_news', 'clutter_simit_kiosk', 'clutter_bell',
      'clutter_laundry_rack', 'clutter_bicycle', 'clutter_sandbox', 'clutter_meter', 'gasbox', 'scenery_cafe_table_set', 'scenery_plastic_chair', 'scenery_trash_can', 'scenery_rubbish_container', 'scenery_cat_tabby',
      'scenery_dog_street', 'scenery_park_bench', 'phone', 'stop', 'transformer', 'postbox'];
    const wide = { crates: 1.25, icebox: 0.7, clutter_simit_kiosk: 1.2, clutter_news: 1.2, clutter_sandbox: 1.3, scenery_rubbish_container: 0.9, transformer: 0.9 };
    this.ground = new Taken(small.map((k) => [k, wide[k] ?? 0.4]));
    this.cars = new Taken([]);
    for (const [x, z] of world.parked) this.cars.add(x, z, 2.4);
    /** what stands on the roofs */
    this.up = new Taken([['stairhouse', 2.6], ['pv', 3.3], ['ac', 0.7], ['scenery_solar_water_heater', 1.3], ['scenery_chimney_brick', 0.6], ['scenery_chimney_pipe', 0.4], ['antenna', 0.4], ['scenery_satellite_dish', 0.7]]);
    this.fronts = new Taken([]);
    for (const s of [...world.doors, ...world.shops.filter((q) => !q.shut)]) this.fronts.add(s.x + Math.sin(s.heading) * 1.2, s.z + Math.cos(s.heading) * 1.2, 1.05);
    for (const s of world.stops) this.fronts.add(s.x, s.z, 1.6);
    this.fronts.add(621, 162, 3); // the hill park's place in the story
  }

  /** Puts `draw(m, r, sign)` down at x, y, z; `far` for what is seen from down the street. */
  put(far, x, y, z, heading, draw, name = '') {
    const k = Math.floor((x + 8000) / T) * 1000 + Math.floor((z + 8000) / T);
    const map = this.tiles[far ? 1 : 0];
    (map.get(k) ?? map.set(k, []).get(k)).push([x, y, z, heading, draw]);
    if (name && G.debug) (this.where[name] ??= []).push([x, z, heading]);
  }

  /** Room for something `r` wide on one of `surfaces`, level enough, off the ways and away from doors and parked cars. */
  free(x, z, r, surfaces, { step = 0.35, cars = true, clear = 0 } = {}) {
    const { world } = this;
    if (!inCity(x, z, 12)) return false;
    const y = world.terrain(x, z);
    for (let k = 0; k < 9; k++) {
      const [a, d] = [(k * Math.PI) / 4, k === 8 ? 0 : r];
      const [px, pz] = [x + Math.sin(a) * d, z + Math.cos(a) * d];
      if (!surfaces.has(world.surface(px, pz)) || Math.abs(world.terrain(px, pz) - y) > step) return false;
    }
    if (world.height(x, z) - y > 0.6 || world.stoopAt?.(x, z, r + 0.2)) return false;
    if (this.ground.hits(x, z, r) || (cars && this.cars.hits(x, z, r)) || this.fronts.hits(x, z, r)) return false;
    let ok = true;
    const R = r + clear;
    world.solid.near(x, z, R + 1, (s) => {
      const t = Math.max(0, Math.min(s.L, (x - s.ax) * s.tx + (z - s.az) * s.tz));
      if (Math.hypot(x - s.ax - t * s.tx, z - s.az - t * s.tz) < R) ok = false;
    }, (p) => {
      if (Math.hypot(x - p.x, z - p.z) < r + p.r) ok = false;
    });
    return ok;
  }
  /** The nearest such place around x, z, in rings; `test` may ask for more. */
  spot(x, z, reach, r, surfaces, opts = {}, test = null) {
    for (let d = 0; d <= reach; d += Math.max(1.2, r * 0.8)) {
      const n = d ? Math.max(6, Math.round((d * 6.3) / Math.max(1.5, r))) : 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + code(x, z, 1) * 6;
        const [px, pz] = [x + Math.sin(a) * d, z + Math.cos(a) * d];
        if (this.free(px, pz, r, surfaces, opts) && (!test || test(px, pz))) return [px, pz];
      }
    }
    return null;
  }
  /** Keeps the ground, and stops whoever walks into it. */
  hold(x, z, r, high, posts = [[0, 0, r]], heading = 0, name = 'life') {
    const { world } = this;
    this.ground.add(x, z, r);
    for (const [s, d, q] of posts) {
      const [px, pz] = [x + Math.cos(heading) * s + Math.sin(heading) * d, z - Math.sin(heading) * s + Math.cos(heading) * d];
      const y = world.terrain(px, pz);
      world.solid.addPost(px, pz, q, y - 1, y + high, name);
    }
  }
  /** Nothing grows through a floor laid here. */
  bare(x, z, r) {
    const { world } = this;
    (this.floors ??= new Taken([])).add(x, z, r);
    for (let i = -r; i <= r; i += 0.5) for (let j = -r; j <= r; j += 0.5) {
      const at = (Math.floor(z + j) - world.z0) * world.sw + Math.floor(x + i) - world.x0;
      if (GREEN.has(world.surf[at])) world.surf[at] = SURF.pitch;
    }
  }
  weed() {
    for (const kind of G.field.kinds.values()) {
      if (!this.floors || !/^green_(scrub|ornament|stone)$/.test(kind.name)) continue;
      for (const t of kind.tiles.values()) for (let i = 0; i < t.n; i++) if (t.m[i * 16 + 5] && this.floors.hits(t.m[i * 16 + 12], t.m[i * 16 + 14], 0.2)) G.field.hide({ t, i });
    }
  }
  yard(kind, x, z, heading, r, high, posts, far = false) {
    if (['arbour', 'teahut', 'guard', 'flag'].includes(kind)) this.bare(x, z, kind === 'arbour' ? 1.9 : 1.1);
    this.put(far, x, this.world.height(x, z), z, heading, YARD[kind], kind);
    this.hold(x, z, r, high, posts, heading);
  }

  stream(group) {
    const material = signMaterial('life', this.sheet.map, { fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor = vec4(1.);' } });
    this.tiles.forEach((map, far) => {
      for (const [k, list] of map) {
        const [x, z] = [Math.floor(k / 1000) * T - 8000, (k % 1000) * T - 8000];
        G.stream.add(x, z, x + T, z + T, far ? FAR : NEAR, () => {
          const mesh = new THREE.Mesh(this.draw(list), material);
          mesh.castShadow = !far;
          mesh.receiveShadow = true;
          mesh.matrixAutoUpdate = false;
          group.add(mesh);
          return [mesh];
        });
      }
    });
  }
  draw(list) {
    const m = new Mesher({ extra: true });
    for (const [x, y, z, heading, draw] of list) {
      const r = (k) => code(x, z, k + 11);
      const texts = [];
      // Everything solid first, then what is printed, which wants the picture.
      const sign = (key, w, h, up, out, glow = 0.02, back = false) => texts.push([key, w, h, up, out, glow, back]);
      sign.uv = this.sheet.uv;
      m.at(x, y, z, heading, () => {
        if (draw.raw) draw(m, r, sign);
        else solid(m, () => draw(m, r, sign));
        for (const [key, w, h, up, out, glow, back] of texts) {
          m.data = [0, 0.5, 0, glow];
          face(m, w, h, up, out, this.sheet.uv(key), back);
        }
      });
    }
    return m.build();
  }
}

export function buildLife(world) {
  const group = new THREE.Group();
  group.name = 'life';
  const life = (world.life = new Life(world));
  planNooks(life);
  shops(life);
  offices(life);
  roofs(life);
  courts(life);
  gates(life);
  parks(life);
  schools(life);
  mosques(life);
  sites(life);
  flagsAcross(life);
  life.weed();
  life.stream(group);
  return group;
}

/* ---------- shops ---------- */

function shops(life) {
  const { world } = life;
  const over = new Map();
  for (const p of world.facades.balconies) {
    const k = Math.floor(p.x / 8) * 4096 + Math.floor(p.z / 8);
    (over.get(k) ?? over.set(k, []).get(k)).push(p);
  }
  /** Is a balcony in the way of a sign from y0 to y1? */
  const under = (x, z, y0, y1) => {
    const [i, j] = [Math.floor(x / 8), Math.floor(z / 8)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const p of over.get(a * 4096 + b) ?? []) if (p.y < y1 && p.y + 2.6 > y0 && Math.hypot(p.x - x, p.z - z) < p.w / 2 + 0.25) return true;
    return false;
  };
  for (const s of world.shops) {
    if (!inCity(s.x, s.z, 15)) continue;
    const [fx, fz] = [Math.sin(s.heading), Math.cos(s.heading)];
    const on = (side, out) => [s.x + fz * side + fx * out, s.z - fx * side + fz * out];
    const luck = (k) => code(s.x, s.z, k);
    if (BLADES[s.type]) {
      const road = world.nearestRoad(s.x + fx * 6, s.z + fz * 6, (r) => r.cls !== 'service');
      if (road && road.d < 30 && luck(2) < bladeShare(road.road.cls)) {
        const jut = s.jut ?? 0;
        const y = s.y + (s.top - s.y) + 0.35;
        for (const side of luck(3) < 0.5 ? [1, -1, 0] : [-1, 1, 0]) {
          const [x, z] = on(side * (s.w / 2 - 0.2), jut);
          if (s.b.top < y + 2.2 || under(x + fx * 0.5, z + fz * 0.5, y, y + 2.4) || [0, 10].includes(world.surface(x + fx * 1.3, z + fz * 1.3)) || life.blades?.hits(x, z, 1.1)) continue;
          (life.blades ??= new Taken([])).add(x, z, 1.1);
          const type = s.type;
          const draw = (m, r, sign) => blade(m, type, sign, (fn) => solid(m, fn));
          draw.raw = true;
          life.put(true, x, y, z, s.heading, draw, 'blade');
          break;
        }
      }
    }
    if (s.shut) continue;
    let left = luck(4) < 0.4 ? 2 : 1;
    for (const [i, [thing, wide]] of waresOf(s.type).entries()) {
      if (!left || luck(5 + i) > 0.8) continue;
      const deep = thing === 'pole' ? 0.2 : 0.3;
      const side = besideDoor(s.w, s.door, wide, deep, luck(9 + i) < 0.5);
      if (side === null) continue;
      const [x, z] = on(side, deep);
      const [ox, oz] = on(side, 1);
      const y = world.height(ox, oz);
      if (!FLOOR.has(world.surface(ox, oz)) || Math.abs(y - s.y) > (thing === 'pole' ? 0.9 : 0.24) || world.stoopAt(ox, oz, 0.5) || life.ground.hits(x, z, wide / 2) || blocked(world, x + fx * 0.12, z + fz * 0.12, wide / 2 - 0.05, s)) continue;
      const [bx, bz] = on(side, 0.02);
      life.put(false, bx, thing === 'pole' ? s.y : y, bz, s.heading, WARE[thing], thing);
      life.ground.add(x, z, wide / 2);
      if (thing !== 'pole' && thing !== 'balls') world.solid.addPost(x, z, Math.min(0.42, wide / 2 - 0.05), y - 0.5, y + 1.4, 'life');
      left--;
    }
  }
}
/** Posts and fences only: the shop's own wall is meant to be near. */
function blocked(world, x, z, r, s) {
  let hit = false;
  world.solid.near(x, z, r + 0.5, (q) => {
    if (q.ref === s.b) return;
    const t = Math.max(0, Math.min(q.L, (x - q.ax) * q.tx + (z - q.az) * q.tz));
    if (Math.hypot(x - q.ax - t * q.tx, z - q.az - t * q.tz) < r) hit = true;
  }, (p) => {
    if (Math.hypot(x - p.x, z - p.z) < r + p.r) hit = true;
  });
  return hit;
}

/** Boards of dentists, lawyers and dance schools on the parapets of the first floor over the shops. */
function offices(life) {
  const { world } = life;
  for (const p of world.facades.balconies) {
    const { b } = p;
    if (!b.shops || p.kind === 'iron' || p.kind === 'glass' || p.y > b.floor + b.ground + b.storey * 1.5 || p.w < 2) continue;
    const u = code(p.x, p.z, 21);
    if (u > (p.y < b.floor + b.ground + 0.5 ? 0.3 : 0.1) || !inCity(p.x, p.z, 15)) continue;
    const [fx, fz] = [Math.sin(p.heading), Math.cos(p.heading)];
    const road = world.nearestRoad(p.x + fx * 6, p.z + fz * 6, (r) => r.cls !== 'service');
    if (!road || road.d > 30 || !['primary', 'secondary', 'tertiary', 'residential'].includes(road.road.cls)) continue;
    const key = `o_${Math.floor(code(p.x, p.z, 22) * OFFICES.length)}`;
    const w = Math.min(2.5, p.w - 0.3);
    const lit = glazed(p) ? 0.12 : 0.03;
    life.put(true, p.x + fx * 1.2, p.y, p.z + fz * 1.2, p.heading, (m, r, sign) => {
      m.data = [0, 0.6, 0.2, 0];
      m.tint(0x3a3d3f).box(0, 0.44, 0.03, w + 0.06, 0.8, 0.05);
      sign(key, w, 0.74, 0.44, 0.06, lit);
    }, 'office');
  }
}

/* ---------- roofs ---------- */

function roofs(life) {
  const { world } = life;
  const { up } = life;
  for (const b of world.buildings) {
    if (b.own || b.roof || b.claimed || !['coop', 'apart', 'newapart', 'commercial', 'school'].includes(b.style) || !inCity(b.x, b.z, 15)) continue;
    const place = (r, k) => {
      for (let i = 0; i < 9; i++) {
        const [x, z] = [b.x0 + (b.x1 - b.x0) * code(b.x, b.z, k + i * 2), b.z0 + (b.z1 - b.z0) * code(b.x, b.z, k + i * 2 + 1)];
        if (within(b, x, z) && wallDistance(b, x, z) > r + 0.4 && !up.hits(x, z, r)) return up.add(x, z, r), [x, z];
      }
      return null;
    };
    const old = b.style === 'coop' || b.style === 'apart';
    const n = old ? 1 + Math.floor(code(b.x, b.z, 31) * 3) : code(b.x, b.z, 31) < 0.4 ? 1 : 0;
    const kind = code(b.x, b.z, 32) < 0.7 ? 'tank' : 'drumtank';
    const turn = Math.atan2(b.front?.nx ?? 0, b.front?.nz ?? 1);
    for (let i = 0; i < n; i++) {
      const p = place(0.9, 40 + i * 20);
      if (p) life.put(true, p[0], b.top + 0.02, p[1], turn, ROOF[kind], kind);
    }
    if (old && code(b.x, b.z, 33) < 0.45) {
      const p = place(2.5, 120);
      if (p) life.put(false, p[0], b.top + 0.02, p[1], turn + 1.57, YARD.washing, 'roofwash');
    }
    if (old && code(b.x, b.z, 34) < 0.25) {
      const p = place(1.2, 160);
      if (p) life.put(false, p[0], b.top + 0.02, p[1], turn, ROOF.corner, 'roofcorner');
    }
  }
}
export function within(b, x, z) {
  let odd = false;
  for (let i = 0, j = b.n - 1; i < b.n; j = i++) {
    const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}

/* ---------- between the blocks ---------- */

const ARBOUR = [[-1.6, -1.6, 0.12], [1.6, -1.6, 0.12], [-1.6, 1.6, 0.12], [1.6, 1.6, 0.12], [-1.3, -0.8, 0.35], [-1.3, 0, 0.35], [-1.3, 0.8, 0.35], [1.3, -0.8, 0.35], [1.3, 0, 0.35], [1.3, 0.8, 0.35], [0, -0.4, 0.5], [0, 0.4, 0.5]];
const LINE = [[-2.4, 0, 0.06], [2.4, 0, 0.06]];

/** What neighbours share: one arbour an estate, a bar for the carpets, washing lines, houses for the cats. */
function courts(life) {
  const { world } = life;
  const fams = new Map();
  for (const b of world.buildings) if (b.fam && !b.own && ['coop', 'apart', 'newapart'].includes(b.style) && inCity(b.x, b.z, 25)) (fams.get(b.fam) ?? fams.set(b.fam, []).get(b.fam)).push(b);
  for (const [fam, blocks] of fams) {
    const [cx, cz] = [blocks.reduce((s, b) => s + b.x, 0) / blocks.length, blocks.reduce((s, b) => s + b.z, 0) / blocks.length];
    const luck = (k) => hash(fam * 53 + k);
    if (blocks.length > 1 && luck(1) < 0.75) {
      const p = life.spot(cx, cz, 26, 2.3, GREEN, { step: 0.3 });
      if (p) life.yard('arbour', p[0], p[1], Math.round(luck(2) * 4) * 1.57 + 0.2, 2.3, 2.2, ARBOUR);
    }
    if (blocks.length > 1 && blocks[0].style !== 'newapart' && luck(3) < 0.4) {
      const p = life.spot(cx + 9, cz + 4, 24, 1.4, YARDS);
      if (p) life.yard('carpetbar', p[0], p[1], luck(4) * 3, 1.4, 1.8, [[-1.2, 0, 0.06], [1.2, 0, 0.06]]);
    }
    if (blocks[0].style !== 'newapart' && luck(5) < 0.35) {
      const p = life.spot(cx - 8, cz - 7, 26, 2.6, GREEN, { step: 0.25 });
      if (p) life.yard('washing', p[0], p[1], luck(6) * 3, 2.6, 2, LINE);
    }
    if (luck(7) < 0.14) {
      const b = blocks[Math.floor(luck(8) * blocks.length)];
      const p = life.spot(b.x, b.z, 22, 0.6, YARDS);
      if (p) life.yard('cathouse', p[0], p[1], Math.atan2(p[0] - b.x, p[1] - b.z), 0.6, 0.8, [[0, 0, 0.38]]);
    }
  }
  // Pots of the ground floor beside the doors.
  for (const d of world.doors) {
    if (code(d.x, d.z, 61) > 0.16 || !inCity(d.x, d.z, 15)) continue;
    const [fx, fz] = [Math.sin(d.heading), Math.cos(d.heading)];
    const side = code(d.x, d.z, 62) < 0.5 ? -1.35 : 1.35;
    const [x, z] = [d.x + fz * side + fx * 0.02, d.z - fx * side + fz * 0.02];
    const [ox, oz] = [x + fx, z + fz];
    if (![...FLOOR, ...GREEN].includes(world.surface(ox, oz)) || world.stoopAt(ox, oz, 0.6) || life.ground.hits(x + fx * 0.2, z + fz * 0.2, 0.45)) continue;
    const y = world.height(ox, oz);
    if (Math.abs(y - d.y) > 0.4) continue;
    life.put(false, x, y, z, d.heading, WARE.tins, 'tins');
    life.ground.add(x, z, 0.4);
  }
}

/** Guard hut and raised arm where the way into a newly built estate leaves the street. */
function gates(life) {
  const { world } = life;
  const done = [];
  const fams = new Set();
  for (const b of world.buildings) {
    if (b.style !== 'newapart' || !b.fam || fams.has(b.fam) || b.levels < 5 || !inCity(b.x, b.z, 30)) continue;
    const way = world.nearestRoad(b.x, b.z, (r) => r.cls === 'service' && !r.shut && r.length > 14);
    if (!way || way.d > 45) continue;
    const { road } = way;
    // From the end that lies on a street.
    const real = (n) => [...world.out[n].map((e) => e.road), ...world.incoming(n)].some((q) => q.cls !== 'service');
    const from = real(road.a) ? 1 : real(road.b) ? -1 : 0;
    if (!from) continue;
    for (const s of [9, 11.5, 14, 17]) {
      if (s > road.length - 3) break;
      const [x, z, tx, tz] = along(road, from > 0 ? s : road.length - s);
      const [dx, dz] = [tx * from, tz * from];
      let ok = false;
      for (const side of [1, -1]) {
        const off = road.width / 2 + 1.75;
        const [px, pz] = [x - dz * off * side, z + dx * off * side];
        if (done.some((q) => Math.hypot(q[0] - px, q[1] - pz) < 60) || !life.free(px, pz, 1.35, new Set([...YARDS, SURF.walk, SURF.apron, SURF.concrete]), { step: 0.4 })) continue;
        // The hut's right hand is the way; its front looks at whoever drives in.
        const heading = side > 0 ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz);
        life.yard('guard', px, pz, heading, 1.5, 2.3, [[-0.45, -0.45, 0.5], [0.45, -0.45, 0.5], [-0.45, 0.45, 0.5], [0.45, 0.45, 0.5], [-1.35, 0.6, 0.15]]);
        done.push([px, pz]);
        ok = true;
        break;
      }
      if (ok) break;
    }
    fams.add(b.fam);
  }
}

/* ---------- parks, schools, mosques, building sites ---------- */

const TABLE = [[0, 0, 0.5], [0, 0.72, 0.2], [0, -0.72, 0.2], [0.72, 0, 0.2], [-0.72, 0, 0.2]];
function parks(life) {
  const { world } = life;
  const list = world.pois.filter((p) => /leisure=park/i.test(p[1])).map((p) => [p[2], p[3]]).filter(([x, z]) => inCity(x, z, 25));
  for (const [cx, cz] of list) {
    const hut = life.spot(cx, cz, 34, 2.3, YARDS, { step: 0.4 }, (x, z) => (world.nearestRoad(x, z)?.d ?? 99) > 9);
    if (hut && code(cx, cz, 70) < 0.7) {
      const heading = Math.atan2(cx - hut[0] + 0.01, cz - hut[1]);
      life.yard('teahut', hut[0], hut[1], heading, 2.2, 2.5, [[-1.2, 0, 0.5], [0, -0.3, 0.6], [1.2, 0, 0.5], [-0.8, 0.7, 0.2], [0, 0.7, 0.2], [0.8, 0.7, 0.2]], true);
      const [fx, fz] = [Math.sin(heading), Math.cos(heading)];
      for (let i = 0; i < 8; i++) {
        const [s, d] = [((i % 4) - 1.5) * 2.7, 4 + Math.floor(i / 4) * 2.8];
        const [x, z] = [hut[0] + fz * s + fx * d, hut[1] - fx * s + fz * d];
        if (!life.free(x, z, 1.15, YARDS)) continue;
        life.yard('teaset', x, z, code(x, z, 3) * 1.5, 1.15, 0.85, TABLE);
      }
    }
    const more = [['books', 0.5, 1.6, [[0, 0, 0.4]], 0.6, 7], ['chess', 1, 0.8, [[0, 0, 0.42], [-0.75, 0, 0.2], [0.75, 0, 0.2]], 0.7, -8], ['arbour', 2.3, 2.2, ARBOUR, 0.6, 12], ['cathouse', 0.6, 0.8, [[0, 0, 0.38]], 0.5, -13]];
    for (const [i, [kind, r, high, posts, share, off]] of more.entries()) {
      if (code(cx, cz, 80 + i) > share) continue;
      const p = life.spot(cx + off, cz - off * 0.6, 26, r + 0.2, YARDS, { step: 0.3 });
      if (p) life.yard(kind, p[0], p[1], Math.atan2(cx - p[0], cz - p[1]), r, high, posts);
    }
  }
}

function schools(life) {
  const { world } = life;
  const seen = [];
  for (const b of world.buildings) {
    if (b.style !== 'school' || !inCity(b.x, b.z, 25) || seen.some((q) => Math.hypot(q[0] - b.x, q[1] - b.z) < 70)) continue;
    seen.push([b.x, b.z]);
    const ground = new Set([SURF.yard, SURF.paved, SURF.concrete, SURF.apron, SURF.lawn]);
    const e = b.front;
    if (!e) continue;
    const [mx, mz] = [(e.ax + e.bx) / 2 + e.nx * 9, (e.az + e.bz) / 2 + e.nz * 9];
    const flag = life.spot(mx, mz, 22, 1, ground);
    if (flag) life.yard('flag', flag[0], flag[1], Math.atan2(e.nx, e.nz), 1, 3, [[0, 0, 0.7]], true);
    const p = life.spot(mx + e.nx * 4, mz + e.nz * 4, 34, 5.5, ground, { step: 0.5 });
    if (!p) continue;
    const a = Math.atan2(e.nx, e.nz) + 1.57;
    for (const s of [-1, 1]) {
      const [x, z] = [p[0] + Math.sin(a) * s * 5.2, p[1] + Math.cos(a) * s * 5.2];
      life.yard('hoop', x, z, s > 0 ? a + Math.PI : a, 0.4, 3, [[0, 0, 0.1]], true);
    }
    for (const i of [-2, 2]) for (const j of [-4, 0, 4]) life.bare(p[0] + Math.cos(a) * i + Math.sin(a) * j, p[1] - Math.sin(a) * i + Math.cos(a) * j, 2);
    // Rubber floor and lines of the little court.
    life.put(false, p[0], world.height(p[0], p[1]), p[1], a, (m) => {
      m.data = [0, 0.9, 0, 0];
      let lift = 0.02;
      const at = (x, z) => [x, world.height(p[0] + Math.cos(a) * x + Math.sin(a) * z, p[1] - Math.sin(a) * x + Math.cos(a) * z) - world.height(p[0], p[1]) + lift, z];
      const line = (x0, z0, x1, z1) => {
        const L = Math.hypot(x1 - x0, z1 - z0), [nx, nz] = [((z1 - z0) / L) * 0.035, (-(x1 - x0) / L) * 0.035];
        for (let k = 0, n = Math.ceil(L / 2); k < n; k++) {
          const q = (t, s) => at(x0 + (x1 - x0) * t + nx * s, z0 + (z1 - z0) * t + nz * s);
          m.quad(q(k / n, -1), q((k + 1) / n, -1), q((k + 1) / n, 1), q(k / n, 1));
        }
      };
      m.tint(0x7d4638);
      for (let i = -4; i < 4; i++) for (let j = -6; j < 6; j++) m.quad(at(i * 0.95, j * 0.95 + 0.95), at(i * 0.95 + 0.95, j * 0.95 + 0.95), at(i * 0.95 + 0.95, j * 0.95), at(i * 0.95, j * 0.95));
      lift = 0.032;
      m.tint(0xe9e4d4);
      for (const s of [-1, 1]) line(-3, s * 4.8, 3, s * 4.8), line(s * 3, -4.8, s * 3, 4.8), line(-1.1, s * 2.4, 1.1, s * 2.4), line(-1.1, s * 2.4, -1.1, s * 4.8), line(1.1, s * 2.4, 1.1, s * 4.8);
      line(-3, 0, 3, 0);
      for (let k = 0; k < 14; k++) line(Math.sin(k * 0.4488), Math.cos(k * 0.4488), Math.sin((k + 1) * 0.4488), Math.cos((k + 1) * 0.4488));
    }, 'court');
  }
}

function mosques(life) {
  const { world } = life;
  const ground = new Set([...FLOOR, ...YARDS]);
  for (const q of world.mosques ?? []) {
    if (!inCity(q.x, q.z, 20)) continue;
    const at = q.court ?? q;
    const p = life.spot(at.x + 5, at.z, 18, 1.2, ground);
    if (p) life.yard('shoes', p[0], p[1], Math.atan2(at.x - p[0], at.z - p[1]), 1.1, 0.95, [[-0.5, 0, 0.3], [0, 0, 0.3], [0.5, 0, 0.3], [-0.5, 0.75, 0.25], [0.5, 0.75, 0.25]]);
    const c = life.spot(at.x - 6, at.z + 3, 18, 0.7, ground);
    if (c) life.yard('cathouse', c[0], c[1], Math.atan2(at.x - c[0], at.z - c[1]), 0.6, 0.8, [[0, 0, 0.38]]);
  }
}

function sites(life) {
  const { world } = life;
  const busy = (world.buildingSites ?? []).map((s) => s.building);
  for (const b of world.buildings) {
    if (b.style !== 'construction' || busy.includes(b.id) || !inCity(b.x, b.z, 20)) continue;
    for (const [kind, r, posts, k] of [['bricks', 1.6, [[-0.6, 0, 0.55], [0.6, 0, 0.55]], 1], ['bricks', 1.6, [[-0.6, 0, 0.55], [0.6, 0, 0.55]], 2], ['barrow', 0.9, [[0, 0, 0.35]], 3]]) {
      const p = life.spot(b.x + (k - 2) * 7, b.z + (k % 2) * 8, 26, r, new Set([...YARDS, SURF.soil, SURF.concrete]));
      if (p) life.yard(kind, p[0], p[1], code(p[0], p[1], 5) * 6, r, 1.1, posts);
    }
  }
}

/** Little flags from house to house over narrow streets full of shops. */
function flagsAcross(life) {
  const { world } = life;
  let n = 0;
  for (const r of world.roads) {
    if (!['residential', 'living_street', 'tertiary', 'unclassified'].includes(r.cls) || r.width > 9 || r.bridge || r.tunnel || r.length < 40 || !r.name) continue;
    const mid = along(r, r.length / 2);
    if (!inCity(mid[0], mid[1], 20)) continue;
    let near = 0;
    for (const s of [0.2, 0.5, 0.8]) {
      const [x, z] = along(r, r.length * s);
      if (life.fronts.hits(x - along(r, r.length * s)[3] * 6, z + along(r, r.length * s)[2] * 6, 4) || life.fronts.hits(x + along(r, r.length * s)[3] * 6, z - along(r, r.length * s)[2] * 6, 4)) near++;
    }
    if (near < 2 || hash(r.id * 17 + 5) > 0.5) continue;
    for (let s = 12; s < r.length - 10; s += 17) {
      const [x, z, tx, tz] = along(r, s);
      const y = world.terrain(x, z);
      const ends = [1, -1].map((k) => {
        const d = world.solid.ray(x, y + 6, z, -tz * k, tx * k, 13);
        const b = d < 13 && world.solid.hitSeg?.ref;
        return b?.pts && b.top > y + 7 ? [x - tz * k * (d - 0.05), y + 6.1, z + tx * k * (d - 0.05)] : null;
      });
      if (!ends[0] || !ends[1]) continue;
      const rel = ends.map((p) => [p[0] - x, p[1] - y, p[2] - z]);
      life.put(true, x, y, z, 0, (m, q) => bunting(m, rel[0], rel[1], 0.55, q), 'bunting');
      if (++n > 60) return;
    }
  }
}
