import { dayToIso, eloPoints, longestRuns, snapToIso } from '../core.js';
import { levelAt, loadClub, loadElo, loadIndex, loadScale } from '../data.js';
import { a, ask, clubLink, dayDate, empty, formDots, h, num, opening, percent, seasonLabel, section, select, signed, snapDate, splitBar, table, tabs, tick, tile, to, word, wordSearch } from '../dom.js';
import { barList, columnChart, lineChart, snapTicks } from '../charts.js';
import { amount, clubLead } from '../headlines.js';
import { picker } from '../picker.js';

const TABS = [['overview', 'Overview'], ['matches', 'Matches'], ['rivals', 'Opponents']];
export const S = { league: 0, season: 1, p: 2, w: 3, d: 4, l: 5, gf: 6, ga: 7, pts: 8, pos: 9, teams: 10, status: 11 };
export const M = { season: 0, day: 1, rival: 2, home: 3, gf: 4, ga: 5, elo: 6, rivalElo: 7, awarded: 8 };

export const eloSeries = (club, from = 0) => {
  const out = [];
  for (const [first, values] of club.elo) { if (out.length) out.push([out.at(-1)[0] + 1, null]); values.forEach((value, offset) => out.push([first + offset, value])); }
  return out.filter(([snap]) => snap >= from);
};
const AVERAGE = { value: 1500, label: 'league average' };
/** Ratings over the years. `label` names the chart for screen readers and its table. */
export const eloChart = (label, series, { reference = AVERAGE, height = 300, ...more } = {}) => lineChart({ title: null, label, series, xText: (x, short) => (short ? String(2000 + Math.floor((x + 12) / 24)) : snapDate(x)), yText: (y) => num(Math.round(y)), xTicks: snapTicks, height, reference, ...more });

export async function club(slug, wantedTab) {
  const index = await loadIndex();
  let data;
  try { data = await loadClub(slug); } catch (error) { if (/404/.test(error.message)) return null; throw error; }
  const tab = data.rows.length && TABS.some(([key]) => key === wantedTab) ? wantedTab : 'overview';
  const last = data.seasons.at(-1);
  const league = last && index.leagues.find((item) => item.id === last[S.league]);
  const view = { overview, matches, rivals }[tab];
  const [change, drawer] = wordSearch(data.name, 'choose another club', picker({ label: 'Another club', placeholder: 'Club name', exclude: () => [slug], onpick: (option) => { location.hash = to.club(option.key, tab === 'overview' ? null : tab); } }));
  const host = { draw: () => {} };
  const spanned = eloPoints(data.elo);
  const firstYear = spanned.length ? Number(snapToIso(spanned[0][0]).slice(0, 4)) : null;
  const starts = spanned.length ? [firstYear, ...[2010, 2016, 2021].filter((year) => year > firstYear && year <= Number(snapToIso(spanned.at(-1)[0]).slice(0, 4)) - 2)] : [];
  const since = starts.length > 1 ? word('First year shown', starts.map((year) => [String(year), String(year)]), String(starts[0]), (year) => host.draw(year === String(firstYear) ? 0 : (Number(year) - 2000) * 24 - 12)) : null;
  return {
    title: data.name,
    nodes: [
      ask('Club', tick(slug), change, tab === 'overview' && since ? [' since ', since] : null),
      drawer,
      data.rows.length ? tabs('Club pages', TABS.map(([key, text]) => [to.club(slug, key === 'overview' ? null : key), text, key]), tab) : null,
      await view(data, index, { host, last, league }),
    ],
  };
}

/** Snapshot numbers around a season, for shading it: autumn seasons run July to June, others the calendar year. */
export const seasonBand = (season) => { const year = Number(season.slice(0, 4)); return season.includes('-') ? [(year - 2000) * 24 + 2, (year - 1999) * 24 - 2] : [(year - 2000) * 24 - 12, (year - 1999) * 24 - 12]; };

async function overview(data, index, { host, last, league }) {
  const points = eloPoints(data.elo);
  const current = points.at(-1);
  const isCurrent = current?.[0] === index.lastSnap;
  const peak = points.reduce((best, point) => (!best || point[1] > best[1] ? point : best), null);
  let rank = null;
  let of = null;
  let europe = null;
  if (isCurrent) {
    const [elo, scale] = await Promise.all([loadElo(Number(index.through.slice(0, 4))), loadScale()]);
    const rows = elo.clubs.map(([slug, , country, spans], row) => ({ slug, country, value: elo.rows[row].at(-1), top: index.leagues.find((item) => item.id === spans.at(-1)[1]).tier === 1 })).filter((item) => item.value !== null);
    const place = (list, score) => { const own = list.find((item) => item.slug === data.slug); return own ? list.filter((item) => score(item) > score(own)).length + 1 : null; };
    const home = rows.filter((item) => item.country === data.country);
    rank = place(home, (item) => item.value);
    of = home.length;
    europe = place(rows.filter((item) => item.top && levelAt(scale, item.country, index.lastSnap) !== null), (item) => item.value + levelAt(scale, item.country, index.lastSnap));
  }
  const tier = (id) => index.leagues.find((item) => item.id === id).tier;
  const complete = (row) => row[S.status] === 'full' || row[S.status] === 'short';
  const seasons = data.seasons.map((row) => ({ season: row[S.season], label: seasonLabel(row[S.season]), pos: row[S.pos], top: tier(row[S.league]) === 1, complete: complete(row), row }));
  const firsts = seasons.filter((item) => item.top && item.complete && item.pos === 1);
  const played = data.rows.filter((row) => row[M.gf] != null && !row[M.awarded]);
  const lastFive = played.slice(-5).map((row) => (row[M.gf] > row[M.ga] ? 'W' : row[M.gf] < row[M.ga] ? 'L' : 'D'));
  const story = clubLead({ name: data.name, country: index.countries[data.country], seasons, matches: played.length, summed: firsts.some((item) => index.leagues.find((entry) => entry.id === item.row[S.league]).note),
    rating: current ? { value: Math.round(current[1]), date: snapDate(current[0]), latest: isCurrent, peak: Math.round(peak[1]), peakDate: snapDate(peak[0]), rank, of } : null });
  const low = points.reduce((worst, point) => (!worst || point[1] < worst[1] ? point : worst), null);
  const chart = h('div');
  host.draw = (from) => {
    const inside = points.filter(([snap]) => snap >= from);
    const [top, bottom] = [peak, low].map((point) => (point[0] >= from ? point : null));
    chart.replaceChildren(eloChart(`${data.name} rating`, [{ name: data.name, points: eloSeries(data, from) }], {
      height: (width) => (width > 700 ? 440 : 330), bands: firsts.map((item) => seasonBand(item.season)),
      callouts: inside.length > 24 ? [top && { x: top[0], y: top[1], title: num(top[1]), detail: `highest, ${snapDate(top[0])}` }, bottom && peak[1] - low[1] > 60 && low[0] - points[0][0] >= 24 && { x: bottom[0], y: bottom[1], title: num(bottom[1]), detail: `lowest, ${snapDate(bottom[0])}` }].filter(Boolean) : [] }));
  };
  if (points.length) host.draw(0);
  const count = (test) => played.filter(test).length;
  const won = count((row) => row[M.gf] > row[M.ga]);
  const shown = seasons.filter((item) => item.row[S.p] > 0);
  return [
    opening({ ...story, chart: points.length ? chart : null, after: points.length ? h('p', { class: 'fc-note' }, `Our own rating from league results. 1,500 is the average club in ${index.countries[data.country]}’s top division.`, firsts.length ? ' Shaded seasons ended in first place of the computed top-division table.' : '') : null }),
    h('div', { class: 'fc-tiles' },
      rank && tile(`Place in ${index.countries[data.country]}`, `#${rank}`, `of ${num(of)} rated clubs`), europe && tile('Place in Europe', `#${europe}`, 'our estimate'),
      last && tile('Latest season here', a(to.league(last[S.league], last[S.season]), league.name), seasonLabel(last[S.season])), played.length ? tile('Last five matches', formDots(lastFive), `to ${dayDate(played.at(-1)[M.day])}`) : null),
    shown.length > 1 ? section('Points per match, season by season', [firsts.length ? 'First places in the top division are in red. ' : '', 'Hollow bars are seasons that are unfinished or have matches missing.'].join(''), columnChart({ label: `${data.name}, points per match by season`, head: 'Points per match', max: 3, text: (value) => value.toFixed(2),
      items: shown.map(({ row, label, complete: whole, top, pos }) => ({ label: `${label}, ${index.leagues.find((item) => item.id === row[S.league]).name}`, short: label, value: row[S.pts] / row[S.p], tone: top && whole && pos === 1 ? 'hot' : null, open: !whole, detail: whole && pos ? `finished ${pos} of ${row[S.teams]}` : `${amount(row[S.p], 'match', 'matches')} here` })) })) : null,
    played.length ? section(`${amount(won, 'win')} in ${amount(played.length, 'league match', 'league matches')}`, null, h('div', { class: 'fc-two' }, splitBar([{ label: 'Won', value: won, tone: 'home' }, { label: 'Drawn', value: count((r) => r[M.gf] === r[M.ga]), tone: 'draw' }, { label: 'Lost', value: count((r) => r[M.gf] < r[M.ga]), tone: 'away' }]), records(data, played))) : null,
    data.seasons.length ? section('Every season', 'Positions come from the computed table, and only league matches in this data count. A position in brackets is from a season that is incomplete or unfinished.', table(`${data.name} seasons`, [
      { label: 'Season', class: 'nowrap', get: (row) => a(to.league(row[S.league], row[S.season]), seasonLabel(row[S.season])) }, { label: 'League', get: (row) => index.leagues.find((item) => item.id === row[S.league]).name },
      { label: 'Pos', title: 'Position', num: true, class: 'strong', get: (row) => (row[S.pos] === null ? 'play-off' : complete(row) ? `${row[S.pos]}/${row[S.teams]}` : `(${row[S.pos]})`) },
      { label: 'P', num: true, get: (row) => row[S.p] }, { label: 'W', num: true, wide: true, get: (row) => row[S.w] }, { label: 'D', num: true, wide: true, get: (row) => row[S.d] }, { label: 'L', num: true, wide: true, get: (row) => row[S.l] }, { label: 'GD', num: true, get: (row) => signed(row[S.gf] - row[S.ga]) }, { label: 'Pts', num: true, class: 'strong', get: (row) => row[S.pts] },
    ], data.seasons.toReversed())) : null,
    h('p', { class: 'fc-more' }, a(to.compare(data.slug), 'Compare with another club', { class: 'fc-button' })),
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
  return [
    opening({ title: `${data.name} in ${amount(data.rows.length, 'league match', 'league matches')}`, say: [`From ${dayDate(data.rows[0][M.day])} to ${dayDate(data.rows.at(-1)[M.day])}. The columns show goals scored per match in each season.`],
      chart: columnChart({ label: `${data.name}, goals per match by season`, head: 'Goals per match', text: (value) => value.toFixed(2), items: data.seasons.filter((row) => row[S.p]).map((row) => ({ label: seasonLabel(row[S.season]), short: seasonLabel(row[S.season]), value: row[S.gf] / row[S.p], open: row[S.status] !== 'full' && row[S.status] !== 'short', detail: 'scored per match' })) }) }),
    section(null, null, h('div', { class: 'fc-bar' }, select('Season', options, options[0][0], draw)), host),
  ];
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
  lines.sort((p, q) => q.p - p.p || p.name.localeCompare(q.name));
  const often = lines.filter((line) => line.p >= 10).sort((p, q) => rate(q) - rate(p) || q.p - p.p);
  const [best, next] = often;
  const title = !best ? `${data.name} have met ${amount(lines.length, 'club')} here` : next && rate(next) === rate(best) ? `${data.name} against ${amount(lines.length, 'opponent')}` : best.w ? `${data.name} have their best record against ${best.name}` : `${data.name} against ${amount(lines.length, 'opponent')}`;
  const shown = often.length > 12 ? [...often.slice(0, 6), ...often.slice(-6)] : often;
  const say = !best ? 'No opponent was met ten times in this data.' : `Share of matches won against clubs met at least ten times.${often.length > 12 ? ` The best six and the worst six of ${often.length} are shown.` : ''}`;
  return [opening({ title, say: [say], chart: shown.length > 1 ? barList({ rows: shown.map((line) => ({ label: line.name, value: rate(line), href: to.compare(data.slug, line.slug), detail: `${line.w} of ${line.p}` })), text: percent, max: 1 }) : null }),
  section('Every opponent', 'League matches in this data. Press a heading to sort.', table(`${data.name} by opponent`, [
    { label: 'Opponent', get: (line) => clubLink(line.slug, line.name) }, { label: 'P', title: 'Played', num: true, get: (line) => line.p, sort: (line) => line.p }, { label: 'W', num: true, get: (line) => line.w, sort: (line) => line.w }, { label: 'D', num: true, get: (line) => line.d, sort: (line) => line.d }, { label: 'L', num: true, get: (line) => line.l, sort: (line) => line.l },
    { label: 'Goals', num: true, wide: true, get: (line) => `${line.gf}–${line.ga}`, sort: (line) => line.gf - line.ga }, { label: 'Won', num: true, wide: true, get: (line) => percent(rate(line)), sort: rate }, { label: '', get: (line) => a(to.compare(data.slug, line.slug), 'Compare', { 'aria-label': `Compare with ${line.name}` }) },
  ], lines))];
}
