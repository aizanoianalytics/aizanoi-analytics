/** Concrete Block: falling-block apartment building. A floor only tops out if its balconies face out. */
import { FINE, clamp, createKeys, pad2, panelKeys } from './common.js';

const W = 256;
const H = 224;
const COLS = 10;
const ROWS = 20;
const BX = 8;
const BY = 12;
const CS = 10;

const PAL = [
  null,
  { a: '#b9664a', b: '#8a4531', win: '#f6d97b' },
  { a: '#d3a968', b: '#a67d44', win: '#f9e9a8' },
  { a: '#7f93a8', b: '#596b7f', win: '#ffe98a' },
  { a: '#8fb59a', b: '#66896d', win: '#f2f0c4' },
  { a: '#d9cdb8', b: '#aa9c84', win: '#ffd98c' },
  { a: '#c47c43', b: '#93582b', win: '#f8e4a2' },
  { a: '#9a9aa0', b: '#6e6e75', win: '#ffe58a' },
];

const SHAPES = [
  { id: 'I', rows: ['####'] },
  { id: 'O', rows: ['##', '##'] },
  { id: 'T', rows: ['###', '.o.'] },
  { id: 'L', rows: ['o.', '#.', '##'] },
  { id: 'J', rows: ['.o', '.#', '##'] },
  { id: 'S', rows: ['.o#', '##.'] },
  { id: 'Z', rows: ['o#.', '.##'] },
];

function normalize(cells, color, id) {
  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  const list = cells.map((c) => ({ x: c.x - minX, y: c.y - minY, b: !!c.b }));
  const w = Math.max(...list.map((c) => c.x)) + 1;
  const h = Math.max(...list.map((c) => c.y)) + 1;
  return { cells: list, w, h, color, id, bal: list.some((c) => c.b) };
}

function parseShape(def, color) {
  const cells = [];
  def.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '#' || ch === 'o') cells.push({ x, y, b: ch === 'o' });
    }
  });
  return normalize(cells, color, def.id);
}

function rotateCW(shape) {
  return normalize(shape.cells.map((c) => ({ x: shape.h - 1 - c.y, y: c.x, b: c.b })), shape.color, shape.id);
}

const PIECES = SHAPES.map((def, i) => {
  const color = i + 1;
  const rots = [parseShape(def, color)];
  for (let k = 1; k < 4; k++) rots.push(rotateCW(rots[k - 1]));
  return { id: def.id, color, rots };
});

const UI = `
<div class="arc-game arc-blocks">
  <canvas class="arc-canvas arc-canvas-hi" width="${W * FINE}" height="${H * FINE}" aria-label="Concrete Block"></canvas>
  <div class="arc-pad" data-pad>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="left" aria-label="Left">&lt;</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="rot" aria-label="Rotate">ROT</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="drop" aria-label="Drop">DROP</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="down" aria-label="Down">v</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="right" aria-label="Right">&gt;</button>
  </div>
  <button type="button" tabindex="-1" class="arc-quit" data-quit>Pause</button>
  <div class="arc-ov" data-ov hidden>
    <div class="arc-card">
      <div class="arc-kicker" data-kicker></div>
      <h2 class="arc-title" data-title></h2>
      <p class="arc-text" data-text></p>
      <div class="arc-acts">
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="again">Build again</button>
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="resume">Carry on</button>
        <button type="button" tabindex="-1" class="arc-btn" data-act="quit">Leave the site</button>
      </div>
    </div>
  </div>
</div>`;

export function playBlocks(host, opt = {}) {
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
  const btnQuit = el.querySelector('[data-act="quit"]');
  const keys = createKeys();
  const art = makeArt();
  if (ctx) ctx.imageSmoothingEnabled = false;

  let raf = 0;
  let last = 0;
  let time = 0;
  let ended = false;
  let paused = false;
  let over = false;
  let resolveFn = () => {};
  let grid = [];
  let slabRows = new Set();
  let bag = [];
  let cur = null;
  let next = null;
  let score = 0;
  let floors = 0;
  let level = 1;
  let combo = 0;
  let gravT = 0;
  let lockT = 0;
  let clearT = 0;
  let clearRows = [];
  let clearGain = 0;
  let msg = '';
  let msgT = 0;
  let shake = 0;
  let hold = { left: 0, right: 0, down: 0 };
  let pad = { left: false, right: false, down: false, rot: false, drop: false };
  let touchFlags = { left: false, right: false, down: false, rot: false, drop: false };

  const songDef = {
    bpm: 122,
    len: 16,
    lead: [72, 0, 76, 0, 79, 76, 0, 72, 74, 0, 77, 0, 81, 77, 74, 0],
    harm: [67, 0, 71, 0, 74, 0, 71, 0, 69, 0, 72, 0, 76, 0, 72, 0],
    bass: [48, 0, 55, 0, 53, 0, 55, 0],
    drums: 'k.h.s.h.k.k.s.h.',
  };
  let state = 'play';

  function refill() {
    bag = PIECES.map((p, i) => i);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = bag[i];
      bag[i] = bag[j];
      bag[j] = t;
    }
  }

  function pull() {
    if (!bag.length) refill();
    return PIECES[bag.pop()];
  }

  function collides(def, rot, pxx, pyy) {
    const s = def.rots[rot];
    for (const c of s.cells) {
      const gx = pxx + c.x;
      const gy = pyy + c.y;
      if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
      if (gy >= 0 && grid[gy][gx]) return true;
    }
    return false;
  }

  function reset() {
    grid = [];
    for (let r = 0; r < ROWS; r++) grid.push(new Array(COLS).fill(null));
    slabRows = new Set();
    bag = [];
    refill();
    next = pull();
    score = 0;
    floors = 0;
    level = 1;
    combo = 0;
    gravT = 0;
    lockT = 0;
    clearT = 0;
    clearRows = [];
    msg = 'Balconies face out to top out a floor';
    msgT = 3;
    shake = 0;
    hold = { left: 0, right: 0, down: 0 };
    over = false;
    paused = false;
    ov.hidden = true;
    state = 'play';
    spawn();
  }

  function spawn() {
    cur = { def: next, rot: 0, x: Math.floor((COLS - next.rots[0].w) / 2), y: -next.rots[0].h + 1 };
    next = pull();
    gravT = 0;
    lockT = 0;
    if (collides(cur.def, 0, cur.x, cur.y)) endGame();
  }

  function tryMove(dx) {
    if (collides(cur.def, cur.rot, cur.x + dx, cur.y)) return false;
    cur.x += dx;
    return true;
  }

  function tryRotate(dir) {
    const nr = (cur.rot + dir + 4) % 4;
    for (const kick of [0, -1, 1, -2, 2]) {
      if (!collides(cur.def, nr, cur.x + kick, cur.y)) {
        cur.rot = nr;
        cur.x += kick;
        return true;
      }
    }
    return false;
  }

  function landingY(piece) {
    let y = piece.y;
    while (!collides(piece.def, piece.rot, piece.x, y + 1) && y < ROWS) y++;
    return y;
  }

  function fullRows(extra) {
    const marks = new Map();
    if (extra) {
      const s = extra.def.rots[extra.rot];
      for (const c of s.cells) {
        const gy = extra.y + c.y;
        const gx = extra.x + c.x;
        if (gy < 0 || gy >= ROWS || gx < 0 || gx >= COLS) continue;
        if (!marks.has(gy)) marks.set(gy, []);
        marks.get(gy).push({ x: gx, b: c.b });
      }
    }
    const good = [];
    const bad = [];
    for (let r = 0; r < ROWS; r++) {
      if (slabRows.has(r)) continue;
      let full = true;
      let buried = false;
      for (let c = 0; c < COLS; c++) {
        let cell = grid[r][c];
        let bb = cell ? cell.b : false;
        if (!cell && marks.has(r)) {
          const hit = marks.get(r).find((m) => m.x === c);
          if (hit) {
            cell = true;
            bb = hit.b;
          }
        }
        if (!cell) {
          full = false;
          break;
        }
        if (bb && c !== 0 && c !== COLS - 1) buried = true;
      }
      if (full) {
        if (buried) bad.push(r);
        else good.push(r);
      }
    }
    return { good, bad };
  }

  function lockPiece() {
    const s = cur.def.rots[cur.rot];
    let above = false;
    for (const c of s.cells) {
      const gy = cur.y + c.y;
      const gx = cur.x + c.x;
      if (gx < 0 || gx >= COLS) continue;
      if (gy < 0) {
        above = true;
        continue;
      }
      grid[gy][gx] = { k: s.color, b: c.b, slab: false };
    }
    chip?.sfx('place');
    const full = fullRows(null);
    for (const r of full.bad) {
      slabRows.add(r);
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (cell) {
          cell.b = false;
          cell.slab = true;
        }
      }
    }
    if (full.bad.length) {
      combo = 0;
      score = Math.max(0, score - 80 * full.bad.length);
      shake = 4;
      chip?.sfx('bad');
      msg = full.bad.length > 1 ? `${full.bad.length} balconies buried — those floors stay` : 'Balcony buried — that floor stays';
      msgT = 2.1;
    }
    if (full.good.length) {
      const g = full.good.length;
      const mult = [0, 1, 2.5, 4.5, 8][Math.min(4, g)] || g * 2;
      combo += 1;
      const gain = Math.round(100 * level * mult) + (combo > 1 ? (combo - 1) * 25 : 0);
      score += gain;
      floors += g;
      clearRows = full.good.slice();
      clearGain = gain;
      clearT = 0.34;
      state = 'clearing';
      chip?.sfx('clear');
      msg = g >= 2 ? `Permit cleared — ${g} floors at once!` : combo > 1 ? `Floor topped out  x${combo}` : 'Floor topped out!';
      msgT = 1.7;
      while (floors >= level * 6) {
        level += 1;
        msg = `Floor ${pad2(level)} — the crane speeds up`;
        msgT = 1.9;
      }
    } else if (!above) {
      spawn();
    }
    if (above) endGame();
  }

  function finishClear() {
    const keep = [];
    for (let r = 0; r < ROWS; r++) if (!clearRows.includes(r)) keep.push(grid[r]);
    while (keep.length < ROWS) keep.unshift(new Array(COLS).fill(null));
    grid = keep;
    const ns = new Set();
    for (const r of slabRows) {
      let below = 0;
      for (const cr of clearRows) if (cr < r) below++;
      ns.add(r - below);
    }
    slabRows = ns;
    clearRows = [];
    state = 'play';
    spawn();
  }

  function endGame() {
    if (over) return;
    over = true;
    state = 'over';
    paused = false;
    cur = null;
    chip?.stop();
    chip?.sfx('lose');
    oKicker.textContent = 'Building topped out';
    oTitle.textContent = `Score ${score}`;
    oText.textContent = `${floors} floor${floors === 1 ? '' : 's'} finished at level ${level}. Not one balcony fell on a passer-by.`;
    btnAgain.hidden = false;
    btnResume.hidden = true;
    ov.hidden = false;
  }

  function openPause() {
    if (over || paused) return;
    paused = true;
    keys.clear();
    chip?.stop();
    oKicker.textContent = 'Site office';
    oTitle.textContent = 'Paused';
    oText.textContent = `Floors topped out: ${floors}. The crane is holding your place.`;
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

  function finish(wonFlag) {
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
    resolveFn({ score, won: !!wonFlag && over && floors >= 4, left: !over });
  }

  function drive(name, held, dt, fn) {
    if (!held) {
      hold[name] = 0;
      return;
    }
    if (hold[name] === 0) {
      fn();
      hold[name] = 0.16;
    } else {
      hold[name] -= dt;
      if (hold[name] <= 0) {
        fn();
        hold[name] = 0.055;
      }
    }
  }

  function update(dt) {
    if (state === 'clearing') {
      clearT -= dt;
      if (clearT <= 0) finishClear();
      return;
    }
    if (!cur) return;
    const left = keys.down('ArrowLeft', 'KeyA') || pad.left || touchFlags.left;
    const right = keys.down('ArrowRight', 'KeyD') || pad.right || touchFlags.right;
    const soft = keys.down('ArrowDown', 'KeyS') || pad.down || touchFlags.down;
    drive('left', left, dt, () => tryMove(-1));
    drive('right', right, dt, () => tryMove(1));
    if (keys.hit('ArrowUp', 'KeyX', 'KeyW') || touchFlags.rot) tryRotate(1);
    if (keys.hit('KeyZ')) tryRotate(-1);
    touchFlags.rot = false;
    if (keys.hit('Space') || touchFlags.drop) {
      touchFlags.drop = false;
      const ly = landingY(cur);
      score += Math.max(0, ly - cur.y) * 2;
      cur.y = ly;
      gravT = 0;
      lockT = 1;
      lockPiece();
      if (over) return;
      return;
    }
    gravT += dt * (soft ? 12 : 1);
    const step = Math.max(0.07, (0.82 / diff) * Math.pow(0.86, level - 1));
    while (gravT >= step) {
      gravT -= step;
      if (!collides(cur.def, cur.rot, cur.x, cur.y + 1)) {
        cur.y++;
        if (soft) score += 1;
        lockT = 0;
      } else {
        break;
      }
    }
    if (collides(cur.def, cur.rot, cur.x, cur.y + 1)) {
      lockT += dt;
      if (lockT >= 0.34) lockPiece();
    } else {
      lockT = 0;
    }
  }

  function drawBlock(x, y, cell, lit) {
    if (!ctx) return;
    if (cell.slab) {
      ctx.fillStyle = '#4a4f5b';
      ctx.fillRect(x, y, CS, CS);
      ctx.fillStyle = '#3a3f49';
      ctx.fillRect(x, y + CS - 2, CS, 2);
      ctx.fillRect(x + 4, y + 2, 1, 5);
      ctx.fillStyle = '#666c79';
      ctx.fillRect(x + 1, y + 1, CS - 2, 1);
      return;
    }
    const p = PAL[cell.k] || PAL[7];
    ctx.fillStyle = p.b;
    ctx.fillRect(x, y, CS, CS);
    ctx.fillStyle = p.a;
    ctx.fillRect(x, y, CS - 1, CS - 2);
    ctx.fillStyle = p.b;
    ctx.fillRect(x + CS - 1, y, 1, CS);
    ctx.fillStyle = lit ? p.win : '#2a3140';
    ctx.fillRect(x + 2, y + 3, 4, 3);
    if (cell.b) {
      ctx.fillStyle = '#f2efe6';
      ctx.fillRect(x + 1, y + 1, CS - 2, 1);
      for (let i = 1; i < CS - 1; i += 2) ctx.fillRect(x + i, y + 1, 1, 4);
      ctx.fillStyle = cell.buriedWarn ? '#ff7a5a' : '#ffe27a';
      ctx.fillRect(x + 1, y + 6, CS - 2, 1);
    }
  }

  function drawPanel() {
    if (!ctx) return;
    const X = 118;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(9,14,26,0.84)';
    ctx.fillRect(X - 4, 12, 134, 200);
    ctx.strokeStyle = 'rgba(150,180,225,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(X - 3.5, 12.5, 133, 199);
    ctx.fillStyle = '#ffd35c';
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.fillText('CONCRETE', X + 2, 19);
    ctx.fillText('BLOCK', X + 2, 31);
    ctx.fillStyle = '#9fb6d8';
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillText('ATAEVLER RENEWAL', X + 2, 45);
    ctx.fillStyle = '#9fb6d8';
    ctx.fillText('SCORE', X + 2, 60);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px "Courier New", monospace';
    ctx.fillText(String(score), X + 2, 69);
    ctx.font = 'bold 8px "Courier New", monospace';
    ctx.fillStyle = '#c6d8f2';
    ctx.fillText(`FLOORS  ${pad2(floors)}`, X + 2, 90);
    ctx.fillText(`LEVEL   ${pad2(level)}`, X + 2, 101);
    if (combo > 1) {
      ctx.fillStyle = '#8affb0';
      ctx.fillText(`STREAK x${combo}`, X + 2, 112);
    }
    ctx.fillStyle = '#9fb6d8';
    ctx.fillText('NEXT', X + 2, 126);
    ctx.fillStyle = 'rgba(20,30,52,0.9)';
    ctx.fillRect(X + 2, 136, 58, 40);
    ctx.strokeStyle = 'rgba(150,180,225,0.28)';
    ctx.strokeRect(X + 2.5, 136.5, 57, 39);
    if (next) {
      const s = next.rots[0];
      const ox = X + 2 + Math.floor((58 - s.w * 8) / 2);
      const oy = 136 + Math.floor((40 - s.h * 8) / 2);
      for (const c of s.cells) {
        drawBlock(ox + c.x * 8, oy + c.y * 8, { k: s.color, b: c.b }, true);
      }
    }
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(X + 66, 138, 8, 2);
    ctx.fillStyle = '#b9cbe6';
    ctx.font = 'bold 6px "Courier New", monospace';
    ctx.fillText('BALCONY', X + 78, 136);
    ctx.fillText('FACES OUT', X + 78, 144);
    ctx.fillStyle = '#ff9c86';
    ctx.fillText('BURIED KILLS', X + 66, 156);
    ctx.fillText('THAT FLOOR', X + 66, 164);
    ctx.fillStyle = '#9fb6d8';
    ctx.fillText('A/D  MOVE', X + 2, 182);
    ctx.fillText('W  ROTATE  SPACE', X + 2, 192);
    ctx.fillText('P  PAUSE', X + 2, 202);
  }

  function render() {
    if (!ctx) return;
    const sx = shake > 0 ? Math.round(Math.sin(time * 90) * shake) : 0;
    const sy = shake > 0 ? Math.round(Math.cos(time * 70) * shake * 0.7) : 0;
    ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(art.bg, 0, 0);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.fillStyle = '#121826';
    ctx.fillRect(BX - 2, BY - 2, COLS * CS + 4, ROWS * CS + 4);
    ctx.fillStyle = '#1c2538';
    ctx.fillRect(BX, BY, COLS * CS, ROWS * CS);
    ctx.fillStyle = 'rgba(120,150,200,0.10)';
    for (let c = 1; c < COLS; c++) ctx.fillRect(BX + c * CS, BY, 1, ROWS * CS);
    for (let r = 1; r < ROWS; r++) ctx.fillRect(BX, BY + r * CS, COLS * CS, 1);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (!cell) continue;
        const lit = (r * 7 + c * 13) % 5 !== 0;
        drawBlock(BX + c * CS, BY + r * CS, cell, lit);
      }
    }
    if (state === 'clearing') {
      const a = (0.3 + 0.35 * Math.sin(time * 42)).toFixed(2);
      ctx.fillStyle = `rgba(255,240,180,${a})`;
      for (const r of clearRows) ctx.fillRect(BX, BY + r * CS, COLS * CS, CS);
    }
    if (cur && !over && state === 'play') {
      const gy = landingY(cur);
      const check = fullRows({ def: cur.def, rot: cur.rot, x: cur.x, y: gy });
      for (const r of check.bad) {
        const a = (0.2 + 0.16 * Math.sin(time * 16)).toFixed(2);
        ctx.fillStyle = `rgba(255,90,70,${a})`;
        ctx.fillRect(BX, BY + r * CS, COLS * CS, CS);
      }
      for (const r of check.good) {
        ctx.fillStyle = 'rgba(140,255,170,0.16)';
        ctx.fillRect(BX, BY + r * CS, COLS * CS, CS);
      }
      const gs = cur.def.rots[cur.rot];
      ctx.fillStyle = 'rgba(220,235,255,0.16)';
      for (const c of gs.cells) {
        const r = gy + c.y;
        if (r < 0) continue;
        ctx.fillRect(BX + (cur.x + c.x) * CS + 1, BY + r * CS + 1, CS - 2, CS - 2);
      }
      for (const c of gs.cells) {
        const r = cur.y + c.y;
        if (r < 0) continue;
        const gx = cur.x + c.x;
        const warn = c.b && (gx === 0 || gx === COLS - 1) === false && check.bad.includes(gy + c.y);
        drawBlock(BX + gx * CS, BY + r * CS, { k: gs.color, b: c.b, buriedWarn: warn }, true);
      }
    }
    drawPanel();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 8px "Courier New", monospace';
    if (msgT > 0 && msg) {
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(msg, W / 2, 2);
    } else {
      ctx.fillStyle = 'rgba(200,215,240,0.6)';
      ctx.fillText('CIVCIV ARENA  ·  ATAEVLER  ·  240HZ', W / 2, 2);
    }
    ctx.textAlign = 'left';
  }

  function frame(now) {
    if (ended) return;
    raf = requestAnimationFrame(frame);
    let dt = last ? (now - last) / 1000 : 0;
    last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;
    time += dt;
    if (msgT > 0) msgT -= dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 14);
    if (keys.hit('Escape')) {
      if (over) finish(true);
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
    pad.left = pad.right = pad.down = false;
    for (const k of padPtr.values()) if (k in pad) pad[k] = true;
  }
  const onPadDown = (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-k]') : null;
    if (!b) return;
    e.preventDefault();
    const k = b.getAttribute('data-k');
    padPtr.set(e.pointerId, k);
    if (k === 'rot') touchFlags.rot = true;
    if (k === 'drop') touchFlags.drop = true;
    updatePad();
    try {
      b.setPointerCapture(e.pointerId);
    } catch (err) {
      /* pointer capture not available */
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
    else if (act === 'quit') finish(over);
  };
  el.addEventListener('click', onClick);
  el.addEventListener('contextmenu', (e) => e.preventDefault());

  const _finish = finish;
  finish = function (wonFlag) {
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('pointerdown', unlock, true);
    el.removeEventListener('click', onClick);
    _finish(wonFlag);
  };

  reset();
  chip?.play(songDef);
  raf = requestAnimationFrame(frame);

  return new Promise((res) => {
    resolveFn = res;
  });
}

function makeArt() {
  const bg = document.createElement('canvas');
  bg.width = W;
  bg.height = H;
  const x = bg.getContext('2d');
  const bands = ['#1a2644', '#22345a', '#2f4772', '#48608a', '#7a7fa4', '#d09272', '#e6b37a'];
  const bh = Math.ceil(H / bands.length);
  bands.forEach((col, i) => {
    x.fillStyle = col;
    x.fillRect(0, i * bh, W, bh + 1);
  });
  x.fillStyle = '#c97f5c';
  x.beginPath();
  x.arc(200, 118, 26, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#2a3b5c';
  x.beginPath();
  x.moveTo(0, 150);
  x.lineTo(40, 128);
  x.lineTo(78, 142);
  x.lineTo(120, 118);
  x.lineTo(168, 140);
  x.lineTo(220, 126);
  x.lineTo(256, 138);
  x.lineTo(256, 224);
  x.lineTo(0, 224);
  x.closePath();
  x.fill();
  x.fillStyle = '#1c2941';
  for (let i = 0; i < 34; i++) {
    const bw = 6 + ((i * 7) % 9);
    const bh2 = 8 + ((i * 11) % 26);
    x.fillRect((i * 19) % W, 150 - bh2 + 20, bw, bh2);
    x.fillStyle = ((i * 5) % 4) === 0 ? '#ffd77a' : '#1c2941';
    if ((i * 5) % 4 === 0) x.fillRect(((i * 19) % W) + 2, 150 - bh2 + 23, 2, 2);
    x.fillStyle = '#1c2941';
  }
  x.fillStyle = '#18233a';
  x.fillRect(230, 60, 3, 100);
  x.fillRect(206, 60, 30, 3);
  x.fillStyle = '#ffd35c';
  x.fillRect(230, 56, 3, 3);
  return { bg };
}
