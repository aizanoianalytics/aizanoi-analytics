// The journey map: one painted scroll from the lake to the Nile, drawn on a
// canvas behind real buttons. Two compositions, wide and tall.
import { rng } from './sim/noise.js';
import { drawStork, leaf, tulip } from './ornament.js';

export const STOPS = {
  springWide: [
    [0.87, 0.69],
    [0.66, 0.57],
    [0.5, 0.3],
    [0.29, 0.5],
    [0.12, 0.27],
  ],
  springTall: [
    [0.68, 0.88],
    [0.32, 0.7],
    [0.69, 0.5],
    [0.3, 0.31],
    [0.66, 0.12],
  ],
  wide: [
    [0.09, 0.27],
    [0.215, 0.43],
    [0.335, 0.25],
    [0.46, 0.44],
    [0.585, 0.26],
    [0.7, 0.47],
    [0.62, 0.74],
    [0.87, 0.79],
  ],
  tall: [
    [0.24, 0.075],
    [0.68, 0.165],
    [0.27, 0.27],
    [0.7, 0.375],
    [0.28, 0.48],
    [0.68, 0.6],
    [0.3, 0.735],
    [0.66, 0.895],
  ],
};
const REGION = [
  ['#a9c587', '#c5d392', '#e3b3ae', '#8fb48a'],
  ['#6f9f7c', '#8bb488', '#b9a5cc', '#a7b9d0'],
  ['#cfd08a', '#e6c06a', '#d9a0a4', '#a9c587'],
  ['#e7b594', '#dba08f', '#edd3a8', '#c99aa6'],
  ['#f3e6da', '#eed9d3', '#e6cd96', '#f6eee2'],
  ['#a99bc0', '#8fa9b8', '#c6a5b4', '#d9c3b0'],
  ['#b3c78e', '#d9cf9a', '#c8b98a', '#a3bd97'],
  ['#ecc68f', '#e2ac7f', '#dd9d81', '#9cc07e'],
];
const SPRING = [
  ['#e0bd66', '#d0a455', '#c7ab5e', '#e6cb7c'],
  ['#c8705a', '#b85c50', '#d99a74', '#edc894'],
  ['#f3dfc6', '#e8bfae', '#e59bb0', '#cfd08a'],
  ['#8fbf62', '#a6cf6e', '#c9543f', '#e8c04c'],
  ['#9cc873', '#7fb06a', '#e58fa0', '#b7d47a'],
];

function path(c, pts, w, h) {
  c.beginPath();
  c.moveTo(pts[0][0] * w, pts[0][1] * h);
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[Math.min(pts.length - 1, i + 2)],
      k = 0.2;
    c.bezierCurveTo(
      (p1[0] + (p2[0] - p0[0]) * k) * w,
      (p1[1] + (p2[1] - p0[1]) * k) * h,
      (p2[0] - (p3[0] - p1[0]) * k) * w,
      (p2[1] - (p3[1] - p1[1]) * k) * h,
      p2[0] * w,
      p2[1] * h,
    );
  }
}
function mound(c, x, y, r, tall, color) {
  c.beginPath();
  c.moveTo(x - r, y);
  c.bezierCurveTo(x - r * 0.8, y - tall * 1.15, x + r * 0.8, y - tall * 1.15, x + r, y);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.lineWidth = Math.max(1, r * 0.014);
  c.strokeStyle = 'rgba(74,44,58,.55)';
  c.stroke();
}
const cypress = (c, x, y, s, col = '#3f7567') => {
  c.fillStyle = col;
  c.strokeStyle = 'rgba(40,30,45,.6)';
  c.lineWidth = s * 0.05;
  c.beginPath();
  c.moveTo(x, y);
  c.bezierCurveTo(x - s * 0.34, y - s * 0.3, x - s * 0.2, y - s * 0.9, x, y - s * 1.35);
  c.bezierCurveTo(x + s * 0.2, y - s * 0.9, x + s * 0.34, y - s * 0.3, x, y);
  c.fill();
  c.stroke();
};
const bush = (c, x, y, s, col) => {
  c.strokeStyle = '#6b4a3a';
  c.lineWidth = s * 0.12;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x, y - s * 0.5);
  c.stroke();
  c.fillStyle = col;
  c.strokeStyle = 'rgba(40,30,45,.6)';
  c.lineWidth = s * 0.05;
  c.beginPath();
  c.arc(x, y - s * 0.8, s * 0.42, 0, 7);
  c.fill();
  c.stroke();
};
function water(c, w, h, trace) {
  c.save();
  trace(c);
  c.fillStyle = '#2f68a6';
  c.fill();
  c.lineWidth = 7;
  c.strokeStyle = '#7fcfc6';
  c.stroke();
  c.clip();
  c.strokeStyle = 'rgba(214,236,238,.62)';
  c.lineWidth = 1.4;
  const r = Math.max(9, w * 0.011);
  for (let y = 0, k = 0; y < h + r * 2; y += r * 0.62, k++)
    for (let x = (k % 2) * r; x < w + r * 2; x += r * 2)
      for (const q of [1, 0.6, 0.25]) {
        c.beginPath();
        c.arc(x, y, r * q, Math.PI, 0);
        c.stroke();
      }
  c.restore();
  c.save();
  trace(c);
  c.lineWidth = 2;
  c.strokeStyle = 'rgba(30,50,90,.75)';
  c.stroke();
  c.restore();
}

const ICON = [
  (c, s) => {
    c.fillStyle = '#8a5a40';
    c.fillRect(-s * 0.05, -s * 0.1, s * 0.1, s * 0.75);
    c.fillStyle = '#c99e5c';
    c.beginPath();
    c.ellipse(0, -s * 0.08, s * 0.5, s * 0.17, 0, 0, 7);
    c.fill();
    c.stroke();
    c.save();
    c.translate(0, -s * 0.36);
    c.fillStyle = '#fffaf0';
    c.beginPath();
    c.ellipse(0, 0, s * 0.27, s * 0.17, -0.2, 0, 7);
    c.fill();
    c.stroke();
    c.fillStyle = '#26314f';
    c.beginPath();
    c.ellipse(-s * 0.16, s * 0.02, s * 0.17, s * 0.08, -0.35, 0, 7);
    c.fill();
    for (const [k, lw] of [
      ['rgba(60,36,50,.85)', 0.135],
      ['#fffaf0', 0.1],
    ]) {
      c.strokeStyle = k;
      c.lineWidth = s * lw;
      c.beginPath();
      c.moveTo(s * 0.18, -s * 0.05);
      c.quadraticCurveTo(s * 0.3, -s * 0.24, s * 0.22, -s * 0.4);
      c.stroke();
    }
    c.fillStyle = '#d8452e';
    c.beginPath();
    c.moveTo(s * 0.22, -s * 0.46);
    c.lineTo(s * 0.62, -s * 0.34);
    c.lineTo(s * 0.24, -s * 0.35);
    c.fill();
    c.restore();
  },
  (c, s) => {
    mound(c, 0, s * 0.55, s * 0.85, s * 1.15, '#6f9f7c');
    c.beginPath();
    c.moveTo(-s * 0.3, -s * 0.13);
    c.bezierCurveTo(-s * 0.15, -s * 0.36, s * 0.15, -s * 0.36, s * 0.3, -s * 0.13);
    c.lineTo(s * 0.14, -s * 0.02);
    c.lineTo(0, -s * 0.14);
    c.lineTo(-s * 0.14, s * 0.01);
    c.closePath();
    c.fillStyle = '#fffaf0';
    c.fill();
    c.stroke();
    for (const x of [-0.4, -0.12, 0.18, 0.45]) cypress(c, x * s, s * 0.54, s * 0.3);
  },
  (c, s) => {
    c.fillStyle = '#f4ecdd';
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.rect(-s * (0.78 - i * 0.07), s * (0.5 - i * 0.09), s * (1.56 - i * 0.14), s * 0.09);
      c.fill();
      c.stroke();
    }
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.rect(-s * 0.57 + i * s * 0.216, -s * 0.22, s * 0.1, s * 0.54);
      c.fill();
      c.stroke();
    }
    c.beginPath();
    c.rect(-s * 0.64, -s * 0.33, s * 1.28, s * 0.11);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-s * 0.68, -s * 0.33);
    c.lineTo(0, -s * 0.7);
    c.lineTo(s * 0.68, -s * 0.33);
    c.closePath();
    c.fill();
    c.stroke();
  },
  (c, s) => {
    for (const [x, h, w] of [
      [-0.45, 0.8, 0.3],
      [0.42, 0.95, 0.32],
      [0, 1.2, 0.36],
    ]) {
      c.fillStyle = '#e7b594';
      c.beginPath();
      c.moveTo(x * s - w * s * 0.7, s * 0.55);
      c.lineTo(x * s - w * s * 0.24, s * (0.55 - h));
      c.lineTo(x * s + w * s * 0.24, s * (0.55 - h));
      c.lineTo(x * s + w * s * 0.7, s * 0.55);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#8d6a72';
      c.beginPath();
      c.moveTo(x * s - w * s * 0.5, s * (0.57 - h));
      c.lineTo(x * s, s * (0.32 - h));
      c.lineTo(x * s + w * s * 0.5, s * (0.57 - h));
      c.closePath();
      c.fill();
      c.stroke();
    }
  },
  (c, s) => {
    c.fillStyle = '#eadcc0';
    c.beginPath();
    c.rect(-s * 0.72, -s * 0.1, s * 1.44, s * 0.65);
    c.fill();
    c.stroke();
    c.beginPath();
    c.rect(-s * 0.32, -s * 0.5, s * 0.64, s * 1.05);
    c.fill();
    c.stroke();
    c.fillStyle = '#2f9c9a';
    c.beginPath();
    c.moveTo(-s * 0.2, s * 0.55);
    c.lineTo(-s * 0.2, -s * 0.02);
    c.quadraticCurveTo(-s * 0.16, -s * 0.22, 0, -s * 0.34);
    c.quadraticCurveTo(s * 0.16, -s * 0.22, s * 0.2, -s * 0.02);
    c.lineTo(s * 0.2, s * 0.55);
    c.fill();
    c.stroke();
    c.fillStyle = '#4a2f35';
    c.fillRect(-s * 0.1, s * 0.12, s * 0.2, s * 0.43);
  },
  (c, s) => {
    for (const [x, w, h, k] of [
      [-0.42, 0.55, 0.85, '#a99bc0'],
      [0.42, 0.55, 0.95, '#8fa9b8'],
      [0, 0.62, 1.3, '#c6a5b4'],
    ]) {
      c.fillStyle = k;
      c.beginPath();
      c.moveTo((x - w) * s, s * 0.55);
      c.lineTo(x * s, s * (0.55 - h));
      c.lineTo((x + w) * s, s * 0.55);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.moveTo((x - w * 0.27) * s, s * (0.55 - h * 0.73));
      c.lineTo(x * s, s * (0.55 - h));
      c.lineTo((x + w * 0.27) * s, s * (0.55 - h * 0.73));
      c.lineTo(x * s, s * (0.55 - h * 0.63));
      c.closePath();
      c.fill();
      c.stroke();
    }
  },
  (c, s) => {
    c.fillStyle = '#8a5a40';
    c.beginPath();
    c.moveTo(-s * 0.65, s * 0.22);
    c.quadraticCurveTo(0, s * 0.72, s * 0.68, s * 0.18);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#fffaf0';
    c.beginPath();
    c.moveTo(s * 0.06, -s * 0.72);
    c.quadraticCurveTo(s * 0.66, -s * 0.3, s * 0.5, s * 0.12);
    c.lineTo(s * 0.06, s * 0.14);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#d9694f';
    c.beginPath();
    c.moveTo(-s * 0.02, -s * 0.5);
    c.lineTo(-s * 0.5, s * 0.14);
    c.lineTo(-s * 0.02, s * 0.14);
    c.closePath();
    c.fill();
    c.stroke();
  },
  (c, s) => {
    for (const [x, w, h] of [
      [0.36, 0.44, 0.75],
      [-0.14, 0.62, 1.12],
    ]) {
      c.fillStyle = '#efcf98';
      c.beginPath();
      c.moveTo((x - w) * s, s * 0.52);
      c.lineTo(x * s, s * (0.52 - h));
      c.lineTo((x + w) * s, s * 0.52);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#d3a26c';
      c.beginPath();
      c.moveTo((x + w * 0.24) * s, s * 0.52);
      c.lineTo(x * s, s * (0.52 - h));
      c.lineTo((x + w) * s, s * 0.52);
      c.closePath();
      c.fill();
      c.stroke();
    }
  },
];

ICON.push(
  (c, s) => {
    c.fillStyle = '#f2b54a';
    c.beginPath();
    c.arc(s * 0.2, s * 0.02, s * 0.42, 0, 7);
    c.fill();
    c.stroke();
    c.lineWidth *= 3;
    c.beginPath();
    c.moveTo(-s * 0.1, s * 0.62);
    c.quadraticCurveTo(-s * 0.16, s * 0.2, -s * 0.02, -s * 0.12);
    c.moveTo(-s * 0.1, s * 0.2);
    c.lineTo(-s * 0.4, -s * 0.14);
    c.stroke();
    c.lineWidth /= 3;
    c.fillStyle = '#7c9148';
    for (const [x, y, w] of [
      [0.08, -0.22, 0.72],
      [-0.42, -0.14, 0.4],
    ]) {
      c.beginPath();
      c.ellipse(x * s, y * s, w * s, s * 0.17, 0, 0, 7);
      c.fill();
      c.stroke();
    }
    c.fillStyle = '#dcb45c';
    c.fillRect(-s, s * 0.55, s * 2, s * 0.6);
  },
  (c, s) => {
    for (const [x, w, h, k] of [
      [-0.4, 0.5, 0.95, '#b85c50'],
      [0.44, 0.56, 1.1, '#c8705a'],
      [0.02, 0.5, 0.72, '#d98a62'],
    ]) {
      c.fillStyle = k;
      c.beginPath();
      c.moveTo((x - w) * s, s * 0.4);
      for (const [u, v] of [
        [-0.5, 0.62],
        [-0.2, 0.7],
        [0, 1],
        [0.3, 0.74],
        [0.6, 0.6],
      ])
        c.lineTo((x + w * u) * s, s * (0.4 - h * v));
      c.lineTo((x + w) * s, s * 0.4);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.fillStyle = '#2f68a6';
    c.beginPath();
    c.rect(-s, s * 0.36, s * 2, s * 0.8);
    c.fill();
    c.stroke();
  },
  (c, s) => {
    const cols = ['#cf4430', '#f8f3e4', '#f0c25a', '#f8f3e4', '#cf4430'];
    c.save();
    c.beginPath();
    c.moveTo(-s * 0.13, s * 0.36);
    c.bezierCurveTo(-s * 0.3, s * 0.1, -s * 0.62, 0, -s * 0.56, -s * 0.34);
    c.bezierCurveTo(-s * 0.5, -s * 0.86, s * 0.5, -s * 0.86, s * 0.56, -s * 0.34);
    c.bezierCurveTo(s * 0.62, 0, s * 0.3, s * 0.1, s * 0.13, s * 0.36);
    c.closePath();
    c.stroke();
    c.clip();
    cols.forEach((k, i) => {
      c.fillStyle = k;
      c.beginPath();
      c.ellipse(0, -s * 0.2, s * (0.6 - i * 0.125), s * 0.9, 0, 0, 7);
      c.fill();
      c.stroke();
    });
    c.restore();
    c.fillStyle = '#a8713f';
    c.beginPath();
    c.rect(-s * 0.13, s * 0.48, s * 0.26, s * 0.2);
    c.fill();
    c.stroke();
    for (const x of [-0.12, 0.12]) {
      c.beginPath();
      c.moveTo(x * s, s * 0.35);
      c.lineTo(x * s, s * 0.5);
      c.stroke();
    }
  },
  (c, s) => {
    // The tile city: a pointed panel with a tulip.
    c.fillStyle = '#1a4a8f';
    c.beginPath();
    c.moveTo(-s * 0.5, s * 0.6);
    c.lineTo(-s * 0.5, -s * 0.2);
    c.quadraticCurveTo(-s * 0.46, -s * 0.6, 0, -s * 0.86);
    c.quadraticCurveTo(s * 0.46, -s * 0.6, s * 0.5, -s * 0.2);
    c.lineTo(s * 0.5, s * 0.6);
    c.closePath();
    c.fill();
    c.stroke();
    leaf(c, 0, s * 0.5, s * 0.5, -0.5, '#2aa3a3');
    leaf(c, 0, s * 0.5, s * 0.5, Math.PI + 0.5, '#2aa3a3');
    tulip(c, 0, s * 0.36, s * 0.7, 0);
  },
  (c, s) => {
    // Two on one nest.
    for (const k of [-1, 1]) {
      c.save();
      c.translate(k * s * 0.27, s * 0.1);
      c.scale(-k, 1);
      ICON[0](c, s * 0.95);
      c.restore();
    }
  },
);

export function paintIcon(c, size, index, done) {
  c.clearRect(0, 0, size, size);
  c.save();
  c.translate(size / 2, size / 2);
  const r = size * 0.46;
  c.lineJoin = 'round';
  c.fillStyle = done === 'locked' ? '#cfc3b2' : '#fbf3df';
  c.beginPath();
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 6.2832,
      q = r * (1 - 0.055 * Math.abs(Math.sin(a * 6)));
    c.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  c.closePath();
  c.fill();
  c.lineWidth = size * 0.035;
  c.strokeStyle = done === 'locked' ? '#9c8f82' : '#1f57a8';
  c.stroke();
  c.beginPath();
  c.arc(0, 0, r * 0.83, 0, 7);
  c.lineWidth = size * 0.012;
  c.strokeStyle = done === 'locked' ? '#9c8f82' : '#d9a441';
  c.stroke();
  c.beginPath();
  c.arc(0, 0, r * 0.8, 0, 7);
  c.clip();
  c.strokeStyle = 'rgba(60,36,50,.85)';
  c.lineWidth = size * 0.016;
  if (done === 'locked') c.globalAlpha = 0.34;
  ICON[index](c, size * 0.36);
  c.restore();
}

export function paintMap(canvas, w, h, dpr, reachedIndex, tall, spring = false) {
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  const r = rng(41),
    stops = STOPS[spring ? (tall ? 'springTall' : 'springWide') : tall ? 'tall' : 'wide'],
    last = stops.length - 1;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f3dfae');
  g.addColorStop(1, '#efcf98');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const nearest = (x, y) => {
    let b = 0,
      d = 9;
    stops.forEach((p, i) => {
      const q = Math.hypot(p[0] - x, (p[1] - y) * (tall ? h / w : 1));
      if (q < d) {
        d = q;
        b = i;
      }
    });
    return b;
  };
  const rows = tall ? 38 : 23,
    unit = tall ? w * 0.13 : w * 0.058;
  const sea = (k) => {
    k.beginPath();
    if (spring) {
      // The Red Sea, narrow and slantwise between the savanna and Sinai.
      const p = tall
        ? [
            [-0.1, 0.8],
            [0.3, 0.775],
            [0.62, 0.76],
            [1.1, 0.7],
            [1.1, 0.745],
            [0.66, 0.805],
            [0.34, 0.825],
            [-0.1, 0.86],
          ]
        : [
            [0.62, 1.05],
            [0.68, 0.86],
            [0.75, 0.64],
            [0.86, 0.38],
            [0.92, 0.36],
            [0.82, 0.68],
            [0.77, 0.9],
            [0.72, 1.05],
          ];
      p.forEach(([x, y], i) => (i ? k.lineTo(x * w, y * h) : k.moveTo(x * w, y * h)));
    } else if (tall) {
      k.moveTo(w * 0.56, h * 0.68);
      k.bezierCurveTo(w * 0.7, h * 0.66, w * 1.02, h * 0.66, w * 1.1, h * 0.65);
      k.lineTo(w * 1.1, h * 0.83);
      k.bezierCurveTo(w * 0.86, h * 0.85, w * 0.66, h * 0.82, w * 0.55, h * 0.79);
      k.bezierCurveTo(w * 0.42, h * 0.77, w * 0.44, h * 0.7, w * 0.56, h * 0.68);
    } else {
      k.moveTo(-10, h * 0.72);
      k.bezierCurveTo(w * 0.1, h * 0.61, w * 0.22, h * 0.7, w * 0.32, h * 0.66);
      k.bezierCurveTo(w * 0.45, h * 0.62, w * 0.52, h * 0.64, w * 0.585, h * 0.7);
      k.bezierCurveTo(w * 0.66, h * 0.82, w * 0.6, h * 0.92, w * 0.63, h * 1.05);
      k.lineTo(-10, h * 1.05);
    }
    k.closePath();
  };
  const lake = (k) => {
    k.beginPath();
    k.ellipse(
      (stops[spring ? last : 0][0] + (spring ? (tall ? -0.34 : 0.02) : tall ? 0.3 : 0.055)) * w,
      (stops[spring ? last : 0][1] + (spring ? (tall ? 0.015 : -0.17) : tall ? 0.0 : -0.1)) * h,
      tall ? w * 0.16 : w * 0.048,
      tall ? h * 0.018 : h * 0.036,
      -0.1,
      0,
      7,
    );
    k.closePath();
  };
  for (let j = 0; j < rows; j++) {
    const y = ((j + 1.2) / rows) * (h * 1.06);
    const n = Math.ceil(w / unit) + 2;
    for (let i = 0; i < n; i++) {
      const x = (i - 0.5 + (j % 2) * 0.5 + (r() - 0.5) * 0.4) * unit,
        zone = nearest(x / w, (y - unit * 0.4) / h),
        pal = (spring ? SPRING : REGION)[zone],
        col = pal[Math.floor(r() * pal.length)],
        high = spring
          ? [0.42, 1.25, 0.8, 0.62, 0.9][zone]
          : zone === 5
            ? 1.35
            : zone === 1
              ? 1.15
              : zone === 4
                ? 0.35
                : 0.62;
      mound(c, x, y, unit * (0.66 + r() * 0.2), unit * high * (0.95 + r() * 0.5), col);
      const q = r(),
        s = unit * 0.2;
      if (spring) {
        if (zone === 1) continue;
        if (q < 0.36)
          bush(
            c,
            x + (r() - 0.5) * unit * 0.7,
            y - unit * 0.12,
            s * 1.15,
            zone === 0 ? '#7c9148' : r() < 0.6 ? '#f0a0b4' : '#6d9c5e',
          );
        else if (q < 0.48 && zone > 1) cypress(c, x, y - unit * 0.2, s * 1.1);
        continue;
      }
      if (zone === 4) continue;
      if (zone === 7) {
        if (q < 0.14) cypress(c, x, y - unit * 0.3, s, '#7ba35e');
      } else if (q < 0.24) cypress(c, x + (r() - 0.5) * unit * 0.6, y - unit * 0.18, s * 1.15);
      else if (q < 0.42)
        bush(
          c,
          x + (r() - 0.5) * unit * 0.7,
          y - unit * 0.12,
          s * 1.15,
          zone < 3 && r() < 0.5 ? '#e59bb0' : '#6d9c5e',
        );
    }
  }
  water(c, w, h, sea);
  water(c, w, h, lake);
  const nile = (k) => {
    const [x, y] = stops[last];
    k.beginPath();
    k.moveTo((x - 0.05) * w, h * 1.03);
    k.bezierCurveTo(
      (x + 0.03) * w,
      (y + 0.1) * h,
      (x - 0.1) * w,
      (y + 0.04) * h,
      (x + (tall ? 0.2 : 0.055)) * w,
      (y - (tall ? 0.045 : 0.13)) * h,
    );
    k.lineTo((x + (tall ? 0.25 : 0.07)) * w, (y - (tall ? 0.045 : 0.13)) * h);
    k.bezierCurveTo((x - 0.06) * w, (y + 0.05) * h, (x + 0.07) * w, (y + 0.1) * h, (x - 0.01) * w, h * 1.03);
    k.closePath();
  };
  if (!spring) water(c, w, h, nile);
  c.lineCap = 'round';
  path(c, stops, w, h);
  c.lineWidth = 7;
  c.strokeStyle = 'rgba(253,246,226,.9)';
  c.stroke();
  path(c, stops, w, h);
  c.lineWidth = 2.6;
  c.setLineDash([2, 9]);
  c.strokeStyle = '#a8432f';
  c.stroke();
  c.setLineDash([]);
  if (reachedIndex > 0) {
    path(c, stops.slice(0, reachedIndex + 1), w, h);
    c.lineWidth = 3.4;
    c.strokeStyle = '#c93c2c';
    c.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const [x, y] = stops[Math.max(0, Math.min(reachedIndex, last))];
    c.save();
    c.translate(x * w - (tall ? 70 : 64) - Math.abs(i - 3) * 17 * (spring ? -1 : 1), y * h - 30 + (i - 3) * 11);
    if (spring) c.scale(-1, 1);
    drawStork(c, i === 3 ? 13 : 8.5);
    c.restore();
  }
  const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.72);
  v.addColorStop(0, 'rgba(110,60,50,0)');
  v.addColorStop(1, 'rgba(110,60,50,.36)');
  c.fillStyle = v;
  c.fillRect(0, 0, w, h);
  return stops;
}

const palm = (c, x, y, s, lean) => {
  const tx = x + lean * s,
    ty = y - s;
  for (const [style, width] of [
    ['rgba(52,30,44,.85)', 0.1],
    ['#9a6a48', 0.066],
  ]) {
    c.strokeStyle = style;
    c.lineWidth = s * width;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + lean * s * 0.2, y - s * 0.6, tx, ty);
    c.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i - 4) * 0.48,
      ex = tx + Math.cos(a) * s * 0.56,
      ey = ty + Math.sin(a) * s * 0.3 + s * 0.2;
    c.fillStyle = i % 2 ? '#47705a' : '#5d8a62';
    c.strokeStyle = 'rgba(40,30,45,.65)';
    c.lineWidth = Math.max(1, s * 0.012);
    c.beginPath();
    c.moveTo(tx, ty);
    c.quadraticCurveTo(tx + Math.cos(a) * s * 0.34, ty + Math.sin(a) * s * 0.42 - s * 0.05, ex, ey);
    c.quadraticCurveTo(tx + Math.cos(a) * s * 0.26, ty + Math.sin(a) * s * 0.24 + s * 0.05, tx, ty);
    c.fill();
    c.stroke();
  }
};

/** The last page: the whole flock coming down to the Nile at sunset. */
export function paintEnding(c, w, h, flock) {
  const r = rng(8620),
    horizon = h * 0.58,
    u = Math.min(w, h * 1.7);
  c.lineJoin = 'round';
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  for (const [at, colour] of [
    [0, '#5d4a86'],
    [0.38, '#c9617a'],
    [0.72, '#f0905a'],
    [1, '#fdc55c'],
  ])
    sky.addColorStop(at, colour);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    c.fillStyle = `rgba(255,226,160,${0.25 + r() * 0.45})`;
    c.beginPath();
    c.arc(r() * w, r() * r() * horizon * 0.8, 0.8 + r() * 1.8, 0, 7);
    c.fill();
  }
  // The sun, gilded and petalled, half into the river.
  const sx = w * 0.56,
    sr = u * 0.085;
  c.save();
  c.translate(sx, horizon - sr * 0.3);
  c.fillStyle = 'rgba(255,214,120,.4)';
  for (let i = 0; i < 28; i++) {
    c.rotate((Math.PI * 2) / 28);
    c.beginPath();
    c.moveTo(-sr * 0.07, -sr * 1.25);
    c.lineTo(0, -sr * (i % 2 ? 1.62 : 1.95));
    c.lineTo(sr * 0.07, -sr * 1.25);
    c.fill();
  }
  for (const [k, colour] of [
    [1.14, '#e5823c'],
    [1.05, '#ffe6a2'],
    [0.9, '#fff3cf'],
  ]) {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(0, 0, sr * k, 0, 7);
    c.fill();
  }
  c.restore();
  // Desert hills and pyramids on the far bank.
  for (let i = 0; i < 15; i++)
    mound(
      c,
      (i / 14) * w,
      horizon + h * 0.05,
      w * (0.07 + r() * 0.05),
      h * (0.05 + r() * 0.06),
      ['#dd8a68', '#e6a06a', '#c9737a'][i % 3],
    );
  for (const [x, s] of [
    [0.2, 0.17],
    [0.32, 0.12],
    [0.12, 0.09],
  ]) {
    const b = u * s,
      px = x * w,
      py = horizon + h * 0.05;
    for (const [side, colour] of [
      [-1, '#f2c07c'],
      [1, '#b8705c'],
    ]) {
      c.fillStyle = colour;
      c.strokeStyle = 'rgba(74,44,58,.6)';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(px + b * 0.16, py);
      c.lineTo(px, py - b * 1.05);
      c.lineTo(px + side * b * (side > 0 ? 0.8 : 0.86), py);
      c.closePath();
      c.fill();
      c.stroke();
    }
  }
  // Fields down both banks, then the river between them.
  const green = ['#7d9a55', '#a9ad55', '#5f8a5c', '#c9a14e', '#8fa85c'];
  for (let row = 0; row < 7; row++) {
    const y = horizon + h * (0.09 + row * 0.075),
      size = u * (0.07 + row * 0.024);
    for (let x = -size + (row % 2) * size * 0.8, k = row; x < w + size; x += size * 1.55, k++)
      mound(c, x, y, size, size * 0.42, green[(k * 3 + row) % green.length]);
  }
  water(c, w, h, () => {
    c.beginPath();
    c.moveTo(sx - w * 0.035, horizon + h * 0.045);
    c.bezierCurveTo(w * 0.42, h * 0.72, w * 0.72, h * 0.78, w * 0.3, h * 1.04);
    c.lineTo(w * 0.86, h * 1.04);
    c.bezierCurveTo(w * 1.0, h * 0.8, w * 0.62, h * 0.72, sx + w * 0.035, horizon + h * 0.045);
    c.closePath();
  });
  // The sun's road on the water.
  c.fillStyle = 'rgba(255,214,130,.75)';
  for (let i = 0; i < 26; i++) {
    const t = i / 26,
      y = horizon + h * (0.07 + t * 0.34),
      len = w * (0.012 + t * 0.05) * (0.5 + r());
    c.fillRect(sx + (r() - 0.45) * w * 0.05 * (1 + t) + t * w * 0.035 - len / 2, y, len, 1.5 + t * 2.5);
  }
  for (const [x, y, s, lean] of [
    [0.07, 0.99, 0.36, 0.12],
    [0.17, 0.93, 0.24, -0.1],
    [0.94, 0.98, 0.4, -0.16],
    [0.84, 0.82, 0.19, 0.08],
    [0.4, 0.75, 0.12, 0.1],
    [0.73, 0.74, 0.11, -0.08],
  ])
    palm(c, x * w, y * h, s * u * 0.62, lean);
  // Everyone who made it: the leader's wedge in front, the others in wedges behind.
  let left = Math.min(flock, 110);
  const wedges = [
    [0.68, 0.3, 0.058, 19],
    [0.33, 0.14, 0.034, 21],
    [0.9, 0.12, 0.03, 19],
    [0.36, 0.44, 0.026, 17],
    [0.6, 0.1, 0.021, 17],
    [0.98, 0.36, 0.019, 17],
  ];
  const drawn = wedges.map(([x, y, size, most]) => {
    const n = Math.min(left, most);
    left -= n;
    return [x * w, y * h, size * u, n];
  });
  for (const [x, y, size, n] of drawn.reverse())
    for (let i = n - 1; i >= 0; i--) {
      const row = Math.ceil(i / 2),
        side = i % 2 ? 1 : -1;
      c.save();
      c.translate(x - row * size * 0.98, y + side * row * size * 0.34 + Math.sin(i * 2.1 + x) * size * 0.08);
      drawStork(c, size * (1 - row * 0.012));
      c.restore();
    }
}

/** The very last page: the lake in April, the nest on its pole, and everybody home. */
export function paintHome(c, w, h, flock) {
  const r = rng(1108),
    horizon = h * 0.5,
    u = Math.min(w, h * 1.7);
  c.lineJoin = 'round';
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  for (const [at, colour] of [
    [0, '#5fa9c9'],
    [0.55, '#b5dcd2'],
    [1, '#fbe3b8'],
  ])
    sky.addColorStop(at, colour);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  // A rainbow, because it has just rained.
  for (const [i, k] of ['#c2412f', '#e8883a', '#efcb4e', '#5fa85e', '#2f8fa0', '#2f56a8', '#75509a'].entries()) {
    c.beginPath();
    c.arc(w * 0.3, horizon + h * 0.12, u * (0.42 - i * 0.012), Math.PI, 0);
    c.lineWidth = u * 0.0125;
    c.strokeStyle = k;
    c.globalAlpha = 0.5;
    c.stroke();
  }
  c.globalAlpha = 1;
  // Uludağ with the last snow.
  for (const [x, rr, t, k] of [
    [0.76, 0.34, 0.36, '#8fb0a4'],
    [0.98, 0.3, 0.28, '#a7b9d0'],
    [0.5, 0.26, 0.18, '#a9c587'],
    [0.12, 0.3, 0.16, '#b9cf8c'],
  ])
    mound(c, x * w, horizon + h * 0.03, rr * w, t * h, k);
  c.fillStyle = '#fffaf0';
  c.strokeStyle = 'rgba(74,44,58,.4)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(w * 0.66, horizon - h * 0.255);
  c.bezierCurveTo(w * 0.71, horizon - h * 0.31, w * 0.81, horizon - h * 0.31, w * 0.86, horizon - h * 0.255);
  c.lineTo(w * 0.81, horizon - h * 0.225);
  c.lineTo(w * 0.77, horizon - h * 0.262);
  c.lineTo(w * 0.73, horizon - h * 0.222);
  c.lineTo(w * 0.7, horizon - h * 0.25);
  c.closePath();
  c.fill();
  c.stroke();
  for (let i = 0; i < 13; i++)
    mound(c, (i / 12) * w, horizon + h * 0.05, w * (0.06 + r() * 0.04), h * (0.05 + r() * 0.05), SPRING[4][i % 4]);
  // The village on the far shore.
  for (let i = 0; i < 9; i++) {
    const x = w * (0.5 + i * 0.045),
      y = horizon + h * 0.045,
      s = u * 0.026;
    c.strokeStyle = 'rgba(60,36,50,.8)';
    c.fillStyle = ['#fbf0dc', '#efd3b0', '#e7b9a4'][i % 3];
    c.fillRect(x, y - s, s * 1.3, s);
    c.strokeRect(x, y - s, s * 1.3, s);
    c.fillStyle = '#c65b40';
    c.beginPath();
    c.moveTo(x - s * 0.2, y - s);
    c.lineTo(x + s * 0.65, y - s * 1.7);
    c.lineTo(x + s * 1.5, y - s);
    c.closePath();
    c.fill();
    c.stroke();
  }
  water(c, w, h, () => {
    c.beginPath();
    c.moveTo(-10, horizon + h * 0.07);
    c.bezierCurveTo(w * 0.3, horizon + h * 0.03, w * 0.7, horizon + h * 0.05, w + 10, horizon + h * 0.06);
    c.lineTo(w + 10, h * 0.93);
    c.bezierCurveTo(w * 0.7, h * 0.86, w * 0.4, h * 0.98, -10, h * 0.9);
    c.closePath();
  });
  // The fisherman, and the friend who rides with him every spring.
  const bx = w * 0.36,
    by = h * 0.77,
    s = u * 0.085;
  c.lineWidth = 2;
  c.strokeStyle = 'rgba(52,30,44,.9)';
  c.fillStyle = '#2f7f8a';
  c.beginPath();
  c.moveTo(bx - s * 1.7, by - s * 0.12);
  c.quadraticCurveTo(bx, by + s * 0.85, bx + s * 1.7, by - s * 0.2);
  c.quadraticCurveTo(bx, by + s * 0.22, bx - s * 1.7, by - s * 0.12);
  c.fill();
  c.stroke();
  c.fillStyle = '#3f5f8a';
  c.beginPath();
  c.moveTo(bx - s * 0.95, by + s * 0.12);
  c.quadraticCurveTo(bx - s * 0.9, by - s * 0.7, bx - s * 0.62, by - s * 0.72);
  c.quadraticCurveTo(bx - s * 0.3, by - s * 0.7, bx - s * 0.25, by + s * 0.14);
  c.fill();
  c.stroke();
  c.lineWidth = s * 0.14;
  c.strokeStyle = '#3f5f8a';
  c.beginPath();
  c.moveTo(bx - s * 0.45, by - s * 0.55);
  c.lineTo(bx - s * 0.1, by - s * 1.05);
  c.stroke();
  c.lineWidth = 2;
  c.strokeStyle = 'rgba(52,30,44,.9)';
  c.fillStyle = '#e6b48c';
  c.beginPath();
  c.arc(bx - s * 0.62, by - s * 0.92, s * 0.2, 0, 7);
  c.fill();
  c.stroke();
  c.fillStyle = '#7a3a34';
  c.beginPath();
  c.ellipse(bx - s * 0.62, by - s * 1.08, s * 0.27, s * 0.12, -0.1, 0, 7);
  c.fill();
  c.stroke();
  c.save();
  c.translate(bx + s * 0.95, by - s * 0.12);
  c.lineWidth = s * 0.03;
  ICON[0](c, s * 0.85);
  c.restore();
  // Near bank, reeds, and the nest.
  for (let i = 0; i < 11; i++)
    mound(c, (i / 10) * w, h * 1.03, w * 0.08, h * (0.1 + r() * 0.05), SPRING[3][[0, 1, 3, 1][i % 4]]);
  c.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = r() * w,
      y = h * (0.94 + r() * 0.06),
      t = h * (0.06 + r() * 0.09);
    c.strokeStyle = i % 3 ? '#5f8f5c' : '#8fb062';
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 4, y - t * 0.6, x + (r() - 0.4) * 22, y - t);
    c.stroke();
    if (i % 4 === 0) {
      c.fillStyle = '#c9402f';
      c.beginPath();
      c.arc(x + 9, y - t * 0.5, 4.2, 0, 7);
      c.fill();
    }
  }
  const nx = w * 0.82,
    ny = h * 0.42,
    n = u * 0.16;
  c.fillStyle = '#8a5a40';
  c.strokeStyle = 'rgba(52,30,44,.9)';
  c.lineWidth = 2;
  c.fillRect(nx - n * 0.05, ny, n * 0.1, h);
  c.strokeRect(nx - n * 0.05, ny, n * 0.1, h);
  c.fillStyle = '#c99e5c';
  c.beginPath();
  c.ellipse(nx, ny, n * 0.62, n * 0.2, 0, 0, 7);
  c.fill();
  c.stroke();
  for (const k of [-1, 1]) {
    c.save();
    c.translate(nx + k * n * 0.24, ny + n * 0.02);
    c.scale(-k, 1);
    c.lineWidth = n * 0.02;
    c.beginPath();
    c.rect(-n, -n * 1.5, n * 2, n * 1.44);
    c.clip();
    ICON[0](c, n * 0.95);
    c.restore();
  }
  // The rest of the flock coming in over the hill.
  for (let i = 0; i < Math.min(flock, 60); i++) {
    const row = Math.ceil((i % 15) / 2),
      side = i % 2 ? 1 : -1,
      g = Math.floor(i / 15),
      size = u * (0.034 - g * 0.006);
    c.save();
    c.translate(
      w * [0.52, 0.2, 0.42, 0.08][g] - row * size * 1.05,
      h * [0.2, 0.13, 0.08, 0.3][g] + side * row * size * 0.36,
    );
    drawStork(c, size);
    c.restore();
  }
}
