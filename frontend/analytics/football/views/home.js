import { COL, dayToIso, outcome } from '../core.js';
import { load, loadClub, loadIndex, loadSeason } from '../data.js';
import { a, ask, h, isoDate, num, opening, section, snapDate, table, clubLink, to, ways, word } from '../dom.js';
import { ratingsLead } from '../headlines.js';
import { picker } from '../picker.js';
import { eloChart, eloSeries } from './club.js';

const BIG = ['T1', 'E0', 'SP1', 'I1', 'D1', 'F1'];
let country = 'TUR';

export async function home() {
  const index = await loadIndex();
  const [elo, ...seasons] = await Promise.all([load('elo/history'), ...BIG.map((id) => loadSeason(id, index.leagues.find((league) => league.id === id).seasons.at(-1)[0]))]);
  const lead = h('div', { 'aria-live': 'polite' });
  const draw = async () => {
    const [snap, rows] = elo.countries[country].yearly.at(-1);
    const top = rows.slice(0, 4);
    const clubs = await Promise.all(top.map(([slug]) => loadClub(slug)));
    lead.replaceChildren(opening({ ...ratingsLead({ rows: rows.map(([, name, , value]) => ({ name, value })), place: index.countries[country], date: snapDate(snap), latest: true }), chart: eloChart(`Ratings of the top four in ${index.countries[country]}`, clubs.map((club) => ({ name: club.name, points: eloSeries(club) })), { height: (width) => (width > 700 ? 440 : 320) }) }));
  };
  await draw();
  const nations = Object.keys(elo.countries).filter((key) => elo.countries[key].yearly.at(-1)[1].length && index.leagues.some((league) => league.country === key && league.current)).sort((p, q) => index.countries[p].localeCompare(index.countries[q]));

  const latest = seasons.map((season) => {
    const league = index.leagues.find((item) => item.id === season.league);
    return h('article', { class: 'fc-mini' }, h('h3', null, a(to.league(league.id, season.season), league.name)), h('ul', null, season.rows.slice(-3).reverse().map((row) => matchLine(season, row))), h('p', { class: 'fc-note' }, `Last played ${isoDate(dayToIso(season.rows.at(-1)[COL.day]))}.`));
  });

  const byCountry = Map.groupBy(index.leagues, (league) => league.country);
  const running = [...byCountry].filter(([, list]) => list.some((league) => league.current)).sort((p, q) => index.countries[p[0]].localeCompare(index.countries[q[0]]))
    .map(([code, list]) => h('li', null, h('b', null, index.countries[code]), h('span', null, list.map((league) => a(to.league(league.id), league.name)))));
  const ended = index.leagues.filter((league) => !league.current);

  return {
    title: 'Football centre',
    nodes: [
      ask('Country', 'Who leads ', word('Country', nations.map((key) => [key, index.countries[key]]), country, (key) => { country = key; draw(); }), '?'),
      lead,
      h('div', { class: 'fc-two' },
        section('Find a club or a league', `${num(index.counts.leagues)} leagues, ${num(index.counts.clubs)} clubs and ${num(index.counts.matches)} matches since 2000.`, picker({ label: 'Name', placeholder: 'Galatasaray, Serie A, Leeds…', leagues: true, onpick: (option) => { location.hash = option.kind === 'club' ? to.club(option.key) : to.league(option.key); } })),
        section('Strongest in Europe', `Estimated from results on ${snapDate(index.lastSnap)}.`, table('Europe, top clubs by estimated rating', [{ label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Club', get: ([slug, name]) => clubLink(slug, name) }, { label: 'Country', get: ([, , code]) => index.countries[code] }, { label: 'Rating', num: true, class: 'strong', get: (row) => num(row[3]) }], elo.europe.yearly.at(-1)[1]), h('p', { class: 'fc-more' }, a('#/elo', 'All ratings, any date')))),
      section('Three things to play with', null, ways([['#/arena', 'Prediction arena', 'who forecasts matches best'], ['#/simulator', 'Season simulator', 'play a season from any day'], ['#/time-machine', 'Time machine', 'one season against another']])),
      section('Latest results in the data', `This is not a live score service. The results here run to ${isoDate(index.through)}.`, h('div', { class: 'fc-two' }, [0, 1].map((side) => h('div', { class: 'fc-minis' }, latest.filter((_, position) => position % 2 === side))))),
      section('Choose a league', null, h('ul', { class: 'fc-index' }, running)),
      ended.length ? section('Leagues without recent results', 'The source has stopped sending these.', h('ul', { class: 'fc-index' }, ended.map((league) => h('li', null, h('b', null, index.countries[league.country]), h('span', null, a(to.league(league.id), league.name), ` to ${isoDate(league.to)}`))))) : null,
    ],
  };
}

export function matchLine(season, row) {
  const [homeSlug, homeName] = season.clubs[row[COL.home]];
  const [awaySlug, awayName] = season.clubs[row[COL.away]];
  const result = outcome(row[COL.fh], row[COL.fa]);
  return h('li', { class: 'fc-line' }, h('a', { href: to.match(season.league, season.season, row[COL.day], homeSlug, awaySlug) },
    h('span', { class: result === 'H' ? 'home win' : 'home' }, homeName), h('b', { class: result ? null : 'none' }, result ? `${row[COL.fh]}–${row[COL.fa]}` : 'void'), h('span', { class: result === 'A' ? 'away win' : 'away' }, awayName)));
}
