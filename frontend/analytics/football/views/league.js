import { COL, dayToIso, outcome, standings } from '../core.js';
import { load, loadIndex, loadSeason } from '../data.js';
import { a, ask, banner, choice, clock, clubLink, dayLong, fixed, formDots, h, isoDate, monthName, num, opening, percent, ruler, seasonLabel, section, select, signed, splitBar, table, tabs, tick, tile, to, ways, word } from '../dom.js';
import { columnChart, dotGrid, gapChart, lineChart } from '../charts.js';
import { amount, missingLead, names, seasonLead, the } from '../headlines.js';
import { shirtOf } from '../colours.js';

const TABS = [['table', 'Table'], ['matches', 'Matches'], ['stats', 'Statistics'], ['history', 'All seasons']];

export async function league(id = 'T1', wantedSeason, wantedTab) {
  const index = await loadIndex();
  const info = index.leagues.find((item) => item.id === id);
  if (!info) return null;
  const tab = TABS.some(([key]) => key === wantedTab) ? wantedTab : 'table';
  const all = [...info.seasons.map(([key, , , , state]) => ({ key, open: state === 'partial' })), ...info.missing.map((key) => ({ key, gone: true }))].sort((p, q) => p.key.localeCompare(q.key));
  const gone = info.missing.includes(wantedSeason);
  const summary = info.seasons.find(([season]) => season === wantedSeason) ?? info.seasons.at(-1);
  const season = gone ? wantedSeason : summary[0];
  const at = all.findIndex(({ key }) => key === season);
  const link = (key) => to.league(id, key, tab === 'table' ? null : tab);
  const leagues = index.leagues.map((item) => [item.id, `${index.countries[item.country]}: ${item.name}`]);
  const name = (key) => index.leagues.find((item) => item.id === key).name;
  const top = [
    ask('League and season', the(info.name) === info.name ? '' : 'The ', word('League', leagues, id, (key) => { location.hash = to.league(key); }, name), ' in ', word('Season', all.toReversed().map(({ key }) => [key, seasonLabel(key)]), season, (key) => { location.hash = link(key); })),
    ruler('Season', all.map((item) => ({ ...item, href: link(item.key), label: seasonLabel(item.key), short: `’${(item.key.split('-')[1] ?? item.key).slice(-2)}` })), at),
  ];
  if (gone) return { title: `${info.name} ${seasonLabel(season)}`, nodes: [...top, opening({ ...missingLead(seasonLabel(season), info.name), chart: ways([[-1, 'the season before'], [1, 'the season after']].flatMap(([step, text]) => { const near = all[at + step]; return near ? [[link(near.key), seasonLabel(near.key), text]] : []; })) })] };
  const data = await loadSeason(id, season);
  const view = { table: tableTab, matches: matchesTab, stats: statsTab, history: historyTab }[tab];
  return {
    title: `${info.name} ${seasonLabel(season)}`,
    nodes: [...top, tabs('League pages', TABS.map(([key, text]) => [to.league(id, season, key), text, key]), tab), await view({ index, info, data, season, summary })],
  };
}

const LEAGUE_NOTE = 'Three points for a win, then goal difference and goals scored. Points deductions and head-to-head tie-breaks are not applied, so it can differ from the official table.';

/** The computed table with names, and the sentence its rows allow. */
export function seasonStory(info, [, have, expected, , state], data) {
  const lines = standings(data.clubs.length, data.rows, { skip: data.playoffs });
  const named = lines.map((line) => ({ ...line, slug: data.clubs[line.club][0], name: data.clubs[line.club][1] }));
  const last = data.rows.at(-1);
  return { lines: named, story: seasonLead({ state, have, expected, date: isoDate(dayToIso(last[COL.day])), lines: named, note: data.note ?? info.note }) };
}

function tableTab({ info, data, summary }) {
  const state = summary[4];
  const { lines, story } = seasonStory(info, summary, data);
  const marks = data.clubs.some(([slug]) => shirtOf(slug));
  // Nobody is marked as first when matches are missing or the top clubs are level on points.
  const clear = state !== 'partial' && lines[0]?.pts > (lines[1]?.pts ?? -1);
  const host = h('div');
  let venue = 'all';
  const draw = () => {
    const rows = standings(data.clubs.length, data.rows, { venue: venue === 'half' ? 'all' : venue, half: venue === 'half', skip: data.playoffs });
    host.replaceChildren(table(`${info.name} ${seasonLabel(data.season)} table`, [
      { label: '#', num: true, class: 'rank', get: (_, position) => position + 1 },
      { label: 'Club', get: (line) => { const [slug, name] = data.clubs[line.club]; return [marks && tick(slug, true), clubLink(slug, name)]; } },
      { label: 'P', title: 'Played', num: true, wide: true, get: (line) => line.p }, { label: 'W', title: 'Won', num: true, get: (line) => line.w }, { label: 'D', title: 'Drawn', num: true, get: (line) => line.d }, { label: 'L', title: 'Lost', num: true, get: (line) => line.l },
      { label: 'GF', title: 'Goals for', num: true, wide: true, get: (line) => line.gf }, { label: 'GA', title: 'Goals against', num: true, wide: true, get: (line) => line.ga }, { label: 'GD', title: 'Goal difference', num: true, get: (line) => signed(line.gf - line.ga) },
      { label: 'Pts', title: 'Points', num: true, class: 'strong', get: (line) => line.pts },
    ], rows, { rowProps: (_, position) => (position || !clear || venue !== 'all' ? null : { class: 'sub' }) }));
  };
  draw();
  const race = lines.slice(0, 4).map((line) => { let sum = 0; return { name: line.name, points: [[0, 0], ...line.form.map(([result], game) => [game + 1, sum += result === 'W' ? 3 : result === 'D' ? 1 : 0])] }; });
  const played = new Set(lines.map((line) => line.p));
  const awarded = data.awarded.length;
  const left = data.playoffs.length;
  const gaps = lines.length > 1 && gapChart({ label: `Clubs placed at their points, from ${lines[0].pts} down to ${lines.at(-1).pts}. The table holds the same numbers.`, rows: lines.map((line, position) => ({ label: line.name, value: line.pts, slot: !clear || position > 1 ? undefined : position })), open: state === 'partial' });
  return [
    h('div', { class: 'fc-two' },
      opening({ ...story, chart: gaps }),
      section(state === 'full' ? 'The full table' : state === 'partial' ? 'Table of the matches we have' : 'The table so far', null, choice('Which matches count', [['all', 'Overall'], ['home', 'Home'], ['away', 'Away'], ['half', 'At half-time']], venue, (key) => { venue = key; draw(); }), host,
        h('p', { class: 'fc-note' }, played.size === 1 ? `Every club played ${amount(lines[0]?.p ?? 0, 'match', 'matches')}. ` : '', LEAGUE_NOTE, info.note ? ` ${info.note}` : '', data.note ? ` ${data.note}` : '', awarded ? ` ${awarded} ${awarded === 1 ? 'result looks' : 'results look'} awarded without being played and ${awarded === 1 ? 'counts' : 'count'} here.` : '', left ? ` ${left} play-off ${left === 1 ? 'match is' : 'matches are'} left out.` : ''))),
    h('div', { class: 'fc-two' }, race.length > 1 ? section('How the points added up', state === 'partial' ? 'Points after each match we have, for the four clubs with the most.' : 'Points after each match, for the top four.', lineChart({ label: 'Points after each match', series: race, xText: (x, short) => (short ? String(x) : `After ${amount(x, 'match', 'matches')}`), yText: (y) => String(Math.round(y)), zero: true, height: 380 })) : null,
      section('Last five matches', 'The latest one is on the right.', table('Last five matches of every club', [{ label: 'Club', get: (line) => clubLink(line.slug, line.name) }, { label: 'Result', class: 'end', get: (line) => formDots(line.form.slice(-5).map(([result]) => result)) }], lines))),
  ];
}

function matchesTab({ data }) {
  const host = h('div', { class: 'fc-days' });
  const months = [...new Set(data.rows.map((row) => dayToIso(row[COL.day]).slice(0, 7)))];
  let month = months.at(-1);
  let club = '';
  const monthPick = select('Month', months.toReversed().map((key) => [key, monthName(key)]), month, (key) => { month = key; draw(); });
  const draw = () => {
    monthPick.hidden = club !== '';
    const rows = data.rows.map((row, position) => [row, position]).filter(([row]) => (club !== '' ? row[COL.home] === Number(club) || row[COL.away] === Number(club) : dayToIso(row[COL.day]).startsWith(month)));
    host.replaceChildren(...[...Map.groupBy(rows.reverse(), ([row]) => row[COL.day])].map(([day, list]) => h('section', null, h('h3', null, dayLong(day)), h('ul', null, list.toSorted((p, q) => p[1] - q[1]).map(([row, position]) => fixture(data, row, position))))));
  };
  draw();
  const scored = data.rows.filter((row) => row[COL.fh] != null);
  const goals = (rows) => rows.reduce((sum, row) => sum + row[COL.fh] + row[COL.fa], 0);
  const perMonth = months.map((key) => [key, scored.filter((row) => dayToIso(row[COL.day]).startsWith(key))]).filter(([, rows]) => rows.length);
  return [opening({ title: `${amount(goals(scored), 'goal')} in ${amount(scored.length, 'match', 'matches')}`, say: [`That is ${fixed(goals(scored) / (scored.length || 1))} per match in ${seasonLabel(data.season)}. The columns show the average of each month.`, scored.length < data.expected && data.status === 'partial' ? ` The source has only ${num(data.rows.length)} of ${num(data.expected)} matches.` : ''],
    chart: perMonth.length > 1 ? columnChart({ label: 'Goals per match by month', head: 'Goals per match', items: perMonth.map(([key, rows]) => ({ label: monthName(key), short: monthName(key).slice(0, 3), value: goals(rows) / rows.length, detail: `per match, ${amount(rows.length, 'match', 'matches')}`, open: rows.length < 10 })), text: (value) => value.toFixed(2) }) : null, after: perMonth.some(([, rows]) => rows.length < 10) && perMonth.length > 1 ? h('p', { class: 'fc-note' }, 'Hollow columns are months with fewer than ten matches.') : null }),
  section(null, null, h('div', { class: 'fc-bar' }, monthPick, select('Club', [['', 'All clubs'], ...data.clubs.map(([, name], position) => [String(position), name])], '', (key) => { club = key; draw(); })), h('p', { class: 'fc-note' }, 'Kick-off times are as the source gives them, which fits UK time. Smaller scores are half-time.'), host)];
}

export function fixture(data, row, position) {
  const [homeSlug, homeName] = data.clubs[row[COL.home]];
  const [awaySlug, awayName] = data.clubs[row[COL.away]];
  const result = outcome(row[COL.fh], row[COL.fa]);
  const tag = data.awarded.includes(position) ? 'awarded' : data.playoffs.includes(position) ? 'play-off' : row[COL.hh] == null ? '' : `${row[COL.hh]}–${row[COL.ha]}`;
  return h('li', { class: 'fc-fixture' }, h('a', { href: to.match(data.league, data.season, row[COL.day], homeSlug, awaySlug) }, h('span', { class: 'when' }, clock(row[COL.time])), h('span', { class: result === 'H' ? 'home win' : 'home' }, homeName), h('b', { class: result ? null : 'none' }, result ? `${row[COL.fh]}–${row[COL.fa]}` : 'no result'), h('span', { class: result === 'A' ? 'away win' : 'away' }, awayName), h('small', null, tag)));
}

const PER_CLUB = [['sh', 'Shots'], ['th', 'On target'], ['ch', 'Corners'], ['foh', 'Fouls'], ['yh', 'Yellow'], ['rh', 'Red']];

function statsTab({ info, data }) {
  const rows = data.rows.filter((row, position) => row[COL.fh] != null && !data.awarded.includes(position));
  const total = (test) => rows.reduce((sum, row) => sum + Number(test(row)), 0);
  const goals = total((row) => row[COL.fh] + row[COL.fa]);
  const results = rows.map((row) => outcome(row[COL.fh], row[COL.fa]));
  const count = (key) => results.filter((item) => item === key).length;
  const mean = (key) => { const known = rows.filter((row) => row[COL[key]] != null && row[COL[key] + 1] != null); return known.length ? [known.reduce((sum, row) => sum + row[COL[key]] + row[COL[key] + 1], 0) / known.length, known.length] : null; };
  const detail = (entry) => (entry[1] < rows.length ? `from ${num(entry[1])} of ${num(rows.length)} matches` : 'per match');
  const clubs = data.clubs.map(([slug, name], club) => {
    const line = { slug, name, p: 0, gf: 0, ga: 0, clean: 0, stats: Object.fromEntries(PER_CLUB.map(([key]) => [key, [0, 0]])) };
    for (const row of rows) {
      const side = row[COL.home] === club ? 0 : row[COL.away] === club ? 1 : -1;
      if (side < 0) continue;
      const [scored, conceded] = side ? [row[COL.fa], row[COL.fh]] : [row[COL.fh], row[COL.fa]];
      line.p += 1; line.gf += scored; line.ga += conceded; line.clean += conceded === 0;
      for (const [key] of PER_CLUB) { const value = row[COL[key] + side]; if (value != null) { line.stats[key][0] += value; line.stats[key][1] += 1; } }
    }
    return line;
  }).filter((line) => line.p > 0);
  const average = (line, key) => (line.stats[key][1] ? line.stats[key][0] / line.stats[key][1] : null);
  const has = PER_CLUB.filter(([key]) => clubs.some((line) => line.stats[key][1]));
  const shots = info.coverage.shots;
  if (!rows.length) return section('No results yet', 'The source has no result for this season.');
  const [homeShare, awayShare] = [count('H') / rows.length, count('A') / rows.length];
  const totals = rows.map((row) => row[COL.fh] + row[COL.fa]);
  const spreadOf = Array.from({ length: 8 }, (_, total) => totals.filter((value) => (total === 7 ? value >= 7 : value === total)).length);
  const common = spreadOf.indexOf(Math.max(...spreadOf));
  return [
    opening({ title: percent(homeShare) === percent(awayShare) ? `Home and away sides each won ${percent(homeShare)} of matches` : homeShare > awayShare ? `Home sides won ${percent(homeShare)} of matches, visitors ${percent(awayShare)}` : `Visitors won ${percent(awayShare)} of matches, home sides ${percent(homeShare)}`,
      say: [`From ${amount(rows.length, 'match', 'matches')} with a result in ${seasonLabel(data.season)}. The columns count matches by their total number of goals.`],
      chart: columnChart({ label: 'Matches by total goals', head: 'Matches', items: spreadOf.map((value, total) => ({ label: total === 7 ? 'Seven goals or more' : amount(total, 'goal'), short: total === 7 ? '7+' : String(total), value, tone: total === common ? 'hot' : null, detail: `matches, ${percent(value / rows.length)}` })), text: (value) => num(value) }) }),
    h('div', { class: 'fc-tiles' }, tile('Goals per match', fixed(goals / rows.length), `${num(goals)} in ${num(rows.length)} matches`), tile('Both teams scored', percent(total((row) => row[COL.fh] > 0 && row[COL.fa] > 0) / rows.length)), tile('Three goals or more', percent(total((row) => row[COL.fh] + row[COL.fa] > 2) / rows.length)),
      [['sh', 'Shots'], ['ch', 'Corners'], ['foh', 'Fouls'], ['yh', 'Yellow cards'], ['rh', 'Red cards']].map(([key, text]) => { const entry = mean(key); return entry && tile(text, fixed(entry[0], key === 'rh' ? 2 : 1), detail(entry)); })),
    section('Results', null, splitBar([{ label: 'Home wins', value: count('H'), tone: 'home' }, { label: 'Draws', value: count('D'), tone: 'draw' }, { label: 'Away wins', value: count('A'), tone: 'away' }])),
    section('Club averages', 'Per match. Press a heading to sort.', table('Club averages per match', [
      { label: 'Club', get: (line) => clubLink(line.slug, line.name) }, { label: 'P', title: 'Matches', num: true, get: (line) => line.p, sort: (line) => line.p },
      { label: 'Goals', num: true, get: (line) => fixed(line.gf / line.p), sort: (line) => line.gf / line.p }, { label: 'Conceded', num: true, get: (line) => fixed(line.ga / line.p), sort: (line) => line.ga / line.p }, { label: 'Clean sheets', num: true, get: (line) => line.clean, sort: (line) => line.clean },
      ...has.map(([key, text]) => ({ label: text, num: true, get: (line) => fixed(average(line, key), key === 'rh' ? 2 : 1), sort: (line) => average(line, key) })),
    ], clubs.sort((p, q) => q.gf / q.p - p.gf / p.p)), has.length ? null : h('p', { class: 'fc-note' }, shots[0] ? `The source has shots, corners and cards for this league from ${seasonLabel(shots[1])}.` : 'The source has no shots, corners or cards for this league.')),
  ];
}

async function historyTab({ info }) {
  const trends = (await load('trends')).rows.filter((row) => row[0] === info.id);
  const order = new Map(info.seasons.map(([season], position) => [season, position]));
  const text = (x) => seasonLabel(info.seasons[x]?.[0] ?? '');
  const ticks = (low, high, count) => info.seasons.map((_, position) => position).filter((position) => (high - position) % Math.max(1, Math.ceil((high - low + 1) / count)) === 0);
  const line = (value) => trends.map((row) => [order.get(row[1]), row[2] ? value(row) : null]);
  const missing = info.missing.length ? banner('The source has no matches at all for ', info.missing.map(seasonLabel).join(', '), '.') : null;
  const complete = info.seasons.filter(([, , , , state]) => state === 'full' || state === 'short');
  const firsts = [...Map.groupBy(complete, (row) => row[5])].map(([slug, rows]) => ({ slug, name: rows[0][6], seasons: rows.map(([season]) => season) })).sort((p, q) => q.seasons.length - p.seasons.length || p.name.localeCompare(q.name));
  const [best, next] = firsts;
  const did = info.note ? 'had the most points' : 'came first';
  const title = !best ? `${info.name}, season by season` : best.seasons.length === 1 ? `No club ${did} twice in ${amount(complete.length, 'complete season')}` : next?.seasons.length === best.seasons.length ? `${names(firsts.filter((item) => item.seasons.length === best.seasons.length).map((item) => item.name))} ${did} ${best.seasons.length} times each` : `${best.name} ${did} in ${best.seasons.length} of ${amount(complete.length, 'complete season')}`;
  const others = firsts.length - 12;
  return [
    opening({ title, say: ['Each mark is a season on top of the computed table. Points deductions are not applied, and incomplete seasons are left out.', others > 0 ? ` ${amount(others, 'more club')} did it too.` : ''],
      chart: best ? dotGrid({ label: `Clubs on top of the ${info.name} table, by season`, columns: info.seasons.map(([season]) => seasonLabel(season)), rows: firsts.slice(0, 12).map((item, position) => ({ label: item.name, hot: position === 0, at: item.seasons.map((season) => order.get(season)) })) }) : null }),
    missing,
    h('div', { class: 'fc-two' },
      section('Goals per match', null, lineChart({ label: 'Goals per match', series: [{ name: 'Goals', points: line((row) => (row[3] + row[4]) / row[2]) }], xText: text, yText: (y) => y.toFixed(2), xTicks: ticks, height: 240 })),
      section('Home wins', 'Share of matches.', lineChart({ label: 'Home wins, share of matches', series: [{ name: 'Home wins', points: line((row) => row[5] / row[2]) }], xText: text, yText: (y) => percent(y), xTicks: ticks, height: 240 }))),
    section('Every season', 'The leader is the club on top of the computed table.', table(`${info.name} seasons`, [
      { label: 'Season', class: 'nowrap', get: ([season]) => a(to.league(info.id, season, 'table'), seasonLabel(season)) }, { label: 'Leader', get: ([, , , , , slug, name]) => clubLink(slug, name) }, { label: 'Clubs', num: true, wide: true, get: (row) => row[3] }, { label: 'Matches', num: true, get: (row) => num(row[1]) },
      { label: 'Data', get: ([, n, expected, , state]) => (state === 'partial' ? `${percent(n / expected)} of the season` : { full: 'complete', open: 'in progress', short: 'cut short', cut: 'stops mid-season' }[state]) },
    ], info.seasons.toReversed())),
  ];
}
