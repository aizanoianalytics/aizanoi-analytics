// The match model shared by the simulator, the time machine, the arena and
// their build scripts. Pure functions: no DOM, no network, no clock.
//
// Every club has an attack and a defence rating on a log-goal scale. A match
// between h (home) and a (away) is expected to bring
//   exp(base.home + h.attack - a.defence)  goals for the home side and
//   exp(base.away + a.attack - h.defence)  goals for the away side.
// After each match the ratings move towards what happened. A forecast only
// ever uses matches that were played before it.
import { COL } from '../core.js';

/**
 * Fitted on seasons starting 2004 to 2015, checked on 2016 to 2019, then
 * frozen before 2020 and later seasons were looked at.
 */
export const MODEL = Object.freeze({
  id: 'aizanoi-goals', version: '1.0.0',
  step: 0.021, // how far one match moves a rating
  early: 0.6, // extra step at the start of a season ...
  settle: 8, // ... fading over about this many matches
  base: 0.001, // drift of a league's goal averages
  shots: 0.375, // weight of shots on target, where the source has them
  rho: -0.075, // Dixon-Coles correction: level low scores are a little more common
  keep: 0.6, // share of its rating a club keeps when it changes division
  newcomer: Object.freeze([-0.12, -0.12]), // attack and defence of an unknown club against its league's mean
});

/** Spread of a club's true rating around the estimate in a simulated season; see simulate.js. */
export const SPREAD = Object.freeze({ now: 0.12, drift: 0.12 });

export const FRESH_BASE = Object.freeze({ home: Math.log(1.5), away: Math.log(1.15), shot: 0.31 });

const TOP = 12;
const FACTORIAL = [1];
for (let n = 1; n <= TOP; n += 1) FACTORIAL[n] = FACTORIAL[n - 1] * n;

/** Expected goals of both sides. On neutral ground both sides get the mean of the home and away base. */
export function expected(base, home, away, neutral = false) {
  const middle = (base.home + base.away) / 2;
  return [Math.exp((neutral ? middle : base.home) + home.attack - away.defence), Math.exp((neutral ? middle : base.away) + away.attack - home.defence)];
}

/** Dixon-Coles factor for a scoreline. */
export function lowScore(i, j, goalsHome, goalsAway, rho = MODEL.rho) {
  if (i > 1 || j > 1) return 1;
  if (i === 0) return j === 0 ? 1 - goalsHome * goalsAway * rho : 1 + goalsHome * rho;
  return j === 0 ? 1 + goalsAway * rho : 1 - rho;
}

/** Chance of every scoreline up to 12-12, as rows of home goals, scaled to add up to 1. */
export function scoreGrid(goalsHome, goalsAway, rho = MODEL.rho) {
  const line = (mean) => Array.from({ length: TOP + 1 }, (_, n) => (Math.exp(-mean) * mean ** n) / FACTORIAL[n]);
  const [home, away] = [line(goalsHome), line(goalsAway)];
  const grid = home.map((p, i) => away.map((q, j) => p * q * lowScore(i, j, goalsHome, goalsAway, rho)));
  const total = grid.flat().reduce((sum, value) => sum + value, 0);
  return grid.map((row) => row.map((value) => value / total));
}

/** Home win, draw and away win chances. */
export function outcomes(goalsHome, goalsAway, rho = MODEL.rho) {
  const chance = { home: 0, draw: 0, away: 0 };
  scoreGrid(goalsHome, goalsAway, rho).forEach((row, i) => row.forEach((value, j) => { chance[i > j ? 'home' : i < j ? 'away' : 'draw'] += value; }));
  return chance;
}

const pace = (played) => MODEL.step * (1 + MODEL.early * Math.exp(-played / MODEL.settle));

/** Move both clubs and the league base after one match. `row` is a season-file row. */
export function learn(base, home, away, row) {
  const [goalsHome, goalsAway] = expected(base, home, away);
  let [seenHome, seenAway] = [row[COL.fh], row[COL.fa]];
  const [targetHome, targetAway] = [row[COL.th], row[COL.ta]];
  if (targetHome != null && targetAway != null) {
    base.shot += 0.0002 * (seenHome + seenAway - (targetHome + targetAway) * base.shot);
    seenHome += MODEL.shots * (targetHome * base.shot - seenHome);
    seenAway += MODEL.shots * (targetAway * base.shot - seenAway);
  }
  const [errorHome, errorAway] = [seenHome - goalsHome, seenAway - goalsAway];
  const [stepHome, stepAway] = [pace(home.played), pace(away.played)];
  home.attack += stepHome * errorHome;
  away.defence -= stepAway * errorHome;
  away.attack += stepAway * errorAway;
  home.defence -= stepHome * errorAway;
  home.played += 1;
  away.played += 1;
  base.home += MODEL.base * errorHome;
  base.away += MODEL.base * errorAway;
}

/** A season's opening state from its start record: { base: [home, away, shot], clubs: [[attack, defence]] }. */
export const opening = (start) => ({
  base: { home: start.base[0], away: start.base[1], shot: start.base[2] },
  clubs: start.clubs.map(([attack, defence]) => ({ attack, defence, played: 0 })),
});

/**
 * Play a season file through the model up to and including `until` (a day
 * number). `each` sees every match before the model learns from it. Awarded
 * results, play-offs and matches without a result teach the model nothing.
 */
export function replay(season, start, { until = Infinity, each = null } = {}) {
  const state = opening(start);
  const ignored = new Set([...season.awarded, ...season.playoffs]);
  season.rows.forEach((row, position) => {
    if (row[COL.day] > until || row[COL.fh] == null || row[COL.fa] == null) return;
    const [home, away] = [state.clubs[row[COL.home]], state.clubs[row[COL.away]]];
    if (each) each({ row, position, home, away, base: state.base, ignored: ignored.has(position) });
    if (!ignored.has(position)) learn(state.base, home, away, row);
  });
  return state;
}

/** Forecast for one fixture from a state: expected goals and outcome chances. */
export function forecast(state, home, away) {
  const goals = expected(state.base, state.clubs[home], state.clubs[away]);
  return { goals, chance: outcomes(...goals) };
}
