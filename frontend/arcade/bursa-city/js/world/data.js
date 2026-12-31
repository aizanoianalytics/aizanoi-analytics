/** The city as data: height, surfaces, buildings, road graph, and everything one can bump into. */
import { clamp } from '../core/g.js';
import { inCity } from './bounds.js';
import { Roofs } from './roofs.js';
import { unpack } from './unpack.js';
import { Plots } from './plots.js';
import { LEVELS } from '../data/levels.js';
import { storeys } from './liferules.js';
import { Blocks, firstBytes } from './blocks.js';

const get = async (name, kind = 'arrayBuffer', packed = true) => {
  const r = await fetch(new URL(`../../data/world/${name}`, import.meta.url));
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const data = await r[kind]();
  return kind === 'arrayBuffer' && packed ? unpack(data) : data;
};

/** The surface pictures unpacked by a worker, or null where there is none. */
const beside = (names, w, h, strip) => new Promise((done) => {
  if (typeof Worker !== 'function') return done(null);
  const worker = new Worker(new URL('./surface-worker.js', import.meta.url), { type: 'module' });
  const end = (v) => (worker.terminate(), done(v));
  worker.onmessage = ({ data }) => end(typeof data === 'string' ? null : data);
  worker.onerror = () => end(null);
  worker.postMessage({ urls: names.map((n) => new URL(`../../data/world/${n}`, import.meta.url).href), w, h, strip });
});

export const SURF = { asphalt: 0, walk: 1, service: 2, paved: 3, rail: 4, pitch: 5, lawn: 6, concrete: 7, apron: 8, yard: 9, building: 10, crop: 11, soil: 12, track: 13 };

/** Height of one storey and of the ground floor when it holds shops. */
export /** Cadde Ataevler, the culture centre */
const OWN = [[-27, -16, 12], [-39, 64, 12],
  // old timber houses of Çalı and Yaylacık
  [-3428, 5824, 2], [-3409, 5844, 2], [-3410, 5790, 2], [-3414, 5871, 2], [-3425, 5850, 2], [-3356, 5774, 2], [-3349, 5749, 2], [-3363, 5874, 2],
  [-4883, 5271, 2], [-4859, 5217, 2], [-4825, 5228, 2], [-4811, 5263, 2], [-4812, 5246, 2], [-4805, 5255, 2], [-4790, 5211, 2]];
const STOREY = {
  coop: 2.8, apart: 2.9, newapart: 3, house: 2.85, industrial: 4.2, school: 3.4, mosque: 3.6, commercial: 3.7,
  station: 4.2, canopy: 3.6, grand: 4.4, construction: 3,
};

/** Where the title and a new game begin. */
const START = [-40, 330];
/** The end of a route, beside the numbered junctions. */
const GOAL = -2;

export class World {
  async load(progress = () => {}) {
    const names = ['terrain.bin', 'roofs.bin', 'kerbs.bin', 'horizon.bin'];
    let done = 0;
    const tick = (v) => (progress(++done / 9), v);
    // The surface takes longest: it is unpacked while the rest still comes in.
    const plan = get('world.json', 'json').then(tick);
    const surface = plan.then(({ meta }) => this.readSurface(meta));
    surface.catch(() => {});
    // Of the ground only what the first pictures show; the rest comes in while the game runs.
    const ground = plan.then(async ({ meta }) => {
      this.plots = await new Plots((n) => get(n, 'arrayBuffer', false), { x0: meta.rect[0], z0: meta.rect[1], tile: meta.tile }).open();
      await this.plots.near(START[0], START[1], 700);
      tick();
    });
    ground.catch(() => {});
    const [meta, buildings, beyond, ...bins] = await Promise.all([
      plan,
      get('buildings.json', 'json').then(tick),
      get('outskirts.json', 'json').then(tick),
      ...names.map((n) => get(n).then(tick)),
    ]);
    Object.assign(this, meta);
    this.beyond = beyond;
    [this.terrainBin, this.roofsBin, this.kerbsBin, this.horizonBin] = bins;
    const m = this.meta;
    m.lift[SURF.walk] = 0.18; // the kerb height the building rules ask for; the survey has 14 cm
    [this.x0, this.z0, this.x1, this.z1] = m.rect;
    this.pad = m.pad;
    this.cell = m.cell;
    [this.gx, this.gz] = m.grid;
    const cm = new Int16Array(this.terrainBin);
    this.H = Float32Array.from(cm, (v) => v / 100);
    this.level(4245.1, 1091.6, 78, 100);
    await surface.then(tick);
    await ground;
    this.readBuildings(buildings);
    this.solid = new Solid(this);
    this.readGraph();
    this.readDecks();
    // A few lamps of the parks and estates come out in the middle of a lane.
    this.lamps = this.lamps.filter(([x, z]) => {
      const near = this.nearestRoad(x, z, (r) => !r.bridge && !r.tunnel);
      return !near || near.d > near.road.width / 2 - 0.3;
    });
    this.lightParks();
  }

  /** Low lamps along the paths over the grass and beside the playgrounds: [x, z, heading, 2]. The survey knows street lamps only. */
  lightParks() {
    const near = new Map();
    const key = (x, z) => Math.floor(x / 20) * 65536 + Math.floor(z / 20);
    const put = (map, x, z) => map.get(key(x, z))?.push([x, z]) ?? map.set(key(x, z), [[x, z]]);
    const free = (map, x, z, r) => {
      for (const a of [-20, 0, 20]) for (const b of [-20, 0, 20]) for (const p of map.get(key(x + a, z + b)) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < r) return false;
      return true;
    };
    for (const l of this.lamps) put(near, l[0], l[1]);
    const trees = new Map();
    for (const t of this.trees) put(trees, t[0], t[1]);
    const plant = (x, z, a) => {
      if (this.surface(x, z) !== SURF.lawn || !free(near, x, z, 17) || !free(trees, x, z, 1.3)) return false;
      put(near, x, z);
      return this.lamps.push([x, z, a, 2]);
    };
    for (const [, width, p] of this.footpaths) {
      let side = 1;
      for (let i = 2; i < p.length; i += 2) {
        const [dx, dz] = [p[i] - p[i - 2], p[i + 1] - p[i - 1]];
        const L = Math.hypot(dx, dz) || 1;
        const off = width / 2 + 0.7;
        for (let s = 1; s < L; s += 2.5) {
          const [x, z] = [p[i - 2] + (dx * s) / L, p[i - 1] + (dz * s) / L];
          for (const e of [side, -side]) {
            const [nx, nz] = [(-dz / L) * e, (dx / L) * e];
            // Grass well beyond the lamp: a park, not the strip beside a road.
            if (this.surface(x + nx * (off + 3), z + nz * (off + 3)) !== SURF.lawn || !plant(x + nx * off, z + nz * off, Math.atan2(-nx, -nz))) continue;
            side = -e;
            break;
          }
        }
      }
    }
    for (const [kind, , , p] of this.areas) {
      if (kind !== 'playground') continue;
      const n = p.length / 2;
      let [cx, cz] = [0, 0];
      for (let i = 0; i < p.length; i += 2) (cx += p[i] / n), (cz += p[i + 1] / n);
      for (let i = 0; i < p.length; i += 2) {
        const [dx, dz] = [p[i] - cx, p[i + 1] - cz];
        const k = 1 + 1 / (Math.hypot(dx, dz) || 1);
        plant(cx + dx * k, cz + dz * k, Math.atan2(-dx, -dz));
      }
    }
  }

  /** Digs level ground (the pitch of the stadium): never above its middle within `r`, as surveyed from `out` on. */
  level(cx, cz, r, out) {
    const y = this.terrain(cx, cz);
    for (let j = 0; j < this.gz; j++)
      for (let i = 0; i < this.gx; i++) {
        const d = Math.hypot(this.x0 - this.pad + i * this.cell - cx, this.z0 - this.pad + j * this.cell - cz);
        const o = j * this.gx + i;
        if (d < out && this.H[o] > y) this.H[o] = y + (this.H[o] - y) * clamp((d - r) / (out - r), 0, 1);
      }
  }

  /** One byte per square metre, stored as pictures of `strip` rows each. */
  async readSurface({ strip, rect: [x0, z0, x1, z1] }) {
    this.sw = x1 - x0;
    this.sh = z1 - z0;
    const names = Array.from({ length: Math.ceil(this.sh / strip) }, (_, k) => `surface_${k}.png`);
    this.surf = await beside(names, this.sw, this.sh, strip);
    if (this.surf) return;
    this.surf = new Uint8Array(this.sw * this.sh);
    const c = new OffscreenCanvas(this.sw, strip);
    const x = c.getContext('2d', { willReadFrequently: true });
    const files = names.map((n) => get(n, 'blob'));
    for (let k = 0; k < files.length; k++) {
      const img = await createImageBitmap(await files[k], { colorSpaceConversion: 'none' });
      x.drawImage(img, 0, 0);
      firstBytes(x.getImageData(0, 0, this.sw, img.height).data, this.surf, k * strip * this.sw);
      img.close();
    }
  }

  /** Bare terrain, the same triangles the ground mesh is cut from. */
  terrain(x, z) {
    const { gx, H, cell } = this;
    let u = (x - this.x0 + this.pad) / cell;
    let v = (z - this.z0 + this.pad) / cell;
    const i = clamp(Math.floor(u), 0, gx - 2);
    const j = clamp(Math.floor(v), 0, this.gz - 2);
    u -= i;
    v -= j;
    const o = j * gx + i;
    const a = H[o];
    const b = H[o + 1];
    const c = H[o + gx];
    const d = H[o + gx + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  surface(x, z) {
    const i = Math.floor(x - this.x0);
    const j = Math.floor(z - this.z0);
    return i < 0 || j < 0 || i >= this.sw || j >= this.sh ? SURF.yard : this.surf ? this.surf[j * this.sw + i] : this.blocks.get(i, j);
  }
  /** Can there be a house round this point? The map of surfaces knows for sure where there is none, and at once. */
  built(x, z) {
    return this.surface(x, z) === SURF.building || this.surface(x - 1, z) === SURF.building || this.surface(x + 1, z) === SURF.building || this.surface(x, z - 1) === SURF.building || this.surface(x, z + 1) === SURF.building;
  }
  /** The city is built, nobody paints on its surfaces any more: 82 MB become 18. */
  settle() {
    this.roofs = new Roofs(this.buildings);
    this.blocks = new Blocks(this.surf, this.sw, this.sh);
    this.surf = null;
  }

  /** Bridges and the slabs over the underpass, as strips with their own height. */
  readDecks() {
    this.strips = [];
    // Highway slabs start on solid ground on both sides of the cutting.
    for (const [name, width, p] of this.decks)
      this.strips.push(this.strip(name, width, extend(p.slice(0, 2), p.slice(-2), 26), 0));
    // Bridges over the railway cuttings follow their street and run straight from bank to bank.
    for (const [name, width, p] of this.slabs ?? []) {
      const pts = [];
      let L = 0;
      for (let i = 0; i < p.length; i += 2) {
        if (i) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        pts.push([p[i], p[i + 1], L]);
      }
      const y0 = this.terrain(pts[0][0], pts[0][1]);
      const y1 = this.terrain(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      for (let i = 1; i < pts.length; i++) {
        const s = this.strip(name, width, [pts[i - 1], pts[i]], 0);
        s.ya = y0 + ((y1 - y0) * pts[i - 1][2]) / L;
        s.yb = y0 + ((y1 - y0) * pts[i][2]) / L;
        this.strips.push(s);
      }
    }
  }
  strip(name, width, [a, b], rise) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return {
      name, width, a, b, L, rise,
      dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L,
      ya: this.terrain(...a), yb: this.terrain(...b),
    };
  }

  /**
   * Height of whatever is walkable at x,z below `y` (a strip above the head is a ceiling, not a floor).
   * Kerb steps come from the surface map.
   */
  height(x, z, y = 1e9) {
    const pit = this.pit?.(x, z) ?? 0;
    let best = this.terrain(x, z) + (pit > 0 ? 0.03 - pit : this.meta.lift[this.surface(x, z)] ?? 0.1);
    // Only what is well above the street asks for a roof under its feet.
    if (y - best > 4 && y < 1e8 && this.roofs) {
      const h = this.roofs.height(x, z);
      if (h > best && h <= y + 0.7) best = h;
    }
    const over = this.raisedAt(x, z);
    if (!over) return best;
    for (const s of over.strips) {
      const px = x - s.a[0];
      const pz = z - s.a[1];
      const t = px * s.dx + pz * s.dz;
      if (t < 0 || t > s.L || Math.abs(px * s.dz - pz * s.dx) > s.width / 2) continue;
      const h = s.ya + ((s.yb - s.ya) * t) / s.L + s.rise;
      if (h > best && h <= y + 1.1) best = h;
    }
    for (const f of over.floors) {
      if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1 || (f.indoors && y === 1e9)) continue;
      const h = f.at(x, z);
      // A ramp is taken at speed: a wheel may find itself well up it within one frame.
      if (h !== null && h > best && h <= y + (f.step ?? 0.7)) best = h;
    }
    return best;
  }

  /**
   * Where a vehicle stands at x,z. A street passes under footbridges and platforms, and under a road bridge
   * unless it is the bridge or leads onto it.
   */
  carHeight(x, z, road) {
    const top = this.height(x, z);
    const low = this.height(x, z, this.terrain(x, z) + 0.3);
    if (top - low < 1) return top;
    if (!road) {
      const n = this.nearestRoad(x, z);
      if (!n || n.d > n.road.width / 2 + 2) return top;
      road = n.road;
    }
    // The ends of the bridges; a one-way street coming off one does not have it among its ways out.
    this.bridgeEnds ??= new Set(this.roads.filter((r) => r.bridge).flatMap((r) => [r.a, r.b]));
    if (road.tunnel) return low;
    if (!road.bridge) {
      // Counted along the street: a slip road may pass under the bridge it climbs to.
      const s = this.nearestRoad(x, z, (r) => r === road)?.s ?? 0;
      if (!(this.bridgeEnds.has(road.a) && s < 24) && !(this.bridgeEnds.has(road.b) && road.length - s < 24)) return low;
    }
    let best = low;
    for (const s of this.raisedAt(x, z).strips) {
      const px = x - s.a[0], pz = z - s.a[1];
      const t = px * s.dx + pz * s.dz;
      if (t >= 0 && t <= s.L && Math.abs(px * s.dz - pz * s.dx) <= s.width / 2) best = Math.max(best, s.ya + ((s.yb - s.ya) * t) / s.L + s.rise);
    }
    return best;
  }

  /** Strips and floors that reach into the 8 m cell of a spot; floors may still be added while landmarks are built. */
  raisedAt(x, z) {
    const floors = (this.floors ??= []);
    if (this.raised?.source !== floors || this.raised.count > floors.length || this.raised.strips !== this.strips.length) {
      this.raised = { source: floors, count: 0, strips: this.strips.length, cells: new Map() };
      for (const s of this.strips) {
        const h = s.width / 2;
        this.spread('strips', s, Math.min(s.a[0], s.b[0]) - h, Math.min(s.a[1], s.b[1]) - h, Math.max(s.a[0], s.b[0]) + h, Math.max(s.a[1], s.b[1]) + h);
      }
    }
    const { raised } = this;
    for (; raised.count < floors.length; raised.count++) {
      const f = floors[raised.count];
      this.spread('floors', f, f.x0, f.z0, f.x1, f.z1);
    }
    return raised.cells.get(Math.floor(x / 8) * 65536 + Math.floor(z / 8));
  }

  spread(kind, item, x0, z0, x1, z1) {
    const { cells } = this.raised;
    for (let i = Math.floor(x0 / 8); i <= Math.floor(x1 / 8); i++)
      for (let j = Math.floor(z0 / 8); j <= Math.floor(z1 / 8); j++) {
        const key = i * 65536 + j;
        if (!cells.has(key)) cells.set(key, { strips: [], floors: [] });
        cells.get(key)[kind].push(item);
      }
  }

  normal(x, z, out) {
    const e = 0.6;
    out.set(this.terrain(x - e, z) - this.terrain(x + e, z), 2 * e, this.terrain(x, z - e) - this.terrain(x, z + e));
    return out.normalize();
  }

  readBuildings({ styles, fields, list }) {
    const at = Object.fromEntries(fields.map((f, i) => [f, i]));
    this.styles = styles;
    this.buildings = list.map((r, id) => {
      const p = r[at.pts];
      const pts = new Float32Array(p.length);
      let cx = 0;
      let cz = 0;
      let x0 = 1e9;
      let x1 = -1e9;
      let z0 = 1e9;
      let z1 = -1e9;
      for (let i = 0; i < p.length; i += 2) {
        const x = (pts[i] = p[i] / 100);
        const z = (pts[i + 1] = p[i + 1] / 100);
        cx += x;
        cz += z;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const n = p.length / 2;
      const shops = r[at.shops];
      let style = styles[r[at.style]] ?? r[at.style];
      // Nobody trades from a brick shell.
      if (shops && style === 'construction') style = 'newapart';
      const was = r[at.levels];
      const levels = storeys(was, LEVELS[id], shops);
      // The file holds the lowest and highest ground along the walls. Shops need a level door, homes sit a step above.
      let floor = r[at.top] / 100 + (style === 'canopy' ? 0 : 0.18);
      if (shops) {
        floor = -1e9;
        for (let i = 0; i < n; i++)
          if (shops & (1 << i)) {
            const j = (i + 1) % n;
            floor = Math.max(floor, this.terrain((pts[i * 2] + pts[j * 2]) / 2, (pts[i * 2 + 1] + pts[j * 2 + 1]) / 2) + 0.2);
          }
      }
      const storey = STOREY[style] ?? 2.9;
      const ground = shops ? 3.6 : storey;
      return {
        id, pts, n, style, levels, was, shops, floor, storey, ground,
        /** lowest ground at the walls, height of the eaves */
        base: r[at.base] / 100,
        top: floor + ground + storey * (levels - 1),
        seed: r[at.seed],
        tone: r[at.tone],
        /** estate the block was built with, 0 for single houses */
        fam: r[at.fam] ?? 0,
        roof: r[at.roof],
        name: r[at.name],
        x: cx / n, z: cz / n, x0, x1, z0, z1,
        /** drawn and walled by its own module under landmarks/ */
        own: OWN.some(([x, z, reach]) => Math.hypot(cx / n - x, cz / n - z) < reach),
      };
    });
  }

  readGraph() {
    const n = this.nodes.length / 2;
    this.out = Array.from({ length: n }, () => []);
    this.roads = this.edges.map(([a, b, cls, width, flags, name, flat], id) => {
      const pts = [];
      let s = 0;
      for (let i = 0; i < flat.length; i += 2) {
        const p = { x: flat[i], z: flat[i + 1], s: 0 };
        const q = pts[pts.length - 1];
        if (q) s += Math.hypot(p.x - q.x, p.z - q.z);
        p.s = s;
        pts.push(p);
      }
      const r = {
        id, a, b, width, name, pts, length: s,
        cls: this.meta.classes[cls] ?? cls,
        oneway: !!(flags & 1), link: !!(flags & 2), bridge: !!(flags & 4), tunnel: !!(flags & 8), round: !!(flags & 16),
      };
      r.box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of pts) (r.box[0] = Math.min(r.box[0], p.x)), (r.box[1] = Math.min(r.box[1], p.z)), (r.box[2] = Math.max(r.box[2], p.x)), (r.box[3] = Math.max(r.box[3], p.z));
      this.out[a].push({ road: r, dir: 1, to: b });
      if (!r.oneway) this.out[b].push({ road: r, dir: -1, to: a });
      return r;
    });
    // Coarse grid for "which road am I on".
    this.roadGrid = new Map();
    for (const r of this.roads)
      for (let i = 1; i < r.pts.length; i++) {
        const p = r.pts[i - 1];
        const q = r.pts[i];
        const steps = Math.ceil((q.s - p.s) / 25) || 1;
        for (let k = 0; k <= steps; k++) {
          const key = gridKey(p.x + ((q.x - p.x) * k) / steps, p.z + ((q.z - p.z) * k) / steps);
          let set = this.roadGrid.get(key);
          if (!set) this.roadGrid.set(key, (set = new Set()));
          set.add(r);
        }
      }
    this.shutRoads();
  }

  /** Marks as `shut` what no car can use: the ways into closed walls, and what hangs on them or on nothing at all. */
  shutRoads() {
    for (const [x, z] of WALLED) this.nearestRoad(x, z).road.shut = true;
    const next = this.out.map(() => []);
    for (const { a, b, shut } of this.roads) if (!shut) next[a].push(b), next[b].push(a);
    const part = new Map();
    let main = [];
    for (let i = 0; i < next.length; i++) {
      if (part.has(i)) continue;
      const all = [i];
      part.set(i, all);
      for (const n of all) for (const m of next[n]) if (!part.has(m)) part.set(m, all), all.push(m);
      if (all.length > main.length) main = all;
    }
    for (const r of this.roads) if (part.get(r.a) !== main) r.shut = true;
  }

  /** Nearest road point: {road, s, d, x, z, tx, tz} or null when nothing is within about 60 m. */
  nearestRoad(x, z, filter) {
    let best = null;
    let bp = null, bq = null, bt = 0;
    let bd = 1e9;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const set = this.roadGrid.get(gridKey(x + i * 50, z + j * 50));
        if (!set) continue;
        for (const r of set) {
          // Farther off than what is found already, all of it: most roads of a cell are.
          const c = r.box;
          const bx = Math.max(c[0] - x, 0, x - c[2]), bz = Math.max(c[1] - z, 0, z - c[3]);
          if (bx * bx + bz * bz > bd + 1e-6 || (filter && !filter(r))) continue;
          for (let k = 1; k < r.pts.length; k++) {
            const p = r.pts[k - 1];
            const q = r.pts[k];
            const L = q.s - p.s;
            if (L < 1e-3) continue;
            const tx = (q.x - p.x) / L;
            const tz = (q.z - p.z) / L;
            const t = clamp((x - p.x) * tx + (z - p.z) * tz, 0, L);
            const qx = p.x + tx * t;
            const qz = p.z + tz * t;
            const d = (x - qx) ** 2 + (z - qz) ** 2;
            if (d < bd) {
              bd = d;
              best = r;
              bp = p;
              bq = q;
              bt = t;
            }
          }
        }
      }
    if (!best) return null;
    const L = bq.s - bp.s, tx = (bq.x - bp.x) / L, tz = (bq.z - bp.z) / L;
    return { road: best, s: bp.s + bt, d: Math.sqrt(bd), x: bp.x + tx * bt, z: bp.z + tz * bt, tx, tz };
  }

  /** Driving route between two points along the graph (A*), as a list of {road, dir}. */
  route(ax, az, bx, bz, { oneway = true, heading = null } = {}) {
    const from = this.nearestRoad(ax, az, usable) ?? this.nearestRoad(ax, az);
    const to = this.nearestRoad(bx, bz, usable);
    if (!from || !to) return null;
    const facing = heading === null ? 0 : Math.sin(heading) * from.tx + Math.cos(heading) * from.tz;
    if (from.road === to.road && facing * (to.s - from.s) >= 0) {
      const dir = to.s >= from.s ? 1 : -1;
      if (dir > 0 || !from.road.oneway || !oneway) return Object.assign([{ road: from.road, dir, start: from.s, end: to.s }], { cost: Math.abs(to.s - from.s) });
    }
    const N = this.nodes;
    const h = (n) => n === GOAL ? 0 : Math.hypot(N[n * 2] - to.x, N[n * 2 + 1] - to.z);
    const cost = new Map();
    const prev = new Map();
    const open = new Heap();
    const speed = { trunk: 0.55, primary: 0.7, secondary: 0.75, tertiary: 0.85, service: 1.8 };
    // Roads run on beyond the land one may drive on: only for want of any other way.
    const abroad = (r) => ((r.abroad ??= !r.pts.every((p) => inCity(p.x, p.z, 20))) ? 20000 + r.length * 4 : 0);
    const push = (n, c, step) => {
      if (c >= (cost.get(n) ?? 1e9)) return;
      cost.set(n, c);
      prev.set(n, step);
      open.push(n, c + h(n) * 0.55);
    };
    // Whoever sits in a car would rather not turn round in the street.
    push(from.road.b, from.road.length - from.s + (facing < -0.2 ? 120 : 0), { road: from.road, dir: 1, from: -1 });
    if (!from.road.oneway || !oneway) push(from.road.a, from.s + (facing > 0.2 ? 120 : 0), { road: from.road, dir: -1, from: -1 });
    // What is left to drive on the last road counts too, from either end.
    const rest = new Map([[to.road.a, to.s]]);
    if (!to.road.oneway || !oneway) rest.set(to.road.b, Math.min(rest.get(to.road.b) ?? 1e9, to.road.length - to.s));
    let end = -1;
    while (open.size) {
      const n = open.pop();
      const c = cost.get(n);
      if (n === GOAL) {
        end = prev.get(GOAL).from;
        break;
      }
      if (rest.has(n)) push(GOAL, c + rest.get(n) * (speed[to.road.cls] ?? 1), { from: n });
      for (const e of this.out[n]) if (!e.road.shut) push(e.to, c + e.road.length * (speed[e.road.cls] ?? 1) + abroad(e.road), { ...e, from: n });
      if (!oneway) for (const r of this.incoming(n)) if (!r.shut) push(r.a, c + r.length + abroad(r), { road: r, dir: -1, from: n });
    }
    if (end < 0) return null;
    const legs = [{ road: to.road, dir: end === to.road.a ? 1 : -1, end: to.s }];
    for (let n = end; n >= 0; ) {
      const s = prev.get(n);
      legs.unshift({ road: s.road, dir: s.dir });
      n = s.from;
    }
    legs[0].start = from.s;
    legs.cost = cost.get(GOAL);
    return legs;
  }
  incoming(n) {
    if (!this.inc) {
      this.inc = new Map();
      for (const r of this.roads) if (r.oneway) (this.inc.get(r.b) ?? this.inc.set(r.b, []).get(r.b)).push(r);
    }
    return this.inc.get(n) ?? [];
  }
  /** The same route as points, for the map and the ground line. */
  routePoints(ax, az, bx, bz, opts = {}) {
    let legs = this.route(ax, az, bx, bz, opts);
    // A one-way road can leave no way but off the land, or none at all: better turn round where one stands.
    if (!legs || legs.some((l) => l.road.abroad)) {
      const back = this.route(ax, az, bx, bz, { ...opts, oneway: false });
      if (back && !(back.cost >= legs?.cost - 10000)) legs = back;
    }
    if (!legs) return null;
    const out = [];
    for (const { road, dir, start, end } of legs) {
      let pts = road.pts;
      const lo = dir > 0 ? (start ?? 0) : (end ?? 0);
      const hi = dir > 0 ? (end ?? road.length) : (start ?? road.length);
      pts = pts.filter((p) => p.s > lo + 0.5 && p.s < hi - 0.5).map((p) => [p.x, p.z]);
      pts.unshift(along(road, lo));
      pts.push(along(road, hi));
      if (dir < 0) pts.reverse();
      out.push(...pts);
    }
    return out;
  }
}

/** Point at arc length s of a road: [x, z, tx, tz]. */
export function along(road, s) {
  const p = road.pts;
  let i = 1;
  while (i < p.length - 1 && p[i].s < s) i++;
  const a = p[i - 1];
  const b = p[i];
  const L = b.s - a.s || 1;
  const t = clamp((s - a.s) / L, 0, 1);
  return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, (b.x - a.x) / L, (b.z - a.z) / L];
}

/** Middles of the service ways that lead into a building or between two walls: tools/plays/dead-roads.js finds them. */
const WALLED = [
  [3106.4, 1619.9], [3140, 1629.5], [3123.7, 1632.6], [2598.3, 57.3],
  [4547.1, -268.1], [4538.2, -202.6], [4539.6, -126.3], [4526.2, -19.8],
];
const usable = (r) => !r.shut;

const gridKey = (x, z) => Math.floor((x + 8000) / 50) * 4096 + Math.floor((z + 8000) / 50);
function extend(a, b, by) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const x = ((b[0] - a[0]) / L) * by;
  const z = ((b[1] - a[1]) / L) * by;
  return [[a[0] - x, a[1] - z], [b[0] + x, b[1] + z]];
}

class Heap {
  constructor() {
    this.k = [];
    this.v = [];
  }
  get size() {
    return this.k.length;
  }
  push(v, k) {
    let i = this.k.length;
    this.k.push(k);
    this.v.push(v);
    while (i) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= k) break;
      this.k[i] = this.k[p];
      this.v[i] = this.v[p];
      i = p;
    }
    this.k[i] = k;
    this.v[i] = v;
  }
  pop() {
    const top = this.v[0];
    const k = this.k.pop();
    const v = this.v.pop();
    const n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
        if (this.k[c] >= k) break;
        this.k[i] = this.k[c];
        this.v[i] = this.v[c];
        i = c;
      }
      this.k[i] = k;
      this.v[i] = v;
    }
    return top;
  }
}

function within({ pts, n }, x, z) {
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ax, az, bx, bz] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

/**
 * Static obstacles in a 10 m hash grid: wall segments (buildings, fences) and round posts (trees, lamps).
 * Each has a foot and a head height so one can stand on a low wall or drive under a sign.
 */
export class Solid {
  constructor(world) {
    this.w = world;
    this.cells = new Map();
    this.segs = [];
    this.posts = [];
    /** goes up with every wall put up or taken away: whoever keeps a list looks again then */
    this.count = 0;
    for (const b of world.buildings) {
      if (b.style === 'canopy' || b.own) continue;
      for (let i = 0; i < b.n; i++) {
        const j = (i + 1) % b.n;
        this.addSeg(b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1], b.base - 3, b.top, b);
      }
    }
  }
  key(x, z) {
    return Math.floor((x + 8000) / 10) * 4096 + Math.floor((z + 8000) / 10);
  }
  cell(k) {
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { segs: [], posts: [] }));
    return c;
  }
  addSeg(ax, az, bx, bz, y0, y1, ref = null) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.02) return null;
    const s = { ax, az, bx, bz, L, tx: (bx - ax) / L, tz: (bz - az) / L, y0, y1, ref };
    this.segs.push(s);
    this.count++;
    const n = Math.ceil(L / 4);
    let last;
    for (let i = 0; i <= n; i++) {
      const k = this.key(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n);
      if (k !== last) {
        const list = this.cell(k).segs;
        if (list[list.length - 1] !== s) list.push(s);
      }
      last = k;
    }
    return s;
  }
  /** Takes walls away again. */
  drop(segs) {
    const gone = new Set(segs);
    this.count++;
    this.segs = this.segs.filter((s) => !gone.has(s));
    for (const s of segs)
      for (let i = 0, n = Math.ceil(s.L / 4); i <= n; i++) {
        const c = this.cell(this.key(s.ax + ((s.bx - s.ax) * i) / n, s.az + ((s.bz - s.az) * i) / n));
        c.segs = c.segs.filter((q) => !gone.has(q));
      }
  }
  addPost(x, z, r, y0, y1, ref = null, handle = null) {
    const p = { x, z, r, y0, y1, ref, handle, gone: false };
    this.posts.push(p);
    this.count++;
    this.cell(this.key(x, z)).posts.push(p);
    return p;
  }
  /** Calls seg(s) and post(p) for everything in the grid cells touching the circle. */
  near(x, z, r, seg, post) {
    const i0 = Math.floor((x - r + 8000) / 10);
    const i1 = Math.floor((x + r + 8000) / 10);
    const j0 = Math.floor((z - r + 8000) / 10);
    const j1 = Math.floor((z + r + 8000) / 10);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const c = this.cells.get(i * 4096 + j);
        if (!c) continue;
        if (seg) for (const s of c.segs) seg(s);
        if (post) for (const p of c.posts) if (!p.gone) post(p);
      }
  }
  /**
   * How much room there is round a point, `r` at the most: metres to the nearest wall or post between the heights `low` and
   * `top`, bushes left out, posts that lie on the ground at the moment not.
   */
  room(x, z, r, low, top) {
    let best = r * r;
    const i1 = Math.floor((x + r + 8000) / 10);
    const j0 = Math.floor((z - r + 8000) / 10);
    const j1 = Math.floor((z + r + 8000) / 10);
    for (let i = Math.floor((x - r + 8000) / 10); i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const c = this.cells.get(i * 4096 + j);
        if (!c) continue;
        for (const s of c.segs) {
          if (s.y1 < low || s.y0 > top) continue;
          const t = clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
          const d = (x - s.ax - s.tx * t) ** 2 + (z - s.az - s.tz * t) ** 2;
          if (d < best) best = d;
        }
        for (const p of c.posts) {
          if (p.y1 < low || p.y0 > top || p.ref === 'bush') continue;
          const d = Math.max(0, Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2) - p.r) ** 2;
          if (d < best) best = d;
        }
      }
    return Math.sqrt(best);
  }
  /** Lists walls and posts within `r` that stand between the heights `low` and `top`. */
  reach(x, z, r, low, top, segs, posts) {
    segs.length = posts.length = 0;
    const rr = r * r;
    const i1 = Math.floor((x + r + 8000) / 10);
    const j0 = Math.floor((z - r + 8000) / 10);
    const j1 = Math.floor((z + r + 8000) / 10);
    for (let i = Math.floor((x - r + 8000) / 10); i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const c = this.cells.get(i * 4096 + j);
        if (!c) continue;
        for (const s of c.segs) {
          if (s.y1 < low || s.y0 > top) continue;
          const t = clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
          if ((x - s.ax - s.tx * t) ** 2 + (z - s.az - s.tz * t) ** 2 < rr && !segs.includes(s)) segs.push(s);
        }
        for (const p of c.posts) if (!(p.y1 < low || p.y0 > top) && (x - p.x) ** 2 + (z - p.z) ** 2 < (r + p.r) ** 2) posts.push(p);
      }
  }
  /**
   * Pushes a standing circle out of walls and posts. Returns the last thing touched (or null) and writes the
   * new position into `pos` (x, z). `y` is the height of the feet, `step` what can be stepped over.
   */
  push(pos, r, y, h = 1.7, step = 0.45) {
    let hit = null;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      this.near(
        pos.x,
        pos.z,
        r,
        (s) => {
          if (s.y1 < y + step || s.y0 > y + h) return;
          const t = clamp((pos.x - s.ax) * s.tx + (pos.z - s.az) * s.tz, 0, s.L);
          const dx = pos.x - s.ax - s.tx * t;
          const dz = pos.z - s.az - s.tz * t;
          const d = Math.hypot(dx, dz);
          if (d >= r) return;
          const k = d > 1e-4 ? (r - d) / d : 0;
          if (k) {
            pos.x += dx * k;
            pos.z += dz * k;
          } else {
            pos.x -= s.tz * r;
            pos.z += s.tx * r;
          }
          hit = s;
          moved = true;
        },
        (p) => {
          if (p.y1 < y + step || p.y0 > y + h) return;
          const dx = pos.x - p.x;
          const dz = pos.z - p.z;
          const d = Math.hypot(dx, dz) || 1e-4;
          if (d >= r + p.r) return;
          pos.x = p.x + (dx / d) * (r + p.r);
          pos.z = p.z + (dz / d) * (r + p.r);
          hit = p;
          moved = true;
        },
      );
      if (!moved) break;
    }
    return hit;
  }
  /** Is there a wall or fence between two points? */
  between(ax, az, bx, bz, y) {
    const d = Math.hypot(bx - ax, bz - az);
    return d > 1e-4 && this.ray(ax, y, az, (bx - ax) / d, (bz - az) / d, d) < d;
  }
  /** Whoever got behind the walls of a building: the nearest spot outside them, or null when all is well. */
  outside(x, z, y, r = 0.35) {
    const seen = new Set();
    let house = null;
    this.near(x, z, 30, ({ ref: b }) => {
      if (house || !b?.pts || seen.has(b)) return;
      seen.add(b);
      if (y < b.top - 1 && within(b, x, z)) house = b;
    });
    if (!house) return null;
    const { pts, n } = house;
    let best = null;
    for (let i = 0; i < n; i++) {
      const [ax, az, bx, bz] = [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % n) * 2], pts[((i + 1) % n) * 2 + 1]];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.5) continue;
      const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L, 0.25, L - 0.25);
      for (const s of [r, -r]) {
        const p = { x: ax + ((bx - ax) * t - (bz - az) * s) / L, z: az + ((bz - az) * t + (bx - ax) * s) / L };
        const d = Math.hypot(p.x - x, p.z - z);
        if (best && d >= best.d) continue;
        this.near(p.x, p.z, 30, ({ ref: b }) => (p.bad ||= !!b?.pts && within(b, p.x, p.z)));
        if (!p.bad) best = { ...p, d };
      }
    }
    return best;
  }
  /** Distance along a horizontal ray to the first wall, or `max`. dir is unit length. */
  ray(x, y, z, dx, dz, max, dy = 0) {
    let best = max;
    const seen = new Set();
    const n = Math.ceil(max / 8);
    for (let i = 0; i <= n; i++) {
      const c = Math.min(i * 8, max);
      if (c - 8 > best) break;
      this.near(x + dx * c, z + dz * c, 5, (s) => {
        if (seen.has(s)) return;
        seen.add(s);
        const den = dx * s.tz - dz * s.tx;
        if (Math.abs(den) < 1e-6) return;
        const qx = s.ax - x;
        const qz = s.az - z;
        const t = (qx * s.tz - qz * s.tx) / den;
        const u = (qx * dz - qz * dx) / den;
        if (t < 0 || t > best || u < 0 || u > s.L) return;
        const yy = y + dy * t;
        if (yy > s.y1 || yy < s.y0) return;
        best = t;
        this.hitSeg = s;
      });
    }
    return best;
  }
}
