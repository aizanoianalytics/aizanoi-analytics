/** Shared materials, canvas atlas, meshes and small geometric helpers for the landmarks. */
import * as THREE from '../../vendor/three.module.min.js';
import { G, clamp, seeded } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import { propMaterial, M } from '../../gfx/props.js';
import { departuresMaterial, lineMapMaterial } from './boards.js';
import { U } from '../../gfx/shading.js';
import { inCity } from '../bounds.js';

export { M };

export const LABELS = {
  st_ata: { text: 'ATAEVLER / 23 NİSAN', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  st_kuc: { text: 'KÜÇÜK SANAYİ', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  st_bes: { text: 'BEŞEVLER / BARIŞ', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  st_fsm: { text: 'FATİH SULTAN MEHMET', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  st_nil: { text: 'NİLÜFER', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  st_bag: { text: 'BAĞLARBAŞI', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  st_ihs: { text: 'İHSANİYE', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  st_kar: { text: 'KARAMAN', bg: '#16509e', fg: '#ffffff', sub: 'BursaRay' },
  to_kestel: { text: 'Gürsu / Kestel →', bg: '#e8a81c', fg: '#181818', sub: 'M2 yönü' },
  to_uni: { text: '← Üniversite', bg: '#e8a81c', fg: '#181818', sub: 'M2 yönü' },
  to_araba: { text: 'Arabayatağı →', bg: '#e8a81c', fg: '#181818', sub: 'M1 yönü' },
  to_emek: { text: '← Geçit / Balat', bg: '#e8a81c', fg: '#181818', sub: 'M1 yönü' },
  tren: { text: 'DİKKAT TREN', bg: '#f2c21a', fg: '#1b1b1b', sub: 'dur · bak · geç' },
  nil: { text: 'NİL PETROL', bg: '#b11e1e', fg: '#ffffff', sub: 'akaryakıt' },
  benzin: { text: '95 OKTAN', bg: '#16191c', fg: '#ffe13c', sub: '52.05 TL' },
  motorin: { text: 'MOTORİN', bg: '#16191c', fg: '#ffe13c', sub: '54.42 TL' },
  lpg: { text: 'LPG', bg: '#16191c', fg: '#ffe13c', sub: '25.46 TL' },
  kucuk: { text: 'KÜÇÜK SANAYİ SİTESİ', bg: '#154a8a', fg: '#ffffff', sub: 'Beşevler' },
  bilet: { text: 'BURSAKART', bg: '#1b5aaa', fg: '#ffffff', sub: 'bilet · dolum' },
  market: { text: 'NİL MARKET', bg: '#f2f2ec', fg: '#b11e1e', sub: 'büfe · market' },
  clock: { text: '12', bg: '#f3f1e8', fg: '#262626', sub: '' },
  cikis: { text: '↓  Çıkış', bg: '#e8a81c', fg: '#181818', sub: '' },
  bursaray_m: { text: 'M', bg: '#16847c', fg: '#ffffff', sub: 'BURSARAY' },
};

const COLS = 4;
const CW = 512;
const CH = 128;

export function makeAtlas() {
  const keys = Object.keys(LABELS);
  const rows = Math.ceil(keys.length / COLS);
  const c = document.createElement('canvas');
  c.width = COLS * CW;
  c.height = rows * CH;
  const x = c.getContext('2d');
  keys.forEach((k, i) => {
    const l = LABELS[k];
    const ox = (i % COLS) * CW;
    const oy = Math.floor(i / COLS) * CH;
    x.save();
    x.beginPath();
    x.rect(ox, oy, CW, CH);
    x.clip();
    x.translate(ox, oy);
    if (k.startsWith('st_')) {
      // Real BursaRay two-tone station board: navy-blue upper band + white lower band with teal subtitle.
      x.fillStyle = '#223e88';
      x.fillRect(0, 0, CW, CH * 0.58);
      x.fillStyle = '#f4f6f7';
      x.fillRect(0, CH * 0.58, CW, CH * 0.42);
      x.fillStyle = '#1b8a7d';
      x.fillRect(0, CH * 0.56, CW, 4);
      x.fillStyle = '#ffffff';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = 'bold 46px Arial, sans-serif';
      x.fillText(l.text, CW / 2, CH * 0.3, CW - 34);
      x.fillStyle = '#1a7d72';
      x.font = 'bold 26px Arial, sans-serif';
      x.fillText('BursaRay · Nilüfer', CW / 2, CH * 0.79, CW - 40);
      x.restore();
      return;
    }
    x.fillStyle = l.bg;
    x.fillRect(0, 0, CW, CH);
    x.strokeStyle = l.fg;
    x.globalAlpha = 0.55;
    x.lineWidth = 4;
    x.strokeRect(7, 7, CW - 14, CH - 14);
    x.globalAlpha = 1;
    x.fillStyle = l.fg;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    if (l.sub && k !== 'clock') {
      x.font = 'bold 54px Arial, sans-serif';
      x.fillText(l.text, CW / 2, CH * 0.4, CW - 36);
      x.font = 'bold 26px Arial, sans-serif';
      x.fillText(l.sub, CW / 2, CH * 0.78, CW - 40);
    } else {
      x.font = 'bold 58px Arial, sans-serif';
      x.fillText(l.text, CW / 2, CH * 0.52, CW - 32);
    }
    x.restore();
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const index = Object.fromEntries(keys.map((k, i) => [k, i]));
  const uv = (key) => {
    const i = index[key] ?? 0;
    return [((i % COLS) + 0.004) / COLS, 1 - (Math.floor(i / COLS) + 0.99) / rows, 0.992 / COLS, 0.98 / rows];
  };
  return { map, uv };
}

/** One metre of chain-link, white; meshes 6 cm across. The colour comes from the vertices. */
function chainTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = 'rgba(255,255,255,.004)';
    x.fillRect(0, 0, S, S);
    x.strokeStyle = '#fff';
    x.lineWidth = 2.6;
    for (let i = -S; i < S * 2; i += S / 16)
      for (const [y0, y1] of [[-8, S + 8], [S + 8, -8]]) {
        x.beginPath();
        x.moveTo(i - 8, y0);
        x.lineTo(i + S + 8, y1);
        x.stroke();
      }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One metre of the welded fence panels beside the railway: a wire every 5 cm, two together every 20 cm across. */
function wireTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = 'rgba(255,255,255,.004)';
    x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#fff';
    for (let i = 0; i < 20; i++) x.fillRect(i * 25.6 + 11, 0, 3.4, 512);
    for (let i = 0; i < 5; i++) for (const y of [46, 55]) x.fillRect(0, i * 102.4 + y, 512, 3.4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Trapezoid roofing sheet: one metre along the roof, four ribs; the colour comes from the vertices. */
function sheetTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const r = seeded(91);
    for (let i = 0; i < 4; i++) {
      // Crest, the flank in shadow, the groove, the flank in the light.
      for (const [at, w, g] of [[0, 26, 236], [26, 6, 128], [32, 24, 194], [56, 8, 255]]) {
        x.fillStyle = `rgb(${g},${g},${g - 3})`;
        x.fillRect(i * 64 + at, 0, w, 64);
      }
      x.fillStyle = 'rgba(40,42,44,.5)';
      x.fillRect(i * 64 + 31, 0, 2, 64);
    }
    for (let n = 0; n < 160; n++) {
      x.fillStyle = r() < 0.7 ? 'rgba(84,80,70,.07)' : 'rgba(255,255,255,.08)';
      x.fillRect(r() * 256, r() * 64, 2 + r() * 14, 1 + r() * 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Sixteen granite slabs, 2.4 m in all; the colour comes from the vertices. */
function slabTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  if (x) {
    const r = seeded(77);
    for (let i = 0; i < 16; i++) {
      const [a, b] = [(i % 4) * 128, (i >> 2) * 128];
      const g = 222 + Math.round(r() * 28);
      x.fillStyle = `rgb(${g},${g},${g - 2})`;
      x.fillRect(a, b, 128, 128);
      for (let n = 0; n < 420; n++) {
        x.fillStyle = r() < 0.6 ? 'rgba(60,62,66,.16)' : 'rgba(255,255,255,.3)';
        x.fillRect(a + r() * 126, b + r() * 126, 1 + r() * 2, 1 + r() * 2);
      }
      x.fillStyle = 'rgba(70,70,68,.75)';
      x.fillRect(a, b, 128, 2);
      x.fillRect(a, b, 2, 128);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function makeMats() {
  const atlas = makeAtlas();
  // Broad plain walls and slabs: weather, and a darker foot, or they look like cardboard.
  const plain = propMaterial({
    key: 'lm-plain',
    fs: {
      color_fragment: `if (vExtra.y > .74 && vExtra.z < .05 && vExtra.w < .01 && vFogDepth < 160.) {
  float up_ = vWPos.y - bcGround(vWPos.xz); vec2 w_ = vec2(vWPos.x + vWPos.z, vWPos.y);
  diffuseColor.rgb *= mix(.86, 1.06, bcNoise(vWPos.xz * .55 + vWPos.y * .8)) * mix(.93, 1.05, bcNoise(w_ * vec2(5., 1.1))) * mix(.95, 1.04, bcNoise(w_ * 23.) * smoothstep(20., 6., vFogDepth) + .25);
  diffuseColor.rgb *= mix(.76, 1., smoothstep(-.1, .7, up_ + bcNoise(w_ * 2.) * .3));
}`,
    },
  });
  const map = propMaterial({
    key: 'lm-map',
    map: atlas.map,
    fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor.rgb = vColor;' },
  });
  // Blended, not cut: from afar the wires melt into a grey veil.
  const net = (key, map) => propMaterial({ key, map, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const links = net('lm-links', chainTexture());
  const wire = net('lm-wire', wireTexture());
  const slab = propMaterial({ map: slabTexture() });
  const sheet = propMaterial({ map: sheetTexture() });
  return { ...G.mats, lmPlain: plain, lmSlab: slab, lmSheet: sheet, lmMap: map, lmLinks: links, lmWire: wire, lmDepartures: departuresMaterial(), lmLines: lineMapMaterial(), uv: atlas.uv };
}

export class Kit {
  constructor(name) {
    this.name = name;
    this.parts = { plain: new Mesher({ extra: true }), slab: new Mesher({ extra: true }), sheet: new Mesher({ extra: true }), map: new Mesher({ extra: true }), links: new Mesher({ extra: true }), wire: new Mesher({ extra: true }), goods: new Mesher({ extra: true }), departures: new Mesher({ extra: true }), lines: new Mesher({ extra: true }) };
    this.m = this.parts.plain;
  }
  plain() { return (this.m = this.parts.plain); }
  /** Paved with slabs; uv in units of 2.4 m. */
  slab() { return (this.m = this.parts.slab); }
  /** Roofing sheet; u in metres across the ribs. */
  sheet() { return (this.m = this.parts.sheet); }
  map() { return (this.m = this.parts.map); }
  /** Chain-link; uv in metres. */
  links() { return (this.m = this.parts.links); }
  /** Welded fence panels; uv in metres. */
  wire() { return (this.m = this.parts.wire); }
  /** Heaps, crates and cloth of the market sheet, see world/stall.js. */
  goods() { return (this.m = this.parts.goods); }
  /** The two sheets of boards.js. */
  departures() { return (this.m = this.parts.departures); }
  lines() { return (this.m = this.parts.lines); }
  flush(parent, mats, { range = 450, cast = true } = {}) {
    const group = new THREE.Group();
    group.name = this.name;
    for (const [kind, m] of Object.entries(this.parts)) {
      if (m.empty) continue;
      const mesh = new THREE.Mesh(m.build(), mats[{ plain: 'lmPlain', slab: 'lmSlab', sheet: 'lmSheet', map: 'lmMap', links: 'lmLinks', wire: 'lmWire', goods: 'goods', departures: 'lmDepartures', lines: 'lmLines' }[kind]]);
      mesh.castShadow = cast && kind !== 'wire' && kind !== 'links';
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.userData.range = range;
      mesh.userData.landmark = this.name;
      mesh.userData.tris = m.i.length / 3;
      (G.ranged ??= []).push(mesh);
      group.add(mesh);
    }
    parent.add(group);
    return group;
  }
}

export const use = (m, preset, hex, k = 1) => {
  m.data = M[preset];
  m.tint(hex, k);
  return m;
};

export function face(m, w, h, y, z, uv, back = true) {
  m.data = [0, 0.45, 0, 0.03];
  m.color = [1, 1, 1];
  const [u, v, du, dv] = uv;
  m.quad([-w / 2, y - h / 2, z], [w / 2, y - h / 2, z], [w / 2, y + h / 2, z], [-w / 2, y + h / 2, z], du, dv, u, v);
  if (back) m.quad([w / 2, y - h / 2, -z], [-w / 2, y - h / 2, -z], [-w / 2, y + h / 2, -z], [w / 2, y + h / 2, -z], du, dv, u, v);
}

const tmpA = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** Runs fn with local +y along the segment a->b, origin at a, length passed in. */
export function along3(m, a, b, fn) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return 0;
  tmpA.set(dx / len, dy / len, dz / len);
  tmpQ.setFromUnitVectors(UP, tmpA);
  const mat = new THREE.Matrix4().compose(new THREE.Vector3(a[0], a[1], a[2]), tmpQ, tmpS);
  const old = m.m;
  m.m = old ? old.clone().multiply(mat) : mat;
  fn(len);
  m.m = old;
  return len;
}

export function rod(m, a, b, r0, r1 = r0, seg = 4, caps = false) {
  return along3(m, a, b, (len) => m.tube(0, 0, 0, r0, r1, len, seg, caps));
}

export function bar(m, a, b, w, d = w, skip = '') {
  return along3(m, a, b, (len) => m.box(0, len / 2, 0, w, len, d, skip));
}

/** Quad from four cyclic corners, turned so its front faces `n`. */
export function quadOut(m, a, b, c, d, nx, ny, nz) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * nx + cy * ny + cz * nz < 0) m.quad(a, d, c, b);
  else m.quad(a, b, c, d);
}

export function triOut(m, a, b, c, nx, ny, nz) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * nx + cy * ny + cz * nz < 0) m.tri(a, c, b);
  else m.tri(a, b, c);
}

/** Dome with base at y, rim radius r and height h, normals outward. */
export function dome(m, x, y, z, r, h, seg = 16, rings = 5, pointed = 0) {
  const o = m.count;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const ang = (t * Math.PI) / 2;
    const rr = Math.max(0, Math.cos(ang) * r);
    const yy = y + Math.sin(ang) * h;
    const ny = Math.cos(ang) + pointed * t * 0.8;
    const nr = Math.sin(ang) + 0.05;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const s = Math.sin(a), c = Math.cos(a);
      m.vert(x + s * rr, yy, z + c * rr, s * nr, ny, c * nr, k / seg, t);
    }
  }
  for (let j = 0; j < rings; j++)
    for (let k = 0; k < seg; k++) {
      const q = o + j * (seg + 1) + k;
      m.i.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1);
    }
  return m;
}

export function pointInPoly(poly, x, z, n = poly.length / 2) {
  let hit = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2], zi = poly[i * 2 + 1];
    const xj = poly[j * 2], zj = poly[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

export function polyBounds(poly) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let i = 0; i < poly.length; i += 2) {
    x0 = Math.min(x0, poly[i]);
    x1 = Math.max(x1, poly[i]);
    z0 = Math.min(z0, poly[i + 1]);
    z1 = Math.max(z1, poly[i + 1]);
  }
  return { x0, z0, x1, z1 };
}

export function polyCentroid(poly) {
  let cx = 0, cz = 0;
  const n = poly.length / 2;
  for (let i = 0; i < poly.length; i += 2) {
    cx += poly[i];
    cz += poly[i + 1];
  }
  return { x: cx / n, z: cz / n };
}

export function polyArea(poly) {
  let a = 0;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) a += poly[j * 2] * poly[i * 2 + 1] - poly[i * 2] * poly[j * 2 + 1];
  return Math.abs(a) / 2;
}

export function wallDistance(b, x, z) {
  let best = 1e9;
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const ax = b.pts[i * 2], az = b.pts[i * 2 + 1];
    const dx = b.pts[j * 2] - ax, dz = b.pts[j * 2 + 1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Largest inscribed circle of a building footprint, by sampling inside it. */
export function inscribed(b) {
  let best = { x: b.x, z: b.z, r: 0 };
  const step = Math.max(0.7, Math.min(b.x1 - b.x0, b.z1 - b.z0) / 36);
  for (let z = b.z0; z <= b.z1; z += step)
    for (let x = b.x0; x <= b.x1; x += step) {
      if (!pointInPoly(b.pts, x, z, b.n)) continue;
      const r = wallDistance(b, x, z);
      if (r > best.r) best = { x, z, r };
    }
  for (const s of [0.5, 0.25]) {
    const { x, z } = best;
    for (let dz = -step; dz <= step; dz += step * s)
      for (let dx = -step; dx <= step; dx += step * s) {
        const px = x + dx, pz = z + dz;
        if (!pointInPoly(b.pts, px, pz, b.n)) continue;
        const r = wallDistance(b, px, pz);
        if (r > best.r) best = { x: px, z: pz, r };
      }
  }
  return best;
}

/** Oriented frame of a polygon: longest edge direction and exact bounding extents. */
export function frameOf(poly) {
  let bx = 1, bz = 0, best = 0;
  const n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = poly[j * 2] - poly[i * 2], dz = poly[j * 2 + 1] - poly[i * 2 + 1];
    const L = dx * dx + dz * dz;
    if (L > best) {
      best = L;
      bx = dx / Math.sqrt(L);
      bz = dz / Math.sqrt(L);
    }
  }
  const nx = -bz, nz = bx;
  let lo1 = 1e9, hi1 = -1e9, lo2 = 1e9, hi2 = -1e9;
  for (let i = 0; i < poly.length; i += 2) {
    const p1 = poly[i] * bx + poly[i + 1] * bz;
    const p2 = poly[i] * nx + poly[i + 1] * nz;
    lo1 = Math.min(lo1, p1); hi1 = Math.max(hi1, p1);
    lo2 = Math.min(lo2, p2); hi2 = Math.max(hi2, p2);
  }
  const c1 = (lo1 + hi1) / 2, c2 = (lo2 + hi2) / 2;
  return {
    cx: c1 * bx + c2 * nx, cz: c1 * bz + c2 * nz, bx, bz, nx, nz,
    halfL: (hi1 - lo1) / 2, halfW: (hi2 - lo2) / 2, heading: Math.atan2(bx, bz),
  };
}

/** Ear clipping triangulation of a simple polygon; returns flat triples of vertex indices. */
export function triangulate(pts, n = pts.length / 2) {
  const idx = Array.from({ length: n }, (_, i) => i);
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1];
  }
  if (area < 0) idx.reverse();
  const out = [];
  const cross = (a, b, c) => (pts[b * 2] - pts[a * 2]) * (pts[c * 2 + 1] - pts[a * 2 + 1]) - (pts[b * 2 + 1] - pts[a * 2 + 1]) * (pts[c * 2] - pts[a * 2]);
  const inTri = (a, b, c, p) => {
    const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 1e-6) continue;
      let ear = true;
      for (const p of idx) {
        if (p === a || p === b || p === c) continue;
        if (inTri(a, b, c, p)) { ear = false; break; }
      }
      if (!ear) continue;
      out.push(a, b, c);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

/** A flat roof slab filling a building polygon at height y, top facing up. */
export function roofSlab(m, b, y, drop = 0.16) {
  const tris = triangulate(b.pts, b.n);
  for (let i = 0; i < tris.length; i += 3) {
    const a = [b.pts[tris[i] * 2], y, b.pts[tris[i] * 2 + 1]];
    const c = [b.pts[tris[i + 1] * 2], y, b.pts[tris[i + 1] * 2 + 1]];
    const d = [b.pts[tris[i + 2] * 2], y, b.pts[tris[i + 2] * 2 + 1]];
    triOut(m, a, c, d, 0, 1, 0);
  }
  let cx = 0, cz = 0;
  for (let i = 0; i < b.n; i++) { cx += b.pts[i * 2]; cz += b.pts[i * 2 + 1]; }
  cx /= b.n; cz /= b.n;
  for (let i = 0; i < b.n; i++) {
    const j = (i + 1) % b.n;
    const ax = b.pts[i * 2], az = b.pts[i * 2 + 1], bx = b.pts[j * 2], bz = b.pts[j * 2 + 1];
    let nx = bz - az, nz = ax - bx;
    const L = Math.hypot(nx, nz) || 1;
    nx /= L; nz /= L;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    quadOut(m, [ax, y, az], [bx, y, bz], [bx, y - drop, bz], [ax, y - drop, az], nx, 0, nz);
  }
}

export function addFloor(world, x0, z0, x1, z1, at) {
  const f = { x0, z0, x1, z1, at };
  (world.floors ??= []).push(f);
  return f;
}

/** Walkable strip along a->b, width wide, height linear from y0 to y1. */
export function stripFloor(world, ax, az, bx, bz, y0, y1, wide) {
  const dx = bx - ax, dz = bz - az;
  const L = Math.hypot(dx, dz);
  if (L < 0.05) return null;
  const ux = dx / L, uz = dz / L;
  const nx = -uz, nz = ux;
  const h = wide / 2;
  const xs = [ax + nx * h, ax - nx * h, bx + nx * h, bx - nx * h];
  const zs = [az + nz * h, az - nz * h, bz + nz * h, bz - nz * h];
  return addFloor(world, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (x, z) => {
    const px = x - ax, pz = z - az;
    const t = (px * ux + pz * uz) / L;
    if (t < -0.001 || t > 1.001) return null;
    if (Math.abs(px * nx + pz * nz) > h) return null;
    return y0 + (y1 - y0) * clamp(t, 0, 1);
  });
}

/** Buildings by 40 m cell, so that a question about one spot does not go through the whole city. */
function lots(world) {
  const cells = new Map();
  for (const b of world.buildings)
    for (let i = Math.floor(b.x0 / 40); i <= Math.floor(b.x1 / 40); i++)
      for (let j = Math.floor(b.z0 / 40); j <= Math.floor(b.z1 / 40); j++) {
        const k = i * 1000 + j;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(b);
      }
  return cells;
}

export function insideBuilding(world, x, z, skip) {
  world.lots ??= lots(world);
  for (const b of world.lots.get(Math.floor(x / 40) * 1000 + Math.floor(z / 40)) ?? []) {
    if (b === skip) continue;
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    if (pointInPoly(b.pts, x, z, b.n)) return b;
  }
  return null;
}

export function solidBlocked(world, x, z, y, r = 0.3) {
  let hit = false;
  world.solid.near(x, z, r, (s) => {
    if (hit || s.y1 < y + 0.05 || s.y0 > y + 1.7) return;
    const t = clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
    if (Math.hypot(x - s.ax - s.tx * t, z - s.az - s.tz * t) < r) hit = true;
  }, (p) => {
    if (hit || p.y1 < y + 0.05 || p.y0 > y + 1.7) return;
    if (Math.hypot(x - p.x, z - p.z) < r + p.r) hit = true;
  });
  return hit;
}

/** Spiral scan for a spot on free ground; ok(x,z) decides. */
export function findSpot(world, cx, cz, rad, ok, step = 2) {
  if (ok(cx, cz)) return { x: cx, z: cz };
  for (let r = step; r <= rad; r += step) {
    const n = Math.max(8, Math.round((2 * Math.PI * r) / step));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      if (ok(x, z)) return { x, z };
    }
  }
  return null;
}

export function freeWalk(world, x, z, r = 1.2) {
  if (!inCity(x, z, 2)) return false;
  const s = world.surface(x, z);
  if ([0, 4, 10].includes(s)) return false;
  if (insideBuilding(world, x, z)) return false;
  return !solidBlocked(world, x, z, world.height(x, z), r);
}

export function slopeGround(world, x, z) {
  return world.terrain(x, z);
}

/** Paint a soft warm glow into the world's lamp map (capped so overlapping lamps never wash out walls). */
export function paintLampGlow(world, x, z, radius = 14, power = 0.28, color = [1, 0.64, 0.28]) {
  const tex = U.uLampMap?.value;
  const data = tex?.image?.data;
  if (!data) return;
  const W = tex.image.width, H = tex.image.height;
  const Q = (world.x1 - world.x0) / W;
  const cx = (x - world.x0) / Q, cz = (z - world.z0) / Q, R = radius / Q;
  const cap = 0.52;
  for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(H - 1, cz + R); j++) {
    for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(W - 1, cx + R); i++) {
      const q = 1 - ((i - cx) ** 2 + (j - cz) ** 2) / (R * R);
      if (q <= 0) continue;
      const p = q * q * power;
      const o = (j * W + i) * 4;
      for (let k = 0; k < 3; k++) {
        const cur = (data[o + k] / 255) ** 2;
        const next = Math.min(Math.max(cur, cap), cur + color[k] * p);
        data[o + k] = Math.min(255, Math.round(Math.sqrt(next) * 255));
      }
    }
  }
  tex.needsUpdate = true;
}
