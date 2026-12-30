/** What the platforms tell the passenger: the next trains, kept up to date, and the map of the lines. */
import * as THREE from '../../vendor/three.module.min.js';
import { propMaterial } from '../../gfx/props.js';
import { CENTRE, M1, M2 } from '../../data/bursaray.js';

const FONT = 'Arial, sans-serif';
const [M1_RED, M2_GREEN, INK] = ['#d2582a', '#1b8a7d', '#20302f'];

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, x: c.getContext('2d') };
};
const lit = (key, map, glow) => propMaterial({ key, map, fs: { emissivemap_fragment: `totalEmissiveRadiance += diffuseColor.rgb * ${glow};` } });

/* ---------------------------------------------------------------- departures */

const [BW, BH] = [640, 200];
let board = null;

/** One sheet for every station: only the one the player stands at can be read. */
export function departuresMaterial() {
  board = { ...canvas(BW, BH), shown: '' };
  showDepartures({ name: 'BursaRay', time: '', rows: [] });
  return lit('lm-departures', board.map, '(.55 + uLamp.x * .5)');
}

/** `rows` are [line, destination, time]. */
export function showDepartures({ name, time, rows }) {
  const text = JSON.stringify([name, time, rows]);
  if (!board?.x || board.shown === text) return;
  board.shown = text;
  const { x, map } = board;
  x.fillStyle = '#0b0d0e';
  x.fillRect(0, 0, BW, BH);
  x.fillStyle = '#17504b';
  x.fillRect(0, 0, BW, 40);
  x.textBaseline = 'middle';
  const put = (s, at, y, color, size, align = 'left', max = 400) => {
    x.fillStyle = color;
    x.textAlign = align;
    x.font = `bold ${size}px ${FONT}`;
    x.fillText(s, at, y, max);
  };
  put(name, 14, 21, '#f2f6f5', 25);
  put(time, BW - 14, 21, '#f2f6f5', 25, 'right');
  rows.forEach(([line, to, when], i) => {
    const y = 61 + i * 39;
    put(line, 14, y, line === 'M1' ? '#ff8a4f' : '#5fe0b8', 29);
    put(to, 78, y, '#ffb038', 29, 'left', 390);
    put(when, BW - 14, y, '#ffb038', 29, 'right', 160);
  });
  map.needsUpdate = true;
}

/* ---------------------------------------------------------------- line map */

const [RW, RH] = [640, 1120];
const [TOP, ROW, XM2, XM1] = [118, 30, 344, 34];
const JOIN = M2.indexOf(CENTRE[0]);
const rowOf = (name) => (M2.includes(name) ? M2.indexOf(name) : JOIN - M1.length + M1.indexOf(name));

/** Where a station lies on the map, from the middle, in parts of its width and height. */
export const onLineMap = (name) => [(M2.includes(name) ? XM2 : XM1) / RW - 0.5, 0.5 - (TOP + rowOf(name) * ROW) / RH];

export function lineMapMaterial() {
  const { map, x } = canvas(RW, RH);
  if (x) drawLines(x);
  return lit('lm-lines', map, '(.05 + uLamp.x * .45)');
}

function drawLines(x) {
  const y = (row) => TOP + row * ROW;
  const put = (s, at, down, color, font, max) => {
    x.fillStyle = color;
    x.font = `${font} ${FONT}`;
    x.fillText(s, at, down, max);
  };
  x.fillStyle = '#f5f7f6';
  x.fillRect(0, 0, RW, RH);
  x.fillStyle = M2_GREEN;
  x.fillRect(0, 0, RW, 78);
  x.textBaseline = 'middle';
  x.textAlign = 'left';
  put('BursaRay', 22, 41, '#ffffff', 'bold 40px');
  put('Hat Haritası', 460, 42, '#ffffff', 'bold 24px', 160);

  const line = (color, ...pts) => {
    x.strokeStyle = color;
    x.lineWidth = 9;
    x.lineJoin = x.lineCap = 'round';
    x.beginPath();
    pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
    x.stroke();
  };
  const end = JOIN + CENTRE.length - 1;
  line(M1_RED, [XM1, y(rowOf(M1[0]))], [XM1, y(JOIN - 1) + 12], [XM1 + 26, y(JOIN)], [XM2 - 9, y(JOIN)], [XM2 - 9, y(end)]);
  line(M2_GREEN, [XM2, y(0)], [XM2, y(M2.length - 1)]);

  const strong = [M1[0], M2[0], M2[M2.length - 1], CENTRE[0], CENTRE[CENTRE.length - 1]];
  const stop = (name, at) => {
    const down = y(rowOf(name));
    x.fillStyle = '#ffffff';
    x.strokeStyle = INK;
    x.lineWidth = 3;
    x.beginPath();
    if (CENTRE.includes(name)) x.ellipse(at - 4.5, down, 13, 8, 0, 0, Math.PI * 2);
    else x.arc(at, down, 7.5, 0, Math.PI * 2);
    x.fill();
    x.stroke();
    put(name, at + 20, down + 1, INK, strong.includes(name) ? 'bold 19px' : '19px', at === XM1 ? 262 : RW - at - 30);
  };
  for (const name of M2) stop(name, XM2);
  for (const name of M1) stop(name, XM1);

  // Key to the colours, in the free corner below the M1.
  [['M1', M1_RED, 'Geçit / Balat', 'Arabayatağı'], ['M2', M2_GREEN, 'Uludağ Üniversitesi', 'Kestel']].forEach(([name, color, a, b], i) => {
    const top = 620 + i * 84;
    x.fillStyle = color;
    x.fillRect(24, top, 58, 58);
    put(name, 31, top + 31, '#ffffff', 'bold 30px');
    put(a, 94, top + 16, INK, '20px', 210);
    put(b, 94, top + 43, INK, '20px', 210);
  });
  x.fillStyle = '#c3372c';
  x.beginPath();
  x.arc(38, 806, 11, 0, Math.PI * 2);
  x.fill();
  put('Buradasınız', 60, 807, INK, '20px');
}
