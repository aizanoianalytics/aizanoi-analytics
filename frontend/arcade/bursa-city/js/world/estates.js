/** Names of the housing estates in big letters on their blocks, and which block it is: "ERGUVAN SİTESİ", "B BLOK". All names are made up. */
import * as THREE from '../vendor/three.module.min.js';
import { G, hash } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { propMaterial, M } from '../gfx/props.js';
import { F } from './facades.js';
import { jutAt } from './streetrules.js';

const STEMS = `ERGUVAN YASEMİN ÇINAR IHLAMUR MANOLYA PAPATYA ZAMBAK MENEKŞE KARANFİL LALE NERGİS SÜMBÜL KARDELEN GELİNCİK BEGONYA ORKİDE LEYLAK
MİMOZA AKASYA SEDİR LADİN MEŞE KESTANE ZEYTİN NAR BADEM GÜNEŞ GÖKKUŞAĞI BAHAR HUZUR DOSTLUK UMUT PINAR ŞELALE IRMAK ZÜMRÜT YAKUT İNCİ
MERCAN SAFİR ŞAFAK UFUK MARTI TURNA KUMRU MANZARA`.split(/\s+/);
const KINDS = ['SİTESİ', 'EVLERİ', 'KONUTLARI', 'SİTESİ', 'APARTMANLARI'];
const LETTERS = 'ABCDEFGHIJKLMNOP';
const HOMES = new Set(['apart', 'newapart', 'coop']);
/** Nothing sticks out of these, so letters can stand between two rows of windows. */
const FLAT = new Set([F.plain, F.bath, F.living, F.modern, F.pvc, F.shutter, F.wood]);
const INKS = [[0.045, 0.05, 0.045], [0.045, 0.05, 0.045], [0.02, 0.035, 0.09], [0.13, 0.02, 0.02], [0.02, 0.07, 0.035], [0.1, 0.05, 0.02]];
const PALE = [0.78, 0.76, 0.7];
const dice = (fam, k) => hash(fam * 31 + k);
const [W, H, COLS, T] = [512, 48, 4, 240];

/** Which blocks belong together, and what the place is called. */
export function planEstates(world) {
  const byFam = new Map();
  for (const b of world.buildings) {
    if (!b.fam || b.own || b.levels < 4 || !HOMES.has(b.style)) continue;
    if (!byFam.has(b.fam)) byFam.set(b.fam, []);
    byFam.get(b.fam).push(b);
  }
  const list = [];
  for (const [fam, blocks] of byFam) {
    if (blocks.length < 3 || dice(fam, 11) > 0.78) continue;
    const x = blocks.reduce((s, b) => s + b.x, 0) / blocks.length;
    const z = blocks.reduce((s, b) => s + b.z, 0) / blocks.length;
    // The next free name: no stem twice within a kilometre.
    let i = Math.floor(dice(fam, 5) * STEMS.length);
    for (let k = 0; k < STEMS.length && list.some((e) => e.stem === i && Math.hypot(e.x - x, e.z - z) < 1000); k++) i = (i + 1) % STEMS.length;
    const name = `${STEMS[i]} ${KINDS[Math.floor(dice(fam, 7) * KINDS.length)]}`;
    blocks.sort((a, b) => a.x + a.z * 0.3 - b.x - b.z * 0.3);
    list.push({ fam, stem: i, name, x, z, blocks });
  }
  return list;
}

/** The letters stand over this row of windows: high up on tall blocks, clear of the trees. */
const rowOf = (b) => (b.levels > 5 ? b.levels - 2 : 1);

/** Stretches of a wall without balconies beside the letters, in metres from its start. */
function stretches(cells, w) {
  const bay = w.L / w.bays;
  const row = rowOf(w.b);
  const out = [];
  let from = -1;
  for (let k = 0; k <= w.bays; k++) {
    const free = k < w.bays && FLAT.has(cells[(w.start + row * w.bays + k) * 2]) && FLAT.has(cells[(w.start + (row + 1) * w.bays + k) * 2]);
    if (free && from < 0) from = k;
    if (!free && from >= 0) {
      out.push({ w, at: ((from + k) / 2) * bay, size: (k - from) * bay });
      from = -1;
    }
  }
  return out;
}

export function buildEstates(world) {
  const group = new THREE.Group();
  group.name = 'estates';
  const estates = (world.estates = planEstates(world));
  const walls = new Map();
  for (const e of estates) for (const b of e.blocks) walls.set(b, []);
  const { facades } = world;
  for (const w of facades.walls) if (w.v1 === w.rows && w.L >= 3 && !w.blind) walls.get(w.b)?.push(w);

  const texts = [...new Set([...estates.map((e) => e.name), ...[...LETTERS].map((l) => `${l} BLOK`)])];
  const index = new Map(texts.map((t, i) => [t, i]));
  const rows = Math.ceil(texts.length / COLS);
  const c = document.createElement('canvas');
  c.width = W * COLS;
  c.height = rows * H;
  const x = c.getContext('2d');
  x.font = '900 42px "Arial Black", Arial, sans-serif';
  x.textBaseline = 'middle';
  x.fillStyle = '#fff';
  const wide = texts.map((t, i) => {
    const w = Math.min(W - 12, x.measureText(t).width);
    x.fillText(t, (i % COLS) * W + 6, Math.floor(i / COLS) * H + H / 2 + 2, W - 12);
    return w + 4;
  });
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  const material = propMaterial({ key: 'estate', map, cut: 0.4, fs: { map_fragment: 'diffuseColor.a *= texture2D(map, vMapUv).a;' } });

  const parts = new Map();
  const write = (text, s, ink, tall) => {
    const { w } = s;
    const i = index.get(text);
    const h = Math.min(tall, ((s.size - 0.5) * H) / wide[i]);
    if (h < 0.3) return false;
    w.named = true;
    const len = (wide[i] / H) * h;
    const t = s.at / w.L;
    const out = jutAt(w.runs, t * w.bays);
    const [px, pz] = [w.ax + (w.bx - w.ax) * t + w.nx * out, w.az + (w.bz - w.az) * t + w.nz * out];
    const y = w.b.floor + w.b.ground + w.b.storey * rowOf(w.b) + 0.12;
    const k = `${Math.floor((px - world.x0) / T)},${Math.floor((pz - world.z0) / T)}`;
    if (!parts.has(k)) parts.set(k, new Mesher({ extra: true }));
    const m = parts.get(k);
    const [u, v] = [((i % COLS) * W + 4) / c.width, 1 - (Math.floor(i / COLS) + 1) / rows];
    m.data = M.plain;
    m.at(px, y, pz, Math.atan2(w.nx, w.nz), () => {
      // The letters stand a little off the wall and throw their edge on it.
      for (const [dx, dz, colour] of [[-0.02, 0.025, ink.map((q) => q * 0.35)], [0, 0.07, ink]]) {
        m.color = colour;
        m.quad([dx - len / 2, dx - h / 2, dz], [dx + len / 2, dx - h / 2, dz], [dx + len / 2, dx + h / 2, dz], [dx - len / 2, dx + h / 2, dz], wide[i] / c.width, 1 / rows, u, v);
      }
    });
    return true;
  };
  for (const e of estates) {
    const dark = INKS[Math.floor(dice(e.fam, 3) * INKS.length)];
    e.blocks.forEach((b, n) => {
      const free = walls.get(b).flatMap((w) => stretches(facades.cells, w)).sort((p, q) => Math.min(q.size, 9) + q.w.score * 0.15 - Math.min(p.size, 9) - p.w.score * 0.15);
      const ink = b.c1[0] + b.c1[1] + b.c1[2] < 1.4 ? PALE : dark;
      const first = free.findIndex((s) => write(e.name, s, ink, b.levels > 5 ? 0.85 : 0.62));
      if (first >= 0) free.splice(first, 1);
      if (n < LETTERS.length) free.some((s) => write(`${LETTERS[n]} BLOK`, s, ink, b.levels > 5 ? 0.75 : 0.55));
    });
  }
  for (const m of parts.values()) {
    const mesh = new THREE.Mesh(m.build(), material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.range = 280;
    (G.ranged ??= []).push(mesh);
    group.add(mesh);
  }
  return group;
}
