/** One picture with all number plates, liveries and destination boards. */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';

const W = 2048;
/** Plates in the picture: ten of the taxis, six of the police, the many, and the free ones for texts somebody asks for. */
export const PLATES = 128;
const TAXI = 10;
const FIRST = 16;
const FREE = 16;
const MANY = PLATES - FREE - FIRST;
/** cell rectangles in pixels: livery 512×256, plate 256×64, board 512×64 */
export const liveryCell = (i) => [(i % 4) * 512, Math.floor(i / 4) * 256, 512, 256];
export const plateCell = (i) => [(i % 8) * 256, 768 + Math.floor(i / 8) * 64, 256, 64];
/** The plate of a car parked at (x, z): equal ones are at least 35 m apart. The same sum stands in the vertex shader. */
export const parkedPlate = (x, z) => FIRST + ((((Math.floor(x / 3.5) + 10 * Math.floor(z / 3.5)) % MANY) + MANY) % MANY);
export const parkedPlateGlsl = `${FIRST}. + mod(floor(q.x / 3.5) + 10. * floor(q.y / 3.5), ${MANY}.)`;
export const boardCell = (i) => [(i % 4) * 512, 1792 + Math.floor(i / 4) * 64, 512, 64];
export const LIVERY = { none: 0, police: 1, taxi: 2, minibus: 3, ambulance: 4, cargo: 5, bread: 6, water: 7, school: 8, driving: 9 };
/** 4–7 are the four BursaRay directions, in the order of world.tracks. */
export const BOARDS = ['B8 ATAEVLER', '95 KENT MEYDANI', 'ATAEVLER – SANTRAL', 'BEŞEVLER – HEYKEL', 'M2 KESTEL', 'M2 ÜNİVERSİTE', 'M1 ARABAYATAĞI', 'M1 GEÇİT / BALAT', 'FSM – ÇEKİRGE', 'KÜÇÜK SANAYİ', 'GÖREVLİ', '112', 'TAKSİ', 'POLİS', '', 'EMEK'];

const letters = 'ABCDEFGHJKLMNPRSTUVYZ';
export function randomPlate(r = Math.random, city = '16') {
  const L = (n) => Array.from({ length: n }, () => letters[Math.floor(r() * letters.length)]).join('');
  const D = (n) => String(Math.floor(r() * 0.9 * 10 ** n) + 10 ** (n - 1));
  const k = r();
  const c = r() < 0.86 ? city : ['34', '10', '43', '77', '41', '06', '35', '26'][Math.floor(r() * 8)];
  if (k < 0.45) return `${c} ${L(2)} ${D(3)}`;
  if (k < 0.62) return `${c} ${L(1)} ${D(4)}`;
  if (k < 0.8) return `${c} ${L(3)} ${D(2)}`;
  return `${c} ${L(3)} ${D(3)}`;
}

export class Signs {
  constructor() {
    this.canvas = new OffscreenCanvas(W, W);
    const x = (this.x = this.canvas.getContext('2d'));
    const r = seeded(1612);
    /** text of every plate cell; the last few are for plates somebody asked for */
    this.text = [];
    for (let i = 0; i < PLATES; i++) this.drawPlate(i, i < TAXI ? `16 T ${String(1040 + Math.floor(r() * 900) + i)}` : i < FIRST ? `16 A ${10000 + Math.floor(r() * 89999)}` : randomPlate(r));
    this.free = Array.from({ length: FREE }, (_, i) => PLATES - 1 - i);
    this.users = new Map();
    for (let i = 0; i < 12; i++) this.livery(x, i);
    BOARDS.forEach((t, i) => this.board(i, t));
    const t = (this.texture = new THREE.CanvasTexture(this.canvas));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.flipY = false;
  }

  drawPlate(i, text) {
    const x = this.x;
    const [px, py, w, h] = plateCell(i);
    const police = /^16 A \d{5}$/.test(text);
    this.text[i] = text;
    x.save();
    x.translate(px, py);
    x.beginPath();
    x.rect(0, 0, w, h);
    x.clip();
    x.fillStyle = police ? '#173a8c' : '#f1f1ec';
    x.fillRect(0, 0, w, h);
    x.strokeStyle = police ? '#fff' : '#1a1a1a';
    x.lineWidth = 4;
    x.strokeRect(3, 3, w - 6, h - 6);
    x.fillStyle = '#1b3f94';
    x.fillRect(5, 5, 26, h - 10);
    x.fillStyle = '#fff';
    x.font = '700 17px Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    x.fillText('TR', 18, h - 11);
    x.fillStyle = police ? '#fff' : '#121212';
    x.font = '700 47px "Arial Narrow", Arial, sans-serif';
    x.textBaseline = 'middle';
    x.fillText(text, 142, h / 2 + 3, 208);
    x.restore();
  }

  /** Cell of a plate text; a new text takes one of the free cells. */
  claim(text, owner) {
    const at = this.text.indexOf(text);
    if (at >= 0) return at;
    let i = this.free.pop();
    if (i === undefined) {
      // All in use: take the one whose car is gone, or the oldest.
      const list = [...this.users];
      i = (list.find(([, v]) => v.gone) ?? list[0])[0];
    }
    this.users.delete(i);
    this.users.set(i, owner);
    this.drawPlate(i, text);
    this.texture.needsUpdate = true;
    return i;
  }
  random(r = Math.random()) {
    return FIRST + Math.floor(r * MANY);
  }
  taxi(r = Math.random()) {
    return Math.floor(r * TAXI);
  }
  police(r = Math.random()) {
    return TAXI + Math.floor(r * (FIRST - TAXI));
  }

  board(i, text) {
    const x = this.x;
    const [px, py, w, h] = boardCell(i);
    x.fillStyle = '#0b0b0c';
    x.fillRect(px, py, w, h);
    x.fillStyle = '#ffb526';
    x.font = '700 44px "Arial Narrow", Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, px + w / 2, py + h / 2 + 3, w - 24);
    // Dots of the light board
    x.fillStyle = 'rgba(0,0,0,.35)';
    for (let k = 0; k < w; k += 5) x.fillRect(px + k, py, 1.6, h);
    for (let k = 0; k < h; k += 5) x.fillRect(px, py + k, w, 1.6);
  }

  livery(x, i) {
    const [px, py, w, h] = liveryCell(i);
    const band = (color, y, t) => {
      x.fillStyle = color;
      x.fillRect(0, y, w, t);
    };
    const text = (s, tx, ty, size, color, font = 'Arial', align = 'center', max = 480) => {
      x.fillStyle = color;
      x.font = `700 ${size}px ${font}, Arial, sans-serif`;
      x.textAlign = align;
      x.textBaseline = 'middle';
      x.fillText(s, tx, ty, max);
    };
    x.save();
    x.translate(px, py);
    x.beginPath();
    x.rect(0, 0, w, h);
    x.clip();
    // The side of a car shows roughly the lower 72 % of the cell.
    switch (i) {
      case LIVERY.police:
        band('#123a8f', 150, 52);
        band('#c8202a', 206, 8);
        text('POLİS', 256, 177, 50, '#fff');
        text('155', 440, 112, 40, '#123a8f');
        break;
      case LIVERY.taxi:
        x.fillStyle = '#111';
        for (let k = 0; k < 32; k++) x.fillRect(k * 16, k % 2 ? 150 : 158, 16, 8);
        text('TAKSİ', 140, 200, 40, '#111');
        text('ATAEVLER TAKSİ 452 16 16', 350, 200, 24, '#111', 'Arial', 'center', 260);
        break;
      case LIVERY.minibus:
        text('ATAEVLER · BEŞEVLER · SANTRAL GARAJ', 256, 120, 30, '#c0141c', '"Arial Narrow"');
        x.strokeStyle = '#c0141c';
        x.lineWidth = 6;
        x.beginPath();
        x.arc(256, 182, 30, 0, 7);
        x.stroke();
        text('17', 256, 184, 34, '#c0141c');
        break;
      case LIVERY.ambulance:
        text('AMBULANS', 196, 118, 62, '#d5202a', 'Arial', 'center', 340);
        text('112', 440, 196, 84, '#d5202a');
        text('ACİL SAĞLIK HİZMETLERİ', 196, 186, 27, '#1b4fa0', 'Arial', 'center', 340);
        // The six-armed star of the emergency services
        x.save();
        x.translate(440, 106);
        x.fillStyle = '#1b4fa0';
        for (let k = 0; k < 3; k++) {
          x.rotate(Math.PI / 3);
          x.fillRect(-13, -42, 26, 84);
        }
        x.fillStyle = '#fff';
        x.fillRect(-2.5, -30, 5, 60);
        x.beginPath();
        x.arc(0, -8, 9, 0, 7);
        x.lineWidth = 4;
        x.strokeStyle = '#fff';
        x.stroke();
        x.restore();
        break;
      case LIVERY.cargo:
        text('CİVCİV', 256, 96, 70, '#e07b13', 'Verdana');
        text('KARGO & NAKLİYAT', 256, 152, 30, '#33414f');
        text('0224 052 40 16', 256, 198, 30, '#33414f');
        break;
      case LIVERY.bread:
        text('Başak', 256, 96, 74, '#8a4a16', 'Georgia');
        text('EKMEK VE UNLU MAMÜLLER', 256, 156, 28, '#8a4a16');
        band('#d9a441', 196, 10);
        break;
      case LIVERY.water:
        text('UluPınar', 256, 96, 74, '#1c6fb5', 'Georgia');
        text('DOĞAL KAYNAK SUYU', 256, 156, 30, '#1c6fb5');
        band('#58b4e6', 196, 14);
        break;
      case LIVERY.school:
        text('OKUL TAŞITI', 256, 140, 60, '#111');
        break;
      case LIVERY.driving:
        band('#c0141c', 110, 40);
        text('SÜRÜCÜ KURSU', 256, 131, 32, '#fff');
        text('NİLÜFER', 256, 185, 44, '#c0141c');
        break;
      default:
    }
    x.restore();
  }
}
export const signs = () => (G.signs ??= new Signs());
