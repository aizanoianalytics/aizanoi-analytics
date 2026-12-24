import { dayToIso, headToHead } from '../core.js';
import { levelAt, loadClub, loadIndex, loadScale } from '../data.js';
import { a, ask, clubLink, dayDate, h, num, opening, percent, seasonLabel, section, snapDate, table, tick, to, wordSearch } from '../dom.js';
import { leadChart } from '../charts.js';
import { groupLead, leadPath, names, pairLead } from '../headlines.js';
import { eloChart, eloSeries, M, S } from './club.js';
import { picker } from '../picker.js';

const MAX = 4;

export async function compare(...slugs) {
  const index = await loadIndex();
  const wanted = [...new Set(slugs.filter(Boolean))].slice(0, MAX);
  const loaded = await Promise.allSettled(wanted.map(loadClub));
  const failed = loaded.find((item) => item.status === 'rejected' && !/404/.test(item.reason.message));
  if (failed) throw failed.reason;
  const clubs = loaded.filter((item) => item.status === 'fulfilled').map((item) => item.value);
  const go = (list) => { location.hash = to.compare(...list); };
  const chosen = clubs.map((club) => club.slug);
  const add = (label) => picker({ label, placeholder: 'Club name', exclude: () => chosen, onpick: (option) => go([...chosen, option.key]) });
  const start = [['galatasaray', 'Galatasaray', 'fenerbahce', 'Fenerbahçe'], ['real-madrid', 'Real Madrid', 'barcelona', 'Barcelona'], ['liverpool', 'Liverpool', 'manchester-united', 'Manchester United'], ['ac-milan', 'AC Milan', 'inter', 'Inter'], ['celtic', 'Celtic', 'rangers', 'Rangers']];
  if (!clubs.length) {
    return { title: 'Compare clubs', nodes: [
      h('header', { class: 'fc-lead' }, h('h1', null, 'Put two clubs side by side'), h('p', { class: 'fc-say' }, 'Every league meeting since 2000 and both ratings on one chart. Up to four clubs fit.'), add('Choose the first club')),
      section('Start with a rivalry', null, h('ul', { class: 'fc-index' }, start.map(([one, first, two, second]) => h('li', null, a(to.compare(one, two), `${first} against ${second}`))))),
    ] };
  }
  const drawers = [];
  const words = clubs.map((club, slot) => {
    const [button, box] = wordSearch(club.name, 'choose another club', picker({ label: `Instead of ${club.name}`, placeholder: 'Club name', exclude: () => chosen, onpick: (option) => go(chosen.map((slug, position) => (position === slot ? option.key : slug))) }));
    drawers.push(box);
    return [slot ? (clubs.length === 2 ? ' against ' : slot === clubs.length - 1 ? ' and ' : ', ') : null, tick(club.slug), button];
  });
  const [more, moreBox] = clubs.length > 1 && clubs.length < MAX ? wordSearch('Add a club', 'to this comparison', add('Add a club')) : [];
  more?.classList.replace('fc-word', 'fc-button');
  const extra = clubs.length > 2 ? clubs.map((club) => h('button', { type: 'button', class: 'fc-button', onclick: () => go(chosen.filter((slug) => slug !== club.slug)) }, `Remove ${club.name}`)) : null;
  const nodes = [ask('Clubs', words, clubs.length === 1 ? ' against …' : null), drawers];
  const rated = clubs.filter((club) => club.elo.length);
  const shared = await onOneScale(clubs, rated);
  if (clubs.length === 1) nodes.push(opening({ title: `Who should ${clubs[0].name} meet?`, say: ['Choose a second club to see every league meeting and both ratings.'], chart: add('Second club') }));
  else {
    const pair = clubs.length === 2 ? meetings(clubs[0], clubs[1], index) : null;
    if (pair?.path.length) nodes.push(opening({ ...pair.story, chart: pair.chart, after: pair.note }), pair.list);
    else nodes.push(opening({ title: clubs.length === 2 ? pair.story.title : groupLead({ clubs: clubs.map((club) => club.name), rows: shared.now, estimated: shared.estimated }), say: [shared.text], chart: rated.length ? shared.chart : null }));
    if (pair?.path.length && rated.length) nodes.push(section(shared.estimated ? 'Ratings on the European scale' : 'Ratings over the years', shared.text, shared.chart));
  }
  if (more || extra) nodes.push(h('div', { class: 'fc-compare' }, more, extra), moreBox);
  nodes.push(section('Side by side', 'League matches in this data.', table('Side by side', [{ label: '', get: (row) => row[0] }, ...clubs.map((club, position) => ({ label: club.name, num: true, get: (row) => row[1][position] }))], facts(clubs, index))));
  return { title: clubs.length > 1 ? clubs.map((club) => club.name).join(' v ') : `Compare ${clubs[0].name}`, nodes: nodes.filter(Boolean) };
}

/** Clubs of one country share a scale; clubs of different countries only from the day their countries can be placed. */
async function onOneScale(clubs, rated) {
  const line = (club, points) => ({ name: club.name, slot: clubs.indexOf(club), points });
  const height = (width) => (width > 700 ? 440 : 320);
  const now = (lines) => { const last = lines.map(([club, points]) => ({ club, end: points.at(-1) })); return lines.length === clubs.length && last.every(({ end }) => end?.[1] != null && end[0] === last[0].end[0]) ? last.map(({ club, end }) => ({ name: club.name, value: Math.round(end[1]) })) : null; };
  if (new Set(rated.map((club) => club.country)).size <= 1) {
    const lines = rated.map((club) => [club, eloSeries(club)]);
    return { estimated: false, now: now(lines), text: 'Our own ratings from league results. 1,500 is the average club in the top division.', chart: rated.length ? eloChart('Ratings over the years', lines.map(([club, points]) => line(club, points)), { height }) : null };
  }
  const scale = await loadScale();
  const shift = (club) => eloSeries(club).filter(([snap]) => snap >= scale.from).map(([snap, value]) => { const level = levelAt(scale, club.country, snap); return [snap, value === null || level === null ? null : value + level]; });
  const placed = rated.map((club) => [club, shift(club)]);
  const left = placed.filter(([, points]) => !points.some(([, value]) => value !== null)).map(([club]) => club.name);
  return { estimated: true, now: now(placed), text: `League ratings moved by the level of each country, which we estimate from European cup matches since 2011. The gap between countries is uncertain by tens of points.${left.length ? ` There are too few cup matches to place ${names(left)}.` : ''}`,
    chart: eloChart('Estimated European ratings', placed.map(([club, points]) => line(club, points)), { reference: null, height }) };
}

/** Every league meeting of two clubs, and whether one may be missing from the data. */
function meetings(first, second, index) {
  const total = headToHead(first.rows, first.rivals.findIndex(([slug]) => slug === second.slug));
  const home = (item) => (item[M.home] ? [first, second] : [second, first]);
  const score = (item) => (item[M.gf] == null ? 'void' : item[M.home] ? `${item[M.gf]}–${item[M.ga]}` : `${item[M.ga]}–${item[M.gf]}`);
  const path = leadPath(total.games.map((item) => ({ scored: item[M.gf], conceded: item[M.ga], item })));
  const leagues = [...new Set(total.games.map((item) => first.seasons[item[M.season]][S.league]))].map((id) => index.leagues.find((league) => league.id === id));
  const met = Map.groupBy(total.games, (item) => first.seasons[item[M.season]][S.season]);
  const gone = leagues.flatMap((league) => league.missing);
  const thin = leagues.flatMap((league) => league.seasons.filter(([season, , , , state]) => state === 'partial' && (met.get(season)?.length ?? 0) < 2 && [first, second].every((club) => club.seasons.some((row) => row[S.season] === season && row[S.league] === league.id))).map(([season]) => season));
  const story = pairLead({ first: first.name, second: second.name, path, holes: gone.length + thin.length > 0 });
  const split = ([w, d, l]) => `${w} won, ${d} drawn, ${l} lost`;
  const every = table('Every meeting', [
    { label: 'Date', class: 'nowrap', get: (item) => { const [league, season] = first.seasons[item[M.season]]; const [one, two] = home(item); return a(to.match(league, season, item[M.day], one.slug, two.slug), dayDate(item[M.day])); } }, { label: 'Home', get: (item) => home(item)[0].name }, { label: 'Score', num: true, class: 'strong', get: score }, { label: 'Away', get: (item) => home(item)[1].name },
  ], total.games.toReversed());
  every.classList.add('fc-long');
  const label = (list) => names(list.map(seasonLabel).sort());
  return {
    path, story,
    note: h('p', { class: 'fc-note' }, `${first.name} at home: ${split(total.home)}. Away: ${split(total.away)}. Goals ${total.gf}–${total.ga}.`, gone.length ? ` ${label(gone)} ${gone.length === 1 ? 'is' : 'are'} missing from the data.` : '', thin.length ? ` ${label(thin)} ${thin.length === 1 ? 'is' : 'are'} incomplete, so a meeting may be missing.` : ''),
    chart: path.length > 1 ? leadChart({ label: `Lead in league wins between ${first.name} and ${second.name}`, names: [first.name, second.name], path: path.map(({ item, lead }) => ({ lead, date: dayDate(item[M.day]), year: dayToIso(item[M.day]).slice(0, 4), result: `${home(item)[0].name} ${score(item)} ${home(item)[1].name}` })) }) : null,
    list: section('Every meeting', null, every),
  };
}

function facts(clubs, index) {
  const perMatch = (club, key, text = (value) => value.toFixed(2)) => (sum(club, S.p) ? text(sum(club, key) / sum(club, S.p)) : '–');
  const each = (label, get) => [label, clubs.map(get)];
  const points = (club) => club.elo.flatMap(([start, values]) => values.map((value, offset) => [start + offset, value]));
  const sum = (club, key) => club.seasons.reduce((total, row) => total + row[key], 0);
  const top = (club) => club.seasons.filter((row) => row[S.pos] === 1 && (row[S.status] === 'full' || row[S.status] === 'short'));
  return [
    each('Latest rating', (club) => { const last = points(club).at(-1); return last ? [num(last[1]), last[0] === index.lastSnap ? '' : h('small', null, ` ${snapDate(last[0])}`)] : '–'; }),
    each('Highest rating', (club) => { const best = points(club).reduce((p, q) => (!p || q[1] > p[1] ? q : p), null); return best ? [num(best[1]), h('small', null, ` ${snapDate(best[0])}`)] : '–'; }),
    each('Matches', (club) => num(sum(club, S.p))), each('Won', (club) => perMatch(club, S.w, percent)), each('Points per match', (club) => perMatch(club, S.pts)), each('Goals per match', (club) => perMatch(club, S.gf)), each('Conceded per match', (club) => perMatch(club, S.ga)),
    each('Seasons on top of a computed table', (club) => (top(club).length ? h('details', null, h('summary', null, String(top(club).length)), top(club).map((row) => h('div', null, a(to.league(row[S.league], row[S.season]), `${index.leagues.find((league) => league.id === row[S.league])?.name ?? row[S.league]} ${seasonLabel(row[S.season])}`)))) : '0')),
    each('Page', (club) => clubLink(club.slug, 'Open')),
  ];
}
