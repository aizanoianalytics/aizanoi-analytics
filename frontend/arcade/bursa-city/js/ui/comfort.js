/**
 * Puts the comforts to work on the page: sizes, a display that steps back, a screen that stays awake, full screen, a
 * controller that comes and goes, and the habits of browsers that get in the way of a game.
 */
import { G, clamp } from '../core/g.js';
import { calm } from '../core/calm.js';
import { language } from './words.js';
import { el } from './hud.js';

const root = document.documentElement;
const px = (v) => String(Math.round(v * 1000) / 1000);

export const isFull = () => !!(document.fullscreenElement ?? document.webkitFullscreenElement);
export const canFull = () => !!(root.requestFullscreen ?? root.webkitRequestFullscreen) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true);
/** Phones turn to landscape with it, and where the browser allows it Escape stays a key of the game. */
export async function toggleFull() {
  try {
    if (isFull()) await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
    else {
      await (root.requestFullscreen ?? root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' });
      if (G.input.device === 'touch') await screen.orientation?.lock?.('landscape').catch(() => {});
      else await navigator.keyboard?.lock?.(['Escape']).catch(() => {});
    }
  } catch { /* Refused: the game goes on in the window. */ }
}

function apply() {
  const s = G.settings;
  calm.mode = s.motion;
  root.classList.toggle('bc-calm', calm.matches);
  root.dataset.hud = s.hud;
  root.style.setProperty('--bc-hud-size', px(s.hudsize));
  root.style.setProperty('--bc-text-size', px(s.textsize));
  root.style.setProperty('--ts', px(s.touchsize));
  root.style.setProperty('--tf', px(s.touchfade));
  root.classList.toggle('bc-lefty', s.lefty);
  language(s.lang);
}

/** The screen of a phone or a television goes dark while nobody touches a key. */
const awake = {
  lock: null,
  async sync() {
    const want = G.mode === 'play' && !G.paused && !document.hidden && G.input.device !== 'keys';
    if (!want) {
      this.lock?.release?.().catch(() => {});
      this.lock = null;
    } else if (!this.lock || this.lock.released) {
      this.lock = { released: false };
      this.lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? { released: false };
    }
  },
};

const HOME = /iPhone|iPod/.test(navigator.userAgent) && !navigator.standalone;
const flags = () => G.state?.flags ?? {};

export class Comfort {
  constructor() {
    this.idle = 0;
    this.awake = 0;
    this.lost = 0;
    apply();
    G.on('settings', apply);
    for (const e of ['pause', 'resume', 'start']) G.on(e, () => void awake.sync());
    document.addEventListener('visibilitychange', () => void awake.sync());
    // Another window in front, with this one still in sight, is no reason to be run over.
    addEventListener('blur', () => {
      if (G.settings.pausefocus && document.activeElement?.tagName !== 'IFRAME') G.emit('wantPause');
    });
    // Safari zooms with two fingers whatever the page says, and with a double tap.
    for (const type of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    // iPhones stop the sound for a call or the lock screen, and only a tap brings it back.
    for (const type of ['touchend', 'pointerdown', 'keydown']) addEventListener(type, () => {
      const { ctx } = G.audio ?? {};
      if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && G.audio.unlocked && !G.paused && !document.hidden) void ctx.resume().catch(() => {});
    }, true);
    G.on('pad', ({ on, mine }) => {
      const say = (text) => G.ui.notify(text, { title: 'Gamepad', seconds: 4 });
      if (on) say('Connected. Every button is on the page Controls of the pause menu.');
      else if (mine) {
        G.emit('wantPause');
        say('Lost. Plug it in again, or go on with keys or touch.');
      }
    });
    // What moved the display last: it steps back a little while after.
    for (const e of ['money', 'stars', 'hurt', 'resume', 'start', 'load', 'newGame', 'enterVehicle', 'exitVehicle', 'phoneOpen']) G.on(e, () => (this.awake = G.time + 7));
    G.on('crash', (e) => {
      if (e.vehicle === G.player.vehicle && e.vehicle) G.input.rumble(clamp(e.power * 1.1, 0.12, 1), 0.12 + 0.2 * clamp(e.power, 0, 1));
    });
    G.on('shot', ({ by }) => { if (by === G.player) G.input.rumble(0.35, 0.08, 0.7); });
    G.on('explosion', ({ at } = {}) => {
      const p = G.player.pos;
      const d = at ? Math.hypot(at.x - p.x, at.z - p.z) : 0;
      if (d < 60) G.input.rumble(1 - d / 75, 0.5);
    });
    G.on('tyrePunctured', () => G.input.rumble(0.5, 0.3));
  }

  /** Once a frame while the game runs. */
  update() {
    if (G.frame % 10) return;
    const i = G.input;
    if (this.device !== i.device || this.family !== i.family) {
      this.device = root.dataset.device = i.device;
      this.family = root.dataset.pad = i.family ?? '';
      void awake.sync();
    }
    const quiet = G.settings.hud === 'quiet' && G.time > this.awake && !G.police.level && !G.missions.active && !G.activities.active && !G.fares.on && !G.dares.on && !G.race.race;
    if (quiet !== this.quiet) root.classList.toggle('bc-hud-idle', (this.quiet = quiet));
    this.look();
    this.turn();
  }
  /** Nobody tells a newcomer that the mouse has to be let in first. */
  look() {
    const i = G.input;
    const waiting = i.device === 'keys' && !i.locked && G.player.free && !G.phone.shown && !G.shops.active && !G.ui.choosing && !G.photomode.on && !G.keycard.on && !G.activities.picker && !navigator.webdriver;
    this.lost = waiting ? this.lost + 1 : 0;
    if (this.lost > 12 && !G.ui.helping) G.ui.help('Click the picture and the mouse looks around.', 0.5);
  }
  /** Once, to somebody who holds the phone upright. */
  turn() {
    if (this.device !== 'touch' || this.told || innerWidth > innerHeight || innerWidth > 600 || !G.state) return;
    this.told = true;
    if (flags().toldTurn) return;
    flags().toldTurn = true;
    const card = el('div', 'bc-turn');
    const go = el('button', '', canFull() ? 'Full screen' : 'All right');
    go.type = 'button';
    card.append(el('i', 'bc-turn-phone'), el('p', '', HOME
      ? 'Turn the phone on its side: there is more to see. In Safari, Share and then “Add to Home Screen” gives the game the whole screen.'
      : 'Turn the phone on its side: there is more to see.'), go);
    const layer = G.ui.layer('bc-turn-layer');
    layer.append(card);
    const away = () => layer.remove();
    go.addEventListener('click', () => {
      away();
      if (canFull()) void toggleFull();
    });
    addEventListener('resize', () => { if (innerWidth > innerHeight) away(); }, { once: true });
    setTimeout(away, 14000);
  }
}
export const installComfort = () => {
  G.comfort = new Comfort();
};
