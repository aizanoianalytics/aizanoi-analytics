// Time machine: two club seasons from any years, each judged against its own league.
import { loadClub, loadIndex } from '../data.js';
import { a, ask, clubLink, fixed, h, num, opening, percent, seasonLabel, section, select, splitBar, table, tick, word, wordSearch } from '../dom.js';
import { lineChart, rangeChart } from '../charts.js';
import { picker } from '../picker.js';
import { eraLead } from '../lab/headlines.js';
import { loadLab } from '../lab/load.js';
import { MODEL, outcomes, scoreGrid } from '../lab/model.js';
import { chance as shown, credit, plus } from '../lab/parts.js';

/** Columns of a club-season row in lab/data/era. */
export const E = Object.freeze({ season: 0, place: 1, clubs: 2, p: 3, w: 4, d: 5, l: 6, gf: 7, ga: 8, attack: 9, defence: 10, margin: 11, error: 12, spread: 13 });
const DEFAULT = [['galatasaray', '2012-13'], ['galatasaray', '2023-24']];
export const timeMachineHref = (...sides) => `#/time-machine/${sides.map(([slug, season]) => `${slug}/${season}`).join('/')}`;

/** Every rated season of one club, across its divisions, oldest first. */
async function career(slug) {
  const club = await loadClub(slug).catch((error) => { if (/404/.test(error.message)) return null; throw error; });
  if (!club) return null;
  const divisions = [...new Set(club.seasons.map(([division]) => division))];
  const eras = await Promise.all(divisions.map((division) => loadLab(`lab/data/era/${division}`)));
  const seasons = eras.flatMap((era) => (era.clubs[slug]?.rows ?? []).map((row) => ({ league: era.league, era, row }))).sort((p, q) => (p.row[E.season] < q.row[E.season] ? -1 : 1));
  return { slug, name: club.name, country: club.country, seasons };
}

/** Normal distribution function (Abramowitz and Stegun 7.1.26). */
export function normal(z) {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const tail = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z ** 2) / 2);
  return z >= 0 ? 1 - tail / 2 : tail / 2;
}

/** Two sides on neutral ground, their leagues' average clubs taken as equals. */
export function meeting(first, second) {
  const base = (side) => { const [home, away] = side.era.seasons[side.row[E.season]]; return (home + away) / 2; };
  const middle = (base(first) + base(second)) / 2;
  const goals = [Math.exp(middle + first.row[E.attack] - second.row[E.defence]), Math.exp(middle + second.row[E.attack] - first.row[E.defence])];
  const grid = scoreGrid(...goals);
  let best = [0, 0];
  grid.forEach((row, i) => row.forEach((value, j) => { if (value > grid[best[0]][best[1]]) best = [i, j]; }));
  return { goals, chance: outcomes(...goals, MODEL.rho), best, score: grid[best[0]][best[1]] };
}

/** Chance that the first side really was the more dominant one, given both errors. */
export const surer = (first, second) => normal((first.row[E.margin] - second.row[E.margin]) / Math.hypot(first.row[E.error], second.row[E.error]));

/** Place of one margin among all complete club seasons of its league. */
function standing(side) {
  const all = Object.values(side.era.clubs).flatMap((club) => club.rows).filter((row) => ['full', 'partial', 'short'].includes(side.era.seasons[row[E.season]][3]));
  return [all.filter((row) => row[E.margin] > side.row[E.margin]).length + 1, all.length];
}

export async function timeMachine(...parts) {
  const wanted = parts.length >= 2 ? [[parts[0], parts[1]], parts.length >= 4 ? [parts[2], parts[3]] : DEFAULT[1]] : DEFAULT;
  const [index, top, ...clubs] = await Promise.all([loadIndex(), loadLab('lab/data/era/top'), ...wanted.map(([slug]) => career(slug))]);
  if (clubs.includes(null)) return null;
  const leagueName = new Map(index.leagues.map((league) => [league.id, league.name]));
  const sides = clubs.map((club, position) => { const found = club.seasons.find(({ row }) => row[E.season] === wanted[position][1]) ?? club.seasons.toSorted((p, q) => q.row[E.margin] - p.row[E.margin])[0]; return found && { club, ...found, name: `${club.name} ${seasonLabel(found.row[E.season])}` }; });
  const go = (position, slug, season) => { const next = sides.map((side, at) => (side ? [side.club.slug, side.row[E.season]] : wanted[at])); next[position] = [slug, season]; location.hash = timeMachineHref(...next); };
  const drawers = [];
  const chooser = (club, position) => {
    const [button, box] = wordSearch(club.name, 'choose another club', picker({ label: `Instead of ${club.name}`, placeholder: 'Club name', onpick: (option) => go(position, option.key, 'best') }));
    drawers.push(box);
    return [h('span', { class: 'fl-side' }, tick(club.slug), button), sides[position] && [' in ', word(`Season of ${club.name}`, club.seasons.toReversed().map(({ league, row }) => [row[E.season], `${seasonLabel(row[E.season])} · ${leagueName.get(league)}`]), sides[position].row[E.season], (key) => go(position, club.slug, key), (key) => seasonLabel(key))]];
  };
  const nodes = [ask('Two club seasons', chooser(clubs[0], 0), ' against ', chooser(clubs[1], 1)), drawers];
  if (sides.every(Boolean)) nodes.push(...compare(sides, leagueName));
  else nodes.push(opening({ title: 'Which side ruled its league more?', say: [`${clubs.filter((_, position) => !sides[position]).map((club) => club.name).join(' and ')}: no season here has enough matches. Choose another club.`] }));
  nodes.push(await leaders(index, top, leagueName, sides[0]?.league ?? 'T1', sides),
    section('What this compares', null, h('ul', { class: 'fc-prose' },
      h('li', null, 'Each side is measured only against its own league in its own season: how many goals per match it was better than that league’s average club, with the strength of every opponent counted.'),
      h('li', null, 'It does not say who would win if a time machine existed. Football changes, and leagues differ in strength: the average Süper Lig club and the average Premier League club are not equals.'),
      h('li', null, 'The imaginary match treats both leagues’ average clubs as equals. Read it as a way to see the size of the gap.'),
      h('li', null, 'A season is short, so every margin has an error of about 0.3 goals. Small differences mean little.'),
      h('li', null, 'Goals decide the margin, not points. A side that wins narrowly every week scores lower than its points suggest. Awarded results and play-offs are left out.'))),
    credit());
  return { title: sides.every(Boolean) ? sides.map((side) => side.name).join(' v ') : 'Time machine', nodes };
}

function compare(sides, leagueName) {
  const [first, second] = sides;
  const one = first.club.slug === second.club.slug;
  if (one && first.row[E.season] === second.row[E.season]) return [opening({ title: first.name, say: ['Both sides are the same season. Choose another one to compare.'] })];
  const sure = surer(first, second);
  const level = Math.max(sure, 1 - sure);
  const { goals, chance, best, score } = meeting(first, second);
  const facts = [
    ['League', (side) => leagueName.get(side.league)],
    ['Final place', ({ row }) => `${row[E.place]} of ${row[E.clubs]}`],
    ['Won, drawn, lost', ({ row }) => `${row[E.w]}, ${row[E.d]}, ${row[E.l]}`],
    ['Points per match', ({ row }) => fixed((3 * row[E.w] + row[E.d]) / row[E.p])],
    ['Goals per match', ({ row }) => fixed(row[E.gf] / row[E.p])],
    ['Conceded per match', ({ row }) => fixed(row[E.ga] / row[E.p])],
    ['Attack against average', ({ row }) => `${plus((Math.exp(row[E.attack]) - 1) * 100, 0)}%`],
    ['Goals allowed against the average', ({ row }) => `${plus((Math.exp(-row[E.defence]) - 1) * 100, 0)}%`],
    ['Margin over an average club', ({ row }) => `${plus(row[E.margin])} ± ${fixed(row[E.error])}`],
    ['Margin in league spreads', ({ row }) => `${plus(row[E.spread], 1)}`],
    ['Rank in its league’s data', (side) => { const [place, all] = standing(side); return `${num(place)} of ${num(all)}`; }],
  ];
  const span = (side) => side.club.seasons.map(({ row }) => [Number(row[E.season].slice(0, 4)), row[E.margin]]);
  const lines = one ? [{ name: first.club.name, points: gaps(span(first)) }] : sides.map((side) => ({ name: side.club.name, points: gaps(span(side)) }));
  const year = (side) => Number(side.row[E.season].slice(0, 4));
  const near = one && Math.abs(year(first) - year(second)) < 5 && Math.abs(first.row[E.margin] - second.row[E.margin]) < 0.35;
  const callouts = (near ? [first] : sides).map((side, slot) => ({ x: year(side), y: side.row[E.margin], title: plus(side.row[E.margin]), detail: seasonLabel(side.row[E.season]), slot }));
  const title = eraLead({ first: { club: first.club.name, season: seasonLabel(first.row[E.season]) }, second: { club: second.club.name, season: seasonLabel(second.row[E.season]) }, sure });
  return [
    // A season label must not break at its dash.
    opening({ title: title.replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2'), say: ['Goals per match better than the average club of the same league and season: ', { hot: first.name }, ` ${plus(first.row[E.margin])} and `, { own: second.name }, ` ${plus(second.row[E.margin])}. `, level < 0.6 ? 'One season holds more luck than that gap.' : `Counting the luck in one season, we are ${shown(level)} sure of the order.`],
      chart: lineChart({ label: 'Margin over the average club, season by season', series: lines, xText: (x, short) => (short ? String(x) : `Season starting ${x}`), yText: (y) => plus(y, 1), reference: { value: 0, label: 'average club' }, height: (width) => (width > 700 ? 440 : 320), callouts }) }),
    h('div', { class: 'fc-two' },
      section('How sure is that?', 'The dot is our estimate. The true margin lies on the line about 19 times in 20.', rangeChart({ label: `Margins with their uncertainty: ${sides.map((side) => `${side.name} ${plus(side.row[E.margin])}, give or take ${fixed(1.96 * side.row[E.error])}`).join('; ')}`, rows: sides.map((side, slot) => ({ label: one ? seasonLabel(side.row[E.season]) : side.club.name.length > 19 ? `${side.club.name.slice(0, 18)}…` : side.club.name, value: side.row[E.margin], low: side.row[E.margin] - 1.96 * side.row[E.error], high: side.row[E.margin] + 1.96 * side.row[E.error], slot })), text: (value) => plus(value, 1) })),
      section('If they met', 'One match on neutral ground, with both leagues’ average clubs taken as equals.',
        splitBar([{ label: first.name, value: Math.round(chance.home * 1000), tone: 'home' }, { label: 'Draw', value: Math.round(chance.draw * 1000), tone: 'draw' }, { label: second.name, value: Math.round(chance.away * 1000), tone: 'away' }].map((part) => ({ ...part, value: part.value / 10 }))),
        h('p', null, `Expected goals ${fixed(goals[0], 1)}–${fixed(goals[1], 1)}. The likeliest score is ${best.join('–')}, at ${percent(score)}.`))),
    section('Side by side', null, h('div', { class: 'fl-versus' }, table('Side by side', [{ label: '', get: (row) => row[0] }, ...sides.map((side) => ({ label: side.name, num: true, get: (row) => row[1](side) }))], facts)),
      h('p', null, 'Club pages: ', clubLink(first.club.slug, first.club.name), one ? '.' : [', ', clubLink(second.club.slug, second.club.name), '.'])),
  ];
}

const gaps = (points) => { const out = []; for (const point of points) { while (out.length && point[0] - out.at(-1)[0] > 1) out.push([out.at(-1)[0] + 1, null]); if (out.at(-1)?.[0] !== point[0]) out.push(point); } return out; };

async function leaders(index, top, leagueName, current, sides) {
  const host = h('div');
  const draw = async (key) => {
    let rows;
    if (key === 'ALL') rows = top.rows.slice(0, 25).map(([league, slug, name, ...row]) => ({ league, slug, name, row }));
    else {
      const era = await loadLab(`lab/data/era/${key}`);
      rows = Object.entries(era.clubs).flatMap(([slug, club]) => club.rows.filter((row) => ['full', 'partial', 'short'].includes(era.seasons[row[E.season]][3])).map((row) => ({ league: key, slug, name: club.name, row }))).sort((p, q) => q.row[E.margin] - p.row[E.margin]).slice(0, 25);
    }
    host.replaceChildren(table('Most dominant club seasons', [
      { label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Club', get: (side) => clubLink(side.slug, side.name) }, { label: 'Season', class: 'nowrap', get: (side) => a(`#/league/${side.league}/${side.row[E.season]}`, seasonLabel(side.row[E.season])) },
      ...(key === 'ALL' ? [{ label: 'League', wide: true, get: (side) => leagueName.get(side.league) }] : []), { label: 'Place', num: true, get: (side) => side.row[E.place] }, { label: 'Points per match', num: true, wide: true, get: ({ row }) => fixed((3 * row[E.w] + row[E.d]) / row[E.p]) },
      { label: 'Margin', title: 'Goals per match better than the average club', num: true, class: 'strong', get: (side) => plus(side.row[E.margin]) }, { label: '±', title: 'Standard error', num: true, get: (side) => fixed(side.row[E.error]) },
    ], rows, { rowProps: (item) => ({ class: sides.some((side) => side && side.club.slug === item.slug && side.row[E.season] === item.row[E.season]) ? 'sub' : null }) }));
  };
  await draw(current);
  return section('Most dominant seasons', `Goals per match better than the league’s average club. The “all” list covers ${num(top.count)} complete top-flight club seasons.`,
    h('div', { class: 'fc-bar' }, select('League', [['ALL', 'All top leagues'], ...index.leagues.map((league) => [league.id, `${index.countries[league.country]} · ${league.name}`])], current, draw)), host);
}
