import { COL } from '../core.js';
import { loadElo, loadIndex, loadSeason } from '../data.js';
import { a, banner, clubLink, dayDate, h, isoDate, num, section, snapDate, table, tile, to } from '../dom.js';
import { picker } from '../picker.js';

const BIG = ['E0', 'SP1', 'I1', 'D1', 'F1', 'T1'];

export async function home() {
  const index = await loadIndex();
  const year = Number(index.through.slice(0, 4));
  const [elo, ...seasons] = await Promise.all([loadElo(year), ...BIG.map((id) => loadSeason(id, index.leagues.find((league) => league.id === id).seasons.at(-1)[0]))]);
  const top = elo.clubs.map((club, row) => [club, elo.rows[row].at(-1)]).filter(([, value]) => value !== null).sort((p, q) => q[1] - p[1]).slice(0, 10);

  const latest = seasons.map((season) => {
    const league = index.leagues.find((item) => item.id === season.league);
    const last = season.rows.slice(-3).reverse();
    return h('article', { class: 'fc-mini' }, h('h3', null, a(to.league(league.id, season.season), league.name)), h('ul', null, last.map((row) => matchLine(season, row))));
  });

  const byCountry = Map.groupBy(index.leagues, (league) => league.country);
  const group = (extra) => [...byCountry].filter(([, list]) => list[0].extra === extra).sort((p, q) => index.countries[p[0]].localeCompare(index.countries[q[0]]))
    .map(([country, list]) => h('li', null, h('b', null, index.countries[country]), h('span', null, list.map((league) => a(to.league(league.id), league.name)))));

  return {
    title: 'Football centre',
    nodes: [
      h('header', { class: 'fc-hero' }, h('p', { class: 'fc-kicker' }, 'Aizanoi Analytics'), h('h1', null, 'Football centre'),
        h('p', { class: 'fc-lede' }, `Every league match, table and club rating from 2000 to ${isoDate(index.through)}, in 38 leagues.`),
        picker({ label: 'Find a club or a league', placeholder: 'Galatasaray, Serie A, Leeds…', leagues: true, onpick: (option) => { location.hash = option.kind === 'club' ? to.club(option.key) : to.league(option.key); } })),
      h('div', { class: 'fc-tiles' }, tile('Matches', num(index.counts.matches)), tile('Clubs', num(index.counts.clubs)), tile('Leagues', num(index.counts.leagues), '22 current, 16 to autumn 2024'), tile('Results through', isoDate(index.through), 'Not a live score service')),
      h('div', { class: 'fc-two' },
        section('Strongest clubs', `Elo rating on ${snapDate(index.lastSnap)}, for the 11 countries still covered.`, table('Top ten clubs by Elo', [
          { label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Club', get: ([club]) => clubLink(club[0], club[1]) }, { label: 'Country', wide: true, get: ([club]) => index.countries[club[2]] }, { label: 'Elo', num: true, get: ([, value]) => num(Math.round(value)) },
        ], top), h('p', { class: 'fc-more' }, a('#/elo', 'All ratings, any date'))),
        section('Latest results in the data', null, h('div', { class: 'fc-minis' }, latest))),
      section('Leagues', null, h('h3', null, 'Current leagues'), h('ul', { class: 'fc-index' }, group(false)), h('h3', null, 'Leagues that end in autumn 2024'), h('p', { class: 'fc-note' }, 'The source has results and 1X2 odds for these from 2012, with no shots, corners or cards.'), h('ul', { class: 'fc-index' }, group(true))),
      banner('Ratings after ', isoDate('2025-06-01'), ' are the dataset author’s own continuation, not ClubElo’s. ', a('#/data', 'How far to trust each number'), '.'),
    ],
  };
}

export function matchLine(season, row) {
  const [homeSlug, homeName] = season.clubs[row[COL.home]];
  const [awaySlug, awayName] = season.clubs[row[COL.away]];
  return h('li', { class: 'fc-line' }, h('a', { href: to.match(season.league, season.season, row[COL.day], homeSlug, awaySlug) },
    h('span', { class: 'when' }, dayDate(row[COL.day])), h('span', { class: 'home' }, homeName), h('b', null, row[COL.fh] == null ? 'void' : `${row[COL.fh]}–${row[COL.fa]}`), h('span', { class: 'away' }, awayName)));
}

