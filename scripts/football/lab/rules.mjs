// Reviewed league rules for the season simulator. Places come from each
// league's final position alone: cup winners and extra UEFA places can move them.
// Checked on 2026-12-22 against the 2026-27 season pages of the leagues on Wikipedia.

export const TIE_BREAKS = {
  goals: 'goal difference, then goals scored',
  direct: 'results between the level clubs, then goal difference',
  wins: 'matches won, then goal difference',
};

/**
 * tie: key of TIE_BREAKS. down: clubs that go down directly.
 * now: [key, label, first place, last place] for the season in progress.
 */
export const RULES = {
  T1: { tie: 'direct', down: 3, now: [['europe', 'Europe', 1, 4], ['down', 'Down', 16, 18]] },
  E0: { tie: 'goals', down: 3, now: [['europe', 'Europe', 1, 5], ['down', 'Down', 18, 20]] },
  SP1: { tie: 'direct', down: 3, now: [['europe', 'Europe', 1, 6], ['down', 'Down', 18, 20]] },
  I1: { tie: 'direct', down: 3, now: [['europe', 'Europe', 1, 6], ['down', 'Down', 18, 20]] },
  D1: { tie: 'goals', down: 2, now: [['europe', 'Europe', 1, 6], ['playout', 'Relegation play-off', 16, 16], ['down', 'Down', 17, 18]] },
  F1: { tie: 'goals', down: 2, now: [['europe', 'Europe', 1, 6], ['playout', 'Relegation play-off', 16, 16], ['down', 'Down', 17, 18]] },
  N1: { tie: 'goals', down: 2, now: [['europe', 'Europe', 1, 3], ['playoff', 'Europe play-off', 4, 7], ['playout', 'Relegation play-off', 16, 16], ['down', 'Down', 17, 18]] },
  P1: { tie: 'direct', down: 2, now: [['europe', 'Europe', 1, 5], ['playout', 'Relegation play-off', 16, 16], ['down', 'Down', 17, 18]] },
  B1: { tie: 'wins', down: 2, now: [['europe', 'Europe', 1, 4], ['down', 'Down', 17, 18]] },
  E1: { tie: 'goals', down: 3, now: [['up', 'Up', 1, 2], ['playoff', 'Play-off', 3, 8], ['down', 'Down', 22, 24]] },
  E2: { tie: 'goals', down: 4, now: [['up', 'Up', 1, 2], ['playoff', 'Play-off', 3, 6], ['down', 'Down', 21, 24]] },
  E3: { tie: 'goals', down: 2, now: [['up', 'Up', 1, 3], ['playoff', 'Play-off', 4, 7], ['down', 'Down', 23, 24]] },
  SP2: { tie: 'direct', down: 4, now: [['up', 'Up', 1, 2], ['playoff', 'Play-off', 3, 6], ['down', 'Down', 19, 22]] },
  I2: { tie: 'direct', down: 3, now: [['up', 'Up', 1, 2], ['playoff', 'Play-off', 3, 8], ['playout', 'Relegation play-off', 16, 17], ['down', 'Down', 18, 20]] },
  D2: { tie: 'goals', down: 2, now: [['up', 'Up', 1, 2], ['playoff', 'Play-off', 3, 3], ['playout', 'Relegation play-off', 16, 16], ['down', 'Down', 17, 18]] },
  F2: { tie: 'goals', down: 2, now: [['up', 'Up', 1, 2], ['playoff', 'Play-off', 3, 5], ['playout', 'Relegation play-off', 16, 16], ['down', 'Down', 17, 18]] },
};

/** The season the `now` places above belong to. */
export const CURRENT = '2026-27';

/** Points taken off in the current season. Older deductions are not in the match data and are not applied. */
export const DEDUCTIONS = { 'E1/2026-27': { southampton: 4 }, 'I2/2026-27': { 'juve-stabia': 2 } };

/** Seasons whose title or relegation was not settled by the league table alone. */
export const SEASON_NOTES = {
  'T1/2009-10': 'Ankaraspor were expelled during this season. Only the matches between the other 17 clubs are played here.',
  'T1/2011-12': 'The title was settled in play-offs after this regular season.',
  'T1/2019-20': 'Relegation was cancelled after this season.',
  'T1/2022-23': 'Gaziantep FK and Hatayspor withdrew after the February 2023 earthquakes. Their remaining matches were awarded, and neither club went down.',
};

/** Leagues without a simulator, and why. */
export const LEFT_OUT = [
  [['SC0'], 'The league splits in two after 33 rounds, so the last fixtures depend on the table.'],
  [['G1'], 'The season ends in play-off groups.'],
  [['SC1', 'SC2', 'SC3'], 'Clubs meet four times, so played matches do not show who hosts the ones that are left.'],
  [['EC'], 'Promotion is mostly settled in play-offs that are not in the data.'],
];
export const LEFT_OUT_EXTRA = 'The other leagues are left out until we have checked their rules.';

/** Belgium settled its title in play-offs from 2009-10 to 2025-26. */
export const PLAIN = (division, season) => division !== 'B1' || season <= '2008-09' || season >= '2026-27';
