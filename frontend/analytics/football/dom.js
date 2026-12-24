// DOM and text helpers. Names come from data files, so every child is a text node.
import { shirtOf } from './colours.js';
import { dayToIso, seasonLabel, snapToIso } from './core.js';

const SVG = 'http://www.w3.org/2000/svg';

function apply(node, props, kids) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'vars') for (const [name, setting] of Object.entries(value)) node.style.setProperty(name, setting);
    else if (key in node && ['value', 'checked', 'selected', 'disabled', 'hidden', 'open'].includes(key)) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
  return node;
}

export const h = (tag, props, ...kids) => apply(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => apply(document.createElementNS(SVG, tag), props, kids);

const integer = new Intl.NumberFormat('en-GB');
const dates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const longDates = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const months = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const num = (value) => (value == null ? '–' : integer.format(value));
export const fixed = (value, digits = 2) => (value == null || Number.isNaN(value) ? '–' : value.toFixed(digits));
export const percent = (value, digits = 0) => (value == null || Number.isNaN(value) ? '–' : `${(value * 100).toFixed(digits)}%`);
export const signed = (value) => (value == null ? '–' : value > 0 ? `+${num(value)}` : value < 0 ? `−${num(-value)}` : '0');
export const isoDate = (iso) => dates.format(new Date(`${iso}T00:00:00Z`));
export const dayDate = (day) => isoDate(dayToIso(day));
export const dayLong = (day) => longDates.format(new Date(`${dayToIso(day)}T00:00:00Z`));
export const monthName = (key) => months.format(new Date(`${key}-01T00:00:00Z`));
export const snapDate = (snap) => isoDate(snapToIso(snap));
export const clock = (value) => (value == null ? '' : `${String(Math.floor(value / 100)).padStart(2, '0')}:${String(value % 100).padStart(2, '0')}`);

export const to = {
  home: () => '#/',
  league: (id, season, tab) => `#/league/${id}${season ? `/${season}` : ''}${tab ? `/${tab}` : ''}`,
  club: (slug, tab) => `#/club/${slug}${tab ? `/${tab}` : ''}`,
  match: (league, season, day, home, away) => `#/match/${league}/${season}/${dayToIso(day)}_${home}_${away}`,
  compare: (...slugs) => `#/compare/${slugs.join('/')}`,
  records: (id) => `#/records${id ? `/${id}` : ''}`,
};

export const a = (href, text, props) => h('a', { href, ...props }, text);
export const clubLink = (slug, name) => a(to.club(slug), name, { class: 'fc-club' });

/** Two shirt colours as a small mark. `keep` holds its place when the colours are unknown. */
export function tick(slug, keep = false) {
  const shirt = shirtOf(slug);
  if (!shirt) return keep ? h('i', { class: 'fc-tick none', 'aria-hidden': 'true' }) : null;
  return h('i', { class: 'fc-tick', 'aria-hidden': 'true', vars: { '--a': shirt[0], '--b': shirt[1] } });
}

export const section = (title, intro, ...kids) => h('section', { class: 'fc-card' }, title && h('h2', null, title), intro && h('p', { class: 'fc-note' }, intro), kids);

/** Running text with marked names: strings, { hot } for the subject of the chart, { own } for its rival. */
export const marked = (parts) => [parts].flat().map((part) => (typeof part === 'string' ? part : h('span', { class: part.hot ? 'fc-hot' : 'fc-own' }, part.hot ?? part.own)));

/** The top of every page: one sentence that is true for the data shown, then one large chart. */
export const opening = ({ title, say, chart, after }) => h('section', { class: 'fc-lead' }, h('h1', null, title), say && h('p', { class: 'fc-say' }, marked(say)), chart, after);

/** The page's subject as a sentence whose underlined parts can be changed. */
export const ask = (label, ...parts) => h('div', { class: 'fc-ask', role: 'group', 'aria-label': label }, parts);

/** An underlined word that opens the device's own list. `text` is what the sentence shows. */
export function word(label, options, value, onchange, text = (key, name) => name) {
  const shown = h('span', { 'aria-hidden': 'true' });
  const control = h('select', { 'aria-label': label, onchange: () => { say(); onchange(control.value); } }, options.map(([key, name]) => h('option', { value: key }, name)));
  const say = () => { shown.textContent = text(control.value, options.find(([key]) => String(key) === control.value)?.[1] ?? ''); };
  control.value = value;
  say();
  return h('span', { class: 'fc-word' }, shown, control);
}

/** An underlined word that opens a search field below the sentence: returns [button, field]. */
export function wordSearch(text, label, field) {
  const box = h('div', { class: 'fc-drawer', hidden: true }, field);
  const button = h('button', { type: 'button', class: 'fc-word', 'aria-expanded': 'false', 'aria-label': `${text}, ${label}`, onclick: () => { box.hidden = !box.hidden; button.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) box.querySelector('input')?.focus(); } }, text);
  return [button, box];
}

/** Every season as a mark on one ruler. Items: { href, label, short, open, gone }; the current one is `at`. The router scrolls to it. */
export function ruler(label, items, at) {
  return h('nav', { class: 'fc-ruler', 'aria-label': label }, items.map((item, index) => a(item.href, index === at ? item.label : item.short, { 'aria-label': `${item.label}${item.gone ? ', no results' : item.open ? ', matches missing' : ''}`, 'aria-current': index === at ? 'page' : null, class: item.gone ? 'gone' : item.open ? 'open' : null })));
}
export const tile = (label, value, detail) => h('div', { class: 'fc-tile' }, h('span', { class: 'fc-tile-label' }, label), h('strong', null, value), detail && h('span', { class: 'fc-tile-detail' }, detail));
export const banner = (...kids) => h('p', { class: 'fc-banner' }, kids);
/** Says what is missing, why, and offers one way on. Used instead of an empty table or axis. */
export const state = (title, text, action, failed = false) => h('div', { class: failed ? 'fc-state failed' : 'fc-state', role: failed ? 'alert' : null }, h('p', null, h('strong', null, title)), text && h('p', null, text), action && h('p', { class: 'fc-more' }, action));
export const empty = (text) => state(text);
const latest = new WeakMap();
/** Runs a load inside an open page. When it fails, `host` says so and offers another try; `stale` parts are emptied. */
export async function attempt(host, run, ...stale) {
  const mine = {};
  latest.set(host, mine);
  try { await run(); } catch (error) {
    if (latest.get(host) !== mine) return;
    console.warn('Football data failed.', error);
    for (const part of stale) part.replaceChildren();
    host.removeAttribute('aria-busy');
    host.replaceChildren(state('This part did not load', 'Check your connection and try again.', h('button', { type: 'button', class: 'fc-go', onclick: () => attempt(host, run, ...stale) }, 'Try again'), true));
  }
}
/** Ways on: [[address, name, one fact]]. */
export const ways = (list) => h('ul', { class: 'fc-ways' }, list.map(([href, name, fact]) => h('li', null, a(href, [h('strong', null, name), h('span', null, fact)]))));

/** Columns: { label, get(row), num?, title?, wide?, sort?(row) }. */
export function table(caption, columns, rows, { rowProps } = {}) {
  let list = rows;
  let active = null;
  let direction = -1;
  const body = h('tbody');
  const paint = () => body.replaceChildren(...list.map((row, index) => h('tr', rowProps?.(row, index), columns.map((column, position) => h(position === (columns.rowHeader ?? 0) ? 'th' : 'td', {
    scope: position === (columns.rowHeader ?? 0) ? 'row' : null, class: [column.num && 'n', column.wide && 'w', column.class].filter(Boolean).join(' ') || null,
  }, column.get(row, index))))));
  const heads = columns.map((column) => {
    const cell = h('th', { scope: 'col', class: [column.num && 'n', column.wide && 'w', column.class].filter(Boolean).join(' ') || null, title: column.title });
    if (!column.sort) { cell.append(column.label); return cell; }
    cell.append(h('button', {
      type: 'button', class: 'fc-sort', onclick: () => {
        direction = active === column ? -direction : -1;
        active = column;
        heads.forEach((other) => other.removeAttribute('aria-sort'));
        cell.setAttribute('aria-sort', direction < 0 ? 'descending' : 'ascending');
        const key = (row) => column.sort(row) ?? -Infinity;
        list = [...rows].sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0) * direction);
        paint();
      },
    }, column.label));
    return cell;
  });
  paint();
  return h('div', { class: 'fc-scroll', tabindex: '0', role: 'region', 'aria-label': caption }, h('table', { class: 'fc-table' }, h('caption', { class: 'fc-hidden' }, caption), h('thead', null, h('tr', null, heads)), body));
}

export function select(label, options, value, onchange) {
  const control = h('select', { onchange: () => onchange(control.value) }, options.map(([key, text, group]) => h('option', { value: key, 'data-group': group }, text)));
  control.value = value;
  return h('label', { class: 'fc-field' }, h('span', null, label), control);
}

/** One-of-many switch. Options: [key, text]. */
export function choice(label, options, value, onchange) {
  const group = h('div', { class: 'fc-choice', role: 'group', 'aria-label': label }, options.map(([key, text]) => h('button', {
    type: 'button', 'aria-pressed': String(key === value), 'data-key': key, onclick: () => {
      for (const button of group.children) button.setAttribute('aria-pressed', String(button.dataset.key === String(key)));
      onchange(key);
    },
  }, text)));
  return group;
}

export const tabs = (label, items, current) => h('nav', { class: 'fc-tabs', 'aria-label': label }, items.map(([href, text, key]) => a(href, text, { 'aria-current': key === current ? 'page' : null })));

/** Up to `max` toggles, each keeping its own colour slot while it stays on. */
export function chips(label, options, chosen, max, onchange) {
  const slots = Array.from({ length: max }, (_, index) => chosen[index] ?? null);
  const group = h('div', { class: 'fc-chips', role: 'group', 'aria-label': label });
  const paint = () => {
    const full = slots.every((slot) => slot !== null);
    group.replaceChildren(...options.map(([key, text]) => {
      const slot = slots.indexOf(key);
      return h('button', {
        type: 'button', class: slot >= 0 ? `fc-chip s${slot + 1}` : 'fc-chip', 'aria-pressed': String(slot >= 0), disabled: slot < 0 && full, onclick: () => {
          if (slot >= 0) slots[slot] = null; else slots[slots.indexOf(null)] = key;
          paint();
          [...group.children].find((button) => button.textContent === text)?.focus();
          onchange(slots.map((item, index) => [item, index]).filter(([item]) => item !== null));
        },
      }, text);
    }));
  };
  paint();
  return h('div', null, group, h('p', { class: 'fc-note' }, `Choose up to ${max}.`));
}

export function formDots(results) {
  const words = { W: 'won', D: 'drew', L: 'lost' };
  return h('span', { class: 'fc-form', role: 'img', 'aria-label': results.map((r) => words[r]).join(', ') || 'no matches' }, results.map((r) => h('i', { class: `f${r}`, 'aria-hidden': 'true' }, r)));
}

/** Home / draw / away (or won / drawn / lost) split as one bar with printed shares. */
export function splitBar(parts) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  if (!total) return null;
  return h('div', { class: 'fc-split' },
    h('div', { class: 'fc-split-bar', role: 'img', 'aria-label': parts.map((part) => `${part.label} ${percent(part.value / total)}`).join(', ') }, parts.filter((part) => part.value > 0).map((part) => h('span', { class: `p-${part.tone}`, vars: { 'flex-grow': String(part.value) }, title: `${part.label}: ${num(part.value)} (${percent(part.value / total, 1)})` }, part.value / total > 0.12 ? percent(part.value / total) : ''))),
    h('ul', { class: 'fc-legend' }, parts.map((part) => h('li', null, h('i', { class: `p-${part.tone}` }), `${part.label} `, h('b', null, num(part.value))))));
}

export const leagueOptions = (index) => index.leagues.map((league) => [league.id, `${index.countries[league.country]} · ${league.name}`]);
export { seasonLabel };
