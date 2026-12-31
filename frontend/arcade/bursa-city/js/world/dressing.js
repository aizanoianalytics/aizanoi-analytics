/** Puts furniture into the city: balconies, roofs, shop fronts, lamps, crossings, stops, signs, fences. */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded, hash, dist2, pick } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { propMaterial, M } from '../gfx/props.js';
import { releaseTexture } from '../gfx/release.js';
import { U } from '../gfx/shading.js';
import { SURF, along } from './data.js';
import { inCity } from './bounds.js';
import { publicPlace } from './names.js';
import { buildStoops } from './stoops.js';
import { buildFurniture, sprigs, BALCONY, CYCLE } from './furniture.js';

const T = 120;
const tileOf = (x, z) => Math.floor((x + 8000) / T) * 1000 + Math.floor((z + 8000) / T);
/** Facade colours are stored as display values; furniture is lit in linear light. */
const paint = (c, k = 0.94) => c.map((v) => v ** 2.2 * k);

export async function buildDressing(world, progress = () => {}) {
  await buildFurniture();
  buildStoops(world);
  // Every part throws its own dice, from where they lay when all of them shared one row: one balcony more moves no bus stop.
  const r = (skip) => seeded(2013, skip);
  balconies(world, r(0));
  roofs(world, r(706928));
  shopFronts(world, r(814558));
  street(world, r(834680));
  progress(0.5);
  crossings(world);
  stops(world, r(835738));
  const group = new THREE.Group();
  group.name = 'dressing';
  fences(world, group);
  plates(world, group);
  billboards(world, group, r(837838));
  return group;
}

/* ---------- houses ---------- */

/** Behind glass nothing hangs out over the railing. */
export const glazed = (p) => p.kind === 'closed' || p.kind === 'cam';

const CLOTH = [[0.5, 0.05, 0.04], [0.04, 0.12, 0.3], [0.05, 0.22, 0.1], [0.55, 0.26, 0.04], [0.42, 0.1, 0.12], [0.1, 0.24, 0.26]];

function balconies(world, r) {
  const F = G.field;
  for (const p of world.facades.balconies) {
    const { b, heading: a, y } = p;
    const w = p.w / BALCONY;
    const c = paint(p.band ? b.c2 : b.c1);
    F.add(`balcony_${p.kind}`, p.x, y, p.z, a, w, 1, 1, c);
    if (glazed(p)) continue;
    const [fx, fz] = [Math.sin(a), Math.cos(a)];
    // A place on the balcony: s metres to the side, d metres out.
    const on = (s, d) => [p.x + fz * s + fx * d, p.z - fx * s + fz * d];
    const q = r();
    if (q < 0.2) {
      const [x, z] = on((r() - 0.5) * 0.4 * p.w, 0.7);
      F.add('laundry', x, y, z, a, Math.min(1, p.w / 2.5), 1, 1, pick([[0.8, 0.78, 0.7], [0.2, 0.35, 0.6], [0.6, 0.2, 0.25], [0.7, 0.6, 0.3]], r()));
    }
    if (r() < 0.03) {
      const [x, z] = on((r() - 0.5) * (p.w - 1.6), 1.14);
      F.add('pots', x, y + (p.kind === 'solid' ? 0.88 : 0.35), z, a);
    }
  }
  for (const d of world.doors) {
    const stoop = world.stoops.get(`${d.x},${d.z}`);
    if (stoop?.kind !== 'none' && !d.sunk) F.add('bell', d.x, d.y, d.z, d.heading);
    // The gas meter hangs beside the steps, in reach from the pavement.
    const s = stoop?.dir > 0 ? -2 : 2;
    const [x, z] = [d.x + Math.cos(d.heading) * s, d.z - Math.sin(d.heading) * s];
    const y = Math.min(d.y, world.height(x, z, d.y) + 0.35) + 0.2;
    F.add('gasbox', x, y, z, d.heading);
    world.solid.addPost(x + Math.sin(d.heading) * 0.12, z + Math.cos(d.heading) * 0.12, 0.2, y - 0.2, y + 1.1, 'gasbox');
  }
}

const inside = (b, x, z) => {
  let odd = false;
  for (let i = 0, j = b.n - 1; i < b.n; j = i++) {
    const [xi, zi, xj, zj] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
};
/** Distance from a point inside a building to its nearest wall. */
export const wallDistance = (b, x, z) => {
  let best = 1e9;
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const [ax, az] = [b.pts[i * 2], b.pts[i * 2 + 1]];
    const [dx, dz] = [b.pts[j * 2] - ax, b.pts[j * 2 + 1] - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};

function roofs(world, r) {
  const F = G.field;
  for (const b of world.buildings) {
    if (b.own || !['coop', 'apart', 'newapart', 'house', 'school', 'commercial'].includes(b.style)) continue;
    const spot = (min) => {
      for (let i = 0; i < 14; i++) {
        const x = b.x0 + (b.x1 - b.x0) * r();
        const z = b.z0 + (b.z1 - b.z0) * r();
        if (!inside(b, x, z)) continue;
        const d = wallDistance(b, x, z);
        if (d > min) return { x, z, y: b.top + (b.roof ? 0.42 * (d + 0.55) : 0) };
      }
      return null;
    };
    let len = 0;
    let turn = 0;
    for (let i = 0; i < b.n; i++) {
      const j = (i + 1) % b.n;
      const [dx, dz] = [b.pts[j * 2] - b.pts[i * 2], b.pts[j * 2 + 1] - b.pts[i * 2 + 1]];
      const L = Math.hypot(dx, dz);
      if (L > len) [len, turn] = [L, Math.atan2(dx, dz)];
    }
    const area = (b.x1 - b.x0) * (b.z1 - b.z0) * 0.6;
    const tone = paint(b.c1, 0.8);
    const put = (kind, n, min, a = turn, sink = 0, color = tone) => {
      for (let i = 0; i < n; i++) {
        const p = spot(min);
        if (p) F.add(kind, p.x, p.y - sink, p.z, a, 1, 1, 1, color);
      }
    };
    if (b.style === 'commercial') {
      put('ac', Math.min(8, Math.ceil(area / 120)), 1.5, r() * 6);
      continue;
    }
    if (b.roof) {
      if (b.style !== 'school') put('antenna', r() < 0.4 ? 1 : 0, 2);
    } else {
      put('stairhouse', area > 110 ? 1 : 0, 2.6);
      if (b.style === 'newapart') {
        // One look for the whole estate: panels in rows to the south, or cooling units.
        if (hash((b.fam || b.seed) + 3) < 0.45) put('pv', Math.min(5, Math.ceil(area / 90)), 2.4, 0);
        else put('ac', Math.min(6, Math.ceil(area / 80)), 1.6);
      }
    }
  }
}

function shopFronts(world, r) {
  // Shops given up under the street still take their turn at the dice: the bus stops thrown after them stay where they are.
  const { closed } = world.facades;
  for (const s of [...world.shops, ...closed].sort((a, b) => a.id - b.id)) {
    const gone = closed.includes(s);
    const F = gone ? { add() {} } : G.field;
    const [fx, fz] = [Math.sin(s.heading), Math.cos(s.heading)];
    const on = (side, d) => [s.x + fz * side + fx * d, s.z - fx * side + fz * d];
    const color = CLOTH[Math.floor(r() * CLOTH.length)];
    const sign = Math.min(s.top - 0.45, s.y + 3.12);
    if (s.type === 'pharmacy') F.add('sign_e', ...at(on(s.w / 2 - 0.3, s.jut ?? 0), sign + 0.75), s.heading);
    else if (r() < 0.22) F.add('sign_box', ...at(on(s.w / 2 - 0.3, s.jut ?? 0), sign + 0.7), s.heading, 1, 1, 1, color);
    if (s.shut) continue;
    // Only where a pavement lies in front, and never on the carriageway.
    const free = (side, d) => {
      if (gone) return null;
      const [x, z] = on(side, d);
      const k = world.surface(x, z);
      return k !== SURF.asphalt && k !== SURF.building && k !== SURF.service && !world.stoopAt(x, z, 0.4) ? [x, world.height(x, z), z] : null;
    };
    const put = (kind, side, d, scale = 1, c = null, turn = 0) => {
      const p = free(side, d);
      if (!p || Math.abs(p[1] - s.y) >= 0.8) return null;
      F.add(kind, ...p, s.heading + turn, scale, scale, scale, c);
      return p;
    };
    if (s.type === 'greengrocer' || (s.type === 'grocer' && r() < 0.6)) put('crates', s.w > 4 ? -s.w / 4 : 0, 0.25);
    if (s.type === 'grocer' && s.w > 4) put('icebox', s.w / 4, 0.1, 1, pick([[0.55, 0.02, 0.03], [0.02, 0.12, 0.45], [0.75, 0.7, 0.6]], r()));
    if (s.type === 'florist') put('buckets', 0, 0.2);
    if (['tea', 'cafe', 'kebab', 'pide'].includes(s.type)) {
      const n = Math.floor(s.w / 1.9);
      for (let i = 0; i < n; i++) {
        const side = -s.w / 2 + (s.w * (i + 0.5)) / n;
        // Tea houses keep the wooden tables; scenery.js furnishes the others. On a narrow pavement they move to the wall, or stay inside.
        const turn = s.type === 'tea' ? r() * 0.3 : 0;
        const d = s.type === 'tea' && [1.7, 1.4, 1.1].find((q) => [-0.8, 0.8].every((a) => [-0.75, 0.75].every((b) => free(side + a, q + b))));
        const p = d && put('teatable', side, d, 1, null, turn);
        if (p) (world.tables ??= []).push({ x: p[0], y: p[1], z: p[2], heading: s.heading, shop: s });
        if (i % 2 === 0 && r() < 0.6 && s.type !== 'kebab') put('parasol', side, 2.6, 1, color);
      }
    } else if (r() < 0.2) put('board', s.w / 2 - 0.6, 1.1, 1, null, r() * 0.6 - 0.3);
  }
}
const at = ([x, z], y) => [x, y, z];

/* ---------- street ---------- */

function street(world, r) {
  const F = G.field;
  const S = world.solid;
  for (const [x, z, a, main] of world.lamps) {
    const y = world.height(x, z) - 0.05;
    const h = F.add(['lamp_side', 'lamp_main', 'lamp_park'][main], x, y, z, a);
    S.addPost(x, z, 0.12, y - 1, y + (main === 2 ? 3.6 : 6), 'lamp', h);
  }
  const lamp = (q) => {
    let hit = false;
    S.near(q.x, q.z, 2, null, (p) => (hit ||= p.ref === 'lamp' && Math.hypot(p.x - q.x, p.z - q.z) < 2));
    return hit;
  };
  // Switch cabinets, telephones and letter boxes at a few corners of named streets.
  let k = 0;
  for (const road of world.roads) {
    if (!['secondary', 'tertiary', 'primary'].includes(road.cls) || road.length < 70 || road.bridge || road.tunnel || road.link) continue;
    const s = road.length * (0.3 + r() * 0.4);
    let p = beside(world, road, s, road.width / 2 + 1.6);
    if (!p) continue;
    // Not right behind a lamp post.
    if (lamp(p)) p = [3, -3].map((d) => beside(world, road, s + d, road.width / 2 + 1.6)).find((q) => q && !lamp(q)) ?? p;
    const kind = ['transformer', 'phone', 'transformer', 'postbox', 'phone'][k++ % 5];
    if (world.facades.hides(p.x, p.z, 9, 1)) continue;
    // One telephones from the pavement, with the hood's back to the traffic.
    const h = F.add(kind, p.x, p.y, p.z, p.heading + (kind === 'phone' ? Math.PI : 0));
    S.addPost(p.x, p.z, kind === 'transformer' ? 0.7 : 0.35, p.y - 1, p.y + 1.9, kind, h);
    if (kind === 'phone') (world.phones ??= []).push(p);
  }
}

/** A spot right of a road at arc length s, d metres from the middle, on something one may stand on; heading faces the road. */
function beside(world, road, s, d, side = 1) {
  const [x0, z0, tx, tz] = along(road, s);
  for (const more of [0, 0.7, 1.5]) {
    const x = x0 - tz * (d + more) * side;
    const z = z0 + tx * (d + more) * side;
    const k = world.surface(x, z);
    if ([SURF.walk, SURF.paved, SURF.lawn, SURF.apron, SURF.concrete].includes(k))
      return { x, z, y: world.height(x, z), heading: Math.atan2(tz * side, -tx * side), tx, tz };
  }
  return null;
}

/**
 * Crossings of two larger roads get traffic lights. Every arm belongs to group 0 or 1; the shader and
 * `signalState` read the same clock.
 */
function crossings(world) {
  const big = { trunk: 0, primary: 4, secondary: 3, tertiary: 2 };
  const nodes = [];
  world.out.forEach((arms, n) => {
    const all = [...arms, ...world.incoming(n).map((road) => ({ road, dir: -1 }))].filter((e) => !e.road.bridge && !e.road.tunnel);
    const main = all.filter((e) => big[e.road.cls] && !e.road.round && !e.road.link);
    if (all.some((e) => e.road.round) || main.length < 3) return;
    const x = world.nodes[n * 2];
    const z = world.nodes[n * 2 + 1];
    if (!inCity(x, z, 20)) return;
    const score = main.reduce((s, e) => s + big[e.road.cls], 0);
    if (score >= 7) nodes.push({ n, x, z, all, score });
  });
  nodes.sort((a, b) => b.score - a.score);
  world.signals = [];
  world.signalAt = new Map();
  for (const c of nodes) {
    const close = world.signals.find((s) => dist2(s.x, s.z, c.x, c.z) < 70 ** 2);
    if (close && dist2(close.x, close.z, c.x, c.z) > 32 ** 2) continue;
    // Both halves of a divided road share one clock.
    const signal = close ?? { x: c.x, z: c.z, offset: hash(c.n) };
    if (!close) world.signals.push(signal);
    let axis = signal.axis;
    for (const { road, dir } of c.all) {
      const [, , tx, tz] = along(road, dir > 0 ? Math.min(6, road.length) : Math.max(road.length - 6, 0));
      const a = Math.atan2(tx, tz);
      axis = signal.axis ??= a;
      const group = Math.abs(Math.cos(a - axis)) > 0.7 ? 0 : 1;
      world.signalAt.set(`${road.id}:${c.n}`, { signal, group });
      // Lights face the traffic that arrives.
      const incoming = dir > 0 ? !road.oneway : true;
      if (!incoming || !big[road.cls]) continue;
      const s = dir > 0 ? Math.min(9, road.length / 2) : Math.max(road.length - 9, road.length / 2);
      const p = beside(world, road, s, road.width / 2 + 0.7, dir > 0 ? -1 : 1);
      if (!p) continue;
      const look = Math.atan2(dir > 0 ? tx : -tx, dir > 0 ? tz : -tz);
      const phase = signal.offset + group * 0.5;
      const h = G.field.add('signal', p.x, p.y, p.z, look, 1, 1, 1, [phase % 1, 0, 0]);
      world.solid.addPost(p.x, p.z, 0.1, p.y - 1, p.y + 3.5, 'signal', h);
    }
  }
}
/** Seconds since this light last turned green, null without lights. */
function signalClock(roadId, node) {
  const s = G.world.signalAt.get(`${roadId}:${node}`);
  return s ? (U.uSky.value.w + ((s.signal.offset + s.group * 0.5) % 1) * CYCLE) % CYCLE : null;
}
/** How long one may still drive over it: green and amber. 0 at red. */
export const signalLeft = (roadId, node) => Math.max(0, 20 - (signalClock(roadId, node) ?? 0));
/** 'green', 'amber' or 'red' for a road arriving at a node, null without lights. */
export function signalState(roadId, node) {
  const t = signalClock(roadId, node);
  return t === null ? null : t < 17 ? 'green' : t < 20 ? 'amber' : t < 42.5 ? 'red' : 'ready';
}

function stops(world, r) {
  const names = world.pois.filter((p) => p[1] !== 'railway=station' && publicPlace(p[0], p[1]));
  world.stops = [];
  world.poles = [];
  const pole = (x, y, z, heading) => world.poles.push({ x, y, z, heading, name: world.stops.at(-1).name, handle: G.field.add('stop', x, y, z, heading) });
  for (const road of world.roads) {
    if (!['primary', 'secondary', 'tertiary'].includes(road.cls) || road.round || road.link || road.bridge || road.tunnel || road.length < 60) continue;
    for (const side of road.oneway ? [1] : [1, -1]) {
      const s = road.length * (0.35 + 0.3 * r());
      const [x, z] = along(road, s);
      if (!inCity(x, z, 50)) continue;
      if (world.stops.some((q) => dist2(q.x, q.z, x, z) < (Math.abs(q.side - side) || q.road.name !== road.name ? 60 : 270) ** 2)) continue;
      const p = beside(world, road, s, road.width / 2 + 1.5, side);
      if (!p) continue;
      let near = names.map((n) => [dist2(n[2], n[3], x, z), n[0]]).sort((a, b) => a[0] - b[0])[0];
      near = near && near[0] < 160 ** 2 ? near[1] : road.name || 'Ataevler';
      const shelter = road.cls !== 'tertiary' || r() < 0.6;
      world.stops.push({ ...p, road, s, side, shelter, name: near, id: world.stops.length });
      if (!shelter) pole(p.x, p.y, p.z, p.heading);
      const c = [Math.cos(p.heading), -Math.sin(p.heading)];
      if (shelter) {
        pole(p.x + c[0] * 2.8, p.y, p.z + c[1] * 2.8, p.heading + Math.PI / 2);
      }
    }
  }
}

/** The printed faces of the bus-stop poles still standing: the bus on blue, the stop's name under it, how often it calls. */
export function stopFaces(world) {
  const group = new THREE.Group();
  group.name = 'stops';
  const names = [...new Set(world.stops.map((s) => s.name))];
  const [COLS, W, H, TOP] = [8, 256, 64, 256];
  const c = document.createElement('canvas');
  c.width = COLS * W;
  c.height = TOP + Math.ceil(names.length / COLS) * H;
  const x = c.getContext('2d');
  x.fillStyle = '#1f4fa0';
  x.fillRect(0, 0, c.width, c.height);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  // The bus from the front.
  x.fillStyle = '#fff';
  const slab = (px, py, w, h, r) => (x.beginPath(), x.roundRect(px, py, w, h, r), x.fill());
  slab(62, 26, 132, 142, 18);
  slab(44, 62, 12, 40, 5);
  slab(200, 62, 12, 40, 5);
  slab(74, 164, 24, 22, 4);
  slab(158, 164, 24, 22, 4);
  x.fillStyle = '#1f4fa0';
  slab(76, 60, 104, 58, 6);
  slab(96, 36, 64, 13, 4);
  for (const q of [88, 168]) (x.beginPath(), x.arc(q, 142, 9, 0, 7), x.fill());
  x.fillStyle = '#fff';
  x.font = '900 40px Arial, sans-serif';
  x.fillText('DURAK', 128, 222);
  // How often a bus comes; they keep no times to the minute.
  x.fillStyle = '#f3f3ee';
  x.fillRect(W, 0, 180, TOP);
  x.fillStyle = '#1f4fa0';
  x.fillRect(W, 0, 180, 34);
  x.fillStyle = '#fff';
  x.font = 'bold 17px Arial, sans-serif';
  x.fillText('SEFER SIKLIĞI', W + 90, 18);
  x.fillStyle = '#2b2e33';
  [['06:00 – 09:00', '10 dk'], ['09:00 – 16:00', '15 dk'], ['16:00 – 20:00', '10 dk'], ['20:00 – 24:00', '20 dk']].forEach(([hours, gap], i) => {
    const y = 60 + i * 42;
    x.font = '15px Arial, sans-serif';
    x.fillText(hours, W + 62, y);
    x.font = 'bold 20px Arial, sans-serif';
    x.fillText(gap, W + 144, y);
    x.fillRect(W + 10, y + 20, 160, 1);
  });
  x.font = '11px Arial, sans-serif';
  x.fillText('Bu durakta sigara içilmez', W + 90, 244);
  x.fillStyle = '#fff';
  names.forEach((name, i) => {
    const words = name.toLocaleUpperCase('tr').split(' ');
    const lines = [words.join(' ')];
    if (lines[0].length > 17 && words.length > 1) {
      // Broken where the two halves are most alike.
      let best = 1;
      const off = (n) => Math.abs(words.slice(0, n).join(' ').length - words.slice(n).join(' ').length);
      for (let n = 2; n < words.length; n++) if (off(n) < off(best)) best = n;
      lines.splice(0, 1, words.slice(0, best).join(' '), words.slice(best).join(' '));
    }
    x.font = `bold ${lines.length > 1 ? 25 : 30}px Arial, sans-serif`;
    lines.forEach((t, k) => x.fillText(t, ((i % COLS) + 0.5) * W, TOP + Math.floor(i / COLS) * H + H / 2 + (k - (lines.length - 1) / 2) * 28, W - 14));
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const uv = (px, py, w, h) => [(px + 1) / c.width, 1 - (py + h - 1) / c.height, (w - 2) / c.width, (h - 2) / c.height];
  const [bus, table] = [uv(0, 0, W, TOP), uv(W, 0, 180, TOP)];
  const tiles = new Tiles();
  for (const p of world.poles) {
    if (G.field.hidden(p.handle)) continue;
    const i = names.indexOf(p.name);
    const m = tiles.at(p.x, p.z, 'stops');
    m.at(p.x, p.y, p.z, p.heading, () => {
      m.data = [0, 0.45, 0, 0.12];
      face(m, 0.5, 0.5, 2.57, 0.048, bus);
      face(m, 0.5, 0.125, 2.24, 0.048, uv((i % COLS) * W, TOP + Math.floor(i / COLS) * H, W, H));
      m.data = M.plain;
      face(m, 0.38, 0.54, 1.6, 0.043, table);
    });
  }
  tiles.flush(group, { stops: signMaterial('stops', map) }, 130, false);
  return group;
}

/* ---------- garden walls and fences ---------- */

class Tiles {
  constructor() {
    this.map = new Map();
  }
  at(x, z, kind) {
    const k = `${tileOf(x, z)}:${kind}`;
    if (!this.map.has(k)) this.map.set(k, new Mesher({ extra: true }));
    return this.map.get(k);
  }
  meshes(group, mats, cast = true) {
    const out = [];
    for (const [k, m] of this.map) {
      if (m.empty) continue;
      const mesh = new THREE.Mesh(m.build(), mats[k.split(':')[1]]);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      out.push(mesh);
    }
    return out;
  }
  flush(group, mats, range, cast = true) {
    for (const mesh of this.meshes(group, mats, cast)) {
      mesh.userData.range = range;
      G.ranged.push(mesh);
    }
  }
}

/** Thousands of walls in pieces of six metres at most: only those near the camera take shape. */
function fences(world, group) {
  const parts = new Map();
  for (const [index, [kind, p]] of world.walls.entries())
    for (let i = 2; i < p.length; i += 2) {
      const [ax, az, bx, bz] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
      const total = Math.hypot(bx - ax, bz - az);
      if (total < 0.3) continue;
      const n = Math.ceil(total / 6);
      const height = kind === 3 ? 1.15 : kind === 0 ? 1.35 : kind === 1 ? 1.15 : 1.5;
      for (let k = 0; k < n; k++) {
        const q = (total * k) / n;
        const key = tileOf(ax + ((bx - ax) / total) * q, az + ((bz - az) / total) * q);
        (parts.get(key) ?? parts.set(key, []).get(key)).push(index, i, k);
      }
      const lo = Math.min(world.terrain(ax, az), world.terrain(bx, bz));
      world.solid.addSeg(ax, az, bx, bz, lo - 1, Math.max(world.terrain(ax, az), world.terrain(bx, bz)) + height, kind === 3 ? 'hedge' : kind ? 'fence' : 'wall');
    }
  for (const [key, list] of parts) {
    const [x, z] = [Math.floor(key / 1000) * T - 8000, (key % 1000) * T - 8000];
    // The last piece of a wall reaches over the edge of its tile.
    G.stream.add(x - 6, z - 6, x + T + 6, z + T + 6, 210, () => {
      const tiles = new Tiles();
      for (let q = 0; q < list.length; q += 3) piece(world, tiles, list[q], list[q + 1], list[q + 2]);
      return tiles.meshes(group, G.mats);
    });
  }
}

/** Piece `k` of the wall between points i - 2 and i. */
function piece(world, tiles, index, i, k) {
  const [kind, p] = world.walls[index];
  const tone = [[0.55, 0.52, 0.46], [0.42, 0.4, 0.37], [0.6, 0.5, 0.38], [0.5, 0.52, 0.5]][index % 4];
  const iron = [[0.12, 0.12, 0.12], [0.08, 0.2, 0.12], [0.3, 0.3, 0.3], [0.7, 0.7, 0.68]][(index >> 2) % 4];
  const [ax, az, bx, bz] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
  const total = Math.hypot(bx - ax, bz - az);
  const n = Math.ceil(total / 6);
  const [tx, tz] = [(bx - ax) / total, (bz - az) / total];
  const [q0, q1] = [(total * k) / n, (total * (k + 1)) / n];
  const [x0, z0, x1, z1] = [ax + tx * q0, az + tz * q0, ax + tx * q1, az + tz * q1];
  const [y0, y1] = [world.terrain(x0, z0) + 0.05, world.terrain(x1, z1) + 0.05];
  const L = q1 - q0;
  const m = (type) => tiles.at(x0, z0, type);
  const wall = (h, t, type, uv) => beam(m(type), [x0, y0, z0], [x1, y1, z1], tx, tz, t, -0.5, h, uv);
  const panel = (type, lo, hi, rep, up = 1) => m(type).quad([x0, y0 + lo, z0], [x1, y1 + lo, z1], [x1, y1 + hi, z1], [x0, y0 + hi, z0], L * rep, up);
  const posts = (hi, c) => {
    const o = m('plain');
    o.data = M.iron;
    o.color = c;
    o.box(x0, y0 + hi / 2, z0, 0.06, hi, 0.06, '-y');
  };
  if (kind === 0) {
    const w = m('plain');
    w.data = M.plain;
    w.color = tone;
    wall(0.55, 0.2, 'plain');
    const c = m('rails');
    c.data = M.iron;
    c.color = iron.map((v) => Math.min(1, v * 5));
    panel('rails', 0.55, 1.35, 1);
    posts(1.38, iron);
  } else if (kind === 1) {
    const c = m('rails');
    c.data = M.iron;
    c.color = iron.map((v) => Math.min(1, v * 5));
    panel('rails', 0.05, 1.15, 0.9);
    posts(1.2, iron);
  } else if (kind === 2) {
    const w = m('plain');
    w.data = M.plain;
    w.color = tone;
    wall(0.3, 0.18, 'plain');
    const c = m('fence');
    c.data = M.iron;
    c.color = [0.8, 0.8, 0.8];
    panel('fence', 0.3, 1.5, 1.8, 2.2);
    posts(1.55, [0.35, 0.36, 0.36]);
  } else {
    const h = m('hedge');
    h.data = M.plain;
    h.color = [1, 1, 1].map((v) => v * (0.75 + 0.25 * hash(index)));
    wall(1.1, 0.6, 'hedge');
    const tips = m('hedgetips');
    tips.data = M.plain;
    tips.color = h.color;
    for (const [s, lean] of [[-0.29, -0.035], [-0.1, 0.03], [0.1, -0.03], [0.29, 0.035]]) {
      const [ox, oz] = [-tz * s, tx * s];
      sprigs(tips, [x0 + ox, y0 + 1.09, z0 + oz], [x1 + ox, y1 + 1.09, z1 + oz], [-tz * lean, tx * lean], 0.12, s * 7);
    }
  }
}

/** Wall between two points, following the ground; uv in metres. */
function beam(m, a, b, tx, tz, t, lo, hi, uv = 1) {
  const [ox, oz] = [(-tz * t) / 2, (tx * t) / 2];
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const p = (q, s, y) => [q[0] + ox * s, q[1] + y, q[2] + oz * s];
  m.quad(p(a, 1, lo), p(b, 1, lo), p(b, 1, hi), p(a, 1, hi), L * uv, (hi - lo) * uv);
  m.quad(p(b, -1, lo), p(a, -1, lo), p(a, -1, hi), p(b, -1, hi), L * uv, (hi - lo) * uv);
  m.quad(p(a, 1, hi), p(b, 1, hi), p(b, -1, hi), p(a, -1, hi), L * uv, t * uv);
  m.quad(p(a, -1, lo), p(a, 1, lo), p(a, 1, hi), p(a, -1, hi), t * uv, (hi - lo) * uv);
  m.quad(p(b, 1, lo), p(b, -1, lo), p(b, -1, hi), p(b, 1, hi), t * uv, (hi - lo) * uv);
}

/* ---------- plates and boards ---------- */

export function atlas(cols, cw, ch, n, draw) {
  // As wide as it takes to stay within the largest texture.
  cols = Math.max(cols, Math.ceil((n * ch) / 16000));
  const c = document.createElement('canvas');
  c.width = cols * cw;
  const rows = Math.ceil(n / cols);
  c.height = rows * ch;
  const x = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    x.save();
    x.translate((i % cols) * cw, Math.floor(i / cols) * ch);
    x.beginPath();
    x.rect(0, 0, cw, ch);
    x.clip();
    draw(x, i, cw, ch);
    x.restore();
  }
  const map = releaseTexture(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, uv: (i) => [((i % cols) + 0.004) / cols, 1 - (Math.floor(i / cols) + 0.99) / rows, 0.992 / cols, 0.98 / rows] };
}
/** `more`: other settings of the material, for boards that are not square. */
export const signMaterial = (key, map, more = {}) => propMaterial({ key: `mapsign-${key}`, map, fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor = vec4(vColor, 1.);' }, ...more });
/** Solid parts share the sign material; uv below zero means "vertex colour only". */
export const solid = (m, fn) => {
  const o = m.count;
  fn();
  for (let q = o * 2; q < m.t.length; q += 2) m.t[q] = -1;
};
export const face = (m, w, h, y, z, [u, v, du, dv], back = true) => {
  m.color = [1, 1, 1];
  m.quad([-w / 2, y - h / 2, z], [w / 2, y - h / 2, z], [w / 2, y + h / 2, z], [-w / 2, y + h / 2, z], du, dv, u, v);
  if (back) m.quad([w / 2, y - h / 2, -z], [-w / 2, y - h / 2, -z], [-w / 2, y + h / 2, -z], [w / 2, y + h / 2, -z], du, dv, u, v);
};

/**
 * The names of streets, one byte per pixel: how white it is. In colour, and with every street of the map on it, the same
 * sheet took 170 MB, and phones shrank it until nobody could read it.
 */
function nameSheet(names) {
  const max = G.renderer.capabilities.maxTextureSize;
  const big = Math.ceil(names.length / Math.floor(max / 340)) * 64 <= max;
  const [w, h] = !big || /low/.test(G.settings.quality) ? [170, 32] : G.settings.quality === 'medium' ? [255, 48] : [340, 64];
  const cols = Math.min(Math.floor(max / w), Math.max(6, Math.ceil(Math.sqrt((names.length * h) / w))));
  const rows = Math.max(1, Math.ceil(names.length / cols));
  const out = new Uint8Array(cols * w * rows * h);
  // Edges are blended as a screen would do it, and kept as light.
  const light = (v) => ((v + 0.055) / 1.055) ** 2.4;
  const blue = light(0x45 / 255);
  const ink = Uint8Array.from({ length: 256 }, (_, i) => Math.round((255 * (light(0x45 / 255 + ((1 - 0x45 / 255) * i) / 255) - blue)) / (1 - blue)));
  const c = new OffscreenCanvas(cols * w, h);
  const x = c.getContext('2d', { willReadFrequently: true });
  for (let r = 0; r < rows; r++) {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#000';
    x.fillRect(0, 0, c.width, h);
    x.strokeStyle = x.fillStyle = '#fff';
    x.lineWidth = 3;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = 'bold 30px Arial, sans-serif';
    for (let i = 0; i < cols && r * cols + i < names.length; i++) {
      x.setTransform(w / 340, 0, 0, h / 64, i * w, 0);
      x.strokeRect(5, 5, 330, 54);
      x.fillText(names[r * cols + i].replace('Caddasi', 'Caddesi').toLocaleUpperCase('tr'), 170, 33, 314);
    }
    const d = x.getImageData(0, 0, c.width, h).data;
    for (let i = 0, o = r * h * c.width; i < d.length; i += 4) out[o++] = ink[d[i]];
  }
  const map = releaseTexture(new THREE.DataTexture(out, cols * w, rows * h, THREE.RedFormat));
  Object.assign(map, { flipY: true, unpackAlignment: 1, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return { map, uv: (i) => [((i % cols) + 0.004) / cols, 1 - (Math.floor(i / cols) + 0.99) / rows, 0.992 / cols, 0.98 / rows] };
}

/** Street name plates where named streets meet, and the blue boards over the main roads. */
function plates(world, group) {
  const tiles = new Tiles();
  const done = [];
  const poles = [];
  world.out.forEach((arms, n) => {
    const all = [...arms.map((e) => ({ road: e.road, s: Math.min(1, e.road.length) * e.dir })), ...world.incoming(n).map((road) => ({ road, s: -1 }))];
    const streets = [...new Map(all.filter((e) => e.road.name && e.road.cls !== 'trunk').map((e) => [e.road.name, e])).values()];
    if (streets.length < 2) return;
    const [x, z] = [world.nodes[n * 2], world.nodes[n * 2 + 1]];
    if (!inCity(x, z, 10) || done.some((d) => dist2(d[0], d[1], x, z) < 900)) return;
    const w = Math.max(...all.map((e) => e.road.width));
    // The first corner around the crossing that has a pavement.
    for (let k = 0; k < 8; k++) {
      const a = 0.4 + (k * Math.PI) / 4;
      const [px, pz] = [x + Math.sin(a) * (w * 0.75 + 1.4), z + Math.cos(a) * (w * 0.75 + 1.4)];
      if (![SURF.walk, SURF.paved].includes(world.surface(px, pz))) continue;
      done.push([x, z]);
      const y = world.height(px, pz);
      poles.push([px, y, pz, streets.slice(0, 2)]);
      world.solid.addPost(px, pz, 0.06, y - 1, y + 2.7, 'sign');
      break;
    }
  });
  const names = [...new Set(poles.flatMap((p) => p[3].map((e) => e.road.name)))];
  const sheet = nameSheet(names);
  const at = new Map(names.map((name, i) => [name, sheet.uv(i)]));
  const mats = { small: propMaterial({ key: 'mapsign-small', map: sheet.map, fs: { '-map_fragment': `
diffuseColor.rgb *= mix(vec3(.0056, .0595, .2747), vec3(1.), texture2D(map, vMapUv).r);
if (vMapUv.x < 0.) diffuseColor = vec4(vColor, 1.);` } }) };
  for (const [px, y, pz, streets] of poles) {
    const m = tiles.at(px, pz, 'small');
    m.at(px, y, pz, 0, () => {
      solid(m, () => {
        m.data = M.steel;
        m.color = [0.4, 0.41, 0.42];
        m.tube(0, 0, 0, 0.035, 0.035, 2.75, 6);
      });
    });
    streets.forEach(({ road, s }, i) => {
      const [, , tx, tz] = along(road, s < 0 ? road.length : 0);
      m.at(px, y, pz, Math.atan2(tx, tz) + Math.PI / 2, () => {
        m.data = [0, 0.4, 0.1, 0.02];
        face(m, 0.95, 0.19, 2.6 - i * 0.22, 0.045, at.get(road.name));
      });
    });
  }
  tiles.flush(group, mats, 150);

  // Boards on the ring road and the avenues: [lines, colour].
  const BOARDS = [
    [['İZMİR', 'ÇANAKKALE'], '↑'], [['ANKARA', 'İSTANBUL'], '↑'], [['ATAEVLER', 'BEŞEVLER'], '↗'], [['KÜÇÜK SANAYİ', 'KAYAPA'], '↗'],
    [['ŞEHİR MERKEZİ', 'ACEMLER'], '↑'], [['MUDANYA', 'FSM BULVARI'], '↗'], [['NİLÜFER', 'BEŞEVLER'], '↑'], [['ULUDAĞ', 'ORHANELİ'], '↗'],
  ];
  const big = atlas(2, 512, 256, BOARDS.length, (x, i, w, h) => {
    const [lines, arrow] = BOARDS[i];
    const highway = i < 4;
    x.fillStyle = highway ? '#0b3f91' : '#0d5fae';
    x.fillRect(0, 0, w, h);
    x.strokeStyle = '#fff';
    x.lineWidth = 6;
    x.strokeRect(9, 9, w - 18, h - 18);
    x.fillStyle = '#fff';
    x.textBaseline = 'middle';
    x.font = 'bold 58px Arial, sans-serif';
    lines.forEach((t, k) => x.fillText(t, 34, h * (0.34 + k * 0.32), w - 170));
    x.font = 'bold 130px Arial, sans-serif';
    x.textAlign = 'center';
    x.fillText(arrow, w - 74, h / 2 + 6);
    if (highway) {
      x.fillStyle = '#0a7a3c';
      x.fillRect(w - 118, 20, 90, 34);
      x.fillStyle = '#fff';
      x.font = 'bold 24px Arial';
      x.fillText('D 200', w - 73, 38);
    }
  });
  const over = new Tiles();
  const placed = [];
  for (const road of world.roads) {
    const trunk = road.cls === 'trunk';
    if (!trunk && road.cls !== 'primary' && road.cls !== 'secondary') continue;
    if (road.link || road.bridge || road.tunnel || road.round || road.length < 90) continue;
    const s = road.length * ([0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74].find((t) => {
      const q = beside(world, road, road.length * t, road.width / 2 + 1.2);
      return q && !world.facades.hides(q.x, q.z, 12, 2);
    }) ?? 0.5);
    const [x, z, tx, tz] = along(road, s);
    if (!inCity(x, z, 20) || placed.some((d) => dist2(d[0], d[1], x, z) < (trunk ? 330 : 420) ** 2)) continue;
    const p = beside(world, road, s, road.width / 2 + 1.2);
    if (!p) continue;
    placed.push([x, z]);
    const west = tx < 0;
    const i = trunk ? (west ? [0, 3] : [1, 2])[placed.length % 2] : 4 + (placed.length % 4);
    const m = over.at(p.x, p.z, 'big');
    m.at(p.x, p.y, p.z, Math.atan2(-tx, -tz), () => {
      const reach = trunk ? 4.4 : 0;
      solid(m, () => {
        m.data = M.steel;
        m.color = [0.36, 0.38, 0.4];
        m.tube(0, 0, 0, 0.17, 0.13, trunk ? 7.2 : 3.4, 8);
        if (trunk) m.box(reach / 2, 6.9, 0, reach + 2.4, 0.18, 0.18);
        m.data = M.plain;
        m.color = [0.3, 0.31, 0.32];
        m.box(reach, trunk ? 6.4 : 2.9, 0.1, trunk ? 4.2 : 2.6, trunk ? 2.1 : 1.3, 0.05);
      });
      m.data = [0, 0.4, 0.05, 0.05];
      const old = m.m;
      m.m = old.clone().multiply(new THREE.Matrix4().makeTranslation(reach, 0, 0));
      face(m, trunk ? 4.2 : 2.6, trunk ? 2.1 : 1.3, trunk ? 6.4 : 2.9, 0.135, big.uv(i), false);
      m.m = old;
    });
    world.solid.addPost(p.x, p.z, 0.2, p.y - 1, p.y + 7, 'sign');
  }
  over.flush(group, { big: signMaterial('big', big.map) }, 420);
}

/** Large hoardings with the campaigns of the day; every brand is made up. */
export const ADS = [
  { back: ['#b3121d', '#5e0710'], big: 'KEŞİŞ GAZOZU', small: 'Dağdan geldi, buz gibi!', ink: '#fff' },
  { back: ['#0b63b8', '#06315f'], big: 'NİLCELL MOBİL', small: '20 GB + 1000 dk · 349 TL', ink: '#ffe14a' },
  { back: ['#f1e6cf', '#d8bf8f'], big: 'YEŞİLVADİ EVLERİ', small: '2+1 · 3+1 · 4+1   Örnek dairemiz hazır', ink: '#2e4a23' },
  { back: ['#123a22', '#0a1f12'], big: 'YEŞİL BEYAZ GÜNLER', small: 'Yeşilova sahada, sen neredesin?', ink: '#fff' },
  { back: ['#f7b500', '#e07b00'], big: 'DEV İNDİRİM', small: 'Nilpark Elektronik · 4K TV 21.999 TL', ink: '#7a0d0d' },
  { back: ['#3a1d5c', '#1a0c2e'], big: 'BAHAR ŞENLİĞİ', small: 'Yılmaz Akkılıç Parkı · Giriş serbest', ink: '#ffd4f0' },
  { back: ['#0e7a86', '#07434a'], big: 'KESTANE ŞEKERİ', small: 'Bursa\'dan ne götürsem diyenlere', ink: '#fff' },
  { back: ['#e8e8e8', '#b9c2cc'], big: 'DUSTOR HİBRİT', small: '100 km\'de 4,6 litre · 12 ay vade', ink: '#1c2b46' },
];

function billboards(world, group, r) {
  const ads = atlas(2, 768, 384, ADS.length, (x, i, w, h) => {
    const a = ADS[i];
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, a.back[0]);
    g.addColorStop(1, a.back[1]);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.globalAlpha = 0.16;
    x.fillStyle = '#fff';
    for (let k = 0; k < 7; k++) {
      x.beginPath();
      x.ellipse(w * (0.1 + 0.15 * k), h * (0.85 + 0.1 * Math.sin(k * 2 + i)), 90 + 20 * (k % 3), 60 + 14 * (k % 4), 0.3 * k, 0, 7);
      x.fill();
    }
    x.globalAlpha = 1;
    x.fillStyle = a.ink;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `900 92px ${['"Arial Black", Arial', 'Georgia, serif', '"Trebuchet MS", sans-serif'][i % 3]}`;
    x.fillText(a.big, w / 2, h * 0.42, w - 70);
    x.font = 'bold 40px Arial, sans-serif';
    x.fillText(a.small, w / 2, h * 0.72, w - 80);
  });
  const tiles = new Tiles();
  const placed = [];
  for (const road of world.roads) {
    if (!['trunk', 'primary', 'secondary', 'tertiary'].includes(road.cls) || road.length < 60 || road.bridge || road.tunnel || road.round) continue;
    for (const side of [1, -1]) {
      const s = road.length * (0.2 + r() * 0.6);
      const p = beside(world, road, s, road.width / 2 + 2.6, side);
      if (!p || !inCity(p.x, p.z, 20)) continue;
      if (placed.some((d) => dist2(d.x, d.z, p.x, p.z) < 150 ** 2)) continue;
      // Boards need open ground behind them, not somebody's window.
      let open = true;
      world.solid.near(p.x, p.z, 5, (q) => (open &&= !q.ref?.pts || Math.hypot(q.ax - p.x, q.az - p.z) > 9));
      if (!open || r() < 0.35) continue;
      placed.push(p);
      const m = tiles.at(p.x, p.z, 'ads');
      const i = placed.length % ADS.length;
      const turn = Math.atan2(-p.tx, -p.tz) + (side > 0 ? 0.55 : -0.55) * -1;
      const [cx, cz] = [Math.cos(turn) * 1.8, -Math.sin(turn) * 1.8];
      // At a junction one leg would stand on the other road.
      if ([-1, 0, 1].some((e) => world.surface(p.x + cx * e, p.z + cz * e) === 0)) continue;
      m.at(p.x, p.y, p.z, turn, () => {
        solid(m, () => {
          m.data = M.steel;
          m.color = [0.3, 0.32, 0.33];
          for (const x of [-1.2, 1.2]) m.box(x, 0.7, 0, 0.12, 1.4, 0.12);
          m.data = M.plain;
          m.color = [0.2, 0.21, 0.22];
          m.box(0, 2.1, 0, 3.7, 1.95, 0.16);
        });
        m.data = [0, 0.45, 0, 0.3];
        face(m, 3.5, 1.75, 2.1, 0.09, ads.uv(i));
      });
      world.solid.addSeg(p.x - cx, p.z - cz, p.x + cx, p.z + cz, p.y - 1, p.y + 3, 'billboard');
    }
  }
  tiles.flush(group, { ads: signMaterial('ads', ads.map) }, 330);
}
