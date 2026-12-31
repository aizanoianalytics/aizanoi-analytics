/** On-screen stick and buttons for phones and tablets. */
import { G, clamp } from './g.js';

const FOOT = [
  ['attack', 'Hit', 'a'], ['jump', 'Jump', 'b'], ['sprint', 'Run', 'c'], ['enter', 'Car', 'd'], ['interact', 'Use', 'e'], ['aim', 'Aim', 'f'],
  ['crouch', 'Crouch', 'g'], ['block', 'Guard', 'h'],
];
const CAR = [
  ['gas', 'Gas', 'a'], ['brake', 'Brake', 'b'], ['handbrake', 'Drift', 'c'], ['enter', 'Exit', 'd'], ['interact', 'Use', 'e'], ['horn', 'Horn', 'f'],
  ['radio', 'Radio', 'g'], ['lights', 'Lights', 'h'],
];
const TOP = [['pause', 'Menu'], ['phone', 'Phone'], ['switch', 'Swap'], ['camera', 'View']];
/** What is written on the button for an action, for the texts that say which one to press. */
export const touchName = (action) => (action === 'crouch' && G.player?.vehicle ? 'Behind' : null) ?? [...(G.player?.vehicle ? CAR : FOOT), ...TOP].find(([a]) => a === action)?.[1]
  ?? action[0].toUpperCase() + action.slice(1);

export class Touch {
  constructor(input) {
    this.input = input;
    this.held = new Set();
    this.finger = null;
    this.x = this.y = this.gas = this.brake = 0;
    this.set = '';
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
    const zone = el('touch-zone', root);
    const ring = el('touch-ring', zone);
    const knob = el('touch-knob', ring);
    this.keys = el('touch-keys', root);
    const top = el('touch-top', root);
    this.arms = this.button(top, 'next', 'Arms', 'touch-small');
    this.rear = this.button(top, 'crouch', 'Behind', 'touch-small');
    for (const [a, text] of TOP) this.button(top, a, text, 'touch-small');

    // A button may open a menu under the finger: the click that follows belongs to the button, not to the menu.
    addEventListener('pointerdown', () => { this.finger = null; }, true);
    addEventListener('click', (e) => {
      if (this.finger === null || e.pointerId !== this.finger || this.root.contains(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);

    let id = null;
    let ox = 0;
    let oy = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      zone.setPointerCapture(id);
      ox = e.clientX;
      oy = e.clientY;
      ring.style.transform = `translate(${ox - 60}px, ${oy - zone.getBoundingClientRect().top - 60}px)`;
      ring.classList.add('on');
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = (e.clientX - ox) / 52;
      const dy = (e.clientY - oy) / 52;
      const l = Math.max(1, Math.hypot(dx, dy));
      this.x = dx / l;
      this.y = dy / l;
      knob.style.transform = `translate(${this.x * 40}px, ${this.y * 40}px)`;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.x = this.y = 0;
      knob.style.transform = '';
      ring.classList.remove('on');
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    const last = new Map();
    pad.addEventListener('pointerdown', (e) => {
      last.set(e.pointerId, [e.clientX, e.clientY]);
      pad.setPointerCapture(e.pointerId);
    });
    pad.addEventListener('pointermove', (e) => {
      const p = last.get(e.pointerId);
      if (!p) return;
      this.input.move.x += (e.clientX - p[0]) * 2.1;
      this.input.move.y += (e.clientY - p[1]) * 1.7;
      last.set(e.pointerId, [e.clientX, e.clientY]);
    });
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, (e) => last.delete(e.pointerId));
  }

  button(parent, action, text, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `touch-btn ${cls}`;
    b.textContent = text;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.finger = e.pointerId;
      b.setPointerCapture(e.pointerId);
      b.classList.add('on');
      if (action === 'gas' || action === 'brake') this[action] = 1;
      else {
        this.held.add(action);
        this.input.tap(action);
      }
    });
    const up = () => {
      b.classList.remove('on');
      if (action === 'gas' || action === 'brake') this[action] = 0;
      else this.held.delete(action);
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    parent.append(b);
    return b;
  }

  update() {
    const want = G.settings?.touch ?? 'auto';
    // The phone lies over the same corner and needs the fingers for itself.
    const on = !G.phone?.shown && (want === 'on' || want === true || (want === 'auto' && this.input.device === 'touch')) && this.input.playing;
    if (!on) {
      if (this.root) this.root.hidden = true;
      this.x = this.y = this.gas = this.brake = 0;
      this.held.clear();
      return;
    }
    if (!this.root) this.build();
    this.root.hidden = false;
    // At the wheel the same button fires the pistol at whoever is nearest to the middle.
    const seat = !!G.player?.vehicle;
    this.arms.hidden = seat ? !(G.combat?.weapons?.pistol?.ammo > 0) : Object.keys(G.combat?.weapons ?? {}).length < 2;
    if (this.arms.textContent !== (seat ? 'Fire' : 'Arms')) this.arms.textContent = seat ? 'Fire' : 'Arms';
    const set = G.player?.vehicle ? 'car' : 'foot';
    this.rear.hidden = set !== 'car';
    if (set !== this.set) {
      this.set = set;
      this.keys.textContent = '';
      this.held.clear();
      this.gas = this.brake = 0;
      for (const [a, text, cls] of set === 'car' ? CAR : FOOT) this.button(this.keys, a, text, `touch-${cls}`);
    }
    this.x = clamp(this.x, -1, 1);
  }
}
