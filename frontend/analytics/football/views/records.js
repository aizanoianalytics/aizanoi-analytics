import { load, loadIndex } from '../data.js';
import { a, clubLink, dayDate, h, leagueOptions, seasonLabel, section, select, table, to } from '../dom.js';

const GAMES = [['margin', 'Biggest wins', null, null], ['goals', 'Most goals in a match', null, null], ['comeback', 'Biggest comebacks to win', 'Half-time', 'Won after trailing at half-time.'], ['oddsUpset', 'Biggest upsets by odds', 'Odds', 'The winner’s price before the match.'], ['eloUpset', 'Biggest upsets by Elo', 'Elo gap', 'How far the winner was rated below the loser.'], ['cards', 'Most cards in a match', 'Cards', 'Yellow and red cards added together.']];
const CAMPAIGNS = [['bestPoints', 'Best seasons', 'Pts/match', 10], ['worstPoints', 'Worst seasons', 'Pts/match', 10], ['bestAttack', 'Best attacks', 'Goals/match', 8], ['bestDefence', 'Best defences', 'Conceded/match', 9]];
const RUNS = [['wins', 'Winning runs'], ['unbeaten', 'Unbeaten runs'], ['winless', 'Runs without a win'], ['losses', 'Losing runs']];

export async function records(wanted) {
  const index = await loadIndex();
  const names = new Map(index.leagues.map((league) => [league.id, league.name]));
  const scope = names.has(wanted) ? wanted : 'ALL';
  const file = await load(`r/${scope}`);
  const league = scope === 'ALL' ? [{ label: 'League', wide: true, get: (row) => names.get(row[0]) }] : [];
  return {
    title: scope === 'ALL' ? 'Records' : `${names.get(scope)} records`,
    nodes: [
      h('header', { class: 'fc-head' }, h('h1', null, scope === 'ALL' ? 'Records' : `${names.get(scope)} records`), h('p', { class: 'fc-sub' }, 'Records within this dataset, from 2000 on. Awarded results are left out.'), h('div', { class: 'fc-bar' }, select('League', [['ALL', 'All 38 leagues'], ...leagueOptions(index)], scope, (key) => { location.hash = to.records(key === 'ALL' ? null : key); }))),
      h('div', { class: 'fc-two' }, GAMES.filter(([key]) => file[key].length).map(([key, title, extra, note]) => section(title, note, table(title, [
        { label: 'Match', get: ([id, season, day, homeSlug, homeName, awaySlug, awayName, fh, fa]) => a(to.match(id, season, day, homeSlug, awaySlug), `${homeName} ${fh}–${fa} ${awayName}`) }, { label: 'Date', get: (row) => dayDate(row[2]) }, ...league, ...(extra ? [{ label: extra, num: true, class: 'strong', get: (row) => (key === 'oddsUpset' ? row[9].toFixed(2) : row[9]) }] : []),
      ], file[key])))),
      h('div', { class: 'fc-two' }, CAMPAIGNS.filter(([key]) => file[key].length).map(([key, title, unit]) => section(title, 'Per match, so seasons of different length compare. Incomplete seasons are left out.', table(title, [{ label: 'Club', get: (row) => clubLink(row[2], row[3]) }, { label: 'Season', get: (row) => [a(to.league(row[0], row[1]), seasonLabel(row[1])), scope === 'ALL' ? h('small', null, ` ${names.get(row[0])}`) : ''] }, { label: 'W-D-L', num: true, wide: true, get: (row) => `${row[5]}-${row[6]}-${row[7]}` }, { label: 'Goals', num: true, wide: true, get: (row) => `${row[8]}–${row[9]}` }, { label: unit, num: true, class: 'strong', get: (row) => row[11].toFixed(2) }], file[key])))),
      h('div', { class: 'fc-two' }, RUNS.map(([key, title]) => section(title, 'Matches in one league. Leaving the league or an incomplete season ends a run.', table(title, [{ label: 'Club', get: (row) => clubLink(row[1], row[2]) }, ...league, { label: 'Dates', get: (row) => `${dayDate(row[4])} to ${dayDate(row[5])}` }, { label: 'Matches', num: true, class: 'strong', get: (row) => row[3] }], file[key])))),
    ],
  };
}
