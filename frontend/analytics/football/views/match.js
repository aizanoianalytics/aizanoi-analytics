import { COL, dayToIso, headToHead, implied, matchKey, outcome } from '../core.js';
import { loadClub, loadIndex, loadSeason } from '../data.js';
import { a, ask, banner, clock, clubLink, dayDate, dayLong, fixed, formDots, h, num, opening, percent, seasonLabel, section, splitBar, table, to } from '../dom.js';
import { duel, leadChart } from '../charts.js';
import { leadPath, matchLead } from '../headlines.js';
import { M } from './club.js';

const STATS = [['sh', 'Shots'], ['th', 'Shots on target'], ['ch', 'Corners'], ['foh', 'Fouls'], ['yh', 'Yellow cards'], ['rh', 'Red cards']];
const STYLES = ['Low tempo, home side ahead', 'Low tempo, away side ahead', 'Home side dominant', 'Away side dominant', 'High tempo, balanced', 'Physical, balanced'];

export async function match(leagueId, season, key) {
  const index = await loadIndex();
  const info = index.leagues.find((item) => item.id === leagueId);
  if (!info?.seasons.some(([name]) => name === season)) return null;
  const data = await loadSeason(leagueId, season);
  const position = data.rows.findIndex((row) => matchKey(dayToIso(row[COL.day]), data.clubs[row[COL.home]][0], data.clubs[row[COL.away]][0]) === key);
  if (position < 0) return null;
  const row = data.rows[position];
  const get = (name, offset = 0) => row[COL[name] + offset] ?? null;
  const sides = [data.clubs[row[COL.home]], data.clubs[row[COL.away]]];
  const [homeClub, awayClub] = await Promise.all(sides.map(([slug]) => loadClub(slug)));
  const before = (club) => club.rows.filter((item) => item[M.day] < row[COL.day] && item[M.gf] != null && !item[M.awarded]).slice(-5).map((item) => (item[M.gf] > item[M.ga] ? 'W' : item[M.gf] < item[M.ga] ? 'L' : 'D'));
  const result = outcome(get('fh'), get('fa'));
  const awarded = data.awarded.includes(position);
  const chance = implied(get('o1'), get('ox'), get('o2'));
  const stats = STATS.filter(([name]) => get(name) !== null && get(name, 1) !== null).map(([name, label]) => ({ label, home: get(name), away: get(name, 1) }));
  const style = STYLES.map((name, offset) => ({ name, share: get('style', offset) })).filter((item) => item.share !== null).sort((p, q) => q.share - p.share);
  const rival = homeClub.rivals.findIndex(([slug]) => slug === sides[1][0]);
  const past = headToHead(homeClub.rows, rival).games.filter((item) => item[M.day] !== row[COL.day]);
  const meeting = (item) => { const [league, year] = homeClub.seasons[item[M.season]]; const [first, second] = item[M.home] ? [sides[0], sides[1]] : [sides[1], sides[0]]; const score = item[M.gf] == null ? 'void' : item[M.home] ? `${item[M.gf]}–${item[M.ga]}` : `${item[M.ga]}–${item[M.gf]}`; return { item, league, year, first, second, score }; };
  const price = (label, values, happened) => ({ label, values, happened });
  const odds = [price(sides[0][1], [get('o1'), get('m1'), chance?.home], result === 'H'), price('Draw', [get('ox'), get('mx'), chance?.draw], result === 'D'), price(sides[1][1], [get('o2'), get('m2'), chance?.away], result === 'A')];
  const goals = result ? get('fh') + get('fa') : null;
  const extra = [
    get('over') !== null && [`Over 2.5 goals`, fixed(get('over')), fixed(get('mover')), goals === null ? '' : goals > 2 ? 'happened' : ''], get('under') !== null && ['Under 2.5 goals', fixed(get('under')), fixed(get('munder')), goals === null ? '' : goals < 3 ? 'happened' : ''],
    get('line') !== null && [`${sides[0][1]} ${handicap(get('line'))}`, fixed(get('lineH')), '–', ''], get('line') !== null && [`${sides[1][1]} ${handicap(-get('line'))}`, fixed(get('lineA')), '–', ''],
  ].filter(Boolean);
  const path = leadPath(headToHead(homeClub.rows, rival).games.map((item) => ({ scored: item[M.gf], conceded: item[M.ga], day: item[M.day], home: item[M.home] })));
  // The large chart: this match when the source has its figures, otherwise what both sides did against each other.
  const chart = stats.length ? duel(stats, [sides[0][1], sides[1][1]])
    : [awarded || !result ? null : h('p', { class: 'fc-note' }, info.coverage.shots[0] ? `The source has no shots, corners or cards for this match. For this league they start in ${seasonLabel(info.coverage.shots[1])}.` : 'The source has no shots, corners or cards for this league.'),
      path.length >= 5 ? leadChart({ label: `League meetings of ${sides[0][1]} and ${sides[1][1]}, as wins ahead`, names: [sides[0][1], sides[1][1]], path: path.map((game) => ({ lead: game.lead, date: dayDate(game.day), year: dayToIso(game.day).slice(0, 4), result: game.home ? `${sides[0][1]} ${game.scored}–${game.conceded} ${sides[1][1]}` : `${sides[1][1]} ${game.conceded}–${game.scored} ${sides[0][1]}` })) }) : null];
  const elo = (name) => (get(name) === null ? 'not rated' : `rated ${num(get(name))}`);
  return {
    title: `${sides[0][1]} v ${sides[1][1]}, ${dayDate(row[COL.day])}`,
    nodes: [
      ask('Season of this match', a(to.league(leagueId, season, 'matches'), `${info.name} ${seasonLabel(season)}`, { class: 'fc-word' })),
      opening({ title: matchLead({ home: sides[0][1], away: sides[1][1], score: result ? [get('fh'), get('fa')] : null, half: get('hh') === null ? null : [get('hh'), get('ha')], chance, target: get('th') === null || get('ta') === null ? null : [get('th'), get('ta')], awarded, neutral: data.playoffs.includes(position) }),
        chart: [h('p', { class: 'fc-score' }, clubLink(...sides[0]), h('b', { class: result ? 'result' : null }, result ? `${get('fh')}–${get('fa')}` : 'v'), clubLink(...sides[1])),
          h('p', { class: 'fc-sub' }, [dayLong(row[COL.day]), clock(row[COL.time]) && `${clock(row[COL.time])} UK time`, get('hh') !== null && `half-time ${get('hh')}–\u2060${get('ha')}`].filter(Boolean).join(', '), '.')],
        after: [awarded ? banner('This result was awarded or the match voided. The source has a score but no half-time score or statistics.') : result ? null : banner('The source lists this match without a result.'), chart] }),
      section('Before kick-off', 'Our ratings and the last five league results of each club.', h('dl', { class: 'fc-versus' }, h('div', null, h('dt', null, sides[0][1]), h('dd', null, elo('eh'), formDots(before(homeClub)))), h('div', null, h('dt', null, sides[1][1]), h('dd', null, elo('ea'), formDots(before(awayClub)))))),
      chance ? section('Odds before the match', `Historical prices, shown as data. The bookmaker’s margin was ${percent(chance.margin, 1)}; the implied chance has it removed.`, h('div', { class: 'fc-two' }, table('Match odds', [{ label: 'Result', get: (item) => item.label }, { label: 'Odds', num: true, get: (item) => fixed(item.values[0]) }, { label: 'Highest', title: 'Highest among the bookmakers covered', num: true, wide: true, get: (item) => fixed(item.values[1]) }, { label: 'Implied chance', num: true, get: (item) => percent(item.values[2]) }, { label: '', get: (item) => (item.happened ? 'happened' : '') }], odds), extra.length ? table('Goals and handicap odds', [{ label: 'Market', get: (item) => item[0] }, { label: 'Odds', num: true, get: (item) => item[1] }, { label: 'Highest', num: true, wide: true, get: (item) => item[2] }, { label: '', get: (item) => item[3] }], extra) : null)) : null,
      past.length ? section('Other league meetings', null, splitBar(tally(past, sides)), table('Other meetings', [{ label: 'Date', get: ({ item, league, year, first, second }) => a(to.match(league, year, item[M.day], first[0], second[0]), dayDate(item[M.day])) }, { label: 'Home', get: ({ first }) => first[1] }, { label: 'Score', num: true, class: 'strong', get: ({ score }) => score }, { label: 'Away', get: ({ second }) => second[1] }], past.toReversed().slice(0, 10).map(meeting)), h('p', { class: 'fc-more' }, a(to.compare(sides[0][0], sides[1][0]), 'Full comparison'))) : null,
      style.length ? section('Match style', 'Shares from the dataset author’s clustering model, not from observed play.', h('ul', { class: 'fc-plain' }, style.slice(0, 3).map((item) => h('li', null, h('b', null, `${item.share}%`), ` ${item.name}`)))) : null,
    ],
  };
}

const handicap = (value) => (value === 0 ? '0' : value > 0 ? `+${value}` : `−${-value}`);
const tally = (games, sides) => {
  const known = games.filter((item) => item[M.gf] != null);
  return [{ label: sides[0][1], value: known.filter((item) => item[M.gf] > item[M.ga]).length, tone: 'home' }, { label: 'Draws', value: known.filter((item) => item[M.gf] === item[M.ga]).length, tone: 'draw' }, { label: sides[1][1], value: known.filter((item) => item[M.gf] < item[M.ga]).length, tone: 'away' }];
};
