// Searchable club (and league) combobox following the ARIA list-autocomplete pattern.
import { fold } from './core.js';
import { loadClubs, loadIndex } from './data.js';
import { h } from './dom.js';

let serial = 0;

export function picker({ label, placeholder, leagues = false, hideLabel = false, exclude = () => [], onpick }) {
  serial += 1;
  const id = `fc-pick-${serial}`;
  let options = [];
  let active = -1;
  let source = null;
  const list = h('ul', { id: `${id}-list`, role: 'listbox', class: 'fc-options', hidden: true, 'aria-label': label });
  const input = h('input', { id, type: 'search', role: 'combobox', autocomplete: 'off', spellcheck: 'false', placeholder, 'aria-expanded': 'false', 'aria-controls': `${id}-list`, 'aria-autocomplete': 'list' });

  const prepare = () => (source ??= Promise.all([loadClubs(), loadIndex()]).then(([clubs, index]) => [
    ...(leagues ? index.leagues.map((league) => ({ kind: 'league', key: league.id, name: league.name, detail: index.countries[league.country], text: ` ${fold(`${league.name} ${index.countries[league.country]} ${league.id}`)}`, weight: 0 })) : []),
    ...clubs.map(([slug, name, country, rating, division, , other]) => ({ kind: 'club', key: slug, name, detail: index.countries[country], text: ` ${fold(`${name} ${other ?? ''}`)}`, weight: (rating ?? 0) + (division ? 1 : 0) })),
  ]).catch((error) => { source = null; throw error; }));

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const mark = (next) => {
    active = next;
    [...list.children].forEach((node, index) => node.setAttribute('aria-selected', String(index === active)));
    if (active >= 0) { input.setAttribute('aria-activedescendant', `${id}-${active}`); list.children[active].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const pick = (option) => { if (!option) return; input.value = ''; close(); onpick(option); };
  const search = async () => {
    const query = fold(input.value);
    if (!query) { close(); return; }
    let all;
    try { all = await prepare(); } catch { list.replaceChildren(h('li', { class: 'none' }, 'The club list did not load. Type again to retry.')); list.hidden = false; return; }
    if (query !== fold(input.value)) return;
    const banned = new Set(exclude());
    const words = query.split(' ');
    options = all.filter((item) => !banned.has(item.key) && words.every((word) => item.text.includes(` ${word}`) || (word.length > 3 && item.text.includes(word))))
      .sort((p, q) => Number(q.text.startsWith(` ${query}`)) - Number(p.text.startsWith(` ${query}`)) || Number(q.kind === 'league') - Number(p.kind === 'league') || q.weight - p.weight || p.name.localeCompare(q.name)).slice(0, 12);
    list.replaceChildren(...(options.length ? options.map((option, index) => h('li', { id: `${id}-${index}`, role: 'option', 'aria-selected': 'false', onpointerdown: (event) => event.preventDefault(), onclick: () => pick(option) }, h('b', null, option.name), h('span', null, option.detail))) : [h('li', { class: 'none', role: 'option', 'aria-disabled': 'true', 'aria-selected': 'false' }, `No club matches “${input.value}”. Check the spelling.`)]));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    mark(options.length ? 0 : -1);
  };
  input.addEventListener('focus', () => { prepare().catch(() => {}); });
  input.addEventListener('input', search);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { if (!list.hidden) event.preventDefault(); close(); } else if (event.key === 'Enter') { event.preventDefault(); pick(options[active]); } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && options.length && !list.hidden) {
      event.preventDefault();
      mark((active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    }
  });
  return h('div', { class: 'fc-pick', role: 'search' }, h('label', { for: id, class: hideLabel ? 'fc-hidden' : null }, label), input, list);
}
