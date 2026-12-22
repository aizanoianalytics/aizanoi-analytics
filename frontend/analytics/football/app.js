// Football centre router: hash routes, one view at a time, no build step.
import { a, h } from './dom.js';
import { home } from './views/home.js';
import { league } from './views/league.js';
import { club } from './views/club.js';
import { match } from './views/match.js';
import { elo } from './views/elo.js';
import { compare } from './views/compare.js';
import { odds, trends } from './views/trends.js';
import { records } from './views/records.js';
import { about } from './views/about.js';
import { simulator } from './views/simulator.js';
import { timeMachine } from './views/time-machine.js';
import { arena } from './views/arena.js';
import { model } from './views/model.js';

const VIEWS = { '': home, league, club, match, elo, compare, trends, odds, records, data: about, simulator, 'time-machine': timeMachine, arena, model };
const root = document.querySelector('[data-football]');
const nav = document.querySelector('[data-football-nav]');
const said = document.querySelector('[data-football-status]');
const baseTitle = document.title;
let turn = 0;
let shown = null;

const parse = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((part) => { try { return decodeURIComponent(part); } catch { return part; } });

const notice = (title, text, action) => ({ title, nodes: [h('header', { class: 'fc-lead' }, h('h1', null, title), h('p', { class: 'fc-say' }, text), action)] });

async function route() {
  const mine = ++turn;
  const [name = '', ...args] = parse();
  const view = Object.hasOwn(VIEWS, name) ? VIEWS[name] : null;
  for (const link of nav.querySelectorAll('a')) { if ((link.dataset.view ?? '') === name) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); }
  const here = nav.querySelector('[aria-current]');
  if (here) nav.scrollLeft = here.offsetLeft - nav.offsetLeft - (nav.clientWidth - here.offsetWidth) / 2;
  root.setAttribute('aria-busy', 'true');
  let page;
  try {
    page = (view && await view(...args)) || notice('Page not found', 'There is no league, club or match at this address.', h('p', null, a('#/', 'Go to the football centre', { class: 'fc-button' })));
  } catch (error) {
    console.warn('Football view failed.', error);
    page = notice('This page did not load', 'The data file could not be read. Check your connection and try again.', h('p', null, h('button', { type: 'button', class: 'fc-button', onclick: route }, 'Try again')));
  }
  if (mine !== turn) return;
  root.replaceChildren(...page.nodes.flat(Infinity).filter(Boolean));
  root.removeAttribute('aria-busy');
  const mark = root.querySelector('.fc-ruler [aria-current]');
  if (mark) mark.parentElement.scrollLeft = mark.offsetLeft - mark.parentElement.offsetLeft - (mark.parentElement.clientWidth - mark.offsetWidth) / 2;
  document.title = name ? `${page.title} · Football centre` : baseTitle;
  // A tab or season change inside one page keeps the reader's place; a new page starts at the top.
  const key = `${name}/${['league', 'club', 'arena'].includes(name) ? args[0] ?? '' : name === 'match' ? args.join('/') : ''}`;
  if (shown !== null) {
    said.textContent = page.title;
    if (key !== shown) {
      scrollTo(0, 0);
      const heading = root.querySelector('h1');
      heading?.setAttribute('tabindex', '-1');
      heading?.focus({ preventScroll: true });
    }
  }
  shown = key;
}

document.querySelector('[data-football-skip]').addEventListener('click', (event) => { event.preventDefault(); root.focus(); });
addEventListener('hashchange', route);
route();
