/** Civciv Arena gaming lounge launcher: 4 games, squad chat, KlipTube, retro corner, and hourly timer. */
import { clamp, createKeys, fmtTime, fmtTL, GAME_META, loadScores, loungeInfo, pad2, recordScore } from './common.js';
import { playCounter } from './counter.js';
import { playLanes } from './lanes.js';
import { playBlocks } from './blocks.js';
import { playPark } from './park.js';
import { buildChat, buildVideo, buildRetro } from './apps.js';

const GAME_FNS = {
  counter: playCounter,
  lanes: playLanes,
  blocks: playBlocks,
  park: playPark,
};

const GAME_IDS = ['counter', 'lanes', 'blocks', 'park'];

const NAV_ITEMS = [
  { id: 'games', label: 'Games', tag: '4' },
  { id: 'chat', label: 'Lounge Chat', tag: 'LIVE' },
  { id: 'video', label: 'KlipTube', tag: 'HD' },
  { id: 'retro', label: 'Retro Corner', tag: 'ARCHIVE' },
  { id: 'pc', label: 'Rig & Menu', tag: '#07' },
];

const START_ITEMS = [
  { open: 'counter', label: 'Play Dust Street' },
  { open: 'lanes', label: 'Play Highway Taxi' },
  { open: 'blocks', label: 'Play Concrete Block' },
  { open: 'park', label: 'Play Tight Spot' },
  { sep: true },
  { tab: 'chat', label: 'Lounge Chat' },
  { tab: 'video', label: 'KlipTube' },
  { tab: 'retro', label: 'Retro Corner' },
  { tab: 'pc', label: 'Rig & Teahouse Menu' },
  { sep: true },
  { act: 'leave', label: 'Leave the rig' },
];

/** Illustrated procedural cover art for each launcher game card (220x110). */
function makeCover(id) {
  const c = document.createElement('canvas');
  c.width = 220;
  c.height = 110;
  const x = c.getContext('2d');
  if (!x) return c;
  if (id === 'counter') {
    const g = x.createLinearGradient(0, 0, 0, 110);
    g.addColorStop(0, '#1e2438');
    g.addColorStop(0.55, '#4c3e36');
    g.addColorStop(1, '#26201f');
    x.fillStyle = g;
    x.fillRect(0, 0, 220, 110);
    // Perspective alley walls
    x.fillStyle = '#c4ab76';
    x.beginPath();
    x.moveTo(0, 6); x.lineTo(74, 34); x.lineTo(74, 78); x.lineTo(0, 106);
    x.closePath(); x.fill();
    x.fillStyle = '#9a8356';
    x.beginPath();
    x.moveTo(220, 6); x.lineTo(146, 34); x.lineTo(146, 78); x.lineTo(220, 106);
    x.closePath(); x.fill();
    // Opponent figure + crosshair
    x.fillStyle = '#b94436';
    x.fillRect(102, 46, 16, 30);
    x.fillStyle = '#f0d8a0';
    x.fillRect(106, 38, 8, 8);
    x.strokeStyle = '#6fe8d2';
    x.lineWidth = 1.5;
    x.beginPath();
    x.arc(110, 56, 13, 0, Math.PI * 2);
    x.moveTo(91, 56); x.lineTo(103, 56);
    x.moveTo(117, 56); x.lineTo(129, 56);
    x.moveTo(110, 37); x.lineTo(110, 49);
    x.moveTo(110, 63); x.lineTo(110, 75);
    x.stroke();
  } else if (id === 'lanes') {
    const g = x.createLinearGradient(0, 0, 0, 60);
    g.addColorStop(0, '#18284e');
    g.addColorStop(0.6, '#7a688c');
    g.addColorStop(1, '#e8a26a');
    x.fillStyle = g;
    x.fillRect(0, 0, 220, 60);
    x.fillStyle = '#ffe29c';
    x.beginPath();
    x.arc(166, 44, 15, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = '#2d4b37';
    x.fillRect(0, 56, 220, 54);
    x.fillStyle = '#484d59';
    x.beginPath();
    x.moveTo(96, 56); x.lineTo(124, 56); x.lineTo(198, 110); x.lineTo(22, 110);
    x.closePath(); x.fill();
    x.fillStyle = '#f2e8d4';
    x.fillRect(108, 62, 4, 10);
    x.fillRect(107, 78, 6, 14);
    // Yellow Bursa cab
    x.fillStyle = '#ffd02a';
    x.fillRect(80, 78, 60, 24);
    x.fillStyle = '#203044';
    x.fillRect(88, 81, 44, 9);
    x.fillStyle = '#ff5444';
    x.fillRect(83, 92, 10, 5);
    x.fillRect(127, 92, 10, 5);
    x.fillStyle = '#ffe27a';
    x.fillRect(102, 72, 16, 6);
  } else if (id === 'blocks') {
    const g = x.createLinearGradient(0, 0, 0, 110);
    g.addColorStop(0, '#121d38');
    g.addColorStop(1, '#2f496e');
    x.fillStyle = g;
    x.fillRect(0, 0, 220, 110);
    // Stacked coloured renewal blocks + balconies on outside
    const cols = ['#b9664a', '#d3a968', '#7f93a8', '#8fb59a', '#c47c43'];
    for (let r = 0; r < 5; r++) {
      for (let k = 0; k < 6; k++) {
        if (r === 0 && (k === 2 || k === 3)) continue;
        x.fillStyle = cols[(r * 3 + k) % cols.length];
        x.fillRect(58 + k * 17, 22 + r * 16, 15, 14);
        x.fillStyle = (r + k) % 3 === 0 ? '#ffe58a' : '#242e40';
        x.fillRect(62 + k * 17, 26 + r * 16, 5, 4);
      }
      // Outward balcony rails
      x.fillStyle = '#ffe27a';
      x.fillRect(52, 24 + r * 16, 6, 3);
      x.fillRect(160, 24 + r * 16, 6, 3);
    }
    // Crane boom
    x.fillStyle = '#ffd35c';
    x.fillRect(178, 10, 4, 96);
    x.fillRect(120, 14, 68, 4);
  } else {
    // Tight Spot top-down Ataevler street puzzle cover
    x.fillStyle = '#162030';
    x.fillRect(0, 0, 220, 110);
    x.fillStyle = '#253145';
    x.fillRect(14, 12, 192, 86);
    x.strokeStyle = 'rgba(180,205,235,0.22)';
    for (let i = 1; i < 6; i++) {
      x.beginPath();
      x.moveTo(14 + i * 32, 12); x.lineTo(14 + i * 32, 98);
      x.stroke();
    }
    // Exit lane highlight
    x.fillStyle = 'rgba(94,230,184,0.16)';
    x.fillRect(14, 42, 196, 26);
    // Cars
    x.fillStyle = '#f5b82e';
    x.fillRect(24, 46, 54, 18);
    x.fillStyle = '#1b2c40';
    x.fillRect(36, 49, 26, 12);
    x.fillStyle = '#dde4ec';
    x.fillRect(92, 18, 22, 68);
    x.fillStyle = '#3574c8';
    x.fillRect(101, 24, 4, 54);
    x.fillStyle = '#d8cfb8';
    x.fillRect(126, 70, 56, 20);
    x.fillStyle = '#277a86';
    x.fillRect(126, 18, 56, 20);
    x.fillStyle = '#5ee6b8';
    x.font = 'bold 11px system-ui, sans-serif';
    x.fillText('EXIT ▶', 164, 59);
  }
  return c;
}

const LAUNCHER_HTML = `
<div class="arc-lounge">
  <header class="arc-topbar">
    <div class="arc-brand">
      <span class="arc-brand-dot"></span>
      <div>
        <div class="arc-brand-name">CİVCİV ARENA</div>
        <div class="arc-brand-sub" data-sub>Ataevler Gaming Lounge · Next to the Teahouse</div>
      </div>
    </div>
    <div class="arc-telemetry" data-telemetry>RIG #07 · 240Hz · 1 Gbps Fibre</div>
    <div class="arc-top-right">
      <div class="arc-rate" data-rate>80 TL/hr</div>
      <div class="arc-timer"><span>SESSION</span><b data-timer>60:00</b></div>
      <div class="arc-tray-clock" data-clock>17:12</div>
      <button type="button" tabindex="-1" class="arc-start" data-act="start">Menu</button>
      <button type="button" tabindex="-1" class="arc-leave-btn" data-act="leave-top">Leave</button>
    </div>
  </header>
  <div class="arc-shell">
    <nav class="arc-rail" data-rail aria-label="Civciv Arena navigation"></nav>
    <main class="arc-stage" data-stage></main>
  </div>
  <div class="arc-toast" data-toast hidden></div>
  <div class="arc-gamehost" data-gamehost hidden></div>
  <div class="arc-startmenu" data-startmenu hidden></div>
  <div class="arc-ov arc-desk-ov" data-modal hidden>
    <div class="arc-card">
      <div class="arc-kicker" data-m-kicker></div>
      <h2 class="arc-title" data-m-title></h2>
      <p class="arc-text" data-m-text></p>
      <div class="arc-acts" data-m-acts></div>
    </div>
  </div>
</div>`;

export function openDesktop(host, opt = {}) {
  const { G, chip } = opt;
  const stake = Math.max(0, Number(opt.stake) || 0);
  const diff = clamp(Number(opt.difficulty) || 1, 0.5, 1.8);
  const info = loungeInfo(G);

  const root = document.createElement('div');
  root.className = 'arc-desk';
  root.innerHTML = LAUNCHER_HTML;
  host.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const railEl = q('[data-rail]');
  const stageEl = q('[data-stage]');
  const gameHost = q('[data-gamehost]');
  const startMenu = q('[data-startmenu]');
  const modalEl = q('[data-modal]');
  const modalKicker = q('[data-m-kicker]');
  const modalTitle = q('[data-m-title]');
  const modalText = q('[data-m-text]');
  const modalActs = q('[data-m-acts]');
  const timerEl = q('[data-timer]');
  const clockEl = q('[data-clock]');
  const rateEl = q('[data-rate]');
  const telEl = q('[data-telemetry]');
  const toastEl = q('[data-toast]');

  rateEl.textContent = `${fmtTL(info.hourRate)}/hr`;
  telEl.textContent = `RIG #07 · 240Hz · 1 Gbps · ${info.netLabel}`;

  let raf = 0;
  let last = 0;
  let ended = false;
  let gameActive = false;
  let hourLeft = 3600;
  let shownSec = -1;
  let shownMin = -1;
  let sessionBest = 0;
  let played = 0;
  let activeTab = 'games';
  let tabDispose = null;
  let startOpen = false;
  let modalActions = {};
  let modalClosable = false;
  let expiredOpen = false;
  let toastTimer = 0;
  let teaOrdered = 0;
  let resolveFn = () => {};

  const keys = createKeys(window);

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3400);
  }

  function orderTea() {
    teaOrdered += 1;
    chip?.sfx('tea');
    const lines = [
      `Rıfat slid a hot çay through the hatch (${fmtTL(info.teaPrice)} — tap card or settle at the counter).`,
      `Glass #${teaOrdered} arrived via the teahouse hatch. Still steaming.`,
      `Thin-waisted glass delivered next to the mousepad. Rıfat says do not spill it on the 240Hz rig.`,
    ];
    showToast(lines[Math.min(lines.length - 1, teaOrdered - 1)]);
  }

  function buildGamesView(body) {
    const scores = loadScores();
    body.innerHTML = `
      <div class="arc-games-view">
        <div class="arc-hero">
          <div>
            <div class="arc-hero-kicker">ATAEVLER E-SPORTS LOUNGE · ${info.dateStr.toUpperCase()}</div>
            <h2 class="arc-hero-title">Pick a game on Rig #07</h2>
            <p class="arc-hero-sub">Four local favourites installed on SSD. Scores save to the lounge board. Press Esc anytime to leave the chair.</p>
          </div>
          <div class="arc-hatch-box">
            <div class="arc-hatch-title">Teahouse Hatch</div>
            <div class="arc-hatch-price">Çay ${fmtTL(info.teaPrice)} · Simit ${fmtTL(info.simitPrice)}</div>
            <button type="button" tabindex="-1" class="arc-btn arc-primary arc-tea-btn" data-act="tea">Order çay next door</button>
          </div>
        </div>
        <div class="arc-grid" data-grid></div>
      </div>`;
    const grid = body.querySelector('[data-grid]');
    for (const id of GAME_IDS) {
      const meta = GAME_META[id];
      const card = document.createElement('article');
      card.className = 'arc-gcard';
      card.innerHTML = `
        <div class="arc-gcard-art" data-art></div>
        <div class="arc-gcard-body">
          <div class="arc-gcard-top">
            <span class="arc-gcard-genre"></span>
            <span class="arc-gcard-best">Best <b data-best="${id}"></b></span>
          </div>
          <h3 class="arc-gcard-title"></h3>
          <p class="arc-gcard-blurb"></p>
          <button type="button" tabindex="-1" class="arc-btn arc-primary arc-play-btn" data-open="${id}">Play ${meta.title}</button>
        </div>`;
      const cov = makeCover(id);
      cov.className = 'arc-gcard-canvas';
      card.querySelector('[data-art]').appendChild(cov);
      card.querySelector('.arc-gcard-genre').textContent = meta.genre;
      card.querySelector('.arc-gcard-title').textContent = meta.title;
      card.querySelector('.arc-gcard-blurb').textContent = meta.blurb;
      card.querySelector(`[data-best="${id}"]`).textContent = scores[id] ? String(scores[id]) : '—';
      grid.appendChild(card);
    }
    const onGridClick = (e) => {
      const btn = e.target.closest('[data-open],[data-act="tea"]');
      if (!btn) return;
      if (btn.dataset.act === 'tea') {
        orderTea();
        return;
      }
      if (btn.dataset.open) launchGame(btn.dataset.open);
    };
    body.addEventListener('click', onGridClick);
    return () => body.removeEventListener('click', onGridClick);
  }

  function buildPcView(body) {
    const scores = loadScores();
    body.innerHTML = `
      <div class="arc-pc">
        <div class="arc-pc-head">
          <div class="arc-pc-logo">Civciv Arena · Station #07</div>
          <div class="arc-pc-sub">Ataevler, Nilüfer · ${info.dateStr} · Contactless / QR top-up</div>
        </div>
        <div class="arc-pc-grid">
          <div class="arc-pc-card">
            <h3>Hardware &amp; tariff</h3>
            <ul>
              <li><span>Hourly rate</span><b>${fmtTL(info.hourRate)} / hr</b></li>
              <li><span>Display</span><b>27" 240Hz OLED</b></li>
              <li><span>Network</span><b>1 Gbps Fibre (${info.netLabel} backup)</b></li>
              <li><span>Peripherals</span><b>Mechanical board, clean optical mouse</b></li>
              <li><span>Payment</span><b>Contactless card, QR, or cash</b></li>
            </ul>
          </div>
          <div class="arc-pc-card">
            <h3>Lounge high scores</h3>
            <ul data-pc-scores></ul>
          </div>
          <div class="arc-pc-card">
            <h3>Teahouse hatch next door</h3>
            <ul>
              <li><span>Thin-waisted çay</span><b>${fmtTL(info.teaPrice)}</b></li>
              <li><span>Fresh sesame simit</span><b>${fmtTL(info.simitPrice)}</b></li>
              <li><span>Five-a-side pitch (10 players)</span><b>${fmtTL(info.pitchShare)} / person</b></li>
            </ul>
            <button type="button" tabindex="-1" class="arc-btn arc-primary arc-pc-tea" data-act="tea">Tap for a hot çay</button>
          </div>
        </div>
        <p class="arc-pc-note">When your hour runs out, tap your card at the screen or wave to the desk. Rıfat still handles tea orders through the side hatch.</p>
      </div>`;
    const ul = body.querySelector('[data-pc-scores]');
    for (const id of GAME_IDS) {
      const li = document.createElement('li');
      const sp = document.createElement('span');
      sp.textContent = GAME_META[id].title;
      const b = document.createElement('b');
      b.textContent = scores[id] ? String(scores[id]) : '—';
      li.appendChild(sp);
      li.appendChild(b);
      ul.appendChild(li);
    }
    const teaBtn = body.querySelector('[data-act="tea"]');
    const onTea = () => orderTea();
    if (teaBtn) teaBtn.addEventListener('click', onTea);
    return () => {
      if (teaBtn) teaBtn.removeEventListener('click', onTea);
    };
  }

  function renderNav() {
    railEl.innerHTML = '';
    for (const it of NAV_ITEMS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.className = 'arc-nav' + (it.id === activeTab ? ' is-on' : '');
      b.dataset.tab = it.id;
      b.innerHTML = '<span class="arc-nav-label"></span><span class="arc-nav-tag"></span>';
      b.querySelector('.arc-nav-label').textContent = it.label;
      b.querySelector('.arc-nav-tag').textContent = it.tag;
      b.addEventListener('click', () => {
        if (ended || gameActive) return;
        chip?.sfx('click');
        openTab(it.id);
      });
      railEl.appendChild(b);
    }
  }

  function openTab(id) {
    if (tabDispose) {
      try {
        tabDispose();
      } catch (e) {
        /* best effort cleanup */
      }
      tabDispose = null;
    }
    activeTab = id;
    stageEl.innerHTML = '';
    startMenu.hidden = true;
    startOpen = false;
    renderNav();
    const wrap = document.createElement('div');
    wrap.className = 'arc-tab-body';
    stageEl.appendChild(wrap);
    if (id === 'games') tabDispose = buildGamesView(wrap);
    else if (id === 'chat') tabDispose = buildChat(wrap, { G, chip });
    else if (id === 'video') tabDispose = buildVideo(wrap, { G, chip });
    else if (id === 'retro') tabDispose = buildRetro(wrap, { G, chip });
    else if (id === 'pc') tabDispose = buildPcView(wrap);
  }

  function buildStartMenu() {
    START_ITEMS.forEach((it) => {
      if (it.sep) {
        const s = document.createElement('div');
        s.className = 'arc-start-sep';
        startMenu.appendChild(s);
        return;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.className = 'arc-start-item';
      b.textContent = it.label;
      if (it.open) b.dataset.open = it.open;
      if (it.tab) b.dataset.tab = it.tab;
      if (it.act) b.dataset.act = it.act;
      startMenu.appendChild(b);
    });
  }

  function toggleStart() {
    startOpen = !startOpen;
    startMenu.hidden = !startOpen;
  }

  function showModal({ kicker, title, text, buttons, closable = false }) {
    modalKicker.textContent = kicker;
    modalTitle.textContent = title;
    modalText.textContent = text;
    modalActs.innerHTML = '';
    modalActions = {};
    buttons.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.tabIndex = -1;
      btn.className = 'arc-btn' + (b.primary ? ' arc-primary' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        chip?.sfx('click');
        b.fn();
      });
      modalActs.appendChild(btn);
      modalActions[b.act] = b;
    });
    modalClosable = closable;
    modalEl.hidden = false;
  }

  function closeModal() {
    modalEl.hidden = true;
    modalActions = {};
    modalClosable = false;
  }

  function askLeave() {
    chip?.sfx('click');
    showModal({
      kicker: `Civciv Arena · ${fmtTL(info.hourRate)}/hr`,
      title: 'Step away from Rig #07?',
      text: stake > 0
        ? `Leaving now forfeits your ${fmtTL(stake)} stake. Your remaining chair time does not roll over.`
        : 'Your session timer is still ticking. Ready to log out and head back outside?',
      closable: true,
      buttons: [
        { act: 'stay', label: 'Stay at rig', primary: true, fn: () => closeModal() },
        { act: 'leave', label: 'Leave lounge', fn: () => finish() },
      ],
    });
  }

  function showExpired() {
    if (expiredOpen || ended) return;
    expiredOpen = true;
    chip?.sfx('lose');
    showModal({
      kicker: 'Civciv Arena · Time up',
      title: 'Your hour is up.',
      text: `Tap your card or QR at the monitor for another hour (${fmtTL(info.hourRate)}), or log out and stretch your legs.`,
      closable: false,
      buttons: [
        {
          act: 'topup',
          label: `Add 1 hour (${fmtTL(info.hourRate)})`,
          primary: true,
          fn: () => {
            expiredOpen = false;
            hourLeft = 3600;
            shownSec = -1;
            chip?.sfx('buy');
            closeModal();
          },
        },
        { act: 'leave', label: 'Leave lounge', fn: () => finish() },
      ],
    });
  }

  function finish() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    if (toastTimer) clearTimeout(toastTimer);
    keys.dispose();
    if (tabDispose) {
      try {
        tabDispose();
      } catch (e) {
        /* best effort */
      }
      tabDispose = null;
    }
    chip?.stop();
    chip?.sfx('click');
    root.remove();
    resolveFn({ score: sessionBest, won: sessionBest > 0, played });
  }

  async function launchGame(id) {
    if (gameActive || ended) return;
    const fn = GAME_FNS[id];
    if (!fn) return;
    gameActive = true;
    chip?.sfx('click');
    startMenu.hidden = true;
    startOpen = false;
    closeModal();
    modalEl.hidden = true;
    root.classList.add('is-playing');
    gameHost.hidden = false;
    const gh = document.createElement('div');
    gh.className = 'arc-host';
    gameHost.appendChild(gh);
    let res = null;
    try {
      res = await fn(gh, { G, chip, difficulty: diff });
    } catch (e) {
      res = null;
    }
    const score = Math.max(0, Math.round(Number(res && res.score) || 0));
    if (ended) return;
    gameHost.innerHTML = '';
    gameHost.hidden = true;
    root.classList.remove('is-playing');
    gameActive = false;
    keys.clear();
    last = 0;
    played += 1;
    if (score > sessionBest) sessionBest = score;
    if (score > 0 && !res.left) recordScore(id, score);
    chip?.stop();
    if (activeTab === 'games' || activeTab === 'pc') openTab(activeTab);
    if (hourLeft <= 0) showExpired();
  }

  function formatClock() {
    const h = G?.sky?.hour;
    if (typeof h === 'number' && Number.isFinite(h)) {
      const tot = ((Math.floor(h * 60) % 1440) + 1440) % 1440;
      return { key: tot, text: `${pad2(Math.floor(tot / 60))}:${pad2(tot % 60)}` };
    }
    const d = new Date();
    const mins = d.getHours() * 60 + d.getMinutes();
    return { key: mins, text: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
  }

  function tick(ts) {
    if (ended) return;
    const t = ts / 1000;
    const dt = last ? Math.min(0.1, t - last) : 0;
    last = t;
    if (!expiredOpen) hourLeft = Math.max(0, hourLeft - dt);
    const sec = Math.ceil(hourLeft);
    if (sec !== shownSec) {
      shownSec = sec;
      timerEl.textContent = fmtTime(sec);
      timerEl.classList.toggle('is-low', sec <= 300);
    }
    const clk = formatClock();
    if (clk.key !== shownMin) {
      shownMin = clk.key;
      clockEl.textContent = clk.text;
    }
    if (!gameActive) {
      if (keys.hit('Escape')) {
        if (startOpen) {
          startOpen = false;
          startMenu.hidden = true;
        } else if (!modalEl.hidden) {
          if (modalClosable) closeModal();
        } else {
          askLeave();
        }
      }
      if (!modalEl.hidden && keys.hit('Enter', 'NumpadEnter')) {
        const prim = Object.values(modalActions).find((a) => a.primary);
        if (prim) {
          chip?.sfx('click');
          prim.fn();
        }
      }
      if (hourLeft <= 0 && modalEl.hidden) showExpired();
    }
    keys.endFrame();
    raf = requestAnimationFrame(tick);
  }

  startMenu.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.open) launchGame(b.dataset.open);
    else if (b.dataset.tab) {
      chip?.sfx('click');
      openTab(b.dataset.tab);
    } else if (b.dataset.act === 'leave') {
      startMenu.hidden = true;
      startOpen = false;
      askLeave();
    }
  });

  q('[data-act="start"]').addEventListener('click', () => {
    chip?.sfx('click');
    toggleStart();
  });

  q('[data-act="leave-top"]').addEventListener('click', () => {
    startMenu.hidden = true;
    startOpen = false;
    askLeave();
  });

  root.addEventListener('click', (e) => {
    if (!startOpen) return;
    if (e.target.closest('[data-startmenu]') || e.target.closest('[data-act="start"]')) return;
    startOpen = false;
    startMenu.hidden = true;
  });

  buildStartMenu();
  openTab('games');
  raf = requestAnimationFrame(tick);

  return new Promise((res) => {
    resolveFn = res;
  });
}
