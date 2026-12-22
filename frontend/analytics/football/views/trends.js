import { TREND as T } from '../core.js';
import { load, loadIndex } from '../data.js';
import { a, ask, chips, fixed, h, leagueOptions, num, opening, percent, seasonLabel, section, table, to, word } from '../dom.js';
import { the, trendLead } from '../headlines.js';
import { calibrationChart, lineChart } from '../charts.js';

const mean = (total, count) => (row) => (row[T[count]] ? row[T[total]] / row[T[count]] : null);
export const METRICS = [
  ['goals', 'Goals per match', (row) => (row[T.n] ? (row[T.goalsH] + row[T.goalsA]) / row[T.n] : null), fixed],
  ['home', 'Home wins', mean('hw', 'n'), percent], ['draw', 'Draws', mean('d', 'n'), percent], ['away', 'Away wins', mean('aw', 'n'), percent],
  ['btts', 'Both teams scored', mean('btts', 'n'), percent], ['over', 'Three goals or more', mean('over25', 'n'), percent],
  ['shots', 'Shots per match', mean('shots', 'shotsN'), (v) => fixed(v, 1)], ['target', 'Shots on target per match', mean('target', 'targetN'), (v) => fixed(v, 1)], ['corners', 'Corners per match', mean('corners', 'cornersN'), (v) => fixed(v, 1)],
  ['fouls', 'Fouls per match', mean('fouls', 'foulsN'), (v) => fixed(v, 1)], ['yellow', 'Yellow cards per match', mean('yellow', 'yellowN'), fixed], ['red', 'Red cards per match', mean('red', 'redN'), fixed],
  ['favourite', 'Matches won by the odds favourite', mean('favWins', 'oddsN'), percent], ['margin', 'Bookmaker margin', (row) => row[T.margin], (v) => percent(v, 1)],
];
const START = ['E0', 'T1', 'D1', 'SP1'];
const startYear = (season) => Number(season.slice(0, 4));

export async function trends(wanted) {
  const [index, file] = await Promise.all([loadIndex(), load('trends')]);
  const metric = METRICS.find(([key]) => key === wanted) ?? METRICS[0];
  const [, label, get, text] = metric;
  const states = new Map(index.leagues.flatMap((league) => league.seasons.map((row) => [`${league.id}/${row[0]}`, row[4]])));
  const name = new Map(index.leagues.map((league) => [league.id, league]));
  const lead = h('div');
  const draw = (chosen) => {
    const series = chosen.map(([id, slot]) => ({ name: name.get(id).name, slot, points: fill(file.rows.filter((row) => row[T.league] === id && !['open', 'cut'].includes(states.get(`${id}/${row[T.season]}`))).map((row) => [startYear(row[T.season]), get(row)])) }));
    lead.replaceChildren(opening({ title: trendLead({ label, series, text }), say: ['Years are the ones in which a season started. A gap means that the source has nothing for that season. Unfinished seasons are left out.'],
      chart: lineChart({ label, series, xText: (x, short) => (short ? String(x) : `Season starting ${x}`), yText: (y) => text(y), height: (width) => (width > 700 ? 440 : 320) }) }));
  };
  draw(START.map((id, slot) => [id, slot]));
  const years = [...new Set(file.rows.map((row) => startYear(row[T.season])))].sort((p, q) => q - p);
  const host = h('div');
  const rank = (year) => {
    const rows = file.rows.filter((row) => startYear(row[T.season]) === Number(year) && get(row) !== null).sort((p, q) => get(q) - get(p));
    host.replaceChildren(table(`${label}, seasons starting in ${year}`, [{ label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'League', get: (row) => a(to.league(row[T.league], row[T.season], 'stats'), `${name.get(row[T.league]).name}`) }, { label: 'Season', wide: true, get: (row) => seasonLabel(row[T.season]) }, { label: 'Matches', num: true, get: (row) => num(row[T.n]) }, { label, num: true, class: 'strong', get: (row) => text(get(row)) }], rows));
  };
  rank(years[1]);
  const ranking = section('Every league', null, ask('Season', 'In seasons that started in ', word('Season starting in', years.map((year) => [String(year), String(year)]), String(years[1]), rank)), host);
  return {
    title: 'League trends',
    nodes: [
      ask('Measure', 'How ', word('Measure', METRICS.map(([key, title]) => [key, title]), metric[0], (key) => { location.hash = `#/trends/${key}`; }, (_, title) => title.toLowerCase()), ' changed'),
      lead,
      section('Change the leagues', null, chips('Leagues', leagueOptions(index), START, 4, draw)),
      ranking,
    ],
  };
}

const fill = (points) => { const out = []; for (const point of points) { while (out.length && point[0] - out.at(-1)[0] > 1) out.push([out.at(-1)[0] + 1, null]); if (out.at(-1)?.[0] !== point[0]) out.push(point); } return out; };

export async function odds(wanted) {
  const [index, bins, file] = await Promise.all([loadIndex(), load('odds'), load('trends')]);
  const scope = bins.leagues[wanted] ? wanted : 'ALL';
  const rows = file.rows.filter((row) => (scope === 'ALL' || row[T.league] === scope) && row[T.oddsN]);
  const years = [...new Set(rows.map((row) => startYear(row[T.season])))].sort((p, q) => p - q);
  const total = (year, key) => rows.filter((row) => startYear(row[T.season]) === year).reduce((sum, row) => sum + row[T[key]], 0);
  const weighted = (year) => { const list = rows.filter((row) => startYear(row[T.season]) === year); return list.reduce((sum, row) => sum + row[T.margin] * row[T.oddsN], 0) / list.reduce((sum, row) => sum + row[T.oddsN], 0); };
  const all = rows.reduce((sum, row) => [sum[0] + row[T.favWins], sum[1] + row[T.oddsN]], [0, 0]);
  const chart = (title, value, text) => section(title, null, lineChart({ label: title, series: [{ name: title, points: fill(years.map((year) => [year, value(year)])) }], xText: (x, short) => (short ? String(x) : `Season starting ${x}`), yText: text, height: 240 }));
  return {
    title: 'Odds and results',
    nodes: [
      ask('League', 'How good were the odds in ', word('League', [['ALL', 'All 38 leagues'], ...leagueOptions(index)], scope, (key) => { location.hash = `#/odds/${key}`; }, (key) => (key === 'ALL' ? 'all leagues' : the(index.leagues.find((league) => league.id === key).name))), '?'),
      opening({ title: all[1] ? `The favourite won ${percent(all[0] / all[1], 1)} of matches` : 'No odds for this league', say: [`${num(all[1])} matches with odds and a favourite. Each dot groups home wins, draws and away wins by the chance their odds implied. On the dotted line, the odds were exactly right. These are historical statistics, not betting advice.`], chart: calibrationChart({ title: null, label: 'Implied chance and how often it happened', bins: bins.leagues[scope] }) }),
      h('div', { class: 'fc-two' }, chart('Matches won by the favourite', (year) => total(year, 'favWins') / total(year, 'oddsN'), (y) => percent(y, 1)), chart('Average bookmaker margin', weighted, (y) => percent(y, 1))),
      h('p', { class: 'fc-note' }, 'Implied chances have the margin removed in proportion. Dots with fewer than 50 outcomes are left out. A match with equal home and away odds has no favourite.'),
    ],
  };
}
