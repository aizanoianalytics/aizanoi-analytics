/** The City Book as a page of the pause menu. */
import { G, money } from '../core/g.js';
import { MEDALS } from '../game/funrules.js';
import { el, installStyle } from './hud.js';

const FOUND = new Set(['corners', 'jumps', 'dares', 'stations', 'teas', 'beads', 'flights', 'duty', 'firms', 'radars']);

export function showBook(parent, { button, resume }) {
  installStyle('fun');
  const { percent, goals, first } = G.book.list();
  const head = el('div', 'bc-book-head');
  head.append(el('strong', '', `${percent}%`), el('span', '', 'of the city is in your book. Every mark pays by itself.'));
  parent.append(head);
  if (first.some((s) => !s.done)) {
    parent.append(el('h2', '', 'To begin with'));
    const list = el('div', 'bc-book-first');
    for (const s of first) {
      const item = el('p', s.done ? 'is-done' : '');
      item.append(el('b', '', s.done ? '✓' : '○'), el('strong', '', s.name), el('span', '', s.how.replace('the enter key', G.input.label('enter'))));
      list.append(item);
    }
    parent.append(list);
  }
  parent.append(el('h2', '', 'The book'));
  const grid = el('div', 'bc-book-grid');
  for (const g of goals) {
    const card = el('div', `bc-book-goal${g.next === null ? ' is-full' : ''}`);
    const top = el('p', 'bc-book-top');
    top.append(el('strong', '', g.name), el('span', '', g.next === null ? `${g.n}` : `${g.n} / ${g.next}`));
    const bar = el('progress');
    bar.max = 1;
    bar.value = g.share;
    bar.setAttribute('aria-label', g.name);
    const marks = el('span', 'bc-book-marks', '★★★'.slice(0, g.level) + '☆☆☆'.slice(g.level));
    const foot = el('p', 'bc-book-foot');
    foot.append(marks, el('span', '', g.next === null ? 'Complete' : `next ${money(g.pays)}`));
    card.append(top, bar, el('p', 'bc-book-how', g.how.replace('the interact key', G.input.label('interact'))));
    if (g.id === 'radars' && G.radars.best) card.append(el('p', 'bc-book-how', `Best: ${G.radars.best} km/h`));
    card.append(foot);
    const to = g.next !== null && FOUND.has(g.id) ? G.book.nearest(g.id) : null;
    if (to) button(foot, 'Show me one', () => {
      G.map.route(to.x, to.z, to.name);
      resume();
      G.ui.notify('Marked on your map.', { title: g.name, seconds: 3 });
    });
    grid.append(card);
  }
  parent.append(grid);
  const { dares } = G.book.data;
  parent.append(el('h2', '', 'Street challenges'));
  const list = el('div', 'bc-book-dares');
  for (const d of G.dares.list) {
    const best = dares[d.id];
    const item = el('p');
    item.append(el('strong', '', d.name), el('span', '', best ? `${MEDALS[best[1]]} · ${Math.round(best[0])} ${{ drift: 'm', dash: 's', near: 'close passes', sky: 's', pop: 'popped' }[d.kind] ?? 'knocked over'}` : G.world.street(d.x, d.z) || G.world.district(d.x, d.z)));
    list.append(item);
  }
  parent.append(list);
}
