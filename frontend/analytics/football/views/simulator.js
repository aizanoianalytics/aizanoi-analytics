// Season simulator: play the rest of a league season many times, from any day.
import { COL, dayToIso, isoToDay } from '../core.js';
import { loadIndex, loadSeason } from '../data.js';
import { a, banner, clubLink, dayDate, h, num, seasonLabel, section, select, signed, table } from '../dom.js';
import { barList, lineChart } from '../charts.js';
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

export async function simulator(wantedLeague, wantedSeason, wantedDay) {
  const [index, menu] = await Promise.all([loadIndex(), loadLab('lab/data/simulator')]);
  const [league, list] = menu.leagues.find(([id]) => id === wantedLeague) ?? menu.leagues.find(([id]) => id === 'T1');
  const season = list.includes(wantedSeason) ? wantedSeason : list.at(-1);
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
  const race = h('div', { 'aria-busy': 'true' });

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
    const rows = chances.map((value, place) => ({ label: `${place + 1}${finished?.get(club) === place + 1 ? ' (finished here)' : ''}`, value })).filter((row) => row.value >= 0.001);
    places.replaceChildren(
      h('div', { class: 'fc-bar' }, select('Club', file.clubs.map(([, text], position) => [String(position), text]).sort((p, q) => p[1].localeCompare(q[1])), String(club), (key) => { club = Number(key); showPlaces(result); places.querySelector('select').focus(); })),
      barList({ title: `Final place of ${name}`, rows, text: chance }));
  };

  const show = (result) => {
    const order = result.positions.map((_, position) => position).sort((p, q) => result.mean[q] - result.mean[p] || result.positions[q][0] - result.positions[p][0]);
    results.replaceChildren(table(`${info.name} ${seasonLabel(season)}, simulated from ${say.textContent}`, [
      { label: '#', title: 'Place by average points', num: true, class: 'rank', get: (_, position) => position + 1 },
      { label: 'Club', get: (row) => clubLink(...file.clubs[row]) },
      { label: 'Pts', title: 'Points on this day', num: true, get: (row) => result.points[row] },
      { label: 'Expected', title: 'Average final points', num: true, class: 'strong', get: (row) => Math.round(result.mean[row]) },
      ...columns.map(([key, label, from, to]) => ({ label, title: from === to ? `Chance of finishing ${from === 1 ? 'first' : `in place ${from}`}` : `Chance of finishing in places ${from} to ${to}`, num: true, class: `z-${key}`, get: (row) => shade(between(result.positions[row], from, to)) })),
      ...(finished ? [{ label: 'Finished', title: 'Final place and points, from the results', num: true, get: (row) => `${finished.get(row)} (${final.points[row]})` }] : []),
    ], order));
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
    const result = await sliced(sim, RUNS, alive, (done) => { if (done < 1000 || shown) return; shown = done; show(sim.result()); status.textContent = 'First estimate. Playing more seasons…'; });
    if (!result) return;
    status.textContent = `${num(sim.left.length)} remaining ${sim.left.length === 1 ? 'match' : 'matches'}, played ${num(RUNS)} times.`;
    show(result);
    results.removeAttribute('aria-busy');
  };

  let waiting = null;
  slider.addEventListener('input', () => { describe(); clearTimeout(waiting); waiting = setTimeout(() => { history.replaceState(null, '', simulatorHref(league, season, dayToIso(stops[slider.value]))); play(); }, 180); });
  const jump = (text, to) => h('button', { type: 'button', class: 'fc-button', onclick: () => { slider.value = to; slider.dispatchEvent(new Event('input')); } }, text);

  const drawRace = async () => {
    const last = stops.length - 1;
    const picks = [...new Set(Array.from({ length: RACE_STOPS + 1 }, (_, step) => Math.round((step / RACE_STOPS) * last)))];
    const lines = file.clubs.map(() => []);
    for (const pick of picks) {
      const until = stops[pick];
      const sim = simulation({ season: file, state: replay(file, start, { until }), until, rule: rules.tie, deductions, seed: 1 });
      const result = await sliced(sim, RACE_RUNS, () => race.isConnected);
      if (!result) return;
      result.positions.forEach((row, position) => lines[position].push([playedBy(until), row[0]]));
    }
    if (final) lines.forEach((line, position) => line.push([total, Number(final.order[0] === position)]));
    const top = lines.map((points, position) => ({ position, points, best: Math.max(...points.map(([, y]) => y)) })).sort((p, q) => q.best - p.best).slice(0, 4);
    race.replaceChildren(lineChart({ title: 'Chance of the title through the season', series: top.map(({ position, points }) => ({ name: file.clubs[position][1], points })), xText: (x, short) => (short ? String(x) : `${x} of ${total} matches played`), yText: (y) => `${Math.round(Math.max(0, y) * 100)}%`, zero: true }));
    race.removeAttribute('aria-busy');
  };

  describe();
  play().then(drawRace).catch((error) => { console.warn('Simulation failed.', error); status.textContent = 'The simulation stopped. Reload the page to try again.'; });

  const cut = Object.entries(deductions).map(([slug, points]) => `${file.clubs.find(([key]) => key === slug)?.[1] ?? slug} (${signed(-points)})`);
  const half = model.simulator.find((item) => item.stage === 0.5);
  return {
    title: `Season simulator: ${info.name} ${seasonLabel(season)}`,
    nodes: [
      h('header', { class: 'fc-head' }, h('p', { class: 'fc-kicker' }, index.countries[info.country]), h('h1', null, 'Season simulator'), h('p', { class: 'fc-sub' }, `${info.name} ${seasonLabel(season)}. Pick a day and play the rest of the season ${num(RUNS)} times.`)),
      section(null, null,
        h('div', { class: 'fc-bar' }, select('League', menu.leagues.map(([id]) => { const item = index.leagues.find((entry) => entry.id === id); return [id, `${index.countries[item.country]} · ${item.name}`]; }), league, (key) => { location.hash = simulatorHref(key); }), select('Season', list.toReversed().map((key) => [key, seasonLabel(key)]), season, (key) => { location.hash = simulatorHref(league, key); })),
        h('div', { class: 'fl-day' }, h('label', { for: 'fl-day' }, 'Start from'), slider, say),
        h('div', { class: 'fc-bar' }, jump('Before the season', 0), halfway > 0 ? jump('Halfway', halfway) : null, jump(over ? 'Last day but one' : 'Latest results', stops.length - 1)),
        note ? banner(note) : null,
        over ? null : banner(`Season in progress. Results run to ${dayDate(days.at(-1))}.`)),
      section('Where every club ends up', null, status, results,
        h('p', { class: 'fc-note' }, 'A dash means that it never happened in the simulation. ', over ? 'The last column shows what really happened, from the results alone: older points deductions are not applied. ' : 'Places follow the league position alone; cup winners and extra UEFA places can move them. ', cut.length ? `Points deductions counted: ${cut.join(', ')}. ` : '', `Level clubs are separated by ${menu.ties[rules.tie]}.`)),
      h('div', { class: 'fc-two' }, section('One club, every place', null, places), section('The title race', `Each point is ${num(RACE_RUNS)} simulated seasons from that day.`, race)),
      section('How it works, and how far to trust it', null,
        h('ul', { class: 'fc-prose' },
          h('li', null, 'In these leagues every club hosts every other club once, so the matches that are left follow from the ones already played.'),
          h('li', null, 'Each remaining match is drawn from our ', a('#/model', 'match model'), ', which only knows results up to the chosen day.'),
          h('li', null, 'Every run first shifts each club’s strength a little, because ratings are estimates and clubs change during a season.'),
          h('li', null, 'It knows nothing about injuries, transfers, suspensions or European fixtures.')),
        calibration({ title: `Forecasts at halfway in ${half.seasons} finished seasons since 2020–21`, series: [{ name: 'Simulator', bins: half.bins }], least: 20 }),
        h('p', { class: 'fc-note' }, 'Title, top and bottom places together. On the dashed line, a 60% chance came true 60% of the time.')),
      section('Leagues without a simulator', null, h('ul', { class: 'fc-prose' }, menu.leftOut.map(([names, why]) => h('li', null, h('b', null, names.join(', ')), `: ${why}`)), h('li', null, menu.leftOutExtra))),
      credit(),
    ],
  };
}
