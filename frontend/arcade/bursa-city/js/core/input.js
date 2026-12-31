/** Keyboard, mouse, gamepad and touch behind one set of named actions. */
import { G, clamp } from './g.js';
import { Touch, touchName } from './touch.js';
import { activePad, familyOf, padName, shake } from './pads.js';
import { bend, stick, trigger } from './comfort.js';

const KEYS = {
  forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], handbrake: ['Space'], interact: ['KeyE'], enter: ['KeyF'],
  attack: ['Mouse0'], aim: ['Mouse2'], block: ['KeyQ'], crouch: ['KeyC'], horn: ['KeyH'], lights: ['KeyL'], radio: ['KeyR'], reload: ['KeyR'],
  kick: ['KeyG'], photo: ['KeyO'], keys: ['F1'], nearby: ['KeyN'], gesture: ['KeyT'],
  phone: ['KeyP'], map: ['KeyM'], camera: ['KeyV'], switch: ['Tab'], pause: ['Escape'], walk: ['KeyX'],
  up: ['ArrowUp'], down: ['ArrowDown'], ok: ['Enter'], cancel: ['Escape', 'Backspace'], next: ['KeyZ'],
  weapon1: ['Digit1'], weapon2: ['Digit2'], weapon3: ['Digit3'], weapon4: ['Digit4'], weapon5: ['Digit5'], weapon6: ['Digit6'], weapon7: ['Digit7'],
};
// The arrow keys drive and walk as well, without being part of the bindings.
const ALSO = { ArrowUp: ['forward'], ArrowDown: ['back'], ArrowLeft: ['left'], ArrowRight: ['right'] };
const PAD = {
  jump: [0], handbrake: [5, 1], ok: [0], cancel: [1], interact: [2], enter: [3], block: [4], attack: [7], aim: [6], horn: [10], sprint: [10],
  crouch: [11], pause: [9], phone: [12], radio: [15], reload: [2], lights: [14], gesture: [14], next: [5], kick: [1], up: [12], down: [13], left: [14], right: [15],
};
/** A short press does the first, holding it the second. */
const HOLD = { 8: ['camera', 'map'], 13: ['nearby', 'switch'] };
const LONG = 0.35;
/** Buttons that mean one thing on foot and another at the wheel. */
const RIDE = new Set(['handbrake', 'horn', 'radio', 'lights']);
const FOOT = new Set(['gesture', 'kick', 'next', 'sprint', 'block', 'reload']);
// The cross of the gamepad leafs through menus; what else it does has to wait until they are closed.
const CROSS = ['phone', 'radio', 'lights', 'gesture'];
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
    this.since = {};
    /** letters as this keyboard prints them, learned from what is typed: the W of a French one says Z */
    this.printed = new Map();
    /** aiming or running that was switched on instead of held */
    this.on = new Set();
    this.tries = 0;
    /** 'keys' | 'pad' | 'touch', what the player used last */
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
    this.touch = new Touch(this);
    this.index();
    addEventListener('pointerdown', (e) => {
      this.finger = e.pointerType === 'touch';
      if (this.finger) this.device = 'touch';
      else this.clicked = true;
    }, true);
    navigator.keyboard?.getLayoutMap?.().then((map) => { for (const [c, k] of map) this.print(c, k); }).catch(() => {});
    for (const type of ['gamepadconnected', 'gamepaddisconnected']) addEventListener(type, (e) => {
      const on = type === 'gamepadconnected';
      G.emit('pad', { on, family: familyOf(e.gamepad?.id), mine: this.device === 'pad' });
      if (!on && this.device === 'pad') this.device = 'keys';
    });

    addEventListener('keydown', (e) => {
      if (e.defaultPrevented || this.typing(e)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Firefox opens its quick search with / and ' (with any letter, if one has it so), and it would swallow all that follows.
      if ((this.byCode.has(e.code) && this.playing) || (e.key?.length === 1 && e.key !== ' ')) e.preventDefault();
      this.print(e.code, e.key);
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
      // Whoever takes the mouse again sees keys on the screen again, not buttons.
      if (this.device === 'pad' && (this.nudge = (this.nudge ?? 0) * 0.9 + Math.abs(e.movementX) + Math.abs(e.movementY)) > 60) this.device = 'keys';
    });
    addEventListener('wheel', (e) => this.playing && (this.wheel += Math.sign(e.deltaY)), { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.wasLocked;
      if (this.locked) [this.mine, this.tries] = [true, 0];
      else if (!this.letting) this.mine = false;
      this.wasLocked = this.locked;
      // Escape under pointer lock never reaches the page.
      if (was && !this.locked && !this.letting && this.playing) G.emit('wantPause');
      this.letting = false;
      if (!this.locked) this.codes.clear();
    });
    // The mouse goes back to looking round by itself once whatever needed the pointer is closed.
    for (const e of ['resume', 'start']) G.on(e, () => {
      this.on.clear();
      if (this.mine === undefined && !this.clicked) return;
      // Browsers refuse it for a second after Escape: regain() goes on asking for a while.
      [this.mine, this.tries] = [true, 0];
      this.lock();
    });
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
    const plain = () => this.canvas.requestPointerLock?.()?.catch?.(() => {});
    if (!G.settings?.rawmouse) plain();
    else this.canvas.requestPointerLock?.({ unadjustedMovement: true })?.catch?.((e) => e?.name === 'NotSupportedError' && plain());
  }
  /** A script that let the pointer go may take it back without a click. */
  regain() {
    if (!this.mine || this.locked || this.device !== 'keys' || (this.calls = (this.calls ?? 0) + 1) % 20 || this.tries > 12) return;
    this.tries++;
    if (G.player?.free && !G.ui?.choosing && !G.shops?.active && !G.activities?.picker && !G.map?.isOpen && !G.incident && document.hasFocus()) this.lock();
  }
  unlock() {
    if (!this.locked) return;
    this.letting = true;
    this.tries = 0;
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
  print(code, key) {
    if (/^(Key|Semicolon|Quote|Comma|Period|Slash|Bracket|Backquote|IntlBackslash)/.test(code) && key?.length === 1 && key > ' ') this.printed.set(code, key.toUpperCase());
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
    this.on.clear();
    this.touch.clear();
  }

  down(action) {
    if (this.on.has(action)) return true;
    return this.holds(action);
  }
  holds(action) {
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
      case 'steer': return clamp(far(far(side('left', 'right'), bend(p?.x ?? 0, 1.35)), t.wheel), -1, 1);
      case 'throttle': return clamp(Math.max(this.down('forward') ? 1 : 0, p?.rt ?? 0, t.gas, this.cruise ? 1 : 0), 0, 1);
      case 'brake': return clamp(Math.max(this.down('back') ? 1 : 0, p?.lt ?? 0, t.brake), 0, 1);
      default: return 0;
    }
  }
  /** "The gas stays down": one touch of it is enough, until the car has been braked to a stop. */
  hold(s) {
    const v = G.player?.vehicle;
    if (!s?.autogas || !v || v.driver !== G.player || !G.player.free) return void (this.cruise = false);
    this.cruise = false;
    const [gas, brake] = [this.axis('throttle'), this.axis('brake')];
    if (gas > 0.3) this.going = true;
    if (this.going && brake > 0.1 && Math.abs(v.speed) < 1.5 || this.driving !== v) this.going = gas > 0.3;
    this.driving = v;
    this.cruise = !!this.going && brake < 0.1 && !this.down('handbrake');
  }
  /** Running and aiming by a press instead of holding, for whoever wants it so. */
  toggles(s) {
    const p = G.player;
    for (const [action, mode] of [['sprint', s?.sprintmode], ['aim', s?.aimmode]]) {
      if (mode !== 'toggle' || p?.vehicle || (action === 'aim' && !G.combat?.gun)) this.on.delete(action);
      else if (this.hits.has(action)) this.on.has(action) ? this.on.delete(action) : this.on.add(action);
    }
    if (this.on.has('sprint') && Math.hypot(this.axis('moveX'), this.axis('moveY')) < 0.2) {
      if ((this.stood = (this.stood ?? 0) + 1) > 20) this.on.delete('sprint');
    } else this.stood = 0;
  }

  /** Once per frame before anything reads the input. */
  update(dt) {
    this.readPad();
    this.touch.update();
    this.regain();
    this.hits = this.fresh;
    this.fresh = new Set();
    const s = G.settings;
    this.toggles(s);
    this.hold(s);
    const aim = G.cam?.aiming ? s?.sensaim ?? 1 : 1;
    const mouse = 0.0023 * (s?.sens ?? 1) * aim;
    const pad = 3.4 * (s?.senspad ?? 1) * aim;
    const [ax, ay] = [this.axis('lookX'), this.axis('lookY')];
    // Held at the rim the view gathers speed: turning round takes a moment, not a second and a half.
    this.rim = Math.abs(ax) > 0.97 && aim === 1 ? Math.min(1, (this.rim ?? 0) + dt * 2.2) : 0;
    this.look.x = (this.move.x * mouse + bend(ax, 1.9) * pad * (1 + 0.6 * this.rim) * dt) * (s?.invertX ? -1 : 1);
    this.look.y = (this.move.y * mouse + bend(ay, 1.9) * pad * 0.65 * dt) * (s?.invertY ? -1 : 1);
    this.move.x = this.move.y = 0;
    this.turn = this.wheel;
    this.wheel = 0;
  }

  /** The pad in use, its buttons in the standard order; null without one. For menus and minigames as well. */
  standard() {
    return activePad()?.pad ?? null;
  }
  readPad() {
    // Asking the browser costs more than all the rest here: without a pad three times a second will do.
    if (!this.pad && (this.ask = ((this.ask ?? 0) + 1) % 20) !== 1) {
      if (this.padDown.size) this.padDown.clear();
      return;
    }
    const found = activePad();
    if (!found) {
      this.pad = null;
      if (this.padDown.size) this.padDown.clear();
      return;
    }
    const { raw, pad: g } = found;
    const s = G.settings;
    const dead = s?.deadzone ?? 0.14;
    const on = (i) => (g.buttons[i]?.value ?? 0) > 0.35 || !!g.buttons[i]?.pressed;
    const [l, r] = s?.padswap ? [2, 0] : [0, 2];
    const walk = stick(g.axes[l] ?? 0, g.axes[l + 1] ?? 0, dead);
    const eye = stick(g.axes[r] ?? 0, g.axes[r + 1] ?? 0, dead);
    this.pad = { x: walk.x, y: walk.y, lx: eye.x, ly: eye.y, rt: trigger(g.buttons[7]?.value), lt: trigger(g.buttons[6]?.value) };
    const now = new Set();
    const ride = !!G.player?.vehicle;
    for (const a in PAD) if (PAD[a].some(on) && !(ride ? FOOT : RIDE).has(a)) now.add(a);
    // At the wheel the triggers are pedals: the left shoulder leans out with the pistol, and as long as it does the right one fires.
    if (ride && on(PAD.block[0]) && G.combat?.weapons?.pistol) {
      now.add('block');
      if (on(PAD.next[0])) now.add('next');
      if (!on(PAD.handbrake[1])) now.delete('handbrake');
    }
    const menu = G.mode !== 'play' || G.paused || G.phone?.shown || G.shops?.active || G.activities?.picker || G.activities?.run?.choosing || G.ui?.choosing;
    for (const a of now) if (!this.padDown.has(a) && !(menu && CROSS.includes(a))) this.fresh.add(a);
    const time = performance.now() / 1000;
    for (const b in HOLD) {
      const [short, long] = HOLD[b];
      const since = this.since[b];
      if (menu) this.since[b] = on(b) ? -1 : undefined;
      else if (on(b)) {
        if (since === undefined) this.since[b] = time;
        else if (since >= 0 && time - since > LONG) {
          this.since[b] = -1;
          this.fresh.add(long);
        }
      } else if (since !== undefined) {
        this.since[b] = undefined;
        if (since >= 0) this.fresh.add(short);
      }
    }
    if (now.size || walk.push + eye.push > 0.25) {
      this.device = 'pad';
      this.nudge = 0;
    }
    this.padDown = now;
    this.gamepad = raw;
    this.family = familyOf(raw.id);
  }
  /** `power` 0 to 1; a phone in the hand buzzes for the hard ones. */
  rumble(power, seconds, weak = power * 0.6) {
    const much = G.settings?.rumble ?? 0.8;
    if (!(power * much > 0.02)) return;
    if (this.device === 'pad') shake(this.gamepad, clamp(power * much, 0, 1), clamp(weak * much, 0, 1), seconds * 1000);
    else if (this.device === 'touch' && power > 0.3) navigator.vibrate?.(Math.round(seconds * 220 * much * power));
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
    const foot = new Set(['jump', 'crouch', 'block', 'sprint', 'walk', 'next', 'reload', 'kick', 'gesture']);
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
    if (this.device === 'pad') {
      const b = Object.keys(HOLD).find((k) => HOLD[k].includes(action));
      if (b) return `${HOLD[b][1] === action ? 'Hold ' : ''}${padName(b, this.family)}`;
      return padName(PAD[action]?.[0], this.family);
    }
    const c = this.map[action]?.[0] ?? '';
    return this.printed.get(c) ?? c.replace(/^Key|^Digit/, '').replace('Mouse0', 'LMB').replace('Mouse2', 'RMB').replace('ShiftLeft', 'Shift').replace('Escape', 'Esc');
  }
}
