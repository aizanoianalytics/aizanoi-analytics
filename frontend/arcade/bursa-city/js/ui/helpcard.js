/** All keys on one card: F1 opens it, any key closes it, and the game waits meanwhile. It shows the keys as they are bound now. */
import { G } from '../core/g.js';
import { el, installStyle } from './hud.js';

const CARD = [
  ['On foot', [
    ['walk', 'forward left back right'], ['run', 'sprint'], ['jump, climb over a wall', 'jump'], ['crouch', 'crouch'], ['walk slowly', 'walk'],
    ['talk, sit down, shop, stroke a cat', 'interact'], ['get in, take a car', 'enter'], ['gestures: greet, whistle, halay …', 'gesture'], ['look closer, farther', 'camera'],
  ]],
  ['At the wheel', [
    ['gas, brake, steer', 'forward back left right'], ['handbrake: slide round corners', 'handbrake'], ['look behind', 'crouch'], ['horn, also a dare at the lights', 'horn'],
    ['next radio station', 'radio'], ['radio up and down', 'Mouse wheel'], ['lights, siren', 'lights'], ['camera: seat, film', 'camera'], ['burnout: both pedals', 'forward back'],
    ['pistol out of the window', 'aim attack'], ['jump out while it rolls', 'enter'], ['wheelie on two wheels', 'sprint'], ['work with a taxi or minibus', 'interact'],
  ]],
  ['Trouble', [
    ['strike, fire', 'attack'], ['aim', 'aim'], ['guard; just in time it parries', 'block'], ['step aside', 'block jump'], ['kick', 'kick'],
    ['change weapon', 'Mouse wheel'], ['weapon by number', '1 … 7'], ['new magazine', 'reload'],
  ]],
  ['Anywhere', [
    ['nearest food, garage, station …', 'nearby'], ['map; click sets a pin', 'map'], ['phone: jobs, taxi, your car', 'phone'], ['photo mode', 'photo'], ['pause, City Book, settings', 'pause'],
    ['other character', 'switch'], ['this card', 'keys'],
  ]],
];
const NAMES = { LMB: 'Left mouse', RMB: 'Right mouse', ' ': 'Space' };

export class HelpCard {
  constructor() {
    this.on = false;
    addEventListener('keydown', (e) => {
      if (this.on) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) this.close();
        return;
      }
      // Not while keys are being bound or something is typed.
      if (e.repeat || G.mode !== 'play' || !G.input.map.keys?.includes(e.code) || G.input.typing(e) || document.querySelector('.bc-menu-layer, .bc-map-screen, .mini, .bc-photo')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.open();
    }, true);
  }
  open() {
    if (this.on || G.mode !== 'play' || G.incident) return;
    installStyle('fun');
    this.on = true;
    this.paused = G.paused;
    if (!this.paused) G.pause(true);
    const layer = (this.layer = G.ui.layer('bc-keys'));
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', 'Keys');
    const card = el('section', 'bc-keys-card');
    card.append(el('h1', '', 'Keys'));
    const grid = el('div', 'bc-keys-grid');
    for (const [title, rows] of CARD) {
      const part = el('div', 'bc-keys-part');
      part.append(el('h2', '', title));
      for (const [what, actions] of rows) {
        const row = el('p');
        const keys = el('span', 'bc-keys-set');
        const names = actions === 'Mouse wheel' || actions === '1 … 7' ? [actions] : (actions === 'aim attack' && G.input.device !== 'keys' ? G.input.device === 'pad' ? 'block next' : 'next' : actions).split(' ').map((a) => G.input.label(a)).filter(Boolean);
        for (const n of names) keys.append(el('kbd', '', NAMES[n] ?? n));
        row.append(keys, el('span', '', what));
        part.append(row);
      }
      grid.append(part);
    }
    card.append(grid, el('p', 'bc-keys-foot', 'Any key goes on. Every key can be changed under Pause, Settings.'));
    layer.append(card);
    layer.addEventListener('click', () => this.close());
  }
  close() {
    if (!this.on) return;
    this.on = false;
    this.layer.remove();
    G.input.clear();
    if (!this.paused) G.pause(false);
  }
}
export const installHelpCard = () => (G.keycard = new HelpCard());
