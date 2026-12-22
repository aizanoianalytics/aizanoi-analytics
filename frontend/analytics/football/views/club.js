import { dayToIso, eloPoints, longestRuns } from '../core.js';
import { levelAt, loadClub, loadElo, loadIndex, loadScale } from '../data.js';
import { a, choice, clubLink, dayDate, empty, formDots, h, num, percent, seasonLabel, section, select, signed, snapDate, splitBar, table, tabs, tile, to } from '../dom.js';
import { lineChart, snapTicks } from '../charts.js';

const TABS = [['overview', 'Overview'], ['matches', 'Matches'], ['rivals', 'Opponents']];
export const S = { league: 0, season: 1, p: 2, w: 3, d: 4, l: 5, gf: 6, ga: 7, pts: 8, pos: 9, teams: 10, status: 11 };
export const M = { season: 0, day: 1, rival: 2, home: 3, gf: 4, ga: 5, elo: 6, rivalElo: 7, awarded: 8 };

export const eloSeries = (club, from = 0) => {
  const out = [];
  for (const [first, values] of club.elo) { if (out.length) out.push([out.at(-1)[0] + 1, null]); values.forEach((value, offset) => out.push([first + offset, value])); }
  return out.filter(([snap]) => snap >= from);
};
const AVERAGE = { value: 1500, label: 'league average' };
export const eloChart = (title, series, reference = AVERAGE) => lineChart({ title, series, xText: (x, short) => (short ? String(2000 + Math.floor((x + 12) / 24)) : snapDate(x)), yText: (y) => num(Math.round(y)), xTicks: snapTicks, height: 280, reference });

export async function club(slug, wantedTab) {
  const index = await loadIndex();
  let data;
  try { data = await loadClub(slug); } catch (error) { if (/404/.test(error.message)) return null; throw error; }
  const tab = data.rows.length && TABS.some(([key]) => key === wantedTab) ? wantedTab : 'overview';
  const last = data.seasons.at(-1);
  const league = last && index.leagues.find((item) => item.id === last[S.league]);
  const view = { overview, matches, rivals }[tab];
  return {
    title: data.name,
    nodes: [
      h('header', { class: 'fc-head' }, h('p', { class: 'fc-kicker' }, index.countries[data.country]), h('h1', null, data.name), last && h('p', { class: 'fc-sub' }, 'Latest season here: ', a(to.league(last[S.league], last[S.season]), `${league.name} ${seasonLabel(last[S.season])}`)), h('p', null, a(to.compare(slug), 'Compare with another club', { class: 'fc-button' }))),
      data.rows.length ? tabs('Club pages', TABS.map(([key, text]) => [to.club(slug, key === 'overview' ? null : key), text, key]), tab) : null,
      await view(data, index),
    ],
  };
}

const RANGES = [['all', 'All'], ['10', '10 years'], ['5', '5 years']];

async function overview(data, index) {
  const points = eloPoints(data.elo);
  const current = points.at(-1);
  const isCurrent = current?.[0] === index.lastSnap;
  const peak = points.reduce((best, point) => (!best || point[1] > best[1] ? point : best), null);
  let rank = null;
  let europe = null;
  if (isCurrent) {
    const [elo, scale] = await Promise.all([loadElo(Number(index.through.slice(0, 4))), loadScale()]);
    const rows = elo.clubs.map(([slug, , country, spans], row) => ({ slug, country, value: elo.rows[row].at(-1), top: index.leagues.find((item) => item.id === spans.at(-1)[1]).tier === 1 })).filter((item) => item.value !== null);
    const place = (list, score) => { const own = list.find((item) => item.slug === data.slug); return own ? list.filter((item) => score(item) > score(own)).length + 1 : null; };
    rank = place(rows.filter((item) => item.country === data.country), (item) => item.value);
    europe = place(rows.filter((item) => item.top && levelAt(scale, item.country, index.lastSnap) !== null), (item) => item.value + levelAt(scale, item.country, index.lastSnap));
  }
  const played = data.rows.filter((row) => row[M.gf] != null && !row[M.awarded]);
  const lastFive = played.slice(-5).map((row) => (row[M.gf] > row[M.ga] ? 'W' : row[M.gf] < row[M.ga] ? 'L' : 'D'));
  const chart = h('div');
  const draw = (range) => chart.replaceChildren(eloChart(`${data.name} Elo rating`, [{ name: data.name, points: eloSeries(data, range === 'all' ? 0 : points.at(-1)[0] - Number(range) * 24) }]));
  if (points.length) draw('all');
  const count = (test) => played.filter(test).length;
  return [
    h('div', { class: 'fc-tiles' },
      tile(isCurrent ? 'Elo rating' : 'Last Elo rating', current ? num(current[1]) : '–', current ? snapDate(current[0]) : 'too few matches'),
      rank && tile(`Rank in ${index.countries[data.country]}`, `#${rank}`, europe ? `#${europe} in Europe, estimated` : 'by Elo rating'), peak && tile('Highest rating', num(peak[1]), snapDate(peak[0])), played.length ? tile('Last five matches', formDots(lastFive), `to ${dayDate(played.at(-1)[M.day])}`) : null),
    points.length ? section('Elo rating over time', `Our own rating from league results. 1,500 is the average club in ${index.countries[data.country]}’s top division.`, choice('Period', RANGES, 'all', draw), chart) : null,
    data.seasons.length ? section('Season by season', 'Positions come from the computed table. Ratings and positions cover league matches in this dataset only.', table(`${data.name} seasons`, [
      { label: 'Season', class: 'nowrap', get: (row) => a(to.league(row[S.league], row[S.season]), seasonLabel(row[S.season])) }, { label: 'League', get: (row) => index.leagues.find((item) => item.id === row[S.league]).name },
      { label: 'Pos', title: 'Position', num: true, class: 'strong', get: (row) => (row[S.pos] === null ? 'play-off' : row[S.status] === 'full' || row[S.status] === 'short' ? `${row[S.pos]}/${row[S.teams]}` : `(${row[S.pos]})`) },
      { label: 'P', num: true, get: (row) => row[S.p] }, { label: 'W', num: true, wide: true, get: (row) => row[S.w] }, { label: 'D', num: true, wide: true, get: (row) => row[S.d] }, { label: 'L', num: true, wide: true, get: (row) => row[S.l] }, { label: 'GD', num: true, get: (row) => signed(row[S.gf] - row[S.ga]) }, { label: 'Pts', num: true, class: 'strong', get: (row) => row[S.pts] },
    ], data.seasons.toReversed()), h('p', { class: 'fc-note' }, 'A position in brackets is from a season that is incomplete or unfinished in the data.')) : null,
    played.length ? section('All league matches', null, splitBar([{ label: 'Won', value: count((r) => r[M.gf] > r[M.ga]), tone: 'home' }, { label: 'Drawn', value: count((r) => r[M.gf] === r[M.ga]), tone: 'draw' }, { label: 'Lost', value: count((r) => r[M.gf] < r[M.ga]), tone: 'away' }]), records(data, played)) : null,
  ];
}

function records(data, played) {
  const link = (row) => { const [slug, name] = data.rivals[row[M.rival]]; const [league, season] = data.seasons[row[M.season]]; return a(to.match(league, season, row[M.day], row[M.home] ? data.slug : slug, row[M.home] ? slug : data.slug), `${row[M.gf]}–${row[M.ga]} ${row[M.home] ? 'v' : 'at'} ${name}`); };
  const best = (score) => played.reduce((top, row) => (score(row) > score(top) || (score(row) === score(top) && row[M.day] > top[M.day]) ? row : top));
  const win = best((row) => (row[M.gf] - row[M.ga]) * 100 + row[M.gf]);
  const loss = best((row) => (row[M.ga] - row[M.gf]) * 100 + row[M.ga]);
  // A change of league or an incomplete season ends a run.
  const breaks = new Set(data.seasons.flatMap((row, position) => (row[S.status] === 'partial' || data.seasons[position - 1]?.[S.league] !== row[S.league] || gap(data.seasons[position - 1], row) ? [position] : [])));
  const runs = longestRuns(played, breaks);
  const span = (run) => (run.length ? `${run.length} (${dayDate(run.from)} to ${dayDate(run.to)})` : '–');
  return h('dl', { class: 'fc-facts' }, [['Biggest win', win[M.gf] > win[M.ga] ? [link(win), `, ${dayDate(win[M.day])}`] : '–'], ['Biggest defeat', loss[M.gf] < loss[M.ga] ? [link(loss), `, ${dayDate(loss[M.day])}`] : '–'], ['Longest winning run', span(runs.wins)], ['Longest unbeaten run', span(runs.unbeaten)], ['Longest run without a win', span(runs.winless)]].map(([term, value]) => h('div', null, h('dt', null, term), h('dd', null, value))));
}
const gap = (before, after) => before && Math.abs(Number(after[S.season].slice(0, 4)) - Number(before[S.season].slice(0, 4))) > 1;

function matches(data, index) {
  const host = h('div');
  const draw = (key) => {
    const rows = data.rows.filter((row) => row[M.season] === Number(key)).reverse();
    host.replaceChildren(table(`${data.name} matches`, [
      { label: 'Date', get: (row) => h('time', { datetime: dayToIso(row[M.day]) }, dayDate(row[M.day])) }, { label: 'Opponent', get: (row) => [h('span', { class: 'fc-venue' }, row[M.home] ? 'H' : 'A', h('span', { class: 'fc-hidden' }, row[M.home] ? ' home to ' : ' away to ')), clubLink(...data.rivals[row[M.rival]])] },
      { label: 'Score', num: true, class: 'strong', get: (row) => { const [league, season] = data.seasons[row[M.season]]; const rival = data.rivals[row[M.rival]][0]; return a(to.match(league, season, row[M.day], row[M.home] ? data.slug : rival, row[M.home] ? rival : data.slug), row[M.gf] == null ? 'void' : `${row[M.gf]}–${row[M.ga]}`); } },
      { label: '', get: (row) => (row[M.gf] == null ? '' : row[M.awarded] ? 'awarded' : formDots([row[M.gf] > row[M.ga] ? 'W' : row[M.gf] < row[M.ga] ? 'L' : 'D'])) }, { label: 'Opponent Elo', num: true, wide: true, get: (row) => num(row[M.rivalElo] ?? null) },
    ], rows));
  };
  const options = data.seasons.map((row, position) => [String(position), `${seasonLabel(row[S.season])} · ${index.leagues.find((item) => item.id === row[S.league]).name}`]).reverse();
  draw(options[0][0]);
  return section(null, null, h('div', { class: 'fc-bar' }, select('Season', options, options[0][0], draw)), host);
}

function rivals(data) {
  const lines = data.rivals.map(([slug, name]) => ({ slug, name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }));
  for (const row of data.rows) {
    if (row[M.gf] == null) continue;
    const line = lines[row[M.rival]];
    line.p += 1; line.gf += row[M.gf]; line.ga += row[M.ga];
    line[row[M.gf] > row[M.ga] ? 'w' : row[M.gf] < row[M.ga] ? 'l' : 'd'] += 1;
  }
  const rate = (line) => (line.p ? line.w / line.p : null);
  if (!lines.length) return empty('No opponents in the data.');
  return section('Record against every opponent', 'League matches in this dataset. Press a heading to sort.', table(`${data.name} by opponent`, [
    { label: 'Opponent', get: (line) => clubLink(line.slug, line.name) }, { label: 'P', title: 'Played', num: true, get: (line) => line.p, sort: (line) => line.p }, { label: 'W', num: true, get: (line) => line.w, sort: (line) => line.w }, { label: 'D', num: true, get: (line) => line.d, sort: (line) => line.d }, { label: 'L', num: true, get: (line) => line.l, sort: (line) => line.l },
    { label: 'Goals', num: true, wide: true, get: (line) => `${line.gf}–${line.ga}`, sort: (line) => line.gf - line.ga }, { label: 'Won', num: true, wide: true, get: (line) => percent(rate(line)), sort: rate }, { label: '', get: (line) => a(to.compare(data.slug, line.slug), 'Compare', { 'aria-label': `Compare with ${line.name}` }) },
  ], lines.sort((p, q) => q.p - p.p || p.name.localeCompare(q.name))));
}
