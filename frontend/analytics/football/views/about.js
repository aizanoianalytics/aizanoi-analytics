import { loadIndex } from '../data.js';
import { the } from '../headlines.js';
import { a, h, isoDate, num, opening, percent, seasonLabel, section, snapDate, table, to } from '../dom.js';

const COLUMNS = [['ht', 'Half-time'], ['odds', '1X2 odds'], ['over', 'Goals odds'], ['line', 'Handicap'], ['shots', 'Shots'], ['corners', 'Corners'], ['fouls', 'Fouls'], ['cards', 'Cards']];
const out = (href, text) => a(href, text, { target: '_blank', rel: 'noopener noreferrer' });

/** One row of season marks per league, from 2000 to the latest season. */
function cover(index) {
  const start = (season) => Number(season.slice(0, 4));
  const last = Math.max(...index.leagues.flatMap((league) => league.seasons.map(([season]) => start(season))));
  const years = Array.from({ length: last - 1999 }, (_, step) => 2000 + step);
  const words = { full: 'complete', short: 'cut short', partial: 'matches missing', open: 'in progress', cut: 'stops mid-season', missing: 'no match in the source' };
  return h('ul', { class: 'fc-cover', vars: { '--count': String(years.length) } }, index.leagues.map((league) => {
    const state = new Map([...league.seasons.map(([season, , , , kind]) => [start(season), kind]), ...league.missing.map((season) => [start(season), 'missing'])]);
    const broken = [...league.seasons.filter((row) => row[4] === 'partial').map(([season]) => season), ...league.missing].sort();
    const kinds = { full: 'full', short: 'full', partial: 'partial', open: 'running', cut: 'running', missing: 'missing' };
    return h('li', null, a(to.league(league.id, null, null), league.name), h('span', { class: 'cells', role: 'img', 'aria-label': broken.length ? `Incomplete or missing: ${broken.map(seasonLabel).join(', ')}` : 'No gap' }, years.map((year) => h('i', { class: kinds[state.get(year)] ?? 'none', title: state.has(year) ? `${year}: ${words[state.get(year)]}` : null }))));
  }));
}

export async function about() {
  const index = await loadIndex();
  const { repairs, source } = index;
  const gaps = index.leagues.filter((league) => league.missing.length);
  const ended = index.leagues.filter((league) => !league.current);
  const partial = index.leagues.flatMap((league) => league.seasons.filter((row) => row[4] === 'partial').map((row) => [league, row]));
  const lost = partial.reduce((sum, [, row]) => sum + row[2] - row[1], 0);
  return {
    title: 'About the data',
    nodes: [
      opening({ title: `${num(index.counts.matches)} matches are here, and at least ${num(lost)} are not`, say: [`Each row is a league and each mark a season. Red marks are seasons with matches missing${gaps.length ? ' or no match at all' : ''}. Results run to ${isoDate(index.through)}, and every rating is computed from them.`],
        chart: [h('ul', { class: 'fc-legend' }, [['full', 'complete or cut short'], ['partial', 'matches missing'], ['missing', 'no match in the source'], ['running', 'not finished in the data']].filter(([key]) => key !== 'missing' || gaps.length).map(([key, text]) => h('li', null, h('i', { class: key }), text))), cover(index)] }),
      section('What each league has', 'Share of matches with a value, and the first season that has one. An empty cell means none. Missing values are never counted as zero.', table('Coverage by league', [
        { label: 'League', get: (league) => a(to.league(league.id), league.name) }, { label: 'Matches', num: true, get: (league) => num(league.matches), sort: (league) => league.matches }, { label: 'From', class: 'nowrap', get: (league) => isoDate(league.from), sort: (league) => league.from }, { label: 'To', class: 'nowrap', get: (league) => isoDate(league.to), sort: (league) => league.to },
        ...COLUMNS.map(([key, label]) => ({ label, num: true, get: (league) => { const [count, from] = league.coverage[key]; return count ? [percent(count / league.matches), h('small', null, ` ${seasonLabel(from).slice(0, 4)}`)] : ''; }, sort: (league) => league.coverage[key][0] / league.matches })),
      ], index.leagues)),
      section('How we rate clubs', null, h('ul', { class: 'fc-prose' },
        h('li', null, h('b', null, 'Only results count. '), 'Every rating here is our own calculation from the league results on these pages. No other rating is used.'),
        h('li', null, h('b', null, 'After each match '), 'the winner takes points from the loser. A surprise moves more points than an expected result, and a big win more than a narrow one. Home advantage is learned separately for each country.'),
        h('li', null, h('b', null, 'One scale per country. '), '1,500 is always the average club in the top division at the start of a season, so a rating says how far a club stands above its own league.'),
        h('li', null, h('b', null, 'Between countries '), `we use ${num(index.counts.cups)} European cup matches since 2011 to estimate how far apart the leagues are. Before ${snapDate(index.scaleFrom)} there are too few to compare countries, so we do not.`),
        h('li', null, h('b', null, 'How good is it? '), 'On 139,796 matches from 2015 on that were kept out of the tuning, the likeliest result came true 49.1% of the time, against 50.4% for the bookmaker’s odds and 43.9% for simply using each league’s past shares.'),
        h('li', null, h('b', null, 'What it cannot see: '), 'transfers, injuries and domestic cups. Missing seasons make the ratings after them less certain.'))),
      section('What we corrected', null, h('ul', { class: 'fc-prose' },
        h('li', null, h('b', null, 'Swapped dates. '), `In the 16 leagues that start in 2012 or later the first version of the data swaps day and month when the day is 12 or lower. We swapped ${num(repairs.swappedDates)} dates back.`),
        h('li', null, h('b', null, 'Club names. '), 'Spelling variants and documented renames are merged. Clubs that were refounded or merged stay separate.'),
        h('li', null, h('b', null, 'Impossible values. '), `${num(repairs.limited)} values, such as 145 fouls by one side, are treated as missing.`),
        h('li', null, h('b', null, 'Awarded results. '), `${num(repairs.awarded)} results that look awarded or voided count in tables but not in records, averages or runs. We recognise them by a missing half-time score and statistics.`))),
      section('What to be careful with', null, h('ul', { class: 'fc-prose' },
        h('li', null, h('b', null, 'Tables are computed. '), 'Points deductions, head-to-head tie-breaks and some play-off rules are not applied.'),
        gaps.length ? h('li', null, h('b', null, 'Seasons with no matches: '), gaps.map((league, position) => [position ? '; ' : '', `${league.name} ${league.missing.map(seasonLabel).join(', ')}`]), '.') : null,
        ended.length ? h('li', null, h('b', null, 'No recent results: '), ended.map((league, position) => [position ? '; ' : '', `${the(league.name)} stops on ${isoDate(league.to)}`]), '.') : null,
        h('li', null, h('b', null, 'Japan in 2026: '), 'the league moved to an autumn start, and the short tournament of that spring is not in the data.'),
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
