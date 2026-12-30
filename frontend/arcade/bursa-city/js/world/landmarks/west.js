/** Çalı and Yaylacık: village squares and fountains, old timber houses, the wrestling ground, graveyards, the tomb on the hill, the new park and the gate of the workshops. */
import * as THREE from '../../vendor/three.module.min.js';
import { seeded } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import { propMaterial } from '../../gfx/props.js';
import { use, rod, bar, quadOut, triOut, dome, stripFloor, findSpot, freeWalk, solidBlocked, insideBuilding, paintLampGlow } from './kit.js';
import { GROUND, offRoad, treeClear, addSignQuad, flushParts, flagpole, parkBench, parkLamp, buildOneCemetery } from './east.js';

const PLANE_TREE = [-3353, 5820.5];
const CALI = [-3384, 5818];
const YAYLACIK = [-4844, 5256];
const ARENA = [-3190, 6190];
const RING = [[-3219, 6165], [-3198, 6165.2], [-3169.5, 6172.5], [-3147.5, 6182], [-3147.5, 6201], [-3164, 6212], [-3191.5, 6219], [-3216, 6209], [-3231, 6198]];
const STAND = [[-3265, 6151], [-3233.5, 6155.8], [-3216, 6163.6]];
const TOMB = [-3455, 6150];

const SIGNS = [
  ['cali', '#124c8c', '#ffffff', 'ÇALI', 'NİLÜFER BELEDİYESİ'],
  ['yaylacik', '#124c8c', '#ffffff', 'YAYLACIK', 'NİLÜFER BELEDİYESİ'],
  ['sanayi', '#23282c', '#f0c23c', 'ÇALI SANAYİ BÖLGESİ', '1989'],
  ['gures', '#8f1d1d', '#fff3d6', 'ÇALI YAĞLI GÜREŞ SAHASI', 'ER MEYDANI · 1964'],
  ['mez_yukari', '#2f3d34', '#f2efe4', 'YUKARI MEZARLIK', 'ÇALI'],
  ['mez_cali', '#2f3d34', '#f2efe4', 'ÇALI MEZARLIĞI', 'BURSA BÜYÜKŞEHİR BELEDİYESİ'],
  ['mez_yaylacik', '#2f3d34', '#f2efe4', 'YAYLACIK MEZARLIĞI', 'BURSA BÜYÜKŞEHİR BELEDİYESİ'],
  ['turbe', '#e6e1d4', '#3a352c', 'ÇALIK HALİL DEDE', 'ÇALI KÖYÜNÜN KURUCUSU'],
  ['mehmetcik', '#1d663c', '#f7f5ec', 'MEHMETÇİK PARKI', 'NİLÜFER BELEDİYESİ · 2026'],
  ['gozluklu', '#d8d1c0', '#4a4236', 'GÖZLÜKLÜ ÇEŞMESİ', ''],
  ['yoruk', '#d8d1c0', '#4a4236', 'YÖRÜK ÇEŞMESİ', ''],
  ['film', '#17191d', '#f3e6c2', 'ÇALI KÖY FİLMLERİ FESTİVALİ', 'AÇIK HAVA SİNEMASI'],
  ['kahve', '#5a2f1c', '#f6e7c8', 'ÇINARALTI KAHVESİ', 'ÇALI KÖY MEYDANI'],
  ['okul', '#b01e24', '#ffffff', 'ÇALI İLKOKULU', '1928'],
  ['koy', '#d8d1c0', '#4a4236', 'KÖY ÇEŞMESİ', ''],
  ['agac', '#3c5a2c', '#f5f2e2', 'ANIT ÇINAR', 'KORUMA ALTINDADIR'],
];

function atlas() {
  const W = 512, H = 128;
  const c = document.createElement('canvas');
  c.width = W * 4;
  c.height = H * 8;
  const g = c.getContext('2d');
  const uv = {};
  SIGNS.forEach(([key, bg, fg, title, sub], i) => {
    const x = (i % 4) * W, y = Math.floor(i / 4) * H;
    g.save();
    g.beginPath();
    g.rect(x, y, W, H);
    g.clip();
    g.fillStyle = bg;
    g.fillRect(x, y, W, H);
    g.strokeStyle = fg;
    g.lineWidth = 3;
    g.strokeRect(x + 6, y + 6, W - 12, H - 12);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 50px Arial, sans-serif';
    g.fillText(title, x + W / 2, y + H * (sub ? 0.4 : 0.52), W - 40);
    if (sub) {
      g.font = 'bold 23px Arial, sans-serif';
      g.fillText(sub, x + W / 2, y + H * 0.77, W - 50);
    }
    g.restore();
    uv[key] = [(x + 3) / c.width, 1 - (y + H - 3) / c.height, (W - 6) / c.width, (H - 6) / c.height];
  });
  const box = (x, y, w, h) => [(x + 4) / c.width, 1 - (y + h - 4) / c.height, (w - 8) / c.width, (h - 8) / c.height];
  filmPicture(g, 0, 512, 880, 512);
  rubble(g, 896, 512, 560);
  plaster(g, 1472, 512, 560);
  uv.picture = box(0, 512, 880, 512);
  uv.rubble = box(896, 512, 560, 512);
  uv.plaster = box(1472, 512, 560, 512);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  // White cloth by day; after dark the projector throws the picture on it
  const film = propMaterial({ key: 'west-film', map, fs: {
    color_fragment: 'vec3 picture = diffuseColor.rgb; diffuseColor.rgb = vec3(0.86, 0.85, 0.81) * (1. - 0.85 * uLamp.x);',
    emissivemap_fragment: 'totalEmissiveRadiance += picture * uLamp.x * (0.62 + 0.05 * sin(uSky.w * 31.) + 0.04 * sin(uSky.w * 47.3));',
  } });
  return { uv, film, mat: propMaterial({ key: 'west-signs', map }) };
}

/** A still in the manner of the village film shot in Çalı in 1934. */
function filmPicture(g, x, y, w, h) {
  const rng = seeded(1934);
  const grey = (v, a = 1) => `rgba(${v},${v},${v - 6},${a})`;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.translate(x, y);
  const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, grey(128));
  sky.addColorStop(1, grey(224));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const hill = (base, high, shade, k) => {
    g.fillStyle = grey(shade);
    g.beginPath();
    g.moveTo(0, h);
    for (let i = 0; i <= w; i += 10) g.lineTo(i, base - high * (0.5 + 0.32 * Math.sin(i * 0.006 * k + k) + 0.18 * Math.sin(i * 0.017 * k)));
    g.lineTo(w, h);
    g.fill();
  };
  hill(300, 170, 172, 1);
  hill(322, 90, 138, 1.7);
  hill(350, 40, 104, 2.3);
  g.fillStyle = grey(150);                                       // the marsh
  g.fillRect(0, 372, w, 60);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = grey(200, 0.35);
    g.fillRect(rng() * w, 374 + rng() * 54, 30 + rng() * 70, 2);
  }
  for (let i = 0; i < 9; i++) {                                  // poplars
    const px = 30 + i * 27 + rng() * 12, ph = 120 + rng() * 70;
    g.fillStyle = grey(58 + Math.floor(rng() * 20));
    g.beginPath();
    g.ellipse(px, 372 - ph / 2, 11, ph / 2, 0, 0, 7);
    g.fill();
  }
  g.fillStyle = grey(196);                                       // farmhouse with a wide roof
  g.fillRect(560, 262, 210, 122);
  g.fillStyle = grey(70);
  g.beginPath();
  g.moveTo(530, 266);
  g.lineTo(604, 204);
  g.lineTo(730, 204);
  g.lineTo(800, 266);
  g.fill();
  for (const wx of [584, 632, 716]) g.fillRect(wx, 288, 26, 36);
  g.fillRect(672, 306, 32, 78);
  g.fillStyle = grey(60);
  g.fillRect(0, 428, w, 90);
  g.lineCap = 'round';
  for (let i = 0; i < 240; i++) {                                // reeds in front
    const rx = rng() * w, rh = 24 + rng() * 60;
    g.strokeStyle = grey(22 + Math.floor(rng() * 50));
    g.lineWidth = 1.5 + rng() * 2;
    g.beginPath();
    g.moveTo(rx, 516);
    g.lineTo(rx + (rng() - 0.5) * 22, 494 - rh);
    g.stroke();
  }
  // A woman with a headscarf and a water jug, looking over to the house
  g.fillStyle = grey(24);
  g.beginPath();
  g.moveTo(330, 516);
  g.lineTo(348, 330);
  g.quadraticCurveTo(356, 288, 386, 284);
  g.quadraticCurveTo(424, 288, 430, 332);
  g.lineTo(456, 516);
  g.fill();
  g.fillStyle = grey(232);
  g.beginPath();
  g.ellipse(390, 258, 27, 33, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(365, 262);
  g.lineTo(352, 318);
  g.lineTo(404, 296);
  g.fill();
  g.fillStyle = grey(168);
  g.beginPath();
  g.ellipse(402, 261, 14, 21, 0, 0, 7);
  g.fill();
  g.fillStyle = grey(116);
  g.beginPath();
  g.ellipse(462, 408, 25, 33, 0, 0, 7);
  g.fill();
  g.fillRect(452, 362, 20, 22);
  g.strokeStyle = grey(24);
  g.lineWidth = 17;
  g.beginPath();
  g.moveTo(422, 324);
  g.lineTo(446, 368);
  g.stroke();
  const edge = g.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, w * 0.62);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.72)');
  g.fillStyle = edge;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = rng() < 0.5 ? grey(255, 0.12) : grey(8, 0.14);
    g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
  }
  for (const s of [122, 547, 701]) {
    g.fillStyle = grey(240, 0.22);
    g.fillRect(s, 0, 1.5, h);
  }
  g.restore();
}

/** Field stones in pale mortar. */
function rubble(g, x, y, w, h = 512) {
  const rng = seeded(61);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = '#aca28d';
  g.fillRect(x, y, w, h);
  const tones = ['#8f836d', '#a3967e', '#7d7464', '#978f80', '#b0a288', '#86796a', '#9d8a70'];
  for (let row = 0; row < 11; row++) {
    const cy = (row + 0.5) * (h / 11);
    let cx = -20 - rng() * 40;
    while (cx < w) {
      const sw = 34 + rng() * 62, sh = h / 11 - 5 - rng() * 8, n = 9, tone = tones[Math.floor(rng() * tones.length)];
      const path = (ox, oy, k) => {
        g.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, q = 1 - 0.16 * Math.abs(Math.sin(a * 2 + cx));
          const px = x + cx + sw / 2 + ox + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.55 * (sw / 2) * q * k;
          const py = y + cy + oy + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.55 * (sh / 2) * q * k;
          if (i) g.lineTo(px, py);
          else g.moveTo(px, py);
        }
        g.closePath();
      };
      g.fillStyle = 'rgba(52,44,34,0.55)';
      path(2, 4, 1.03);
      g.fill();
      g.fillStyle = tone;
      path(0, 0, 1);
      g.fill();
      g.fillStyle = 'rgba(255,246,222,0.13)';
      path(-2, -3, 0.72);
      g.fill();
      cx += sw + 5;
    }
  }
  speckle(g, x, y, w, h, rng, 1500);
  g.restore();
}

/** Lime plaster: nearly white (the wall's own colour comes from the vertices), with rain marks, patches and hair cracks. */
function plaster(g, x, y, w, h = 512) {
  const rng = seeded(62);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = '#eeeae2';
  g.fillRect(x, y, w, h);
  for (let i = 0; i < 26; i++) {
    const cx = x + rng() * w, cy = y + rng() * h, rad = 40 + rng() * 90;
    const s = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const c = rng() < 0.5 ? '120,104,82' : '255,253,246';
    s.addColorStop(0, `rgba(${c},0.17)`);
    s.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = s;
    g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 34; i++) {
    const lx = x + rng() * w, len = 60 + rng() * 260, s = g.createLinearGradient(0, y, 0, y + len);
    s.addColorStop(0, 'rgba(84,72,58,0.2)');
    s.addColorStop(1, 'rgba(84,72,58,0)');
    g.fillStyle = s;
    g.fillRect(lx, y, 3 + rng() * 14, len);
  }
  g.strokeStyle = 'rgba(70,60,50,0.34)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) {
    let px = x + rng() * w, py = y + rng() * h;
    g.beginPath();
    g.moveTo(px, py);
    for (let k = 0; k < 9; k++) g.lineTo(px += (rng() - 0.5) * 34, py += 8 + rng() * 16);
    g.stroke();
  }
  speckle(g, x, y, w, h, rng, 1100);
  g.restore();
}

function speckle(g, x, y, w, h, rng, n) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rng() < 0.55 ? 'rgba(40,34,26,0.12)' : 'rgba(255,250,236,0.13)';
    g.fillRect(x + rng() * w, y + rng() * h, 1 + rng() * 3, 1 + rng() * 3);
  }
}

/** One side of a house in panels of a picture from the atlas, about `size` metres wide each. */
function clad(s, uv, x0, x1, y0, y1, z, size) {
  const nx = Math.max(1, Math.round((x1 - x0) / size)), ny = Math.max(1, Math.ceil((y1 - y0) / size - 0.2));
  const w = (x1 - x0) / nx, h = (y1 - y0) / ny;
  const [u, v, du, dv] = uv;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = x0 + w * i, b = y0 + h * j;
    s.quad([a, b, z], [a + w, b, z], [a + w, b + h, z], [a, b + h, z], du, dv, u, v);
  }
}

const parts = () => ({ m: new Mesher({ extra: true }), s: new Mesher({ extra: true }), f: new Mesher({ extra: true }), v: new Mesher({ extra: true }) });
const toward = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const local = (x, z, ry, lx, lz) => [x + Math.cos(ry) * lx + Math.sin(ry) * lz, z - Math.sin(ry) * lx + Math.cos(ry) * lz];

/** Spatial index of doors and shops for fast O(1) clearance checks. */
function doorShopGrid(world) {
  const cell = 20;
  const grid = new Map();
  const add = (x, z, r) => {
    const k = `${Math.floor(x / cell)}:${Math.floor(z / cell)}`;
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push([x, z, r]);
  };
  for (const d of world.doors ?? []) {
    add(d.x, d.z, 0);
    add(d.x + Math.sin(d.heading) * 1.2, d.z + Math.cos(d.heading) * 1.2, 0);
  }
  for (const s of world.shops ?? []) {
    add(s.x, s.z, 0.4);
    add(s.x + Math.sin(s.heading) * 1.2, s.z + Math.cos(s.heading) * 1.2, 0);
  }
  return { cell, grid, n: (world.doors?.length ?? 0) + (world.shops?.length ?? 0) };
}

/** True if (x, z) is at least `pad` m away from every building door and shop front. */
export function doorShopClear(world, x, z, pad = 2.0) {
  const n = (world.doors?.length ?? 0) + (world.shops?.length ?? 0);
  if (!n) return true;
  if (!world._dsGrid || world._dsGrid.n !== n) world._dsGrid = doorShopGrid(world);
  const { cell, grid } = world._dsGrid;
  const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
  const span = Math.ceil((pad + 1) / cell);
  for (let dx = -span; dx <= span; dx++) {
    for (let dz = -span; dz <= span; dz++) {
      const list = grid.get(`${cx + dx}:${cz + dz}`);
      if (!list) continue;
      for (const [px, pz, extra] of list) {
        if (Math.hypot(x - px, z - pz) < pad + extra) return false;
      }
    }
  }
  return true;
}

/** Open ground near a point, clear of trees, walls, doors, shops and roads. */
const spot = (world, x, z, reach, r, trees = r) =>
  findSpot(world, x, z, reach, (px, pz) => offRoad(world, px, pz, r) && freeWalk(world, px, pz, r) && treeClear(world, px, pz, trees) && doorShopClear(world, px, pz, Math.max(1.8, r + 0.6)), 1.5);

/** Panel on two posts, readable from both sides. */
function board(world, { m, s }, uv, x, z, ry, w, h, lift = 2.2, post = 0x6f767a) {
  const y = GROUND(world, x, z);
  m.at(x, y, z, ry, () => {
    use(m, 'steel', post);
    for (const e of [-1, 1]) m.tube(e * (w / 2 - 0.15), -0.4, 0, 0.055, 0.055, lift + h + 0.4, 6);
    use(m, 'plain', 0x3a3f42);
    m.box(0, lift + h / 2, 0, w, h, 0.08);
  });
  s.at(x, y, z, ry, () => addSignQuad(s, w - 0.06, h - 0.06, lift + h / 2, 0.05, uv, 0.12, true));
  for (const e of [-1, 1]) {
    const [px, pz] = local(x, z, ry, e * (w / 2 - 0.15), 0);
    world.solid.addPost(px, pz, 0.08, y - 0.4, y + lift + h, 'sign');
  }
}

/* ---------- village fountain ---------- */

function fountain(world, { m, s }, uv, x, z, ry, round) {
  const y = GROUND(world, x, z);
  const W = 3.4;
  let low = y;
  for (const [lx, lz] of [[-2.1, -0.8], [2.1, -0.8], [2.1, 2.4], [-2.1, 2.4]]) low = Math.min(low, GROUND(world, ...local(x, z, ry, lx, lz)));
  const foot = low - y - 0.55;
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0xb3a78f);
    m.box(0, (0.21 + foot) / 2, 0.9, W + 0.8, 0.21 - foot, 3);
    use(m, 'plain', 0xcfc4ab);
    m.box(0, (3.06 + foot) / 2, -0.3, W, 3.06 - foot, 0.8);
    use(m, 'plain', 0xb8ab90);
    m.box(0, 3.17, -0.3, W + 0.36, 0.22, 1.12);
    m.box(0, 3.39, -0.3, W - 0.3, 0.22, 0.82);
    // Courses of cut stone, a pointed arch cleanly below the plaque, and the spouts
    use(m, 'plain', 0xa99d84);
    for (const h of [0.55, 1.05, 1.55, 2.05, 2.55]) for (const e of [-1, 1]) m.box(e * 1.42, h, 0.105, 0.56, 0.02, 0.02);
    use(m, 'plain', 0x6d6554);
    m.box(0, 1.05, 0.1, 1.84, 1.16, 0.04);
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI, a1 = ((i + 1) / 8) * Math.PI;
      const p = (a) => [Math.cos(a) * 0.92, 1.62 + Math.sin(a) * 0.46 + (1 - Math.abs(Math.cos(a))) * 0.09, 0.12];
      const a = p(a0), b = p(a1);
      use(m, 'plain', 0x6d6554);
      triOut(m, [0, 1.62, 0.12], a, b, 0, 0, 1);
      use(m, 'plain', 0xe2d9c3);
      bar(m, [a[0] * 1.07, a[1] + 0.04, 0.13], [b[0] * 1.07, b[1] + 0.04, 0.13], 0.14, 0.08);
    }
    use(m, 'plain', 0xe2d9c3);
    for (const e of [-1, 1]) m.box(e * 0.99, 1.05, 0.13, 0.15, 1.2, 0.11);
    // Stone nameplate frame sitting cleanly above the arch crown (y = 2.66)
    use(m, 'plain', 0xb7aa90);
    m.box(0, 2.66, 0.11, 2.08, 0.48, 0.06);
    if (round)
      for (const e of [-0.4, 0.4]) {                 // the two round eyes that gave it the name
        m.at(e, 1.56, 0.12, 0, () => {
          use(m, 'plain', 0xe2d9c3);
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2;
            bar(m, [Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.03], [Math.cos(b) * 0.24, Math.sin(b) * 0.24, 0.03], 0.08, 0.06);
          }
        });
      }
    // Trough with muted natural water, brass spouts and thin jets
    use(m, 'plain', 0xbfb49b);
    m.box(0, 0.45, 1.3, 2.7, 0.55, 0.16);
    for (const e of [-1, 1]) m.box(e * 1.27, 0.45, 0.72, 0.16, 0.55, 1.2);
    use(m, 'gloss', 0x3b595e);
    m.box(0, 0.6, 0.7, 2.4, 0.03, 1.1, '-y');
    for (const e of [-0.55, 0.55]) {
      use(m, 'gloss', 0xb98a3a);
      rod(m, [e, 1.12, 0.1], [e, 1.06, 0.42], 0.035, 0.03, 6, true);
      use(m, 'glass', 0xc9dfe3);
      rod(m, [e, 1.05, 0.42], [e, 0.61, 0.52], 0.014, 0.02, 4);
    }
    use(m, 'steel', 0x8a5a34);                          // copper cup on a chain
    m.tube(1.12, 0.86, 0.25, 0.05, 0.065, 0.1, 7);
    // Small warm bracket lantern above the plaque for soft night illumination
    use(m, 'iron', 0x2f3335);
    m.box(0, 3.04, 0.24, 0.06, 0.06, 0.34);
    m.box(0, 2.98, 0.38, 0.2, 0.05, 0.2);
    m.data = [0, 0.3, 0, 0.95];
    m.tint(0xffe0a6);
    m.sphere(0, 2.9, 0.38, 0.09, 8, 5);
  });
  s.at(x, y, z, ry, () => addSignQuad(s, 1.94, 0.38, 2.66, 0.15, uv, 0.18));
  paintLampGlow(world, x, z, 11, 0.22, [1, 0.68, 0.32]);
  const wall = (ax, az, bx, bz, h) => world.solid.addSeg(...local(x, z, ry, ax, az), ...local(x, z, ry, bx, bz), low - 0.5, y + h, 'fountain');
  wall(-W / 2, 0.1, W / 2, 0.1, 3.3);
  wall(-W / 2, -0.7, W / 2, -0.7, 3.3);
  wall(-W / 2, -0.7, -W / 2, 0.1, 3.3);
  wall(W / 2, -0.7, W / 2, 0.1, 3.3);
  wall(-1.35, 1.38, 1.35, 1.38, 0.73);
  wall(-1.35, 0.1, -1.35, 1.38, 0.73);
  wall(1.35, 0.1, 1.35, 1.38, 0.73);
  return { x, z, heading: ry };
}

/* ---------- old timber-framed house ---------- */

const PLASTER = [0xe9e2d0, 0xd9b778, 0xe6ded0, 0x9fb3bd, 0xd7a58c, 0xe3d3a8];
const TIMBER = [0x4c3526, 0x5b4231, 0x3f3027];

function timberHouse(world, { m, s }, uv, b, rng) {
  const p = b.pts;
  const mid = (i) => [(p[i * 2] + p[((i + 1) % 4) * 2]) / 2, (p[i * 2 + 1] + p[((i + 1) % 4) * 2 + 1]) / 2];
  const len = (i) => Math.hypot(p[((i + 1) % 4) * 2] - p[i * 2], p[((i + 1) % 4) * 2 + 1] - p[i * 2 + 1]);
  // The front is the side nearest to a road
  let front = 0, best = 1e9;
  for (let i = 0; i < 4; i++) {
    const q = mid(i), r = world.nearestRoad(q[0], q[1]);
    const d = r ? Math.hypot(r.x - q[0], r.z - q[1]) : 60;
    if (d < best) { best = d; front = i; }
  }
  const f = mid(front);
  const ry = Math.atan2(f[0] - b.x, f[1] - b.z);
  let w = (len(front) + len((front + 2) % 4)) / 2, d = (len((front + 1) % 4) + len((front + 3) % 4)) / 2;
  // True where nothing drives: x from..to along the house, z out from its middle
  const c = Math.cos(ry), n = Math.sin(ry);
  const free = (from, to, z) => {
    for (let i = 0; i <= 8; i++) {
      const x = from + ((to - from) * i) / 8, s = world.surface(b.x + x * c + z * n, b.z - x * n + z * c);
      if (s === 0 || s === 2) return false;
    }
    return true;
  };
  // A crooked plot: the straight house must not stand out into the lane
  while (w > 5 && d > 5 && !(free(-w / 2, w / 2, d / 2 + 0.1) && free(-w / 2, w / 2, -d / 2 - 0.1))) { w -= 0.3; d -= 0.3; }
  const y = b.floor, low = b.base - y - 0.6;
  const wall = PLASTER[Math.floor(rng() * PLASTER.length)], wood = TIMBER[Math.floor(rng() * TIMBER.length)];
  const lower = 2.55, upper = 2.75, out = 0.55;
  const roomy = best > 1.6 && free(-w / 2, w / 2, d / 2 + 0.2) && free(-w / 2, w / 2, d / 2 + 0.75);   // a jetty needs air in front of it
  const jut = roomy ? out : 0;
  m.at(b.x, y, b.z, ry, () => {
    use(m, 'plain', 0xa79b85);
    m.box(0, (lower + low) / 2, 0, w - 0.1, lower - low, d - 0.1, '+y-y');
    // Field stones on the ground floor, with timber courses through the wall
    s.data = [0, 0.92, 0, 0];
    s.tint(0xffffff);
    s.at(b.x, y, b.z, ry, () => {
      for (let side = 0; side < 4; side++) {
        const across = side % 2 ? d : w;
        s.at(0, 0, 0, (side * Math.PI) / 2, () => clad(s, uv.rubble, -across / 2, across / 2, low, lower, (side % 2 ? w : d) / 2, 2.7));
      }
    });
    use(m, 'plain', wood);
    for (const h of [1.15, lower - 0.1]) m.box(0, h, 0, w + 0.06, 0.13, d + 0.06, '+y-y');
    const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2 + jut;
    use(m, 'plain', wall);
    m.box(0, lower + upper / 2, jut / 2, w - 0.1, upper, d + jut - 0.1, '+y');
    s.tint(wall);
    s.at(b.x, y, b.z, ry, () => {
      for (let side = 0; side < 4; side++) {
        const across = side % 2 ? d + jut : w, slide = side === 1 ? -jut / 2 : side === 3 ? jut / 2 : 0;
        s.at(0, 0, 0, (side * Math.PI) / 2, () => clad(s, uv.plaster, slide - across / 2, slide + across / 2, lower, lower + upper, side === 0 ? z1 : side === 2 ? -z0 : w / 2, 2.8));
      }
    });
    if (jut) {                                                   // beam ends and curved struts under the jetty
      for (let i = 0; i < 4; i++) {
        use(m, 'plain', wood, 1.25 - (i % 2) * 0.2);
        m.box(0, lower - 0.005, d / 2 + (jut * (i + 0.5)) / 4, w, 0.02, jut / 4 - 0.012, '+y');
      }
      use(m, 'plain', wood);
      const n = Math.max(2, Math.round(w / 1.7));
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.12 + ((w - 0.24) * i) / n;
        bar(m, [x, lower - 0.75, d / 2 + 0.02], [x, lower - 0.02, d / 2 + jut - 0.05], 0.11, 0.13);
        m.box(x, lower - 0.02, d / 2 + jut / 2 + 0.05, 0.13, 0.15, jut + 0.16);
      }
    }
    // Frame, braces and windows on each side of the upper floor
    for (let side = 0; side < 4; side++) {
      const across = side % 2 ? d + jut : w, off = side === 0 ? z1 : side === 2 ? -z0 : w / 2;
      const slide = side === 1 ? -jut / 2 : side === 3 ? jut / 2 : 0;
      m.at(0, 0, 0, (side * Math.PI) / 2, () => {
        use(m, 'plain', wood);
        for (const h of [lower + 0.08, lower + 0.95, lower + upper - 0.08]) m.box(slide, h, off + 0.015, across + 0.05, 0.13, 0.07, '-z');
        const bays = Math.max(2, Math.round(across / 1.9)), bay = across / bays;
        for (let i = 0; i <= bays; i++) m.box(slide - across / 2 + bay * i, lower + upper / 2, off + 0.02, 0.13, upper, 0.08, '-z');
        for (let i = 0; i < bays; i++) {
          const c = slide - across / 2 + bay * (i + 0.5);
          const window = side !== 2 ? (i !== 0 && i !== bays - 1) || bays < 4 || i % 2 === 0 : i % 2 === 1;
          use(m, 'plain', wood);
          if (!window) bar(m, [c - bay / 2 + 0.1, lower + 1, off + 0.02], [c + bay / 2 - 0.1, lower + upper - 0.16, off + 0.02], 0.11, 0.07);
          else {
            const ww = Math.min(0.86, bay - 0.5);
            const lit = rng() < 0.62;
            use(m, 'plain', 0xece6d6);
            m.box(c, lower + 1.72, off + 0.045, ww + 0.18, 1.5, 0.06, '-z');
            if (lit) {
              m.data = [0, 0.22, 0.05, 0.92];
              m.tint(0x735634);
            } else use(m, 'glass', 0x2c3a42);
            m.box(c, lower + 1.72, off + 0.06, ww, 1.32, 0.05, '-z');
            use(m, 'plain', 0xece6d6);
            m.box(c, lower + 1.72, off + 0.088, 0.05, 1.32, 0.02, '-z');
            for (const h of [1.28, 1.72, 2.16]) m.box(c, lower + h, off + 0.088, ww, 0.035, 0.02, '-z');
          }
          use(m, 'plain', wood);                                 // short brace below the sill
          bar(m, [c - bay / 2 + 0.1, lower + 0.16, off + 0.02], [c + bay / 2 - 0.1, lower + 0.88, off + 0.02], 0.09, 0.07);
        }
      });
    }
    // Door with a step, two small barred windows
    const doorX = w > 7 ? -w * 0.18 : 0;
    use(m, 'plain', 0xb7ad99);
    if (free(doorX - 0.9, doorX + 0.9, d / 2 + 0.75)) m.box(doorX, -0.12, d / 2 + 0.35, 1.7, 0.24, 0.7);
    use(m, 'plain', wood);
    m.box(doorX, 1.08, d / 2 + 0.03, 1.5, 2.2, 0.1, '-z');
    use(m, 'plain', 0x6b4a30);
    for (const e of [-0.33, 0.33]) m.box(doorX + e, 1.05, d / 2 + 0.07, 0.6, 2, 0.08, '-z');
    use(m, 'gloss', 0xb08a3c);
    m.sphere(doorX + 0.1, 1.05, d / 2 + 0.14, 0.045, 6, 4);
    for (const x of [doorX - w * 0.27, doorX + w * 0.36, doorX + w * 0.55]) {
      if (Math.abs(x) > w / 2 - 0.6 || Math.abs(x - doorX) < 1.3) continue;
      use(m, 'plain', 0xd9d1bf);
      m.box(x, 1.55, d / 2 + 0.03, 0.82, 0.72, 0.07, '-z');
      if (rng() < 0.48) {
        m.data = [0, 0.22, 0.05, 0.85];
        m.tint(0x6d5030);
      } else use(m, 'glass', 0x27323a);
      m.box(x, 1.55, d / 2 + 0.05, 0.64, 0.54, 0.06, '-z');
      use(m, 'iron', 0x2b2d2e);
      for (let k = -2; k <= 2; k++) m.box(x + k * 0.13, 1.55, d / 2 + 0.1, 0.02, 0.6, 0.02);
    }
    // Hipped roof with wide eaves, laid in rows of round tiles
    const eave = 0.7, ax = x0 - eave, bx = x1 + eave, az = z0 - eave, bz = z1 + eave;
    const y0 = lower + upper - 0.08, W = bx - ax, D = bz - az, rise = Math.min(W, D) * 0.2 + 0.35;
    const half = Math.min(W, D) / 2, cx = (ax + bx) / 2, cz = (az + bz) / 2;
    use(m, 'plain', 0x77604a);
    m.box(cx, y0 - 0.03, cz, W, 0.1, D, '+y');
    const ring = (t) => [ax + half * t, az + half * t, bx - half * t, bz - half * t, y0 + 0.05 + rise * t];
    const rows = Math.ceil(half / 0.42);
    for (let i = 0; i < rows; i++) {
      const [px0, pz0, px1, pz1, h0] = ring(i / rows), [qx0, qz0, qx1, qz1, h1] = ring((i + 1) / rows);
      use(m, 'plain', [0xa4553a, 0x96492f, 0xad6143, 0x8c4a35][(i * 7 + (b.seed % 3)) % 4]);
      const g = h0 + 0.035;                                       // each row laps over the one below
      quadOut(m, [px0, g, pz1], [px1, g, pz1], [qx1, h1, qz1], [qx0, h1, qz1], 0, 1, 0.3);
      quadOut(m, [px0, g, pz0], [px1, g, pz0], [qx1, h1, qz0], [qx0, h1, qz0], 0, 1, -0.3);
      quadOut(m, [px1, g, pz0], [px1, g, pz1], [qx1, h1, qz1], [qx1, h1, qz0], 0.3, 1, 0);
      quadOut(m, [px0, g, pz0], [px0, g, pz1], [qx0, h1, qz1], [qx0, h1, qz0], -0.3, 1, 0);
    }
    const [rx0, rz0, rx1, rz1, top] = ring(1);
    use(m, 'plain', 0x8a4630);
    for (const [ex, ez, qx, qz] of [[ax, az, rx0, rz0], [bx, az, rx1, rz0], [bx, bz, rx1, rz1], [ax, bz, rx0, rz1]]) bar(m, [ex, y0 + 0.1, ez], [qx, top + 0.05, qz], 0.2, 0.12);
    if (Math.hypot(rx1 - rx0, rz1 - rz0) > 0.3) bar(m, [rx0, top + 0.04, rz0], [rx1, top + 0.04, rz1], 0.22, 0.14);
    use(m, 'plain', 0xa56a50);
    m.box(cx + W * 0.2, top + 0.15, cz - D * 0.16, 0.62, 1.7, 0.62);
    use(m, 'plain', 0xc9bda5);
    m.box(cx + W * 0.2, top + 1.02, cz - D * 0.16, 0.8, 0.12, 0.8);
    // String of dried red peppers hung on twine under the front timber beam, wood pile at the back
    const px0 = x1 - 1.5, px1 = x1 - 0.38, pyLine = lower - 0.22;
    use(m, 'plain', 0x5c4a38);
    bar(m, [px0, pyLine + 0.05, d / 2 + 0.11], [px1, pyLine + 0.05, d / 2 + 0.11], 0.015, 0.015);
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) / 8;
      const sx = px0 + (px1 - px0) * t;
      const sag = Math.sin(t * Math.PI) * 0.07;
      use(m, 'plain', i % 2 ? 0x8f241c : 0x7b1e18);
      rod(m, [sx, pyLine + 0.04 - sag, d / 2 + 0.11], [sx + (i % 2 ? 0.015 : -0.015), pyLine - 0.16 - sag, d / 2 + 0.13], 0.022, 0.008, 4);
    }
    use(m, 'plain', 0x8d6c4a);
    if (free(-w * 0.2 - 0.3, -w * 0.2 + 1.7, z0 - 0.65)) {
      const at = [-0.1, 1.5].map((e) => local(b.x, b.z, ry, -w * 0.2 + e, z0 - 0.35));
      const foot = Math.min(...at.map(([x, z]) => GROUND(world, x, z))) - y;
      for (let r = 0; r < 5; r++) for (let i = 0; i < 7 - (r % 2); i++) {
        const x = -w * 0.2 + i * 0.22 + (r % 2) * 0.11, h = foot + 0.08 + r * 0.19;
        use(m, 'plain', [0x8d6c4a, 0x7c5d3f, 0x9a7a55][(i + r * 2) % 3]);
        rod(m, [x, h, z0 - 0.62], [x, h, z0 - 0.06], 0.105, 0.105, 6);
      }
    }
  });
  paintLampGlow(world, b.x, b.z, 10, 0.14, [1, 0.72, 0.34]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    world.solid.addSeg(p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1], b.base - 3, y + lower + upper, b);
  }
}

/* ---------- Çalı square ---------- */

function caliSquare(world, k, uv, flags, out) {
  const { m, s, f } = k;
  // Stone bench round the old plane tree
  const [tx, tz] = PLANE_TREE, ty = GROUND(world, tx, tz);
  m.at(tx, ty, tz, 0, () => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, b = ((i + 1) / 16) * Math.PI * 2;
      const p = (q, r, h) => [Math.cos(q) * r, h, Math.sin(q) * r], u = [Math.cos((a + b) / 2), Math.sin((a + b) / 2)];
      use(m, 'plain', i % 2 ? 0xc3b8a0 : 0xb7ab92);
      quadOut(m, p(a, 2.7, -0.5), p(b, 2.7, -0.5), p(b, 2.7, 0.46), p(a, 2.7, 0.46), u[0], 0, u[1]);
      use(m, 'plain', 0xd8cfba);
      quadOut(m, p(a, 2.78, 0.48), p(b, 2.78, 0.48), p(b, 2.15, 0.48), p(a, 2.15, 0.48), 0, 1, 0);
      quadOut(m, p(a, 2.78, 0.4), p(b, 2.78, 0.4), p(b, 2.78, 0.48), p(a, 2.78, 0.48), u[0], 0, u[1]);
      use(m, 'plain', 0x6a5a43);
      triOut(m, p(a, 2.15, 0.4), p(b, 2.15, 0.4), [0, 0.44, 0], 0, 1, 0);
      const c = (r) => [tx + Math.cos(a) * r, tz + Math.sin(a) * r, tx + Math.cos(b) * r, tz + Math.sin(b) * r];
      world.solid.addSeg(...c(2.7), ty - 0.5, ty + 0.46, 'stone');
    }
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    (world.seats ??= []).push({ x: tx + Math.cos(a) * 2.5, y: ty, z: tz + Math.sin(a) * 2.5, one: true, open: true, ahead: 0.7, heading: Math.atan2(Math.cos(a), Math.sin(a)) });
  }
  const plate = spot(world, tx - 4.6, tz + 1, 5, 0.5, 0);
  if (plate) board(world, k, uv.agac, plate.x, plate.z, toward(plate.x, plate.z, ...CALI), 1.5, 0.42, 0.9, 0x5a4630);

  // Fan-shaped pool behind the square, raised cleanly above the sloped grass with muted natural slate water
  const [px, pz] = [-3366.5, 5829.5];
  const fan = [[-3368, 5824.8], [-3364, 5826], [-3359.5, 5829.8], [-3362, 5833], [-3366, 5834.8], [-3370.8, 5835.4], [-3370.6, 5830]];
  const py = Math.max(...fan.map(([x, z]) => GROUND(world, x, z))) + 0.08;
  const pLow = Math.min(...fan.map(([x, z]) => GROUND(world, x, z))) - 0.65;
  if (fan.every(([x, z]) => !insideBuilding(world, x, z) && ![0, 2].includes(world.surface(x, z)))) {
    fan.forEach(([ax, az], i) => {
      const [bx, bz] = fan[(i + 1) % fan.length], nx = (ax + bx) / 2 - px, nz = (az + bz) / 2 - pz;
      const q = ([x, z], t, h) => [x + (px - x) * t, py + h, z + (pz - z) * t], A = [ax, az], B = [bx, bz];
      const bot = pLow - py;
      use(m, 'plain', 0xd2cdc0);
      quadOut(m, q(A, 0, bot), q(B, 0, bot), q(B, 0, 0.58), q(A, 0, 0.58), nx, 0, nz);
      use(m, 'plain', 0xc4beb0);
      quadOut(m, q(A, 0, 0.58), q(B, 0, 0.58), q(B, 0.08, 0.58), q(A, 0.08, 0.58), 0, 1, 0);
      use(m, 'plain', 0x5c7378);
      quadOut(m, q(A, 0.08, 0.58), q(B, 0.08, 0.58), q(B, 0.08, 0.34), q(A, 0.08, 0.34), -nx, 0, -nz);
      use(m, 'plain', 0x455a5e);
      triOut(m, q(A, 0.08, 0.34), q(B, 0.08, 0.34), [px, py + 0.34, pz], 0, 1, 0);
      use(m, 'gloss', 0x3b5d66);
      triOut(m, q(A, 0.08, 0.46), q(B, 0.08, 0.46), [px, py + 0.46, pz], 0, 1, 0);
      world.solid.addSeg(ax, az, bx, bz, pLow, py + 0.58, 'pool');
    });
    use(m, 'plain', 0xc9c2b0);
    m.tube(px, py + 0.25, pz, 0.38, 0.24, 0.72, 10);
    use(m, 'glass', 0xcbe0e4);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      let prev = [px, py + 0.96, pz];
      for (let k = 1; k <= 4; k++) {
        const t = k / 4;
        const pt = [px + c * 1.1 * t, py + 0.96 + Math.sin(t * Math.PI) * 0.55 - t * 0.5, pz + n * 1.1 * t];
        rod(m, prev, pt, 0.009, 0.013, 4);
        prev = pt;
      }
    }
  }

  // Two old fountains facing the square
  for (const [key, x, z, round] of [['gozluklu', -3377, 5826, true], ['yoruk', -3344, 5819, false]]) {
    const at = spot(world, x, z, 16, 3.1, 2);
    if (at) out[key] = fountain(world, k, uv[key], at.x, at.z, toward(at.x, at.z, key === 'yoruk' ? tx : CALI[0], key === 'yoruk' ? tz : CALI[1] - 6), round);
  }
  // Tea tables under the tree
  out.tables = [];
  const taken = [];
  for (let i = 0; i < 40 && out.tables.length < 6; i++) {
    const a = i * 2.4, r = 5 + i * 0.32, x = tx - 7 + Math.cos(a) * r * 0.9, z = tz + 1 + Math.sin(a) * r * 0.55;
    if (taken.some(([u, v]) => Math.hypot(u - x, v - z) < 2.7) || Math.hypot(x - tx, z - tz) < 4.4) continue;
    if (!offRoad(world, x, z, 1.2) || !freeWalk(world, x, z, 1.25)) continue;
    taken.push([x, z]);
    const y = GROUND(world, x, z);
    m.at(x, y, z, a, () => {
      use(m, 'plain', 0x7a4d2c);
      m.box(0, 0.73, 0, 0.78, 0.04, 0.78);
      for (const e of [-0.32, 0.32]) for (const g of [-0.32, 0.32]) m.box(e, 0.36, g, 0.05, 0.72, 0.05);
      use(m, 'plain', 0xa8332a);
      m.box(0, 0.755, 0, 0.8, 0.012, 0.8);
      for (const [gx, gz] of [[-0.2, 0.14], [0.22, -0.1]]) {
        use(m, 'plain', 0xf1ede2);
        m.tube(gx, 0.765, gz, 0.055, 0.06, 0.012, 8);
        use(m, 'glass', 0x8a2a12);
        m.tube(gx, 0.777, gz, 0.024, 0.03, 0.075, 7);
      }
    });
    for (let c = 0; c < 4; c++) {
      const [cx, cz] = local(x, z, a, Math.sin((c * Math.PI) / 2) * 0.78, Math.cos((c * Math.PI) / 2) * 0.78);
      const face = toward(cx, cz, x, z);
      m.at(cx, y, cz, face, () => {
        use(m, 'plain', 0x8d6236);
        m.box(0, 0.45, 0, 0.42, 0.04, 0.42);
        for (const e of [-0.17, 0.17]) { m.box(e, 0.22, 0.17, 0.04, 0.44, 0.04); m.box(e, 0.45, -0.19, 0.04, 0.9, 0.04); }
        for (const h of [0.66, 0.84]) m.box(0, h, -0.19, 0.34, 0.07, 0.03);
      });
      world.seats.push({ x: cx, y, z: cz, heading: face, one: true, open: true });
    }
    world.solid.addPost(x, z, 0.42, y - 0.3, y + 0.75, 'table');
    out.tables.push([x, z]);
  }
  const tea = spot(world, tx - 14, tz - 6, 12, 1.1, 2.8);
  if (tea) board(world, k, uv.kahve, tea.x, tea.z, toward(tea.x, tea.z, ...CALI), 2.4, 0.6, 2.1, 0x5a4630);

  // Screen of the village film festival: rows of plastic chairs before it, the projector on its table behind them
  const scr = spot(world, -3390, 5826, 16, 2.8, 1.6);
  if (scr) {
    const ry = 1.5, y = GROUND(world, scr.x, scr.z);
    m.at(scr.x, y, scr.z, ry, () => {
      use(m, 'iron', 0x2c2f32);
      for (const e of [-2.5, 2.5]) {
        m.tube(e, -0.3, 0, 0.07, 0.07, 4.9, 6);
        rod(m, [e, 2.4, 0], [e, 0, -1.3], 0.04, 0.04, 5);
      }
      m.box(0, 4.5, 0, 5.1, 0.09, 0.09);
      m.box(0, 1.55, 0, 5.1, 0.09, 0.09);
      use(m, 'plain', 0xd9d7cf);
      m.box(0, 3.03, 0.02, 4.8, 2.8, 0.03);
    });
    k.v.data = [0, 0.8, 0, 0];
    k.v.at(scr.x, y, scr.z, ry, () => {
      const [u, v, du, dv] = uv.picture;
      k.v.quad([-2.38, 1.65, 0.05], [2.38, 1.65, 0.05], [2.38, 4.41, 0.05], [-2.38, 4.41, 0.05], du, dv, u, v);
    });
    paintLampGlow(world, scr.x + Math.sin(ry) * 4, scr.z + Math.cos(ry) * 4, 9, 0.2, [0.9, 0.95, 1]);
    s.at(scr.x, y, scr.z, ry, () => addSignQuad(s, 4.4, 0.62, 1.12, 0.05, uv.film, 0.1, true));
    for (const e of [-2.5, 2.5]) world.solid.addPost(...local(scr.x, scr.z, ry, e, 0), 0.12, y - 0.3, y + 4.5, 'screen');
    out.screen = { ...scr, heading: ry };
    out.chairs = [];
    for (let row = 0; row < 5; row++)
      for (const side of [-2.5, -1.8, -1.1, 1.1, 1.8, 2.5]) {
        const shift = ((row * 7 + side * 3) % 1) * 0.12;
        const [cx, cz] = local(scr.x, scr.z, ry, side + shift, 4.4 + row * 1.15);
        if (!offRoad(world, cx, cz, 1) || !freeWalk(world, cx, cz, 0.3)) continue;
        const face = ry + Math.PI + shift, cy = GROUND(world, cx, cz);
        m.at(cx, cy, cz, face, () => {
          use(m, 'plain', row % 3 === 1 ? 0x9db8a6 : 0xe4e3dc);
          m.box(0, 0.44, 0, 0.44, 0.035, 0.42);
          for (const e of [-0.19, 0.19]) for (const g of [-0.17, 0.17]) m.box(e, 0.22, g, 0.045, 0.44, 0.045, '-y');
          for (const e of [-0.14, 0, 0.14]) m.box(e, 0.66, -0.2, 0.09, 0.36, 0.025);
          m.box(0, 0.85, -0.2, 0.44, 0.06, 0.03);
          for (const e of [-0.22, 0.22]) { m.box(e, 0.65, -0.01, 0.045, 0.03, 0.4); m.box(e, 0.54, 0.17, 0.04, 0.2, 0.04); }
        });
        const seat = { x: cx, y: cy, z: cz, heading: face, one: true, open: true, film: true };
        world.seats.push(seat);
        out.chairs.push(seat);
      }
    for (const c of out.chairs) world.solid.addPost(c.x, c.z, 0.2, c.y - 0.6, c.y + 0.4, 'chair');
    const [px, pz] = local(scr.x, scr.z, ry, 0, 8.2), py = GROUND(world, px, pz);
    if (freeWalk(world, px, pz, 0.5)) {
      m.at(px, py, pz, ry + Math.PI, () => {
        use(m, 'plain', 0x6d4b2f);
        m.box(0, 0.86, 0, 0.9, 0.05, 0.6);
        for (const e of [-0.4, 0.4]) for (const g of [-0.25, 0.25]) m.box(e, 0.42, g, 0.05, 0.84, 0.05, '-y');
        use(m, 'steel', 0x4c5458);
        m.box(0, 1.08, 0, 0.26, 0.38, 0.42);
        m.box(0, 1.14, 0.27, 0.1, 0.1, 0.14);
        use(m, 'iron', 0x24272a);
        for (const [h, g] of [[1.45, 0.12], [1.3, -0.26]]) { m.box(0.02, h - 0.1, g * 0.7, 0.04, 0.2, 0.06); m.box(0.05, h, g, 0.03, 0.34, 0.34); }
      });
      world.solid.addPost(px, pz, 0.5, py - 0.3, py + 1.3, 'table');
    }
  }
  // Keep flagpoles strictly outside the fan pool (centre -3366.5, 5829.5) and clear of buildings
  for (const [x, z, h] of [[-3385, 5817, 10.4], [-3348, 5832, 8.6]]) {
    const at = findSpot(world, x, z, 18, (px, pz) =>
      Math.hypot(px + 3366.5, pz - 5829.5) > 8.2 &&
      offRoad(world, px, pz, 3.0) && freeWalk(world, px, pz, 3.0) &&
      treeClear(world, px, pz, 2.2) && doorShopClear(world, px, pz, 3.4), 1.5);
    if (at) flagpole(m, f, world, at.x, at.z, h, 0.5, flags.tr_flag);
  }
  for (const [x, z] of [[-3372, 5815], [-3362, 5824], [-3345, 5824], [-3392, 5812]]) {
    const at = spot(world, x, z, 9, 1, 1.4);
    if (at && Math.hypot(at.x - scr?.x, at.z - scr?.z) < 7) continue; // not between the screen and its audience
    if (at) parkBench(m, world, at.x, at.z, toward(at.x, at.z, tx, tz));
    const l = at && spot(world, at.x + 3, at.z + 2, 7, 0.7, 1.5);
    if (l) parkLamp(m, world, l.x, l.z, 4);
  }
  for (const [lx, lz] of [[-3384, 5816], [-3358, 5816], [-3368, 5837]]) {
    const l = spot(world, lx, lz, 8, 0.7, 1.8);
    if (l) parkLamp(m, world, l.x, l.z, 4.3);
  }
}

function yaylacikSquare(world, k, uv, flags, out) {
  const { m, f } = k;
  const at = spot(world, -4840, 5276, 22, 3.1, 2.2);
  if (at) out.yaylacikFountain = fountain(world, k, uv.koy, at.x, at.z, toward(at.x, at.z, ...YAYLACIK), false);
  for (const [x, z] of [[-4836, 5248], [-4850, 5262], [-4838, 5269], [-4766, 5292]]) {
    const p = spot(world, x, z, 12, 1, 1.4);
    if (p) parkBench(m, world, p.x, p.z, toward(p.x, p.z, ...(x > -4800 ? [-4796, 5280] : YAYLACIK)));
    const l = p && spot(world, p.x - 2, p.z + 3, 7, 0.7, 1.5);
    if (l) parkLamp(m, world, l.x, l.z, 4);
  }
  for (const [lx, lz] of [[-4846, 5242], [-4844, 5272], [-4772, 5290]]) {
    const l = spot(world, lx, lz, 9, 0.7, 1.8);
    if (l) parkLamp(m, world, l.x, l.z, 4.3);
  }
  // Place flagpole on the open plaza/courtyard side well clear of buildings (3 m for flying flag), doors, shops and taxi signs
  const pole = spot(world, -4764, 5292, 18, 3.0, 2.2) ?? spot(world, -4846, 5276, 18, 3.0, 2.2);
  if (pole) flagpole(m, f, world, pole.x, pole.z, 9.4, 0.4, flags.tr_flag);
}

/* ---------- wrestling ground ---------- */

function wrestling(world, k, uv, flags, out) {
  const { m, s, f } = k;
  const rows = 5, deep = 1.02, step = 0.34;
  for (let i = 0; i < STAND.length - 1; i++) {
    const [ax, az] = STAND[i], [bx, bz] = STAND[i + 1];
    const L = Math.hypot(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2;
    let ry = Math.atan2(-(bz - az), bx - ax);                      // local +x along the row
    if ((ARENA[0] - cx) * Math.sin(ry) + (ARENA[1] - cz) * Math.cos(ry) < 0) ry += Math.PI;
    let y = -1e9, low = 1e9;
    for (let t = 0; t <= 1; t += 0.1)
      for (const q of [0, -5.4]) {
        const [x, z] = local(ax + (bx - ax) * t, az + (bz - az) * t, ry, 0, q), h = GROUND(world, x, z);
        if (q === 0) y = Math.max(y, h);
        low = Math.min(low, h);
      }
    m.at(cx, y, cz, ry, () => {
      for (let r = 0; r < rows; r++) {
        const h = (r + 1) * step, z = -deep * (r + 0.5);
        use(m, 'plain', 0xb9b4a8);
        m.box(0, (h + low - y - 0.5) / 2, z, L, h - (low - y - 0.5), deep, '-y-z');
        use(m, 'plain', r % 2 ? 0x2f6fa8 : 0xd8d6cf);
        m.box(0, h + 0.065, z + 0.27, L - 0.3, 0.13, 0.42, '-y');
      }
      // Red roof on slim posts, higher towards the ground
      use(m, 'steel', 0x8b9195);
      const n = Math.max(2, Math.round(L / 5));
      for (let q = 0; q <= n; q++) {
        const x = -L / 2 + 0.25 + ((L - 0.5) * q) / n;
        m.tube(x, 0, -deep * rows + 0.12, 0.08, 0.08, 4.4, 7);
        m.tube(x, step, -0.35, 0.08, 0.08, 4.75, 7);
        bar(m, [x, 4.4, -deep * rows - 0.4], [x, 5.25, 0.75], 0.09, 0.16);
      }
      const ov0 = i === 0 ? 0.35 : 0.02;
      const ov1 = i === STAND.length - 2 ? 0.35 : 0.02;
      use(m, 'gloss', 0xa62f28);
      quadOut(m, [-L / 2 - ov0, 4.48, -deep * rows - 0.7], [L / 2 + ov1, 4.48, -deep * rows - 0.7], [L / 2 + ov1, 5.42, 1.05], [-L / 2 - ov0, 5.42, 1.05], 0, 1, 0);
      // Red front fascia band so the stand roof reads clearly red from eye level
      m.box((ov1 - ov0) / 2, 5.33, 1.04, L + ov0 + ov1, 0.24, 0.08);
      use(m, 'plain', 0xd6d2c9);
      quadOut(m, [-L / 2 - ov0, 4.44, -deep * rows - 0.7], [L / 2 + ov1, 4.44, -deep * rows - 0.7], [L / 2 + ov1, 5.38, 1.05], [-L / 2 - ov0, 5.38, 1.05], 0, -1, 0);
      use(m, 'gloss', 0x8b241f);
      for (let x = -L / 2; x <= L / 2; x += 0.8) bar(m, [x, 4.5, -deep * rows - 0.7], [x, 5.44, 1.05], 0.05, 0.04);
      use(m, 'plain', 0xc6c1b5);
      m.box(0, 1.55, -deep * rows - 0.06, L, 3.1, 0.14);
    });
    const at = (lx, lz) => local(cx, cz, ry, lx, lz);
    for (let r = 0; r < rows; r++) {
      const z = -deep * (r + 0.5);
      stripFloor(world, ...at(-L / 2, z), ...at(L / 2, z), y + (r + 1) * step, y + (r + 1) * step, deep + 0.02);
      for (let x = -L / 2 + 1.1; x < L / 2 - 0.8; x += 2.1) {
        const [sx, sz] = at(x + (r % 2) * 0.7, z + 0.27);
        (world.seats ??= []).push({ x: sx, y: y + r * step + 0.01, z: sz, heading: ry });
      }
    }
    world.solid.addSeg(...at(-L / 2, -deep * rows), ...at(L / 2, -deep * rows), low - 1, y + 3.1, 'stand');
    for (const e of [-1, 1]) world.solid.addSeg(...at((e * L) / 2, -deep * rows), ...at((e * L) / 2, -deep * 2), low - 1, y + 0.6 * rows, 'stand');
  }

  // Rail round the ground, open towards the forecourt
  for (let i = 0; i < RING.length - 1; i++) {
    const [ax, az] = RING[i], [bx, bz] = RING[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 2.6);
    let last = null;
    for (let q = 0; q <= n; q++) {
      const x = ax + ((bx - ax) * q) / n, z = az + ((bz - az) * q) / n, y = GROUND(world, x, z);
      use(m, 'plain', 0xe8e6df);
      m.tube(x, y - 0.3, z, 0.055, 0.055, 1.35, 6);
      if (last) for (const h of [0.55, 1.02]) rod(m, [last[0], last[1] + h, last[2]], [x, y + h, z], 0.035, 0.035, 5);
      last = [x, y, z];
    }
    const h = GROUND(world, (ax + bx) / 2, (az + bz) / 2);
    world.solid.addSeg(ax, az, bx, bz, h - 1.2, h + 1.05, 'rail');
  }

  // Referees' table under an awning, oil cauldron and copper jugs on a level plinth that sinks cleanly into the slope
  const [jx, jz] = [-3212, 6176], jr = toward(jx, jz, ...ARENA);
  let jy = -1e9, jLow = 1e9;
  for (const [lx, lz] of [[-3.7, -1.6], [4.9, -1.6], [4.9, 2.0], [-3.7, 2.0]]) {
    const h = GROUND(world, ...local(jx, jz, jr, lx, lz));
    jy = Math.max(jy, h);
    jLow = Math.min(jLow, h);
  }
  const jFoot = jLow - jy - 0.55;
  m.at(jx, jy, jz, jr, () => {
    use(m, 'plain', 0xb7b0a0);
    m.box(0.6, (0.04 + jFoot) / 2, 0.2, 8.8, 0.04 - jFoot, 3.8, '-y');
    use(m, 'steel', 0x8b9195);
    for (const e of [-2, 2]) for (const g of [-1.3, 1.3]) m.tube(e, 0, g, 0.045, 0.045, 2.6, 6);
    use(m, 'plain', 0xa62f28);
    quadOut(m, [-2.3, 2.6, 1.6], [2.3, 2.6, 1.6], [2.3, 3.05, 0], [-2.3, 3.05, 0], 0, 1, 0.3);
    use(m, 'plain', 0xf0ece0);
    quadOut(m, [-2.3, 2.6, -1.6], [2.3, 2.6, -1.6], [2.3, 3.05, 0], [-2.3, 3.05, 0], 0, 1, -0.3);
    use(m, 'plain', 0x74502f);
    m.box(0, 0.74, 0.4, 3, 0.05, 0.75);
    for (const e of [-1.35, 1.35]) m.box(e, 0.37, 0.4, 0.06, 0.72, 0.65);
    use(m, 'plain', 0xe9e5d9);
    m.box(-0.5, 0.775, 0.4, 0.3, 0.02, 0.42);
    use(m, 'iron', 0x26292b);
    rod(m, [0.5, 0.77, 0.45], [0.55, 1.12, 0.52], 0.012, 0.012, 5);
    m.sphere(0.55, 1.14, 0.53, 0.035, 7, 5);
    for (const e of [-0.9, 0, 0.9]) { use(m, 'plain', 0xe9e9e6); m.box(e, 0.44, -0.35, 0.42, 0.04, 0.42); m.box(e, 0.68, -0.55, 0.42, 0.45, 0.04); m.box(e, 0.21, -0.35, 0.34, 0.42, 0.34); }
    use(m, 'iron', 0x2a2826);                                         // cauldron on three legs
    m.sphere(3.4, 0.52, 0.9, 0.48, 12, 7, 0.8);
    m.tube(3.4, 0.78, 0.9, 0.42, 0.45, 0.08, 12, false);
    for (let i = 0; i < 3; i++) rod(m, [3.4 + Math.cos(i * 2.1) * 0.3, 0.3, 0.9 + Math.sin(i * 2.1) * 0.3], [3.4 + Math.cos(i * 2.1) * 0.42, 0, 0.9 + Math.sin(i * 2.1) * 0.42], 0.03, 0.03, 5);
    use(m, 'glass', 0x8f7c1e);
    m.tube(3.4, 0.8, 0.9, 0.41, 0.41, 0.02, 12);
    use(m, 'gloss', 0xb0673a);
    for (const [x, z] of [[4.2, 0.5], [4.45, 1.1], [2.7, 1.5]]) {
      m.tube(x, 0, z, 0.13, 0.17, 0.2, 9);
      m.tube(x, 0.2, z, 0.17, 0.06, 0.2, 9);
      m.tube(x, 0.4, z, 0.06, 0.09, 0.09, 9);
      rod(m, [x + 0.13, 0.12, z], [x + 0.32, 0.38, z], 0.02, 0.014, 5);
    }
    use(m, 'plain', 0xd2b04a);
    for (const e of [-3, -3.4]) m.box(e, 0.18, 0.9, 0.24, 0.36, 0.24);
  });
  world.solid.addSeg(...local(jx, jz, jr, -1.5, 0.4), ...local(jx, jz, jr, 1.5, 0.4), jy - 0.3, jy + 0.77, 'table');
  world.solid.addPost(...local(jx, jz, jr, 3.4, 0.9), 0.5, jy - 0.3, jy + 0.85, 'cauldron');

  // Loudspeaker and flag poles
  for (const [x, z, flag] of [[-3222, 6201, 1], [-3164, 6216, 0], [-3143, 6190, 1], [-3174, 6170, 0], [-3205, 6158.5, 1]]) {
    if (insideBuilding(world, x, z)) continue;
    if (flag) flagpole(m, f, world, x, z, 7.2, 0.6, x < -3200 ? flags.nil_flag : flags.tr_flag);
    else {
      const y = GROUND(world, x, z);
      m.at(x, y, z, toward(x, z, ...ARENA), () => {
        use(m, 'steel', 0x8b9195);
        m.tube(0, -0.4, 0, 0.09, 0.06, 6.4, 7);
        for (const e of [-0.35, 0.35]) {
          use(m, 'plain', 0xdcdad2);
          m.at(e, 5.6, 0, e * 1.6, () => rod(m, [0, 0, 0.05], [0, -0.08, 0.62], 0.07, 0.3, 10));
        }
        m.data = [0, 0.3, 0, 0.7];
        m.tint(0xfff4d6);
        m.box(0, 6.05, 0.14, 0.8, 0.4, 0.12);
      });
      world.solid.addPost(x, z, 0.12, y - 0.4, y + 6, 'pole');
    }
  }
  const gate = spot(world, -3254, 6170, 14, 0.8, 1.2);
  if (gate) {
    board(world, k, uv.gures, gate.x, gate.z, toward(gate.x, gate.z, -3290, 6150), 6, 1.2, 3, 0x8f1d1d);
    paintLampGlow(world, gate.x, gate.z, 14, 0.42, [1, 0.7, 0.34]);
  }
  paintLampGlow(world, ...ARENA, 44, 0.52, [1, 0.95, 0.85]);
  out.wrestling = { x: ARENA[0], z: ARENA[1], desk: local(jx, jz, jr, 0, 2.4), gate };
}

/* ---------- tomb of the founder ---------- */

function tomb(world, k, uv, out) {
  const { m, s } = k;
  const [x, z] = TOMB, y = GROUND(world, x, z);
  const road = world.nearestRoad(x, z), ry = road ? toward(x, z, road.x, road.z) : 0;
  let low = y;
  for (const [a, b] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) low = Math.min(low, GROUND(world, ...local(x, z, ry, a, b)));
  m.at(x, y, z, ry, () => {
    use(m, 'plain', 0xcdc7b8);
    m.box(0, (0.28 + low - y - 0.5) / 2, 0, 6, 0.28 - (low - y - 0.5), 6, '-y');
    use(m, 'plain', 0xe8e4da);
    for (const e of [-1.7, 1.7]) for (const g of [-1.7, 1.7]) {
      m.box(e, 0.42, g, 0.6, 0.28, 0.6);
      m.tube(e, 0.56, g, 0.2, 0.17, 2.3, 12, false);
      m.box(e, 2.9, g, 0.52, 0.2, 0.52);
    }
    for (let i = 0; i < 4; i++)                                      // four arches and the drum
      m.at(0, 0, 0, (i * Math.PI) / 2, () => {
        for (let q = 0; q < 8; q++) {
          const a0 = (q / 8) * Math.PI, a1 = ((q + 1) / 8) * Math.PI;
          const p0 = [Math.cos(a0) * 1.46, 3 + Math.sin(a0) * 0.95], p1 = [Math.cos(a1) * 1.46, 3 + Math.sin(a1) * 0.95];
          for (const g of [1.92, 1.48]) quadOut(m, [p0[0], p0[1], g], [p1[0], p1[1], g], [p1[0], 4.3, g], [p0[0], 4.3, g], 0, 0, g > 1.7 ? 1 : -1);
          quadOut(m, [p0[0], p0[1], 1.92], [p1[0], p1[1], 1.92], [p1[0], p1[1], 1.48], [p0[0], p0[1], 1.48], 0, -1, 0);
        }
        for (const e of [-1.69, 1.69]) m.box(e, 3.65, 1.7, 0.46, 1.3, 0.44, '-y');
      });
    use(m, 'plain', 0xd5cfc1);
    m.box(0, 4.38, 0, 4.3, 0.2, 4.3);
    m.tube(0, 4.45, 0, 1.75, 1.7, 0.45, 8);
    use(m, 'steel', 0x6d797c);
    dome(m, 0, 4.88, 0, 1.75, 1.45, 18, 6, 0.3);
    use(m, 'gloss', 0xc79a3c);
    rod(m, [0, 6.3, 0], [0, 7.05, 0], 0.045, 0.015, 6);
    m.sphere(0, 6.5, 0, 0.1, 8, 5);
    use(m, 'plain', 0xf2efe7);                                       // long marble grave with a turbaned headstone
    m.box(0, 0.52, 0, 1.1, 0.5, 2.5);
    use(m, 'plain', 0x55613c);
    m.box(0, 0.79, 0, 0.8, 0.06, 2.1);
    use(m, 'plain', 0xf2efe7);
    m.box(0, 1.15, -1.12, 0.36, 1, 0.14);
    m.sphere(0, 1.82, -1.12, 0.22, 10, 6, 0.8);
    use(m, 'iron', 0x31433a);                                        // low railing with an opening in front
    for (let i = 0; i < 4; i++)
      m.at(0, 0, 0, (i * Math.PI) / 2, () => {
        for (let q = -14; q <= 14; q++) {
          const px = q * 0.2;
          if (i === 0 && Math.abs(px) < 0.75) continue;
          m.box(px, 0.72, 2.8, 0.03, 0.9, 0.03);
        }
        for (const h of [0.42, 1.15]) for (const [a, b] of i ? [[-2.8, 2.8]] : [[-2.8, -0.75], [0.75, 2.8]]) m.box((a + b) / 2, h, 2.8, b - a, 0.045, 0.045);
      });
    // Two soft warm entrance lanterns flanking the front opening
    for (const e of [-0.82, 0.82]) {
      use(m, 'iron', 0x2a332e);
      m.tube(e, 0.28, 2.8, 0.055, 0.045, 1.55, 6);
      m.box(e, 1.88, 2.8, 0.24, 0.05, 0.24);
      m.data = [0, 0.3, 0, 0.9];
      m.tint(0xffe0a8);
      m.sphere(e, 1.78, 2.8, 0.11, 8, 5);
    }
  });
  paintLampGlow(world, x, z, 12, 0.4, [1, 0.72, 0.36]);
  stripFloor(world, ...local(x, z, ry, 0, -3), ...local(x, z, ry, 0, 3), y + 0.28, y + 0.28, 6);
  const wall = (ax, az, bx, bz, h) => world.solid.addSeg(...local(x, z, ry, ax, az), ...local(x, z, ry, bx, bz), low - 0.5, y + h, 'tomb');
  wall(-2.8, -2.8, 2.8, -2.8, 1.2);
  wall(-2.8, -2.8, -2.8, 2.8, 1.2);
  wall(2.8, -2.8, 2.8, 2.8, 1.2);
  wall(-2.8, 2.8, -0.75, 2.8, 1.2);
  wall(0.75, 2.8, 2.8, 2.8, 1.2);
  for (const e of [-0.55, 0.55]) wall(e, -1.25, e, 1.25, 1);
  wall(-0.55, 1.25, 0.55, 1.25, 1);
  for (const e of [-1.7, 1.7]) for (const g of [-1.7, 1.7]) world.solid.addPost(...local(x, z, ry, e, g), 0.25, y, y + 3, 'tomb');
  s.at(x, y, z, ry, () => addSignQuad(s, 1.7, 0.42, 4.05, 1.95, uv.turbe, 0.05));
  out.tomb = { x, z, heading: ry, front: local(x, z, ry, 0, 4.2) };
}

/* ---------- Mehmetçik Parkı ---------- */

function mehmetcik(world, k, uv, flags, out) {
  const { m, f } = k;
  const path = [[-2955, 5536], [-2946, 5553], [-2949, 5575], [-2944, 5598], [-2936, 5622]];
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1.6);
    const nx = (-(bz - az) / L) * 1.1, nz = ((bx - ax) / L) * 1.1;
    for (let q = 0; q < n; q++) {
      const p = (t, e) => { const x = ax + (bx - ax) * t + nx * e, z = az + (bz - az) * t + nz * e; return [x, GROUND(world, x, z) + 0.03, z]; };
      const c = p((q + 0.5) / n, 0);
      if ([0, 1, 2, 10].includes(world.surface(c[0], c[2]))) continue;
      use(m, 'plain', q % 2 ? 0xb9a58c : 0xb09b82);
      quadOut(m, p(q / n, -1), p((q + 1) / n, -1), p((q + 1) / n, 1), p(q / n, 1), 0, 1, 0);
    }
  }
  path.forEach(([x, z], i) => {
    const a = spot(world, x + (i % 2 ? 2.6 : -2.6), z + 4, 8, 1, 1);
    if (a) parkBench(m, world, a.x, a.z, toward(a.x, a.z, x, z + 4));
    const l = spot(world, x + (i % 2 ? -2.4 : 2.4), z + 8, 8, 0.5, 1);
    if (l) parkLamp(m, world, l.x, l.z, 4);
  });
  const st = spot(world, -2952, 5546, 12, 1.4, 1.4);
  if (st) {                                                          // plain memorial stone, no names on it
    const y = GROUND(world, st.x, st.z), ry = toward(st.x, st.z, -2946, 5553);
    m.at(st.x, y, st.z, ry, () => {
      use(m, 'plain', 0xb8b2a5);
      m.box(0, 0.12, 0, 2.6, 0.5, 1.6);
      use(m, 'gloss', 0x3a3c3e);
      m.box(0, 1.3, 0, 1.5, 1.9, 0.3);
      use(m, 'gloss', 0xc79a3c);
      m.at(0, 1.6, 0.17, 0, () => { for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + Math.PI / 2; const q = a + Math.PI * 0.8; bar(m, [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0], [Math.cos(q) * 0.3, Math.sin(q) * 0.3, 0], 0.045, 0.03); } });
    });
    world.solid.addPost(st.x, st.z, 0.85, y - 0.4, y + 2.2, 'stone');
    const pole = spot(world, st.x + 3, st.z - 1, 6, 0.7, 1.4);
    if (pole) flagpole(m, f, world, pole.x, pole.z, 8.4, 0.4, flags.tr_flag);
  }
  const sign = spot(world, -2952, 5535, 10, 1, 0.8);
  if (sign) {
    const r = world.nearestRoad(sign.x, sign.z);
    board(world, k, uv.mehmetcik, sign.x, sign.z, r ? toward(sign.x, sign.z, r.x, r.z) : 0, 3, 0.75, 1.1, 0x1d663c);
  }
  out.park = { x: -2946, z: 5570 };
}

/* ---------- road signs and the gate of the workshops ---------- */

/** Post pair on the verge beside a road, facing the traffic that arrives. */
function verge(world, x, z, reach = 60) {
  const r = world.nearestRoad(x, z, (e) => e.cls !== 'service' && e.cls !== 'track' && !e.tunnel && !e.bridge);
  if (!r || Math.hypot(r.x - x, r.z - z) > reach) return null;
  for (let along = 0; along <= 40; along += 4)
    for (const side of [1, -1])
      for (let off = r.road.width / 2 + 1.5; off < r.road.width / 2 + 8; off += 1) {
        const px = r.x + r.tx * along - r.tz * off * side, pz = r.z + r.tz * along + r.tx * off * side;
        if (offRoad(world, px, pz, 1.4) && treeClear(world, px, pz, 1.5) && !solidBlocked(world, px, pz, world.height(px, pz), 0.6)) return { x: px, z: pz, tx: r.tx, tz: r.tz, r };
      }
  return null;
}

function signs(world, k, uv, out) {
  for (const [key, x, z] of [['cali', -3470, 5120], ['cali', -3115, 5745], ['yaylacik', -4560, 5010], ['yaylacik', -4640, 5330]]) {
    const at = verge(world, x, z);
    if (at) board(world, k, uv[key], at.x, at.z, Math.atan2(at.tx, at.tz), 2.4, 0.62, 1.7);
  }
  const school = spot(world, -3246, 5171, 16, 1, 0.8);
  if (school) {
    const near = world.nearestRoad(school.x, school.z);
    board(world, k, uv.okul, school.x, school.z, near ? toward(school.x, school.z, near.x, near.z) : Math.PI, 2.8, 0.7, 1.5, 0x8f1d1d);
  }
  // Steel portal across the entrance street of the industrial zone
  const { m, s } = k;
  const r = world.nearestRoad(-3140, 4760, (e) => !e.tunnel && !e.bridge && e.cls !== 'track' && e.cls !== 'service' && e.length > 60);
  if (r) {
    const ry = Math.atan2(r.tx, r.tz);
    let gx = r.x, gz = r.z, half = r.road.width / 2 + 0.75, free = false;
    for (const shift of [0, 3, -3, 6, -6, 10, -10, 14, -14, 18, -18, 24, -24]) {
      for (const pad of [0.65, 0.85, 1.05, 0.5]) {
        const hTry = r.road.width / 2 + pad;
        const cx = r.x + r.tx * shift, cz = r.z + r.tz * shift;
        const ok = [-1, 1].every((e) =>
          [-0.4, 0, 0.4].every((dx) => [-0.4, 0, 0.4].every((dz) => {
            const [px, pz] = local(cx, cz, ry, e * hTry + dx, dz);
            return !insideBuilding(world, px, pz) && ![0, 2, 4, 10].includes(world.surface(px, pz));
          }))
        );
        if (ok) { gx = cx; gz = cz; half = hTry; free = true; break; }
      }
      if (free) break;
    }
    if (free) {
      const y = world.terrain(gx, gz);
      m.at(gx, y, gz, ry, () => {
        for (const e of [-half, half]) {
          use(m, 'plain', 0x9a9c9c);
          m.box(e, 0.2, 0, 0.76, 1, 0.76);
          use(m, 'steel', 0x4d565c);
          for (const [a, b] of [[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22], [-0.22, 0.22]]) m.box(e + a, 3.3, b, 0.09, 6.2, 0.09);
          for (let h = 0.8; h < 6; h += 0.7) for (const g of [-0.22, 0.22]) bar(m, [e - 0.22, h, g], [e + 0.22, h + 0.7, g], 0.05, 0.05);
        }
        use(m, 'steel', 0x4d565c);
        for (const h of [5.4, 6.9]) for (const g of [-0.22, 0.22]) m.box(0, h, g, half * 2 + 0.5, 0.09, 0.09);
        use(m, 'plain', 0x23282c);
        m.box(0, 6.15, 0, half * 2 - 0.4, 1.34, 0.3);
      });
      const w = Math.min(half * 2 - 0.6, 7);
      s.at(gx, y, gz, ry, () => addSignQuad(s, w, 1.26, 6.15, 0.17, uv.sanayi, 0.55, true));
      paintLampGlow(world, gx, gz, 16, 0.45, [1, 0.75, 0.38]);
      for (const e of [-half, half]) world.solid.addPost(...local(gx, gz, ry, e, 0), 0.5, y - 0.5, y + 6.9, 'gate');
      out.gate = { x: gx, z: gz, heading: ry };
    }
  }
}

export function buildWest(world, mats, parent, rng = seeded(1334)) {
  if (!(world.meta?.rect?.[0] < -4000)) return;
  const { mat, uv, film } = atlas();
  const { mat: flagMat, uv: flags } = world.eastAtlas;
  const out = (world.west = {});
  const flush = (name, k, range) => {
    flushParts(parent, name, k.m, k.s, mats, mat, range);
    if (!k.v.empty) flushParts(parent, `${name}_film`, null, k.v, mats, film, range);
    if (!k.f.empty) flushParts(parent, `${name}_flags`, null, k.f, mats, flagMat, range);
  };
  const run = (name, fn, range = 480) => {
    const k = parts();
    fn(k);
    flush(name, k, range);
  };
  run('cali_square', (k) => caliSquare(world, k, uv, flags, out));
  run('yaylacik_square', (k) => yaylacikSquare(world, k, uv, flags, out));
  run('wrestling_ground', (k) => wrestling(world, k, uv, flags, out), 700);
  run('founder_tomb', (k) => tomb(world, k, uv, out));
  run('mehmetcik_park', (k) => mehmetcik(world, k, uv, flags, out));
  run('west_signs', (k) => signs(world, k, uv, out), 2600);
  const old = world.buildings.filter((b) => b.own && b.x < -3000 && b.n === 4);
  for (const [name, far] of [['cali_houses', (b) => b.x > -4000], ['yaylacik_houses', (b) => b.x <= -4000]]) run(name, (k) => old.filter(far).forEach((b) => timberHouse(world, k, uv, b, rng)), 620);
  out.houses = old.length;
  world.westCemeteries = [
    [-3012, 5575, 'mez_cali', 'cali_cemetery_1'], [-2985, 5620, 'mez_cali', 'cali_cemetery_2'],
    [-3463, 6110, 'mez_yukari', 'cali_cemetery_upper'], [-4630, 5000, 'mez_yaylacik', 'yaylacik_cemetery'],
  ].map(([x, z, key, name], i) => buildOneCemetery(world, mats, mat, { mezarlik: uv[key] }, parent, x, z, i, rng, { name, keep: [...TOMB, 6], cypresses: false })).filter(Boolean);
}
