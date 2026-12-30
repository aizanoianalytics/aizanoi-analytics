/** Tight Spot: a crowded Ataevler side-street parking puzzle. Six BFS-verified streets. */
import { clamp, createKeys, pad2, panelKeys } from './common.js';

const W = 480;
const H = 300;
const DPR = 2;
const N = 6;
const CELL = 40;
const GX = 24;
const GY = 30;

export const LEVELS = [
  {
    name: 'Yılmaz Akkılıç Side St',
    par: 4,
    note: 'A white Transa van is unloading right by the bakery.',
    cars: [
      { id: 'you', x: 1, y: 2, len: 2, dir: 'h', kind: 'you' },
      { id: 'a', x: 3, y: 1, len: 3, dir: 'v', kind: 'transa' },
      { id: 'b', x: 2, y: 4, len: 2, dir: 'h', kind: 'shaheen', haz: true },
      { id: 'c', x: 5, y: 0, len: 3, dir: 'v', kind: 'minibus' },
      { id: 'd', x: 0, y: 0, len: 2, dir: 'h', kind: 'ev' },
      { id: 'e', x: 4, y: 4, len: 2, dir: 'v', kind: 'courier' },
    ],
  },
  {
    name: 'Site Gate, 19:00',
    par: 7,
    note: 'Fourteen cars, twelve bays, and one Shaheen parked by ear.',
    cars: [
      { id: 'you', x: 1, y: 2, len: 2, dir: 'h', kind: 'you' },
      { id: 'a', x: 3, y: 0, len: 2, dir: 'h', kind: 'ev' },
      { id: 'b', x: 1, y: 0, len: 2, dir: 'h', kind: 'dobla' },
      { id: 'c', x: 4, y: 3, len: 2, dir: 'h', kind: 'taxi' },
      { id: 'd', x: 3, y: 1, len: 2, dir: 'v', kind: 'shaheen', haz: true },
      { id: 'e', x: 5, y: 1, len: 2, dir: 'v', kind: 'courier' },
      { id: 'f', x: 1, y: 5, len: 2, dir: 'h', kind: 'sedan' },
      { id: 'g', x: 4, y: 5, len: 2, dir: 'h', kind: 'dobla' },
      { id: 'h', x: 1, y: 1, len: 2, dir: 'h', kind: 'courier' },
      { id: 'i', x: 2, y: 4, len: 3, dir: 'h', kind: 'transa' },
      { id: 'j', x: 1, y: 3, len: 3, dir: 'h', kind: 'minibus' },
      { id: 'k', x: 0, y: 0, len: 2, dir: 'v', kind: 'shaheen' },
      { id: 'l', x: 0, y: 3, len: 2, dir: 'v', kind: 'ev' },
    ],
  },
  {
    name: 'Courier Rush',
    par: 10,
    note: 'Three parcel vans arrived at the same block at once.',
    cars: [
      { id: 'you', x: 0, y: 2, len: 2, dir: 'h', kind: 'you' },
      { id: 'a', x: 2, y: 0, len: 3, dir: 'v', kind: 'transa' },
      { id: 'b', x: 3, y: 0, len: 2, dir: 'h', kind: 'courier' },
      { id: 'c', x: 5, y: 0, len: 3, dir: 'v', kind: 'minibus' },
      { id: 'd', x: 2, y: 3, len: 2, dir: 'h', kind: 'shaheen', haz: true },
      { id: 'e', x: 4, y: 2, len: 2, dir: 'v', kind: 'courier' },
      { id: 'f', x: 1, y: 4, len: 3, dir: 'h', kind: 'transa' },
      { id: 'g', x: 0, y: 4, len: 2, dir: 'v', kind: 'ev' },
    ],
  },
  {
    name: 'Saturday Market Kerb',
    par: 12,
    note: 'Hazards on. "Just five minutes for tomatoes, abi."',
    cars: [
      { id: 'you', x: 0, y: 2, len: 2, dir: 'h', kind: 'you' },
      { id: 'a', x: 2, y: 2, len: 2, dir: 'v', kind: 'shaheen', haz: true },
      { id: 'b', x: 2, y: 1, len: 3, dir: 'h', kind: 'minibus' },
      { id: 'c', x: 2, y: 4, len: 2, dir: 'h', kind: 'taxi' },
      { id: 'd', x: 0, y: 1, len: 2, dir: 'h', kind: 'dobla' },
      { id: 'e', x: 5, y: 3, len: 2, dir: 'v', kind: 'ev' },
      { id: 'f', x: 1, y: 0, len: 2, dir: 'h', kind: 'sedan' },
      { id: 'g', x: 1, y: 3, len: 3, dir: 'v', kind: 'transa' },
      { id: 'h', x: 3, y: 0, len: 2, dir: 'h', kind: 'courier' },
      { id: 'i', x: 4, y: 5, len: 2, dir: 'h', kind: 'shaheen' },
      { id: 'j', x: 4, y: 2, len: 2, dir: 'v', kind: 'dobla' },
      { id: 'k', x: 5, y: 1, len: 2, dir: 'v', kind: 'courier', haz: true },
    ],
  },
  {
    name: 'Double-Park Classic',
    par: 14,
    note: 'A Shaheen, a minibus, and nobody leaving a phone number.',
    cars: [
      { id: 'you', x: 1, y: 2, len: 2, dir: 'h', kind: 'you' },
      { id: 'a', x: 0, y: 0, len: 2, dir: 'h', kind: 'ev' },
      { id: 'b', x: 0, y: 1, len: 3, dir: 'v', kind: 'transa' },
      { id: 'c', x: 3, y: 0, len: 3, dir: 'v', kind: 'minibus' },
      { id: 'd', x: 5, y: 0, len: 3, dir: 'v', kind: 'transa' },
      { id: 'e', x: 0, y: 4, len: 2, dir: 'v', kind: 'shaheen', haz: true },
      { id: 'f', x: 2, y: 3, len: 2, dir: 'v', kind: 'courier' },
      { id: 'g', x: 4, y: 4, len: 2, dir: 'h', kind: 'taxi' },
      { id: 'h', x: 2, y: 5, len: 3, dir: 'h', kind: 'minibus' },
    ],
  },
  {
    name: 'Match Night Gridlock',
    par: 17,
    note: 'Yeşilova kicked off twenty minutes ago. Every kerb is gone.',
    cars: [
      { id: 'you', x: 1, y: 2, len: 2, dir: 'h', kind: 'you' },
      { id: 'a', x: 3, y: 1, len: 3, dir: 'v', kind: 'minibus' },
      { id: 'b', x: 3, y: 5, len: 2, dir: 'h', kind: 'shaheen', haz: true },
      { id: 'c', x: 0, y: 3, len: 2, dir: 'v', kind: 'courier' },
      { id: 'd', x: 5, y: 4, len: 2, dir: 'v', kind: 'ev' },
      { id: 'e', x: 2, y: 0, len: 2, dir: 'v', kind: 'taxi' },
      { id: 'f', x: 2, y: 4, len: 2, dir: 'h', kind: 'dobla' },
      { id: 'g', x: 4, y: 1, len: 2, dir: 'h', kind: 'sedan' },
      { id: 'h', x: 0, y: 0, len: 2, dir: 'v', kind: 'shaheen' },
      { id: 'i', x: 0, y: 5, len: 2, dir: 'h', kind: 'ev' },
      { id: 'j', x: 1, y: 3, len: 2, dir: 'h', kind: 'courier', haz: true },
      { id: 'k', x: 4, y: 3, len: 2, dir: 'h', kind: 'taxi' },
    ],
  },
];

const KIND_STYLE = {
  you: { body: '#f5b82e', shade: '#b87c12', roof: '#ffd76a', glass: '#1a2d44', stripe: '#fff5d6', tag: 'YOU' },
  shaheen: { body: '#d8cfb8', shade: '#9e947d', roof: '#ece4d2', glass: '#263344', stripe: '#8f4738', tag: '' },
  ev: { body: '#277a86', shade: '#174d56', roof: '#3899a6', glass: '#132433', stripe: '#79f2e6', tag: 'EV' },
  taxi: { body: '#e5b822', shade: '#a8810e', roof: '#f7d24d', glass: '#1d2b3c', stripe: '#20242c', tag: '' },
  dobla: { body: '#8f9aa8', shade: '#616b78', roof: '#b1bcc9', glass: '#202e3f', stripe: '#dce3ec', tag: '' },
  courier: { body: '#d96234', shade: '#983d1b', roof: '#f07c4e', glass: '#1f2d3d', stripe: '#ffe596', tag: 'K' },
  sedan: { body: '#5a739c', shade: '#394d6e', roof: '#7691bd', glass: '#1a2738', stripe: '#c9d7ee', tag: '' },
  transa: { body: '#dde4ec', shade: '#9ea8b5', roof: '#f5f8fc', glass: '#1e2c3e', stripe: '#3574c8', tag: 'VAN' },
  minibus: { body: '#dce2d5', shade: '#9aa491', roof: '#eef2e8', glass: '#1b2d3b', stripe: '#2f8276', tag: 'M' },
};

/** Exact BFS solver: returns array of { idx, to } moves from `pos` to exit (you.x === 4), or null. */
export function solveCars(cars, startPos, limit = 6000) {
  const occ = (pos) => {
    const g = new Int8Array(N * N).fill(-1);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const p = pos[i];
      for (let k = 0; k < c.len; k++) {
        const x = c.dir === 'h' ? p + k : c.x;
        const y = c.dir === 'v' ? p + k : c.y;
        if (x < 0 || x >= N || y < 0 || y >= N || g[y * N + x] !== -1) return null;
        g[y * N + x] = i;
      }
    }
    return g;
  };
  const s0 = startPos ? startPos.slice() : cars.map((c) => (c.dir === 'h' ? c.x : c.y));
  if (!occ(s0)) return null;
  if (s0[0] === 4) return [];
  const key = (p) => p.join(',');
  const parent = new Map();
  const k0 = key(s0);
  parent.set(k0, null);
  const q = [s0];
  let head = 0;
  while (head < q.length && parent.size < limit) {
    const p = q[head++];
    const pk = key(p);
    const g = occ(p);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      for (const sgn of [-1, 1]) {
        for (let step = 1; ; step++) {
          const np = p[i] + sgn * step;
          const check = sgn > 0 ? np + c.len - 1 : np;
          if (check < 0 || check >= N) break;
          const x = c.dir === 'h' ? check : c.x;
          const y = c.dir === 'v' ? check : c.y;
          if (g[y * N + x] !== -1) break;
          const next = p.slice();
          next[i] = np;
          const nk = key(next);
          if (!parent.has(nk)) {
            parent.set(nk, { prev: pk, idx: i, to: np });
            if (next[0] === 4) {
              const path = [];
              let cur = nk;
              while (cur && parent.get(cur)) {
                const stepInfo = parent.get(cur);
                path.push({ idx: stepInfo.idx, to: stepInfo.to });
                cur = stepInfo.prev;
              }
              path.reverse();
              return path;
            }
            q.push(next);
          }
        }
      }
    }
  }
  return null;
}

const UI = `
<div class="arc-game arc-park">
  <canvas class="arc-canvas arc-canvas-hi" width="${W * DPR}" height="${H * DPR}" aria-label="Tight Spot parking puzzle"></canvas>
  <div class="arc-park-bar">
    <button type="button" tabindex="-1" class="arc-park-btn" data-p="undo">Undo (Z)</button>
    <button type="button" tabindex="-1" class="arc-park-btn" data-p="reset">Reset (R)</button>
    <button type="button" tabindex="-1" class="arc-park-btn" data-p="hint">Hint (H)</button>
    <button type="button" tabindex="-1" class="arc-park-btn arc-park-pause" data-quit>Pause</button>
  </div>
  <div class="arc-ov" data-ov hidden>
    <div class="arc-card">
      <div class="arc-kicker" data-kicker></div>
      <h2 class="arc-title" data-title></h2>
      <p class="arc-text" data-text></p>
      <div class="arc-acts">
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="next">Next street</button>
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="resume">Carry on</button>
        <button type="button" tabindex="-1" class="arc-btn" data-act="again">Replay street</button>
        <button type="button" tabindex="-1" class="arc-btn" data-act="quit">Back to lounge</button>
      </div>
    </div>
  </div>
</div>`;

export function playPark(host, opt = {}) {
  const { chip } = opt;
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
  const btnNext = el.querySelector('[data-act="next"]');
  const btnResume = el.querySelector('[data-act="resume"]');
  const btnAgain = el.querySelector('[data-act="again"]');
  const keys = createKeys();

  const songDef = {
    bpm: 112,
    len: 16,
    wave: 'triangle',
    hold: 1.5,
    lead: [64, 0, 67, 0, 71, 69, 67, 0, 62, 0, 67, 0, 69, 67, 64, 0],
    harm: [55, 0, 59, 0, 62, 0, 59, 0, 53, 0, 57, 0, 60, 0, 57, 0],
    bass: [40, 0, 47, 0, 45, 0, 47, 0],
    drums: 'k..h.s.hk..h.s.h',
  };

  let raf = 0;
  let last = 0;
  let time = 0;
  let ended = false;
  let paused = false;
  let cleared = false;
  let allDone = false;
  let resolveFn = () => {};

  let levelIdx = 0;
  let cars = [];
  let pos = [];
  let vis = [];
  let history = [];
  let moves = 0;
  let totalScore = 0;
  let totalStars = 0;
  let streetsCleared = 0;
  const awards = []; // the best result of every street
  let hintsUsed = 0;
  let selected = 0;
  let hintMove = null;
  let hintT = 0;
  let driveOutT = 0;
  let drivingOut = false;
  let honk = null;
  let drag = null;
  let statusMsg = '';
  let statusT = 0;

  function loadLevel(idx) {
    levelIdx = clamp(idx, 0, LEVELS.length - 1);
    const lv = LEVELS[levelIdx];
    cars = lv.cars.map((c) => ({ ...c }));
    pos = cars.map((c) => (c.dir === 'h' ? c.x : c.y));
    vis = pos.slice();
    history = [];
    moves = 0;
    hintsUsed = 0;
    selected = 0;
    hintMove = null;
    hintT = 0;
    drivingOut = false;
    driveOutT = 0;
    cleared = false;
    allDone = false;
    paused = false;
    honk = null;
    drag = null;
    statusMsg = lv.note;
    statusT = 4.2;
    ov.hidden = true;
  }

  function buildGrid(pArr = pos) {
    const g = new Int8Array(N * N).fill(-1);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const p = pArr[i];
      for (let k = 0; k < c.len; k++) {
        const x = c.dir === 'h' ? p + k : c.x;
        const y = c.dir === 'v' ? p + k : c.y;
        if (x >= 0 && x < N && y >= 0 && y < N) g[y * N + x] = i;
      }
    }
    return g;
  }

  function boundsFor(idx) {
    const g = buildGrid();
    const c = cars[idx];
    const p = pos[idx];
    let minP = p;
    while (minP > 0) {
      const x = c.dir === 'h' ? minP - 1 : c.x;
      const y = c.dir === 'v' ? minP - 1 : c.y;
      if (g[y * N + x] !== -1) break;
      minP--;
    }
    let maxP = p;
    while (maxP + c.len < N) {
      const x = c.dir === 'h' ? maxP + c.len : c.x;
      const y = c.dir === 'v' ? maxP + c.len : c.y;
      if (g[y * N + x] !== -1) break;
      maxP++;
    }
    return { minP, maxP };
  }

  function triggerHonk(idx, text = 'BEEP!') {
    const c = cars[idx];
    if (!c) return;
    const cx = GX + ((c.dir === 'h' ? vis[idx] + c.len / 2 : c.x + 0.5) * CELL);
    const cy = GY + ((c.dir === 'v' ? vis[idx] + c.len / 2 : c.y + 0.5) * CELL);
    honk = { idx, x: cx, y: cy, text, t: 0.55 };
    chip?.sfx('honk');
  }

  function commitMove(idx, newP, recordHist = true) {
    if (drivingOut || cleared || paused) return false;
    const { minP, maxP } = boundsFor(idx);
    const clamped = clamp(newP, minP, maxP);
    if (clamped === pos[idx]) return false;
    if (recordHist) history.push({ idx, from: pos[idx] });
    pos[idx] = clamped;
    moves += 1;
    hintMove = null;
    hintT = 0;
    chip?.sfx('slide');
    if (idx === 0 && pos[0] === 4) {
      drivingOut = true;
      driveOutT = 0;
      chip?.sfx('checkpoint');
      statusMsg = 'Path clear — rolling out onto Ata Bulvarı!';
      statusT = 2.0;
    }
    return true;
  }

  function nudge(idx, delta) {
    if (drivingOut || cleared || paused) return;
    const { minP, maxP } = boundsFor(idx);
    const target = pos[idx] + delta;
    if (target < minP || target > maxP) {
      triggerHonk(idx, 'Blocked!');
      return;
    }
    commitMove(idx, target, true);
  }

  function undo() {
    if (drivingOut || cleared || paused || !history.length) return;
    const lastMove = history.pop();
    pos[lastMove.idx] = lastMove.from;
    moves = Math.max(0, moves - 1);
    selected = lastMove.idx;
    hintMove = null;
    chip?.sfx('click');
  }

  function askHint() {
    if (drivingOut || cleared || paused) return;
    const sol = solveCars(cars, pos, 6000);
    if (!sol || !sol.length) {
      statusMsg = 'Try Reset (R) — no short move found.';
      statusT = 2.0;
      return;
    }
    hintMove = sol[0];
    hintT = 4.0;
    selected = hintMove.idx;
    hintsUsed += 1;
    const c = cars[hintMove.idx];
    const dirWord = c.dir === 'h'
      ? (hintMove.to > pos[hintMove.idx] ? 'right' : 'left')
      : (hintMove.to > pos[hintMove.idx] ? 'down' : 'up');
    statusMsg = `Hint: slide the ${c.id === 'you' ? 'amber car' : 'highlighted vehicle'} ${dirWord}.`;
    statusT = 3.2;
    chip?.sfx('msg');
  }

  function showCleared() {
    cleared = true;
    const lv = LEVELS[levelIdx];
    const stars = moves <= lv.par + 1 && hintsUsed === 0 ? 3 : moves <= lv.par + 4 ? 2 : 1;
    const base = 400 + (levelIdx + 1) * 100;
    const bonus = Math.max(0, 300 - Math.max(0, moves - lv.par) * 35 - hintsUsed * 60);
    const gain = base + bonus;
    const had = awards[levelIdx];
    if (!had || gain > had.gain) awards[levelIdx] = { gain, stars };
    const best = awards.filter(Boolean);
    totalScore = best.reduce((n, a) => n + a.gain, 0);
    totalStars = best.reduce((n, a) => n + a.stars, 0);
    streetsCleared = best.length;
    allDone = levelIdx >= LEVELS.length - 1;
    chip?.sfx('win');
    oKicker.textContent = allDone ? 'Ataevler parking legend' : `Street ${levelIdx + 1} of ${LEVELS.length} cleared`;
    oTitle.textContent = allDone ? `All Clear · ${totalScore} pts` : `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}  +${gain} pts`;
    oText.textContent = allDone
      ? `You unblocked all ${LEVELS.length} Ataevler streets (${totalStars}/${LEVELS.length * 3} stars). Even Zafer is speechless.`
      : `${lv.name} cleared in ${moves} moves (par ${lv.par}). Total score: ${totalScore}.`;
    btnNext.hidden = allDone;
    btnResume.hidden = true;
    btnAgain.hidden = false;
    btnAgain.textContent = allDone ? 'Play from street 1' : 'Replay street';
    ov.hidden = false;
  }

  function openPause() {
    if (cleared || paused) return;
    paused = true;
    keys.clear();
    drag = null;
    chip?.stop();
    const lv = LEVELS[levelIdx];
    oKicker.textContent = 'Tight Spot · Ataevler';
    oTitle.textContent = 'Paused';
    oText.textContent = `Street ${levelIdx + 1}: ${lv.name}. ${moves} move${moves === 1 ? '' : 's'} used, score ${totalScore}.`;
    btnNext.hidden = true;
    btnResume.hidden = false;
    btnAgain.hidden = false;
    btnAgain.textContent = 'Restart street';
    ov.hidden = false;
  }

  function resume() {
    if (!paused || cleared) return;
    paused = false;
    ov.hidden = true;
    keys.clear();
    last = 0;
    chip?.play(songDef);
  }

  function finish() {
    if (ended) return;
    ended = true;
    chip?.stop();
    cancelAnimationFrame(raf);
    keys.dispose();
    for (const fn of cleanups) {
      try {
        fn();
      } catch (e) {
        /* listener already removed */
      }
    }
    cleanups.length = 0;
    try {
      el.remove();
    } catch (e) {
      /* already detached */
    }
    resolveFn({ score: Math.round(totalScore), won: streetsCleared > 0, left: streetsCleared === 0 });
  }

  function canvasCoords(e) {
    const r = canvas.getBoundingClientRect();
    const aspect = W / H;
    let cw = r.width;
    let ch = r.height;
    let ox = r.left;
    let oy = r.top;
    if (cw / ch > aspect) {
      const nw = ch * aspect;
      ox += (cw - nw) / 2;
      cw = nw;
    } else {
      const nh = cw / aspect;
      oy += (ch - nh) / 2;
      ch = nh;
    }
    return {
      x: ((e.clientX - ox) / Math.max(1, cw)) * W,
      y: ((e.clientY - oy) / Math.max(1, ch)) * H,
    };
  }

  function hitCell(px, py) {
    const gx = Math.floor((px - GX) / CELL);
    const gy = Math.floor((py - GY) / CELL);
    if (gx < 0 || gx >= N || gy < 0 || gy >= N) return null;
    return { gx, gy };
  }

  function drawCar(c, vp, idx, isSel) {
    const st = KIND_STYLE[c.kind] || KIND_STYLE.sedan;
    const pad = 3;
    const horiz = c.dir === 'h';
    let rx = GX + (horiz ? vp : c.x) * CELL + pad;
    let ry = GY + (horiz ? c.y : vp) * CELL + pad;
    const rw = (horiz ? c.len : 1) * CELL - pad * 2;
    const rh = (horiz ? 1 : c.len) * CELL - pad * 2;
    if (honk && honk.idx === idx && honk.t > 0.3) {
      const j = Math.sin(time * 85) * 2;
      if (horiz) rx += j;
      else ry += j;
    }
    ctx.save();
    // Soft ground shadow
    ctx.fillStyle = 'rgba(6, 10, 18, 0.48)';
    ctx.beginPath();
    ctx.roundRect(rx + 2, ry + 3, rw, rh, 6);
    ctx.fill();

    // Body
    ctx.fillStyle = st.shade;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 6);
    ctx.fill();
    ctx.fillStyle = st.body;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh - 2, 5);
    ctx.fill();

    // Accent stripe (courier / minibus / your car)
    ctx.fillStyle = st.stripe;
    if (horiz) {
      ctx.fillRect(rx + 6, ry + rh / 2 - 2, rw - 12, 3);
    } else {
      ctx.fillRect(rx + rw / 2 - 1.5, ry + 6, 3, rh - 12);
    }

    // Windshields & cabin roof
    ctx.fillStyle = st.glass;
    if (horiz) {
      ctx.beginPath();
      ctx.roundRect(rx + 9, ry + 4, rw - 18, rh - 10, 3);
      ctx.fill();
      ctx.fillStyle = st.roof;
      ctx.beginPath();
      ctx.roundRect(rx + 16, ry + 6, Math.max(12, rw - 34), rh - 14, 2);
      ctx.fill();
      // Headlights on right (front), taillights on left
      ctx.fillStyle = c.kind === 'you' ? '#fff7be' : '#ffe8a8';
      ctx.fillRect(rx + rw - 3, ry + 5, 3, 5);
      ctx.fillRect(rx + rw - 3, ry + rh - 12, 3, 5);
      ctx.fillStyle = '#e84a3c';
      ctx.fillRect(rx, ry + 5, 2, 5);
      ctx.fillRect(rx, ry + rh - 12, 2, 5);
    } else {
      ctx.beginPath();
      ctx.roundRect(rx + 4, ry + 9, rw - 8, rh - 19, 3);
      ctx.fill();
      ctx.fillStyle = st.roof;
      ctx.beginPath();
      ctx.roundRect(rx + 6, ry + 16, rw - 12, Math.max(12, rh - 34), 2);
      ctx.fill();
      ctx.fillStyle = '#ffe8a8';
      ctx.fillRect(rx + 5, ry + rh - 3, 5, 3);
      ctx.fillRect(rx + rw - 10, ry + rh - 3, 5, 3);
      ctx.fillStyle = '#e84a3c';
      ctx.fillRect(rx + 5, ry, 5, 2);
      ctx.fillRect(rx + rw - 10, ry, 5, 2);
    }

    // Taxi roof sign
    if (c.kind === 'taxi') {
      ctx.fillStyle = '#20242c';
      ctx.fillRect(rx + rw / 2 - 5, ry + rh / 2 - 4, 10, 6);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(rx + rw / 2 - 4, ry + rh / 2 - 3, 8, 4);
    }

    // Blinking hazard lights on double-parked Shaheens / couriers
    if (c.haz && Math.floor(time * 3.2) % 2 === 0) {
      ctx.fillStyle = '#ffaa22';
      ctx.fillRect(rx - 1, ry + 1, 4, 4);
      ctx.fillRect(rx + rw - 3, ry + 1, 4, 4);
      ctx.fillRect(rx - 1, ry + rh - 6, 4, 4);
      ctx.fillRect(rx + rw - 3, ry + rh - 6, 4, 4);
    }

    // Your car beacon beam when driving out
    if (c.kind === 'you' && drivingOut) {
      const grad = ctx.createLinearGradient(rx + rw, ry, rx + rw + 48, ry);
      grad.addColorStop(0, 'rgba(255, 240, 165, 0.55)');
      grad.addColorStop(1, 'rgba(255, 240, 165, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx + rw, ry + 2, 48, rh - 4);
    }

    // Label badge
    if (st.tag) {
      ctx.fillStyle = c.kind === 'you' ? '#1c1506' : '#101b2a';
      ctx.font = '800 8px system-ui, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.tag, rx + rw / 2, ry + rh / 2 - 0.5);
    }

    // Selection glow & slide arrows
    if (isSel && !drivingOut && !cleared) {
      ctx.strokeStyle = c.kind === 'you' ? '#fff4b0' : '#6fe8d2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(rx - 1.5, ry - 1.5, rw + 3, rh + 3, 7);
      ctx.stroke();
      const { minP, maxP } = boundsFor(idx);
      const pulse = 0.65 + 0.35 * Math.sin(time * 8);
      ctx.fillStyle = `rgba(111, 232, 210, ${pulse.toFixed(2)})`;
      if (horiz) {
        if (minP < pos[idx]) {
          ctx.beginPath();
          ctx.moveTo(rx - 7, ry + rh / 2);
          ctx.lineTo(rx - 2, ry + rh / 2 - 4);
          ctx.lineTo(rx - 2, ry + rh / 2 + 4);
          ctx.closePath();
          ctx.fill();
        }
        if (maxP > pos[idx]) {
          ctx.beginPath();
          ctx.moveTo(rx + rw + 7, ry + rh / 2);
          ctx.lineTo(rx + rw + 2, ry + rh / 2 - 4);
          ctx.lineTo(rx + rw + 2, ry + rh / 2 + 4);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        if (minP < pos[idx]) {
          ctx.beginPath();
          ctx.moveTo(rx + rw / 2, ry - 7);
          ctx.lineTo(rx + rw / 2 - 4, ry - 2);
          ctx.lineTo(rx + rw / 2 + 4, ry - 2);
          ctx.closePath();
          ctx.fill();
        }
        if (maxP > pos[idx]) {
          ctx.beginPath();
          ctx.moveTo(rx + rw / 2, ry + rh + 7);
          ctx.lineTo(rx + rw / 2 - 4, ry + rh + 2);
          ctx.lineTo(rx + rw / 2 + 4, ry + rh + 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function render() {
    if (!ctx) return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // Lounge dark slate backdrop
    ctx.fillStyle = '#0c1320';
    ctx.fillRect(0, 0, W, H);

    // Sidewalk & Ataevler apartment kerb framing around the 6x6 street
    ctx.fillStyle = '#2c3442';
    ctx.beginPath();
    ctx.roundRect(GX - 12, GY - 12, N * CELL + 24, N * CELL + 24, 10);
    ctx.fill();
    ctx.strokeStyle = '#536178';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Decorative sidewalk paving lines & corner plane trees
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= N; i++) {
      ctx.beginPath();
      ctx.moveTo(GX + i * CELL, GY - 12);
      ctx.lineTo(GX + i * CELL, GY);
      ctx.moveTo(GX + i * CELL, GY + N * CELL);
      ctx.lineTo(GX + i * CELL, GY + N * CELL + 12);
      ctx.stroke();
    }

    // Asphalt grid
    ctx.fillStyle = '#1b222e';
    ctx.fillRect(GX, GY, N * CELL, N * CELL);

    // Subtle parking bay markings
    ctx.strokeStyle = 'rgba(185, 205, 232, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i < N; i++) {
      ctx.beginPath();
      ctx.moveTo(GX + i * CELL, GY);
      ctx.lineTo(GX + i * CELL, GY + N * CELL);
      ctx.moveTo(GX, GY + i * CELL);
      ctx.lineTo(GX + N * CELL, GY + i * CELL);
      ctx.stroke();
    }

    // Highlight exit row (row 2)
    ctx.fillStyle = 'rgba(72, 209, 165, 0.08)';
    ctx.fillRect(GX, GY + 2 * CELL, N * CELL, CELL);
    ctx.strokeStyle = 'rgba(255, 211, 92, 0.28)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(GX + 4, GY + 2.5 * CELL);
    ctx.lineTo(GX + N * CELL + 18, GY + 2.5 * CELL);
    ctx.stroke();
    ctx.setLineDash([]);

    // Open bay / Exit lane on right of row 2
    const exitY = GY + 2 * CELL;
    ctx.fillStyle = '#1b222e';
    ctx.fillRect(GX + N * CELL - 1, exitY + 2, 22, CELL - 4);
    const chevX = GX + N * CELL + 4 + ((time * 16) % 10);
    ctx.fillStyle = '#5ee6b8';
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('▶', chevX, exitY + CELL / 2);

    // Plane tree canopies in corners
    for (const [tx, ty] of [[GX - 7, GY - 7], [GX + N * CELL + 7, GY - 7], [GX - 7, GY + N * CELL + 7], [GX + N * CELL + 7, GY + N * CELL + 7]]) {
      ctx.fillStyle = '#29573e';
      ctx.beginPath();
      ctx.arc(tx, ty, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f7d58';
      ctx.beginPath();
      ctx.arc(tx - 1.5, ty - 1.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hint target overlay
    if (hintMove && hintT > 0) {
      const c = cars[hintMove.idx];
      if (c) {
        const hx = GX + (c.dir === 'h' ? hintMove.to : c.x) * CELL + 3;
        const hy = GY + (c.dir === 'v' ? hintMove.to : c.y) * CELL + 3;
        const hw = (c.dir === 'h' ? c.len : 1) * CELL - 6;
        const hh = (c.dir === 'v' ? c.len : 1) * CELL - 6;
        const a = (0.35 + 0.35 * Math.sin(time * 9)).toFixed(2);
        ctx.strokeStyle = `rgba(94, 230, 184, ${a})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(hx, hy, hw, hh);
        ctx.setLineDash([]);
      }
    }

    // Clip cars nicely except when your car drives out to the right
    for (let i = 0; i < cars.length; i++) {
      if (i === 0) continue;
      drawCar(cars[i], vis[i], i, i === selected);
    }
    drawCar(cars[0], vis[0], 0, selected === 0);

    // Honk puff
    if (honk && honk.t > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(honk.t * 2, 0, 1);
      ctx.fillStyle = '#ffd35c';
      ctx.beginPath();
      ctx.roundRect(honk.x - 26, honk.y - 24, 52, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#181408';
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(honk.text, honk.x, honk.y - 16);
      ctx.restore();
    }

    // Right-hand info panel
    const px = 294;
    const py = 28;
    const pw = 172;
    const ph = 244;
    ctx.fillStyle = '#131d31';
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(111, 232, 210, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const lv = LEVELS[levelIdx];
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#6fe8d2';
    ctx.font = '800 9px system-ui, "Segoe UI", sans-serif';
    ctx.fillText(`STREET ${levelIdx + 1} / ${LEVELS.length}`, px + 12, py + 12);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 14px system-ui, "Segoe UI", sans-serif';
    ctx.fillText('TIGHT SPOT', px + 12, py + 24);

    ctx.fillStyle = '#ffd35c';
    ctx.font = '700 10.5px system-ui, "Segoe UI", sans-serif';
    ctx.fillText(lv.name, px + 12, py + 43, pw - 24);

    // Stats grid
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(px + 12, py + 64, pw - 24, 52, 7);
    ctx.fill();

    ctx.fillStyle = '#92aacb';
    ctx.font = '700 8.5px system-ui, sans-serif';
    ctx.fillText('MOVES', px + 20, py + 72);
    ctx.fillText('PAR', px + 76, py + 72);
    ctx.fillText('SCORE', px + 114, py + 72);

    ctx.fillStyle = moves <= lv.par + 1 ? '#5ee6b8' : moves <= lv.par + 4 ? '#ffd35c' : '#ff9982';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText(pad2(moves), px + 20, py + 85);

    ctx.fillStyle = '#dce8f8';
    ctx.fillText(pad2(lv.par), px + 76, py + 85);

    ctx.fillStyle = '#ffd35c';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(String(totalScore), px + 114, py + 88);

    // Goal box
    ctx.fillStyle = 'rgba(94, 230, 184, 0.1)';
    ctx.beginPath();
    ctx.roundRect(px + 12, py + 125, pw - 24, 42, 7);
    ctx.fill();
    ctx.fillStyle = '#5ee6b8';
    ctx.font = '800 8.5px system-ui, sans-serif';
    ctx.fillText('GOAL', px + 20, py + 132);
    ctx.fillStyle = '#dce8f8';
    ctx.font = '600 9.5px system-ui, sans-serif';
    ctx.fillText('Slide the amber car to the', px + 20, py + 144);
    ctx.fillText('open bay on the right.', px + 20, py + 155);

    // Controls summary
    ctx.fillStyle = '#8fa6c8';
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.fillText('Drag cars or click + Arrows', px + 12, py + 178);
    ctx.fillText('Tab: next car   Z: undo', px + 12, py + 191);
    ctx.fillText('R: reset        H: hint', px + 12, py + 204);

    // Street note footer
    ctx.fillStyle = '#b9cbe5';
    ctx.font = 'italic 8.5px system-ui, sans-serif';
    const note = statusT > 0 && statusMsg ? statusMsg : lv.note;
    wrapText(ctx, note, px + 12, py + 220, pw - 24, 11, 2);

    // Top street plate banner
    ctx.fillStyle = 'rgba(200, 218, 244, 0.72)';
    ctx.font = '700 8.5px system-ui, sans-serif';
    ctx.fillText('ATAEVLER · NILÜFER · EXIT TO ATA BULVARI ▶', GX, 5);
  }

  function wrapText(c, text, x, y, maxW, lh, maxLines) {
    const words = String(text).split(' ');
    let line = '';
    let n = 0;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (c.measureText(test).width > maxW && line) {
        c.fillText(line, x, y + n * lh);
        n += 1;
        if (n >= maxLines) return;
        line = w;
      } else {
        line = test;
      }
    }
    if (line && n < maxLines) c.fillText(line, x, y + n * lh);
  }

  function update(dt) {
    if (statusT > 0) statusT -= dt;
    if (hintT > 0) hintT -= dt;
    if (honk) {
      honk.t -= dt;
      if (honk.t <= 0) honk = null;
    }

    if (drivingOut) {
      driveOutT += dt;
      vis[0] = 4 + driveOutT * 4.5;
      if (driveOutT >= 0.68 && !cleared) {
        drivingOut = false;
        showCleared();
      }
      return;
    }

    // Smooth visual interpolation toward grid positions
    const k = 1 - Math.exp(-dt * 20);
    for (let i = 0; i < cars.length; i++) {
      if (drag && drag.idx === i) continue;
      vis[i] += (pos[i] - vis[i]) * k;
      if (Math.abs(vis[i] - pos[i]) < 0.004) vis[i] = pos[i];
    }

    if (keys.hit('Tab', 'KeyE')) {
      selected = (selected + 1) % cars.length;
      chip?.sfx('click');
    } else if (keys.hit('KeyQ')) {
      selected = (selected + cars.length - 1) % cars.length;
      chip?.sfx('click');
    } else if (keys.hit('KeyZ')) {
      undo();
    } else if (keys.hit('KeyR')) {
      loadLevel(levelIdx);
      chip?.sfx('click');
    } else if (keys.hit('KeyH')) {
      askHint();
    } else {
      const c = cars[selected];
      if (c) {
        if (c.dir === 'h') {
          if (keys.hit('ArrowLeft', 'KeyA')) nudge(selected, -1);
          else if (keys.hit('ArrowRight', 'KeyD')) nudge(selected, 1);
        } else {
          if (keys.hit('ArrowUp', 'KeyW')) nudge(selected, -1);
          else if (keys.hit('ArrowDown', 'KeyS')) nudge(selected, 1);
        }
      }
    }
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
      if (cleared) finish();
      else if (paused) resume();
      else openPause();
    } else if (cleared || paused) {
      panelKeys(keys, ov);
    } else if (keys.hit('KeyP')) {
      openPause();
    } else {
      update(dt);
    }
    keys.endFrame();
    render();
  }

  const cleanups = [];
  const on = (t, ev, fn, o) => {
    t.addEventListener(ev, fn, o);
    cleanups.push(() => t.removeEventListener(ev, fn, o));
  };

  on(canvas, 'pointerdown', (e) => {
    if (paused || cleared || drivingOut) return;
    const pt = canvasCoords(e);
    const cell = hitCell(pt.x, pt.y);
    if (!cell) return;
    const g = buildGrid();
    const hit = g[cell.gy * N + cell.gx];
    if (hit !== -1) {
      selected = hit;
      const { minP, maxP } = boundsFor(hit);
      drag = {
        id: e.pointerId,
        idx: hit,
        startPx: pt.x,
        startPy: pt.y,
        origP: pos[hit],
        minP,
        maxP,
        moved: false,
      };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine */
      }
      e.preventDefault();
      return;
    }
    // Click on an empty cell in the selected car's lane -> slide directly there if clear
    const c = cars[selected];
    if (!c) return;
    if (c.dir === 'h' && cell.gy === c.y) {
      const target = cell.gx >= pos[selected] + c.len ? cell.gx - c.len + 1 : cell.gx;
      if (!commitMove(selected, target, true)) triggerHonk(selected, 'Blocked!');
    } else if (c.dir === 'v' && cell.gx === c.x) {
      const target = cell.gy >= pos[selected] + c.len ? cell.gy - c.len + 1 : cell.gy;
      if (!commitMove(selected, target, true)) triggerHonk(selected, 'Blocked!');
    }
  });

  on(canvas, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const pt = canvasCoords(e);
    const c = cars[drag.idx];
    const deltaPx = c.dir === 'h' ? pt.x - drag.startPx : pt.y - drag.startPy;
    if (Math.abs(deltaPx) > 4) drag.moved = true;
    const raw = drag.origP + deltaPx / CELL;
    vis[drag.idx] = clamp(raw, drag.minP, drag.maxP);
  });

  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    const target = clamp(Math.round(vis[d.idx]), d.minP, d.maxP);
    if (target !== d.origP) {
      commitMove(d.idx, target, true);
    } else if (d.moved && d.minP === d.maxP) {
      triggerHonk(d.idx, 'Blocked!');
    }
  };
  on(canvas, 'pointerup', endDrag);
  on(canvas, 'pointercancel', endDrag);
  on(canvas, 'contextmenu', (e) => e.preventDefault());

  on(el, 'click', (e) => {
    const t = e.target && e.target.closest ? e.target.closest('[data-act],[data-quit],[data-p]') : null;
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-quit')) {
      if (!cleared) openPause();
      return;
    }
    const p = t.getAttribute('data-p');
    if (p === 'undo') { undo(); return; }
    if (p === 'reset') { loadLevel(levelIdx); chip?.sfx('click'); return; }
    if (p === 'hint') { askHint(); return; }
    const act = t.getAttribute('data-act');
    if (act === 'resume') resume();
    else if (act === 'next') loadLevel(levelIdx + 1);
    else if (act === 'again') {
      if (allDone) {
        totalScore = 0;
        totalStars = 0;
        streetsCleared = 0;
        awards.length = 0;
        loadLevel(0);
      } else {
        loadLevel(levelIdx);
      }
      chip?.play(songDef);
    } else if (act === 'quit') finish();
  });

  const onBlur = () => {
    keys.clear();
    drag = null;
    if (!cleared && !paused) openPause();
  };
  on(window, 'blur', onBlur);

  const unlock = () => {
    chip?.unlock();
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('pointerdown', unlock, true);
  };
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('pointerdown', unlock, true);
  cleanups.push(() => {
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('pointerdown', unlock, true);
  });

  loadLevel(0);
  chip?.play(songDef);
  raf = requestAnimationFrame(frame);

  return new Promise((res) => {
    resolveFn = res;
  });
}
