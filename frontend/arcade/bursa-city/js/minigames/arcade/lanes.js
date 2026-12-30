/** Highway Taxi: a pseudo-3D road racer along the ring road. Curves, hills, traffic, checkpoints. */
import { FINE, clamp, createKeys, fmtTime, pad2, panelKeys } from './common.js';

const W = 320;
const H = 180;
const SEG = 200;
const RUMBLE = 3;
const ROAD_W = 2000;
const DRAW_DIST = 110;
const CAM_H = 1000;
const CAM_D = 1 / Math.tan((100 / 2) * Math.PI / 180);
const PLAYER_Z = CAM_H * CAM_D;
const MAX_SPEED = 9000;
const CP_STEP = 280;
const UNIT_PER_M = 0.005;

const easeIn = (a, b, p) => a + (b - a) * p * p;
const easeOut = (a, b, p) => a + (b - a) * (1 - (1 - p) * (1 - p));
const easeInOut = (a, b, p) => a + (b - a) * (0.5 - Math.cos(p * Math.PI) / 2);
const lerp = (a, b, t) => a + (b - a) * t;

export function buildTrack() {
  const segs = [];
  const lastY = () => (segs.length ? segs[segs.length - 1].p2.y : 0);
  function addSegment(curve, y) {
    const n = segs.length;
    segs.push({
      index: n,
      p1: { y: lastY(), z: n * SEG },
      p2: { y, z: (n + 1) * SEG },
      curve,
      sprites: [],
      cars: [],
      light: Math.floor(n / RUMBLE) % 2 === 0,
      clip: H,
      sy1: 0,
      sx1: 0,
      sw1: 0,
      sy2: 0,
      sx2: 0,
      sw2: 0,
      cz1: 0,
      cz2: 0,
    });
  }
  function addRoad(enter, hold, leave, curve, hill) {
    const startY = lastY();
    const endY = startY + hill * SEG;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
  addRoad(60, 60, 60, 0, 0);
  addRoad(40, 60, 40, 0.45, 26);
  addRoad(40, 50, 40, 0, -14);
  addRoad(40, 60, 40, -0.55, 0);
  addRoad(40, 40, 40, 0.6, 22);
  addRoad(40, 60, 40, 0, -34);
  addRoad(40, 60, 40, 0.35, 0);
  addRoad(40, 50, 40, -0.5, -18);
  addRoad(50, 60, 50, 0.25, 18);
  addRoad(40, 60, 40, -0.6, 0);
  addRoad(40, 40, 40, 0.4, 24);
  addRoad(40, 40, 40, 0, -24);

  let seed = 2024;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 8; i < segs.length; i += 6) {
    const s = segs[i];
    if (i % 60 === 0) s.sprites.push({ type: 'lamp', offset: (i / 60) % 2 ? 1.34 : -1.34 });
    else if (i % 18 === 0) s.sprites.push({ type: 'tree', offset: rng() < 0.5 ? -1.8 - rng() * 1.4 : 1.8 + rng() * 1.4 });
    else if (i % 54 === 0) s.sprites.push({ type: 'block', offset: rng() < 0.5 ? -3.8 : 3.8 });
    else if (i % 36 === 0) s.sprites.push({ type: 'billboard', offset: rng() < 0.5 ? -2.3 : 2.3 });
  }
  for (let i = CP_STEP; i < segs.length; i += CP_STEP) {
    segs[i].sprites.push({ type: 'cp', offset: -1.46 });
    segs[i].sprites.push({ type: 'cp', offset: 1.46 });
  }
  return { segments: segs, trackLength: segs.length * SEG };
}

const SPRITE_W = { tree: 1500, lamp: 420, block: 5400, billboard: 2300, cp: 1700 };

function pixels(x, rows, pal, ox = 0, oy = 0, s = 1) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = pal[row[i]];
      if (!c) continue;
      x.fillStyle = c;
      x.fillRect(ox + i * s, oy + j * s, s, s);
    }
  });
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (x) x.imageSmoothingEnabled = false;
  return { c, x };
}

function makeCarArt(color, light) {
  const { c, x } = makeCanvas(22, 14);
  const pal = {
    c: color,
    d: light,
    w: '#9fc4d6',
    k: '#20242c',
    r: '#ff5a4a',
    y: '#ffe27a',
    p: '#e8e2d4',
  };
  pixels(x, [
    '....cccccc....',
    '...cccccccc...',
    '..ccwwwwwwcc..',
    '.cccwwwwwwccc.',
    '.cccccccccccc.',
    '.cccccccccccc.',
    'pcccccccccccp',
    'pcccccccccccp',
    '.rrr......rrr.',
    '.kkk......kkk.',
    '.kkk......kkk.',
    '..kk......kk..',
  ], pal);
  return c;
}

function makeArt() {
  const bgc = makeCanvas(480, H);
  const x = bgc.x;
  const bands = ['#1d2d52', '#2a3f6b', '#405a86', '#6d7a9f', '#a98a9a', '#d99a7c', '#efb882'];
  const bh = Math.ceil(104 / bands.length);
  bands.forEach((col, i) => {
    x.fillStyle = col;
    x.fillRect(0, i * bh, 480, bh + 1);
  });
  x.fillStyle = '#ffe0a0';
  x.beginPath();
  x.arc(340, 80, 22, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#3d4a70';
  x.beginPath();
  x.moveTo(0, 112);
  x.lineTo(70, 78);
  x.lineTo(120, 94);
  x.lineTo(180, 66);
  x.lineTo(250, 98);
  x.lineTo(310, 82);
  x.lineTo(380, 100);
  x.lineTo(440, 74);
  x.lineTo(480, 92);
  x.lineTo(480, 130);
  x.lineTo(0, 130);
  x.closePath();
  x.fill();
  x.fillStyle = '#e8eef6';
  x.beginPath();
  x.moveTo(166, 74);
  x.lineTo(180, 66);
  x.lineTo(194, 73);
  x.lineTo(186, 78);
  x.lineTo(178, 74);
  x.lineTo(172, 80);
  x.closePath();
  x.fill();
  x.fillStyle = '#4b5a7e';
  for (let i = 0; i < 44; i++) {
    const bw = 6 + ((i * 7) % 10);
    const bh2 = 8 + ((i * 13) % 20);
    x.fillRect(i * 11, 112 - bh2, bw, bh2 + 8);
  }
  x.fillStyle = 'rgba(255,255,255,0.16)';
  for (let i = 0; i < 9; i++) {
    const cx = (i * 67 + 30) % 480;
    const cy = 18 + ((i * 17) % 44);
    x.fillRect(cx, cy, 22, 4);
    x.fillRect(cx + 5, cy - 3, 12, 3);
  }
  x.fillStyle = '#24314b';
  x.fillRect(0, 112, 480, 68);

  const spr = {};
  let a = makeCanvas(12, 16);
  pixels(a.x, [
    '....gg....',
    '...gggg...',
    '..gggggg..',
    '.gggGgggg.',
    '.gggggggg.',
    '..gggggg..',
    '.gggGgggg.',
    '..gggggg..',
    '...gggg...',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
  ], { g: '#2f5a3a', G: '#4a8554', t: '#5a4030' });
  spr.tree = a.c;

  a = makeCanvas(5, 22);
  pixels(a.x, [
    '.lll.',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..l..',
    '..p..',
    '..p..',
  ], { l: '#d8d2be', p: '#6a6a70' });
  spr.lamp = a.c;

  a = makeCanvas(16, 18);
  pixels(a.x, [
    '..r..r..r..r...',
    '.bbbbbbbbbbbbbb',
    '.bwwbwwbwwbwwbb',
    '.bbbbbbbbbbbbbb',
    '.bwwbwwbwwbwwbb',
    '.bbbbbbbbbbbbbb',
    '.bwwbwwbwwbwwbb',
    '.bbbbbbbbbbbbbb',
    '.bwwbwwbwwbwwbb',
    '.bbbbbbbbbbbbbb',
    '.bwwbwwbwwbwwbb',
    '.bbbbbbbbbbbbbb',
    '.bwwbwwbwwbwwbb',
    '.bbbbbbbbbbbbbb',
    '..r..r..r..r...',
    '..d..d..d..d...',
  ], { b: '#c9a27a', w: '#3a4a5a', r: '#8a5a44', d: '#9b7a58' });
  a.x.fillStyle = '#ffe58a';
  a.x.fillRect(5, 4, 2, 2);
  a.x.fillRect(10, 9, 2, 2);
  a.x.fillRect(3, 13, 2, 2);
  spr.block = a.c;

  a = makeCanvas(24, 16);
  pixels(a.x, [
    'oooooooooooooooooooooooo',
    'oyyyyyyyyyyyyyyyyyyyyyyo',
    'oy....................yo',
    'oy....................yo',
    'oy....................yo',
    'oy....................yo',
    'oy....................yo',
    'oy....................yo',
    'oyyyyyyyyyyyyyyyyyyyyyyo',
    'oooooooooooooooooooooooo',
    '...ss..............ss...',
    '....ss............ss....',
    '.....ss..........ss.....',
    '......ss........ss......',
    '.......ss......ss.......',
    '........ss....ss........',
  ], { o: '#3a2f28', y: '#e8c66a', s: '#6a5a48' });
  a.x.fillStyle = '#142038';
  a.x.fillRect(2, 2, 20, 6);
  a.x.fillStyle = '#ffd35c';
  a.x.font = 'bold 5px "Courier New", monospace';
  a.x.textBaseline = 'top';
  a.x.fillText('CIVCIV', 3, 2);
  a.x.fillStyle = '#6fe8d2';
  a.x.fillText('GG', 16, 2);
  spr.billboard = a.c;

  a = makeCanvas(22, 18);
  pixels(a.x, [
    'kkkkkkkkkkkkkkkkkkkkkk',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kkkkkkkkkkkkkkkkkkkkkk',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kkkkkkkkkkkkkkkkkkkkkk',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kkkkkkkkkkkkkkkkkkkkkk',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kwwkkwwkkwwkkwwkkwwkkw',
    'kkkkkkkkkkkkkkkkkkkkkk',
    '..pp..............pp..',
    '..pp..............pp..',
    '..pp..............pp..',
    '..pp..............pp..',
    '..pp..............pp..',
  ], { k: '#20242c', w: '#f0e8d8', p: '#6a6a70' });
  a.x.fillStyle = '#d84a3a';
  a.x.fillRect(7, 6, 8, 5);
  a.x.fillStyle = '#fff';
  a.x.font = 'bold 5px "Courier New", monospace';
  a.x.fillText('CP', 8, 7);
  spr.cp = a.c;

  const cars = [
    makeCarArt('#d8d2c4', '#a8a294'),
    makeCarArt('#b5483a', '#8a3328'),
    makeCarArt('#4f6f9a', '#3a5274'),
    makeCarArt('#6f9a6a', '#52764e'),
    makeCarArt('#d8a63a', '#a87f28'),
    makeCarArt('#8a8f98', '#686c74'),
  ];

  const taxi = makeCanvas(48, 30);
  const t = taxi.x;
  t.fillStyle = '#23262e';
  t.fillRect(4, 22, 10, 8);
  t.fillRect(34, 22, 10, 8);
  t.fillStyle = '#ffd02a';
  t.fillRect(4, 12, 40, 14);
  t.fillRect(8, 6, 32, 8);
  t.fillStyle = '#2a3a4e';
  t.fillRect(10, 7, 12, 6);
  t.fillRect(24, 7, 14, 6);
  t.fillStyle = '#e8b81c';
  t.fillRect(4, 21, 40, 2);
  t.fillStyle = '#2c2c30';
  t.fillRect(2, 20, 44, 3);
  t.fillRect(4, 26, 40, 2);
  for (let i = 0; i < 10; i++) {
    t.fillStyle = i % 2 ? '#20242c' : '#f4f0e6';
    t.fillRect(6 + i * 4, 17, 4, 3);
  }
  t.fillStyle = '#ff5544';
  t.fillRect(5, 14, 6, 4);
  t.fillRect(37, 14, 6, 4);
  t.fillStyle = '#fff6c8';
  t.fillRect(20, 14, 8, 4);
  // A plate this small is three groups of dark strokes.
  t.fillStyle = '#20242c';
  for (const [x, w] of [[21, 1], [23, 1], [25, 2]]) t.fillRect(x, 15, w, 2);
  t.fillStyle = '#20242c';
  t.fillRect(19, 2, 10, 5);
  t.fillStyle = '#ffe27a';
  t.fillRect(20, 3, 8, 3);
  t.fillStyle = '#20242c';
  t.fillRect(22, 4, 4, 1);
  return { bg: bgc.c, sprites: spr, cars, taxi: taxi.c };
}

const UI = `
<div class="arc-game arc-lanes">
  <canvas class="arc-canvas arc-canvas-hi" width="${W * FINE}" height="${H * FINE}" aria-label="Highway Taxi"></canvas>
  <div class="arc-pad arc-pad-lr" data-pad>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="left" aria-label="Steer left">&lt;</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="through" aria-label="Brake">BRK</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="right" aria-label="Steer right">&gt;</button>
    <button type="button" tabindex="-1" class="arc-pad-btn arc-pad-gas" data-k="up" aria-label="Accelerate">GAS</button>
  </div>
  <button type="button" tabindex="-1" class="arc-quit" data-quit>Pause</button>
  <div class="arc-ov" data-ov hidden>
    <div class="arc-card">
      <div class="arc-kicker" data-kicker></div>
      <h2 class="arc-title" data-title></h2>
      <p class="arc-text" data-text></p>
      <div class="arc-acts">
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="again">Drive again</button>
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="resume">Carry on</button>
        <button type="button" tabindex="-1" class="arc-btn" data-act="quit">Leave the cab</button>
      </div>
    </div>
  </div>
</div>`;

const HAZE = [214, 150, 118];
const shadeCache = new Map();

function shade(hex, fog) {
  const q = Math.round(fog * 8) / 8;
  const key = hex + '|' + q;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const col = `rgb(${Math.round(lerp(r, HAZE[0], q))},${Math.round(lerp(g, HAZE[1], q))},${Math.round(lerp(b, HAZE[2], q))})`;
  shadeCache.set(key, col);
  return col;
}

function poly(ctx, ax, ay, bx, by, cx, cy, dx2, dy2, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.lineTo(cx, cy);
  ctx.lineTo(dx2, dy2);
  ctx.closePath();
  ctx.fill();
}

export function playLanes(host, opt = {}) {
  const { G, chip } = opt;
  const diff = clamp(Number(opt.difficulty) || 1, 0.5, 1.8);
  const root = document.createElement('div');
  root.innerHTML = UI;
  host.appendChild(root);
  const el = root.firstElementChild;
  const canvas = el.querySelector('.arc-canvas');
  const ctx = canvas.getContext('2d');
  const ov = el.querySelector('[data-ov]');
  const oKicker = el.querySelector('[data-kicker]');
  const oTitle = el.querySelector('[data-title]');
  const oText = el.querySelector('[data-text]');
  const btnAgain = el.querySelector('[data-act="again"]');
  const btnResume = el.querySelector('[data-act="resume"]');
  const keys = createKeys();
  const art = makeArt();
  const track = buildTrack();
  const segs = track.segments;
  const N = segs.length;
  const trackLen = track.trackLength;
  if (ctx) ctx.imageSmoothingEnabled = false;

  const songDef = {
    bpm: 146,
    len: 16,
    lead: [76, 76, 79, 76, 81, 79, 76, 74, 72, 0, 74, 76, 79, 0, 74, 0],
    harm: [69, 0, 72, 0, 76, 0, 72, 0, 67, 0, 69, 0, 72, 0, 69, 0],
    bass: [45, 0, 52, 0, 48, 0, 52, 0],
    drums: 'k.h.s.hkk.h.s.hk',
  };

  let raf = 0;
  let last = 0;
  let time = 0;
  let ended = false;
  let paused = false;
  let over = false;
  let resolveFn = () => {};
  let position = 0;
  let speed = 0;
  let playerX = 0;
  let steerVis = 0;
  let distance = 0;
  let score = 0;
  let tips = 0;
  let cps = 0;
  let timeLeft = 38;
  let hitCd = 0;
  let shake = 0;
  let flash = '';
  let flashT = 0;
  let skid = 0;
  let skyOff = 0;
  let cars = [];
  const pad = { left: false, right: false, up: false, down: false };

  function recycle(car, ahead) {
    const gap = ahead ? 50 + Math.random() * 72 : 30 + Math.random() * 30;
    car.z = (position + gap * SEG) % trackLen;
    car.offset = (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.38);
    car.speed = MAX_SPEED * (0.26 + Math.random() * 0.26) * (0.86 + diff * 0.09);
    car.art = Math.floor(Math.random() * art.cars.length);
    car.prevDz = gap * SEG;
  }

  function resetCars() {
    cars = [];
    for (let i = 0; i < 26; i++) {
      const car = { z: 0, offset: 0, speed: 0, art: 0, w: 1100, prevDz: 0 };
      recycle(car, true);
      car.z = (position + (26 + i * 4.3 + Math.random() * 3) * SEG) % trackLen;
      car.prevDz = 26 + i * 4.3;
      cars.push(car);
    }
  }

  function reset() {
    position = 0;
    speed = 2400;
    playerX = 0;
    steerVis = 0;
    distance = 0;
    score = 0;
    tips = 0;
    cps = 0;
    timeLeft = clamp(40 - (diff - 1) * 8, 26, 54);
    hitCd = 0;
    shake = 0;
    skid = 0;
    skyOff = 0;
    flash = 'GO!  The meter is running';
    flashT = 1.4;
    over = false;
    paused = false;
    ov.hidden = true;
    resetCars();
  }

  function checkpoint() {
    cps += 1;
    timeLeft += 12;
    score += 300;
    flash = 'CHECKPOINT   +12s   +300';
    flashT = 1.9;
    chip?.sfx('checkpoint');
  }

  function update(dt) {
    const baseIdx = Math.floor(position / SEG) % N;
    const curSeg = segs[baseIdx];
    const speedPct = speed / MAX_SPEED;
    const left = keys.down('ArrowLeft', 'KeyA') || pad.left;
    const right = keys.down('ArrowRight', 'KeyD') || pad.right;
    const up = keys.down('ArrowUp', 'KeyW') || pad.up;
    const down = keys.down('ArrowDown', 'KeyS') || pad.down;
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    steerVis = steer;
    playerX += dt * steer * 2.3 * (0.32 + 0.68 * speedPct);
    playerX -= dt * speedPct * curSeg.curve * 0.48;
    if (Math.abs(playerX) > 1) {
      if (speed > MAX_SPEED * 0.28) speed -= MAX_SPEED * 0.7 * dt;
      shake = Math.max(shake, 2 + speedPct * 3);
      skid = Math.min(1, skid + dt * 3);
    } else {
      skid = Math.max(0, skid - dt * 3);
    }
    playerX = clamp(playerX, -2.3, 2.3);
    if (up) speed += MAX_SPEED * 0.48 * dt;
    else if (down) speed -= MAX_SPEED * 1.05 * dt;
    else speed -= MAX_SPEED * 0.17 * dt;
    if (speed < 0) speed = 0;
    if (speed > MAX_SPEED) speed = MAX_SPEED;
    const stepDist = speed * dt;
    const prevPos = position;
    position = (position + stepDist) % trackLen;
    distance += stepDist;
    score += stepDist * UNIT_PER_M;
    skyOff = clamp(skyOff - curSeg.curve * speedPct * dt * 0.85, -1, 1);
    const rawPrev = Math.floor(prevPos / SEG);
    const rawNew = Math.floor((prevPos + stepDist) / SEG);
    for (let r = rawPrev + 1; r <= rawNew; r++) {
      const idx = r % N;
      if (idx !== 0 && idx % CP_STEP === 0) checkpoint();
    }
    if (hitCd > 0) hitCd -= dt;
    for (const car of cars) {
      let behind = position - car.z;
      if (behind < -trackLen / 2) behind += trackLen;
      // Whoever comes up behind the taxi in its lane has to queue.
      const queue = behind > 0 && behind < SEG * 1.35 && car.speed > speed && Math.abs(car.offset - playerX) < 0.36;
      car.z = (car.z + (queue ? speed : car.speed) * dt) % trackLen;
      let dz = car.z - position;
      if (dz > trackLen / 2) dz -= trackLen;
      if (dz < -trackLen / 2) dz += trackLen;
      const dx = car.offset - playerX;
      if (dz > 0 && dz < SEG * 1.35 && Math.abs(dx) < 0.36 && hitCd <= 0 && speed > car.speed) {
        speed = Math.min(speed, Math.max(car.speed * 0.55, 800));
        playerX = clamp(playerX + (dx >= 0 ? -0.3 : 0.3), -2.3, 2.3);
        hitCd = 0.9;
        shake = 8;
        score = Math.max(0, score - 40);
        flash = 'CRASH!  Fare dented  -40';
        flashT = 1.5;
        chip?.sfx('crash');
      } else if (car.prevDz > 0 && dz <= 0 && Math.abs(dx) < 0.64 && Math.abs(dx) >= 0.36 && hitCd <= 0) {
        score += 25;
        tips += 1;
        flash = 'Near miss  +25 tip';
        flashT = 1.1;
        chip?.sfx('coin');
      }
      car.prevDz = dz;
      if (dz < -42 * SEG || dz > DRAW_DIST * SEG * 1.12) recycle(car, true);
    }
    if (keys.hit('KeyH')) {
      chip?.sfx('honk');
      flash = 'BEEP BEEP!';
      flashT = 0.7;
    }
    if (flashT > 0) flashT -= dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 18);
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      endGame();
    }
  }

  function endGame() {
    if (over) return;
    over = true;
    paused = false;
    chip?.stop();
    chip?.sfx('lose');
    oKicker.textContent = 'The meter ran out';
    oTitle.textContent = `Score ${Math.round(score)}`;
    oText.textContent = `${(distance * UNIT_PER_M / 1000).toFixed(2)} km on the clock, ${cps} checkpoint${cps === 1 ? '' : 's'}, ${tips} near miss${tips === 1 ? '' : 'es'} tipped. The dispatcher is not impressed.`;
    btnAgain.hidden = false;
    btnResume.hidden = true;
    ov.hidden = false;
  }

  function openPause() {
    if (over || paused) return;
    paused = true;
    keys.clear();
    chip?.stop();
    oKicker.textContent = 'Taxi rank';
    oTitle.textContent = 'Paused';
    oText.textContent = `Score ${Math.round(score)} after ${(distance * UNIT_PER_M / 1000).toFixed(2)} km. Hazard lights on.`;
    btnAgain.hidden = true;
    btnResume.hidden = false;
    ov.hidden = false;
  }

  function resume() {
    if (!paused || over) return;
    paused = false;
    ov.hidden = true;
    keys.clear();
    last = 0;
    chip?.play(songDef);
  }

  function restart() {
    chip?.stop();
    reset();
    keys.clear();
    last = 0;
    chip?.play(songDef);
  }

  function finish(early) {
    if (ended) return;
    ended = true;
    chip?.stop();
    cancelAnimationFrame(raf);
    keys.dispose();
    try {
      el.remove();
    } catch (e) {
      /* already gone */
    }
    resolveFn({ score: Math.round(score), won: over && !early && cps >= 2, left: !!early });
  }

  function drawSprite(s, spr) {
    const tex = art.sprites[spr.type];
    if (!tex || s.sw1 < 0.5) return;
    const w = s.sw1 * (SPRITE_W[spr.type] / ROAD_W);
    if (w < 0.7) return;
    const h = w * (tex.height / tex.width);
    const px = s.sx1 + s.sw1 * spr.offset - w / 2;
    const py = s.sy1 - h;
    if (px > W || px + w < 0 || py > H || py + h < 0) return;
    ctx.drawImage(tex, Math.round(px), Math.round(py), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  function drawCar(s, car) {
    const tex = art.cars[car.art];
    if (!tex || s.sw1 < 0.5) return;
    const w = s.sw1 * (car.w / ROAD_W);
    if (w < 1.5) return;
    const h = w * (tex.height / tex.width);
    const px = s.sx1 + s.sw1 * car.offset - w / 2;
    const py = s.sy1 - h;
    if (px > W || px + w < 0 || py > H || py + h < 0) return;
    ctx.drawImage(tex, Math.round(px), Math.round(py), Math.round(w), Math.round(h));
  }

  function drawTaxi() {
    const sp = speed / MAX_SPEED;
    const bob = Math.round(Math.sin(time * 21) * (0.5 + sp * 1.5)) + (skid > 0 ? Math.round(Math.sin(time * 64) * 1.6 * skid) : 0);
    const tilt = Math.round(clamp(playerX * 4 + steerVis * 5, -9, 9));
    const w = 126;
    const h = Math.round(w * (art.taxi.height / art.taxi.width));
    const px = Math.round(W / 2 - w / 2 + tilt);
    const py = H - h - 3 + bob;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(W / 2 + tilt, H - 5, w * 0.43, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(art.taxi, px, py, w, h);
    if (skid > 0.05) {
      ctx.fillStyle = `rgba(200,170,130,${(0.35 * skid).toFixed(2)})`;
      for (let i = 0; i < 5; i++) {
        const dxd = (i - 2) * 22;
        const yy = H - 6 - ((time * 70 + i * 17) % 22);
        ctx.fillRect(Math.round(W / 2 + dxd - 4), Math.round(yy), 9, 4);
      }
    }
  }

  function drawHud() {
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(8,14,28,0.66)';
    ctx.fillRect(6, 6, 80, 38);
    ctx.fillStyle = '#9fb6d8';
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillText('TIME', 11, 10);
    const low = timeLeft < 9;
    ctx.fillStyle = low ? (Math.sin(time * 18) > 0 ? '#ff8c72' : '#ffd35c') : '#ffffff';
    ctx.font = 'bold 17px "Courier New", monospace';
    ctx.fillText(fmtTime(timeLeft), 11, 18);
    ctx.fillStyle = 'rgba(8,14,28,0.66)';
    ctx.fillRect(92, 6, 110, 38);
    ctx.fillStyle = '#9fb6d8';
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillText('SCORE', 98, 10);
    ctx.fillStyle = '#ffe27a';
    ctx.font = 'bold 14px "Courier New", monospace';
    ctx.fillText(String(Math.round(score)).padStart(6, '0'), 98, 19);
    const curIdx = Math.floor(position / SEG) % N;
    // The last stretch runs over the line to the first checkpoint of the next lap.
    const nextCp = (Math.floor(curIdx / CP_STEP) + 1) * CP_STEP;
    const toCp = (nextCp < N ? nextCp : N + CP_STEP) - curIdx;
    ctx.fillStyle = '#c6d8f2';
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillText(`CP ${Math.round(toCp * SEG * UNIT_PER_M)}m`, 164, 25);
    ctx.fillStyle = 'rgba(8,14,28,0.66)';
    ctx.fillRect(208, 6, 80, 38);
    ctx.fillStyle = '#9fb6d8';
    ctx.fillText('SPEED', 213, 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px "Courier New", monospace';
    ctx.fillText(String(Math.round(speed * UNIT_PER_M * 3.6)).padStart(3, ' '), 213, 18);
    ctx.fillStyle = '#9fb6d8';
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillText('KM/H', 260, 27);
    if (flashT > 0 && flash) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.fillStyle = 'rgba(8,14,28,0.72)';
      ctx.fillRect(W / 2 - 96, 50, 192, 16);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(flash, W / 2, 53);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = 'rgba(8,14,28,0.72)';
    ctx.fillRect(4, H - 13, 212, 11);
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillStyle = 'rgba(235,242,255,0.88)';
    ctx.fillText('← → STEER  ↑ GAS  ↓ BRAKE  H HORN  P PAUSE', 8, H - 11);
  }

  function render() {
    if (!ctx) return;
    const W2 = W / 2;
    const baseIdx = Math.floor(position / SEG) % N;
    const basePct = (position % SEG) / SEG;
    const baseSeg = segs[baseIdx];
    const playerY = lerp(baseSeg.p1.y, baseSeg.p2.y, basePct);
    const camY = playerY + CAM_H;
    const camZ = position;
    ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(art.bg, Math.round(-80 - skyOff * 60), 0);
    const shx = shake > 0 ? Math.round(Math.sin(time * 77) * shake) : 0;
    const shy = shake > 0 ? Math.round(Math.cos(time * 63) * shake * 0.6) : 0;
    ctx.save();
    ctx.translate(shx, shy);
    for (const s of segs) if (s.cars.length) s.cars.length = 0;
    for (const car of cars) segs[Math.floor(car.z / SEG) % N].cars.push(car);
    const drawn = [];
    let maxy = H;
    let x = 0;
    let dx = -(baseSeg.curve * basePct);
    const camX = playerX * ROAD_W;
    for (let n = 0; n < DRAW_DIST; n++) {
      const idx = (baseIdx + n) % N;
      const s = segs[idx];
      const loopOff = baseIdx + n >= N ? trackLen : 0;
      const relX1 = x - camX;
      const relX2 = x + dx - camX;
      const cz1 = s.p1.z + loopOff - camZ;
      const cz2 = s.p2.z + loopOff - camZ;
      x += dx;
      dx += s.curve;
      if (cz1 <= CAM_D || cz2 <= CAM_D) continue;
      const sc1 = CAM_D / cz1;
      const sc2 = CAM_D / cz2;
      const sx1 = W2 + sc1 * relX1 * W2;
      const sy1 = H / 2 - sc1 * (s.p1.y - camY) * (H / 2);
      const sw1 = sc1 * ROAD_W * W2;
      const sx2 = W2 + sc2 * relX2 * W2;
      const sy2 = H / 2 - sc2 * (s.p2.y - camY) * (H / 2);
      const sw2 = sc2 * ROAD_W * W2;
      if (sy2 >= sy1 || sy2 >= maxy || sy1 < -40) continue;
      s.sx1 = sx1;
      s.sy1 = sy1;
      s.sw1 = sw1;
      s.sx2 = sx2;
      s.sy2 = sy2;
      s.sw2 = sw2;
      s.clip = maxy;
      const fog = clamp((n / DRAW_DIST - 0.5) / 0.5, 0, 1);
      const yTop = Math.max(-20, sy2);
      const yBot = Math.min(H + 20, sy1);
      ctx.fillStyle = shade(s.light ? '#3b5a40' : '#334e37', fog);
      ctx.fillRect(0, yTop, W, Math.max(1, yBot - yTop + 1));
      poly(ctx, sx1 - sw1 * 1.16, sy1, sx1 + sw1 * 1.16, sy1, sx2 + sw2 * 1.16, sy2, sx2 - sw2 * 1.16, sy2, shade(s.light ? '#d8d0bc' : '#b8483a', fog));
      poly(ctx, sx1 - sw1, sy1, sx1 + sw1, sy1, sx2 + sw2, sy2, sx2 - sw2, sy2, shade(s.light ? '#55555f' : '#4c4c56', fog));
      if (s.light) {
        const lw1 = Math.max(0.6, sw1 / 30);
        const lw2 = Math.max(0.4, sw2 / 30);
        poly(ctx, sx1 - lw1, sy1, sx1 + lw1, sy1, sx2 + lw2, sy2, sx2 - lw2, sy2, shade('#e8e0cc', fog));
        for (const side of [-1, 1]) {
          const ex1 = sx1 + side * sw1 * 0.92;
          const ex2 = sx2 + side * sw2 * 0.92;
          poly(ctx, ex1 - lw1 * 0.6, sy1, ex1 + lw1 * 0.6, sy1, ex2 + lw2 * 0.6, sy2, ex2 - lw2 * 0.6, sy2, shade('#c9c2b0', fog));
        }
      }
      drawn.push(s);
      maxy = sy1;
    }
    for (let i = drawn.length - 1; i >= 0; i--) {
      const s = drawn[i];
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, Math.max(1, s.clip));
      ctx.clip();
      for (const spr of s.sprites) drawSprite(s, spr);
      for (const car of s.cars) drawCar(s, car);
      ctx.restore();
    }
    drawTaxi();
    ctx.restore();
    drawHud();
  }

  function frame(now) {
    if (ended) return;
    raf = requestAnimationFrame(frame);
    let dt = last ? (now - last) / 1000 : 0;
    last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;
    time += dt;
    if (keys.hit('Escape')) {
      if (over) finish(false);
      else if (paused) resume();
      else openPause();
    } else if (over || paused) {
      panelKeys(keys, ov);
    } else if (keys.hit('KeyP')) {
      openPause();
    } else {
      update(dt);
    }
    keys.endFrame();
    render();
  }

  const padEl = el.querySelector('[data-pad]');
  const padPtr = new Map();
  function updatePad() {
    pad.left = pad.right = pad.up = pad.down = false;
    for (const k of padPtr.values()) {
      if (k === 'through') pad.down = true;
      else if (k in pad) pad[k] = true;
    }
  }
  const onPadDown = (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-k]') : null;
    if (!b) return;
    e.preventDefault();
    padPtr.set(e.pointerId, b.getAttribute('data-k'));
    updatePad();
    try {
      b.setPointerCapture(e.pointerId);
    } catch (err) {
      /* not supported */
    }
  };
  const onPadUp = (e) => {
    padPtr.delete(e.pointerId);
    updatePad();
  };
  padEl.addEventListener('pointerdown', onPadDown);
  padEl.addEventListener('pointerup', onPadUp);
  padEl.addEventListener('pointercancel', onPadUp);
  padEl.addEventListener('lostpointercapture', onPadUp);
  const onBlur = () => {
    keys.clear();
    padPtr.clear();
    updatePad();
    if (!over && !paused) openPause();
  };
  window.addEventListener('blur', onBlur);
  const unlock = () => {
    chip?.unlock();
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('pointerdown', unlock, true);
  };
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('pointerdown', unlock, true);
  const onClick = (e) => {
    const t = e.target && e.target.closest ? e.target.closest('[data-act],[data-quit]') : null;
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-quit')) {
      if (!over) openPause();
      return;
    }
    const act = t.getAttribute('data-act');
    if (act === 'resume') resume();
    else if (act === 'again') restart();
    else if (act === 'quit') finish(!over);
  };
  el.addEventListener('click', onClick);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  const _finish = finish;
  finish = function (early) {
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('pointerdown', unlock, true);
    el.removeEventListener('click', onClick);
    _finish(early);
  };

  reset();
  chip?.play(songDef);
  raf = requestAnimationFrame(frame);

  return new Promise((res) => {
    resolveFn = res;
  });
}
