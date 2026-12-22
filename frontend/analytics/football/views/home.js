import { COL } from '../core.js';
import { load, loadIndex, loadSeason } from '../data.js';
import { a, clubLink, dayDate, h, isoDate, num, section, snapDate, table, tile, to } from '../dom.js';
import { picker } from '../picker.js';

const BIG = ['E0', 'SP1', 'I1', 'D1', 'F1', 'T1'];

export async function home() {
  const index = await loadIndex();
  const [elo, ...seasons] = await Promise.all([load('elo/history'), ...BIG.map((id) => loadSeason(id, index.leagues.find((league) => league.id === id).seasons.at(-1)[0]))]);
  const top = elo.countries.TUR.yearly.at(-1)[1];
  const europe = elo.europe.yearly.at(-1)[1];

  const latest = seasons.map((season) => {
    const league = index.leagues.find((item) => item.id === season.league);
    const last = season.rows.slice(-3).reverse();
    return h('article', { class: 'fc-mini' }, h('h3', null, a(to.league(league.id, season.season), league.name)), h('ul', null, last.map((row) => matchLine(season, row))));
  });

  const byCountry = Map.groupBy(index.leagues, (league) => league.country);
  const group = (current) => [...byCountry].filter(([, list]) => list[0].current === current).sort((p, q) => index.countries[p[0]].localeCompare(index.countries[q[0]]))
    .map(([country, list]) => h('li', null, h('b', null, index.countries[country]), h('span', null, list.map((league) => a(to.league(league.id), league.name)))));

  const ended = group(false);

  return {
    title: 'Football centre',
    nodes: [
      h('header', { class: 'fc-hero' }, h('p', { class: 'fc-kicker' }, 'Aizanoi Analytics'), h('h1', null, 'Football centre'),
        h('p', { class: 'fc-lede' }, `Every league match, table and club rating from 2000 to ${isoDate(index.through)}, in 38 leagues.`),
        picker({ label: 'Find a club or a league', placeholder: 'Galatasaray, Serie A, Leeds…', leagues: true, onpick: (option) => { location.hash = option.kind === 'club' ? to.club(option.key) : to.league(option.key); } })),
      h('div', { class: 'fc-tiles' }, tile('Matches', num(index.counts.matches)), tile('Clubs', num(index.counts.clubs)), tile('Leagues', num(index.counts.leagues), `${index.leagues.filter((league) => league.current).length} with a season under way`), tile('Results through', isoDate(index.through), 'Not a live score service')),
      h('div', { class: 'fc-two' },
        section('Strongest clubs', `Our Elo rating on ${snapDate(index.lastSnap)}. Places across Europe are estimates.`, ranked('Europe', europe), ranked('Süper Lig', top), h('p', { class: 'fc-more' }, a('#/elo', 'All ratings, any date'))),

        section('Latest results in the data', null, h('div', { class: 'fc-minis' }, latest))),
      section('Leagues', null, h('h3', null, 'Current leagues'), h('ul', { class: 'fc-index' }, group(true)), ended.length ? [h('h3', null, 'Leagues that have not been updated yet'), h('p', { class: 'fc-note' }, 'These have results and 1X2 odds from 2012 to autumn 2024, with no shots, corners or cards.'), h('ul', { class: 'fc-index' }, ended)] : null),
    ],
  };
}

const ranked = (title, rows) => [h('h3', null, title), table(`${title}, top clubs by Elo`, [
  { label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Club', get: ([slug, name]) => clubLink(slug, name) }, { label: 'Elo', num: true, get: (row) => num(row[3]) },
], rows)];

export function matchLine(season, row) {
  const [homeSlug, homeName] = season.clubs[row[COL.home]];
  const [awaySlug, awayName] = season.clubs[row[COL.away]];
  return h('li', { class: 'fc-line' }, h('a', { href: to.match(season.league, season.season, row[COL.day], homeSlug, awaySlug) },
    h('span', { class: 'when' }, dayDate(row[COL.day])), h('span', { class: 'home' }, homeName), h('b', null, row[COL.fh] == null ? 'void' : `${row[COL.fh]}–${row[COL.fa]}`), h('span', { class: 'away' }, awayName)));
}
