/** Pictures on the blind gables of Nilüfer and the boards at the gates of its parks, painted on one canvas when the city is built. */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';

const [W, H] = [320, 640];
const [NW, NH, COLS] = [256, 80, 5];
const TAU = Math.PI * 2;

const fill = (x, c, draw) => ((x.fillStyle = c), x.beginPath(), draw(), x.fill());
const poly = (x, c, pts) => fill(x, c, () => pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))));
const oval = (x, c, a, b, r, q = r, turn = 0) => fill(x, c, () => x.ellipse(a, b, r, q, turn, 0, TAU));
const wash = (x, ...stops) => {
  const g = x.createLinearGradient(0, 0, 0, H);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
};
/** A ridge from side to side: base line, height of its waves, seed. */
const ridge = (x, c, y, a, k) => fill(x, c, () => {
  x.moveTo(0, H);
  for (let q = 0; q <= W; q += 5) x.lineTo(q, y - Math.sin(q / 41 + k) * a - Math.sin(q / 17 + k * 3) * a * 0.35);
  x.lineTo(W, H);
});
const leaf = (x, c, a, b, L, turn, wide = 0.32) => {
  x.save();
  x.translate(a, b);
  x.rotate(turn);
  fill(x, c, () => (x.moveTo(0, 0), x.quadraticCurveTo(L * 0.5, -L * wide, L, 0), x.quadraticCurveTo(L * 0.5, L * wide, 0, 0)));
  x.strokeStyle = 'rgba(20,40,20,.35)';
  x.lineWidth = 2;
  x.beginPath(), x.moveTo(3, 0), x.lineTo(L * 0.92, 0), x.stroke();
  x.restore();
};

/** Each draws on 320 x 640; what matters stands in the lower two thirds, for walls that are not so high. */
export const MURALS = [
  { // the water lily the district is called after
    name: 'lily',
    draw(x, r) {
      wash(x, '#123a4a', '#1f6f74', '#2c8c80', '#154d52');
      for (let i = 0; i < 26; i++) {
        const [a, b, q] = [r() * W, 120 + r() * 520, 26 + r() * 40];
        fill(x, ['#2f7a4a', '#3f9156', '#24603f', '#57a35a'][i % 4], () => (x.moveTo(a, b), x.ellipse(a, b, q, q * 0.42, 0, 0.35, TAU - 0.1), x.closePath()));
      }
      const flower = (cx, cy, s) => {
        for (const [n, L, c1, c2] of [[11, 118, '#d9719a', '#f3b7cc'], [9, 92, '#eba0be', '#fbdce6'], [7, 62, '#f7cfdd', '#fff4f7']])
          for (let i = 0; i < n; i++) {
            const t = -Math.PI + (Math.PI * (i + 0.5)) / n;
            leaf(x, i % 2 ? c1 : c2, cx, cy, L * s, t, 0.3);
          }
        oval(x, '#f2c230', cx, cy - 10 * s, 24 * s, 14 * s);
        for (let i = 0; i < 9; i++) oval(x, '#d99a1c', cx - 18 * s + i * 4.6 * s, cy - 16 * s - (i % 2) * 5 * s, 2.6 * s);
      };
      flower(196, 300, 0.62);
      flower(150, 480, 1.15);
      x.strokeStyle = 'rgba(210,245,240,.4)';
      x.lineWidth = 3;
      for (let i = 0; i < 9; i++) x.beginPath(), x.ellipse(150, 520, 60 + i * 26, 10 + i * 6, 0, 0.2, 2.9), x.stroke();
    },
  },
  { // Uludağ with its cable car
    name: 'mountain',
    draw(x, r) {
      wash(x, '#f3b25c', '#f6cf8e', '#f4e3bf', '#cfdcc8');
      oval(x, '#fff1c9', 232, 170, 46);
      poly(x, '#4f6d8f', [[0, 360], [54, 290], [96, 316], [160, 196], [196, 246], [226, 222], [320, 340], [320, 480], [0, 480]]);
      poly(x, '#f7f5ee', [[160, 196], [134, 246], [150, 238], [162, 262], [174, 236], [184, 250], [196, 246]]);
      poly(x, '#f7f5ee', [[226, 222], [206, 250], [224, 246], [238, 262], [252, 244]]);
      ridge(x, '#3f6d72', 400, 16, 1);
      ridge(x, '#2f5a43', 452, 18, 2.4);
      for (let i = 0; i < 34; i++) {
        const [a, b, h] = [r() * W, 470 + r() * 90, 26 + r() * 34];
        poly(x, i % 3 ? '#1f4a37' : '#2a6045', [[a - h * 0.3, b], [a, b - h], [a + h * 0.3, b]]);
      }
      x.strokeStyle = '#26282c';
      x.lineWidth = 3;
      x.beginPath(), x.moveTo(0, 470), x.lineTo(320, 250), x.stroke();
      for (const [a, c] of [[96, '#c42a22'], [222, '#e0a92c']]) {
        const y = 470 - (a * 220) / 320;
        x.beginPath(), x.moveTo(a, y), x.lineTo(a, y + 20), x.stroke();
        fill(x, c, () => x.roundRect(a - 25, y + 20, 50, 40, 9));
        x.fillStyle = '#dcebf0';
        for (let k = 0; k < 3; k++) x.fillRect(a - 20 + k * 14, y + 27, 12, 14);
      }
      for (let i = 0; i < 9; i++) {
        const [a, w, h] = [i * 37 - 6, 34, 40 + ((i * 29) % 5) * 11];
        x.fillStyle = ['#e9dcc0', '#d98a5a', '#f2ead6', '#c96a4a'][i % 4];
        x.fillRect(a, 640 - h, w, h);
        poly(x, '#a8432c', [[a - 3, 640 - h], [a + w / 2, 624 - h], [a + w + 3, 640 - h]]);
        x.fillStyle = '#3a4a56';
        for (let k = 0; k < 4; k++) x.fillRect(a + 6 + (k % 2) * 14, 648 - h + Math.floor(k / 2) * 18, 8, 10);
      }
    },
  },
  { // peaches, what Bursa sends to the markets in July
    name: 'peach',
    draw(x, r) {
      wash(x, '#f3efe1', '#efe3c8', '#e9d3ac');
      x.strokeStyle = '#5a3b26';
      x.lineCap = 'round';
      for (const [w, ...p] of [[20, 330, 90, 240, 190, 120, 230], [12, 220, 185, 190, 330, 210, 430], [10, 160, 212, 96, 330, 70, 420]]) x.lineWidth = w, x.beginPath(), x.moveTo(p[0], p[1]), x.quadraticCurveTo(...p.slice(2)), x.stroke();
      for (let i = 0; i < 40; i++) leaf(x, ['#4f7f3a', '#6a9a48', '#3a6632', '#86ad55'][i % 4], 60 + r() * 220, 130 + r() * 380, 52 + r() * 34, r() * TAU, 0.2);
      for (const [a, b, s] of [[214, 440, 62], [86, 420, 54], [150, 540, 70], [262, 300, 42]]) {
        const g = x.createRadialGradient(a - s * 0.35, b - s * 0.4, s * 0.1, a, b, s);
        g.addColorStop(0, '#ffe39a');
        g.addColorStop(0.45, '#f4a45a');
        g.addColorStop(1, '#c83a3a');
        oval(x, g, a, b, s, s * 0.96);
        x.strokeStyle = 'rgba(140,30,40,.55)';
        x.lineWidth = 4;
        x.beginPath(), x.moveTo(a + s * 0.1, b - s * 0.92), x.quadraticCurveTo(a + s * 0.5, b, a + s * 0.05, b + s * 0.9), x.stroke();
        leaf(x, '#4f7f3a', a, b - s * 0.9, s, -0.5, 0.24);
      }
    },
  },
  { // a girl with a kite
    name: 'kite',
    draw(x, r) {
      wash(x, '#2f7fae', '#6db6d0', '#bfe0dc', '#f0e6b8');
      for (let i = 0; i < 7; i++) for (let k = 0; k < 4; k++) oval(x, 'rgba(255,255,255,.75)', 30 + i * 46 + k * 15, 90 + ((i * 67) % 210) - (k % 2) * 9, 20, 12);
      ridge(x, '#8bb35a', 540, 14, 0.6);
      ridge(x, '#5f9148', 580, 10, 2);
      poly(x, '#d9402c', [[214, 90], [262, 150], [214, 236], [166, 150]]);
      poly(x, '#f2b92c', [[214, 90], [262, 150], [214, 150]]);
      poly(x, '#f2b92c', [[214, 236], [166, 150], [214, 150]]);
      x.strokeStyle = '#fdf6e0';
      x.lineWidth = 3;
      x.beginPath(), x.moveTo(214, 236), x.bezierCurveTo(230, 330, 170, 370, 142, 428), x.stroke();
      for (let i = 0; i < 5; i++) poly(x, ['#7a3f8a', '#2f6f4a', '#d9402c'][i % 3], [[222 + (i % 2) * 8, 262 + i * 22], [240 + (i % 2) * 8, 252 + i * 22], [240 + (i % 2) * 8, 272 + i * 22]]);
      // the girl, seen from behind
      x.strokeStyle = '#c98a5e';
      x.lineWidth = 15;
      x.beginPath(), x.moveTo(122, 478), x.lineTo(142, 428), x.stroke();
      x.lineWidth = 14;
      for (const a of [90, 116]) x.beginPath(), x.moveTo(a, 560), x.lineTo(a + (a > 100 ? 10 : -6), 612), x.stroke();
      poly(x, '#e9a62c', [[82, 462], [126, 462], [146, 570], [62, 570]]);
      for (let i = 0; i < 12; i++) oval(x, '#fff3d0', 76 + (i % 4) * 18, 500 + Math.floor(i / 4) * 24, 4);
      x.strokeStyle = '#c98a5e';
      x.beginPath(), x.moveTo(84, 478), x.lineTo(60, 524), x.stroke();
      oval(x, '#3a2418', 104, 428, 33, 36);
      for (const s of [-1, 1]) oval(x, '#3a2418', 104 + s * 40, 446, 12, 26, s * -0.4), oval(x, '#d9402c', 104 + s * 32, 424, 7);
      for (let i = 0; i < 26; i++) oval(x, ['#fff', '#e9582c', '#f2d02c'][i % 3], r() * W, 590 + r() * 46, 4);
    },
  },
  { // Karagöz and Hacivat, as shadows of coloured leather
    name: 'karagoz',
    draw(x) {
      wash(x, '#2a1a3a', '#5a2a4a', '#c9743a', '#f3cf86');
      oval(x, '#fbe3a0', 160, 400, 150);
      for (let i = 0; i < 22; i++) oval(x, '#f6e6b8', (i * 73) % W, 20 + ((i * 47) % 190), 2 + (i % 3));
      const edge = (d) => (d(), (x.strokeStyle = '#20120c'), (x.lineWidth = 4), x.stroke());
      const man = (px, s, coat, trousers, hat) => {
        const p = (a, b) => [px + a * s, b];
        const part = (c, ...pts) => edge(() => poly(x, c, pts.map((q) => p(...q))));
        part(trousers, [-34, 470], [30, 470], [40, 570], [10, 570], [0, 506], [-20, 570], [-50, 570]);
        part('#7d1f1a', [-52, 570], [-16, 570], [-14, 588], [-60, 588]);
        part('#7d1f1a', [8, 570], [42, 570], [56, 588], [8, 588]);
        part(coat, [-38, 352], [30, 348], [42, 474], [-46, 474]);
        for (let i = 0; i < 6; i++) edge(() => oval(x, '#f3cf5a', px + s * (-20 + (i % 3) * 18), 386 + Math.floor(i / 3) * 44, 6));
        part(coat, [18, 358], [66, 374], [86, 340], [96, 348], [72, 402], [20, 390]);
        edge(() => oval(x, '#d99a63', px + 92 * s, 338, 10));
        edge(() => oval(x, '#d99a63', px + 4 * s, 310, 36));
        part('#1f140e', [-22, 322], [34, 330], [20, 366], [-14, 358]);
        part('#d99a63', [32, 298], [54, 318], [32, 324]);
        oval(x, '#20120c', px + 20 * s, 302, 5);
        part(hat, [-36, 288], [-26, 236], [30, 240], [40, 288]);
        part('#efe0bd', [-38, 292], [-38, 278], [42, 278], [42, 292]);
      };
      man(88, 1, '#a82a22', '#2f5f9a', '#c9862c');
      man(234, -1, '#3f8a4a', '#8a5a2c', '#2f7a5a');
      x.fillStyle = '#4a2a1c';
      x.fillRect(0, 588, W, 52);
    },
  },
  { // silk: the moth, the leaf and the thread
    name: 'silk',
    draw(x) {
      wash(x, '#0f3a36', '#1c5a4c', '#2f7a5c');
      for (let i = 0; i < 12; i++) leaf(x, ['#3f8a4a', '#57a35a', '#2f6f42'][i % 3], 160 + Math.cos(i * 0.9) * 130, 470 + Math.sin(i * 1.7) * 110, 110, i * 0.9, 0.42);
      x.strokeStyle = '#f0dca0';
      x.lineWidth = 3;
      x.beginPath();
      for (let t = 0; t < 60; t += 0.2) x.lineTo(160 + Math.cos(t) * (30 + t * 2.1), 480 + Math.sin(t * 1.02) * (18 + t * 1.5));
      x.stroke();
      oval(x, '#f6efd9', 160, 480, 74, 42, -0.4);
      x.strokeStyle = '#d9caa0';
      for (let i = 0; i < 9; i++) x.beginPath(), x.ellipse(160, 480, 70 - i * 3, 38 - i * 4, -0.4 + i * 0.12, 0, TAU), x.stroke();
      for (const s of [-1, 1]) {
        poly(x, '#f3e6c4', [[160, 232], [160 + s * 142, 130], [160 + s * 150, 210], [160 + s * 70, 280]]);
        poly(x, '#e2c98e', [[160, 262], [160 + s * 70, 280], [160 + s * 88, 350], [160 + s * 26, 324]]);
        oval(x, '#a8643a', 160 + s * 92, 200, 14), oval(x, '#2a1a12', 160 + s * 92, 200, 6);
        x.strokeStyle = '#c79a5a';
        x.lineWidth = 4;
        for (let k = 0; k < 4; k++) x.beginPath(), x.moveTo(160 + s * 10, 244 + k * 4), x.lineTo(160 + s * (136 - k * 18), 152 + k * 34), x.stroke();
        x.lineWidth = 5;
        x.beginPath(), x.moveTo(160 + s * 6, 214), x.quadraticCurveTo(160 + s * 18, 170, 160 + s * 52, 158), x.stroke();
      }
      oval(x, '#efe0ba', 160, 268, 17, 58), oval(x, '#efe0ba', 160, 214, 16);
      for (const s of [-1, 1]) oval(x, '#1c120c', 160 + s * 8, 210, 4);
    },
  },
  { // storks over the plain
    name: 'storks',
    draw(x) {
      wash(x, '#e9785a', '#f2a56a', '#f6d7a0', '#a9c08a');
      oval(x, '#fbe9bd', 90, 330, 62);
      ridge(x, '#8a7f9a', 420, 18, 0.4);
      ridge(x, '#5f8a6a', 480, 12, 1.9);
      ridge(x, '#c9b04a', 540, 8, 3);
      ridge(x, '#6a8f42', 590, 7, 0.9);
      const bird = (cx, cy, s, turn) => {
        x.save();
        x.translate(cx, cy);
        x.rotate(turn);
        x.scale(s, s);
        for (const k of [-1, 1]) {
          poly(x, '#fbf7ec', [[-14, 0], [14, 0], [k * 12 + 24, k * 58], [k * 6 - 10, k * 62]]);
          for (let i = 0; i < 6; i++) poly(x, '#1b1d20', [[-10 + i * 6, k * 58], [-3 + i * 6, k * 58], [i * 9 - 16, k * (112 - Math.abs(i - 2) * 9)], [i * 9 - 24, k * (104 - Math.abs(i - 2) * 9)]]);
        }
        oval(x, '#fbf7ec', 0, 0, 34, 14);
        poly(x, '#fbf7ec', [[26, -6], [70, -5], [70, 3], [26, 7]]);
        poly(x, '#d9402c', [[68, -4], [104, 0], [68, 3]]);
        poly(x, '#d9402c', [[-30, -4], [-88, -3], [-88, 4], [-30, 5]]);
        x.restore();
      };
      bird(196, 300, 1.05, -0.5);
      bird(92, 180, 0.62, -0.35);
      bird(250, 470, 0.5, -0.6);
    },
  },
  { // tiles of the Green Mosque: turquoise stars and tulips
    name: 'tiles',
    draw(x) {
      wash(x, '#0f5a66', '#13707a', '#0f5a66');
      const S = 80;
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 4; i++) {
          const [cx, cy] = [i * S + S / 2, j * S + S / 2];
          x.save();
          x.translate(cx, cy);
          x.fillStyle = (i + j) % 2 ? '#18838a' : '#0d4a6a';
          x.fillRect(-S / 2 + 2, -S / 2 + 2, S - 4, S - 4);
          fill(x, '#efe6cf', () => { for (let k = 0; k < 16; k++) x.lineTo(Math.sin((k / 16) * TAU) * (k % 2 ? 24 : 36), Math.cos((k / 16) * TAU) * (k % 2 ? 24 : 36)); });
          fill(x, '#123f6d', () => { for (let k = 0; k < 16; k++) x.lineTo(Math.sin((k / 16) * TAU) * (k % 2 ? 19 : 29), Math.cos((k / 16) * TAU) * (k % 2 ? 19 : 29)); });
          for (let k = 0; k < 4; k++) {
            x.rotate(TAU / 4);
            fill(x, (i + j) % 2 ? '#c42f22' : '#e0b23a', () => (x.moveTo(0, -4), x.quadraticCurveTo(-9, -14, -4, -22), x.lineTo(0, -17), x.lineTo(4, -22), x.quadraticCurveTo(9, -14, 0, -4)));
          }
          x.restore();
        }
      x.strokeStyle = '#efe6cf';
      x.lineWidth = 10;
      x.strokeRect(5, 5, W - 10, H - 10);
    },
  },
];

/** The sheet itself; `names` paints the boards once it is known which parks have one. */
export function paintSheet() {
  const k = /low/.test(G.settings?.quality) ? 0.5 : 1;
  const rows = 9;
  const [CW, CH] = [W * 4, H * 2 + rows * NH];
  const c = document.createElement('canvas');
  [c.width, c.height] = [CW * k, CH * k];
  const x = c.getContext('2d');
  x.scale(k, k);
  const part = (px, py, w, h, draw) => {
    x.save();
    x.translate(px, py);
    x.beginPath();
    x.rect(0, 0, w, h);
    x.clip();
    draw();
    x.restore();
  };
  MURALS.forEach((m, i) => part((i % 4) * W, Math.floor(i / 4) * H, W, H, () => m.draw(x, seeded(700 + i))));
  const at = (i) => [(i % COLS) * NW, H * 2 + Math.floor(i / COLS) * NH];
  return {
    names(list) {
      list.slice(0, rows * COLS).forEach((name, i) => part(...at(i), NW, NH, () => {
        x.fillStyle = '#24553a';
        x.fillRect(0, 0, NW, NH);
        x.strokeStyle = '#e9e2cc';
        x.lineWidth = 2;
        x.strokeRect(5, 5, NW - 10, NH - 10);
        for (let q = 0; q < 7; q++) leaf(x, q % 2 ? '#f0c3d2' : '#fbeef2', 33, 47, 21, -Math.PI + (Math.PI * (q + 0.5)) / 7, 0.3);
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillStyle = '#f6f1e2';
        const [a, b] = split(name);
        x.font = `bold ${b ? 23 : 27}px Arial, sans-serif`;
        x.fillText(a, 152, b ? 27 : 33, 182);
        if (b) x.fillText(b, 152, 50, 182);
        x.font = '12px Arial, sans-serif';
        x.fillText(['Çimlere basmak serbesttir', 'Top oynamak serbesttir', 'Gölgesi herkese yeter'][i % 3], 152, b ? 68 : 58, 182);
      }));
    },
    uv(key) {
      const mural = key.startsWith('mural');
      const i = +key.replace(/\D/g, '');
      const [px, py, w, h] = mural ? [(i % 4) * W, Math.floor(i / 4) * H, W, H] : [...at(i), NW, NH];
      return [(px + 1.5) / CW, 1 - (py + h - 1.5) / CH, (w - 3) / CW, (h - 3) / CH];
    },
    map() {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    },
  };
}
/** A long name goes on two lines, broken where the halves are most alike. */
export function split(name) {
  if (name.length < 16 || !name.includes(' ')) return [name];
  const words = name.split(' ');
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const [a, b] = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const d = Math.abs(a.length - b.length);
    if (!best || d < best[2]) best = [a, b, d];
  }
  return best.slice(0, 2);
}
