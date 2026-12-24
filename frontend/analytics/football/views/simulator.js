// Season simulator: play the rest of a league season many times, from any day.
import { COL, dayToIso, isoToDay } from '../core.js';
import { loadIndex, loadSeason } from '../data.js';
import { a, ask, banner, clubLink, dayDate, h, marked, num, opening, ruler, seasonLabel, section, signed, table, ways, word } from '../dom.js';
import { columnChart, lineChart } from '../charts.js';
import { the } from '../headlines.js';
import { simulatorLead } from '../lab/headlines.js';
import { loadLab } from '../lab/load.js';
import { replay } from '../lab/model.js';
import { calibration, chance, credit, shade } from '../lab/parts.js';
import { between, simulation, table as standings } from '../lab/simulate.js';

const RUNS = 10000;
const RACE_RUNS = 1000;
const RACE_STOPS = 14;
export const simulatorHref = (league, season, iso) => `#/simulator/${league}${season ? `/${season}` : ''}${iso ? `/${iso}` : ''}`;

/** Run in short slices so that the page keeps responding. */
async function sliced(sim, runs, alive, progress) {
  let done = 0;
  while (done < runs) {
    const stop = performance.now() + 14;
    do { sim.run(Math.min(20, runs - done)); done += 20; } while (done < runs && performance.now() < stop);
    if (progress && done < runs) progress(done);
    await new Promise((resolve) => { setTimeout(resolve); });
    if (!alive()) return null;
  }
  return sim.result();
}

/** A league or season whose remaining matches cannot be worked out. */
const closed = (name, why, on) => ({ title: 'Season simulator', nodes: [opening({ title: `${name} cannot be simulated`, say: [why], after: ways(on) })] });

export async function simulator(wantedLeague, wantedSeason, wantedDay) {
  const [index, menu] = await Promise.all([loadIndex(), loadLab('lab/data/simulator')]);
  if (wantedLeague && !menu.leagues.some(([id]) => id === wantedLeague)) {
    const other = index.leagues.find((item) => item.id === wantedLeague);
    return other ? closed(other.name, menu.leftOut.find(([names]) => names.includes(other.name))?.[1] ?? 'We have not checked the rules of this league yet.', [[simulatorHref('T1'), 'Süper Lig', 'a league that can be simulated']]) : null;
  }
  const [league, list] = menu.leagues.find(([id]) => id === (wantedLeague || 'T1'));
  if (wantedSeason && !list.includes(wantedSeason)) return closed(/^\d{4}-\d{2}$/.test(wantedSeason) ? seasonLabel(wantedSeason) : 'This season', 'Some or all of its matches are missing, so we cannot know which ones were left to play.', [[simulatorHref(league), index.leagues.find((item) => item.id === league).name, 'the latest season']]);
  const season = wantedSeason || list.at(-1);
  const info = index.leagues.find((item) => item.id === league);
  const [file, rules, model] = await Promise.all([loadSeason(league, season), loadLab(`lab/data/start/${league}`), loadLab('lab/data/model')]);
  const { start, zones, deductions = {}, note } = rules.seasons[season];
  const size = file.clubs.length;
  const total = size * (size - 1);
  const over = file.status !== 'open';
  const days = [...new Set(file.rows.map((row) => row[COL.day]))];
  const before = days[0] - 1;
  const stops = [before, ...days.slice(0, over ? -1 : undefined)];
  const playedBy = (day) => file.rows.reduce((sum, row) => sum + (row[COL.day] <= day && row[COL.fh] != null), 0);
  const halfway = stops.findIndex((day) => playedBy(day) >= total / 2);
  let stop = wantedDay ? stops.findLastIndex((day) => day <= isoToDay(wantedDay)) : over ? halfway : stops.length - 1;
  if (stop < 0) stop = 0;
  const final = over ? standings(file, Infinity, rules.tie, deductions) : null;
  const finished = final && new Map(final.order.map((club, place) => [club, place + 1]));
  const columns = [['title', 'Title', 1, 1], ...zones];
  let turn = 0;
  let club = null;

  const say = h('output', { class: 'fl-when' });
  const slider = h('input', { type: 'range', min: 0, max: stops.length - 1, step: 1, id: 'fl-day' });
  slider.value = stop;
  const status = h('p', { class: 'fc-note', role: 'status' });
  const results = h('div', { class: 'fl-stack' });
  const places = h('div', { class: 'fl-stack' });
  const race = h('div', { class: 'fl-race', 'aria-busy': 'true' }, h('p', { class: 'fc-empty' }, 'Playing the season…'));
  const heading = h('h1', null, `${info.name} ${seasonLabel(season)}, played ${num(RUNS)} times`);
  const story = h('p', { class: 'fc-say' });
  let lines = null;
  let latest = null;

  const describe = () => {
    const day = stops[slider.value];
    const text = Number(slider.value) === 0 ? 'Before the first match' : `After ${dayDate(day)}`;
    say.textContent = `${text}: ${num(playedBy(day))} of ${num(total)} matches played`;
    slider.setAttribute('aria-valuetext', say.textContent);
  };

  const showPlaces = (result) => {
    club ??= result.order[0];
    const [, name] = file.clubs[club];
    const chances = result.positions[club];
    const mark = finished ? finished.get(club) - 1 : chances.indexOf(Math.max(...chances));
    places.replaceChildren(
      ask('Club', 'Where could ', word('Club', file.clubs.map(([, text], position) => [String(position), text]).sort((p, q) => p[1].localeCompare(q[1])), String(club), (key) => { club = Number(key); showPlaces(result); places.querySelector('select').focus(); }), ' finish?'),
      columnChart({ label: `Chance of every final place of ${name}`, head: 'Chance', items: chances.map((value, place) => ({ label: `Place ${place + 1}`, short: String(place + 1), value: value * 100, tone: place === mark ? 'hot' : null, detail: finished && place === mark ? 'finished here' : '' })), text: (value) => chance(value / 100) }),
      h('p', { class: 'fc-note' }, `Chance of each final place, in percent. The red column is ${finished ? `where ${name} really finished` : 'the likeliest place'}.`));
  };

  /** The sentence and the chart at the top, for the chosen day. */
  const tell = () => {
    const by = latest.result.positions.map(([value], position) => ({ position, name: file.clubs[position][1], chance: value })).sort((p, q) => q.chance - p.chance);
    const [first, second] = by;
    const x = playedBy(latest.until);
    // Once the season is over its winner is the subject, so its colour stays the same whichever day is chosen.
    const subject = final ? by.find((item) => item.position === final.order[0]) : first;
    const rival = by.find((item) => item !== subject);
    heading.textContent = simulatorLead({ first, second, winner: final ? subject.name : null, date: x ? dayDate(latest.until) : null });
    const role = (item) => (item === subject ? { hot: item.name } : { own: item.name });
    const share = (item) => chance(item.chance).replace('–', '0%');
    story.replaceChildren(...marked([`${x ? `From ${dayDate(latest.until)}, with ${num(x)} of ${num(total)} matches played,` : 'From before the first match,'} we played the rest ${num(latest.result.runs)} times. `, role(first), ` finished first in ${share(first)} of the runs and `, role(second), ` in ${share(second)}.${over ? ' The shaded part of the chart was still to come.' : ''}`]));
    if (!lines) return;
    const others = lines.map((points, position) => ({ position, best: Math.max(...points.map(([, y]) => y)) })).sort((p, q) => q.best - p.best).map(({ position }) => position).filter((position) => position !== subject.position && position !== rival.position);
    const points = (position) => [...lines[position].filter(([at]) => at !== x), [x, latest.result.positions[position][0]]].sort((p, q) => p[0] - q[0]);
    race.replaceChildren(lineChart({ label: 'Chance of first place through the season', series: [subject.position, rival.position, ...others.slice(0, 2)].map((position) => ({ name: file.clubs[position][1], points: points(position) })), xText: (at, short) => (short ? String(at) : `${at} of ${total} matches played`), yText: (y) => `${Math.round(Math.max(0, y) * 100)}%`, zero: true, height: (width) => (width > 700 ? 440 : 320),
      bands: over ? [[x, total]] : [], callouts: [{ x, y: first.chance, title: share(first), detail: x ? dayDate(latest.until) : 'before the season', slot: first === subject ? 0 : 1 }] }));
    race.removeAttribute('aria-busy');
  };

  const show = (result, until) => {
    latest = { result, until };
    tell();
    const order = result.positions.map((_, position) => position).sort((p, q) => result.mean[q] - result.mean[p] || result.positions[q][0] - result.positions[p][0]);
    const subject = final ? final.order[0] : result.positions.reduce((best, [value], position) => (value > result.positions[best][0] ? position : best), 0);
    results.replaceChildren(table(`${info.name} ${seasonLabel(season)}, simulated from ${say.textContent}`, [
      { label: '#', title: 'Place by average points', num: true, class: 'rank', get: (_, position) => position + 1 },
      { label: 'Club', get: (row) => clubLink(...file.clubs[row]) },
      { label: 'Now', title: 'Points on this day', num: true, wide: true, get: (row) => result.points[row] },
      { label: 'End', title: 'Average final points', num: true, class: 'strong', get: (row) => Math.round(result.mean[row]) },
      ...columns.map(([key, label, from, to]) => ({ label: label.replace(/^Bottom /, 'Last '), title: from === to ? `Chance of finishing ${from === 1 ? 'first' : `in place ${from}`}` : `Chance of finishing in places ${from} to ${to}`, num: true, class: `fl-heat z-${key}`, get: (row) => shade(between(result.positions[row], from, to)) })),
      ...(finished ? [{ label: 'Real', title: 'Final place, from the results', num: true, get: (row) => finished.get(row) }, { label: 'Points', title: 'Final points, from the results', num: true, wide: true, get: (row) => final.points[row] }] : []),
    ], order, { rowProps: (row) => ({ class: row === subject ? 'sub' : null }) }));
    showPlaces(result);
  };

  const play = async () => {
    const mine = ++turn;
    const alive = () => mine === turn && slider.isConnected;
    const until = stops[slider.value];
    results.setAttribute('aria-busy', 'true');
    describe();
    status.textContent = 'Playing the season…';
    const sim = simulation({ season: file, state: replay(file, start, { until }), until, rule: rules.tie, deductions, seed: until });
    if (!sim.left.length) { status.textContent = 'Every match has been played.'; results.removeAttribute('aria-busy'); return; }
    // Slow phones see a first estimate early; it settles as more seasons are played.
    let shown = 0;
    const result = await sliced(sim, RUNS, alive, (done) => { if (done < 1000 || shown) return; shown = done; show(sim.result(), until); status.textContent = 'First estimate. Playing more seasons…'; });
    if (!result) return;
    status.textContent = `${num(sim.left.length)} remaining ${sim.left.length === 1 ? 'match' : 'matches'}, played ${num(RUNS)} times.`;
    show(result, until);
    results.removeAttribute('aria-busy');
  };

  let waiting = null;
  slider.addEventListener('input', () => { describe(); clearTimeout(waiting); waiting = setTimeout(() => { if (!slider.isConnected) return; history.replaceState(null, '', simulatorHref(league, season, dayToIso(stops[slider.value]))); play(); }, 180); });
  const jump = (text, to) => h('button', { type: 'button', class: 'fc-button', onclick: () => { slider.value = to; slider.dispatchEvent(new Event('input')); } }, text);

  const drawRace = async () => {
    const last = stops.length - 1;
    const picks = [...new Set(Array.from({ length: RACE_STOPS + 1 }, (_, step) => Math.round((step / RACE_STOPS) * last)))];
    const found = file.clubs.map(() => []);
    for (const pick of picks) {
      const until = stops[pick];
      const sim = simulation({ season: file, state: replay(file, start, { until }), until, rule: rules.tie, deductions, seed: 1 });
      const result = await sliced(sim, RACE_RUNS, () => race.isConnected);
      if (!result) return;
      result.positions.forEach((row, position) => found[position].push([playedBy(until), row[0]]));
    }
    if (final) found.forEach((line, position) => line.push([total, Number(final.order[0] === position)]));
    lines = found;
    tell();
  };

  describe();
  play().then(drawRace).catch((error) => { console.warn('Simulation failed.', error); status.textContent = 'The simulation stopped. Reload the page to try again.'; });

  const cut = Object.entries(deductions).map(([slug, points]) => `${file.clubs.find(([key]) => key === slug)?.[1] ?? slug} (${signed(-points)})`);
  const half = model.simulator.find((item) => item.stage === 0.5);
  return {
    title: `Season simulator: ${info.name} ${seasonLabel(season)}`,
    nodes: [
      ask('League and season', the(info.name) === info.name ? 'Play out ' : 'Play out the ', word('League', menu.leagues.map(([id]) => { const item = index.leagues.find((entry) => entry.id === id); return [id, `${index.countries[item.country]} · ${item.name}`]; }), league, (key) => { location.hash = simulatorHref(key); }, (key) => index.leagues.find((item) => item.id === key).name), ' in ', word('Season', list.toReversed().map((key) => [key, seasonLabel(key)]), season, (key) => { location.hash = simulatorHref(league, key); })),
      ruler('Season', list.map((key) => ({ href: simulatorHref(league, key), label: seasonLabel(key), short: `’${key.slice(-2)}` })), list.indexOf(season)),
      h('section', { class: 'fc-lead' }, heading, story, race,
        h('div', { class: 'fl-day' }, h('label', { for: 'fl-day' }, 'Move the day'), slider, say),
        h('div', { class: 'fc-bar' }, jump('Before the season', 0), halfway > 0 ? jump('Halfway', halfway) : null, jump(over ? 'Last day but one' : 'Latest results', stops.length - 1)),
        note ? banner(note) : null,
        over ? null : banner(`Season in progress. Results run to ${dayDate(days.at(-1))}.`)),
      section('Where every club ends up', null, status, results,
        h('p', { class: 'fc-note' }, 'A dash means that it never happened in the simulation. ', over ? 'The column “Real” shows what really happened, from the results alone: older points deductions are not applied. ' : 'Places follow the league position alone; cup winners and extra UEFA places can move them. ', cut.length ? `Points deductions counted: ${cut.join(', ')}. ` : '', `Level clubs are separated by ${menu.ties[rules.tie]}.`)),
      section('One club, every place', null, places),
      section('How it works, and how far to trust it', null,
        h('ul', { class: 'fc-prose' },
          h('li', null, 'In these leagues every club hosts every other club once, so the matches that are left follow from the ones already played.'),
          h('li', null, 'Each remaining match is drawn from our ', a('#/model', 'match model'), ', which only knows results up to the chosen day.'),
          h('li', null, 'Every run first shifts each club’s strength a little, because ratings are estimates and clubs change during a season.'),
          h('li', null, `The chosen day is played ${num(RUNS)} times. Every other point of the line at the top is ${num(RACE_RUNS)} runs from that day.`),
          h('li', null, 'It knows nothing about injuries, transfers, suspensions or European fixtures.')),
        calibration({ title: `Forecasts at halfway in ${half.seasons} finished seasons since 2020–21`, series: [{ name: 'Simulator', bins: half.bins }], least: 20 }),
        h('p', { class: 'fc-note' }, 'Title, top and bottom places together. On the dashed line, a 60% chance came true 60% of the time.')),
      section('Leagues without a simulator', null, h('ul', { class: 'fc-prose' }, menu.leftOut.map(([names, why]) => h('li', null, h('b', null, names.join(', ')), `: ${why}`)), h('li', null, menu.leftOutExtra))),
      credit(),
    ],
  };
}
