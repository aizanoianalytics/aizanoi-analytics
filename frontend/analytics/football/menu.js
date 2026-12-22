// The menu: a few words, and under the current one the pages that belong to it.
// Entry: [text, address, views it covers, [[text, address, view], ...]].
export const MENU = [
  ['Home', '#/', [''], []],
  ['Leagues', '#/league/T1', ['league', 'match', 'trends', 'records', 'odds'], [['Tables', '#/league/T1', 'league'], ['Trends', '#/trends', 'trends'], ['Records', '#/records', 'records'], ['Odds', '#/odds', 'odds']]],
  ['Clubs', '#/elo', ['elo', 'club', 'compare'], [['Ratings', '#/elo', 'elo'], ['One club', '#/club/galatasaray', 'club'], ['Head to head', '#/compare', 'compare']]],
  ['Play', '#/arena', ['arena', 'simulator', 'time-machine'], [['Arena', '#/arena', 'arena'], ['Simulator', '#/simulator', 'simulator'], ['Time machine', '#/time-machine', 'time-machine']]],
  ['Data', '#/data', ['data', 'model'], [['About the data', '#/data', 'data'], ['The match model', '#/model', 'model']]],
];

export const menuFor = (view) => MENU.find(([, , views]) => views.includes(view)) ?? null;
