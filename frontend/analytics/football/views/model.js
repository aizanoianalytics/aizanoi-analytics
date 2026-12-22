// The match model behind the simulator and the arena, and how good it is.
import { loadIndex } from '../data.js';
import { a, fixed, h, num, opening, percent, section, select, table } from '../dom.js';
import { loadLab } from '../lab/load.js';
import { modelLead } from '../lab/headlines.js';
import { errorScale } from '../lab/charts.js';
import { calibration, credit, skillText } from '../lab/parts.js';

const WHO = [['odds', 'Betting odds'], ['goals', 'Our goals model'], ['elo', 'Our Elo'], ['average', 'League average']];

/** The four forecasters on one line of average error. */
export const reference = (scores, subject) => errorScale({ label: 'Average error since 2020–21', subject, rows: WHO.map(([key, name]) => ({ name, value: scores[key][1] })) });

export const scoreTable = (caption, scores) => table(caption, [
  { label: 'Forecaster', get: ([, name]) => name },
  { label: 'Error', title: 'Average ranked probability score (RPS), lower is better', num: true, class: 'strong', get: ([key]) => fixed(scores[key][1], 4) },
  { label: 'Log loss', title: 'Lower is better', num: true, wide: true, get: ([key]) => fixed(scores[key][2], 4) },
  { label: 'Right pick', title: 'Matches where the likeliest result happened', num: true, get: ([key]) => percent(scores[key][3], 1) },
  { label: 'Skill', title: 'Share of the league average’s RPS that is removed', num: true, get: ([key]) => skillText(1 - scores[key][1] / scores.average[1]) },
], WHO);

export async function model() {
  const [index, data] = await Promise.all([loadIndex(), loadLab('lab/data/model')]);
  const test = data.periods.find((period) => period.name === 'test');
  const [odds, goals, average] = ['odds', 'goals', 'average'].map((key) => test.scores[key]);
  const share = (average[1] - goals[1]) / (average[1] - odds[1]);
  const host = h('div');
  const draw = (key) => host.replaceChildren(scoreTable('Scores by league', data.leagues[key]), h('p', { class: 'fc-note' }, `${num(data.leagues[key].odds[0])} matches with odds since 2020–21.`));
  draw('T1');
  return {
    title: 'The match model',
    nodes: [
      opening({ title: modelLead({ ours: goals[1], odds: odds[1], average: average[1] }), say: [`On ${num(odds[0])} matches since 2020–21 that it was not fitted to, our model gets ${percent(share)} of the way from knowing only the league to knowing what the market knows.`],
        chart: reference(test.scores, 'Our goals model'), after: h('p', { class: 'fc-note' }, 'Average error of each forecaster. The model drives the season simulator and one entry in the arena.') }),
      section('The scores', null, scoreTable('Scores on seasons since 2020–21', test.scores),
        h('p', { class: 'fc-note' }, 'The error is the ranked probability score. A forecast that spreads its chances well scores low; a confident mistake scores high. The odds include team news, injuries and money, which this model never sees.')),
      section('Do its chances come true?', 'Each dot groups home wins, draws and away wins by the chance they were given. On the dashed line, chances came true exactly as often as forecast.', calibration({ title: 'Forecast and outcome since 2020–21', series: [{ name: 'Our goals model', bins: data.bins.goals }, { name: 'Betting odds', hollow: true, bins: data.bins.odds }] })),
      section('By league', null, h('div', { class: 'fc-bar' }, select('League', index.leagues.filter((league) => data.leagues[league.id]).map((league) => [league.id, `${index.countries[league.country]} · ${league.name}`]), 'T1', draw)), host),
      section('How it works', null, h('ul', { class: 'fc-prose' },
        h('li', null, 'Every club has an attack and a defence rating. Together with home advantage they give the goals each side should score.'),
        h('li', null, 'After each match both ratings move towards what happened. Goals count for most of it and shots on target for the rest, where the source has them.'),
        h('li', null, 'The goals become chances of every scoreline, with a small correction because 0–0 and 1–1 are a little more common than chance.'),
        h('li', null, 'The Elo beside it is the ', a('#/elo', 'rating used across this site'), ': one number per club, from results and goal margins.'),
        h('li', null, `The settings were chosen on seasons from ${data.periods[0].from} to ${data.periods[0].to}, checked on ${data.periods[1].from} to ${data.periods[1].to}, and frozen before later seasons were scored.`),
        h('li', null, 'It learns from league matches only, so it compares clubs inside one country. It says nothing about Galatasaray against Real Madrid.'))),
      section('Where it is used', null, h('ul', { class: 'fc-prose' }, h('li', null, a('#/simulator', 'Season simulator')), h('li', null, a('#/arena', 'Prediction arena')))),
      credit(),
    ],
  };
}
