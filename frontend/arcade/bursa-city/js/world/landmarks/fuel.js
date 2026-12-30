/** Fuel stations (NİL PETROL): canopies, pump islands with hoses & displays, dated price pylons, shop fronts, air/water posts, kerbs, lane arrows. */
import * as THREE from '../../vendor/three.module.min.js';
import { G, clamp, seeded } from '../../core/g.js';
import { propMaterial } from '../../gfx/props.js';
import {
  Kit, LABELS, use, rod, bar, quadOut, triOut, frameOf,
  findSpot, freeWalk, insideBuilding, solidBlocked,
} from './kit.js';

const ROAD_SURFS = new Set([0, 2, 4, 10]);
const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);

// Dated Bursa pump prices matching shops.js (plus May 2024 launch baseline).
const FUEL_SCHEDULE = [
  ['2024-05-01', 42.10, 40.85, 21.80],
  ['2024-07-31', 45.10, 45.92, 22.95],
  ['2024-12-06', 42.77, 43.94, 25.29],
  ['2024-12-14', 43.76, 43.99, 25.59],
  ['2024-12-22', 43.80, 44.61, 25.59],
  ['2025-07-13', 51.96, 54.32, 25.37],
  ['2025-07-15', 52.05, 54.42, 25.46],
  ['2025-07-31', 52.14, 54.52, 25.97],
  ['2026-12-09', 73.80, 86.80, 45.90],
  ['2026-12-12', 75.90, 86.78, 47.39],
  ['2026-12-23', 78.40, 90.19, 47.39],
];

const FALLBACK_STATIONS = [
  { id: 'fuel_north', x: 416.65, z: -1088.94 },
  { id: 'fuel_south', x: 947.89, z: 1055.82 },
  { id: 'fuel_karaman', x: 3434, z: 918 },
  { id: 'fuel_sogukkuyu', x: 4501, z: 374 },
  { id: 'fuel_cali_road', x: -2762, z: 3883 },
  { id: 'fuel_ucevler', x: -1077, z: 2216 },
  { id: 'fuel_izmir_west', x: -2510, z: 846 },
  { id: 'fuel_sanayi', x: -1263, z: 976 },
];

export function pricesForDate(date) {
  const ts = date ? +new Date(date) : NaN;
  if (!Number.isFinite(ts)) {
    return {
      petrol: LABELS.benzin?.sub ?? '52.05 TL',
      diesel: LABELS.motorin?.sub ?? '54.42 TL',
      lpg: LABELS.lpg?.sub ?? '25.46 TL',
    };
  }
  let chosen = FUEL_SCHEDULE[0];
  for (const row of FUEL_SCHEDULE) {
    if (ts >= Date.parse(row[0])) chosen = row;
  }
  return {
    petrol: `${chosen[1].toFixed(2)} TL`,
    diesel: `${chosen[2].toFixed(2)} TL`,
    lpg: `${chosen[3].toFixed(2)} TL`,
  };
}

const TILE_KEYS = ['brand', 'benzin', 'motorin', 'lpg', 'market', 'airwater', 'open24', 'pump_disp'];

function makeFuelAtlas() {
  const cols = 4, rows = 2, cw = 512, ch = 128;
  const c = document.createElement('canvas');
  c.width = cols * cw;
  c.height = rows * ch;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const paint = (date) => {
    if (!ctx) return;
    const p = pricesForDate(date);
    const cells = [
      { key: 'brand', bg: '#b81d1d', fg: '#ffffff', accent: '#f2c12e', text: LABELS.nil?.text ?? 'NİL PETROL', sub: LABELS.nil?.sub ?? 'AKARYAKIT · OTOGAZ' },
      { key: 'benzin', bg: '#131619', fg: '#ffdf3a', accent: '#2aa64a', text: LABELS.benzin?.text ?? '95 OKTAN', sub: p.petrol, led: true },
      { key: 'motorin', bg: '#131619', fg: '#ffdf3a', accent: '#e3a519', text: LABELS.motorin?.text ?? 'MOTORİN', sub: p.diesel, led: true },
      { key: 'lpg', bg: '#131619', fg: '#ffdf3a', accent: '#2678bf', text: LABELS.lpg?.text ?? 'LPG', sub: p.lpg, led: true },
      { key: 'market', bg: '#f4f2eb', fg: '#b81d1d', accent: '#b81d1d', text: LABELS.market?.text ?? 'NİL MARKET', sub: LABELS.market?.sub ?? 'BÜFE · MARKET · 7/24' },
      { key: 'airwater', bg: '#18548c', fg: '#ffffff', accent: '#4cb5e6', text: 'HAVA · SU', sub: 'ÜCRETSİZ SERVİS' },
      { key: 'open24', bg: '#1c2024', fg: '#f4f2eb', accent: '#b81d1d', text: '7/24 AÇIK', sub: 'MARKET · HAVA · SU' },
      { key: 'pump_disp', bg: '#141a1d', fg: '#78f0a4', accent: '#f2c12e', text: p.petrol, sub: 'LİTRE  00.00   TUTAR  000.00', led: true },
    ];
    cells.forEach((cell, i) => {
      const ox = (i % cols) * cw;
      const oy = Math.floor(i / cols) * ch;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, cw, ch);
      ctx.clip();
      ctx.translate(ox, oy);
      ctx.fillStyle = cell.bg;
      ctx.fillRect(0, 0, cw, ch);
      if (cell.led) {
        // Fuel grade colour tab on left, bright LED price digits on right.
        ctx.fillStyle = cell.accent;
        ctx.fillRect(0, 0, 18, ch);
        ctx.strokeStyle = '#2c333a';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, cw - 8, ch - 8);
        if (cell.key === 'pump_disp') {
          ctx.fillStyle = cell.fg;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = 'bold 46px monospace';
          ctx.fillText(cell.text, cw / 2, ch * 0.38, cw - 40);
          ctx.fillStyle = '#e8d888';
          ctx.font = 'bold 22px monospace';
          ctx.fillText(cell.sub, cw / 2, ch * 0.78, cw - 36);
        } else {
          ctx.fillStyle = '#e6e8ea';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = 'bold 34px Arial, sans-serif';
          ctx.fillText(cell.text, 34, ch * 0.5, cw * 0.44);
          ctx.fillStyle = cell.fg;
          ctx.textAlign = 'right';
          ctx.font = 'bold 54px monospace';
          ctx.fillText(cell.sub, cw - 24, ch * 0.52, cw * 0.52);
        }
      } else {
        ctx.fillStyle = cell.accent;
        ctx.fillRect(0, ch - 11, cw, 11);
        ctx.strokeStyle = cell.fg;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 3;
        ctx.strokeRect(8, 8, cw - 16, ch - 24);
        ctx.globalAlpha = 1;
        ctx.fillStyle = cell.fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 48px Arial, sans-serif';
        ctx.fillText(cell.text, cw / 2, ch * 0.4, cw - 32);
        ctx.font = 'bold 22px Arial, sans-serif';
        ctx.globalAlpha = 0.9;
        ctx.fillText(cell.sub, cw / 2, ch * 0.75, cw - 36);
      }
      ctx.restore();
    });
    tex.needsUpdate = true;
  };

  let lastDayKey = null;
  const syncDate = (date) => {
    const d = date ?? G.sky?.date ?? G.state?.date;
    const key = d ? Math.floor(+new Date(d) / 86400000) : -1;
    if (key === lastDayKey) return;
    lastDayKey = key;
    paint(d);
  };
  syncDate(G.sky?.date ?? G.state?.date);

  const mat = propMaterial({
    key: 'fuel-signs',
    map: tex,
    fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor.rgb = vColor;' },
  });
  const index = Object.fromEntries(TILE_KEYS.map((k, i) => [k, i]));
  const uv = (key) => {
    const i = index[key] ?? 0;
    return [((i % cols) + 0.005) / cols, 1 - (Math.floor(i / cols) + 0.99) / rows, 0.99 / cols, 0.98 / rows];
  };
  return { mat, uv, paint, syncDate };
}

function safeGround(world, x, z, r = 0.6) {
  for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const sf = world.surface(x + dx, z + dz);
    if (ROAD_SURFS.has(sf) || insideBuilding(world, x + dx, z + dz)) return false;
  }
  return true;
}

/** Local frame helper: +x right along station width, +z forward along station depth. */
function stationFrame(cx, cz, heading) {
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const loc = (lx, lz) => [cx + cos * lx + sin * lz, cz - sin * lx + cos * lz];
  return { cx, cz, heading, cos, sin, loc };
}

function texturedFace(mk, w, h, y, z, uv, glow = 0.7, bothSides = false) {
  mk.data = [0, 0.4, 0, glow];
  mk.color = [1, 1, 1];
  const [u, v, du, dv] = uv;
  mk.quad([-w / 2, y - h / 2, z], [w / 2, y - h / 2, z], [w / 2, y + h / 2, z], [-w / 2, y + h / 2, z], du, dv, u, v);
  if (bothSides) {
    mk.quad([w / 2, y - h / 2, -z], [-w / 2, y - h / 2, -z], [-w / 2, y + h / 2, -z], [w / 2, y + h / 2, -z], du, dv, u, v);
  }
}

/** Forecourt concrete slab (suppresses wild grass), red-white border kerbs, and crisp painted lane arrows. */
function buildForecourtMarkings(k, world, fr, w, d) {
  const m = k.plain();
  const { cx, cz, heading, loc } = fr;
  const slabLift = 0.22;
  // Solid concrete forecourt deck under and around the canopy (keeps grass tufts cleanly buried).
  const nx = 6, nz = 5;
  const padW = w * 1.12, padD = d * 1.32;
  const tw = padW / nx, td = padD / nz;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const lx = -padW / 2 + tw * (i + 0.5);
      const lz = -padD / 2 + td * (j + 0.5);
      const [px, pz] = loc(lx, lz);
      if (!safeGround(world, px, pz, Math.max(tw, td) * 0.52)) continue;
      const g = GROUND(world, px, pz);
      use(m, 'plain', (i + j) % 2 ? 0xaba9a2 : 0xb4b2ab, 0.95);
      m.at(px, g + slabLift / 2, pz, heading, () => m.box(0, 0, 0, tw + 0.04, slabLift, td + 0.04));
    }
  }
  const padTop = (x, z) => GROUND(world, x, z) + slabLift;
  // Painted white directional lane arrows along the pump lanes (strictly off road/asphalt/service).
  const arrow = (lx, lz, dirSign) => {
    const [ax, az] = loc(lx, lz);
    if (!safeGround(world, ax, az, 1.3)) return;
    const g = padTop(ax, az) + 0.025;
    const aHead = heading + (dirSign >= 0 ? 0 : Math.PI);
    use(m, 'plain', 0xf4f2ea, 0.95);
    m.at(ax, g, az, aHead, () => {
      quadOut(m, [-0.18, 0, -1.15], [0.18, 0, -1.15], [0.18, 0, 0.35], [-0.18, 0, 0.35], 0, 1, 0);
      triOut(m, [-0.56, 0, 0.3], [0.56, 0, 0.3], [0, 0, 1.25], 0, 1, 0);
    });
  };
  for (const laneX of [-w * 0.38, 0, w * 0.38]) {
    arrow(laneX, -d * 0.54, 1);
    arrow(laneX, d * 0.54, 1);
    for (let s = -d * 0.36; s <= d * 0.36; s += 2.2) {
      const [px, pz] = loc(laneX + 1.5, s);
      if (!safeGround(world, px, pz, 0.55)) continue;
      const g = padTop(px, pz) + 0.022;
      use(m, 'plain', 0xeeebe0, 0.92);
      m.at(px, g, pz, heading, () => quadOut(m, [-0.08, 0, -0.58], [0.08, 0, -0.58], [0.08, 0, 0.58], [-0.08, 0, 0.58], 0, 1, 0));
    }
  }
  // Red-and-white painted concrete forecourt kerbs along the left and right apron edges.
  const kerbEdgeX = w * 0.56;
  for (const side of [-1, 1]) {
    const segs = 10;
    const z0 = -d * 0.64, z1 = d * 0.64;
    for (let i = 0; i < segs; i++) {
      const za = z0 + ((z1 - z0) * i) / segs;
      const zb = z0 + ((z1 - z0) * (i + 1)) / segs;
      const zm = (za + zb) / 2;
      const [kx, kz] = loc(side * kerbEdgeX, zm);
      if (!safeGround(world, kx, kz, 0.55)) continue;
      const g = GROUND(world, kx, kz);
      use(m, 'plain', i % 2 ? 0xc42222 : 0xf2f0e8, 0.94);
      m.at(kx, g + slabLift * 0.72, kz, heading, () => m.box(0, 0, 0, 0.32, slabLift * 1.44, (zb - za) - 0.04));
    }
  }
}

/** Modern fuel canopy: boxed deck, recessed LED light grid, red/white/gold illuminated fascia, clad columns with bollards. */
function buildCanopy(k, world, atlas, fr, w, d, yRoof) {
  const m = k.plain();
  const { cx, cz, heading, loc } = fr;
  const deckH = 0.85;

  m.at(cx, yRoof, cz, heading, () => {
    // Structural canopy box (white soffit + grey roof top).
    use(m, 'plain', 0xeef0f0, 0.95);
    m.box(0, deckH * 0.45, 0, w, deckH * 0.9, d);
    // Bold NİL PETROL red upper fascia wrap.
    use(m, 'plain', 0xc41d1d, 0.88);
    m.box(0, deckH * 0.65, d / 2 + 0.06, w + 0.24, 0.62, 0.12);
    m.box(0, deckH * 0.65, -d / 2 - 0.06, w + 0.24, 0.62, 0.12);
    m.box(w / 2 + 0.06, deckH * 0.65, 0, 0.12, 0.62, d + 0.24);
    m.box(-w / 2 - 0.06, deckH * 0.65, 0, 0.12, 0.62, d + 0.24);
    // Crisp white lower fascia trim.
    use(m, 'plain', 0xf4f3ee, 0.96);
    m.box(0, 0.16, d / 2 + 0.08, w + 0.28, 0.28, 0.14);
    m.box(0, 0.16, -d / 2 - 0.08, w + 0.28, 0.28, 0.14);
    m.box(w / 2 + 0.08, 0.16, 0, 0.14, 0.28, d + 0.28);
    m.box(-w / 2 - 0.08, 0.16, 0, 0.14, 0.28, d + 0.28);
    // Illuminated warm gold-white perimeter neon band (glows vividly at night).
    use(m, 'lamp', 0xffe48a);
    m.data = [0, 0.35, 0, 0.95];
    m.color = [1, 0.9, 0.56];
    m.box(0, 0.33, d / 2 + 0.12, w + 0.32, 0.09, 0.08);
    m.box(0, 0.33, -d / 2 - 0.12, w + 0.32, 0.09, 0.08);
    m.box(w / 2 + 0.12, 0.33, 0, 0.08, 0.09, d + 0.32);
    m.box(-w / 2 - 0.12, 0.33, 0, 0.08, 0.09, d + 0.32);
    // Recessed bright LED canopy ceiling fixtures.
    use(m, 'lamp', 0xfff8e6);
    m.data = [0, 0.35, 0, 1.0];
    m.color = [1, 0.97, 0.88];
    for (const lx of [-w * 0.3, 0, w * 0.3]) {
      for (const lz of [-d * 0.24, d * 0.24]) {
        m.box(lx, -0.02, lz, 1.25, 0.08, 0.72);
      }
    }
  });

  // Brand signs ("NİL PETROL") on front, back, and both side fascias.
  const mk = k.map();
  const brandW = Math.min(w * 0.42, 5.8);
  mk.at(cx, yRoof + deckH * 0.65, cz, heading, () => {
    texturedFace(mk, brandW, 0.56, 0, d / 2 + 0.15, atlas.uv('brand'), 0.85, true);
  });
  mk.at(cx, yRoof + deckH * 0.65, cz, heading + Math.PI / 2, () => {
    texturedFace(mk, Math.min(d * 0.45, 4.6), 0.54, 0, w / 2 + 0.15, atlas.uv('brand'), 0.85, true);
  });
  k.plain();

  // Four clad columns on the two pump islands, between the dispensers.
  for (const colX of [-w * 0.19, w * 0.19]) {
    const out = Math.max(0.5, islandLength(d) * 0.26 - 1.05);
    for (const colZ of [-out, out]) {
      const [px, pz] = loc(colX, colZ);
      const g = GROUND(world, px, pz) + 0.4;
      m.at(px, g, pz, heading, () => {
        // White clad upper column + red lower bumper collar.
        use(m, 'plain', 0xf0f0ec, 0.94);
        m.box(0, (yRoof - g) / 2, 0, 0.52, yRoof - g + 0.15, 0.44);
        use(m, 'plain', 0xc41d1d, 0.85);
        m.box(0, 0.68, 0, 0.58, 1.36, 0.5);
        // Yellow/black safety base plinth.
        use(m, 'plain', 0xe8b920, 0.9);
        m.box(0, 0.12, 0, 0.72, 0.24, 0.64);
      });
      world.solid.addPost(px, pz, 0.36, g - 0.5, yRoof, 'fuel-col');
    }
  }
}

const islandLength = (d) => clamp(d * 0.78, 6.2, 10.6);

/** Curved hanging fuel hose made of multi-segment catenary rods + coloured nozzle handle. */
function drawFuelHose(m, xAttach, yTop, yHolster, zOff, sideSign, nozzleColor) {
  const pts = [];
  const segs = 6;
  const xEnd = xAttach + sideSign * 0.14;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = xAttach + (xEnd - xAttach) * t + sideSign * Math.sin(t * Math.PI) * 0.22;
    const y = yTop + (yHolster - yTop) * t - Math.sin(t * Math.PI) * 0.52;
    const z = zOff + Math.sin(t * Math.PI) * 0.08;
    pts.push([x, y, z]);
  }
  use(m, 'iron', 0x1d2023, 0.82);
  for (let i = 0; i < segs; i++) rod(m, pts[i], pts[i + 1], 0.022, 0.022, 4);
  // Nozzle boot & handle in its side holster.
  use(m, 'plain', nozzleColor, 0.88);
  m.box(xEnd - sideSign * 0.04, yHolster + 0.04, zOff, 0.08, 0.22, 0.08);
}

/** Two raised concrete pump islands with 4 detailed dispensers (hoses, displays, grade badges, crash hoops). */
function buildPumpIslands(k, world, atlas, fr, w, d) {
  const m = k.plain();
  const { loc, heading } = fr;
  const pumps = [];
  const islandXs = [-w * 0.19, w * 0.19];
  const islandLen = islandLength(d);
  const pumpZs = [-islandLen * 0.26, islandLen * 0.26];

  for (const ix of islandXs) {
    const [icx, icz] = loc(ix, 0);
    const ig = GROUND(world, icx, icz) + 0.22;
    // Raised concrete island kerb with yellow-and-black hazard ends & steel U crash hoops.
    m.at(icx, ig, icz, heading, () => {
      use(m, 'plain', 0xc2bfb7, 0.95);
      m.box(0, -0.1, 0, 1.32, 0.6, islandLen);
      use(m, 'plain', 0xe2b61c, 0.92);
      m.box(0, -0.09, -islandLen / 2 - 0.18, 1.32, 0.62, 0.36);
      m.box(0, -0.09, islandLen / 2 + 0.18, 1.32, 0.62, 0.36);
      use(m, 'iron', 0x26292c, 0.85);
      m.box(0, -0.09, -islandLen / 2 + 0.18, 1.34, 0.61, 0.26);
      m.box(0, -0.09, islandLen / 2 - 0.18, 1.34, 0.61, 0.26);
      // Steel U-shaped crash guards at both ends of the island.
      use(m, 'steel', 0xc41d1d, 0.85);
      for (const ez of [-islandLen / 2 - 0.22, islandLen / 2 + 0.22]) {
        rod(m, [-0.46, 0.18, ez], [-0.46, 0.86, ez], 0.045, 0.045, 6);
        rod(m, [0.46, 0.18, ez], [0.46, 0.86, ez], 0.045, 0.045, 6);
        bar(m, [-0.46, 0.86, ez], [0.46, 0.86, ez], 0.08, 0.08);
      }
      // Small waste bin & squeegee bucket at one end.
      use(m, 'plain', 0x353a3f, 0.88);
      m.box(0, 0.56, islandLen / 2 - 0.55, 0.42, 0.74, 0.38);
    });

    // Two multi-product fuel dispensers on each island (= 4 pumps per station).
    for (const pz of pumpZs) {
      const [px, ppz] = loc(ix, pz);
      const pg = GROUND(world, px, ppz) + 0.22;
      m.at(px, pg + 0.2, ppz, heading, () => {
        // Lower white dispenser cabinet.
        use(m, 'plain', 0xefeee8, 0.94);
        m.box(0, 0.48, 0, 0.96, 0.96, 0.58);
        // Dark anthracite mid-housing for electronics & displays.
        use(m, 'plain', 0x25292d, 0.84);
        m.box(0, 1.38, 0, 0.92, 0.84, 0.54);
        // Overhead hose-frame arch (dark side uprights + red header bar).
        use(m, 'steel', 0x32373c, 0.85);
        m.box(-0.52, 1.15, 0, 0.12, 2.24, 0.42);
        m.box(0.52, 1.15, 0, 0.12, 2.24, 0.42);
        use(m, 'plain', 0xc41d1d, 0.86);
        m.box(0, 2.18, 0, 1.16, 0.28, 0.58);
        // Colour-coded fuel grade buttons (95 Oktan green, Motorin gold, LPG blue) on both sides.
        const grades = [[-0.24, 0x29a34a], [0, 0xe0a418], [0.24, 0x2276bd]];
        for (const [gx, gc] of grades) {
          use(m, 'plain', gc, 0.9);
          m.box(gx, 1.04, 0.285, 0.18, 0.12, 0.03);
          m.box(gx, 1.04, -0.285, 0.18, 0.12, 0.03);
        }
        // Flexible hanging rubber hoses + coloured nozzles on BOTH sides of the pump!
        drawFuelHose(m, -0.52, 2.02, 1.12, 0.11, -1, 0x29a34a);
        drawFuelHose(m, -0.52, 2.02, 1.12, -0.11, -1, 0xe0a418);
        drawFuelHose(m, 0.52, 2.02, 1.12, 0.11, 1, 0x29a34a);
        drawFuelHose(m, 0.52, 2.02, 1.12, -0.11, 1, 0x2276bd);
      });
      // Glowing backlit LCD dispenser displays on front & back of cabinet.
      const mk = k.map();
      mk.at(px, pg + 0.2, ppz, heading, () => {
        texturedFace(mk, 0.72, 0.36, 1.44, 0.285, atlas.uv('pump_disp'), 0.85, true);
      });
      k.plain();

      world.solid.addPost(px, ppz, 0.72, pg - 0.5, pg + 2.4, 'pump');
      pumps.push({ x: px, z: ppz });
    }
  }
  return pumps;
}

/** Tall double-sided price pylon with live dated LED price panels. */
function buildPricePylon(k, world, atlas, x, z, heading) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  m.at(x, y, z, heading, () => {
    // Concrete plinth + red/white base shroud.
    use(m, 'plain', 0xb7b4ac, 0.94);
    m.box(0, 0.16, 0, 1.95, 0.32, 0.75);
    use(m, 'plain', 0xc41d1d, 0.88);
    m.box(0, 0.95, 0, 1.65, 1.3, 0.42);
    // Steel side masts framing the double-sided price board.
    use(m, 'steel', 0x3b4046, 0.85);
    m.box(-0.92, 3.65, 0, 0.18, 6.7, 0.34);
    m.box(0.92, 3.65, 0, 0.18, 6.7, 0.34);
    // Dark LED cabinet body.
    use(m, 'plain', 0x1b1f23, 0.85);
    m.box(0, 3.7, 0, 1.72, 3.8, 0.32);
    // Red illuminated crown housing at top.
    use(m, 'plain', 0xc41d1d, 0.86);
    m.box(0, 6.25, 0, 1.92, 1.15, 0.42);
    // Warm accent LED strip under crown.
    use(m, 'lamp', 0xffe48a);
    m.data = [0, 0.35, 0, 0.95];
    m.color = [1, 0.9, 0.55];
    m.box(0, 5.64, 0, 1.96, 0.08, 0.46);
  });

  const mk = k.map();
  const panels = [
    ['brand', 6.25, 0.96, 0.22, 0.85],
    ['benzin', 4.88, 0.78, 0.175, 0.95],
    ['motorin', 4.02, 0.78, 0.175, 0.95],
    ['lpg', 3.16, 0.78, 0.175, 0.95],
    ['open24', 2.28, 0.62, 0.175, 0.72],
  ];
  mk.at(x, y, z, heading, () => {
    for (const [key, yL, h, zOff, glow] of panels) {
      texturedFace(mk, 1.62, h, yL, zOff, atlas.uv(key), glow, true);
    }
  });
  k.plain();

  world.solid.addPost(x, z, 0.55, y - 0.5, y + 6.9, 'price-pylon');
  return { x, z, heading };
}

/** Station convenience shop front (NİL MARKET): panoramic glazing, lit interior, overhang, chiller & gas cage. */
function buildShopFront(k, world, atlas, x, z, heading, w = 6.8, d = 3.8) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  const h = 3.2;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const loc = (lx, lz) => [x + cos * lx + sin * lz, z - sin * lx + cos * lz];

  m.at(x, y, z, heading, () => {
    // Concrete sidewalk apron (raised 0.22m so no grass pokes through around shopfront).
    use(m, 'plain', 0xc4c1b8, 0.95);
    m.box(0, 0.11, 0.5, w + 1.4, 0.22, d + 2.2);
    // Render walls (back, sides, front corner piers).
    use(m, 'plain', 0xe8e4d8, 0.96);
    m.box(0, h / 2, -d / 2, w, h, 0.2);
    m.box(-w / 2, h / 2, 0, 0.2, h, d);
    m.box(w / 2, h / 2, 0, 0.2, h, d);
    m.box(-w / 2 + 0.55, h / 2, d / 2, 1.1, h, 0.2);
    m.box(w / 2 - 0.55, h / 2, d / 2, 1.1, h, 0.2);
    m.box(0, h - 0.35, d / 2, w, 0.7, 0.2);
    // Panoramic shop windows, side display window, & sliding glass doors: dark glass by day, warm glow at night.
    m.data = [0, 0.12, 0.14, 0.88];
    m.color = [0.22, 0.19, 0.14];
    m.box(-w * 0.26, 1.45, d / 2 + 0.02, w * 0.28, 2.15, 0.06);
    m.box(w * 0.26, 1.45, d / 2 + 0.02, w * 0.28, 2.15, 0.06);
    m.box(0, 1.15, d / 2 + 0.03, 1.4, 2.25, 0.05);
    m.box(-w / 2 - 0.02, 1.5, 0, 0.06, 1.5, d * 0.52);
    m.box(w / 2 + 0.02, 1.5, 0, 0.06, 1.5, d * 0.52);
    // Dark aluminium mullions & door frame.
    use(m, 'iron', 0x2c3034, 0.85);
    for (const sx of [-0.74, 0.74, -w * 0.4, w * 0.4]) m.box(sx, 1.35, d / 2 + 0.06, 0.08, 2.4, 0.1);
    m.box(0, 2.48, d / 2 + 0.06, w - 1.0, 0.1, 0.12);
    // Cantilevered shop canopy with red brand fascia around all 4 sides & under-canopy strip light.
    use(m, 'plain', 0xf2f1ec, 0.95);
    m.box(0, h + 0.12, 0.4, w + 0.9, 0.24, d + 1.4);
    use(m, 'plain', 0xc41d1d, 0.88);
    m.box(0, h + 0.36, d / 2 + 1.05, w + 0.96, 0.34, 0.12);
    m.box(0, h + 0.36, -d / 2 - 0.25, w + 0.96, 0.34, 0.12);
    m.box(-w / 2 - 0.45, h + 0.36, 0.4, 0.12, 0.34, d + 1.44);
    m.box(w / 2 + 0.45, h + 0.36, 0.4, 0.12, 0.34, d + 1.44);
    use(m, 'lamp', 0xfff4d6);
    m.data = [0, 0.4, 0, 0.9];
    m.color = [1, 0.95, 0.82];
    m.box(0, h - 0.02, d / 2 + 0.55, w * 0.62, 0.07, 0.2);
  });

  // "NİL MARKET" illuminated sign on the shop fascia.
  const mk = k.map();
  mk.at(x, y, z, heading, () => {
    texturedFace(mk, Math.min(w * 0.65, 4.2), 0.62, h + 0.36, d / 2 + 1.14, atlas.uv('market'), 0.78, false);
  });
  k.plain();

  // Beverage/ice chiller and LPG cylinder rack beside the shop.
  const ice = loc(w / 2 + 0.65, d / 2 - 0.25);
  if (safeGround(world, ice[0], ice[1], 0.5)) {
    const iy = GROUND(world, ice[0], ice[1]);
    use(m, 'plain', 0xf0eee6, 0.88);
    m.at(ice[0], iy, ice[1], heading, () => {
      m.box(0, 0.5, 0, 1.05, 1.0, 0.62);
      use(m, 'glass', 0x5c8498, 0.9);
      m.box(0, 0.55, 0.32, 0.86, 0.72, 0.04);
    });
    world.solid.addPost(ice[0], ice[1], 0.55, iy - 0.5, iy + 1.0, 'icebox');
  }
  const cyl = loc(-w / 2 - 0.55, 0);
  if (safeGround(world, cyl[0], cyl[1], 0.5)) {
    const cy = GROUND(world, cyl[0], cyl[1]);
    for (let q = -1; q <= 1; q++) {
      const c = loc(-w / 2 - 0.55, q * 0.42);
      use(m, 'plain', 0xd6481c, 0.85);
      m.tube(c[0], cy, c[1], 0.16, 0.16, 1.1, 8, true);
    }
    world.solid.addPost(cyl[0], cyl[1], 0.45, cy - 0.5, cy + 1.15, 'cylinders');
  }

  // Shop perimeter collision (leaving front doorway open).
  const pA = loc(-w / 2, -d / 2), pB = loc(w / 2, -d / 2);
  const pC = loc(w / 2, d / 2), pD = loc(-w / 2, d / 2);
  const seg = (a, b) => world.solid.addSeg(a[0], a[1], b[0], b[1], y - 0.5, y + h, 'fuel-shop');
  seg(pA, pB); seg(pA, pD); seg(pB, pC);
  seg(pD, loc(-0.72, d / 2)); seg(loc(0.72, d / 2), pC);
  return { x, z, heading };
}

/** Air & water service post (HAVA · SU): concrete pad, digital air cabinet, water tap, coiled hoses, lit gauge. */
function buildAirWaterPost(k, world, atlas, x, z, heading) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  m.at(x, y, z, heading, () => {
    // Raised rounded-end concrete service pad with blue/white safety kerb.
    use(m, 'plain', 0xbfbcb4, 0.94);
    m.box(0, 0.08, 0, 1.5, 0.16, 0.95);
    use(m, 'plain', 0x1b5c96, 0.9);
    m.box(0, 0.09, 0.46, 1.54, 0.18, 0.08);
    // Digital air-compressor cabinet (white body + blue side trim).
    use(m, 'plain', 0xefeee8, 0.94);
    m.box(-0.22, 0.84, 0, 0.54, 1.38, 0.38);
    use(m, 'plain', 0x18548c, 0.88);
    m.box(-0.22, 1.48, 0, 0.58, 0.24, 0.42);
    // Glowing green/amber digital PSI gauge display.
    use(m, 'lamp', 0x7ef0a6);
    m.data = [0, 0.35, 0, 0.9];
    m.color = [0.46, 0.95, 0.65];
    m.box(-0.22, 1.16, 0.2, 0.32, 0.18, 0.03);
    // Black air hose loop hanging on the left hook.
    use(m, 'iron', 0x1e2124, 0.82);
    rod(m, [-0.52, 1.25, 0.04], [-0.62, 0.82, 0.08], 0.02, 0.02, 4);
    rod(m, [-0.62, 0.82, 0.08], [-0.54, 0.45, 0.04], 0.02, 0.02, 4);
    rod(m, [-0.54, 0.45, 0.04], [-0.46, 0.92, 0.06], 0.02, 0.02, 4);
    // Stainless water spigot stand + coiled blue water hose on the right side.
    use(m, 'steel', 0x9aa2a8, 0.88);
    m.tube(0.38, 0.14, 0, 0.045, 0.04, 1.05, 6, true);
    bar(m, [0.38, 1.02, 0], [0.38, 0.98, 0.24], 0.04, 0.04);
    use(m, 'plain', 0x267ec4, 0.88);
    m.tube(0.38, 0.52, 0.12, 0.16, 0.16, 0.1, 10, true);
    // Small overhead sign pole carrying "HAVA · SU".
    use(m, 'steel', 0x6c7378, 0.86);
    m.tube(0.08, 0.14, -0.18, 0.035, 0.035, 2.35, 6, false);
    use(m, 'plain', 0x18548c, 0.88);
    m.box(0.08, 2.25, -0.18, 0.98, 0.44, 0.08);
  });

  const mk = k.map();
  mk.at(x, y, z, heading, () => {
    texturedFace(mk, 0.92, 0.38, 2.25, -0.13, atlas.uv('airwater'), 0.72, false);
    // Back face too.
    mk.at(0.08, 2.25, -0.23, Math.PI, () => texturedFace(mk, 0.92, 0.38, 0, 0, atlas.uv('airwater'), 0.72, false));
  });
  k.plain();

  world.solid.addPost(x, z, 0.65, y - 0.5, y + 2.5, 'air-water');
  return { x, z };
}

function discoverStations(world) {
  const out = [];
  for (const p of world.pois ?? []) {
    if (p[1] !== 'amenity=fuel') continue;
    const x = p[2], z = p[3];
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 40)) continue;
    out.push({ id: FALLBACK_STATIONS.find((q) => Math.hypot(q.x - x, q.z - z) < 60)?.id, x, z });
  }
  for (const fb of FALLBACK_STATIONS) {
    if (!out.some((q) => Math.hypot(q.x - fb.x, q.z - fb.z) < 40)) out.push({ ...fb });
  }
  // Stable order: north first, south second (matches canopy.js / places.js).
  out.sort((a, b) => a.z - b.z);
  return out;
}

let activeAtlas = null;
let dayUnsub = null;

export function updateFuelPrices(date) {
  activeAtlas?.paint(date ?? G.sky?.date ?? G.state?.date);
}

export function buildFuel(world, mats, parent, rng = seeded(2025)) {
  const atlas = makeFuelAtlas();
  activeAtlas = atlas;
  if (dayUnsub) { try { dayUnsub(); } catch {} }
  if (typeof G.on === 'function') {
    dayUnsub = G.on('day', () => atlas.paint(G.sky?.date ?? G.state?.date));
  }

  const stations = discoverStations(world);
  const fuelMats = { ...mats, lmMap: atlas.mat };
  world.fuel = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const findB = (world.buildings ?? []).find((q) => q.style === 'canopy' && Math.hypot(q.x - st.x, q.z - st.z) < 22);
    const road = world.nearestRoad(st.x, st.z, (r) => r.cls !== 'service' && !r.tunnel) ?? world.nearestRoad(st.x, st.z);

    let cx = st.x, cz = st.z, heading, w = 16.4, d = 11.2, yRoof;
    if (findB) {
      const fr0 = frameOf(findB.pts);
      cx = findB.x;
      cz = findB.z;
      heading = fr0.heading;
      w = clamp(fr0.halfL * 2 * 0.94, 13.0, 18.0);
      d = clamp(fr0.halfW * 2 * 0.92, 9.6, 14.0);
      // Sample highest terrain under canopy footprint for safe 5.2m vehicle clearance.
      let maxT = world.terrain(cx, cz);
      for (const sx of [-w / 2, w / 2]) for (const sz of [-d / 2, d / 2]) {
        const px = cx + Math.cos(heading) * sx + Math.sin(heading) * sz;
        const pz = cz - Math.sin(heading) * sx + Math.cos(heading) * sz;
        maxT = Math.max(maxT, world.terrain(px, pz));
      }
      yRoof = Math.max(findB.top, maxT + 5.15);
    } else {
      heading = road ? Math.atan2(road.tx, road.tz) : 0;
      const g = world.terrain(cx, cz);
      yRoof = g + 5.25;
    }

    const fr = stationFrame(cx, cz, heading);
    const k = new Kit(st.id || `fuel_${i}`);

    // Direction from station centre toward the nearest road (for pylon & shop placement).
    const rdx = road ? road.x - cx : Math.sin(heading);
    const rdz = road ? road.z - cz : Math.cos(heading);
    const rL = Math.hypot(rdx, rdz) || 1;
    const rx = rdx / rL, rz = rdz / rL;

    buildForecourtMarkings(k, world, fr, w, d);
    buildCanopy(k, world, atlas, fr, w, d, yRoof);
    const pumps = buildPumpIslands(k, world, atlas, fr, w, d);

    // Price pylon near the road-facing forecourt entrance, standing cleanly clear of the canopy roof overhang.
    const pylonDist = Math.max(w, d) * 0.76 + 1.5;
    const pylonTargetX = cx + rx * pylonDist - rz * 7.5;
    const pylonTargetZ = cz + rz * pylonDist + rx * 7.5;
    const pylonSpot = findSpot(world, pylonTargetX, pylonTargetZ, 16, (x, z) => (
      freeWalk(world, x, z, 1.3) && safeGround(world, x, z, 1.3) &&
      Math.hypot(x - cx, z - cz) > Math.max(w, d) * 0.64
    ), 1.4) ?? findSpot(world, cx + rx * 10, cz + rz * 10, 18, (x, z) => safeGround(world, x, z, 1.1), 1.4) ?? { x: cx + 11, z: cz + 8 };
    const pylonHeading = Math.atan2(rx, rz) + Math.PI / 2;
    const pylon = buildPricePylon(k, world, atlas, pylonSpot.x, pylonSpot.z, pylonHeading);

    // Shop front behind the canopy (opposite the road), facing the pumps.
    const shopW = findB ? 5.8 : 6.8;
    const shopD = findB ? 3.2 : 3.8;
    const shopDist = Math.max(w, d) * 0.55 + shopD * 0.6 + 1.8;
    const shopTargetX = cx - rx * shopDist;
    const shopTargetZ = cz - rz * shopDist;
    const shopOk = (x, z, rPad) => {
      if (!freeWalk(world, x, z, rPad) || !safeGround(world, x, z, rPad)) return false;
      const sh = Math.atan2(cx - x, cz - z);
      const cs = Math.cos(sh), sn = Math.sin(sh);
      for (const [lx, lz] of [
        [-shopW / 2 - 0.8, -shopD / 2 - 0.6], [shopW / 2 + 0.8, -shopD / 2 - 0.6],
        [shopW / 2 + 0.8, shopD / 2 + 1.1], [-shopW / 2 - 0.8, shopD / 2 + 1.1],
      ]) {
        const qx = x + cs * lx + sn * lz, qz = z - sn * lx + cs * lz;
        if (!safeGround(world, qx, qz, 0.35)) return false;
      }
      return Math.hypot(x - cx, z - cz) > Math.min(w, d) * 0.58 && Math.hypot(x - pylon.x, z - pylon.z) > 6.5;
    };
    const shopSpot = findSpot(world, shopTargetX, shopTargetZ, 22, (x, z) => shopOk(x, z, 2.6), 1.6)
      ?? findSpot(world, cx - rx * 11, cz - rz * 11, 24, (x, z) => shopOk(x, z, 1.8), 1.6)
      ?? { x: shopTargetX, z: shopTargetZ };
    const shopHeading = Math.atan2(cx - shopSpot.x, cz - shopSpot.z);
    const shop = buildShopFront(k, world, atlas, shopSpot.x, shopSpot.z, shopHeading, shopW, shopD);

    // Air & water post on the opposite side of the forecourt from the price pylon.
    const awTargetX = cx + rx * (Math.max(w, d) * 0.52) + rz * 6.5;
    const awTargetZ = cz + rz * (Math.max(w, d) * 0.52) - rx * 6.5;
    const awSpot = findSpot(world, awTargetX, awTargetZ, 16, (x, z) => (
      freeWalk(world, x, z, 1.3) && safeGround(world, x, z, 1.3) &&
      Math.hypot(x - cx, z - cz) > Math.min(w, d) * 0.56 &&
      Math.hypot(x - pylon.x, z - pylon.z) > 5.0 &&
      Math.hypot(x - shop.x, z - shop.z) > 4.5
    ), 1.4) ?? { x: cx - rz * 9.5, z: cz + rx * 9.5 };
    const awHeading = Math.atan2(cx - awSpot.x, cz - awSpot.z);
    const airWater = buildAirWaterPost(k, world, atlas, awSpot.x, awSpot.z, awHeading);

    const flushed = k.flush(parent, fuelMats, { range: 470 });
    // Keep price pylon and dispenser displays synced with G.sky.date automatically on any date jump.
    for (const child of flushed.children) {
      if (child.material === atlas.mat) {
        child.onBeforeRender = () => atlas.syncDate();
      }
    }
    world.fuel.push({
      id: st.id, x: cx, z: cz, heading, pumps, pylon, shop, airWater,
    });
  }
  return world.fuel;
}
