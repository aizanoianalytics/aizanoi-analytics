/** Dust Street: a small raycast shooter. First to five rounds, four a side, money and a buy phase. */
import { FINE, clamp, createKeys, fmtTime, pad2, panelKeys } from './common.js';

const W = 320;
const H = 180;
const MAP = [
  '111111111111111111111111',
  '100000001000000000000001',
  '100000001000000000000001',
  '100000001111000011110001',
  '100000001000000000000001',
  '122200001000111000011001',
  '100000001000100000000001',
  '100000001000100000000001',
  '111100001111100001110001',
  '100000000000000000000001',
  '100000000000000000000001',
  '133300001100000000011101',
  '100000001000000000000001',
  '100000001000111110000001',
  '100000001000100010000001',
  '100000000000100010000001',
  '111100001100100010000001',
  '100000001000100000000001',
  '100000001000111110000001',
  '100000001000000000000001',
  '144400001000000000000001',
  '100000001000000000000001',
  '100000000000000000000001',
  '111111111111111111111111',
];
const MW = 24;
const MH = 24;

const WEAPONS = {
  pistol: { name: 'Sidearm', dmg: 34, cd: 0.3, spread: 0.016, mag: 12, reload: 1.05, auto: false, sfx: 'shoot' },
  smg: { name: 'Swallow SMG', dmg: 19, cd: 0.085, spread: 0.052, mag: 30, reload: 1.35, auto: true, sfx: 'shoot' },
  rifle: { name: 'Eagle Rifle', dmg: 58, cd: 0.42, spread: 0.006, mag: 10, reload: 1.8, auto: false, sfx: 'shotgun' },
};

const PAD_BUY = [['PadX', 'X'], ['PadY', 'Y'], ['PadLB', 'LB'], ['PadRB', 'RB']];
const BUY = [
  { key: 'smg', label: 'SMG', cost: 1200, kind: 'weapon', note: 'sprays, quick' },
  { key: 'rifle', label: 'Rifle', cost: 2700, kind: 'weapon', note: 'slow, hurts' },
  { key: 'armor', label: 'Armour', cost: 650, kind: 'armor', note: '+100 plate' },
  { key: 'medkit', label: 'Medkit', cost: 500, kind: 'heal', note: 'back to full' },
];

const ALLY_SPAWNS = [[4.5, 22.5], [2.5, 22.5], [6.5, 22.5], [10.5, 22.5]];
const ENEMY_SPAWNS = [[4.5, 1.5], [2.5, 1.5], [6.5, 1.5], [16.5, 1.5]];
const BOT_NAMES = ['Cengiz', 'Oğuz', 'Barış', 'Zafer', 'Tolga', 'Serkan', 'Kemal'];
const ROUNDS_TO_WIN = 5;
const BUY_TIME = 8;
const ROUND_TIME = 80;

function makeTex(draw) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const x = c.getContext('2d');
  if (x) draw(x);
  return c;
}

function makeTextures() {
  const tex = [null];
  tex[1] = makeTex((x) => {
    x.fillStyle = '#6b5a4e';
    x.fillRect(0, 0, 32, 32);
    for (let r = 0; r < 8; r++) {
      const off = r % 2 ? 4 : 0;
      for (let c = -1; c < 3; c++) {
        const v = (r * 13 + c * 7) & 3;
        x.fillStyle = ['#9a4f3c', '#a85a44', '#8d4634', '#b0644c'][v];
        x.fillRect(c * 16 + off + 1, r * 4 + 1, 14, 3);
      }
    }
  });
  tex[2] = makeTex((x) => {
    x.fillStyle = '#d6c391';
    x.fillRect(0, 0, 32, 32);
    for (let i = 0; i < 22; i++) {
      x.fillStyle = i % 3 ? 'rgba(150,125,80,0.25)' : 'rgba(255,240,200,0.3)';
      x.fillRect((i * 11) % 30, (i * 17) % 30, 2 + (i % 4), 1 + (i % 3));
    }
    x.fillStyle = 'rgba(90,75,55,0.45)';
    x.fillRect(6, 9, 1, 7);
    x.fillRect(7, 15, 1, 3);
    x.fillRect(23, 20, 1, 6);
    x.fillStyle = 'rgba(70,60,50,0.3)';
    x.fillRect(0, 30, 32, 2);
  });
  tex[3] = makeTex((x) => {
    x.fillStyle = '#4f6278';
    x.fillRect(0, 0, 32, 32);
    for (let y = 0; y < 28; y += 3) {
      x.fillStyle = '#3e4f63';
      x.fillRect(0, y, 32, 1);
      x.fillStyle = '#627892';
      x.fillRect(0, y + 1, 32, 1);
    }
    x.fillStyle = '#2f3d4e';
    x.fillRect(0, 28, 32, 4);
    x.fillStyle = '#e8d06a';
    x.fillRect(5, 12, 9, 6);
    x.fillStyle = '#c94a3a';
    x.fillRect(17, 14, 8, 4);
    x.fillStyle = '#ffffff';
    x.fillRect(6, 13, 3, 2);
    x.fillRect(10, 15, 2, 1);
  });
  tex[4] = makeTex((x) => {
    x.fillStyle = '#96979c';
    x.fillRect(0, 0, 32, 32);
    x.fillStyle = '#7c7d84';
    x.fillRect(0, 15, 32, 2);
    x.fillRect(15, 0, 2, 32);
    for (let i = 0; i < 16; i++) {
      x.fillStyle = i % 2 ? 'rgba(70,70,78,0.3)' : 'rgba(200,200,205,0.25)';
      x.fillRect((i * 7) % 30, (i * 5) % 30, 3, 2);
    }
    x.fillStyle = '#6a6b72';
    x.fillRect(2, 2, 2, 2);
    x.fillRect(26, 18, 2, 2);
    x.fillRect(8, 24, 2, 2);
  });
  tex[5] = makeTex((x) => {
    x.fillStyle = '#3b2f2d';
    x.fillRect(0, 0, 32, 32);
    x.fillStyle = '#b8453a';
    x.fillRect(0, 0, 32, 6);
    x.fillStyle = '#f1e3c4';
    x.fillRect(2, 2, 5, 2);
    x.fillRect(9, 2, 3, 2);
    x.fillRect(14, 2, 6, 2);
    x.fillRect(22, 2, 4, 2);
    x.fillStyle = '#243542';
    x.fillRect(2, 8, 18, 20);
    x.fillStyle = '#3d5a68';
    x.fillRect(3, 9, 16, 8);
    x.fillStyle = '#d8a94a';
    x.fillRect(4, 18, 4, 4);
    x.fillRect(9, 19, 4, 3);
    x.fillRect(14, 17, 4, 5);
    x.fillStyle = '#5a3e2e';
    x.fillRect(22, 8, 8, 22);
    x.fillStyle = '#8a6a4a';
    x.fillRect(23, 9, 6, 19);
    x.fillStyle = '#e8d06a';
    x.fillRect(28, 19, 1, 2);
  });
  return tex;
}

function makeBotTex(jacket, trim, cap) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 24;
  const x = c.getContext('2d');
  if (!x) return c;
  const r = (col, rx, ry, rw, rh) => {
    x.fillStyle = col;
    x.fillRect(rx, ry, rw, rh);
  };
  r('#2f3d55', 4, 16, 3, 7);
  r('#2f3d55', 9, 16, 3, 7);
  r('#1d222b', 3, 22, 5, 2);
  r('#1d222b', 8, 22, 5, 2);
  r(jacket, 3, 8, 10, 9);
  r(trim, 3, 8, 10, 2);
  r(trim, 7, 10, 2, 7);
  r(jacket, 1, 9, 2, 6);
  r(jacket, 13, 9, 2, 6);
  r('#d9b38a', 1, 14, 2, 2);
  r('#d9b38a', 13, 14, 2, 2);
  r('#262a33', 8, 13, 7, 2);
  r('#d9b38a', 5, 3, 6, 5);
  r(cap, 4, 1, 8, 3);
  r(cap, 10, 3, 2, 1);
  r('#20242c', 6, 5, 1, 1);
  r('#20242c', 9, 5, 1, 1);
  return c;
}

const UI = `
<div class="arc-game arc-counter">
  <canvas class="arc-canvas arc-canvas-hi" width="${W * FINE}" height="${H * FINE}" aria-label="Dust Street"></canvas>
  <div class="arc-pad arc-pad-c" data-pad>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="sl" aria-label="Strafe left">L</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="fwd" aria-label="Forward">FWD</button>
    <button type="button" tabindex="-1" class="arc-pad-btn" data-k="sr" aria-label="Strafe right">R</button>
    <button type="button" tabindex="-1" class="arc-pad-btn arc-pad-gas" data-k="fire" aria-label="Fire">FIRE</button>
  </div>
  <button type="button" tabindex="-1" class="arc-quit" data-quit>Pause</button>
  <div class="arc-ov" data-ov hidden>
    <div class="arc-card">
      <div class="arc-kicker" data-kicker></div>
      <h2 class="arc-title" data-title></h2>
      <p class="arc-text" data-text></p>
      <div class="arc-acts">
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="again">Back to the street</button>
        <button type="button" tabindex="-1" class="arc-btn arc-primary" data-act="resume">Carry on</button>
        <button type="button" tabindex="-1" class="arc-btn" data-act="quit">Leave the street</button>
      </div>
    </div>
  </div>
</div>`;

export function playCounter(host, opt = {}) {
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
  const tex = makeTextures();
  const botTex = [makeBotTex('#3f6fa8', '#dfe9f5', '#2a4a76'), makeBotTex('#a8463a', '#f0d8a0', '#6e2a24')];
  if (ctx) ctx.imageSmoothingEnabled = false;

  const songDef = {
    bpm: 132,
    len: 16,
    wave: 'sawtooth',
    hold: 1.1,
    lead: [57, 0, 60, 0, 64, 0, 63, 62, 60, 0, 57, 0, 55, 0, 57, 0],
    bass: [33, 33, 40, 33, 36, 33, 40, 33],
    drums: 'k.hks.hkk.hks.h.',
  };

  const zbuf = new Float32Array(W);
  let raf = 0;
  let last = 0;
  let time = 0;
  let ended = false;
  let paused = false;
  let over = false;
  let resolveFn = () => {};
  let state = 'buy';
  let round = 0;
  let wins = [0, 0];
  let money = 800;
  let roundT = 0;
  let buyT = 0;
  let endT = 0;
  let endMsg = '';
  let endWon = false;
  let flash = '';
  let flashT = 0;
  let hitMark = 0;
  let hurtT = 0;
  let recoil = 0;
  let shotsFx = 0;
  let message = '';
  let feed = [];
  let locked = false;
  let firing = false;
  let firingEdge = false;
  let fireDirect = false;
  let bots = [];
  let pl = null;
  let padPtr = new Map();
  const pad = { sl: false, sr: false, fwd: false, fire: false };
  const look = { drag: false, id: -1, lx: 0, ly: 0 };

  let finalScore = 0;

  function isWall(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= MW || cy >= MH) return true;
    return MAP[cy].charCodeAt(cx) !== 48;
  }

  function free(x, y, r) {
    return !isWall(Math.floor(x - r), Math.floor(y - r)) && !isWall(Math.floor(x + r), Math.floor(y - r)) && !isWall(Math.floor(x - r), Math.floor(y + r)) && !isWall(Math.floor(x + r), Math.floor(y + r));
  }

  function los(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const d = Math.hypot(dx, dy);
    const steps = Math.ceil(d / 0.12);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (isWall(Math.floor(ax + dx * t), Math.floor(ay + dy * t))) return false;
    }
    return true;
  }

  function bfsPath(sx, sy, tx, ty) {
    if (sx === tx && sy === ty) return [];
    const prev = new Int16Array(MW * MH).fill(-1);
    const start = sy * MW + sx;
    const goal = ty * MW + tx;
    prev[start] = start;
    const q = [start];
    let head = 0;
    let found = false;
    while (head < q.length) {
      const cur = q[head++];
      if (cur === goal) {
        found = true;
        break;
      }
      const cx = cur % MW;
      const cy = (cur / MW) | 0;
      for (const o of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + o[0];
        const ny = cy + o[1];
        if (nx < 0 || ny < 0 || nx >= MW || ny >= MH || isWall(nx, ny)) continue;
        const nk = ny * MW + nx;
        if (prev[nk] !== -1) continue;
        prev[nk] = cur;
        q.push(nk);
      }
    }
    if (!found) return [];
    const path = [];
    let cur = goal;
    while (cur !== start) {
      path.push({ x: (cur % MW) + 0.5, y: ((cur / MW) | 0) + 0.5 });
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  function addFeed(text) {
    feed.push({ text, t: 3.4 });
    if (feed.length > 4) feed.shift();
  }

  function makeBot(i) {
    const team = i < 3 ? 0 : 1;
    const spawn = team === 0 ? ALLY_SPAWNS[i + 1] : ENEMY_SPAWNS[i - 3];
    const name = team === 0 ? ['Cengiz', 'Oğuz', 'Barış'][i] : ['Zafer', 'Tolga', 'Serkan', 'Kemal'][i - 3];
    return {
      id: i, team, name,
      x: spawn[0], y: spawn[1], ang: team === 0 ? -Math.PI / 2 : Math.PI / 2,
      hp: 100, alive: true, fireCd: 0, thinkT: Math.random() * 0.2, path: [], pathT: 0,
      strafe: 1, strafeT: 0, target: null, hasLos: false, bob: Math.random() * 6, hitT: 0, moving: false,
    };
  }

  function resetBots() {
    bots = [];
    for (let i = 0; i < 7; i++) bots.push(makeBot(i));
  }

  function startRound() {
    round += 1;
    state = 'buy';
    buyT = BUY_TIME;
    roundT = 0;
    firing = false;
    firingEdge = false;
    pl.x = ALLY_SPAWNS[0][0];
    pl.y = ALLY_SPAWNS[0][1];
    pl.ang = -Math.PI / 2;
    // Wounds of a round you lived through stay with you: that is what the medkit is for.
    if (!pl.alive) pl.hp = 100;
    pl.alive = true;
    if (pl.lostGun) {
      pl.gun = 'pistol';
      pl.lostGun = false;
    }
    pl.mag = WEAPONS[pl.gun].mag;
    pl.reloadT = 0;
    pl.fireT = 0;
    pl.moving = false;
    recoil = 0;
    resetBots();
    flash = `ROUND ${round} — buy now, then Enter`;
    flashT = 2.4;
    feed = [];
    chip?.play(songDef);
  }

  function startLive() {
    state = 'live';
    roundT = ROUND_TIME;
    buyT = 0;
    firingEdge = false;
    flash = 'GO GO GO';
    flashT = 1.1;
  }

  function startMatch() {
    over = false;
    paused = false;
    ov.hidden = true;
    wins = [0, 0];
    round = 0;
    money = 800;
    feed = [];
    flash = '';
    finalScore = 0;
    pl = { x: 4.5, y: 22.5, ang: -Math.PI / 2, hp: 100, armor: 0, gun: 'pistol', mag: 12, reloadT: 0, fireT: 0, kills: 0, deaths: 0, alive: true, lostGun: false, moving: false };
    startRound();
  }

  function currentScore() {
    return money + wins[0] * 500 + (pl ? pl.kills * 100 : 0);
  }

  function checkRound() {
    if (state !== 'live') return;
    const allyAlive = (pl.alive ? 1 : 0) + bots.filter((b) => b.team === 0 && b.alive).length;
    const enemyAlive = bots.filter((b) => b.team === 1 && b.alive).length;
    if (enemyAlive === 0) endRound(0);
    else if (allyAlive === 0) endRound(1);
  }

  function endRound(winner) {
    if (state !== 'live') return;
    state = 'roundEnd';
    endT = wins[0] + wins[1] === 0 ? 3.2 : 3.0;
    endWon = winner === 0;
    endMsg = endWon ? 'Street secured' : 'Alley lost';
    wins[winner] += 1;
    const bonus = endWon ? 2700 : 1400;
    money += bonus;
    if (!pl.alive) pl.lostGun = true;
    if (wins[0] >= ROUNDS_TO_WIN || wins[1] >= ROUNDS_TO_WIN) endT = 2.4;
    flash = endWon ? `ROUND WON  +$${bonus}` : `ROUND LOST  +$${bonus}`;
    flashT = 2.8;
    firing = false;
    firingEdge = false;
    chip?.sfx(endWon ? 'win' : 'lose');
  }

  function endMatch() {
    over = true;
    state = 'over';
    paused = false;
    chip?.stop();
    const won = wins[0] > wins[1];
    finalScore = currentScore();
    oKicker.textContent = won ? 'Dust Street is yours' : 'Dust Street stays theirs';
    oTitle.textContent = `${won ? 'Victory' : 'Defeat'}  ${wins[0]}–${wins[1]}`;
    oText.textContent = `${pl.kills} confirmed, flattened ${pl.deaths} time${pl.deaths === 1 ? '' : 's'}, $${money} left in the tin. Final score ${finalScore}.`;
    btnAgain.hidden = false;
    btnResume.hidden = true;
    ov.hidden = false;
    chip?.sfx(won ? 'win' : 'lose');
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch (e) {
        /* nothing to release */
      }
    }
  }

  function damagePlayer(dmg, from) {
    if (!pl.alive || state !== 'live') return;
    let take = dmg;
    if (pl.armor > 0) {
      const absorbed = Math.min(pl.armor, take * 0.5);
      pl.armor -= absorbed;
      take -= absorbed;
    }
    pl.hp -= take;
    hurtT = 0.42;
    chip?.sfx('hurt');
    if (pl.hp <= 0) {
      pl.hp = 0;
      pl.alive = false;
      pl.deaths += 1;
      addFeed(`${from ? from.name : 'The street'} dropped you`);
      checkRound();
    }
  }

  function damageBot(bot, dmg, by) {
    if (!bot.alive || state !== 'live') return;
    bot.hp -= dmg;
    bot.hitT = 0.12;
    if (by === 'you') hitMark = 0.16;
    if (bot.hp > 0) return;
    bot.alive = false;
    bot.hp = 0;
    if (by === 'you') {
      money += 300;
      pl.kills += 1;
      addFeed(`You dropped ${bot.name}  +$300`);
      chip?.sfx('coin');
    } else if (by && by.name) {
      addFeed(`${by.name} dropped ${bot.name}`);
    }
    checkRound();
  }

  function buy(idx) {
    if (state !== 'buy' || !pl.alive) return;
    const item = BUY[idx];
    if (!item) return;
    if (money < item.cost) {
      chip?.sfx('bad');
      flash = 'Not enough money';
      flashT = 1.1;
      return;
    }
    if (item.kind === 'weapon') {
      if (pl.gun === item.key) {
        chip?.sfx('bad');
        return;
      }
      money -= item.cost;
      pl.gun = item.key;
      pl.mag = WEAPONS[item.key].mag;
      pl.reloadT = 0;
      flash = `Bought the ${WEAPONS[item.key].name}`;
    } else if (item.kind === 'armor') {
      if (pl.armor >= 100) {
        chip?.sfx('bad');
        return;
      }
      money -= item.cost;
      pl.armor = 100;
      flash = 'Plate on';
    } else {
      if (pl.hp >= 100) {
        chip?.sfx('bad');
        return;
      }
      money -= item.cost;
      pl.hp = 100;
      flash = 'Patched up';
    }
    flashT = 1.3;
    chip?.sfx('buy');
  }

  function playerShoot() {
    const wp = WEAPONS[pl.gun];
    if (!pl.alive || state !== 'live' || pl.reloadT > 0 || pl.fireT > 0) return;
    if (pl.mag <= 0) {
      pl.reloadT = wp.reload;
      chip?.sfx('reload');
      return;
    }
    pl.mag -= 1;
    pl.fireT = wp.cd;
    recoil = Math.min(1, recoil + 0.7);
    shotsFx = 0.07;
    chip?.sfx(wp.sfx);
    const spread = wp.spread * (1 + (pl.moving ? 1.1 : 0));
    const a = pl.ang + (Math.random() - 0.5) * 2 * spread;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let t = 0.2;
    let hitBot = null;
    while (t < 28) {
      const px2 = pl.x + dx * t;
      const py2 = pl.y + dy * t;
      if (isWall(Math.floor(px2), Math.floor(py2))) break;
      for (const b of bots) {
        if (!b.alive || b.team === 0) continue;
        const ex = b.x - px2;
        const ey = b.y - py2;
        if (ex * ex + ey * ey < 0.115) {
          hitBot = b;
          break;
        }
      }
      if (hitBot) break;
      t += 0.065;
    }
    if (hitBot) damageBot(hitBot, wp.dmg, 'you');
    if (pl.mag <= 0) {
      pl.reloadT = wp.reload;
      chip?.sfx('reload');
    }
    if (!wp.auto) firingEdge = false;
  }

  function updatePlayer(dt) {
    const wp = WEAPONS[pl.gun];
    if (pl.fireT > 0) pl.fireT -= dt;
    if (pl.reloadT > 0) {
      pl.reloadT -= dt;
      if (pl.reloadT <= 0) {
        pl.mag = wp.mag;
        pl.reloadT = 0;
      }
    }
    if (!pl.alive) return;
    const sp = keys.down('ShiftLeft', 'ShiftRight') ? 3.4 : 2.5;
    let mf = (keys.down('KeyW', 'ArrowUp') || pad.fwd ? 1 : 0) - (keys.down('KeyS', 'ArrowDown') ? 1 : 0);
    let ms = (keys.down('KeyD') ? 1 : 0) - (keys.down('KeyA') ? 1 : 0) + (pad.sr ? 1 : 0) - (pad.sl ? 1 : 0);
    const turn = (keys.down('ArrowRight') ? 1 : 0) - (keys.down('ArrowLeft') ? 1 : 0);
    pl.ang += turn * 2.4 * dt;
    const len = Math.hypot(mf, ms);
    pl.moving = len > 0.01;
    if (len > 0.01) {
      mf /= len;
      ms /= len;
      const dx = Math.cos(pl.ang);
      const dy = Math.sin(pl.ang);
      const vx = (dx * mf - dy * ms) * sp * dt;
      const vy = (dy * mf + dx * ms) * sp * dt;
      if (free(pl.x + vx, pl.y, 0.22)) pl.x += vx;
      if (free(pl.x, pl.y + vy, 0.22)) pl.y += vy;
    }
    for (const b of bots) {
      if (!b.alive) continue;
      const dx = pl.x - b.x;
      const dy = pl.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 0.36 && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (0.6 - d) * 0.5;
        const nx = pl.x + (dx / d) * push;
        const ny = pl.y + (dy / d) * push;
        if (free(nx, ny, 0.22)) {
          pl.x = nx;
          pl.y = ny;
        }
      }
    }
    const wantFire = state === 'live' && (firing || pad.fire || keys.down('Space'));
    if (wantFire && (wp.auto || firingEdge || pad.fire || keys.down('Space'))) playerShoot();
    if (keys.hit('KeyR') && pl.reloadT <= 0 && pl.mag < wp.mag) {
      pl.reloadT = wp.reload;
      chip?.sfx('reload');
    }
  }

  function botFire(b, isPlayer, tx, ty, targetBot) {
    const dist = Math.hypot(tx - b.x, ty - b.y);
    const acc = clamp(0.78 - dist * 0.045, 0.14, 0.72) * (0.78 + 0.22 * clamp(diff, 0.5, 1.4));
    if (Math.random() < acc) {
      const dmg = 8 + Math.random() * 7;
      if (isPlayer) damagePlayer(dmg, b);
      else if (targetBot) damageBot(targetBot, dmg, b);
    }
    chip?.sfx('shoot');
  }

  function updateBot(b, dt) {
    if (!b.alive) return;
    b.bob += dt;
    if (b.fireCd > 0) b.fireCd -= dt;
    if (b.hitT > 0) b.hitT -= dt;
    b.thinkT -= dt;
    b.strafeT -= dt;
    if (b.thinkT <= 0) {
      b.thinkT = 0.3 + Math.random() * 0.2;
      const enemies = bots.filter((o) => o.alive && o.team !== b.team);
      if (b.team === 1 && pl.alive) enemies.push({ x: pl.x, y: pl.y, isPlayer: true, alive: true, name: 'you' });
      let best = null;
      let bestScore = 1e9;
      let bestLos = false;
      for (const e of enemies) {
        const d = Math.hypot(e.x - b.x, e.y - b.y);
        const has = los(b.x, b.y, e.x, e.y);
        const sc = d - (has ? 6 : 0);
        if (sc < bestScore) {
          bestScore = sc;
          best = e;
          bestLos = has;
        }
      }
      b.target = best;
      b.hasLos = best ? bestLos : false;
    }
    const tgt = b.target;
    if (!tgt || !tgt.alive || (tgt.isPlayer && !pl.alive)) {
      b.moving = false;
      return;
    }
    const tx = tgt.x;
    const ty = tgt.y;
    const dx = tx - b.x;
    const dy = ty - b.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    let diffA = Math.atan2(dy, dx) - b.ang;
    while (diffA > Math.PI) diffA -= Math.PI * 2;
    while (diffA < -Math.PI) diffA += Math.PI * 2;
    b.ang += clamp(diffA, -1, 1) * 6 * dt;
    const speed = (b.team === 0 ? 2.05 : 2.2) * (0.92 + 0.08 * clamp(diff, 0.5, 1.5));
    b.moving = false;
    if (b.hasLos && dist < 12) {
      if (b.strafeT <= 0) {
        b.strafe = Math.random() < 0.5 ? -1 : 1;
        b.strafeT = 0.6 + Math.random() * 0.8;
      }
      let vx = (-dy / dist) * b.strafe * 0.9 * speed;
      let vy = (dx / dist) * b.strafe * 0.9 * speed;
      if (dist > 7.5) {
        vx += (dx / dist) * speed;
        vy += (dy / dist) * speed;
      } else if (dist < 3.2) {
        vx -= (dx / dist) * speed * 0.8;
        vy -= (dy / dist) * speed * 0.8;
      }
      b.moving = true;
      const nx = b.x + vx * dt;
      const ny = b.y + vy * dt;
      if (free(nx, b.y, 0.28)) b.x = nx;
      if (free(b.x, ny, 0.28)) b.y = ny;
      if (b.fireCd <= 0 && Math.abs(diffA) < 0.32) {
        b.fireCd = (0.38 + Math.random() * 0.45) / (0.85 + 0.25 * clamp(diff, 0.5, 1.5));
        botFire(b, !!tgt.isPlayer, tx, ty, tgt.isPlayer ? null : tgt);
      }
      return;
    }
    b.pathT -= dt;
    if (b.pathT <= 0 || !b.path.length) {
      b.pathT = 0.75 + Math.random() * 0.3;
      b.path = bfsPath(Math.floor(b.x), Math.floor(b.y), Math.floor(tx), Math.floor(ty));
    }
    while (b.path.length) {
      const wp = b.path[0];
      if (Math.hypot(wp.x - b.x, wp.y - b.y) < 0.25) {
        b.path.shift();
        continue;
      }
      const wdx = wp.x - b.x;
      const wdy = wp.y - b.y;
      const wd = Math.hypot(wdx, wdy) || 1;
      b.moving = true;
      const nx = b.x + (wdx / wd) * speed * dt;
      const ny = b.y + (wdy / wd) * speed * dt;
      if (free(nx, b.y, 0.28)) b.x = nx;
      if (free(b.x, ny, 0.28)) b.y = ny;
      break;
    }
    if (b.hasLos && b.fireCd <= 0 && dist < 13 && Math.abs(diffA) < 0.28) {
      b.fireCd = 0.5 + Math.random() * 0.5;
      botFire(b, !!tgt.isPlayer, tx, ty, tgt.isPlayer ? null : tgt);
    }
  }

  function updateLive(dt) {
    roundT -= dt;
    updatePlayer(dt);
    for (const b of bots) updateBot(b, dt);
    if (roundT <= 0 && state === 'live') {
      flash = 'Out of time';
      endRound(1);
    }
  }

  function update(dt) {
    if (over) return;
    if (flashT > 0) flashT -= dt;
    if (hitMark > 0) hitMark -= dt;
    if (hurtT > 0) hurtT -= dt;
    if (recoil > 0) recoil = Math.max(0, recoil - dt * 4.5);
    if (shotsFx > 0) shotsFx -= dt;
    for (const f of feed) f.t -= dt;
    if (feed.length && feed[0].t <= 0) feed = feed.filter((f) => f.t > 0);
    if (state === 'buy') {
      buyT -= dt;
      for (let i = 0; i < BUY.length; i++) {
        if (keys.hit('Digit' + (i + 1), 'Numpad' + (i + 1), PAD_BUY[i][0])) buy(i);
      }
      const turn = (keys.down('ArrowRight') ? 1 : 0) - (keys.down('ArrowLeft') ? 1 : 0);
      pl.ang += turn * 2.4 * dt;
      if (keys.hit('KeyB') || keys.hit('Enter', 'NumpadEnter') || buyT <= 0) startLive();
    } else if (state === 'live') {
      updateLive(dt);
    } else if (state === 'roundEnd') {
      endT -= dt;
      if (endT <= 0) {
        if (wins[0] >= ROUNDS_TO_WIN || wins[1] >= ROUNDS_TO_WIN) endMatch();
        else startRound();
      }
    }
  }

  function openPause() {
    if (over || paused) return;
    paused = true;
    keys.clear();
    firing = false;
    firingEdge = false;
    chip?.stop();
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch (e) {
        /* nothing to release */
      }
    }
    oKicker.textContent = 'Dust Street, back alley';
    oTitle.textContent = 'Paused';
    oText.textContent = `Round ${round}, ${wins[0]}–${wins[1]}. The dust is settling politely.`;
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
    startMatch();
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
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch (e) {
        /* nothing to release */
      }
    }
    try {
      el.remove();
    } catch (e) {
      /* already gone */
    }
    resolveFn({ score: Math.round(currentScore()), won: over && wins[0] > wins[1] && !early, left: !!early });
  }

  function render() {
    if (!ctx) return;
    ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1b1d28';
    ctx.fillRect(0, 0, W, H / 2);
    ctx.fillStyle = '#3a3230';
    ctx.fillRect(0, H / 2, W, H / 2);
    ctx.fillStyle = '#2e2827';
    ctx.fillRect(0, Math.round(H * 0.68), W, H);
    ctx.fillStyle = 'rgba(190,140,100,0.14)';
    ctx.fillRect(0, H / 2 - 10, W, 20);
    const dirX = Math.cos(pl.ang);
    const dirY = Math.sin(pl.ang);
    const planeX = -dirY * 0.72;
    const planeY = dirX * 0.72;
    for (let x = 0; x < W; x++) {
      const cam = (2 * x) / W - 1;
      const rdx = dirX + planeX * cam;
      const rdy = dirY + planeY * cam;
      let mapX = Math.floor(pl.x);
      let mapY = Math.floor(pl.y);
      const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx);
      const ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      let stepX, stepY, sideX, sideY;
      if (rdx < 0) {
        stepX = -1;
        sideX = (pl.x - mapX) * ddx;
      } else {
        stepX = 1;
        sideX = (mapX + 1 - pl.x) * ddx;
      }
      if (rdy < 0) {
        stepY = -1;
        sideY = (pl.y - mapY) * ddy;
      } else {
        stepY = 1;
        sideY = (mapY + 1 - pl.y) * ddy;
      }
      let side = 0;
      let hit = 0;
      let guard = 0;
      while (!hit && guard++ < 72) {
        if (sideX < sideY) {
          sideX += ddx;
          mapX += stepX;
          side = 0;
        } else {
          sideY += ddy;
          mapY += stepY;
          side = 1;
        }
        if (mapX < 0 || mapY < 0 || mapX >= MW || mapY >= MH) {
          hit = 1;
          break;
        }
        const c = MAP[mapY].charCodeAt(mapX) - 48;
        if (c > 0) hit = c;
      }
      const perp = side === 0 ? sideX - ddx : sideY - ddy;
      const dist = Math.max(0.06, perp);
      zbuf[x] = dist;
      const lineH = Math.round(H / dist);
      if (lineH <= 0) continue;
      const dStart = Math.floor(H / 2 - lineH / 2);
      const y0 = Math.max(0, dStart);
      const y1 = Math.min(H, dStart + lineH);
      let wallX = side === 0 ? pl.y + dist * rdy : pl.x + dist * rdx;
      wallX -= Math.floor(wallX);
      const texture = tex[hit] || tex[1];
      let texX = Math.floor(wallX * 32);
      if (side === 0 && rdx > 0) texX = 31 - texX;
      if (side === 1 && rdy < 0) texX = 31 - texX;
      if (y1 > y0) {
        ctx.drawImage(texture, texX, 0, 1, 32, x, dStart, 1, lineH);
        if (side === 1) {
          ctx.fillStyle = 'rgba(10,10,22,0.28)';
          ctx.fillRect(x, y0, 1, y1 - y0);
        }
        if (dist > 9) {
          const fogA = Math.min(0.6, (dist - 9) * 0.05).toFixed(3);
          ctx.fillStyle = `rgba(60,45,40,${fogA})`;
          ctx.fillRect(x, y0, 1, y1 - y0);
        }
      }
    }
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const sprites = [];
    for (const b of bots) {
      if (!b.alive) continue;
      const sx = b.x - pl.x;
      const sy = b.y - pl.y;
      const tx = invDet * (dirY * sx - dirX * sy);
      const ty = invDet * (-planeY * sx + planeX * sy);
      if (ty > 0.2) sprites.push({ b, tx, ty });
    }
    sprites.sort((a, c) => c.ty - a.ty);
    for (const sp of sprites) {
      const b = sp.b;
      const ty = sp.ty;
      const lh = H / ty;
      const spriteH = Math.round(lh * 0.74);
      if (spriteH < 2) continue;
      const spriteW = Math.round(spriteH * (16 / 24));
      const screenX = Math.round(W / 2 + (sp.tx / ty) * (W / 2));
      const bob = b.moving ? Math.sin(b.bob * 9) * Math.min(3, lh * 0.012) : 0;
      const top = Math.round(H / 2 - lh * 0.24 + bob);
      const startX = Math.floor(screenX - spriteW / 2);
      const x0 = Math.max(0, startX);
      const x1 = Math.min(W, startX + spriteW);
      const img = botTex[b.team];
      let seen = false;
      for (let sx = x0; sx < x1; sx++) {
        if (ty >= zbuf[sx]) continue;
        seen = true;
        const txp = clamp(Math.floor(((sx - startX) * 16) / Math.max(1, spriteW)), 0, 15);
        ctx.drawImage(img, txp, 0, 1, 24, sx, top, 1, spriteH);
        if (b.hitT > 0) {
          ctx.fillStyle = 'rgba(255,240,220,0.5)';
          ctx.fillRect(sx, top, 1, spriteH);
        }
      }
      if (seen && b.hp < 100 && b.hp > 0) {
        const bw = Math.max(10, Math.round(spriteW * 0.8));
        const bx = Math.round(screenX - bw / 2);
        const by = top - 4;
        ctx.fillStyle = '#14161e';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
        ctx.fillStyle = b.team === 0 ? '#6fb7ff' : '#ff6a5a';
        ctx.fillRect(bx, by, Math.round((bw * b.hp) / 100), 2);
      }
    }
    const bobY = Math.round(Math.sin(time * (pl.moving ? 10 : 2.2)) * (pl.moving ? 2 : 0.7));
    const gx = Math.round(W / 2 + Math.sin(time * 3) * 1.5 + recoil * 3);
    const gy = H - 26 + bobY + Math.round(recoil * 7);
    ctx.fillStyle = '#23262e';
    ctx.fillRect(gx - 12, gy + 8, 24, 30);
    ctx.fillStyle = '#c9a25a';
    ctx.fillRect(gx - 5, gy, 10, 12);
    ctx.fillStyle = '#8a6a3a';
    ctx.fillRect(gx - 2, gy + 2, 4, 4);
    if (pl.gun === 'rifle') {
      ctx.fillStyle = '#4a3a2a';
      ctx.fillRect(gx - 8, gy + 6, 16, 5);
    }
    if (shotsFx > 0) {
      ctx.fillStyle = '#ffe27a';
      ctx.fillRect(gx - 7, gy - 6, 14, 8);
      ctx.fillStyle = '#fff6c8';
      ctx.fillRect(gx - 3, gy - 8, 6, 10);
    }
    const gap = 3 + recoil * 5;
    ctx.fillStyle = 'rgba(240,245,255,0.85)';
    ctx.fillRect(W / 2 - gap - 4, H / 2, 4, 1);
    ctx.fillRect(W / 2 + gap, H / 2, 4, 1);
    ctx.fillRect(W / 2, H / 2 - gap - 4, 1, 4);
    ctx.fillRect(W / 2, H / 2 + gap, 1, 4);
    if (hitMark > 0) {
      ctx.fillStyle = '#ff8c72';
      ctx.fillRect(W / 2 - 5, H / 2 - 5, 2, 2);
      ctx.fillRect(W / 2 + 3, H / 2 - 5, 2, 2);
      ctx.fillRect(W / 2 - 5, H / 2 + 3, 2, 2);
      ctx.fillRect(W / 2 + 3, H / 2 + 3, 2, 2);
    }
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillStyle = 'rgba(8,10,18,0.65)';
    ctx.fillRect(6, 6, 108, 26);
    ctx.fillStyle = '#ffe27a';
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.fillText(`$${money}`, 10, 9);
    for (let i = 0; i < ROUNDS_TO_WIN; i++) {
      ctx.fillStyle = i < wins[0] ? '#7fb7ff' : 'rgba(120,140,170,0.35)';
      ctx.fillRect(70 + i * 7, 11, 5, 5);
      ctx.fillStyle = i < wins[1] ? '#ff8a72' : 'rgba(120,140,170,0.35)';
      ctx.fillRect(70 + i * 7, 18, 5, 5);
    }
    ctx.font = 'bold 7px "Courier New", monospace';
    ctx.fillStyle = '#c6d8f2';
    ctx.fillText(`KILLS ${pl.kills}`, 10, 23);
    if (state === 'live') {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(8,10,18,0.65)';
      ctx.fillRect(W / 2 - 30, 6, 60, 18);
      ctx.fillStyle = roundT < 15 ? '#ff8c72' : '#ffffff';
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillText(fmtTime(roundT), W / 2, 9);
      ctx.fillStyle = '#9fb6d8';
      ctx.font = 'bold 7px "Courier New", monospace';
      ctx.fillText(`ROUND ${round}`, W / 2, 33);
      ctx.textAlign = 'left';
    }
    const mm = 2;
    const mx0 = W - 24 * mm - 6;
    const my0 = 24;
    ctx.fillStyle = 'rgba(8,10,18,0.7)';
    ctx.fillRect(mx0 - 2, my0 - 2, 24 * mm + 4, 24 * mm + 4);
    for (let my = 0; my < MH; my++) {
      for (let mx = 0; mx < MW; mx++) {
        const c = MAP[my].charCodeAt(mx) - 48;
        ctx.fillStyle = c ? 'rgba(150,165,195,0.55)' : 'rgba(30,40,60,0.6)';
        ctx.fillRect(mx0 + mx * mm, my0 + my * mm, mm, mm);
      }
    }
    for (const b of bots) {
      if (!b.alive) continue;
      ctx.fillStyle = b.team === 0 ? '#6fb7ff' : '#ff6a5a';
      ctx.fillRect(Math.round(mx0 + b.x * mm) - 1, Math.round(my0 + b.y * mm) - 1, 2, 2);
    }
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(Math.round(mx0 + pl.x * mm) - 1, Math.round(my0 + pl.y * mm) - 1, 2, 2);
    ctx.textAlign = 'right';
    ctx.font = 'bold 7px "Courier New", monospace';
    let fy = 78;
    for (const f of feed) {
      const tw = Math.round(f.text.length * 4.4) + 6;
      ctx.fillStyle = 'rgba(8,10,18,0.6)';
      ctx.fillRect(W - 6 - tw, fy - 1, tw, 9);
      ctx.fillStyle = 'rgba(235,242,255,0.92)';
      ctx.fillText(f.text, W - 9, fy);
      fy += 10;
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(8,10,18,0.65)';
    ctx.fillRect(6, H - 38, 108, 32);
    ctx.fillStyle = '#c6d8f2';
    ctx.fillText('HP', 10, H - 35);
    ctx.fillStyle = '#1e2430';
    ctx.fillRect(36, H - 35, 68, 6);
    ctx.fillStyle = pl.hp > 40 ? '#7fe3a8' : '#ff7a5a';
    ctx.fillRect(36, H - 35, Math.round(68 * clamp(pl.hp / 100, 0, 1)), 6);
    ctx.fillStyle = '#c6d8f2';
    ctx.fillText('ARM', 10, H - 25);
    ctx.fillStyle = '#1e2430';
    ctx.fillRect(36, H - 25, 68, 5);
    ctx.fillStyle = '#7fb7ff';
    ctx.fillRect(36, H - 25, Math.round(68 * clamp(pl.armor / 100, 0, 1)), 5);
    ctx.fillStyle = '#ffe27a';
    ctx.fillText(`${WEAPONS[pl.gun].name}  ${pl.mag}/${WEAPONS[pl.gun].mag}`, 10, H - 17);
    if (pl.reloadT > 0) {
      ctx.fillStyle = '#ff9c86';
      ctx.fillText('RELOADING', 86, H - 17);
    }
    if (!pl.alive && state !== 'over') {
      ctx.fillStyle = 'rgba(20, 14, 12, .72)';
      ctx.fillRect(W / 2 - 48, 118, 96, 15);
      ctx.textAlign = 'center';
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillStyle = '#ff9c86';
      ctx.fillText('YOU ARE DOWN', W / 2, 120);
      ctx.textAlign = 'left';
      ctx.font = 'bold 7px "Courier New", monospace';
    }
    if (state === 'buy') {
      const bx = 60;
      const by = 66;
      const bw = 200;
      const bh = 78;
      ctx.fillStyle = 'rgba(8,12,24,0.9)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(160,190,235,0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd35c';
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.fillText(`BUY PHASE  ${Math.ceil(buyT)}s`, W / 2, by + 5);
      ctx.font = 'bold 7px "Courier New", monospace';
      ctx.textAlign = 'left';
      const pad = G.input?.device === 'pad';
      for (let i = 0; i < BUY.length; i++) {
        const it = BUY[i];
        const iy = by + 21 + i * 12;
        const owned = (it.kind === 'weapon' && pl.gun === it.key) || (it.kind === 'armor' && pl.armor >= 100) || (it.kind === 'heal' && pl.hp >= 100);
        const afford = money >= it.cost && !owned;
        ctx.fillStyle = afford ? '#e8f0ff' : 'rgba(140,155,180,0.45)';
        ctx.fillText(`[${pad ? PAD_BUY[i][1] : i + 1}] ${it.label}`, bx + 10, iy);
        ctx.fillStyle = afford ? '#ffe27a' : 'rgba(140,155,180,0.45)';
        ctx.fillText(owned ? (it.kind === 'heal' ? 'unhurt' : 'owned') : `$${it.cost}`, bx + 88, iy);
        ctx.fillStyle = 'rgba(160,180,210,0.65)';
        ctx.fillText(it.note, bx + 128, iy);
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9fb6d8';
      ctx.fillText(pad ? 'A to start' : '1–4 / click to buy · ENTER to start', W / 2, by + bh - 11);
      ctx.textAlign = 'left';
    }
    if (state === 'roundEnd') {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(8,10,18,0.74)';
      ctx.fillRect(40, 70, 240, 40);
      ctx.fillStyle = endWon ? '#8fd0ff' : '#ff9c86';
      ctx.font = 'bold 16px "Courier New", monospace';
      ctx.fillText(endWon ? 'ROUND WON' : 'ROUND LOST', W / 2, 76);
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 9px "Courier New", monospace';
      ctx.fillText(`${endMsg}   (${wins[0]}–${wins[1]})`, W / 2, 96);
      ctx.textAlign = 'left';
    }
    if (flashT > 0 && flash && state !== 'roundEnd') {
      ctx.textAlign = 'center';
      ctx.font = 'bold 8px "Courier New", monospace';
      const fw = Math.min(260, Math.round(flash.length * 5) + 16);
      ctx.fillStyle = 'rgba(8,10,18,0.72)';
      ctx.fillRect(W / 2 - fw / 2, 46, fw, 13);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(flash, W / 2, 49);
      ctx.textAlign = 'left';
    }
    if (hurtT > 0) {
      const a = Math.min(0.5, hurtT * 1.2).toFixed(2);
      ctx.fillStyle = `rgba(190,30,22,${a})`;
      ctx.fillRect(0, 0, W, 5);
      ctx.fillRect(0, H - 5, W, 5);
      ctx.fillRect(0, 0, 5, H);
      ctx.fillRect(W - 5, 0, 5, H);
    }
  }

  const cleanups = [];
  const on = (target, type, fn, o) => {
    target.addEventListener(type, fn, o);
    cleanups.push(() => target.removeEventListener(type, fn, o));
  };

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

  function canvasPoint(e) {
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
  const onMouseMove = (e) => {
    if (paused || over) return;
    if (document.pointerLockElement === canvas) pl.ang += (e.movementX || 0) * 0.0024;
  };
  const onCanvasDown = (e) => {
    if (paused || over) return;
    if (state === 'buy') {
      const pt = canvasPoint(e);
      if (pt.x >= 60 && pt.x <= 260 && pt.y >= 85 && pt.y <= 133) {
        const idx = Math.floor((pt.y - 85) / 12);
        if (idx >= 0 && idx < BUY.length) {
          buy(idx);
          e.preventDefault();
          return;
        }
      }
      if (pt.x >= 60 && pt.x <= 260 && pt.y > 130 && pt.y <= 146) {
        startLive();
        e.preventDefault();
        return;
      }
    }
    if (e.pointerType === 'mouse') {
      if (e.button === 0) {
        if (!firing) firingEdge = true;
        firing = true;
        if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
          try {
            const r = canvas.requestPointerLock();
            if (r && r.catch) r.catch(() => {});
          } catch (err) {
            /* refused, keyboard still works */
          }
        }
      }
      e.preventDefault();
    } else {
      look.drag = true;
      look.id = e.pointerId;
      look.lx = e.clientX;
      look.ly = e.clientY;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine */
      }
      e.preventDefault();
    }
  };
  const onCanvasMove = (e) => {
    if (!look.drag || e.pointerId !== look.id) return;
    pl.ang += (e.clientX - look.lx) * 0.007;
    look.lx = e.clientX;
    look.ly = e.clientY;
  };
  const onPointerUp = (e) => {
    if (e.pointerType === 'mouse' && e.button === 0) {
      firing = false;
      firingEdge = false;
    }
    if (look.id === e.pointerId) {
      look.drag = false;
      look.id = -1;
    }
  };
  const onLockChange = () => {
    const nowLocked = document.pointerLockElement === canvas;
    if (!nowLocked && locked && !paused && !over) openPause();
    locked = nowLocked;
  };
  const onBlur = () => {
    keys.clear();
    firing = false;
    firingEdge = false;
    padPtr.clear();
    syncPad();
    if (!over && !paused) openPause();
  };
  const padEl = el.querySelector('[data-pad]');
  function syncPad() {
    pad.sl = pad.sr = pad.fwd = pad.fire = false;
    for (const k of padPtr.values()) if (k in pad) pad[k] = true;
  }
  const onPadDown = (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-k]') : null;
    if (!b) return;
    e.preventDefault();
    padPtr.set(e.pointerId, b.getAttribute('data-k'));
    syncPad();
    try {
      b.setPointerCapture(e.pointerId);
    } catch (err) {
      /* fine */
    }
  };
  const onPadUp = (e) => {
    padPtr.delete(e.pointerId);
    syncPad();
  };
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
  on(canvas, 'pointerdown', onCanvasDown);
  on(canvas, 'pointermove', onCanvasMove);
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(window, 'pointerup', onPointerUp);
  on(window, 'pointercancel', onPointerUp);
  on(window, 'mousemove', onMouseMove);
  on(document, 'pointerlockchange', onLockChange);
  on(window, 'blur', onBlur);
  on(el, 'click', onClick);
  on(padEl, 'pointerdown', onPadDown);
  on(padEl, 'pointerup', onPadUp);
  on(padEl, 'pointercancel', onPadUp);
  on(padEl, 'lostpointercapture', onPadUp);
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
  const _finish = finish;
  finish = function (early) {
    for (const fn of cleanups) {
      try {
        fn();
      } catch (e) {
        /* already gone */
      }
    }
    cleanups.length = 0;
    _finish(early);
  };

  startMatch();
  chip?.play(songDef);
  raf = requestAnimationFrame(frame);

  return new Promise((res) => {
    resolveFn = res;
  });
}
