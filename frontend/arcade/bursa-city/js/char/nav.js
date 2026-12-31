/**
 * Walking routes for people: local 1 m grid A* for short hops and graph ends, plus a compact pavement
 * graph built once from both sides of all roads, crossings, footpaths, footbridges and station accesses.
 * Typed arrays and reused heaps keep per-query allocations minimal.
 */
import { G, clamp } from '../core/g.js';
import { SURF, along } from '../world/data.js';
import { signalState } from '../world/dressing.js';
import { roadsAt } from '../veh/lanes.js';

const MAXW = 164;
const SOL_R = 0.35;
const GRID_STEP = 36;
const MERGE_R2 = 3.2 * 3.2;
const ZEBRA_RULE_SQ = 61.2 * 61.2;
const WALL_BIT = 0x4000;
const COST_MASK = 0x3fff;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// Cost of walking one metre on each surface (x100); -1 is impassable.
const COST = new Int32Array(16);
COST[SURF.asphalt] = 2600;
COST[SURF.walk] = 100;
COST[SURF.service] = 500;
COST[SURF.paved] = 105;
COST[SURF.rail] = -1;
COST[SURF.pitch] = 180;
COST[SURF.lawn] = 260;
COST[SURF.concrete] = 110;
COST[SURF.apron] = 130;
COST[SURF.yard] = 160;
COST[SURF.building] = -1;
COST[SURF.crop] = 340;
COST[SURF.soil] = 340;
COST[SURF.track] = 125;

const isPaved = (s) => s === SURF.walk || s === SURF.paved || s === SURF.concrete;
const isWalkGround = (s) => s === SURF.walk || s === SURF.paved || s === SURF.concrete || s === SURF.apron || s === SURF.yard || s === SURF.lawn || s === SURF.pitch || s === SURF.track;
const gridKey = (x, z) => Math.floor((x + 8000) / 16) * 4096 + Math.floor((z + 8000) / 16);
const cellKey = (x, z) => (Math.floor(x) + 4000) * 8192 + (Math.floor(z) + 4000);
const crossRoad = (r) => !r.bridge && !r.tunnel;
const nonServiceCrossRoad = (r) => !r.bridge && !r.tunnel && r.cls !== 'service';

class BinHeap {
  constructor(n) {
    this.k = new Int32Array(n);
    this.v = new Int32Array(n);
    this.n = 0;
    this.lastK = 0;
  }
  get size() {
    return this.n;
  }
  clear() {
    this.n = 0;
  }
  grow() {
    const next = this.k.length * 2;
    const nk = new Int32Array(next);
    const nv = new Int32Array(next);
    nk.set(this.k);
    nv.set(this.v);
    this.k = nk;
    this.v = nv;
  }
  push(v, k) {
    if (this.n >= this.k.length) this.grow();
    let i = this.n++;
    const kk = this.k;
    const vv = this.v;
    while (i) {
      const p = (i - 1) >> 1;
      if (kk[p] <= k) break;
      kk[i] = kk[p];
      vv[i] = vv[p];
      i = p;
    }
    kk[i] = k;
    vv[i] = v;
  }
  pop() {
    const kk = this.k;
    const vv = this.v;
    const top = vv[0];
    this.lastK = kk[0];
    const n = --this.n;
    if (n) {
      const k = kk[n];
      const v = vv[n];
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && kk[c + 1] < kk[c]) c++;
        if (kk[c] >= k) break;
        kk[i] = kk[c];
        vv[i] = vv[c];
        i = c;
      }
      kk[i] = k;
      vv[i] = v;
    }
    return top;
  }
}

const MAIN = /motorway|trunk|primary|secondary/;

export class Nav {
  constructor(world) {
    this.w = world;
    this.nx = [];
    this.nz = [];
    this.ny = [];
    this.chainOf = [];
    this.isCross = [];
    this.ef = [];
    this.et = [];
    this.ec = [];
    this.eflag = [];
    this.grid = new Map();
    this.chainId = 0;
    this.roadSide = new Map();
    this.roadCross = new Map();
    this.footEnds = [];
    this.groups = [];
    this.crossNear = new Map();
    this.buildCrossings();
    this.build();
    this.finalize();
  }

  /* ---- graph construction --------------------------------------------------------------------------------------- */

  buildCrossings() {
    const w = this.w;
    this.cross = [];
    this.crossCells = new Map();
    for (const [cx, cz] of w.crossings ?? []) {
      let n = w.nearestRoad(cx, cz, nonServiceCrossRoad);
      if (!n || n.d > 8) n = w.nearestRoad(cx, cz, crossRoad);
      if (!n || n.d > 25) continue;
      const r = n.road;
      const { x, z, tx, tz } = n;
      const alongSpan = 4.2;
      const half = r.width / 2 + n.d + 2.4;
      const c = { x, z, cx, cz, tx, tz, half, road: r, s: n.s, id: this.cross.length + 1 };
      this.cross.push(c);
      let list = this.roadCross.get(r.id);
      if (!list) this.roadCross.set(r.id, (list = []));
      list.push(n.s);
      const reach = Math.ceil(Math.max(alongSpan, half)) + 1;
      for (let px = Math.floor(x - reach); px <= x + reach; px++) {
        for (let pz = Math.floor(z - reach); pz <= z + reach; pz++) {
          const dx = px + 0.5 - x;
          const dz = pz + 0.5 - z;
          if (Math.abs(dx * tx + dz * tz) > alongSpan || Math.abs(-dx * tz + dz * tx) > half) continue;
          // Keep every marked cell well within the 9 m zebra tolerance from the crossing centre.
          if ((px + 0.5 - cx) ** 2 + (pz + 0.5 - cz) ** 2 > 8.2 * 8.2) continue;
          this.crossCells.set(cellKey(px, pz), c.id);
        }
      }
      const x0 = Math.floor((cx - 62 + 8000) / 16);
      const x1 = Math.floor((cx + 62 + 8000) / 16);
      const z0 = Math.floor((cz - 62 + 8000) / 16);
      const z1 = Math.floor((cz + 62 + 8000) / 16);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = gx * 4096 + gz;
          let near = this.crossNear.get(k);
          if (!near) this.crossNear.set(k, (near = []));
          near.push(c);
        }
      }
    }
  }

  addNode(x, z, y) {
    const i = this.nx.length;
    this.nx.push(x);
    this.nz.push(z);
    this.ny.push(y);
    this.chainOf.push(-1);
    this.isCross.push(0);
    this.groups.push(i);
    const k = gridKey(x, z);
    let c = this.grid.get(k);
    if (!c) this.grid.set(k, (c = []));
    c.push(i);
    return i;
  }

  /** flag: 0 = normal pavement, 1 = marked crossing, 2 = informal road crossing */
  addEdge(a, b, cost, flag = 0) {
    if (a === b) return;
    const ga = this.group(a);
    const gb = this.group(b);
    if (ga !== gb) this.groups[gb] = ga;
    this.ef.push(a, b);
    this.et.push(b, a);
    this.ec.push(cost, cost);
    this.eflag.push(flag, flag);
  }

  group(i) {
    const p = this.groups;
    while (p[i] !== i) {
      p[i] = p[p[i]];
      i = p[i];
    }
    return i;
  }

  /** Reuses an existing nearby junction corner node on another chain when clear. */
  mergeCorner(x, z, y, cid) {
    const i0 = Math.floor((x - 3.4 + 8000) / 16);
    const i1 = Math.floor((x + 3.4 + 8000) / 16);
    const j0 = Math.floor((z - 3.4 + 8000) / 16);
    const j1 = Math.floor((z + 3.4 + 8000) / 16);
    let best = -1;
    let bd = MERGE_R2;
    for (let gi = i0; gi <= i1; gi++) {
      for (let gj = j0; gj <= j1; gj++) {
        const cell = this.grid.get(gi * 4096 + gj);
        if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const i = cell[k];
          if (this.chainOf[i] < 0 || this.chainOf[i] === cid || this.isCross[i]) continue;
          const dx = this.nx[i] - x;
          const dz = this.nz[i] - z;
          const d = dx * dx + dz * dz;
          if (d < bd && Math.abs(this.ny[i] - y) < 0.6) {
            bd = d;
            best = i;
          }
        }
      }
    }
    if (best >= 0 && this.trace(x, z, this.nx[best], this.nz[best], false, SOL_R, y, this.ny[best]) === 0) return best;
    const i = this.addNode(x, z, y);
    this.chainOf[i] = cid;
    return i;
  }

  groundEdge(a, b, informal = false) {
    const ax = this.nx[a];
    const az = this.nz[a];
    const bx = this.nx[b];
    const bz = this.nz[b];
    const type = this.trace(ax, az, bx, bz, informal, SOL_R, this.ny[a], this.ny[b]);
    if (type === 0) {
      this.addEdge(a, b, Math.ceil(Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2) * 100), 0);
      return true;
    }
    if (type === -2) {
      this.addEdge(a, b, Math.ceil(Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2) * 280), 2);
      return true;
    }
    if (type > 0 && (this.isCross[a] || this.isCross[b])) {
      this.addEdge(a, b, Math.ceil(Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2) * 115), 1);
      return true;
    }
    return false;
  }

  raisedEdge(a, b) {
    const ax = this.nx[a];
    const az = this.nz[a];
    const ay = this.ny[a];
    const bx = this.nx[b];
    const bz = this.nz[b];
    const by = this.ny[b];
    const d = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2);
    if (d < 0.01 || this.bodyClear(ax, az, bx, bz, d, ay, by, SOL_R)) {
      this.addEdge(a, b, Math.ceil(Math.hypot(d, by - ay) * 120), 0);
      return true;
    }
    return false;
  }

  /** Point on the sidewalk to `side` (1 left, -1 right) of road `r` at arc length `s`. */
  sidewalk(r, s, side, offsets = [0.45, 1.0, 1.7, 2.5, 3.8]) {
    const w = this.w;
    const [x0, z0, tx, tz] = along(r, clamp(s, 0, r.length));
    let fallback = null;
    for (let oi = 0; oi < offsets.length; oi++) {
      const off = r.width / 2 + offsets[oi];
      const x = x0 - tz * off * side;
      const z = z0 + tx * off * side;
      if (x < w.x0 || x >= w.x1 || z < w.z0 || z >= w.z1) continue;
      const k = w.surface(x, z);
      if (isPaved(k)) {
        const y = this.groundY(x, z);
        if (!this.blocked(x, z, y, SOL_R)) return { x, z, y };
      } else if (!fallback && isWalkGround(k)) {
        const y = this.groundY(x, z);
        if (!this.blocked(x, z, y, SOL_R)) fallback = { x, z, y };
      }
    }
    return fallback;
  }

  /** Compact arc-length samples: ends, sharp bends, crossings, and long spans only. */
  sampleS(r) {
    const len = r.length;
    const raw = [0];
    const pts = r.pts;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const l1 = b.s - a.s;
      const l2 = c.s - b.s;
      if (l1 < 0.5 || l2 < 0.5) continue;
      const dot = ((b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)) / (l1 * l2);
      if (dot < 0.92) raw.push(b.s);
    }
    const cs = this.roadCross.get(r.id);
    if (cs) for (const s of cs) raw.push(s);
    if (len > 0.2) raw.push(len);
    raw.sort((a, b) => a - b);
    const out = [raw[0]];
    for (let i = 1; i < raw.length; i++) {
      const prev = out[out.length - 1];
      const cur = raw[i];
      if (cur - prev < 2.5 && i < raw.length - 1) continue;
      if (cur - prev > GRID_STEP) {
        const n = Math.ceil((cur - prev) / GRID_STEP);
        for (let k = 1; k < n; k++) out.push(prev + ((cur - prev) * k) / n);
      }
      out.push(cur);
    }
    return out;
  }

  chainSidewalk(r, side) {
    const cid = this.chainId++;
    let sides = this.roadSide.get(r.id);
    if (!sides) this.roadSide.set(r.id, (sides = [null, null]));
    const rec = { a: null, b: null };
    sides[side === 1 ? 0 : 1] = rec;
    let prev = -1;
    let prevS = 0;
    let px = 0;
    let pz = 0;
    const w = this.w;
    const ss = this.sampleS(r);
    const lastIdx = ss.length - 1;
    for (let si = 0; si <= lastIdx; si++) {
      let s = ss[si];
      let p = this.sidewalk(r, s, side);
      const isEnd = si === 0 || si === lastIdx;
      // If a road endpoint lands inside junction asphalt, step slightly inward along the street.
      if (!p && r.length > 8 && isEnd) {
        const inset = Math.min(4.5, r.length * 0.25);
        s = si === 0 ? inset : r.length - inset;
        p = this.sidewalk(r, s, side);
      }
      if (!p && r.tunnel && side === 1) {
        // Underpass sidewalk runs beneath overhead bridge/rail decks in the 2D surface map.
        const [x0, z0, tx, tz] = along(r, clamp(s, 0, r.length));
        const off = r.width / 2 + 1.0;
        const x = x0 - tz * off;
        const z = z0 + tx * off;
        const y = w.terrain(x, z) + 0.14;
        if (x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1 && w.surface(x, z) !== SURF.building && !this.blocked(x, z, y, SOL_R)) {
          p = { x, z, y };
        }
      }
      if (!p) continue;
      if (prev >= 0 && (p.x - px) ** 2 + (p.z - pz) ** 2 < 2.5 * 2.5) continue;
      let i;
      if (isEnd && !r.tunnel) {
        i = this.mergeCorner(p.x, p.z, p.y, cid);
      } else {
        i = this.addNode(p.x, p.z, p.y);
        this.chainOf[i] = cid;
      }
      const ix = this.nx[i];
      const iz = this.nz[i];
      if (rec.a === null) rec.a = i;
      rec.b = i;
      if (prev >= 0 && prev !== i) {
        const d = Math.sqrt((ix - px) ** 2 + (iz - pz) ** 2);
        if (r.tunnel) {
          if (d <= 48) this.raisedEdge(prev, i);
        } else if (d <= 48 && !this.groundEdge(prev, i, false) && s - prevS > 4) {
          // Try a midpoint (and a shifted offset if a lamp/tree blocks the straight sidewalk line).
          const ms = (prevS + s) * 0.5;
          let linked = false;
          for (const offs of [[1.3, 2.1, 0.45, 2.9], [0.35, 2.6, 3.4]]) {
            const m = this.sidewalk(r, ms, side, offs);
            if (!m) continue;
            if (this.trace(px, pz, m.x, m.z, false, SOL_R, this.ny[prev], m.y) !== 0) continue;
            if (this.trace(m.x, m.z, ix, iz, false, SOL_R, m.y, this.ny[i]) !== 0) continue;
            const mi = this.addNode(m.x, m.z, m.y);
            this.chainOf[mi] = cid;
            this.addEdge(prev, mi, Math.ceil(Math.sqrt((m.x - px) ** 2 + (m.z - pz) ** 2) * 100), 0);
            this.addEdge(mi, i, Math.ceil(Math.sqrt((ix - m.x) ** 2 + (iz - m.z) ** 2) * 100), 0);
            linked = true;
            break;
          }
          if (!linked && s - prevS > 12) {
            const m = this.sidewalk(r, ms, side);
            if (m) {
              const mi = this.addNode(m.x, m.z, m.y);
              this.chainOf[mi] = cid;
              this.groundEdge(prev, mi, false);
              this.groundEdge(mi, i, false);
            }
          }
        }
      }
      prev = i;
      prevS = s;
      px = ix;
      pz = iz;
    }
  }

  chainPoly(flat, yFn, step, raised = false) {
    const cid = this.chainId++;
    let prev = -1;
    let px = 0;
    let pz = 0;
    const nodes = [];
    const emit = (x, z) => {
      if (prev >= 0 && (x - px) ** 2 + (z - pz) ** 2 < 1.5 * 1.5) return;
      if (x < this.w.x0 || x >= this.w.x1 || z < this.w.z0 || z >= this.w.z1) return;
      const y = yFn(x, z);
      if (!raised) {
        const s = this.w.surface(x, z);
        if (COST[s] < 0) return;
        if (s === SURF.asphalt && !this.crossCells.has(cellKey(x, z)) && this.nearZebra(x, z)) return;
        if (this.blocked(x, z, y, SOL_R)) return;
      }
      const i = this.addNode(x, z, y);
      this.chainOf[i] = cid;
      nodes.push(i);
      if (prev >= 0) {
        const d = Math.sqrt((x - px) ** 2 + (z - pz) ** 2);
        if (d <= 36) {
          if (raised) this.raisedEdge(prev, i);
          else if (!this.groundEdge(prev, i, false)) this.groundEdge(prev, i, true);
        }
      }
      prev = i;
      px = x;
      pz = z;
    };
    for (let k = 2; k < flat.length; k += 2) {
      const ax = flat[k - 2];
      const az = flat[k - 1];
      const bx = flat[k];
      const bz = flat[k + 1];
      const L = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2);
      if (L < 0.01) continue;
      const n = Math.max(1, Math.ceil(L / step));
      for (let q = k === 2 ? 0 : 1; q <= n; q++) emit(ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n);
    }
    return nodes;
  }

  nearestChain(x, z, r) {
    let best = -1;
    let bd = r * r;
    const i0 = Math.floor((x - r + 8000) / 16);
    const i1 = Math.floor((x + r + 8000) / 16);
    const j0 = Math.floor((z - r + 8000) / 16);
    const j1 = Math.floor((z + r + 8000) / 16);
    for (let gi = i0; gi <= i1; gi++) {
      for (let gj = j0; gj <= j1; gj++) {
        const cell = this.grid.get(gi * 4096 + gj);
        if (!cell) continue;
        for (const i of cell) {
          if (this.chainOf[i] < 0) continue;
          const d = (this.nx[i] - x) ** 2 + (this.nz[i] - z) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  linkJunctions() {
    const w = this.w;
    for (let n = 0; n < w.out.length; n++) {
      const jx = w.nodes[n * 2];
      const jz = w.nodes[n * 2 + 1];
      if (jx < w.x0 - 30 || jx > w.x1 + 30 || jz < w.z0 - 30 || jz > w.z1 + 30) continue;
      const corners = [];
      for (const r of roadsAt(w, n)) {
        const sides = this.roadSide.get(r.id);
        if (!sides) continue;
        for (const rec of sides) {
          if (!rec) continue;
          const idx = r.a === n ? rec.a : rec.b;
          if (idx === null || idx === undefined || corners.includes(idx)) continue;
          if ((this.nx[idx] - jx) ** 2 + (this.nz[idx] - jz) ** 2 <= 28 * 28) corners.push(idx);
        }
      }
      for (let i = 0; i < corners.length; i++) {
        for (let j = i + 1; j < corners.length; j++) {
          const a = corners[i];
          const b = corners[j];
          const d2 = (this.nx[a] - this.nx[b]) ** 2 + (this.nz[a] - this.nz[b]) ** 2;
          if (d2 > 30 * 30) continue;
          this.groundEdge(a, b, true);
        }
      }
    }
  }

  linkFootEnds() {
    for (const i of this.footEnds) {
      const cid = this.chainOf[i];
      const x = this.nx[i];
      const z = this.nz[i];
      const y = this.ny[i];
      let b1 = -1;
      let d1 = 24 * 24;
      let b2 = -1;
      let d2 = 24 * 24;
      const i0 = Math.floor((x - 24 + 8000) / 16);
      const i1 = Math.floor((x + 24 + 8000) / 16);
      const j0 = Math.floor((z - 24 + 8000) / 16);
      const j1 = Math.floor((z + 24 + 8000) / 16);
      for (let gi = i0; gi <= i1; gi++) {
        for (let gj = j0; gj <= j1; gj++) {
          const cell = this.grid.get(gi * 4096 + gj);
          if (!cell) continue;
          for (const j of cell) {
            if (j === i || this.chainOf[j] === cid || this.chainOf[j] < 0) continue;
            const d = (this.nx[j] - x) ** 2 + (this.nz[j] - z) ** 2;
            if (d < d1) {
              if (this.trace(x, z, this.nx[j], this.nz[j], false, SOL_R, y, this.ny[j]) === 0) {
                d2 = d1;
                b2 = b1;
                d1 = d;
                b1 = j;
              }
            } else if (d < d2 && this.trace(x, z, this.nx[j], this.nz[j], false, SOL_R, y, this.ny[j]) === 0) {
              d2 = d;
              b2 = j;
            }
          }
        }
      }
      if (b1 >= 0) this.addEdge(i, b1, Math.ceil(Math.sqrt(d1) * 100), 0);
      if (b2 >= 0 && this.group(b2) !== this.group(i)) this.addEdge(i, b2, Math.ceil(Math.sqrt(d2) * 100), 0);
    }
  }

  linkCrossings() {
    const w = this.w;
    for (const c of this.cross) {
      let linked = false;
      for (const off of [0, -0.8, 0.8, -1.6, 1.6, -2.4, 2.4]) {
        const banks = [];
        for (const side of [1, -1]) {
          for (let d = 0.5; d <= c.half + 8; d += 0.5) {
            const x = c.x + c.tx * off - c.tz * d * side;
            const z = c.z + c.tz * off + c.tx * d * side;
            if (x < w.x0 || x >= w.x1 || z < w.z0 || z >= w.z1) break;
            const s = w.surface(x, z);
            if (s === SURF.asphalt || COST[s] < 0) continue;
            const y = this.groundY(x, z);
            if (!this.blocked(x, z, y, SOL_R)) {
              banks.push({ x, z, y });
              break;
            }
          }
        }
        if (banks.length !== 2) continue;
        const tr = this.trace(banks[0].x, banks[0].z, banks[1].x, banks[1].z, false, SOL_R, banks[0].y, banks[1].y);
        if (tr < 0) continue;
        const ids = banks.map(({ x, z, y }) => {
          const id = this.addNode(x, z, y);
          this.isCross[id] = c.id;
          return id;
        });
        const dist = Math.sqrt((banks[1].x - banks[0].x) ** 2 + (banks[1].z - banks[0].z) ** 2);
        this.addEdge(ids[0], ids[1], Math.ceil(dist * 115), 1);
        for (const id of ids) this.joinCrossingBank(id, 28);
        linked = true;
        break;
      }
      if (!linked) {
        for (const side of [1, -1]) {
          for (let d = 0.5; d <= c.half + 8; d += 0.5) {
            const x = c.x - c.tz * d * side;
            const z = c.z + c.tx * d * side;
            if (x < w.x0 || x >= w.x1 || z < w.z0 || z >= w.z1) break;
            const s = w.surface(x, z);
            if (s === SURF.asphalt || COST[s] < 0) continue;
            const y = this.groundY(x, z);
            if (!this.blocked(x, z, y, SOL_R)) {
              const id = this.addNode(x, z, y);
              this.isCross[id] = c.id;
              this.joinCrossingBank(id, 28);
              break;
            }
          }
        }
      }
    }
  }

  joinCrossingBank(i, r) {
    const x = this.nx[i];
    const z = this.nz[i];
    const y = this.ny[i];
    const hits = [];
    const i0 = Math.floor((x - r + 8000) / 16);
    const i1 = Math.floor((x + r + 8000) / 16);
    const j0 = Math.floor((z - r + 8000) / 16);
    const j1 = Math.floor((z + r + 8000) / 16);
    for (let gi = i0; gi <= i1; gi++) {
      for (let gj = j0; gj <= j1; gj++) {
        const cell = this.grid.get(gi * 4096 + gj);
        if (!cell) continue;
        for (const j of cell) {
          if (j === i) continue;
          const d = (this.nx[j] - x) ** 2 + (this.nz[j] - z) ** 2;
          if (d <= r * r) hits.push({ j, d });
        }
      }
    }
    hits.sort((a, b) => a.d - b.d);
    let added = 0;
    for (const { j, d } of hits) {
      if (this.group(j) === this.group(i) && added > 0) continue;
      const tr = this.trace(x, z, this.nx[j], this.nz[j], false, SOL_R, y, this.ny[j]);
      if (tr === 0 || (tr > 0 && this.isCross[j])) {
        this.addEdge(i, j, Math.ceil(Math.sqrt(d) * 100), tr > 0 ? 1 : 0);
        if (++added >= 3) break;
      }
    }
  }

  /** Bridges separate components; skips nodes already inside the giant main component for speed. */
  stitch(informal, r) {
    const r2 = r * r;
    const N = this.nx.length;
    const counts = new Int32Array(N);
    let bigRoot = -1;
    let bigCount = 0;
    for (let i = 0; i < N; i++) {
      const g = this.group(i);
      const c = ++counts[g];
      if (c > bigCount) {
        bigCount = c;
        bigRoot = g;
      }
    }
    const skipBig = bigCount > N * 0.45 ? bigRoot : -1;
    for (let i = 0; i < N; i++) {
      const gi = this.group(i);
      if (gi === skipBig) continue;
      const x = this.nx[i];
      const z = this.nz[i];
      let b1 = -1;
      let d1 = r2;
      let b2 = -1;
      let d2 = r2;
      const i0 = Math.floor((x - r + 8000) / 16);
      const i1 = Math.floor((x + r + 8000) / 16);
      const j0 = Math.floor((z - r + 8000) / 16);
      const j1 = Math.floor((z + r + 8000) / 16);
      for (let gx = i0; gx <= i1; gx++) {
        for (let gz = j0; gz <= j1; gz++) {
          const cell = this.grid.get(gx * 4096 + gz);
          if (!cell) continue;
          for (const j of cell) {
            if (j === i || this.group(j) === gi) continue;
            const d = (this.nx[j] - x) ** 2 + (this.nz[j] - z) ** 2;
            if (d < d1) {
              d2 = d1;
              b2 = b1;
              d1 = d;
              b1 = j;
            } else if (d < d2) {
              d2 = d;
              b2 = j;
            }
          }
        }
      }
      if (b1 >= 0 && !this.groundEdge(i, b1, informal) && b2 >= 0) this.groundEdge(i, b2, informal);
    }
  }

  /** What is still cut off gets one way out to the main network: the shortest line with no wall, track or wide road on it. */
  rescue(r = 45) {
    const N = this.nx.length;
    const sizes = new Map();
    for (let i = 0; i < N; i++) sizes.set(this.group(i), (sizes.get(this.group(i)) ?? 0) + 1);
    const main = [...sizes].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    const ways = new Map();
    for (let i = 0; i < N; i++) {
      const g = this.group(i);
      if (g === main) continue;
      const x = this.nx[i];
      const z = this.nz[i];
      let near = -1;
      let best = r * r;
      for (let gx = Math.floor((x - r + 8000) / 16); gx <= (x + r + 8000) / 16; gx++)
        for (let gz = Math.floor((z - r + 8000) / 16); gz <= (z + r + 8000) / 16; gz++)
          for (const j of this.grid.get(gx * 4096 + gz) ?? []) {
            const d = (this.nx[j] - x) ** 2 + (this.nz[j] - z) ** 2;
            if (d < best && this.group(j) === main) {
              best = d;
              near = j;
            }
          }
      if (near < 0) continue;
      if (!ways.has(g)) ways.set(g, []);
      ways.get(g).push({ i, near, d: Math.sqrt(best) });
    }
    for (const list of ways.values()) {
      list.sort((a, b) => a.d - b.d);
      const way = list.slice(0, 12).find((l) => this.openLine(l.i, l.near, l.d));
      if (way) this.addEdge(way.i, way.near, Math.ceil(way.d * 180), 2);
    }
  }

  openLine(i, j, L) {
    if (L < 0.1) return true;
    const x = this.nx[i];
    const z = this.nz[i];
    const ux = (this.nx[j] - x) / L;
    const uz = (this.nz[j] - z) / L;
    if (this.w.solid.ray(x, Math.min(this.ny[i], this.ny[j]) + 0.5, z, ux, uz, L) < L) return false;
    let road = 0;
    for (let s = 0; s < L; s += 0.5) {
      const px = x + ux * s;
      const pz = z + uz * s;
      const sf = this.w.surface(px, pz);
      // The way out of a station begins right beside the track.
      if (sf === SURF.building || (sf === SURF.rail && s > 2)) return false;
      if (sf !== SURF.asphalt) continue;
      if ((road += 0.5) > 20) return false;
      // Where there is a zebra within sight, people use it.
      const zebra = this.w.crossings.reduce((d, [cx, cz]) => Math.min(d, Math.hypot(cx - px, cz - pz)), 1e9);
      if (zebra > 8 && zebra < 61) return false;
    }
    return true;
  }

  /** Footbridges, platforms and the ways up to them, joined to the pavement wherever they come down. */
  linkWalks() {
    const nodes = new Map();
    const node = ([x, y, z]) => {
      const key = `${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`;
      if (!nodes.has(key)) nodes.set(key, this.addNode(x, z, y));
      return nodes.get(key);
    };
    const link = (a, b) => this.addEdge(a, b, Math.ceil(Math.hypot(this.nx[b] - this.nx[a], this.ny[b] - this.ny[a], this.nz[b] - this.nz[a]) * 120), 0);
    this.decks = [];
    for (const walk of this.w.walks ?? []) {
      walk.forEach((p, i) => {
        if (!i) return;
        const [a, b] = [node(walk[i - 1]), node(p)];
        link(a, b);
        this.decks.push([a, b]);
      });
      for (const p of [walk[0], walk[walk.length - 1]]) {
        if (Math.abs(p[1] - this.groundY(p[0], p[2])) > 0.6) continue;
        const ground = this.nearestChain(p[0], p[2], 30);
        if (ground >= 0 && !this.raisedEdge(node(p), ground)) link(node(p), ground);
      }
    }
  }

  build() {
    const w = this.w;
    for (const r of w.roads) {
      if (r.bridge || (r.link && r.cls === 'trunk')) continue;
      this.chainSidewalk(r, 1);
      this.chainSidewalk(r, -1);
    }
    for (const [, , flat] of w.footpaths ?? []) {
      const nodes = this.chainPoly(flat, (x, z) => this.groundY(x, z), 20);
      if (nodes.length) {
        this.footEnds.push(nodes[0]);
        if (nodes.length > 1) this.footEnds.push(nodes[nodes.length - 1]);
      }
    }
    this.linkJunctions();
    this.linkFootEnds();
    this.linkCrossings();
    this.stitch(false, 20);
    this.stitch(true, 26);
    this.rescue();
    this.linkWalks();
    this.shorten();
  }

  /** Nobody walks round three blocks to reach the other pavement: a quiet street without a zebra in sight is simply crossed. */
  shorten(r = 24) {
    const N = this.nx.length;
    // Edges as linked lists: the last one of every node, and the one before each.
    const last = new Int32Array(N).fill(-1);
    const before = [];
    const note = (e) => {
      before[e] = last[this.ef[e]];
      last[this.ef[e]] = e;
    };
    for (let e = 0; e < this.ef.length; e++) note(e);
    const cost = new Int32Array(N);
    const seen = new Int32Array(N);
    const heap = new BinHeap(4096);
    /** The nodes within `cap` of i along the graph are stamped i + 1. */
    const flood = (i, cap) => {
      heap.clear();
      heap.push(i, (cost[i] = 0));
      seen[i] = i + 1;
      while (heap.n) {
        const v = heap.pop();
        const g = cost[v];
        if (heap.lastK > g) continue;
        for (let e = last[v]; e >= 0; e = before[e]) {
          const t = this.et[e];
          const c = g + this.ec[e];
          if (c > cap || (seen[t] === i + 1 && cost[t] <= c)) continue;
          cost[t] = c;
          seen[t] = i + 1;
          heap.push(t, c);
        }
      }
    };
    for (let i = 0; i < N; i++) {
      const [x, z] = [this.nx[i], this.nz[i]];
      const near = [];
      for (let gx = Math.floor((x - r + 8000) / 16); gx <= (x + r + 8000) / 16; gx++)
        for (let gz = Math.floor((z - r + 8000) / 16); gz <= (z + r + 8000) / 16; gz++)
          for (const j of this.grid.get(gx * 4096 + gz) ?? []) {
            if (j <= i || (this.chainOf[j] >= 0 && this.chainOf[j] === this.chainOf[i]) || Math.abs(this.ny[j] - this.ny[i]) > 2.5) continue;
            const d = (this.nx[j] - x) ** 2 + (this.nz[j] - z) ** 2;
            if (d > 4 && d < r * r) near.push([Math.sqrt(d), j]);
          }
      if (!near.length) continue;
      near.sort((a, b) => a[0] - b[0]);
      flood(i, near[near.length - 1][0] * 300 + 6000);
      for (const [d, j] of near) {
        if ((seen[j] === i + 1 && cost[j] < d * 300 + 6000) || !this.quiet(i, j, d)) continue;
        const e = this.ef.length;
        if (!this.groundEdge(i, j, true)) continue;
        note(e);
        note(e + 1);
        break;
      }
    }
  }

  /** At most two lanes of a minor street lie between the two. */
  quiet(i, j, d) {
    const w = this.w;
    let lanes = 0;
    for (let s = 0.5; s < d; s++) {
      const x = this.nx[i] + ((this.nx[j] - this.nx[i]) * s) / d;
      const z = this.nz[i] + ((this.nz[j] - this.nz[i]) * s) / d;
      if (w.surface(x, z) !== SURF.asphalt) continue;
      if (++lanes > 12) return false;
      if (lanes === 3 && /trunk|primary/.test(w.nearestRoad(x, z)?.road.cls)) return false;
    }
    return true;
  }

  finalize() {
    const N = this.nx.length;
    this.NX = Float64Array.from(this.nx);
    this.NZ = Float64Array.from(this.nz);
    this.NY = Float32Array.from(this.ny);
    this.CROSS = Uint16Array.from(this.isCross);
    this.component = Int32Array.from(this.groups, (_, i) => this.group(i));
    this.N = N;
    const deg = new Int32Array(N + 1);
    for (const f of this.ef) deg[f + 1]++;
    for (let i = 0; i < N; i++) deg[i + 1] += deg[i];
    this.off = deg;
    const E = this.ef.length;
    this.to = new Int32Array(E);
    this.cost = new Int32Array(E);
    this.edgeFlag = new Uint8Array(E);
    const pos = new Int32Array(N);
    for (let i = 0; i < N; i++) pos[i] = deg[i];
    for (let i = 0; i < E; i++) {
      const f = this.ef[i];
      const p = pos[f]++;
      this.to[p] = this.et[i];
      this.cost[p] = this.ec[i];
      this.edgeFlag[p] = this.eflag[i];
    }
    this.nx = this.nz = this.ny = this.chainOf = this.isCross = null;
    this.ef = this.et = this.ec = this.eflag = null;
    this.roadSide = this.roadCross = this.footEnds = this.groups = null;
    this.gcost = new Int32Array(N);
    this.par = new Int32Array(N);
    this.gver = new Int32Array(N);
    this.gvers = 0;
    this.gg = new Int32Array(MAXW * MAXW);
    this.pp = new Int32Array(MAXW * MAXW);
    this.vv = new Int32Array(MAXW * MAXW);
    this.cv = new Int32Array(MAXW * MAXW);
    this.cc = new Int16Array(MAXW * MAXW);
    this.vvers = 0;
    this.heap = new BinHeap(Math.max(E, MAXW * MAXW * 2));
    this.candIdx = new Int32Array(12);
    this.candDist = new Float64Array(12);
    this.attractors = null;
    this.attrShopCount = -1;
    this.attrStationCount = -1;
  }

  /* ---- geometry & collision ------------------------------------------------------------------------------------- */

  groundY(x, z) {
    const w = this.w;
    return w.terrain(x, z) + (w.meta.lift[w.surface(x, z)] ?? 0.1);
  }

  blocked(x, z, y = this.groundY(x, z), radius = SOL_R) {
    const cells = this.w.solid.cells;
    const rr = radius * radius;
    const reach = radius + 1.9;
    const i0 = Math.floor((x - reach + 8000) / 10);
    const i1 = Math.floor((x + reach + 8000) / 10);
    const j0 = Math.floor((z - reach + 8000) / 10);
    const j1 = Math.floor((z + reach + 8000) / 10);
    const yLo = y + 0.05;
    const yHi = y + 1.7;
    for (let i = i0; i <= i1; i++) {
      const row = i * 4096;
      for (let j = j0; j <= j1; j++) {
        const c = cells.get(row + j);
        if (!c) continue;
        const segs = c.segs;
        for (let k = 0; k < segs.length; k++) {
          const s = segs[k];
          if (s.y1 < yLo || s.y0 > yHi) continue;
          let t = (x - s.ax) * s.tx + (z - s.az) * s.tz;
          if (t < 0) t = 0;
          else if (t > s.L) t = s.L;
          const dx = x - s.ax - s.tx * t;
          const dz = z - s.az - s.tz * t;
          if (dx * dx + dz * dz < rr) return true;
        }
        const posts = c.posts;
        for (let k = 0; k < posts.length; k++) {
          const p = posts[k];
          if (p.gone || p.y1 < yLo || p.y0 > yHi) continue;
          const dx = x - p.x;
          const dz = z - p.z;
          const pr = radius + p.r;
          if (dx * dx + dz * dz < pr * pr) return true;
        }
      }
    }
    return false;
  }

  nearZebra(x, z) {
    const list = this.crossNear.get(gridKey(x, z));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const dx = c.cx - x;
        const dz = c.cz - z;
        if (dx * dx + dz * dz < ZEBRA_RULE_SQ) return true;
      }
    }
    return false;
  }

  cellClearSeg(c, ax, az, bx, bz, ux, uz, d, radius, rr, fixedY, ay, by, ya0, yb0, yMin, yMax, minX, maxX, minZ, maxZ) {
    const segs = c.segs;
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k];
      if (s.y1 < yMin || s.y0 > yMax) continue;
      if (s.ax < minX && s.bx < minX) continue;
      if (s.ax > maxX && s.bx > maxX) continue;
      if (s.az < minZ && s.bz < minZ) continue;
      if (s.az > maxZ && s.bz > maxZ) continue;
      const qx = s.ax - ax;
      const qz = s.az - az;
      const det = ux * s.tz - uz * s.tx;
      if (det > 1e-8 || det < -1e-8) {
        const t = (qx * s.tz - qz * s.tx) / det;
        const u = (qx * uz - qz * ux) / det;
        if (t >= 0 && t <= d && u >= 0 && u <= s.L) {
          const y = fixedY ? ay + ((by - ay) * t) / d : this.groundY(ax + ux * t, az + uz * t);
          if (s.y1 >= y + 0.05 && s.y0 <= y + 1.7) return false;
        }
      }
      let t = qx * ux + qz * uz;
      if (t < 0) t = 0;
      else if (t > d) t = d;
      let dx = ax + ux * t - s.ax;
      let dz = az + uz * t - s.az;
      if (dx * dx + dz * dz < rr) {
        const y = fixedY ? ay + ((by - ay) * t) / d : this.groundY(ax + ux * t, az + uz * t);
        if (s.y1 >= y + 0.05 && s.y0 <= y + 1.7) return false;
      }
      t = (s.bx - ax) * ux + (s.bz - az) * uz;
      if (t < 0) t = 0;
      else if (t > d) t = d;
      dx = ax + ux * t - s.bx;
      dz = az + uz * t - s.bz;
      if (dx * dx + dz * dz < rr) {
        const y = fixedY ? ay + ((by - ay) * t) / d : this.groundY(ax + ux * t, az + uz * t);
        if (s.y1 >= y + 0.05 && s.y0 <= y + 1.7) return false;
      }
      let t0 = -qx * s.tx - qz * s.tz;
      if (t0 < 0) t0 = 0;
      else if (t0 > s.L) t0 = s.L;
      dx = qx + s.tx * t0;
      dz = qz + s.tz * t0;
      if (dx * dx + dz * dz < rr && s.y1 >= ya0 + 0.05 && s.y0 <= ya0 + 1.7) return false;
      let t1 = (bx - s.ax) * s.tx + (bz - s.az) * s.tz;
      if (t1 < 0) t1 = 0;
      else if (t1 > s.L) t1 = s.L;
      dx = s.ax + s.tx * t1 - bx;
      dz = s.az + s.tz * t1 - bz;
      if (dx * dx + dz * dz < rr && s.y1 >= yb0 + 0.05 && s.y0 <= yb0 + 1.7) return false;
    }
    const posts = c.posts;
    for (let k = 0; k < posts.length; k++) {
      const p = posts[k];
      if (p.gone || p.y1 < yMin || p.y0 > yMax) continue;
      let t = (p.x - ax) * ux + (p.z - az) * uz;
      if (t < 0) t = 0;
      else if (t > d) t = d;
      const dx = ax + ux * t - p.x;
      const dz = az + uz * t - p.z;
      const pr = radius + p.r;
      if (dx * dx + dz * dz < pr * pr) {
        const y = fixedY ? ay + ((by - ay) * t) / d : this.groundY(ax + ux * t, az + uz * t);
        if (p.y1 >= y + 0.05 && p.y0 <= y + 1.7) return false;
      }
    }
    return true;
  }

  /** Swept-capsule clearance check along segment AB against all walls and posts (zero allocations). */
  bodyClear(ax, az, bx, bz, d, ay, by, radius = SOL_R) {
    if (d < 0.001) return !this.blocked(ax, az, ay, radius);
    const ux = (bx - ax) / d;
    const uz = (bz - az) / d;
    const rr = radius * radius;
    const reach = radius + 1.9;
    const cells = this.w.solid.cells;
    const fixedY = ay !== undefined && by !== undefined;
    const ya0 = fixedY ? ay : this.groundY(ax, az);
    const yb0 = fixedY ? by : this.groundY(bx, bz);
    const yMin = Math.min(ya0, yb0) - 0.5;
    const yMax = Math.max(ya0, yb0) + 2.2;
    const minX = Math.min(ax, bx) - radius;
    const maxX = Math.max(ax, bx) + radius;
    const minZ = Math.min(az, bz) - radius;
    const maxZ = Math.max(az, bz) + radius;

    if (d <= 36) {
      const i0 = Math.floor((minX - 1.9 + 8000) / 10);
      const i1 = Math.floor((maxX + 1.9 + 8000) / 10);
      const j0 = Math.floor((minZ - 1.9 + 8000) / 10);
      const j1 = Math.floor((maxZ + 1.9 + 8000) / 10);
      for (let i = i0; i <= i1; i++) {
        const row = i * 4096;
        for (let j = j0; j <= j1; j++) {
          const c = cells.get(row + j);
          if (c && !this.cellClearSeg(c, ax, az, bx, bz, ux, uz, d, radius, rr, fixedY, ay, by, ya0, yb0, yMin, yMax, minX, maxX, minZ, maxZ)) {
            return false;
          }
        }
      }
      return true;
    }

    const steps = Math.ceil(d / 10);
    const step = d / steps;
    for (let s = 0; s < steps; s++) {
      const x0 = ax + ux * (s * step);
      const z0 = az + uz * (s * step);
      const x1 = ax + ux * ((s + 1) * step);
      const z1 = az + uz * ((s + 1) * step);
      const i0 = Math.floor((Math.min(x0, x1) - reach + 8000) / 10);
      const i1 = Math.floor((Math.max(x0, x1) + reach + 8000) / 10);
      const j0 = Math.floor((Math.min(z0, z1) - reach + 8000) / 10);
      const j1 = Math.floor((Math.max(z0, z1) + reach + 8000) / 10);
      for (let i = i0; i <= i1; i++) {
        const row = i * 4096;
        for (let j = j0; j <= j1; j++) {
          const c = cells.get(row + j);
          if (c && !this.cellClearSeg(c, ax, az, bx, bz, ux, uz, d, radius, rr, fixedY, ay, by, ya0, yb0, yMin, yMax, minX, maxX, minZ, maxZ)) {
            return false;
          }
        }
      }
    }
    return true;
  }

  /**
   * Traces the 1 m surface raster and solid clearance along AB.
   * Returns 0 = clear off-asphalt, >0 = crossing id (legal zebra), -2 = legal informal asphalt crossing, -1 = blocked.
   */
  trace(ax, az, bx, bz, informal = false, clearance = SOL_R, ay, by) {
    const w = this.w;
    const surf = w.surf;
    const wx0 = w.x0;
    const wz0 = w.z0;
    const wx1 = w.x1;
    const wz1 = w.z1;
    const sw = w.sw;
    let cx = Math.floor(ax);
    let cz = Math.floor(az);
    const gx = Math.floor(bx);
    const gz = Math.floor(bz);
    const dx = bx - ax;
    const dz = bz - az;
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    let tMaxX = dx !== 0 ? (stepX > 0 ? cx + 1 - ax : ax - cx) / Math.abs(dx) : Infinity;
    let tMaxZ = dz !== 0 ? (stepZ > 0 ? cz + 1 - az : az - cz) / Math.abs(dz) : Infinity;
    const tDeltaX = dx !== 0 ? 1 / Math.abs(dx) : Infinity;
    const tDeltaZ = dz !== 0 ? 1 / Math.abs(dz) : Infinity;
    let cross = 0;
    for (;;) {
      if (cx < wx0 || cx >= wx1 || cz < wz0 || cz >= wz1) return -1;
      const s = surf ? surf[(cz - wz0) * sw + (cx - wx0)] : w.blocks.get(cx - wx0, cz - wz0);
      if (COST[s] < 0) return -1;
      if (s === SURF.asphalt) {
        const id = this.crossCells.get((cx + 4000) * 8192 + (cz + 4000));
        if (id) {
          if (cross === 0) cross = id;
          else if (cross < 0) return -1;
        } else if (cross <= 0 && informal && !this.nearZebra(cx + 0.5, cz + 0.5)) {
          cross = -2;
        } else {
          return -1;
        }
      }
      if (cx === gx && cz === gz) break;
      if (cz === gz || (cx !== gx && tMaxX < tMaxZ)) {
        cx += stepX;
        tMaxX += tDeltaX;
      } else {
        cz += stepZ;
        tMaxZ += tDeltaZ;
      }
    }
    if (clearance > 0 && !this.bodyClear(ax, az, bx, bz, Math.sqrt(dx * dx + dz * dz), ay, by, clearance)) return -1;
    return cross;
  }

  segClear(ax, az, bx, bz, ay, by) {
    return this.trace(ax, az, bx, bz, false, SOL_R, ay, by) === 0;
  }

  /* ---- pavement graph A* ---------------------------------------------------------------------------------------- */

  graphPath(a, b, cap) {
    if (this.component[a] !== this.component[b]) return null;
    const { to, cost, off, NX, NZ, gcost, par, gver } = this;
    const ver = this.gvers >= 0x3fffffff ? 1 : this.gvers + 1;
    this.gvers = ver;
    if (ver === 1) gver.fill(0);
    const closed = -ver;
    const gx = NX[b];
    const gz = NZ[b];
    // Octile heuristic weighted 1.75x with a closed set avoids sqrt and keeps cross-city queries under 2 ms.
    const heap = this.heap;
    heap.clear();
    gcost[a] = 0;
    gver[a] = ver;
    par[a] = -1;
    let dx = NX[a] - gx;
    let dz = NZ[a] - gz;
    if (dx < 0) dx = -dx;
    if (dz < 0) dz = -dz;
    heap.push(a, ((dx > dz ? dx + dz * 0.4142 : dz + dx * 0.4142) * 175) | 0);
    let expanded = 0;
    while (heap.size) {
      const v = heap.pop();
      if (gver[v] === closed) continue;
      if (v === b) break;
      gver[v] = closed;
      if (++expanded > cap) return null;
      const g = gcost[v];
      const end = off[v + 1];
      for (let e = off[v]; e < end; e++) {
        const t = to[e];
        if (gver[t] === closed) continue;
        const ng = g + cost[e];
        if (gver[t] === ver && gcost[t] <= ng) continue;
        gcost[t] = ng;
        gver[t] = ver;
        par[t] = v;
        dx = NX[t] - gx;
        dz = NZ[t] - gz;
        if (dx < 0) dx = -dx;
        if (dz < 0) dz = -dz;
        heap.push(t, ng + (((dx > dz ? dx + dz * 0.4142 : dz + dx * 0.4142) * 175) | 0));
      }
    }
    if (gver[b] !== ver && gver[b] !== closed) return null;
    const out = [];
    let v = b;
    while (v !== -1) {
      out.push(v);
      v = par[v];
    }
    out.reverse();
    return out;
  }

  /* ---- local 1 m grid A* ---------------------------------------------------------------------------------------- */

  /** Returns cell cost (with WALL_BIT set if any solid lies within 0.9 m), or -1 if blocked. */
  cellCost(cx, cz, informal) {
    const w = this.w;
    if (cx < w.x0 || cx >= w.x1 || cz < w.z0 || cz >= w.z1) return -1;
    const s = w.surface(cx, cz);
    let c = COST[s];
    if (c < 0) return -1;
    if (s === SURF.asphalt) {
      if (this.crossCells.has(cellKey(cx, cz))) c = 120;
      else if (!informal || this.nearZebra(cx, cz)) return -1;
    }
    const y = w.terrain(cx, cz) + (w.meta.lift[s] ?? 0.1);
    const cells = w.solid.cells;
    const rr = SOL_R * SOL_R;
    const nearR = SOL_R + 0.55;
    const nearR2 = nearR * nearR;
    const reach = nearR + 1.9;
    const i0 = Math.floor((cx - reach + 8000) / 10);
    const i1 = Math.floor((cx + reach + 8000) / 10);
    const j0 = Math.floor((cz - reach + 8000) / 10);
    const j1 = Math.floor((cz + reach + 8000) / 10);
    const yLo = y + 0.05;
    const yHi = y + 1.7;
    let nearWall = false;
    for (let i = i0; i <= i1; i++) {
      const row = i * 4096;
      for (let j = j0; j <= j1; j++) {
        const cell = cells.get(row + j);
        if (!cell) continue;
        const segs = cell.segs;
        for (let k = 0; k < segs.length; k++) {
          const seg = segs[k];
          if (seg.y1 < yLo || seg.y0 > yHi) continue;
          let t = (cx - seg.ax) * seg.tx + (cz - seg.az) * seg.tz;
          if (t < 0) t = 0;
          else if (t > seg.L) t = seg.L;
          const dx = cx - seg.ax - seg.tx * t;
          const dz = cz - seg.az - seg.tz * t;
          const d2 = dx * dx + dz * dz;
          if (d2 < rr) return -1;
          if (d2 < nearR2) nearWall = true;
        }
        const posts = cell.posts;
        for (let k = 0; k < posts.length; k++) {
          const p = posts[k];
          if (p.gone || p.y1 < yLo || p.y0 > yHi) continue;
          const dx = cx - p.x;
          const dz = cz - p.z;
          const pr = SOL_R + p.r;
          const d2 = dx * dx + dz * dz;
          if (d2 < pr * pr) return -1;
          const nr = nearR + p.r;
          if (d2 < nr * nr) nearWall = true;
        }
      }
    }
    return nearWall ? c | WALL_BIT : c;
  }

  snapCell(x, z, informal) {
    let bx = 0;
    let bz = 0;
    let found = false;
    let bd = 16;
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    for (let r = 0; r <= 2; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const cx = x0 + dx + 0.5;
          const cz = z0 + dz + 0.5;
          const d = (cx - x) ** 2 + (cz - z) ** 2;
          if (d >= bd || this.cellCost(cx, cz, informal) < 0) continue;
          if (this.trace(x, z, cx, cz, informal, SOL_R) === -1) continue;
          bd = d;
          bx = x0 + dx;
          bz = z0 + dz;
          found = true;
        }
      }
      if (found && bd < r * r) break;
    }
    return found ? [bx, bz] : null;
  }

  astarGrid(sx, sz, gx, gz, margin, cap, informal = true) {
    const x0 = Math.floor(Math.min(sx, gx)) - margin;
    const z0 = Math.floor(Math.min(sz, gz)) - margin;
    const x1 = Math.ceil(Math.max(sx, gx)) + margin;
    const z1 = Math.ceil(Math.max(sz, gz)) + margin;
    const W = x1 - x0 + 1;
    const H = z1 - z0 + 1;
    if (W > MAXW || H > MAXW) return null;
    const s0 = this.snapCell(sx, sz, informal);
    const g0 = this.snapCell(gx, gz, informal);
    if (!s0 || !g0) return null;
    const gx0 = g0[0];
    const gz0 = g0[1];
    const si = (s0[1] - z0) * W + (s0[0] - x0);
    const gi = (gz0 - z0) * W + (gx0 - x0);
    const { gg, pp, vv, cv, cc } = this;
    const ver = this.vvers >= 0x3fffffff ? 1 : this.vvers + 1;
    this.vvers = ver;
    if (ver === 1) {
      vv.fill(0);
      cv.fill(0);
    }
    const closed = -ver;
    const heap = this.heap;
    heap.clear();
    gg[si] = 0;
    vv[si] = ver;
    pp[si] = -1;
    cv[si] = ver;
    cc[si] = this.cellCost(s0[0] + 0.5, s0[1] + 0.5, informal);
    heap.push(si, (Math.abs(s0[0] - gx0) + Math.abs(s0[1] - gz0)) * 125);
    let expanded = 0;
    while (heap.size) {
      const v = heap.pop();
      if (vv[v] === closed) continue;
      if (v === gi) break;
      vv[v] = closed;
      if (++expanded > cap) return null;
      const vx = x0 + (v % W);
      const vz = z0 + Math.floor(v / W);
      const g = gg[v];
      const vNearWall = (cc[v] & WALL_BIT) !== 0;
      for (let d = 0; d < 4; d++) {
        const nx = vx + DIRS[d][0];
        const nz = vz + DIRS[d][1];
        if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue;
        const ni = (nz - z0) * W + (nx - x0);
        if (vv[ni] === closed) continue;
        if (cv[ni] !== ver) {
          cv[ni] = ver;
          cc[ni] = this.cellCost(nx + 0.5, nz + 0.5, informal);
        }
        const raw = cc[ni];
        if (raw < 0) continue;
        if ((vNearWall || (raw & WALL_BIT)) && this.blocked((vx + nx) * 0.5 + 0.5, (vz + nz) * 0.5 + 0.5, undefined, SOL_R)) continue;
        const ng = g + (raw & COST_MASK);
        if (vv[ni] === ver && gg[ni] <= ng) continue;
        gg[ni] = ng;
        vv[ni] = ver;
        pp[ni] = v;
        heap.push(ni, ng + (Math.abs(nx - gx0) + Math.abs(nz - gz0)) * 125);
      }
    }
    if (vv[gi] !== ver && vv[gi] !== closed) return null;
    const out = [{ x: gx, z: gz, cross: 0 }];
    let v = gi;
    while (v !== -1) {
      const x = x0 + (v % W) + 0.5;
      const z = z0 + Math.floor(v / W) + 0.5;
      const id = this.w.surface(x, z) === SURF.asphalt ? (this.crossCells.get(cellKey(x, z)) ?? 0) : 0;
      out.push({ x, z, cross: id });
      v = pp[v];
    }
    out.push({ x: sx, z: sz, cross: 0 });
    out.reverse();
    // Mark entry and exit waypoints on each zebra crossing so pedestrians pause before stepping off the kerb.
    for (let i = 1; i < out.length - 1; i++) {
      const id = out[i].cross;
      if (!id) continue;
      out[i - 1].cross = id;
      while (i + 1 < out.length - 1 && out[i + 1].cross === id) {
        out[i].cross = 0;
        i++;
      }
      out[i].cross = 0;
      out[i + 1].cross = id;
    }
    return out;
  }

  /* ---- routing & string pulling --------------------------------------------------------------------------------- */

  nodePoint(i) {
    return { x: this.NX[i], z: this.NZ[i], y: this.NY[i], cross: this.CROSS[i] };
  }

  /** Finds up to `limit` closest ground graph nodes within `radius`, written into candIdx/candDist. */
  closestNodes(x, z, radius, group, limit) {
    const { NX, NZ, NY, off, component, candIdx, candDist } = this;
    const r2 = radius * radius;
    let count = 0;
    const i0 = Math.floor((x - radius + 8000) / 16);
    const i1 = Math.floor((x + radius + 8000) / 16);
    const j0 = Math.floor((z - radius + 8000) / 16);
    const j1 = Math.floor((z + radius + 8000) / 16);
    for (let gi = i0; gi <= i1; gi++) {
      for (let gj = j0; gj <= j1; gj++) {
        const cell = this.grid.get(gi * 4096 + gj);
        if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const i = cell[k];
          if (off[i] === off[i + 1]) continue;
          if (group >= 0 && component[i] !== group) continue;
          const dx = NX[i] - x;
          const dz = NZ[i] - z;
          const d = dx * dx + dz * dz;
          if (d > r2) continue;
          if (count === limit && d >= candDist[count - 1]) continue;
          if (Math.abs(NY[i] - this.groundY(NX[i], NZ[i])) > 0.7) continue;
          let pos = count < limit ? count++ : limit - 1;
          while (pos > 0 && candDist[pos - 1] > d) {
            candDist[pos] = candDist[pos - 1];
            candIdx[pos] = candIdx[pos - 1];
            pos--;
          }
          candDist[pos] = d;
          candIdx[pos] = i;
        }
      }
    }
    return count;
  }

  connect(p, cap, group = -1) {
    const n = this.closestNodes(p.x, p.z, 64, group, 10);
    if (!n) return null;
    const { NX, NZ, NY, candIdx, candDist } = this;
    if (candDist[0] < 0.25 * 0.25) {
      const i = candIdx[0];
      return { node: i, path: [p, this.nodePoint(i)] };
    }
    const py = p.y ?? this.groundY(p.x, p.z);
    for (let k = 0; k < n; k++) {
      const i = candIdx[k];
      if (this.segClear(p.x, p.z, NX[i], NZ[i], py, NY[i])) return { node: i, path: [p, this.nodePoint(i)] };
    }
    for (let k = 0; k < n && k < 3; k++) {
      const i = candIdx[k];
      const cells = this.astarGrid(p.x, p.z, NX[i], NZ[i], 10, Math.min(cap, 800), true);
      if (cells) {
        cells[0].y = py;
        cells[cells.length - 1] = this.nodePoint(i);
        return { node: i, path: cells };
      }
    }
    for (let k = 0; k < n && k < 4; k++) {
      const i = candIdx[k];
      const tr = this.trace(p.x, p.z, NX[i], NZ[i], true, SOL_R, py, NY[i]);
      if (tr !== -1) return { node: i, path: [p, this.nodePoint(i)] };
    }
    return null;
  }

  /** The piece of platform, stairs or footbridge somebody stands on, as its two nodes `a` and `b`; null on the ground. */
  deck(p) {
    if (p.y === undefined || Math.abs(p.y - this.groundY(p.x, p.z)) < 0.7) return null;
    let best = null;
    for (const [a, b] of this.decks) {
      const [ax, ay, az] = [this.NX[a], this.NY[a], this.NZ[a]];
      const [dx, dy, dz] = [this.NX[b] - ax, this.NY[b] - ay, this.NZ[b] - az];
      const t = Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(ax + dx * t - p.x, az + dz * t - p.z);
      if (d > 7 || Math.abs(ay + dy * t - p.y) > 1.2 || (best && d >= best.d)) continue;
      best = { a, b, d };
    }
    return best;
  }

  /** Can one walk straight across from one point of a deck to another, with a floor all the way? */
  level(a, b, d) {
    if (d > 60 || b.y === undefined || !this.bodyClear(a.x, a.z, b.x, b.z, d, a.y, b.y)) return false;
    for (let k = 0.5; k < d; k += 0.5) {
      const y = a.y + ((b.y - a.y) * k) / d;
      if (Math.abs(this.w.height(a.x + ((b.x - a.x) * k) / d, a.z + ((b.z - a.z) * k) / d, y + 0.6) - y) > 0.5) return false;
    }
    return true;
  }

  /** The best way when at least one end is on a deck: that end may set off towards either side. */
  deckPath(a, b, da, db, cap) {
    const ends = (p, deck) => (deck ? [deck.a, deck.b].map((node) => ({ node, path: [p, this.nodePoint(node)] })) : [this.connect(p, cap)]);
    const long = (pts) => pts.reduce((s, q, i) => s + (i ? Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0);
    let best = null;
    for (const s of ends(a, da))
      for (const e of ends(b, db)) {
        const g = s && e && this.graphPath(s.node, e.node, cap);
        if (!g) continue;
        const pts = [...s.path, ...g.slice(1).map((i) => this.nodePoint(i)), ...e.path.slice(0, -1).reverse()];
        const d = long(pts);
        if (!best || d < best.d) best = { d, pts };
      }
    return best && this.pull(best.pts);
  }

  mark(p) {
    return { x: p.x, z: p.z, y: p.y ?? this.groundY(p.x, p.z), cross: p.cross ? true : false };
  }

  /** String-pulls ground runs while keeping elevated segments and zebra crossings intact. */
  pull(pts) {
    const out = [this.mark(pts[0])];
    const n = pts.length;
    let i = 0;
    while (i < n - 1) {
      const a = pts[i];
      const ay = a.y ?? this.groundY(a.x, a.z);
      if (a.y !== undefined && Math.abs(a.y - this.groundY(a.x, a.z)) > 0.6) {
        out.push(this.mark(pts[++i]));
        continue;
      }
      let limit = Math.min(n - 1, i + 12);
      for (let k = i + 1; k <= limit; k++) {
        const p = pts[k];
        if (p.y !== undefined && Math.abs(p.y - this.groundY(p.x, p.z)) > 0.6) {
          limit = Math.max(i + 1, k - 1);
          break;
        }
        if (p.cross) {
          limit = k;
          break;
        }
        if (k > i + 1 && (p.x - a.x) ** 2 + (p.z - a.z) ** 2 > 52 * 52) {
          limit = k - 1;
          break;
        }
      }
      if (limit <= i + 1) {
        out.push(this.mark(pts[++i]));
        continue;
      }
      // Exponential then binary search skips straight runs while rejecting corners in 1 trace.
      let lo = i + 1;
      let step = 1;
      let hi = Math.min(limit, i + 2);
      const canSkip = (j) => {
        const b = pts[j];
        const by = b.y ?? this.groundY(b.x, b.z);
        const type = this.trace(a.x, a.z, b.x, b.z, false, SOL_R, ay, by);
        return type === 0 || (type > 0 && a.cross && b.cross && a.cross === b.cross);
      };
      while (canSkip(hi)) {
        lo = hi;
        if (lo === limit) break;
        step <<= 1;
        hi = Math.min(limit, lo + step);
      }
      if (lo < hi) {
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1;
          if (canSkip(mid)) lo = mid;
          else hi = mid;
        }
      }
      out.push(this.mark(pts[lo]));
      i = lo;
    }
    return out;
  }

  /**
   * Walking route from `a` to `b` as [{x, z, y, cross}, ...] or null.
   * Straight if clear; local 1 m A* within ~60 m; pavement graph with local A* ends beyond that.
   */
  path(a, b, opts = {}) {
    const cap = opts.maxNodes ?? this.N;
    const ax = a.x;
    const az = a.z;
    const bx = b.x;
    const bz = b.z;
    if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) return null;
    const d = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2);
    if (d < 0.05) return [this.mark(a), this.mark(b)];
    const da = this.deck(a);
    const db = this.deck(b);
    if (da || db) return da && db && this.level(a, b, d) ? [this.mark(a), this.mark(b)] : this.deckPath(a, b, da, db, cap);
    if (this.segClear(ax, az, bx, bz, a.y, b.y)) return [this.mark(a), this.mark(b)];
    if (d <= 60) {
      const margin = Math.min(16, Math.max(10, Math.ceil(d * 0.32)));
      const cells = this.astarGrid(ax, az, bx, bz, margin, Math.min(cap, 1200), true);
      if (cells) {
        cells[0].y = a.y;
        cells[cells.length - 1].y = b.y;
        return this.pull(cells);
      }
    }
    let sa = this.connect(a, cap);
    if (!sa) return null;
    let sb = this.connect(b, cap);
    if (!sb) return null;
    if (this.component[sa.node] !== this.component[sb.node]) {
      const other = this.connect(b, cap, this.component[sa.node]);
      if (other) sb = other;
      else sa = this.connect(a, cap, this.component[sb.node]);
      if (!sa) return null;
    }
    const g = this.graphPath(sa.node, sb.node, cap);
    if (!g) return null;
    const pts = sa.path;
    for (let i = 1; i < g.length; i++) pts.push(this.nodePoint(g[i]));
    for (let i = sb.path.length - 2; i >= 0; i--) pts.push(sb.path[i]);
    return this.pull(pts);
  }

  /* ---- strolling, pavement lookup, ambient spawns & signals ----------------------------------------------------- */

  /** Next point for a strolling pedestrian along the pavement, sometimes turning, crossing at crossings only. */
  wander(x, z, heading, rng = Math.random, y) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const deck = this.deck({ x, z, y });
    if (deck) {
      const [a, b] = [this.nodePoint(deck.a), this.nodePoint(deck.b)];
      const ahead = (q) => (q.x - x) * fx + (q.z - z) * fz;
      return ahead(a) > ahead(b) ? a : b;
    }
    const n = this.closestNodes(x, z, 22, -1, 4);
    const { NX, NZ, NY, off, to, edgeFlag } = this;
    // Off the end of a platform there is only the strip between the tracks. Whoever is on it may walk along it to get away.
    const lost = this.verge(x, z);
    const good = (px, pz) => lost || !this.verge(px, pz);
    let u = -1;
    for (let k = 0; k < n; k++) {
      const i = this.candIdx[k];
      if (this.candDist[k] < 0.25 * 0.25 || this.segClear(x, z, NX[i], NZ[i])) {
        u = i;
        break;
      }
    }
    if (u >= 0) {
      const cands = [];
      let wsum = 0;
      const end = off[u + 1];
      for (let e = off[u]; e < end; e++) {
        const fl = edgeFlag[e];
        if (fl === 2) continue; // never jaywalk when wandering
        const v = to[e];
        const dx = NX[v] - x;
        const dz = NZ[v] - z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 1.5 || (fl !== 1 && !good(NX[v], NZ[v]))) continue;
        const dot = (dx * fx + dz * fz) / dist;
        let wt;
        if (fl === 1) wt = 0.25;
        else if (dot > 0.45) wt = 3.2;
        else if (dot > -0.35) wt = 0.9;
        else wt = 0.08;
        cands.push({ v, dist, dx, dz, fl, wt });
        wsum += wt;
      }
      if (cands.length) {
        let pick = cands[cands.length - 1];
        let r = rng() * wsum;
        for (const c of cands) {
          if ((r -= c.wt) <= 0) {
            pick = c;
            break;
          }
        }
        const v = pick.v;
        if (pick.fl === 1 || pick.dist <= 16) {
          return { x: NX[v], z: NZ[v], y: NY[v], cross: pick.fl === 1 };
        }
        const step = 9 + rng() * 7;
        const px = x + (pick.dx / pick.dist) * step;
        const pz = z + (pick.dz / pick.dist) * step;
        const s = this.w.surface(px, pz);
        if (s !== SURF.asphalt && COST[s] >= 0 && !this.blocked(px, pz, undefined, SOL_R) && good(px, pz)) {
          return { x: px, z: pz, y: this.groundY(px, pz), cross: false };
        }
        return { x: NX[v], z: NZ[v], y: NY[v], cross: false };
      }
    }
    // Off-graph fallback (e.g. wide park or plaza): pick a clear non-road step roughly ahead.
    for (let t = 0; t < 8; t++) {
      const ang = heading + (t === 0 ? 0 : (rng() - 0.5) * Math.PI * 1.4);
      const dist = 7 + rng() * 6;
      const px = x + Math.sin(ang) * dist;
      const pz = z + Math.cos(ang) * dist;
      if (good(px, pz) && this.segClear(x, z, px, pz)) return { x: px, z: pz, y: this.groundY(px, pz), cross: false };
    }
    return this.pavement(x, z, 24);
  }

  /**
   * Somewhere else to go for one who has been up and down the same few metres: a point 20 to 90 m away with a decent
   * way there, that is no great detour and crosses no main road but at a crossing. Null if this try finds none.
   */
  errand(x, z, rng = Math.random, y) {
    const to = this.ringPoint(x, z, 20, 90, rng);
    return to && this.wayTo({ x, z, y }, to) ? to : null;
  }
  /** The way from one point to another if it is a decent one: no great detour, over a main road at crossings only. */
  wayTo({ x, y, z }, to) {
    const deck = this.deck({ x, z, y });
    const way = this.path({ x, z, y: deck ? y : undefined }, to);
    if (!way) return null;
    let [left, open, px, pz] = [2.4 * Math.hypot(to.x - x, to.z - z) + (deck ? 160 : 0), 24, x, z];
    for (const q of way) {
      const d = Math.hypot(q.x - px, q.z - pz);
      if ((left -= d) < 0) return null;
      const over = deck && Math.abs(q.y - this.groundY(q.x, q.z)) > 0.6;
      for (let k = over ? d : 0.5; k < d; k++) {
        const [sx, sz] = [px + ((q.x - px) * k) / d, pz + ((q.z - pz) * k) / d];
        if (this.w.surface(sx, sz) !== SURF.asphalt || this.nearZebra(sx, sz)) continue;
        if (--open < 0 || MAIN.test(this.w.nearestRoad(sx, sz)?.road.cls)) return null;
      }
      [px, pz] = [q.x, q.z];
    }
    return way;
  }

  /** A few metres of pavement between a wall and a main road, with no way out on foot. */
  pocket(x, z, rng = Math.random) {
    const near = this.closestNodes(x, z, 9, -1, 1) ? this.candIdx[0] : -1;
    if (near < 0 || this.spread()[near] > 25) return false;
    const known = (this.pockets ??= new Map());
    if (!known.has(near)) {
      let shut = true;
      for (let i = 0; i < 9 && shut; i++) shut = !this.errand(x, z, rng);
      known.set(near, shut);
    }
    return known.get(near);
  }

  /** How far the pavement around each node goes without a step into the traffic, in metres across. */
  spread() {
    if (this.wide) return this.wide;
    const { N, NX, NZ, off, to, edgeFlag } = this;
    const wide = (this.wide = new Float32Array(N).fill(-1));
    for (let i = 0; i < N; i++) {
      if (wide[i] >= 0) continue;
      const all = [i];
      wide[i] = 0;
      let [x0, x1, z0, z1] = [NX[i], NX[i], NZ[i], NZ[i]];
      for (let k = 0; k < all.length; k++) {
        const u = all[k];
        x0 = Math.min(x0, NX[u]);
        x1 = Math.max(x1, NX[u]);
        z0 = Math.min(z0, NZ[u]);
        z1 = Math.max(z1, NZ[u]);
        for (let e = off[u]; e < off[u + 1]; e++) {
          if (edgeFlag[e] === 2 || wide[to[e]] >= 0) continue;
          wide[to[e]] = 0;
          all.push(to[e]);
        }
      }
      for (const u of all) wide[u] = Math.hypot(x1 - x0, z1 - z0);
    }
    return wide;
  }

  /** Is it a carriageway, or the strip of grass between a railway and the road beside it, or between two tracks, which leads nowhere? */
  verge(x, z) {
    const here = this.w.surface(x, z);
    if (here === SURF.asphalt) return true;
    let rail = false;
    let road = false;
    let sides = 0;
    for (let k = 0; k < 24; k++) {
      const d = k < 8 ? 2.5 : k < 16 ? 5 : 8;
      const s = this.w.surface(x + Math.sin(k * 0.785) * d, z + Math.cos(k * 0.785) * d);
      if (s === SURF.rail) sides |= 1 << k % 8;
      if (d > 5) continue;
      rail ||= s === SURF.rail;
      road ||= s === SURF.asphalt;
    }
    return (rail && road) || (!isPaved(here) && (sides & (sides >> 4)) !== 0);
  }

  /** Nearest walkable pavement point within `max` metres (prefers true pavement, falls back to walkable ground). */
  pavement(x, z, max = 30) {
    const w = this.w;
    // Not the ground a station platform stands on.
    const covered = (px, pz) => {
      const y = this.groundY(px, pz);
      return w.height(px, pz, y + 1) > y + 0.6;
    };
    const hitPaved = (px, pz) => {
      if (px < w.x0 || px >= w.x1 || pz < w.z0 || pz >= w.z1) return false;
      return isPaved(w.surface(px, pz)) && !this.blocked(px, pz, undefined, SOL_R) && !covered(px, pz);
    };
    const hitWalk = (px, pz) => {
      if (px < w.x0 || px >= w.x1 || pz < w.z0 || pz >= w.z1) return false;
      return isWalkGround(w.surface(px, pz)) && !this.blocked(px, pz, undefined, SOL_R) && !covered(px, pz) && !this.verge(px, pz);
    };
    if (hitPaved(x, z)) return { x, z, y: this.groundY(x, z) };

    let bestX = 0;
    let bestZ = 0;
    let bestD = (max + 0.001) ** 2;
    let found = false;
    let fbX = 0;
    let fbZ = 0;
    let fbD = bestD;
    let hasFb = false;
    if (hitWalk(x, z)) {
      fbX = x;
      fbZ = z;
      fbD = 0;
      hasFb = true;
    }

    const rMax = Math.ceil(max);
    const check = (px, pz) => {
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bestD && hitPaved(px, pz)) {
        bestD = d;
        bestX = px;
        bestZ = pz;
        found = true;
      } else if (!found && d < fbD && hitWalk(px, pz)) {
        fbD = d;
        fbX = px;
        fbZ = pz;
        hasFb = true;
      }
    };
    for (let r = 1; r <= rMax; r++) {
      if (found && r * r >= bestD) break;
      for (let k = -r; k < r; k++) {
        check(x + k, z - r);
        check(x + r, z + k);
        check(x - k, z + r);
        check(x - r, z - k);
      }
    }
    if (found) return { x: bestX, z: bestZ, y: this.groundY(bestX, bestZ) };

    const n = this.closestNodes(x, z, max, -1, 6);
    for (let k = 0; k < n; k++) {
      const i = this.candIdx[k];
      if (hitPaved(this.NX[i], this.NZ[i])) return { x: this.NX[i], z: this.NZ[i], y: this.NY[i] };
    }
    if (hasFb) return { x: fbX, z: fbZ, y: this.groundY(fbX, fbZ) };
    for (let k = 0; k < n; k++) {
      const i = this.candIdx[k];
      if (!covered(this.NX[i], this.NZ[i])) return { x: this.NX[i], z: this.NZ[i], y: this.NY[i] };
    }
    return null;
  }

  buildAttractors() {
    const w = this.w;
    const A = [];
    for (const s of w.stations ?? []) A.push({ x: s.x, z: s.z, k: 'station' });
    for (const [, tags, x, z] of w.pois ?? []) {
      if (/railway=(stop|station|subway)/.test(tags)) A.push({ x, z, k: 'station' });
      else if (/leisure=(park|pitch|sports_centre)|tourism=theme_park/.test(tags)) A.push({ x, z, k: 'park' });
      else if (/shop=|amenity=(marketplace|cafe|restaurant|bank|pharmacy|fast_food|food_court|cinema)/.test(tags)) A.push({ x, z, k: 'shop' });
    }
    for (const a of w.areas ?? []) {
      if (a[0] === 'pitch' || a[0] === 'playground') {
        const p = a[3];
        if (!p || p.length < 4) continue;
        let cx = 0;
        let cz = 0;
        const m = p.length / 2;
        for (let i = 0; i < p.length; i += 2) {
          cx += p[i];
          cz += p[i + 1];
        }
        A.push({ x: cx / m, z: cz / m, k: 'park' });
      }
    }
    if (w.shops?.length) {
      for (const s of w.shops) if (!s.shut) A.push({ x: s.x, z: s.z, k: 'shop' });
    } else {
      for (const b of w.buildings ?? []) if (b.shops) A.push({ x: b.x, z: b.z, k: 'shop' });
    }
    this.attractors = A;
    this.attrShopCount = w.shops?.length ?? 0;
    this.attrStationCount = w.stations?.length ?? 0;
  }

  /** How much goes on around a place: 1 between houses, a few people at most among fields. */
  bustle(x, z) {
    const n = new Array(16).fill(0);
    let all = 0;
    for (let a = -80; a <= 80; a += 10)
      for (let b = -80; b <= 80; b += 10) {
        if (a * a + b * b > 6400) continue;
        n[this.w.surface(x + a, z + b)]++;
        all++;
      }
    if (!this.attractors) this.buildAttractors();
    const near = this.attractors.filter((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < 7200).length;
    const paved = n[SURF.walk] + n[SURF.paved] + n[SURF.concrete];
    const life = (3 * n[SURF.building] + 2 * paved + 0.6 * n[SURF.lawn] + n[SURF.pitch]) / all + 0.05 * near;
    return clamp((0.06 + life) * (1 - (0.6 * (n[SURF.crop] + n[SURF.soil])) / all), 0.06, 1);
  }

  /** Ambient spawn points in [rMin, rMax] around (x, z), weighted by shops, stations, parks and hour. */
  spawns(x, z, rMin, rMax, n, rng = Math.random) {
    const w = this.w;
    if (!this.attractors || (w.shops?.length ?? 0) !== this.attrShopCount || (w.stations?.length ?? 0) !== this.attrStationCount) {
      this.buildAttractors();
    }
    const hour = G.sky?.hour ?? 12;
    const weight = (k) => {
      if (k === 'station') return (hour >= 7 && hour <= 10) || (hour >= 16 && hour <= 20) ? 3.5 : hour >= 6 && hour <= 23 ? 1.2 : 0.2;
      if (k === 'park') return hour >= 9 && hour <= 21 ? (hour >= 15 && hour <= 20 ? 3.0 : 2.0) : 0.1;
      if (k === 'shop') return hour >= 9 && hour <= 21 ? (hour >= 12 && hour <= 20 ? 2.6 : 1.8) : 0.15;
      return 1;
    };
    const cand = [];
    let wsum = 0;
    const rMinPad = Math.max(0, rMin - 12);
    const rMaxPad = rMax + 12;
    for (const a of this.attractors) {
      const d = Math.sqrt((a.x - x) ** 2 + (a.z - z) ** 2);
      if (d < rMinPad || d > rMaxPad) continue;
      const wt = weight(a.k);
      if (wt <= 0) continue;
      cand.push(a);
      a._w = wt;
      wsum += wt;
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      let p = null;
      if (cand.length && rng() < 0.72) {
        let r = wsum * rng();
        let pick = cand[cand.length - 1];
        for (const a of cand) {
          if ((r -= a._w) <= 0) {
            pick = a;
            break;
          }
        }
        p = this.nearPoint(pick.x, pick.z, 2, 14, rng);
        if (p) {
          const d = Math.sqrt((p.x - x) ** 2 + (p.z - z) ** 2);
          if (d < rMin || d > rMax) p = null;
        }
      }
      if (!p) p = this.ringPoint(x, z, rMin, rMax, rng);
      if (p) out.push({ x: p.x, z: p.z, y: this.groundY(p.x, p.z) });
    }
    return out;
  }

  nearPoint(cx, cz, minOff, maxOff, rng) {
    for (let t = 0; t < 16; t++) {
      const a = rng() * Math.PI * 2;
      const r = minOff + rng() * (maxOff - minOff);
      const p = this.pavement(cx + Math.sin(a) * r, cz + Math.cos(a) * r, 8);
      if (p && !this.verge(p.x, p.z)) return p;
    }
    const p = this.pavement(cx, cz, 20);
    return p && !this.verge(p.x, p.z) ? p : null;
  }

  ringPoint(x, z, rMin, rMax, rng) {
    for (let t = 0; t < 32; t++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rMin * rMin + rng() * (rMax * rMax - rMin * rMin));
      const p = this.pavement(x + Math.sin(a) * r, z + Math.cos(a) * r, 8);
      if (!p || this.verge(p.x, p.z)) continue;
      // Nobody stands about in the middle of a field.
      if (!isPaved(this.w.surface(p.x, p.z)) && !(this.w.nearestRoad(p.x, p.z)?.d < 14)) continue;
      const d = Math.sqrt((p.x - x) ** 2 + (p.z - z) ** 2);
      if (d >= rMin && d <= rMax) return p;
    }
    return null;
  }

  /** Crossing's pedestrian signal state ('green' to walk, 'wait' when traffic has go/amber/ready, null if unsignalized). */
  crossing(point) {
    const w = this.w;
    if (!point || !w.signalAt || G.world !== w) return null;
    let best = typeof point.cross === 'number' && point.cross > 0 ? this.cross[point.cross - 1] : null;
    if (!best) {
      let bd = 14 * 14;
      const list = this.crossNear.get(gridKey(point.x, point.z));
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          const d = (c.cx - point.x) ** 2 + (c.cz - point.z) ** 2;
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
      }
    }
    if (!best) return null;
    const road = best.road;
    const nearEnd = best.s < road.length * 0.5 ? road.a : road.b;
    const farEnd = nearEnd === road.a ? road.b : road.a;
    let state = null;
    for (const node of [nearEnd, farEnd]) {
      const nx = w.nodes[node * 2];
      const nz = w.nodes[node * 2 + 1];
      if ((best.x - nx) ** 2 + (best.z - nz) ** 2 > 45 * 45) continue;
      state = signalState(road.id, node);
      if (state) break;
    }
    if (!state) return null;
    return state === 'red' ? 'green' : 'wait';
  }
}
