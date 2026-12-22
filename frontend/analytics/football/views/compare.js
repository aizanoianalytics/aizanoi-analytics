import { headToHead } from '../core.js';
import { levelAt, loadClub, loadIndex, loadScale } from '../data.js';
import { a, clubLink, dayDate, empty, h, num, percent, seasonLabel, section, snapDate, splitBar, table, to } from '../dom.js';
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
  const names = clubs.map((club) => club.slug);
  const bar = h('div', { class: 'fc-compare' }, clubs.map((club, slot) => h('span', { class: `fc-chip s${slot + 1}` }, club.name, h('button', { type: 'button', 'aria-label': `Remove ${club.name}`, onclick: () => go(names.filter((slug) => slug !== club.slug)) }, '×'))), clubs.length < MAX ? picker({ label: clubs.length ? 'Add a club' : 'Choose the first club', placeholder: 'Club name', exclude: () => names, onpick: (option) => go([...names, option.key]) }) : null);
  const nodes = [h('header', { class: 'fc-head' }, h('h1', null, clubs.length > 1 ? clubs.map((club) => club.name).join(' v ') : 'Compare clubs'), h('p', { class: 'fc-sub' }, 'Up to four clubs. The first two also get their head-to-head record.')), bar];
  if (!clubs.length) {
    nodes.push(section('Start with a rivalry', null, h('ul', { class: 'fc-index' }, [[['galatasaray', 'Galatasaray'], ['fenerbahce', 'Fenerbahçe']], [['real-madrid', 'Real Madrid'], ['barcelona', 'Barcelona']], [['liverpool', 'Liverpool'], ['manchester-united', 'Manchester United']], [['ac-milan', 'AC Milan'], ['inter', 'Inter']], [['celtic', 'Celtic'], ['rangers', 'Rangers']]].map((pair) => h('li', null, a(to.compare(...pair.map(([slug]) => slug)), pair.map(([, name]) => name).join(' v ')))))));
    return { title: 'Compare clubs', nodes };
  }
  const rated = clubs.filter((club) => club.elo.length);
  if (rated.length) nodes.push(await ratings(clubs, rated));
  if (clubs.length > 1) nodes.push(meetings(clubs[0], clubs[1]));
  nodes.push(section('Side by side', 'League matches in this dataset.', table('Side by side', [{ label: '', get: (row) => row[0] }, ...clubs.map((club, position) => ({ label: club.name, num: true, get: (row) => row[1][position] }))], facts(clubs, index))));
  return { title: clubs.length > 1 ? clubs.map((club) => club.name).join(' v ') : `Compare ${clubs[0].name}`, nodes };
}

/** Clubs of one country share a scale; clubs of different countries only from the day their countries can be placed. */
async function ratings(clubs, rated) {
  const line = (club, points) => ({ name: club.name, slot: clubs.indexOf(club), points });
  if (new Set(rated.map((club) => club.country)).size === 1) return section('Elo rating', 'Our own rating from league results. 1,500 is the average club in the top division.', eloChart('Elo rating over time', rated.map((club) => line(club, eloSeries(club)))));
  const scale = await loadScale();
  const shift = (club) => eloSeries(club).filter(([snap]) => snap >= scale.from).map(([snap, value]) => { const level = levelAt(scale, club.country, snap); return [snap, value === null || level === null ? null : value + level]; });
  const placed = rated.map((club) => [club, shift(club)]);
  const left = placed.filter(([, points]) => !points.some(([, value]) => value !== null)).map(([club]) => club.name);
  return section('Elo rating on the European scale', `League ratings moved by the level of each country, which we estimate from European cup matches since ${snapDate(scale.from).slice(-4)}. The gap between countries is uncertain by tens of points.`,
    eloChart('Estimated European rating', placed.map(([club, points]) => line(club, points)), null), left.length ? h('p', { class: 'fc-note' }, `Too few cup matches to place ${left.join(', ')} beside the others.`) : null);
}

function meetings(first, second) {
  const total = headToHead(first.rows, first.rivals.findIndex(([slug]) => slug === second.slug));
  const title = `${first.name} v ${second.name}`;
  if (!total.games.length) return section(title, null, empty('These clubs have not met in a league match in this dataset.'));
  const home = (item) => (item[M.home] ? [first, second] : [second, first]);
  const split = ([w, d, l]) => `${w} won, ${d} drawn, ${l} lost`;
  return section(title, `${num(total.p)} league ${total.p === 1 ? 'meeting' : 'meetings'} with a result. Goals ${total.gf}–${total.ga}.`,
    splitBar([{ label: first.name, value: total.w, tone: 'home' }, { label: 'Draws', value: total.d, tone: 'draw' }, { label: second.name, value: total.l, tone: 'away' }]),
    h('p', { class: 'fc-note' }, `${first.name} at home: ${split(total.home)}. Away: ${split(total.away)}.`),
    table(`${title}, every meeting`, [
      { label: 'Date', get: (item) => { const [league, season] = first.seasons[item[M.season]]; const [one, two] = home(item); return a(to.match(league, season, item[M.day], one.slug, two.slug), dayDate(item[M.day])); } }, { label: 'Home', get: (item) => home(item)[0].name }, { label: 'Score', num: true, class: 'strong', get: (item) => (item[M.gf] == null ? 'void' : item[M.home] ? `${item[M.gf]}–${item[M.ga]}` : `${item[M.ga]}–${item[M.gf]}`) }, { label: 'Away', get: (item) => home(item)[1].name },
    ], total.games.toReversed()));
}

function facts(clubs, index) {
  const each = (label, get) => [label, clubs.map(get)];
  const points = (club) => club.elo.flatMap(([start, values]) => values.map((value, offset) => [start + offset, value]));
  const sum = (club, key) => club.seasons.reduce((total, row) => total + row[key], 0);
  const top = (club) => club.seasons.filter((row) => row[S.pos] === 1 && (row[S.status] === 'full' || row[S.status] === 'short'));
  return [
    each('Latest league Elo', (club) => { const last = points(club).at(-1); return last ? [num(last[1]), last[0] === index.lastSnap ? '' : h('small', null, ` ${snapDate(last[0])}`)] : '–'; }),
    each('Highest league Elo', (club) => { const best = points(club).reduce((p, q) => (!p || q[1] > p[1] ? q : p), null); return best ? [num(best[1]), h('small', null, ` ${snapDate(best[0])}`)] : '–'; }),
    each('Matches', (club) => num(sum(club, S.p))), each('Won', (club) => percent(sum(club, S.w) / sum(club, S.p))), each('Points per match', (club) => (sum(club, S.pts) / sum(club, S.p)).toFixed(2)), each('Goals per match', (club) => (sum(club, S.gf) / sum(club, S.p)).toFixed(2)), each('Conceded per match', (club) => (sum(club, S.ga) / sum(club, S.p)).toFixed(2)),
    each('Seasons on top of a computed table', (club) => (top(club).length ? h('details', null, h('summary', null, String(top(club).length)), top(club).map((row) => h('div', null, a(to.league(row[S.league], row[S.season]), `${row[S.league]} ${seasonLabel(row[S.season])}`)))) : '0')),
    each('Page', (club) => clubLink(club.slug, 'Open')),
  ];
}
