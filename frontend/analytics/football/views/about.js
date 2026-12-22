import { loadIndex } from '../data.js';
import { a, h, isoDate, num, percent, seasonLabel, section, snapDate, table, to } from '../dom.js';

const COLUMNS = [['ht', 'Half-time'], ['odds', '1X2 odds'], ['over', 'Goals odds'], ['line', 'Handicap'], ['shots', 'Shots'], ['corners', 'Corners'], ['fouls', 'Fouls'], ['cards', 'Cards']];
const out = (href, text) => a(href, text, { target: '_blank', rel: 'noopener noreferrer' });

export async function about() {
  const index = await loadIndex();
  const { repairs, source } = index;
  const gaps = index.leagues.filter((league) => league.missing.length);
  const partial = index.leagues.flatMap((league) => league.seasons.filter((row) => row[4] === 'partial').map((row) => [league, row]));
  return {
    title: 'About the data',
    nodes: [
      h('header', { class: 'fc-head' }, h('h1', null, 'About the data'), h('p', { class: 'fc-sub' }, `${num(index.counts.matches)} league matches up to ${isoDate(index.through)}, and our own Elo ratings computed from them.`)),
      section('What each league has', 'Share of matches with a value, and the first season that has one. An empty cell means none. Missing values are never counted as zero.', table('Coverage by league', [
        { label: 'League', get: (league) => a(to.league(league.id), league.name) }, { label: 'Matches', num: true, get: (league) => num(league.matches), sort: (league) => league.matches }, { label: 'From', class: 'nowrap', get: (league) => isoDate(league.from), sort: (league) => league.from }, { label: 'To', class: 'nowrap', get: (league) => isoDate(league.to), sort: (league) => league.to },
        ...COLUMNS.map(([key, label]) => ({ label, num: true, get: (league) => { const [count, from] = league.coverage[key]; return count ? [percent(count / league.matches), h('small', null, ` ${seasonLabel(from).slice(0, 4)}`)] : ''; }, sort: (league) => league.coverage[key][0] / league.matches })),
      ], index.leagues)),
      section('How we rate clubs', null, h('ul', { class: 'fc-prose' },
        h('li', null, h('b', null, 'Only results count. '), 'Every rating here is our own calculation from the league results on these pages. No other rating is used.'),
        h('li', null, h('b', null, 'After each match '), 'the winner takes points from the loser. A surprise moves more points than an expected result, and a big win more than a narrow one. Home advantage is learned separately for each country.'),
        h('li', null, h('b', null, 'One scale per country. '), '1,500 is always the average club in the top division at the start of a season, so a rating says how far a club stands above its own league.'),
        h('li', null, h('b', null, 'Between countries '), `we use ${num(index.counts.cups)} European cup matches since 2011 to estimate how far apart the leagues are. Before ${snapDate(index.scaleFrom)} there are too few to compare countries, so we do not.`),
        h('li', null, h('b', null, 'How good is it? '), 'On 126,254 matches from 2015 on that were kept out of the tuning, the likeliest result came true 49.0% of the time, against 50.3% for the bookmaker’s odds and 43.8% for simply using each league’s past shares.'),
        h('li', null, h('b', null, 'What it cannot see: '), 'transfers, injuries and domestic cups. Missing seasons make the ratings after them less certain.'))),
      section('What we corrected', null, h('ul', { class: 'fc-prose' },
        h('li', null, h('b', null, 'Swapped dates. '), `In the 16 leagues that start in 2012 the first version of the data swaps day and month when the day is 12 or lower. We swapped ${num(repairs.swappedDates)} dates back.`),
        h('li', null, h('b', null, 'Club names. '), 'Spelling variants and documented renames are merged. Clubs that were refounded or merged stay separate.'),
        h('li', null, h('b', null, 'Impossible values. '), `${num(repairs.limited)} values, such as 145 fouls by one side, are treated as missing.`),
        h('li', null, h('b', null, 'Awarded results. '), `${num(repairs.awarded)} results that look awarded or voided count in tables but not in records, averages or runs. We recognise them by a missing half-time score and statistics.`))),
      section('What to be careful with', null, h('ul', { class: 'fc-prose' },
        h('li', null, h('b', null, 'Tables are computed. '), 'Points deductions, head-to-head tie-breaks and some play-off rules are not applied.'),
        h('li', null, h('b', null, 'Seasons with no matches: '), gaps.map((league, position) => [position ? '; ' : '', `${league.name} ${league.missing.map(seasonLabel).join(', ')}`]), '.'),
        h('li', null, h('b', null, 'No result: '), `${num(repairs.noResult)} matches are listed without a score.`),
        h('li', null, h('b', null, 'Not in the data: '), 'players, scorers, line-ups, transfers, domestic cups and live scores.')),
      h('details', null, h('summary', null, `${partial.length} incomplete seasons`), h('ul', { class: 'fc-plain' }, partial.map(([league, row]) => h('li', null, a(to.league(league.id, row[0]), `${league.name} ${seasonLabel(row[0])}`), ` ${num(row[1])} of ${num(row[2])} matches`))))),
      section('Sources and credit', null, h('ul', { class: 'fc-prose' },
        h('li', null, h('b', null, 'Dataset: '), out('https://github.com/xgabora/Club-Football-Match-Data-2000-2025', 'Club Football Match Data'), ' by Adam Gábor (2026), MIT licence, copyright 2025 xgabora. Source version ', h('code', null, source.commit.slice(0, 7)), '.'),
        h('li', null, h('b', null, 'Results, statistics and odds: '), out('https://www.football-data.co.uk/', 'Football-Data.co.uk'), '. The site offers its data for private, non-commercial use.'),
        h('li', null, h('b', null, 'European cup matches: '), out('https://github.com/openfootball/champions-league', 'openfootball'), ', public domain (CC0).'),
        h('li', null, h('b', null, 'Raw files and build script: '), out('https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/analytics/football', 'our repository'), '.')),
      h('p', { class: 'fc-note' }, 'Aizanoi Analytics is not affiliated with any league, club or data provider named here. Odds are shown as historical data and are not betting advice.')),
    ],
  };
}
