// Çini ornament drawn with Canvas 2D. The same painter makes the collectible
// tiles, the wall panel in the menu and the page borders.
const INK = '#1c3f7c',
  COBALT = '#1f57a8',
  TURQ = '#2aa3a3',
  CORAL = '#cf4430',
  WHITE = '#f8f3e4',
  GREEN = '#3f8f6d',
  GOLD = '#d9a441';

function leaf(c, x, y, len, a, fill, bend = 0.35) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(len * 0.25, -len * bend, len * 0.75, -len * bend * 0.8, len, 0);
  c.bezierCurveTo(len * 0.7, len * bend * 0.35, len * 0.3, len * bend * 0.4, 0, 0);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = len * 0.045;
  c.strokeStyle = INK;
  c.stroke();
  c.beginPath();
  c.moveTo(len * 0.08, -len * 0.02);
  c.quadraticCurveTo(len * 0.5, -len * bend * 0.42, len * 0.86, -len * 0.02);
  c.lineWidth = len * 0.03;
  c.strokeStyle = WHITE;
  c.stroke();
  c.restore();
}
function tulip(c, x, y, s, a, fill = CORAL) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.lineWidth = s * 0.05;
  c.strokeStyle = INK;
  for (const k of [-1, 1]) {
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(k * s * 0.55, -s * 0.1, k * s * 0.5, -s * 0.62, k * s * 0.34, -s * 1.05);
    c.bezierCurveTo(k * s * 0.12, -s * 0.8, 0, -s * 0.5, 0, 0);
    c.fillStyle = fill;
    c.fill();
    c.stroke();
  }
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(-s * 0.26, -s * 0.4, -s * 0.12, -s * 0.9, 0, -s * 1.16);
  c.bezierCurveTo(s * 0.12, -s * 0.9, s * 0.26, -s * 0.4, 0, 0);
  c.fillStyle = WHITE;
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(0, -s * 0.5, s * 0.06, 0, 7);
  c.arc(0, -s * 0.72, s * 0.045, 0, 7);
  c.fillStyle = fill;
  c.fill();
  c.restore();
}
function rosette(c, x, y, r, petals, fill, core = CORAL) {
  c.save();
  c.translate(x, y);
  c.lineWidth = r * 0.05;
  c.strokeStyle = INK;
  for (let i = 0; i < petals; i++) {
    c.save();
    c.rotate((i / petals) * Math.PI * 2);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-r * 0.42, -r * 0.4, -r * 0.34, -r * 0.94, 0, -r);
    c.bezierCurveTo(r * 0.34, -r * 0.94, r * 0.42, -r * 0.4, 0, 0);
    c.fillStyle = fill;
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(0, -r * 0.35);
    c.lineTo(0, -r * 0.78);
    c.strokeStyle = WHITE;
    c.stroke();
    c.restore();
    c.strokeStyle = INK;
  }
  c.beginPath();
  c.arc(0, 0, r * 0.34, 0, 7);
  c.fillStyle = WHITE;
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(0, 0, r * 0.2, 0, 7);
  c.fillStyle = core;
  c.fill();
  c.restore();
}
function carnation(c, x, y, s, a) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.lineWidth = s * 0.045;
  c.strokeStyle = INK;
  for (let i = -3; i <= 3; i++) {
    c.save();
    c.rotate(i * 0.36);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-s * 0.2, -s * 0.82);
    c.lineTo(-s * 0.1, -s * 0.74);
    c.lineTo(0, -s * 0.9);
    c.lineTo(s * 0.1, -s * 0.74);
    c.lineTo(s * 0.2, -s * 0.82);
    c.closePath();
    c.fillStyle = i % 2 ? CORAL : '#e0664d';
    c.fill();
    c.stroke();
    c.restore();
  }
  c.beginPath();
  c.moveTo(-s * 0.14, 0);
  c.quadraticCurveTo(0, -s * 0.44, s * 0.14, 0);
  c.quadraticCurveTo(0, s * 0.2, -s * 0.14, 0);
  c.fillStyle = GREEN;
  c.fill();
  c.stroke();
  c.restore();
}
function stem(c, pts, w) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  c.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
  c.lineWidth = w;
  c.strokeStyle = GREEN;
  c.stroke();
}

/** One tile of the 6×4 autumn panel, or from 24 on of the 5×3 spring one, which
 * is white on cobalt. Neighbours line up: vines cross at edge middles. */
export function paintTile(c, size, index) {
  const s = size,
    h = s / 2,
    april = index >= 24,
    at = april ? index - 24 : index,
    col = at % (april ? 5 : 6),
    row = Math.floor(at / (april ? 5 : 6)),
    vine = april ? '#8fd6cf' : COBALT,
    variant = (col + row * 2) % 4;
  c.save();
  c.clearRect(0, 0, s, s);
  c.fillStyle = april ? '#1a4a8f' : WHITE;
  c.fillRect(0, 0, s, s);
  const g = c.createRadialGradient(h, h, s * 0.1, h, h, s * 0.75);
  g.addColorStop(0, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(170,196,206,.32)');
  c.globalAlpha = april ? 0.18 : 1;
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  c.globalAlpha = 1;
  c.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(h, h);
    c.rotate((i * Math.PI) / 2);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(s * 0.12, -s * 0.2, -s * 0.12, -s * 0.36, 0, -h);
    c.lineWidth = s * 0.022;
    c.strokeStyle = vine;
    c.stroke();
    leaf(c, s * 0.01, -s * 0.36, s * 0.2, -0.5, april ? '#e8f0e0' : TURQ);
    leaf(c, -s * 0.01, -s * 0.4, s * 0.16, Math.PI + 0.45, april ? TURQ : COBALT);
    c.restore();
  }
  for (const [x, y] of [
    [0, 0],
    [s, 0],
    [0, s],
    [s, s],
  ]) {
    c.beginPath();
    c.arc(x, y, s * 0.2, 0, 7);
    c.fillStyle = april ? CORAL : COBALT;
    c.fill();
    c.lineWidth = s * 0.014;
    c.strokeStyle = INK;
    c.stroke();
    c.beginPath();
    c.arc(x, y, s * 0.13, 0, 7);
    c.strokeStyle = WHITE;
    c.lineWidth = s * 0.02;
    c.stroke();
    c.beginPath();
    c.arc(x, y, s * 0.06, 0, 7);
    c.fillStyle = GOLD;
    c.fill();
  }
  if (variant === 0) {
    rosette(c, h, h, s * 0.27, 8, april ? WHITE : COBALT);
    for (let i = 0; i < 4; i++)
      tulip(
        c,
        h + Math.cos(i * 1.5708 + 0.785) * s * 0.2,
        h + Math.sin(i * 1.5708 + 0.785) * s * 0.2,
        s * 0.15,
        i * 1.5708 + 0.785 + 1.5708,
      );
  }
  if (variant === 1) {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.5708 + 0.785;
      tulip(c, h + Math.cos(a) * s * 0.07, h + Math.sin(a) * s * 0.07, s * 0.25, a + 1.5708, i % 2 ? CORAL : TURQ);
    }
    rosette(c, h, h, s * 0.12, 6, GOLD);
  }
  if (variant === 2) {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.5708 + 0.785;
      carnation(c, h + Math.cos(a) * s * 0.06, h + Math.sin(a) * s * 0.06, s * 0.3, a + 1.5708);
    }
    c.beginPath();
    c.arc(h, h, s * 0.075, 0, 7);
    c.fillStyle = COBALT;
    c.fill();
  }
  if (variant === 3) {
    rosette(c, h, h, s * 0.3, 12, TURQ);
    rosette(c, h, h, s * 0.17, 8, CORAL, GOLD);
  }
  if (index === 8 || index === 15) {
    // two hidden storks in the wall
    c.fillStyle = WHITE;
    c.beginPath();
    c.arc(h, h, s * 0.29, 0, 7);
    c.fill();
    c.lineWidth = s * 0.02;
    c.strokeStyle = COBALT;
    c.stroke();
    c.save();
    c.translate(h, h);
    if (index === 15) c.scale(-1, 1);
    drawStork(c, s * 0.23);
    c.restore();
  }
  if (at === 7 && april) {
    // The middle of spring: sunrise, and the first one back.
    c.fillStyle = WHITE;
    c.beginPath();
    c.arc(h, h, s * 0.36, 0, 7);
    c.fill();
    c.lineWidth = s * 0.02;
    c.strokeStyle = GOLD;
    c.stroke();
    c.fillStyle = GOLD;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1 + i / 8),
        q = s * 0.3;
      c.beginPath();
      c.moveTo(h + Math.cos(a - 0.1) * s * 0.2, h + s * 0.15 + Math.sin(a - 0.1) * s * 0.2);
      c.lineTo(h + Math.cos(a) * q, h + s * 0.15 + Math.sin(a) * q);
      c.lineTo(h + Math.cos(a + 0.1) * s * 0.2, h + s * 0.15 + Math.sin(a + 0.1) * s * 0.2);
      c.fill();
    }
    c.fillStyle = CORAL;
    c.beginPath();
    c.arc(h, h + s * 0.15, s * 0.16, Math.PI, 0);
    c.fill();
    c.save();
    c.translate(h, h + s * 0.02);
    drawStork(c, s * 0.24);
    c.restore();
  }
  c.strokeStyle = 'rgba(28,63,124,.35)';
  c.lineWidth = s * 0.012;
  c.strokeRect(0, 0, s, s);
  c.restore();
}

/** Flying stork from the side, unit size, facing right. */
export function drawStork(c, s) {
  c.save();
  c.scale(s, s);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.strokeStyle = INK;
  c.lineWidth = 0.035;
  c.beginPath();
  c.moveTo(-0.45, 0.06);
  c.lineTo(-1.08, 0.2);
  c.strokeStyle = CORAL;
  c.lineWidth = 0.055;
  c.stroke();
  c.strokeStyle = INK;
  c.lineWidth = 0.03;
  c.beginPath();
  c.moveTo(-0.58, 0.02);
  c.bezierCurveTo(-0.3, -0.16, 0.1, -0.16, 0.36, -0.05);
  c.bezierCurveTo(0.55, 0, 0.66, -0.06, 0.8, -0.08);
  c.bezierCurveTo(0.86, -0.02, 0.8, 0.04, 0.72, 0.04);
  c.bezierCurveTo(0.52, 0.07, 0.42, 0.1, 0.3, 0.13);
  c.bezierCurveTo(0, 0.22, -0.32, 0.14, -0.58, 0.02);
  c.fillStyle = '#fffaf0';
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(0.8, -0.07);
  c.lineTo(1.14, 0.01);
  c.lineTo(0.79, 0.02);
  c.closePath();
  c.fillStyle = CORAL;
  c.fill();
  c.beginPath();
  c.moveTo(0.2, -0.08);
  c.bezierCurveTo(0.18, -0.4, -0.02, -0.78, -0.42, -1.04);
  c.lineTo(-0.36, -0.86);
  c.lineTo(-0.56, -0.92);
  c.lineTo(-0.44, -0.74);
  c.lineTo(-0.62, -0.74);
  c.lineTo(-0.44, -0.56);
  c.bezierCurveTo(-0.44, -0.36, -0.34, -0.16, -0.2, -0.06);
  c.closePath();
  c.fillStyle = '#26314f';
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(0.2, -0.08);
  c.bezierCurveTo(0.18, -0.38, 0.02, -0.66, -0.2, -0.86);
  c.bezierCurveTo(-0.14, -0.5, -0.1, -0.24, -0.06, -0.08);
  c.closePath();
  c.fillStyle = '#fffaf0';
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(0.74, -0.035, 0.018, 0, 7);
  c.fillStyle = INK;
  c.fill();
  c.restore();
}

/** Border strip: a running vine with tulips and rosettes, tiling every `h * 4`. */
export function paintBorder(c, w, h, ground = '#173f7d') {
  c.fillStyle = ground;
  c.fillRect(0, 0, w, h);
  c.fillStyle = GOLD;
  c.fillRect(0, 0, w, h * 0.05);
  c.fillRect(0, h * 0.95, w, h * 0.05);
  const step = h * 2;
  c.lineCap = 'round';
  for (let x = -step; x < w + step; x += step) {
    c.beginPath();
    c.moveTo(x, h * 0.5);
    c.bezierCurveTo(x + step * 0.25, h * 0.02, x + step * 0.25, h * 0.02, x + step * 0.5, h * 0.5);
    c.bezierCurveTo(x + step * 0.75, h * 0.98, x + step * 0.75, h * 0.98, x + step, h * 0.5);
    c.strokeStyle = '#6fc3bd';
    c.lineWidth = h * 0.045;
    c.stroke();
    rosette(c, x + step * 0.25, h * 0.6, h * 0.24, 8, '#f2ead6');
    tulip(c, x + step * 0.75, h * 0.62, h * 0.34, 0.12);
    leaf(c, x + step * 0.5, h * 0.5, h * 0.36, -0.8, TURQ);
    leaf(c, x + step * 0.02, h * 0.5, h * 0.36, 0.85, TURQ);
  }
}
export { rosette, tulip, leaf, carnation, stem, INK, COBALT, TURQ, CORAL, WHITE, GREEN, GOLD };
