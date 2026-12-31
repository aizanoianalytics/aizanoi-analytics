/** Decides what every wall of the quarter looks like: which window, door, balcony or shop sits in which bay. */
import { G, hash, seeded, pick, pickWeighted } from '../core/g.js';
import { SHOPS } from '../data/shops.js';
import { roomBits } from './shoprooms.js';
import { planStoops } from './stoops.js';
import { jutDepth, jutRuns, jutAt } from './streetrules.js';
import { cladding, turnsNuts } from './liferules.js';

/** Facade modules in the order of the texture. */
export const F = {
  plain: 0, pvc: 1, shutter: 2, living: 3, bath: 4, balcony: 5, glazed: 6, wood: 7, bars: 8, ac: 9, stairs: 10, entrance: 11, tech: 12,
  modern: 13, sliding: 14, school: 15, stripe: 16, clad: 17, strip: 18, gate: 19, curtain: 20, panels: 21, ashlar: 22, arch: 23, brick: 24,
  frame: 25, shopDoor: 26, shopWindow: 27, shopShut: 28, tea: 29, grocer: 30, old: 31,
  /** no picture of its own: the gate with its shutter up */
  open: 32,
};
export const BAY = 3.2;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** Paint of the time: wall colour and the second colour that goes with it. */
const PAINT = {
  coop: [
    ['#ece4d3', '#b98f72'], ['#e9e6df', '#a7a39b'], ['#e6dcc6', '#b88f7e'], ['#dcd9d1', '#8d8a85'], ['#e4d2bd', '#c9a386'], ['#d6d2a6', '#a9a56c'],
    ['#efebe2', '#c2b49c'], ['#dfc9b8', '#b69383'], ['#d9d3c6', '#7f7f80'], ['#ead9b4', '#c39a5f'],
    // rendered anew over foam boards, in two strong tones
    ['#f1efe9', '#767b7e'], ['#efe2c6', '#bb8468'], ['#e8e6e1', '#8a5b48'], ['#f3ead8', '#cc9a70'],
    ['#e7c9a0', '#a55a3e'], ['#c9d3b4', '#7d8f68'], ['#eee9dd', '#4d7a8a'],
  ],
  apart: [
    ['#e9e0cd', '#b58a78'], ['#eeeae1', '#97938c'], ['#e2d3bb', '#efe9dc'], ['#dedbd4', '#929393'], ['#d3cfa2', '#eceadb'], ['#bd9c8e', '#ddd3c4'],
    ['#e6cdb9', '#f0e9dd'], ['#d8d8d4', '#8b8f93'], ['#e8dfd0', '#c48f58'], ['#d3c8b6', '#978577'], ['#dfc4ba', '#ede6db'], ['#eceae4', '#b8a888'],
    ['#cfd2d3', '#77797c'], ['#dcbf95', '#efe6d6'], ['#e5e1d8', '#a98078'], ['#efece5', '#8e8f90'],
    ['#f1efe9', '#70757a'], ['#e8e6e1', '#8a5b48'], ['#d8cfc0', '#6c7276'], ['#f3ead8', '#bd8468'], ['#c9ced0', '#5b6974'], ['#efe9dc', '#8a6a3f'],
    ['#e6d3b0', '#a8705c'], ['#eef0ee', '#4a7480'],
    ['#e8b98f', '#f4ede0'], ['#dcc684', '#f3eddc'], ['#bccba6', '#f1eee2'], ['#ebe8e0', '#b0503a'], ['#eae6da', '#3f6e8a'], ['#e3a98f', '#f2e9dc'],
  ],
  newapart: [['#f2f1ee', '#646a6f'], ['#ece6da', '#85614b'], ['#dfe1e2', '#5d6a75'], ['#e9e5dc', '#8a8b8a'], ['#dcd6ca', '#7f7f7e'], ['#efece6', '#b3937a'], ['#d9d9d6', '#93969a'], ['#e6ddcc', '#a88f7a'], ['#cfcac1', '#85868a']],
  house: [['#f3ecdc', '#c98f6a'], ['#e9dcc3', '#f5efe2'], ['#f0e2b4', '#d49a55'], ['#dfe4dc', '#8fa58b'], ['#f2d6c4', '#faf0e6'], ['#e7e2d8', '#a58b70'], ['#cfdde2', '#f4f2ec']],
  industrial: [
    ['#d9dcdc', '#4d6d86'], ['#e4e0d4', '#a0563c'], ['#cfd3cf', '#5d7a62'], ['#dcd8cb', '#6b6f73'], ['#e9e7e0', '#2f5d8c'], ['#d8cba8', '#7a5a3c'],
    ['#8fa9bb', '#e3e5e4'], ['#e6e4dd', '#8f2f28'], ['#a9b8a4', '#4c6650'], ['#b9b4a9', '#5c5f61'], ['#e2d9c2', '#a8784a'], ['#8b9094', '#b39a62'],
    ['#c3947c', '#7c4a38'], ['#ecebe6', '#5a6a72'],
  ],
  school: [['#f6e8c4', '#d98a4e'], ['#f4dfcb', '#b9604a'], ['#ece9df', '#5f8aa6']],
  commercial: [['#e8e8e6', '#4a6a80'], ['#d9d4c9', '#3f4a50'], ['#ececea', '#a43f35']],
  mosque: [['#f1ebdd', '#d9cfb9']],
  station: [['#e2e4e4', '#2f7d4f']],
  grand: [['#e9e2d4', '#8b6a4f']],
  construction: [['#cfcac0', '#cfcac0']],
};
for (const k in PAINT) PAINT[k] = PAINT[k].map((p) => p.map(rgb));

/** What kinds of shops there are, and how many of each. */
const MIX = {
  grocer: 9, bakery: 4, butcher: 3, barber: 5, hairdresser: 7, pharmacy: 5, phone: 4, clothes: 7, hardware: 3, estate: 8, tea: 5, cafe: 5, kebab: 6, pide: 4,
  patisserie: 3, stationery: 4, electronics: 3, furniture: 3, dentist: 2, driving: 2, optician: 2, florist: 2, tailor: 3, greengrocer: 4, toys: 1.5,
  sports: 1.5, insurance: 3, bank: 1.5, tyre: 0.5, internet: 2, drycleaner: 3, lawyer: 1.5,
};
for (const k in MIX) if (!SHOPS[k]) delete MIX[k];

/** Fatih Sultan Mehmet Bulvarı: roasteries side by side, places to eat, banks and showrooms between them. */
const BOULEVARD = {
  cafe: 15, patisserie: 5, kebab: 5, pide: 2, clothes: 7, furniture: 5, bank: 4, estate: 4, hairdresser: 4, optician: 3, electronics: 2.5,
  pharmacy: 2, dentist: 2, phone: 2, sports: 2, florist: 1.5, bakery: 1.5, grocer: 1, toys: 1, insurance: 1,
};
/** Names only found there: type, first, how many. */
const THERE = { cafe: [16, 8], patisserie: [16, 4] };

const KEPT = [['bakery', -236, 231]];
/** Trades the story and the shops one can enter count on at their address: type, x, z. */
const TOLD = [
  ['tea', -59.9, 416.8], ['internet', -47.4, 316.4], ['bank', -1033.5, 729.6], ['barber', -253.1, 222], ['bakery', -235.5, 230.2], ['grocer', -77.9, 415.3],
  ['clothes', -150.4, 92.1], ['phone', 851.5, 404.2], ['grocer', -3383, 5761], ['bakery', -3224, 5766], ['barber', -3500, 5726], ['tea', -3409, 5820],
  ['bakery', -973, 2311], ['tea', -4853, 5247],
];
/** Shops that stand at this very address today, with a name of their own: type, name, x, z. */
const SITES = [['cafe', 'Kafe Fethi', -3762, 5517]]; // Koşuyolu Caddesi 53, Çalı

export class Facades {
  constructor(world) {
    this.world = world;
    /** two bytes per cell: the module; second-colour flag and what is inside (see roomBits) */
    this.cells = [];
    /** wall pieces: {ax,az,bx,bz,y0,y1,v0,v1,n,rows,start,seed,c1,c2,kind} */
    this.walls = [];
    this.shops = world.shops = [];
    this.balconies = [];
    /** of storeys known only from the map: last in the row, so that nobody else's dice move */
    this.late = [];
    this.doors = world.doors = [];
    this.gates = world.gates = [];
    for (const b of world.buildings) this.building(b);
    this.balconies.push(...this.late);
    this.sunk();
    world.porches = this.porches();
    this.steps = planStoops(world);
    this.raised();
    for (const [type, x, z] of KEPT) this.keep(type, x, z);
    for (const [type, name, x, z] of SITES) this.site(type, name, x, z);
    for (const s of this.shops) this.nuts(s);
    for (const s of this.shops) for (let i = 0; i < s.bays; i++) this.cells[(s.cell + i) * 2 + 1] |= roomBits(s.type, i, s.bays);
    // Behind the ground-floor glass of a hospital are desks and waiting rooms, not a clothes shop.
    for (const w of this.walls) {
      if (w.v0 >= 1 || w.b.shops || !/hastane/i.test(w.b.name ?? '')) continue;
      for (let k = 0; k < w.bays; k++) {
        const at = (w.start + k) * 2;
        if (this.cells[at] === F.shopDoor || this.cells[at] === F.shopWindow) this.cells[at + 1] |= roomBits('dentist', k % 3, 3);
      }
    }
  }

  /** Glass doors in the long walls of market halls and stores that keep no shops of their own: they want steps where the hall stands on a foot of stone. */
  porches() {
    const out = [];
    for (const w of this.walls) {
      if (w.v0 >= 1 || w.b.style !== 'commercial' || w.b.shops || w.b.own) continue;
      let last = -9;
      for (let k = 0; k < w.bays; k++) {
        if (this.cells[(w.start + k) * 2] !== F.shopDoor || k - last < 6) continue;
        const t = (k + 0.5) / w.bays;
        const [x, z] = [w.ax + (w.bx - w.ax) * t, w.az + (w.bz - w.az) * t];
        if (this.doors.some((d) => Math.hypot(d.x - x, d.z - z) < 3)) continue;
        last = k;
        out.push({ x, y: w.b.floor, z, heading: Math.atan2(w.nx, w.nz), b: w.b });
      }
    }
    return out;
  }

  /** On the uphill side of a house the street may lie well above its floor: the way in is up there, and no shop below. */
  sunk() {
    const { world } = this;
    const up = (o) => {
      const [x, z] = [o.x + Math.sin(o.heading), o.z + Math.cos(o.heading)];
      return world.height(x, z, world.terrain(x, z) + 0.3) - o.y;
    };
    for (const d of this.doors) {
      const h = up(d);
      if (h < 0.75) continue;
      this.cells[d.cell] = F.plain;
      d.y += h;
      d.sunk = true;
    }
    this.closed = this.shops.filter((s) => up(s) > 0.9);
    this.vacate(new Set(this.closed));
  }

  /** Nobody keeps a shop above head height where no steps fit: there the ground floor is lived in. */
  raised() {
    const gone = new Set();
    for (const p of this.steps) if (p.kind === 'none') for (const o of p.run.list) if (o.shop && o.drop > 0.6) gone.add(o.shop);
    this.vacate(gone);
  }

  vacate(gone) {
    if (!gone.size) return;
    for (const s of gone)
      for (let i = 0; i < s.bays; i++) this.cells[(s.cell + i) * 2] = s.b.style === 'commercial' ? (i % 3 === 1 ? F.panels : F.curtain) : s.b.style === 'newapart' ? F.modern : F.living;
    this.shops = this.world.shops = this.shops.filter((s) => !gone.has(s));
  }

  /** Raises the shutters of a shop the story needs, also after the walls are built. */
  open(s) {
    if (!s.shut) return;
    s.shut = false;
    const front = s.type === 'tea' || s.type === 'cafe' ? F.tea : F.shopWindow;
    const door = Math.round(s.door / (s.w / s.bays) + (s.bays - 1) / 2);
    for (let i = 0; i < s.bays; i++) {
      const at = (s.cell + i) * 2;
      this.cells[at] = i === door ? F.shopDoor : front;
      if (this.map) this.map.image.data[at] = this.cells[at];
    }
    if (this.map) this.map.needsUpdate = true;
  }

  /** The story needs this trade here: the nearest unit of a trade that is common enough takes it over. */
  keep(type, x, z) {
    const far = (s) => Math.hypot(s.x - x, s.z - z);
    const near = this.shops.filter((s) => !s.shut && s.w > 2.5 && far(s) < 40 && !['tea', 'internet', 'barber', 'grocer', 'bank'].includes(s.type)).sort((a, b) => far(a) - far(b));
    if (!near.length || near.some((s) => s.type === type)) return;
    const { names, sub } = SHOPS[type];
    Object.assign(near[0], { type, name: names[0], sub: sub[0], sign: `${type}:0` });
  }

  /** An office nobody asks for becomes a roastery, with its own names. */
  nuts(s) {
    const luck = hash(Math.round(s.x * 7) * 8191 + Math.round(s.z * 7));
    if (!turnsNuts(s.type, luck) || TOLD.some(([, x, z]) => Math.hypot(s.x - x, s.z - z) < 6)) return;
    const { names, sub } = SHOPS.nuts;
    const i = Math.floor(luck * 997) % names.length;
    Object.assign(s, { type: 'nuts', name: names[i], sub: sub[i % sub.length], sign: `nuts:${i}` });
  }

  site(type, name, x, z) {
    const far = (s) => Math.hypot(s.x - x, s.z - z);
    const s = this.shops.reduce((a, b) => (far(b) < far(a) ? b : a));
    if (far(s) > 6) return;
    const { names, sub } = SHOPS[type];
    const i = names.indexOf(name);
    Object.assign(s, { type, name, sub: sub[i % sub.length], sign: `${type}:${i}`, shut: true });
    this.open(s);
  }

  /** Does something at (x, z) stand before a shop, nearer than `out` metres to its front? */
  hides(x, z, out, margin = 0.3) {
    if (!this.near) {
      this.near = new Map();
      for (const s of this.shops) {
        const k = Math.floor(s.x / 16) * 65536 + Math.floor(s.z / 16);
        if (!this.near.has(k)) this.near.set(k, []);
        this.near.get(k).push(s);
      }
    }
    const i = Math.floor(x / 16), j = Math.floor(z / 16);
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const s of this.near.get(a * 65536 + b) ?? []) {
          const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
          const d = (x - s.x) * fx + (z - s.z) * fz;
          if (d > -0.5 && d < out && Math.abs((x - s.x) * fz - (z - s.z) * fx) < s.w / 2 + margin) return true;
        }
    return false;
  }

  building(b) {
    if (b.style === 'canopy') return;
    const r = seeded(b.seed * 77 + b.id);
    const paint = PAINT[b.style] ?? PAINT.apart;
    b.paint = paint[Math.floor((b.tone / 256) * paint.length)];
    // Blocks of one estate were painted on one day.
    const q = b.fam ? seeded(b.fam * 7919) : r;
    const fade = 0.94 + q() * 0.08;
    const [c1, c2] = b.paint.map((c) => c.map((v) => Math.min(1, v * fade)));
    b.c1 = c1;
    b.c2 = c2;
    b.clad = cladding(b.style, b.levels, hash((b.fam || b.seed) * 5 + 71));
    if (b.own) return;
    const look = this.look(b, q);
    const edges = [];
    for (let i = 0; i < b.n; i++) {
      const j = (i + 1) % b.n;
      const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      const nx = -(bz - az) / L;
      const nz = (bx - ax) / L;
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const blind = [0.2, 0.5, 0.8].filter((t) => this.world.surface(ax + (bx - ax) * t + nx * 1.4, az + (bz - az) * t + nz * 1.4) === 10).length > 1;
      const road = this.world.nearestRoad(mx, mz);
      const score = blind || L < 2.6 ? -99 : Math.min(L, 24) - (road ? Math.hypot(mx + nx * 8 - road.x, mz + nz * 8 - road.z) * 0.6 : 40);
      edges.push({ ax, az, bx, bz, L, nx, nz, blind, score, shop: !!(b.shops & (1 << i)) });
    }
    const front = edges.reduce((a, e) => (e.score > a.score ? e : a), edges[0]);
    const door = b.shops && front.shop ? edges.reduce((a, e) => (!e.shop && e.score > a.score ? e : a), { score: -98 }) : front;
    b.front = front;
    this.jutting(b, edges, front);
    for (const e of edges) this.edge(b, e, look, r, e === door || (door.score <= -98 && e === front));
  }

  /** Which walls step out above the ground floor: the front, and others along a street that share no corner with one that does. */
  jutting(b, edges, front) {
    const key = b.fam || b.seed;
    const depth = jutDepth(b, hash(key * 7 + 41), hash(key * 7 + 43));
    if (!depth || !front) return;
    const n = edges.length;
    const order = [front, ...edges.filter((e) => e !== front && (e.shop || e.score > 0))];
    for (const e of order) {
      const i = edges.indexOf(e);
      if (e.L < 6 || e.blind || edges[(i + 1) % n].jut || edges[(i + n - 1) % n].jut) continue;
      if (e.score > -90 && this.airy(b, e, depth)) e.jut = depth;
    }
  }

  /** Air under and before floors that reach `d` metres out: no neighbour, no carriageway, no slope in the way. */
  airy(b, e, d) {
    for (const t of [0.04, 0.3, 0.5, 0.7, 0.96]) {
      const [x, z] = [e.ax + (e.bx - e.ax) * t, e.az + (e.bz - e.az) * t];
      if (this.world.surface(x + e.nx * (d + 2), z + e.nz * (d + 2)) === 10) return false;
      if ([0, 4].includes(this.world.surface(x + e.nx * (d + 0.4), z + e.nz * (d + 0.4)))) return false;
      if (b.floor + b.ground - this.world.terrain(x + e.nx * d, z + e.nz * d) < 2.6) return false;
    }
    return true;
  }

  /** Choices that hold for the whole house. */
  look(b, r) {
    const old = r();
    return {
      window: b.style === 'newapart' ? F.modern : old < 0.12 ? F.wood : old < 0.3 ? F.shutter : F.pvc,
      living: b.style === 'newapart' ? F.modern : F.living,
      balcony: b.style === 'newapart' ? 'glass' : r() < 0.36 ? 'iron' : r() < 0.8 ? 'solid' : 'mixed',
      /** balconies run on past the living room, as one band along the front */
      long: r() < 0.45,
      /** the same, for more of them than were thrown for */
      longer: hash((b.fam || b.seed) * 3 + 19) < 0.4,
      /** parapets in the second colour */
      band: r() < 0.6,
      /** share of balconies the owners have closed with glass */
      closed: b.style === 'coop' ? 0.3 + r() * 0.35 : b.style === 'apart' ? 0.15 + r() * 0.35 : 0,
      accent: b.style === 'coop' ? pickWeighted({ none: 2, ground: 3, columns: 3 }, r()) : pickWeighted(b.style === 'newapart' ? { none: 1, columns: 6, ground: 2, top: 1 } : { none: 2, columns: 4, ground: 2, top: 1, bands: 1 }, r()),
      mirror: r() < 0.5,
      variant: r(),
      bars: r() < 0.7,
    };
  }

  edge(b, e, look, r, entrance) {
    const n = Math.max(1, Math.round(e.L / BAY));
    const cols = this.columns(b, e, n, look, r, entrance);
    const start = this.cells.length / 2;
    const runs = (e.runs = e.jut ? jutRuns(cols, e.jut) : null);
    const known = this.shops.length;
    const units = e.shop ? this.units(b, e, n, r, cols) : null;
    // Signs and boards over the shops hang on the floors above.
    if (runs) for (const s of this.shops.slice(known)) s.jut = jutAt(runs, s.cell - start + s.bays - 1);
    const open = e.L >= 1.5;
    for (let row = 0; row < b.levels; row++)
      for (let k = 0; k < n; k++) {
        let m = open ? this.module(b, cols[k], row, look, row < b.was ? r : (b.high ??= seeded(b.seed * 53 + b.id)), e, k, n) : b.style === 'mosque' ? F.ashlar : b.style === 'industrial' ? F.clad : F.plain;
        if (units && row === 0 && units[k] !== undefined) m = units[k];
        const a = look.accent;
        const second =
          (a === 'columns' && 'BbS'.includes(cols[k])) || (a === 'ground' && row === 0) || (a === 'top' && row === b.levels - 1) || (a === 'bands' && row % 2 === 1);
        if (m === F.gate || m === F.open) this.gates.at(-1).cell = this.cells.length;
        this.cells.push(m, second ? 1 : 0);
      }
    const seed = (b.seed % 251) + r() * 0.9;
    const wall = { ...e, n: open ? n : e.L / BAY, rows: b.levels, start, bays: n, seed, c1: b.c1, c2: b.c2, b };
    const { floor, ground, storey, top } = b;
    const low = b.base - 1.2;
    if (Math.abs(ground - storey) < 0.01 && !runs) this.walls.push({ ...wall, y0: low, y1: top, v0: (low - floor) / storey, v1: b.levels });
    else {
      this.walls.push({ ...wall, y0: low, y1: floor + ground, v0: (low - floor) / ground, v1: 1 });
      if (b.levels > 1) this.walls.push({ ...wall, y0: floor + ground, y1: top, v0: 1, v1: b.levels });
    }
  }

  /** One letter per bay: W window, L living room, B balcony, b the same without a throw of the dice, S stairs, T bathroom, N nothing. */
  columns(b, e, n, look, r, entrance) {
    if (e.blind || e.L < 1.5) return Array(n).fill('N');
    if (!['coop', 'apart', 'newapart', 'house', 'construction'].includes(b.style)) return Array.from({ length: n }, (_, k) => (entrance && k === n >> 1 ? 'S' : 'W'));
    const half = (len, front) => {
      const v = look.variant;
      const list = front
        ? [['B'], ['L', 'B'], v < 0.5 ? ['W', 'B', 'L'] : ['B', 'L', 'W'], v < 0.5 ? ['W', 'L', 'B', 'W'] : ['B', 'L', 'W', 'B'], ['W', 'B', 'L', 'W', 'T']]
        : [['W'], ['B', 'W'], v < 0.5 ? ['W', 'T', 'B'] : ['B', 'W', 'W'], ['W', 'B', 'T', 'W'], ['W', 'B', 'W', 'T', 'W']];
      const out = [];
      while (out.length < len) out.push(...list[Math.min(list.length, len - out.length) - 1]);
      return out;
    };
    if (n === 1) return [entrance ? 'S' : r() < 0.5 ? 'T' : 'N'];
    if (n === 2) return entrance ? ['S', 'L'] : r() < 0.4 ? ['N', 'W'] : ['W', 'W'];
    const long = e.L > 9;
    if (!entrance && !long) return n === 3 ? (r() < 0.5 ? ['W', 'N', 'W'] : ['W', 'T', 'W']) : ['W', 'N', 'T', 'W'].slice(0, n);
    // Long blocks are several houses in a row, each with its own stairs.
    const parts = Math.max(1, Math.round(n / 9));
    const out = [];
    for (let p = 0; p < parts; p++) {
      const len = Math.floor((n * (p + 1)) / parts) - Math.floor((n * p) / parts);
      const mid = entrance ? 1 : 0;
      const a = half(Math.floor((len - mid) / 2), true);
      const right = [...a].reverse();
      if ((len - mid) % 2) right.push(b.style === 'house' ? 'N' : 'W');
      out.push(...a, ...(mid ? ['S'] : []), ...right);
    }
    if (look.long) for (let k = 0; k < out.length; k++) if (out[k] === 'L' && (out[k - 1] === 'B' || out[k + 1] === 'B')) out[k] = 'B';
    if (!look.long && look.longer && b.style !== 'house') for (let k = 0; k < out.length; k++) if (out[k] === 'L' && (out[k - 1] === 'B' || out[k + 1] === 'B')) out[k] = 'b';
    return out;
  }

  module(b, c, row, look, r, e, k, n) {
    switch (b.style) {
      case 'industrial':
        if (e.blind) return F.clad;
        return row === 0 ? ((c === 'S' || (e.score > 0 && k % 4 === 1)) && this.gate(b, e, k, n) ? (this.gates.at(-1).open ? F.open : F.gate) : F.clad) : row === b.levels - 1 && k % 2 === 0 ? F.strip : F.clad;
      case 'school':
        return c === 'S' ? (row ? F.stairs : F.entrance) : e.blind || (k === 0 && n > 4) ? F.stripe : F.school;
      case 'mosque':
        return c === 'N' || k % 2 === (n > 2 ? 0 : 1) ? F.ashlar : F.arch;
      case 'commercial':
        return row === 0 && c === 'S' ? F.shopDoor : row === 0 && k % 3 ? F.shopWindow : (k + row) % 5 === 0 ? F.panels : F.curtain;
      case 'grand':
        return k % 4 === 1 || k % 4 === 2 ? F.curtain : F.panels;
      case 'station':
        return row === 0 && c === 'S' ? F.shopDoor : k % 3 === 1 ? F.curtain : F.panels;
      case 'construction':
        return c === 'S' || row >= b.levels - 2 ? F.frame : r() < 0.8 ? F.brick : F.frame;
    }
    if (c === 'N') return F.plain;
    if (c === 'S') {
      if (row === 0) this.doors.push({ ...this.spot(b, e, k, n), cell: this.cells.length });
      return row === 0 ? F.entrance : F.stairs;
    }
    if (c === 'T') return F.bath;
    if ((c === 'B' || c === 'b') && row > 0) {
      const p = this.spot(b, e, k, n);
      const own = hash(Math.round(p.x * 7) * 31 + Math.round(p.z * 7) * 17 + row);
      const luck = c === 'B' ? r() : own;
      let kind = luck < look.closed ? 'closed' : look.balcony === 'mixed' ? (k % 2 ? 'iron' : 'solid') : look.balcony;
      // Glazed in: white plastic frames, or lately sheets of glass that fold away.
      if (kind === 'closed' ? own > 0.55 : kind === 'glass' && own > 0.6) kind = 'cam';
      (row < b.was ? this.balconies : this.late).push({ x: p.x, z: p.z, y: b.floor + b.ground + b.storey * (row - 1), heading: p.heading, w: (e.L / n) * (look.long || look.longer ? 1 : 0.985), kind, b, band: look.band, runs: e.runs, k });
      return b.style === 'newapart' ? F.sliding : F.balcony;
    }
    if (b.style === 'house' && b.levels < 3 && look.variant < 0.3) return F.old;
    if (row === 0 && look.bars) return F.bars;
    if (c === 'L' || c === 'B' || c === 'b') return look.living;
    return r() < 0.13 && look.window !== F.modern ? F.ac : look.window;
  }

  /** A roller shutter needs ground at its foot, or a loading dock's drop at most. */
  gate(b, e, k, n) {
    const p = this.spot(b, e, k, n);
    const [x, z] = [p.x + e.nx * 1.5, p.z + e.nz * 1.5];
    p.drop = p.y - this.world.height(x, z, this.world.terrain(x, z) + 0.3);
    if (p.drop > 1.6 || this.world.surface(x, z) === 10) return false;
    p.w = e.L / n;
    // How far a board over it may reach to both sides.
    p.side = Math.min(k + 0.5, n - k - 0.5) * p.w;
    p.key = Math.round(p.x * 7) * 8191 + Math.round(p.z * 7);
    p.open = p.drop <= 0.75 && p.w > 2.4 && p.w < 4.6 && hash(p.key) < 0.33;
    this.gates.push(p);
    return true;
  }

  spot(b, e, k, n) {
    const t = (k + 0.5) / n;
    return { x: e.ax + (e.bx - e.ax) * t, z: e.az + (e.bz - e.az) * t, y: b.floor, heading: Math.atan2(e.nx, e.nz), b };
  }

  /** What a unit sells: not the same as next door, but for the boulevard's cafés. */
  trade(mix, t, p, grand) {
    const near = (x, z, d) => Math.hypot(x - p.x, z - p.z) < d;
    const told = TOLD.find(([, x, z]) => near(x, z, 2.5));
    if (told) return told[0];
    for (let i = 0; ; i++) {
      const type = pickWeighted(mix, (t + i * 0.381966) % 1);
      if (i > 5 || (grand && type === 'cafe') || !(TOLD.some(([q, x, z]) => q === type && near(x, z, 14)) || this.shops.some((s) => s.type === type && near(s.x, s.z, 14)))) return type;
    }
  }

  /** Fills the ground floor with shops of one to three bays. */
  units(b, e, n, r, cols) {
    const out = [];
    const road = this.world.nearestRoad((e.ax + e.bx) / 2 + e.nx * 9, (e.az + e.bz) / 2 + e.nz * 9, (q) => q.cls === 'primary');
    const grand = road && road.d < 26 && road.road.name === 'Fatih Sultan Mehmet Bulvarı';
    for (let k = 0; k < n; ) {
      if (cols[k] === 'S') {
        k++;
        continue;
      }
      let w = 1;
      const want = r() < 0.6 ? 2 : r() < 0.6 ? 3 : 1;
      while (w < want && k + w < n && cols[k + w] !== 'S') w++;
      const p = this.spot(b, e, k + (w - 1) / 2, n);
      const type = this.trade(grand ? BOULEVARD : MIX, r(), p, grand);
      const shut = r() < 0.07;
      const front = type === 'tea' || type === 'cafe' ? F.tea : 0;
      const at = r() < 0.5 ? 0 : w - 1;
      for (let i = 0; i < w; i++) out[k + i] = shut ? F.shopShut : i === at ? F.shopDoor : front || F.shopWindow;
      const bay = e.L / n;
      const s = SHOPS[type];
      const [first, count] = (grand && THERE[type]) || [0, Math.min(8, s.names.length)];
      let i = Math.floor(r() * count);
      // No name twice in one street, unless they have run out.
      const free = (j) => belongs(s.names[first + j], p);
      const seen = this.shops.filter((q) => q.type === type && Math.abs(q.x - p.x) < 130 && Math.abs(q.z - p.z) < 130).map((q) => q.name);
      const next = (ok) => {
        for (let t = 0; t < count; t++) if (ok((i + t) % count)) return (i + t) % count;
        return -1;
      };
      const fresh = next((j) => free(j) && !seen.includes(s.names[first + j]));
      i = first + (fresh >= 0 ? fresh : Math.max(0, next(free)));
      this.shops.push({
        ...p, type, shut, w: bay * w, name: s.names[i], sub: s.sub[i % s.sub.length], sign: `${type}:${i}`, id: this.shops.length,
        y: b.floor, top: b.floor + b.ground, cell: this.cells.length / 2 + k, bays: w, door: (at - (w - 1) / 2) * bay,
      });
      k += w;
    }
    return out;
  }
}

/** A shop named after a quarter stands in or near that quarter. */
const QUARTERS = [
  [/^(Ataevler|Fuzuli)/, 0, 300, 1700],
  [/^Beşevler/, 700, 900, 1500],
  [/^Çalı/, -3300, 5500, 1900],
];
const belongs = (name, p) => !QUARTERS.some(([test, x, z, r]) => test.test(name) && Math.hypot(p.x - x, p.z - z) > r);

export const shopsNear = (x, z, r) => (G.world.shops ?? []).filter((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < r * r);
export { pick };
