/** Village life, rural structures, muhtarlıks, hilltop water tank & mast, signs, fields and soft night lighting for Çalı, Yaylacık, Demirci and Üçevler. */
import * as THREE from '../../vendor/three.module.min.js';
import { seeded } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import { propMaterial } from '../../gfx/props.js';
import { inCity } from '../bounds.js';
import { SURF } from '../data.js';
import { use, rod, bar, quadOut, triOut, dome, findSpot, freeWalk, solidBlocked, insideBuilding, paintLampGlow } from './kit.js';
import { GOODS, crate } from '../stall.js';
import { GROUND, offRoad, addSignQuad, flushParts, parkBench } from './east.js';
import { doorShopClear } from './west.js';

/** Fast spatial-grid tree clearance (avoids scanning all 40k city trees per probe). */
function fastTreeClear(world, x, z, r = 1.8) {
  const trees = world.trees;
  if (!trees?.length) return true;
  if (!world._treeGrid || world._treeGrid.n !== trees.length) {
    const cell = 20, grid = new Map();
    for (const t of trees) {
      const k = `${Math.floor(t[0] / cell)}:${Math.floor(t[1] / cell)}`;
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(t);
    }
    world._treeGrid = { cell, grid, n: trees.length };
  }
  const { cell, grid } = world._treeGrid;
  const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
  const span = Math.ceil((r + 1) / cell);
  for (let dx = -span; dx <= span; dx++) {
    for (let dz = -span; dz <= span; dz++) {
      const list = grid.get(`${cx + dx}:${cz + dz}`);
      if (!list) continue;
      for (const t of list) if (Math.hypot(x - t[0], z - t[1]) < r) return false;
    }
  }
  return true;
}

const PEAR = GOODS.indexOf('pear');
const toward = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const local = (x, z, ry, lx, lz) => [x + Math.cos(ry) * lx + Math.sin(ry) * lz, z - Math.sin(ry) * lx + Math.cos(ry) * lz];
const parts = () => ({ m: new Mesher({ extra: true }), s: new Mesher({ extra: true }), g: new Mesher({ extra: true }) });

/* ---------- canvas sign atlas for village boards, muhtarlıks, pear stalls & banner ---------- */

function makeVillageAtlas() {
  const W = 512, H = 128;
  const COLS = 4, ROWS = 4;
  const c = document.createElement('canvas');
  c.width = W * COLS;
  c.height = H * ROWS;
  const g = c.getContext('2d');
  const uv = {};
  const cell = (i, draw) => {
    const x = (i % COLS) * W, y = Math.floor(i / COLS) * H;
    g.save();
    g.beginPath();
    g.rect(x, y, W, H);
    g.clip();
    g.translate(x, y);
    draw(W, H);
    g.restore();
    return [(x + 3) / c.width, 1 - (y + H - 3) / c.height, (W - 6) / c.width, (H - 6) / c.height];
  };
  const stdSign = (key, idx, bg, fg, title, sub = '', border = fg) => {
    uv[key] = cell(idx, () => {
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = border;
      g.lineWidth = 4;
      g.strokeRect(7, 7, W - 14, H - 14);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 46px Arial, sans-serif';
      g.fillText(title, W / 2, H * (sub ? 0.4 : 0.52), W - 36);
      if (sub) {
        g.font = 'bold 24px Arial, sans-serif';
        g.fillText(sub, W / 2, H * 0.77, W - 44);
      }
    });
  };
  const handBoard = (key, idx, line1, line2, price) => {
    uv[key] = cell(idx, () => {
      g.fillStyle = '#c8aa7e';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#b99869';
      for (let y = 14; y < H; y += 26) g.fillRect(0, y, W, 3);
      g.strokeStyle = '#6c4d2d';
      g.lineWidth = 5;
      g.strokeRect(5, 5, W - 10, H - 10);
      g.fillStyle = '#23201b';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 38px Georgia, serif';
      g.fillText(line1, W / 2, 36, W - 32);
      g.fillStyle = '#7e221a';
      g.font = 'bold 42px Georgia, serif';
      g.fillText(price, W / 2, 86, W - 36);
      g.fillStyle = '#3c3428';
      g.font = 'italic 20px Georgia, serif';
      g.fillText(line2, W / 2, 114, W - 36);
    });
  };

  stdSign('sign_cali', 0, '#124c8c', '#ffffff', 'ÇALI', 'NİLÜFER BELEDİYESİ');
  stdSign('sign_yaylacik', 1, '#124c8c', '#ffffff', 'YAYLACIK', 'NİLÜFER BELEDİYESİ');
  stdSign('sign_demirci', 2, '#124c8c', '#ffffff', 'DEMİRCİ', 'NİLÜFER BELEDİYESİ');
  stdSign('sign_ucevler', 3, '#124c8c', '#ffffff', 'ÜÇEVLER', 'NİLÜFER BELEDİYESİ');
  stdSign('muhtar_cali', 4, '#f2eee4', '#163d6e', 'ÇALI MAHALLESİ MUHTARLIĞI', 'T.C. NİLÜFER · BURSA', '#b42025');
  stdSign('muhtar_yay', 5, '#f2eee4', '#163d6e', 'YAYLACIK MAHALLESİ MUHTARLIĞI', 'T.C. NİLÜFER · BURSA', '#b42025');
  stdSign('banner_film', 6, '#8e2220', '#faf1d8', 'ÇALI KÖY FİLMLERİ FESTİVALİ', 'NİLÜFER · AÇIK HAVA GÖSTERİMİ', '#e5c16b');
  stdSign('banner_gures', 7, '#1d5139', '#f7efd6', 'GELENEKSEL ÇALI YAĞLI GÜREŞLERİ', 'ER MEYDANI · NİLÜFER', '#e2c16a');
  handBoard('pear_1', 8, 'TAZE ÇALI ARMUDU', 'bahçeden doğal · deveci', '60 TL / KG');
  handBoard('pear_2', 9, 'KÖY ARMUDU', 'taze toplandı · santa maria', '55 TL / KG');
  handBoard('pear_3', 10, 'DOĞAL KÖY ÜRÜNLERİ', 'armut · ceviz · salça', '50 TL / KG');
  stdSign('su_deposu', 11, '#d9d5cb', '#2a333c', 'SU DEPOSU', 'NİLÜFER · DİKKAT YÜKSEK GERİLİM', '#9b2b24');

  // Notice board cork & pinned flyers (no living persons' names)
  uv.notice = cell(12, () => {
    g.fillStyle = '#9c7d57';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d4c7a';
    g.fillRect(0, 0, W, 28);
    g.fillStyle = '#ffffff';
    g.font = 'bold 18px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('MUHTARLIK DUYURU VE İLAN PANOSU', W / 2, 14, W - 20);
    const papers = [
      [20, 36, 108, 80, '#f5f3ec', 'DUYURU'],
      [142, 38, 104, 76, '#f6efd2', 'SU KESİNTİSİ'],
      [260, 35, 110, 82, '#f2f4f0', 'OTOBÜS SAATİ'],
      [384, 38, 108, 76, '#f7ece5', 'FESTİVAL'],
    ];
    for (const [px, py, pw, ph, bg, hd] of papers) {
      g.fillStyle = bg;
      g.fillRect(px, py, pw, ph);
      g.fillStyle = '#b42922';
      g.fillRect(px + pw / 2 - 4, py + 3, 8, 5);
      g.fillStyle = '#25292d';
      g.font = 'bold 13px Arial, sans-serif';
      g.fillText(hd, px + pw / 2, py + 20, pw - 10);
      g.fillStyle = '#6f7376';
      for (let l = 0; l < 5; l++) g.fillRect(px + 10, py + 32 + l * 9, pw - 20 - (l % 2) * 14, 3);
    }
  });

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { uv, mat: propMaterial({ key: 'village-signs', map }) };
}

/* ---------- strict placement helpers ---------- */

const NO_WALK_SURF = new Set([SURF.asphalt, SURF.service, SURF.rail, SURF.building]);
const RURAL_SURF = new Set([SURF.yard, SURF.lawn, SURF.crop, SURF.soil]);
const OPEN_VILLAGE_SURF = new Set([SURF.yard, SURF.lawn, SURF.paved, SURF.apron, SURF.concrete]);

/** Check a full footprint box [hx, hz] around (x, z) rotated by ry: never on roads, buildings, sidewalks (unless allowWalk), or near doors/shops. */
function footprintClear(world, x, z, ry, hx, hz, {
  allowWalk = false,
  allowedSurfs = null,
  treePad = 1.6,
  doorPad = 2.0,
  solidPad = 0.5,
  taken = null,
  minGap = 4.5,
} = {}) {
  const rad = Math.hypot(hx, hz);
  if (!inCity(x, z, rad + 3)) return false;
  if (taken && taken.some(([ux, uz, ur]) => Math.hypot(ux - x, uz - z) < Math.max(minGap, ur + rad + 0.8))) return false;
  if (!doorShopClear(world, x, z, rad + doorPad)) return false;
  if (treePad > 0 && !fastTreeClear(world, x, z, rad + treePad)) return false;
  const samples = [
    [0, 0], [-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz],
    [0, -hz], [0, hz], [-hx, 0], [hx, 0],
    [-hx - 0.6, 0], [hx + 0.6, 0], [0, -hz - 0.6], [0, hz + 0.6],
  ];
  for (const [lx, lz] of samples) {
    const [px, pz] = local(x, z, ry, lx, lz);
    if (!inCity(px, pz, 2)) return false;
    const s = world.surface(px, pz);
    if (NO_WALK_SURF.has(s)) return false;
    if (!allowWalk && s === SURF.walk) return false;
    if (allowedSurfs && Math.abs(lx) <= hx && Math.abs(lz) <= hz && !allowedSurfs.has(s)) return false;
    if (insideBuilding(world, px, pz)) return false;
    if (solidBlocked(world, px, pz, world.terrain(px, pz), solidPad)) return false;
  }
  return true;
}

/** Lowest ground under an oriented rectangle so plinths and legs always reach solidly into hillsides. */
function groundSpan(world, x, z, ry, hx, hz) {
  let hi = -1e9, lo = 1e9;
  for (const lx of [-hx, 0, hx]) {
    for (const lz of [-hz, 0, hz]) {
      const [px, pz] = local(x, z, ry, lx, lz);
      const h = GROUND(world, px, pz);
      if (h > hi) hi = h;
      if (h < lo) lo = h;
    }
  }
  return { y: hi, low: lo, slope: hi - lo };
}

/** Add collision perimeter of a local rectangle. */
function addRectSolid(world, x, z, ry, hx, hz, y0, y1, tag) {
  const c = [
    local(x, z, ry, -hx, -hz), local(x, z, ry, hx, -hz),
    local(x, z, ry, hx, hz), local(x, z, ry, -hx, hz),
  ];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    world.solid.addSeg(a[0], a[1], b[0], b[1], y0, y1, tag);
  }
}

/** Board on two steel posts, readable from both sides. */
function signBoard(world, { m, s }, uv, x, z, ry, w, h, lift = 1.9, post = 0x6c7478) {
  const { y, low } = groundSpan(world, x, z, ry, w / 2, 0.2);
  const bot = low - y - 0.5;
  m.at(x, y, z, ry, () => {
    use(m, 'steel', post);
    for (const e of [-1, 1]) m.tube(e * (w / 2 - 0.16), bot, 0, 0.055, 0.055, lift + h - bot, 6);
    use(m, 'plain', 0x353b3f);
    m.box(0, lift + h / 2, 0, w, h, 0.08);
  });
  s.at(x, y, z, ry, () => addSignQuad(s, w - 0.06, h - 0.06, lift + h / 2, 0.05, uv, 0.25, true));
  for (const e of [-1, 1]) {
    const [px, pz] = local(x, z, ry, e * (w / 2 - 0.16), 0);
    world.solid.addPost(px, pz, 0.09, low - 0.4, y + lift + h, 'village-sign');
  }
}

/** Find a clean road verge spot (never on asphalt, never blocking a narrow pavement or door/shop). */
function vergeSpot(world, x, z, reach = 70) {
  const r = world.nearestRoad(x, z, (e) => !['service', 'track'].includes(e.cls) && !e.bridge && !e.tunnel);
  if (!r || Math.hypot(r.x - x, r.z - z) > reach) return null;
  for (let along = 0; along <= 44; along += 4) {
    for (const side of [1, -1]) {
      for (let off = r.road.width / 2 + 2.2; off <= r.road.width / 2 + 9.5; off += 1.1) {
        const px = r.x + r.tx * along - r.tz * off * side;
        const pz = r.z + r.tz * along + r.tx * off * side;
        const ry = Math.atan2(r.tx, r.tz);
        if (footprintClear(world, px, pz, ry, 1.4, 0.4, { allowWalk: false, treePad: 1.5, doorPad: 2.2, solidPad: 0.6 })) {
          return { x: px, z: pz, ry };
        }
      }
    }
  }
  return null;
}

/* ---------- 1. Hilltop water tank & telecom mast (-3340, 6139) ---------- */

function buildHillTankMast(world, k, uv, out) {
  const { m, s } = k;
  // Red-and-white lattice telecom relay mast at (-3340, 6139)
  const [mx, mz] = [-3340, 6139];
  const mSpan = groundSpan(world, mx, mz, 0, 2.2, 2.2);
  const my = mSpan.y, mFoot = mSpan.low - my - 0.6;
  const H = 26;
  m.at(mx, my, mz, 0.25, () => {
    use(m, 'plain', 0xa6a196);
    m.box(0, (0.35 + mFoot) / 2, 0, 4.4, 0.35 - mFoot, 4.4, '-y');
    const tiers = 6;
    const leg = (h) => 1.55 - (1.05 * h) / H;
    const ring = (h) => {
      const w = leg(h);
      return [[-w, h, -w], [w, h, -w], [w, h, w], [-w, h, w]];
    };
    for (let t = 0; t < tiers; t++) {
      const y0 = 0.35 + ((H - 0.35) * t) / tiers;
      const y1 = 0.35 + ((H - 0.35) * (t + 1)) / tiers;
      const c0 = ring(y0), c1 = ring(y1);
      use(m, 'steel', t % 2 === 0 ? 0xa9342c : 0xe4e0d6, 0.96);
      for (let q = 0; q < 4; q++) {
        const r = (q + 1) % 4;
        bar(m, c0[q], c1[q], 0.12, 0.12);
        bar(m, c1[q], c1[r], 0.08, 0.08);
        bar(m, c0[q], c1[r], 0.055, 0.055);
      }
    }
    // Service platforms with open safety handrails & antenna arrays at 18 m and 23.5 m
    use(m, 'steel', 0x7b8286);
    for (const py of [18, 23.5]) {
      const w = leg(py) + 0.45;
      m.box(0, py, 0, w * 2, 0.08, w * 2);
      for (const sx of [-w, w]) for (const sz of [-w, w]) m.box(sx, py + 0.52, sz, 0.05, 1.0, 0.05);
      for (const rh of [0.52, 1.0]) {
        for (const side of [-1, 1]) {
          m.box(side * w, py + rh, 0, 0.04, 0.04, w * 2);
          m.box(0, py + rh, side * w, w * 2, 0.04, 0.04);
        }
      }
    }
    // Sector panel antennas + microwave drum dish
    use(m, 'plain', 0xe5e3dc);
    for (let q = 0; q < 3; q++) {
      const a = (q / 3) * Math.PI * 2 + 0.4;
      m.at(Math.sin(a) * 1.15, 24.4, Math.cos(a) * 1.15, a, () => m.box(0, 0, 0, 0.28, 1.85, 0.14));
    }
    m.at(0.95, 19.2, 0.4, 0.6, () => {
      use(m, 'plain', 0xdcdad2);
      m.tube(0, 0, 0, 0.55, 0.55, 0.24, 10);
    });
    // Lightning spike + glowing red aviation warning beacon
    use(m, 'steel', 0x9aa0a4);
    rod(m, [0, H, 0], [0, H + 2.4, 0], 0.04, 0.015, 5);
    m.data = [0, 0.25, 0, 1.0];
    m.tint(0xff3028);
    m.sphere(0, H + 0.35, 0, 0.22, 8, 5);
    // Equipment cabin beside the mast
    use(m, 'plain', 0xc9c5bc);
    m.box(4.2, (2.5 + mFoot) / 2, 0.8, 3.0, 2.5 - mFoot, 2.3);
    use(m, 'steel', 0x73797d);
    m.box(4.2, 2.56, 0.8, 3.25, 0.14, 2.55);
    use(m, 'iron', 0x454a4e);
    m.box(4.2, 1.15, 1.98, 0.92, 2.0, 0.06);
  });
  addRectSolid(world, mx, mz, 0.25, 2.2, 2.2, mSpan.low - 0.5, my + 8, 'mast');
  addRectSolid(world, ...local(mx, mz, 0.25, 4.2, 0.8), 0.25, 1.55, 1.2, mSpan.low - 0.5, my + 2.6, 'mast-cabin');

  // Concrete municipal water reservoir (Su Deposu) on the clearing just west of the mast
  const [tx, tz] = [-3359, 6138];
  const tryAng = -0.22;
  const tSpan = groundSpan(world, tx, tz, tryAng, 4.9, 3.3);
  const ty = tSpan.y, tFoot = tSpan.low - ty - 0.7;
  m.at(tx, ty, tz, tryAng, () => {
    use(m, 'plain', 0xbdb9ae);
    m.box(0, (3.6 + tFoot) / 2, 0, 9.4, 3.6 - tFoot, 6.2);
    use(m, 'plain', 0xa6a197);
    m.box(0, 3.72, 0, 9.8, 0.24, 6.6);
    // Concrete pilasters along long walls
    use(m, 'plain', 0xb2ada2);
    for (const lx of [-3.4, 0, 3.4]) for (const lz of [-3.15, 3.15]) m.box(lx, (3.6 + tFoot) / 2, lz, 0.42, 3.6 - tFoot, 0.24);
    // Roof inspection hatch & curved steel breather pipes
    use(m, 'iron', 0x4c5458);
    m.box(-2.4, 3.98, 0.8, 1.1, 0.34, 1.1);
    for (const vx of [1.2, 2.8]) {
      m.tube(vx, 3.84, -1.2, 0.08, 0.08, 0.85, 6);
      m.box(vx + 0.14, 4.65, -1.2, 0.32, 0.14, 0.14);
    }
    // Steel roof access ladder on north side
    use(m, 'steel', 0x5c6469);
    for (const lx of [-4.2, -3.75]) m.box(lx, 2.0, -3.22, 0.05, 4.0, 0.05);
    for (let ry = 0.4; ry < 3.8; ry += 0.36) m.box(-3.975, ry, -3.22, 0.45, 0.035, 0.035);
    // Small side valve room with steel door
    use(m, 'plain', 0xc9c4b8);
    m.box(5.8, (2.4 + tFoot) / 2, 0.2, 2.4, 2.4 - tFoot, 2.6);
    use(m, 'plain', 0xa29d93);
    m.box(5.8, 2.48, 0.2, 2.65, 0.16, 2.85);
    use(m, 'iron', 0x3b4d5c);
    m.box(5.8, 1.1, -1.12, 0.95, 1.98, 0.06);
  });
  s.at(tx, ty, tz, tryAng, () => addSignQuad(s, 1.8, 0.48, 2.55, -3.14, uv.su_deposu, 0.12, false));
  addRectSolid(world, tx, tz, tryAng, 4.8, 3.2, tSpan.low - 0.5, ty + 3.8, 'water-tank');
  addRectSolid(world, ...local(tx, tz, tryAng, 5.8, 0.2), tryAng, 1.25, 1.35, tSpan.low - 0.5, ty + 2.5, 'valve-room');
  out.hillTankMast = { mast: { x: mx, z: mz, h: H }, tank: { x: tx, z: tz } };
}

/* ---------- 2. Headman's office (Muhtarlık), notice board, festival banner & mosque lighting ---------- */

function buildMuhtarlik(world, { m, s }, uvKey, uv, x, z, ry) {
  const W = 6.2, D = 4.4, H = 3.05;
  const { y, low } = groundSpan(world, x, z, ry, W / 2 + 0.5, D / 2 + 0.8);
  const foot = low - y - 0.6;
  m.at(x, y, z, ry, () => {
    // Stone plinth and steps
    use(m, 'plain', 0xa79f8e);
    m.box(0, (0.38 + foot) / 2, 0.25, W + 0.5, 0.38 - foot, D + 0.9, '-y');
    m.box(0, 0.16, D / 2 + 0.82, 2.1, 0.24, 0.55);
    // Lime-rendered walls
    use(m, 'plain', 0xe6dfd0);
    m.box(0, 0.38 + H / 2, 0, W, H, D);
    // Concrete cornice & wide hipped terracotta roof
    use(m, 'plain', 0xc9c1b2);
    m.box(0, 0.38 + H + 0.08, 0, W + 0.35, 0.16, D + 0.35);
    const rx = W / 2 + 0.55, rz = D / 2 + 0.55, ry0 = 0.38 + H + 0.14, rise = 1.35;
    const rxT = rx - rz * 0.85, rzT = 0.08;
    use(m, 'plain', 0x744031);
    quadOut(m, [-rx, ry0, rz], [rx, ry0, rz], [rxT, ry0 + rise, rzT], [-rxT, ry0 + rise, rzT], 0, 1, 0.4);
    quadOut(m, [rx, ry0, -rz], [-rx, ry0, -rz], [-rxT, ry0 + rise, -rzT], [rxT, ry0 + rise, -rzT], 0, 1, -0.4);
    quadOut(m, [rx, ry0, rz], [rx, ry0, -rz], [rxT, ry0 + rise, -rzT], [rxT, ry0 + rise, rzT], 0.4, 1, 0);
    quadOut(m, [-rx, ry0, -rz], [-rx, ry0, rz], [-rxT, ry0 + rise, rzT], [-rxT, ry0 + rise, -rzT], -0.4, 1, 0);
    // Rows of pantiles, each run up to the hip or the ridge.
    const run = (at, half, top, out, end) => {
      const t = Math.min(1, (half - Math.abs(at)) / (half - top));
      return t < 0.05 ? null : [out + (end - out) * t, ry0 + rise * t + 0.02];
    };
    const rows = (half, top, out, end, put) => {
      const n = Math.floor(half / 0.24);
      for (let k = -n; k <= n; k++) {
        const p = run(k * 0.24, half, top, out, end);
        if (!p) continue;
        use(m, 'plain', [0x8d4f3b, 0x99583f, 0x845040][(k * k + 7) % 3]);
        for (const e of [-1, 1]) bar(m, put(k * 0.24, ry0 + 0.02, out * e), put(k * 0.24, p[1], p[0] * e), 0.13, 0.07);
      }
    };
    rows(rx, rxT, rz, rzT, (u, h, v) => [u, h, v]);
    rows(rz, rzT, rx, rxT, (u, h, v) => [v, h, u]);
    use(m, 'plain', 0x6d382a);
    bar(m, [-rxT, ry0 + rise + 0.04, 0], [rxT, ry0 + rise + 0.04, 0], 0.2, 0.14);
    // Entrance porch awning + glass-panel wooden/aluminum door
    use(m, 'iron', 0x363d42);
    m.box(0, 2.62, D / 2 + 0.55, 2.1, 0.1, 1.1);
    for (const e of [-0.95, 0.95]) m.tube(e, 0.38, D / 2 + 0.95, 0.045, 0.045, 2.24, 6);
    use(m, 'plain', 0x5c3f28);
    m.box(0, 1.44, D / 2 + 0.03, 1.18, 2.1, 0.08, '-z');
    m.data = [0, 0.16, 0.08, 0.95];
    m.tint(0x493e32);
    m.box(0, 1.72, D / 2 + 0.06, 0.78, 1.12, 0.04, '-z');
    // Dark glazed windows by day, warm amber glow by night, with crisp white mullions & iron bars
    const win = (wx, wz, wr) => m.at(wx, 1.65, wz, wr, () => {
      use(m, 'plain', 0xf0ece0);
      m.box(0, 0, 0.03, 1.18, 1.18, 0.06, '-z');
      m.data = [0, 0.16, 0.08, 0.95];
      m.tint(0x493e32);
      m.box(0, 0, 0.05, 0.96, 0.96, 0.04, '-z');
      use(m, 'plain', 0xece8dc);
      m.box(0, 0, 0.075, 0.05, 0.96, 0.02, '-z');
      m.box(0, 0.14, 0.075, 0.96, 0.045, 0.02, '-z');
      use(m, 'iron', 0x2c3032);
      for (let k = -2; k <= 2; k++) m.box(k * 0.22, 0, 0.095, 0.02, 1.0, 0.02);
    });
    win(-1.85, D / 2, 0);
    win(1.85, D / 2, 0);
    win(W / 2, 0, Math.PI / 2);
    win(-W / 2, 0, -Math.PI / 2);
    // Warm porch lamp & wall letterbox
    m.data = [0, 0.3, 0, 1.0];
    m.tint(0xffe1a4);
    m.sphere(0, 2.52, D / 2 + 0.65, 0.11, 8, 5);
    use(m, 'plain', 0x224c85);
    m.box(0.82, 1.55, D / 2 + 0.09, 0.28, 0.38, 0.14);
    // Signboard backing above entrance
    use(m, 'plain', 0x2a3138);
    m.box(0, 3.08, D / 2 + 0.08, 3.9, 0.68, 0.08);
  });
  s.at(x, y, z, ry, () => addSignQuad(s, 3.8, 0.6, 3.08, D / 2 + 0.13, uv[uvKey], 0.22, false));
  paintLampGlow(world, x, z, 14, 0.24, [1, 0.72, 0.35]);
  addRectSolid(world, x, z, ry, W / 2 + 0.15, D / 2 + 0.15, low - 0.5, y + H + 1.5, 'muhtarlik');
  return { x, z, heading: ry, kind: uvKey };
}

function buildNoticeBoard(world, { m, s }, uv, x, z, ry) {
  const { y, low } = groundSpan(world, x, z, ry, 1.15, 0.28);
  const foot = low - y - 0.45;
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0x5c422c);
    for (const e of [-1.02, 1.02]) m.box(e, (2.25 + foot) / 2, 0, 0.11, 2.25 - foot, 0.11);
    m.box(0, 1.52, 0, 2.1, 1.1, 0.14);
    // Pitched wooden rain hood
    use(m, 'plain', 0x744031);
    m.box(0, 2.2, 0.04, 2.35, 0.12, 0.48);
    // Soft night strip light under hood
    m.data = [0, 0.3, 0, 0.8];
    m.tint(0xffe5b0);
    m.box(0, 2.1, 0.14, 1.2, 0.04, 0.04);
  });
  s.at(x, y, z, ry, () => addSignQuad(s, 1.92, 0.94, 1.52, 0.08, uv.notice, 0.32, true));
  for (const e of [-1.02, 1.02]) world.solid.addPost(...local(x, z, ry, e, 0), 0.1, low - 0.3, y + 2.25, 'notice-board');
  return { x, z, heading: ry };
}

function buildFestivalBanner(world, { m, s }, uvKey, uv, x, z, ry, span = 6.4) {
  const { y, low } = groundSpan(world, x, z, ry, span / 2 + 0.2, 0.3);
  const foot = low - y - 0.5;
  m.at(x, y, z, ry, () => {
    use(m, 'steel', 0x454c52);
    for (const e of [-span / 2, span / 2]) m.tube(e, foot, 0, 0.07, 0.06, 5.2 - foot, 6);
    use(m, 'iron', 0x2c3033);
    for (const h of [3.75, 4.95]) bar(m, [-span / 2, h, 0], [span / 2, h, 0], 0.03, 0.03);
    use(m, 'plain', 0x6b1d1b);
    m.box(0, 4.35, 0, span - 0.5, 1.12, 0.04);
  });
  s.at(x, y, z, ry, () => addSignQuad(s, span - 0.56, 1.04, 4.35, 0.03, uv[uvKey], 0.38, true));
  for (const e of [-span / 2, span / 2]) world.solid.addPost(...local(x, z, ry, e, 0), 0.12, low - 0.4, y + 5.2, 'banner-post');
  return { x, z, heading: ry, key: uvKey };
}

/** Soft warm courtyard lantern + low architectural mosque uplight. */
function buildMosqueLighting(world, m, mx, mz, taken) {
  const placed = [];
  // Warm architectural wash into the lamp map around the mosque building and courtyard
  paintLampGlow(world, mx, mz, 25, 0.32, [1, 0.72, 0.36]);
  for (let i = 0; i < 8 && placed.length < 4; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.35;
    const tx = mx + Math.sin(a) * 16.5, tz = mz + Math.cos(a) * 16.5;
    const sp = findSpot(world, tx, tz, 9, (px, pz) =>
      footprintClear(world, px, pz, 0, 0.55, 0.55, { allowWalk: true, treePad: 1.4, doorPad: 1.8, taken, minGap: 6 }), 1.5);
    if (!sp) continue;
    const y = GROUND(world, sp.x, sp.z);
    m.at(sp.x, y, sp.z, toward(sp.x, sp.z, mx, mz), () => {
      // Stone plinth + cast-iron Ottoman-style courtyard lantern
      use(m, 'plain', 0xc9c2b2);
      m.box(0, 0.05, 0, 0.48, 0.85, 0.48);
      use(m, 'iron', 0x292e2e);
      m.tube(0, 0.45, 0, 0.075, 0.05, 3.05, 6);
      m.box(0, 3.56, 0, 0.42, 0.06, 0.42);
      m.box(0, 3.92, 0, 0.46, 0.08, 0.46);
      m.tube(0, 3.96, 0, 0.24, 0.04, 0.22, 6);
      m.data = [0, 0.3, 0, 1.0];
      m.tint(0xffe1a2);
      m.box(0, 3.74, 0, 0.28, 0.32, 0.28);
      // Small angled ground uplight aimed toward the mosque wall
      use(m, 'iron', 0x323638);
      m.box(0, 0.14, 0.42, 0.22, 0.18, 0.24);
      m.data = [0, 0.2, 0, 0.9];
      m.tint(0xffdca0);
      m.box(0, 0.24, 0.44, 0.16, 0.04, 0.16);
    });
    paintLampGlow(world, sp.x, sp.z, 15, 0.28, [1, 0.72, 0.34]);
    world.solid.addPost(sp.x, sp.z, 0.28, y - 0.4, y + 3.6, 'mosque-lamp');
    taken.push([sp.x, sp.z, 1.0]);
    placed.push(sp);
  }
  return placed;
}

/* ---------- 3. Village yard & street life structures ---------- */

/** Rubble-and-render courtyard wall with timber or iron yard gate. */
function buildCourtyardWall(world, m, x, z, ry, len, ironGate, rng) {
  const half = len / 2;
  const { y, low } = groundSpan(world, x, z, ry, half + 0.3, 0.45);
  const foot = low - y - 0.55;
  const gateW = 2.0, wallH = 1.65;
  const sideL = (len - gateW) / 2;
  const renderCol = rng() < 0.5 ? 0xdcd5c5 : 0xcfc6b2;
  m.at(x, y, z, ry, () => {
    for (const sgn of [-1, 1]) {
      const cx = sgn * (gateW / 2 + sideL / 2);
      // Rubble stone lower course + lime-rendered upper wall + terracotta coping tiles
      use(m, 'plain', 0x9b9280);
      m.box(cx, (0.68 + foot) / 2, 0, sideL, 0.68 - foot, 0.34);
      use(m, 'plain', renderCol);
      m.box(cx, 0.68 + (wallH - 0.68) / 2, 0, sideL, wallH - 0.68, 0.3);
      use(m, 'plain', 0x975037);
      m.box(cx, wallH + 0.06, 0, sideL + 0.08, 0.12, 0.4);
      // Gate pier
      const px = sgn * (gateW / 2 + 0.18);
      use(m, 'plain', 0xbab19d);
      m.box(px, (wallH + 0.32 + foot) / 2, 0, 0.42, wallH + 0.32 - foot, 0.44);
      use(m, 'plain', 0x975037);
      m.box(px, wallH + 0.38, 0, 0.52, 0.12, 0.54);
    }
    // Yard gate leaf swung partially inward (open feel, timber planks or dark iron bars)
    if (ironGate) {
      use(m, 'iron', 0x2e3b34);
      for (const sgn of [-1, 1]) {
        const gx = sgn * (gateW / 2 - 0.08);
        m.box(gx, 0.25, -0.45, 0.05, 0.06, 0.92);
        m.box(gx, 1.42, -0.45, 0.05, 0.06, 0.92);
        for (let b = 0; b <= 4; b++) m.box(gx, 0.84, -0.06 - b * 0.2, 0.035, 1.25, 0.035);
      }
    } else {
      use(m, 'plain', 0x6c4c31);
      for (const sgn of [-1, 1]) {
        const gx = sgn * (gateW / 2 - 0.08);
        m.box(gx, 0.85, -0.45, 0.06, 1.45, 0.88);
        use(m, 'iron', 0x2a2d2e);
        m.box(gx, 0.45, -0.45, 0.08, 0.06, 0.82);
        m.box(gx, 1.25, -0.45, 0.08, 0.06, 0.82);
        use(m, 'plain', 0x6c4c31);
      }
    }
  });
  for (const sgn of [-1, 1]) {
    const a = local(x, z, ry, sgn * (gateW / 2 + 0.15), 0);
    const b = local(x, z, ry, sgn * half, 0);
    world.solid.addSeg(a[0], a[1], b[0], b[1], low - 0.5, y + wallH + 0.3, 'courtyard-wall');
  }
  return { x, z, heading: ry, len, ironGate };
}

/** Stacked firewood logs under a rustic corrugated lean-to. */
function buildWoodStack(world, m, x, z, ry) {
  const { y, low } = groundSpan(world, x, z, ry, 1.35, 0.65);
  const foot = low - y - 0.45;
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0x5c4128);
    for (const lx of [-1.25, 1.25]) for (const [lz, h] of [[-0.48, 1.78], [0.48, 1.55]]) m.box(lx, (h + foot) / 2, lz, 0.09, h - foot, 0.09);
    // Corrugated tin shelter roof
    use(m, 'steel', 0x7b7f82);
    quadOut(m, [-1.42, 1.56, 0.64], [1.42, 1.56, 0.64], [1.42, 1.82, -0.64], [-1.42, 1.82, -0.64], 0, 1, 0.2);
    quadOut(m, [1.42, 1.53, 0.64], [-1.42, 1.53, 0.64], [-1.42, 1.79, -0.64], [1.42, 1.79, -0.64], 0, -1, -0.2);
    // Stacked firewood rows (chunky split-log bundles for clean silhouette and lean triangle budget)
    const logCols = [0x826040, 0x6e4e32, 0x92714d, 0x755537];
    for (let r = 0; r < 4; r++) {
      for (let i = 0; i < 4; i++) {
        use(m, 'plain', logCols[(r * 3 + i) % 4]);
        m.box(-0.9 + i * 0.6 + (r % 2) * 0.06, 0.16 + r * 0.28, 0, 0.54, 0.24, 0.82);
      }
    }
  });
  addRectSolid(world, x, z, ry, 1.3, 0.55, low - 0.4, y + 1.6, 'wood-stack');
  return { x, z, heading: ry };
}

/** Open tractor shed or enclosed corrugated barn. */
function buildTractorShed(world, m, x, z, ry, barn = false) {
  const W = barn ? 7.2 : 5.8, D = barn ? 5.0 : 4.2, H0 = 3.1, H1 = 3.65;
  const { y, low } = groundSpan(world, x, z, ry, W / 2 + 0.3, D / 2 + 0.3);
  const foot = low - y - 0.6;
  m.at(x, y, z, ry, () => {
    // Ground concrete/stone apron
    use(m, 'plain', 0x9c9689);
    m.box(0, (0.1 + foot) / 2, 0, W + 0.4, 0.1 - foot, D + 0.4, '-y');
    use(m, 'steel', 0x5c6266);
    for (const lx of [-W / 2 + 0.14, 0, W / 2 - 0.14]) {
      m.box(lx, (H0 + foot) / 2, -D / 2 + 0.14, 0.14, H0 - foot, 0.14);
      if (!barn || lx !== 0) m.box(lx, (H1 + foot) / 2, D / 2 - 0.14, 0.14, H1 - foot, 0.14);
    }
    // Back & side corrugated/stone walls (barn encloses more, tractor shed stays open in front)
    use(m, 'plain', barn ? 0x9d9483 : 0x7b8082);
    m.box(0, H0 / 2, -D / 2 + 0.1, W, H0, 0.18);
    use(m, 'steel', barn ? 0x866146 : 0x80868a);
    for (const sgn of [-1, 1]) m.box(sgn * (W / 2 - 0.08), (H0 + H1) / 4, 0, 0.12, (H0 + H1) / 2, D);
    if (barn) {
      // Front flank walls leaving a wide 3.2 m barn doorway
      const fw = (W - 3.2) / 2;
      for (const sgn of [-1, 1]) m.box(sgn * (1.6 + fw / 2), H1 / 2, D / 2 - 0.1, fw, H1, 0.18);
    }
    // Sloped weathered corrugated galvanized/rusty roof
    use(m, 'steel', barn ? 0x7c573f : 0x7c8387);
    quadOut(m, [-W / 2 - 0.4, H1 + 0.04, D / 2 + 0.45], [W / 2 + 0.4, H1 + 0.04, D / 2 + 0.45], [W / 2 + 0.4, H0 + 0.04, -D / 2 - 0.45], [-W / 2 - 0.4, H0 + 0.04, -D / 2 - 0.45], 0, 1, -0.15);
    use(m, 'plain', 0x5c6062);
    quadOut(m, [W / 2 + 0.4, H1 - 0.02, D / 2 + 0.45], [-W / 2 - 0.4, H1 - 0.02, D / 2 + 0.45], [-W / 2 - 0.4, H0 - 0.02, -D / 2 - 0.45], [W / 2 + 0.4, H0 - 0.02, -D / 2 - 0.45], 0, -1, 0.15);
    // Stored wooden farm trailer / oil drums inside
    use(m, 'plain', 0x6f4f32);
    m.box(-0.9, 0.82, -0.4, 2.2, 0.55, 1.45);
    use(m, 'iron', 0x2b2d2e);
    for (const ex of [-1.4, -0.4]) for (const ez of [-1.1, 0.3]) m.box(ex, 0.34, ez, 0.18, 0.58, 0.58);
    use(m, 'steel', 0x3b5875);
    m.tube(1.8, 0.1, -1.1, 0.28, 0.28, 0.88, 7);
    use(m, 'steel', 0x8b4432);
    m.tube(1.25, 0.1, -1.25, 0.28, 0.28, 0.88, 7);
  });
  addRectSolid(world, x, z, ry, W / 2, D / 2, low - 0.5, y + H1, barn ? 'barn' : 'tractor-shed');
  return { x, z, heading: ry, barn };
}

/** Timber-and-wire chicken coop (Kümes). */
function buildChickenCoop(world, m, x, z, ry) {
  const { y, low } = groundSpan(world, x, z, ry, 1.5, 0.95);
  const foot = low - y - 0.45;
  m.at(x, y, z, ry, () => {
    // Raised timber hen-house box + sloped tin roof
    use(m, 'plain', 0x7d5d3d);
    for (const lx of [-1.35, -0.15, 1.35]) for (const lz of [-0.75, 0.75]) m.box(lx, (1.28 + foot) / 2, lz, 0.07, 1.28 - foot, 0.07);
    m.box(-0.75, 0.78, 0, 1.24, 0.95, 1.45);
    use(m, 'plain', 0x453425);
    m.box(-0.12, 0.55, 0, 0.06, 0.42, 0.34);
    use(m, 'steel', 0x7c624d);
    quadOut(m, [-1.5, 1.38, -0.9], [1.5, 1.38, -0.9], [1.5, 1.2, 0.9], [-1.5, 1.2, 0.9], 0, 1, 0.1);
    quadOut(m, [1.5, 1.35, -0.9], [-1.5, 1.35, -0.9], [-1.5, 1.17, 0.9], [1.5, 1.17, 0.9], 0, -1, -0.1);
    // Wire-run rails + wooden ramp + feed trough
    use(m, 'iron', 0x5c6460);
    for (const h of [0.22, 0.7, 1.15]) {
      m.box(0.6, h, 0.75, 1.5, 0.025, 0.025);
      m.box(0.6, h, -0.75, 1.5, 0.025, 0.025);
      m.box(1.35, h, 0, 0.025, 0.025, 1.5);
    }
    use(m, 'plain', 0x9b7a54);
    bar(m, [-0.1, 0.35, 0], [0.55, 0.04, 0], 0.24, 0.04);
    use(m, 'plain', 0x8f3c2c);
    m.box(0.9, 0.09, 0.3, 0.46, 0.14, 0.16);
  });
  addRectSolid(world, x, z, ry, 1.45, 0.85, low - 0.4, y + 1.35, 'chicken-coop');
  return { x, z, heading: ry };
}

/** Raised vegetable plot (Bostan) with dark soil beds and wooden bean poles (Herek). */
function buildVegPlot(world, m, x, z, ry, rng) {
  const W = 4.6, D = 3.2;
  const { y, low } = groundSpan(world, x, z, ry, W / 2, D / 2);
  const foot = low - y - 0.45;
  m.at(x, y, z, ry, () => {
    // Low timber/earth border + dark tilled soil bed
    use(m, 'plain', 0x5d4632);
    m.box(0, (0.14 + foot) / 2, 0, W + 0.16, 0.14 - foot, D + 0.16, '-y');
    use(m, 'plain', 0x453526);
    m.box(0, 0.16, 0, W - 0.12, 0.08, D - 0.12, '-y');
    // 3 furrow rows: rounded low leafy crops + A-frame bean poles (herek) with organic climbing foliage clusters
    for (let r = -1; r <= 1; r++) {
      const rz = r * 0.92;
      for (let i = -2; i <= 2; i++) {
        const px = i * 0.82 + (rng() - 0.5) * 0.1;
        use(m, 'plain', (i + r) % 2 ? 0x4b5c34 : 0x56693c);
        m.sphere(px, 0.26, rz, 0.23 + rng() * 0.05, 4, 2, 0.7);
      }
      if (r !== 0) {
        // Criss-crossed wooden bean stakes with small climbing vine clusters along the poles
        use(m, 'plain', 0x7e6545);
        for (let i = -2; i <= 2; i++) {
          const px = i * 0.85;
          bar(m, [px, 0.16, rz - 0.24], [px + 0.04, 1.72, rz], 0.036, 0.036);
          bar(m, [px, 0.16, rz + 0.24], [px - 0.04, 1.72, rz], 0.036, 0.036);
          use(m, 'plain', i % 2 ? 0x4d6036 : 0x5b6e3f);
          m.sphere(px + 0.03, 0.72 + (i & 1) * 0.18, rz, 0.15, 4, 2, 1.25);
          m.sphere(px - 0.03, 1.22 - (i & 1) * 0.14, rz, 0.13, 4, 2, 1.2);
          use(m, 'plain', 0x7e6545);
        }
        bar(m, [-1.85, 1.56, rz], [1.85, 1.56, rz], 0.036, 0.036);
      }
    }
  });
  return { x, z, heading: ry };
}

/** Timber grape arbour (Asma Çardağı) over village yards. */
function buildGrapeArbour(world, m, x, z, ry) {
  const W = 4.4, D = 3.4, H = 2.55;
  const { y, low } = groundSpan(world, x, z, ry, W / 2, D / 2);
  const foot = low - y - 0.5;
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0x5e432c);
    for (const lx of [-W / 2, W / 2]) for (const lz of [-D / 2, D / 2]) m.box(lx, (H + foot) / 2, lz, 0.13, H - foot, 0.13);
    for (const lz of [-D / 2, D / 2]) m.box(0, H, lz, W + 0.3, 0.11, 0.11);
    for (let i = -2; i <= 2; i++) m.box(i * (W / 4.4), H + 0.09, 0, 0.08, 0.08, D + 0.45);
    // Climbing vine trunk along corner post
    use(m, 'plain', 0x4f3926);
    rod(m, [-W / 2 + 0.12, 0, -D / 2 + 0.12], [-W / 2 + 0.04, H + 0.08, -D / 2 + 0.04], 0.06, 0.035, 5);
    // Natural muted olive-green vine canopy clusters + dark purple grape bunches underneath
    const leafCols = [0x4b5d34, 0x56683b, 0x41522d];
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -1; iz <= 1; iz += 2) {
        use(m, 'plain', leafCols[(ix + iz + 6) % 3]);
        m.box(ix * 1.4, H + 0.22 + ((ix + iz) % 2) * 0.04, iz * 0.85, 1.48, 0.22, 1.65);
        use(m, 'plain', 0x462d47);
        m.box(ix * 1.32, H - 0.12, iz * 0.78, 0.13, 0.22, 0.13);
      }
    }
  });
  for (const lx of [-W / 2, W / 2]) for (const lz of [-D / 2, D / 2]) {
    world.solid.addPost(...local(x, z, ry, lx, lz), 0.12, low - 0.4, y + H, 'arbour-post');
  }
  return { x, z, heading: ry };
}

/** Old carved limestone trough (Taş Yalak) with standpipe. */
function buildStoneTrough(world, m, x, z, ry) {
  const { y, low } = groundSpan(world, x, z, ry, 1.1, 0.55);
  const foot = low - y - 0.45;
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0xb6ae9c);
    m.box(0, (0.35 + foot) / 2, 0, 2.05, 0.35 - foot, 0.94);
    // Carved stone rim walls around recessed muted water
    m.box(0, 0.56, 0.39, 2.05, 0.42, 0.16);
    m.box(0, 0.56, -0.39, 2.05, 0.42, 0.16);
    for (const sgn of [-1, 1]) m.box(sgn * 0.94, 0.56, 0, 0.18, 0.42, 0.64);
    use(m, 'gloss', 0x3b585c);
    m.box(0, 0.65, 0, 1.72, 0.04, 0.62, '-y');
    // Iron standpipe & tap
    use(m, 'iron', 0x454a4d);
    m.tube(-1.18, foot, 0, 0.04, 0.035, 1.18 - foot, 6);
    bar(m, [-1.18, 1.1, 0], [-0.82, 1.06, 0], 0.035, 0.035);
  });
  addRectSolid(world, x, z, ry, 1.08, 0.48, low - 0.4, y + 0.85, 'stone-trough');
  return { x, z, heading: ry };
}

/** Communal domed village bread oven (Köy Fırını / Taş Fırın) with glowing hearth at night. */
function buildBakeryOven(world, m, x, z, ry) {
  const { y, low } = groundSpan(world, x, z, ry, 1.85, 1.65);
  const foot = low - y - 0.55;
  m.at(x, y, z, ry, () => {
    // Timber-and-tin rain shelter over the oven
    use(m, 'plain', 0x5c412a);
    for (const lx of [-1.7, 1.7]) for (const [lz, h] of [[-1.5, 2.65], [1.5, 2.95]]) m.box(lx, (h + foot) / 2, lz, 0.12, h - foot, 0.12);
    use(m, 'plain', 0x944d35);
    quadOut(m, [-1.95, 2.98, 1.75], [1.95, 2.98, 1.75], [1.95, 2.68, -1.75], [-1.95, 2.68, -1.75], 0, 1, -0.1);
    use(m, 'plain', 0x624936);
    quadOut(m, [1.95, 2.94, 1.75], [-1.95, 2.94, 1.75], [-1.95, 2.64, -1.75], [1.95, 2.64, -1.75], 0, -1, 0.1);
    // Stone hearth plinth with firewood niche underneath
    use(m, 'plain', 0xb3a995);
    m.box(0, (0.92 + foot) / 2, -0.15, 2.45, 0.92 - foot, 2.25);
    use(m, 'plain', 0x3a3228);
    m.box(0, 0.42, 0.98, 1.15, 0.65, 0.08);
    use(m, 'plain', 0x7b5839);
    for (let i = -2; i <= 2; i++) m.tube(i * 0.18, 0.14, 0.96, 0.07, 0.07, 0.25, 5);
    // Whitewashed lime-and-brick dome + brick hearth arch + glowing ember interior
    use(m, 'plain', 0xe2dac8);
    dome(m, 0, 0.92, -0.15, 1.05, 1.05, 8, 4, 0.12);
    use(m, 'plain', 0x9c4c34);
    m.box(0, 1.32, 0.78, 0.88, 0.72, 0.45);
    // Glowing wood embers inside oven mouth at dusk & night
    m.data = [0, 0.4, 0, 0.95];
    m.tint(0xe8721e);
    m.box(0, 1.24, 1.01, 0.56, 0.46, 0.04);
    // Brick flue chimney rising through shelter roof
    use(m, 'plain', 0x9c4c34);
    m.box(0, 2.55, 0.66, 0.4, 1.85, 0.4);
    use(m, 'plain', 0xc8bfb0);
    m.box(0, 3.5, 0.66, 0.52, 0.09, 0.52);
    // Wooden bread peel (fırın küreği) leaning on the side
    use(m, 'plain', 0x8d673e);
    bar(m, [1.28, 0.05, 0.65], [1.02, 1.85, 0.15], 0.045, 0.045);
    m.box(1.02, 1.9, 0.14, 0.34, 0.38, 0.04);
  });
  paintLampGlow(world, x, z, 11, 0.36, [1, 0.55, 0.18]);
  addRectSolid(world, x, z, ry, 1.65, 1.45, low - 0.5, y + 2.8, 'bakery-oven');
  return { x, z, heading: ry };
}

/** Courtyard satellite dish post aimed south-east (Türksat). */
function buildSatDish(world, m, x, z) {
  const y = GROUND(world, x, z);
  const ry = 2.35; // SE
  m.at(x, y, z, ry, () => {
    use(m, 'steel', 0x7d8488);
    m.tube(0, -0.35, 0, 0.04, 0.035, 1.85, 6);
    use(m, 'plain', 0xd6d5cf);
    m.at(0, 1.55, 0.16, 0, () => {
      m.box(0, 0, 0, 0.78, 0.84, 0.08);
      use(m, 'iron', 0x454a4d);
      bar(m, [0, -0.24, 0.04], [0, -0.06, 0.42], 0.025, 0.025);
      m.box(0, -0.04, 0.43, 0.07, 0.09, 0.08);
    });
  });
  world.solid.addPost(x, z, 0.12, y - 0.3, y + 1.9, 'sat-dish');
  return { x, z };
}

/** Yard washing line on twin T-posts with muted everyday laundry. */
function buildWashingLine(world, m, x, z, ry, rng) {
  const span = 3.8;
  const { y, low } = groundSpan(world, x, z, ry, span / 2 + 0.15, 0.35);
  const foot = low - y - 0.4;
  const clothCols = [0xe8e4da, 0x62778f, 0x9e5347, 0x5c6b52, 0xcab993, 0x464e5a];
  m.at(x, y, z, ry, () => {
    use(m, 'iron', 0x4e5456);
    for (const sgn of [-1, 1]) {
      m.tube(sgn * span / 2, foot, 0, 0.035, 0.035, 2.02 - foot, 5);
      m.box(sgn * span / 2, 1.98, 0, 0.05, 0.05, 0.52);
    }
    for (const lz of [-0.2, 0.2]) bar(m, [-span / 2, 1.96, lz], [span / 2, 1.96, lz], 0.012, 0.012);
    for (let i = 0; i < 6; i++) {
      const lx = -1.45 + i * 0.58;
      const lz = i % 2 ? 0.2 : -0.2;
      const w = 0.34 + rng() * 0.16, h = 0.48 + rng() * 0.28;
      use(m, 'plain', clothCols[Math.floor(rng() * clothCols.length)]);
      m.box(lx, 1.95 - h / 2, lz, w, h, 0.025);
    }
  });
  for (const sgn of [-1, 1]) world.solid.addPost(...local(x, z, ry, sgn * span / 2, 0), 0.08, low - 0.3, y + 2.0, 'wash-post');
  return { x, z, heading: ry };
}

/** Roadside pear stand with stacked plastic crates of Bursa pears and hand-written price board. */
function buildPearStall(world, { m, s, g }, uvKey, uv, x, z, ry) {
  const { y, low } = groundSpan(world, x, z, ry, 1.75, 0.95);
  const foot = low - y - 0.45;
  const crateCols = [0x2b4f8c, 0x2f6f4a, 0xb8892e, 0x9c2f27];
  m.at(x, y, z, ry, () => {
    // Low timber pallet deck
    use(m, 'plain', 0x8a6d4b);
    m.box(-0.2, (0.14 + foot) / 2, 0, 2.55, 0.14 - foot, 1.15, '-y');
    // Rustic shade canopy poles & double-sided weathered striped awning with front valance
    use(m, 'plain', 0x5c422c);
    for (const lx of [-1.42, 1.02]) for (const [lz, h] of [[-0.52, 2.25], [0.52, 2.05]]) m.box(lx, (h + foot) / 2, lz, 0.075, h - foot, 0.075);
    use(m, 'plain', 0xd9d2c0);
    quadOut(m, [-1.58, 2.08, 0.72], [1.18, 2.08, 0.72], [1.18, 2.28, -0.72], [-1.58, 2.28, -0.72], 0, 1, 0.1);
    quadOut(m, [1.18, 2.05, 0.72], [-1.58, 2.05, 0.72], [-1.58, 2.25, -0.72], [1.18, 2.25, -0.72], 0, -1, -0.1);
    m.box(-0.2, 1.96, 0.72, 2.76, 0.22, 0.03);
    use(m, 'plain', 0x3c5d45);
    for (const sx of [-1.1, 0.7]) {
      quadOut(m, [sx - 0.48, 2.09, 0.72], [sx + 0.48, 2.09, 0.72], [sx + 0.48, 2.29, -0.72], [sx - 0.48, 2.29, -0.72], 0, 1, 0.1);
      m.box(sx, 1.96, 0.735, 0.92, 0.22, 0.025);
    }
    // Hand-written plywood price board on sturdy stake beside the crates
    use(m, 'plain', 0x6c4d2d);
    m.box(1.68, (1.28 + foot) / 2, 0.1, 0.07, 1.28 - foot, 0.07);
    m.box(1.68, 1.15, 0.1, 0.98, 0.58, 0.05);
  });
  s.at(x, y, z, ry, () => s.at(1.68, 0, 0.1, 0, () => addSignQuad(s, 0.92, 0.52, 1.15, 0.036, uv[uvKey], 0.12, true)));
  // Stacked crates full of Bursa pears, two of them on their fellows
  g.at(x, y, z, ry, () => {
    for (let c = 0; c < 4; c++) {
      const cx = -1.12 + c * 0.61;
      const top = c === 1 || c === 2;
      const o = { w: 0.57, d: 0.4, h: 0.28, s: c * 0.31, t: c * 0.23, wood: c === 3 };
      if (top) crate(g, null, cx, 0.14, 0.02, { ...o, hex: crateCols[(c + 1) % 4] });
      crate(g, PEAR, cx, top ? 0.42 : 0.14, 0.02, { ...o, hex: crateCols[c] });
      crate(g, PEAR, cx, 0.14, 0.44, { ...o, h: 0.2, wood: !o.wood, sides: '-x+x+z', t: (c * 0.4) % 1 });
    }
  });
  addRectSolid(world, x, z, ry, 1.6, 0.65, low - 0.4, y + 1.8, 'pear-stall');
  return { x, z, heading: ry, key: uvKey };
}

/* ---------- 4. Agricultural plain & fields structures ---------- */

/** Arched galvanized poly-tunnel greenhouse (Sera) in the Nilüfer fields. */
function buildGreenhouse(world, m, x, z, ry, len = 18, wide = 6.2) {
  const H = 2.85, halfW = wide / 2, halfL = len / 2;
  const { y, low } = groundSpan(world, x, z, ry, halfW + 0.2, halfL + 0.2);
  const foot = low - y - 0.5;
  const segs = 5;
  const archPt = (k) => {
    const a = (k / segs) * Math.PI;
    return [Math.cos(a) * halfW, 0.55 + Math.sin(a) * (H - 0.55)];
  };
  m.at(x, y, z, ry, () => {
    // Earth beds; the tomatoes on them are planted by greenery.js
    use(m, 'plain', 0x564432);
    for (const bx of [-halfW * 0.55, 0, halfW * 0.55]) m.box(bx, 0.08, 0, 1.15, 0.16, len - 1.2, '-y');
    // Translucent weathered polyethylene tunnel shell (outer & inner faces for clean visibility at open gables)
    use(m, 'plain', 0xdcdad0, 0.96);
    for (let k = 0; k < segs; k++) {
      const [x0, y0] = archPt(k), [x1, y1] = archPt(k + 1);
      const nx = (x0 + x1) / 2, ny = (y0 + y1) / 2 - 0.5;
      quadOut(m, [x0, y0, -halfL], [x0, y0, halfL], [x1, y1, halfL], [x1, y1, -halfL], nx, ny, 0);
      quadOut(m, [x0, y0, halfL], [x0, y0, -halfL], [x1, y1, -halfL], [x1, y1, halfL], -nx, -ny, 0);
    }
    // Side skirting panels down into slope
    for (const sgn of [-1, 1]) {
      const sx = sgn * halfW;
      quadOut(m, [sx, foot, -halfL], [sx, foot, halfL], [sx, 0.55, halfL], [sx, 0.55, -halfL], sgn, 0, 0);
      quadOut(m, [sx, foot, halfL], [sx, foot, -halfL], [sx, 0.55, -halfL], [sx, 0.55, halfL], -sgn, 0, 0);
    }
    // Galvanized pipe arch ribs + ridge purlin + timber end frames
    use(m, 'steel', 0x7e8589);
    for (let zc = -halfL; zc <= halfL + 0.1; zc += len / 4) {
      for (let k = 0; k < segs; k++) {
        const [x0, y0] = archPt(k), [x1, y1] = archPt(k + 1);
        bar(m, [x0, y0, zc], [x1, y1, zc], 0.045, 0.045);
      }
      for (const sgn of [-1, 1]) m.box(sgn * halfW, (0.55 + foot) / 2, zc, 0.055, 0.55 - foot, 0.055);
    }
    bar(m, [0, H + 0.02, -halfL], [0, H + 0.02, halfL], 0.05, 0.05);
    use(m, 'plain', 0x7b5c3d);
    for (const ez of [-halfL, halfL]) {
      for (const ex of [-1.6, 1.6]) m.box(ex, 1.2, ez, 0.09, 2.36, 0.09);
      m.box(0, 2.16, ez, 3.7, 0.09, 0.09);
    }
  });
  // Both gables are open: one can walk in between the rows.
  const wall = (u, w, high) => {
    const [ax, az] = local(x, z, ry, u, -w), [bx, bz] = local(x, z, ry, u, w);
    world.solid.addSeg(ax, az, bx, bz, low - 0.5, y + high, 'greenhouse');
  };
  for (const s of [-1, 1]) wall(s * (halfW - 0.1), halfL, H);
  for (const s of [-1, 0, 1]) wall(s * halfW * 0.55, halfL - 0.9, 1.7);
  return { x, y, z, heading: ry, len, wide };
}

/** Small rendered-brick agricultural irrigation pump house (Pompa Kulübesi). */
function buildPumpHouse(world, m, x, z, ry) {
  const { y, low } = groundSpan(world, x, z, ry, 1.35, 1.35);
  const foot = low - y - 0.55;
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0xd6cfc0);
    m.box(0, (2.25 + foot) / 2, 0, 2.35, 2.25 - foot, 2.35);
    use(m, 'steel', 0x7a6554);
    quadOut(m, [-1.4, 2.38, -1.4], [1.4, 2.38, -1.4], [1.4, 2.16, 1.4], [-1.4, 2.16, 1.4], 0, 1, 0.1);
    quadOut(m, [1.4, 2.35, -1.4], [-1.4, 2.35, -1.4], [-1.4, 2.13, 1.4], [1.4, 2.13, 1.4], 0, -1, -0.1);
    use(m, 'iron', 0x3f4e48);
    m.box(0, 0.98, 1.2, 0.86, 1.88, 0.06);
    // Electric meter box + blue PVC irrigation delivery pipe elbow
    use(m, 'plain', 0xc9cbd0);
    m.box(0.75, 1.38, 1.23, 0.34, 0.44, 0.14);
    use(m, 'plain', 0x2f5f87);
    m.tube(-1.42, foot, 0.2, 0.085, 0.085, 1.15 - foot, 6);
    bar(m, [-1.42, 1.1, 0.2], [-1.12, 1.1, 0.2], 0.15, 0.15);
  });
  addRectSolid(world, x, z, ry, 1.25, 1.25, low - 0.5, y + 2.3, 'pump-house');
  return { x, z, heading: ry };
}

/** Raised concrete irrigation flume channel (Sulama Kanalı / Kanalet). */
function buildIrrigationChannel(world, m, x, z, ry, len = 22) {
  const half = len / 2;
  const segs = Math.max(4, Math.round(len / 4));
  for (let i = 0; i < segs; i++) {
    const t0 = -half + (len * i) / segs, t1 = -half + (len * (i + 1)) / segs;
    const [ax, az] = local(x, z, ry, 0, t0), [bx, bz] = local(x, z, ry, 0, t1);
    const ya = GROUND(world, ax, az), yb = GROUND(world, bx, bz);
    const nx = Math.cos(ry), nz = -Math.sin(ry);
    const w = 0.42, h = 0.46;
    // Concrete U-flume walls and water surface following terrain
    use(m, 'plain', 0xa8a398);
    for (const sgn of [-1, 1]) {
      const ox = nx * w * sgn, oz = nz * w * sgn;
      const ix = nx * (w - 0.1) * sgn, iz = nz * (w - 0.1) * sgn;
      quadOut(m, [ax + ox, ya - 0.25, az + oz], [bx + ox, yb - 0.25, bz + oz], [bx + ox, yb + h, bz + oz], [ax + ox, ya + h, az + oz], nx * sgn, 0, nz * sgn);
      quadOut(m, [ax + ix, ya + h, az + iz], [ax + ox, ya + h, az + oz], [bx + ox, yb + h, bz + oz], [bx + ix, yb + h, bz + iz], 0, 1, 0);
    }
    use(m, 'gloss', 0x3b585c);
    quadOut(m, [ax - nx * 0.32, ya + h - 0.1, az - nz * 0.32], [ax + nx * 0.32, ya + h - 0.1, az + nz * 0.32], [bx + nx * 0.32, yb + h - 0.1, bz + nz * 0.32], [bx - nx * 0.32, yb + h - 0.1, bz - nz * 0.32], 0, 1, 0);
    // Concrete support cradle under each joint
    use(m, 'plain', 0x949087);
    m.at(ax, ya, az, ry, () => m.box(0, -0.1, 0, 0.96, 0.72, 0.24));
  }
  // Simple iron sluice gate at midpoint
  const ym = GROUND(world, x, z);
  m.at(x, ym, z, ry, () => {
    use(m, 'iron', 0x45494a);
    m.box(0, 0.45, 0, 0.72, 0.75, 0.05);
    m.box(0, 0.9, 0, 0.86, 0.06, 0.08);
  });
  return { x, z, heading: ry, len };
}

/** Stacked golden-ochre hay bales (Saman Balyası). */
function buildHayBales(world, m, x, z, ry, round = false) {
  const { y, low } = groundSpan(world, x, z, ry, 2.2, 1.5);
  const foot = low - y - 0.2;
  const cols = [0xc2a35c, 0xb5954f, 0xc9ac67];
  m.at(x, y, z, ry, () => {
    if (round) {
      for (let i = 0; i < 3; i++) {
        use(m, 'plain', cols[i % 3]);
        const bx = (i - 1) * 1.45, bz = (i % 2) * 0.35;
        m.at(bx, 0.62 + foot * 0.35, bz, Math.PI / 2, () => m.tube(0, -0.6, 0, 0.68, 0.68, 1.2, 10));
      }
      use(m, 'plain', cols[0]);
      m.at(0, 1.65 + foot * 0.35, 0.15, Math.PI / 2, () => m.tube(0, -0.6, 0, 0.66, 0.66, 1.2, 10));
    } else {
      for (let r = 0; r < 2; r++) {
        const cnt = r === 0 ? 4 : 2;
        for (let i = 0; i < cnt; i++) {
          use(m, 'plain', cols[(r + i) % 3]);
          m.box((i - (cnt - 1) / 2) * 1.06, 0.28 + r * 0.52 + foot * 0.35, (r % 2) * 0.1, 0.98, 0.52, 0.62);
        }
      }
    }
  });
  addRectSolid(world, x, z, ry, 2.1, 0.9, low - 0.3, y + 1.4, 'hay-bales');
  return { x, z, heading: ry, round };
}

/** Wooden-cross scarecrow (Korkuluk) standing in fields/vegetable plots. */
function buildScarecrow(world, m, x, z, ry) {
  const y = GROUND(world, x, z);
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0x6b5034);
    m.tube(0, -0.35, 0, 0.045, 0.038, 2.25, 5);
    bar(m, [-0.88, 1.52, 0], [0.88, 1.52, 0], 0.055, 0.055);
    // Faded village shirt & sleeves
    use(m, 'plain', 0x6d4a3a);
    m.box(0, 1.32, 0, 0.52, 0.72, 0.24);
    m.box(0, 1.5, 0, 1.48, 0.18, 0.16);
    // Burlap head & straw hat
    use(m, 'plain', 0xc9b48a);
    m.sphere(0, 1.88, 0, 0.18, 7, 5);
    use(m, 'plain', 0xbda15f);
    m.tube(0, 2.0, 0, 0.38, 0.34, 0.04, 8);
    m.tube(0, 2.04, 0, 0.2, 0.16, 0.18, 8);
  });
  world.solid.addPost(x, z, 0.12, y - 0.3, y + 2.1, 'scarecrow');
  return { x, z, heading: ry };
}

/** Rustic farm gate flanking a dirt track — always swung wide open so vehicles & walkers pass freely. */
function buildTrackGate(world, m, x, z, ry, halfW = 2.6) {
  const { y, low } = groundSpan(world, x, z, ry, halfW + 1.5, 1.6);
  const foot = low - y - 0.5;
  m.at(x, y, z, ry, () => {
    for (const sgn of [-1, 1]) {
      const px = sgn * halfW;
      // Stout concrete/timber gatepost + short wing post
      use(m, 'plain', 0x8d877b);
      m.box(px, (1.55 + foot) / 2, 0, 0.22, 1.55 - foot, 0.22);
      m.box(px + sgn * 1.4, (1.35 + foot) / 2, 0, 0.14, 1.35 - foot, 0.14);
      use(m, 'iron', 0x5d6260);
      for (const h of [0.45, 0.85, 1.22]) bar(m, [px, h, 0], [px + sgn * 1.4, h, 0], 0.025, 0.025);
      // Welded pipe gate leaf swung wide open parallel to the track (back along -z)
      use(m, 'iron', 0x4b5c52);
      m.box(px, 0.78, -0.06, 0.05, 1.25, 0.05);
      m.box(px, 0.78, -1.95, 0.05, 1.25, 0.05);
      for (const h of [0.3, 0.78, 1.26]) m.box(px, h, -1.0, 0.045, 0.045, 1.92);
      bar(m, [px, 0.3, -0.08], [px, 1.26, -1.92], 0.035, 0.035);
    }
  });
  for (const sgn of [-1, 1]) world.solid.addPost(...local(x, z, ry, sgn * halfW, 0), 0.18, low - 0.4, y + 1.55, 'track-gate');
  return { x, z, heading: ry };
}

/* ---------- 5. Village population & placement drivers ---------- */

function populateVillage({ world, k, uv, cx, cz, mosque, radius, name, muhtarKey, bannerKey, pearKeys, rng, out }) {
  const { m } = k;
  const taken = [];
  const nearHouses = world.buildings.filter((b) =>
    Math.hypot(b.x - cx, b.z - cz) < radius && ['house', 'apart', 'coop'].includes(b.style) && b.levels <= 3);

  const pickSpot = (tx, tz, reach, hx, hz, opts = {}) => {
    const sp = findSpot(world, tx, tz, reach, (px, pz) => {
      const r = world.nearestRoad(px, pz);
      const ry = opts.ry ?? (r ? toward(px, pz, r.x, r.z) : rng() * Math.PI * 2);
      return footprintClear(world, px, pz, ry, hx, hz, { taken, ...opts });
    }, opts.step ?? 2.2);
    if (!sp) return null;
    const r = world.nearestRoad(sp.x, sp.z);
    const ry = opts.ry ?? (r ? toward(sp.x, sp.z, r.x, r.z) : rng() * Math.PI * 2);
    taken.push([sp.x, sp.z, Math.hypot(hx, hz)]);
    return { x: sp.x, z: sp.z, ry };
  };

  // 1. Headman's office (Muhtarlık) + notice board right beside it (placed on open plaza edge without fences in front)
  const mTarget = name === 'cali' ? [-3392, 5838] : [-4766, 5292];
  const mSpot = pickSpot(mTarget[0], mTarget[1], 45, 3.6, 2.8, { allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.5, doorPad: 2.4, minGap: 6 });
  if (mSpot) {
    out.muhtarliks.push(buildMuhtarlik(world, k, muhtarKey, uv, mSpot.x, mSpot.z, mSpot.ry));
    const nb = pickSpot(...local(mSpot.x, mSpot.z, mSpot.ry, 4.4, 1.4), 12, 1.25, 0.4, { allowWalk: false, allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.2, minGap: 2.5, ry: mSpot.ry });
    if (nb) out.noticeBoards.push(buildNoticeBoard(world, k, uv, nb.x, nb.z, nb.ry));
    const bn = pickSpot(...local(mSpot.x, mSpot.z, mSpot.ry, -4.2, 1.8), 10, 1.0, 0.6, { allowWalk: false, allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.0, minGap: 2.2, ry: mSpot.ry });
    if (bn) parkBench(m, world, bn.x, bn.z, bn.ry);
  }

  // 2. Square notice board & optional festival banner (pedestrian plaza only, never over a road!)
  const sqBoard = pickSpot(cx + 8, cz - 4, 28, 1.25, 0.4, { allowWalk: false, allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.4, minGap: 3.5 });
  if (sqBoard) out.noticeBoards.push(buildNoticeBoard(world, k, uv, sqBoard.x, sqBoard.z, sqBoard.ry));

  if (bannerKey) {
    const bSpot = findSpot(world, cx + 10, cz + 4, 26, (px, pz) =>
      footprintClear(world, px, pz, 0.35, 3.5, 0.6, { allowWalk: false, allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.2, doorPad: 2.2, taken, minGap: 4 }), 1.5);
    if (bSpot) {
      out.festivalBanners.push(buildFestivalBanner(world, k, bannerKey, uv, bSpot.x, bSpot.z, 0.35, 6.2));
      taken.push([bSpot.x, bSpot.z, 3.6]);
    }
  }

  // 3. Soft warm night lighting for the village mosque
  if (mosque) out.mosqueLights.push(...buildMosqueLighting(world, m, mosque[0], mosque[1], taken));

  // 4. Communal village bakery oven (Köy Fırını)
  const ovenSpot = pickSpot(cx + 34, cz + 26, 65, 2.0, 1.8, { allowedSurfs: RURAL_SURF, treePad: 1.5, doorPad: 2.2, minGap: 5 });
  if (ovenSpot) out.bakeryOvens.push(buildBakeryOven(world, m, ovenSpot.x, ovenSpot.z, ovenSpot.ry));

  // 5. Roadside pear stalls (plastic crates + hand-written price boards)
  const stallTargets = name === 'cali'
    ? [[-3410, 5770], [-3342, 5812], [-3398, 5868]]
    : [[-4846, 5234], [-4828, 5292], [-4766, 5296]];
  stallTargets.forEach(([sx, sz], idx) => {
    const st = pickSpot(sx, sz, 28, 1.9, 1.1, { allowWalk: false, allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.3, doorPad: 2.2, minGap: 5 });
    if (st) out.pearStalls.push(buildPearStall(world, k, pearKeys[idx % pearKeys.length], uv, st.x, st.z, st.ry));
  });

  // 6. Courtyard walls + yard gates, grape arbours, wood stacks, vegetable plots, chicken coops, troughs, washing lines, satellite dishes
  let walls = 0, arbours = 0, woods = 0, plots = 0, coops = 0, troughs = 0, washes = 0, dishes = 0, sheds = 0;
  for (let i = 0; i < nearHouses.length && i < 120; i++) {
    const b = nearHouses[(i * 7 + (name === 'cali' ? 3 : 5)) % nearHouses.length];
    const ang = rng() * Math.PI * 2;
    const dist = Math.max(b.x1 - b.x0, b.z1 - b.z0) * 0.55 + 4.5;
    const bx = b.x + Math.sin(ang) * dist, bz = b.z + Math.cos(ang) * dist;

    if (walls < 7) {
      const len = 6.2 + rng() * 3.4;
      const sp = pickSpot(bx, bz, 16, len / 2 + 0.3, 0.55, { allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.2, doorPad: 2.4, minGap: 5.5 });
      if (sp) { out.courtyardWalls.push(buildCourtyardWall(world, m, sp.x, sp.z, sp.ry, len, walls % 2 === 0, rng)); walls++; continue; }
    }
    if (arbours < 4) {
      const sp = pickSpot(bx, bz, 18, 2.3, 1.8, { allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.6, doorPad: 2.2, minGap: 5 });
      if (sp) { out.grapeArbours.push(buildGrapeArbour(world, m, sp.x, sp.z, sp.ry)); arbours++; continue; }
    }
    if (woods < 5) {
      const sp = pickSpot(bx, bz, 16, 1.5, 0.75, { allowedSurfs: RURAL_SURF, treePad: 1.2, doorPad: 2.0, minGap: 4 });
      if (sp) { out.woodStacks.push(buildWoodStack(world, m, sp.x, sp.z, sp.ry)); woods++; continue; }
    }
    if (plots < 4) {
      const sp = pickSpot(bx, bz, 22, 2.4, 1.7, { allowedSurfs: RURAL_SURF, treePad: 1.6, doorPad: 2.0, minGap: 5 });
      if (sp) { out.vegPlots.push(buildVegPlot(world, m, sp.x, sp.z, sp.ry, rng)); plots++; continue; }
    }
    if (coops < 3) {
      const sp = pickSpot(bx, bz, 20, 1.6, 1.0, { allowedSurfs: RURAL_SURF, treePad: 1.3, doorPad: 2.2, minGap: 4.5 });
      if (sp) { out.chickenCoops.push(buildChickenCoop(world, m, sp.x, sp.z, sp.ry)); coops++; continue; }
    }
    if (troughs < 3) {
      const sp = pickSpot(bx, bz, 18, 1.2, 0.65, { allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.2, doorPad: 2.0, minGap: 4.5 });
      if (sp) { out.stoneTroughs.push(buildStoneTrough(world, m, sp.x, sp.z, sp.ry)); troughs++; continue; }
    }
    if (washes < 5) {
      const sp = pickSpot(bx, bz, 18, 2.0, 0.5, { allowedSurfs: RURAL_SURF, treePad: 1.3, doorPad: 2.0, minGap: 4 });
      if (sp) { out.washingLines.push(buildWashingLine(world, m, sp.x, sp.z, sp.ry, rng)); washes++; continue; }
    }
    if (dishes < 5) {
      const sp = pickSpot(bx, bz, 16, 0.6, 0.6, { allowedSurfs: OPEN_VILLAGE_SURF, treePad: 1.1, doorPad: 2.0, minGap: 4 });
      if (sp) { out.satDishes.push(buildSatDish(world, m, sp.x, sp.z)); dishes++; continue; }
    }
    if (sheds < (name === 'yaylacik' ? 4 : 2)) {
      const barn = sheds % 2 === 1;
      const sp = pickSpot(bx, bz, 28, barn ? 3.8 : 3.1, barn ? 2.7 : 2.3, { allowedSurfs: RURAL_SURF, treePad: 1.8, doorPad: 2.5, minGap: 7 });
      if (sp) { out.tractorSheds.push(buildTractorShed(world, m, sp.x, sp.z, sp.ry, barn)); sheds++; continue; }
    }
  }
}

/* ---------- 6. Fields between Alaaddinbey, Çalı and Yaylacık ---------- */

function buildWestFields(world, k, rng, out) {
  const { m } = k;
  const taken = [];
  const fieldSurf = new Set([SURF.crop, SURF.soil, SURF.yard]);
  const pickField = (tx, tz, reach, hx, hz, ry, minGap = 10) => {
    const sp = findSpot(world, tx, tz, reach, (px, pz) => {
      if (!footprintClear(world, px, pz, ry, hx, hz, { allowedSurfs: fieldSurf, treePad: 2.0, doorPad: 2.5, taken, minGap })) return false;
      return groundSpan(world, px, pz, ry, hx, hz).slope < 1.8;
    }, 4);
    if (!sp) return null;
    taken.push([sp.x, sp.z, Math.hypot(hx, hz)]);
    return sp;
  };

  // Greenhouses (Sera) across the plain fields
  const ghTargets = [
    [-4610, 4920, 0.2], [-4570, 4950, 0.2], [-4390, 5420, 0.08], [-4430, 5450, 0.08],
    [-3820, 5230, -0.15], [-3770, 5270, -0.15], [-4200, 4880, 0.3], [-4950, 4850, 0.12],
  ];
  for (const [gx, gz, ry] of ghTargets) {
    const sp = pickField(gx, gz, 90, 3.4, 9.4, ry, 14);
    if (sp) out.greenhouses.push(buildGreenhouse(world, m, sp.x, sp.z, ry, 18, 6.2));
  }

  // Agricultural pump houses near greenhouses & fields
  const pumpTargets = [[-4635, 4910], [-4420, 5395], [-3840, 5210], [-4240, 4840], [-4980, 4820], [-4690, 5320]];
  for (const [px, pz] of pumpTargets) {
    const ry = rng() * Math.PI * 2;
    const sp = pickField(px, pz, 85, 1.6, 1.6, ry, 9);
    if (sp) out.pumpHouses.push(buildPumpHouse(world, m, sp.x, sp.z, ry));
  }

  // Concrete irrigation channels (Sulama Kanalı) along field margins
  const chanTargets = [[-4590, 4890, 0.2], [-4380, 5380, 0.1], [-3800, 5190, -0.15], [-4180, 4920, 0.3], [-4920, 4900, 0.12], [-4660, 5350, 0.05]];
  for (const [cx, cz, ry] of chanTargets) {
    const sp = pickField(cx, cz, 95, 1.0, 11.5, ry, 12);
    if (sp) out.irrigationChannels.push(buildIrrigationChannel(world, m, sp.x, sp.z, ry, 22));
  }

  // Hay bale clusters & scarecrows in the fields
  const baleTargets = [[-4550, 4980], [-4450, 5400], [-3860, 5280], [-4260, 4950], [-4910, 4780], [-4740, 5380], [-4050, 5120]];
  baleTargets.forEach(([bx, bz], i) => {
    const ry = rng() * Math.PI;
    const sp = pickField(bx, bz, 80, 2.4, 1.6, ry, 10);
    if (sp) out.hayBales.push(buildHayBales(world, m, sp.x, sp.z, ry, i % 2 === 0));
  });

  const scareTargets = [[-4615, 4965], [-4375, 5445], [-3795, 5265], [-4935, 4870], [-4680, 5340]];
  for (const [sx, sz] of scareTargets) {
    const ry = rng() * Math.PI * 2;
    const sp = pickField(sx, sz, 75, 1.2, 1.2, ry, 8);
    if (sp) out.scarecrows.push(buildScarecrow(world, m, sp.x, sp.z, ry));
  }

  // Open field-side tractor sheds / corrugated barns
  for (const [tx, tz, barn] of [[-4660, 4960, false], [-4460, 5360, true], [-3890, 5240, false]]) {
    const ry = rng() * Math.PI * 2;
    const sp = pickField(tx, tz, 95, 3.8, 2.8, ry, 14);
    if (sp) out.tractorSheds.push(buildTractorShed(world, m, sp.x, sp.z, ry, barn));
  }

  // Open dirt tracks' gates (Tarla Kapısı) flanking SURF.track farm tracks across the fields (always swung wide open!)
  for (let gx = -5500; gx <= -3600 && out.trackGates.length < 7; gx += 120) {
    for (let gz = 4140; gz <= 5480 && out.trackGates.length < 7; gz += 110) {
      if (!inCity(gx, gz, 20) || world.surface(gx, gz) !== SURF.track) continue;
      if (out.trackGates.some((g) => Math.hypot(g.x - gx, g.z - gz) < 160)) continue;
      // Estimate local dirt-track heading by checking which angle stays on SURF.track both ahead and behind
      let bestRy = null, bestScore = 0;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI;
        let sc = 0;
        for (const d of [-8, -4, 4, 8]) {
          if (world.surface(gx + Math.sin(a) * d, gz + Math.cos(a) * d) === SURF.track) sc++;
        }
        if (sc > bestScore) { bestScore = sc; bestRy = a; }
      }
      if (bestRy === null || bestScore < 2) continue;
      const halfW = 2.8;
      const ok = [-1, 1].every((sgn) => {
        const [px, pz] = local(gx, gz, bestRy, sgn * halfW, 0);
        const [wx, wz] = local(gx, gz, bestRy, sgn * (halfW + 1.4), 0);
        return footprintClear(world, px, pz, bestRy, 0.35, 1.0, { allowWalk: false, treePad: 1.0, doorPad: 2.0, taken, minGap: 6 }) &&
          offRoad(world, wx, wz, 0.4);
      });
      if (!ok) continue;
      out.trackGates.push(buildTrackGate(world, m, gx, gz, bestRy, halfW));
      taken.push([gx, gz, halfW + 2]);
    }
  }
}

/* ---------- 7. Village & neighbourhood entrance signs ---------- */

function buildVillageSigns(world, k, uv, out) {
  const targets = [
    ['sign_demirci', -1045, 3458],
    ['sign_demirci', -1446, 4630],
    ['sign_ucevler', -904, 1923],
    ['sign_ucevler', -942, 3050],
    ['sign_cali', -2848, 5635],
    ['sign_yaylacik', -4720, 5020],
    ['sign_yaylacik', -4850, 5450],
  ];
  for (const [key, x, z] of targets) {
    const at = vergeSpot(world, x, z, 80);
    if (!at) continue;
    signBoard(world, k, uv[key], at.x, at.z, at.ry, 2.5, 0.66, 1.75);
    out.entranceSigns.push({ key, x: at.x, z: at.z, heading: at.ry });
  }
}

/* ---------- main entry ---------- */

export function buildVillage(world, mats, parent, rng = seeded(2026)) {
  if (!(world.meta?.rect?.[0] < -4000)) return;
  const { mat, uv } = makeVillageAtlas();
  const out = (world.village = {
    muhtarliks: [],
    noticeBoards: [],
    festivalBanners: [],
    mosqueLights: [],
    courtyardWalls: [],
    woodStacks: [],
    tractorSheds: [],
    chickenCoops: [],
    vegPlots: [],
    grapeArbours: [],
    stoneTroughs: [],
    bakeryOvens: [],
    satDishes: [],
    washingLines: [],
    pearStalls: [],
    greenhouses: [],
    pumpHouses: [],
    irrigationChannels: [],
    hayBales: [],
    scarecrows: [],
    trackGates: [],
    entranceSigns: [],
    hillTankMast: null,
  });

  const run = (name, fn, range = 460) => {
    const k = parts();
    fn(k);
    flushParts(parent, name, k.m, k.s, mats, mat, range, true, k.g);
  };

  run('village_signs', (k) => buildVillageSigns(world, k, uv, out), 2200);
  run('hill_tank_mast', (k) => buildHillTankMast(world, k, uv, out), 1600);
  run('cali_village', (k) => populateVillage({
    world, k, uv, cx: -3384, cz: 5818, mosque: [-3393, 5910], radius: 190,
    name: 'cali', muhtarKey: 'muhtar_cali', bannerKey: 'banner_film',
    pearKeys: ['pear_1', 'pear_2', 'pear_3'], rng, out,
  }), 460);
  run('yaylacik_village', (k) => populateVillage({
    world, k, uv, cx: -4836, cz: 5264, mosque: [-4796, 5280], radius: 190,
    name: 'yaylacik', muhtarKey: 'muhtar_yay', bannerKey: null,
    pearKeys: ['pear_2', 'pear_3', 'pear_1'], rng, out,
  }), 460);
  run('west_fields', (k) => buildWestFields(world, k, rng, out), 540);
}
