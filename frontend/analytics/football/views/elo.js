import { snapToIso } from '../core.js';
import { levelAt, load, loadClub, loadElo, loadIndex, loadScale } from '../data.js';
import { a, ask, attempt, chips, clubLink, empty, h, num, opening, section, signed, snapDate, table, tabs, word } from '../dom.js';
import { barList, gapChart, lineChart, rangeChart, snapTicks } from '../charts.js';
import { countriesLead, historyLead, moversLead, names, ratingsLead } from '../headlines.js';
import { eloChart, eloSeries } from './club.js';

const TABS = [['ranking', 'Ranking'], ['movers', 'Movers'], ['countries', 'Countries'], ['history', 'All-time']];
export const START_COUNTRIES = ['ENG', 'ESP', 'GER', 'TUR'];
const EUROPE = 'EUROPE';

export async function elo(wantedTab, wantedScope) {
  const index = await loadIndex();
  const tab = TABS.some(([key]) => key === wantedTab) ? wantedTab : 'ranking';
  return {
    title: 'Elo ratings',
    nodes: [tabs('Rating pages', TABS.map(([key, text]) => [`#/elo/${key}`, text, key]), tab), await { ranking, movers, countries, history }[tab](index, wantedScope)],
  };
}

const METHOD = () => h('p', { class: 'fc-note' }, 'Our own Elo ratings, computed from league results only. 1,500 is the average club in a country’s top division. A lead of 200 points means an expected score of about 76%, counting a draw as half. ', a('#/data', 'How we rate clubs'), '.');
const value = (file, row, snap) => file.rows[row][file.snaps.indexOf(snap)] ?? null;
const divisionAt = (file, row, snap) => file.clubs[row][3].findLast(([position]) => position <= file.snaps.indexOf(snap))?.[1];
const sortedCountries = (index, codes) => codes.toSorted((p, q) => index.countries[p].localeCompare(index.countries[q]));
const estimate = () => h('p', { class: 'fc-note' }, 'Places across countries are estimates. League matches cannot compare two countries, so we move each country by its record in European cup matches since 2011. That step is uncertain by tens of points. Here 1,500 is the average club of the top divisions of England, France, Germany, Italy and Spain. Only top divisions of countries with enough cup matches are listed.');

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
  const [scale, records] = await Promise.all([loadScale(), load('elo/history')]);
  const last = Number(index.through.slice(0, 4));
  let year = String(last);
  let snap = index.lastSnap;
  let scope = EUROPE;
  let limit = 50;
  const lead = h('div');
  const host = h('div', { class: 'fc-card' });
  const picks = h('span');
  const firstYear = () => (scope === EUROPE ? Number(snapToIso(scale.from).slice(0, 4)) : 2000);
  const leagueName = (id) => index.leagues.find((league) => league.id === id).name;
  let turn = 0;
  const draw = async () => {
    const mine = ++turn;
    host.setAttribute('aria-busy', 'true');
    const file = await loadElo(year);
    const before = snap - 24 >= (scope === EUROPE ? scale.from : 0) ? await loadElo(Number(snapToIso(snap - 24).slice(0, 4))) : null;
    const rows = rankedOn(index, file, scale, snap, scope);
    const top = scope === EUROPE ? [] : await Promise.all(rows.slice(0, 4).map((item) => loadClub(item.slug)));
    if (mine !== turn) return;
    const old = new Map(before ? rankedOn(index, before, scale, snap - 24, scope).map((item) => [item.slug, item.elo]) : []);
    const change = (item) => (old.has(item.slug) ? Math.round(item.elo) - Math.round(old.get(item.slug)) : null);
    const story = ratingsLead({ rows: rows.map((item) => ({ name: item.name, value: Math.round(item.elo) })), place: scope === EUROPE ? 'Europe' : index.countries[scope], date: snapDate(snap), latest: snap === index.lastSnap, estimated: scope === EUROPE });
    const chart = !rows.length ? null : scope === EUROPE ? gapChart({ label: `The top ${Math.min(15, rows.length)} clubs placed at their estimated ratings on ${snapDate(snap)}`, rows: rows.slice(0, 15).map((item, position) => ({ label: item.name, value: Math.round(item.elo), slot: position < 2 ? position : undefined })), text: num })
      : eloChart(`Ratings of the top four in ${index.countries[scope]}`, top.map((club) => ({ name: club.name, points: eloSeries(club) })), { height: (width) => (width > 700 ? 440 : 320) });
    const more = rows.length > limit && h('button', { type: 'button', class: 'fc-button', onclick: () => { limit += 100; attempt(host, draw, lead); } }, `Show more of ${num(rows.length)} clubs`);
    lead.replaceChildren(opening({ ...story, chart, after: scope === EUROPE ? estimate() : METHOD() }));
    host.replaceChildren(...[h('h2', null, `Ranking on ${snapDate(snap)}`), rows.length ? table(`Elo ranking on ${snapDate(snap)}`, [
      { label: '#', num: true, class: 'rank', get: (item) => item.rank }, { label: 'Club', get: (item) => clubLink(item.slug, item.name) }, { label: scope === EUROPE ? 'Country' : 'League', wide: true, get: (item) => (scope === EUROPE ? index.countries[item.nation] : leagueName(item.division)) }, { label: 'Elo', num: true, class: 'strong', get: (item) => num(Math.round(item.elo)) }, { label: '1 year', title: 'Change in one year', num: true, get: (item) => signed(change(item)) },
    ], rows.slice(0, limit)) : empty('No club has a rating on this date'), more].filter(Boolean));
    host.removeAttribute('aria-busy');
  };
  const paint = async () => {
    const years = Array.from({ length: last - firstYear() + 1 }, (_, step) => String(last - step));
    if (!years.includes(year)) year = years.at(-1);
    const file = await loadElo(year);
    const snaps = file.snaps.filter((item) => scope !== EUROPE || item >= scale.from);
    if (!snaps.includes(snap)) snap = snaps.at(-1);
    const dayOf = (key) => snapDate(Number(key)).replace(/ \d+$/, '');
    picks.replaceChildren(word('Day', snaps.toReversed().map((item) => [String(item), snapDate(item)]), String(snap), (key) => { snap = Number(key); attempt(host, draw, lead); }, dayOf), ' ', word('Year', years.map((key) => [key, key]), year, (key) => { year = key; snap = -1; attempt(host, paint, lead); }));
    await draw();
  };
  await paint();
  const nations = sortedCountries(index, Object.keys(records.countries));
  return [ask('Ranking and date', 'The strongest clubs in ', word('Ranking', [[EUROPE, 'Europe (our estimate)'], ...nations.map((key) => [key, index.countries[key]])], scope, (key) => { scope = key; limit = 50; attempt(host, paint, lead); }, (key, name) => (key === EUROPE ? 'Europe' : name)), ' on ', picks), lead, host];
}

async function movers(index) {
  const last = Number(index.through.slice(0, 4));
  const spans = Array.from({ length: last - 2000 }, (_, step) => String(last - step));
  const lead = h('div');
  const host = h('div', { class: 'fc-two' });
  let turn = 0;
  const draw = async (key) => {
    const mine = ++turn;
    const year = Number(key);
    const [before, after] = await Promise.all([loadElo(year - 1), loadElo(year)]);
    if (mine !== turn) return;
    const start = Math.max((year - 1 - 2000) * 24, 0);
    const end = after.snaps.includes(start + 24) ? start + 24 : after.snaps.at(-1);
    const old = new Map(before.clubs.map(([slug], row) => [slug, value(before, row, start)]));
    const rows = after.clubs.map(([slug, name, nation], row) => ({ slug, name, nation, now: value(after, row, end), then: old.get(slug) ?? null })).filter((item) => item.now !== null && item.then !== null).map((item) => ({ ...item, move: Math.round(item.now) - Math.round(item.then) }));
    const rises = rows.toSorted((p, q) => q.move - p.move);
    const falls = rows.toSorted((p, q) => p.move - q.move);
    const list = (title, sorted) => section(title, null, table(title, [{ label: 'Club', get: (item) => clubLink(item.slug, item.name) }, { label: 'From', num: true, get: (item) => num(Math.round(item.then)) }, { label: 'To', num: true, get: (item) => num(Math.round(item.now)) }, { label: 'Change', num: true, class: 'strong', get: (item) => signed(item.move) }], sorted.slice(0, 15)));
    const bars = (sorted) => sorted.slice(0, 6).map((item) => ({ label: item.name, value: item.move, href: `#/club/${item.slug}`, hot: item.move > 0 }));
    lead.replaceChildren(opening({ title: moversLead({ rises, falls }), say: [`From ${snapDate(start)} to ${snapDate(end)}, among ${num(rows.length)} clubs rated on both dates. Each rating is measured inside the club’s own country. The six biggest rises are in red, the six biggest falls below them.`], chart: barList({ rows: [...bars(rises), ...bars(falls).reverse()], text: signed }) }));
    host.replaceChildren(list('Biggest rises', rises), list('Biggest falls', falls));
  };
  await draw(spans[0]);
  return [ask('Period', 'Who moved between ', word('Year', spans.map((key) => [key, `${Number(key) - 1} and ${key}`]), spans[0], (key) => attempt(host, () => draw(key), lead)), '?'), lead, host];
}

async function countries(index) {
  const scale = await loadScale();
  const codes = sortedCountries(index, Object.keys(scale.countries));
  const latest = codes.map((key) => [key, scale.countries[key].at(-1)]).filter(([, item]) => item?.[3]).sort((p, q) => q[1][0] - p[1][0]);
  const host = h('div');
  const points = (key) => scale.countries[key].flatMap((item, offset) => ((scale.from + offset) % 6 && offset !== scale.countries[key].length - 1 ? [] : [[scale.from + offset, item?.[3] ? 1500 + item[0] : null]]));
  const draw = (chosen) => host.replaceChildren(lineChart({ label: 'Estimated level of the average top-division club', series: chosen.map(([key, slot]) => ({ name: index.countries[key], slot, points: points(key) })), xText: (x, short) => (short ? String(2000 + Math.floor((x + 12) / 24)) : snapDate(x)), yText: (y) => num(Math.round(y)), xTicks: snapTicks, height: (width) => (width > 700 ? 380 : 280) }));
  draw(START_COUNTRIES.map((key, slot) => [key, slot]));
  const rows = latest.map(([key, [level, error]]) => ({ name: index.countries[key], level, error }));
  return [
    opening({ title: countriesLead(rows), say: [`The average club of each top division on ${snapDate(index.lastSnap)}, estimated from European cup matches between the countries. Each line holds the true level about 19 times in 20, so countries whose lines overlap can be in either order.`],
      chart: rangeChart({ label: `Estimated level of each country’s average top-division club. The table below holds the numbers`, rows: rows.map((row, position) => ({ label: row.name, value: 1500 + row.level, low: 1500 + row.level - 1.96 * row.error, high: 1500 + row.level + 1.96 * row.error, slot: position ? undefined : 0 })), text: num }) }),
    section('How the countries moved', '1,500 is the average of the top divisions of England, France, Germany, Italy and Spain.', chips('Countries', codes.map((key) => [key, index.countries[key]]), START_COUNTRIES, 4, draw), host),
    section('The numbers', null, table('Country levels', [{ label: 'Country', get: ([key]) => index.countries[key] }, { label: 'Level', num: true, class: 'strong', get: ([, item]) => num(1500 + item[0]) }, { label: 'Range', num: true, get: ([, item]) => `${num(Math.round(1500 + item[0] - 1.96 * item[1]))}–${num(Math.round(1500 + item[0] + 1.96 * item[1]))}` }, { label: 'Cup matches', title: 'Between countries, in the last five years', num: true, get: ([, item]) => num(item[2]) }], latest),
      h('p', { class: 'fc-note' }, 'The cup matches come from the Champions League since 2011–12, and from the Europa League and Conference League since 2020–21 and 2021–22.')),
  ];
}

async function history(index, wantedScope) {
  const file = await load('elo/history');
  const scope = file.countries[wantedScope] ? wantedScope : EUROPE;
  const book = scope === EUROPE ? file.europe : file.countries[scope];
  const snaps = book.leaders.reduce((sum, row) => sum + row[3], 0);
  const control = ask('Records for', 'The best ever in ', word('Records for', [[EUROPE, 'Europe (our estimate)'], ...sortedCountries(index, Object.keys(file.countries)).map((key) => [key, index.countries[key]])], scope, (key) => { location.hash = `#/elo/history/${key}`; }, (key, name) => (key === EUROPE ? 'Europe' : name)));
  if (!book.leaders.length) return [control, opening({ title: historyLead({ leaders: [], total: 0 }), say: ['No club has a rating here yet.'] })];
  const [peak] = book.peaks;
  return [
    control,
    opening({ title: historyLead({ leaders: book.leaders.map(([, name, , dates]) => ({ name, dates })), total: snaps, estimated: scope === EUROPE }), say: [`The 1st and 15th of every month count as one date each, up to ${snapDate(file.lastSnap)}. The highest rating of all is ${num(peak[3])}, by ${names(book.peaks.filter((row) => row[3] === peak[3]).map((row) => row[1]))}, first reached on ${snapDate(peak[4])}.`],
      chart: barList({ rows: book.leaders.slice(0, 12).map(([slug, name, , n]) => ({ label: name, value: n, href: `#/club/${slug}` })), text: num }), after: scope === EUROPE ? estimate() : h('p', { class: 'fc-note' }, 'A rating says how far a club stood above the average of its own top division at the time.') }),
    h('div', { class: 'fc-two' },
      section('Highest rating each club reached', null, table('Highest ratings', [{ label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Club', get: ([slug, name]) => clubLink(slug, name) }, { label: 'Elo', num: true, class: 'strong', get: (row) => num(row[3]) }, { label: 'Date', get: (row) => snapDate(row[4]) }], book.peaks)),
      section('Top three, year by year', `On 1 July each year, and on ${snapDate(file.lastSnap)}.`, table('Top three by year', [{ label: 'Year', class: 'nowrap', get: ([snap]) => (snap === file.lastSnap ? snapDate(snap) : snapToIso(snap).slice(0, 4)) }, ...[0, 1, 2].map((place) => ({ label: `#${place + 1}`, get: ([, list]) => (list[place] ? a(`#/club/${list[place][0]}`, list[place][1], { class: 'fc-club' }) : '–') }))], book.yearly.toReversed()))),
  ];
}
