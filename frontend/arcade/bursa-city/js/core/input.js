/** Keyboard, mouse, gamepad and touch behind one set of named actions. */
import { G, clamp } from './g.js';
import { Touch, touchName } from './touch.js';

const KEYS = {
  forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], handbrake: ['Space'], interact: ['KeyE'], enter: ['KeyF'],
  attack: ['Mouse0'], aim: ['Mouse2'], block: ['KeyQ'], crouch: ['KeyC'], horn: ['KeyH'], lights: ['KeyL'], radio: ['KeyR'], reload: ['KeyR'],
  kick: ['KeyG'], photo: ['KeyO'], keys: ['F1'],
  phone: ['KeyP'], map: ['KeyM'], camera: ['KeyV'], switch: ['Tab'], pause: ['Escape'], walk: ['KeyX'],
  up: ['ArrowUp'], down: ['ArrowDown'], ok: ['Enter'], cancel: ['Escape', 'Backspace'], next: ['KeyZ'],
  weapon1: ['Digit1'], weapon2: ['Digit2'], weapon3: ['Digit3'], weapon4: ['Digit4'], weapon5: ['Digit5'], weapon6: ['Digit6'], weapon7: ['Digit7'],
};
// The arrow keys drive and walk as well, without being part of the bindings.
const ALSO = { ArrowUp: ['forward'], ArrowDown: ['back'], ArrowLeft: ['left'], ArrowRight: ['right'] };
const PAD = {
  jump: [0], handbrake: [1], ok: [0], cancel: [1], interact: [2], enter: [3], block: [4], attack: [7], aim: [6], horn: [10], sprint: [10],
  crouch: [11], camera: [8], pause: [9], phone: [12], radio: [15], reload: [2], lights: [14], switch: [13], next: [5], up: [12], down: [13], left: [14], right: [15],
};
// The cross of the gamepad leafs through menus; what else it does has to wait until they are closed.
const CROSS = ['phone', 'radio', 'lights', 'switch'];
const FIXED = new Set(['pause', 'up', 'down', 'ok', 'cancel', 'attack', 'aim']);
const STORE = 'bursa-city-keys';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.map = structuredClone(KEYS);
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
      for (const k in saved) {
        // Older saves hold the first key only.
        const keys = [saved[k]].flat().filter((c) => c && typeof c === 'string');
        if (k in KEYS && !FIXED.has(k) && keys.length && saved[k] !== KEYS[k][0]) this.map[k] = keys;
      }
    } catch {
      localStorage.removeItem(STORE);
    }
    this.codes = new Set();
    this.fresh = new Set();
    this.hits = new Set();
    this.padDown = new Set();
    this.look = { x: 0, y: 0 };
    this.move = { x: 0, y: 0 };
    this.wheel = 0;
    /** 'keys' | 'pad' | 'touch', what the player used last */
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
    this.touch = new Touch(this);
    this.index();
    addEventListener('pointerdown', (e) => {
      this.finger = e.pointerType === 'touch';
      if (this.finger) this.device = 'touch';
    }, true);

    addEventListener('keydown', (e) => {
      if (e.defaultPrevented || this.typing(e)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.byCode.has(e.code) && this.playing) e.preventDefault();
      if (!e.repeat) this.press(e.code);
      this.device = 'keys';
    });
    addEventListener('keyup', (e) => this.codes.delete(e.code));
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => document.hidden && this.playing && G.emit('wantPause'));
    canvas.addEventListener('mousedown', (e) => {
      // Browsers send a made-up mouse click after every tap.
      if (!this.playing || this.finger) return;
      this.device = 'keys';
      if (!this.locked && G.mode === 'play') return this.lock();
      this.press(`Mouse${e.button}`);
    });
    addEventListener('mouseup', (e) => this.codes.delete(`Mouse${e.button}`));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      // Some browsers report one huge jump right after locking.
      if (!this.locked || Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.move.x += e.movementX;
      this.move.y += e.movementY;
    });
    addEventListener('wheel', (e) => this.playing && (this.wheel += Math.sign(e.deltaY)), { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.wasLocked;
      if (this.locked) this.mine = true;
      else if (!this.letting) this.mine = false;
      this.wasLocked = this.locked;
      // Escape under pointer lock never reaches the page.
      if (was && !this.locked && !this.letting && this.playing) G.emit('wantPause');
      this.letting = false;
      if (!this.locked) this.codes.clear();
    });
    // The mouse goes back to looking round by itself once whatever needed the pointer is closed.
    for (const e of ['resume', 'start']) G.on(e, () => this.mine !== undefined && this.lock());
    const stop = () => this.unlock();
    for (const e of ['pause', 'phoneOpen']) G.on(e, stop);
  }

  get playing() {
    return !G.paused && (G.mode === 'play' || G.mode === 'cutscene');
  }
  get locked() {
    return document.pointerLockElement === this.canvas;
  }
  lock() {
    if (this.device === 'touch' || this.locked) return;
    // Refused when the page is not focused or right after Escape; the next click tries again.
    this.canvas.requestPointerLock?.()?.catch?.(() => {});
  }
  /** A script that let the pointer go may take it back without a click. */
  regain() {
    if (!this.mine || this.locked || this.device !== 'keys' || G.frame % 20) return;
    if (G.player?.free && !G.ui?.choosing && !G.shops?.active && !G.activities?.picker && !G.map?.isOpen && !G.incident && document.hasFocus()) this.lock();
  }
  unlock() {
    if (!this.locked) return;
    this.letting = true;
    document.exitPointerLock();
  }
  typing(e) {
    return /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName ?? '') && e.target.type !== 'checkbox';
  }
  index() {
    this.byCode = new Map(Object.entries(ALSO).map(([k, v]) => [k, [...v]]));
    for (const a in this.map) for (const c of this.map[a]) (this.byCode.get(c) ?? this.byCode.set(c, []).get(c)).push(a);
  }
  press(code) {
    this.codes.add(code);
    for (const a of this.byCode.get(code) ?? []) this.fresh.add(a);
  }
  /** Touch buttons and tests press actions directly. */
  tap(action) {
    this.fresh.add(action);
  }
  clear() {
    this.codes.clear();
    this.fresh.clear();
    this.hits.clear();
    this.padDown.clear();
    this.touch.held.clear();
  }

  down(action) {
    if (this.touch.held.has(action) || this.padDown.has(action)) return true;
    for (const c of this.map[action] ?? []) if (this.codes.has(c)) return true;
    for (const c in ALSO) if (this.codes.has(c) && ALSO[c].includes(action)) return true;
    return false;
  }
  hit(action) {
    return this.hits.has(action);
  }
  /** A handled press must not trigger a second thing in the same frame. */
  eat(action) {
    this.hits.delete(action);
  }
  axis(name) {
    const side = (a, b) => (this.down(b) ? 1 : 0) - (this.down(a) ? 1 : 0);
    const p = this.pad;
    const t = this.touch;
    const far = (a, b) => (Math.abs(a) > Math.abs(b) ? a : b);
    switch (name) {
      case 'moveX': return clamp(far(far(side('left', 'right'), p?.x ?? 0), t.x), -1, 1);
      case 'moveY': return clamp(far(far(side('forward', 'back'), p?.y ?? 0), t.y), -1, 1);
      case 'lookX': return p?.lx ?? 0;
      case 'lookY': return p?.ly ?? 0;
      case 'steer': return this.axis('moveX');
      case 'throttle': return clamp(Math.max(this.down('forward') ? 1 : 0, p?.rt ?? 0, t.gas), 0, 1);
      case 'brake': return clamp(Math.max(this.down('back') ? 1 : 0, p?.lt ?? 0, t.brake), 0, 1);
      default: return 0;
    }
  }

  /** Once per frame before anything reads the input. */
  update(dt) {
    this.readPad();
    this.touch.update();
    this.regain();
    this.hits = this.fresh;
    this.fresh = new Set();
    const s = G.settings;
    const k = 0.0023 * (s?.sens ?? 1);
    const inv = s?.invertY ? -1 : 1;
    const curve = (v) => Math.sign(v) * v * v;
    this.look.x = this.move.x * k + curve(this.axis('lookX')) * 3.4 * dt * (s?.sens ?? 1);
    this.look.y = (this.move.y * k + curve(this.axis('lookY')) * 2.2 * dt * (s?.sens ?? 1)) * inv;
    this.move.x = this.move.y = 0;
    this.turn = this.wheel;
    this.wheel = 0;
  }

  readPad() {
    const pads = navigator.getGamepads?.() ?? [];
    const g = [...pads].find((p) => p?.connected && p.mapping === 'standard') ?? [...pads].find((p) => p?.connected);
    if (!g) {
      this.pad = null;
      if (this.padDown.size) this.padDown.clear();
      return;
    }
    const dead = (v) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
    const on = (i) => (g.buttons[i]?.value ?? 0) > 0.35 || g.buttons[i]?.pressed;
    this.pad = { x: dead(g.axes[0] ?? 0), y: dead(g.axes[1] ?? 0), lx: dead(g.axes[2] ?? 0), ly: dead(g.axes[3] ?? 0), rt: g.buttons[7]?.value ?? 0, lt: g.buttons[6]?.value ?? 0 };
    const now = new Set();
    for (const a in PAD) if (PAD[a].some(on)) now.add(a);
    const menu = G.mode !== 'play' || G.paused || G.phone?.shown || G.shops?.active || G.activities?.picker || G.activities?.run?.choosing || G.ui?.choosing;
    for (const a of now) if (!this.padDown.has(a) && !(menu && CROSS.includes(a))) this.fresh.add(a);
    if (now.size || Math.abs(this.pad.x) + Math.abs(this.pad.y) + Math.abs(this.pad.lx) > 0.3) this.device = 'pad';
    this.padDown = now;
    this.gamepad = g;
  }
  rumble(power, seconds) {
    if (this.device !== 'pad') return;
    this.gamepad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: seconds * 1000, strongMagnitude: clamp(power, 0, 1), weakMagnitude: clamp(power * 0.6, 0, 1) })?.catch?.(() => {});
  }

  bindings() {
    return Object.fromEntries(Object.entries(this.map).map(([a, c]) => [a, c[0]]));
  }
  fixed(action) {
    return FIXED.has(action);
  }
  /** Returns false when the key is taken by a fixed action or the action cannot be changed. */
  bind(action, code) {
    if (!(action in KEYS) || FIXED.has(action) || !code) return false;
    if ([...FIXED].some((a) => KEYS[a].includes(code)) || /^(Control|Alt|Meta)/.test(code)) return false;
    // Jumping and the handbrake may share a key, as may other pairs of foot and car.
    const car = new Set(['handbrake', 'horn', 'lights', 'radio']);
    const foot = new Set(['jump', 'crouch', 'block', 'sprint', 'walk', 'next', 'reload', 'kick']);
    const old = this.map[action][0];
    for (const a in this.map) {
      if (a === action || !this.map[a].includes(code)) continue;
      if ((car.has(a) && foot.has(action)) || (foot.has(a) && car.has(action))) continue;
      if (FIXED.has(a)) return false;
      this.map[a] = [old, ...this.map[a].slice(1).filter((c) => c !== code)];
    }
    this.map[action] = [code];
    this.index();
    localStorage.setItem(STORE, JSON.stringify(this.map));
    return true;
  }
  /** Back to the keys the game came with. */
  restore() {
    localStorage.removeItem(STORE);
    this.map = structuredClone(KEYS);
    this.index();
  }
  /** Short label of an action for prompts: "F", "Y", "Space". */
  label(action) {
    if (this.device === 'touch') return touchName(action);
    if (this.device === 'pad') return { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu', 10: 'LS', 11: 'RS', 12: '↑', 13: '↓', 14: '←', 15: '→' }[PAD[action]?.[0]] ?? '';
    const c = this.map[action]?.[0] ?? '';
    return c.replace(/^Key|^Digit/, '').replace('Mouse0', 'LMB').replace('Mouse2', 'RMB').replace('ShiftLeft', 'Shift').replace('Escape', 'Esc');
  }
}
