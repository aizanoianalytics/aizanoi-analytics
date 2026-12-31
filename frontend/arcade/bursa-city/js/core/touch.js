/**
 * On-screen stick and buttons for phones and tablets. Only what can be done here and now has a button: "Car" beside a car,
 * "Use" at a door or a counter, "Aim" with a gun in the hand.
 */
import { G } from './g.js';
import { follow, stick, tilted } from './comfort.js';

const FOOT = [
  ['attack', 'Hit', 'a'], ['jump', 'Jump', 'b'], ['aim', 'Aim', 'c'], ['enter', 'Car', 'd'], ['interact', 'Use', 'e'],
  ['crouch', 'Crouch', 'g'], ['block', 'Guard', 'h'], ['reload', 'Reload', 'h'],
];
const CAR = [
  ['gas', 'Gas', 'a'], ['brake', 'Brake', 'b'], ['handbrake', 'Drift', 'c'], ['enter', 'Exit', 'd'], ['interact', 'Use', 'e'], ['horn', 'Horn', 'f'],
  ['lights', 'Lights', 'g'], ['radio', 'Radio', 'h'], ['next', 'Fire', 'i'],
];
const TOP = [['pause', 'Menu'], ['phone', 'Phone'], ['nearby', 'Go'], ['camera', 'Camera']];
const HANDS = 'Gesture';
const NAMES = new Map([...FOOT, ...TOP].map(([a, text]) => [a, text]));
for (const [a, text] of CAR) if (!NAMES.has(a)) NAMES.set(a, text);
/** What is written on the button for an action, for the texts that say which one to press. */
export const touchName = (action) => {
  const car = G.player?.vehicle;
  if (action === 'crouch' && car) return 'Behind';
  if (action === 'enter' && car) return 'Exit';
  if (action === 'next') return car ? 'Fire' : 'Arms';
  if (action === 'switch') return 'Swap';
  if (action === 'gesture') return HANDS;
  return NAMES.get(action) ?? action[0].toUpperCase() + action.slice(1);
};
const SLIDE = /^(gas|brake|handbrake|next)$/;
const REACH = 54; // pixels from the middle of the stick to its rim
const RUN = 1.55; // thumbs pushed this many times as far run

/** Is there something this button would do right now? */
const USE = {
  aim: () => !!G.combat?.gun,
  reload: () => !!G.combat?.gun,
  block: () => !G.combat?.gun,
  enter: () => {
    const p = G.player;
    if (p.vehicle || p.boarding) return true;
    const v = G.vehicles?.reach(p.pos.x, p.pos.z, p.pos.y, 2.6);
    return !!v && !v.wrecked;
  },
  next: () => G.combat?.weapons?.pistol?.ammo > 0,
  interact: () => !!G.ui?.asks?.('interact') || !!G.missions?.active,
};
const label = {
  attack: () => (G.combat?.gun ? 'Fire' : 'Hit'),
};

export class Touch {
  constructor(input) {
    this.input = input;
    this.held = new Set();
    this.finger = null;
    this.x = this.y = this.gas = this.brake = this.lean = this.side = 0;
    this.set = '';
    this.wait = 0;
    const lean = (e) => (this.lean = tilted(e, screen.orientation?.angle ?? globalThis.orientation ?? 0));
    this.level = (on) => {
      if (on === !!this.levelled) return;
      this.levelled = on;
      this.lean = 0;
      globalThis[on ? 'addEventListener' : 'removeEventListener']('deviceorientation', lean);
    };
  }
  /** The wheel: tipped phone, arrows or stick. */
  get wheel() {
    const how = G.settings?.touchsteer;
    return how === 'tilt' ? this.lean : how === 'buttons' ? this.side : this.x;
  }
  /** iPhones ask the player first, and only let a tap ask. */
  static ask() {
    return globalThis.DeviceOrientationEvent?.requestPermission?.().catch(() => 'denied') ?? Promise.resolve('granted');
  }
  clear() {
    this.held.clear();
    this.x = this.y = this.gas = this.brake = this.side = 0;
  }

  build() {
    const el = (cls, parent, text = '') => {
      const n = document.createElement('div');
      n.className = cls;
      n.textContent = text;
      parent.append(n);
      return n;
    };
    const root = (this.root = el('touch', document.body));
    const pad = el('touch-look', root);
    const zone = (this.zone = el('touch-zone', root));
    const ring = el('touch-ring', zone);
    const knob = el('touch-knob', ring);
    this.keys = el('touch-keys', root);
    this.arrows = el('touch-arrows', root);
    for (const [text, way] of [['◀', -1], ['▶', 1]]) {
      const b = this.press(this.arrows, text, 'touch-arrow', () => (this.side = way), () => { if (this.side === way) this.side = 0; });
      b.setAttribute('aria-label', way < 0 ? 'Left' : 'Right');
    }
    const top = el('touch-top', root);
    for (const [a, text] of TOP) this.button(top, a, text, 'touch-small');
    this.rear = this.button(top, 'crouch', 'Behind', 'touch-small');
    this.arms = this.button(top, 'next', 'Arms', 'touch-small');
    this.swap = this.button(top, 'switch', 'Swap', 'touch-small');
    this.hands = this.button(top, 'gesture', HANDS, 'touch-small');

    // A button may open a menu under the finger: the click that follows belongs to the button, not to the menu.
    addEventListener('pointerdown', () => { this.finger = null; }, true);
    addEventListener('click', (e) => {
      if (this.finger === null || e.pointerId !== this.finger || this.root.contains(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    // A finger that rests calls up menus, magnifying glasses and selections; two of them zoom the page.
    for (const type of ['contextmenu', 'selectstart', 'touchmove']) root.addEventListener(type, (e) => e.cancelable && e.preventDefault(), { passive: false });

    let id = null;
    const base = { x: 0, y: 0 };
    const place = () => (ring.style.transform = `translate(${base.x - 60}px, ${base.y - zone.getBoundingClientRect().top - 60}px)`);
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      zone.setPointerCapture(id);
      [base.x, base.y] = [e.clientX, e.clientY];
      place();
      ring.classList.add('on');
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const reach = REACH * (G.settings?.touchsize ?? 1);
      const car = !!G.player?.vehicle;
      // On foot the base stays put until well beyond the running mark, or nobody could push that far.
      follow(base, e.clientX, e.clientY, car ? reach : reach * (RUN + 0.35));
      const [dx, dy] = [(e.clientX - base.x) / reach, (e.clientY - base.y) / reach];
      const far = Math.hypot(dx, dy);
      const k = Math.max(1, far);
      const s = stick(dx / k, dy / k, 0.12);
      [this.x, this.y] = [s.x, s.y];
      if (far > RUN && !car) this.held.add('sprint');
      else if (far < RUN * 0.8) this.held.delete('sprint');
      ring.classList.toggle('is-run', this.held.has('sprint'));
      place();
      knob.style.transform = `translate(${(dx / k) * 44}px, ${(dy / k) * 44}px)`;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.x = this.y = 0;
      this.held.delete('sprint');
      knob.style.transform = '';
      ring.classList.remove('on', 'is-run');
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, end);
    this.look(pad);
  }

  /** A finger drawn over `node` turns the view. */
  look(node) {
    const last = new Map();
    node.addEventListener('pointerdown', (e) => {
      last.set(e.pointerId, [e.clientX, e.clientY]);
      node.setPointerCapture(e.pointerId);
    });
    node.addEventListener('pointermove', (e) => {
      const p = last.get(e.pointerId);
      if (!p) return;
      // The mouse has its own speed; this one is not multiplied by it.
      const k = (G.settings?.senstouch ?? 1) / (G.settings?.sens || 1);
      this.input.move.x += (e.clientX - p[0]) * 2.1 * k;
      this.input.move.y += (e.clientY - p[1]) * 1.7 * k;
      last.set(e.pointerId, [e.clientX, e.clientY]);
    });
    for (const t of ['pointerup', 'pointercancel']) node.addEventListener(t, (e) => last.delete(e.pointerId));
  }

  /** One thumb for all pedals: it slides from the gas to the brake, and to the drift or the trigger with the gas still down. */
  slide(node) {
    let on = null;
    node.addEventListener('pointerdown', () => (on = node));
    node.addEventListener('pointermove', (e) => {
      if (!on) return;
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.touch-btn');
      if (!to || to === on || !SLIDE.test(to.dataset.action)) return;
      // The gas stays down on the way to the drift and to the trigger.
      for (const [a, b] of this.spots) if (b !== to && b.classList.contains('on') && SLIDE.test(a) && (a !== 'gas' || to.dataset.action === 'brake')) b.release();
      on = to;
      to.classList.add('on');
      to.press();
    });
    const end = () => {
      if (!on) return;
      on = null;
      for (const [a, b] of this.spots) if (SLIDE.test(a) && b.classList.contains('on')) b.release();
    };
    for (const t of ['pointerup', 'pointercancel']) node.addEventListener(t, end);
  }

  press(parent, text, cls, down, up) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `touch-btn ${cls}`;
    b.textContent = text;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.finger = e.pointerId;
      b.setPointerCapture(e.pointerId);
      b.classList.add('on');
      down();
    });
    const off = () => {
      b.classList.remove('on');
      up();
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, off);
    b.press = down;
    b.release = off;
    parent.append(b);
    return b;
  }
  button(parent, action, text, cls) {
    const pedal = action === 'gas' || action === 'brake';
    const b = this.press(parent, text, cls, () => {
      if (pedal) this[action] = 1;
      else {
        this.held.add(action);
        this.input.tap(action);
      }
    }, () => {
      if (pedal) this[action] = 0;
      else this.held.delete(action);
    });
    b.dataset.action = action;
    if (pedal || action === 'handbrake' || cls === 'touch-i') this.slide(b);
    // Firing and aiming thumbs steer the view as well.
    if (action === 'attack' || action === 'aim') this.look(b);
    if (action === 'gas') b.addEventListener('touchend', () => {
      if (G.settings?.touchsteer === 'tilt' && !this.asked) this.asked = Touch.ask();
    });
    return b;
  }

  update() {
    const s = G.settings;
    const want = s?.touch ?? 'auto';
    // The phone lies over the same corner and needs the fingers for itself.
    const on = !G.phone?.shown && (want === 'on' || want === true || (want === 'auto' && this.input.device === 'touch')) && this.input.playing;
    if (!on) {
      if (this.root) this.root.hidden = true;
      this.clear();
      this.level(false);
      return;
    }
    if (!this.root) this.build();
    this.root.hidden = false;
    const car = !!G.player?.vehicle;
    const set = car ? 'car' : 'foot';
    if (set !== this.set) {
      this.set = set;
      this.keys.textContent = '';
      this.clear();
      this.spots = [];
      for (const [a, text, cls] of car ? CAR : FOOT) this.spots.push([a, this.button(this.keys, a, text, `touch-${cls}`)]);
      this.wait = 0;
    }
    if (--this.wait > 0) return;
    this.wait = 6;
    const drives = car && G.player.vehicle.driver === G.player;
    const show = (node, yes) => { if (node.hidden === !!yes) node.hidden = !yes; };
    show(this.arms, !car && Object.keys(G.combat?.weapons ?? {}).length > 1);
    // At the wheel the trigger takes the place of the radio, in reach of the thumb on the gas.
    this.keys.classList.toggle('is-armed', !!(car && USE.next()));
    show(this.rear, car);
    show(this.hands, !car && !!G.gestures?.may);
    show(this.swap, !car && (G.state?.unlocked?.length ?? 0) > 1 && !G.missions?.active && !G.activities?.active);
    for (const [a, b] of this.spots) {
      show(b, !USE[a] || USE[a]());
      const text = label[a]?.();
      if (text && b.dataset.text !== text) b.textContent = b.dataset.text = text;
      if (a === 'gas') b.classList.toggle('is-lit', !!this.input.cruise);
    }
    const arrows = drives && s.touchsteer === 'buttons';
    show(this.arrows, arrows);
    show(this.zone, !arrows && !(drives && s.touchsteer === 'tilt'));
    this.level(drives && s.touchsteer === 'tilt');
  }
}
