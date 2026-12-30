import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { M, propMaterial } from '../gfx/props.js';
import { along, SURF } from './data.js';
import { inCity, PARTS } from './bounds.js';
import { glazed } from './dressing.js';

const PI = Math.PI;
const TAU = PI * 2;
const up = new THREE.Vector3(0, 1, 0);
const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const at = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const metal = 0x666f70;
const dark = 0x252b2a;
const concrete = 0xb7b1a4;
const red = 0xa62e25;
const offwhite = 0xe1ded0;
const wood = 0x957752;

const use = (m, color, type = M.plain) => {
  m.data = type;
  return m.tint(color);
};

function bar(m, a, b, r, end = r, seg = 7) {
  v.fromArray(b).sub(at.fromArray(a));
  const h = v.length();
  if (h < 1e-4) return;
  const old = m.m;
  const matrix = new THREE.Matrix4().compose(at, q.setFromUnitVectors(up, v.normalize()), one);
  m.m = old ? old.clone().multiply(matrix) : matrix;
  m.tube(0, 0, 0, r, end, h, seg);
  m.m = old;
}

function ball(m, x, y, z, sx, sy, sz, segments = 10) {
  const old = m.m;
  const matrix = new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z);
  m.m = old ? old.clone().multiply(matrix) : matrix;
  m.sphere(0, 0, 0, 1, segments, 6);
  m.m = old;
}

function ring(m, x, y, z, radius, r, plane = 'xy', count = 16) {
  const g = new THREE.TorusGeometry(radius, r, 6, count);
  if (plane === 'xz') g.rotateX(PI / 2);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const o = m.count;
  for (let i = 0; i < p.count; i++) m.vert(x + p.getX(i), y + p.getY(i), z + p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
  for (const i of g.index.array) m.i.push(o + i);
  g.dispose();
}

const LABELS = [
  ['SATILIK', '0224 000 00 00', '#a61f22', '#fff5e1'],
  ['KİRALIK', '0224 000 00 00', '#173e67', '#fff6e4'],
  ['SATILIK ARSA', '0224 000 00 00', '#f3d348', '#251f18'],
  ['BURSA SİMİDİ', 'TAZE • SUSAMLI', '#9c3022', '#ffedc2'],
  ['GAZETE', 'DERGİ  /  BAYİ', '#173e42', '#f2eee2'],
  ['ATAEVLER', 'AÇIK HAVA KONSERİ', '#222449', '#ffe4a8'],
  ['CAM KUMBARASI', 'ŞİŞE VE KAVANOZ', '#246154', '#eff4de'],
  ['ATIKLARI AYIR', 'NİLÜFER  /  GERİ DÖNÜŞÜM', '#e7efcf', '#21453c'],
  ['TÜP', 'AÇIK ATEŞ YASAK', '#edbe48', '#432b19'],
  ['DAMACANA', 'SU SATIŞ NOKTASI', '#1b5680', '#e1f5fa'],
  ['DUT ALTI', 'CUMARTESİ 19.30  /  CAZ', '#672b53', '#ffebc8'],
  ['SOKAK CANLARI', 'BİR KAP SU', '#195b6f', '#fff0d5'],
  ['NİLÜFER', 'PARK VE BAHÇELER', '#1b644d', '#f9f0ce'],
  ['BURSA', 'SU VE KANALİZASYON', '#323638', '#aeb3ab'],
  ['SAAT 20.00', 'ATAEVLER  /  MAYIS SAHNESİ', '#c1543b', '#f9ecb6'],
  ['flag'],
];

function graphics() {
  const c = new OffscreenCanvas(1024, 512);
  const ctx = c.getContext('2d');
  const rand = seeded(378);
  const disk = (x, y, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  };
  LABELS.forEach(([title, sub, back, ink], i) => {
    ctx.save();
    ctx.translate((i % 4) * 256, Math.floor(i / 4) * 128);
    if (i === 15) {
      ctx.fillStyle = '#c61524';
      ctx.fillRect(0, 0, 256, 128);
      disk(86, 64, 33, '#fff8f2');
      disk(96, 64, 26.4, '#c61524');
      ctx.beginPath();
      for (let n = 0; n < 10; n++) {
        const a = ((n * 36 + 180) * PI) / 180;
        const r = n % 2 ? 6.4 : 16.5;
        ctx[n ? 'lineTo' : 'moveTo'](134 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#fff8f2';
      ctx.fill();
    } else {
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(8, 8, 240, 112);
      ctx.beginPath();
      ctx.moveTo(26, 72);
      ctx.lineTo(230, 72);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 39px sans-serif';
      ctx.fillText(title, 128, 46, 222);
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(sub, 128, 97, 216);
      for (let n = 0; n < 180; n++) {
        ctx.globalAlpha = rand() * 0.14;
        ctx.fillStyle = n % 3 ? back : '#ffffff';
        ctx.fillRect(3 + rand() * 250, 3 + rand() * 122, 1 + rand() * 3, 1 + rand() * 3);
      }
    }
    ctx.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function plaque(m, id, x, y, z, w, h, fold = 0) {
  const c = (id % 4) * 0.25;
  const r = 0.75 - Math.floor(id / 4) * 0.25;
  const n = fold ? 8 : 1;
  use(m, 0xffffff, [0, 0.9, 0, 0]);
  for (let i = 0; i < n; i++) {
    const l = i / n;
    const s = (i + 1) / n;
    const ax = x + (l - 0.5) * w;
    const bx = x + (s - 0.5) * w;
    const az = z + Math.sin(l * TAU * 1.8) * fold;
    const bz = z + Math.sin(s * TAU * 1.8) * fold;
    const top = (u) => y + h / 2 - Math.sin(u * PI) * fold * 0.65;
    m.quad(
      [ax, y - h / 2, az],
      [bx, y - h / 2, bz],
      [bx, top(s), bz],
      [ax, top(l), az],
      0.242 / n,
      0.242,
      c + 0.004 + l * 0.242,
      r + 0.004,
    );
  }
}

function wheel(m, x, y, z, r, fat = 0.024, spokes = 9) {
  use(m, 0x2c2a27);
  ring(m, x, y, z, r, fat);
  use(m, metal, M.steel);
  for (let i = 0; i < spokes; i++) {
    const a = (i * TAU) / spokes;
    bar(m, [x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], 0.005, 0.005, 4);
  }
}

function furnishings(kind) {
  kind('concrete', 110, (m) => {
    use(m, concrete).tube(0, -0.055, 0, 0.225, 0.195, 0.13, 10);
    m.tube(0, 0.075, 0, 0.195, 0.138, 0.44, 10);
    use(m, 0xcac2af).tube(0, 0.515, 0, 0.138, 0.105, 0.055, 10);
    use(m, 0xc2a648).tube(0, 0.414, 0, 0.154, 0.149, 0.036, 10, false);
  });

  kind('iron', 115, (m) => {
    use(m, 0x303634, M.iron).tube(0, 0, 0, 0.094, 0.065, 0.075, 10);
    m.tube(0, 0.075, 0, 0.055, 0.043, 0.695, 10).tube(0, 0.77, 0, 0.06, 0.019, 0.067, 10);
    use(m, 0xc9af52).tube(0, 0.67, 0, 0.05, 0.048, 0.067, 10, false);
  });

  // 4.0 m galvanized highway W-beam guardrail section with 2 posts (realistic 2 m post spacing).
  kind('rail', 260, (m) => {
    const face = [[0.04, 0.46], [0.09, 0.50], [0.09, 0.56], [0.02, 0.61], [0.02, 0.65], [0.09, 0.69], [0.09, 0.75], [0.035, 0.79]];
    use(m, 0xb2b6b4, M.steel);
    for (let i = 1; i < face.length; i++) {
      const [a, y] = face[i - 1];
      const [b, h] = face[i];
      m.quad([a, y, -2], [a, y, 2], [b, h, 2], [b, h, -2]);
      m.quad([-a, y, 2], [-a, y, -2], [-b, h, -2], [-b, h, 2]);
    }
    use(m, metal, M.iron);
    for (const z of [-1.0, 1.0]) {
      m.box(0, 0.36, z, 0.11, 0.76, 0.05, '-y');
      m.box(0, 0.02, z, 0.18, 0.04, 0.14, '-y');
    }
    use(m, 0xe0b938).box(0.098, 0.71, -1.0, 0.016, 0.065, 0.04);
    use(m, 0xc83e2b).box(-0.098, 0.71, 1.0, 0.016, 0.065, 0.04);
  });

  // 4.0 m New Jersey concrete highway median barrier.
  kind('median', 255, (m) => {
    const prof = [[-0.32, -0.08], [-0.31, 0.14], [-0.16, 0.40], [-0.10, 0.84], [0.10, 0.84], [0.16, 0.40], [0.31, 0.14], [0.32, -0.08]];
    use(m, 0xb9b5a9);
    for (let i = 1; i < prof.length; i++) {
      const [a, y] = prof[i - 1];
      const [b, h] = prof[i];
      m.quad([a, y, 2], [a, y, -2], [b, h, -2], [b, h, 2]);
    }
    use(m, 0xa29e91).box(0, 0.842, -1.99, 0.19, 0.012, 0.02);
    use(m, 0xe5be3a).box(0, 0.875, 0, 0.04, 0.07, 0.14);
    use(m, 0x262928).box(0, 0.875, 0.08, 0.042, 0.07, 0.03);
  });

  // Plastic corner-shop stool (tabure); paint mask takes instance colour.
  kind('stool', 72, (m) => {
    use(m, 0xffffff, M.gloss).box(0, 0.45, 0, 0.37, 0.05, 0.37, '-y');
    for (const x of [-1, 1]) for (const z of [-1, 1]) bar(m, [x * 0.185, 0, z * 0.185], [x * 0.145, 0.435, z * 0.145], 0.026, 0.032, 5);
    m.box(0, 0.35, 0.155, 0.32, 0.07, 0.038).box(0, 0.35, -0.155, 0.32, 0.07, 0.038);
    use(m, 0x302e2c).box(0, 0.477, 0, 0.10, 0.004, 0.024);
  });

  // Small café / corner-shop tea table with tulip tea glasses & saucer.
  kind('table', 90, (m) => {
    use(m, offwhite, M.gloss).tube(0, 0.68, 0, 0.38, 0.372, 0.046, 16);
    use(m, dark, M.iron).tube(0, 0.08, 0, 0.034, 0.028, 0.61, 8);
    for (let i = 0; i < 4; i++) m.at(0, 0, 0, (i * PI) / 2, () => bar(m, [0, 0.15, 0], [0, 0.03, 0.27], 0.02));
    for (const [tx, tz] of [[0.12, -0.11], [-0.14, 0.08]]) {
      use(m, 0xe8e6df, M.gloss).tube(tx, 0.726, tz, 0.048, 0.056, 0.008, 10);
      use(m, 0x9b3614, M.glass).tube(tx, 0.734, tz, 0.021, 0.026, 0.076, 9);
    }
    use(m, 0x7e8c8d, M.steel).tube(-0.02, 0.726, -0.16, 0.045, 0.052, 0.016, 10);
  });

  // Children's wooden playground sandbox with sand mound, corner seats, bucket & shovel.
  kind('sandbox', 120, (m) => {
    use(m, 0xc8b17e).box(0, 0.095, 0, 2.1, 0.17, 2.1, '-y');
    ball(m, -0.25, 0.17, 0.15, 0.42, 0.11, 0.38, 9);
    for (const s of [-1, 1]) {
      use(m, wood).box(s * 1.1, 0.15, 0, 0.14, 0.34, 2.34, '-y').box(0, 0.15, s * 1.1, 2.06, 0.34, 0.14, '-y');
      use(m, s > 0 ? 0x3b76a8 : 0xc85234).box(s * 0.96, 0.325, s * 0.96, 0.42, 0.05, 0.42);
      use(m, s > 0 ? 0xd9a834 : 0x3b8a5a).box(s * 0.96, 0.325, -s * 0.96, 0.42, 0.05, 0.42);
    }
    use(m, 0xd4462a, M.gloss).tube(0.46, 0.18, -0.18, 0.075, 0.105, 0.14, 10);
    use(m, 0x2a669c, M.gloss).box(0.28, 0.21, -0.25, 0.22, 0.02, 0.045);
  });

  // Folding metal wing laundry rack (çamaşır kurutmalığı) with hanging clothes.
  kind('laundry_rack', 95, (m) => {
    use(m, 0xd6d8dc, M.steel);
    for (const z of [-0.26, 0.26]) {
      bar(m, [-0.52, 0, z], [0.46, 0.88, z], 0.012, 0.012, 6);
      bar(m, [0.52, 0, z], [-0.46, 0.88, z], 0.012, 0.012, 6);
    }
    for (const x of [-0.52, 0.52]) bar(m, [x, 0.02, -0.26], [x, 0.02, 0.26], 0.012, 0.012, 6);
    // Main top deck + two angled side wings.
    m.box(0, 0.88, -0.26, 1.02, 0.018, 0.018).box(0, 0.88, 0.26, 1.02, 0.018, 0.018);
    for (let i = -3; i <= 3; i++) m.box(i * 0.14, 0.88, 0, 0.007, 0.007, 0.52);
    for (const s of [-1, 1]) {
      bar(m, [s * 0.51, 0.88, -0.26], [s * 0.92, 1.04, -0.26], 0.01, 0.01, 5);
      bar(m, [s * 0.51, 0.88, 0.26], [s * 0.92, 1.04, 0.26], 0.01, 0.01, 5);
      for (const u of [0.35, 0.65, 0.95]) {
        const x = s * (0.51 + u * 0.41);
        const y = 0.88 + u * 0.16;
        m.box(x, y, 0, 0.007, 0.007, 0.52);
      }
    }
    // Draped towels & shirts.
    const cloth = [
      [-0.36, 0.88, 0.24, 0.46, 0xedeae2, false],
      [-0.08, 0.88, 0.22, 0.42, 0xffffff, true],
      [0.22, 0.88, 0.26, 0.48, 0x4b749f, false],
      [0.68, 0.94, 0.18, 0.34, 0xc75646, false],
      [-0.70, 0.95, 0.16, 0.30, 0xd8be78, false],
    ];
    for (const [x, y, w, h, col, tinted] of cloth) {
      use(m, col, tinted ? M.paint : M.plain);
      m.box(x, y - h / 2, 0.04, 0.028, h, w);
      m.box(x, y - h / 2, -0.04, 0.024, h * 0.86, w);
    }
  });
}

function vendors(kind) {
  function simit(m, cart) {
    const w = cart ? 1.08 : 1.82;
    const d = cart ? 0.68 : 1.16;
    use(m, cart ? red : 0x77352d).box(0, 0.64, 0, w, 0.62, d, '-y');
    use(m, offwhite, M.iron).box(0, 0.97, 0, w + 0.08, 0.055, d + 0.09);
    if (cart) {
      for (const x of [-0.39, 0.39]) wheel(m, x, 0.245, d / 2 + 0.04, 0.222);
      for (const x of [-0.44, 0.44]) use(m, dark, M.iron).tube(x, 0, -0.24, 0.023, 0.023, 0.42, 6);
      use(m, dark, M.iron).box(0.61, 0.79, -0.05, 0.24, 0.027, 0.32);
    } else {
      use(m, 0x5a605a, M.iron).box(0, 0.16, 0, w, 0.33, d);
      use(m, 0xc6bf9e).box(0, 1.53, -0.52, w, 1.22, 0.066);
    }
    for (const x of [-w * 0.47, w * 0.47]) for (const z of [-d * 0.45, d * 0.45]) {
      use(m, 0xc8b88a, M.steel).box(x, 1.52, z, 0.032, 1.08, 0.032);
    }
    use(m, 0x788582, M.iron).box(0, 1.37, d * 0.45, w * 0.96, 0.035, 0.035);
    use(m, 0x738e88, M.glass).box(0, 1.16, d * 0.45, w * 0.94, 0.35, 0.012);
    const n = cart ? 5 : 9;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        const x = (i / (n - 1) - 0.5) * w * 0.76;
        const y = 1.022 + j * 0.045;
        const z = -0.08 + j * 0.055;
        use(m, 0xb16a39);
        ring(m, x, y, z, 0.066, 0.023, 'xz', 12);
        for (let k = 0; k < 5; k++) {
          const a = k * 2.4;
          use(m, k % 2 ? 0xf0d49a : 0xd7ab68).box(x + Math.cos(a) * 0.068, y + 0.023, z + Math.sin(a) * 0.066, 0.009, 0.004, 0.006);
        }
      }
    }
    for (let i = 0; i < 10; i++) {
      const a = (w * 1.16) / 10;
      const x0 = (i - 5) * a;
      const x1 = x0 + a;
      use(m, i % 2 ? 0xbd4636 : 0xe1d4ab);
      m.quad([x0, 2.04, d * 0.76], [x1, 2.04, d * 0.76], [x1, 2.21, 0], [x0, 2.21, 0]);
      m.quad([x1, 2.04, -d * 0.72], [x0, 2.04, -d * 0.72], [x0, 2.21, 0], [x1, 2.21, 0]);
      m.box((x0 + x1) / 2, 1.999, d * 0.76, a, 0.082, 0.014);
    }
  }
  kind('simit_cart', 140, (m) => simit(m, true), (s) => plaque(s, 3, 0, 0.68, 0.346, 0.93, 0.35));
  kind('simit_kiosk', 160, (m) => simit(m, false), (s) => plaque(s, 3, 0, 0.68, 0.586, 1.58, 0.35));

  kind('news', 160, (m) => {
    use(m, 0x596d65).box(0, 0.94, -0.42, 1.85, 1.9, 0.1);
    for (const x of [-0.88, 0.88]) use(m, 0x667a72, M.iron).box(x, 0.96, -0.01, 0.12, 1.97, 0.94);
    use(m, 0x476361).box(0, 0.49, 0.19, 1.71, 0.98, 0.45);
    use(m, 0xd1cbb6).box(0, 1.01, 0.28, 1.87, 0.07, 0.55);
    use(m, 0x9ca9a1, M.iron).box(0, 2.09, 0.01, 2.02, 0.09, 1.17);
    use(m, 0x284744).box(0, 1.91, 0.49, 1.92, 0.3, 0.08);
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < 3; j++) {
        const x = (i - 3) * 0.225;
        const y = 1.17 + j * 0.22;
        use(m, wood).box(x, y - 0.064, 0.29, 0.227, 0.035, 0.18);
        use(m, [0xf3e9d3, 0xe1d8c0, 0xcbcecf, 0xbbae91][(i + j) % 4]).box(x, y, 0.36, 0.17, 0.136, 0.03);
        use(m, [red, dark, 0x34566d][(i + j) % 3]).box(x, y + 0.031, 0.378, 0.148, 0.022, 0.006);
        use(m, 0x636d67).box(x - 0.03, y - 0.023, 0.378, 0.059, 0.039, 0.007);
      }
    }
  }, (s) => {
    plaque(s, 4, 0, 1.92, 0.533, 1.49, 0.24);
    // Bills on both cheeks: that is where the concerts are announced.
    for (const [side, up, down] of [[1, 10, 14], [-1, 14, 5]]) {
      s.at(side * 0.947, 0, -0.01, (side * PI) / 2, () => {
        plaque(s, up, 0.02, 1.46, 0, 0.74, 0.4);
        plaque(s, down, -0.03, 1.01, 0, 0.74, 0.4);
      });
    }
  });

  kind('gas', 110, (m) => {
    use(m, 0x454d47, M.iron).box(0, 0.055, 0, 1.08, 0.09, 0.7).box(0, 1.11, 0, 1.08, 0.055, 0.7);
    for (const x of [-0.52, 0.52]) for (const z of [-0.33, 0.33]) m.box(x, 0.57, z, 0.035, 1.08, 0.035);
    for (let i = -4; i <= 4; i++) for (const z of [-0.34, 0.34]) m.box(i * 0.11, 0.57, z, 0.012, 1.08, 0.014);
    for (const y of [0.38, 0.8]) m.box(0, y, 0.343, 1.04, 0.016, 0.012);
    for (const x of [-0.29, 0, 0.29]) {
      use(m, x ? 0x476a84 : 0x8d8d86).tube(x, 0.11, 0, 0.125, 0.125, 0.56, 12);
      m.tube(x, 0.67, 0, 0.125, 0.066, 0.095, 12);
      use(m, 0x72694c, M.iron).tube(x, 0.765, 0, 0.035, 0.026, 0.051, 7);
    }
  }, (s) => plaque(s, 8, 0, 0.93, 0.354, 0.47, 0.22));

  kind('water', 110, (m) => {
    use(m, metal, M.iron);
    for (const x of [-0.46, 0.46]) for (const z of [-0.23, 0.23]) m.box(x, 0.6, z, 0.035, 1.2, 0.035);
    for (const y of [0.12, 0.65, 1.17]) {
      use(m, metal, M.iron).box(0, y, 0, 0.92, 0.032, 0.49);
      if (y > 1) continue;
      for (const x of [-0.28, 0, 0.28]) {
        use(m, x ? 0x5b9aaf : 0x467e9b, M.glass).tube(x, y + 0.025, 0, 0.112, 0.116, 0.31, 12);
        m.tube(x, y + 0.335, 0, 0.116, 0.039, 0.11, 12);
        use(m, 0x8eb4bf, M.gloss);
        for (const h of [0.07, 0.16, 0.25]) m.tube(x, y + h, 0, 0.117, 0.117, 0.015, 12, false);
        use(m, 0x2c5289).tube(x, y + 0.445, 0, 0.039, 0.039, 0.034, 10);
      }
    }
  }, (s) => plaque(s, 9, 0, 1.19, 0.25, 0.67, 0.135));
}

function parabolicDish(m, x, y, z, r = 0.44) {
  use(m, 0xd8d7d2, [0, 0.55, 0.1, 0]);
  const seg = 12;
  m.at(x, y, z, 0, () => {
    const o = m.count;
    for (let j = 0; j <= 3; j++) {
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU;
        const rad = (j / 3) * r;
        m.vert(Math.sin(a) * rad, Math.cos(a) * rad * 1.06, rad * rad * 0.68, -Math.sin(a) * rad * 1.4, -Math.cos(a) * rad * 1.4, 1);
      }
    }
    for (let j = 0; j < 3; j++) {
      for (let k = 0; k < seg; k++) {
        const idx = o + j * (seg + 1) + k;
        m.i.push(idx, idx + seg + 1, idx + 1, idx + 1, idx + seg + 1, idx + seg + 2, idx, idx + 1, idx + seg + 1, idx + 1, idx + seg + 2, idx + seg + 1);
      }
    }
    use(m, 0x4d5053, M.iron).box(0, -0.18, 0.2, 0.02, 0.02, 0.4);
    m.box(0, -0.04, 0.4, 0.055, 0.085, 0.075);
  });
}

function civic(kind) {
  kind('bell', 160, (m) => {
    use(m, 0x2a764a, M.gloss).tube(0, 0.16, 0, 0.58, 0.56, 0.22, 16, false);
    m.tube(0, 0.38, 0, 0.56, 0.44, 0.84, 16, false);
    m.tube(0, 1.22, 0, 0.44, 0.17, 0.26, 16);
    use(m, 0x1d543a).tube(0, 1.48, 0, 0.17, 0.06, 0.09, 12);
    use(m, 0x5d6264, M.steel).box(0, 1.62, 0, 0.12, 0.12, 0.04);
    use(m, 0x1a4334).box(0, 0.03, 0, 1.18, 0.06, 1.18, '-y');
    // Rubber bottle-drop holes.
    use(m, 0x181c1a);
    for (const x of [-0.14, 0.14]) ball(m, x, 1.12, 0.44, 0.075, 0.075, 0.04, 8);
  }, (s) => plaque(s, 6, 0, 0.78, 0.51, 0.54, 0.26));

  // Wall-mounted electric meter cabinet (stands flush on wall z = 0, facing +z).
  kind('meter', 95, (m) => {
    use(m, 0x8e9389).box(0, 0.58, 0.1, 0.5, 1.12, 0.2, '-y');
    use(m, 0x6c7268).box(0, 1.16, 0.11, 0.54, 0.07, 0.23);
    use(m, 0xcad4c4, M.glass).box(0, 0.82, 0.205, 0.3, 0.24, 0.015);
    use(m, 0x222624).box(0, 0.84, 0.214, 0.16, 0.05, 0.008);
    use(m, 0x5c6258, M.iron).box(0.16, 0.54, 0.21, 0.04, 0.08, 0.02);
    use(m, 0x626664, M.steel).tube(-0.1, -0.5, 0.08, 0.022, 0.022, 0.52, 6, false);
    m.tube(0.1, -0.5, 0.08, 0.018, 0.018, 0.52, 6, false);
  });

  // Standalone apartment satellite dish mast with twin parabolic dishes.
  kind('dish_pole', 165, (m) => {
    use(m, 0x8d9093, M.steel).tube(0, 0, 0, 0.04, 0.03, 3.25, 8);
    m.box(0, 2.45, 0.16, 0.04, 0.04, 0.32);
    m.box(0, 1.82, -0.14, 0.04, 0.04, 0.28);
    parabolicDish(m, 0, 2.6, 0.32, 0.44);
    parabolicDish(m, 0.08, 1.92, -0.26, 0.38);
  });

  // Parked city bicycle with paint-masked frame, wheels, handlebars, rack & kickstand.
  kind('bicycle', 95, (m) => {
    wheel(m, -0.46, 0.33, 0, 0.33, 0.024, 10);
    wheel(m, 0.5, 0.33, 0, 0.33, 0.024, 10);
    use(m, 0xffffff, M.gloss);
    bar(m, [-0.46, 0.33, 0], [-0.08, 0.34, 0], 0.014, 0.014, 5);
    bar(m, [-0.46, 0.33, 0], [-0.14, 0.68, 0], 0.014, 0.014, 5);
    bar(m, [-0.08, 0.34, 0], [-0.14, 0.72, 0], 0.016, 0.016, 5);
    bar(m, [-0.08, 0.34, 0], [0.32, 0.72, 0], 0.017, 0.017, 5);
    bar(m, [-0.14, 0.68, 0], [0.32, 0.74, 0], 0.016, 0.016, 5);
    bar(m, [0.5, 0.33, 0], [0.32, 0.76, 0], 0.016, 0.016, 5);
    use(m, 0x8e9296, M.steel);
    bar(m, [0.32, 0.74, 0], [0.28, 0.92, 0], 0.013, 0.013, 5);
    bar(m, [0.28, 0.92, -0.24], [0.28, 0.92, 0.24], 0.012, 0.012, 6);
    bar(m, [-0.48, 0.69, 0], [-0.16, 0.69, 0], 0.01, 0.01, 5);
    bar(m, [-0.14, 0.34, 0], [-0.22, 0.02, 0.14], 0.008, 0.008, 4);
    use(m, 0x1e2022);
    m.box(0.28, 0.92, -0.22, 0.03, 0.03, 0.1);
    m.box(0.28, 0.92, 0.22, 0.03, 0.03, 0.1);
    m.box(-0.16, 0.76, 0, 0.24, 0.055, 0.11);
    m.box(-0.08, 0.34, 0.07, 0.09, 0.025, 0.05);
  });

  // Balcony SATILIK / KİRALIK banners (hang flush on outside of railing, y = 0.05..0.92).
  for (const [name, id] of [['banner_sale', 0], ['banner_rent', 1]]) {
    kind(name, 190, (m) => {
      use(m, 0xcac8be).box(0, 0.89, 0, 1.32, 0.025, 0.025);
      for (const x of [-0.62, 0.62]) use(m, 0x8a8d90, M.iron).box(x, 0.91, -0.02, 0.02, 0.08, 0.05);
    }, (s) => plaque(s, id, 0, 0.48, 0.025, 1.28, 0.82, 0.018));
  }

  // Twin-post SATILIK ARSA board for empty plots.
  kind('plot', 185, (m) => {
    use(m, wood).box(-0.52, 1.05, 0, 0.075, 2.15, 0.075, '-y').box(0.52, 1.05, 0, 0.075, 2.15, 0.075, '-y');
    use(m, 0x3a3428).box(0, 1.62, 0.04, 1.38, 0.86, 0.035);
  }, (s) => plaque(s, 2, 0, 1.62, 0.062, 1.3, 0.78));

  // Turkish flag draped over balcony railing.
  kind('flag', 175, (m) => {
    use(m, 0xc2c4c6, M.steel).box(0, 0.92, -0.01, 1.18, 0.022, 0.022);
  }, (s) => plaque(s, 15, 0, 0.56, 0.025, 1.14, 0.72, 0.022));

  // Fictional event posters & concert bills.
  for (const id of [5, 10, 14]) {
    kind(`poster_${id}`, 100, null, (s) => plaque(s, id, 0, 0, 0.012, 0.52, 0.72, 0.004));
  }

  // Ground-mounted metal-framed Nilüfer recycling information signpost.
  kind('recycle', 110, (m) => {
    use(m, 0x626b66, M.steel).tube(-0.34, 0, 0, 0.022, 0.022, 1.56, 6).tube(0.34, 0, 0, 0.022, 0.022, 1.56, 6);
    use(m, 0x245646, M.iron).box(0, 1.24, 0, 0.78, 0.58, 0.035);
  }, (s) => plaque(s, 7, 0, 1.24, 0.022, 0.72, 0.52));

  // Lush municipality roundabout flowerbed with limestone kerb, dense leafy bedding, fine seasonal flower tufts & Nilüfer sign.
  kind('flowerbed', 195, (m) => {
    const r0 = seeded(918);
    use(m, 0xbab3a2).tube(0, -0.05, 0, 2.55, 2.45, 0.3, 24, false);
    use(m, 0xc7c0b0).tube(0, 0.24, 0, 2.48, 2.38, 0.04, 24);
    use(m, 0x524030).tube(0, 0.22, 0, 2.32, 2.15, 0.14, 24);
    use(m, 0x524030).tube(0, 0.34, 0, 1.35, 1.1, 0.14, 18);
    // Dense low boxwood foliage border.
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      const r = 1.98 + (i % 2) * 0.08;
      use(m, i % 2 ? 0x35582a : 0x426833);
      ball(m, Math.sin(a) * r, 0.4, Math.cos(a) * r, 0.2, 0.14, 0.2, 6);
    }
    // Layered green foliage bed + fine speckled marigold/salvia/petunia flower tufts (no giant spheres!).
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU + 0.08;
      const r = 1.36 + (i % 3) * 0.16;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      use(m, 0x3f6430);
      ball(m, x, 0.44, z, 0.22, 0.12, 0.22, 6);
      const col = [0xb82e28, 0xd99b26, 0xefe9d5, 0xa82e5c][Math.floor(i / 3) % 4];
      use(m, col);
      for (let k = 0; k < 4; k++) {
        ball(m, x + (r0() - 0.5) * 0.22, 0.54 + r0() * 0.08, z + (r0() - 0.5) * 0.22, 0.065, 0.05, 0.065, 5);
      }
    }
    // Central ornamental dwarf cypress / boxwood mound with bright inner collar.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const r = 0.65;
      use(m, 0x345528);
      ball(m, Math.sin(a) * r, 0.54, Math.cos(a) * r, 0.22, 0.16, 0.22, 6);
      use(m, i % 2 ? 0xc2342c : 0xe4ab2a);
      for (let k = 0; k < 3; k++) {
        ball(m, Math.sin(a) * r + (r0() - 0.5) * 0.18, 0.66 + r0() * 0.06, Math.cos(a) * r + (r0() - 0.5) * 0.18, 0.06, 0.05, 0.06, 5);
      }
    }
    use(m, 0x2f5025);
    ball(m, 0, 0.74, 0, 0.42, 0.38, 0.42, 8);
    ball(m, 0, 1.02, 0, 0.28, 0.34, 0.28, 7);
    // Small Nilüfer municipality sign post on edge.
    use(m, 0x245646, M.iron).box(0, 0.56, 2.15, 0.04, 0.58, 0.04).box(0, 0.78, 2.16, 0.58, 0.3, 0.03);
  }, (s) => plaque(s, 12, 0, 0.78, 2.18, 0.54, 0.26));
}

function animals(kind, breathMat) {
  // Water & food bowls left out by neighbours for street cats.
  kind('bowl', 48, (m) => {
    use(m, 0xd8d5cc, M.gloss).tube(0, 0, 0, 0.095, 0.115, 0.052, 12);
    use(m, 0x5c9eb5, M.glass).tube(0, 0.032, 0, 0.085, 0.09, 0.016, 12);
    use(m, 0x457599, M.gloss).tube(0.24, 0, 0.04, 0.08, 0.095, 0.044, 10);
    use(m, 0x6b472b).tube(0.24, 0.028, 0.04, 0.065, 0.068, 0.015, 10);
  });
}

function groundBits(kind, decalMat) {
  kind('manhole', 65, (m) => {
    use(m, 0x747874, M.iron).tube(0, 0.002, 0, 0.35, 0.35, 0.014, 16);
    use(m, 0x5e6360, M.iron).tube(0, 0.012, 0, 0.29, 0.29, 0.008, 16);
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      m.box(Math.cos(a) * 0.14, 0.02, Math.sin(a) * 0.14, 0.17, 0.006, 0.026);
    }
  }, null, decalMat);

  kind('grate', 60, (m) => {
    use(m, 0x5a5e5c, M.iron).box(0, 0.008, 0, 0.36, 0.014, 0.62);
    for (let i = -4; i <= 4; i++) use(m, 0x2c2e2e, M.iron).box(0, 0.016, i * 0.064, 0.28, 0.006, 0.024);
  }, null, decalMat);

  kind('patch', 80, (m) => {
    use(m, 0x4c4e50).box(0, 0.004, 0, 1.9, 0.008, 0.72);
    use(m, 0x57595b).box(0.18, 0.006, 0.05, 1.05, 0.006, 0.32);
  }, null, decalMat);
}

function beside(world, road, s, d, side = 1) {
  const [x0, z0, tx, tz] = along(road, s);
  for (const more of [0, 0.65, 1.35]) {
    const x = x0 - tz * (d + more) * side;
    const z = z0 + tx * (d + more) * side;
    const k = world.surface(x, z);
    if ([SURF.walk, SURF.paved, SURF.lawn, SURF.apron, SURF.concrete, SURF.yard].includes(k)) {
      return { x, z, y: world.height(x, z), heading: Math.atan2(tz * side, -tx * side), tx, tz };
    }
  }
  return null;
}

const ROAD_SURFS = new Set([SURF.asphalt, SURF.service, SURF.rail]);
const PAVE_SURFS = new Set([SURF.walk, SURF.paved, SURF.apron, SURF.concrete]);

function clear(world, x, z, r) {
  if (world.stoopAt(x, z, r)) return false;
  let ok = true;
  world.solid.near(x, z, r + 1, (s) => {
    const t = THREE.MathUtils.clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
    if (Math.hypot(x - s.ax - t * s.tx, z - s.az - t * s.tz) < r) ok = false;
  }, (p) => {
    if (Math.hypot(x - p.x, z - p.z) < r + p.r) ok = false;
  });
  return ok;
}

function offRoadRing(world, x, z, r) {
  const s = world.surface(x, z);
  if (ROAD_SURFS.has(s) || s === SURF.building) return false;
  const d = r * 0.70710678;
  for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r], [d, d], [-d, d], [d, -d], [-d, -d]]) {
    const k = world.surface(x + ox, z + oz);
    if (ROAD_SURFS.has(k) || k === SURF.building) return false;
  }
  return true;
}

function buildAccessGrid(world) {
  const grid = new Map();
  const add = (x, z) => {
    const k = Math.floor((x + 8000) / 12) * 4096 + Math.floor((z + 8000) / 12);
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(x, z);
  };
  for (const d of world.doors ?? []) {
    add(d.x, d.z);
    add(d.x + Math.sin(d.heading) * 0.9, d.z + Math.cos(d.heading) * 0.9);
  }
  for (const s of world.shops ?? []) {
    if (s.shut) continue;
    add(s.x + Math.sin(s.heading) * 1.05, s.z + Math.cos(s.heading) * 1.05);
  }
  return grid;
}

function nearAccess(grid, x, z, minDist) {
  const r2 = minDist * minDist;
  const i0 = Math.floor((x + 8000 - minDist) / 12);
  const i1 = Math.floor((x + 8000 + minDist) / 12);
  const j0 = Math.floor((z + 8000 - minDist) / 12);
  const j1 = Math.floor((z + 8000 + minDist) / 12);
  for (let i = i0; i <= i1; i++) {
    const row = i * 4096;
    for (let j = j0; j <= j1; j++) {
      const list = grid.get(row + j);
      if (!list) continue;
      for (let q = 0; q < list.length; q += 2) {
        const dx = x - list[q];
        const dz = z - list[q + 1];
        if (dx * dx + dz * dz < r2) return true;
      }
    }
  }
  return false;
}

/** Ensures a prop of radius r on or beside a roadside pavement leaves a >= 0.64 m passable corridor (0.3 m pedestrian). */
function leavesWalkway(world, x, z, r) {
  const nr = world.nearestRoad(x, z, (rd) => !rd.bridge && !rd.tunnel && rd.cls !== 'service');
  if (!nr) return true;
  const hw = nr.road.width / 2;
  if (nr.d > hw + 5.5 + r) return true;
  const side = (x - nr.x) * -nr.tz + (z - nr.z) * nr.tx >= 0 ? 1 : -1;
  const nx = -nr.tz * side;
  const nz = nr.tx * side;
  let paveStart = -1;
  let paveEnd = -1;
  for (let d = hw + 0.3; d <= hw + 5.0; d += 0.25) {
    if (PAVE_SURFS.has(world.surface(nr.x + nx * d, nr.z + nz * d))) {
      if (paveStart < 0) paveStart = d;
      paveEnd = d;
    } else if (paveStart >= 0) break;
  }
  if (paveStart < 0 || paveEnd - paveStart < 0.7) return true;
  // Only test if this prop actually reaches into the pavement strip.
  if (nr.d > paveEnd + r + 0.35 || nr.d < paveStart - r - 0.35) return true;
  const minR = r + 0.36;
  const minR2 = minR * minR;
  for (let d = paveStart + 0.2; d <= paveEnd; d += 0.2) {
    const px = nr.x + nx * d;
    const pz = nr.z + nz * d;
    if ((px - x) ** 2 + (pz - z) ** 2 < minR2) continue;
    const y = world.height(px, pz);
    let blocked = false;
    world.solid.near(px, pz, 1.2, (s) => {
      if (blocked || s.y1 < y + 0.45 || s.y0 > y + 1.7) return;
      const t = THREE.MathUtils.clamp((px - s.ax) * s.tx + (pz - s.az) * s.tz, 0, s.L);
      if (Math.hypot(px - s.ax - t * s.tx, pz - s.az - t * s.tz) < 0.34) blocked = true;
    }, (p) => {
      if (blocked || p.y1 < y + 0.45 || p.y0 > y + 1.7) return;
      if (Math.hypot(px - p.x, pz - p.z) < 0.34 + p.r) blocked = true;
    });
    if (!blocked) return true;
  }
  return false;
}

const insidePlay = (x, z) => inCity(x, z, 10);

/** Group connected roundabout edges into distinct roundabout loops with true centroids & radii. */
function findRoundabouts(world) {
  const rounds = world.roads.filter((r) => r.round && !r.bridge && !r.tunnel);
  const visited = new Set();
  const out = [];
  for (const seed of rounds) {
    if (visited.has(seed)) continue;
    const stack = [seed];
    const group = [];
    visited.add(seed);
    while (stack.length) {
      const r = stack.pop();
      group.push(r);
      for (const other of rounds) {
        if (visited.has(other)) continue;
        const p0 = r.pts[0];
        const q0 = other.pts[0];
        if (Math.hypot(p0.x - q0.x, p0.z - q0.z) < 68) {
          visited.add(other);
          stack.push(other);
        }
      }
    }
    let sx = 0;
    let sz = 0;
    let n = 0;
    const pts = [];
    for (const r of group) {
      for (const p of r.pts) {
        sx += p.x;
        sz += p.z;
        n++;
        pts.push(p);
      }
    }
    if (n < 4) continue;
    const cx = sx / n;
    const cz = sz / n;
    if (!insidePlay(cx, cz)) continue;
    let rad = 0;
    for (const p of pts) rad += Math.hypot(p.x - cx, p.z - cz);
    rad /= n;
    if (rad > 6) out.push({ cx, cz, r: rad });
  }
  return out;
}

function place(world) {
  const F = G.field;
  const S = world.solid;
  let rand = seeded(4417);
  // Each part below goes on with dice of its own, from where the common ones lay: a change in one leaves the others alone.
  const turn = (skip) => (rand = seeded(4417, skip));
  const accessGrid = buildAccessGrid(world);
  const put = (name, x, z, a = 0, sx = 1, sy = 1, sz = sx, r = 0.3, h = 1, color = null, ax = 0, az = 0) => {
    if (!offRoadRing(world, x, z, Math.max(r, 0.22) + 0.14)) return null;
    if (r > 0 && nearAccess(accessGrid, x, z, r + 0.62)) return null;
    if (r >= 0.12 && !leavesWalkway(world, x, z, r)) return null;
    const y = world.height(x, z);
    const handle = F.add(name, x, y, z, a, sx, sy, sz, color, ax, az);
    if (r) S.addPost(x, z, r, y - 1, y + h, name, handle);
    return handle;
  };
  // The carriageway itself, not a footbridge above it.
  const ground = (x, z) => world.height(x, z, world.terrain(x, z) + 0.1);
  const putSeg = (name, ax, az, bx, bz, h, y) => {
    S.addSeg(ax, az, bx, bz, y - 1, y + h, name);
  };

  // 1. Concrete & iron bollards at street corners (neat corner pairs/trios along the kerb).
  const corners = [];
  world.out.forEach((arms, n) => {
    const all = [...arms, ...world.incoming(n).map((road) => ({ road, dir: -1 }))].filter((e) => !e.road.bridge && !e.road.tunnel);
    if (all.length < 3) return;
    const x = world.nodes[n * 2];
    const z = world.nodes[n * 2 + 1];
    if (!insidePlay(x, z)) return;
    corners.push({ n, x, z, all });
  });
  for (const c of corners) {
    if (rand() > 0.72) continue;
    const kind = rand() < 0.55 ? 'clutter_iron' : 'clutter_concrete';
    for (const { road, dir } of c.all) {
      if (!['primary', 'secondary', 'tertiary', 'residential'].includes(road.cls)) continue;
      for (const off of [3.8, 5.4]) {
        if (road.length < off * 2) continue;
        const s = dir > 0 ? off : road.length - off;
        const p = beside(world, road, s, road.width / 2 + 0.42, dir > 0 ? -1 : 1);
        if (!p || ![SURF.walk, SURF.paved, SURF.apron].includes(world.surface(p.x, p.z)) || !clear(world, p.x, p.z, 0.32)) continue;
        put(kind, p.x, p.z, p.heading, 1, 1, 1, 0.16, 0.8);
      }
    }
  }

  // 2. Guard rails & concrete median barriers on İzmir Yolu, not on the town's avenues (4 m segments, continuous collision).
  const blockedBarrier = (k) => k === SURF.asphalt || k === SURF.service || k === SURF.rail || k === SURF.building;
  const barrierFree = (x, z, tx = 0, tz = 0) => {
    if (nearAccess(accessGrid, x, z, 1.0)) return false;
    if (PAVE_SURFS.has(world.surface(x, z)) && !leavesWalkway(world, x, z, 0.25)) return false;
    if ((tx || tz) && (blockedBarrier(world.surface(x - tx * 1.9, z - tz * 1.9)) || blockedBarrier(world.surface(x + tx * 1.9, z + tz * 1.9)))) return false;
    let ok = true;
    world.solid.near(x, z, 2.4, (s) => {
      if (s.ref === 'rail' || s.ref === 'median') return;
      const t = THREE.MathUtils.clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
      if (Math.hypot(x - s.ax - t * s.tx, z - s.az - t * s.tz) < 0.7) ok = false;
    }, (q) => {
      if (q.ref === 'bush') return;
      const t = THREE.MathUtils.clamp((q.x - x) * tx + (q.z - z) * tz, -2, 2);
      if (Math.hypot(q.x - x - t * tx, q.z - z - t * tz) < q.r + 0.18) ok = false;
    });
    return ok;
  };
  // They follow the slope of the road.
  const barrier = (kind, x, z, tx, tz) => {
    const a = ground(x - tx * 2, z - tz * 2), b = ground(x + tx * 2, z + tz * 2);
    const rise = Math.abs(b - a) < 1 ? b - a : 0;
    F.add(kind, x, rise ? (a + b) / 2 : ground(x, z), z, Math.atan2(tx, tz), 1, 1, Math.hypot(4, rise) / 4, null, -Math.atan2(rise, 4));
  };
  for (const road of world.roads) {
    const highway = /İzmir Yolu|İzmir Bulvarı/.test(road.name);
    if (highway && !road.round && !road.link && !road.bridge && !road.tunnel && road.length > 14) {
      const d = road.width / 2 + 0.46;
      const rightSides = road.oneway ? [1] : [1, -1];
      for (const side of rightSides) {
        for (let s = 4; s < road.length - 4; s += 4) {
          const [x, z, tx, tz] = along(road, s);
          const px = x - tz * d * side;
          const pz = z + tx * d * side;
          if (!insidePlay(px, pz) || blockedBarrier(world.surface(px, pz)) || !barrierFree(px, pz, tx, tz)) continue;
          const y = ground(px, pz);
          barrier('clutter_rail', px, pz, tx, tz);
          putSeg('rail', px - tx * 2, pz - tz * 2, px + tx * 2, pz + tz * 2, 0.82, y);
        }
      }
      // Left-side Jersey median barrier on divided oneway carriageways (or center on two-way trunk).
      if (road.oneway || road.cls === 'trunk') {
        for (let s = 4; s < road.length - 4; s += 4) {
          const [x, z, tx, tz] = along(road, s);
          const px = road.oneway ? x + tz * d : x;
          const pz = road.oneway ? z - tx * d : z;
          if (!insidePlay(px, pz) || blockedBarrier(world.surface(px, pz)) || !barrierFree(px, pz, tx, tz)) continue;
          const y = ground(px, pz);
          barrier('clutter_median', px, pz, tx, tz);
          putSeg('median', px - tx * 2, pz - tz * 2, px + tx * 2, pz + tz * 2, 0.88, y);
        }
      }
    }

    // 3. Manhole covers (in lane), storm drain grates (along kerb gutter) & asphalt patches.
    if (['primary', 'secondary', 'tertiary', 'residential'].includes(road.cls) && !road.round && !road.bridge && !road.tunnel && road.length > 26) {
      const step = road.cls === 'residential' ? 32 : 38;
      for (let s = 10; s < road.length - 10; s += step + rand() * 18) {
        const [x, z, tx, tz] = along(road, s);
        if (!insidePlay(x, z)) continue;
        const heading = Math.atan2(tx, tz);
        // Manhole cover in the carriageway.
        const laneOff = (rand() < 0.5 ? -1 : 1) * road.width * 0.22;
        const mx = x - tz * laneOff;
        const mz = z + tx * laneOff;
        if (world.surface(mx, mz) === SURF.asphalt || world.surface(mx, mz) === SURF.service) {
          F.add('clutter_manhole', mx, ground(mx, mz) + 0.006, mz, heading, 1, 1, 1);
        }
        // Storm drain grate tucked beside the kerb gutter.
        const side = rand() < 0.5 ? 1 : -1;
        const gutter = Math.max(0.6, road.width / 2 - 0.34);
        const gx = x - tz * gutter * side;
        const gz = z + tx * gutter * side;
        if (world.surface(gx, gz) === SURF.asphalt || world.surface(gx, gz) === SURF.service) {
          F.add('clutter_grate', gx, ground(gx, gz) + 0.006, gz, heading, 1, 1, 1);
        }
        // Fresh dark asphalt repair patch.
        if (rand() < 0.42) {
          const px = x + tx * 3.5 - tz * ((rand() - 0.5) * road.width * 0.4);
          const pz = z + tz * 3.5 + tx * ((rand() - 0.5) * road.width * 0.4);
          if (world.surface(px, pz) === SURF.asphalt || world.surface(px, pz) === SURF.service) {
            F.add('clutter_patch', px, ground(px, pz) + 0.005, pz, heading + (rand() - 0.5) * 0.18, 0.75 + rand() * 0.7, 1, 0.8 + rand() * 0.5);
          }
        }
      }
    }
  }

  // 4. Municipality flower beds on roundabouts (true roundabout centroids + ring beds).
  turn(99913);
  for (const rb of findRoundabouts(world)) {
    const { cx, cz, r } = rb;
    const okBed = (x, z) => [SURF.lawn, SURF.yard, SURF.paved, SURF.walk].includes(world.surface(x, z)) && clear(world, x, z, 2.5);
    const scale = THREE.MathUtils.clamp(r / 12, 0.85, 1.65);
    if (okBed(cx, cz)) {
      put('clutter_flowerbed', cx, cz, rand() * TAU, scale, 1, scale, 2.3 * scale, 0.8);
    }
    if (r > 14) {
      const count = r > 22 ? 4 : 3;
      const ringR = Math.min(r * 0.52, r - 4.5);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + 0.4;
        const bx = cx + Math.sin(a) * ringR;
        const bz = cz + Math.cos(a) * ringR;
        if (okBed(bx, bz)) put('clutter_flowerbed', bx, bz, a, 0.88, 1, 0.88, 2.1, 0.7);
      }
    }
  }

  // 5. Newspaper & simit kiosks near bus stops + simit carts, each of the latter with its seller.
  turn(99938);
  const seller = (handle, x, z, heading, behind, roofed) => {
    if (handle == null) return;
    const at = { x: x - Math.sin(heading) * behind, z: z - Math.cos(heading) * behind };
    (world.counters ??= []).push({ ...at, y: world.height(at.x, at.z, world.terrain(x, z) + 0.4), heading, roofed, when: () => G.sky.hour > 7 && G.sky.hour < 19.5 });
  };
  for (const stop of world.stops ?? []) {
    const side = stop.side ?? 1;
    const alongH = stop.heading + PI / 2;
    const sx = Math.cos(stop.heading);
    const sz = -Math.sin(stop.heading);
    if (rand() < 0.75) {
      const x = stop.x + sx * 4.6 * side;
      const z = stop.z + sz * 4.6 * side;
      if ([SURF.walk, SURF.paved, SURF.apron, SURF.concrete, SURF.lawn].includes(world.surface(x, z)) && clear(world, x, z, 1.15) && !world.facades.hides(x, z, 7, 0.8)) {
        // The counter serves the pavement, not the bus lane, wherever there is room to queue behind.
        const bx = x - Math.sin(stop.heading) * 1.5;
        const bz = z - Math.cos(stop.heading) * 1.5;
        const back = [SURF.walk, SURF.paved, SURF.apron, SURF.concrete].includes(world.surface(bx, bz)) && clear(world, bx, bz, 0.4);
        const news = rand() < 0.48;
        const heading = stop.heading + (back ? PI : 0);
        const stall = put(news ? 'clutter_news' : 'clutter_simit_kiosk', x, z, heading, 1, 1, 1, 0.9, 2.1);
        if (!news) seller(stall, x, z, heading, 0.27, true);
      }
    }
    if (rand() < 0.45) {
      const x = stop.x - sx * 3.8 * side;
      const z = stop.z - sz * 3.8 * side;
      if ([SURF.walk, SURF.paved, SURF.apron, SURF.concrete].includes(world.surface(x, z)) && clear(world, x, z, 0.7)) {
        seller(put('clutter_simit_cart', x, z, alongH, 1, 1, 1, 0.55, 1.3), x, z, alongH, 0.7, false);
      }
    }
  }

  // 6. Plastic stools, small tea tables, gas bottle cages & water-can racks outside corner shops.
  turn(100894);
  const STOOL_COLS = [[0.78, 0.14, 0.12], [0.14, 0.34, 0.68], [0.88, 0.86, 0.8], [0.16, 0.52, 0.3]];
  const tables = world.tables ?? [];
  // Whoever goes in stands 1.2 m in front of the shop: that spot stays free, next door too.
  const fronts = new Map();
  for (const shop of world.shops ?? []) {
    if (shop.shut) continue;
    const p = [shop.x + Math.sin(shop.heading) * 1.2, shop.z + Math.cos(shop.heading) * 1.2];
    const key = `${Math.floor(p[0] / 4)},${Math.floor(p[1] / 4)}`;
    if (fronts.has(key)) fronts.get(key).push(p);
    else fronts.set(key, [p]);
  }
  const blocksShop = (x, z, r) => {
    const i = Math.floor(x / 4);
    const j = Math.floor(z / 4);
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        if (fronts.get(`${a},${b}`)?.some((p) => Math.hypot(p[0] - x, p[1] - z) < r + 1.06)) return true;
    return false;
  };
  const nearTable = (x, z) => tables.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 2.2 ** 2);
  for (const shop of world.shops ?? []) {
    if (shop.shut) continue;
    const fx = Math.sin(shop.heading);
    const fz = Math.cos(shop.heading);
    const sx = fz;
    const sz = -fx;
    const validShopSpot = (x, z) => [SURF.walk, SURF.paved, SURF.apron, SURF.concrete].includes(world.surface(x, z));

    if (['tea', 'cafe', 'bakery', 'grocer', 'barber', 'greengrocer', 'kebab', 'pide'].includes(shop.type) && rand() < 0.62) {
      const sideOff = (rand() < 0.5 ? -1 : 1) * Math.min(2.1, shop.w * 0.42);
      const x = shop.x + fx * 1.45 + sx * sideOff;
      const z = shop.z + fz * 1.45 + sz * sideOff;
      if (validShopSpot(x, z) && !nearTable(x, z) && !blocksShop(x, z, 0.34) && clear(world, x, z, 0.52)) {
        const col = STOOL_COLS[Math.floor(rand() * STOOL_COLS.length)];
        for (const [ds, df, rot] of [[0.58, 0.14, 0.35], [-0.58, 0.14, -0.35], [0, 0.62, 0.1]]) {
          const px = x + sx * ds + fx * df;
          const pz = z + sz * ds + fz * df;
          if (validShopSpot(px, pz) && !blocksShop(px, pz, 0.16) && clear(world, px, pz, 0.22)) {
            put('clutter_stool', px, pz, shop.heading + rot, 1, 1, 1, 0.16, 0.48, col);
          }
        }
        put('clutter_table', x, z, shop.heading, 1, 1, 1, 0.34, 0.75);
      }
    }
    if (['grocer', 'hardware', 'bakery', 'greengrocer', 'kebab'].includes(shop.type) && rand() < 0.42) {
      const sideOff = (rand() < 0.5 ? -1 : 1) * Math.max(0.85, shop.w * 0.4);
      const x = shop.x + fx * 0.88 + sx * sideOff;
      const z = shop.z + fz * 0.88 + sz * sideOff;
      if (validShopSpot(x, z) && !blocksShop(x, z, 0.42) && clear(world, x, z, 0.38)) {
        put(rand() < 0.5 ? 'clutter_gas' : 'clutter_water', x, z, shop.heading, 1, 1, 1, 0.42, 1.2);
      }
    }
  }

  // 7. Electric meter boxes (flush on exterior wall beside entrances) & parked bicycles at entrances.
  turn(106553);
  const BIKE_COLS = [[0.72, 0.14, 0.14], [0.14, 0.36, 0.62], [0.16, 0.48, 0.28], [0.76, 0.78, 0.8], [0.82, 0.58, 0.12]];
  for (const d of world.doors ?? []) {
    const fx = Math.sin(d.heading);
    const fz = Math.cos(d.heading);
    const sx = fz;
    const sz = -fx;
    // Electric meter box mounted flush against building wall to the left/right of entrance.
    if (rand() < 0.35) {
      const side = rand() < 0.5 ? -1 : 1;
      const mx = d.x + sx * 1.45 * side + fx * 0.04;
      const mz = d.z + sz * 1.45 * side + fz * 0.04;
      if (world.surface(mx + fx * 0.5, mz + fz * 0.5) !== SURF.building) {
        const foot = world.height(mx + fx * 0.5, mz + fz * 0.5);
        const y = (world.stoopAt(mx + fx * 0.3, mz + fz * 0.3) ? d.y - 0.15 : Math.min(d.y - 0.15, foot + 0.4)) + 0.55;
        F.add('clutter_meter', mx, y, mz, d.heading);
      }
    }
    // Parked bicycle leaned neatly near building entrance.
    if (rand() < 0.24) {
      const side = rand() < 0.5 ? 1 : -1;
      const bx = d.x + fx * 1.15 + sx * 1.75 * side;
      const bz = d.z + fz * 1.15 + sz * 1.75 * side;
      const k = world.surface(bx, bz);
      if ([SURF.walk, SURF.paved, SURF.apron, SURF.concrete, SURF.yard].includes(k) && clear(world, bx, bz, 0.45)) {
        const col = BIKE_COLS[Math.floor(rand() * BIKE_COLS.length)];
        put('clutter_bicycle', bx, bz, d.heading + PI / 2 + (rand() - 0.5) * 0.35, 1, 1, 1, 0.38, 0.9, col, 0, 0.12);
      }
    }
  }

  // 9. Green glass-recycling bells + grounded recycling information signposts.
  turn(160547);
  for (const road of world.roads) {
    if (!['secondary', 'tertiary', 'residential'].includes(road.cls) || road.length < 75 || road.bridge || road.tunnel) continue;
    if (rand() > 0.25) continue;
    const p = beside(world, road, road.length * (0.25 + rand() * 0.5), road.width / 2 + 1.65);
    if (!p || !insidePlay(p.x, p.z) || !clear(world, p.x, p.z, 0.72)) continue;
    put('clutter_bell', p.x, p.z, p.heading, 1, 1, 1, 0.6, 1.6);
    const rx = p.x + p.tx * 1.15;
    const rz = p.z + p.tz * 1.15;
    if (clear(world, rx, rz, 0.38) && world.surface(rx, rz) !== SURF.asphalt && world.surface(rx, rz) !== SURF.building) {
      put('clutter_recycle', rx, rz, p.heading, 1, 1, 1, 0.25, 1.6);
    }
  }

  // 10. Satellite dish poles & event posters on exterior building walls (using true outward normal!).
  turn(164519);
  for (const b of world.buildings) {
    if (b.style === 'canopy' || b.style === 'mosque' || b.own) continue;
    // Satellite dish pole outside residential apartment blocks.
    if (['apart', 'newapart', 'coop'].includes(b.style) && b.levels >= 3 && rand() < 0.24) {
      const i = Math.floor(rand() * b.n);
      const j = (i + 1) % b.n;
      const ax = b.pts[i * 2];
      const az = b.pts[i * 2 + 1];
      const bx = b.pts[j * 2];
      const bz = b.pts[j * 2 + 1];
      const L = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / L;
      const nz = (bx - ax) / L;
      const x = (ax + bx) * 0.5 + nx * 1.35;
      const z = (az + bz) * 0.5 + nz * 1.35;
      if (insidePlay(x, z) && (world.surface(x, z) === SURF.lawn || world.surface(x, z) === SURF.yard) && clear(world, x, z, 0.35)) {
        put('clutter_dish_pole', x, z, 0.62, 1, 1, 1, 0.12, 3.2);
      }
    }
    // Fictional concert / event posters pasted flush on exterior ground-floor walls.
    if (['apart', 'newapart', 'coop', 'house', 'commercial'].includes(b.style) && rand() < 0.14) {
      for (let tries = 0; tries < 3; tries++) {
        const i = Math.floor(rand() * b.n);
        const j = (i + 1) % b.n;
        const ax = b.pts[i * 2];
        const az = b.pts[i * 2 + 1];
        const bx = b.pts[j * 2];
        const bz = b.pts[j * 2 + 1];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 3.5) continue;
        const nx = -(bz - az) / L;
        const nz = (bx - ax) / L;
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        if (world.surface(mx + nx * 1.2, mz + nz * 1.2) === SURF.building) continue;
        const id = [5, 10, 14][Math.floor(rand() * 3)];
        const y = world.terrain(mx + nx * 0.4, mz + nz * 0.4) + 1.55;
        F.add(`clutter_poster_${id}`, mx + nx * 0.04, y, mz + nz * 0.04, Math.atan2(nx, nz));
        break;
      }
    }
  }

  // 11. Balconies: SATILIK / KİRALIK banners (outside railing), folding laundry racks (inside), & a few Turkish flags.
  turn(201296);
  for (const p of world.facades?.balconies ?? []) {
    if (glazed(p)) continue;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const on = (s, d) => [p.x + fz * s + fx * d, p.z - fx * s + fz * d];
    const roll = rand();
    if (roll < 0.022) {
      const [x, z] = on((rand() - 0.5) * Math.max(0, p.w - 1.5), 1.24);
      F.add(rand() < 0.55 ? 'clutter_banner_sale' : 'clutter_banner_rent', x, p.y + 0.05, z, p.heading, Math.min(1, p.w / 2.2), 1, 1);
    } else if (roll < 0.027) {
      // A few Turkish flags draped cleanly over balcony railings.
      const [x, z] = on((rand() - 0.5) * Math.max(0, p.w - 1.4), 1.24);
      F.add('clutter_flag', x, p.y + 0.05, z, p.heading);
    } else if (roll < 0.044 && p.w >= 2.2) {
      const [x, z] = on((rand() - 0.5) * 0.35 * p.w, 0.58);
      const col = [[0.85, 0.82, 0.76], [0.75, 0.32, 0.34], [0.28, 0.48, 0.72], [0.46, 0.65, 0.48]][Math.floor(rand() * 4)];
      F.add('clutter_laundry_rack', x, p.y + 0.02, z, p.heading, 0.85, 0.88, 0.85, col);
    }
  }

  // Also a few freestanding laundry racks in sunny residential yards near ground-floor doors.
  turn(516374);
  for (const d of world.doors ?? []) {
    if (rand() > 0.06) continue;
    const fx = Math.sin(d.heading);
    const fz = Math.cos(d.heading);
    const x = d.x + fx * 2.8 + fz * 2.6;
    const z = d.z + fz * 2.8 - fx * 2.6;
    if ((world.surface(x, z) === SURF.yard || world.surface(x, z) === SURF.lawn) && clear(world, x, z, 0.9)) {
      put('clutter_laundry_rack', x, z, d.heading + rand() * 0.8, 1, 1, 1, 0.55, 0.95, [0.85, 0.82, 0.78]);
    }
  }

  // 12. SATILIK ARSA real estate boards on empty plots, facing the nearest street.
  turn(535184);
  for (const box of PARTS) for (let z0 = box[1] + 40; z0 < box[3] - 40; z0 += 50) {
    for (let x0 = box[0] + 40; x0 < box[2] - 40; x0 += 50) {
      const x = x0 + (rand() - 0.5) * 20;
      const z = z0 + (rand() - 0.5) * 20;
      if (world.surface(x, z) !== SURF.yard) continue;
      const road = world.nearestRoad(x, z);
      if (!road || road.d < road.road.width / 2 + 4 || road.d > 38) continue;
      if (!clear(world, x, z, 1.2) || rand() > 0.16) continue;
      put('clutter_plot', x, z, Math.atan2(road.x - x, road.z - z), 1, 1, 1, 0.35, 2.1);
    }
  }

  // 13. Concert & event posters mounted flush on the road-facing front of transformer boxes.
  turn(567927);
  const cabinets = (world.solid.posts ?? []).filter((p) => p.ref === 'transformer');
  for (const p of cabinets) {
    const road = world.nearestRoad(p.x, p.z);
    const heading = road ? Math.atan2(road.x - p.x, road.z - p.z) : 0;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const sx = fz;
    const sz = -fx;
    const id = [5, 10, 14][Math.floor(rand() * 3)];
    const y = world.height(p.x, p.z) + 0.84;
    F.add(`clutter_poster_${id}`, p.x + fx * 0.34 - sx * 0.25, y, p.z + fz * 0.34 - sz * 0.25, heading);
    if (rand() < 0.6) {
      const id2 = [5, 10, 14][(Math.floor(rand() * 3) + 1) % 3];
      F.add(`clutter_poster_${id2}`, p.x + fx * 0.34 + sx * 0.32, y - 0.08, p.z + fz * 0.34 + sz * 0.32, heading, 0.85, 0.85, 1);
    }
  }

  // 14. Children's sandboxes in playgrounds, parks & residential park lawns.
  turn(568411);
  for (const area of (world.areas ?? []).filter((a) => a[0] === 'playground')) {
    const ringPts = area[3];
    if (!ringPts?.length) continue;
    let cx = 0;
    let cz = 0;
    let n = 0;
    for (let i = 0; i < ringPts.length; i += 2) {
      cx += ringPts[i];
      cz += ringPts[i + 1];
      n++;
    }
    cx /= n;
    cz /= n;
    if (clear(world, cx, cz, 1.3)) put('clutter_sandbox', cx, cz, rand() * TAU, 1, 1, 1, 1.25, 0.45);
  }
  for (const poi of (world.pois ?? []).filter((p) => /leisure=park/i.test(p[1]))) {
    const [px, pz] = [poi[2], poi[3]];
    for (let tries = 0; tries < 10; tries++) {
      const x = px + (rand() - 0.5) * 34;
      const z = pz + (rand() - 0.5) * 34;
      if ([SURF.lawn, SURF.yard, SURF.paved].includes(world.surface(x, z)) && clear(world, x, z, 1.6)) {
        put('clutter_sandbox', x, z, rand() * TAU, 1, 1, 1, 1.25, 0.45);
        break;
      }
    }
  }
  // Extra neighbourhood sandboxes near park benches on lawns.
  for (let i = 0; i < (world.benches ?? []).length; i += 9) {
    const [bx, bz, ba] = world.benches[i];
    const x = bx + Math.sin(ba) * 3.8;
    const z = bz + Math.cos(ba) * 3.8;
    if (world.surface(x, z) === SURF.lawn && clear(world, x, z, 1.7) && rand() < 0.45) {
      put('clutter_sandbox', x, z, ba, 0.92, 1, 0.92, 1.15, 0.42);
    }
  }

  // 15. Street cats and dogs (drawn by scenery.js) & neighbour water bowls.
  turn(568703);
  const CAT_COLS = [
    [0.72, 0.42, 0.18], // ginger tabby
    [0.16, 0.16, 0.17], // black
    [0.52, 0.48, 0.44], // grey tabby
    [0.84, 0.78, 0.68], // cream calico
    [0.38, 0.30, 0.24], // brown tabby
  ];
  const DOG_COLS = [
    [0.74, 0.58, 0.36], // Anatolian golden tan
    [0.54, 0.42, 0.30], // warm brown
    [0.80, 0.74, 0.62], // cream mutt
    [0.34, 0.30, 0.28], // dark coat
  ];
  for (const box of PARTS) for (let z0 = box[1] + 18; z0 < box[3] - 18; z0 += 26) {
    for (let x0 = box[0] + 18; x0 < box[2] - 18; x0 += 26) {
      const x = x0 + (rand() - 0.5) * 16;
      const z = z0 + (rand() - 0.5) * 16;
      const k = world.surface(x, z);
      if (![SURF.walk, SURF.paved, SURF.apron, SURF.lawn, SURF.yard].includes(k)) continue;
      if (!clear(world, x, z, 0.45) || rand() > 0.12) continue;
      const isCat = rand() < 0.66;
      const col = isCat ? CAT_COLS[Math.floor(rand() * CAT_COLS.length)] : DOG_COLS[Math.floor(rand() * DOG_COLS.length)];
      const sc = isCat ? 0.9 + rand() * 0.22 : 0.92 + rand() * 0.24;
      (world.animals ??= []).push([isCat ? 'cat_tabby' : 'dog_street', x, z, rand() * TAU, sc, col]);
      if (isCat && rand() < 0.55) {
        const wx = x + (rand() < 0.5 ? 0.36 : -0.36);
        const wz = z + (rand() < 0.5 ? 0.28 : -0.28);
        if (clear(world, wx, wz, 0.2)) put('clutter_bowl', wx, wz, rand() * TAU, 1, 1, 1, 0.08, 0.08);
      }
    }
  }
}

export async function buildClutter(world) {
  const atlas = graphics();
  const plain = propMaterial({ key: 'clutter' });
  const signed = propMaterial({ key: 'clutter-sign', map: atlas, side: THREE.DoubleSide });
  const decal = propMaterial({ key: 'clutter-decal', polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  const breath = propMaterial({
    key: 'clutter-breath',
    vertex: 'uniform vec4 uSky;',
    vs: {
      begin_vertex: `
        float bPhase = 0.;
        #ifdef USE_INSTANCING
          bPhase = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
        #endif
        float bMask = smoothstep(.06, .22, position.y) * smoothstep(.32, .16, position.z);
        float bWave = sin(uSky.w * 2.1 + bPhase);
        transformed.y += bWave * .011 * bMask;
        transformed.x *= 1. + bWave * .035 * bMask;`,
    },
  });

  const F = G.field;
  const kind = (name, far, draw, signs, customMat = null) => {
    const lods = [];
    if (draw) {
      const m = new Mesher({ extra: true });
      draw(m);
      if (!m.empty) {
        lods.push({
          geometry: m.build(),
          material: customMat ?? plain,
          far,
          cast: !customMat && far > 85,
          receive: true,
        });
      }
    }
    if (signs) {
      const s = new Mesher({ extra: true });
      signs(s);
      if (!s.empty) lods.push({ geometry: s.build(), material: signed, far, cast: false, receive: false });
    }
    F.define(`clutter_${name}`, lods, far <= 85);
  };

  furnishings(kind);
  vendors(kind);
  civic(kind);
  animals(kind, breath);
  groundBits(kind, decal);
  place(world);
  return new THREE.Group();
}
