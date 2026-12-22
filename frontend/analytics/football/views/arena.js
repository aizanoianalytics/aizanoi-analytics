// Prediction arena: who forecasts real matches best, recorded before kick-off.
import { loadIndex } from '../data.js';
import { a, ask, banner, clubLink, fixed, h, isoDate, num, opening, percent, section, table } from '../dom.js';
import { loadLab } from '../lab/load.js';
import { SETTLED_AFTER, fault, scoreRound } from '../lab/arena.js';
import { arenaLead, roundLead } from '../lab/headlines.js';
import { promptText } from '../lab/prompt.js';
import { chance, credit, skillChart, skillText } from '../lab/parts.js';
import { pick } from '../lab/score.js';
import { scoreTable, skills } from './model.js';

const KIND = { ai: 'AI model', house: 'Aizanoi model', market: 'Market', baseline: 'Baseline' };
const stamp = (iso) => `${isoDate(iso.slice(0, 10))}, ${iso.slice(11, 16)} UTC`;

const board = (caption, rows, names) => table(caption, [
  { label: '#', num: true, class: 'rank', get: (_, position) => position + 1 }, { label: 'Entrant', get: (row) => names.get(row.entrant)?.name ?? row.entrant }, { label: 'Kind', wide: true, get: (row) => KIND[names.get(row.entrant)?.kind] ?? '' },
  { label: 'Skill', title: 'Share of the league average’s error removed, on the same matches', num: true, class: 'strong', get: (row) => skillText(row.skill) }, { label: 'RPS', num: true, get: (row) => fixed(row.rps, 4) }, { label: 'Log loss', num: true, wide: true, get: (row) => fixed(row.log, 4) },
  { label: 'Right pick', num: true, get: (row) => percent(row.hits) }, { label: 'Matches', num: true, get: (row) => num(row.n) }, { label: 'Missed', num: true, wide: true, get: (row) => num(row.missed) },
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
  const scored = file.live.map((row) => ({ name: names.get(row.entrant)?.name ?? row.entrant, skill: row.skill, n: row.n }));
  return {
    title: 'Prediction arena',
    nodes: [
      opening({ title: arenaLead({ rows: scored, open: live.length > 0, enough: SETTLED_AFTER }), say: ['AI models forecast real matches before kick-off, against our own models, the betting odds and a plain baseline. ', scored.length ? 'The scale is skill: the share of the league average’s error that an entrant removes.' : `Until live matches are scored, this is the mark to beat: the share of the league average’s error that each forecaster removed on ${num(past.odds[0])} matches since 2020–21.`],
        chart: scored.length ? skillChart('Live skill', scored) : skillChart('Skill since 2020–21', skills(past)),
        after: models.length ? null : h('p', { class: 'fc-note' }, 'No AI model has entered yet. Nothing here is made up in their name: a model appears once its own forecasts are on record.') }),
      scored.length ? section('Standings', null, played < SETTLED_AFTER ? banner(`Only ${num(played)} matches so far. Before about ${SETTLED_AFTER}, the order is mostly luck.`) : null, board('Live standings', file.live, names)) : null,
      live.length ? section('Rounds', null, list(live)) : null,
      section('Entrants', null, table('Entrants', [{ label: 'Entrant', get: (row) => row.name }, { label: 'Kind', get: (row) => KIND[row.kind] }, { label: 'About', get: (row) => row.note }], roster.entrants)),
      section('How the scoring works', null, h('ul', { class: 'fc-prose' },
        h('li', null, 'Every entrant gives the chance of a home win, a draw and an away win. AI models all get the same text, pasted by hand into each one’s own chat: the table and each club’s last five results. It holds no odds and no forecasts of ours, and asks them not to search the web. The round page says if web search was on.'),
        h('li', null, 'Forecasts are written to a public file with the time, the exact model name and the prompt version. A forecast after kick-off does not count, and a recorded file is never changed: a chained checksum shows if it was.'),
        h('li', null, 'The main score is the ranked probability score (RPS). It rewards honest chances and punishes confident mistakes. Skill is the share of the league average’s error that an entrant removes: zero is no better than knowing the league, below zero is worse.'),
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
  const plain = mean('league-average');
  const rows = plain ? sheets.map((sheet) => ({ name: names.get(sheet.entrant)?.name ?? sheet.entrant, skill: 1 - mean(sheet.entrant) / plain })) : [];
  const leagues = new Map(index.leagues.map((league) => [league.id, league.name]));
  const cell = (entrant, match) => {
    const item = given.get(entrant).get(match.id);
    if (!item) return '–';
    const best = pick(item);
    return h('span', { class: 'fl-trio' }, ['home', 'draw', 'away'].map((side) => h(side === best ? 'b' : 'span', null, chance(item[side]).replace('%', ''))));
  };
  return {
    title: info.title,
    nodes: [
      ask('Round', a('#/arena', 'Arena', { class: 'fc-word' }), ` ${info.title}`),
      opening({ title: roundLead({ title: info.title, replay: info.kind === 'replay', rows, played: meta.played + meta.void, total: meta.matches }), say: [`${num(info.matches.length)} matches from ${isoDate(meta.from.slice(0, 10))} to ${isoDate(meta.to.slice(0, 10))}. `, rows.length ? 'The scale is the share of the league average’s error that each entrant removed.' : 'No match has been scored yet.'], chart: rows.length ? skillChart('Skill in this round', rows) : null }),
      info.kind === 'replay' ? banner(h('b', null, 'Replay. '), 'These matches were already over when the forecasts were made. Our models used only earlier results, but an AI model could remember the scores, so this round is not ranked.') : null,
      section('Forecasts', 'Home win, draw and away win in percent, the likeliest in bold.', table('Forecasts and results', [
        { label: 'Kick-off', class: 'nowrap', wide: true, get: (match) => stamp(match.kickoff) }, { label: 'Match', get: (match) => h('span', null, clubLink(...match.home), ' v ', clubLink(...match.away), new Set(info.matches.map((item) => item.league)).size > 1 ? ` · ${leagues.get(match.league)}` : '') },
        { label: 'Result', num: true, class: 'strong', get: (match) => (Array.isArray(results[match.id]) ? results[match.id].join('–') : results[match.id] === 'void' ? 'void' : '') },
        ...sheets.map((sheet) => ({ label: names.get(sheet.entrant)?.name ?? sheet.entrant, num: true, get: (match) => cell(sheet.entrant, match) })),
      ], info.matches)),
      section('Who sent what, and when', null, table('Entries', [
        { label: 'Entrant', get: (sheet) => names.get(sheet.entrant)?.name ?? sheet.entrant }, { label: 'Model', wide: true, get: (sheet) => sheet.model }, { label: 'Prompt', wide: true, get: (sheet) => sheet.prompt ?? '–' }, { label: 'Web search', get: (sheet) => (sheet.prompt === null ? '–' : sheet.web ? 'on' : 'off') }, { label: 'Recorded', class: 'nowrap', get: (sheet) => stamp(sheet.recordedAt) }, { label: 'Average RPS', num: true, class: 'strong', get: (sheet) => fixed(mean(sheet.entrant), 4) },
      ], sheets)),
      section('What the AI models are asked', 'Every model gets exactly this text, once, in its own chat.', asked(promptText(info, (league) => leagues.get(league)))),
      credit(),
    ],
  };
}
