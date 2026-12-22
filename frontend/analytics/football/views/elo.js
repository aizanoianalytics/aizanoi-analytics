import { snapToIso } from '../core.js';
import { levelAt, load, loadClub, loadElo, loadIndex, loadScale } from '../data.js';
import { a, chips, clubLink, h, num, section, select, signed, snapDate, table, tabs, tile } from '../dom.js';
import { barList, lineChart, snapTicks } from '../charts.js';
import { eloChart, eloSeries } from './club.js';

const TABS = [['ranking', 'Ranking'], ['movers', 'Movers'], ['countries', 'Countries'], ['history', 'All-time']];
export const START_COUNTRIES = ['ENG', 'ESP', 'GER', 'TUR'];
const EUROPE = 'EUROPE';

export async function elo(wantedTab, wantedScope) {
  const index = await loadIndex();
  const tab = TABS.some(([key]) => key === wantedTab) ? wantedTab : 'ranking';
  return {
    title: 'Elo ratings',
    nodes: [
      h('header', { class: 'fc-head' }, h('h1', null, 'Elo ratings'), h('p', { class: 'fc-sub' }, 'Our own ratings, computed from league results only. 1,500 is the average club in a country’s top division, and a 200-point lead means an expected score of about 76%, counting a draw as half.')),
      tabs('Elo pages', TABS.map(([key, text]) => [`#/elo/${key}`, text, key]), tab),
      await { ranking, movers, countries, history }[tab](index, wantedScope),
    ],
  };
}

const value = (file, row, snap) => file.rows[row][file.snaps.indexOf(snap)] ?? null;
const divisionAt = (file, row, snap) => file.clubs[row][3].findLast(([position]) => position <= file.snaps.indexOf(snap))?.[1];
const sortedCountries = (index, codes) => codes.toSorted((p, q) => index.countries[p].localeCompare(index.countries[q]));
const estimate = () => h('p', { class: 'fc-note' }, 'Places across countries are estimates. League matches cannot compare two countries, so we move each country by its record in European cup matches since 2011. That step is uncertain by tens of points. Here 1,500 is the average club of the top divisions of England, France, Germany, Italy and Spain. Only top divisions of countries with enough cup matches are listed. ', a('#/data', 'How we rate clubs'), '.');

/** Rows of one yearly file on one date, ranked inside a country or on the European scale. */
function rankedOn(index, file, scale, snap, scope) {
  const tier = (id) => index.leagues.find((league) => league.id === id).tier;
  return file.clubs.flatMap(([slug, name, nation], row) => {
    const own = value(file, row, snap);
    if (own === null || (scope !== EUROPE && nation !== scope)) return [];
    const division = divisionAt(file, row, snap);
    const level = scope === EUROPE ? levelAt(scale, nation, snap) : 0;
    return level === null || (scope === EUROPE && tier(division) !== 1) ? [] : [{ slug, name, nation, division, elo: own + level }];
  }).sort((p, q) => q.elo - p.elo).map((item, position) => ({ ...item, rank: position + 1 }));
}

async function ranking(index) {
  const [scale, history_] = await Promise.all([loadScale(), load('elo/history')]);
  const last = Number(index.through.slice(0, 4));
  let year = String(last);
  let snap = index.lastSnap;
  let scope = EUROPE;
  let limit = 50;
  const host = h('div');
  const picks = h('span', { class: 'fc-bar' });
  const firstYear = () => (scope === EUROPE ? Number(snapToIso(scale.from).slice(0, 4)) : 2000);
  const leagueName = (id) => index.leagues.find((league) => league.id === id).name;
  let turn = 0;
  const draw = async () => {
    const mine = ++turn;
    host.setAttribute('aria-busy', 'true');
    const file = await loadElo(year);
    const before = snap - 24 >= (scope === EUROPE ? scale.from : 0) ? await loadElo(Number(snapToIso(snap - 24).slice(0, 4))) : null;
    if (mine !== turn) return;
    const old = new Map(before ? rankedOn(index, before, scale, snap - 24, scope).map((item) => [item.slug, item.elo]) : []);
    const rows = rankedOn(index, file, scale, snap, scope);
    const change = (item) => (old.has(item.slug) ? Math.round(item.elo) - Math.round(old.get(item.slug)) : null);
    const chart = h('div');
    const more = rows.length > limit && h('button', { type: 'button', class: 'fc-button', onclick: () => { limit += 100; draw(); } }, `Show more of ${num(rows.length)} clubs`);
    host.replaceChildren(...[scope === EUROPE && estimate(), rows.length ? table(`Elo ranking on ${snapDate(snap)}`, [
      { label: '#', num: true, class: 'rank', get: (item) => item.rank }, { label: 'Club', get: (item) => clubLink(item.slug, item.name) }, { label: scope === EUROPE ? 'Country' : 'League', wide: true, get: (item) => (scope === EUROPE ? index.countries[item.nation] : leagueName(item.division)) }, { label: 'Elo', num: true, class: 'strong', get: (item) => num(Math.round(item.elo)) }, { label: '1 year', title: 'Change in one year', num: true, get: (item) => signed(change(item)) },
    ], rows.slice(0, limit)) : h('p', { class: 'fc-empty' }, 'No club has a rating on this date.'), more, chart].filter(Boolean));
    host.removeAttribute('aria-busy');
    if (scope === EUROPE) return;
    const top = await Promise.all(rows.slice(0, 4).map((item) => loadClub(item.slug)));
    if (mine === turn && top.length) chart.replaceChildren(eloChart('The top four on this date, over the years', top.map((club) => ({ name: club.name, points: eloSeries(club) }))));
  };
  const paint = async () => {
    const years = Array.from({ length: last - firstYear() + 1 }, (_, step) => String(last - step));
    if (!years.includes(year)) year = years.at(-1);
    const file = await loadElo(year);
    const snaps = file.snaps.filter((item) => scope !== EUROPE || item >= scale.from);
    if (!snaps.includes(snap)) snap = snaps.at(-1);
    picks.replaceChildren(select('Year', years.map((key) => [key, key]), year, (key) => { year = key; snap = -1; paint(); }), select('Date', snaps.toReversed().map((item) => [String(item), snapDate(item)]), String(snap), (key) => { snap = Number(key); draw(); }));
    await draw();
  };
  await paint();
  const nations = sortedCountries(index, Object.keys(history_.countries));
  return section(null, null, h('div', { class: 'fc-bar' }, select('Ranking', [[EUROPE, 'Europe, estimated'], ...nations.map((key) => [key, index.countries[key]])], scope, (key) => { scope = key; limit = 50; paint(); }), picks), host);
}

async function movers(index) {
  const last = Number(index.through.slice(0, 4));
  const spans = Array.from({ length: last - 2000 }, (_, step) => String(last - step));
  const host = h('div', { class: 'fc-two' });
  const note = h('div');
  const draw = async (key) => {
    const year = Number(key);
    const [before, after] = await Promise.all([loadElo(year - 1), loadElo(year)]);
    const from = (year - 1 - 2000) * 24;
    const start = Math.max(from, 0);
    const end = after.snaps.includes(start + 24) ? start + 24 : after.snaps.at(-1);
    const old = new Map(before.clubs.map(([slug], row) => [slug, value(before, row, start)]));
    const rows = after.clubs.map(([slug, name, nation], row) => ({ slug, name, nation, now: value(after, row, end), then: old.get(slug) ?? null })).filter((item) => item.now !== null && item.then !== null).map((item) => ({ ...item, move: Math.round(item.now) - Math.round(item.then) }));
    const list = (title, sorted) => section(title, null, table(title, [{ label: 'Club', get: (item) => clubLink(item.slug, item.name) }, { label: 'From', num: true, get: (item) => num(Math.round(item.then)) }, { label: 'To', num: true, get: (item) => num(Math.round(item.now)) }, { label: 'Change', num: true, class: 'strong', get: (item) => signed(item.move) }], sorted.slice(0, 15)));
    host.replaceChildren(list('Biggest rises', rows.toSorted((p, q) => q.move - p.move)), list('Biggest falls', rows.toSorted((p, q) => p.move - q.move)));
    note.replaceChildren(...[h('p', { class: 'fc-note' }, `From ${snapDate(start)} to ${snapDate(end)}. Each rating is measured inside the club’s own country.`)].filter(Boolean));
  };
  await draw(spans[0]);
  return [h('div', { class: 'fc-bar' }, select('Year', spans.map((key) => [key, `${Number(key) - 1} to ${key}`]), spans[0], draw)), note, host];
}

async function countries(index) {
  const scale = await loadScale();
  const names = sortedCountries(index, Object.keys(scale.countries));
  const latest = names.map((key) => [key, scale.countries[key].at(-1)]).filter(([, item]) => item?.[3]).sort((p, q) => q[1][0] - p[1][0]);
  const host = h('div');
  const points = (key) => scale.countries[key].flatMap((item, offset) => ((scale.from + offset) % 6 && offset !== scale.countries[key].length - 1 ? [] : [[scale.from + offset, item?.[3] ? 1500 + item[0] : null]]));
  const draw = (chosen) => host.replaceChildren(lineChart({ title: 'Estimated level of the average top-division club', series: chosen.map(([key, slot]) => ({ name: index.countries[key], slot, points: points(key) })), xText: (x, short) => (short ? String(2000 + Math.floor((x + 12) / 24)) : snapDate(x)), yText: (y) => num(Math.round(y)), xTicks: snapTicks }));
  draw(START_COUNTRIES.map((key, slot) => [key, slot]));
  const low = Math.floor((Math.min(...latest.map(([, [level]]) => level)) + 1500) / 100) * 100 - 100;
  return [
    section('Country strength', 'How strong the average club of each top division is, estimated from European cup matches between the countries. 1,500 is the average of the top divisions of England, France, Germany, Italy and Spain.', chips('Countries', names.map((key) => [key, index.countries[key]]), START_COUNTRIES, 4, draw), host),
    section(`Countries on ${snapDate(index.lastSnap)}`, 'The range holds the true level about 19 times in 20, so countries whose ranges overlap can be in either order.', barList({ title: null, rows: latest.map(([key, [level]]) => ({ label: index.countries[key], value: level + 1500 - low })), text: (v) => num(v + low) }),
      table('Country levels', [{ label: 'Country', get: ([key]) => index.countries[key] }, { label: 'Level', num: true, class: 'strong', get: ([, item]) => num(1500 + item[0]) }, { label: 'Range', num: true, get: ([, item]) => `${num(Math.round(1500 + item[0] - 1.96 * item[1]))}–${num(Math.round(1500 + item[0] + 1.96 * item[1]))}` }, { label: 'Cup matches', title: 'Between countries, in the last five years', num: true, get: ([, item]) => num(item[2]) }], latest),
      h('p', { class: 'fc-note' }, `Bars start at ${num(low)} points. The cup matches come from the Champions League since 2011–12, and from the Europa League and Conference League since 2020–21 and 2021–22.`)),
  ];
}

async function history(index, wantedScope) {
  const file = await load('elo/history');
  const scope = file.countries[wantedScope] ? wantedScope : EUROPE;
  const book = scope === EUROPE ? file.europe : file.countries[scope];
  const snaps = book.leaders.reduce((sum, row) => sum + row[3], 0);
  const bar = h('div', { class: 'fc-bar' }, select('Records for', [[EUROPE, 'Europe, estimated'], ...sortedCountries(index, Object.keys(file.countries)).map((key) => [key, index.countries[key]])], scope, (key) => { location.hash = `#/elo/history/${key}`; }));
  if (!book.leaders.length) return [bar, h('p', { class: 'fc-empty' }, 'There are too few seasons for records.')];
  return [
    bar, scope === EUROPE ? estimate() : h('p', { class: 'fc-note' }, 'A rating says how far a club stood above the average of its own top division at the time.'),
    h('div', { class: 'fc-tiles' }, tile('Highest rating', num(book.peaks[0][3]), `${book.peaks[0][1]}, ${snapDate(book.peaks[0][4])}`), tile('Longest at number one', book.leaders[0][1], `top on ${num(book.leaders[0][3])} of ${num(snaps)} half-monthly dates`)),
    h('div', { class: 'fc-two' },
      section('Time at number one', 'Half-monthly dates on which each club had the highest rating.', barList({ rows: book.leaders.slice(0, 12).map(([slug, name, , n]) => ({ label: name, value: n, href: `#/club/${slug}` })), text: num })),
      section('Highest rating each club reached', null, table('Highest ratings', [{ label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Club', get: ([slug, name]) => clubLink(slug, name) }, { label: 'Elo', num: true, class: 'strong', get: (row) => num(row[3]) }, { label: 'Date', get: (row) => snapDate(row[4]) }], book.peaks))),
    section('Top five, year by year', `On 1 July each year, and on ${snapDate(file.lastSnap)}.`, table('Top five by year', [{ label: 'Date', get: ([snap]) => snapDate(snap) }, ...[0, 1, 2, 3, 4].map((place) => ({ label: `#${place + 1}`, get: ([, list]) => (list[place] ? [a(`#/club/${list[place][0]}`, list[place][1], { class: 'fc-club' }), h('small', null, ` ${num(list[place][3])}`)] : '–') }))], book.yearly.toReversed())),
  ];
}
