/** Bursa Şehir Stadyumu (Timsah Arena): crocodile shell, two-tier bowl, pitch, gates and far LOD. */
import * as THREE from '../../vendor/three.module.min.js';
import { G, clamp } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import { propMaterial } from '../../gfx/props.js';
import { phase } from '../../game/matchrules.js';
import { use, rod, bar, quadOut, triOut, addFloor, pointInPoly } from './kit.js';

const GREEN_A = 0x168a3e;
const GREEN_B = 0x106e30;
const GREEN_C = 0x22a34e;
const GREEN_D = 0x0b5224;
const WHITE = 0xf0f1eb;
const CONC = 0xc8c5bc;
const DARK_CONC = 0x8b8a83;
const STEEL = 0x7d8488;
const TURF_A = 0x567a42;
const TURF_B = 0x4b6d38;

let stadiumUpdate = null;

/** Lit up in the evening of a match, until the last ones have gone home. */
function isMatchEvening() {
  const sky = G.sky;
  return !sky?.date || !!phase(sky.date, sky.hour);
}

function makeShellMaterial() {
  const uMatch = { value: isMatchEvening() ? 1 : 0 };
  const mat = propMaterial({
    key: 'stadium-shell',
    uniforms: { uMatch },
    fragment: 'uniform float uMatch;',
    fs: {
      emissivemap_fragment:
        'float mg = mix(0.14, 1.0, uMatch); float em = vExtra.w > 0.85 ? vExtra.w : vExtra.w * mg; totalEmissiveRadiance += diffuseColor.rgb * em * uLamp.x * 4.2;',
    },
  });
  return { mat, uMatch };
}

function makeStadiumAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  const box = (x, y, w, h, bg, fg, title, sub, border = fg) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (sub) {
      ctx.font = `bold ${Math.round(h * 0.36)}px Arial, sans-serif`;
      ctx.fillText(title, x + w / 2, y + h * 0.4, w - 40);
      ctx.font = `bold ${Math.round(h * 0.2)}px Arial, sans-serif`;
      ctx.fillText(sub, x + w / 2, y + h * 0.76, w - 44);
    } else {
      ctx.font = `bold ${Math.round(h * 0.44)}px Arial, sans-serif`;
      ctx.fillText(title, x + w / 2, y + h * 0.52, w - 36);
    }
    ctx.restore();
  };
  // Top row: main stadium sign (full width)
  box(0, 0, 1024, 128, '#0e5c2b', '#ffffff', 'BURSA ŞEHİR STADYUMU', '43.000 · NİLÜFER · BURSA', '#7fe09a');
  // Row 2: scoreboard left, ad ribbon right
  box(0, 128, 512, 192, '#101614', '#e8f7ec', 'BURSA  2  -  0  KONUK', 'BURSA ŞEHİR STADYUMU · 74\'', '#1f9e4c');
  box(512, 128, 512, 192, '#147a38', '#ffffff', 'YEŞİL · BEYAZ · BURSA', 'BURSA ŞEHİR STADYUMU · FAIR PLAY', '#ffffff');
  // Row 3: four gates
  box(0, 320, 256, 192, '#126e33', '#ffffff', 'DOĞU GİRİŞİ', 'A KAPISI · AÇIK', '#a8f0bc');
  box(256, 320, 256, 192, '#0f5729', '#ffffff', 'KUZEY TRİBÜN', 'TİMSAH KAPISI', '#8ce0a4');
  box(512, 320, 256, 192, '#0f5729', '#ffffff', 'GÜNEY TRİBÜN', 'B KAPISI', '#8ce0a4');
  box(768, 320, 256, 192, '#144c2e', '#ffffff', 'BATI TRİBÜN', 'VIP · BASIN', '#8ce0a4');

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = propMaterial({
    key: 'stadium-signs',
    map,
    fs: { map_fragment: 'if (vMapUv.x < 0.) diffuseColor.rgb = vColor;' },
  });
  const uv = (px, py, pw, ph) => [
    (px + 2) / 1024,
    1 - (py + ph - 2) / 512,
    (pw - 4) / 1024,
    (ph - 4) / 512,
  ];
  return {
    mat,
    uv: {
      main: uv(0, 0, 1024, 128),
      score: uv(0, 128, 512, 192),
      ad: uv(512, 128, 512, 192),
      east: uv(0, 320, 256, 192),
      north: uv(256, 320, 256, 192),
      south: uv(512, 320, 256, 192),
      west: uv(768, 320, 256, 192),
    },
  };
}

function signQuad(m, w, h, y, z, uv, glow = 0.6, back = false) {
  m.data = [0, 0.4, 0, glow];
  m.color = [1, 1, 1];
  const [u, v, du, dv] = uv;
  m.quad([-w / 2, y - h / 2, z], [w / 2, y - h / 2, z], [w / 2, y + h / 2, z], [-w / 2, y + h / 2, z], du, dv, u, v);
  if (back) m.quad([w / 2, y - h / 2, -z], [-w / 2, y - h / 2, -z], [-w / 2, y + h / 2, -z], [w / 2, y + h / 2, -z], du, dv, u, v);
}

/** Super-elliptical stadium oval point at angle `a` (0 = +x east, -PI/2 = -z north head). */
function oval(ax, az, a, p = 0.82) {
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  return [Math.sign(ca) * Math.pow(Math.abs(ca), p) * ax, Math.sign(sa) * Math.pow(Math.abs(sa), p) * az];
}

function stadiumFrame(world) {
  let cx = 4245.1;
  let cz = 1091.6;
  let heading = -0.232;
  const pa = (world.areas ?? []).find(
    (a) => a[0] === 'pitch' && a[3]?.length >= 8 && Math.hypot(a[3][0] - 4245, a[3][1] - 1091) < 120,
  );
  if (pa) {
    const f = pa[3];
    const n = (f.length - 2) / 2;
    let sx = 0, sz = 0;
    for (let i = 0; i < n; i++) { sx += f[i * 2]; sz += f[i * 2 + 1]; }
    cx = sx / n;
    cz = sz / n;
    let xx = 0, zz = 0, xz = 0;
    for (let i = 0; i < n; i++) {
      const dx = f[i * 2] - cx, dz = f[i * 2 + 1] - cz;
      xx += dx * dx; zz += dz * dz; xz += dx * dz;
    }
    heading = 0.5 * Math.atan2(2 * xz, zz - xx);
  }
  const y0 = world.terrain(cx, cz) + 0.14;
  return { cx, cz, heading, y0 };
}

function cleanupExistingPitch(world, parent, cx, cz) {
  if (parent) {
    for (let i = parent.children.length - 1; i >= 0; i--) {
      const ch = parent.children[i];
      if (!/^pitch_/.test(ch.name || '')) continue;
      const parts = ch.name.split('_');
      const px = Number(parts[parts.length - 2]);
      const pz = Number(parts[parts.length - 1]);
      if (!Number.isFinite(px) || Math.hypot(px - cx, pz - cz) > 95) continue;
      ch.traverse((o) => {
        if (o.isMesh && G.ranged) {
          const idx = G.ranged.indexOf(o);
          if (idx >= 0) G.ranged.splice(idx, 1);
        }
      });
      parent.remove(ch);
    }
  }
  if (world.solid) {
    const inside = (x, z) => Math.hypot(x - cx, z - cz) < 76;
    const isPitchProp = (ref) => ref === 'cage' || ref === 'goal' || ref === 'floodlight';
    world.solid.segs = world.solid.segs.filter((s) => !(isPitchProp(s.ref) && inside((s.ax + s.bx) / 2, (s.az + s.bz) / 2)));
    world.solid.posts = world.solid.posts.filter((p) => !(isPitchProp(p.ref) && inside(p.x, p.z)));
    for (const cell of world.solid.cells.values()) {
      cell.segs = cell.segs.filter((s) => !(isPitchProp(s.ref) && inside((s.ax + s.bx) / 2, (s.az + s.bz) / 2)));
      cell.posts = cell.posts.filter((p) => !(isPitchProp(p.ref) && inside(p.x, p.z)));
    }
  }
}

function buildPitch(m, signs, uv) {
  const L = 105;
  const W = 68;
  const apronL = 122;
  const apronW = 86;
  // Green pitch apron surround
  use(m, 'plain', 0x3f5e30, 0.96);
  m.quad([-apronW / 2, 0.02, apronL / 2], [apronW / 2, 0.02, apronL / 2], [apronW / 2, 0.02, -apronL / 2], [-apronW / 2, 0.02, -apronL / 2]);
  // Mowed grass stripes across the playing surface
  const stripes = 16;
  const sl = L / stripes;
  for (let i = 0; i < stripes; i++) {
    use(m, 'plain', i % 2 ? TURF_A : TURF_B, 0.96);
    const z0 = -L / 2 + i * sl;
    const z1 = z0 + sl;
    m.quad([-W / 2 - 2, 0.04, z1], [W / 2 + 2, 0.04, z1], [W / 2 + 2, 0.04, z0], [-W / 2 - 2, 0.04, z0]);
  }
  // Crisp white FIFA pitch lines
  const yL = 0.07;
  const lw = 0.16;
  use(m, 'plain', 0xf3f4ee, 0.92);
  const line = (x0, z0, x1, z1, w = lw) => {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const nx = (-dz / len) * (w / 2), nz = (dx / len) * (w / 2);
    quadOut(m, [x0 - nx, yL, z0 - nz], [x0 + nx, yL, z0 + nz], [x1 + nx, yL, z1 + nz], [x1 - nx, yL, z1 - nz], 0, 1, 0);
  };
  const rect = (x0, z0, x1, z1) => {
    line(x0, z0, x1, z0);
    line(x1, z0, x1, z1);
    line(x1, z1, x0, z1);
    line(x0, z1, x0, z0);
  };
  rect(-W / 2, -L / 2, W / 2, L / 2);
  line(-W / 2, 0, W / 2, 0);
  // Center circle (9.15 m) & spot
  const seg = 32;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    line(Math.sin(a0) * 9.15, Math.cos(a0) * 9.15, Math.sin(a1) * 9.15, Math.cos(a1) * 9.15);
  }
  m.box(0, yL, 0, 0.55, 0.02, 0.55, '-y');
  // Penalty areas, 6-yard boxes, penalty spots, arcs
  for (const s of [-1, 1]) {
    const gz = s * (L / 2);
    rect(-20.16, gz, 20.16, gz - s * 16.5);
    rect(-9.16, gz, 9.16, gz - s * 5.5);
    const pz = gz - s * 11;
    m.box(0, yL, pz, 0.45, 0.02, 0.45, '-y');
    for (let i = 0; i < 12; i++) {
      const a0 = -0.92 + (1.84 * i) / 12;
      const a1 = -0.92 + (1.84 * (i + 1)) / 12;
      line(Math.sin(a0) * 9.15, pz - s * Math.cos(a0) * 9.15, Math.sin(a1) * 9.15, pz - s * Math.cos(a1) * 9.15);
    }
    // FIFA goal (7.32m x 2.44m)
    const gw = 7.32, gh = 2.44, gd = 2.1;
    use(m, 'plain', 0xf6f6f0, 0.8);
    for (const sx of [-1, 1]) {
      rod(m, [sx * gw / 2, 0, gz], [sx * gw / 2, gh, gz], 0.065, 0.065, 6);
      rod(m, [sx * gw / 2, gh, gz], [sx * gw / 2, gh * 0.86, gz + s * gd], 0.04, 0.04, 5);
      rod(m, [sx * gw / 2, 0.06, gz], [sx * gw / 2, 0.06, gz + s * (gd + 0.3)], 0.045, 0.045, 5);
      rod(m, [sx * gw / 2, gh * 0.86, gz + s * gd], [sx * gw / 2, 0.06, gz + s * (gd + 0.3)], 0.04, 0.04, 5);
    }
    rod(m, [-gw / 2, gh, gz], [gw / 2, gh, gz], 0.065, 0.065, 6);
    rod(m, [-gw / 2, gh * 0.86, gz + s * gd], [gw / 2, gh * 0.86, gz + s * gd], 0.04, 0.04, 5);
    rod(m, [-gw / 2, 0.06, gz + s * (gd + 0.3)], [gw / 2, 0.06, gz + s * (gd + 0.3)], 0.04, 0.04, 5);
    // Net strands
    use(m, 'plain', 0xe2e4de, 0.9);
    for (let k = 1; k < 12; k++) {
      const nx = -gw / 2 + (gw * k) / 12;
      rod(m, [nx, gh, gz], [nx, gh * 0.86, gz + s * gd], 0.015, 0.015, 3);
      rod(m, [nx, gh * 0.86, gz + s * gd], [nx, 0.06, gz + s * (gd + 0.3)], 0.015, 0.015, 3);
    }
    for (const f of [0.25, 0.5, 0.75]) {
      const ny = gh * f;
      const nz = gz + s * (gd + 0.3 * (1 - f));
      rod(m, [-gw / 2, ny, nz], [gw / 2, ny, nz], 0.015, 0.015, 3);
    }
  }
  // Corner flags
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const fx = sx * (W / 2), fz = sz * (L / 2);
      use(m, 'plain', WHITE, 0.85);
      rod(m, [fx, 0, fz], [fx, 1.55, fz], 0.028, 0.024, 4);
      use(m, 'plain', GREEN_A, 0.9);
      m.box(fx + sx * 0.22, 1.38, fz, 0.42, 0.28, 0.03);
    }
  // Team dugouts along west touchline
  for (const dz of [-14, 14]) {
    const dx = -W / 2 - 4.2;
    use(m, 'steel', 0x36403c, 0.8);
    m.box(dx, 0.14, dz, 2.2, 0.28, 9.2);
    use(m, 'glass', 0x4f7882, 0.85);
    m.box(dx - 0.92, 1.25, dz, 0.08, 2.1, 8.8);
    m.box(dx, 2.32, dz, 2.0, 0.08, 9.0);
    for (const sz of [-4.4, 4.4]) m.box(dx, 1.25, dz + sz, 1.9, 2.1, 0.08);
    use(m, 'plain', GREEN_A, 0.85);
    m.box(dx + 0.95, 2.35, dz, 0.16, 0.14, 9.1);
    for (let s = -3.4; s <= 3.4; s += 0.96) {
      use(m, 'plain', WHITE, 0.9);
      m.box(dx - 0.35, 0.62, dz + s, 0.45, 0.55, 0.48);
      use(m, 'plain', GREEN_A, 0.85);
      m.box(dx - 0.55, 0.98, dz + s, 0.12, 0.55, 0.44);
    }
  }
  // LED perimeter boards around the pitch (leave gap at East entry x > 0, |z| < 5)
  const bx = W / 2 + 4.8;
  const bz = L / 2 + 5.6;
  const addAd = (ax, az, cx0, cz0, segs) => {
    const dx = cx0 - ax, dz = cz0 - az, len = Math.hypot(dx, dz);
    const hdg = Math.atan2(dx, dz);
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const mx = ax + dx * ((t0 + t1) / 2), mz = az + dz * ((t0 + t1) / 2);
      const sw = len / segs - 0.06;
      use(m, 'plain', 0x1e2421, 0.85);
      m.at(mx, 0.5, mz, hdg, () => m.box(0, 0, 0, 0.18, 0.96, sw));
      signs.at(mx, 0.5, mz, hdg + Math.PI / 2, () => signQuad(signs, sw, 0.86, 0, 0.11, uv.ad, 0.55, false));
    }
  };
  addAd(-bx, -bz, -bx, bz, 12);
  addAd(bx, bz, bx, 5.5, 5);
  addAd(bx, -5.5, bx, -bz, 5);
  addAd(-bx, bz, bx, bz, 8);
  addAd(bx, -bz, -bx, -bz, 8);
}

function buildBowl(m, signs, uv) {
  const N = 56;
  const gateIdx = 0; // index 0 is angle 0 (+x east) — open entry portal
  const isGate = (i) => i === gateIdx || i === N - 1;

  // Pitch retaining wall & lower concourse apron
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const [x0, z0] = oval(42, 60, a0);
    const [x1, z1] = oval(42, 60, a1);
    const nx = -(Math.cos((a0 + a1) / 2));
    const nz = -(Math.sin((a0 + a1) / 2));
    if (!isGate(i)) {
      use(m, 'plain', CONC, 0.94);
      quadOut(m, [x0, 0, z0], [x1, 0, z1], [x1, 1.3, z1], [x0, 1.3, z0], nx, 0, nz);
    }
  }

  // Lower tier: 11 stepped seating rings from (42,60,y=1.3) to (68,86,y=12.4)
  const lowerSteps = 11;
  for (let s = 0; s < lowerSteps; s++) {
    const t0 = s / lowerSteps, t1 = (s + 1) / lowerSteps;
    const ax0 = 42 + 26 * t0, az0 = 60 + 26 * t0;
    const ax1 = 42 + 26 * t1, az1 = 60 + 26 * t1;
    const y0 = 1.3 + 11.1 * t0, y1 = 1.3 + 11.1 * t1;
    for (let i = 0; i < N; i++) {
      // Keep the East portal clear for the lower 4 rows so the player walks straight into the bowl
      if (isGate(i) && s < 4) continue;
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const [ix0, iz0] = oval(ax0, az0, a0);
      const [ix1, iz1] = oval(ax0, az0, a1);
      const [ox0, oz0] = oval(ax1, az1, a0);
      const [ox1, oz1] = oval(ax1, az1, a1);
      const am = (a0 + a1) / 2;
      const inx = -Math.cos(am), inz = -Math.sin(am);
      // Bursaspor green-and-white mosaic block pattern + concrete stair aisles
      const aisle = i % 7 === 3;
      const whiteBand = (s >= 4 && s <= 6) || (Math.floor(i / 4) % 2 === 1 && s % 3 === 0);
      const seatCol = aisle ? DARK_CONC : whiteBand ? WHITE : (i + s) % 2 ? GREEN_A : GREEN_B;
      use(m, 'plain', seatCol, 0.92);
      // Tread (top of seating step)
      quadOut(m, [ix0, y1, iz0], [ox0, y1, oz0], [ox1, y1, oz1], [ix1, y1, iz1], 0, 1, 0);
      // Riser (front face of step, slightly darker concrete/seat)
      use(m, 'plain', aisle ? 0x76756f : whiteBand ? 0xd9dbd4 : GREEN_D, 0.94);
      quadOut(m, [ix0, y0, iz0], [ix1, y0, iz1], [ix1, y1, iz1], [ix0, y1, iz0], inx, 0, inz);
    }
  }

  // Mid-tier fascia concrete ribbon + glowing VIP skyboxes (y = 12.4 .. 16.8)
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const inx = -Math.cos(am), inz = -Math.sin(am);
    const [fx0, fz0] = oval(68, 86, a0);
    const [fx1, fz1] = oval(68, 86, a1);
    const [bx0, bz0] = oval(71.5, 89.5, a0);
    const [bx1, bz1] = oval(71.5, 89.5, a1);
    // White mid-tier parapet fascia
    use(m, 'plain', WHITE, 0.9);
    quadOut(m, [fx0, 12.4, fz0], [fx1, 12.4, fz1], [fx1, 13.7, fz1], [fx0, 13.7, fz0], inx, 0, inz);
    quadOut(m, [fx0, 13.7, fz0], [bx0, 13.7, bz0], [bx1, 13.7, bz1], [fx1, 13.7, fz1], 0, 1, 0);
    // Upper tier backing wall (solid dark concrete shell behind upper stands so no sky peeks through)
    const [uw0, uwz0] = oval(96.6, 114.6, a0);
    const [uw1, uwz1] = oval(96.6, 114.6, a1);
    use(m, 'plain', 0x3a403d, 0.96);
    quadOut(m, [uw0, 12.0, uwz0], [uw1, 12.0, uwz1], [uw1, 35.8, uwz1], [uw0, 35.8, uwz0], inx, 0, inz);
    // Lower tier backing wall (except open East portal)
    if (!isGate(i)) {
      const [lw0, lwz0] = oval(68.6, 86.6, a0);
      const [lw1, lwz1] = oval(68.6, 86.6, a1);
      quadOut(m, [lw0, 0, lwz0], [lw1, 0, lwz1], [lw1, 13.0, lwz1], [lw0, 13.0, lwz0], inx, 0, inz);
    }
    // VIP Hospitality glass ribbon (soft warm glow at night)
    m.data = [0, 0.14, 0.15, i % 3 === 0 ? 0.24 : 0.12];
    m.color = i % 3 === 0 ? [0.92, 0.84, 0.62] : [0.22, 0.34, 0.4];
    quadOut(m, [bx0, 13.7, bz0], [bx1, 13.7, bz1], [bx1, 16.6, bz1], [bx0, 16.6, bz0], inx, 0, inz);
    // Upper tier cantilever soffit & white fascia
    const [ux0, uz0] = oval(65.5, 83.5, a0);
    const [ux1, uz1] = oval(65.5, 83.5, a1);
    use(m, 'plain', CONC, 0.94);
    quadOut(m, [bx0, 16.6, bz0], [ux0, 16.6, uz0], [ux1, 16.6, uz1], [bx1, 16.6, bz1], 0, -1, 0);
    use(m, 'plain', WHITE, 0.9);
    quadOut(m, [ux0, 16.6, uz0], [ux1, 16.6, uz1], [ux1, 17.8, uz1], [ux0, 17.8, uz0], inx, 0, inz);
  }

  // Upper tier: 13 steeper stepped seating rings from (65.5,83.5,y=17.8) to (96,114,y=32.4)
  const upperSteps = 13;
  for (let s = 0; s < upperSteps; s++) {
    const t0 = s / upperSteps, t1 = (s + 1) / upperSteps;
    const ax0 = 65.5 + 30.5 * t0, az0 = 83.5 + 30.5 * t0;
    const ax1 = 65.5 + 30.5 * t1, az1 = 83.5 + 30.5 * t1;
    const y0 = 17.8 + 14.6 * t0, y1 = 17.8 + 14.6 * t1;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const [ix0, iz0] = oval(ax0, az0, a0);
      const [ix1, iz1] = oval(ax0, az0, a1);
      const [ox0, oz0] = oval(ax1, az1, a0);
      const [ox1, oz1] = oval(ax1, az1, a1);
      const am = (a0 + a1) / 2;
      const inx = -Math.cos(am), inz = -Math.sin(am);
      const aisle = i % 7 === 3;
      const whiteStripe = (i % 6 < 2) || (s === 6);
      const seatCol = aisle ? DARK_CONC : whiteStripe ? WHITE : (i + s) % 2 ? GREEN_A : GREEN_C;
      use(m, 'plain', seatCol, 0.92);
      quadOut(m, [ix0, y1, iz0], [ox0, y1, oz0], [ox1, y1, oz1], [ix1, y1, iz1], 0, 1, 0);
      use(m, 'plain', aisle ? 0x76756f : whiteStripe ? 0xd9dbd4 : GREEN_D, 0.94);
      quadOut(m, [ix0, y0, iz0], [ix1, y0, iz1], [ix1, y1, iz1], [ix0, y1, iz0], inx, 0, inz);
    }
  }

  // Cantilevered white PTFE roof ring + inner floodlight gantry ring + roof trusses
  const roofOutY = 36.2;
  const roofInY = 33.8;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const inx = -Math.cos(am), inz = -Math.sin(am);
    const [ox0, oz0] = oval(101, 119, a0);
    const [ox1, oz1] = oval(101, 119, a1);
    const [ix0, iz0] = oval(46, 65, a0);
    const [ix1, iz1] = oval(46, 65, a1);
    // Roof top surface (crisp off-white tensioned membrane)
    use(m, 'plain', 0xe8eae4, 0.85);
    quadOut(m, [ix0, roofInY + 0.55, iz0], [ox0, roofOutY, oz0], [ox1, roofOutY, oz1], [ix1, roofInY + 0.55, iz1], 0, 1, 0);
    // Roof underside soffit (light grey-white)
    use(m, 'plain', 0xcad0cc, 0.9);
    quadOut(m, [ox0, roofOutY - 0.6, oz0], [ix0, roofInY, iz0], [ix1, roofInY, iz1], [ox1, roofOutY - 0.6, oz1], 0, -1, 0);
    // Inner oculus fascia rim (green accent trim)
    use(m, 'plain', GREEN_A, 0.85);
    quadOut(m, [ix0, roofInY, iz0], [ix1, roofInY, iz1], [ix1, roofInY + 0.6, iz1], [ix0, roofInY + 0.6, iz0], inx, 0, inz);
    // Structural radial truss beams every 2nd segment
    if (i % 2 === 0) {
      use(m, 'steel', 0xd6dbd8, 0.82);
      bar(m, [ix0, roofInY - 0.35, iz0], [ox0, roofOutY - 1.2, oz0], 0.55, 0.75);
      // Floodlight luminaire pods along inner roof oculus
      const [lx, lz] = oval(46.8, 65.8, am);
      use(m, 'steel', 0x3b4240, 0.85);
      m.box(lx, roofInY - 0.75, lz, 2.2, 0.7, 2.2);
      m.data = [0, 0.3, 0, 1];
      m.color = [1, 0.98, 0.9];
      m.box(lx + inx * 0.9, roofInY - 0.95, lz + inz * 0.9, 1.8, 0.55, 1.8);
    }
  }

  // Two giant stadium LED scoreboards at North and South ends
  for (const s of [-1, 1]) {
    const sz = s * 78;
    use(m, 'steel', 0x262b29, 0.85);
    m.at(0, 29.8, sz, s > 0 ? Math.PI : 0, () => {
      m.box(0, 0, 0, 18.5, 6.8, 0.9);
      bar(m, [-6.5, 3.4, 0], [-6.5, 5.4, 0], 0.3, 0.3);
      bar(m, [6.5, 3.4, 0], [6.5, 5.4, 0], 0.3, 0.3);
    });
    signs.at(0, 29.8, sz, s > 0 ? Math.PI : 0, () => signQuad(signs, 17.6, 6.1, 0, 0.48, uv.score, 0.9, false));
  }

  // Exterior concourse podium wall (y = -1.8 .. 8.5), columns, and open East entry tunnel
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const outx = Math.cos(am), outz = Math.sin(am);
    const [wx0, wz0] = oval(98, 116, a0);
    const [wx1, wz1] = oval(98, 116, a1);
    const [px0, pz0] = oval(103.5, 121.5, a0);
    // Exterior structural columns around the concourse ring
    if (!isGate(i)) {
      use(m, 'plain', CONC, 0.92);
      quadOut(m, [wx0, -1.8, wz0], [wx1, -1.8, wz1], [wx1, 8.6, wz1], [wx0, 8.6, wz0], outx, 0, outz);
      // Warm concourse ribbon windows (subtle golden-amber glow at night, no white bloom)
      m.data = [0, 0.18, 0.12, 0.09];
      m.color = [0.95, 0.82, 0.52];
      quadOut(m, [wx0 + outx * 0.12, 3.8, wz0 + outz * 0.12], [wx1 + outx * 0.12, 3.8, wz1 + outz * 0.12],
        [wx1 + outx * 0.12, 6.4, wz1 + outz * 0.12], [wx0 + outx * 0.12, 6.4, wz0 + outz * 0.12], outx, 0, outz);
    } else {
      // Lintels above the open East gate portal (clear head height 5.2 m)
      use(m, 'plain', CONC, 0.92);
      quadOut(m, [wx0, 5.2, wz0], [wx1, 5.2, wz1], [wx1, 8.6, wz1], [wx0, 8.6, wz0], outx, 0, outz);
    }
    if (i % 2 === 0) {
      use(m, 'plain', 0xd8d5cc, 0.9);
      m.tube(px0, -1.8, pz0, 0.95, 0.85, 10.6, 8, false);
    }
  }

  // Open East entry pedestrian tunnel: connects East plaza (x=104) straight to pitch apron (x=41)
  const tunW = 8.4;
  const tunH = 4.6;
  use(m, 'plain', 0xbab7ae, 0.94);
  m.quad([41, 0.05, tunW / 2], [106, 0.05, tunW / 2], [106, 0.05, -tunW / 2], [41, 0.05, -tunW / 2]);
  use(m, 'plain', 0xd8d7d0, 0.92);
  for (const s of [-1, 1]) {
    m.box(72, tunH / 2, s * (tunW / 2 + 0.35), 62, tunH, 0.7);
    // Green accent stripe along tunnel wall
    use(m, 'plain', GREEN_A, 0.88);
    m.box(72, 2.2, s * (tunW / 2 - 0.02), 60, 0.45, 0.08);
    use(m, 'plain', 0xd8d7d0, 0.92);
  }
  // Tunnel ceiling and interior strip lights
  m.box(72, tunH + 0.3, 0, 62, 0.6, tunW + 1.4);
  for (let tx = 48; tx <= 98; tx += 10) {
    m.data = [0, 0.35, 0, 1];
    m.color = [1, 0.96, 0.86];
    m.box(tx, tunH - 0.05, 0, 2.6, 0.1, 0.6);
  }
}

/** Iconic Timsah Arena scaly green membrane shell + monumental sculpted crocodile head. */
function buildCrocodileShell(shell, signs, uv, lowPoly = false) {
  const N = lowPoly ? 28 : 56;
  const bands = lowPoly ? 4 : 7;
  // Shell profile: curves outward from concourse rim (y=7.5) belly out to R+11m, then sweeps up to roof rim (y=36.2)
  const profile = (t, ang) => {
    const bulge = Math.sin(t * Math.PI) * 11.5;
    // Slight organic reptile rib undulation around the body
    const wave = Math.sin(ang * 14 + t * 2.5) * 0.85;
    // Taper slightly narrower at the tail (south, sin(ang) > 0) and swell toward the neck (north, sin(ang) < 0)
    const neck = Math.max(0, -Math.sin(ang)) * 3.8 * Math.sin(t * Math.PI);
    const ax = 100.5 + bulge + wave + neck * 0.4;
    const az = 118.5 + bulge + wave + neck;
    const y = 7.6 + (36.2 - 7.6) * t + Math.sin(t * Math.PI) * 1.6;
    return { ax, az, y };
  };

  for (let b = 0; b < bands; b++) {
    const t0 = b / bands, t1 = (b + 1) / bands;
    const tm = (t0 + t1) / 2;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const p00 = profile(t0, a0);
      const p10 = profile(t0, a1);
      const p11 = profile(t1, a1);
      const p01 = profile(t1, a0);
      const [x00, z00] = oval(p00.ax, p00.az, a0, 0.86);
      const [x10, z10] = oval(p10.ax, p10.az, a1, 0.86);
      const [x11, z11] = oval(p11.ax, p11.az, a1, 0.86);
      const [x01, z01] = oval(p01.ax, p01.az, a0, 0.86);
      const nx = Math.cos(am), nz = Math.sin(am), ny = 0.25;

      // Scaly green palette with rich emerald Bursaspor contrast
      const scaleIdx = (i + b * 2) % 4;
      const cols = [0x117835, 0x0c5c28, 0x1a9444, 0x08471e];
      const col = cols[scaleIdx];
      const glow = b === bands - 1 ? 0.3 : scaleIdx === 2 ? 0.28 : scaleIdx === 0 ? 0.18 : 0.11;
      use(shell, 'plain', col, 0.94);
      shell.data = [0, 0.46, 0.08, glow];

      if (lowPoly) {
        quadOut(shell, [x00, p00.y, z00], [x10, p10.y, z10], [x11, p11.y, z11], [x01, p01.y, z01], nx, ny, nz);
      } else {
        // Raised diamond crocodile scale pyramid (4 faceted triangles per panel)
        const pm = profile(tm, am);
        const [mx, mz] = oval(pm.ax + 1.45, pm.az + 1.45, am, 0.86);
        const mid = [mx, pm.y + 0.3, mz];
        const c00 = [x00, p00.y, z00], c10 = [x10, p10.y, z10], c11 = [x11, p11.y, z11], c01 = [x01, p01.y, z01];
        triOut(shell, c00, c10, mid, nx, ny, nz);
        triOut(shell, c10, c11, mid, nx, ny, nz);
        use(shell, 'plain', cols[(scaleIdx + 1) % 4], 0.9);
        shell.data = [0, 0.48, 0.08, glow * 0.72];
        triOut(shell, c11, c01, mid, nx, ny, nz);
        triOut(shell, c01, c00, mid, nx, ny, nz);
        // Crisp diagonal white/silver PTFE tension ribs along scale seams
        if ((i + b) % 2 === 0) {
          use(shell, 'steel', 0xc8e3cf, 0.9);
          shell.data = [0, 0.35, 0.3, 0.34];
          // Over the raised middle, or the rib would cut through the panel.
          for (const c of [c00, c11]) bar(shell, c, mid, 0.28, 0.28);
        }
      }
    }
  }

  // Continuous sleek white-and-emerald curved upper roof collar (replaces boxy roof tabs)
  const collarN = lowPoly ? 28 : 56;
  for (let i = 0; i < collarN; i++) {
    const a0 = (i / collarN) * Math.PI * 2;
    const a1 = ((i + 1) / collarN) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const [o0, oz0] = oval(102.5, 120.5, a0, 0.86);
    const [o1, oz1] = oval(102.5, 120.5, a1, 0.86);
    const [i0, iz0] = oval(98.5, 116.5, a0, 0.86);
    const [i1, iz1] = oval(98.5, 116.5, a1, 0.86);
    use(shell, 'plain', 0xe2eae4, 0.9);
    shell.data = [0, 0.45, 0.1, 0.18];
    quadOut(shell, [o0, 36.1, oz0], [o1, 36.1, oz1], [i1, 37.3, iz1], [i0, 37.3, iz0], Math.cos(am) * 0.4, 0.9, Math.sin(am) * 0.4);
  }

  // === ARCHITECTURAL TIMSAH ARENA CROCODILE HEAD (North-Northeast end, z = -108 .. -156) ===
  // Sleek faceted PTFE-membrane reptile head curving organically out of the stadium roof toward İzmir Yolu
  const head = (x, y, z) => [x, y, z];

  // Faceted architectural snout & skull slices with central ridge crest (pentagonal cross-section, not a flat box!)
  const loftSkull = (slices) => {
    for (let s = 0; s < slices.length - 1; s++) {
      const A = slices[s], B = slices[s + 1];
      const dark = s % 2 === 0;
      const cTop = dark ? 0x117835 : 0x188f41;
      const cSide = dark ? 0x0b5725 : 0x106b30;
      const glowTop = dark ? 0.24 : 0.3;
      const glowSide = dark ? 0.16 : 0.22;
      // 5-point arch cross-section: BL, TL, Crown, TR, BR
      const aBL = head(-A.w0, A.y0, A.z), aBR = head(A.w0, A.y0, A.z);
      const aTL = head(-A.w1, A.y1, A.z), aTR = head(A.w1, A.y1, A.z);
      const aCR = head(0, A.yc, A.z);
      const bBL = head(-B.w0, B.y0, B.z), bBR = head(B.w0, B.y0, B.z);
      const bTL = head(-B.w1, B.y1, B.z), bTR = head(B.w1, B.y1, B.z);
      const bCR = head(0, B.yc, B.z);
      // Two sloped dorsal membrane planes meeting at sculpted skull ridge
      use(shell, 'plain', cTop, 0.95);
      shell.data = [0, 0.44, 0.08, glowTop];
      quadOut(shell, aTL, bTL, bCR, aCR, -0.35, 0.92, -0.1);
      use(shell, 'plain', dark ? 0x15853c : 0x0e6b2f, 0.95);
      shell.data = [0, 0.44, 0.08, glowTop * 0.9];
      quadOut(shell, aCR, bCR, bTR, aTR, 0.35, 0.92, -0.1);
      // Faceted green side flanks & jaw underside
      use(shell, 'plain', cSide, 0.92);
      shell.data = [0, 0.48, 0.08, glowSide];
      quadOut(shell, aBR, bBR, bTR, aTR, 1, 0.1, 0);
      quadOut(shell, bBL, aBL, aTL, bTL, -1, 0.1, 0);
      use(shell, 'plain', 0x083819, 0.95);
      shell.data = [0, 0.65, 0.05, 0.06];
      quadOut(shell, aBL, aBR, bBR, bBL, 0, -1, 0);
      // White architectural membrane rib seams along skull slices
      if (!lowPoly) {
        use(shell, 'steel', 0xcbe3d2, 0.88);
        shell.data = [0, 0.35, 0.3, 0.32];
        bar(shell, bBL, bTL, 0.32, 0.32);
        bar(shell, bTL, bCR, 0.32, 0.32);
        bar(shell, bCR, bTR, 0.32, 0.32);
        bar(shell, bTR, bBR, 0.32, 0.32);
      }
      // Sculpted front snout cap on last slice
      if (s === slices.length - 2) {
        use(shell, 'plain', 0x0f6b2f, 0.94);
        shell.data = [0, 0.45, 0.08, 0.24];
        quadOut(shell, bBL, bBR, bTR, bTL, 0, 0.15, -1);
        triOut(shell, bTL, bTR, bCR, 0, 0.3, -1);
      }
    }
  };

  // Upper jaw & swept architectural crocodile hood (curves gracefully from roof y=37.5 down to snout tip y=23)
  loftSkull([
    { z: -108, w0: 34, w1: 28, y0: 21.0, y1: 36.2, yc: 38.2 },
    { z: -118, w0: 31, w1: 24, y0: 21.4, y1: 37.8, yc: 41.2 },
    { z: -127, w0: 26, w1: 19, y0: 21.0, y1: 34.4, yc: 37.2 },
    { z: -136, w0: 21, w1: 14.5, y0: 20.2, y1: 30.0, yc: 32.2 },
    { z: -146, w0: 16, w1: 10.5, y0: 19.2, y1: 26.2, yc: 28.0 },
    { z: -155, w0: 10.5, w1: 6.8, y0: 18.4, y1: 22.8, yc: 24.0 },
  ]);

  // Lower jaw (sleek dark-green structural under-jaw forming the dramatic mouth portal, y = 8.4 .. 13.8)
  const loftLow = (slices) => {
    for (let s = 0; s < slices.length - 1; s++) {
      const A = slices[s], B = slices[s + 1];
      const aBL = head(-A.w0, A.y0, A.z), aBR = head(A.w0, A.y0, A.z);
      const aTL = head(-A.w1, A.y1, A.z), aTR = head(A.w1, A.y1, A.z);
      const bBL = head(-B.w0, B.y0, B.z), bBR = head(B.w0, B.y0, B.z);
      const bTL = head(-B.w1, B.y1, B.z), bTR = head(B.w1, B.y1, B.z);
      use(shell, 'plain', 0x0d5c29, 0.94);
      shell.data = [0, 0.48, 0.08, 0.18];
      quadOut(shell, aTL, bTL, bTR, aTR, 0, 1, 0);
      quadOut(shell, aBR, bBR, bTR, aTR, 1, 0, 0);
      quadOut(shell, bBL, aBL, aTL, bTL, -1, 0, 0);
      use(shell, 'plain', 0x083d1b, 0.96);
      shell.data = [0, 0.6, 0.06, 0.1];
      quadOut(shell, aBL, aBR, bBR, bBL, 0, -1, 0);
      if (s === slices.length - 2) {
        use(shell, 'plain', 0x0d5c29, 0.94);
        shell.data = [0, 0.48, 0.08, 0.2];
        quadOut(shell, bBL, bBR, bTR, bTL, 0, 0, -1);
      }
    }
  };
  loftLow([
    { z: -110, w0: 29, w1: 31, y0: 8.2, y1: 13.6 },
    { z: -124, w0: 24, w1: 26, y0: 8.8, y1: 13.4 },
    { z: -138, w0: 17.5, w1: 19.5, y0: 9.6, y1: 13.2 },
    { z: -151, w0: 9.5, w1: 11.2, y0: 10.6, y1: 13.0 },
  ]);

  // Dark architectural glass mouth vestibule inside the open jaws (like Timsah Arena's real glazed entrance mouth!)
  use(shell, 'glass', 0x182622, 0.9);
  shell.data = [0, 0.12, 0.25, 0.14];
  quadOut(shell, [-23, 13.2, -121], [23, 13.2, -121], [23, 21.2, -121], [-23, 21.2, -121], 0, 0, -1);
  // Subtle illuminated vertical glass mullions inside the dark mouth
  if (!lowPoly) {
    use(shell, 'steel', 0x354740, 0.85);
    shell.data = [0, 0.4, 0.5, 0];
    for (let mx = -18; mx <= 18; mx += 6) shell.box(mx, 17.2, -121.2, 0.35, 8.2, 0.4);
  }

  // Crisp white architectural steel triangular teeth lining both jaws (unobstructed open mouth!)
  const teethCount = lowPoly ? 5 : 9;
  for (let t = 0; t < teethCount; t++) {
    const f = (t + 0.5) / teethCount;
    const tz = -121 - f * 28.5;
    const tw = 24.5 - f * 12.8;
    for (const s of [-1, 1]) {
      use(shell, 'plain', 0xeef2eb, 0.94);
      shell.data = [0, 0.35, 0.05, 0.2];
      shell.tube(s * tw, 17.4, tz, 0.12, 0.82, 2.8, 4, true);
      shell.tube(s * (tw - 0.7), 13.0, tz - 0.7, 0.75, 0.12, 2.4, 4, true);
    }
  }

  // Sculpted angled architectural brow hoods & sleek slanted amber-gold LED eyes (NOT cartoon spheres!)
  for (const s of [-1, 1]) {
    const bx = s * 14.2, by = 36.8, bz = -123.5;
    shell.at(bx, by, bz, s * -0.28, () => {
      // Swept sculpted dark-green brow hood
      use(shell, 'plain', 0x0a4d22, 0.94);
      shell.data = [0, 0.45, 0.08, 0.22];
      shell.box(0, 1.8, 0.4, 8.8, 2.2, 9.2);
      // Recessed dark architectural eye socket
      use(shell, 'plain', 0x141d18, 0.92);
      shell.data = [0, 0.3, 0.15, 0];
      shell.box(0, 0.2, -4.1, 7.6, 2.4, 0.8);
      // Sleek slanted glowing amber-gold architectural LED eye strip
      shell.data = [0, 0.22, 0.05, 0.92];
      shell.color = [1.0, 0.74, 0.14];
      shell.box(0, 0.2, -4.55, 6.2, 1.45, 0.35);
      // Dark vertical reptile iris accent
      use(shell, 'plain', 0x111714, 0.95);
      shell.data = [0, 0.25, 0.1, 0];
      shell.box(0, 0.2, -4.75, 0.85, 1.55, 0.2);
    });
    // Subtle sculpted nostril ridges on the snout tip
    use(shell, 'plain', 0x0c5927, 0.94);
    shell.data = [0, 0.44, 0.08, 0.22];
    shell.box(s * 5.2, 24.4, -150.2, 3.0, 1.3, 3.8);
  }

  // Support piers under the lower jaw (clean cylindrical structural columns)
  use(shell, 'plain', DARK_CONC, 0.94);
  shell.data = [0, 0.8, 0, 0];
  for (const sx of [-13, 13]) {
    shell.tube(sx, -1.8, -124, 1.3, 1.1, 10.6, 8, false);
    shell.tube(sx * 0.72, -1.8, -141, 1.0, 0.9, 11.8, 8, false);
  }

  // Prominent illuminated "BURSA ŞEHİR STADYUMU" rooftop marquee cleanly elevated above the crocodile skull crest
  if (!lowPoly && signs) {
    use(shell, 'steel', 0x12331f, 0.9);
    shell.data = [0, 0.45, 0.4, 0];
    for (const sx of [-10, 10]) bar(shell, [sx, 38.0, -112.0], [sx, 43.2, -112.0], 0.45, 0.45);
    shell.box(0, 44.4, -112.0, 28.5, 3.8, 0.6);
    signs.at(0, 44.4, -112.0, Math.PI, () => signQuad(signs, 27.6, 3.3, 0, 0.34, uv.main, 0.42, false));
  }
}

function buildForecourtAndGates(m, signs, uv) {
  // Four gate plazas around the stadium: East (OPEN), North (Timsah), South, West
  const gates = [
    { x: 109, z: 0, rot: Math.PI / 2, key: 'east', open: true },
    { x: 0, z: -132, rot: Math.PI, key: 'north', open: false },
    { x: 0, z: 127, rot: 0, key: 'south', open: false },
    { x: -108, z: 0, rot: -Math.PI / 2, key: 'west', open: false },
  ];

  for (const g of gates) {
    m.at(g.x, 0, g.z, g.rot, () => {
      // Gate overhead gantry & canopy
      use(m, 'steel', 0x35403b, 0.85);
      for (const sx of [-9.5, 9.5]) {
        m.tube(sx, -1.5, 0, 0.38, 0.34, 7.6, 8, false);
        m.box(sx, 0.35, 0, 1.3, 0.7, 1.3);
      }
      use(m, 'plain', GREEN_A, 0.88);
      m.box(0, 6.2, 0, 20.5, 1.6, 1.1);
      // Turnstile banks (on the OPEN East gate, flanking left & right leaving an 8m open central walkway!)
      const turnX = g.open ? [-7.2, -5.2, 5.2, 7.2] : [-6.5, -4.5, -2.5, -0.5, 1.5, 3.5, 5.5];
      for (const tx of turnX) {
        use(m, 'steel', STEEL, 0.85);
        m.box(tx, 0.58, 0.2, 0.36, 1.16, 1.25);
        use(m, 'plain', GREEN_A, 0.88);
        m.box(tx, 1.18, 0.2, 0.4, 0.08, 1.28);
        use(m, 'steel', 0xc9cfd1, 0.85);
        rod(m, [tx + 0.18, 0.82, 0.2], [tx + 0.85, 0.82, 0.2], 0.03, 0.03, 4);
      }
      // Crowd-control steel barriers lining the forecourt approach (leave center open on East!)
      use(m, 'steel', 0x9aa2a6, 0.85);
      for (const side of [-1, 1]) {
        const bx = side * (g.open ? 5.8 : 8.2);
        for (let bz = 4; bz <= 14; bz += 3.2) {
          m.box(bx, 0.55, bz, 0.08, 1.05, 2.8);
          m.box(bx, 0.08, bz - 1.2, 0.55, 0.08, 0.08);
          m.box(bx, 0.08, bz + 1.2, 0.55, 0.08, 0.08);
        }
      }
      // Forecourt concrete safety bollards
      use(m, 'plain', CONC, 0.94);
      for (let bx = -12; bx <= 12; bx += 3) {
        if (g.open && Math.abs(bx) < 4.5) continue;
        m.tube(bx, 0, 17, 0.22, 0.18, 0.95, 8, true);
      }
      // Lamp posts on the forecourt
      for (const sx of [-11.5, 11.5]) {
        use(m, 'steel', 0x4b5450, 0.85);
        m.tube(sx, 0, 10, 0.14, 0.09, 7.4, 6, false);
        m.data = [0, 0.35, 0, 1];
        m.color = [1, 0.94, 0.8];
        m.box(sx, 7.55, 10, 0.7, 0.26, 0.7);
      }
    });
    // Gate sign panel
    signs.at(g.x, 6.2, g.z, g.rot, () => {
      signQuad(signs, 11.5, 1.35, 0, 0.58, uv[g.key], 0.42, true);
    });
  }

  // Grand freestanding "BURSA ŞEHİR STADYUMU" monument signs at both the East main approach and North Timsah forecourt
  m.at(120, 0, 12, Math.PI / 2, () => {
    use(m, 'plain', CONC, 0.94);
    m.box(0, 0.5, 0, 14.2, 1.0, 1.5);
    use(m, 'plain', 0x0f5729, 0.9);
    m.box(0, 2.7, 0, 13.4, 3.2, 0.7);
  });
  signs.at(120, 2.7, 12, Math.PI / 2, () => {
    signQuad(signs, 12.8, 2.6, 0, 0.38, uv.main, 0.42, true);
  });
  m.at(0, 0, -158, Math.PI, () => {
    use(m, 'plain', CONC, 0.94);
    m.box(0, 0.55, 0, 16.8, 1.1, 1.5);
    use(m, 'plain', 0x0f5729, 0.9);
    m.box(0, 2.9, 0, 16.0, 3.4, 0.72);
  });
  signs.at(0, 2.9, -158, Math.PI, () => {
    signQuad(signs, 15.2, 2.8, 0, 0.39, uv.main, 0.42, true);
  });
}

function buildFarStadium(shell, cx, cz, heading, y0) {
  shell.at(cx, y0, cz, heading, () => {
    // Simplified dark concourse base cylinder
    const N = 28;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const [x0, z0] = oval(99, 117, a0, 0.86);
      const [x1, z1] = oval(99, 117, a1, 0.86);
      use(shell, 'plain', DARK_CONC, 0.94);
      shell.data = [0, 0.8, 0, 0];
      quadOut(shell, [x0, -2, z0], [x1, -2, z1], [x1, 8.2, z1], [x0, 8.2, z0], Math.cos(am), 0, Math.sin(am));
      // White roof rim ring
      const [ix0, iz0] = oval(48, 66, a0, 0.84);
      const [ix1, iz1] = oval(48, 66, a1, 0.84);
      const [ox0, oz0] = oval(101, 119, a0, 0.86);
      const [ox1, oz1] = oval(101, 119, a1, 0.86);
      use(shell, 'plain', WHITE, 0.9);
      shell.data = [0, 0.65, 0, 0.12];
      quadOut(shell, [ix0, 34.0, iz0], [ox0, 36.2, oz0], [ox1, 36.2, oz1], [ix1, 34.0, iz1], 0, 1, 0);
    }
    // Green pitch disc visible from elevated motorway
    use(shell, 'plain', TURF_A, 0.95);
    shell.data = [0, 0.9, 0, 0];
    shell.quad([-40, 0.2, 56], [40, 0.2, 56], [40, 0.2, -56], [-40, 0.2, -56]);
    // Low-poly scaly green crocodile shell + unmistakable crocodile head!
    buildCrocodileShell(shell, null, null, true);
  });
}

function addCollisionAndFloors(world, cx, cz, heading, y0) {
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const toW = (lx, lz) => [cx + cos * lx + sin * lz, cz - sin * lx + cos * lz];

  // Outer concourse perimeter wall collision (56 segments, OPEN at East gate i = 0 and N-1!)
  const N = 56;
  for (let i = 0; i < N; i++) {
    if (i === 0 || i === N - 1) continue;
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const [lx0, lz0] = oval(98, 116, a0);
    const [lx1, lz1] = oval(98, 116, a1);
    const p0 = toW(lx0, lz0), p1 = toW(lx1, lz1);
    world.solid.addSeg(p0[0], p0[1], p1[0], p1[1], y0 - 2, y0 + 14, 'stadium');
  }

  // Inner bowl lower wall collision (prevents walking through stands except through East portal!)
  for (let i = 0; i < N; i++) {
    if (i === 0 || i === N - 1) continue;
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const [lx0, lz0] = oval(42, 60, a0);
    const [lx1, lz1] = oval(42, 60, a1);
    const p0 = toW(lx0, lz0), p1 = toW(lx1, lz1);
    world.solid.addSeg(p0[0], p0[1], p1[0], p1[1], y0 - 1, y0 + 10, 'stadium-bowl');
  }

  // East open entry tunnel side walls
  for (const s of [-1, 1]) {
    const a = toW(41, s * 4.2), b = toW(103, s * 4.2);
    world.solid.addSeg(a[0], a[1], b[0], b[1], y0 - 1, y0 + 4.8, 'stadium-tunnel');
  }

  // Walkable flat floor through the East gate tunnel and across the pitch bowl
  const pts = [toW(-44, -62), toW(112, -62), toW(112, 62), toW(-44, 62)];
  const x0 = Math.min(...pts.map((p) => p[0]));
  const x1 = Math.max(...pts.map((p) => p[0]));
  const z0 = Math.min(...pts.map((p) => p[1]));
  const z1 = Math.max(...pts.map((p) => p[1]));
  addFloor(world, x0, z0, x1, z1, (x, z) => {
    const dx = x - cx, dz = z - cz;
    const lx = cos * dx - sin * dz;
    const lz = sin * dx + cos * dz;
    // Inside pitch oval
    if ((lx * lx) / (41.5 * 41.5) + (lz * lz) / (59.5 * 59.5) <= 1) return y0 + 0.05;
    // Inside open East tunnel from forecourt into bowl
    if (lx >= 39 && lx <= 112 && Math.abs(lz) <= 4.3) {
      if (lx <= 105) return y0 + 0.05;
      const gy = world.terrain(x, z) + 0.12;
      const t = clamp((lx - 105) / 7, 0, 1);
      return (y0 + 0.05) * (1 - t) + gy * t;
    }
    return null;
  });

  // Return open gate approach point and pitch center for tests/navigation
  const gateOutside = toW(118, 0);
  const gateMid = toW(75, 0);
  return {
    openGate: { x: gateOutside[0], z: gateOutside[1] },
    tunnelMid: { x: gateMid[0], z: gateMid[1] },
  };
}

function finalizeMesh(geo, mat, name, range, cast = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.userData.range = range;
  mesh.userData.landmark = name;
  mesh.userData.tris = geo.index ? geo.index.count / 3 : 0;
  mesh.userData.box = new THREE.Box3().setFromObject(mesh);
  return mesh;
}

export function buildStadium(world, mats, parent, rng) {
  const { cx, cz, heading, y0 } = stadiumFrame(world);
  cleanupExistingPitch(world, parent, cx, cz);

  const { mat: shellMat, uMatch } = makeShellMaterial();
  const { mat: signMat, uv } = makeStadiumAtlas();

  const updateGlow = () => {
    uMatch.value = isMatchEvening() ? 1 : 0;
  };
  stadiumUpdate = updateGlow;

  // Build NEAR geometry (3 draw calls: bowl+pitch+forecourt, crocodile shell, signs)
  const bowlM = new Mesher({ extra: true });
  const shellM = new Mesher({ extra: true });
  const signM = new Mesher({ extra: true });

  bowlM.at(cx, y0, cz, heading, () => {
    signM.at(cx, y0, cz, heading, () => {
      shellM.at(cx, y0, cz, heading, () => {
        buildPitch(bowlM, signM, uv);
        buildBowl(bowlM, signM, uv);
        buildCrocodileShell(shellM, signM, uv, false);
        buildForecourtAndGates(bowlM, signM, uv);
      });
    });
  });

  const NEAR_RANGE = 480;
  const FAR_RANGE = 2200;

  const bowlMesh = finalizeMesh(bowlM.build(), mats.lmPlain, 'stadium_near', NEAR_RANGE, true);
  const shellMesh = finalizeMesh(shellM.build(), shellMat, 'stadium_near', NEAR_RANGE, true);
  const signMesh = finalizeMesh(signM.build(), signMat, 'stadium_near', NEAR_RANGE, false);
  shellMesh.onBeforeRender = updateGlow;

  // Build FAR geometry (1 draw call, <= 4k tris, range 2200m)
  const farM = new Mesher({ extra: true });
  buildFarStadium(farM, cx, cz, heading, y0);
  const farMesh = finalizeMesh(farM.build(), shellMat, 'stadium_far', FAR_RANGE, false);
  farMesh.onBeforeRender = updateGlow;

  const root = new THREE.Group();
  root.name = 'stadium';
  const nearGroup = new THREE.Group();
  nearGroup.name = 'stadium_near';
  nearGroup.add(bowlMesh, shellMesh, signMesh);
  const farGroup = new THREE.Group();
  farGroup.name = 'stadium_far';
  farGroup.add(farMesh);
  root.add(nearGroup, farGroup);
  parent.add(root);

  const nearMeshes = [bowlMesh, shellMesh, signMesh];
  const farMeshes = [farMesh];

  if (G.stream) {
    // Stream toggles near vs far cleanly so they never overlap
    for (const nm of nearMeshes) nm.visible = false;
    farGroup.visible = true;
    (G.ranged ??= []).push(farMesh);
    const box = new THREE.Box3().setFromObject(nearGroup);
    G.stream.add(
      box.min.x, box.min.z, box.max.x, box.max.z, NEAR_RANGE,
      () => nearMeshes,
      (on) => { farGroup.visible = !on; },
      { keep: true },
    );
  } else {
    (G.ranged ??= []).push(...nearMeshes, ...farMeshes);
    farGroup.visible = false;
  }

  const nav = addCollisionAndFloors(world, cx, cz, heading, y0);
  world.stadiumInfo = {
    cx, cz, heading, y0,
    openGate: nav.openGate,
    tunnelMid: nav.tunnelMid,
    pitchCenter: { x: cx, z: cz },
    nearTris: nearMeshes.reduce((s, o) => s + o.userData.tris, 0),
    farTris: farMesh.userData.tris,
    drawCallsNear: nearMeshes.length,
    drawCallsFar: farMeshes.length,
    uMatch,
    update: updateGlow,
  };
  return root;
}

export function updateStadium() {
  if (stadiumUpdate) stadiumUpdate();
}
