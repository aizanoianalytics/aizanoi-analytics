/** Eastern Bursa landmarks: Saat Kulesi, Barış Parkı, Cumhuriyet Meydanı, civic fronts, cemeteries, Abdal Köprüsü, hospital & AVM signs. */
import * as THREE from '../../vendor/three.module.min.js';
import { G, clamp, seeded } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import { propMaterial } from '../../gfx/props.js';
import {
  use, rod, bar, quadOut, triOut, dome, addFloor, stripFloor,
  pointInPoly, polyBounds, findSpot, freeWalk, insideBuilding, solidBlocked, paintLampGlow,
} from './kit.js';
import { inCity } from '../bounds.js';
import { ABDAL } from './rail.js';

export const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);
const ROAD_SURF = (s) => s === 0 || s === 2 || s === 4;

let clockUpdater = null;

export function treeClear(world, x, z, r = 5.5) {
  for (const t of world.trees ?? []) {
    if (Math.abs(x - t[0]) < r && Math.hypot(x - t[0], z - t[1]) < r) return false;
  }
  return true;
}

export function offRoad(world, x, z, r = 0.9, skipB = null) {
  if (!inCity(x, z, 3)) return false;
  const check = (px, pz) => {
    const s = world.surface(px, pz);
    if (ROAD_SURF(s) || (s === 10 && !skipB)) return false;
    const b = insideBuilding(world, px, pz, skipB);
    return !b;
  };
  if (!check(x, z)) return false;
  if (r > 0) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (!check(x + Math.sin(a) * r, z + Math.cos(a) * r)) return false;
    }
  }
  return true;
}

function makeEastAtlas() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const ctx = c.getContext('2d');
  const CELL_W = 512;
  const CELL_H = 256;
  const uvMap = {};

  const uvRect = (col, row, cw = 1, ch = 1) => {
    const px = col * CELL_W, py = row * CELL_H, pw = cw * CELL_W, ph = ch * CELL_H;
    return [(px + 3) / 2048, 1 - (py + ph - 3) / 1024, (pw - 6) / 2048, (ph - 6) / 1024];
  };

  const signCell = (key, col, row, bg, fg, title, sub = '', accent = fg) => {
    const ox = col * CELL_W, oy = row * CELL_H;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, CELL_W, CELL_H);
    ctx.clip();
    ctx.fillStyle = bg;
    ctx.fillRect(ox, oy, CELL_W, CELL_H);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 7;
    ctx.strokeRect(ox + 10, oy + 10, CELL_W - 20, CELL_H - 20);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (sub) {
      ctx.font = 'bold 44px Arial, sans-serif';
      ctx.fillText(title, ox + CELL_W / 2, oy + CELL_H * 0.38, CELL_W - 44);
      ctx.font = 'bold 26px Arial, sans-serif';
      ctx.fillText(sub, ox + CELL_W / 2, oy + CELL_H * 0.72, CELL_W - 48);
    } else {
      ctx.font = 'bold 48px Arial, sans-serif';
      ctx.fillText(title, ox + CELL_W / 2, oy + CELL_H * 0.5, CELL_W - 44);
    }
    ctx.restore();
    uvMap[key] = uvRect(col, row);
  };

  // Row 0: Clock dial, Turkish flag, Nilüfer flag, Nilüfer Belediyesi
  // Cell (0,0): Classic Roman clock dial
  {
    const ox = 0, oy = 0, cx = ox + 256, cy = oy + 128, r = 114;
    ctx.save();
    ctx.fillStyle = '#f5f0e2';
    ctx.fillRect(ox, oy, CELL_W, CELL_H);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#faf6ea';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#2d2924';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const major = i % 5 === 0;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * (major ? 0.76 : 0.82), cy + Math.sin(a) * r * (major ? 0.76 : 0.82));
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.lineWidth = major ? 5 : 2;
      ctx.strokeStyle = '#1e1c18';
      ctx.stroke();
    }
    const rom = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    ctx.fillStyle = '#1e1c18';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillText(rom[i], cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
    }
    ctx.restore();
    // Square UV crop centered on the dial
    uvMap.clock = [(256 - 120) / 2048, 1 - (128 + 120) / 1024, 240 / 2048, 240 / 1024];
  }
  // Cell (1,0): Turkish Flag
  {
    const ox = CELL_W, oy = 0;
    ctx.save();
    ctx.fillStyle = '#d4161e';
    ctx.fillRect(ox, oy, CELL_W, CELL_H);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ox + 195, oy + 128, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d4161e';
    ctx.beginPath();
    ctx.arc(ox + 214, oy + 128, 51, 0, Math.PI * 2);
    ctx.fill();
    // Five-point star
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const sx = ox + 292, sy = oy + 128;
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 + Math.PI;
      const rr = i % 2 === 0 ? 30 : 12;
      const px = sx + Math.cos(a) * rr, py = sy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    uvMap.tr_flag = uvRect(1, 0);
  }
  // Cell (2,0): Nilüfer Municipal Flag
  {
    const ox = CELL_W * 2, oy = 0;
    ctx.save();
    ctx.fillStyle = '#155496';
    ctx.fillRect(ox, oy, CELL_W, CELL_H);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(ox + 14, oy + 14, CELL_W - 28, CELL_H - 28);
    // Stylized white water-lily / nilüfer lotus petals
    ctx.fillStyle = '#ffffff';
    for (let i = -2; i <= 2; i++) {
      ctx.save();
      ctx.translate(ox + 256, oy + 130);
      ctx.rotate(i * 0.34);
      ctx.beginPath();
      ctx.ellipse(0, -34, 16, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NİLÜFER BELEDİYESİ', ox + 256, oy + 210);
    ctx.restore();
    uvMap.nil_flag = uvRect(2, 0);
  }
  signCell('belediye', 3, 0, '#144985', '#ffffff', 'T.C. NİLÜFER BELEDİYESİ', 'HALK EVİ · CUMHURİYET MEYDANI', '#8fc2f5');

  // Row 1: Kaymakamlık, Cumhuriyet Meydanı, Barış Parkı, Karaman Mezarlığı
  signCell('kaymakam', 0, 1, '#9e1920', '#ffffff', 'T.C. NİLÜFER KAYMAKAMLIĞI', 'İLÇE EMNİYET MÜDÜRLÜĞÜ', '#f2d085');
  signCell('cumhuriyet', 1, 1, '#2d2c29', '#f0dec0', 'CUMHURİYET MEYDANI', 'NE MUTLU TÜRKÜM DİYENE', '#c9a66b');
  signCell('baris', 2, 1, '#1d663c', '#f7f5ec', 'BARIŞ PARKI', 'NİLÜFER · BURSA', '#a8deba');
  signCell('mezarlik', 3, 1, '#2f3d34', '#f2efe4', 'KARAMAN MEZARLIĞI', 'BURSA BÜYÜKŞEHİR BELEDİYESİ', '#b8c4b8');

  // Row 2: Hospitals & Construction
  signCell('hosp1', 0, 2, '#135796', '#ffffff', 'YÜKSEK İHTİSAS HASTANESİ', 'EĞİTİM VE ARAŞTIRMA · ACİL', '#f03e3e');
  signCell('hosp2', 1, 2, '#16686e', '#ffffff', 'ÖZEL ZİRVE HASTANESİ', '7/24 ACİL SERVİS · POLİKLİNİK', '#8ee3d8');
  signCell('hosp3', 2, 2, '#1c4478', '#ffffff', 'ÖZEL HİSAR HASTANESİ', 'BURSA · ACİL · TIP MERKEZİ', '#f04a4a');
  signCell('acil', 3, 2, '#c81c1c', '#ffffff', 'H · ACİL SERVİS', 'AMBULANS GİRİŞİ · 24 SAAT', '#ffffff');

  // Row 3: Shopping Centres, Unfinished Hospital Construction, Abdal Köprüsü
  signCell('mall1', 0, 3, '#1f232c', '#f7d57c', 'KOZA PARK AVM', 'ALIŞVERİŞ · SİNEMA · KAFE', '#e0a938');
  signCell('mall2', 1, 3, '#184b44', '#ffffff', 'ÇINAR PLAZA AVM', 'MAĞAZALAR · MARKET · OTOPARK', '#7ad9b5');
  signCell('const_hosp', 2, 3, '#1b477a', '#ffffff', 'DEVLET HASTANESİ İNŞAATI', 'T.C. SAĞLIK BAKANLIĞI · ŞANTİYE', '#f2c229');
  signCell('abdal', 3, 3, '#4a3d31', '#f3ead8', 'TARİHİ ABDAL KÖPRÜSÜ', '1669 · OSMANLI TAŞ KÖPRÜSÜ', '#ccb899');

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = propMaterial({
    key: 'east-signs',
    map,
    fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor.rgb = vColor;' },
  });
  return { mat, uv: uvMap };
}

export function addSignQuad(m, w, h, y, z, uv, glow = 0.65, back = false) {
  m.data = [0, 0.4, 0, glow];
  m.color = [1, 1, 1];
  const [u, v, du, dv] = uv;
  m.quad([-w / 2, y - h / 2, z], [w / 2, y - h / 2, z], [w / 2, y + h / 2, z], [-w / 2, y + h / 2, z], du, dv, u, v);
  if (back) m.quad([w / 2, y - h / 2, -z], [-w / 2, y - h / 2, -z], [-w / 2, y + h / 2, -z], [w / 2, y + h / 2, -z], du, dv, u, v);
}

export function flushParts(parent, name, plainM, signM, mats, signMat, range = 480, cast = true, goodsM = null) {
  const g = new THREE.Group();
  g.name = name;
  const addOne = (m, mat, c) => {
    if (!m || m.empty) return null;
    const mesh = new THREE.Mesh(m.build(), mat);
    mesh.castShadow = c;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.range = range;
    mesh.userData.landmark = name;
    mesh.userData.tris = mesh.geometry.index ? mesh.geometry.index.count / 3 : 0;
    mesh.userData.box = new THREE.Box3().setFromObject(mesh);
    (G.ranged ??= []).push(mesh);
    g.add(mesh);
    return mesh;
  };
  addOne(plainM, mats.lmPlain, cast);
  addOne(signM, signMat, false);
  addOne(goodsM, mats.goods, cast);
  parent.add(g);
  return g;
}

function nearestBuilding(world, x, z, maxD = 80) {
  let best = null, bd = maxD;
  for (const b of world.buildings) {
    const d = Math.hypot(b.x - x, b.z - z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

export function flagpole(plainM, signM, world, x, z, h, heading, flagUv) {
  if (!offRoad(world, x, z, 0.5)) return false;
  const y = GROUND(world, x, z);
  use(plainM, 'plain', 0xd2cdc0, 0.94);
  plainM.tube(x, y - 0.3, z, 0.42, 0.34, 0.7, 8, true);
  use(plainM, 'steel', 0xd8dddf, 0.8);
  plainM.tube(x, y + 0.4, z, 0.085, 0.045, h, 8, false);
  use(plainM, 'gloss', 0xd9b34a);
  plainM.sphere(x, y + h + 0.48, z, 0.14, 8, 5);
  // Gently rippling flag banner flying from top of pole (front & back UVs aligned so crescent sits cleanly at hoist!)
  const fw = 2.6, fh = 1.65;
  signM.at(x, y + h + 0.35 - fh / 2, z, heading, () => {
    signM.data = [0, 0.55, 0, 0.14];
    signM.color = [1, 1, 1];
    const [u, v, du, dv] = flagUv;
    const seg = 4;
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg, t1 = (i + 1) / seg;
      const x0 = 0.06 + fw * t0, x1 = 0.06 + fw * t1;
      const z0 = Math.sin(t0 * Math.PI * 2) * 0.14 * t0;
      const z1 = Math.sin(t1 * Math.PI * 2) * 0.14 * t1;
      const u0 = u + du * t0, duSeg = du / seg;
      signM.quad([x0, -fh / 2, z0], [x1, -fh / 2, z1], [x1, fh / 2, z1], [x0, fh / 2, z0], duSeg, dv, u0, v);
      signM.quad([x1, -fh / 2, z1], [x0, -fh / 2, z0], [x0, fh / 2, z0], [x1, fh / 2, z1], -duSeg, dv, u0 + duSeg, v);
    }
  });
  world.solid.addPost(x, z, 0.32, y - 0.5, y + h, 'flagpole');
  return true;
}

export function parkBench(m, world, x, z, heading) {
  if (!offRoad(world, x, z, 0.9)) return false;
  const y = GROUND(world, x, z);
  m.at(x, y, z, heading, () => {
    use(m, 'iron', 0x2d3234, 0.85);
    for (const sx of [-0.75, 0.75]) {
      m.box(sx, 0.24, 0.18, 0.07, 0.48, 0.07);
      m.box(sx, 0.24, -0.18, 0.07, 0.48, 0.07);
      m.box(sx, 0.46, 0, 0.07, 0.06, 0.48);
      bar(m, [sx, 0.46, -0.22], [sx, 0.92, -0.32], 0.06, 0.06);
    }
    use(m, 'plain', 0x8b5a32, 0.9);
    for (const sz of [-0.14, 0, 0.14]) m.box(0, 0.49, sz, 1.85, 0.05, 0.11);
    for (const [sy, sz] of [[0.66, -0.25], [0.82, -0.29]]) m.box(0, sy, sz, 1.85, 0.1, 0.045);
  });
  world.solid.addPost(x, z, 0.65, y - 0.5, y + 0.9, 'bench');
  (world.seats ??= []).push({ x, y, z, heading, open: true });
  return true;
}

export function parkLamp(m, world, x, z, h = 4.2) {
  if (!offRoad(world, x, z, 0.45)) return false;
  const y = GROUND(world, x, z);
  use(m, 'iron', 0x2f3536, 0.85);
  m.tube(x, y - 0.3, z, 0.16, 0.08, 0.85, 6, false);
  m.tube(x, y + 0.5, z, 0.075, 0.055, h - 0.5, 6, false);
  m.data = [0, 0.3, 0, 1];
  m.color = [1, 0.92, 0.72];
  m.sphere(x, y + h + 0.15, z, 0.24, 8, 5);
  world.solid.addPost(x, z, 0.16, y - 0.5, y + h, 'lamp');
  paintLampGlow(world, x, z, 15, 0.5, [1, 0.8, 0.52]);
  return true;
}

/* ---------- 1. SAAT KULESİ (2549, 644) with working clock hands ---------- */

function buildSaatKulesi(world, mats, signMat, uv, parent) {
  const b = nearestBuilding(world, 2550, 644, 20);
  const cx = b ? b.x : 2550.3;
  const cz = b ? b.z : 644.0;
  const y0 = world.terrain(cx, cz);

  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });
  const STONE = 0xd9cfb8;
  const STONE_DARK = 0xb9ae96;
  const BRICK = 0xa95a3d;
  const LEAD = 0x6c777c;

  // Octagonal cut-stone plinth (r=3.8m) completely encloses the 1-storey house footprint (r=2.7m) inside the roundabout
  m.at(cx, y0, cz, 0, () => {
    use(m, 'plain', STONE_DARK, 0.96);
    m.tube(0, -0.8, 0, 4.15, 3.95, 1.4, 8, true);
    use(m, 'plain', STONE, 0.95);
    m.box(0, 2.3, 0, 5.8, 4.2, 5.8);
    // Decorative recessed Ottoman arched niches on all 4 sides of the base
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      m.at(0, 0, 0, a, () => {
        use(m, 'plain', 0x453b31, 0.92);
        m.box(0, 2.1, 2.94, 1.85, 2.9, 0.14);
        use(m, 'plain', STONE_DARK, 0.96);
        m.box(0, 3.7, 2.98, 2.3, 0.28, 0.22);
        for (const sx of [-1.05, 1.05]) m.box(sx, 2.1, 2.98, 0.24, 3.1, 0.22);
      });
    }
    // Lower stone cornice moulding at y = 4.5
    use(m, 'plain', STONE_DARK, 0.95);
    m.box(0, 4.55, 0, 6.4, 0.42, 6.4);
    m.box(0, 4.95, 0, 5.5, 0.45, 5.5);

    // Tapered limestone & Bursa brick-course tower shaft (y = 5.1 .. 14.8)
    const shaftY0 = 5.1, shaftH = 9.7;
    const tiers = 5;
    for (let t = 0; t < tiers; t++) {
      const f0 = t / tiers, f1 = (t + 1) / tiers;
      const w = 4.9 - f0 * 0.7;
      const ty = shaftY0 + shaftH * ((f0 + f1) / 2);
      const th = shaftH / tiers;
      use(m, 'plain', STONE, 0.96);
      m.box(0, ty, 0, w, th - 0.18, w);
      // Warm Bursa brick stringcourse bands
      use(m, 'plain', BRICK, 0.92);
      m.box(0, shaftY0 + shaftH * f1 - 0.08, 0, w + 0.14, 0.2, w + 0.14);
    }
    // Corner pilasters & lancet windows
    use(m, 'plain', STONE_DARK, 0.95);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * 2.25, shaftY0 + shaftH / 2, sz * 2.25, 0.42, shaftH, 0.42);
    for (let i = 0; i < 4; i++) {
      m.at(0, 0, 0, (i * Math.PI) / 2, () => {
        use(m, 'glass', 0x26353d);
        m.box(0, 8.2, 2.34, 0.65, 1.75, 0.12);
        m.box(0, 11.8, 2.2, 0.65, 1.75, 0.12);
      });
    }

    // Cantilevered balcony & carved balustrade below the clock chamber (y = 14.8 .. 16.0)
    use(m, 'plain', STONE_DARK, 0.95);
    m.box(0, 14.95, 0, 5.1, 0.35, 5.1);
    m.box(0, 15.3, 0, 5.6, 0.35, 5.6);
    use(m, 'plain', STONE, 0.95);
    for (let i = 0; i < 4; i++) {
      m.at(0, 0, 0, (i * Math.PI) / 2, () => {
        m.box(0, 15.85, 2.68, 5.4, 0.72, 0.22);
      });
    }

    // Clock chamber (y = 15.5 .. 19.6)
    use(m, 'plain', 0xe5dcc8, 0.96);
    m.box(0, 17.55, 0, 4.3, 4.1, 4.3);
    // Brass circular bezel rings on all 4 clock faces
    for (let i = 0; i < 4; i++) {
      m.at(0, 17.6, 0, (i * Math.PI) / 2, () => {
        use(m, 'gloss', 0xc9a03d);
        m.box(0, 0, 2.18, 2.7, 2.7, 0.12);
        // Warm backlit clock dial face (moderate glow so Roman numerals & hands stay razor-sharp at night!)
        sm.at(cx, y0 + 17.6, cz, (i * Math.PI) / 2, () => {
          addSignQuad(sm, 2.48, 2.48, 0, 2.26, uv.clock, 0.24, false);
        });
      });
    }
    // Upper cornice at y = 19.7
    use(m, 'plain', STONE_DARK, 0.95);
    m.box(0, 19.75, 0, 4.9, 0.38, 4.9);

    // Open 8-column Ottoman belfry lantern with arch lintels + lead ogee dome + brass spire (y = 19.9 .. 26.1)
    use(m, 'plain', STONE, 0.95);
    for (let k = 0; k < 8; k++) {
      const a0 = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2;
      const p0 = [Math.sin(a0) * 1.7, 19.9, Math.cos(a0) * 1.7];
      const p1 = [Math.sin(a1) * 1.7, 19.9, Math.cos(a1) * 1.7];
      m.tube(p0[0], p0[1], p0[2], 0.17, 0.14, 2.2, 6, false);
      // Stone Ottoman arch spandrel bar connecting adjacent belfry columns
      bar(m, [p0[0], 21.82, p0[2]], [p1[0], 21.82, p1[2]], 0.22, 0.34);
    }
    m.tube(0, 22.0, 0, 2.1, 2.1, 0.32, 8, true);
    use(m, 'steel', LEAD, 0.92);
    dome(m, 0, 22.3, 0, 2.15, 2.1, 14, 5, 0.35);
    use(m, 'gloss', 0xd9b34a);
    rod(m, [0, 24.3, 0], [0, 26.1, 0], 0.06, 0.025, 6);
    m.sphere(0, 24.8, 0, 0.2, 8, 5);
    m.sphere(0, 25.3, 0, 0.14, 8, 4);

    // Night uplights around the plinth and inside the belfry lantern
    m.data = [0, 0.35, 0, 1];
    m.color = [1, 0.91, 0.7];
    m.sphere(0, 21.1, 0, 0.28, 6, 4);
    for (const sx of [-3.3, 3.3]) for (const sz of [-3.3, 3.3]) m.box(sx, 0.68, sz, 0.32, 0.16, 0.32);
  });

  const group = flushParts(parent, 'saat_kulesi', m, sm, mats, signMat, 620, true);

  // Working clock hands: one InstancedMesh for all 4 faces (8 hands -> 1 draw call, total 3 for Saat Kulesi!)
  const handMat = mats.lmPlain;
  const hm = new Mesher({ extra: true });
  use(hm, 'iron', 0x1a1917, 0.9);
  hm.box(0, 0.42, 0, 1, 1, 0.05);
  const handMesh = new THREE.InstancedMesh(hm.build(), handMat, 8);
  handMesh.userData.landmark = 'saat_kulesi';
  handMesh.userData.range = 620;
  handMesh.frustumCulled = false;
  group.add(handMesh);

  const dummy = new THREE.Object3D();
  const hands = Array.from({ length: 4 }, () => ({ hAng: 0, mAng: 0 }));
  let lastHour = -1;
  const syncHands = () => {
    const hr = G.sky?.hour ?? 12;
    // Half a degree of the minute hand is the least one can see.
    if (Math.abs(hr - lastHour) < 1 / 720) return;
    lastHour = hr;
    const hAng = -((hr % 12) / 12) * Math.PI * 2;
    const mAng = -((hr % 1) * Math.PI * 2);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const sx = Math.sin(a), cz0 = Math.cos(a);
      hands[i].hAng = hAng;
      hands[i].mAng = mAng;
      // Hour hand
      dummy.position.set(cx + sx * 2.31, y0 + 17.6, cz + cz0 * 2.31);
      dummy.rotation.set(0, a, hAng, 'YXZ');
      dummy.scale.set(0.11, 0.78, 1);
      dummy.updateMatrix();
      handMesh.setMatrixAt(i * 2, dummy.matrix);
      // Minute hand (slightly proud of hour hand)
      dummy.position.set(cx + sx * 2.35, y0 + 17.6, cz + cz0 * 2.35);
      dummy.rotation.set(0, a, mAng, 'YXZ');
      dummy.scale.set(0.075, 1.08, 1);
      dummy.updateMatrix();
      handMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    handMesh.instanceMatrix.needsUpdate = true;
  };
  syncHands();
  handMesh.onBeforeRender = syncHands;
  G.on('minute', syncHands);
  clockUpdater = syncHands;

  world.saatKulesi = { x: cx, z: cz, height: 26.1, hands, handMesh, update: syncHands };
}

/* ---------- 2. BARIŞ PARKI (2560, 721): paths, pond, amphitheatre, benches ---------- */

function buildBarisParki(world, mats, signMat, uv, parent) {
  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });

  // Helper: paved curved park path strip hugging the terrain
  const buildPath = (pts, halfW = 1.35, col = 0xc9c2b2) => {
    use(m, 'plain', col, 0.94);
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const segs = Math.max(1, Math.ceil(L / 2.2));
      const tx = (bx - ax) / L, tz = (bz - az) / L;
      const nx = -tz * halfW, nz = tx * halfW;
      for (let q = 0; q < segs; q++) {
        const t0 = q / segs, t1 = (q + 1) / segs;
        const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
        const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
        if (!offRoad(world, (x0 + x1) / 2, (z0 + z1) / 2, halfW + 0.3)) continue;
        const p = (x, z) => [x, GROUND(world, x, z) + 0.04, z];
        quadOut(m, p(x0 - nx, z0 - nz), p(x0 + nx, z0 + nz), p(x1 + nx, z1 + nz), p(x1 - nx, z1 - nz), 0, 1, 0);
      }
    }
  };

  // Scenic Ornamental Pond placed in a verified tree-free & playground-free clearing of Barış Parkı
  const pondSpot = findSpot(world, 2556, 686, 30, (x, z) =>
    offRoad(world, x, z, 7.2) && treeClear(world, x, z, 6.8) && !solidBlocked(world, x, z, GROUND(world, x, z), 6.2), 2)
    ?? findSpot(world, 2540, 704, 30, (x, z) =>
      offRoad(world, x, z, 6.4) && treeClear(world, x, z, 5.8) && !solidBlocked(world, x, z, GROUND(world, x, z), 5.6), 2)
    ?? { x: 2536, z: 682 };
  const px = pondSpot.x, pz = pondSpot.z;
  const py = GROUND(world, px, pz);
  const prx = 5.8, prz = 4.2;
  const pSeg = 24;
  // Stone coping ring & natural deep park-pond water
  for (let i = 0; i < pSeg; i++) {
    const a0 = (i / pSeg) * Math.PI * 2, a1 = ((i + 1) / pSeg) * Math.PI * 2;
    const w0 = 1 + 0.08 * Math.sin(a0 * 2);
    const w1 = 1 + 0.08 * Math.sin(a1 * 2);
    const ix0 = px + Math.cos(a0) * prx * w0, iz0 = pz + Math.sin(a0) * prz * w0;
    const ix1 = px + Math.cos(a1) * prx * w1, iz1 = pz + Math.sin(a1) * prz * w1;
    const ox0 = px + Math.cos(a0) * (prx * w0 + 0.55), oz0 = pz + Math.sin(a0) * (prz * w0 + 0.55);
    const ox1 = px + Math.cos(a1) * (prx * w1 + 0.55), oz1 = pz + Math.sin(a1) * (prz * w1 + 0.55);
    // Natural deep teal-emerald pond water
    use(m, 'gloss', 0x1d525e, 0.94);
    triOut(m, [px, py + 0.24, pz], [ix0, py + 0.24, iz0], [ix1, py + 0.24, iz1], 0, 1, 0);
    // Stone coping top & outer curb
    use(m, 'plain', 0xc9c1b0, 0.95);
    quadOut(m, [ix0, py + 0.42, iz0], [ox0, py + 0.42, oz0], [ox1, py + 0.42, oz1], [ix1, py + 0.42, iz1], 0, 1, 0);
    quadOut(m, [ox0, py - 0.5, oz0], [ox1, py - 0.5, oz1], [ox1, py + 0.42, oz1], [ox0, py + 0.42, oz0], Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2));
    quadOut(m, [ix1, py + 0.2, iz1], [ix0, py + 0.2, iz0], [ix0, py + 0.42, iz0], [ix1, py + 0.42, iz1], -Math.cos((a0 + a1) / 2), 0, -Math.sin((a0 + a1) / 2));
  }
  // Tiered fountain sculpture in the center of the pond
  use(m, 'plain', 0xd6cfc0, 0.94);
  m.tube(px, py + 0.2, pz, 1.25, 1.08, 0.65, 10, true);
  m.tube(px, py + 0.85, pz, 0.3, 0.22, 0.92, 8, false);
  m.tube(px, py + 1.65, pz, 0.82, 0.92, 0.24, 10, true);
  use(m, 'gloss', 0xc8eef7, 0.95);
  m.tube(px, py + 1.88, pz, 0.1, 0.24, 0.72, 6, false);

  // Small walkable timber footbridge over the west waist of the pond
  const brX = px - 2.9;
  const brZ0 = pz - 4.0, brZ1 = pz + 4.0;
  const brSegs = 8;
  for (let i = 0; i < brSegs; i++) {
    const t0 = i / brSegs, t1 = (i + 1) / brSegs;
    const z0 = brZ0 + (brZ1 - brZ0) * t0, z1 = brZ0 + (brZ1 - brZ0) * t1;
    const yA = py + 0.14 + Math.sin(t0 * Math.PI) * 0.88;
    const yB = py + 0.14 + Math.sin(t1 * Math.PI) * 0.88;
    use(m, 'plain', 0x8d5f36, 0.92);
    quadOut(m, [brX - 0.9, yA, z0], [brX + 0.9, yA, z0], [brX + 0.9, yB, z1], [brX - 0.9, yB, z1], 0, 1, 0);
    quadOut(m, [brX + 0.9, yA - 0.14, z0], [brX - 0.9, yA - 0.14, z0], [brX - 0.9, yB - 0.14, z1], [brX + 0.9, yB - 0.14, z1], 0, -1, 0);
    use(m, 'plain', 0x6f4826, 0.9);
    for (const s of [-0.88, 0.88]) {
      bar(m, [brX + s, yA + 0.9, z0], [brX + s, yB + 0.9, z1], 0.08, 0.08);
      m.box(brX + s, yA + 0.45, z0, 0.08, 0.9, 0.08);
    }
    stripFloor(world, brX, z0, brX, z1, yA, yB, 1.8);
  }

  // Open-air Stone Amphitheatre placed in a tree-free clearing separate from the pond
  const ampSpot = findSpot(world, 2536, 682, 26, (x, z) =>
    Math.hypot(x - px, z - pz) > 16.5 && offRoad(world, x, z, 9.2) && treeClear(world, x, z, 6.2) && !solidBlocked(world, x, z, GROUND(world, x, z), 7), 2)
    ?? findSpot(world, 2562, 706, 22, (x, z) => Math.hypot(x - px, z - pz) > 15 && offRoad(world, x, z, 8.8), 2)
    ?? { x: 2563, z: 706 };
  const ax = ampSpot.x, az = ampSpot.z;
  const ay = GROUND(world, ax, az);
  const ampHeading = Math.atan2(px - ax, pz - az);
  m.at(ax, ay, az, ampHeading, () => {
    // Semicircular performance stage
    use(m, 'plain', 0xd5cebf, 0.95);
    m.tube(0, -0.3, 2.2, 4.4, 4.4, 0.65, 16, true);
    // Wooden/stone pergola frame behind stage
    use(m, 'plain', 0x8e6138, 0.9);
    for (const sx of [-3.4, -1.2, 1.2, 3.4]) m.box(sx, 2.1, 4.9, 0.24, 3.6, 0.24);
    m.box(0, 3.9, 4.9, 7.6, 0.28, 0.36);
    for (let rx = -3.4; rx <= 3.4; rx += 0.85) m.box(rx, 4.05, 4.5, 0.14, 0.18, 1.3);
    // Five semicircular stepped stone seating tiers
    const tiers = 5, arcSegs = 12;
    for (let t = 0; t < tiers; t++) {
      const r0 = 5.4 + t * 1.15, r1 = r0 + 1.12;
      const yB = 0.25 + t * 0.42, yT = yB + 0.42;
      for (let q = 0; q < arcSegs; q++) {
        const a0 = -Math.PI * 0.44 + (Math.PI * 0.88 * q) / arcSegs;
        const a1 = -Math.PI * 0.44 + (Math.PI * 0.88 * (q + 1)) / arcSegs;
        const am = (a0 + a1) / 2;
        const i0 = [Math.sin(a0) * r0, 0, -Math.cos(a0) * r0 + 1.5];
        const i1 = [Math.sin(a1) * r0, 0, -Math.cos(a1) * r0 + 1.5];
        const o0 = [Math.sin(a0) * r1, 0, -Math.cos(a0) * r1 + 1.5];
        const o1 = [Math.sin(a1) * r1, 0, -Math.cos(a1) * r1 + 1.5];
        use(m, 'plain', t % 2 ? 0xd9d2c3 : 0xcfc7b6, 0.95);
        quadOut(m, [i0[0], yT, i0[2]], [o0[0], yT, o0[2]], [o1[0], yT, o1[2]], [i1[0], yT, i1[2]], 0, 1, 0);
        use(m, 'plain', 0xb7afa0, 0.96);
        quadOut(m, [i0[0], yB - 0.3, i0[2]], [i1[0], yB - 0.3, i1[2]], [i1[0], yT, i1[2]], [i0[0], yT, i0[2]], -Math.sin(am), 0, Math.cos(am));
        if (t === tiers - 1) {
          quadOut(m, [o1[0], -0.4, o1[2]], [o0[0], -0.4, o0[2]], [o0[0], yT, o0[2]], [o1[0], yT, o1[2]], Math.sin(am), 0, -Math.cos(am));
        }
      }
    }
  });
  // Make the amphitheatre stage walkable
  addFloor(world, ax - 11, az - 11, ax + 11, az + 11, (x, z) => {
    const d = Math.hypot(x - ax, z - az);
    if (d < 4.4) return ay + 0.35;
    if (d >= 5.2 && d <= 11.2) {
      const t = clamp(Math.floor((d - 5.2) / 1.15), 0, 4);
      return ay + 0.67 + t * 0.42;
    }
    return null;
  });

  // Winding park footpaths connecting north entrance, pond, amphitheatre, and south lawn
  buildPath([[2550, 671], [2546, 681], [px + 3.8, pz - 5.2]]);
  buildPath([[px + 3.8, pz + 5.2], [2548, 706], [2556, 718], [2558, 738], [2562, 752]]);
  buildPath([[2526, 690], [px - 8.5, pz], [2534, 704], [2548, 706]]);
  buildPath([[px + 4.5, pz - 5.0], [ax - 3, az - 5], [ax, az + 6], [2562, 712]]);

  // Benches and park lamps around the pond and paths
  const benches = [
    [px - 8.5, pz - 2.2, Math.PI / 2],
    [px - 8.5, pz + 2.5, Math.PI / 2],
    [px - 2.0, pz - 6.6, 0],
    [px + 1.5, pz + 6.6, Math.PI],
    [2546, 709, -0.4],
    [2552, 732, 0.8],
    [2564, 742, -1.2],
    [2553, 678, -0.8],
  ];
  for (const [bx, bz, bh] of benches) parkBench(m, world, bx, bz, bh);
  for (const [lx, lz] of [[px - 8.8, pz], [px + 6.5, pz - 4.8], [px + 6.5, pz + 5.0], [2550, 674], [ax - 4, az + 5], [2554, 736]]) {
    parkLamp(m, world, lx, lz, 4.0);
  }

  // Park entrance sign near north entrance (2552, 674)
  const signS = findSpot(world, 2552, 675, 10, (x, z) => offRoad(world, x, z, 1.5), 1.5);
  if (signS) {
    const sy = GROUND(world, signS.x, signS.z);
    m.at(signS.x, sy, signS.z, Math.PI, () => {
      use(m, 'plain', 0x6f4a28, 0.9);
      for (const sx of [-1.4, 1.4]) m.box(sx, 1.25, 0, 0.16, 2.5, 0.16);
      use(m, 'plain', 0x1b5c36, 0.9);
      m.box(0, 1.95, 0, 3.1, 1.15, 0.14);
    });
    sm.at(signS.x, sy + 1.95, signS.z, Math.PI, () => addSignQuad(sm, 2.9, 1.0, 0, 0.09, uv.baris, 0.55, true));
    world.solid.addPost(signS.x, signS.z, 0.4, sy - 0.5, sy + 2.5, 'park-sign');
  }

  flushParts(parent, 'baris_parki', m, sm, mats, signMat, 460, true);
  world.barisParki = { pond: { x: px, z: pz }, amphitheatre: { x: ax, z: az } };
}

/* ---------- 3 & 4. CUMHURİYET MEYDANI (2216, 331) + NİLÜFER BELEDİYESİ FRONT (2221, 412) ---------- */

function buildCumhuriyetAndBelediye(world, mats, signMat, uv, parent) {
  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });

  const mx = 2216, mz = 331;
  const my = GROUND(world, mx, mz);

  // Elevated 0.42m ceremonial granite & basalt plaza terrace (clears procedural grass blades cleanly, walkable!)
  const tile = 4;
  const plazaLift = 0.42;
  const plazaCells = new Set();
  const cellKey = (ix, iz) => `${ix},${iz}`;
  for (let ix = -7; ix <= 6; ix++) {
    for (let iz = -5; iz <= 4; iz++) {
      const gx = mx + ix * tile, gz = mz + iz * tile;
      if (!offRoad(world, gx, gz, tile * 0.56)) continue;
      plazaCells.add(cellKey(ix, iz));
      const dist = Math.hypot(gx - mx, gz - mz);
      const col = dist < 9.5 ? 0xdbd4c4 : ((ix + iz) & 1) ? 0xcfc9bc : 0xbab4a7;
      const py0 = GROUND(world, gx, gz) + plazaLift;
      use(m, 'plain', col, 0.94);
      m.box(gx, py0 - plazaLift * 0.5 - 0.15, gz, tile - 0.04, plazaLift + 0.3, tile - 0.04, '-y');
    }
  }
  addFloor(world, mx - 30, mz - 22, mx + 26, mz + 20, (x, z) => {
    const ix = Math.round((x - mx) / tile), iz = Math.round((z - mz) / tile);
    if (!plazaCells.has(cellKey(ix, iz))) return null;
    return GROUND(world, x, z) + plazaLift;
  });

  // Ceremonial Atatürk / Cumhuriyet Statue Plinth at (2216, 331) seated on the raised plaza
  const myTop = my + plazaLift;
  m.at(mx, myTop, mz, Math.PI, () => {
    // 3-step wide travertine dais
    use(m, 'plain', 0xdad3c3, 0.95);
    m.box(0, 0.14, 0, 9.6, 0.28, 8.0);
    m.box(0, 0.4, 0, 8.2, 0.24, 6.6);
    m.box(0, 0.64, 0, 6.8, 0.24, 5.2);
    // Tall dark-granite monument pedestal
    use(m, 'plain', 0x3b3c3a, 0.92);
    m.box(0, 2.25, 0, 3.0, 3.0, 2.2);
    use(m, 'plain', 0xd6cebe, 0.95);
    m.box(0, 3.82, 0, 3.3, 0.22, 2.5);
    // Bronze sculpted standing monument figure + Republic torch/crescent arch backdrop
    use(m, 'iron', 0x4c402c, 0.72);
    m.tube(0, 3.92, 0.1, 0.56, 0.42, 0.35, 10, true);
    m.box(0, 5.0, 0.1, 0.78, 1.7, 0.48);
    m.box(0, 5.45, -0.05, 1.1, 1.1, 0.55);
    m.sphere(0, 6.45, 0.12, 0.28, 10, 6);
    bar(m, [0.42, 5.7, 0.12], [0.95, 6.35, 0.45], 0.16, 0.16);
    // Stylized tall limestone & bronze Republic twin-pylon arch behind the statue
    use(m, 'plain', 0xded7c7, 0.94);
    for (const sx of [-2.4, 2.4]) m.box(sx, 4.1, -1.6, 0.75, 6.8, 0.75);
    m.box(0, 7.6, -1.6, 5.8, 0.65, 0.85);
    // Uplights around plinth
    m.data = [0, 0.35, 0, 1];
    m.color = [1, 0.92, 0.72];
    for (const sx of [-2.0, 2.0]) for (const sz of [-1.4, 1.4]) m.box(sx, 0.82, sz, 0.28, 0.14, 0.28);
  });
  sm.at(mx, myTop + 2.25, mz, Math.PI, () => {
    addSignQuad(sm, 2.6, 1.25, 0, 1.13, uv.cumhuriyet, 0.65, true);
  });
  world.solid.addPost(mx, mz, 2.2, myTop - 0.5, myTop + 6.5, 'monument');

  // Row of 5 ceremonial flagpoles along the north-west flank of Cumhuriyet Meydanı (flying east-southeast cleanly!)
  for (let i = 0; i < 5; i++) {
    const fx = mx - 12 + i * 6;
    const fz = mz - 12;
    flagpole(m, sm, world, fx, fz, i === 2 ? 12.8 : 10.8, Math.PI - 0.22, i % 2 === 0 ? uv.tr_flag : uv.nil_flag);
  }

  // Plaza benches and lamps
  for (const [bx, bz, bh] of [[mx - 14, mz + 2, Math.PI / 2], [mx - 14, mz - 4, Math.PI / 2], [mx + 14, mz + 2, -Math.PI / 2], [mx + 14, mz - 4, -Math.PI / 2]]) {
    parkBench(m, world, bx, bz, bh);
  }
  for (const [lx, lz] of [[mx - 15, mz - 9], [mx + 15, mz - 9], [mx - 15, mz + 9], [mx + 15, mz + 9]]) {
    parkLamp(m, world, lx, lz, 5.2);
  }

  // === NİLÜFER BELEDİYESİ BUILDING FRONT (2221, 412, north facade facing Cumhuriyet Meydanı) ===
  const bel = nearestBuilding(world, 2221, 412, 40);
  if (bel) {
    // Find the longest north-facing front edge (nz < -0.5) facing Cumhuriyet Meydanı
    let front = null;
    for (let i = 0; i < bel.n; i++) {
      const j = (i + 1) % bel.n;
      const ax = bel.pts[i * 2], az = bel.pts[i * 2 + 1];
      const bx = bel.pts[j * 2], bz = bel.pts[j * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 14) continue;
      let nx = -(bz - az) / L, nz = (bx - ax) / L;
      const midx = (ax + bx) / 2, midz = (az + bz) / 2;
      if ((midx - bel.x) * nx + (midz - bel.z) * nz < 0) { nx = -nx; nz = -nz; }
      if (nz < -0.45 && (!front || L > front.L)) front = { ax, az, bx, bz, midx, midz, nx, nz, L };
    }
    if (front) {
      const fy = GROUND(world, front.midx + front.nx * 2.5, front.midz + front.nz * 2.5);
      const ry = Math.atan2(front.nx, front.nz);
      const topY = bel.top;
      // Glass-and-steel municipal entrance portico + steps + illuminated rooftop sign
      m.at(front.midx, fy, front.midz, ry, () => {
        // Broad entrance steps & podium
        use(m, 'plain', 0xd7d1c4, 0.94);
        m.box(0, 0.14, 2.2, 13.5, 0.28, 4.4);
        // Portico columns
        use(m, 'steel', 0x3b4852, 0.82);
        for (const sx of [-5.8, -2.2, 2.2, 5.8]) m.tube(sx, 0.25, 4.0, 0.22, 0.2, 4.6, 8, false);
        // Modern blue-and-glass entrance canopy
        use(m, 'plain', 0x164a85, 0.85);
        m.box(0, 5.0, 2.2, 14.5, 0.72, 4.8);
        use(m, 'glass', 0x5c859e, 0.88);
        m.box(0, 4.78, 2.2, 13.6, 0.1, 4.2);
        // Canopy under-lights
        m.data = [0, 0.35, 0, 1];
        m.color = [1, 0.95, 0.84];
        for (const sx of [-4, 0, 4]) m.box(sx, 4.6, 2.4, 1.8, 0.08, 0.4);
        // Rooftop parapet sign frame
        const roofH = topY - fy + 1.35;
        use(m, 'plain', 0x144985, 0.88);
        m.box(0, roofH, 0.35, 16.4, 2.6, 0.45);
      });
      // Illuminated facade sign on both canopy fascia and rooftop!
      sm.at(front.midx, fy, front.midz, ry, () => {
        addSignQuad(sm, 10.6, 1.3, 5.05, 4.65, uv.belediye, 0.85, false);
        addSignQuad(sm, 15.8, 2.3, topY - fy + 1.35, 0.62, uv.belediye, 0.9, false);
      });
      // 3 formal flagpoles flanking the municipal entrance
      const tx = -front.nz, tz = front.nx;
      for (const s of [-9.5, -7.2, 9.5]) {
        const fx = front.midx + front.nx * 5.8 + tx * s;
        const fz = front.midz + front.nz * 5.8 + tz * s;
        flagpole(m, sm, world, fx, fz, 11.2, ry + 0.4, s < 0 ? uv.tr_flag : uv.nil_flag);
      }
      world.niluferBelediyesi = { x: front.midx, z: front.midz, heading: ry };
    }
  }

  // Also add clean Kaymakamlık A Blok sign on the building west of Cumhuriyet Meydanı (2154, 304)
  const kayA = nearestBuilding(world, 2154, 304, 30);
  if (kayA) {
    const sy = kayA.top + 1.1;
    m.at(kayA.x, sy, kayA.z1 + 0.3, 0, () => {
      use(m, 'plain', 0x9e1920, 0.88);
      m.box(0, 0, 0, 12.2, 2.1, 0.4);
    });
    sm.at(kayA.x, sy, kayA.z1 + 0.3, 0, () => addSignQuad(sm, 11.8, 1.85, 0, 0.24, uv.kaymakam, 0.85, false));
  }

  flushParts(parent, 'cumhuriyet_belediye', m, sm, mats, signMat, 520, true);
  world.cumhuriyetMeydani = { x: mx, z: mz };
}

/* ---------- 5. KAYMAKAMLIK (2033, 344) signs and flags ---------- */

function buildKaymakamlik(world, mats, signMat, uv, parent) {
  const b = nearestBuilding(world, 2036, 345, 35);
  if (!b) return;
  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });

  // Find front edge facing the street (NW edge: nz < -0.5, closest to road)
  let front = null, yardEdge = null;
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const ax = b.pts[i * 2], az = b.pts[i * 2 + 1];
    const bx = b.pts[j * 2], bz = b.pts[j * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az);
    let nx = -(bz - az) / L, nz = (bx - ax) / L;
    const midx = (ax + bx) / 2, midz = (az + bz) / 2;
    if ((midx - b.x) * nx + (midz - b.z) * nz < 0) { nx = -nx; nz = -nz; }
    if (nz < -0.5 && (!front || L > front.L)) front = { midx, midz, nx, nz, L };
    if (nx > 0.5 && (!yardEdge || L > yardEdge.L)) yardEdge = { midx, midz, nx, nz, L };
  }
  if (!front) return;

  const fy = GROUND(world, front.midx + front.nx * 1.5, front.midz + front.nz * 1.5);
  const ry = Math.atan2(front.nx, front.nz);
  // Entrance canopy projecting only 2.2m over sidewalk (staying well off asphalt!) + upper facade official sign
  m.at(front.midx, fy, front.midz, ry, () => {
    use(m, 'plain', 0x9e1920, 0.88);
    m.box(0, 4.7, 1.15, 9.6, 1.15, 2.3);
    use(m, 'steel', 0x3b3f42, 0.85);
    for (const sx of [-4.2, 4.2]) m.tube(sx, 0, 2.0, 0.14, 0.14, 4.5, 6, false);
    m.data = [0, 0.35, 0, 1];
    m.color = [1, 0.94, 0.8];
    m.box(0, 4.1, 1.2, 5.2, 0.08, 0.35);
    // High roofline sign visible down the avenue
    const topH = b.top - fy + 1.15;
    use(m, 'plain', 0x9e1920, 0.88);
    m.box(0, topH, 0.3, 12.8, 2.2, 0.45);
  });
  sm.at(front.midx, fy, front.midz, ry, () => {
    addSignQuad(sm, 9.0, 1.05, 4.72, 2.34, uv.kaymakam, 0.85, false);
    addSignQuad(sm, 12.2, 1.95, b.top - fy + 1.15, 0.56, uv.kaymakam, 0.9, false);
  });

  // 3 tall official flagpoles on the open yard beside the building (never on asphalt)
  const baseSpot = yardEdge
    ? { x: yardEdge.midx + yardEdge.nx * 3.5, z: yardEdge.midz + yardEdge.nz * 3.5 }
    : { x: front.midx + front.nx * 2.5, z: front.midz + front.nz * 2.5 };
  const tx = yardEdge ? -yardEdge.nz : -front.nz;
  const tz = yardEdge ? yardEdge.nx : front.nx;
  for (let i = -1; i <= 1; i++) {
    const p = findSpot(world, baseSpot.x + tx * i * 3.2, baseSpot.z + tz * i * 3.2, 8, (x, z) => offRoad(world, x, z, 0.8), 1);
    if (p) flagpole(m, sm, world, p.x, p.z, i === 0 ? 11.5 : 9.8, ry + 0.3, uv.tr_flag);
  }

  flushParts(parent, 'kaymakamlik', m, sm, mats, signMat, 480, true);
  world.kaymakamlik = { x: front.midx, z: front.midz, heading: ry };
}

/* ---------- 6. KARAMAN CEMETERIES (2814, 351) and (3377, 376) ---------- */

function cypress(m, world, x, z, h) {
  const y = world.terrain(x, z);
  use(m, 'plain', 0x5c4632, 0.94);
  m.tube(x, y - 0.3, z, 0.24, 0.16, 1.8, 6, false);
  // Multi-tiered dark-green Mediterranean cypress spire
  const tiers = [
    [1.3, 1.15, 0.95, 2.4, 0x1d4727],
    [3.3, 0.95, 0.7, 2.6, 0x22522d],
    [5.5, 0.72, 0.42, 2.5, 0x1b4224],
    [7.6, 0.44, 0.08, 2.6, 0x255731],
  ];
  const sc = h / 10.2;
  for (const [oy, r0, r1, th, col] of tiers) {
    use(m, 'plain', col, 0.94);
    m.tube(x, y + oy * sc, z, r0 * sc, r1 * sc, th * sc, 7, false);
  }
  world.solid.addPost(x, z, 0.45, y - 0.5, y + 3, 'cypress');
}

/** `keep` = [x, z, r] stays free of graves, `cypresses: false` leaves the trees to the map. */
export function buildOneCemetery(world, mats, signMat, uv, parent, targetX, targetZ, idx, rng, { name = `karaman_cemetery_${idx}`, keep = null, cypresses = true } = {}) {
  let area = null, best = 1e9;
  for (const a of world.areas ?? []) {
    if (a[0] !== 'cemetery') continue;
    const bx = polyBounds(a[3]);
    const d = Math.hypot((bx.x0 + bx.x1) / 2 - targetX, (bx.z0 + bx.z1) / 2 - targetZ);
    if (d < best) { best = d; area = a; }
  }
  if (!area) return null;

  const flat = area[3];
  const n = (flat.length - 2) / 2;
  const poly = new Float32Array(n * 2);
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    poly[i * 2] = flat[i * 2];
    poly[i * 2 + 1] = flat[i * 2 + 1];
    cx += poly[i * 2];
    cz += poly[i * 2 + 1];
  }
  cx /= n; cz /= n;

  // Inset vertices slightly so walls stay cleanly inside the cemetery parcel off the road
  const pts = [];
  for (let i = 0; i < n; i++) {
    const px = poly[i * 2], pz = poly[i * 2 + 1];
    const dx = cx - px, dz = cz - pz;
    const L = Math.hypot(dx, dz) || 1;
    pts.push([px + (dx / L) * 1.1, pz + (dz / L) * 1.1]);
  }

  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });

  // Pick gate edge: edge closest to a road with a clean off-road midpoint
  let gateEdge = 0, gateD = 1e9;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 8) continue;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (!offRoad(world, mx, mz, 1.5)) continue;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = ((b[0] - a[0]) / l) * 2.4, uz = ((b[1] - a[1]) / l) * 2.4;
    if (!offRoad(world, mx + ux, mz + uz, 0.7) || !offRoad(world, mx - ux, mz - uz, 0.7)) continue;   // both piers
    const rd = world.nearestRoad(mx, mz);
    const d = rd ? rd.d : 99;
    if (d < gateD) { gateD = d; gateEdge = i; }
  }

  // Perimeter stone walls + piers + ornamental gate
  let gatePos = null;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
    let nx = -tz, nz = tx;
    const midx = (a[0] + b[0]) / 2, midz = (a[1] + b[1]) / 2;
    if ((midx - cx) * nx + (midz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    const segs = Math.max(1, Math.round(L / 4.2));
    for (let q = 0; q < segs; q++) {
      const t0 = q / segs, t1 = (q + 1) / segs;
      const x0 = a[0] + tx * L * t0, z0 = a[1] + tz * L * t0;
      const x1 = a[0] + tx * L * t1, z1 = a[1] + tz * L * t1;
      const qmx = (x0 + x1) / 2, qmz = (z0 + z1) / 2;
      // Leave a 4.6 m open gate bay at the middle of gateEdge
      if (i === gateEdge && Math.hypot(qmx - midx, qmz - midz) < 2.6) continue;
      if (!offRoad(world, x0, z0, 0.7) || !offRoad(world, x1, z1, 0.7) || !offRoad(world, qmx, qmz, 0.7)) continue;
      const y0 = world.terrain(x0, z0), y1 = world.terrain(x1, z1);
      const wallH = 1.8;
      const th = 0.22;
      use(m, 'plain', 0xc9c2b2, 0.95);
      quadOut(m, [x0 + nx * th, y0 - 1.2, z0 + nz * th], [x1 + nx * th, y1 - 1.2, z1 + nz * th], [x1 + nx * th, y1 + wallH, z1 + nz * th], [x0 + nx * th, y0 + wallH, z0 + nz * th], nx, 0, nz);
      quadOut(m, [x1 - nx * th, y1 - 1.2, z1 - nz * th], [x0 - nx * th, y0 - 1.2, z0 - nz * th], [x0 - nx * th, y0 + wallH, z0 - nz * th], [x1 - nx * th, y1 + wallH, z1 - nz * th], -nx, 0, -nz);
      use(m, 'plain', 0xa9a295, 0.96);
      quadOut(m, [x0 - nx * (th + 0.06), y0 + wallH, z0 - nz * (th + 0.06)], [x0 + nx * (th + 0.06), y0 + wallH, z0 + nz * (th + 0.06)],
        [x1 + nx * (th + 0.06), y1 + wallH, z1 + nz * (th + 0.06)], [x1 - nx * (th + 0.06), y1 + wallH, z1 - nz * (th + 0.06)], 0, 1, 0);
      // Masonry pilaster every 2nd bay (skip right next to gate piers so the junction stays crisp)
      if (q % 2 === 0 && !(i === gateEdge && Math.hypot(x0 - midx, z0 - midz) < 3.6)) {
        m.box(x0, y0 + wallH / 2 - 0.1, z0, 0.62, wallH + 0.65, 0.62);
      }
      world.solid.addSeg(x0, z0, x1, z1, Math.min(y0, y1) - 1, Math.max(y0, y1) + wallH, 'cemetery-wall');
    }
    if (i === gateEdge) {
      const gy = world.terrain(midx, midz);
      const ry = Math.atan2(nx, nz);
      gatePos = { x: midx, z: midz, heading: ry };
      m.at(midx, gy, midz, ry, () => {
        use(m, 'plain', 0xd3ccbc, 0.95);
        for (const s of [-2.4, 2.4]) {
          m.box(s, 1.5, 0, 0.78, 4.0, 0.78);
          m.box(s, 3.62, 0, 0.94, 0.24, 0.94);
        }
        // Ornamental stone & iron arch lintel over gate
        use(m, 'plain', 0x2f3d34, 0.9);
        m.box(0, 3.5, 0, 5.4, 0.9, 0.34);
        // Open openwork wrought-iron double gate leaves swung inward (slender bars, not solid slabs!)
        use(m, 'iron', 0x242827, 0.85);
        for (const s of [-1, 1]) {
          const gx = s * 2.02;
          m.box(gx, 0.35, -0.95, 0.06, 0.08, 1.8);
          m.box(gx, 1.25, -0.95, 0.06, 0.07, 1.8);
          m.box(gx, 2.15, -0.95, 0.06, 0.08, 1.8);
          for (let b = 0; b <= 6; b++) {
            const bz = -0.12 - b * 0.28;
            m.box(gx, 1.25, bz, 0.045, 2.05, 0.045);
          }
        }
      });
      sm.at(midx, gy + 3.5, midz, ry, () => addSignQuad(sm, 4.4, 0.72, 0, 0.2, uv.mezarlik, 0.55, true));
      for (const s of [-2.4, 2.4]) world.solid.addPost(midx + tx * s, midz + tz * s, 0.45, gy - 0.5, gy + 3.5, 'cemetery-gate');
    }
  }

  // Tall Mediterranean cypresses along the interior perimeter
  for (let i = 0; cypresses && i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cnt = Math.max(1, Math.floor(L / 9.5));
    for (let q = 0; q < cnt; q++) {
      const t = (q + 0.5) / cnt;
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[1] + (b[1] - a[1]) * t;
      const dx = cx - px, dz = cz - pz, dl = Math.hypot(dx, dz) || 1;
      const tx0 = px + (dx / dl) * 2.6, tz0 = pz + (dz / dl) * 2.6;
      if (gatePos && Math.hypot(tx0 - gatePos.x, tz0 - gatePos.z) < 5.5) continue;
      if (!pointInPoly(poly, tx0, tz0, n) || !offRoad(world, tx0, tz0, 1.4)) continue;
      cypress(m, world, tx0, tz0, 8.5 + rng() * 4.2);
    }
  }

  // Neat rows of plain marble/limestone gravestones WITHOUT names!
  const bnd = polyBounds(poly);
  const graveCols = [0xb4b1a7, 0xa6a399, 0x98968e, 0xbfbab0, 0x8f8a80];
  let stones = 0;
  for (let gx = bnd.x0 + 3.8; gx <= bnd.x1 - 3.8; gx += 3.6) {
    // Leave a quiet central north-south walkway near centroid
    if (Math.abs(gx - cx) < 1.9) continue;
    for (let gz = bnd.z0 + 3.6; gz <= bnd.z1 - 3.6; gz += 2.6) {
      if (gatePos && Math.hypot(gx - gatePos.x, gz - gatePos.z) < 5.2) continue;
      if (keep && Math.hypot(gx - keep[0], gz - keep[1]) < keep[2]) continue;
      if (!pointInPoly(poly, gx, gz, n) || !offRoad(world, gx, gz, 1.3)) continue;
      // Ensure grave stays comfortably inside inset perimeter
      let nearEdge = false;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const t = clamp(((gx - a[0]) * dx + (gz - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if (Math.hypot(gx - a[0] - dx * t, gz - a[1] - dz * t) < 3.2) { nearEdge = true; break; }
      }
      if (nearEdge) continue;
      if (rng() < 0.14) continue;
      const gy = world.terrain(gx, gz);
      const col = graveCols[Math.floor(rng() * graveCols.length)];
      const hHead = 0.82 + rng() * 0.34;
      m.at(gx, gy, gz, 0.25, () => {
        // Low marble grave curb frame
        use(m, 'plain', col, 0.95);
        m.box(0, -0.135, 0, 1.85, 0.83, 0.88);
        use(m, 'plain', 0x625a48, 0.96);
        m.box(0, 0.26, 0, 1.55, 0.06, 0.62);
        // Plain vertical headstone (no text/names) + smaller footstone
        use(m, 'plain', col, 0.93);
        m.box(-0.82, 0.28 + hHead / 2, 0, 0.12, hHead, 0.52);
        m.box(0.82, 0.28 + hHead * 0.32, 0, 0.1, hHead * 0.62, 0.4);
      });
      stones++;
    }
  }

  flushParts(parent, name, m, sm, mats, signMat, 440, true);
  return { cx, cz, gate: gatePos, stones };
}

/* ---------- 7. ABDAL KÖPRÜSÜ (4540, 490): historic Ottoman multi-arch stone bridge + Nilüfer creek ---------- */

function buildAbdalKoprusu(world, mats, signMat, uv, parent) {
  // Match exact alignment of footbridge 8 (Abdal Köprüsü in OSM): SE (4566,540) -> mid (4538,485) -> NW (4515,439)
  let pts = [[4565.97, 539.7], [4538.08, 485.19], [4514.86, 438.65]];
  for (let i = 0; i < (world.footbridges ?? []).length; i++) {
    const f = world.footbridges[i][1];
    if (f.length >= 4 && Math.hypot(f[0] - ABDAL.x, f[1] - ABDAL.z) < 25) {
      pts = [];
      for (let k = 0; k < f.length; k += 2) pts.push([f[k], f[k + 1]]);
      break;
    }
  }

  // Straightened bridge axis from SE abutment A to NW abutment B
  const A = pts[0], B = pts[pts.length - 1];
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L;
  const nx = -uz, nz = ux; // perpendicular to bridge (roughly along Nilüfer creek!)
  const midX = (A[0] + B[0]) / 2, midZ = (A[1] + B[1]) / 2;

  // Graceful Ottoman cambered profile: ground at ends -> +4.0m crown over the central Nilüfer creek
  const deckY = (s) => {
    const t = clamp(s / L, 0, 1);
    const x = A[0] + ux * s, z = A[1] + uz * s;
    const g = world.terrain(x, z) + 0.12;
    return g + Math.sin(t * Math.PI) * 3.95;
  };
  const atS = (s, lat = 0) => [A[0] + ux * s + nx * lat, A[1] + uz * s + nz * lat];

  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });
  const STONE_A = 0xc9beab;
  const STONE_B = 0xb4a792;
  const STONE_C = 0x9b8f7c;
  const BRICK_V = 0x9e5940;
  const COBBLE = 0x8e8679;

  // 1. Stone-lined Nilüfer Creek canal flowing cleanly underneath the arches (always above local terrain, zero grass bleed!)
  const creekHalfW = 9.2;
  const creekMin = -34, creekMax = 36;
  const cSteps = 20;
  const bankY = (v) => {
    const w = Math.sin(v * 0.05) * 3.2;
    const pL = atS(L * 0.5 + w - creekHalfW, v);
    const pM = atS(L * 0.5 + w, v);
    const pR = atS(L * 0.5 + w + creekHalfW, v);
    return Math.max(world.terrain(pL[0], pL[1]), world.terrain(pM[0], pM[1]), world.terrain(pR[0], pR[1])) + 0.42;
  };
  for (let i = 0; i < cSteps; i++) {
    const v0 = creekMin + ((creekMax - creekMin) * i) / cSteps;
    const v1 = creekMin + ((creekMax - creekMin) * (i + 1)) / cSteps;
    const w0 = Math.sin(v0 * 0.05) * 3.2;
    const w1 = Math.sin(v1 * 0.05) * 3.2;
    const p0L = atS(L * 0.5 + w0 - creekHalfW, v0), p0R = atS(L * 0.5 + w0 + creekHalfW, v0);
    const p1L = atS(L * 0.5 + w1 - creekHalfW, v1), p1R = atS(L * 0.5 + w1 + creekHalfW, v1);
    const mid0 = atS(L * 0.5 + (w0 + w1) / 2, (v0 + v1) / 2);
    if (!offRoad(world, mid0[0], mid0[1], creekHalfW * 0.85)) continue;
    if (!offRoad(world, p0L[0], p0L[1], 1.4) || !offRoad(world, p0R[0], p0R[1], 1.4) ||
      !offRoad(world, p1L[0], p1L[1], 1.4) || !offRoad(world, p1R[0], p1R[1], 1.4)) continue;
    const wy0 = bankY(v0), wy1 = bankY(v1);
    const wallTop0 = wy0 + 0.36, wallTop1 = wy1 + 0.36;
    // Continuous reflective creek water surface elevated cleanly above the meadow slope inside stone canal walls
    use(m, 'gloss', 0x225a66, 0.92);
    quadOut(m, [p0L[0], wy0, p0L[1]], [p0R[0], wy0, p0R[1]], [p1R[0], wy1, p1R[1]], [p1L[0], wy1, p1L[1]], 0, 1, 0);
    // Masonry canal embankment walls along both banks (top coping + inner face + outer ground skirt)
    for (const [b0, b1, sgn] of [[p0L, p1L, -1], [p0R, p1R, 1]]) {
      const o0 = [b0[0] + ux * sgn * 0.85, b0[1] + uz * sgn * 0.85];
      const o1 = [b1[0] + ux * sgn * 0.85, b1[1] + uz * sgn * 0.85];
      use(m, 'plain', STONE_B, 0.95);
      quadOut(m, [b0[0], wallTop0, b0[1]], [b1[0], wallTop1, b1[1]], [o1[0], wallTop1, o1[1]], [o0[0], wallTop0, o0[1]], 0, 1, 0);
      use(m, 'plain', STONE_C, 0.96);
      quadOut(m, [o0[0], wy0 - 1.1, o0[1]], [o1[0], wy1 - 1.1, o1[1]], [o1[0], wallTop1, o1[1]], [o0[0], wallTop0, o0[1]], ux * sgn, 0, uz * sgn);
      quadOut(m, [b1[0], wy1 - 0.1, b1[1]], [b0[0], wy0 - 0.1, b0[1]], [b0[0], wallTop0, b0[1]], [b1[0], wallTop1, b1[1]], -ux * sgn, 0, -uz * sgn);
    }
  }

  // 2. Ottoman Stone Bridge: 9 pointed masonry arches, piers with triangular cutwaters, spandrels, parapets & cobble deck
  const halfW = 2.4; // 4.8 m total bridge width
  const parW = 0.36;
  const parH = 0.95;
  const arches = 9;
  const rampL = 11.0; // solid masonry approach ramps at each end
  const archSpan = (L - rampL * 2) / arches;

  // Continuous walkable cobblestone deck & stone parapets along the full length
  const deckSegs = 44;
  for (let i = 0; i < deckSegs; i++) {
    const s0 = (L * i) / deckSegs, s1 = (L * (i + 1)) / deckSegs;
    const y0 = deckY(s0), y1 = deckY(s1);
    const aL = atS(s0, -halfW), aR = atS(s0, halfW);
    const bL = atS(s1, -halfW), bR = atS(s1, halfW);
    // Cobblestone road deck
    use(m, 'plain', i % 2 ? COBBLE : 0x999082, 0.95);
    quadOut(m, [aL[0], y0, aL[1]], [aR[0], y0, aR[1]], [bR[0], y1, bR[1]], [bL[0], y1, bL[1]], 0, 1, 0);
    // Underside of approach ramps & arch crowns
    use(m, 'plain', STONE_C, 0.95);
    quadOut(m, [aR[0], y0 - 0.55, aR[1]], [aL[0], y0 - 0.55, aL[1]], [bL[0], y1 - 0.55, bL[1]], [bR[0], y1 - 0.55, bR[1]], 0, -1, 0);
    // Stone parapets on both sides (outer face, inner face, stone coping top)
    for (const sgn of [-1, 1]) {
      const latIn = sgn * (halfW - parW);
      const latOut = sgn * halfW;
      const p0i = atS(s0, latIn), p1i = atS(s1, latIn);
      const p0o = atS(s0, latOut), p1o = atS(s1, latOut);
      use(m, 'plain', STONE_A, 0.95);
      quadOut(m, [p0o[0], y0 - 0.35, p0o[1]], [p1o[0], y1 - 0.35, p1o[1]], [p1o[0], y1 + parH, p1o[1]], [p0o[0], y0 + parH, p0o[1]], nx * sgn, 0, nz * sgn);
      quadOut(m, [p1i[0], y1, p1i[1]], [p0i[0], y0, p0i[1]], [p0i[0], y0 + parH, p0i[1]], [p1i[0], y1 + parH, p1i[1]], -nx * sgn, 0, -nz * sgn);
      use(m, 'plain', STONE_B, 0.95);
      quadOut(m, [p0i[0], y0 + parH, p0i[1]], [p0o[0], y0 + parH, p0o[1]], [p1o[0], y1 + parH, p1o[1]], [p1i[0], y1 + parH, p1i[1]], 0, 1, 0);
    }
    // Walkable deck floor & parapet collision
    const c0 = atS(s0, 0), c1 = atS(s1, 0);
    stripFloor(world, c0[0], c0[1], c1[0], c1[1], y0, y1, halfW * 2 - 0.4);
    for (const sgn of [-1, 1]) {
      const w0 = atS(s0, sgn * (halfW - 0.15)), w1 = atS(s1, sgn * (halfW - 0.15));
      world.solid.addSeg(w0[0], w0[1], w1[0], w1[1], Math.min(y0, y1), Math.max(y0, y1) + parH + 0.3, 'abdal-parapet');
    }
  }

  (world.walks ??= []).push(Array.from({ length: 12 }, (_, i) => (L * i) / 11).map((s) => {
    const [x, z] = atS(s);
    return [x, deckY(s), z];
  }));

  // Solid stone abutments at both ends (0..rampL and L-rampL..L)
  for (const [s0, s1] of [[0, rampL], [L - rampL, L]]) {
    const p0L = atS(s0, -halfW), p0R = atS(s0, halfW), p1L = atS(s1, -halfW), p1R = atS(s1, halfW);
    const y0 = deckY(s0), y1 = deckY(s1);
    const g0 = world.terrain(p0L[0], p0L[1]) - 0.6, g1 = world.terrain(p1L[0], p1L[1]) - 0.6;
    use(m, 'plain', STONE_B, 0.96);
    quadOut(m, [p0L[0], g0, p0L[1]], [p1L[0], g1, p1L[1]], [p1L[0], y1, p1L[1]], [p0L[0], y0, p0L[1]], -nx, 0, -nz);
    quadOut(m, [p1R[0], g1, p1R[1]], [p0R[0], g0, p0R[1]], [p0R[0], y0, p0R[1]], [p1R[0], y1, p1R[1]], nx, 0, nz);
  }

  // 9 pointed Ottoman stone arches & masonry piers with triangular cutwaters (selyaran)
  const pierW = 1.65;
  for (let k = 0; k < arches; k++) {
    const sStart = rampL + k * archSpan;
    const sEnd = sStart + archSpan;
    const sA0 = sStart + pierW / 2;
    const sA1 = sEnd - pierW / 2;
    const span = sA1 - sA0;
    const yMid = deckY((sA0 + sA1) / 2);
    const gMid = world.terrain(...atS((sA0 + sA1) / 2, 0));
    const archCrown = yMid - 0.55;
    const springY = Math.min(archCrown - 0.9, gMid + 0.75);
    const archH = Math.max(0.7, archCrown - springY);

    // Arch spandrel walls & vaulted stone barrel underside (8 curved arch segments)
    const aSegs = 8;
    for (let q = 0; q < aSegs; q++) {
      const f0 = q / aSegs, f1 = (q + 1) / aSegs;
      const sa0 = sA0 + span * f0, sa1 = sA0 + span * f1;
      // Pointed Ottoman arch profile: slightly sharper apex than semicircle
      const hCurve = (f) => {
        const u = Math.abs(f - 0.5) * 2;
        return Math.pow(Math.max(0, 1 - u * u), 0.72);
      };
      const ya0 = springY + archH * hCurve(f0);
      const ya1 = springY + archH * hCurve(f1);
      const yd0 = deckY(sa0), yd1 = deckY(sa1);
      const a0L = atS(sa0, -halfW), a0R = atS(sa0, halfW);
      const a1L = atS(sa1, -halfW), a1R = atS(sa1, halfW);
      // Alternating Ottoman red-brick & cut-limestone voussoir arch ring bands along arch rim
      use(m, 'plain', q % 2 ? BRICK_V : 0xd9d0be, 0.94);
      const vr = 0.34;
      quadOut(m, [a0L[0] - nx * 0.08, ya0, a0L[1] - nz * 0.08], [a1L[0] - nx * 0.08, ya1, a1L[1] - nz * 0.08],
        [a1L[0] - nx * 0.08, ya1 + vr, a1L[1] - nz * 0.08], [a0L[0] - nx * 0.08, ya0 + vr, a0L[1] - nz * 0.08], -nx, 0, -nz);
      quadOut(m, [a1R[0] + nx * 0.08, ya1, a1R[1] + nz * 0.08], [a0R[0] + nx * 0.08, ya0, a0R[1] + nz * 0.08],
        [a0R[0] + nx * 0.08, ya0 + vr, a0R[1] + nz * 0.08], [a1R[0] + nx * 0.08, ya1 + vr, a1R[1] + nz * 0.08], nx, 0, nz);
      // Spandrel stone walls above the arch curve on both faces
      use(m, 'plain', q % 2 ? STONE_A : STONE_B, 0.96);
      quadOut(m, [a0L[0], ya0 + vr, a0L[1]], [a1L[0], ya1 + vr, a1L[1]], [a1L[0], yd1, a1L[1]], [a0L[0], yd0, a0L[1]], -nx, 0, -nz);
      quadOut(m, [a1R[0], ya1 + vr, a1R[1]], [a0R[0], ya0 + vr, a0R[1]], [a0R[0], yd0, a0R[1]], [a1R[0], yd1, a1R[1]], nx, 0, nz);
      // Recessed stone arch barrel soffit (underside)
      use(m, 'plain', STONE_C, 0.96);
      quadOut(m, [a0R[0], ya0, a0R[1]], [a0L[0], ya0, a0L[1]], [a1L[0], ya1, a1L[1]], [a1R[0], ya1, a1R[1]], 0, -1, 0);
    }

    // Masonry pier at sStart (and final pier at sEnd for last arch)
    const pierList = k === arches - 1 ? [sStart, sEnd] : [sStart];
    for (const sp of pierList) {
      const pc = atS(sp, 0);
      const pg = world.terrain(pc[0], pc[1]) - 0.8;
      const py = deckY(sp);
      const h = py - pg;
      m.at(pc[0], pg, pc[1], Math.atan2(ux, uz), () => {
        use(m, 'plain', STONE_B, 0.96);
        m.box(0, h / 2, 0, halfW * 2 + 0.12, h, pierW);
        // Triangular pointed upstream & downstream cutwaters (selyaran) with pyramidal cap
        use(m, 'plain', STONE_C, 0.96);
        const cwH = Math.max(1.2, h * 0.62);
        for (const sgn of [-1, 1]) {
          const bx = sgn * halfW;
          const tipX = sgn * (halfW + 1.45);
          quadOut(m, [bx, 0, -pierW / 2], [tipX, 0, 0], [tipX, cwH, 0], [bx, cwH, -pierW / 2], sgn, 0, -1);
          quadOut(m, [tipX, 0, 0], [bx, 0, pierW / 2], [bx, cwH, pierW / 2], [tipX, cwH, 0], sgn, 0, 1);
          triOut(m, [bx, cwH, -pierW / 2], [tipX, cwH, 0], [bx, cwH + 0.55, 0], sgn, 0.7, -0.5);
          triOut(m, [tipX, cwH, 0], [bx, cwH, pierW / 2], [bx, cwH + 0.55, 0], sgn, 0.7, 0.5);
        }
      });
      world.solid.addPost(pc[0], pc[1], 1.2, pg, py - 0.6, 'abdal-pier');
    }
  }

  // Historic carved stone inscription tablet (kitabe) at bridge midpoint + warm Ottoman lanterns along parapets
  const midY = deckY(L * 0.5);
  const kPos = atS(L * 0.5, -halfW - 0.18);
  const hBridge = Math.atan2(nx, nz);
  m.at(kPos[0], midY, kPos[1], hBridge, () => {
    use(m, 'plain', STONE_A, 0.95);
    m.box(0, 1.35, 0, 2.5, 1.5, 0.42);
    use(m, 'plain', STONE_B, 0.95);
    m.box(0, 2.2, 0, 2.75, 0.24, 0.52);
  });
  sm.at(kPos[0], midY + 1.35, kPos[1], hBridge, () => addSignQuad(sm, 2.2, 1.15, 0, 0.24, uv.abdal, 0.5, true));

  // Vintage Ottoman iron lamp posts along the bridge parapets (skip midpoint so kitabe inscription tablet is unobstructed!)
  for (const frac of [0.16, 0.34, 0.66, 0.84]) {
    const s = L * frac;
    const ly = deckY(s) + parH;
    for (const sgn of [-1, 1]) {
      const lp = atS(s, sgn * (halfW - 0.18));
      use(m, 'iron', 0x282b2b, 0.85);
      m.tube(lp[0], ly, lp[1], 0.06, 0.045, 2.2, 6, false);
      m.data = [0, 0.3, 0, 1];
      m.color = [1, 0.88, 0.62];
      m.box(lp[0], ly + 2.35, lp[1], 0.28, 0.38, 0.28);
    }
  }

  flushParts(parent, 'abdal_koprusu', m, sm, mats, signMat, 560, true);
  world.abdalKoprusu = { x: midX, z: midZ, A, B, length: L, deckY: (s) => deckY(s) };
}

/* ---------- 8. UNFINISHED HOSPITAL (4582, 1274) with tower cranes, scaffolding & hoarding ---------- */

function buildTowerCrane(m, world, x, z, H, heading) {
  const g = world.terrain(x, z);
  const baseY = g + 0.6;
  use(m, 'plain', 0x9c9b94, 0.95);
  m.box(x, g + 0.25, z, 3.0, 1.0, 3.0);
  const half = 0.72;
  const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
  const panels = Math.max(7, Math.round(H / 4.2));
  use(m, 'plain', 0xdca71c, 0.85);
  for (let p = 0; p < panels; p++) {
    const y0 = baseY + (H * p) / panels;
    const y1 = baseY + (H * (p + 1)) / panels;
    for (let q = 0; q < 4; q++) {
      const [cx, cz] = corners[q], [nx, nz] = corners[(q + 1) % 4];
      bar(m, [x + cx, y0, z + cz], [x + cx, y1, z + cz], 0.11, 0.11);
      if (p > 0) bar(m, [x + cx, y0, z + cz], [x + nx, y0, z + nz], 0.07, 0.07);
      bar(m, [x + cx, y0, z + cz], [x + nx, y1, z + nz], 0.06, 0.06);
    }
  }
  const top = baseY + H;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const W = (lx, y, lz) => [x + cos * lx + sin * lz, y, z - sin * lx + cos * lz];
  const jibL = clamp(H * 0.85, 28, 42);
  const jibY = top + 1.5;
  use(m, 'plain', 0xdca71c, 0.85);
  m.box(x, top + 0.4, z, 2.0, 0.8, 2.0);
  // A-frame cathead spire above slewing unit
  const apex = W(0, jibY + 4.8, 0);
  for (const [cx, cz] of corners) bar(m, W(cx, jibY, cz), apex, 0.09, 0.09);
  // Red aviation warning beacon at apex (glows red at night!)
  m.data = [0, 0.3, 0, 1];
  m.color = [1.0, 0.18, 0.14];
  m.sphere(apex[0], apex[1] + 0.25, apex[2], 0.28, 6, 4);

  // Jib, counter-jib & tension pendants
  use(m, 'plain', 0xdca71c, 0.85);
  const tip = W(0, jibY, jibL), back = W(0, jibY, -jibL * 0.36);
  for (const s of [-1, 1]) {
    bar(m, W(s * 0.5, jibY, -jibL * 0.36), W(s * 0.36, jibY, jibL), 0.1, 0.1);
  }
  bar(m, W(0, jibY + 1.35, 0), tip, 0.085, 0.085);
  bar(m, W(0, jibY + 1.35, 0), back, 0.085, 0.085);
  use(m, 'steel', 0x5d6467, 0.85);
  rod(m, apex, W(0, jibY + 0.6, jibL * 0.72), 0.04, 0.04, 4);
  rod(m, apex, W(0, jibY + 0.4, -jibL * 0.32), 0.045, 0.045, 4);
  use(m, 'plain', 0xdca71c, 0.85);
  const bays = Math.floor(jibL / 3.8);
  for (let q = 0; q < bays; q++) {
    const z0 = (jibL * q) / bays, z1 = (jibL * (q + 1)) / bays;
    for (const s of [-1, 1]) bar(m, W(s * 0.44, jibY, z0), W(0, jibY + 1.25 * (1 - q / bays), z1), 0.055, 0.055);
  }
  // Concrete counterweight & white operator cab
  use(m, 'plain', 0x9c9990, 0.92);
  const cw = W(0, jibY - 0.35, -jibL * 0.33);
  m.at(cw[0], cw[1], cw[2], heading, () => m.box(0, 0, 0, 1.8, 1.4, 2.8));
  use(m, 'plain', 0xebe9df, 0.85);
  const cab = W(1.4, top + 1.9, 0.6);
  m.at(cab[0], cab[1], cab[2], heading, () => {
    m.box(0, 0, 0, 1.25, 1.65, 1.7);
    use(m, 'glass', 0x3b5d69, 0.9);
    m.box(0.55, 0.15, 0.48, 0.22, 1.05, 1.15);
  });
  // Cable & hook
  const tr = W(0, jibY - 0.2, jibL * 0.58);
  const hookY = Math.max(g + 9, top - 16);
  use(m, 'iron', 0x2d3031, 0.85);
  rod(m, tr, [tr[0], hookY, tr[2]], 0.035, 0.035, 4);
  use(m, 'plain', 0xdca71c, 0.85);
  m.box(tr[0], hookY, tr[2], 0.6, 0.55, 0.42);
  world.solid.addPost(x, z, 1.5, g - 1, g + 5, 'crane');
}

function buildUnfinishedHospital(world, mats, signMat, uv, parent) {
  const b = nearestBuilding(world, 4576, 1276, 80);
  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });

  // Two prominent tower cranes flanking the giant unfinished hospital complex
  const c1 = findSpot(world, 4512, 1228, 36, (x, z) => offRoad(world, x, z, 3.2), 2.5) ?? { x: 4512, z: 1228 };
  const c2 = findSpot(world, 4630, 1345, 36, (x, z) => offRoad(world, x, z, 3.2) && Math.hypot(x - c1.x, z - c1.z) > 40, 2.5) ?? { x: 4630, z: 1345 };
  buildTowerCrane(m, world, c1.x, c1.z, 46, 0.85);
  buildTowerCrane(m, world, c2.x, c2.z, 38, -2.1);

  // Exterior steel scaffolding + green construction safety mesh on 2 long exposed facades of the hospital
  if (b) {
    const faces = [];
    for (let i = 0; i < b.n; i++) {
      const j = (i + 1) % b.n;
      const ax = b.pts[i * 2], az = b.pts[i * 2 + 1];
      const bx = b.pts[j * 2], bz = b.pts[j * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 22) continue;
      let nx = -(bz - az) / L, nz = (bx - ax) / L;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if ((mx - b.x) * nx + (mz - b.z) * nz < 0) { nx = -nx; nz = -nz; }
      if (offRoad(world, mx + nx * 1.4, mz + nz * 1.4, 1.2, b)) faces.push({ ax, az, bx, bz, L, nx, nz });
    }
    faces.sort((a, c) => c.L - a.L);
    for (const f of faces.slice(0, 2)) {
      const top = b.top + 1.2;
      const bays = Math.min(20, Math.max(4, Math.round(f.L / 4.2)));
      use(m, 'steel', 0x878d90, 0.85);
      for (let q = 0; q <= bays; q++) {
        const t = q / bays;
        const px = f.ax + (f.bx - f.ax) * t + f.nx * 0.9;
        const pz = f.az + (f.bz - f.az) * t + f.nz * 0.9;
        if (!offRoad(world, px, pz, 0.5, b)) continue;
        const gy = world.terrain(px, pz);
        m.tube(px, gy - 0.3, pz, 0.055, 0.055, top - gy + 0.3, 4, false);
      }
      const A = [f.ax + f.nx * 0.9, f.az + f.nz * 0.9], B = [f.bx + f.nx * 0.9, f.bz + f.nz * 0.9];
      const ya = world.terrain(A[0], A[1]), yb = world.terrain(B[0], B[1]);
      for (let lvl = 1; lvl <= 4; lvl++) {
        const frac = lvl / 4;
        use(m, 'steel', 0x878d90, 0.85);
        bar(m, [A[0], ya + (top - ya) * frac, A[1]], [B[0], yb + (top - yb) * frac, B[1]], 0.08, 0.08);
        // Timber scaffold plank deck + narrow safety handrail band (keeps unfinished building visible behind!)
        use(m, 'plain', 0xa68352, 0.9);
        bar(m, [A[0], ya + (top - ya) * frac + 0.09, A[1]], [B[0], yb + (top - yb) * frac + 0.09, B[1]], 0.36, 0.06);
        if (lvl === 2 || lvl === 4) {
          use(m, 'plain', 0x2e7045, 0.92);
          const yBandA = ya + (top - ya) * frac, yBandB = yb + (top - yb) * frac;
          quadOut(m, [A[0] + f.nx * 0.12, yBandA + 0.1, A[1] + f.nz * 0.12], [B[0] + f.nx * 0.12, yBandB + 0.1, B[1] + f.nz * 0.12],
            [B[0] + f.nx * 0.12, yBandB + 1.05, B[1] + f.nz * 0.12], [A[0] + f.nx * 0.12, yBandA + 1.05, A[1] + f.nz * 0.12], f.nx, 0, f.nz);
        }
      }
      // Diagonal scaffold X-braces
      use(m, 'steel', 0x878d90, 0.85);
      for (let q = 0; q < bays; q += 2) {
        const t0 = q / bays, t1 = Math.min(1, (q + 1) / bays);
        const x0 = f.ax + (f.bx - f.ax) * t0 + f.nx * 0.9, z0 = f.az + (f.bz - f.az) * t0 + f.nz * 0.9;
        const x1 = f.ax + (f.bx - f.ax) * t1 + f.nx * 0.9, z1 = f.az + (f.bz - f.az) * t1 + f.nz * 0.9;
        bar(m, [x0, world.terrain(x0, z0) + 1, z0], [x1, top - 1, z1], 0.05, 0.05);
      }
    }
  }

  // Site office container huts, material stacks, blue corrugated hoarding & project board facing the NW approach
  const boardSpot = findSpot(world, 4504, 1212, 25, (x, z) => offRoad(world, x, z, 3.0), 2);
  if (boardSpot) {
    const by = GROUND(world, boardSpot.x, boardSpot.z);
    const bh = -2.45;
    m.at(boardSpot.x, by, boardSpot.z, bh, () => {
      use(m, 'steel', 0x5c6467, 0.85);
      for (const sx of [-3.4, 3.4]) m.tube(sx, -0.3, 0, 0.12, 0.12, 5.2, 6, false);
      use(m, 'plain', 0x1b477a, 0.88);
      m.box(0, 3.6, 0, 7.6, 2.8, 0.22);
    });
    sm.at(boardSpot.x, by + 3.6, boardSpot.z, bh, () => addSignQuad(sm, 7.2, 2.5, 0, 0.14, uv.const_hosp, 0.5, true));
    world.solid.addPost(boardSpot.x, boardSpot.z, 1.0, by - 0.5, by + 4.8, 'site-board');
  }
  // Stacked concrete blocks & sand pile in the construction yard
  const matSpot = findSpot(world, 4520, 1218, 20, (x, z) => offRoad(world, x, z, 3.5), 2);
  if (matSpot) {
    const my0 = world.terrain(matSpot.x, matSpot.z);
    use(m, 'plain', 0xc9b37e, 0.95);
    m.tube(matSpot.x, my0 - 0.1, matSpot.z, 2.8, 0.2, 1.7, 10, true);
    use(m, 'plain', 0xa6a59e, 0.95);
    m.box(matSpot.x + 4.2, my0 + 0.65, matSpot.z + 1.2, 2.4, 1.3, 1.6);
    m.box(matSpot.x + 4.2, my0 + 0.5, matSpot.z - 1.2, 2.2, 1.0, 1.4);
  }
  const hutSpot = findSpot(world, 4496, 1236, 25, (x, z) => offRoad(world, x, z, 3.5), 2);
  if (hutSpot) {
    const hy = GROUND(world, hutSpot.x, hutSpot.z);
    m.at(hutSpot.x, hy, hutSpot.z, 0.4, () => {
      use(m, 'plain', 0xdfe3e6, 0.9);
      m.box(0, 1.3, 0, 6.2, 2.6, 2.5);
      m.box(0, 3.9, 0, 6.2, 2.6, 2.5);
      use(m, 'plain', 0x1c4c80, 0.85);
      m.box(0, 2.62, 0, 6.4, 0.18, 2.7);
      m.box(0, 5.22, 0, 6.4, 0.18, 2.7);
      use(m, 'glass', 0x4b6e7d, 0.88);
      for (const sy of [1.5, 4.1]) for (const sx of [-1.6, 1.6]) m.box(sx, sy, 1.28, 1.2, 0.95, 0.06);
    });
    world.solid.addPost(hutSpot.x, hutSpot.z, 3.0, hy - 0.5, hy + 5.2, 'site-hut');
  }

  flushParts(parent, 'unfinished_hospital', m, sm, mats, signMat, 650, true);
  world.unfinishedHospital = { cranes: [c1, c2], board: boardSpot };
}

/* ---------- 9 & 10. HOSPITAL & SHOPPING CENTRE ENTRANCE SIGNS ---------- */

function buildEntranceSign(world, mats, signMat, uv, parent, cfg) {
  const m = new Mesher({ extra: true });
  const sm = new Mesher({ extra: true });
  const b = nearestBuilding(world, cfg.x, cfg.z, 65);

  // Pick a visible off-road spot near the preferred approach side of the building
  const targetX = cfg.signX ?? cfg.x;
  const targetZ = cfg.signZ ?? cfg.z;
  const spot = findSpot(world, targetX, targetZ, 32, (x, z) => offRoad(world, x, z, 2.2) && !solidBlocked(world, x, z, GROUND(world, x, z), 1.4), 1.8)
    ?? { x: targetX, z: targetZ };
  const sy = GROUND(world, spot.x, spot.z);
  const road = world.nearestRoad(spot.x, spot.z);
  const heading = cfg.heading ?? (road ? Math.atan2(road.x - spot.x, road.z - spot.z) : 0);

  // Tall modern illuminated entrance totem pylon
  const totH = cfg.mall ? 9.5 : 7.6;
  const totW = cfg.mall ? 3.8 : 3.4;
  m.at(spot.x, sy, spot.z, heading, () => {
    use(m, 'plain', 0xc9c6be, 0.94);
    m.box(0, 0.3, 0, totW + 0.9, 0.6, 1.4);
    use(m, 'plain', cfg.color, 0.86);
    m.box(0, totH / 2 + 0.3, 0, totW, totH, 0.72);
    use(m, 'steel', 0xd5dade, 0.8);
    for (const sx of [-totW / 2 - 0.08, totW / 2 + 0.08]) m.box(sx, totH / 2 + 0.3, 0, 0.16, totH + 0.1, 0.8);
    // Sleek architectural horizontal louvre accent ribs on lower half of totem
    for (let ly = 1.4; ly <= 3.2; ly += 0.45) m.box(0, ly, 0, totW - 0.3, 0.08, 0.78);
    if (!cfg.mall) {
      // Glowing red hospital "H" / ACİL beacon top cap (balanced night luminance, no bloom washout)
      m.data = [0, 0.3, 0, 0.55];
      m.color = [0.88, 0.14, 0.14];
      m.box(0, totH + 0.65, 0, totW * 0.72, 0.55, 0.55);
    } else {
      // Glowing architectural crown strip on shopping centre pylon
      m.data = [0, 0.3, 0, 0.55];
      m.color = [0.95, 0.8, 0.4];
      m.box(0, totH + 0.55, 0, totW + 0.25, 0.35, 0.82);
    }
  });
  sm.at(spot.x, sy, spot.z, heading, () => {
    addSignQuad(sm, totW - 0.18, 1.55, totH - 1.05, 0.39, uv[cfg.uvKey], 0.46, true);
    if (!cfg.mall) {
      addSignQuad(sm, totW - 0.24, 1.38, totH - 2.95, 0.39, uv.acil, 0.48, true);
    }
  });
  world.solid.addPost(spot.x, spot.z, 1.2, sy - 0.5, sy + totH, 'sign-totem');

  // Full architectural entrance upgrade on the target building:
  // - Hospitals: cantilevered ACİL SERVİS ambulance canopy, glazed Poliklinik vestibule, illuminated H cross, rooftop helipad.
  // - Malls: double-height glazed entrance atrium, bronze/teal cantilevered porte-cochère canopy, paved arrival plaza & planters.
  if (b) {
    let bestE = null, bestScore = -1e9;
    for (let i = 0; i < b.n; i++) {
      const j = (i + 1) % b.n;
      const ax = b.pts[i * 2], az = b.pts[i * 2 + 1];
      const bx = b.pts[j * 2], bz = b.pts[j * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 12) continue;
      let nx = -(bz - az) / L, nz = (bx - ax) / L;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if ((mx - b.x) * nx + (mz - b.z) * nz < 0) { nx = -nx; nz = -nz; }
      const toSignX = spot.x - mx, toSignZ = spot.z - mz;
      const d = Math.hypot(toSignX, toSignZ) || 1;
      const align = (toSignX * nx + toSignZ * nz) / d;
      const score = align * 40 + Math.min(L, 45) * 0.4 - d * 0.25;
      if (score > bestScore) { bestScore = score; bestE = { mx, mz, nx, nz, tx: (bx - ax) / L, tz: (bz - az) / L, L }; }
    }
    if (bestE) {
      const ry = Math.atan2(bestE.nx, bestE.nz);
      const sw = clamp(bestE.L * 0.56, 10, cfg.mall ? 20 : 16);
      const sh = cfg.mall ? 3.2 : 2.6;
      const fy = b.top + sh / 2 + 0.35;
      m.at(bestE.mx, fy, bestE.mz, ry, () => {
        use(m, 'plain', cfg.color, 0.88);
        m.box(0, 0, 0.28, sw + 0.5, sh + 0.35, 0.45);
      });
      sm.at(bestE.mx, fy, bestE.mz, ry, () => {
        addSignQuad(sm, sw, sh, 0, 0.54, uv[cfg.uvKey], 0.48, false);
      });

      // Measure unobstructed depth in front of entrance (skipping the 1m building raster pixel at d=0.5).
      const toW = (u, v) => [bestE.mx + Math.cos(ry) * u + Math.sin(ry) * v, bestE.mz - Math.sin(ry) * u + Math.cos(ry) * v];
      const ptClear = (u, v, pad = 0.7) => {
        const [wx, wz] = toW(u, v);
        return offRoad(world, wx, wz, pad, b);
      };
      let freeD = 0;
      for (let d = 1.6; d <= 9.0; d += 0.8) {
        if (!ptClear(0, d, 0.6) || !ptClear(-5, d, 0.6) || !ptClear(5, d, 0.6)) break;
        freeD = d;
      }
      const baseG = world.terrain(...toW(0, 1.8));
      const bH = b.top - baseG;

      if (!cfg.mall) {
        // ---- HOSPITAL ARCHITECTURE: Glazed Poliklinik portal + cantilevered ACİL SERVİS bay + medical cross + helipad ----
        const portalW = clamp(bestE.L * 0.55, 14, 24);
        const portalH = Math.min(7.8, bH - 0.8);
        const canD = freeD >= 6.0 ? 5.6 : freeD >= 3.2 ? 3.0 : 0;
        const canY = 4.85;
        m.at(bestE.mx, baseG, bestE.mz, ry, () => {
          // Clean white/teal clinical cladding surround around main entrance
          use(m, 'plain', 0xf2f5f6, 0.92);
          m.box(-portalW / 2 - 0.55, portalH / 2, 0.36, 1.1, portalH + 0.4, 0.72);
          m.box(portalW / 2 + 0.55, portalH / 2, 0.36, 1.1, portalH + 0.4, 0.72);
          m.box(0, portalH + 0.35, 0.42, portalW + 2.2, 0.95, 0.86);
          // Clinical accent band matching hospital brand colour
          use(m, 'plain', cfg.color, 0.85);
          m.box(0, portalH + 0.92, 0.46, portalW + 2.3, 0.32, 0.92);
          // Double-height glazed hospital lobby with reflective teal glass & recessed warm interior reception band
          use(m, 'glass', 0x264450, 0.92);
          m.box(0, portalH / 2, 0.24, portalW, portalH - 0.1, 0.12);
          m.data = [0, 0.22, 0, 0.85];
          m.color = [0.95, 0.93, 0.84];
          m.box(0, 2.55, 0.27, portalW * 0.72, 0.42, 0.08);
          m.box(0, 5.45, 0.27, portalW * 0.72, 0.32, 0.08);
          // Dark aluminum curtain-wall mullions + automatic sliding entrance doors
          use(m, 'steel', 0x2f3b42, 0.85);
          const bays = Math.max(4, Math.round(portalW / 2.8));
          for (let q = 0; q <= bays; q++) {
            const ux = -portalW / 2 + (portalW * q) / bays;
            m.box(ux, portalH / 2, 0.34, 0.12, portalH, 0.14);
          }
          m.box(0, 3.25, 0.34, portalW, 0.14, 0.14);
          // Authentic Turkish hospital sign: illuminated blue square with bold white "H" (balanced night glow)
          m.data = [0, 0.25, 0, 0.45];
          m.color = [0.08, 0.36, 0.64];
          m.box(0, portalH + 2.45, 0.38, 2.7, 2.7, 0.36);
          m.data = [0, 0.2, 0, 0.65];
          m.color = [0.96, 0.98, 1.0];
          m.box(-0.62, portalH + 2.45, 0.59, 0.42, 1.82, 0.08);
          m.box(0.62, portalH + 2.45, 0.59, 0.42, 1.82, 0.08);
          m.box(0, portalH + 2.45, 0.59, 1.24, 0.42, 0.08);
          // Cantilevered white & crimson ACİL SERVİS ambulance porte-cochère canopy
          if (canD > 0) {
            const cw = Math.min(portalW + 1.2, 16);
            use(m, 'plain', 0xf0f3f4, 0.9);
            m.box(0, canY + 0.32, canD / 2 + 0.3, cw, 0.62, canD);
            // Glowing crimson ACİL SERVİS fascia band wrapping canopy front & sides
            m.data = [0, 0.25, 0, 0.52];
            m.color = [0.85, 0.12, 0.14];
            m.box(0, canY + 0.35, canD + 0.36, cw + 0.12, 0.44, 0.1);
            for (const sgn of [-1, 1]) m.box(sgn * (cw / 2 + 0.05), canY + 0.35, canD / 2 + 0.3, 0.1, 0.44, canD);
            // Bright white soffit LED strips under ambulance bay
            m.data = [0, 0.3, 0, 1];
            m.color = [1, 0.98, 0.94];
            for (const sx of [-cw * 0.28, 0, cw * 0.28]) m.box(sx, canY - 0.02, canD * 0.52 + 0.3, 1.8, 0.06, 0.26);
            // Steel canopy columns strictly on verified clear ground
            for (const sx of [-cw / 2 + 0.65, cw / 2 - 0.65]) {
              if (!ptClear(sx, canD - 0.2, 0.55)) continue;
              const cg = world.terrain(...toW(sx, canD - 0.2)) - baseG;
              use(m, 'plain', 0xe6ebeb, 0.9);
              m.box(sx, (cg + canY) / 2, canD - 0.2, 0.52, canY - cg, 0.52);
              use(m, 'plain', cfg.color, 0.86);
              m.box(sx, cg + 0.6, canD - 0.2, 0.58, 1.2, 0.58);
              const [wx, wz] = toW(sx, canD - 0.2);
              world.solid.addPost(wx, wz, 0.34, baseG + cg - 0.5, baseG + canY, 'hospital-col');
            }
            // Paved clinical entrance forecourt + ambulance driveway apron extending out to clear depth
            if (freeD >= 4.0) {
              const apD = Math.min(freeD - 0.4, canD + 4.5);
              use(m, 'plain', 0xc2c5c4, 0.95);
              m.box(0, 0.06, apD / 2 + 0.3, cw + 3.0, 0.14, apD + 0.4);
              // Red emergency bay kerb stripe on the forecourt apron
              use(m, 'plain', 0xc42224, 0.9);
              m.box(0, 0.14, canD + 0.55, cw * 0.72, 0.03, 0.24);
            }
          }
        });
        if (canD > 0) {
          sm.at(bestE.mx, baseG, bestE.mz, ry, () => {
            addSignQuad(sm, 6.2, 1.25, canY + 0.95, canD + 0.38, uv.acil, 0.52, false);
          });
        }
        // Rooftop helipad with glowing green/amber perimeter beacons on tall Odunluk hospitals
        if (b.levels >= 6) {
          const hy = b.top + 0.18;
          m.at(b.x, hy, b.z, ry, () => {
            use(m, 'plain', 0x454b4f, 0.95);
            m.tube(0, 0, 0, 7.6, 7.6, 0.28, 16, true);
            use(m, 'plain', 0xf2e449, 0.9);
            m.tube(0, 0.29, 0, 6.2, 6.2, 0.04, 16, true);
            use(m, 'plain', 0x454b4f, 0.95);
            m.tube(0, 0.31, 0, 5.6, 5.6, 0.04, 16, true);
            // Crisp white "H" marking
            use(m, 'plain', 0xf5f7f6, 0.92);
            m.box(-1.55, 0.35, 0, 0.65, 0.04, 4.4);
            m.box(1.55, 0.35, 0, 0.65, 0.04, 4.4);
            m.box(0, 0.35, 0, 3.1, 0.04, 0.65);
            // Glowing green helipad perimeter lights
            m.data = [0, 0.3, 0, 1];
            m.color = [0.24, 0.96, 0.46];
            for (let q = 0; q < 8; q++) {
              const a = (q / 8) * Math.PI * 2;
              m.box(Math.sin(a) * 7.2, 0.42, Math.cos(a) * 7.2, 0.28, 0.24, 0.28);
            }
          });
        }
      } else {
        // ---- SHOPPING MALL ARCHITECTURE: Double-height glazed atrium, grand cantilevered porte-cochère & arrival plaza ----
        const singleStorey = bH < 7.5;
        const atrW = singleStorey ? clamp(bestE.L * 0.94, 22, 31) : clamp(bestE.L * 0.78, 18, 28);
        const atrH = singleStorey ? bH + 0.5 : Math.min(bH + 0.6, Math.max(5.4, bH * 0.72));
        const canD = freeD >= 6.0 ? 5.2 : freeD >= 2.6 ? 2.2 : 1.9;
        const canY = singleStorey ? 4.45 : Math.min(atrH - 0.6, 4.9);
        const accentRgb = cfg.id === 'mall_koza_park' ? [1.0, 0.82, 0.38] : [0.42, 0.92, 0.76];
        const cladCol = cfg.id === 'mall_koza_park' ? 0x252a34 : 0x1e4a44;
        m.at(bestE.mx, baseG, bestE.mz, ry, () => {
          // Architectural dark composite cladding surround & illuminated upper cornice framing the entrance atrium
          use(m, 'plain', cladCol, 0.88);
          m.box(-atrW / 2 - 0.9, atrH / 2, 0.42, 1.8, atrH + 0.4, 0.86);
          m.box(atrW / 2 + 0.9, atrH / 2, 0.42, 1.8, atrH + 0.4, 0.86);
          m.box(0, atrH + 0.35, 0.48, atrW + 3.6, 1.1, 0.98);
          // Warm glowing architectural fascia accent strips + vertical light fins flanking atrium
          m.data = [0, 0.25, 0, 0.55];
          m.color = accentRgb;
          m.box(0, atrH + 0.75, 0.98, atrW + 3.2, 0.18, 0.08);
          m.box(0, atrH - 0.08, 0.98, atrW + 3.2, 0.14, 0.08);
          for (const sgn of [-1, 1]) m.box(sgn * (atrW / 2 + 0.9), atrH / 2, 0.88, 0.14, atrH - 0.8, 0.08);
          // Tall glazed shopping mall atrium curtain wall with warm, non-blown-out department-store glow at night
          m.data = [0, 0.16, 0.14, 0.26];
          m.color = [0.28, 0.23, 0.17];
          m.box(0, atrH / 2, 0.28, atrW, atrH - 0.15, 0.14);
          // Recessed spandrel slab & warm interior floor ceiling bands for genuine two-storey atrium depth
          use(m, 'plain', cladCol, 0.9);
          m.box(0, 3.85, 0.36, atrW, 0.62, 0.24);
          m.data = [0, 0.25, 0, 0.42];
          m.color = [0.95, 0.86, 0.68];
          m.box(0, 3.32, 0.31, atrW * 0.85, 0.16, 0.08);
          if (!singleStorey) m.box(0, atrH - 0.75, 0.31, atrW * 0.85, 0.18, 0.08);
          // Structural vertical curtain-wall fins + horizontal transoms + grand central revolving entrance frame
          use(m, 'steel', 0x20242a, 0.84);
          const bays = Math.max(6, Math.round(atrW / 3.2));
          for (let q = 0; q <= bays; q++) {
            const ux = -atrW / 2 + (atrW * q) / bays;
            m.box(ux, atrH / 2, 0.42, 0.16, atrH, 0.28);
          }
          m.box(0, 3.4, 0.4, atrW, 0.18, 0.22);
          // Warm bronze/teal entrance portal surround + curved glass revolving-door drum
          use(m, 'gloss', cfg.id === 'mall_koza_park' ? 0xc89a42 : 0x58b397, 0.75);
          m.box(-3.6, 1.7, 0.56, 0.28, 3.4, 0.36);
          m.box(3.6, 1.7, 0.56, 0.28, 3.4, 0.36);
          m.box(0, 3.45, 0.56, 7.5, 0.28, 0.4);
          use(m, 'glass', 0x38545e, 0.9);
          m.tube(0, 0.08, 0.55, 1.55, 1.55, 3.2, 12, false);
          // Cantilevered grand AVM porte-cochère canopy (always >= 4.65m high where near road)
          const cTopY = singleStorey ? 4.45 : Math.max(canY, 4.75);
          const cw = Math.min(atrW + 0.6, 21);
          use(m, 'steel', cladCol, 0.86);
          m.box(0, cTopY + 0.24, canD / 2 + 0.4, cw, 0.48, canD);
          if (!singleStorey) {
            // Dark fascia backing box above canopy so entrance sign sits cleanly above the gold accent ribbon
            use(m, 'plain', cladCol, 0.9);
            m.box(0, cTopY + 1.08, canD + 0.28, 8.2, 1.38, 0.32);
          }
          m.data = [0, 0.25, 0, 0.55];
          m.color = accentRgb;
          m.box(0, cTopY + 0.24, canD + 0.44, cw + 0.12, 0.18, 0.08);
          // Glowing warm LED soffit ribs under the entrance canopy
          m.data = [0, 0.3, 0, 0.7];
          m.color = [1, 0.94, 0.78];
          for (const sx of [-cw * 0.32, -cw * 0.11, cw * 0.11, cw * 0.32]) {
            m.box(sx, cTopY - 0.03, canD * 0.5 + 0.4, 0.22, 0.06, canD * 0.78);
          }
          // Twin structural steel columns on open arrival plaza (only when >= 4.2m off road)
          if (freeD >= 5.2) {
            for (const sx of [-cw / 2 + 0.8, cw / 2 - 0.8]) {
              if (!ptClear(sx, canD, 0.6)) continue;
              const cg = world.terrain(...toW(sx, canD)) - baseG;
              use(m, 'steel', 0x353b42, 0.85);
              m.box(sx, (cg + cTopY) / 2, canD, 0.46, cTopY - cg, 0.46);
              const [wx, wz] = toW(sx, canD);
              world.solid.addPost(wx, wz, 0.32, baseG + cg - 0.5, baseG + cTopY, 'mall-col');
            }
            // Paved granite arrival plaza extending cleanly to meet the parking lot + planters & warm bollard lights
            const plD = Math.min(freeD - 0.3, canD + 5.8);
            use(m, 'plain', 0xbab6ac, 0.94);
            m.box(0, 0.06, plD / 2 + 0.35, cw + 6.0, 0.14, plD + 0.4);
            for (const sx of [-6.8, 6.8]) {
              if (!ptClear(sx, canD + 1.2, 0.8)) continue;
              use(m, 'plain', 0xd6d2c8, 0.94);
              m.box(sx, 0.42, canD + 1.2, 2.4, 0.68, 1.1);
              use(m, 'plain', 0x345e31, 0.94);
              m.sphere(sx - 0.55, 0.95, canD + 1.2, 0.46, 8, 5);
              m.sphere(sx + 0.55, 0.92, canD + 1.2, 0.44, 8, 5);
              const [wx, wz] = toW(sx, canD + 1.2);
              world.solid.addPost(wx, wz, 0.75, baseG - 0.5, baseG + 1.1, 'planter');
            }
            // Illuminated stainless plaza bollards framing the central entrance walkway
            for (const sx of [-3.8, 3.8]) {
              for (const bz of [canD + 1.8, canD + 4.0]) {
                if (bz > plD || !ptClear(sx, bz, 0.4)) continue;
                use(m, 'steel', 0x353b42, 0.85);
                m.tube(sx, 0.1, bz, 0.09, 0.09, 0.82, 6, false);
                m.data = [0, 0.3, 0, 0.95];
                m.color = [1.0, 0.9, 0.68];
                m.tube(sx, 0.78, bz, 0.095, 0.095, 0.14, 6, false);
                const [wx, wz] = toW(sx, bz);
                world.solid.addPost(wx, wz, 0.14, baseG - 0.5, baseG + 0.95, 'mall-bollard');
              }
            }
          }
        });
        // Illuminated mall name fascia on multi-storey malls only (avoids double-stacking on single-storey malls)
        if (!singleStorey) {
          sm.at(bestE.mx, baseG, bestE.mz, ry, () => {
            const cTopY = Math.max(canY, 4.75);
            addSignQuad(sm, 7.6, 1.2, cTopY + 1.08, canD + 0.46, uv[cfg.uvKey], 0.48, false);
          });
        } else if (freeD >= 5.2) {
          // Pair of ceremonial Turkish + Nilüfer flags flanking Çınar Plaza arrival forecourt
          for (const [sx, fk] of [[-11.5, 'tr_flag'], [11.5, 'nil_flag']]) {
            if (!ptClear(sx, canD + 2.2, 0.8)) continue;
            const [fx, fz] = toW(sx, canD + 2.2);
            flagpole(m, sm, world, fx, fz, 9.2, ry, uv[fk]);
          }
        }
      }
    }
  }

  flushParts(parent, cfg.id, m, sm, mats, signMat, 520, true);
  return { id: cfg.id, x: spot.x, z: spot.z, heading };
}

export function buildEast(world, mats, parent, rng = seeded(2026)) {
  const { mat: signMat, uv } = (world.eastAtlas = makeEastAtlas());

  buildSaatKulesi(world, mats, signMat, uv, parent);
  buildBarisParki(world, mats, signMat, uv, parent);
  buildCumhuriyetAndBelediye(world, mats, signMat, uv, parent);
  buildKaymakamlik(world, mats, signMat, uv, parent);

  world.karamanCemeteries = [
    buildOneCemetery(world, mats, signMat, uv, parent, 2814, 351, 1, rng),
    buildOneCemetery(world, mats, signMat, uv, parent, 3377, 376, 2, rng),
  ].filter(Boolean);

  buildAbdalKoprusu(world, mats, signMat, uv, parent);
  buildUnfinishedHospital(world, mats, signMat, uv, parent);

  const signConfigs = [
    { id: 'hosp_yuksek_ihtisas', x: 1743, z: -1246, signX: 1726, signZ: -1258, uvKey: 'hosp1', color: 0x135796, mall: false },
    { id: 'hosp_ozel_zirve', x: 2748, z: 1274, signX: 2722, signZ: 1270, uvKey: 'hosp2', color: 0x16686e, mall: false },
    { id: 'hosp_ozel_hisar', x: 3309, z: 1012, signX: 3294, signZ: 944, uvKey: 'hosp3', color: 0x1c4478, mall: false, heading: Math.PI },
    { id: 'mall_koza_park', x: 3090, z: 1470, signX: 3076, signZ: 1384, uvKey: 'mall1', color: 0x1f232c, mall: true, heading: Math.PI },
    { id: 'mall_cinar_plaza', x: 3444, z: 1102, signX: 3421, signZ: 1184, uvKey: 'mall2', color: 0x184b44, mall: true, heading: 0 },
  ];
  world.eastSigns = signConfigs.map((cfg) => buildEntranceSign(world, mats, signMat, uv, parent, cfg));
}

export function updateEast() {
  if (clockUpdater) clockUpdater();
}
