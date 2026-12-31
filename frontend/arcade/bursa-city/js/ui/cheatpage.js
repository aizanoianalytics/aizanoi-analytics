/** The cheats as a page of the pause menu: what they are called, what they do, and a button for each. */
import { G } from '../core/g.js';
import { CHEATS } from '../game/cheats.js';
import { el, installStyle } from './hud.js';

export function showCheats(parent, { button, resume }) {
  installStyle('fun');
  parent.append(el('p', 'bc-cheat-note', G.cheats.used ? 'Cheats are on in this game: no more achievements, everything else goes on as before.' : 'Type a word while you play, or press its button. The first one ends the achievements of this game.'));
  const list = el('div', 'bc-cheats');
  for (const c of CHEATS) {
    const item = el('div', 'bc-cheat');
    const on = /again to stop/.test(c.what);
    item.append(el('kbd', '', c.word), el('span', '', c.what.replace(' · again to stop', '')));
    button(item, on ? 'On / off' : 'Do it', () => {
      resume();
      G.cheats.use(c.word);
    });
    list.append(item);
  }
  parent.append(list);
}
