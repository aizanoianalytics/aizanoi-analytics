import { snapToIso } from '../core.js';
import { load, loadClub, loadElo, loadIndex } from '../data.js';
import { a, chips, clubLink, h, isoDate, num, section, select, signed, snapDate, table, tabs, tile } from '../dom.js';
import { barList, lineChart, snapTicks } from '../charts.js';
import { eloChart, eloSeries } from './club.js';

const TABS = [['ranking', 'Ranking'], ['movers', 'Movers'], ['countries', 'Countries'], ['history', 'All-time']];
export const START_COUNTRIES = ['ENG', 'ESP', 'GER', 'TUR'];

export async function elo(wantedTab) {
  const index = await loadIndex();
  const tab = TABS.some(([key]) => key === wantedTab) ? wantedTab : 'ranking';
  return {
    title: 'Elo ratings',
    nodes: [
      h('header', { class: 'fc-head' }, h('h1', null, 'Elo ratings'), h('p', { class: 'fc-sub' }, 'One number for a club’s strength, updated after every match. A 200-point lead means an expected score of about 76%, counting a draw as half.')),
      tabs('Elo pages', TABS.map(([key, text]) => [`#/elo/${key}`, text, key]), tab),
      await { ranking, movers, countries, history }[tab](index),
    ],
  };
}

const value = (file, row, snap) => file.rows[row][file.snaps.indexOf(snap)] ?? null;
const provisional = (index, snap) => (snap > index.lastOriginal ? h('p', { class: 'fc-note' }, `Ratings after ${snapDate(index.lastOriginal)} are the dataset author’s continuation from league results only. They miss European matches, and only clubs still playing in the 22 current leagues are listed.`) : null);

async function ranking(index) {
  const years = Array.from({ length: Number(index.through.slice(0, 4)) - 1999 }, (_, step) => String(2000 + step)).reverse();
  let year = years[0];
  let snap = index.lastSnap;
  let country = '';
  let limit = 50;
  const host = h('div');
  const dates = h('span');
  const paintDates = (file) => dates.replaceChildren(select('Date', file.snaps.toReversed().map((item) => [String(item), snapDate(item)]), String(snap), (key) => { snap = Number(key); draw(); }));
  let turn = 0;
  const draw = async () => {
    const mine = ++turn;
    host.setAttribute('aria-busy', 'true');
    const file = await loadElo(year);
    const earlier = snap - 24 >= 0 ? await loadElo(Number(snapToIso(snap - 24).slice(0, 4))) : null;
    if (mine !== turn) return;
    const old = new Map(earlier?.clubs.map(([slug], row) => [slug, value(earlier, row, snap - 24)]) ?? []);
    const all = file.clubs.map(([slug, name, nation], row) => ({ slug, name, nation, elo: value(file, row, snap) })).filter((item) => item.elo !== null).sort((p, q) => q.elo - p.elo).map((item, position) => ({ ...item, rank: position + 1 }));
    const rows = all.filter((item) => !country || item.nation === country);
    const change = (item) => (old.get(item.slug) == null ? null : Math.round(item.elo) - Math.round(old.get(item.slug)));
    const chart = h('div');
    const more = rows.length > limit && h('button', { type: 'button', class: 'fc-button', onclick: () => { limit += 100; draw(); } }, `Show more of ${num(rows.length)} clubs`);
    host.replaceChildren(...[provisional(index, snap), table(`Elo ranking on ${snapDate(snap)}`, [
      { label: '#', num: true, class: 'rank', get: (item) => item.rank }, { label: 'Club', get: (item) => clubLink(item.slug, item.name) }, { label: 'Country', wide: true, get: (item) => index.countries[item.nation] }, { label: 'Elo', num: true, class: 'strong', get: (item) => num(Math.round(item.elo)) }, { label: '1 year', title: 'Change in one year', num: true, get: (item) => signed(change(item)) },
    ], rows.slice(0, limit)), more, chart].filter(Boolean));
    host.removeAttribute('aria-busy');
    const top = await Promise.all(rows.slice(0, 4).map((item) => loadClub(item.slug)));
    if (mine === turn && top.length) chart.replaceChildren(eloChart('The top four on this date, over the years', top.map((club) => ({ name: club.name, points: eloSeries(club) })), index));
  };
  const first = await loadElo(year);
  paintDates(first);
  await draw();
  const nations = [...new Set((await loadElo(2010)).clubs.map(([, , nation]) => nation))].sort((p, q) => index.countries[p].localeCompare(index.countries[q]));
  return section(null, null, h('div', { class: 'fc-bar' }, select('Year', years.map((key) => [key, key]), year, async (key) => { year = key; const file = await loadElo(year); snap = file.snaps.at(-1); paintDates(file); draw(); }), dates, select('Country', [['', 'All countries'], ...nations.map((key) => [key, index.countries[key]])], '', (key) => { country = key; draw(); })), host);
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
    note.replaceChildren(...[h('p', { class: 'fc-note' }, `From ${snapDate(start)} to ${snapDate(end)}.`), provisional(index, end)].filter(Boolean));
  };
  await draw(spans[0]);
  return [h('div', { class: 'fc-bar' }, select('Year', spans.map((key) => [key, `${Number(key) - 1} to ${key}`]), spans[0], draw)), note, host];
}

async function countries(index) {
  const file = await load('elo/history');
  const names = Object.keys(file.nations).sort((p, q) => index.countries[p].localeCompare(index.countries[q]));
  const host = h('div');
  const draw = (chosen) => host.replaceChildren(lineChart({ title: 'Average Elo of each country’s five best clubs, every 1 July and on the latest date', series: chosen.map(([key, slot]) => ({ name: index.countries[key], slot, points: file.nations[key] })), xText: (x, short) => (short ? String(2000 + Math.floor((x + 12) / 24)) : snapDate(x)), yText: (y) => num(Math.round(y)), xTicks: snapTicks, softFrom: file.lastOriginal, softLabel: 'provisional' }));
  draw(START_COUNTRIES.map((key, slot) => [key, slot]));
  const latest = names.map((key) => [key, file.nations[key].findLast(([snap]) => snap <= file.lastOriginal)]).filter(([, point]) => point && point[0] >= file.lastOriginal - 24).sort((p, q) => q[1][1] - p[1][1]);
  return [
    section('Country strength', null, chips('Countries', names.map((key) => [key, index.countries[key]]), START_COUNTRIES, 4, draw), host),
    section(`Countries on ${snapDate(latest[0][1][0])}`, 'The last yearly snapshot made only of ClubElo ratings.', barList({ title: null, rows: latest.map(([key, [, mean]]) => ({ label: index.countries[key], value: mean - 1000 })), text: (v) => num(v + 1000) }), h('p', { class: 'fc-note' }, 'Bars start at 1,000 points.')),
  ];
}

async function history(index) {
  const file = await load('elo/history');
  const snaps = file.leaders.reduce((sum, row) => sum + row[3], 0);
  return [
    h('div', { class: 'fc-tiles' }, tile('Highest rating ever here', num(file.peaks[0][3]), `${file.peaks[0][1]}, ${snapDate(file.peaks[0][4])}`), tile('Longest at number one', file.leaders[0][1], `top on ${num(file.leaders[0][3])} of ${num(snaps)} half-monthly dates`)),
    h('div', { class: 'fc-two' },
      section('Time at number one', 'Half-monthly dates on which each club had the highest rating.', barList({ rows: file.leaders.map(([slug, name, , n]) => ({ label: name, value: n, href: `#/club/${slug}` })), text: num })),
      section('Highest rating each club reached', null, table('Highest ratings', [{ label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Club', get: ([slug, name]) => clubLink(slug, name) }, { label: 'Elo', num: true, class: 'strong', get: (row) => num(row[3]) }, { label: 'Date', get: (row) => [snapDate(row[4]), row[4] > file.lastOriginal ? ' (provisional)' : ''] }], file.peaks.slice(0, 25)))),
    section('Top five, year by year', `On 1 July each year, and on ${isoDate(snapToIso(file.lastSnap))}.`, table('Top five by year', [{ label: 'Date', get: ([snap]) => snapDate(snap) }, ...[0, 1, 2, 3, 4].map((place) => ({ label: `#${place + 1}`, get: ([, list]) => [a(`#/club/${list[place][0]}`, list[place][1], { class: 'fc-club' }), h('small', null, ` ${num(list[place][3])}`)] }))], file.yearly.toReversed())),
  ];
}
