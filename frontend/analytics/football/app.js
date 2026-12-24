// Football centre router: hash routes, one view at a time, no build step.
import { a, h, ways } from './dom.js';
import { releaseCharts } from './charts.js';
import { MENU, menuFor } from './menu.js';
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
const subnav = document.querySelector('[data-football-subnav]');
const said = document.querySelector('[data-football-status]');
const baseTitle = document.title;
let turn = 0;
let shown = null;

const parse = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((part) => { try { return decodeURIComponent(part); } catch { return part; } });

const notice = (title, text, action) => ({ title, nodes: [h('header', { class: 'fc-lead' }, h('h1', null, title), h('p', { class: 'fc-say' }, text), action)] });
const lost = () => notice('There is no page at this address', 'The league, club or match may have another name here.', ways([['#/', 'Home', 'the first page'], ['#/league/T1', 'Leagues', 'tables and seasons'], ['#/elo', 'Clubs', 'ratings and head to head']]));
const failed = () => {
  const again = h('p', null, h('button', { type: 'button', class: 'fc-go', onclick: route }, 'Try again'));
  return navigator.onLine === false ? notice('You are offline', 'Pages you have already opened still work.', again) : notice('This page did not load', 'The data could not be read. Check your connection and try again.', again);
};

function paintMenu(view) {
  const current = menuFor(view);
  nav.replaceChildren(...MENU.map((item) => a(item[1], item[0], { 'aria-current': item === current ? (item[3].length ? 'true' : 'page') : null })));
  const pages = current?.[3] ?? [];
  subnav.replaceChildren(...pages.map(([text, href, key]) => a(href, text, { 'aria-current': key === view ? 'page' : null })));
  subnav.hidden = !pages.length;
}

// Quick loads show nothing in between. After a moment, a new page gives way to a plain loading state.
const SLOW = 300;
const waiting = () => [h('section', { class: 'fc-lead' }, h('p', { class: 'fc-say' }, 'Loading the results'), h('div', { class: 'fc-wait' }))];

function focusHeading() {
  const heading = root.querySelector('h1');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus({ preventScroll: true });
}

async function route() {
  const mine = ++turn;
  const [name = '', ...args] = parse();
  const view = Object.hasOwn(VIEWS, name) ? VIEWS[name] : null;
  // A tab or season change inside one page keeps the reader's place; a new page starts at the top.
  const key = `${name}/${['league', 'club', 'arena'].includes(name) ? args[0] : name === 'match' ? args.join('/') : ''}`;
  paintMenu(view ? name : null);
  root.setAttribute('aria-busy', 'true');
  const slow = setTimeout(() => { if (mine === turn && key !== shown) root.replaceChildren(...waiting()); }, SLOW);
  let page;
  try {
    page = (view && await view(...args)) || lost();
  } catch (error) {
    console.warn('Football view failed.', error);
    page = failed();
  }
  clearTimeout(slow);
  if (mine !== turn) return;
  const held = root !== document.activeElement && root.contains(document.activeElement);
  root.replaceChildren(...page.nodes.flat(Infinity).filter(Boolean));
  releaseCharts();
  root.removeAttribute('aria-busy');
  const mark = root.querySelector('.fc-ruler [aria-current]');
  if (mark) mark.parentElement.scrollLeft = mark.offsetLeft - mark.parentElement.offsetLeft - (mark.parentElement.clientWidth - mark.offsetWidth) / 2;
  document.title = name ? `${page.title} · Football centre` : baseTitle;
  if (shown !== null) {
    said.textContent = page.title;
    if (key !== shown) {
      scrollTo(0, 0);
      focusHeading();
    } else if (held) {
      // The control just used was drawn again: keep a keyboard reader on its new copy.
      const current = root.querySelector('a[aria-current]');
      if (current) current.focus({ preventScroll: true }); else focusHeading();
    }
  }
  shown = key;
}

document.querySelector('[data-football-skip]').addEventListener('click', (event) => { event.preventDefault(); root.focus(); });
addEventListener('hashchange', route);
route();
