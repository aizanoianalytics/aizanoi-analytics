// Prediction arena: who forecasts real matches best, recorded before kick-off.
import { loadIndex } from '../data.js';
import { a, ask, banner, clubLink, fixed, h, isoDate, num, opening, percent, section, table, word } from '../dom.js';
import { loadLab } from '../lab/load.js';
import { SETTLED_AFTER, fault, scaled, scoreRound } from '../lab/arena.js';
import { arenaLead, roundLead } from '../lab/headlines.js';
import { promptText } from '../lab/prompt.js';
import { chance, credit, plus, skillText } from '../lab/parts.js';
import { SIDES, happened } from '../lab/score.js';
import { lineChart } from '../charts.js';
import { errorScale } from '../lab/charts.js';
import { reference, scoreTable } from './model.js';

const KIND = { ai: 'AI model', house: 'Our model', market: 'Market', baseline: 'Baseline' };
const stamp = (iso) => `${isoDate(iso.slice(0, 10))}, ${iso.slice(11, 16)} UTC`;

const board = (caption, rows, names) => table(caption, [
  { label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Forecaster', get: (row) => names.get(row.entrant)?.name ?? row.entrant }, { label: 'Kind', wide: true, get: (row) => KIND[names.get(row.entrant)?.kind] ?? '' },
  { label: 'Skill', title: 'Share of the league average’s error removed, on the same matches', num: true, class: 'strong', get: (row) => skillText(row.skill) }, { label: 'Error', title: 'Average ranked probability score (RPS), lower is better', num: true, get: (row) => fixed(row.rps, 4) }, { label: 'Log loss', num: true, wide: true, get: (row) => fixed(row.log, 4) },
  { label: 'Right', title: 'How often the likeliest result happened', num: true, get: (row) => percent(row.hits) }, { label: 'Matches', num: true, wide: true, get: (row) => num(row.n) }, { label: 'Missed', num: true, wide: true, get: (row) => num(row.missed) },
], rows, { rowProps: (_, position) => ({ class: position ? null : 'sub' }) });

export async function arena(wanted) {
  const [file, roster] = await Promise.all([loadLab('arena/index'), loadLab('arena/entrants')]);
  const names = new Map(roster.entrants.map((item) => [item.id, item]));
  if (wanted) return file.rounds.some((round) => round.id === wanted) ? roundPage(wanted, names) : null;
  const model = await loadLab('lab/data/model');
  const models = roster.entrants.filter((item) => item.kind === 'ai');
  const live = file.rounds.filter((round) => round.kind === 'live').reverse();
  const replays = file.rounds.filter((round) => round.kind === 'replay').reverse();
  const list = (rounds) => h('ul', { class: 'fc-index' }, rounds.map((round) => h('li', null, h('b', null, `${isoDate(round.from.slice(0, 10))}`), h('span', { class: 'fl-round' }, a(`#/arena/${round.id}`, round.title), ` ${num(round.played)} of ${num(round.matches)} matches scored`))));
  const played = Math.max(0, ...file.live.map((row) => row.n));
  const past = model.periods.at(-1).scores;
  const scored = file.live.map((row) => ({ name: names.get(row.entrant)?.name ?? row.entrant, skill: row.skill, rps: row.rps, n: row.n })).sort((p, q) => q.skill - p.skill);
  return {
    title: 'Prediction arena',
    nodes: [
      opening({ title: arenaLead({ rows: scored, open: live.length > 0, enough: SETTLED_AFTER }), say: ['AI models forecast real matches before kick-off, against our own models, the betting odds and a plain baseline. ', scored.length ? null : 'Until a round has been played, this is what a good score looks like.'].filter(Boolean),
        chart: scored.length ? errorScale({ label: 'Average error in live rounds', subject: scored[0].name, rows: scored.map((row) => ({ name: row.name, value: row.rps })) }) : reference(past, 'Betting odds'),
        after: h('p', { class: 'fc-note' }, scored.length ? null : `Average error on ${num(past.odds[0])} matches since 2020–21. A forecast that spreads its chances well scores low; a confident mistake scores high. `, models.length ? null : 'No AI model has entered yet. Nothing here is made up in their name: a model appears once its own forecasts are on record.') }),
      scored.length ? section('Standings', null, played < SETTLED_AFTER ? banner(`Only ${num(played)} matches so far. Before about ${SETTLED_AFTER}, the order is mostly luck.`) : null, board('Live standings', file.live, names)) : null,
      live.length ? section('Rounds', null, list(live)) : null,
      section('Who takes part', null, h('dl', { class: 'fc-facts' }, roster.entrants.map((row) => h('div', null, h('dt', null, h('b', null, row.name), ' ', h('small', null, KIND[row.kind])), h('dd', null, row.note))))),
      section('How the scoring works', null, h('ul', { class: 'fc-prose' },
        h('li', null, 'Every entrant gives the chance of a home win, a draw and an away win. AI models all get the same text, pasted by hand into each one’s own chat: the table and each club’s last five results. It holds no odds and no forecasts of ours, and asks them not to search the web. The round page says if web search was on.'),
        h('li', null, 'Forecasts are written to a public file with the time, the exact model name and the prompt version. A forecast after kick-off does not count, and a recorded file is never changed: a chained checksum shows if it was.'),
        h('li', null, 'The error is the ranked probability score (RPS), averaged over the matches. It rewards honest chances and punishes confident mistakes. Skill is the share of the league average’s error that an entrant removes: zero is no better than knowing the league, below zero is worse.'),
        h('li', null, 'A match that an entrant leaves out is scored as one third each, so skipping hard matches does not help. Postponed and awarded matches count for nobody.'))),
      section('What a good score looks like', `Our entrants on ${num(past.odds[0])} matches since 2020–21. Even the odds pick the right result only about half the time.`, scoreTable('Reference scores', past), h('p', { class: 'fc-more' }, a('#/model', 'How our model works'))),
      replays.length ? section('Replays of finished matches', 'These test the scoring and are never mixed with live rounds. An AI model may remember old results, so a replay cannot show who forecasts best.', list(replays), board('Replay scores', file.replay, names)) : null,
      credit(),
    ],
  };
}

function asked(text) {
  const said = h('span', { role: 'status' });
  const copy = async () => { try { await navigator.clipboard.writeText(text); said.textContent = 'Copied.'; } catch { said.textContent = 'Copying is blocked here. Open the text and select it.'; } };
  return [h('div', { class: 'fc-bar' }, h('button', { type: 'button', class: 'fc-button', onclick: copy }, 'Copy the text'), said), h('details', null, h('summary', null, 'Show the text'), h('pre', { class: 'fl-text', tabindex: '0' }, text))];
}

async function roundPage(id, names) {
  const [index, info] = await Promise.all([loadIndex(), loadLab(`arena/rounds/${id}/round`)]);
  const meta = (await loadLab('arena/index')).rounds.find((round) => round.id === id);
  const [results, ...sheets] = await Promise.all([meta.played + meta.void ? loadLab(`arena/rounds/${id}/results`) : {}, ...meta.entrants.map((entrant) => loadLab(`arena/rounds/${id}/p/${entrant}`))]);
  const order = [...names.keys()];
  sheets.sort((p, q) => order.indexOf(p.entrant) - order.indexOf(q.entrant));
  const given = new Map(sheets.map((sheet) => [sheet.entrant, new Map(sheet.predictions.filter((item) => !fault(item)).map((item) => [item.match, item]))]));
  const lines = scoreRound(info, sheets, results);
  const mean = (entrant) => { const own = lines.filter((line) => line.entrant === entrant); return own.length ? own.reduce((sum, line) => sum + line.rps, 0) / own.length : null; };
  const title = (entrant) => names.get(entrant)?.name ?? entrant;
  const done = lines.length / (sheets.length || 1);
  const plain = mean('league-average');
  const rows = done ? sheets.map(({ entrant }) => { const own = lines.filter((line) => line.entrant === entrant); return { entrant, name: title(entrant), n: own.length, rps: mean(entrant), skill: plain ? 1 - mean(entrant) / plain : 0, log: own.reduce((sum, line) => sum + line.log, 0) / own.length, hits: own.filter((line) => line.hit).length / own.length, missed: own.filter((line) => line.missed).length }; }).sort((p, q) => q.skill - p.skill) : [];
  const leagues = new Map(index.leagues.map((league) => [league.id, league.name]));
  /** Error saved against the league average, added up match by match. */
  const race = () => {
    const base = new Map(lines.filter((line) => line.entrant === 'league-average').map((line) => [line.match, line.rps]));
    const run = ({ entrant }) => { let sum = 0; return [[0, 0], ...lines.filter((line) => line.entrant === entrant).map((line, position) => [position + 1, sum += base.get(line.match) - line.rps])]; };
    const shown = rows.filter((row) => row.entrant !== 'league-average').slice(0, 4);
    return lineChart({ label: 'Error saved against the league average, match by match', series: shown.map((row) => ({ name: row.name, points: run(row) })), xText: (x, short) => (short ? String(x) : x ? `After ${x} matches` : 'Start'), yText: (y) => plus(y, 1), reference: { value: 0, label: 'league average' }, height: (width) => (width > 700 ? 440 : 320) });
  };
  const mixed = new Set(info.matches.map((item) => item.league)).size > 1;
  const row = (entrant, match) => {
    const result = results[match.id];
    const played = Array.isArray(result);
    const side = played ? happened(...result) : null;
    const item = given.get(entrant).get(match.id);
    const own = item && scaled(item);
    return h('li', null,
      h('span', { class: side === 'home' ? 'home win' : 'home' }, clubLink(...match.home)), h('b', { class: played ? null : 'none' }, played ? result.join('–') : result === 'void' ? 'void' : 'v'), h('span', { class: side === 'away' ? 'away win' : 'away' }, clubLink(...match.away)),
      own ? h('span', { class: 'fl-chances', role: 'img', 'aria-label': `Home win ${chance(own.home)}, draw ${chance(own.draw)}, away win ${chance(own.away)}` }, SIDES.map((key) => h('span', { class: key === side ? 'hit' : null, vars: { 'flex-grow': own[key].toFixed(4) } }, chance(own[key]).replace('%', '')))) : h('small', null, 'No forecast, scored as one third each'),
      played ? null : h('small', null, mixed ? `${leagues.get(match.league)}, ` : '', stamp(match.kickoff)));
  };
  const SHOWN = 9;
  const sheet = h('div', { class: 'fl-stack' });
  const latest = done ? info.matches.toReversed() : info.matches;
  const show = (entrant) => sheet.replaceChildren(h('ul', { class: 'fl-list' }, latest.slice(0, SHOWN).map((match) => row(entrant, match))), ...(latest.length > SHOWN ? [h('details', null, h('summary', null, `The other ${latest.length - SHOWN}`), h('ul', { class: 'fl-list' }, latest.slice(SHOWN).map((match) => row(entrant, match))))] : []));
  const start = rows[0]?.entrant ?? sheets[0]?.entrant;
  if (start) show(start);
  return {
    title: info.title,
    nodes: [
      ask('Round', a('#/arena', 'Prediction arena', { class: 'fc-word' }), `, ${info.title}`),
      opening({ title: roundLead({ rows, done, total: meta.matches - meta.void }), say: [`${num(info.matches.length)} matches from ${isoDate(meta.from.slice(0, 10))} to ${isoDate(meta.to.slice(0, 10))}. `, rows.length ? { hot: rows[0].name } : 'Scores appear after each result.', rows.length ? ` had an average error of ${fixed(rows[0].rps, 4)}.` : ''], chart: rows.length ? race() : null, after: rows.length ? h('p', { class: 'fc-note' }, 'Error saved against the league average, match by match. Above the line is better than knowing only the league.') : null }),
      info.kind === 'replay' ? banner(h('b', null, 'Replay. '), 'These matches were already over when the forecasts were made. Our models used only earlier results, but an AI model could remember the scores, so this round is not ranked.') : null,
      h('div', { class: 'fc-two' },
        h('div', null,
          rows.length ? section('Scores', null, board('Scores in this round', rows, names)) : null,
          section('Who sent what, and when', 'Times are in UTC.', table('Entries', [
            { label: 'Forecaster', get: (entry) => title(entry.entrant) }, { label: 'Model', get: (entry) => h('small', { class: 'fl-wrap' }, entry.model, entry.prompt === null ? '' : `, prompt ${entry.prompt}, web search ${entry.web ? 'on' : 'off'}`) }, { label: 'Recorded', num: true, get: (entry) => [isoDate(entry.recordedAt.slice(0, 10)), h('small', null, entry.recordedAt.slice(11, 16))] },
          ], sheets))),
        start ? section('Every forecast', `Home win, draw and away win in percent.${done ? ' What happened is in red.' : ''}`, ask('Forecaster', 'Forecasts by ', word('Forecaster', sheets.map((entry) => [entry.entrant, title(entry.entrant)]), start, show)), sheet) : null),
      section('What the AI models are asked', 'Every model gets exactly this text, once, in its own chat.', asked(promptText(info, (league) => leagues.get(league)))),
      credit(),
    ],
  };
}
