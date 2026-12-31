import { DISTRICTS } from '../data/districts.js';
import { inCity } from '../world/bounds.js';
import { LOOK, sightRange } from '../game/law.js';
import { G, clamp } from '../core/g.js';
import { el, installStyle } from './hud.js';
import { publicPlace } from '../world/names.js';
import { ahead, arrived, left, metres, nextTurn, snap } from '../game/guide.js';
import { foundNooks } from '../data/nooks.js';
import { groupOf, status as hoursOf } from '../game/nearrules.js';
import { safe } from '../core/comfort.js';
import { ride, taxiTo } from './nearby.js';
import { t } from './words.js';

const tone = (color) => (G.settings?.markers === 'safe' ? safe(color) : color);
const FILTERS = 'bursa-city:map';

const paper = '#eee3ca';
const margin = '#d8c8a7';
const ink = '#293d36';
const blue = '#195a94';
const tau = Math.PI * 2;
const labels = {
  missions: ['Missions', '#b32a1c', 'M'], food: ['Food and tea', '#a3541b', 'F'], cars: ['Garage and petrol', '#3f5673', 'G'], shops: ['Shops', '#8d431e', 'S'],
  jobs: ['Jobs', '#5f4281', 'J'], homes: ['Homes', '#2f6649', 'H'],
  transport: ['Transport', '#20615e', 'T'], weapons: ['Weapons', '#8c1f2b', 'W'], help: ['Hospital, police', '#b0223a', '+'], nooks: ['Found on foot', '#7a5a12', '★'], dares: ['Challenges', '#7a4fb0', 'C'],
};
// Marker colours that vanish as lettering on the light paper are darkened for the label
const readable = (hex, most = 0.45) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
  return light < most ? hex : `rgb(${c.map((v) => Math.round(v * (most - 0.03) / light)).join(' ')})`;
};
const areas = { pitch: '#c0ceaa', playground: '#d8cf9d', cemetery: '#c8cdb3', market: '#e3c599', platform: '#c8dbcd' };
const major = { trunk: 0, primary: 1, secondary: 2, tertiary: 3 };
const placeKinds = {
  kerem_home: 'homes', defne_office: 'jobs', teahouse: 'shops', netcafe: 'shops', market: 'shops',
  old_market: 'shops', industry: 'jobs', garage: 'jobs', depot: 'transport', cengiz_office: 'jobs',
  site_a: 'jobs', site_b: 'jobs', site_c: 'jobs', factory_gate: 'jobs', warehouse: 'jobs', fuel: 'shops',
  fuel_north: 'shops', mall: 'shops', fsm: 'shops', club: 'shops', underpass: 'transport',
  footbridge_s: 'transport', bank: 'shops', barber: 'shops', bakery: 'shops', grocer: 'shops',
  clothes: 'shops', phoneshop: 'shops', weapons: 'weapons', scrapyard: 'jobs', carpark_roof: 'transport',
  ihsaniye_kebab: 'shops', karaman_bakery: 'shops', hurriyet_tea: 'shops', odunluk_clothes: 'shops', fsm_clothes: 'shops',
  karaman_garage: 'jobs', konak_garage: 'jobs', fuel_karaman: 'shops', fuel_sogukkuyu: 'shops',
  fuel_cali_road: 'shops', fuel_ucevler: 'shops', fuel_izmir_west: 'shops', fuel_sanayi: 'shops',
  hospital: 'help', doruk_hospital: 'help', police: 'help',
  cali_grocer: 'shops', cali_bakery: 'shops', cali_tea: 'shops', cali_barber: 'shops', yaylacik_tea: 'shops',
  ucevler_bakery: 'shops', cali_garage: 'jobs', cali_industry: 'jobs',
};
const axisX = ['moveX', 'move_x', 'leftX', 'lx', 'x'];
const axisZ = ['moveY', 'move_y', 'leftY', 'ly', 'y'];
const axisZoom = ['lookY', 'aimY', 'rightY', 'ry'];
const actions = ['ok', 'cancel', 'pause', 'map', 'jump', 'left', 'right', 'up', 'down', 'interact'];
const padButtons = { ok: 0, cancel: 1, jump: 2, interact: 3, map: 8, pause: 9, up: 12, down: 13, left: 14, right: 15 };

function point(p) {
  const v = p?.pos ?? p;
  if (Number.isFinite(v?.x) && Number.isFinite(v.z)) return v;
  if (Number.isFinite(v?.[0]) && Number.isFinite(v[1])) return { x: v[0], z: v[1] };
  return null;
}

function flatPath(ctx, pts) {
  if (!pts || pts.length < 4) return false;
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  return true;
}

function roadPath(ctx, pts) {
  ctx.moveTo(pts[0].x, pts[0].z);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].z);
}

/** Does a flat list of points come near the sheet? */
function touches(pts, { x0, z0, x1, z1 }, pad = 20) {
  if (!pts?.length) return false;
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  const flat = typeof pts[0] === 'number';
  for (let i = 0; i < pts.length; i += flat ? 2 : 1) {
    const [x, z] = flat ? [pts[i], pts[i + 1]] : [pts[i].x, pts[i].z];
    if (x < a) a = x;
    if (x > c) c = x;
    if (z < b) b = z;
    if (z > d) d = z;
  }
  return a < x1 + pad && c > x0 - pad && b < z1 + pad && d > z0 - pad;
}

function paintBase(city, bounds) {
  const near = (list, of = (v) => v) => (list ?? []).filter((v) => touches(of(v), bounds));
  const world = {
    areas: near(city.areas, (v) => v[3]), buildings: near(city.buildings, (v) => v.pts),
    roads: near(city.roads, (v) => v.pts), footpaths: near(city.footpaths, (v) => v[2]),
    rails: near(city.rails), waters: city.waters ?? [],
    decks: near(city.decks, (v) => v[2]), slabs: near(city.slabs, (v) => v[2]),
    footbridges: near(city.footbridges, (v) => v[1]),
  };
  const { x0, z0, x1, z1 } = bounds;
  const scale = Math.min(1, 4096 / Math.max(x1 - x0, z1 - z0));
  const w = Math.ceil((x1 - x0) * scale), h = Math.ceil((z1 - z0) * scale);
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(w / (x1 - x0), h / (z1 - z0));
  ctx.translate(-x0, -z0);
  ctx.fillStyle = paper;
  ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
  for (const [kind, , , pts] of world.areas ?? []) {
    ctx.beginPath();
    if (!flatPath(ctx, pts)) continue;
    ctx.closePath();
    ctx.fillStyle = areas[kind] ?? '#d8d6b7';
    ctx.fill();
  }
  ctx.strokeStyle = '#8fb9c4';
  for (const [, wide, pts] of world.waters) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 3) ctx[i ? 'lineTo' : 'moveTo'](pts[i], pts[i + 1]);
    ctx.lineWidth = Math.max(4, wide);
    ctx.stroke();
  }
  ctx.beginPath();
  for (let x = Math.ceil(x0 / 200) * 200; x < x1; x += 200) { ctx.moveTo(x, z0); ctx.lineTo(x, z1); }
  for (let z = Math.ceil(z0 / 200) * 200; z < z1; z += 200) { ctx.moveTo(x0, z); ctx.lineTo(x1, z); }
  ctx.strokeStyle = '#dcd1b7';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = '#bcae98';
  // One path with all of them would take seconds to fill.
  for (let i = 0; i < world.buildings.length; i += 40) {
    ctx.beginPath();
    for (const building of world.buildings.slice(i, i + 40)) if (flatPath(ctx, building.pts)) ctx.closePath();
    ctx.fill();
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const roads = (world.roads ?? []).filter((road) => road.pts?.length > 1);
  const paintRoads = (list, marked) => {
    for (const casing of [true, false]) for (const road of list) {
      ctx.beginPath();
      roadPath(ctx, road.pts);
      ctx.lineWidth = (road.width || 5) + (marked ? 1 : 0) + (casing ? 2 : 0);
      ctx.strokeStyle = casing ? (marked ? '#b48359' : '#cabc9e')
        : marked ? '#f7d89b' : '#fbf3e2';
      ctx.stroke();
    }
  };
  paintRoads(roads.filter((r) => major[r.cls] === undefined && !r.bridge), false);
  paintRoads(roads.filter((r) => major[r.cls] !== undefined && !r.bridge), true);
  ctx.strokeStyle = '#a79b7f';
  for (const [, width, pts] of world.footpaths ?? []) {
    ctx.beginPath();
    ctx.lineWidth = Math.max(1.3, width * 0.75);
    if (flatPath(ctx, pts)) ctx.stroke();
  }
  ctx.beginPath();
  for (const pts of world.rails ?? []) flatPath(ctx, pts);
  ctx.strokeStyle = '#36766c';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#d9e8d9';
  ctx.setLineDash([3, 6]);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.setLineDash([]);
  paintRoads(roads.filter((r) => r.bridge), true);
  for (const [, width, pts] of [...(world.decks ?? []), ...(world.slabs ?? [])]) {
    ctx.beginPath();
    ctx.lineWidth = width;
    ctx.strokeStyle = '#f7d89b';
    if (flatPath(ctx, pts)) ctx.stroke();
  }
  for (const [width, pts] of world.footbridges ?? []) {
    ctx.beginPath();
    ctx.lineWidth = Math.max(2, width);
    ctx.strokeStyle = '#646e5a';
    if (flatPath(ctx, pts)) ctx.stroke();
  }
  return canvas;
}

function roadLabels(roads) {
  const result = [];
  for (const { name, cls, pts } of roads) {
    if (!name || pts?.length < 2) continue;
    const rank = major[cls] ?? 4;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 24) continue;
      const angle = Math.atan2(b.z - a.z, b.x - a.x);
      result.push({ name, rank, length, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2,
        angle: angle > Math.PI / 2 ? angle - Math.PI : angle < -Math.PI / 2 ? angle + Math.PI : angle });
    }
  }
  return result.sort((a, b) => a.rank - b.rank || b.length - a.length);
}

/** Where the bigger roads leave the playable land. */
function findExits(roads) {
  const list = [];
  for (const r of roads.filter((r) => (major[r.cls] ?? 4) <= 3 && !r.link).sort((a, b) => major[a.cls] - major[b.cls])) {
    for (let i = 1; i < (r.pts?.length ?? 0); i++) {
      let [a, b] = [r.pts[i - 1], r.pts[i]];
      if (inCity(a.x, a.z, 1) === inCity(b.x, b.z, 1)) continue;
      if (inCity(b.x, b.z, 1)) [a, b] = [b, a];
      const angle = Math.atan2(b.x - a.x, -(b.z - a.z));
      let [lo, hi] = [0, 1];
      while (hi - lo > 0.02) {
        const m = (lo + hi) / 2;
        if (inCity(a.x + (b.x - a.x) * m, a.z + (b.z - a.z) * m, 1)) lo = m;
        else hi = m;
      }
      const [x, z] = [a.x + (b.x - a.x) * lo, a.z + (b.z - a.z) * lo];
      if (list.some((p) => Math.hypot(p.x - x, p.z - z) < 80)) continue;
      list.push({ x: x - Math.sin(angle) * 27, z: z + Math.cos(angle) * 27,
        angle, label: r.name ? `Exit · ${r.name}` : 'Map exit', category: 'transport', color: '#574834' });
    }
  }
  return list;
}

function categoryOf(tag) {
  if (/station|rail|metro|transport|taxi|bus|train|bicycle|exit|bridge/.test(tag)) return 'transport';
  if (/home|house|apartments|property|safehouse/.test(tag)) return 'homes';
  if (/job|work|industry|industrial|office/.test(tag)) return 'jobs';
  if (/shop|store|market|cafe|restaurant|bank|barber|fuel|bakery|food|pub|pharmacy/.test(tag)) return 'shops';
  if (/mission|objective|story|target/.test(tag)) return 'missions';
  return null;
}

/** Marks of the little map, each painted once at twice its size and then only laid down: thirty times a second there are up to a hundred. */
const FINE = 2;
const stamps = new Map();
function stamp(ctx, id, x, y, reach, angle, paint) {
  let s = stamps.get(id);
  if (!s) {
    s = document.createElement('canvas');
    s.width = s.height = Math.ceil(reach * 2 * FINE);
    const c = s.getContext('2d');
    c.scale(FINE, FINE);
    paint(c, s.width / 2 / FINE);
    stamps.set(id, s);
  }
  const w = s.width / FINE;
  if (!angle) return void ctx.drawImage(s, x - w / 2, y - w / 2, w, w);
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(s, -w / 2, -w / 2, w, w);
  ctx.rotate(-angle);
  ctx.translate(-x, -y);
}
const dot = (ctx, x, y, color, char, size) => stamp(ctx, `${color}|${char ?? ''}|${size}`, x, y, size + 6, 0, (c, m) => glyph(c, m, m, color, char, size));
const dart = (ctx, x, y, angle, size, color) => stamp(ctx, `${color}|>|${size}`, x, y, size + 3, angle, (c, m) => arrow(c, m, m, 0, size, color));

function glyph(ctx, x, y, color, char, size) {
  ctx.beginPath();
  ctx.arc(x, y, size, 0, tau);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#fff5de';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (!char) return;
  ctx.fillStyle = '#fff9e9';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(char, x, y);
}

function arrow(ctx, x, y, angle, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.72, size * 0.62);
  ctx.lineTo(0, size * 0.32);
  ctx.lineTo(-size * 0.72, size * 0.62);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#fff5de';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function waypointPin(ctx, x, y) {
  ctx.beginPath();
  ctx.moveTo(x, y - 8); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 7, y);
  ctx.closePath();
  ctx.fillStyle = blue; ctx.fill();
  ctx.strokeStyle = '#fff5de'; ctx.lineWidth = 2; ctx.stroke();
}

function nearestSegment(points, p, start) {
  let best = { d2: Infinity, index: start };
  for (let i = start; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const x = a.x + dx * t, z = a.z + dz * t;
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d2 < best.d2 - 0.01) best = { x, z, d2, index: i };
  }
  return best;
}

export function createMap(world) {
  const [x0, z0, x1, z1] = world.meta.rect;
  const bounds = { x0, z0, x1, z1 };
  const center = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  const base = paintBase(world, bounds);
  const sheets = new Map();
  const SHEET = 1200;

  /** Whether the sheets alone fill the round window, so that the big picture under them need not be drawn. */
  function covered(x, z, reach) {
    if (x - reach < x0 || z - reach < z0 || x + reach > x1 || z + reach > z1) return false;
    for (let sz = Math.floor((z - reach - z0) / SHEET); sz <= (z + reach - z0) / SHEET; sz++)
      for (let sx = Math.floor((x - reach - x0) / SHEET); sx <= (x + reach - x0) / SHEET; sx++) if (!sheets.get(sz * 64 + sx)) return false;
    return true;
  }

  /** The whole map is one coarse picture; close up, sharper sheets are painted one by one and laid over it. */
  function layGeometry(ctx, x, z, reach) {
    let fresh = false;
    if (base && !covered(x, z, reach)) ctx.drawImage(base, x0, z0, x1 - x0, z1 - z0);
    for (let sz = Math.floor((z - reach - z0) / SHEET); sz <= (z + reach - z0) / SHEET; sz++)
      for (let sx = Math.floor((x - reach - x0) / SHEET); sx <= (x + reach - x0) / SHEET; sx++) {
        const [a, b] = [x0 + sx * SHEET, z0 + sz * SHEET];
        if (a < x0 || b < z0 || a >= x1 || b >= z1) continue;
        const key = sz * 64 + sx;
        let sheet = sheets.get(key);
        if (!sheet) {
          if (fresh) continue;
          fresh = true;
          sheet = paintBase(world, { x0: a - 2, z0: b - 2, x1: a + SHEET + 2, z1: b + SHEET + 2 });
          if (sheets.size > 15) sheets.delete(sheets.keys().next().value);
        }
        sheets.delete(key);
        sheets.set(key, sheet);
        if (sheet) ctx.drawImage(sheet, a - 2, b - 2, SHEET + 4, SHEET + 4);
      }
  }
  const streets = roadLabels(world.roads ?? []);
  const exits = findExits(world.roads ?? []);
  const stations = [];
  const pois = [];
  for (const [label, tag, x, z] of world.pois ?? []) {
    if (!publicPlace(label, tag) || pois.some((p) => p.label === label && Math.hypot(p.x - x, p.z - z) < 150)) continue;
    const name = tag === 'railway=station' && label === 'Ataevler' ? 'Ataevler / 23 Nisan'
      : tag === 'railway=station' && label === 'Beşevler' ? 'Beşevler / Barış' : label;
    const p = { x, z, label: name, category: categoryOf(tag) };
    (tag === 'railway=station' ? stations : pois).push(p);
  }
  const blips = new Set();
  const filters = new Set(Object.keys(labels));
  try {
    for (const key of JSON.parse(localStorage.getItem(FILTERS)) ?? []) filters.delete(key);
  } catch { /* Everything is shown. */ }
  const keep = () => {
    try {
      localStorage.setItem(FILTERS, JSON.stringify(Object.keys(labels).filter((key) => !filters.has(key))));
    } catch { /* For this visit only, then. */ }
  };
  const direction = new G.THREE.Vector3();
  let overlay = null;
  let localTarget = null, target = null, lastOrigin = null;
  let hint = null, hintAt = -Infinity;
  let routeLine = [], progress = null, nextCheck = -Infinity, nextSearch = -Infinity;

  function blip({ x, z, icon, color, label, follow, category } = {}) {
    const marker = {
      x, z, icon, color, label, follow,
      category: category ?? categoryOf(`${icon ?? ''} ${label ?? ''}`.toLowerCase()) ?? 'missions',
      remove: () => { blips.delete(marker); },
    };
    blips.add(marker);
    return marker;
  }

  function syncTarget() {
    const next = point(G.state ? G.state.waypoint : localTarget);
    if ((!next && !target) || (next && target && next.x === target.x && next.z === target.z)) return;
    target = next ? { x: next.x, z: next.z, name: next.name } : null;
    hint = null;
    hintAt = -Infinity;
    routeLine = [];
    progress = null;
    lastOrigin = null;
    nextCheck = -Infinity;
  }

  function update() {
    syncTarget();
    const p = point(G.player?.pos);
    if (!target || !p) return;
    const now = performance.now();
    if (now < nextCheck) return;
    nextCheck = now + 100;
    // There: the pin the player set himself has done its work. Missions and shifts take theirs away themselves.
    if (!G.missions?.active && !G.activities?.run && !G.fares?.on && !G.duty?.on && !G.race?.race && G.mode === 'play' &&
        (arrived(Math.hypot(p.x - target.x, p.z - target.z), !!G.player?.vehicle) || G.player?.vehicle && progress?.d2 < 100 && left(routeLine, progress) < 6)) {
      const { name } = target;
      clearRoute();
      G.audio?.ui?.('ok');
      G.ui?.notify?.(name ? `${name}.` : 'You have reached your pin.', { title: 'You are there', seconds: 3 });
      return;
    }
    if (routeLine.length > 1) progress = nearestSegment(routeLine, p, Math.max(0, (progress?.index ?? 0) - 1));
    const moved = lastOrigin && Math.hypot(p.x - lastOrigin.x, p.z - lastOrigin.z) > 32;
    const far = progress ? progress.d2 > 30 ** 2 : moved;
    if (now < nextSearch || (lastOrigin && !far)) return;
    if (lastOrigin && !moved) return;
    nextSearch = now + 500;
    lastOrigin = { x: p.x, z: p.z };
    routeLine = ((G.world ?? world).routePoints?.(p.x, p.z, target.x, target.z) ?? []).map(point).filter(Boolean);
    progress = routeLine.length > 1 ? nearestSegment(routeLine, p, 0) : null;
  }

  function route(x, z, name) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    localTarget = { x: clamp(x, x0, x1), z: clamp(z, z0, z1), ...(name ? { name } : {}) };
    if (G.state) G.state.waypoint = { ...localTarget };
    syncTarget();
    update();
  }

  function clearRoute() {
    localTarget = null;
    if (G.state) G.state.waypoint = null;
    syncTarget();
  }

  /** What the driver has to do next: { d, turn, street, rest }, worked out a few times a second. */
  function guide() {
    if (!target || !progress || progress.d2 > 40 ** 2) return null;
    const now = performance.now();
    if (now < hintAt) return hint;
    hintAt = now + 250;
    const v = G.player?.vehicle;
    const next = nextTurn(routeLine, progress, { heading: v ? v.heading : null });
    const at = ahead(routeLine, progress, next.d + (next.turn === 'arrive' ? 0 : 18));
    hint = { ...next, rest: left(routeLine, progress), street: next.turn === 'arrive' ? target.name ?? '' : (G.world ?? world).street?.(at.x, at.z) ?? '' };
    return hint;
  }

  function mapGeometry(ctx, scale, angle, x, z, w, h, over) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.translate(-x, -z);
    if (scale > 0.42) layGeometry(ctx, x, z, Math.hypot(w, h) / 2 / scale);
    else if (base) ctx.drawImage(base, x0, z0, x1 - x0, z1 - z0);
    over?.(ctx, scale);
    ctx.strokeStyle = '#847c62';
    ctx.lineWidth = 1 / scale;
    ctx.strokeRect(x0, z0, x1 - x0, z1 - z0);
    ctx.restore();
  }

  function drawRoute(ctx, project, player) {
    if (!target || !player) return;
    const line = (from, to) => {
      const a = project(from), b = project(to);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = blue; ctx.lineWidth = 2.3; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    };
    if (!progress) { line(player, target); return; }
    const start = project(progress);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    for (let i = progress.index + 1; i < routeLine.length; i++) {
      const p = project(routeLine[i]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = '#fff1d4'; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = blue; ctx.lineWidth = 3.4; ctx.stroke();
    if (progress.d2 > 4) line(player, progress);
    const end = routeLine[routeLine.length - 1];
    if (Math.hypot(end.x - target.x, end.z - target.z) > 2) line(end, target);
  }

  function cameraHeading() {
    // The film camera looks from everywhere: the little map goes on by the car.
    if (G.cam?.filming) return G.player.vehicle?.heading ?? G.transit?.ride?.pose?.heading ?? G.player.heading ?? 0;
    if (G.camera?.getWorldDirection) {
      G.camera.getWorldDirection(direction);
      if (Math.hypot(direction.x, direction.z) > 0.001) return Math.atan2(direction.x, direction.z);
    }
    return G.player?.heading ?? 0;
  }

  function draw(ctx, width = ctx.canvas.width, height = ctx.canvas.height, heading = cameraHeading()) {
    const w = width, h = height, cx = w / 2, cy = h / 2;
    const r = Math.min(cx, cy) - 1;
    if (r < 14) return;
    update();
    const pos = point(G.player?.pos) ?? center;
    const angle = Math.PI + heading, c = Math.cos(angle), s = Math.sin(angle), scale = r / 180;
    const project = (p) => {
      const dx = (p.x - pos.x) * scale, dz = (p.z - pos.z) * scale;
      return { x: cx + dx * c - dz * s, y: cy + dx * s + dz * c };
    };
    const rim = r - 10;
    const most = (rim + 1) / scale;
    function miniMark(p, color, char, pinned) {
      if (!pinned && (Math.abs(p.x - pos.x) > most || Math.abs(p.z - pos.z) > most)) return;
      const q = project(p);
      const dx = q.x - cx, dy = q.y - cy, length = Math.hypot(dx, dy);
      if (length > rim) {
        if (pinned) dart(ctx, cx + dx * rim / length, cy + dy * rim / length, Math.atan2(dx, -dy), 6, color);
      } else if (p === target) waypointPin(ctx, q.x, q.y);
      else dot(ctx, q.x, q.y, color, char, char ? 6.3 : 4);
    }
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, tau); ctx.clip();
    ctx.fillStyle = margin; ctx.fillRect(0, 0, w, h);
    mapGeometry(ctx, scale, angle, pos.x, pos.z, w, h);
    drawRoute(ctx, project, point(G.player?.pos));
    if (filters.has('transport')) {
      for (const p of stations) miniMark(p, labels.transport[1], 'T', false);
      for (const p of exits) miniMark(p, p.color, null, false);
    }
    for (const marker of blips) {
      if (!filters.has(marker.category) && labels[marker.category]) continue;
      const p = markerPoint(marker);
      if (p) miniMark(p, tone(marker.color ?? labels[marker.category]?.[1] ?? ink), labels[marker.category]?.[2], true);
    }
    searchRing(ctx, project, scale);
    sightCones(ctx, project, scale, angle);
    if (target) miniMark(target, blue, null, true);
    if (G.player) dart(ctx, cx, cy, heading - (G.player.heading ?? heading), 9, ink);
    dot(ctx, cx + rim * s, cy - rim * c, ink, 'N', 7);
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 0.5, 0, tau); ctx.lineWidth = 2; ctx.strokeStyle = ink; ctx.stroke();
    ctx.restore();
  }

  /** Where the police look for somebody they have lost: outside it nobody comes by. */
  function searchRing(ctx, project, scale) {
    const police = G.police;
    if (!police?.level || !police.searching || !police.lastSeen || !(police.radius > 0)) return;
    const q = project(police.lastSeen);
    ctx.beginPath();
    ctx.arc(q.x, q.y, Math.max(5, police.radius * scale), 0, tau);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = blue;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = blue;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([9, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** Which way the police look while they search: whoever stays out of these is not found. */
  function sightCones(ctx, project, scale, angle) {
    const police = G.police;
    if (!police?.level || !police.searching) return;
    const units = [...police.cars.map((u) => (u.foot && u.ped ? u.ped : u.car)), ...police.blocks];
    for (const u of units) {
      if (!u || u.gone) continue;
      const q = project(u.pos);
      const half = u.police ? LOOK.car : LOOK.foot;
      const way = Math.PI / 2 - (u.heading ?? 0) + angle;
      const r = sightRange(police.level, { riding: !!G.player?.vehicle, low: G.player?.crouching }) * scale;
      const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      g.addColorStop(0, 'rgba(44,100,177,.6)');
      g.addColorStop(1, 'rgba(44,100,177,.08)');
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.arc(q.x, q.y, r, way - half, way + half);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
    }
  }

  function markerPoint(marker) {
    return point(typeof marker.follow === 'function' ? marker.follow() : marker.follow) ?? point(marker);
  }

  function placeMarkers() {
    const result = [];
    const places = G.places ?? {};
    for (const [id, p] of Object.entries(places)) {
      if (!point(p) || !p.name || id.startsWith('station_') || id === 'north_gate') continue;
      const shop = G.shops?.list?.[id];
      result.push({ id, x: p.x, z: p.z, heading: p.heading, label: p.name, category: groupOf(shop?.kind) ?? placeKinds[id], shop });
    }
    const add = (list, category) => {
      for (const entry of list ?? []) {
        const p = point(places[entry.start] ?? places[entry.place] ?? entry.start ?? entry.place ?? entry.location ?? entry);
        if (!p || (category === 'homes' && result.some((m) => m.category === 'homes' && Math.hypot(m.x - p.x, m.z - p.z) < 5))) continue;
        const side = category === 'missions' && entry.side;
        result.push({
          x: p.x, z: p.z,
          label: side ? `Side story · ${entry.title ?? entry.name}`
            : category === 'homes' && !entry.owned ? `${entry.name} · for sale` : (entry.title ?? entry.name),
          category,
          ...(side ? { color: '#2d7d8a' } : {}),
        });
      }
    };
    add(G.missions?.available?.(), 'missions');
    for (const n of foundNooks(G.world?.nooks, G.state?.collected)) result.push({ x: n.x, z: n.z, label: n.name, category: 'nooks' });
    for (const d of G.dares?.list ?? []) result.push({ x: d.x, z: d.z, label: `Challenge · ${d.name}`, category: 'dares' });
    for (const [system, category] of [[G.jobs, 'jobs'], [G.property, 'homes']]) {
      const list = typeof system?.list === 'function' ? system.list() : system?.list;
      add(list instanceof Map ? list.values() : list?.[Symbol.iterator] ? list : Object.values(list ?? {}), category);
    }
    return result;
  }

  function paintFull(view) {
    const { ctx, w, h, x, z } = view;
    const scale = fullScale(view);
    const zoom = scale / 0.115; // 1 = a sheet about 6 km wide
    const project = (p) => ({ x: (p.x - x) * scale + w / 2, y: (p.z - z) * scale + h / 2 });
    ctx.fillStyle = margin;
    ctx.fillRect(0, 0, w, h);
    mapGeometry(ctx, scale, 0, x, z, w, h, (c, k) => G.streetsbook?.paint(c, k));
    const player = point(G.player?.pos);
    drawRoute(ctx, project, player);
    searchRing(ctx, project, scale);
    const busy = [];
    const seen = new Set();
    const reserved = [];
    const spots = (view.spots = []); // what a tap may land on
    const captions = []; // written once every marker has its place, so none covers a name
    const visible = (q, pad = 10) => q.x >= pad && q.x <= w - pad && q.y >= pad && q.y <= h - pad;
    function text(name, q, { angle = 0, tone = ink, font = '600 11px system-ui, sans-serif' } = {}) {
      if (!name || seen.has(name) || !visible(q, 4)) return false;
      ctx.font = font;
      const said = t(name);
      const len = Math.min(ctx.measureText(said).width, w * 0.52);
      const px = Math.abs(Math.cos(angle)) * len / 2 + Math.abs(Math.sin(angle)) * 6 + 3;
      const py = Math.abs(Math.sin(angle)) * len / 2 + Math.abs(Math.cos(angle)) * 6 + 2;
      const box = { a: q.x - px, b: q.y - py, c: q.x + px, d: q.y + py };
      if (box.a < 3 || box.b < 3 || box.c > w - 3 || box.d > h - 3 ||
          busy.some((b) => b.a < box.c && b.c > box.a && b.b < box.d && b.d > box.b)) return false;
      busy.push(box); seen.add(name);
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(angle);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 3; ctx.strokeStyle = '#fbf0d9'; ctx.strokeText(said, 0, 0, len);
      ctx.fillStyle = tone; ctx.fillText(said, 0, 0, len); ctx.restore();
      return true;
    }
    function mark(p, important = false) {
      if (!p || (labels[p.category] && !filters.has(p.category))) return;
      const q = project(p);
      if (!visible(q, 7) || reserved.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 13)) return;
      const style = labels[p.category];
      // The gold of a story mission drowns in the paper: there it is the red of its key
      const pale = p.category === 'missions' && readable(p.color ?? ink) !== (p.color ?? ink);
      const own = tone((pale ? null : p.color) ?? style?.[1] ?? ink), color = readable(own, 0.62);
      if (p.angle !== undefined) arrow(ctx, q.x, q.y, p.angle, 7, color);
      else glyph(ctx, q.x, q.y, color, style?.[2], p.category === 'missions' ? 9 : style ? 7 : 3);
      reserved.push(q);
      if (p.label && p.angle === undefined) spots.push({ x: q.x, y: q.y, at: p, name: p.label });
      const r = style || p.angle !== undefined ? 7 : 3;
      busy.push({ a: q.x - r, b: q.y - r, c: q.x + r, d: q.y + r });
      if (p.label && (important || zoom >= 2.1)) captions.push(() => {
        const tone = readable(own);
        if (!text(p.label, { x: q.x, y: q.y - 15 }, { tone }))
          text(p.label, { x: q.x, y: q.y + 15 }, { tone });
      });
    }
    const districts = () => {
      const style = { tone: '#8a5a3c', font: `700 ${zoom < 1.4 ? 11 : 13}px Georgia, serif` };
      for (const [name, [dx, dz]] of DISTRICTS) {
        const q = project({ x: dx, z: dz });
        // How much of its streets one has seen.
        const been = G.streetsbook?.percent(name);
        for (const lift of [0, 10, -10]) if (text(been ? `${name} · ${been}%` : name, { x: q.x, y: q.y + lift }, style)) break;
      }
    };
    if (zoom < 1.4) districts();
    if (target) {
      const q = project(target);
      if (visible(q, 8)) { waypointPin(ctx, q.x, q.y); reserved.push(q); spots.push({ ...q, pin: true }); text(target.name ?? 'Your pin', { x: q.x, y: q.y - 16 }, { tone: blue }); }
    }
    if (player) {
      const q = project(player);
      if (visible(q, 8)) { arrow(ctx, q.x, q.y, Math.PI - (G.player.heading ?? 0), 9, ink); reserved.push(q); }
    }
    for (const marker of blips) {
      const p = markerPoint(marker);
      if (p) mark({ ...marker, x: p.x, z: p.z }, true);
    }
    for (const p of stations) mark(p, true);
    for (const p of exits) mark(p, zoom > 1.3);
    for (const p of placeMarkers()) {
      if (p.category === 'missions' || p.category === 'homes' || zoom >= 1.45) mark(p, p.category === 'missions' || p.category === 'homes');
    }
    if (zoom >= 2.2) for (const p of pois) mark(p, p.category === 'transport');
    for (const write of captions) write();
    if (zoom < 2.4) districts();
    for (const s of streets) {
      if (s.rank > (zoom < 1.5 ? 1 : zoom < 2.8 ? 3 : 4)) continue;
      if (s.length * scale < (s.rank < 2 ? 28 : 40) || s.x < x0 || s.x > x1 || s.z < z0 || s.z > z1) continue;
      text(s.name, project(s), { angle: s.angle, tone: '#584c39', font: 'italic 10px system-ui, sans-serif' });
    }
    if (zoom < 2.5 && filters.has('transport') && stations.length > 1) {
      const a = stations[0], b = stations[1];
      text('BursaRay · M2', project({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }), { tone: labels.transport[1] });
    }
    if (document.activeElement === view.canvas) {
      ctx.beginPath();
      ctx.moveTo(w / 2 - 11, h / 2); ctx.lineTo(w / 2 + 11, h / 2);
      ctx.moveTo(w / 2, h / 2 - 11); ctx.lineTo(w / 2, h / 2 + 11);
      ctx.strokeStyle = '#fff5de'; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke();
    }
    glyph(ctx, w - 22, 22, ink, 'N', 10);
    const distance = [50, 100, 200, 500, 1000].find((v) => v * scale > 34) ?? 2000;
    const length = distance * scale;
    ctx.fillStyle = ink;
    ctx.fillRect(14, h - 15, length, 2);
    ctx.fillRect(14, h - 19, 2, 6);
    ctx.fillRect(14 + length, h - 19, 2, 6);
    ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.strokeStyle = '#fff5de'; ctx.lineWidth = 3; ctx.strokeText(`${distance} m`, 14, h - 21); ctx.fillText(`${distance} m`, 14, h - 21);
  }

  function fullScale(view) {
    return Math.min(Math.max(1, view.w - 36) / (x1 - x0), Math.max(1, view.h - 30) / (z1 - z0)) * view.zoom;
  }

  // The crosshair reaches every corner when close; the farther out, the nearer the sheet stays to the middle
  function hold(view, x, z) {
    const scale = fullScale(view);
    const axis = (v, a, b, span) => {
      const half = (b - a) / 2 * clamp(((b - a) * scale / span - 1) * 2, 0, 1);
      return clamp(v, (a + b) / 2 - half, (a + b) / 2 + half);
    };
    view.x = axis(x, x0, x1, view.w);
    view.z = axis(z, z0, z1, view.h);
  }

  function pan(view, dx, dy) {
    const scale = fullScale(view);
    hold(view, view.x + dx / scale, view.z + dy / scale);
  }

  function zoom(view, factor, x = view.w / 2, y = view.h / 2) {
    const before = fullScale(view);
    view.zoom = clamp(view.zoom * factor, 1, 24);
    const shift = 1 / before - 1 / fullScale(view);
    hold(view, view.x + (x - view.w / 2) * shift, view.z + (y - view.h / 2) * shift);
  }

  /** A pin where the sheet was tapped: on the marker there if there is one, and off again on a second tap. */
  function pin(view, x = view.w / 2, y = view.h / 2) {
    const spot = snap(view.spots ?? [], x, y);
    G.audio?.ui?.('click');
    if (spot?.pin) return clearRoute();
    const scale = fullScale(view);
    view.chosen = spot?.at ?? null;
    if (spot) route(spot.at.x, spot.at.z, spot.name);
    else route(view.x + (x - view.w / 2) / scale, view.z + (y - view.h / 2) / scale);
  }

  function centerPlayer(view) {
    const pos = point(G.player?.pos) ?? center;
    hold(view, pos.x, pos.z);
  }

  function gamepad() {
    return G.input?.standard?.() ?? null;
  }

  function axes(names, native) {
    for (const key of names) {
      const value = G.input?.axis?.(key);
      if (Number.isFinite(value) && Math.abs(value) > 0.18) return clamp(value, -1, 1);
    }
    return Math.abs(native) > 0.18 ? native : 0;
  }

  function sampleInput(view, dt, now) {
    const { canvas, panel, keys } = view;
    const input = G.input;
    const pad = gamepad();
    const down = (key) => !!input?.down?.(key) || !!pad?.buttons[padButtons[key]]?.pressed;
    const edge = new Set();
    for (const key of actions) {
      const pressed = down(key) || !!input?.hit?.(key);
      if (pressed && !view.pressed.has(key)) edge.add(key);
      if (pressed) view.pressed.add(key); else view.pressed.delete(key);
    }
    if (!view.parent && (edge.has('cancel') || edge.has('pause') || edge.has('map'))) { close(); return; }
    const focused = document.activeElement;
    if (!panel.contains(focused)) return;
    // DOM key handlers own native keyboard activation; these edges are for controller/rebound actions.
    if (now < view.keyUntil) edge.clear();
    // A of a gamepad is both: it belongs to the focused thing.
    if (edge.has('jump') && !edge.has('ok')) {
      (focused === canvas ? view.buttons[0] : canvas).focus({ preventScroll: true });
      return;
    }
    const mx = axes(axisX, pad?.axes[0]), mz = axes(axisZ, pad?.axes[1]);
    if (focused !== canvas) {
      const list = view.buttons.filter((b) => !b.hidden);
      const at = list.indexOf(focused);
      const stick = Math.abs(mx) > Math.abs(mz) ? mx : mz;
      const dir = Math.abs(stick) > 0.55 ? Math.sign(stick) : 0;
      const stickStep = dir && (dir !== view.stickDir || now >= view.stickRepeat) ? dir : 0;
      if (stickStep) view.stickRepeat = now + (dir === view.stickDir ? 140 : 320);
      view.stickDir = dir;
      const step = (edge.has('right') || edge.has('down') ? 1 : 0) - (edge.has('left') || edge.has('up') ? 1 : 0) || stickStep;
      if (step && at >= 0) list[(at + step + list.length) % list.length].focus();
      else if (edge.has('ok') && at >= 0) focused.click();
      return;
    }
    const dx = mx || Number(keys.has('right') || down('right')) - Number(keys.has('left') || down('left'));
    const dz = mz || Number(keys.has('down') || down('down') || down('back')) - Number(keys.has('up') || down('up') || down('forward'));
    if (dx || dz) pan(view, dx * dt * 330, dz * dt * 330);
    const factor = axes(axisZoom, pad?.axes[3]);
    if (factor) zoom(view, Math.exp(-factor * dt * 1.65));
    if (edge.has('ok')) pin(view);
    if (edge.has('interact')) clearRoute();
  }

  function open(parent) {
    if (overlay && overlay.parent === parent && overlay.panel.isConnected) return overlay.panel;
    close();
    installStyle('menu');
    const focus = document.activeElement;
    const screen = parent ? null : (G.ui?.layer?.('bc-map-screen') ?? el('div', 'bc-map-screen'));
    if (screen && !screen.isConnected) document.body.append(screen);
    const panel = el('section', parent ? 'bc-map-panel bc-map-embedded' : 'bc-map-panel');
    panel.setAttribute('aria-label', 'Bursa city map');
    if (!parent) { panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); }
    (parent ?? screen).append(panel);
    const tools = el('div', 'bc-map-tools');
    const legend = el('div', 'bc-map-legend');
    legend.setAttribute('role', 'group');
    legend.setAttribute('aria-label', 'Map filters');
    const canvas = el('canvas', 'bc-map-canvas');
    canvas.tabIndex = 0;
    canvas.style.touchAction = 'none';
    canvas.setAttribute('aria-label', 'Bursa city plan. Arrow keys pan. Plus or minus zooms. Enter sets a waypoint at the crosshair. Delete clears it.');
    const note = el('div', 'bc-map-note', { pad: `Left stick moves the sheet, right stick zooms · ${G.input.label('ok')} sets a pin, once more takes it off · ${G.input.label('interact')} goes to the buttons.`, touch: 'Draw with one finger, zoom with two. Tap a place for the way there, tap it again to take the pin off.' }[G.input?.device] ?? 'Drag to move, wheel to zoom. Click a place for the way there, click it again to take the pin off.');
    const status = el('output', 'bc-map-status');
    status.setAttribute('aria-live', 'polite');
    note.append(' ', status);
    panel.append(tools, legend, canvas, note);
    const view = { parent, screen, panel, canvas, ctx: canvas.getContext('2d'), focus, wasPaused: G.paused,
      x: center.x, z: center.z, zoom: 4.5, w: canvas.clientWidth, h: canvas.clientHeight, buttons: [], keys: new Set(),
      pressed: new Set(), keyUntil: 0, stickDir: 0, stickRepeat: 0, raf: 0 };
    const pad = gamepad();
    for (const key of actions) if (G.input?.down?.(key) || G.input?.hit?.(key) || pad?.buttons[padButtons[key]]?.pressed) view.pressed.add(key);
    overlay = view;
    centerPlayer(view);
    if (!parent) G.pause?.(true);
    const button = (container, caption, click) => {
      const b = el('button', '', caption);
      b.type = 'button';
      b.addEventListener('click', click);
      container.append(b);
      view.buttons.push(b);
      return b;
    };
    button(tools, 'Zoom in', () => zoom(view, 1.35));
    button(tools, 'Zoom out', () => zoom(view, 1 / 1.35));
    button(tools, 'Find player', () => { view.zoom = Math.max(2, view.zoom); centerPlayer(view); });
    button(tools, 'Set waypoint', () => pin(view));
    button(tools, 'Clear waypoint', clearRoute);
    // For places one has been to before.
    const cab = button(tools, '', () => {
      const to = view.chosen;
      if (!to) return;
      if (parent) G.menu.close();
      else close();
      G.pause(false);
      void ride({ ...to, name: to.label });
    });
    cab.hidden = true;
    if (!parent) button(tools, 'Close map', close);
    else {
      panel.addEventListener('focusin', ({ relatedTarget }) => {
        if (relatedTarget && !panel.contains(relatedTarget)) view.focus = relatedTarget;
      });
      button(tools, 'Back to tabs', () => {
        const tab = parent.parentElement?.querySelector('[aria-current]');
        (tab ?? view.focus)?.focus({ preventScroll: true });
      });
    }
    const every = button(legend, 'All', () => {
      const on = filters.size < Object.keys(labels).length;
      for (const key of Object.keys(labels)) on ? filters.add(key) : filters.delete(key);
      for (const b of legend.querySelectorAll('[data-category]')) b.setAttribute('aria-pressed', String(on));
      keep();
    });
    every.className = 'bc-map-all';
    for (const [key, [label, color, char]] of Object.entries(labels)) {
      const b = button(legend, '', () => {
        if (filters.has(key)) filters.delete(key); else filters.add(key);
        b.setAttribute('aria-pressed', String(filters.has(key)));
        keep();
      });
      const badge = el('i', 'bc-map-badge', char);
      badge.style.backgroundColor = tone(color);
      b.append(badge, el('span', '', label));
      b.dataset.category = key;
      b.setAttribute('aria-pressed', String(filters.has(key)));
    }
    bindPointers(view);
    const directions = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
    panel.addEventListener('keydown', (event) => {
      const key = event.key;
      if (key === 'Escape' && !parent) { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (key === 'Tab' && !parent) {
        const nodes = [...view.buttons.filter((b) => !b.hidden), canvas];
        const index = nodes.indexOf(document.activeElement);
        if ((event.shiftKey && index === 0) || (!event.shiftKey && index === nodes.length - 1)) {
          event.preventDefault(); nodes[event.shiftKey ? nodes.length - 1 : 0].focus();
        }
        return;
      }
      if (document.activeElement !== canvas) {
        if (key === 'Enter' || key === ' ') view.keyUntil = performance.now() + 180;
        return;
      }
      if (directions[key]) view.keys.add(directions[key]);
      else if (key === '+' || key === '=') zoom(view, 1.22);
      else if (key === '-' || key === '_') zoom(view, 1 / 1.22);
      else if (key === 'Enter' || key === ' ') { if (!event.repeat) pin(view); }
      else if (key === 'Delete' || key === 'Backspace') clearRoute();
      else if (key === 'Home') centerPlayer(view);
      else return;
      if (!directions[key]) view.keyUntil = performance.now() + 180;
      event.preventDefault(); event.stopPropagation();
    });
    canvas.addEventListener('keyup', ({ key }) => view.keys.delete(directions[key]));
    canvas.addEventListener('blur', () => view.keys.clear());
    if (!parent) canvas.focus({ preventScroll: true });
    let last = performance.now();
    let lastPaint = -Infinity;
    function tick(now) {
      if (overlay !== view) return;
      if (!panel.isConnected) { close(); return; }
      const dt = Math.min(0.06, Math.max(0, (now - last) / 1000));
      last = now;
      sampleInput(view, dt, now);
      if (overlay !== view) return;
      update();
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (view.ctx && w > 4 && h > 4) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
        const resized = canvas.width !== pw || canvas.height !== ph;
        if (resized) { canvas.width = pw; canvas.height = ph; }
        if (resized || now - lastPaint >= 30) {
          view.w = w; view.h = h;
          view.ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
          paintFull(view);
          lastPaint = now;
        }
      }
      const info = target ? `${target.name ?? 'Your pin'} · ${progress ? `${metres(left(routeLine, progress))} by road` : 'no road route'}${view.chosen?.shop ? ` · ${hoursOf(view.chosen.shop, G.shops.isOpen(view.chosen.shop))}` : ''}` : 'No waypoint.';
      if (view.said !== info) status.textContent = view.said = info;
      if (now - (view.asked ?? 0) > 400) {
        view.asked = now;
        const to = target && view.chosen;
        const cost = to ? taxiTo(to) : null;
        cab.hidden = !cost;
        const say = cost ? `Taxi there · ${Math.round(cost.fare).toLocaleString('en-US')} TL` : '';
        if (cab.said !== say) cab.textContent = cab.said = say;
      }
      view.raf = requestAnimationFrame(tick);
    }
    view.raf = requestAnimationFrame(tick);
    return panel;
  }

  function bindPointers(view) {
    const { canvas } = view;
    const fingers = new Map();
    let drag = null, multi = false;
    const at = (event) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      canvas.focus({ preventScroll: true });
      const p = at(event);
      if (!fingers.size) { drag = { ...p, moved: false }; multi = false; }
      else multi = true;
      fingers.set(event.pointerId, p);
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      const prev = fingers.get(event.pointerId);
      if (!prev) return;
      const p = at(event);
      const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
      if (other) {
        const d = Math.hypot(prev.x - other.x, prev.y - other.y);
        pan(view, (prev.x - p.x) / 2, (prev.y - p.y) / 2);
        if (d > 4) zoom(view, Math.hypot(p.x - other.x, p.y - other.y) / d, (p.x + other.x) / 2, (p.y + other.y) / 2);
      } else if (multi || drag?.moved || Math.hypot(p.x - drag.x, p.y - drag.y) > 5) {
        const first = !multi && !drag.moved ? drag : prev;
        drag.moved = true;
        pan(view, first.x - p.x, first.y - p.y);
      }
      fingers.set(event.pointerId, p);
    });
    const end = (event) => {
      if (!fingers.delete(event.pointerId)) return;
      if (!multi && !drag?.moved && event.type === 'pointerup' && view.w) {
        const p = at(event);
        pin(view, p.x, p.y);
      }
      if (!fingers.size) drag = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', end);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const p = at(event);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.h : 1);
      zoom(view, Math.exp(clamp(-delta * 0.002, -0.6, 0.6)), p.x, p.y);
    }, { passive: false });
  }

  function close() {
    const view = overlay;
    if (!view) return;
    overlay = null;
    cancelAnimationFrame(view.raf);
    (view.screen ?? view.panel).remove();
    if (!view.parent) {
      if (view.wasPaused !== G.paused) G.pause?.(view.wasPaused);
      if (view.focus?.isConnected) view.focus.focus({ preventScroll: true });
    }
  }

  return { blips, blip, route, clearRoute, update, draw, open, close, guide, get target() { return target; }, get line() { return progress && { line: routeLine, at: progress }; }, get isOpen() { return !!overlay; } };
}
