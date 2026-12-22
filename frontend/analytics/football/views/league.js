import { COL, dayToIso, outcome, standings } from '../core.js';
import { load, loadIndex, loadSeason } from '../data.js';
import { a, banner, choice, clock, clubLink, dayLong, fixed, formDots, h, isoDate, monthName, num, percent, seasonLabel, section, select, signed, splitBar, table, tabs, tile, to } from '../dom.js';
import { lineChart } from '../charts.js';

const TABS = [['table', 'Table'], ['matches', 'Matches'], ['stats', 'Statistics'], ['history', 'All seasons']];

export async function league(id, wantedSeason, wantedTab) {
  const index = await loadIndex();
  const info = index.leagues.find((item) => item.id === id);
  if (!info) return null;
  const summary = info.seasons.find(([season]) => season === wantedSeason) ?? info.seasons.at(-1);
  const season = summary[0];
  const tab = TABS.some(([key]) => key === wantedTab) ? wantedTab : 'table';
  const data = await loadSeason(id, season);
  const at = info.seasons.indexOf(summary);
  const step = (offset, text, label) => { const other = info.seasons[at + offset]; return other ? a(to.league(id, other[0], tab), text, { class: 'fc-step', 'aria-label': `${label}, ${seasonLabel(other[0])}` }) : h('span', { class: 'fc-step off', 'aria-hidden': 'true' }, text); };
  const view = { table: tableTab, matches: matchesTab, stats: statsTab, history: historyTab }[tab];
  return {
    title: `${info.name} ${seasonLabel(season)}`,
    nodes: [
      h('header', { class: 'fc-head' }, h('p', { class: 'fc-kicker' }, index.countries[info.country]), h('h1', null, info.name),
        h('div', { class: 'fc-bar' }, step(-1, '‹', 'Previous season'), select('Season', info.seasons.toReversed().map(([key]) => [key, seasonLabel(key)]), season, (key) => { location.hash = to.league(id, key, tab); }), step(1, '›', 'Next season'))),
      tabs('League pages', TABS.map(([key, text]) => [to.league(id, season, key), text, key]), tab),
      tab === 'history' ? null : status(info, summary, data),
      await view({ index, info, data, season, summary }),
    ],
  };
}

function status(info, [season, n, expected, , state], data) {
  if (state === 'partial') return banner(h('b', null, 'Incomplete season. '), `The source has ${num(n)} of ${num(expected)} matches for ${seasonLabel(season)}, so this is not the final table.`);
  if (state === 'short') return banner(`This season was stopped or cut short. All ${num(n)} matches that were played are here, but the official table may use points per match.`);
  const last = data.rows.at(-1);
  if (state === 'open') return banner(`Season in progress. Results run to ${isoDate(dayToIso(last[COL.day]))}, where the source stops.`);
  if (state === 'cut') return banner(`The source stops for this league on ${isoDate(info.to)}, during the season.`);
  return null;
}

function tableTab({ info, data }) {
  const host = h('div');
  let venue = 'all';
  const draw = () => {
    const lines = standings(data.clubs.length, data.rows, { venue: venue === 'half' ? 'all' : venue, half: venue === 'half', skip: data.playoffs });
    host.replaceChildren(table(`${info.name} ${seasonLabel(data.season)} table`, [
      { label: '#', num: true, class: 'rank', get: (_, position) => position + 1 },
      { label: 'Club', get: (line) => clubLink(...data.clubs[line.club]) },
      { label: 'P', title: 'Played', num: true, get: (line) => line.p }, { label: 'W', title: 'Won', num: true, get: (line) => line.w }, { label: 'D', title: 'Drawn', num: true, get: (line) => line.d }, { label: 'L', title: 'Lost', num: true, get: (line) => line.l },
      { label: 'GF', title: 'Goals for', num: true, wide: true, get: (line) => line.gf }, { label: 'GA', title: 'Goals against', num: true, wide: true, get: (line) => line.ga }, { label: 'GD', title: 'Goal difference', num: true, get: (line) => signed(line.gf - line.ga) },
      { label: 'Pts', title: 'Points', num: true, class: 'strong', get: (line) => line.pts },
      { label: 'Last five', wide: true, get: (line) => formDots(line.form.slice(-5).map(([result]) => result)) },
    ], lines));
  };
  draw();
  const order = standings(data.clubs.length, data.rows, { skip: data.playoffs }).slice(0, 4);
  const race = order.map((line) => { let points = 0; return { name: data.clubs[line.club][1], points: [[0, 0], ...line.form.map(([result], game) => [game + 1, points += result === 'W' ? 3 : result === 'D' ? 1 : 0])] }; });
  const awarded = data.awarded.length;
  return [
    section(null, null, choice('Which matches count', [['all', 'Overall'], ['home', 'Home'], ['away', 'Away'], ['half', 'At half-time']], venue, (key) => { venue = key; draw(); }), host,
      h('p', { class: 'fc-note' }, 'Computed from the results: three points for a win, then goal difference and goals scored. Points deductions and head-to-head tie-breaks are not applied, so it can differ from the official table. ', info.note, ' ', awarded ? `${awarded} ${awarded === 1 ? 'result was' : 'results were'} awarded without being played and ${awarded === 1 ? 'counts' : 'count'} here.` : '', data.playoffs.length ? ` ${data.playoffs.length} play-off ${data.playoffs.length === 1 ? 'match is' : 'matches are'} left out.` : '')),
    section('Points race', 'Points after each match for the top four.', lineChart({ title: 'Points after each match', series: race, xText: (x, short) => (short ? String(x) : `After ${x} ${x === 1 ? 'match' : 'matches'}`), yText: (y) => String(Math.round(y)), zero: true })),
  ];
}

function matchesTab({ data }) {
  const host = h('div', { class: 'fc-days' });
  const months = [...new Set(data.rows.map((row) => dayToIso(row[COL.day]).slice(0, 7)))];
  let month = months.at(-1);
  let club = '';
  const monthPick = select('Month', months.toReversed().map((key) => [key, monthName(key)]), month, (key) => { month = key; draw(); });
  const draw = () => {
    monthPick.hidden = club !== '';
    const rows = data.rows.map((row, position) => [row, position]).filter(([row]) => (club !== '' ? row[COL.home] === Number(club) || row[COL.away] === Number(club) : dayToIso(row[COL.day]).startsWith(month)));
    host.replaceChildren(...[...Map.groupBy(rows.reverse(), ([row]) => row[COL.day])].map(([day, list]) => h('section', null, h('h3', null, dayLong(day)), h('ul', null, list.toSorted((p, q) => p[1] - q[1]).map(([row, position]) => fixture(data, row, position))))));
  };
  draw();
  return section(null, null, h('div', { class: 'fc-bar' }, monthPick, select('Club', [['', 'All clubs'], ...data.clubs.map(([, name], position) => [String(position), name])], '', (key) => { club = key; draw(); })), h('p', { class: 'fc-note' }, 'Kick-off times are as the source gives them, which fits UK time. Smaller scores are half-time.'), host);
}

export function fixture(data, row, position) {
  const [homeSlug, homeName] = data.clubs[row[COL.home]];
  const [awaySlug, awayName] = data.clubs[row[COL.away]];
  const result = outcome(row[COL.fh], row[COL.fa]);
  const tag = data.awarded.includes(position) ? 'awarded' : data.playoffs.includes(position) ? 'play-off' : row[COL.hh] == null ? '' : `${row[COL.hh]}–${row[COL.ha]}`;
  return h('li', { class: 'fc-fixture' }, h('a', { href: to.match(data.league, data.season, row[COL.day], homeSlug, awaySlug) }, h('span', { class: 'when' }, clock(row[COL.time])), h('span', { class: result === 'H' ? 'home win' : 'home' }, homeName), h('b', null, result ? `${row[COL.fh]}–${row[COL.fa]}` : 'no result'), h('span', { class: result === 'A' ? 'away win' : 'away' }, awayName), h('small', null, tag)));
}

const PER_CLUB = [['sh', 'Shots'], ['th', 'On target'], ['ch', 'Corners'], ['foh', 'Fouls'], ['yh', 'Yellow'], ['rh', 'Red']];

function statsTab({ info, data }) {
  const rows = data.rows.filter((row, position) => row[COL.fh] != null && !data.awarded.includes(position));
  const total = (test) => rows.reduce((sum, row) => sum + Number(test(row)), 0);
  const goals = total((row) => row[COL.fh] + row[COL.fa]);
  const results = rows.map((row) => outcome(row[COL.fh], row[COL.fa]));
  const count = (key) => results.filter((item) => item === key).length;
  const mean = (key) => { const known = rows.filter((row) => row[COL[key]] != null && row[COL[key] + 1] != null); return known.length ? [known.reduce((sum, row) => sum + row[COL[key]] + row[COL[key] + 1], 0) / known.length, known.length] : null; };
  const detail = (entry) => (entry[1] < rows.length ? `from ${num(entry[1])} of ${num(rows.length)} matches` : 'per match');
  const clubs = data.clubs.map(([slug, name], club) => {
    const line = { slug, name, p: 0, gf: 0, ga: 0, clean: 0, stats: Object.fromEntries(PER_CLUB.map(([key]) => [key, [0, 0]])) };
    for (const row of rows) {
      const side = row[COL.home] === club ? 0 : row[COL.away] === club ? 1 : -1;
      if (side < 0) continue;
      const [scored, conceded] = side ? [row[COL.fa], row[COL.fh]] : [row[COL.fh], row[COL.fa]];
      line.p += 1; line.gf += scored; line.ga += conceded; line.clean += conceded === 0;
      for (const [key] of PER_CLUB) { const value = row[COL[key] + side]; if (value != null) { line.stats[key][0] += value; line.stats[key][1] += 1; } }
    }
    return line;
  }).filter((line) => line.p > 0);
  const average = (line, key) => (line.stats[key][1] ? line.stats[key][0] / line.stats[key][1] : null);
  const has = PER_CLUB.filter(([key]) => clubs.some((line) => line.stats[key][1]));
  const shots = info.coverage.shots;
  return [
    h('div', { class: 'fc-tiles' }, tile('Goals per match', fixed(goals / rows.length), `${num(goals)} in ${num(rows.length)} matches`), tile('Both teams scored', percent(total((row) => row[COL.fh] > 0 && row[COL.fa] > 0) / rows.length)), tile('Three goals or more', percent(total((row) => row[COL.fh] + row[COL.fa] > 2) / rows.length)),
      [['sh', 'Shots'], ['ch', 'Corners'], ['foh', 'Fouls'], ['yh', 'Yellow cards'], ['rh', 'Red cards']].map(([key, text]) => { const entry = mean(key); return entry && tile(text, fixed(entry[0], key === 'rh' ? 2 : 1), detail(entry)); })),
    section('Results', null, splitBar([{ label: 'Home wins', value: count('H'), tone: 'home' }, { label: 'Draws', value: count('D'), tone: 'draw' }, { label: 'Away wins', value: count('A'), tone: 'away' }])),
    section('Club averages', 'Per match. Press a heading to sort.', table('Club averages per match', [
      { label: 'Club', get: (line) => clubLink(line.slug, line.name) }, { label: 'P', title: 'Matches', num: true, get: (line) => line.p, sort: (line) => line.p },
      { label: 'Goals', num: true, get: (line) => fixed(line.gf / line.p), sort: (line) => line.gf / line.p }, { label: 'Conceded', num: true, get: (line) => fixed(line.ga / line.p), sort: (line) => line.ga / line.p }, { label: 'Clean sheets', num: true, get: (line) => line.clean, sort: (line) => line.clean },
      ...has.map(([key, text]) => ({ label: text, num: true, get: (line) => fixed(average(line, key), key === 'rh' ? 2 : 1), sort: (line) => average(line, key) })),
    ], clubs.sort((p, q) => q.gf / q.p - p.gf / p.p)), has.length ? null : h('p', { class: 'fc-note' }, shots[0] ? `The source has shots, corners and cards for this league from ${seasonLabel(shots[1])}.` : 'The source has no shots, corners or cards for this league.')),
  ];
}

async function historyTab({ info }) {
  const trends = (await load('trends')).rows.filter((row) => row[0] === info.id);
  const order = new Map(info.seasons.map(([season], position) => [season, position]));
  const text = (x) => seasonLabel(info.seasons[x]?.[0] ?? '');
  const ticks = (low, high, count) => info.seasons.map((_, position) => position).filter((position) => (high - position) % Math.max(1, Math.ceil((high - low + 1) / count)) === 0);
  const line = (value) => trends.map((row) => [order.get(row[1]), row[2] ? value(row) : null]);
  const missing = info.missing.length ? banner('The source has no matches at all for ', info.missing.map(seasonLabel).join(', '), '.') : null;
  return [
    missing,
    h('div', { class: 'fc-two' },
      section(null, null, lineChart({ title: 'Goals per match', series: [{ name: 'Goals', points: line((row) => (row[3] + row[4]) / row[2]) }], xText: text, yText: (y) => y.toFixed(2), xTicks: ticks, height: 220 })),
      section(null, null, lineChart({ title: 'Home wins, share of matches', series: [{ name: 'Home wins', points: line((row) => row[5] / row[2]) }], xText: text, yText: (y) => percent(y), xTicks: ticks, height: 220 }))),
    section('Every season', 'The leader is the club on top of the computed table.', table(`${info.name} seasons`, [
      { label: 'Season', class: 'nowrap', get: ([season]) => a(to.league(info.id, season, 'table'), seasonLabel(season)) }, { label: 'Leader', get: ([, , , , , slug, name]) => clubLink(slug, name) }, { label: 'Clubs', num: true, wide: true, get: (row) => row[3] }, { label: 'Matches', num: true, get: (row) => num(row[1]) },
      { label: 'Data', get: ([, n, expected, , state]) => (state === 'partial' ? `${percent(n / expected)} of the season` : { full: 'complete', open: 'in progress', cut: 'stops mid-season' }[state]) },
    ], info.seasons.toReversed())),
  ];
}
