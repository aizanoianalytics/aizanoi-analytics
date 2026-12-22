// From two Elo ratings to a forecast. The ratings come from outside (see
// scripts/football/lab/history.mjs), so another Elo can take their place.
import { outcomes } from './model.js';

export const ELO = Object.freeze({
  id: 'aizanoi-elo', version: '1.0.0',
  goals: 0.875, // log goals per side for a 400-point gap
  rho: -0.085,
  step: 15, // points moved by a one-goal win against an equal
  margin: 0.4, // extra weight of a bigger win, times the log of the margin
  keep: 0.4, // share of its rating a club keeps when it changes division
  newcomer: -57.5, // an unknown club against its league's mean
  base: 0.001, // drift of a league's goal averages
});

/** Outcome chances from pre-match ratings and the league's log goal averages. */
export function fromRatings(base, ratingHome, ratingAway) {
  const gap = (ratingHome - ratingAway) / 400;
  const goals = [Math.exp(base.home + ELO.goals * gap), Math.exp(base.away - ELO.goals * gap)];
  return { goals, chance: outcomes(...goals, ELO.rho) };
}

/** Points won by the home side in one match; the away side loses the same number. */
export function exchange(chance, scored, conceded) {
  const gap = Math.abs(scored - conceded);
  const result = scored > conceded ? 1 : scored === conceded ? 0.5 : 0;
  return ELO.step * (gap < 2 ? 1 : 1 + ELO.margin * Math.log(gap)) * (result - (chance.home + chance.draw / 2));
}
