import { G, money } from '../core/g.js';
import { CITY } from '../world/bounds.js';
import { t } from './words.js';

/** Metres to a pixel of the phone's map. */
const METRE = 8;

const gridApps = [
  ['social', 'Kare', '#f0546b', '#b82578'],
  ['paper', 'Nilüfer Postası', '#d93d45', '#961e2a'],
  ['map', 'Map', '#249e8a', '#166a69'],
  ['bank', 'Nilüfer Mobil', '#2d5fb8', '#17346e'],
  ['jobs', 'Jobs', '#d6822c', '#985017'],
  ['missions', 'Missions', '#8a52ba', '#572d85'],
  ['property', 'Property', '#b86842', '#7d3d22'],
  ['radio', 'Radio', '#b44874', '#75254b'],
  ['stats', 'Stats', '#2f8fa8', '#1b5a73'],
  ['settings', 'Settings', '#687687', '#3f4957'],
  ['snake', 'Snake', '#55873d', '#315422'],
];
const dockApps = [
  ['messages', 'Messages', '#2fb864', '#188243'],
  ['calls', 'Calls', '#24a678', '#146e4f'],
  ['taxi', 'Taksi', '#f5c224', '#d89b08', true],
  ['camera', 'Camera', '#495668', '#262f3d'],
];
const apps = [...gridApps, ...dockApps];

const services = [
  ['taxi', 'Yellow Taxi (Stand)', 'Stay by the kerb. A 16-plate cab is rolling your way.', '#e2a30a'],
  ['mechanic', 'Zafer’s Garage', 'I’ll bring your last car round. If it rattles, pretend it always did.', '#4b6b8f'],
  ['ambulance', '112 Emergency Medical', 'A 112 red-and-white ambulance is dispatched. Keep the road clear.', '#c9343b'],
  ['police', '112 / 155 Police', 'We have your location in Nilüfer. A patrol car is en route.', '#2b5494'],
  ['friend', 'A friend with a car', 'I can give you a lift. Just don’t say “five minutes away” again.', '#2b8a5a'],
];

const taxiTariffs = [
  { from: '2026-10-11', open: 65, km: 55, min: 190, dispatchMeter: true },
  { from: '2026-03-15T08', open: 52, km: 45, min: 150, dispatchMeter: true },
  { from: '2025-07-20T08', open: 45, km: 40, min: 140, dispatchMeter: false },
  { from: '2025-02-09', open: 36, km: 36, min: 115, dispatchMeter: false },
  { from: '2024-08-11', open: 30, km: 30, min: 90, dispatchMeter: false },
  { from: '2024-01-30', open: 23, km: 22, min: 70, dispatchMeter: false },
];

const newsSections = ['All', 'City', 'Traffic', 'Economy', 'Weather', 'Neighbourhood', 'Sport'];

const art = {
  messages: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3.5z M8 9h8M8 13h5',
  calls: 'M6 3l4 4-2 3 6 6 3-2 4 4c-2 7-16 0-18-10C2 5 4 3 6 3z',
  taxi: 'M5 11l2-5h10l2 5M4 11h16v6H4zM9 6V4h6v2M7 17v2M17 17v2M7.5 14h.01M16.5 14h.01',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15M15 6v15',
  bank: 'M3 8l9-5 9 5zM5 10v7m5-7v7m4-7v7m5-7v7M3 20h18',
  jobs: 'M3 8h18v12H3zM8 8V5h8v3M3 12l9 3 9-3',
  missions: 'M7 5H4v16h16V5h-3M8 3h8v5H8zM8 13l2 2 5-4M8 18h8',
  property: 'M2 11l10-8 10 8M5 10v11h14V10M10 21v-7h4v7',
  social: 'M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M17.2 6.8h.01',
  paper: 'M5 4h14v16H6a2 2 0 0 1-2-2V6h1m4 3h6m-6 4h6m-6 4h4',
  camera: 'M3 7h4.5L9.5 4h5l2 3H21v12H3zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  radio: 'M3 8h18v12H3zM5 8l14-5M13 12h5m-5 4h5M8 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  stats: 'M3 3v18h18M7 17v-4m5 4V9m5 8V5',
  settings: 'M3 6h18m-18 6h18m-18 6h18M8 4v4m8 2v4m-6 2v4',
  snake: 'M3 5h13a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h10m1 0h2m-1-1v2',
  signal: 'M3 19v-3m4.5 3v-6m4.5 6v-9m4.5 9V7',
  battery: 'M2 7h16v10H2zM21 10v4M5 10v4m3-4v4m3-4v4',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  back: 'M14 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
};

const svgNS = 'http://www.w3.org/2000/svg';
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const conditions = {
  clear: 'Clear', fair: 'Fair', overcast: 'Overcast', drizzle: 'Drizzle', rain: 'Rain',
  storm: 'Thunderstorms', fog: 'Fog', snow: 'Snow', lodos: 'Lodos wind',
};
const moves = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const snakeWidth = 20;
const snakeHeight = 14;
const snakeCell = 14;
const waveHeights = [28, 62, 44, 86, 54, 96, 40, 74, 58, 90, 48, 72, 34, 66, 82, 46, 70, 38, 60, 42];
const avatarTones = [
  ['#3c6e9c', '#214266'], ['#2d825d', '#184e38'], ['#9e5838', '#61301c'],
  ['#784f9e', '#482969'], ['#a3455a', '#632232'], ['#4f6b7a', '#2b3e4a'],
];

const data = { social: [], stories: [], paper: [], radio: [] };
const list = (value) => Array.isArray(value) ? value
  : value instanceof Map || value instanceof Set ? [...value.values()]
    : value && typeof value === 'object' ? Object.values(value) : [];
const label = (value) => String(value ?? '').replace(/[_-]/g, ' ')
  .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase());
const nameOf = (item) => typeof item === 'string' ? label(item) : item?.title ?? item?.name ?? label(item?.id);
const day = () => G.sky?.date instanceof Date && Number.isFinite(+G.sky.date) ? G.sky.date : null;
const dateKey = () => day()?.toISOString().slice(0, 10) ?? '2024-05-11';
const time = () => {
  const minutes = Math.floor((G.sky?.hour ?? 0) * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = String(text);
  return node;
}

function icon(id) {
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'bc-phone-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svgNS, 'path');
  for (const [key, value] of Object.entries({
    d: art[id], fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  })) path.setAttribute(key, value);
  svg.append(path);
  return svg;
}

function initials(name) {
  const parts = String(name ?? '?').replace(/["“”]/g, '').trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase() || '?';
}

function toneFor(name) {
  let hash = 0;
  for (const ch of String(name ?? '')) hash = (hash * 31 + ch.charCodeAt(0)) & 0xffff;
  return avatarTones[hash % avatarTones.length];
}

function avatar(name) {
  const badge = el('span', 'bc-phone-avatar', initials(name));
  const [a, b] = toneFor(name);
  badge.style.setProperty('--av-a', a);
  badge.style.setProperty('--av-b', b);
  return badge;
}

function installStyle() {
  const href = new URL('../../css/phone.css', import.meta.url).href;
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((link) => link.href === href)) return;
  const link = el('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}

const keyboard = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'ok', Escape: 'cancel', Backspace: 'cancel',
};

export class Phone {
  constructor() {
    G.phone = this;
    this.threads = new Map();
    this.ledger = [];
    this.gallery = [];
    this.calls = [];
    this.pendingActions = new Set();
    this.likedPosts = new Set();
    this.seenStories = new Set();
    this.pushedDates = new Set();
    this.volume = { master: 100, effects: 100, radio: 70 };
    this.newsPushEnabled = true;
    this.socialTab = 'feed';
    this.newsSection = 'All';
    this.screen = 'lock';
    this.cursor = 0;
    this.history = [];
    this.keys = new Set();
    this.activeCall = null;
    this.playingVoice = null;
    this.taxiDest = null;
    this.shown = false;
    this.station = null;
    this.snakeBest = 0;
    this.seededFor = null;

    this.load = {
      social: import('../data/posts.js').then((mod) => {
        data.stories = list(mod.STORIES);
        return mod.POSTS;
      }, () => []),
      paper: import('../data/paper.js').then((mod) => mod.PAPER, () => []),
      radio: import('../data/radio.js').then((mod) => mod.RADIO, () => []),
    };
    for (const [key, pending] of Object.entries(this.load)) {
      pending.then((entries) => {
        data[key] = list(entries);
        if (this.shown && ['lock', key].includes(this.screen)) this.render();
      });
    }

    this.build();
    this.seedThreads();

    G.on('money', (entry) => {
      const amount = typeof entry === 'number' ? entry : entry?.amount ?? entry?.delta;
      if (!Number.isFinite(amount)) return;
      this.ledger.unshift({ amount, reason: entry?.reason, date: dateKey(), time: time() });
      if (this.ledger.length > 30) this.ledger.pop();
      if (this.shown && this.screen === 'bank') this.render();
    });
    G.on('radio:set', (entry) => {
      this.station = typeof entry === 'string' ? entry : entry?.id ?? entry?.station ?? null;
      if (this.shown && this.screen === 'radio') this.render();
    });
    for (const ev of ['newGame', 'load']) {
      G.on(ev, () => {
        this.ledger.length = 0;
        this.taxiDest = null;
        this.mapTarget = null;
        this.mapRoute = null;
        this.seededFor = null;
        this.threads.clear();
        this.snake = null;
        this.calls.length = 0;
        this.activeCall = this.playingVoice = null;
        this.pushedDates.clear();
        if (ev === 'newGame') {
          this.gallery.length = this.snakeBest = 0;
          this.likedPosts.clear();
          this.seenStories.clear();
          this.socialTab = 'feed';
        }
        this.seedThreads();
        if (this.shown) this.render(true);
      });
    }
  }

  seedThreads() {
    const who = this.kerem ? 'kerem' : 'defne';
    if (this.seededFor === who) return;
    this.seededFor = who;
    for (const [k, thread] of this.threads) {
      if (thread.starter) this.threads.delete(k);
    }
    const starter = this.kerem ? [
      {
        from: 'Zafer',
        items: [
          { text: 'İzmir Yolu is crawling past Küçük Sanayi. Take the Fuzuli side road if you’re on the bike.', time: '16:30' },
          { text: 'Noted. Owe you a tea.', sent: true, time: '16:34' },
        ],
      },
      {
        from: 'Münevver',
        items: [
          {
            voice: {
              duration: '0:09',
              transcript: 'Are you coming up or are you standing by the teahouse again? Buy two loaves on your way, the smaller ones disappear in one supper.',
            },
            time: '17:02',
          },
        ],
      },
      {
        from: 'Nermin Abla',
        items: [
          { text: 'Kerem, the fifth-floor landing bulb is fixed. Please do not knock it with a box again.', time: '16:15' },
          {
            voice: {
              duration: '0:14',
              transcript: 'Also tell Münevver Teyze the courier left an unmarked envelope at the bakery. Don’t open it in the rain, bring it straight up.',
            },
            time: '16:48',
          },
        ],
      },
    ] : [
      {
        from: 'Volkan "Civciv"',
        items: [
          { text: 'Saved the copy you asked for. Drop by the shop whenever you finish the viewing.', time: '15:52' },
          { text: 'On my way after five.', sent: true, time: '16:04' },
        ],
      },
      {
        from: 'Nermin Abla',
        items: [
          {
            voice: {
              duration: '0:13',
              transcript: 'Defne kızım, somebody slipped another "urban renewal consultancy" flyer under every door in Blok B. Come look at the wording when you pass Fuzuli.',
            },
            time: '16:40',
          },
        ],
      },
    ];
    for (const entry of starter) {
      if (!this.threads.has(entry.from)) {
        this.threads.set(entry.from, { from: entry.from, items: entry.items, unread: 0, starter: true });
      }
    }
  }

  build() {
    installStyle();
    this.layer = G.ui?.layer('bc-phone-layer') ?? el('div', 'bc-phone-layer');
    if (!this.layer.isConnected) document.body.append(this.layer);
    this.shell = el('aside', 'bc-phone');
    this.shell.setAttribute('aria-label', 'Phone');
    this.shell.inert = true;

    this.face = el('div', 'bc-phone-screen');

    const status = el('div', 'bc-phone-status');
    const left = el('div', 'bc-phone-status-left');
    this.clock = el('time');
    this.unread = el('span', 'bc-phone-unread-dot');
    this.unread.hidden = true;
    left.append(this.clock, this.unread);

    const hole = el('span', 'bc-phone-camera-hole');
    hole.setAttribute('aria-hidden', 'true');

    const indicators = el('div', 'bc-phone-indicators');
    this.netLabel = el('span', 'bc-phone-net', '4.5G');
    this.batteryWrap = el('span', 'bc-phone-battery');
    this.batteryText = el('span', '', '84%');
    this.batteryWrap.append(this.batteryText, icon('battery'));
    indicators.append(this.netLabel, icon('signal'), this.batteryWrap);
    this.indicators = indicators;
    status.append(left, hole, indicators);

    this.header = el('div', 'bc-phone-header');
    this.title = el('h2', 'bc-phone-title');
    this.subtitle = el('span', 'bc-phone-subtitle');
    this.header.append(this.title, this.subtitle);

    this.body = el('div', 'bc-phone-body');
    this.body.tabIndex = -1;

    this.crack = document.createElementNS(svgNS, 'svg');
    this.crack.setAttribute('class', 'bc-phone-crack');
    this.crack.setAttribute('viewBox', '0 0 72 84');
    this.crack.setAttribute('aria-hidden', 'true');
    const fracture = document.createElementNS(svgNS, 'path');
    fracture.setAttribute('d', 'M72 4 56 17 63 30 50 39 54 57 42 70M56 17 40 20 33 29 17 34M63 30 72 34');
    fracture.setAttribute('fill', 'none');
    fracture.setAttribute('stroke', '#f7fcff78');
    fracture.setAttribute('stroke-width', '0.9');
    this.crack.append(fracture);

    const nav = el('nav', 'bc-phone-nav');
    const backBtn = el('button');
    backBtn.type = 'button';
    backBtn.title = 'Back';
    backBtn.setAttribute('aria-label', 'Back');
    backBtn.append(icon('back'));
    backBtn.addEventListener('click', () => this.back());

    const homeBtn = el('button');
    homeBtn.type = 'button';
    homeBtn.title = 'Home';
    homeBtn.setAttribute('aria-label', 'Home');
    homeBtn.append(el('span', 'bc-phone-home-pill'));
    homeBtn.addEventListener('click', () => this.home());

    const closeBtn = el('button');
    closeBtn.type = 'button';
    closeBtn.title = 'Close phone';
    closeBtn.setAttribute('aria-label', 'Close phone');
    closeBtn.append(icon('close'));
    closeBtn.addEventListener('click', () => this.close());

    nav.append(backBtn, homeBtn, closeBtn);
    this.face.append(status, this.header, this.body, this.crack, nav);
    this.shell.append(this.face);
    this.layer.append(this.shell);

    window.addEventListener('keydown', (event) => {
      if (!this.shown || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        if (this.screen === 'map' && this.focusables[this.cursor] === this.mapCanvas && this.focusables.length > 1) {
          this.select(1, true);
          this.sound('move');
        } else {
          this.select(this.cursor + (event.shiftKey ? -1 : 1), true);
          this.sound('move');
        }
        return;
      }
      // The key that took the call answers it and goes on in it too.
      const action = keyboard[event.key] ?? (this.activeCall && this.screen === 'call' && G.input?.map?.interact?.includes(event.code) ? 'ok' : '');
      if (!action) return;
      if (action === 'ok' && nav.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      this.keys.add(action);
      if (!event.repeat || !['ok', 'cancel'].includes(action)) this.drive(action);
    }, true);
  }

  get kerem() { return (G.state?.char ?? G.player?.id) === 'kerem'; }

  get networkTag() { return dateKey() >= '2026-04-01' ? '5G' : '4.5G'; }

  currentTariff() {
    const today = `${dateKey()}T${String(Math.floor(G.sky?.hour ?? 0)).padStart(2, '0')}`;
    return taxiTariffs.find((t) => today >= t.from) ?? taxiTariffs.at(-1);
  }

  open(app) {
    this.seedThreads();
    if (!this.shown) {
      this.previousFocus = document.activeElement;
      this.shown = true;
      G.emit('phoneOpen');
      this.shell.inert = false;
      this.shell.classList.add('is-open');
      this.history.length = 0;
      this.detail = null;
      this.cursor = 0;
      if (this.activeCall && !this.activeCall.started) {
        this.screen = 'call';
      } else if (app && apps.some(([id]) => id === app) && (app !== 'snake' || this.kerem)) {
        this.screen = app;
      } else {
        this.screen = 'lock';
      }
      this.render(true);
    } else {
      if (!this.activeCall && app && app !== this.screen && apps.some(([id]) => id === app) && (app !== 'snake' || this.kerem)) {
        this.go(app);
      }
      if (this.activeCall && !this.activeCall.started && this.screen !== 'call') this.go('call');
    }
    this.status();
    if (!this.shell.contains(document.activeElement)) this.body.focus({ preventScroll: true });
  }

  close() {
    if (!this.shown) return;
    this.shown = false;
    this.playingVoice = null;
    this.shell.classList.remove('is-open');
    this.shell.inert = true;
    const next = this.previousFocus;
    this.previousFocus = null;
    if (next?.isConnected) next.focus({ preventScroll: true });
    if (this.activeCall) this.endCall(false, false);
  }

  lock() {
    if (this.screen === 'call' && this.activeCall) this.endCall(false, false);
    this.history.length = 0;
    this.screen = 'lock';
    this.detail = null;
    this.cursor = 0;
    this.render(true);
  }

  home() {
    if (this.screen === 'call' && this.activeCall) this.endCall(false, false);
    this.history.length = 0;
    this.screen = 'home';
    this.detail = null;
    this.cursor = 0;
    this.render(true);
  }

  go(screen, detail) {
    if (screen === this.screen && detail === this.detail) return;
    if (this.screen === 'lock') {
      this.history.length = 0;
      this.history.push(['home', null, 0, 0]);
    } else {
      this.history.push([this.screen, this.detail, this.cursor, this.body.scrollTop]);
    }
    this.screen = screen;
    this.detail = detail;
    this.cursor = screen === 'social' && this.socialTab === 'group' ? 1 : 0;
    this.render(true);
  }

  back() {
    if (this.screen === 'call' && this.activeCall) return this.endCall(false);
    this.previous();
  }

  previous() {
    const last = this.history.pop();
    if (!last) return this.close();
    [this.screen, this.detail, this.cursor] = last;
    this.render();
    this.body.scrollTop = last[3];
  }

  checkNewsPush() {
    const today = dateKey();
    if (!this.newsPushEnabled || this.pushedDates.has(today) || !data.paper.length) return;
    const breaking = data.paper.find((item) => item.date === today && item.push && this.unlocked(item));
    if (!breaking) return;
    this.pushedDates.add(today);
    G.ui?.notify(breaking.push, { title: 'Nilüfer Postası', icon: 'phone', seconds: 4 });
  }

  update(dt) {
    const hit = (key) => G.input?.hit(key);
    const padUp = G.input?.device === 'pad' && hit('up');
    if (hit('phone') && !(this.shown && padUp)) {
      if (this.shown) this.close();
      else if (!G.paused && G.mode === 'play' && G.player.health > 0 && !G.police?.booking) {
        this.open();
        G.input.eat('up'); // the same button on a pad
      }
    }
    if (!this.shown && this.calls.length) this.incoming();

    // Whose day it is changes at midnight or with the person: looked up twice a second while the phone is away.
    const context = this.shown || !this.context || G.frame % 30 === 0 ? `${this.kerem}:${dateKey()}` : this.context;
    if (this.context !== context) {
      const hadContext = !!this.context;
      this.context = context;
      if (hadContext) this.checkNewsPush();
      if (this.shown) {
        if (this.screen === 'snake' && !this.kerem) this.home();
        else if (['lock', 'home', 'social', 'paper', 'taxi'].includes(this.screen)) this.render();
      }
    }

    if (this.playingVoice) {
      this.playingVoice.left -= dt;
      if (this.playingVoice.left <= 0) {
        this.playingVoice = null;
        if (this.shown && this.screen === 'thread') this.render();
      }
    }

    if (this.shown) {
      this.status();
      // The dial of the car was turned, by hand or from here.
      if (this.screen === 'radio' && G.player?.vehicle && G.audio?.radio && (G.audio.radio.now.station?.id ?? null) !== this.station) this.render();
      if (!this.activeCall && this.calls.length) this.incoming();
      for (const key of ['cancel', 'up', 'down', 'left', 'right', 'ok']) {
        if (this.shown && !this.keys.has(key) && hit(key)) this.drive(key);
      }
      const call = this.activeCall;
      if (call?.wait > 0 && (call.wait -= dt) <= 0) {
        call.wait = 0;
        G.emit(`call:${call.service}`, { x: G.player?.pos?.x, z: G.player?.pos?.z });
        this.dispatchService(call.service);
        if (this.shown && this.activeCall === call && this.screen === 'call') this.render();
      }
      if (this.screen === 'taxi' && (this.taxiSeen !== this.cab?.phase || this.tariff !== this.currentTariff())) this.render();
      if (this.screen === 'map') this.drawMap();
      if (this.screen === 'snake') this.tickSnake(dt);
    }
    this.keys.clear();
  }

  /** The taxi on its way to the player. */
  get cab() {
    const rec = G.transit?.ride ? null : G.transit?.calling;
    return rec?.kind === 'taxi' && ['pickup', 'wait'].includes(rec.phase) ? rec : null;
  }

  get account() {
    return G.state?.phone?.shop?.[this.kerem ? 'kerem' : 'defne'] ?? {};
  }

  /** Full at breakfast for those who own a charger, and down a little with every hour. */
  get battery() {
    const full = this.account.charger ? 100 : this.kerem ? 74 : 90;
    return `${Math.round(full - 2 * (((G.sky?.hour ?? 12) + 17) % 24))}%`;
  }

  status() {
    this.shell.classList.toggle('is-kerem', this.kerem);
    this.crack.toggleAttribute('hidden', !this.kerem);
    const now = time();
    if (this.clock.textContent !== now) this.clock.textContent = now;
    if (this.homeClock && ['home', 'lock'].includes(this.screen) && this.homeClock.textContent !== now) {
      this.homeClock.textContent = now;
    }
    const net = this.networkTag;
    if (this.netLabel.textContent !== net) this.netLabel.textContent = net;
    const pct = this.battery;
    if (this.batteryText.textContent !== pct) this.batteryText.textContent = pct;
    this.indicators.title = `${net} · Signal full · Battery ${pct}`;
    const weather = conditions[G.sky?.weather] ?? 'Fair';
    if (this.weather && ['home', 'lock'].includes(this.screen) && this.weather.textContent !== weather) {
      this.weather.textContent = weather;
    }
    const unread = [...this.threads.values()].reduce((total, thread) => total + thread.unread, 0);
    this.unread.hidden = !unread;
    if (this.unread.textContent !== String(unread)) this.unread.textContent = String(unread);
    this.unread.title = `${unread} unread ${unread === 1 ? 'message' : 'messages'}`;
  }

  sound(name) {
    if (this.volume.master && this.volume.effects) G.audio?.ui?.(name);
  }

  drive(action) {
    if (action === 'cancel') { this.sound('back'); return this.back(); }
    if (this.screen === 'snake' && this.snake?.running) {
      return action === 'ok' ? this.toggleSnake() : this.turnSnake(action);
    }
    if (this.screen === 'map' && this.focusables[this.cursor] === this.mapCanvas) return this.mapInput(action);
    const active = this.focusables[this.cursor];
    if (active?.type === 'range' && ['left', 'right'].includes(action)) {
      action === 'left' ? active.stepDown() : active.stepUp();
      active.dispatchEvent(new Event('input'));
      return;
    }
    if (action === 'ok') {
      if (active?.type === 'range') return this.select(this.cursor + 1, true);
      return active?.click();
    }
    if (!this.focusables.length) {
      this.body.scrollBy({ top: action === 'up' || action === 'left' ? -100 : 100, behavior: 'smooth' });
      return;
    }
    const step = this.screen === 'home' ? 4 : 1;
    const offset = { up: -step, down: step, left: -1, right: 1 }[action];
    if (offset) { this.select(this.cursor + offset, true); this.sound('move'); }
  }

  addFocus(node) {
    const index = this.focusables.push(node) - 1;
    node.addEventListener('focus', () => this.select(index));
    return node;
  }

  select(index, reveal = false) {
    this.focusables[this.cursor]?.classList.remove('is-selected');
    this.cursor = Math.max(0, Math.min(index, this.focusables.length - 1));
    const active = this.focusables[this.cursor];
    active?.classList.add('is-selected');
    if (reveal) active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  button(parent, title, action, note = '', iconId, colourA, colourB, darkInk = false, badge = 0) {
    const button = el('button', iconId ? 'bc-phone-app' : 'bc-phone-row');
    button.type = 'button';
    if (iconId) {
      const tile = el('span', `bc-phone-tile${darkInk ? ' is-dark-ink' : ''}`);
      tile.style.setProperty('--tile-a', colourA);
      tile.style.setProperty('--tile-b', colourB ?? colourA);
      tile.append(icon(iconId));
      if (badge > 0) tile.append(el('span', 'bc-phone-badge', badge > 9 ? '9+' : badge));
      button.append(tile);
    }
    button.append(el('span', 'bc-phone-row-title', title));
    if (note) button.append(el('span', 'bc-phone-note', note));
    button.addEventListener('click', () => { this.sound('click'); action(); });
    this.addFocus(button);
    parent.append(button);
    return button;
  }

  render(reset = false) {
    this.focusables = [];
    const focused = this.body.contains(document.activeElement);
    this.body.replaceChildren();
    const immersive = ['lock', 'home'].includes(this.screen);
    const darkApp = ['camera', 'shot', 'call', 'story'].includes(this.screen);
    this.face.classList.toggle('is-immersive', immersive);
    this.face.classList.toggle('is-dark-app', darkApp);
    this.body.classList.toggle('is-lock', this.screen === 'lock');
    this.body.classList.toggle('is-home', this.screen === 'home');

    const titles = {
      thread: this.detail?.from,
      call: this.activeCall?.who,
      issue: 'Nilüfer Postası',
      post: this.detail?.from,
      story: this.detail?.from,
      shot: 'Photograph',
      taxi: 'Bursa Taksi',
    };
    const subtitles = {
      paper: 'niluferpostasi.com',
      social: this.socialTab === 'group' ? 'Blok B · 24 members' : 'Ataevler',
      bank: this.kerem ? 'Kerem A.' : 'Defne Y.',
      taxi: '16 · Nilüfer',
      camera: `${this.gallery.length}/12`,
      map: G.world?.district?.(G.player?.pos?.x ?? 0, G.player?.pos?.z ?? 0) || 'Nilüfer',
    };
    this.header.hidden = immersive;
    this.title.textContent = titles[this.screen] ?? apps.find(([id]) => id === this.screen)?.[1] ?? 'Phone';
    this.subtitle.textContent = subtitles[this.screen] ?? '';

    const views = {
      lock: this.renderLock,
      home: this.renderHome,
      messages: this.renderMessages,
      thread: this.renderThread,
      calls: this.renderCalls,
      call: this.renderCall,
      taxi: this.renderTaxi,
      map: this.renderMap,
      bank: this.renderBank,
      jobs: this.renderJobs,
      missions: this.renderMissions,
      property: this.renderProperty,
      social: this.renderSocial,
      post: this.renderPost,
      story: this.renderStory,
      paper: this.renderPaper,
      issue: this.renderIssue,
      camera: this.renderCamera,
      shot: this.renderShot,
      radio: this.renderRadio,
      stats: this.renderStats,
      settings: this.renderSettings,
      snake: this.renderSnake,
    };
    views[this.screen]?.call(this);

    if (focused && this.shown) this.body.focus({ preventScroll: true });
    if (reset) this.body.scrollTop = this.screen === 'thread' ? this.body.scrollHeight : 0;
    if (reset && this.screen === 'thread' && this.latestReply != null) this.select(this.latestReply, true);
    else if (reset && this.screen === 'lock' && this.unlockFocus != null) this.select(this.unlockFocus);
    else this.select(this.cursor);
  }

  note(text, parent = this.body) { parent.append(el('p', 'bc-phone-note', text)); }

  renderLock() {
    const hero = el('div', 'bc-phone-lock-hero');
    const lockBadge = el('div', 'bc-phone-lock-icon');
    lockBadge.append(icon('lock'));
    this.homeClock = el('time', 'bc-phone-lock-clock');
    const date = day();
    const dateLine = el('div', 'bc-phone-lock-date', date ? dateFormat.format(date) : 'Sat, 11 May 2024');
    this.weather = el('div', 'bc-phone-lock-weather');
    hero.append(lockBadge, this.homeClock, dateLine, this.weather);

    const notifs = el('div', 'bc-phone-lock-notifs');
    const latestThread = [...this.threads.values()].reverse()[0];
    if (latestThread) {
      const last = latestThread.items.at(-1);
      const preview = last?.voice ? `Voice message (${last.voice.duration})` : last?.text ?? '';
      const card = el('button', 'bc-phone-notif');
      card.type = 'button';
      const top = el('div', 'bc-phone-notif-top');
      top.append(el('span', '', 'Messages'), el('span', '', last?.time ?? 'now'));
      card.append(top, el('div', 'bc-phone-notif-title', latestThread.from), el('div', 'bc-phone-notif-text', preview));
      card.addEventListener('click', () => {
        this.sound('click');
        latestThread.unread = 0;
        this.go('thread', latestThread);
        this.status();
      });
      this.addFocus(card);
      notifs.append(card);
    }

    const pushNews = this.dated(data.paper).find((entry) => entry.push);
    if (pushNews) {
      const card = el('button', 'bc-phone-notif');
      card.type = 'button';
      const top = el('div', 'bc-phone-notif-top is-push');
      top.append(el('span', '', 'Nilüfer Postası · Push'), el('span', '', pushNews.time ?? pushNews.date));
      card.append(top, el('div', 'bc-phone-notif-title', pushNews.title), el('div', 'bc-phone-notif-text', pushNews.push));
      card.addEventListener('click', () => {
        this.sound('click');
        this.go('issue', pushNews);
      });
      this.addFocus(card);
      notifs.append(card);
    }

    const latestGroup = this.dated(data.social).find((entry) => entry.channel === 'group');
    if (latestGroup) {
      const card = el('button', 'bc-phone-notif');
      card.type = 'button';
      const top = el('div', 'bc-phone-notif-top is-group');
      top.append(el('span', '', 'Blok B Group'), el('span', '', latestGroup.date));
      card.append(top, el('div', 'bc-phone-notif-title', latestGroup.from), el('div', 'bc-phone-notif-text', latestGroup.text));
      card.addEventListener('click', () => {
        this.sound('click');
        this.socialTab = 'group';
        this.go('social');
      });
      this.addFocus(card);
      notifs.append(card);
    }

    const actions = el('div', 'bc-phone-lock-actions');
    const camBtn = el('button', 'bc-phone-lock-shortcut');
    camBtn.type = 'button';
    camBtn.title = 'Camera';
    camBtn.setAttribute('aria-label', 'Open camera');
    camBtn.append(icon('camera'));
    camBtn.addEventListener('click', () => { this.sound('click'); this.go('camera'); });
    this.addFocus(camBtn);

    const unlock = el('button', 'bc-phone-unlock-btn', G.input?.device === 'touch' ? 'Tap · Unlock' : `${G.input?.label?.('ok') ?? 'Enter'} · Unlock`);
    unlock.type = 'button';
    unlock.addEventListener('click', () => { this.sound('ok'); this.home(); });
    this.unlockFocus = this.focusables.length;
    this.addFocus(unlock);

    const taxiBtn = el('button', 'bc-phone-lock-shortcut');
    taxiBtn.type = 'button';
    taxiBtn.title = 'Taksi';
    taxiBtn.setAttribute('aria-label', 'Open Taksi');
    taxiBtn.append(icon('taxi'));
    taxiBtn.addEventListener('click', () => { this.sound('click'); this.go('taxi'); });
    this.addFocus(taxiBtn);

    actions.append(camBtn, unlock, taxiBtn);
    this.body.append(hero, notifs, actions);
    this.status();
  }

  renderHome() {
    const widget = el('div', 'bc-phone-widget');
    this.homeClock = el('time', 'bc-phone-big-clock');
    const meta = el('div', 'bc-phone-widget-meta');
    this.weather = el('div', 'bc-phone-weather');
    const date = day();
    const street = G.world?.street?.(G.player?.pos?.x ?? 0, G.player?.pos?.z ?? 0) || 'Ataevler · Nilüfer';
    meta.append(
      this.weather,
      el('div', '', date ? dateFormat.format(date) : 'Sat, 11 May 2024'),
      el('div', 'bc-phone-widget-street', street),
    );
    widget.append(this.homeClock, meta);

    const unread = [...this.threads.values()].reduce((total, t) => total + t.unread, 0);
    const hasBreaking = this.dated(data.paper).some((p) => p.breaking);

    const grid = el('div', 'bc-phone-grid');
    for (const [id, title, a, b, darkInk] of gridApps) {
      if (id === 'snake' && !this.kerem) continue;
      const badge = id === 'paper' && hasBreaking ? 1 : 0;
      this.button(grid, title, () => this.go(id), '', id, a, b, darkInk, badge);
    }

    const dock = el('div', 'bc-phone-dock');
    for (const [id, title, a, b, darkInk] of dockApps) {
      const badge = id === 'messages' ? unread : 0;
      this.button(dock, title, () => this.go(id), '', id, a, b, darkInk, badge);
    }

    this.body.append(widget, grid, dock);
    this.status();
  }

  message(from, text, { reply = [], action, voice } = {}) {
    this.seedThreads();
    const who = typeof from === 'string' ? from : from?.name ?? 'Unknown number';
    let thread = this.threads.get(who);
    if (!thread) {
      thread = { from: who, items: [], unread: 0 };
      this.threads.set(who, thread);
    }
    thread.items.push({ text, voice, reply: list(reply), action, time: time() });
    this.threads.delete(who);
    this.threads.set(who, thread);
    const reading = this.shown && this.screen === 'thread' && this.detail === thread;
    if (!reading) thread.unread++;
    this.sound('message');
    if (this.volume.master && this.volume.effects) navigator.vibrate?.(70);
    const alertText = voice ? `Voice message (${voice.duration ?? '0:10'})` : String(text);
    G.ui?.notify(alertText, { title: who, icon: 'phone', seconds: 4 });
    if (this.shown && (reading || this.screen === 'messages' || this.screen === 'lock')) this.render(reading);
    if (this.shown) this.status();
  }

  renderMessages() {
    this.seedThreads();
    if (!this.threads.size) this.note('No messages. A rare moment of peace.');
    for (const thread of [...this.threads.values()].reverse()) {
      const last = thread.items.at(-1);
      const preview = last?.voice ? `Voice message · ${last.voice.duration}` : last?.text ?? '';
      const row = el('button', 'bc-phone-row');
      row.type = 'button';
      const wrap = el('div', 'bc-phone-thread-row');
      const meta = el('div', 'bc-phone-thread-meta');
      const head = el('div', 'bc-phone-thread-head');
      const unread = thread.unread ? ` (${thread.unread})` : '';
      head.append(el('span', 'bc-phone-row-title', `${thread.from}${unread}`), el('span', 'bc-phone-note', last?.time ?? ''));
      meta.append(head, el('span', 'bc-phone-thread-preview', preview));
      wrap.append(avatar(thread.from), meta);
      row.append(wrap);
      row.addEventListener('click', () => {
        this.sound('click');
        thread.unread = 0;
        this.go('thread', thread);
        this.status();
      });
      this.addFocus(row);
      this.body.append(row);
    }
  }

  renderThread() {
    const thread = this.detail;
    this.latestReply = null;
    for (const entry of thread.items) {
      const firstReply = this.focusables.length;
      const bubble = el('div', `bc-phone-bubble${entry.sent ? ' is-sent' : ''}`);
      if (entry.voice) {
        const playing = this.playingVoice?.entry === entry;
        const btn = el('button', `bc-phone-voice${playing ? ' is-playing' : ''}`);
        btn.type = 'button';
        btn.setAttribute('aria-label', `${playing ? 'Stop' : 'Play'} voice message, ${entry.voice.duration}`);
        btn.append(el('span', 'bc-phone-voice-play', playing ? '❚❚' : '▶'));
        const wave = el('span', 'bc-phone-wave');
        wave.setAttribute('aria-hidden', 'true');
        for (const h of waveHeights) {
          const bar = el('i');
          bar.style.setProperty('--bar', `${h}%`);
          wave.append(bar);
        }
        btn.append(wave, el('span', 'bc-phone-voice-dur', entry.voice.duration ?? '0:12'));
        btn.addEventListener('click', () => {
          this.sound('click');
          entry.voicePlayed = true;
          this.playingVoice = playing ? null : { entry, left: 4 };
          this.render();
        });
        this.addFocus(btn);
        bubble.append(btn);
        if (playing || entry.voicePlayed) {
          bubble.append(el('div', 'bc-phone-transcript', `“${entry.voice.transcript}”`));
        } else {
          bubble.append(el('div', 'bc-phone-note', 'Tap to play voice message & transcript'));
        }
      }
      if (entry.text) bubble.append(el('p', '', entry.text));
      const foot = el('div', 'bc-phone-bubble-foot');
      foot.append(el('time', '', entry.time));
      if (entry.sent) foot.append(el('span', 'bc-phone-ticks', '✓✓'));
      bubble.append(foot);
      this.body.append(bubble);

      if (entry.used) continue;
      const replies = entry.reply ?? [];
      if (replies.length) {
        replies.forEach((choice, index) => {
          const text = typeof choice === 'string' ? choice : choice?.text ?? choice?.label ?? choice?.value;
          if (text == null) return;
          this.button(this.body, text, () => this.replyTo(thread, entry, choice, index, text));
        });
      } else if (entry.action) {
        this.button(this.body, 'Open', () => this.replyTo(thread, entry));
      }
      if (this.focusables.length > firstReply) this.latestReply = firstReply;
    }
  }

  replyTo(thread, entry, choice, index, text) {
    if (entry.used) return;
    entry.used = true;
    if (text != null) thread.items.push({ text, sent: true, time: time() });
    this.render(true);
    const value = choice?.value ?? text;
    try {
      const action = choice?.action ?? entry.action;
      if (typeof action === 'function') {
        Promise.resolve(action(value, index)).catch(() => this.noteFailure('The reply could not be handled.'));
      } else if (typeof action === 'string') {
        G.emit(action, { from: thread.from, reply: value, index });
      }
    } catch {
      this.noteFailure('The reply could not be handled.');
    }
  }

  call(who, lines, opts) {
    return this.ring(who, lines, opts);
  }

  ring(who, lines, opts = {}) {
    const name = typeof who === 'string' ? who : who?.name ?? 'Unknown number';
    const script = (Array.isArray(lines) ? lines : lines == null ? [] : [lines]).map((line) => {
      if (Array.isArray(line)) return { who: line[0], text: line[1] };
      return { who: line?.who ?? name, text: line?.text ?? line };
    });
    return new Promise((resolve) => {
      const entry = { who: name, lines: script, resolve, started: false, index: 0, wait: 0 };
      if (opts?.signal) {
        if (opts.signal.aborted) return resolve(false);
        opts.signal.addEventListener('abort', () => {
          if (this.activeCall === entry) this.endCall(false);
          else {
            const i = this.calls.indexOf(entry);
            if (i >= 0) this.calls.splice(i, 1);
            resolve(false);
          }
        }, { once: true });
      }
      this.calls.push(entry);
      if (!this.activeCall) this.incoming();
    });
  }

  incoming() {
    if (this.activeCall || !this.calls.length) return;
    this.activeCall = this.calls.shift();
    this.sound('message');
    if (this.volume.master && this.volume.effects) navigator.vibrate?.([100, 80, 100]);
    this.open();
  }

  endCall(answered, returnToPrevious = true) {
    const call = this.activeCall;
    this.activeCall = null;
    if (returnToPrevious && this.screen === 'call') this.previous();
    call?.resolve?.(answered);
  }

  dispatchService(service) {
    const p = this.point(G.player?.pos);
    if (!p || !G.world) return;
    const kerb = () => {
      const road = G.world.nearestRoad?.(p.x, p.z);
      if (!road || road.d > 45) return null;
      return { x: road.x, z: road.z, heading: Math.atan2(road.tx, road.tz) };
    };
    if (service === 'mechanic' && G.vehicles?.spawn) {
      const bay = (G.state?.garage ?? []).find((g) => g?.car?.id);
      const at = kerb();
      if (!bay && at) return void this.fetchLast(at);
      if (!at) return void G.ui?.notify?.('Move closer to a road for vehicle delivery.', { title: 'Zafer’s Garage', icon: 'phone', seconds: 3 });
      const stored = bay.car;
      G.vehicles.clear?.(at.x, at.z, 5, stored.id, at.heading);
      const v = G.vehicles.spawn(stored.id, {
        ...at,
        ...(stored.color ? { color: stored.color } : {}),
        ...(stored.plate ? { plate: stored.plate } : {}),
        owned: true,
      });
      if (v) {
        v.owned = true;
        if (Number.isFinite(stored.health)) v.health = stored.health;
        if (Number.isFinite(stored.fuelLitres)) {
          v.fuelLitres = stored.fuelLitres;
          if (v.fuelCapacity) v.fuel = v.fuelLitres / v.fuelCapacity;
        }
        G.shops?.setVehicleOptions?.(v, stored);
        delete bay.car;
        G.ui?.notify?.('Zafer left your car at the kerb.', { title: 'Zafer’s Garage', icon: 'phone', seconds: 4 });
      }
    } else if (service === 'ambulance' && G.player) {
      if (G.player.health < 100) {
        const fee = Math.min(G.econ?.balance ?? 0, 500);
        if (fee > 0) G.econ?.spend?.(fee, '112 Emergency care');
        G.player.health = 100;
        const saved = G.state?.chars?.[G.state.char];
        if (saved) saved.health = 100;
        G.ui?.notify?.('112 paramedics treated you at the kerb.', { title: '112 Emergency', icon: 'phone', seconds: 4 });
      } else {
        G.ui?.notify?.('112 checked in: no injuries reported.', { title: '112 Emergency', icon: 'phone', seconds: 3 });
      }
    } else if (service === 'police') {
      if (G.combat?.fights && !G.missions?.active && G.activities?.active?.id !== 'fight') {
        for (const [ped, fight] of [...G.combat.fights]) {
          if (fight?.target === G.player) {
            G.combat.fights.delete(ped);
            ped.flee?.(G.player, 24);
          }
        }
      }
      G.ui?.notify?.('155 patrol acknowledged your location in Nilüfer.', { title: '112 / 155 Police', icon: 'phone', seconds: 4 });
    } else if (service === 'friend' && G.vehicles?.spawn) {
      const at = kerb();
      if (!at) return void G.ui?.notify?.('Step out onto a street so your friend can pull up.', { title: 'Friend', icon: 'phone', seconds: 3 });
      G.vehicles.clear?.(at.x, at.z, 5, 'lineo', at.heading);
      // The one of the last time goes home, if nobody took it.
      if (this.lift && !this.lift.gone && !this.lift.driver && this.lift !== G.player.ride) this.lift.remove();
      const v = this.lift = G.vehicles.spawn('lineo', { ...at, color: '#3b6a8c', owned: true });
      if (v) {
        v.owned = true;
        G.ui?.notify?.('Your friend pulled up at the kerb with the keys in.', { title: 'Lift arrived', icon: 'phone', seconds: 4 });
      }
    }
  }

  /** Whoever keeps no car in a bay gets the last one he drove, wherever it was left. */
  fetchLast(at) {
    const say = (text) => G.ui?.notify?.(text, { title: 'Zafer’s Garage', icon: 'phone', seconds: 4 });
    const last = G.player.ride;
    if (!last || last.mission || last.police || last.taxi || last.ambient && last.driver) return void say('Which car? You have not driven one yet.');
    if (last.wrecked) return void say('That one I can only bring round in a bucket. Find another.');
    if (last === G.player.vehicle || !last.gone && Math.hypot(last.pos.x - G.player.pos.x, last.pos.z - G.player.pos.z) < 40) return void say('It is standing right there, abi.');
    if (G.police?.level) return void say('Not with the police behind you. Call again when it is quiet.');
    const { id, color, plate, upgrades, health, fuelLitres, owned, stolen, livery } = last;
    if (!last.gone) last.remove();
    G.vehicles.clear?.(at.x, at.z, 5, id, at.heading);
    const v = G.vehicles.spawn(id, { ...at, color, plate, livery });
    if (!v) return;
    Object.assign(v, { owned, stolen, authorized: true, health, fuelLitres });
    G.shops?.setVehicleOptions?.(v, { upgrades });
    G.player.ride = v;
    say('Zafer left your last car at the kerb.');
  }

  renderCalls() {
    this.note('Quick services & emergency (112)');
    for (const [service, who, text, colour] of services) {
      const row = el('button', 'bc-phone-row');
      row.type = 'button';
      const wrap = el('div', 'bc-phone-thread-row');
      const av = avatar(who);
      av.style.setProperty('--av-a', colour);
      av.style.setProperty('--av-b', colour);
      const meta = el('div', 'bc-phone-thread-meta');
      meta.append(el('span', 'bc-phone-row-title', who), el('span', 'bc-phone-note', service === 'taxi' ? 'Or use the Taksi app for fares' : 'Tap to dial'));
      wrap.append(av, meta);
      row.append(wrap);
      row.addEventListener('click', () => {
        if (this.activeCall) return;
        this.activeCall = { who, service, started: true, index: 0, lines: [{ who, text }], wait: 1 };
        this.sound('message');
        this.go('call');
      });
      this.addFocus(row);
      this.body.append(row);
    }
  }

  renderCall() {
    const call = this.activeCall;
    if (!call) return;
    const hero = el('div', 'bc-phone-call');
    const ring = el('div', 'bc-phone-call-ring');
    ring.append(icon('calls'));
    hero.append(ring, el('h3', '', call.who), el('p', '', !call.started ? 'Incoming call' : call.wait ? 'Dialling…' : 'Connected · HD Voice'));
    this.body.append(hero);
    if (!call.started) {
      const ans = el('button', 'bc-phone-cta', 'Answer');
      ans.type = 'button';
      ans.addEventListener('click', () => { this.sound('ok'); call.started = true; this.cursor = 0; this.render(true); });
      this.addFocus(ans);
      const dec = el('button', 'bc-phone-cta is-danger', 'Decline');
      dec.type = 'button';
      dec.addEventListener('click', () => { this.sound('back'); this.endCall(false); });
      this.addFocus(dec);
      this.body.append(ans, dec);
    } else if (call.wait) {
      const cancel = el('button', 'bc-phone-cta is-danger', 'Cancel call');
      cancel.type = 'button';
      cancel.addEventListener('click', () => { this.sound('back'); this.endCall(false); });
      this.addFocus(cancel);
      this.body.append(cancel);
    } else {
      const line = call.lines[call.index];
      if (line) {
        const caption = el('div', 'bc-phone-card');
        caption.setAttribute('aria-live', 'polite');
        caption.append(el('h3', '', line.who), el('p', '', line.text));
        this.body.append(caption);
      }
      const more = call.index + 1 < call.lines.length;
      const next = el('button', `bc-phone-cta${more ? '' : ' is-danger'}`, more ? 'Continue' : 'End call');
      next.type = 'button';
      next.addEventListener('click', () => {
        this.sound('click');
        if (more) { call.index++; this.render(); } else this.endCall(true);
      });
      this.addFocus(next);
      this.body.append(next);
    }
  }

  renderTaxi() {
    const tariff = this.tariff = this.currentTariff();
    const pos = this.point(G.player?.pos) ?? { x: 0, z: 0 };
    const street = G.world?.street?.(pos.x, pos.z) || 'Fuzuli Caddesi, Ataevler';

    const hero = el('div', 'bc-phone-taxi-hero');
    hero.append(
      el('strong', '', 'Bursa Sarı Taksi'),
      el('div', '', `Pickup: ${street}`),
    );
    const grid = el('div', 'bc-phone-taxi-tariff');
    for (const [k, v] of [['Opening', `${tariff.open} TL`], ['Per km', `${tariff.km} TL`], ['İndi-bindi', `${tariff.min} TL`]]) {
      const box = el('div');
      box.append(el('span', '', k), el('b', '', v));
      grid.append(box);
    }
    hero.append(grid);
    if (tariff.dispatchMeter) {
      hero.append(el('div', 'bc-phone-note', '2026 rule: meter starts on dispatch.'));
    }
    this.body.append(hero);

    // Taken, given up or never found: no cab is on its way any more.
    const cab = this.cab;
    this.taxiSeen = cab?.phase;
    if (cab) {
      const status = el('div', 'bc-phone-taxi-status');
      status.append(
        el('strong', '', `Cab assigned · ${cab.car.plate}`),
        el('div', '', `${cab.phase === 'wait' ? 'Waiting at the kerb' : 'On its way to you'}${cab.wish ? ` · To ${cab.wish.name}` : ''}`),
      );
      this.body.append(status);
    }

    const cta = el('button', 'bc-phone-cta is-taxi', cab ? 'Cancel this taxi' : this.taxiDest ? `Call taxi to ${this.taxiDest.name}` : 'Call nearest yellow taxi');
    cta.type = 'button';
    cta.addEventListener('click', () => {
      if (this.cab) {
        this.sound('ok');
        G.transit.dismiss();
        this.render();
        return;
      }
      if (G.missions?.active || G.police?.level || G.transit?.ride) {
        this.sound('error');
        G.ui?.notify('No cab free for you just now.', { title: 'Bursa Taksi', icon: 'phone', seconds: 3 });
        return;
      }
      this.sound('ok');
      G.emit('call:taxi', { x: pos.x, z: pos.z, destination: this.taxiDest });
      this.render();
    });
    this.addFocus(cta);
    this.body.append(cta);

    this.body.append(el('h3', 'bc-phone-section', 'Quick destinations & fare estimate'));
    const places = Object.entries(G.places ?? {})
      .map(([id, p]) => ({ id, ...p, distKm: Math.hypot((p.x ?? 0) - pos.x, (p.z ?? 0) - pos.z) * 1.25 / 1000 }))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z) && p.distKm > 0.08)
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, 8);

    if (!places.length) this.note('No saved destinations nearby.');
    for (const place of places) {
      const westTrack = G.state?.flags?.yaylacik_boundary === 'shared' &&
        /^(yaylacik|field_)/.test(place.id);
      const km = westTrack ? place.distKm * 0.85 : place.distKm;
      const est = Math.max(tariff.min, Math.round((tariff.open + km * tariff.km) / 5) * 5);
      const selected = this.taxiDest?.id === place.id;
      const note = `${km.toFixed(1)} km · est. ${money(est)}${westTrack ? ' · open lane' : ''}`;
      this.button(
        this.body,
        `${selected ? '● ' : ''}${place.name ?? label(place.id)}`,
        () => {
          this.taxiDest = selected ? null : place;
          this.render();
        },
        note,
      );
    }
  }

  renderBank() {
    const char = G.state?.char ?? (this.kerem ? 'kerem' : 'defne');
    const hasBank = G.state?.bank && Number.isFinite(G.state.bank[char]);
    const account = hasBank ? G.state.bank[char] : (G.econ?.balance ?? 0);
    const cash = G.econ?.balance ?? 0;
    const card = el('div', 'bc-phone-bank-card');
    const top = el('div', 'bc-phone-bank-top');
    top.append(el('span', '', 'Nilüfer Mobil · TL Account'), el('span', '', 'Contactless'));
    const bal = el('div', 'bc-phone-balance', money(account));
    const iban = el('div', 'bc-phone-bank-iban', this.kerem ? 'TR16 0006 •••• •••• 1604' : 'TR16 0006 •••• •••• 2719');
    card.append(top, bal, iban);
    this.body.append(card);
    if (hasBank) {
      const cashRow = el('div', 'bc-phone-ledger');
      cashRow.append(el('span', '', 'Cash on hand'), el('strong', '', money(cash)));
      this.body.append(cashRow);
    }

    let income = 0;
    let spent = 0;
    for (const item of this.ledger) {
      if (item.amount >= 0) income += item.amount;
      else spent += Math.abs(item.amount);
    }
    const stats = el('div', 'bc-phone-bank-stats');
    const inBox = el('div', 'bc-phone-stat-pill');
    inBox.append(el('span', '', 'Recent in'), el('strong', 'is-credit', `+${money(income)}`));
    const outBox = el('div', 'bc-phone-stat-pill');
    outBox.append(el('span', '', 'Recent out'), el('strong', 'is-debit', `−${money(spent)}`));
    stats.append(inBox, outBox);
    this.body.append(stats);

    this.body.append(el('h3', 'bc-phone-section', 'Account activity'));
    if (!this.ledger.length) this.note('No recent transfers or card taps.');
    for (const entry of this.ledger) {
      const row = el('div', 'bc-phone-ledger');
      const when = `${entry.date} ${entry.time}`.trim();
      row.append(
        el('span', '', entry.reason ?? 'Card / transfer'),
        el('strong', entry.amount < 0 ? 'is-debit' : 'is-credit', `${entry.amount < 0 ? '−' : '+'}${money(Math.abs(entry.amount))}`),
        el('small', 'bc-phone-note', when),
      );
      this.body.append(row);
    }
  }

  entries(system, field) {
    const value = system?.[field];
    return list(typeof value === 'function' ? value.call(system) : value);
  }

  card(title, detail, parent = this.body) {
    const box = el('article', 'bc-phone-card');
    box.append(el('h3', '', title));
    if (detail) box.append(el('p', '', detail));
    parent.append(box);
    return box;
  }

  noteFailure(text) {
    this.sound('error');
    G.ui?.notify(text, { title: 'Phone', icon: 'phone', seconds: 3 });
  }

  renderJobs() {
    const jobs = this.entries(G.jobs, 'list');
    if (!jobs.length) this.note('No side jobs are available right now.');
    for (const job of jobs) {
      const box = this.card(nameOf(job), job.brief ?? job.description);
      if (Number.isFinite(job.reward)) this.note(`Pay: ${money(job.reward)}`, box);
      if (typeof job.start === 'function') {
        this.button(box, 'Start job', () => this.launch(() => job.start(), 'jobs', 'This job is not available.'));
      } else this.note('Not taking shifts at the moment.', box);
    }
    for (const job of G.jobs?.later?.() ?? []) this.note(`Open ${job.hours}${job.where ? ` · ${job.where}` : ''}`, this.card(job.title, job.brief));
  }

  renderMissions() {
    const missions = this.entries(G.missions, 'open').length
      ? this.entries(G.missions, 'open')
      : this.entries(G.missions, 'available');
    if (!missions.length) this.note('There are no open missions.');
    const story = missions.filter((m) => !m.side);
    const side = missions.filter((m) => m.side);
    const show = (items) => {
      for (const mission of items) {
        const box = this.card(nameOf(mission), mission.brief);
        const place = G.places?.[mission.start];
        if (place) this.button(box, 'Set route', () => this.setRoute(place), place.name);
      }
    };
    if (story.length) {
      if (side.length) this.body.append(el('h3', 'bc-phone-section', 'Story'));
      show(story);
    }
    if (side.length) {
      this.body.append(el('h3', 'bc-phone-section', 'Side stories'));
      show(side);
    }
  }

  renderProperty() {
    const properties = this.entries(G.property, 'list');
    if (!properties.length) this.note('No properties are listed.');
    for (const property of properties) {
      const box = this.card(nameOf(property), property.brief ?? property.description);
      if (Number.isFinite(property.price)) this.note(`Deposit: ${money(property.price)}`, box);
      const owned = property.owned ?? (list(G.state?.owned).includes(property.id) || G.state?.owned?.[property.id] === true);
      if (owned) this.note('Owned', box);
      else if (typeof property.buy === 'function' || typeof G.property?.buy === 'function') {
        this.button(box, 'Pay deposit', () => this.launch(() => typeof property.buy === 'function'
          ? property.buy() : G.property.buy(property.id), 'property', 'The purchase did not go through.'),
        nameOf(property));
      }
    }
  }

  async launch(action, app, failure) {
    if (this.pendingActions.has(app)) return;
    this.pendingActions.add(app);
    try {
      const result = action();
      if (app === 'jobs') {
        if (result === false) this.noteFailure(failure);
        else this.close();
        return;
      }
      const outcome = typeof result?.then === 'function' ? await result : result;
      if (outcome === false) this.noteFailure(failure);
    } catch {
      this.noteFailure(failure);
    } finally {
      this.pendingActions.delete(app);
      if (this.shown && this.screen === app) this.render();
    }
  }

  dated(entries) {
    const date = dateKey();
    const matched = entries.filter((entry) => entry?.date && entry.date <= date && this.unlocked(entry))
      .sort((a, b) => b.date.localeCompare(a.date));
    if (matched.length || !entries.length) return matched;
    // Fallback if a test harness boots on a date earlier than May 2024.
    return entries.filter((entry) => this.unlocked(entry)).slice(0, 8);
  }

  unlocked(entry) {
    return (!entry.flag || G.state?.flags?.[entry.flag]) && (!entry.after || G.state?.done?.includes(entry.after));
  }

  renderSocial() {
    const tabs = el('div', 'bc-phone-tabs');
    for (const [id, title] of [['feed', 'Feed & Stories'], ['group', 'Blok B Group']]) {
      const tab = el('button', `bc-phone-tab${this.socialTab === id ? ' is-active' : ''}`, title);
      tab.type = 'button';
      tab.addEventListener('click', () => {
        this.sound('click');
        this.socialTab = id;
        this.cursor = id === 'group' ? 1 : 0;
        this.render(true);
      });
      this.addFocus(tab);
      tabs.append(tab);
    }
    this.body.append(tabs);

    const allPosts = this.dated(data.social);
    if (this.socialTab === 'group') {
      const banner = el('div', 'bc-phone-group-banner');
      banner.append(
        el('strong', '', 'Ataevler Blok B & Fuzuli Group'),
        el('span', '', '24 neighbours · Parking, aidat, water cuts & notices'),
      );
      this.body.append(banner);
      const groupPosts = allPosts.filter((p) => p.channel === 'group');
      if (!groupPosts.length) this.note('Quiet day in the building group.');
      for (const post of groupPosts) {
        const box = el('article', 'bc-phone-card');
        const head = el('div', 'bc-phone-post-head');
        const info = el('div');
        info.append(
          el('span', 'bc-phone-post-author', post.from),
          el('span', 'bc-phone-post-sub', `${post.location ?? 'Blok B'} · ${post.date}`),
        );
        head.append(avatar(post.from), info);
        box.append(head, el('p', '', post.text));
        const replies = list(post.replies);
        if (replies.length) {
          const wrap = el('div', 'bc-phone-group-replies');
          for (const reply of replies.slice(0, 3)) {
            const line = el('div', 'bc-phone-group-reply');
            line.append(el('strong', '', `${reply.from}:`), document.createTextNode(reply.text));
            wrap.append(line);
          }
          box.append(wrap);
        }
        const actions = el('div', 'bc-phone-post-actions');
        const openBtn = el('button', 'bc-phone-action-btn', `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'} · Open thread`);
        openBtn.type = 'button';
        openBtn.addEventListener('click', () => { this.sound('click'); this.go('post', post); });
        this.addFocus(openBtn);
        actions.append(openBtn);
        box.append(actions);
        this.body.append(box);
      }
      return;
    }

    const stories = this.dated(data.stories);
    if (stories.length) {
      const strip = el('div', 'bc-phone-stories');
      for (const story of stories.slice(0, 8)) {
        const seen = this.seenStories.has(story.id);
        const btn = el('button', `bc-phone-story-ring${seen ? ' is-seen' : ''}`);
        btn.type = 'button';
        const outer = el('span', 'bc-phone-ring-outer');
        const inner = el('span', 'bc-phone-ring-inner', initials(story.from));
        const [a, b] = toneFor(story.from);
        inner.style.setProperty('--av-a', a);
        inner.style.setProperty('--av-b', b);
        outer.append(inner);
        btn.append(outer, el('span', '', story.from.split(' ')[0]));
        btn.addEventListener('click', () => {
          this.sound('click');
          this.seenStories.add(story.id);
          this.go('story', story);
        });
        this.addFocus(btn);
        strip.append(btn);
      }
      this.body.append(strip);
    }

    const feedPosts = allPosts.filter((p) => p.channel !== 'group');
    if (!feedPosts.length) this.note('Nothing on your feed yet.');
    for (const post of feedPosts) {
      const box = el('article', 'bc-phone-card');
      const head = el('div', 'bc-phone-post-head');
      const info = el('div');
      info.append(
        el('span', 'bc-phone-post-author', post.from),
        el('span', 'bc-phone-post-sub', [post.handle, post.location, post.date].filter(Boolean).join(' · ')),
      );
      head.append(avatar(post.from), info);
      box.append(head);

      if (post.photo) {
        const frame = el('div', `bc-phone-photo-card tone-${post.tone ?? 'cool'}`);
        const tag = el('div', 'bc-phone-photo-tag');
        tag.append(icon('camera'), el('span', '', post.location ?? 'Photo'));
        frame.append(tag, el('p', '', post.photo.replace(/^Photo:\s*/i, '')));
        box.append(frame);
      }

      box.append(el('p', '', post.text));
      const key = `${post.date}:${post.from}`;
      const liked = this.likedPosts.has(key);
      const likeCount = (post.likes ?? 0) + (liked ? 1 : 0);
      const count = list(post.replies).length;

      const actions = el('div', 'bc-phone-post-actions');
      const likeBtn = el('button', `bc-phone-action-btn${liked ? ' is-liked' : ''}`, `${liked ? '♥' : '♡'} ${likeCount}`);
      likeBtn.type = 'button';
      likeBtn.addEventListener('click', () => {
        this.sound('click');
        liked ? this.likedPosts.delete(key) : this.likedPosts.add(key);
        this.render();
      });
      this.addFocus(likeBtn);

      const commentBtn = el('button', 'bc-phone-action-btn', `${count} ${count === 1 ? 'comment' : 'comments'}`);
      commentBtn.type = 'button';
      commentBtn.addEventListener('click', () => { this.sound('click'); this.go('post', post); });
      this.addFocus(commentBtn);

      actions.append(likeBtn, commentBtn);
      box.append(actions);
      this.body.append(box);
    }
  }

  renderStory() {
    const story = this.detail;
    const stories = this.dated(data.stories).slice(0, 8);
    const idx = Math.max(0, stories.indexOf(story));

    const bars = el('div', 'bc-phone-story-bars');
    stories.forEach((_, i) => bars.append(el('span', `bc-phone-story-bar${i <= idx ? ' is-done' : ''}`)));
    this.body.append(bars);

    const stage = el('div', `bc-phone-story-stage bc-phone-photo-card tone-${story.tone ?? 'dusk'}`);
    const top = el('div');
    const tag = el('div', 'bc-phone-photo-tag');
    tag.append(icon('camera'), el('span', '', `${story.handle ?? story.from} · ${story.location ?? 'Ataevler'}`));
    top.append(tag, el('p', '', story.photo.replace(/^Photo:\s*/i, '')));
    const cap = el('div', 'bc-phone-story-caption', story.caption);
    stage.append(top, cap);
    this.body.append(stage);

    const nextStory = stories[idx + 1];
    if (nextStory) {
      const btn = el('button', 'bc-phone-cta', `Next story · ${nextStory.from}`);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.sound('click');
        this.seenStories.add(nextStory.id);
        this.detail = nextStory;
        this.render(true);
      });
      this.addFocus(btn);
      this.body.append(btn);
    } else {
      const back = el('button', 'bc-phone-cta', 'Back to Kare');
      back.type = 'button';
      back.addEventListener('click', () => { this.sound('click'); this.back(); });
      this.addFocus(back);
      this.body.append(back);
    }
  }

  renderPost() {
    const post = this.detail;
    const box = el('article', 'bc-phone-card');
    const head = el('div', 'bc-phone-post-head');
    const info = el('div');
    info.append(
      el('span', 'bc-phone-post-author', post.from),
      el('span', 'bc-phone-post-sub', [post.handle, post.location, post.date].filter(Boolean).join(' · ')),
    );
    head.append(avatar(post.from), info);
    box.append(head);
    if (post.photo) {
      const frame = el('div', `bc-phone-photo-card tone-${post.tone ?? 'cool'}`);
      frame.append(el('p', '', post.photo));
      box.append(frame);
    }
    box.append(el('p', '', post.text));
    const key = `${post.date}:${post.from}`;
    const likes = (post.likes ?? 0) + (this.likedPosts.has(key) ? 1 : 0);
    this.note(`${likes} likes`, box);
    this.body.append(box);

    this.body.append(el('h3', 'bc-phone-section', 'Comments'));
    const replies = list(post.replies);
    if (!replies.length) this.note('No comments yet.');
    for (const reply of replies) this.card(reply.from, reply.text);
  }

  renderPaper() {
    const mast = el('div', 'bc-phone-news-mast');
    const dom = el('div', 'bc-phone-news-domain');
    dom.append(document.createTextNode('niluferpostasi'), el('span', '', '.com'));
    const pushBtn = el('button', `bc-phone-push-toggle${this.newsPushEnabled ? ' is-on' : ''}`,
      this.newsPushEnabled ? 'Push ON' : 'Push OFF');
    pushBtn.type = 'button';
    pushBtn.addEventListener('click', () => {
      this.sound('click');
      this.newsPushEnabled = !this.newsPushEnabled;
      this.render();
    });
    this.addFocus(pushBtn);
    mast.append(dom, pushBtn);
    this.body.append(mast);

    const allIssues = this.dated(data.paper);
    const latestPush = allIssues.find((entry) => entry.push);
    if (latestPush) {
      const banner = el('button', 'bc-phone-push-banner');
      banner.type = 'button';
      banner.append(
        el('span', 'bc-phone-push-kicker', latestPush.breaking ? 'Breaking push' : 'Latest push'),
        el('span', 'bc-phone-row-title', latestPush.push),
        el('span', 'bc-phone-note', `${latestPush.date} ${latestPush.time ?? ''} · Tap to read`),
      );
      banner.addEventListener('click', () => { this.sound('click'); this.go('issue', latestPush); });
      this.addFocus(banner);
      this.body.append(banner);
    }

    const chips = el('div', 'bc-phone-chips');
    for (const sec of newsSections) {
      const chip = el('button', `bc-phone-chip${this.newsSection === sec ? ' is-active' : ''}`, sec);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        this.sound('click');
        this.newsSection = sec;
        this.cursor = 0;
        this.render(true);
      });
      this.addFocus(chip);
      chips.append(chip);
    }
    this.body.append(chips);

    const issues = this.newsSection === 'All'
      ? allIssues
      : allIssues.filter((entry) => (entry.section ?? 'City') === this.newsSection);
    if (!issues.length) this.note('No stories in this section yet.');
    for (const issue of issues) {
      const row = el('button', 'bc-phone-row');
      row.type = 'button';
      const meta = el('div', 'bc-phone-news-meta');
      meta.append(
        el('span', '', issue.breaking ? `● ${issue.section ?? 'Breaking'}` : (issue.section ?? 'City')),
        el('span', '', `${issue.date}${issue.time ? ` · ${issue.time}` : ''}`),
      );
      row.append(meta, el('span', 'bc-phone-row-title', issue.title), el('span', 'bc-phone-note', issue.lead ?? ''));
      row.addEventListener('click', () => { this.sound('click'); this.go('issue', issue); });
      this.addFocus(row);
      this.body.append(row);
    }
  }

  renderIssue() {
    const issue = this.detail;
    const meta = [issue.section ?? 'City', issue.date, issue.time, issue.page != null ? `Ed. p.${issue.page}` : null]
      .filter(Boolean).join(' · ');
    this.note(meta);
    this.card(issue.title, issue.lead);
    if (issue.push) {
      const alertBox = el('div', 'bc-phone-card');
      alertBox.append(el('span', 'bc-phone-push-kicker', 'Push alert sent'), el('p', '', issue.push));
      this.body.append(alertBox);
    }
    for (const paragraph of Array.isArray(issue.body) ? issue.body : String(issue.body ?? '').split(/\n\s*\n/)) {
      if (paragraph) this.body.append(el('p', 'bc-phone-copy', paragraph));
    }
  }

  renderCamera() {
    const vf = el('div', 'bc-phone-viewfinder');
    const pills = el('div', 'bc-phone-cam-pills');
    const shutter = el('button', 'bc-phone-shutter');
    shutter.type = 'button';
    shutter.title = 'Take photograph';
    shutter.setAttribute('aria-label', 'Take photograph');
    shutter.addEventListener('click', () => { this.sound('click'); this.capture(); });
    this.addFocus(shutter);
    for (const zoom of [1, 2, 3]) {
      const pill = el('button', zoom === (this.zoom ?? 1) ? 'is-active' : '', `${zoom}×`);
      pill.type = 'button';
      pill.setAttribute('aria-label', `Zoom ${zoom} times`);
      pill.addEventListener('click', () => { this.sound('click'); this.zoom = zoom; this.render(); });
      pills.append(this.addFocus(pill));
    }
    const street = G.world?.street?.(G.player?.pos?.x ?? 0, G.player?.pos?.z ?? 0) || 'Ataevler';
    vf.append(pills, shutter, el('span', 'bc-phone-note', `Tap shutter · ${street}`));
    this.body.append(vf);

    this.note(`${this.gallery.length} of 12 photographs · stored for this session`);
    if (!this.gallery.length) this.note('Your camera roll is empty.');
    const grid = el('div', 'bc-phone-gallery');
    for (const shot of this.gallery) {
      const button = this.button(grid, shot.time, () => this.go('shot', shot));
      const thumb = el('canvas');
      thumb.width = shot.canvas?.width ?? 160;
      thumb.height = shot.canvas?.height ?? 120;
      if (shot.canvas) thumb.getContext('2d')?.drawImage(shot.canvas, 0, 0);
      button.prepend(thumb);
    }
    this.body.append(grid);
  }

  renderShot() {
    const view = el('canvas', 'bc-phone-photo');
    view.width = this.detail.canvas?.width ?? 320;
    view.height = this.detail.canvas?.height ?? 240;
    if (this.detail.canvas) view.getContext('2d')?.drawImage(this.detail.canvas, 0, 0);
    this.body.append(view);
    this.note(`${this.detail.date} · ${this.detail.time}${this.detail.street ? ` · ${this.detail.street}` : ''}`);
  }

  capture() {
    if (this.takingPhoto) return;
    this.takingPhoto = true;
    const candidates = [...document.querySelectorAll('canvas')].filter((canvas) =>
      !this.layer.contains(canvas) && canvas.clientWidth && canvas.clientHeight && canvas.width && canvas.height);
    const source = candidates.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
    const small = el('canvas');
    const pos = this.point(G.player?.pos);
    const shot = {
      date: dateKey(),
      time: time(),
      street: pos ? G.world?.street?.(pos.x, pos.z) : '',
      url: null,
      canvas: null,
      x: pos?.x,
      z: pos?.z,
    };
    const read = () => {
      if (!source) return false;
      try {
        const scale = Math.min(1, 320 / Math.max(source.width, source.height));
        small.width = Math.max(1, Math.round(source.width * scale));
        small.height = Math.max(1, Math.round(source.height * scale));
        const ctx = small.getContext('2d', { willReadFrequently: true });
        const w = source.width / (this.zoom ?? 1), h = source.height / (this.zoom ?? 1);
        ctx.drawImage(source, (source.width - w) / 2, (source.height - h) / 2, w, h, 0, 0, small.width, small.height);
        const pixels = ctx.getImageData(0, 0, small.width, small.height).data;
        if (!pixels.some((byte, i) => i % 4 !== 3 && byte > 0)) return false;
        shot.canvas = small;
        shot.url = small.toDataURL('image/jpeg', 0.78);
        return true;
      } catch {
        return false;
      }
    };
    const finish = () => {
      this.takingPhoto = false;
      if (shot.canvas) {
        this.gallery.unshift(shot);
        if (this.gallery.length > 12) this.gallery.pop();
        this.sound('ok');
        if (this.shown && this.screen === 'camera') this.render();
      } else this.noteFailure('The camera couldn’t capture the game view.');
      G.emit('photo', shot);
    };
    const fallbackFrame = () => {
      if (!G.captureFrame) return finish();
      G.captureFrame(320, 240).then((blob) => {
        if (!blob?.size) return finish();
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          small.width = img.width || 320;
          small.height = img.height || 240;
          const w = img.width / (this.zoom ?? 1), h = img.height / (this.zoom ?? 1);
          small.getContext('2d')?.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, small.width, small.height);
          URL.revokeObjectURL(url);
          shot.canvas = small;
          shot.url = small.toDataURL('image/jpeg', 0.78);
          finish();
        };
        img.onerror = () => { URL.revokeObjectURL(url); finish(); };
        img.src = url;
      }, finish);
    };
    if (read()) finish();
    else if (!source) fallbackFrame();
    else queueMicrotask(() => {
      if (read()) finish();
      else requestAnimationFrame(() => requestAnimationFrame(() => { if (read()) finish(); else fallbackFrame(); }));
    });
  }

  renderRadio() {
    const radio = data.radio;
    // The dial in the car may have been turned since.
    if (G.audio?.radio && G.player?.vehicle) this.station = G.audio.radio.now.station?.id ?? null;
    const v = G.player?.vehicle;
    const stereo = !!v && v.id !== 'bicycle';
    if (!stereo) this.note('Plays through the car stereo. Get in a car or on a motorbike to listen.');
    this.button(this.body, 'Switch off', () => this.tune(null), !this.station ? 'Radio is off' : stereo ? 'Tap to mute stream' : 'Clear the selection');
    if (!radio.length) this.note('No stations found.');
    for (const station of radio) {
      const detail = [station.freq, station.style, station.dj, this.station !== station.id ? null : stereo ? '● On air' : 'Selected'].filter(Boolean);
      this.button(this.body, station.name, () => this.tune(station.id), detail.join(' · '));
      if (station.id === this.station) {
        const news = list(station.news).filter((entry) => entry.after <= dateKey()).at(-1);
        if (news?.text) this.card('Station bulletin', news.text);
      }
    }
  }

  tune(id) {
    this.station = id;
    G.emit('radio:set', id);
  }

  renderStats() {
    const list = Array.isArray(G.missions?.list) ? G.missions.list : [];
    const sideIds = new Set(list.filter((m) => m.side).map((m) => m.id));
    const isSide = (id) => sideIds.has(id) || /^s\d+$/.test(id);
    const done = G.state?.done ?? [];
    const storyDone = done.filter((id) => !isSide(id)).length;
    const sideDone = done.filter(isSide).length;
    const storyTotal = list.filter((m) => !m.side).length || 28;
    const sideTotal = sideIds.size || 3;
    for (const [k, v] of [
      ['Story progress', `${Math.min(100, Math.round((storyDone / storyTotal) * 100))}% (${storyDone}/${storyTotal})`],
      ['Side stories', `${sideDone}/${sideTotal}`],
    ]) {
      const row = el('div', 'bc-phone-ledger');
      row.append(el('span', '', k), el('strong', '', v));
      this.body.append(row);
    }
    const stats = Object.entries(G.state?.stats ?? {}).filter(([, value]) =>
      ['number', 'string', 'boolean'].includes(typeof value));
    if (!stats.length) this.note('No statistics recorded yet.');
    for (const [key, value] of stats) {
      const text = typeof value === 'boolean' ? value ? 'Yes' : 'No'
        : typeof value === 'number' ? value.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : value;
      const row = el('div', 'bc-phone-ledger');
      row.append(el('span', '', label(key)), el('strong', '', text));
      this.body.append(row);
    }
    this.body.append(el('h3', 'bc-phone-section', 'Achievements'));
    const achievements = this.entries(G.achievements, 'list');
    if (!achievements.length) this.note('No achievements to show.');
    for (const achievement of achievements) {
      const box = this.card(nameOf(achievement), achievement.description ?? achievement.brief);
      const earned = achievement.unlocked ?? achievement.earned ?? achievement.done;
      if (typeof earned === 'boolean') this.note(earned ? 'Unlocked' : 'Locked', box);
    }
  }

  renderSettings() {
    if (G.settings) {
      if (Number.isFinite(G.settings.master)) this.volume.master = Math.round(G.settings.master * 100);
      if (Number.isFinite(G.settings.sfx)) this.volume.effects = Math.round(G.settings.sfx * 100);
      if (Number.isFinite(G.settings.radio)) this.volume.radio = Math.round(G.settings.radio * 100);
    }
    this.card(
      this.kerem ? 'Rüzgar A54' : 'Kuzey Pro',
      `Network: ${this.networkTag} · SIM: Nilüfer Telecom · ${this.kerem ? 'Screen protector: cracked corner' : 'Titanium frame · USB-C'} · Battery ${this.battery}, ${this.account.charger ? 'own charger' : 'no charger of your own'}${this.account.case ? ' · Protective case' : ''} · Data credit ${money(this.account.credit ?? 0)}`,
    );
    const settingKey = { master: 'master', effects: 'sfx', radio: 'radio' };
    for (const [key, title] of [['master', 'Master volume'], ['effects', 'Sound effects'], ['radio', 'Radio volume']]) {
      const row = el('label', 'bc-phone-volume');
      const level = el('output', '', `${this.volume[key]}%`);
      const range = el('input');
      range.type = 'range';
      range.min = '0';
      range.max = '100';
      range.step = '5';
      range.value = this.volume[key];
      range.setAttribute('aria-label', title);
      range.addEventListener('input', () => {
        this.volume[key] = Number(range.value);
        level.textContent = `${range.value}%`;
        if (G.settings) {
          G.settings[settingKey[key]] = this.volume[key] / 100;
          if (G.saveSettings) G.saveSettings();
          else G.emit('settings', G.settings);
        }
        G.emit('audio:volume', Object.fromEntries(Object.entries(this.volume).map(([name, value]) => [name, value / 100])));
      });
      row.append(el('span', '', title), level, this.addFocus(range));
      this.body.append(row);
    }
    this.button(this.body, `News push alerts: ${this.newsPushEnabled ? 'On' : 'Off'}`, () => {
      this.newsPushEnabled = !this.newsPushEnabled;
      this.render();
    }, 'Nilüfer Postası breaking alerts');
    this.button(this.body, 'Lock screen', () => this.lock(), 'Return to the lock screen');
    this.card('Phone controls', 'Arrow keys or D-pad to move, Enter to select, Escape or Back to go back. Left/Right adjusts sliders. Tap or click any app.');
  }

  renderMap() {
    const pos = this.point(G.player?.pos) ?? { x: 0, z: 0 };
    const street = G.world?.street?.(pos.x, pos.z) || 'Ataevler';
    this.note(`Now on ${street} · Tap map to route`);

    const canvas = el('canvas', 'bc-phone-map');
    canvas.width = 296;
    canvas.height = 312;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'City map. Use arrows to move the pin and Confirm to set the route.');
    this.mapCanvas = canvas;
    this.mapCursor ??= this.mapTarget ?? pos;

    this.body.append(this.addFocus(canvas));
    canvas.addEventListener('click', (event) => {
      const rect = canvas.getBoundingClientRect();
      const clamp01 = (value) => Math.min(1, Math.max(0, value));
      this.mapCursor = {
        x: this.mapView.x + canvas.width * clamp01((event.clientX - rect.left) / rect.width) * METRE,
        z: this.mapView.z + canvas.height * clamp01((event.clientY - rect.top) / rect.height) * METRE,
      };
      this.setRoute(this.mapCursor);
    });

    this.button(this.body, 'Clear route', () => {
      G.map?.clearRoute();
      this.mapTarget = null;
      this.mapRoute = null;
      this.drawMap();
    });

    const quick = Object.entries(G.places ?? {}).slice(0, 6);
    if (quick.length) {
      const chips = el('div', 'bc-phone-chips');
      for (const [id, place] of quick) {
        if (!Number.isFinite(place?.x) || !Number.isFinite(place?.z)) continue;
        const chip = el('button', 'bc-phone-chip', place.name ?? label(id));
        chip.type = 'button';
        chip.addEventListener('click', () => { this.sound('click'); this.setRoute(place); });
        this.addFocus(chip);
        chips.append(chip);
      }
      this.body.append(chips);
    }
    this.drawMap();
  }

  mapInput(action) {
    if (action === 'ok') {
      this.setRoute(this.mapCursor);
      this.select(1, true);
      return;
    }
    const { x, z } = this.mapCursor;
    this.mapCursor = {
      x: Math.max(CITY[0], Math.min(CITY[2], x + (action === 'left' ? -60 : action === 'right' ? 60 : 0))),
      z: Math.max(CITY[1], Math.min(CITY[3], z + (action === 'up' ? -60 : action === 'down' ? 60 : 0))),
    };
    this.drawMap();
  }

  setRoute(point) {
    if (!G.map) return this.noteFailure('Navigation is not available.');
    this.mapTarget = { x: point.x, z: point.z };
    this.mapRoute = null;
    G.map.route(point.x, point.z);
    if (this.screen === 'map') this.drawMap();
    G.ui?.notify('Route set.', { title: 'Map', icon: 'phone', seconds: 2 });
  }

  point(value) {
    const point = value?.pos ?? value?.position ?? value;
    const x = point?.x ?? point?.[0];
    const z = point?.z ?? (point?.length >= 3 ? point[2] : point?.[1]);
    return Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null;
  }

  path(value) {
    const geometry = value?.points ?? value?.path ?? value?.pts ?? value?.polygon ?? value?.footprint ?? value;
    return list(geometry).map((point) => this.point(point)).filter(Boolean);
  }

  trace(ctx, points, close = false, origin = { x: CITY[0], z: CITY[1] }) {
    if (!points.length) return false;
    ctx.beginPath();
    points.forEach(({ x, z }, i) => ctx[i ? 'lineTo' : 'moveTo'](
      (x - origin.x) / METRE, (z - origin.z) / METRE));
    if (close) ctx.closePath();
    return true;
  }

  mapBase() {
    const world = G.world;
    if (this.baseMap && this.mapWorld === world && this.mapRoads === world?.roads &&
      this.mapBuildings === world?.buildings) return this.baseMap;
    this.mapWorld = world;
    this.mapRoads = world?.roads;
    this.mapBuildings = world?.buildings;
    const base = el('canvas');
    base.width = Math.ceil((CITY[2] - CITY[0]) / METRE);
    base.height = Math.ceil((CITY[3] - CITY[1]) / METRE);
    const ctx = base.getContext('2d');
    ctx.fillStyle = '#edf1f6';
    ctx.fillRect(0, 0, base.width, base.height);
    ctx.fillStyle = '#c8d1dc';
    for (const building of list(world?.buildings)) {
      const outline = this.path(building);
      if (outline.length >= 3) { this.trace(ctx, outline, true); ctx.fill(); continue; }
      const centre = this.point(building);
      if (!centre) continue;
      const w = Math.max(1.2, (building.width ?? building.w ?? 12) / METRE);
      const h = Math.max(1.2, (building.depth ?? building.d ?? 12) / METRE);
      ctx.fillRect((centre.x - CITY[0]) / METRE - w / 2, (centre.z - CITY[1]) / METRE - h / 2, w, h);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const road of list(world?.roads)) {
      const points = this.path(road);
      if (points.length < 2) points.push(...[road?.a, road?.b].map((end) => this.point(end)).filter(Boolean));
      if (points.length < 2 || !this.trace(ctx, points)) continue;
      const width = Math.max(1.6, (road.width ?? 12) / METRE);
      ctx.lineWidth = width + 1.5;
      ctx.strokeStyle = width > 2.3 ? '#cc8822' : '#94a3b5';
      ctx.stroke();
      ctx.lineWidth = width;
      ctx.strokeStyle = width > 2.3 ? '#ffd870' : '#ffffff';
      ctx.stroke();
    }
    this.baseMap = base;
    return base;
  }

  drawMap() {
    if (!this.mapCanvas) return;
    const ctx = this.mapCanvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = ctx.canvas;
    const player = this.point(G.player?.pos);
    // The sheet follows the pin and stops at the edge of the city.
    const centre = this.mapCursor ?? player ?? { x: 0, z: 0 };
    const start = (at, size, a, b) => Math.max(a, Math.min(b - size, at - size / 2));
    const view = this.mapView = {
      x: start(centre.x, width * METRE, CITY[0], CITY[2]),
      z: start(centre.z, height * METRE, CITY[1], CITY[3]),
    };
    ctx.drawImage(this.mapBase(), (CITY[0] - view.x) / METRE, (CITY[1] - view.z) / METRE);
    // A pin set on the big map counts here too.
    const target = G.state ? this.point(G.state.waypoint) : this.mapTarget;
    const names = [];
    const mark = (value, colour, radius, name, halo = false) => {
      const point = this.point(value);
      if (!point) return;
      const x = (point.x - view.x) / METRE;
      const y = (point.z - view.z) / METRE;
      if (halo) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 5, 0, 2 * Math.PI);
        ctx.fillStyle = `${colour}33`;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      if (name && x > 0 && x < width && y > 0 && y < height) names.push({ x, y, text: String(name) });
    };
    if (target) {
      if (player && (!this.mapRoute || this.mapRoute.to?.x !== target.x || this.mapRoute.to?.z !== target.z || Math.hypot(player.x - this.mapRoute.x, player.z - this.mapRoute.z) > 40)) {
        const points = this.path(G.world?.routePoints?.(player.x, player.z, target.x, target.z));
        this.mapRoute = { ...player, points, to: { x: target.x, z: target.z } };
      }
      if (player && this.trace(ctx, [player, ...(this.mapRoute?.points ?? []), target], false, view)) {
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = '#1b6ed6';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      mark(target, '#d9383f', 5, 'Pin');
    }
    for (const blip of this.entries(G.map, 'blips')) {
      const followed = typeof blip.follow === 'function' ? blip.follow() : blip.follow;
      mark(this.point(followed) ?? blip, blip.color ?? '#c84b31', 4, blip.label);
    }
    mark(player, '#1b6ed6', 5, 'You', true);
    if (this.focusables[this.cursor] === this.mapCanvas) mark(this.mapCursor, '#122234', 4);
    // Your own name and the pin's come first; a name that would cover another stays off.
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = '#182433';
    const first = (n) => (n.text === 'You' ? 0 : n.text === 'Pin' ? 1 : 2);
    const taken = [];
    for (const n of names.sort((a, b) => first(a) - first(b))) {
      let text = t(n.text);
      while (ctx.measureText(text).width > 120) text = `${text.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
      const w = ctx.measureText(text).width;
      const x = Math.max(4, n.x + 7 + w > width - 4 ? n.x - 7 - w : n.x + 7);
      const y = Math.max(12, n.y - 5);
      if (taken.some((t) => x < t.x + t.w + 3 && t.x < x + w + 3 && Math.abs(y - t.y) < 11)) continue;
      taken.push({ x, y, w });
      ctx.fillText(text, x, y);
    }
  }

  newSnake() {
    const snake = {
      body: [[8, 7], [7, 7], [6, 7]], dir: moves.right, turn: null, score: 0,
      elapsed: 0, running: false, result: '', food: null,
    };
    this.snake = snake;
    this.snakeFood();
    return snake;
  }

  snakeFood() {
    const snake = this.snake;
    const occupied = new Set(snake.body.map(([x, y]) => y * snakeWidth + x));
    const empty = [];
    for (let i = 0; i < snakeWidth * snakeHeight; i++) if (!occupied.has(i)) empty.push(i);
    const spot = empty[Math.floor(Math.random() * empty.length)];
    snake.food = spot == null ? null : [spot % snakeWidth, Math.floor(spot / snakeWidth)];
  }

  renderSnake() {
    const snake = this.snake ?? this.newSnake();
    this.snakeStatus = el('div', 'bc-phone-ledger');
    this.snakeScore = el('strong');
    this.snakeStatus.append(el('span', '', 'Retro Snake'), this.snakeScore);
    const canvas = el('canvas', 'bc-phone-snake');
    canvas.width = snakeWidth * snakeCell;
    canvas.height = snakeHeight * snakeCell;
    canvas.setAttribute('aria-label', 'Snake game board');
    this.snakeCanvas = canvas;
    // A swipe over the board steers as well.
    let from = null;
    canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!from) return;
      const x = e.clientX - from[0], y = e.clientY - from[1];
      if (Math.max(Math.abs(x), Math.abs(y)) < 18) return;
      from = [e.clientX, e.clientY];
      this.turnSnake(Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down');
    });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });
    const game = el('div', 'bc-phone-snake-game'), side = el('div', 'bc-phone-snake-side');
    game.append(canvas, side);
    this.body.append(this.snakeStatus, game);
    this.button(side, snake.running ? 'Pause' : snake.result ? 'Play again' : snake.elapsed ? 'Resume' : 'Play',
      () => this.toggleSnake(), snake.result);
    const pad = el('div', 'bc-phone-dpad');
    for (const direction of ['up', 'left', 'down', 'right']) {
      this.button(pad, { up: '↑', left: '←', down: '↓', right: '→' }[direction], () => this.turnSnake(direction))
        .setAttribute('aria-label', label(direction));
    }
    side.append(pad);
    this.note('Eat the squares. Avoid the walls and your own tail. Confirm pauses.');
    this.drawSnake();
  }

  toggleSnake() {
    const snake = this.snake?.result ? this.newSnake() : this.snake;
    snake.running = !snake.running;
    if (!snake.running && !snake.elapsed) snake.elapsed = Number.EPSILON;
    this.cursor = 0;
    this.render();
  }

  turnSnake(direction) {
    const snake = this.snake;
    const turn = moves[direction];
    if (!snake?.running || snake.turn || !turn || (turn[0] === -snake.dir[0] && turn[1] === -snake.dir[1])) return;
    if (snake.dir !== turn) snake.turn = turn;
  }

  tickSnake(dt) {
    const snake = this.snake;
    if (!snake?.running) return;
    snake.elapsed += Math.min(dt, 0.25);
    const step = Math.max(0.065, 0.19 - snake.score * 0.006);
    while (snake.running && snake.elapsed >= step) {
      snake.elapsed -= step;
      snake.dir = snake.turn ?? snake.dir;
      snake.turn = null;
      const x = snake.body[0][0] + snake.dir[0];
      const y = snake.body[0][1] + snake.dir[1];
      const eating = snake.food?.[0] === x && snake.food?.[1] === y;
      const collision = snake.body.some(([bx, by], i) =>
        (eating || i < snake.body.length - 1) && bx === x && by === y);
      if (collision || x < 0 || x >= snakeWidth || y < 0 || y >= snakeHeight) {
        snake.result = 'Game over';
        this.sound('lose');
      } else {
        snake.body.unshift([x, y]);
        if (eating) {
          snake.score++;
          this.snakeBest = Math.max(this.snakeBest, snake.score);
          this.snakeFood();
          if (!snake.food) { snake.result = 'Board cleared'; this.sound('win'); }
          else this.sound('ok');
        } else snake.body.pop();
      }
      if (snake.result) {
        snake.running = false;
        this.cursor = 0;
        this.render();
      } else this.drawSnake();
    }
  }

  drawSnake() {
    const snake = this.snake;
    const ctx = this.snakeCanvas.getContext('2d');
    if (!ctx) return;
    const score = `${snake.score} · Best ${this.snakeBest}`;
    if (this.snakeScore.textContent !== score) this.snakeScore.textContent = score;
    ctx.fillStyle = '#aebf85';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.fillStyle = '#97a775';
    for (let y = 0; y < snakeHeight; y++) {
      for (let x = 0; x < snakeWidth; x++) ctx.fillRect(x * snakeCell + 1, y * snakeCell + 1, 1, 1);
    }
    const square = ([x, y], colour, inset) => {
      ctx.fillStyle = colour;
      ctx.fillRect(x * snakeCell + inset, y * snakeCell + inset, snakeCell - 2 * inset, snakeCell - 2 * inset);
    };
    snake.body.forEach((cell, i) => square(cell, i === 0 ? '#202c16' : '#354927', 1));
    if (snake.food) square(snake.food, '#202c16', 4);
  }
}
